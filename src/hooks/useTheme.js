import { useEffect, useState } from 'react';

const KEY = 'advarix_theme';
function read() {
  try {
    return localStorage.getItem(KEY) || 'dark';
  } catch {
    return 'dark';
  }
}

export function applyTheme(theme) {
  const el = document.documentElement;
  el.classList.remove('dark', 'light');
  el.classList.add(theme === 'light' ? 'light' : 'dark');
}

export function useTheme() {
  const [theme, setTheme] = useState(read);
  useEffect(() => {
    applyTheme(theme);
    try {
      localStorage.setItem(KEY, theme);
    } catch {
      /* private mode */
    }
  }, [theme]);
  return [theme, setTheme, () => setTheme(theme === 'dark' ? 'light' : 'dark')];
}
