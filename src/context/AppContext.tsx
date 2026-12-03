import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { getDict } from '../i18n/translations';
import { apiRequest, setAuthToken } from '../lib/api';
import type { Language, ThemeMode, UserSession } from '../types/platform';

interface AppContextValue {
  user: UserSession | null;
  loadingAuth: boolean;
  superAdminClaimed: boolean;
  lang: Language;
  setLang: (lang: Language) => void;
  theme: ThemeMode;
  toggleTheme: () => void;
  route: string;
  navigate: (path: string) => void;
  refreshAuth: () => Promise<UserSession | null>;
  applyLoginSuccess: (token: string, user: UserSession) => void;
  logout: () => Promise<void>;
  dict: ReturnType<typeof getDict>;
}

const AppContext = createContext<AppContextValue | null>(null);

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<UserSession | null>(null);
  const [loadingAuth, setLoadingAuth] = useState(true);
  const [superAdminClaimed, setSuperAdminClaimed] = useState(true);
  const [lang, setLangState] = useState<Language>(() => {
    const saved = localStorage.getItem('hamkor_lang');
    return saved === 'tg' || saved === 'en' ? saved : 'ru';
  });
  const [theme, setTheme] = useState<ThemeMode>(() => {
    const saved = localStorage.getItem('hamkor_theme');
    return saved === 'dark' ? 'dark' : 'light';
  });
  const [route, setRoute] = useState<string>(() => window.location.pathname || '/');

  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    localStorage.setItem('hamkor_theme', theme);
  }, [theme]);

  useEffect(() => {
    localStorage.setItem('hamkor_lang', lang);
    document.documentElement.lang = lang;
  }, [lang]);

  useEffect(() => {
    const onPopState = () => {
      setRoute(window.location.pathname || '/');
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const navigate = useCallback((nextPath: string) => {
    if (nextPath !== window.location.pathname) {
      window.history.pushState({}, '', nextPath);
      setRoute(nextPath);
      window.scrollTo({ top: 0, behavior: 'auto' });
    }
  }, []);

  const setLang = useCallback(
    (next: Language) => {
      setLangState(next);
      if (user) {
        apiRequest('/api/auth/preferences', {
          method: 'PATCH',
          body: JSON.stringify({ preferredLang: next }),
        }).catch(() => {});
      }
    },
    [user]
  );

  const toggleTheme = useCallback(() => {
    setTheme((prev) => (prev === 'light' ? 'dark' : 'light'));
  }, []);

  const refreshAuth = useCallback(async () => {
    try {
      const data = await apiRequest<{
        user: UserSession | null;
        token?: string | null;
        superAdminClaimed: boolean;
      }>('/api/auth/me');
      setAuthToken(data.user && data.token ? data.token : null);
      setUser(data.user);
      setSuperAdminClaimed(data.superAdminClaimed);
      return data.user;
    } catch {
      setAuthToken(null);
      setUser(null);
      return null;
    } finally {
      setLoadingAuth(false);
    }
  }, []);

  useEffect(() => {
    refreshAuth();
  }, [refreshAuth]);

  const applyLoginSuccess = useCallback((token: string, nextUser: UserSession) => {
    setAuthToken(token);
    setUser(nextUser);
    if (nextUser.role === 'super_admin') {
      setSuperAdminClaimed(true);
    }
  }, []);

  const logout = useCallback(async () => {
    try {
      await apiRequest('/api/auth/logout', { method: 'POST' });
    } catch {
      // ignore
    }
    setAuthToken(null);
    setUser(null);
    navigate('/');
  }, [navigate]);

  return (
    <AppContext.Provider
      value={{
        user,
        loadingAuth,
        superAdminClaimed,
        lang,
        setLang,
        theme,
        toggleTheme,
        route,
        navigate,
        refreshAuth,
        applyLoginSuccess,
        logout,
        dict: getDict(lang),
      }}
    >
      {children}
    </AppContext.Provider>
  );
}

export function useApp() {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used inside AppProvider');
  return ctx;
}
