//! Read only the OS selection. Never request a synthetic copy.
use std::time::Duration;

pub fn backend() -> &'static str {
    if cfg!(target_os = "linux") {
        linux_backend(
            std::env::var("XDG_SESSION_TYPE").ok().as_deref(),
            std::env::var_os("WAYLAND_DISPLAY").is_some(),
            std::env::var_os("DISPLAY").is_some(),
        )
    } else if cfg!(windows) {
        "uia"
    } else {
        "ax"
    }
}

fn linux_backend(session: Option<&str>, wayland: bool, display: bool) -> &'static str {
    match session {
        Some("wayland") => "wayland",
        Some("x11") => "x11",
        _ if wayland => "wayland",
        _ if display => "x11",
        _ => "unavailable",
    }
}

#[cfg(target_os = "linux")]
fn read() -> Option<String> {
    use std::io::Read;
    use wl_clipboard_rs::paste::{get_contents, ClipboardType, MimeType, Seat};
    let bytes = match backend() {
        "wayland" => {
            // Never switch to an unrelated XWayland owner after a denied Wayland read.
            let (mut pipe, _) =
                get_contents(ClipboardType::Primary, Seat::Unspecified, MimeType::Text).ok()?;
            let mut bytes = Vec::new();
            pipe.read_to_end(&mut bytes).ok()?;
            bytes
        }
        "x11" => {
            let x = x11_clipboard::Clipboard::new().ok()?;
            let atoms = &x.getter.atoms;
            x.load(
                atoms.primary,
                atoms.utf8_string,
                atoms.property,
                Duration::from_millis(100),
            )
            .ok()?
        }
        _ => return None,
    };
    Some(
        String::from_utf8_lossy(&bytes)
            .trim_matches('\0')
            .to_owned(),
    )
}

#[cfg(target_os = "macos")]
fn read() -> Option<String> {
    if !crate::hotkey::accessibility_permission(false) {
        return None;
    }
    Some(crate::window::selected_text())
}

#[cfg(windows)]
pub fn read() -> Option<String> {
    use windows::Win32::System::Com::{
        CoCreateInstance, CoInitializeEx, CoUninitialize, CLSCTX_INPROC_SERVER,
        COINIT_MULTITHREADED,
    };
    use windows::Win32::UI::Accessibility::{
        CUIAutomation8, IUIAutomation2, IUIAutomationTextPattern, UIA_TextPatternId,
    };

    struct Apartment;
    impl Drop for Apartment {
        fn drop(&mut self) {
            // Every successful CoInitializeEx, including S_FALSE, needs a matching release.
            unsafe { CoUninitialize() };
        }
    }
    // Only called on a worker thread. COM objects drop before their apartment.
    unsafe {
        CoInitializeEx(None, COINIT_MULTITHREADED).ok().ok()?;
        let _apartment = Apartment;
        let automation: IUIAutomation2 =
            CoCreateInstance(&CUIAutomation8, None, CLSCTX_INPROC_SERVER).ok()?;
        automation.SetConnectionTimeout(250).ok()?;
        automation.SetTransactionTimeout(250).ok()?;
        let element = automation.GetFocusedElement().ok()?;
        if element.CurrentIsPassword().ok()?.as_bool() {
            return None;
        }
        let pattern: IUIAutomationTextPattern =
            element.GetCurrentPatternAs(UIA_TextPatternId).ok()?;
        let ranges = pattern.GetSelection().ok()?;
        let mut text = String::new();
        for index in 0..ranges.Length().ok()? {
            text.push_str(&ranges.GetElement(index).ok()?.GetText(-1).ok()?.to_string());
        }
        let current = automation.GetFocusedElement().ok()?;
        automation
            .CompareElements(&element, &current)
            .ok()?
            .as_bool()
            .then_some(text)
    }
}

// Keep a stalled compositor or UIA provider from occupying an unbounded number
// of workers. A newer request may wait for the current read, never for its result.
static SLOT: tokio::sync::Semaphore = tokio::sync::Semaphore::const_new(1);

pub async fn latest(id: u64) -> Option<String> {
    read_with_retry(
        Duration::from_millis(850),
        || crate::delivery::current(id),
        || async {
            let permit = SLOT.acquire().await.ok()?;
            if !crate::delivery::current(id) {
                return None;
            }
            tauri::async_runtime::spawn_blocking(move || {
                let _permit = permit;
                if !crate::delivery::current(id) {
                    return None;
                }
                read()
            })
            .await
            .ok()
            .flatten()
        },
    )
    .await
}

async fn read_with_retry<F: std::future::Future<Output = Option<String>>>(
    budget: Duration,
    current: impl Fn() -> bool,
    mut attempt: impl FnMut() -> F,
) -> Option<String> {
    tokio::time::timeout(budget, async {
        for pass in 0..2 {
            if pass > 0 {
                tokio::time::sleep(Duration::from_millis(100)).await;
            }
            if !current() {
                return None;
            }
            let value = attempt().await;
            if !current() {
                return None;
            }
            if value.as_ref().is_some_and(|v| !v.trim().is_empty()) {
                return value;
            }
        }
        None
    })
    .await
    .ok()
    .flatten()
}

#[cfg(test)]
mod tests {
    use super::*;
    #[tokio::test]
    async fn read_immediately_then_retry_only_empty_results_once() {
        for (inputs, count, result) in [
            ([Some("first"), None], 1, Some("first")),
            ([Some(" "), Some("second")], 2, Some("second")),
            ([None, None], 2, None),
        ] {
            let mut n = 0;
            let value = read_with_retry(
                Duration::from_secs(2),
                || true,
                || {
                    let input = inputs[n];
                    n += 1;
                    std::future::ready(input.map(str::to_owned))
                },
            )
            .await;
            assert_eq!(value.as_deref(), result);
            assert_eq!(n, count);
        }
    }

    #[tokio::test]
    async fn interrupted_and_expired_selection_never_delivers_or_retries() {
        let active = std::cell::Cell::new(true);
        let value = read_with_retry(
            Duration::from_secs(1),
            || active.get(),
            || {
                assert!(active.replace(false));
                std::future::ready(Some("late".to_owned()))
            },
        )
        .await;
        assert_eq!(value, None);
        let slot = tokio::sync::Semaphore::new(1);
        let timed_out = read_with_retry(
            Duration::from_millis(10),
            || true,
            || async {
                let _permit = slot.acquire().await.unwrap();
                std::future::pending().await
            },
        )
        .await;
        assert_eq!(timed_out, None);
        assert_eq!(slot.available_permits(), 1);
    }

    #[test]
    fn mixed_display_variables_do_not_force_an_x11_fallback() {
        assert_eq!(linux_backend(Some("wayland"), true, true), "wayland");
        assert_eq!(linux_backend(Some("x11"), true, true), "x11");
        assert_eq!(linux_backend(None, true, true), "wayland");
        assert_eq!(linux_backend(None, false, true), "x11");
        assert_eq!(linux_backend(None, false, false), "unavailable");
    }
}
