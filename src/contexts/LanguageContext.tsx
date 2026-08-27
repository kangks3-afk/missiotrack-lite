// src/contexts/LanguageContext.tsx
// 앱 UI 언어(한국어/영어/태국어/힌디어)를 전역으로 관리합니다.
// 복음 제시용 언어(gospelContent 등)와는 별개입니다.

import AsyncStorage from '@react-native-async-storage/async-storage';
import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type FC,
  type ReactNode,
} from 'react';
import { Platform } from 'react-native';

import en from '../../locales/en.json';
import hi from '../../locales/hi.json';
import ko from '../../locales/ko.json';
import th from '../../locales/th.json';

/** 지원 UI 언어 */
export type Language = 'ko' | 'en' | 'th' | 'hi';

function isLanguage(value: string | null): value is Language {
  return value === 'ko' || value === 'en' || value === 'th' || value === 'hi';
}

/** Lite 전용 저장 키 (Full과 같은 기기에 설치될 수 있어 분리) */
export const LANGUAGE_STORAGE_KEY = 'missiotrack_lite_language';

/** Lite는 태국 현장 배포가 우선이므로 기본 언어는 태국어 */
export const DEFAULT_LANGUAGE: Language = 'th';

/**
 * React 밖(예: lineAuth)에서 저장된 UI 언어를 읽습니다.
 * 값이 없거나 유효하지 않으면 기본값(th)을 반환합니다.
 */
export async function getStoredPreferredLanguage(): Promise<Language> {
  try {
    const saved = await AsyncStorage.getItem(LANGUAGE_STORAGE_KEY);
    if (isLanguage(saved)) {
      return saved;
    }
  } catch {
    // 읽기 실패 시 기본 언어 사용
  }
  return DEFAULT_LANGUAGE;
}

type LocaleTree = Record<string, unknown>;

const LOCALE_MAP: Record<Language, LocaleTree> = {
  ko: ko as LocaleTree,
  en: en as LocaleTree,
  th: th as LocaleTree,
  hi: hi as LocaleTree,
};

type LanguageContextValue = {
  /** 현재 UI 언어 */
  language: Language;
  /** 언어를 바꾸고 AsyncStorage에 저장합니다 */
  setLanguage: (lang: Language) => Promise<void>;
  /**
   * 저장된 언어 설정이 없으면 true (최초 실행).
   * 언어 선택 화면 표시 여부에 사용합니다.
   */
  isFirstLaunch: boolean;
  /** AsyncStorage에서 언어를 읽는 중이면 true */
  isLanguageLoading: boolean;
  /**
   * 점(.) 구분 키로 번역 문자열을 반환합니다.
   * 예) t('tabs.gospel') → '복음전하기' / 'Gospel' / 'ข่าวประเสริฐ' / 'सुसमाचार'
   * 키가 없으면 key 문자열을 그대로 반환합니다.
   */
  t: (key: string) => string;
};

/**
 * Fast Refresh(HMR) 중 createContext가 새로 만들어지면
 * Provider/Consumer 인스턴스가 어긋나 useLanguage가 null을 봅니다.
 * globalThis에 고정해 개발 중에도 같은 Context를 쓰게 합니다.
 */
const LANGUAGE_CONTEXT_KEY = '__missiotrack_lite_language_context__';

type GlobalWithLanguageContext = typeof globalThis & {
  [LANGUAGE_CONTEXT_KEY]?: React.Context<LanguageContextValue | null>;
};

const LanguageContext =
  (globalThis as GlobalWithLanguageContext)[LANGUAGE_CONTEXT_KEY] ??
  createContext<LanguageContextValue | null>(null);

(globalThis as GlobalWithLanguageContext)[LANGUAGE_CONTEXT_KEY] = LanguageContext;

/** nested JSON에서 'a.b.c' 형태의 키로 문자열을 찾습니다. */
function lookupTranslation(tree: LocaleTree, key: string): string | null {
  const parts = key.split('.');
  let current: unknown = tree;

  for (const part of parts) {
    if (!current || typeof current !== 'object' || !(part in current)) {
      return null;
    }
    current = (current as LocaleTree)[part];
  }

  return typeof current === 'string' ? current : null;
}

export const LanguageProvider: FC<{ children: ReactNode }> = ({ children }) => {
  const [language, setLanguageState] = useState<Language>(DEFAULT_LANGUAGE);
  const [isFirstLaunch, setIsFirstLaunch] = useState(true);
  const [isLanguageLoading, setIsLanguageLoading] = useState(true);

  // 앱 시작 시 저장된 UI 언어를 불러옵니다.
  useEffect(() => {
    let isMounted = true;

    const loadingWatchdog = setTimeout(() => {
      if (isMounted) {
        setIsLanguageLoading(false);
      }
    }, 2500);

    async function loadLanguage() {
      try {
        let saved: string | null = null;
        if (Platform.OS === 'web' && typeof window !== 'undefined') {
          try {
            saved = window.localStorage.getItem(LANGUAGE_STORAGE_KEY);
          } catch {
            saved = await AsyncStorage.getItem(LANGUAGE_STORAGE_KEY);
          }
        } else {
          saved = await AsyncStorage.getItem(LANGUAGE_STORAGE_KEY);
        }

        if (!isMounted) {
          return;
        }

        if (isLanguage(saved)) {
          setLanguageState(saved);
          setIsFirstLaunch(false);
        } else {
          // 저장된 값이 없으면 최초 실행으로 보고, 기본 표시 언어만 태국어로 둡니다.
          setLanguageState(DEFAULT_LANGUAGE);
          setIsFirstLaunch(true);
        }
      } catch {
        if (isMounted) {
          setLanguageState(DEFAULT_LANGUAGE);
          setIsFirstLaunch(true);
        }
      } finally {
        if (isMounted) {
          setIsLanguageLoading(false);
        }
      }
    }

    void loadLanguage();

    return () => {
      isMounted = false;
      clearTimeout(loadingWatchdog);
    };
  }, []);

  const setLanguage = useCallback(async (lang: Language) => {
    setLanguageState(lang);
    setIsFirstLaunch(false);

    try {
      await AsyncStorage.setItem(LANGUAGE_STORAGE_KEY, lang);
    } catch {
      // 저장 실패해도 화면 언어는 즉시 바뀌게 둡니다.
      console.warn('[LanguageContext] Failed to persist language', lang);
    }
  }, []);

  const t = useCallback(
    (key: string) => {
      const translated = lookupTranslation(LOCALE_MAP[language], key);
      return translated ?? key;
    },
    [language]
  );

  const value = useMemo(
    () => ({
      language,
      setLanguage,
      isFirstLaunch,
      isLanguageLoading,
      t,
    }),
    [language, setLanguage, isFirstLaunch, isLanguageLoading, t]
  );

  return <LanguageContext.Provider value={value}>{children}</LanguageContext.Provider>;
};

/** 어떤 화면에서든 UI 번역 텍스트를 꺼낼 때 사용합니다. */
export const useLanguage = () => {
  const context = useContext(LanguageContext);

  if (!context) {
    throw new Error('useLanguage must be used within a LanguageProvider');
  }

  return context;
};
