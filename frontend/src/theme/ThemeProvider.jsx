import { createContext, useCallback, useContext, useEffect, useState } from 'react';

const ThemeContext = createContext({ tema: 'light', alternar: () => {} });

function temaInicial() {
  const actual = document.documentElement.dataset.theme;
  if (actual === 'light' || actual === 'dark') return actual;
  return window.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

export function ThemeProvider({ children }) {
  const [tema, setTema] = useState(temaInicial);

  useEffect(() => {
    document.documentElement.dataset.theme = tema;
    try { localStorage.setItem('tema', tema); } catch { /* navegador sin almacenamiento */ }
  }, [tema]);

  const alternar = useCallback(() => setTema((t) => (t === 'dark' ? 'light' : 'dark')), []);
  return <ThemeContext.Provider value={{ tema, alternar }}>{children}</ThemeContext.Provider>;
}

export const useTheme = () => useContext(ThemeContext);
