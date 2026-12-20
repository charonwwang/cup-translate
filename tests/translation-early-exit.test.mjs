import { detailsOnce } from '../src/utils/supplementTranslation.js';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

// Exercise the actual dispatch closure with controlled plugin / model IPC and deadlines.
const source = await readFile('src/window/Translate/components/TargetArea/index.jsx', 'utf8');
const start = source.indexOf('function invokeOnce(');
const end = source.indexOf('// handle tts speak', start);
assert.ok(start >= 0 && end > start);

function fixture(service, { configured = true, supported = true, load, onDemand = false, response = 'bonjour' } = {}) {
    const timers = new Set();
    const ui = { error: '', skipped: false, loading: false, results: [] };
    const calls = [];
    const language = supported ? { en: 'en', fr: 'fr' } : { en: 'en' };
    const dispatch = async (text) => {
        calls.push(text);
        return response;
    };
    let id = 0;
    const env = {
        activeRequest: { current: null },
        requestController: { current: null },
        nanoid: () => ++id,
        setTimeout(fn) {
            timers.add(fn);
            return fn;
        },
        clearTimeout: (fn) => timers.delete(fn),
        sourceText: 'hello',
        sourceLanguage: 'en',
        activeSourceLanguage: 'en',
        targetLanguage: 'fr',
        glossary: {},
        matchGlossary: () => [],
        checkGlossary: () => [],
        translationResultToText: (v) => v,
        setTermChecks() {},
        setHide() {},
        setError: (v) => (ui.error = v),
        setSkipped: (v) => (ui.skipped = v),
        setIsLoading: (v) => (ui.loading = v),
        setResult: (v) => ui.results.push(v),
        t: (key) => key,
        info() {},
        primary: true,
        historyDisable: true,
        autoCopy: 'disable',
        clipboardMonitor: false,
        currentTranslateServiceInstanceKey: service,
        serviceInstanceConfigMap: { [service]: { dictionary_on_demand: onDemand } },
        getServiceName: (key) => key,
        whetherPluginService: () => service === 'plugin',
        isServiceConfigured: () => configured,
        resolveLocalModel: () => 'en-fr',
        invoke: load ?? (async () => ({ installed: false })),
        pluginList: { translate: { plugin: { language } } },
        invoke_plugin: async () => {
            await load();
            return [dispatch, {}];
        },
        builtinServices: {
            [service]: {
                Language: language,
                translate: dispatch,
                supplement: service === 'google' ? dispatch : undefined,
            },
        },
        detailsOnce,
        setDetailsAction(fn) {
            if (fn) ui.trigger = fn();
        },
        supplementTranslation() {
            calls.push('details');
        },
    };
    const run = new Function(...Object.keys(env), `${source.slice(start, end)};return translate;`)(
        ...Object.values(env)
    );
    const expire = () => {
        for (const fire of [...timers]) fire();
    };
    return { run, timers, calls, ui, expire };
}

for (const [name, service, options, error] of [
    ['missing configuration', 'google', { configured: false }],
    ['missing local model', 'local_mt', {}],
    ['unsupported built-in language', 'google', { supported: false }, 'common.language_not_supported'],
    ['unsupported plugin language', 'plugin', { supported: false }, 'common.language_not_supported'],
    ['plugin load failure', 'plugin', { load: () => Promise.reject(Error('load failed')) }, 'Error: load failed'],
]) {
    test(`${name} leaves no deadline that could replace the original status`, async () => {
        const f = fixture(service, options);
        await f.run();
        assert.deepEqual(f.calls, []);
        assert.equal(f.timers.size, 0, 'terminal state leaked its request timer');
        f.expire();
        assert.deepEqual(f.ui, { error: error ?? '', skipped: !error, loading: false, results: [] });
    });
}

for (const service of ['plugin', 'local_mt']) {
    test(`${service} must not dispatch after its prerequisite times out`, async () => {
        const pending = Promise.withResolvers();
        const f = fixture(service, { load: () => pending.promise });
        const job = f.run();
        assert.equal(f.timers.size, 1);
        f.expire();
        assert.match(f.ui.error, /timed out/);
        if (service === 'plugin') pending.resolve();
        else pending.reject(Error('status unavailable'));
        await job;
        assert.deepEqual(f.calls, [], 'obsolete translation dispatched after timeout');
        assert.equal(f.ui.loading, false);
        assert.equal(f.timers.size, 0);
    });
}

test('replacing a pending plugin load allows only the latest dispatch', async () => {
    const first = Promise.withResolvers();
    const second = Promise.withResolvers();
    const loads = [first, second];
    const f = fixture('plugin', { load: () => loads.shift().promise });
    const previous = f.run();
    const current = f.run();
    first.resolve();
    await previous;
    assert.deepEqual(f.calls, [], 'superseded plugin invocation started');
    assert.equal(f.timers.size, 1, 'new request must retain its deadline');
    second.resolve();
    await current;
    assert.deepEqual(f.calls, ['hello']);
    assert.deepEqual(f.ui.results, ['bonjour']);
    assert.equal(f.timers.size, 0);
});

test('live local translation still runs after a transient status check error', async () => {
    const f = fixture('local_mt', { load: () => Promise.reject(Error('status unavailable')) });
    await f.run();
    assert.deepEqual(f.calls, ['hello']);
    assert.deepEqual(f.ui.results, ['bonjour']);
    assert.equal(f.timers.size, 0);
});

test('Google details are automatic by default and optional per instance', async () => {
    const response = { sourceText: 'hello', sourceLanguage: 'en', sentence: [] };
    for (const onDemand of [true, false]) {
        const f = fixture('google', { onDemand, response });
        await f.run();
        await new Promise((resolve) => setImmediate(resolve));
        assert.deepEqual(f.calls, onDemand ? ['hello'] : ['hello', 'details']);
        if (onDemand) {
            const stale = f.ui.trigger;
            await f.run();
            await new Promise((resolve) => setImmediate(resolve));
            stale();
            f.ui.trigger();
            f.ui.trigger();
            assert.deepEqual(f.calls, ['hello', 'hello', 'details']);
        }
    }
});
