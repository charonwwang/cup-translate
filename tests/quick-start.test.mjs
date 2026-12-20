import { readFile } from 'node:fs/promises';
import { setImmediate as tick } from 'node:timers/promises';
import assert from 'node:assert/strict';
import test from 'node:test';
import { componentHarness } from './helpers/componentHarness.mjs';

const shortcuts = { selection: 'Alt+G', clipboard: 'Alt+Shift+K', trusted: true };

async function setup(status, settings = {}, action = async () => {}) {
    const calls = [];
    const ui = await componentHarness('src/window/Config/pages/General/QuickStart.jsx', 'QuickStart', {
        useNavigate: () => (path) => calls.push(path),
        store: { get: async (key) => settings[key] ?? null },
        invoke: async (command, args) => {
            if (command === 'quick_start_status') return status;
            assert.equal(command, 'quick_start_action');
            calls.push(args.action);
            return action(args.action);
        },
        LuX: 'icon',
        DEFAULT_TRANSLATE_SERVICE_INSTANCE_LIST: ['google'],
        getSystemTargetLanguage: () => 'zh_cn',
    });
    assert.equal(ui.render(), null);
    await tick();
    const button = (label) =>
        ui.find(
            ui.render(),
            (node) =>
                node.type === 'button' && (node.props.children.includes(label) || node.props['aria-label'] === label)
        ).props;
    return { ...ui, calls, button };
}

test('existing profiles and dismissed first runs do not show the card', async () => {
    const ui = await setup(null);
    assert.equal(ui.render(), null);
    assert.deepEqual(ui.calls, []);
    const onboarding = await setup(shortcuts);
    await onboarding.button('common.close').onClick();
    assert.deepEqual(onboarding.calls, ['dismiss']);
    assert.equal(onboarding.render(), null);
});

test('only registered shortcuts are displayed and broken bindings link to the editor without registering', async () => {
    const ui = await setup({ ...shortcuts, selection: null, trusted: false });
    const rendered = JSON.stringify(ui.render());
    assert.match(rendered, /Alt\+Shift\+K/);
    assert.doesNotMatch(rendered, /Alt\+T/);
    assert.match(rendered, /quick_start.unavailable/);
    assert.match(rendered, /hotkey.permission_needed/);
    assert.match(rendered, /quick_start.google/);
    assert.match(rendered, /languages.zh_cn/);
    assert.deepEqual(ui.calls, []);
    ui.button('config.hotkey.title').onClick();
    assert.deepEqual(ui.calls, ['/hotkey']);
});

test('device-only mode is explicit and never suggests a cloud default', async () => {
    const ui = await setup(shortcuts, { privacy_mode: 'device_only', translate_target_language: 'en' });
    const rendered = JSON.stringify(ui.render());
    assert.match(rendered, /models.device_only/);
    assert.doesNotMatch(rendered, /quick_start.google/);
    assert.deepEqual(ui.calls, []);
    await ui.button('config.quick_start.example').onClick();
    assert.deepEqual(ui.calls, ['sample_zh']);
});

test('overlapping actions dispatch once and failures allow retry without hiding the card', async () => {
    let fail;
    const ui = await setup(
        shortcuts,
        {},
        () =>
            new Promise((_, reject) => {
                fail = reject;
            })
    );
    const sample = ui.button('config.quick_start.example');
    const pending = sample.onClick();
    await sample.onClick();
    assert.deepEqual(ui.calls, ['sample']);
    assert.equal(ui.button('common.close').disabled, true);
    fail(new Error('IPC'));
    await pending;
    assert.match(JSON.stringify(ui.render()), /quick_start.failed/);
    const retry = ui.button('config.hotkey.input_translate').onClick();
    fail(new Error('IPC'));
    await retry;
    assert.deepEqual(ui.calls, ['sample', 'input']);
});

test('native startup captures profile before defaults and opens settings after hotkey registration', async () => {
    const main = await readFile('src-tauri/src/main.rs', 'utf8');
    const init = await readFile('src-tauri/src/config.rs', 'utf8');
    assert.match(init, /let new_profile = [\s\S]+?try_exists\(\)[\s\S]+?LEGACY_IDENTIFIER[\s\S]+?try_exists\(\)/);
    assert.match(
        main,
        /new_profile && first_run[\s\S]+register_shortcut\("all"\)[\s\S]+if first_run \{\s+config_window/
    );
    const bindings = await readFile('src-tauri/src/hotkey.rs', 'utf8');
    for (const key of ['selection', 'clipboard'])
        assert.ok(bindings.includes(`registered_accelerator("hotkey_${key}_translate")`));
    assert.match(bindings, /accessibility_permission\(false\)/);
    assert.match(bindings, /"sample" => crate::window::text_translate/);
    assert.match(bindings, /"input" => input_translate\(\)/);
});

test('all 21 UI languages resolve the guide and all targets through the real fallback chains', async () => {
    const { default: i18next } = await import('i18next');
    const setup = await readFile('src/i18n/index.jsx', 'utf8');
    const i18n = i18next.createInstance();
    const en = JSON.parse(await readFile('src/i18n/locales/en_US.json', 'utf8'));
    const load = async (path) => ({ default: JSON.parse(await readFile('src/i18n/' + path, 'utf8')) });
    const body = setup
        .slice(setup.indexOf('export const locales'))
        .replace('export const', 'const')
        .replaceAll('import(', 'load(')
        .replace('.use(initReactI18next)', '')
        .replace('export default i18n;', 'return locales;');
    const locales = new Function('i18n', 'en_US', 'load', body)(i18n, en, load);
    assert.deepEqual(Object.keys(i18n.store.data), ['en']);
    const card = await readFile('src/window/Config/pages/General/QuickStart.jsx', 'utf8');
    const keys = [...card.matchAll(/\bt\('([^']+)'/g)].map((m) => m[1]);
    const target = (await readFile('src/utils/language.ts', 'utf8')).split('languageList = [')[1].split(']')[0];
    for (const [, lang] of target.matchAll(/'(\w+)'/g)) keys.push('languages.' + lang);
    assert.equal(Object.keys(locales).length, 21);
    assert.ok(keys.length > 35);
    for (const lng of Object.keys(locales)) {
        await i18n.changeLanguage(lng);
        assert.ok(i18n.hasResourceBundle(lng, 'translation'), lng);
        for (const key of keys) assert.ok(i18n.exists(key) && i18n.t(key).trim(), lng + ' missing ' + key);
    }
});
