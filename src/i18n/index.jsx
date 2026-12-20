import { initReactI18next } from 'react-i18next';
import i18n from 'i18next';
import zh_CN from './locales/zh_CN.json';
import zh_TW from './locales/zh_TW.json';
import en_US from './locales/en_US.json';
import ru_RU from './locales/ru_RU.json';
import pt_BR from './locales/pt_BR.json';
import de_DE from './locales/de_DE.json';
import es_ES from './locales/es_ES.json';
import fr_FR from './locales/fr_FR.json';
import it_IT from './locales/it_IT.json';
import ja_JP from './locales/ja_JP.json';
import ko_KR from './locales/ko_KR.json';
import pt_PT from './locales/pt_PT.json';
import tr_TR from './locales/tr_TR.json';
import nb_NO from './locales/nb_NO.json';
import nn_NO from './locales/nn_NO.json';
import fa_IR from './locales/fa_IR.json';
import uk_UA from './locales/uk_UA.json';
import ar_AE from './locales/ar_AE.json';
import he_IL from './locales/he_IL.json';
import ta_IN from './locales/ta_IN.json';
import tk_TM from './locales/tk_TM.json';

// http://www.lingoes.net/zh/translator/langcode.htm

i18n.use(initReactI18next).init({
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
    resources: {
        en: en_US,
        zh_cn: zh_CN,
        zh_tw: zh_TW,
        ja: ja_JP,
        ko: ko_KR,
        fr: fr_FR,
        es: es_ES,
        ru: ru_RU,
        de: de_DE,
        it: it_IT,
        tr: tr_TR,
        pt_pt: pt_PT,
        pt_br: pt_BR,
        nb_no: nb_NO,
        nn_no: nn_NO,
        fa: fa_IR,
        uk: uk_UA,
        ar: ar_AE,
        he: he_IL,
        ta: ta_IN,
        tk: tk_TM,
    },
});

export default i18n;
