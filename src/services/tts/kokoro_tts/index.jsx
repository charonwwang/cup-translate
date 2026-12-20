import { invoke } from '@tauri-apps/api/tauri';
import { store } from '../../../utils/store';
import { speechLanguageKey } from '../../../utils/multilingualVoices';
export * from './info';
export async function tts(text, lang) {
    const preferences = (await store.get('kokoro_voices')) || {};
    return invoke('kokoro_speak', { text, lang, sid: preferences[speechLanguageKey(lang)] ?? null });
}
