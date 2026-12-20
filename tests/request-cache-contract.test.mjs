import assert from 'node:assert/strict';
import test from 'node:test';
import { readFile } from 'node:fs/promises';
import { createRequestCache } from '../src/utils/requestCache.js';
import { assertPolicy, RequestScope } from '../src/utils/requestPolicy.js';

test('TTL starts at completion and hits do not extend it', async () => {
    for (const elapsed of [9, 10, 11]) {
        let now = 0;
        const cached = createRequestCache({ ttl: 10, now: () => now });
        const result = Promise.withResolvers();
        const initial = cached('key', () => result.promise);
        await Promise.resolve();
        now = 25;
        result.resolve('original');
        await initial;
        now += 8;
        assert.equal(await cached('key', () => 'premature refresh'), 'original');
        now = 25 + elapsed;
        assert.equal(await cached('key', () => 'new'), elapsed < 10 ? 'original' : 'new', `TTL elapsed=${elapsed}`);
    }
});

// All calls arrive before any task settles. The oracle partitions the input
// by first occurrence of the owner, independently of how pending work is stored.
async function compareOwners(trace, reverse) {
    const cached = createRequestCache();
    const signals = { A: new AbortController().signal, B: new AbortController().signal };
    const tasks = [];
    const results = [...trace].map((owner) =>
        cached(
            'same',
            () => {
                const task = Promise.withResolvers();
                tasks.push({ owner, task });
                return task.promise;
            },
            signals[owner]
        )
    );
    await Promise.resolve();
    assert.deepEqual(
        tasks.map(({ owner }) => owner),
        [...new Set(trace)],
        `dispatch owners: ${trace}`
    );
    for (const { owner, task } of reverse ? tasks.reverse() : tasks) {
        task.resolve(owner);
        await Promise.resolve();
    }
    assert.deepEqual(await Promise.all(results), [...trace], `delivery: ${trace}`);
}

for (const trace of ['AA', 'AB', 'AAB', 'ABA', 'ABAB']) {
    test(`same key, overlapping owners ${trace}`, async () => compareOwners(trace, false));
}

function* words(alphabet, length) {
    if (!length) yield '';
    else for (const prefix of words(alphabet, length - 1)) for (const symbol of alphabet) yield prefix + symbol;
}

test('all A/B traces of length 1–5 match the owner partition with reverse completion', async () => {
    for (let length = 1; length <= 5; length++) {
        for (const trace of words('AB', length)) await compareOwners(trace, true);
    }
});

test('a late aborted success cannot replace a completed value or poison retries', async () => {
    const cached = createRequestCache();
    const first = new AbortController();
    const old = Promise.withResolvers();
    const pending = cached('x', () => old.promise, first.signal);
    await Promise.resolve();
    first.abort();
    assert.equal(await cached('x', () => 'current', new AbortController().signal), 'current');
    old.resolve('stale');
    await assert.rejects(pending, { name: 'AbortError' }, 'late abort must reject');
    assert.equal(await cached('x', () => 'miss'), 'current');
});

test('one owner failing releases its slot without detaching another owner', async () => {
    const cached = createRequestCache({ capacity: 2 });
    const a = new AbortController().signal;
    const b = new AbortController().signal;
    const first = Promise.withResolvers();
    const second = Promise.withResolvers();
    const left = cached('key', () => first.promise, a);
    const right = cached('key', () => second.promise, b);
    await Promise.resolve();
    first.reject(Error('offline'));
    await assert.rejects(left, /offline/);
    const repeated = cached('key', () => 'unexpected dispatch', b);
    const retry = cached('key', () => 'retried', a);
    second.resolve('second');
    assert.deepEqual(
        await Promise.allSettled([right, repeated, retry]),
        ['second', 'second', 'retried'].map((value) => ({ status: 'fulfilled', value })),
        'failed owner cleanup'
    );
});

test('pending capacity counts pairs, overflow cannot displace tracked work', async () => {
    const cached = createRequestCache({ capacity: 1 });
    const signals = { A: new AbortController().signal, B: new AbortController().signal };
    let calls = 0;
    const results = [...'ABBA'].map((name) => cached('same', () => ++calls, signals[name]));
    assert.deepEqual(await Promise.all(results), [1, 2, 3, 1], 'bounded overflow');
});

test('different keys never coalesce within a single cancellation scope', async () => {
    const cached = createRequestCache();
    const { signal } = new AbortController();
    const keys = ['en/zh', 'zh/en', 'en/zh'];
    let calls = 0;
    const results = keys.map((key) => cached(key, () => ++calls, signal));
    assert.deepEqual(await Promise.all(results), [1, 2, 1], 'distinct pending keys');
});

test('LRU and TTL match an access-history oracle for every five-step trace', async () => {
    // Three keys, a one-tick wait and a two-tick wait. A key survives iff
    // fewer than two other distinct keys were accessed since its last use.
    for (const trace of words('abc12', 5)) {
        let now = 0;
        let calls = 0;
        let expectedCalls = 0;
        const history = [];
        const cached = createRequestCache({ capacity: 2, ttl: 2, now: () => now });
        for (const key of trace) {
            if (key === '1' || key === '2') {
                now += Number(key);
                continue;
            }
            const last = history.findLastIndex((event) => event.key === key);
            const otherKeys = new Set(history.slice(last + 1).map((event) => event.key));
            const valid = last >= 0 && otherKeys.size < 2 && now - history[last].created < 2;
            const expected = valid ? history[last] : { key, created: now, value: ++expectedCalls };
            history.push(expected);
            assert.equal(await cached(key, () => ++calls), expected.value, `history trace ${trace}`);
        }
    }
});

test('guardService creates independent Google request scopes even when two UI calls share a controller', async () => {
    const runtime = (await readFile('src/utils/requestRuntime.js', 'utf8'))
        .replace(/^import .*;$/gm, '')
        .replace(/^export /gm, '');
    const guard = new Function('store', 'assertPolicy', 'RequestScope', `${runtime};return guardService`)(
        { get: async () => 'standard' },
        assertPolicy,
        RequestScope
    );
    const google = (await readFile('src/services/translate/google/index.jsx', 'utf8'))
        .replace(/^import .*;$/gm, '')
        .replace(/^export \*.*;$/gm, '')
        .replace(/^export /gm, '');
    const response = Promise.withResolvers();
    let calls = 0;
    const provider = new Function('fetch', 'createRequestCache', `${google}; return {translate}`)(() => {
        calls++;
        return response.promise;
    }, createRequestCache);
    const service = guard('translate', 'google', provider);
    const signal = new AbortController().signal;
    const call = () => service.translate('a phrase', 'en', 'zh', { signal });
    const pending = [call(), call()];
    await new Promise((resolve) => setImmediate(resolve));
    response.resolve({ ok: true, data: [[['译文']]] });
    assert.deepEqual(await Promise.all(pending), ['译文', '译文']);
    assert.equal(calls, 2, 'owners are distinct inside the service guard');
    assert.equal(await call(), '译文');
    assert.equal(calls, 2, 'completed values may still be shared');
});
