import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import test from 'node:test';
import { hostBash } from './helpers/hostBash.mjs';

test('Windows build dependency includes the corrected Win32 constant types', async () => {
    const lock = await readFile('src-tauri/Cargo.lock', 'utf8');
    const version = lock.match(/name = "find-msvc-tools"\nversion = "([^"]+)"/)[1];
    assert.equal(version, '0.1.14', '0.1.13 exposes FILE_ATTRIBUTE_TEMPORARY as i32 and breaks cc on Windows');
});

test('Linux build refreshes package indexes strictly and installs native CMake dependencies', async () => {
    const dockerfile = await readFile('.github/actions/build-for-linux/Dockerfile', 'utf8');
    const entrypoint = await readFile('.github/actions/build-for-linux/entrypoint.sh', 'utf8');
    assert.match(dockerfile, /FROM rust:bookworm/);
    assert.match(entrypoint, /APT::Update::Error-Mode=any/);
    assert.match(entrypoint, /cmake pkg-config file/);
    for (const script of ['.github/actions/build-for-linux/entrypoint.sh', '.github/actions/build.sh']) {
        const result = spawnSync(hostBash, ['-n', script], { encoding: 'utf8' });
        assert.equal(result.status, 0, result.stderr);
    }
});

test('Linux cross builds keep target libraries out of native build scripts', async () => {
    const source = await readFile('.github/actions/build-for-linux/entrypoint.sh', 'utf8');
    const selection = source.slice(
        source.indexOf('if [ "$INPUT_TARGET"'),
        source.indexOf('# Tauri 1 uses the 4.0 pkg-config names')
    );
    assert.ok(selection.startsWith('if [ "$INPUT_TARGET"'));
    for (const [target, arch] of [
        ['armv7-unknown-linux-gnueabihf', 'arm-linux-gnueabihf'],
        ['i686-unknown-linux-gnu', 'i386-linux-gnu'],
    ]) {
        const result = spawnSync(
            hostBash,
            [
                '-c',
                `
            set -eu
            dpkg() { :; }
            apt-get() { :; }
            export PKG_CONFIG_PATH=/host
            ${selection}
            echo "$PKG_CONFIG_PATH"
            printenv PKG_CONFIG_LIBDIR_${target.replaceAll('-', '_')} || true
        `,
            ],
            { encoding: 'utf8', env: { ...process.env, INPUT_TARGET: target } }
        );
        assert.equal(result.status, 0, result.stderr);
        assert.deepEqual(result.stdout.trim().split(/\r?\n/), [
            '/host',
            '/usr/lib/' + arch + '/pkgconfig:/usr/share/pkgconfig',
        ]);
    }
});

test('Tauri tray lookup sees cross libraries while host OpenSSL still uses native paths', async () => {
    const path = '.github/actions/build-for-linux/tray/pkg-config';
    const wrapper = await readFile(path, 'utf8');
    const source = await readFile('.github/actions/build.sh', 'utf8');
    assert.match(source, /build-for-linux\/tray/);
    for (const [args, expected] of [
        ['--libs-only-L ayatana-appindicator3-0.1', '/target'],
        ['--libs-only-L openssl', '/host'],
        ['--libs gtk+-3.0', '/host'],
    ]) {
        const result = spawnSync(
            hostBash,
            ['-c', 'exec() { printf "%s" "$PKG_CONFIG_LIBDIR"; }\n' + wrapper, 'pkg-config', ...args.split(' ')],
            { encoding: 'utf8', env: { ...process.env, PKG_CONFIG_LIBDIR: '/host', CUP_TRAY_LIBDIR: '/target' } }
        );
        assert.equal(result.status, 0, result.stderr);
        assert.equal(result.stdout, expected);
    }
});

test('desktop verification builds installers without granting publication permissions or signing secrets', async () => {
    const workflow = await readFile('.github/workflows/build-desktop.yml', 'utf8');
    assert.match(workflow, /contents: read/);
    assert.doesNotMatch(workflow, /contents: write|secrets\.|action-gh-release/);
    for (const target of [
        'x86_64-pc-windows-msvc',
        'i686-pc-windows-msvc',
        'aarch64-pc-windows-msvc',
        'x86_64-unknown-linux-gnu',
        'i686-unknown-linux-gnu',
        'aarch64-unknown-linux-gnu',
        'armv7-unknown-linux-gnueabihf',
        'aarch64-apple-darwin',
        'x86_64-apple-darwin',
    ])
        assert.ok(workflow.includes(target));
});

