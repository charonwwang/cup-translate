import { checkPolicy } from './requestRuntime';
// Tauri HTTP fetch 的默认超时包装：
// @tauri-apps/api/http 的 fetch 不会自动超时，网络卡死/服务端挂起时
// 请求会无限等待，UI 永久卡在 loading。这里统一加 30 秒默认超时。
import { fetch as tauriFetch } from '@tauri-apps/api/http';

export const DEFAULT_TIMEOUT_SECONDS = 30;

// Tauri v1 does not expose per-request transport cancellation.
// Count actual outcomes only, without recording URLs, text or credentials.
const counts = { prevented: 0, discarded: 0, transportAborted: 0 };
export const requestOutcomes = () => ({ ...counts });
function checkSignal(signal, stage) {
    if (signal?.aborted) {
        counts[stage]++;
        throw new DOMException('Request expired', 'AbortError');
    }
}

export async function fetchWithTimeout(url, options = {}) {
    await checkPolicy('http', 'external');
    const { signal, ...request } = options;
    checkSignal(signal, 'prevented');
    try {
        return await tauriFetch(url, {
            timeout: DEFAULT_TIMEOUT_SECONDS,
            ...request,
        });
    } finally {
        checkSignal(signal, 'discarded');
    }
}

export { Body, ResponseType } from '@tauri-apps/api/http';
