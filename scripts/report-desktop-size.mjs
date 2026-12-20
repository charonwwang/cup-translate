// Read-only. Each matrix runner reports its own files before upload.
import { existsSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

const target = process.argv[2];
if (!target || !/^[a-z0-9_]+(-[a-z0-9_]+)+$/.test(target)) throw new Error('Expected a Rust target triple');
const release = join('src-tauri', 'target', target, 'release');
const binary = target.includes('-windows-') ? 'cup-translate.exe' : 'cup-translate';
const bytes = (path) => statSync(path).size;
function files(dir) {
    return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
        const path = join(dir, entry.name);
        if (entry.isDirectory()) return files(path);
        return entry.isFile() ? [path] : [];
    });
}
const bundle = files(join(release, 'bundle'));
// The ad-hoc macOS workflow writes its DMG and updater directly to RELEASE_OUTPUT.
if (target.endsWith('-apple-darwin') && process.env.RELEASE_OUTPUT && existsSync(process.env.RELEASE_OUTPUT)) {
    bundle.push(...files(process.env.RELEASE_OUTPUT));
}
const packages = bundle.filter((path) => /\.(dmg|msi|deb|rpm|AppImage|zip|tar\.gz|exe)$/i.test(path));
const resources = bundle.filter((path) => /\.app[\\/]Contents[\\/]Resources[\\/]/.test(path));
console.log(
    JSON.stringify(
        {
            target,
            unit: 'bytes',
            executable: bytes(join(release, binary)),
            frontend: files('dist').reduce((sum, path) => sum + bytes(path), 0),
            macResources: resources.length ? resources.reduce((sum, path) => sum + bytes(path), 0) : null,
            bundles: Object.fromEntries(packages.map((path) => [path, bytes(path)])),
        },
        null,
        2
    )
);