test('ARMv7 remains verification-only and is never published', async () => {
    const directory = '.github/workflows';
    for (const file of (await readdir(directory)).filter((name) => /\.ya?ml$/.test(name))) {
        const workflow = await readFile(`${directory}/${file}`, 'utf8');
        if (file === 'build-desktop.yml') {
            assert.match(workflow, /BUILD_VERIFY_ONLY: 'true'/);
            assert.doesNotMatch(workflow, /secrets\.|contents: write|action-gh-release/);
            continue;
        }
        assert.doesNotMatch(workflow, /armv7-unknown-linux-gnueabihf/, `${file} must not build ARMv7 on x64 runners`);
    }
});

test('pnpm is pinned to the version used by every workflow', async () => {
    const pkg = JSON.parse(await readFile('package.json', 'utf8'));
    assert.equal(pkg.packageManager, 'pnpm@12.10.1');
    assert.equal(pkg.pnpm, undefined, 'pnpm 12 rejects the legacy package.json pnpm field');
    for (const file of [
        '.github/workflows/build-desktop.yml',
        '.github/workflows/release-desktop.yml',
        '.github/workflows/package.yml',
        '.github/workflows/macos-release.yml',
    ]) {
        const workflow = await readFile(file, 'utf8');
        assert.match(workflow, /pnpm\/action-setup@v4/);
        assert.match(workflow, /version: 12\.10\.1/);
        assert.doesNotMatch(workflow, /version: 9\b/);
    }
});

test('Linux container build installs the same pnpm as package.json', async () => {
    const pkg = JSON.parse(await readFile('package.json', 'utf8'));
    const pinned = pkg.packageManager;
    const entrypoint = await readFile('.github/actions/build-for-linux/entrypoint.sh', 'utf8');
    assert.match(entrypoint, /npm install -g pnpm@\S+/);
    assert.ok(entrypoint.includes(`npm install -g ${pinned}`), `entrypoint must install ${pinned}`);
    assert.doesNotMatch(entrypoint, /pnpm@9\b/, 'pnpm 9 cannot freeze-install the pnpm 12 lockfile');
});

test('unsupported native-model platforms retain IPC commands without compiling the unsupported CTranslate2 backend', async () => {
    const cargo = await readFile('src-tauri/Cargo.toml', 'utf8');
    const main = await readFile('src-tauri/src/main.rs', 'utf8');
    const stub = await readFile('src-tauri/src/local_mt_unsupported.rs', 'utf8');
    assert.match(
        cargo,
        /\[target\.'cfg\(any\(target_arch = "x86_64", all\(target_arch = "aarch64", not\(windows\)\)\)\)'\.dependencies\]\s*ct2rs/
    );
    assert.match(main, /path = "local_mt_unsupported.rs"/);
    for (const name of [
        'local_mt_model_status',
        'local_mt_download_model',
        'local_mt_delete_model',
        'local_mt_unload_model',
        'local_mt_translate',
    ])
        assert.ok(stub.includes(`pub async fn ${name}`));
    assert.match(stub, /"supported":false/);
    assert.match(stub, /Err\(UNSUPPORTED.into\(\)\)/);
});

test('Linux build selects a Node runtime executable on its native host', async () => {
    const source = await readFile('.github/actions/build-for-linux/entrypoint.sh', 'utf8');
    const selection = source.slice(source.indexOf('case "$(uname -m)"'), source.indexOf('wget '));
    for (const [host, expected] of [
        ['x86_64', 'x64'],
        ['aarch64', 'arm64'],
        ['arm64', 'arm64'],
    ]) {
        const result = spawnSync(
            hostBash,
            [
                '-c',
                `uname() { echo "$BUILD_TEST_HOST"; }; ${selection}
echo "$node_arch"`,
            ],
            {
                encoding: 'utf8',
                env: { ...process.env, BUILD_TEST_HOST: host },
            }
        );
        assert.equal(result.status, 0, result.stderr);
        assert.equal(result.stdout.trim(), expected);
    }
    const unsupported = spawnSync(hostBash, ['-c', `uname() { echo unsupported; }; ${selection}`], {
        encoding: 'utf8',
    });
    assert.equal(unsupported.status, 1);
    assert.match(unsupported.stderr, /Unsupported build host architecture/);
    assert.match(source, /file clang libclang-dev/);
});

test('release builds native ARM64 Linux tools and uses consistent Windows CRT', async () => {
    const workflow = await readFile('.github/workflows/release-desktop.yml', 'utf8');
    assert.match(workflow, /target: aarch64-unknown-linux-gnu\s+arch: arm64\s+os: ubuntu-24.04-arm/);
    assert.match(workflow, /ESPEAK_STATIC_CRT: '1'/);
    assert.match(workflow, /Run native Windows Rust regression tests/);
    assert.match(workflow, /needs: \[macos, windows, linux\]/);
});

