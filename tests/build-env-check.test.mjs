import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { promisify } from 'node:util';
import test from 'node:test';
import { hostBash } from './helpers/hostBash.mjs';

const run = promisify(execFile);
const script = 'scripts/check-linux-build-env.sh';
const required = ['cargo', 'rustc', 'node', 'pnpm', 'cc', 'cmake'];

/**
 * 背景：`scripts/check-linux-build-env.sh` 是 CLAUDE.md §9 要求的第一步
 * （「接到任务后建议顺序：1. bash scripts/check-linux-build-env.sh」）。
 *
 * 但它原本**没有任何平台判断**，§2/§3 检查的是 Linux 专有的 WebKitGTK 兼容层
 * （CLAUDE.md §2 坑 2 / docs/BUILD.md §3.2）。于是任何人在 macOS 上按文档
 * 第一步执行，都会看到「10 项通过，13 项失败」并 exit 1——而这些缺项在当前
 * 平台上根本无法修复，也不影响构建，纯属误导。
 *
 * 下面把「非 Linux 平台不把 Linux 专项检查判为失败」钉成回归护栏。
 */

// Keep the repository checks (lockfile, allowBuilds, identifier, updater) real.
// Supply known tool availability so this branch runs even on Linux CI or a
// frontend-only development machine. Do not install or alter host tools.
const fixture = `
    uname() { echo Darwin; }
    cargo() { echo fixture; }
    rustc() { echo fixture; }
    node() { echo fixture; }
    pnpm() { echo fixture; }
    cc() { [[ "$1" == --version ]] && echo fixture; }
    cmake() { echo fixture; }
    command() {
        if [[ "$1" == -v && ( "$2" == pkg-config || "$2" == "$missing" ) ]]; then return 1; fi
        builtin command "$@"
    }
    missing=$2
    source "$1"
`;

async function runScript(args = [script]) {
    try {
        const { stdout } = await run(hostBash, args);
        return { code: 0, stdout };
    } catch (e) {
        if (typeof e.code !== 'number') throw e;
        return { code: e.code, stdout: e.stdout + e.stderr };
    }
}

const runFixture = (missing = '') => runScript(['-c', fixture, 'test-env', script, missing]);

test('the env check skips Linux-only sections instead of failing them off-Linux', async () => {
    const source = await readFile(script, 'utf8');

    // 必须有平台判断，且 §2/§3 受它控制
    assert.match(source, /uname\s+-s/, 'the script must detect the host platform');
    const section2 = source.slice(source.indexOf('== 2. pkg-config'));
    const section3 = source.slice(source.indexOf('== 3. 链接库'));
    assert.match(section2.slice(0, 400), /is_linux/, 'the pkg-config section must be gated on Linux');
    assert.match(section3.slice(0, 400), /is_linux/, 'the linkage section must be gated on Linux');
});

test('off-Linux the script does not blame the host for missing Linux libraries', async () => {
    const { code, stdout } = process.platform === 'linux' ? await runFixture() : await runScript();

    // 关键的误导性输出不该再出现：不能说「缺 webkit2gtk 请去修」
    assert.doesNotMatch(
        stdout,
        /✗.*webkit2gtk/,
        'off-Linux the script must not report webkit2gtk as a missing requirement to fix'
    );
    assert.match(stdout, /跳过/, 'off-Linux the Linux-only checks should be reported as skipped');

    // Keep the original host readiness requirement in addition to the deterministic fixtures.
    assert.equal(code, 0, stdout);
    assert.doesNotMatch(stdout, /✗/);
});

test('off-Linux the script exits 0 when no cross-platform check fails', async () => {
    const { code, stdout } = await runFixture();
    assert.equal(code, 0, `the env check should succeed off-Linux, got exit ${code}:\n${stdout}`);
    assert.doesNotMatch(stdout, /✗/, `no check should fail off-Linux:\n${stdout}`);
    for (const tool of required) assert.ok(stdout.includes(`${tool}: fixture`));
    assert.match(stdout, /跳过 9 项 pkg-config/);
    assert.match(stdout, /跳过 3 项链接检查/);
    assert.match(stdout, /Darwin 的构建环境未被本脚本检查/);
});

test('a missing required tool must still fail the off-Linux check', async () => {
    const { code, stdout } = await runFixture('cmake');
    assert.equal(code, 1, stdout);
    assert.match(stdout, /✗.*cmake 未安装/);
    assert.match(stdout, /1 项失败/);
    assert.doesNotMatch(stdout, /✗.*webkit2gtk/);
});

test('the script reports which platform it checked', async () => {
    const source = await readFile(script, 'utf8');
    // 结尾必须说明「本平台的构建环境是否真的被覆盖」，避免读者误以为
    // macOS 上通过就等于 Linux 构建环境也没问题
    assert.match(source, /未被本脚本检查|全部/, 'the summary must state the platform coverage');
});

test('the script is syntactically valid bash', async () => {
    await run(hostBash, ['-n', script]);
});
