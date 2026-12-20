const kinds = new Set(['selection', 'clipboard', 'text', 'image', 'input']);

// The listener must exist before we take the snapshot. Either can deliver first.
export function subscribeTranslations({ state, listen, snapshot, receive, error, edited = () => false }) {
    let disposed = false;
    let unlisten;
    const accept = (message) => {
        if (
            disposed ||
            !Number.isSafeInteger(message?.id) ||
            message.id <= state.current ||
            !kinds.has(message.kind) ||
            typeof message.text !== 'string' ||
            !(message.activation === 'focus' || (message.activation === 'preview' && message.kind === 'selection'))
        )
            return;
        state.current = message.id;
        Promise.resolve(receive(message)).catch(error);
    };
    const start = async () => {
        try {
            unlisten = await listen(accept);
        } catch (err) {
            if (!disposed) error(err);
        }
        if (disposed) {
            unlisten?.();
            return;
        }
        const initial = await snapshot();
        if (disposed) return;
        if (!edited()) accept(initial);
        else if (Number.isSafeInteger(initial?.id) && initial.id > state.current) state.current = initial.id;
    };
    start().catch((err) => {
        if (!disposed) error(err);
    });
    return () => {
        disposed = true;
        unlisten?.();
    };
}

export function armPreview({ host, delay, close, schedule = setTimeout, cancel = clearTimeout }) {
    let timer;
    const pause = () => {
        if (timer !== undefined) cancel(timer);
        timer = undefined;
    };
    const resume = () => {
        pause();
        timer = schedule(() => {
            stop();
            close();
        }, delay);
    };
    const stop = () => {
        pause();
        host.removeEventListener('pointerenter', pause);
        host.removeEventListener('pointerleave', resume);
        host.removeEventListener('pointerdown', stop, true);
        host.removeEventListener('keydown', stop, true);
    };
    host.addEventListener('pointerenter', pause);
    host.addEventListener('pointerleave', resume);
    host.addEventListener('pointerdown', stop, true);
    host.addEventListener('keydown', stop, true);
    if (!host.matches?.(':hover')) resume();
    return stop;
}
