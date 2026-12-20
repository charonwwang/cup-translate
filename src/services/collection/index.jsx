import { lazyService } from '../lazyService';
import * as ankiInfo from './anki/info';
import * as eudicInfo from './eudic/info';

const _anki = lazyService(
    ankiInfo,
    'collection',
    () => import('./anki'),
    () => import('./anki/Config')
);
const _eudic = lazyService(
    eudicInfo,
    'collection',
    () => import('./eudic'),
    () => import('./eudic/Config')
);

export const anki = _anki;
export const eudic = _eudic;
