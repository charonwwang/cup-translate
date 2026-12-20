import { getServiceName, whetherPluginService } from '../../utils/service_instance_core.js';

export async function instanceConfigs(lists, get) {
    return Object.fromEntries(
        await Promise.all([...new Set(lists.flat())].map(async (key) => [key, (await get(key)) ?? {}]))
    );
}

export async function configuredPlugins(type, keys, lookup) {
    const names = new Set(keys.filter(whetherPluginService).map(getServiceName));
    return Object.fromEntries(
        await Promise.all(
            [...names].map(async (name) => {
                try {
                    const metadata = await lookup(type, name);
                    if (
                        metadata &&
                        (type === 'collection' || (metadata.language && typeof metadata.language === 'object'))
                    )
                        return [name, metadata];
                } catch {
                    // A missing or damaged configured plugin cannot block builtin services.
                }
                return [name, null];
            })
        )
    );
}

// An absent key is pending. A settled failure is null and goes through eligibility.
export function readyPrefix(keys, metadata) {
    const index = keys.findIndex(
        (key) => whetherPluginService(key) && !Object.prototype.hasOwnProperty.call(metadata, getServiceName(key))
    );
    return index < 0 ? keys : keys.slice(0, index);
}