test('eSpeak host and target tools can compile phonemes under long CI paths', async () => {
    const cargo = await readFile('.cargo/config.toml', 'utf8');
    assert.match(cargo, /\[env\]\s+CFLAGS = \{ value = "-DN_PATH_HOME=4096", force = false \}/);
    const failingPath =
        '/Users/runner/work/cup-translate/cup-translate/src-tauri/target/aarch64-apple-darwin/release/build/espeak-rs-sys-3ece65f6d5c6cc44/out/build/espeak-ng-data/../phsource/r3/r_trill_short';
    assert.ok(failingPath.length > 160 + 20);
    assert.ok(failingPath.length < 4096);
});

test('macOS compilation and installer metadata allow the C++ filesystem dependency', async () => {
    const config = JSON.parse(await readFile('src-tauri/tauri.conf.json', 'utf8'));
    assert.equal(config.tauri.bundle.macOS.minimumSystemVersion, '10.15');
    const workflow = await readFile('.github/workflows/release-desktop.yml', 'utf8');
    assert.match(workflow, /MACOSX_DEPLOYMENT_TARGET: '10.15'/);
});

test('all embedded MSVC engines use the same static runtime as CTranslate2', async () => {
    const cargo = await readFile('.cargo/config.toml', 'utf8');
    assert.match(cargo, /target-feature=\+crt-static/);
    for (const engine of ['LLAMA', 'ESPEAK']) {
        assert.ok(cargo.includes(`${engine}_STATIC_CRT = { value = "1", force = false }`));
    }
});

test('modern CMake targets explicitly select MT before the full release build starts', async () => {
    const config = await readFile('.cargo/config.toml', 'utf8');
    assert.match(config, /CMAKE_MSVC_RUNTIME_LIBRARY = \{ value = "MultiThreaded", force = false \}/);
    const workflow = await readFile('.github/workflows/release-desktop.yml', 'utf8');
    assert.equal((workflow.match(/needs: \[preflight, windows-runtime\]/g) || []).length, 3);
    assert.match(workflow, /node packaging\/check-msvc-crt\.mjs/);
    const cmake = await readFile('packaging/msvc-crt-smoke/CMakeLists.txt', 'utf8');
    assert.match(cmake, /MSVC_RUNTIME_LIBRARY MultiThreaded/);
    assert.match(cmake, /target_link_libraries\(crt_contract PRIVATE model_candidate\)/);
});

test('ARMv7 cross linker receives the private WebKit directory without changing host Rust flags', async () => {
    const code = await readFile('.github/actions/build-for-linux/entrypoint.sh', 'utf8');
    const setup = code.slice(
        code.indexOf('ln -s "/usr/lib/$multiarch/libsoup-3.0.so.0"'),
        code.lastIndexOf('bash .github/actions/build.sh')
    );
    for (const target of ['armv7-unknown-linux-gnueabihf', 'x86_64-unknown-linux-gnu']) {
        const result = spawnSync(
            hostBash,
            [
                '-c',
                [
                    'set -eu',
                    'ln() { :; }',
                    'multiarch=test',
                    'compat_dir=/private/fixture',
                    'unset RUSTFLAGS CARGO_TARGET_ARMV7_UNKNOWN_LINUX_GNUEABIHF_RUSTFLAGS',
                    setup,
                    'echo "host=$' + '{RUSTFLAGS:-}"',
                    'echo "arm=$' + '{CARGO_TARGET_ARMV7_UNKNOWN_LINUX_GNUEABIHF_RUSTFLAGS:-}"',
                ].join('\n'),
            ],
            { encoding: 'utf8', env: { ...process.env, INPUT_TARGET: target } }
        );
        assert.equal(result.status, 0, result.stderr);
        assert.deepEqual(result.stdout.trim().split(/\r?\n/), [
            'host=',
            target.startsWith('armv7') ? 'arm=-Lnative=/private/fixture' : 'arm=',
        ]);
    }
});

test('Tauri armhfp RPM maps to a 32-bit hard-float target for the WebKit dependency rewrite', async () => {
    const script = await readFile('packaging/fix-rpm-webkit.sh', 'utf8');
    const select = script.slice(script.indexOf('case "$arch"'), script.indexOf('# Independently verify'));
    const result = spawnSync(hostBash, ['-c', 'set -eu\narch=armhfp\n' + select + '\necho "$arch|$suffix"'], {
        encoding: 'utf8',
    });
    assert.equal(result.status, 0, result.stderr);
    assert.equal(result.stdout.trim(), 'armv7hl|');
});
