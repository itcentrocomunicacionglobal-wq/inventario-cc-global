import React, { createContext, useContext, useEffect, useState } from 'react';
import type { Language } from '../types';
import { getTranslation, TRANSLATIONS } from './translations';
import { convertZhToTw } from './zhTwConvert';

type AnyTranslation = (typeof TRANSLATIONS)[Language];

interface LanguageContextValue {
  language: Language;
  setLanguage: (lang: Language) => void;
  t: AnyTranslation;
  tr: (es: string, en: string, zh: string, zhTw?: string) => string;
}

const STORAGE_KEY = 'ccglobal_language';

const LanguageContext = createContext<LanguageContextValue | undefined>(undefined);

export function LanguageProvider({ children }: { children: React.ReactNode }) {
  const [language, setLanguageState] = useState<Language>(() => {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved === 'ES' || saved === 'EN' || saved === 'ZH' || saved === 'ZH-TW') {
      return saved;
    }
    return 'ES';
  });

  useEffect(() => {
    localStorage.setItem(STORAGE_KEY, language);
    document.documentElement.lang =
      language === 'ZH-TW' ? 'zh-TW' : language === 'ZH' ? 'zh-CN' : language.toLowerCase();
  }, [language]);

  const setLanguage = (lang: Language) => setLanguageState(lang);
  const t = getTranslation(language);
  const tr = (es: string, en: string, zh: string, zhTw?: string) => {
    if (language === 'ZH-TW') return zhTw ?? convertZhToTw(zh);
    if (language === 'ZH') return zh;
    if (language === 'EN') return en;
    return es;
  };

  return (
    <LanguageContext.Provider value={{ language, setLanguage, t, tr }}>
      {children}
    </LanguageContext.Provider>
  );
}

export function useLanguage(): LanguageContextValue {
  const ctx = useContext(LanguageContext);
  if (!ctx) throw new Error('useLanguage must be used within LanguageProvider');
  return ctx;
}

export function useTr() {
  return useLanguage().tr;
}
