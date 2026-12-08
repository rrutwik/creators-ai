import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';

import en from './locales/en/translation.json';
import hi from './locales/hi/translation.json';
import gu from './locales/gu/translation.json';
import mr from './locales/mr/translation.json';
import { SUPPORTED_LANGUAGES } from './utils/consts';

const FALLBACK_LANGUAGE = 'en';
const STORAGE_KEY = 'lang';

const supported = (code: string | null | undefined) =>
  SUPPORTED_LANGUAGES.some((language) => language.code === code) ? code! : FALLBACK_LANGUAGE;

// Storage can be blocked (private mode), where even reading throws.
function savedChoice(): string | null {
  try {
    return typeof window !== 'undefined' ? localStorage.getItem(STORAGE_KEY) : null;
  } catch {
    return null;
  }
}

const browserLanguage = typeof navigator !== 'undefined' ? navigator.language?.split('-')[0] : null;
const initialLanguage = supported(savedChoice() || browserLanguage);

void i18n
  .use(initReactI18next)
  .init({
    resources: {
      en: { translation: en },
      hi: { translation: hi },
      gu: { translation: gu },
      mr: { translation: mr },
    },
    lng: initialLanguage,
    fallbackLng: FALLBACK_LANGUAGE,
    interpolation: {
      escapeValue: false,
    },
    returnEmptyString: false,
  });

const setDocumentLanguage = (code: string) => {
  if (typeof document !== 'undefined') document.documentElement.lang = code;
};
setDocumentLanguage(initialLanguage);
i18n.on('languageChanged', setDocumentLanguage);

/** The only way to change the language: keeps to the ones that exist and remembers the choice. */
export function setLanguage(code: string) {
  const language = supported(code);
  try {
    localStorage.setItem(STORAGE_KEY, language);
  } catch {
    // The language still applies for this visit.
  }
  if (language !== i18n.language) void i18n.changeLanguage(language);
}

export default i18n;
