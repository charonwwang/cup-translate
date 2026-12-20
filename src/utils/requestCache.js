// Completed results are shared by key until (but not including) completion + ttl.
// In-flight misses share work only within a (key, signal) pair. Failed and aborted
// work never populate the cache. Overflow runs untracked without displacing pending pairs.
export function createRequestCache({ capacity = 32, ttl = 120_000, now = Date.now } = {}) {
    const values = new Map();
    const pending = new Set();
    return async (key, request, signal) => {
        if (key.length > 20_000) return request();
        const hit = values.get(key);
        if (hit && hit.expires > now()) {
            values.delete(key);
            values.set(key, hit);
            return hit.value;
        }
        values.delete(key);
        // At most 32 pairs by default. Track each by identity so a different
        // signal cannot overwrite or remove this owner's pending request.
        for (const entry of pending) {
            if (entry.key === key && entry.signal === signal && !signal?.aborted) return entry.promise;
        }
        const entry = { key, signal };
        entry.promise = Promise.resolve()
            .then(request)
            .then((value) => {
                if (signal?.aborted) throw new DOMException('Request expired', 'AbortError');
                if (JSON.stringify(value)?.length <= 65_536) {
                    values.set(key, { value, expires: now() + ttl });
                    while (values.size > capacity) values.delete(values.keys().next().value);
                }
                return value;
            })
            .finally(() => pending.delete(entry));
        if (pending.size < capacity) pending.add(entry);
        return entry.promise;
    };
}
