import test from 'node:test';
import assert from 'node:assert/strict';
import { configuredPlugins, instanceConfigs, readyPrefix } from '../src/window/Translate/startup.js';

test('no scans for builtins, even with 50 unrelated plugins or unreadable directory', async () => {
    let calls = 0;
    const directory = Array.from({ length: 50 }, (_, i) => 'plugin' + i);
    const lookup = async (type, id) => {
        calls++;
        if (directory.includes(id)) return { language: { en: 'en' } };
        throw Error('broken');
    };
    assert.deepEqual(await configuredPlugins('translate', ['google', 'plugin..'], lookup), {});
    assert.equal(calls, 0);
    assert.deepEqual(await configuredPlugins('translate', ['plugin4@a', 'plugin4@b', 'pluginLost'], lookup), {
        plugin4: { language: { en: 'en' } },
        pluginLost: null,
    });
    assert.equal(calls, 2);
});
test('unresolved plugin cannot promote a later engine or delay an earlier one', () => {
    assert.deepEqual(readyPrefix(['plugin4', 'google'], {}), []);
    assert.deepEqual(readyPrefix(['google', 'plugin4'], {}), ['google']);
    assert.deepEqual(readyPrefix(['plugin4', 'google'], { plugin4: null }), ['plugin4', 'google']);
});
test('batch unique instances before waiting and preserve key associations', async () => {
    const resolvers = {};
    const result = instanceConfigs(
        [['a', 'b'], ['a']],
        (key) =>
            new Promise((resolve) => {
                assert.ok(!resolvers[key]);
                resolvers[key] = resolve;
            })
    );
    resolvers.b(null);
    resolvers.a({ enabled: true });
    assert.deepEqual(await result, { a: { enabled: true }, b: {} });
});

test('dictionary details start only once on request and expire with the source', async () => {
    const { detailsOnce } = await import('../src/utils/supplementTranslation.js');
    const request = new AbortController();
    let calls = 0;
    const trigger = detailsOnce(request.signal, () => calls++);
    assert.equal(calls, 0);
    trigger();
    trigger();
    assert.equal(calls, 1);
    const stale = detailsOnce(request.signal, () => calls++);
    request.abort();
    stale();
    assert.equal(calls, 1);
});
test('cancelled before dispatch and discarded replies are not network cancellations', async () => {
    const { readFile } = await import('node:fs/promises');
    const code = (await readFile('src/utils/fetchWithTimeout.js', 'utf8'))
        .replace(/^(?:import|export \{).*$/gm, '')
        .replaceAll('export ', '');
    let calls = 0;
    const request = new AbortController();
    const { fetchWithTimeout, requestOutcomes } = new Function(
        'checkPolicy',
        'tauriFetch',
        code + ';return {fetchWithTimeout,requestOutcomes}'
    )(
        async () => {},
        async (_, options) => {
            calls++;
            assert.equal('signal' in options, false);
            request.abort();
            return 'expired';
        }
    );
    const opts = { signal: request.signal };
    await assert.rejects(fetchWithTimeout('mock', opts), { name: 'AbortError' });
    await assert.rejects(fetchWithTimeout('mock', opts), { name: 'AbortError' });
    assert.equal(calls, 1);
    assert.deepEqual(requestOutcomes(), { prevented: 1, discarded: 1, transportAborted: 0 });
});
