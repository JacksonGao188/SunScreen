import i18n from "i18next";
import { initReactI18next } from "react-i18next";
import enUSLocale from "./en-US.json";
import zhCNLocale from "./zh-CN.json";
import zhTWLocale from "./zh-TW.json";
import hiINLocale from "./hi-IN.json";
import esESLocale from "./es-ES.json";
import arSALocale from "./ar-SA.json";
import frFRLocale from "./fr-FR.json";
import bnBDLocale from "./bn-BD.json";
import ptBRLocale from "./pt-BR.json";
import idIDLocale from "./id-ID.json";
import urPKLocale from "./ur-PK.json";
import ruRULocale from "./ru-RU.json";
import deDELocale from "./de-DE.json";
import jaJPLocale from "./ja-JP.json";
import pcmNGLocale from "./pcm-NG.json";
import arEGLocale from "./ar-EG.json";
import mrINLocale from "./mr-IN.json";
import viVNLocale from "./vi-VN.json";
import teINLocale from "./te-IN.json";
import swKELocale from "./sw-KE.json";
import haNGLocale from "./ha-NG.json";
import koKRLocale from "./ko-KR.json";

const resources = {
    "en-US": { translation: enUSLocale },
    "zh-CN": { translation: zhCNLocale },
    "zh-TW": { translation: zhTWLocale },
    "hi-IN": { translation: hiINLocale },
    "es-ES": { translation: esESLocale },
    "ar-SA": { translation: arSALocale },
    "fr-FR": { translation: frFRLocale },
    "bn-BD": { translation: bnBDLocale },
    "pt-BR": { translation: ptBRLocale },
    "id-ID": { translation: idIDLocale },
    "ur-PK": { translation: urPKLocale },
    "ru-RU": { translation: ruRULocale },
    "de-DE": { translation: deDELocale },
    "ja-JP": { translation: jaJPLocale },
    "pcm-NG": { translation: pcmNGLocale },
    "ar-EG": { translation: arEGLocale },
    "mr-IN": { translation: mrINLocale },
    "vi-VN": { translation: viVNLocale },
    "te-IN": { translation: teINLocale },
    "sw-KE": { translation: swKELocale },
    "ha-NG": { translation: haNGLocale },
    "ko-KR": { translation: koKRLocale },
};

void i18n.use(initReactI18next).init({
  resources,
  lng: "zh-CN",
  fallbackLng: ["en-US", "zh-CN"],
  supportedLngs: [
    "en-US",
    "zh-CN",
    "zh-TW",
    "hi-IN",
    "es-ES",
    "ar-SA",
    "fr-FR",
    "bn-BD",
    "pt-BR",
    "id-ID",
    "ur-PK",
    "ru-RU",
    "de-DE",
    "ja-JP",
    "pcm-NG",
    "ar-EG",
    "mr-IN",
    "vi-VN",
    "te-IN",
    "sw-KE",
    "ha-NG",
    "ko-KR"
  ],
  interpolation: { escapeValue: false },
  returnObjects: true,
});

export default i18n;
