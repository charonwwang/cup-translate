import { existsSync } from 'node:fs';
import { delimiter, join } from 'node:path';

// Windows' System32/bash.exe can start WSL. A Windows test must use the same
// filesystem, environment and process architecture as its native Node runner.
function gitBash() {
    if (process.env.CUP_GIT_BASH) return process.env.CUP_GIT_BASH;
    const roots = (process.env.PATH ?? '')
        .split(delimiter)
        .filter((dir) => dir && existsSync(join(dir, 'git.exe')))
        .map((dir) => join(dir, '..'));
    if (process.env.ProgramFiles) roots.push(join(process.env.ProgramFiles, 'Git'));
    if (process.env.LOCALAPPDATA) roots.push(join(process.env.LOCALAPPDATA, 'Programs', 'Git'));
    const bash = roots.map((root) => join(root, 'bin', 'bash.exe')).find(existsSync);
    if (!bash) throw new Error('Git for Windows Bash not found. Set CUP_GIT_BASH to its full path.');
    return bash;
}

export const hostBash = process.platform === 'win32' ? gitBash() : 'bash';
