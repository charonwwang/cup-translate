import { useState } from 'react';
import { Button } from '@nextui-org/react';
import { useTranslation } from 'react-i18next';

export function Config({ onClose, updateServiceList, instanceKey }) {
    const { t } = useTranslation();
    const [error, setError] = useState('');
    const [saving, setSaving] = useState(false);
    return (
        <>
            <p>{t('translate.google_speech_hint')}</p>
            {error && (
                <p
                    role='alert'
                    className='break-all'
                >
                    {t('models.speech_action_failed')} {error}
                </p>
            )}
            <Button
                color='primary'
                isLoading={saving}
                onPress={async () => {
                    setSaving(true);
                    setError('');
                    try {
                        await updateServiceList(instanceKey);
                        onClose();
                    } catch (failure) {
                        setError(String(failure));
                    } finally {
                        setSaving(false);
                    }
                }}
            >
                {t('common.ok')}
            </Button>
        </>
    );
}
