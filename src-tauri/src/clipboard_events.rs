//! Clipboard notifications are thread-affine. Keep the message-only window
//! on the monitor thread, independent from the lifetime of every webview.
#[cfg(windows)]
mod native {
    use windows::{
        core::w,
        Win32::{
            Foundation::{HWND, WAIT_FAILED},
            System::DataExchange::{AddClipboardFormatListener, RemoveClipboardFormatListener},
            UI::WindowsAndMessaging::{
                CreateWindowExW, DestroyWindow, DispatchMessageW, MsgWaitForMultipleObjectsEx,
                PeekMessageW, HWND_MESSAGE, MSG, MWMO_INPUTAVAILABLE, PM_REMOVE, QS_ALLINPUT,
                WM_CLIPBOARDUPDATE,
            },
        },
    };

    pub(super) struct Listener(HWND);
    impl Listener {
        pub(super) fn new() -> Option<Self> {
            // SAFETY: STATIC is a builtin window class. The owner thread pumps
            // the queue and destroys the window before terminating.
            unsafe {
                let window = CreateWindowExW(
                    Default::default(),
                    w!("STATIC"),
                    w!(""),
                    Default::default(),
                    0,
                    0,
                    0,
                    0,
                    HWND_MESSAGE,
                    None,
                    None,
                    None,
                )
                .ok()?;
                if AddClipboardFormatListener(window).is_err() {
                    let _ = DestroyWindow(window);
                    return None;
                }
                Some(Self(window))
            }
        }

        pub(super) fn wait(&self) -> Option<bool> {
            // The timeout checks session shutdown without reading clipboard data.
            unsafe {
                if MsgWaitForMultipleObjectsEx(None, 500, QS_ALLINPUT, MWMO_INPUTAVAILABLE)
                    == WAIT_FAILED
                {
                    return None;
                }
                let mut msg = MSG::default();
                let mut changed = false;
                while PeekMessageW(&mut msg, None, 0, 0, PM_REMOVE).as_bool() {
                    if msg.hwnd == self.0 && msg.message == WM_CLIPBOARDUPDATE {
                        changed = true;
                    } else {
                        DispatchMessageW(&msg);
                    }
                }
                Some(changed)
            }
        }
    }

    impl Drop for Listener {
        fn drop(&mut self) {
            unsafe {
                let _ = RemoveClipboardFormatListener(self.0);
                let _ = DestroyWindow(self.0);
            }
        }
    }

    #[test]
    fn message_window_accepts_notifications_without_touching_clipboard() {
        use windows::Win32::UI::WindowsAndMessaging::PostMessageW;
        let listener = Listener::new().expect("register notification window");
        unsafe {
            PostMessageW(
                listener.0,
                WM_CLIPBOARDUPDATE,
                windows::Win32::Foundation::WPARAM(0),
                windows::Win32::Foundation::LPARAM(0),
            )
            .unwrap();
        }
        assert_eq!(listener.wait(), Some(true));
    }
}

pub(super) struct ClipboardEvents {
    #[cfg(windows)]
    listener: Option<native::Listener>,
}

impl ClipboardEvents {
    pub(super) fn new() -> Self {
        Self {
            #[cfg(windows)]
            listener: native::Listener::new(),
        }
    }

    pub(super) fn wait(&mut self) -> bool {
        #[cfg(windows)]
        if let Some(listener) = &self.listener {
            if let Some(changed) = listener.wait() {
                return changed;
            }
            self.listener = None;
        }
        std::thread::sleep(std::time::Duration::from_millis(500));
        true
    }
}
