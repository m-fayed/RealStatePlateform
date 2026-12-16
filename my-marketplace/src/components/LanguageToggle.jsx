import { useLanguage } from '../hooks/useLanguage';

export default function LanguageToggle({ className = '' }) {
  const { t, toggleLanguage } = useLanguage();
  return (
    <button type="button" onClick={toggleLanguage} className={`btn-ghost btn-sm ${className}`} lang={t('otherLanguageCode')}>
      {t('otherLanguageName')}
    </button>
  );
}
