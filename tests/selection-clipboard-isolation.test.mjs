import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

test('macOS selection uses a bounded AX read without the upstream AppleScript fallback', async () => {
    const source = await readFile('src-tauri/src/window.rs', 'utf8');
    const start = source.indexOf('fn selected_text()');
    const end = source.indexOf('pub fn selection_translate()', start);
    const mac = source.slice(start, end);
    assert.match(mac, /focused_uielement\(\)/);
    assert.match(mac, /focused_application\(\)/);
    assert.match(mac, /set_messaging_timeout\(0\.25\)/);
    assert.doesNotMatch(mac, /selection::get_text|Command::new|osascript/);
    const selection = source.slice(
        source.indexOf('pub fn selection_translate()'),
        source.indexOf('pub fn clipboard_translate()')
    );
    assert.doesNotMatch(selection, /use selection::get_text|let mut text = get_text\(\)/);
});

test('macOS failed AX reads never clear, simulate Cmd+C, poll or restore the system pasteboard', async () => {
    const source = await readFile('src-tauri/src/window.rs', 'utf8');
    const reader = await readFile('src-tauri/src/selection.rs', 'utf8');
    assert.doesNotMatch(
        source + reader,
        /copy_selection_via_cgevent|simulate_copy_with_cg_event|CGEvent::|CGEventTapLocation/
    );
    const start = source.indexOf('fn selected_text()');
    const end = source.indexOf('pub fn clipboard_translate()', start);
    assert.ok(start >= 0 && end > start);
    assert.doesNotMatch(
        source.slice(start, end) + reader,
        /arboard|\.clear\(|\.set_text\(|\.get_text\(|osascript|pbcopy|pbpaste/
    );
    assert.match(reader, /accessibility_permission\(false\)/);
    assert.match(reader, /crate::window::selected_text\(\)/);
    assert.match(reader, /tokio::time::timeout/);
});

test('selection translation never directly falls back to the clipboard API', async () => {
    const source = await readFile('src-tauri/src/window.rs', 'utf8');
    const start = source.indexOf('pub fn selection_translate()');
    const body = source.slice(start, source.indexOf('pub fn clipboard_translate()', start));
    assert.doesNotMatch(body, /arboard::Clipboard|clipboard\.get_text/);
});
