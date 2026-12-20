import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { subscribeTranslations, armPreview } from '../src/window/Translate/delivery.js';

const tick = () => new Promise((resolve) => setImmediate(resolve));
const event = (id, text = 'word') => ({ id, text, kind: 'selection', activation: 'focus' });

function fixture() {
    let send,
        registered,
        snapshot,
        stopped = 0,
        reads = 0;
    const delivered = [];
    const failures = [];
    const state = { current: 0 };
    const start = () =>
        subscribeTranslations({
            state,
            listen: (onMessage) => {
                send = onMessage;
                return new Promise((resolve) => {
                    registered = () => resolve(() => stopped++);
                });
            },
            snapshot: () => {
                reads++;
                return new Promise((resolve) => {
                    snapshot = resolve;
                });
            },
            receive: (value) => delivered.push(value),
            error: (err) => failures.push(err),
        });
    const stop = start();
    return {
        send: (value) => send(value),
        registered: () => registered(),
        snapshot: (value) => snapshot(value),
        stop,
        start,
        delivered,
        failures,
        state,
        reads: () => reads,
        stopped: () => stopped,
    };
}

test('events precede snapshot registration, duplicates and stale IDs deliver only once', async () => {
    const f = fixture();
    assert.equal(f.reads(), 0);
    f.registered();
    await tick();
    assert.equal(f.reads(), 1);
    f.send(event(2));
    f.snapshot(event(1));
    await tick();
    f.send(event(2));
    f.send(event(1));
    f.send(event(3));
    assert.deepEqual(f.delivered, [event(2), event(3)]);
    f.stop();
    f.send(event(4));
    assert.equal(f.stopped(), 1);
    const stop = f.start();
    f.registered();
    await tick();
    f.snapshot(event(3));
    await tick();
    stop();
    assert.equal(f.stopped(), 2);
    assert.deepEqual(f.delivered, [event(2), event(3)]);
});

test('listener disposal during registration and during snapshot releases resources and blocks delivery', async () => {
    for (const early of [true, false]) {
        const f = fixture();
        if (early) f.stop();
        f.registered();
        await tick();
        if (!early) {
            f.stop();
            f.snapshot(event(1));
        }
        await tick();
        assert.equal(f.stopped(), 1);
        assert.equal(f.reads(), early ? 0 : 1);
        assert.deepEqual(f.delivered, []);
    }
});

test('empty snapshots and malformed control payloads cannot start actions or poison ordering', async () => {
    const f = fixture();
    f.registered();
    await tick();
    f.snapshot(null);
    await tick();
    for (const bad of [
        '[IMAGE_TRANSLATE]',
        null,
        event(-1),
        event(2.5),
        event(Number.MAX_VALUE),
        event(4, null),
        { ...event(4), kind: 'unexpected' },
        { ...event(5), activation: 'invalid' },
    ])
        f.send(bad);
    f.send(event(1, '[INPUT_TRANSLATE]'));
    f.send(event(2, '[IMAGE_TRANSLATE]'));
    assert.deepEqual(f.delivered, [event(1, '[INPUT_TRANSLATE]'), event(2, '[IMAGE_TRANSLATE]')]);
    f.stop();
});

test('100 reversed pairs deliver each latest request exactly once, even when text repeats', async () => {
    const f = fixture();
    f.registered();
    await tick();
    f.snapshot(event(2));
    await tick();
    for (let id = 2; id <= 200; id += 2) {
        f.send(event(id));
        f.send(event(id - 1));
        f.send(event(id));
    }
    f.stop();
    assert.deepEqual(
        f.delivered,
        Array.from({ length: 100 }, (_, i) => event((i + 1) * 2))
    );
    assert.deepEqual(f.failures, []);
});

test('platform selection readers cannot simulate copy, access regular clipboard, or change the session', async () => {
    const source = await readFile('src-tauri/src/selection.rs', 'utf8');
    assert.doesNotMatch(
        source,
        /arboard|std::env::set_var|selection::get_text|ClipboardType::Regular|atoms\.clipboard|CGEvent|SendInput|keybd_event|Command::new/
    );
    assert.match(source, /GetSelection\(\)/);
    assert.match(source, /ClipboardType::Primary/);
    assert.match(source, /atoms\.primary/);
});

