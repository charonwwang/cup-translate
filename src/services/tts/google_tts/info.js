export const info = {
    display: 'Google TTS',
    name: 'google_tts',
    icon: '/logo/google.svg',
    server: 'translate.google.com',
};

export const Language = Object.freeze(
    Object.fromEntries(
        [
            'zh_cn',
            'zh_tw',
            'en',
            'ja',
            'ko',
            'fr',
            'de',
            'es',
            'ru',
            'it',
            'tr',
            'pt_pt',
            'pt_br',
            'ar',
            'hi',
            'th',
            'vi',
            'id',
            'ms',
            'uk',
            'fa',
            'he',
            'sv',
            'pl',
            'nl',
            'nb_no',
            'nn_no',
            'km',
        ].map((key) => [key, key])
    )
);
