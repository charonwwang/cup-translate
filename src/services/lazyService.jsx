import { lazy, Suspense } from 'react';

// Metadata is synchronous. Keep code and settings out of the startup graph.
export function lazyService(metadata, method, load, loadSettings) {
    const Settings = lazy(async () => ({ default: (await loadSettings()).Config }));
    let loaded;
    const call =
        (key) =>
        async (...args) => {
            loaded = await load();
            const signal = args[args.length - 1]?.signal;
            if (signal?.aborted) throw new DOMException('Request expired', 'AbortError');
            return loaded[key](...args);
        };
    const service = {
        ...metadata,
        [method]: call(method),
        Config(props) {
            return (
                <Suspense
                    fallback={
                        <div
                            role='status'
                            aria-busy='true'
                            className='h-12 animate-pulse bg-default-100'
                        />
                    }
                >
                    <Settings {...props} />
                </Suspense>
            );
        },
    };
    if (method === 'collection') service.testConnection = call('testConnection');
    if (method === 'translate' && metadata.info.name === 'google') {
        service.supplement = call('supplement');
        service.translate.pronunciationFor = (...args) => loaded?.translate.pronunciationFor(...args);
    }
    return service;
}
