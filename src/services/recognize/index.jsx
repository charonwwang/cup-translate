import { lazyService } from '../lazyService';
import { guardService } from '../../utils/requestRuntime';
import * as systemInfo from './system/info';
import * as tesseractInfo from './tesseract/info';
import * as baidu_ocrInfo from './baidu/info';
import * as baidu_accurate_ocrInfo from './baidu_accurate/info';
import * as baidu_img_ocrInfo from './baidu_img/info';
import * as iflytek_ocrInfo from './iflytek/info';
import * as iflytek_intsig_ocrInfo from './iflytek_intsig/info';
import * as iflytek_latex_ocrInfo from './iflytek_latex/info';
import * as simple_latex_ocrInfo from './simple_latex/info';
import * as tencent_ocrInfo from './tencent/info';
import * as tencent_accurate_ocrInfo from './tencent_accurate/info';
import * as tencent_img_ocrInfo from './tencent_img/info';
import * as volcengine_ocrInfo from './volcengine/info';
import * as volcengine_multi_lang_ocrInfo from './volcengine_multi_lang/info';
import * as qrcodeInfo from './qrcode/info';

const _system = lazyService(
    systemInfo,
    'recognize',
    () => import('./system'),
    () => import('./system/Config')
);
const _tesseract = lazyService(
    tesseractInfo,
    'recognize',
    () => import('./tesseract'),
    () => import('./tesseract/Config')
);
const _baidu_ocr = lazyService(
    baidu_ocrInfo,
    'recognize',
    () => import('./baidu'),
    () => import('./baidu/Config')
);
const _baidu_accurate_ocr = lazyService(
    baidu_accurate_ocrInfo,
    'recognize',
    () => import('./baidu_accurate'),
    () => import('./baidu_accurate/Config')
);
const _baidu_img_ocr = lazyService(
    baidu_img_ocrInfo,
    'recognize',
    () => import('./baidu_img'),
    () => import('./baidu_img/Config')
);
const _iflytek_ocr = lazyService(
    iflytek_ocrInfo,
    'recognize',
    () => import('./iflytek'),
    () => import('./iflytek/Config')
);
const _iflytek_intsig_ocr = lazyService(
    iflytek_intsig_ocrInfo,
    'recognize',
    () => import('./iflytek_intsig'),
    () => import('./iflytek_intsig/Config')
);
const _iflytek_latex_ocr = lazyService(
    iflytek_latex_ocrInfo,
    'recognize',
    () => import('./iflytek_latex'),
    () => import('./iflytek_latex/Config')
);
const _simple_latex_ocr = lazyService(
    simple_latex_ocrInfo,
    'recognize',
    () => import('./simple_latex'),
    () => import('./simple_latex/Config')
);
const _tencent_ocr = lazyService(
    tencent_ocrInfo,
    'recognize',
    () => import('./tencent'),
    () => import('./tencent/Config')
);
const _tencent_accurate_ocr = lazyService(
    tencent_accurate_ocrInfo,
    'recognize',
    () => import('./tencent_accurate'),
    () => import('./tencent_accurate/Config')
);
const _tencent_img_ocr = lazyService(
    tencent_img_ocrInfo,
    'recognize',
    () => import('./tencent_img'),
    () => import('./tencent_img/Config')
);
const _volcengine_ocr = lazyService(
    volcengine_ocrInfo,
    'recognize',
    () => import('./volcengine'),
    () => import('./volcengine/Config')
);
const _volcengine_multi_lang_ocr = lazyService(
    volcengine_multi_lang_ocrInfo,
    'recognize',
    () => import('./volcengine_multi_lang'),
    () => import('./volcengine_multi_lang/Config')
);
const _qrcode = lazyService(
    qrcodeInfo,
    'recognize',
    () => import('./qrcode'),
    () => import('./qrcode/Config')
);

export const system = guardService('recognize', 'system', _system);
export const tesseract = guardService('recognize', 'tesseract', _tesseract);
export const baidu_ocr = guardService('recognize', 'baidu_ocr', _baidu_ocr);
export const baidu_accurate_ocr = guardService('recognize', 'baidu_accurate_ocr', _baidu_accurate_ocr);
export const baidu_img_ocr = guardService('recognize', 'baidu_img_ocr', _baidu_img_ocr);
export const iflytek_ocr = guardService('recognize', 'iflytek_ocr', _iflytek_ocr);
export const iflytek_intsig_ocr = guardService('recognize', 'iflytek_intsig_ocr', _iflytek_intsig_ocr);
export const iflytek_latex_ocr = guardService('recognize', 'iflytek_latex_ocr', _iflytek_latex_ocr);
export const simple_latex_ocr = guardService('recognize', 'simple_latex_ocr', _simple_latex_ocr);
export const tencent_ocr = guardService('recognize', 'tencent_ocr', _tencent_ocr);
export const tencent_accurate_ocr = guardService('recognize', 'tencent_accurate_ocr', _tencent_accurate_ocr);
export const tencent_img_ocr = guardService('recognize', 'tencent_img_ocr', _tencent_img_ocr);
export const volcengine_ocr = guardService('recognize', 'volcengine_ocr', _volcengine_ocr);
export const volcengine_multi_lang_ocr = guardService(
    'recognize',
    'volcengine_multi_lang_ocr',
    _volcengine_multi_lang_ocr
);
export const qrcode = guardService('recognize', 'qrcode', _qrcode);
