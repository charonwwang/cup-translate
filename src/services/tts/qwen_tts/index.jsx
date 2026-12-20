import { invoke } from '@tauri-apps/api/tauri';
import { store } from '../../../utils/store';
export * from './info';
export async function tts(text, language) {
    const config = (await store.get('qwen_tts')) ?? {};
    return invoke('qwen_tts_request', {
        variant: config.variant || '0.6B',
        text,
        language,
        voice: config.voice || 'Vivian',
    });
}
