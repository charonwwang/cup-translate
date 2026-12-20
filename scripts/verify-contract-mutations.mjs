// Run from the project root. Substitute one module at a time in a child
// process's stdin, leaving the workspace, user settings and network untouched.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const source = readFileSync('src/utils/requestCache.js', 'utf8');
const suite = readFileSync('tests/request-cache-contract.test.mjs', 'utf8').replace(
    '../src/utils/requestPolicy.js',
    pathToFileURL('src/utils/requestPolicy.js').href
);

function cacheInput(code) {
    const module = 'data:text/javascript;base64,' + Buffer.from(code).toString('base64');
    const input = suite.replace('../src/utils/requestCache.js', module);
    assert.notEqual(input, suite, 'cache import not found');
    return input;
}

function run(input, pattern = '.') {
    const result = spawnSync(
        process.execPath,
        ['--input-type=module', '--test-reporter=tap', '--test-name-pattern', pattern],
        {
            input,
            encoding: 'utf8',
            timeout: 15000,
        }
    );
    if (result.error) throw result.error;
    const output = result.stdout + result.stderr;
    assert.match(output, /# tests [1-9]/, output);
    return { status: result.status, output };
}

const baseline = run(cacheInput(source));
assert.equal(baseline.status, 0, baseline.output);
console.log('PASS unmodified cache');
const cases = [
    ['inclusive TTL', 'hit.expires > now()', 'hit.expires >= now()', '^TTL', 'TTL elapsed=10'],
    ['share across signals', 'entry.signal === signal', 'true', 'owners AB$', 'dispatch owners: AB'],
    ['share across keys', 'entry.key === key', 'true', '^different keys', 'distinct pending keys'],
    ['disable coalescing', 'entry.key === key', 'false', 'owners AA$', 'dispatch owners: AA'],
    ['publish after cancellation', 'if (signal?.aborted)', 'if (false)', '^a late aborted', 'late abort must reject'],
    ['retain settled work', 'pending.delete(entry)', 'false', '^one owner failing', 'failed owner cleanup'],
    [
        'exceed pending bound',
        'pending.size < capacity',
        'pending.size <= capacity',
        '^pending capacity',
        'bounded overflow',
    ],
    ['FIFO instead of LRU', 'values.delete(key);\n            values.set(key, hit);', '', '^LRU', 'history trace'],
];
function detect(name, input, pattern, assertion) {
    const result = run(input, pattern);
    assert.equal(result.status, 1, `${name} survived or failed unexpectedly\n${result.output}`);
    assert.ok(
        result.output
            .split(/^not ok /m)
            .slice(1)
            .some((failure) => failure.includes('ERR_ASSERTION') && failure.includes(assertion)),
        `${name}: missing expected assertion failure\n${result.output}`
    );
    console.log(`DETECTED ${name} (${assertion})`);
}
for (const [name, from, to, pattern, assertion] of cases) {
    assert.equal(source.split(from).length, 2, 'expected one mutation site for ' + name);
    detect(name, cacheInput(source.replace(from, to)), pattern, assertion);
}

const component = readFileSync('src/window/Translate/components/TargetArea/index.jsx', 'utf8');
const dispatchSuite = readFileSync('tests/translation-early-exit.test.mjs', 'utf8').replace(
    '../src/utils/supplementTranslation.js',
    pathToFileURL('src/utils/supplementTranslation.js').href
);
function dispatchInput(code) {
    const input = dispatchSuite.replace(
        /const source = await readFile\([^\n]+;/,
        () => 'const source = ' + JSON.stringify(code) + ';'
    );
    assert.notEqual(input, dispatchSuite, 'component load not found');
    return input;
}
const dispatchBaseline = run(dispatchInput(component));
assert.equal(dispatchBaseline.status, 0, dispatchBaseline.output);
console.log('PASS unmodified dispatch');
const leak = component.replace(/(if \(!status.installed\) \{\s*)clearTimeout\(timeout\);/, '$1');
assert.notEqual(leak, component);
detect('leak skip timer', dispatchInput(leak), '^missing local model', 'terminal state leaked its request timer');
const late = component.replace(/if \(activeRequest.current !== id \|\| signal.aborted\) return;(?=\s*func\()/, '');
assert.notEqual(late, component);
detect(
    'dispatch stale plugin',
    dispatchInput(late),
    '^plugin must not',
    'obsolete translation dispatched after timeout'
);
detect(
    'dispatch superseded plugin',
    dispatchInput(late),
    '^replacing a pending',
    'superseded plugin invocation started'
);
