import { lazyService } from '../lazyService';
import { guardService } from '../../utils/requestRuntime';
import * as deeplInfo from './deepl/info';
import * as yandexInfo from './yandex/info';
import * as openaiInfo from './openai/info';
import * as googleInfo from './google/info';
import * as transmartInfo from './transmart/info';
import * as alibabaInfo from './alibaba/info';
import * as baiduInfo from './baidu/info';
import * as baidu_fieldInfo from './baidu_field/info';
import * as tencentInfo from './tencent/info';
import * as volcengineInfo from './volcengine/info';
import * as niutransInfo from './niutrans/info';
import * as youdaoInfo from './youdao/info';
import * as bing_dictInfo from './bing_dict/info';
import * as cambridge_dictInfo from './cambridge_dict/info';
import * as caiyunInfo from './caiyun/info';
import * as chatglmInfo from './chatglm/info';
import * as geminiproInfo from './geminipro/info';
import * as ollamaInfo from './ollama/info';
import * as local_mtInfo from './local_mt/info';

const _deepl = lazyService(
    deeplInfo,
    'translate',
    () => import('./deepl'),
    () => import('./deepl/Config')
);
const _yandex = lazyService(
    yandexInfo,
    'translate',
    () => import('./yandex'),
    () => import('./yandex/Config')
);
const _openai = lazyService(
    openaiInfo,
    'translate',
    () => import('./openai'),
    () => import('./openai/Config')
);
const _google = lazyService(
    googleInfo,
    'translate',
    () => import('./google'),
    () => import('./google/Config')
);
const _transmart = lazyService(
    transmartInfo,
    'translate',
    () => import('./transmart'),
    () => import('./transmart/Config')
);
const _alibaba = lazyService(
    alibabaInfo,
    'translate',
    () => import('./alibaba'),
    () => import('./alibaba/Config')
);
const _baidu = lazyService(
    baiduInfo,
    'translate',
    () => import('./baidu'),
    () => import('./baidu/Config')
);
const _baidu_field = lazyService(
    baidu_fieldInfo,
    'translate',
    () => import('./baidu_field'),
    () => import('./baidu_field/Config')
);
const _tencent = lazyService(
    tencentInfo,
    'translate',
    () => import('./tencent'),
    () => import('./tencent/Config')
);
const _volcengine = lazyService(
    volcengineInfo,
    'translate',
    () => import('./volcengine'),
    () => import('./volcengine/Config')
);
const _niutrans = lazyService(
    niutransInfo,
    'translate',
    () => import('./niutrans'),
    () => import('./niutrans/Config')
);
const _youdao = lazyService(
    youdaoInfo,
    'translate',
    () => import('./youdao'),
    () => import('./youdao/Config')
);
const _bing_dict = lazyService(
    bing_dictInfo,
    'translate',
    () => import('./bing_dict'),
    () => import('./bing_dict/Config')
);
const _cambridge_dict = lazyService(
    cambridge_dictInfo,
    'translate',
    () => import('./cambridge_dict'),
    () => import('./cambridge_dict/Config')
);
const _caiyun = lazyService(
    caiyunInfo,
    'translate',
    () => import('./caiyun'),
    () => import('./caiyun/Config')
);
const _chatglm = lazyService(
    chatglmInfo,
    'translate',
    () => import('./chatglm'),
    () => import('./chatglm/Config')
);
const _geminipro = lazyService(
    geminiproInfo,
    'translate',
    () => import('./geminipro'),
    () => import('./geminipro/Config')
);
const _ollama = lazyService(
    ollamaInfo,
    'translate',
    () => import('./ollama'),
    () => import('./ollama/Config')
);
const _local_mt = lazyService(
    local_mtInfo,
    'translate',
    () => import('./local_mt'),
    () => import('./local_mt/Config')
);

export const deepl = guardService('translate', 'deepl', _deepl);
export const yandex = guardService('translate', 'yandex', _yandex);
export const openai = guardService('translate', 'openai', _openai);
export const google = guardService('translate', 'google', _google);
export const transmart = guardService('translate', 'transmart', _transmart);
export const alibaba = guardService('translate', 'alibaba', _alibaba);
export const baidu = guardService('translate', 'baidu', _baidu);
export const baidu_field = guardService('translate', 'baidu_field', _baidu_field);
export const tencent = guardService('translate', 'tencent', _tencent);
export const volcengine = guardService('translate', 'volcengine', _volcengine);
export const niutrans = guardService('translate', 'niutrans', _niutrans);
export const youdao = guardService('translate', 'youdao', _youdao);
export const bing_dict = guardService('translate', 'bing_dict', _bing_dict);
export const cambridge_dict = guardService('translate', 'cambridge_dict', _cambridge_dict);
export const caiyun = guardService('translate', 'caiyun', _caiyun);
export const chatglm = guardService('translate', 'chatglm', _chatglm);
export const geminipro = guardService('translate', 'geminipro', _geminipro);
export const ollama = guardService('translate', 'ollama', _ollama);
export const local_mt = guardService('translate', 'local_mt', _local_mt);
