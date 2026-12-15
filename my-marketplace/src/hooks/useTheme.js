import { useState } from 'react';

export function useTheme() {
  // The head script has already resolved storage and the system preference.
  const [theme, setTheme] = useState(() =>
    document.documentElement.classList.contains('dark') ? 'dark' : 'light');

  const toggleTheme = () => {
    const nextTheme = theme === 'dark' ? 'light' : 'dark';
    document.documentElement.classList.toggle('dark', nextTheme === 'dark');
    setTheme(nextTheme);
    try { localStorage.setItem('aqari-theme', nextTheme); } catch { /* Keep the toggle usable without storage. */ }
  };

  return { theme, toggleTheme };
}
