#[path = "clipboard_events.rs"]
mod clipboard_events;
use crate::clipboard_session::ClipboardSession;
use crate::window::monitored_clipboard_translate;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Mutex;
use tauri::{ClipboardManager, Manager};

pub struct ClipboardMonitorEnableWrapper(pub Mutex<ClipboardSession>);

// Only keep a short-lived fingerprint, never clipboard data or a persistent log.
// Mark before writing because a native notification can race the IPC reply.
#[derive(Clone, Copy, PartialEq)]
struct OwnWrite(u64, std::time::Instant);
static OWN_WRITE: Mutex<Option<OwnWrite>> = Mutex::new(None);
impl OwnWrite {
    fn fingerprint(text: &str) -> u64 {
        use std::hash::{Hash, Hasher};
        let mut hasher = std::collections::hash_map::DefaultHasher::new();
        text.hash(&mut hasher);
        hasher.finish()
    }
    fn consume(pending: &mut Option<Self>, text: &str, now: std::time::Instant) -> bool {
        let Some(last) = *pending else {
            return false;
        };
        if now.saturating_duration_since(last.1) > std::time::Duration::from_secs(2) {
            *pending = None;
            return false;
        }
        if last.0 != Self::fingerprint(text) {
            return false;
        }
        *pending = None;
        true
    }
}

#[tauri::command]
pub fn write_clipboard_text(app: tauri::AppHandle, text: String) -> Result<(), String> {
    let stamp = OwnWrite(OwnWrite::fingerprint(&text), std::time::Instant::now());
    if MONITOR_RUNNING.load(Ordering::Acquire) {
        if let Ok(mut own) = OWN_WRITE.lock() {
            *own = Some(stamp);
        }
    }
    if app.clipboard_manager().write_text(text).is_err() {
        if let Ok(mut own) = OWN_WRITE.lock() {
            if *own == Some(stamp) {
                *own = None;
            }
        }
        return Err("Clipboard write failed".into());
    }
    Ok(())
}

/// Reconcile only after the backend store has been refreshed and unlocked.
pub fn sync_clipboard_monitor(app: &tauri::AppHandle) {
    let Some(state) = app.try_state::<ClipboardMonitorEnableWrapper>() else {
        return;
    };
    let enabled = {
        let Ok(mut current) = state.0.lock() else {
            log::warn!("Clipboard monitor state unavailable");
            return;
        };
        let enabled = crate::config::get_bool("clipboard_monitor").unwrap_or(false);
        if !current.update(enabled) {
            return;
        }
        enabled
    };
    if let Err(e) = app.emit_all("clipboard_monitor_changed", enabled) {
        log::warn!("Failed to broadcast clipboard setting: {e:?}");
    }
    if let Err(e) = app
        .tray_handle()
        .get_item("clipboard_monitor")
        .set_selected(enabled)
    {
        log::warn!("Failed to update tray clipboard_monitor state: {e:?}");
    }
    if enabled {
        start_clipboard_monitor(app.app_handle());
    }
}

/// 是否已有一个轮询线程在跑。
///
/// `start_clipboard_monitor` 以前是「调用即起线程」，而托盘开关每次打开都会调用它。
/// 但轮询线程是 500ms 间隔才观察一次 `clipboard_monitor` 标志，
/// 因此「关掉再立刻打开」存在竞态窗口：
///   T2 还没看到 false 退出，T3 已经被启动 → 两个线程同时轮询，
///   剪贴板一变就翻译两次（弹两次窗 / 发两次请求）。
/// 用这个标志把「同时只允许一个轮询线程」变成硬约束。
static MONITOR_RUNNING: AtomicBool = AtomicBool::new(false);

