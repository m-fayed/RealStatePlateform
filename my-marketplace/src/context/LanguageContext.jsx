import { useCallback, useLayoutEffect, useMemo, useState } from 'react';
import { LanguageContext } from './language';
import { applyLanguage, readLanguage, translate, localeFor } from '../i18n/language';

export function LanguageProvider({ children }) {
  const [language, setLanguage] = useState(readLanguage);
  const t = useCallback((key, values) => translate(key, values, language), [language]);
  const toggleLanguage = useCallback(() => {
    const next = language === 'en' ? 'ar' : 'en';
    applyLanguage(next);
    setLanguage(next);
  }, [language]);

  useLayoutEffect(() => {
    applyLanguage(language);
    document.title = t('pageTitle');
    document.querySelector('meta[name="description"]')?.setAttribute('content', t('pageDescription'));
  }, [language, t]);

  const value = useMemo(() => ({ language, locale: localeFor(language), t, toggleLanguage }), [language, t, toggleLanguage]);
  return <LanguageContext.Provider value={value}>{children}</LanguageContext.Provider>;
}
