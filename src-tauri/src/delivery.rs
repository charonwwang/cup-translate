use serde::Serialize;
use std::sync::Mutex;

#[derive(Clone, Copy, Serialize, PartialEq, Eq, Debug)]
#[serde(rename_all = "lowercase")]
pub enum Kind {
    Selection,
    Clipboard,
    Input,
    Text,
    Image,
}

#[derive(Clone, Serialize)]
pub struct Message {
    pub id: u64,
    pub kind: Kind,
    pub text: String,
    pub activation: &'static str,
}

#[derive(Default)]
pub struct Inbox {
    next: u64,
    latest: Option<Message>,
}

impl Inbox {
    fn begin(&mut self) -> u64 {
        self.next += 1;
        self.next
    }
    fn publish(&mut self, id: u64, kind: Kind, text: String, preview: bool) -> Option<Message> {
        if id != self.next || self.latest.as_ref().is_some_and(|last| last.id == id) {
            return None;
        }
        let activation = if preview && kind == Kind::Selection {
            "preview"
        } else {
            "focus"
        };
        let message = Message {
            id,
            kind,
            text,
            activation,
        };
        self.latest = Some(message.clone());
        Some(message)
    }
}

// One process owns one translation window. Never hold the lock across Tauri calls.
static INBOX: Mutex<Inbox> = Mutex::new(Inbox {
    next: 0,
    latest: None,
});

pub fn begin() -> u64 {
    INBOX.lock().unwrap_or_else(|e| e.into_inner()).begin()
}

pub fn current(id: u64) -> bool {
    INBOX.lock().is_ok_and(|inbox| inbox.next == id)
}

pub fn publish(id: u64, kind: Kind, text: String, preview: bool) -> Option<Message> {
    INBOX.lock().ok()?.publish(id, kind, text, preview)
}

pub fn snapshot() -> Option<Message> {
    INBOX.lock().ok()?.latest.clone()
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn a_late_selection_cannot_replace_a_newer_input_or_publish_twice() {
        let mut inbox = Inbox::default();
        for _ in 0..100 {
            let selection = inbox.begin();
            let input = inbox.begin();
            assert!(inbox
                .publish(selection, Kind::Selection, "old".into(), true)
                .is_none());
            let msg = inbox
                .publish(input, Kind::Input, String::new(), true)
                .unwrap();
            assert_eq!(msg.activation, "focus");
            assert!(inbox
                .publish(input, Kind::Input, String::new(), false)
                .is_none());
            assert!(inbox
                .publish(selection, Kind::Selection, "old".into(), true)
                .is_none());
            assert_eq!(inbox.latest.as_ref().unwrap().id, input);
        }
    }

    #[test]
    fn only_the_kind_controls_actions_and_activation() {
        let mut inbox = Inbox::default();
        for kind in [Kind::Selection, Kind::Clipboard, Kind::Text] {
            for text in ["[INPUT_TRANSLATE]", "[IMAGE_TRANSLATE]"] {
                let id = inbox.begin();
                let msg = inbox.publish(id, kind, text.into(), true).unwrap();
                assert_eq!(msg.kind, kind);
                assert_eq!(msg.text, text);
                assert_eq!(msg.activation == "preview", kind == Kind::Selection);
                assert_eq!(serde_json::to_value(msg).unwrap()["id"], id);
            }
        }
    }
}