test('a manual edit takes priority over an in-flight initial snapshot', async () => {
    let edited = false;
    const received = [];
    const stop = subscribeTranslations({
        state: { current: 0 },
        listen: async () => () => {},
        snapshot: async () => {
            edited = true;
            return event(1);
        },
        edited: () => edited,
        receive: (value) => received.push(value),
        error: assert.fail,
    });
    await tick();
    stop();
    assert.deepEqual(received, []);
});

test('snapshot failure leaves live events available and registration failure still reads once', async () => {
    for (const broken of ['snapshot', 'listen']) {
        let send;
        const received = [];
        const failures = [];
        const stop = subscribeTranslations({
            state: { current: 0 },
            listen: async (callback) => {
                if (broken === 'listen') throw new Error(broken);
                send = callback;
                return () => {};
            },
            snapshot: async () => {
                if (broken === 'snapshot') throw new Error(broken);
                return event(1);
            },
            receive: (value) => received.push(value),
            error: (err) => failures.push(err.message),
        });
        await tick();
        send?.(event(1));
        stop();
        assert.deepEqual(received, [event(1)]);
        assert.deepEqual(failures, [broken]);
    }
});

test('preview timeout pauses on hover and stops permanently on interaction, pin or disposal', () => {
    for (const action of ['timeout', 'pointerdown', 'keydown', 'dispose', 'pin']) {
        let closed = 0;
        let pending;
        let next = 0;
        const host = new EventTarget();
        const stop = armPreview({
            host,
            delay: 4000,
            close: () => closed++,
            schedule: (cb, delay) => {
                assert.equal(delay, 4000);
                assert.equal(pending, undefined);
                pending = cb;
                return ++next;
            },
            cancel: (id) => {
                assert.equal(id, next);
                pending = undefined;
            },
        });
        assert.equal(typeof pending, 'function');
        host.dispatchEvent(new Event('pointerenter'));
        assert.equal(pending, undefined);
        host.dispatchEvent(new Event('pointerleave'));
        assert.equal(typeof pending, 'function');
        if (action === 'timeout') pending();
        else if (action === 'dispose' || action === 'pin') stop();
        else host.dispatchEvent(new Event(action));
        host.dispatchEvent(new Event('pointerleave'));
        stop();
        assert.equal(closed, action === 'timeout' ? 1 : 0);
        assert.equal(pending, undefined);
    }
});

test('newer snapshot wins over an earlier live message and late events cannot undo an edit', async () => {
    const f = fixture();
    f.registered();
    await tick();
    f.send(event(1));
    f.snapshot(event(2));
    await tick();
    f.send(event(1));
    f.stop();
    assert.deepEqual(f.delivered, [event(1), event(2)]);
    let send;
    const stop = subscribeTranslations({
        state: { current: 0 },
        listen: async (cb) => {
            send = cb;
            return () => {};
        },
        snapshot: async () => event(3),
        edited: () => true,
        receive: () => assert.fail('late event replaced the manual edit'),
        error: assert.fail,
    });
    await tick();
    send(event(3));
    stop();
});

test('capability discovery never reads selection or requests macOS permission at startup', async () => {
    const source = await readFile('src-tauri/src/hotkey.rs', 'utf8');
    const start = source.indexOf('pub fn desktop_capabilities()');
    const end = source.indexOf('pub fn accessibility_permission', start);
    assert.ok(start !== -1 && end > start);
    const body = source.slice(start, end);
    assert.match(body, /accessibility_permission\(false\)/);
    assert.doesNotMatch(body, /selection::(read|latest)|accessibility_permission\(true\)/);
    for (const key of ['selection', 'clipboard'])
        assert.ok(body.includes('registered_accelerator("hotkey_' + key + '_translate")'));
    const page = await readFile('src/window/Config/pages/Hotkey/index.jsx', 'utf8');
    for (const key of ['reader', 'active_bindings', 'wayland_hint', 'manual_hint', 'preview', 'preview_seconds']) {
        assert.ok(page.includes('config.hotkey.' + key));
        for (const locale of ['en_US', 'zh_CN', 'zh_TW']) {
            const config = JSON.parse(await readFile('src/i18n/locales/' + locale + '.json', 'utf8')).translation
                .config;
            assert.ok(config.hotkey[key]?.trim());
        }
    }
});
