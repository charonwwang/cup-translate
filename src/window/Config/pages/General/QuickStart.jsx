import React, { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { LuX } from 'react-icons/lu';
import { invoke } from '@tauri-apps/api';
import { store } from '../../../../utils/store';
import { getSystemTargetLanguage } from '../../../../utils/systemLanguage';
import { DEFAULT_TRANSLATE_SERVICE_INSTANCE_LIST } from '../../../../services/translate/defaults';

export default function QuickStart() {
    const { t } = useTranslation();
    const navigate = useNavigate();
    const [status, setStatus] = useState(null);
    const [error, setError] = useState(false);
    const [busy, setBusy] = useState(false);
    const pending = useRef(false);
    useEffect(() => {
        let live = true;
        async function load() {
            const shortcuts = await invoke('quick_start_status');
            if (!live || !shortcuts) return;
            const [target, mode, services] = await Promise.all(
                ['translate_target_language', 'privacy_mode', 'translate_service_list'].map((key) => store.get(key))
            );
            if (live)
                setStatus({
                    ...shortcuts,
                    target: target || getSystemTargetLanguage(),
                    offline: mode === 'device_only',
                    engine: (services ?? DEFAULT_TRANSLATE_SERVICE_INSTANCE_LIST)[0]?.split('@')[0],
                });
        }
        load().catch(() => console.warn('Quick start unavailable'));
        return () => {
            live = false;
        };
    }, []);
    if (!status) return null;

    async function run(action) {
        if (pending.current) return;
        pending.current = true;
        setBusy(true);
        setError(false);
        try {
            await invoke('quick_start_action', { action });
            if (action === 'dismiss') setStatus(null);
        } catch {
            setError(true);
        } finally {
            pending.current = false;
            setBusy(false);
        }
    }

    return (
        <section
            className='quick-start'
            aria-labelledby='quick-start-title'
        >
            <div className='quick-start-heading'>
                <h2 id='quick-start-title'>{t('config.quick_start.title')}</h2>
                <button
                    type='button'
                    aria-label={t('common.close')}
                    disabled={busy}
                    onClick={() => run('dismiss')}
                >
                    <LuX size={16} />
                </button>
            </div>
            <div className='quick-start-keys'>
                <span>
                    {t('config.hotkey.selection_translate')}{' '}
                    <kbd>{status.selection || t('config.quick_start.unavailable')}</kbd>
                </span>
                <span>
                    {t('config.hotkey.clipboard_translate')}{' '}
                    <kbd>{status.clipboard || t('config.quick_start.unavailable')}</kbd>
                </span>
                <button
                    type='button'
                    onClick={() => navigate('/hotkey')}
                >
                    {t('config.hotkey.title')}
                </button>
            </div>
            {!status.trusted && <p role='status'>{t('config.hotkey.permission_needed')}</p>}
            <p>
                {t('config.translate.target_language')} · {t(`languages.${status.target}`)} ·{' '}
                {status.offline
                    ? t('models.device_only')
                    : status.engine === 'google'
                      ? t('config.quick_start.google')
                      : t('config.quick_start.custom')}
            </p>
            <div className='quick-start-actions'>
                <button
                    type='button'
                    disabled={busy}
                    onClick={() => run(status.target === 'en' ? 'sample_zh' : 'sample')}
                >
                    {t('config.quick_start.example')}
                </button>
                <button
                    type='button'
                    disabled={busy}
                    onClick={() => run('input')}
                >
                    {t('config.hotkey.input_translate')}
                </button>
            </div>
            {error && <p role='alert'>{t('config.quick_start.failed')}</p>}
        </section>
    );
}
