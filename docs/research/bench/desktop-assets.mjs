// Run with Node from the repository root. The Vite build stays in memory.
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { build } from 'vite';

const platform = process.env.TAURI_PLATFORM || 'windows';
process.env.TAURI_PLATFORM = platform;
if (process.env.TAURI_DEBUG) throw new Error('Unset TAURI_DEBUG for production measurements.');

const mapping = readFileSync('src/utils/language.ts', 'utf8').match(/enum LanguageFlag\s*\{([^}]+)\}/);
const flags = new Set([...mapping[1].matchAll(/=\s*'([^']+)'/g)].map((m) => m[1]));
const publicBytes = readdirSync('public', { recursive: true })
    .map((file) => statSync(join('public', file)))
    .reduce((sum, stat) => sum + (stat.isFile() ? stat.size : 0), 0);

async function measure() {
    const { output } = await build({ logLevel: 'error', build: { write: false } });
    const files = new Map(output.map((item) => [item.fileName, item]));
    const size = (item) => Buffer.byteLength(item.type === 'chunk' ? item.code : item.source);
    const sum = (items) => items.reduce((bytes, item) => bytes + size(item), 0);
    const chunks = output.filter((item) => item.type === 'chunk');
    const entry = chunks.find((item) => item.isEntry && item.name === 'index');
    const translate = chunks.find((item) =>
        Object.keys(item.modules).some((id) => id.replaceAll('\\', '/').endsWith('/window/Translate/index.jsx'))
    );
    const visited = new Set();
    function visit(item) {
        if (visited.has(item)) return;
        visited.add(item);
        for (const name of item.imports) visit(files.get(name));
    }
    visit(entry);
    const entryJs = sum([...visited]);
    visit(translate);
    for (const path of [
        '/services/translate/google/index.jsx',
        '/i18n/locales/zh_CN.json',
        '/i18n/locales/zh_TW.json',
    ]) {
        const part = chunks.find((chunk) => Object.keys(chunk.modules).some((id) => id.endsWith(path)));
        if (!part) throw new Error('Missing default module ' + path);
        visit(part);
    }
    const modules = [...visited].flatMap((chunk) => Object.keys(chunk.modules));
    return {
        dist: sum(output) + publicBytes,
        js: sum(chunks),
        entryJs,
        entryAndTranslateJs: sum([...visited]),
        staticLocales: modules.filter((id) => id.includes('/i18n/locales/') && id.endsWith('.json')).length,
        staticServiceModules: Object.fromEntries(
            ['translate', 'recognize', 'tts', 'collection'].map((type) => {
                const prefix = '/src/services/' + type + '/';
                const count = modules.filter(
                    (id) => id.includes(prefix) && /^[^/]+\/index\.jsx$/.test(id.split(prefix)[1])
                ).length;
                return [type, count];
            })
        ),
    };
}

const current = await measure();
const budget = 4_500_000;
console.log(JSON.stringify({ platform, unit: 'bytes', flags: flags.size, budget, current }, null, 2));
if (current.dist > budget) throw new Error('Desktop frontend exceeds 4.5 MB');

if (platform === 'windows' && current.entryAndTranslateJs > 1_100_000)
    throw new Error('Default translation path exceeds 1.10 MB');
