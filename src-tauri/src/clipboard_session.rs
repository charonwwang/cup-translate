/// A new session must establish its own baseline even if the poller never saw "off".
#[derive(Clone, Copy, Debug, PartialEq)]
pub(crate) struct ClipboardSession {
    pub enabled: bool,
    generation: u64,
}

impl ClipboardSession {
    pub fn new(enabled: bool) -> Self {
        Self {
            enabled,
            generation: 0,
        }
    }

    pub fn update(&mut self, enabled: bool) -> bool {
        if self.enabled == enabled {
            return false;
        }
        self.enabled = enabled;
        self.generation = self.generation.wrapping_add(1);
        true
    }

    pub fn changed(
        self,
        started: Self,
        previous: &mut Option<(Self, String)>,
        text: String,
    ) -> Option<String> {
        if !self.enabled || self != started {
            return None;
        }
        let publish = previous
            .as_ref()
            .is_some_and(|(session, old)| *session == self && old != &text);
        let result = publish.then(|| text.clone());
        *previous = Some((self, text));
        result
    }
}

#[cfg(test)]
mod tests {
    use super::ClipboardSession;

    #[test]
    fn baseline_and_duplicate_settings_do_not_trigger_translations() {
        let mut session = ClipboardSession::new(true);
        let mut previous = None;
        assert_eq!(session.changed(session, &mut previous, "old".into()), None);
        assert!(!session.update(true));
        assert_eq!(session.changed(session, &mut previous, "old".into()), None);
        assert_eq!(
            session.changed(session, &mut previous, "new".into()),
            Some("new".into())
        );
    }

    #[test]
    fn disabled_and_cross_session_reads_never_dispatch_or_seed_a_new_session() {
        let mut session = ClipboardSession::new(true);
        let mut previous = None;
        let old_read = session;
        assert_eq!(
            session.changed(session, &mut previous, "first".into()),
            None
        );
        assert!(session.update(false));
        assert_eq!(
            session.changed(session, &mut previous, "hidden".into()),
            None
        );
        assert!(session.update(true));
        assert_eq!(
            session.changed(old_read, &mut previous, "late".into()),
            None
        );
        assert_eq!(
            session.changed(session, &mut previous, "baseline".into()),
            None
        );
        assert_eq!(
            session.changed(session, &mut previous, "visible".into()),
            Some("visible".into())
        );
    }
}