pub fn start_clipboard_monitor(app_handle: tauri::AppHandle) {
    // 已有线程在跑就不再起第二个；该线程会在看到开关为 false 时自行退出。
    // compare_exchange 保证并发调用下也只有一个能拿到「启动权」。
    if MONITOR_RUNNING
        .compare_exchange(false, true, Ordering::AcqRel, Ordering::Acquire)
        .is_err()
    {
        log::info!("Clipboard monitor already running, not starting another thread");
        return;
    }

    // 这是 500ms 轮询的阻塞型循环，用普通线程而非 async 任务：
    // async 任务里调用 std::thread::sleep 会阻塞 tokio 工作线程，
    // 多次开关剪贴板监控会耗尽 async runtime 线程池。
    std::thread::spawn(move || {
        // 用 None 表示「尚未建立基线」：开启监控时不应把剪贴板里已有的旧内容
        // 当成一次新复制去翻译（此前 pre_text 初始化为 ""，导致一开开关就弹窗
        // 翻译剪贴板里的旧文本）。第一次成功读取只用来建立基线。
        let mut previous = None;
        let mut events = clipboard_events::ClipboardEvents::new();
        let mut read = true;
        let mut baseline = None;
        loop {
            let handle = app_handle.app_handle();
            let state = handle.state::<ClipboardMonitorEnableWrapper>();
            // Never hold the control lock while calling desktop APIs.
            let started = match state.0.lock() {
                Ok(current) if current.enabled => *current,
                _ => {
                    MONITOR_RUNNING.store(false, Ordering::Release);
                    return;
                }
            };
            if read || baseline != Some(started) {
                read = false;
                if let Ok(value) = app_handle.clipboard_manager().read_text() {
                    let text = value.unwrap_or_default();
                    baseline = Some(started);
                    let internal = OWN_WRITE.lock().is_ok_and(|mut own| {
                        OwnWrite::consume(&mut own, &text, std::time::Instant::now())
                    });
                    let changed = state
                        .0
                        .lock()
                        .ok()
                        .and_then(|session| session.changed(started, &mut previous, text));
                    if let Some(text) = changed.filter(|text| !internal && !text.is_empty()) {
                        monitored_clipboard_translate(text);
                    }
                } else {
                    // The writer can still hold the clipboard when the notification arrives.
                    // Retry on timeout until we obtain a baseline or the session ends.
                    read = true;
                }
            }
            read |= events.wait();
        }
    });
}

#[cfg(test)]
mod tests {
    use super::{OwnWrite, MONITOR_RUNNING};
    #[test]
    fn own_write_is_one_shot_and_cannot_swallow_an_unrelated_copy() {
        let now = std::time::Instant::now();
        let stamp = OwnWrite(OwnWrite::fingerprint("fixture"), now);
        let mut pending = Some(stamp);
        assert!(!OwnWrite::consume(&mut pending, "other", now));
        assert!(OwnWrite::consume(&mut pending, "fixture", now));
        assert!(!OwnWrite::consume(&mut pending, "fixture", now));
        assert!(!OwnWrite::consume(
            &mut Some(stamp),
            "fixture",
            now + std::time::Duration::from_secs(3)
        ));
    }

    use std::sync::atomic::Ordering;

    #[test]
    fn monitor_flag_only_admits_one_runner_at_a_time() {
        // 模拟「关掉再立刻打开」的竞态：第二次启动必须被拒绝，
        // 否则会有两个线程同时轮询、重复翻译。
        MONITOR_RUNNING.store(false, Ordering::Release);
        assert!(MONITOR_RUNNING
            .compare_exchange(false, true, Ordering::AcqRel, Ordering::Acquire)
            .is_ok());
        assert!(
            MONITOR_RUNNING
                .compare_exchange(false, true, Ordering::AcqRel, Ordering::Acquire)
                .is_err(),
            "a second monitor thread must not be admitted while one is running"
        );
        // 线程退出后重新允许启动
        MONITOR_RUNNING.store(false, Ordering::Release);
        assert!(MONITOR_RUNNING
            .compare_exchange(false, true, Ordering::AcqRel, Ordering::Acquire)
            .is_ok());
        MONITOR_RUNNING.store(false, Ordering::Release);
    }
}
