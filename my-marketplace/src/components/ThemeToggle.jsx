import { useLanguage } from '../hooks/useLanguage';
export default function ThemeToggle({ theme, onToggle, className = '' }) {
  const { t: translate } = useLanguage();
  const label = theme === 'dark' ? translate('lightMode') : translate('darkMode');

  return (
    <button
      type="button"
      onClick={onToggle}
      className={`btn-ghost btn-sm ${className}`}
      aria-label={label}
      title={label}
    >
      <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        {theme === 'dark' ? (
          <>
            <circle cx="12" cy="12" r="4" />
            <path d="M12 2v2m0 16v2M2 12h2m16 0h2M4.93 4.93l1.42 1.42m11.3 11.3 1.42 1.42M4.93 19.07l1.42-1.42m11.3-11.3 1.42-1.42" />
          </>
        ) : (
          <path d="M20.9 13.1A9 9 0 0 1 10.9 3.1a9 9 0 1 0 10 10Z" />
        )}
      </svg>
    </button>
  );
}
