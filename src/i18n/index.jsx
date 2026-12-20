import { initReactI18next } from 'react-i18next';
import i18n from 'i18next';
import en_US from './locales/en_US.json';

export const locales = {
    en: async () => ({ default: en_US }),
    zh_cn: () => import('./locales/zh_CN.json'),
    zh_tw: () => import('./locales/zh_TW.json'),
    ja: () => import('./locales/ja_JP.json'),
    ko: () => import('./locales/ko_KR.json'),
    fr: () => import('./locales/fr_FR.json'),
    es: () => import('./locales/es_ES.json'),
    ru: () => import('./locales/ru_RU.json'),
    de: () => import('./locales/de_DE.json'),
    it: () => import('./locales/it_IT.json'),
    tr: () => import('./locales/tr_TR.json'),
    pt_pt: () => import('./locales/pt_PT.json'),
    pt_br: () => import('./locales/pt_BR.json'),
    nb_no: () => import('./locales/nb_NO.json'),
    nn_no: () => import('./locales/nn_NO.json'),
    fa: () => import('./locales/fa_IR.json'),
    uk: () => import('./locales/uk_UA.json'),
    ar: () => import('./locales/ar_AE.json'),
    he: () => import('./locales/he_IL.json'),
    ta: () => import('./locales/ta_IN.json'),
    tk: () => import('./locales/tk_TM.json'),
};
const backend = {
    type: 'backend',
    read(language, namespace, done) {
        const load = Object.prototype.hasOwnProperty.call(locales, language) && locales[language];
        if (!load) return done(null, {});
        load().then(
            ({ default: messages }) => done(null, messages[namespace]),
            (error) => done(error, false)
        );
    },
};
i18n.use(backend)
    .use(initReactI18next)
    .init({
        lng: 'en',
        partialBundledLanguages: true,
        fallbackLng: {
            zh_tw: ['zh_cn'],
            zh_cn: ['zh_tw'],
            pt_pt: ['pt_br', 'en'],
            pt_br: ['pt_pt', 'en'],
            // nb_no / nn_no 此前互相指向对方，但两者都只有 2 个 key（Ok / Lingva），
            // 这种互指**提供不了任何回退**——查 nb_no 缺失后转到 nn_no，而 nn_no
            // 同样缺失，白绕一圈才落到 default。两者都没有内容时，直接回退英文，
            // 少一次无意义的查找（结果相同，链路更清晰）。
            // 将来补齐任一挪威语翻译后，可以恢复互指。
            nb_no: ['en'],
            nn_no: ['en'],
            default: ['en'],
        },
        debug: false,
        interpolation: {
            escapeValue: false,
        },
        resources: { en: en_US },
    });

export default i18n;
