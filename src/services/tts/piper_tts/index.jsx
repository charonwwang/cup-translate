import { invoke } from '@tauri-apps/api/tauri';
import { store } from '../../../utils/store';
import { preferredPiperVoice } from '../../../utils/piperVoices';
export * from './info';
export async function tts(text, lang) {
    const preferences = (await store.get('piper_voices')) || {};
    return invoke('piper_speak', { text, lang, voiceId: preferredPiperVoice(preferences, lang) });
}
