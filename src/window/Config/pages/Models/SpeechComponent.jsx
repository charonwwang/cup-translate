import React, { useEffect, useRef, useState } from 'react';
import { Button, Checkbox } from '@nextui-org/react';
import { invoke } from '@tauri-apps/api/tauri';
import { useTranslation } from 'react-i18next';

export default function SpeechComponent({ privacy }) {
    const { t } = useTranslation();
    const [state, setState] = useState(null);
    const [busy, setBusy] = useState(false);
    const [accepted, setAccepted] = useState(false);
    const [error, setError] = useState('');
    const active = useRef(null);
    const live = useRef(false);
    async function refresh() {
        const next = await invoke('speech_component_status');
        if (live.current) setState(next);
    }
    useEffect(() => {
        live.current = true;
        refresh().catch(() => {
            if (live.current) setError(t('models.pack_error'));
        });
        return () => {
            live.current = false;
        };
    }, []);
    const cancel = () =>
        invoke('speech_component_cancel').catch(() => {
            if (live.current) setError(t('models.pack_error'));
        });
    useEffect(() => {
        if (privacy !== 'standard' && active.current === 'download') void cancel();
    }, [privacy]);
    async function change(action) {
        if (!accepted || active.current || (action === 'download' && privacy !== 'standard')) return;
        active.current = action;
        setError('');
        setBusy(true);
        try {
            await invoke('speech_component_change', { action, accepted });
            await refresh();
            if (live.current) setAccepted(false);
        } catch (reason) {
            if (live.current) setError(String(reason));
        } finally {
            active.current = null;
            if (live.current) setBusy(false);
        }
    }
    if (!state?.compact) return error ? <p role='alert'>{error}</p> : null;
    const size = (v) => Math.ceil(v / 1_000_000);
    return (
        <section className='rounded-xl border border-default-200 p-4 space-y-2'>
            <h3 className='font-semibold'>
                {t('models.pack_title')} · {state.target} · {state.version}
            </h3>
            <p>
                {state.installed
                    ? t('models.pack_installed')
                    : t('models.pack_size', { download: size(state.bytes), disk: size(state.required) })}
            </p>
            <details>
                <summary className='cursor-pointer'>SHA-256</summary>
                <code className='break-all'>{state.sha256}</code>
            </details>
            <Checkbox
                isSelected={accepted}
                isDisabled={busy}
                onValueChange={setAccepted}
            >
                {t(state.installed ? 'models.pack_remove_confirm' : 'models.pack_consent')}
            </Checkbox>
            <div className='flex flex-wrap gap-2'>
                {busy ? (
                    <>
                        <span role='status'>{t('models.pack_working')}</span>
                        <Button onPress={cancel}>{t('common.cancel')}</Button>
                    </>
                ) : state.installed ? (
                    <Button
                        color='danger'
                        variant='flat'
                        isDisabled={!accepted}
                        onPress={() => change('remove')}
                    >
                        {t('models.pack_remove')}
                    </Button>
                ) : (
                    <>
                        <Button
                            color='primary'
                            isDisabled={!accepted || privacy !== 'standard'}
                            onPress={() => change('download')}
                        >
                            {t('models.pack_download')}
                        </Button>
                        <Button
                            isDisabled={!accepted}
                            onPress={() => change('import')}
                        >
                            {t('models.pack_import')}
                        </Button>
                    </>
                )}
            </div>
            {error && (
                <p
                    role='alert'
                    className='text-danger'
                >
                    {error}
                </p>
            )}
        </section>
    );
}
