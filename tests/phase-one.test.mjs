import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, stat } from 'node:fs/promises';
import { componentHarness } from './helpers/componentHarness.mjs';

const read = (file) => readFile(file, 'utf8');

test('Config supplies only mapped flags for General and directly opened History', async () => {
    const mapping = (await read('src/utils/language.ts')).split('enum LanguageFlag')[1];
    const flags = new Map([...mapping.matchAll(/(\w+)\s*=\s*'(\w+)'/g)].map(([, language, flag]) => [language, flag]));
    const general = await read('src/window/Config/pages/General/index.jsx');
    const menu = general.split("aria-label='app language'")[1].split('</DropdownMenu>')[0];
    const locales = [...menu.matchAll(/key='(\w+)'/g)].map((m) => m[1]);
    assert.equal(locales.length, 21);
    for (const code of locales) assert.ok(flags.has(code), code);
    assert.doesNotMatch(general, /flag-icons\/css\//);
    assert.match(await read('src/window/Config/index.jsx'), /import '\.\/flags\.css'/);
    const css = await read('src/window/Config/flags.css');
    const declared = [...css.matchAll(/\.fi-(\w+)\s*\{[^}]+4x3\/(\w+)\.svg/g)];
    assert.deepEqual(declared.map((m) => m[1]).sort(), [...new Set(flags.values())].sort());
    for (const [, code, file] of declared) assert.equal(code, file);
    assert.doesNotMatch(css, /1x1/);
});

test('history renders mapped flags and a placeholder for unknown languages', async () => {
    const ui = await componentHarness('src/window/Config/pages/History/index.jsx', 'HistoryFlag', {
        LanguageFlag: { en: 'gb' },
    });
    assert.match(ui.render({ language: 'en' }).props.className, /fi-gb/);
    for (const language of [null, undefined, 'unknown', 'constructor', '__proto__']) {
        const flag = ui.render({ language });
        assert.deepEqual(flag.props.children, ['—']);
        assert.doesNotMatch(flag.props.className, /fi-/);
    }
});

test('service icons stay at the existing URLs within the desktop icon budget', async () => {
    for (const logo of ['yandex.svg', 'simple_latex.png']) {
        const { size } = await stat('public/logo/' + logo);
        assert.ok(size > 100 && size < 100_000, logo);
    }
});

test('one-shot clipboard action uses the existing translation path in every tray locale', async () => {
    const source = await read('src-tauri/src/tray.rs');
    const menus = [...source.matchAll(/fn tray_menu_(\w+)\(\) -> tauri::SystemTrayMenu \{([\s\S]*?)\n\}/g)];
    assert.equal(menus.length, 17);
    for (const [, locale, menu] of menus) {
        assert.match(menu, /CustomMenuItem::new\(\s*"clipboard_translate",\s*"[^"]+"/, locale);
        assert.equal(menu.match(/\.add_item\(clipboard_translate\)/g)?.length, 1);
        assert.match(menu, /\.add_item\(clipboard_monitor\)/);
    }
    assert.match(source, /"clipboard_translate" => crate::window::clipboard_translate\(\)/);
});

test('WebDAV rejects device-only requests before client creation, including initial mkcol', async () => {
    const body = (await read('src-tauri/src/backup.rs')).split('pub async fn webdav(')[1];
    assert.match(body.split('let http_client')[0], /get_str\("privacy_mode"\).*Some\("device_only"\)[\s\S]+return Err/);
});

test('clipboard settings are applied after commit and tray changes reach open windows', async () => {
    const save = (await read('src-tauri/src/credentials.rs')).split('pub async fn save_config_atomic')[1];
    assert.match(save, /store\s*\.load\(\)[\s\S]+drop\(store\);[\s\S]+sync_clipboard_monitor/);
    const tray = await read('src-tauri/src/tray.rs');
    assert.match(tray, /fn on_clipboard_monitor_click[\s\S]+sync_clipboard_monitor/);
    assert.match(await read('src-tauri/src/clipboard.rs'), /emit_all\("clipboard_monitor_changed",/);
});
