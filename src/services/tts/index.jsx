import { lazyService } from '../lazyService';
import { guardService } from '../../utils/requestRuntime';
import * as google_ttsInfo from './google_tts/info';
import * as lingva_ttsInfo from './lingva/info';
import * as local_ttsInfo from './local_tts/info';
import * as piper_ttsInfo from './piper_tts/info';
import * as kokoro_ttsInfo from './kokoro_tts/info';
import * as qwen_ttsInfo from './qwen_tts/info';

const _google_tts = lazyService(
    google_ttsInfo,
    'tts',
    () => import('./google_tts'),
    () => import('./google_tts/Config')
);
const _lingva_tts = lazyService(
    lingva_ttsInfo,
    'tts',
    () => import('./lingva'),
    () => import('./lingva/Config')
);
const _local_tts = lazyService(
    local_ttsInfo,
    'tts',
    () => import('./local_tts'),
    () => import('./local_tts/Config')
);
const _piper_tts = lazyService(
    piper_ttsInfo,
    'tts',
    () => import('./piper_tts'),
    () => import('./piper_tts/Config')
);
const _kokoro_tts = lazyService(
    kokoro_ttsInfo,
    'tts',
    () => import('./kokoro_tts'),
    () => import('./piper_tts/Config')
);
const _qwen_tts = lazyService(
    qwen_ttsInfo,
    'tts',
    () => import('./qwen_tts'),
    () => import('./qwen_tts/Config')
);

export const google_tts = guardService('tts', 'google_tts', _google_tts);
export const lingva_tts = guardService('tts', 'lingva_tts', _lingva_tts);
export const local_tts = guardService('tts', 'local_tts', _local_tts);

export const piper_tts = guardService('tts', 'piper_tts', _piper_tts);

export const kokoro_tts = guardService('tts', 'kokoro_tts', _kokoro_tts);

export const qwen_tts = guardService('tts', 'qwen_tts', _qwen_tts);
