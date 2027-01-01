import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import { ar, en } from './strings';

export type Language = 'ar' | 'en';
const KEY = 'hrms.language';

const applyDirection = (lng: string) => {
  document.documentElement.lang = lng;
  document.documentElement.dir = lng === 'ar' ? 'rtl' : 'ltr';
};

const stored = localStorage.getItem(KEY);
void i18n.use(initReactI18next).init({
  resources: { ar: { translation: ar }, en: { translation: en } },
  lng: stored === 'en' ? 'en' : 'ar',
  fallbackLng: 'en',
  interpolation: { escapeValue: false },
  initAsync: false,
});
applyDirection(i18n.language);
i18n.on('languageChanged', (lng) => {
  localStorage.setItem(KEY, lng);
  applyDirection(lng);
});

export const toggleLanguage = async (): Promise<Language> => {
  const next: Language = i18n.language === 'ar' ? 'en' : 'ar';
  await i18n.changeLanguage(next);
  return next;
};
export default i18n;
