// src/lib/supabase.ts
// Supabase 연결을 한 곳에서 관리하는 파일입니다.
// 앱 전체에서 이 supabase 객체를 import해서 로그인, DB 조회, 저장에 사용합니다.

import AsyncStorage from '@react-native-async-storage/async-storage';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { Platform } from 'react-native';
import 'react-native-url-polyfill/auto';

// .env 파일에 적어둔 Supabase 주소와 anon key를 가져옵니다.
const supabaseUrl = process.env.EXPO_PUBLIC_SUPABASE_URL;
const supabaseAnonKey = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY;

// 값이 비어 있으면 앱 실행 중 바로 원인을 알 수 있게 에러를 보여줍니다.
if (!supabaseUrl || !supabaseAnonKey) {
  throw new Error(
    'Supabase 환경변수가 없습니다. .env 파일에 EXPO_PUBLIC_SUPABASE_URL, EXPO_PUBLIC_SUPABASE_ANON_KEY를 입력하세요.'
  );
}

const isWeb = Platform.OS === 'web';
const isBrowser = typeof window !== 'undefined';

const FETCH_TIMEOUT_MS = 12000;

async function fetchWithTimeout(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);

  try {
    return await fetch(input, {
      ...init,
      signal: controller.signal,
    });
  } finally {
    clearTimeout(timeoutId);
  }
}

/**
 * 일시적 네트워크 실패(Failed to fetch)를 한 번 재시도합니다.
 * auth-js는 fetch 실패 시 console.error를 찍으므로, 여기서 먼저 재시도해 LogBox 노이즈를 줄입니다.
 * 요청이 멈춘 채 끝나지 않으면 로그인도 함께 멈추므로 제한 시간을 둡니다.
 */
async function fetchWithRetry(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  try {
    return await fetchWithTimeout(input, init);
  } catch (firstError) {
    const aborted = firstError instanceof Error && firstError.name === 'AbortError';
    if (aborted) {
      throw firstError;
    }

    await new Promise((resolve) => setTimeout(resolve, 600));
    try {
      return await fetchWithTimeout(input, init);
    } catch {
      throw firstError;
    }
  }
}

// Expo Web SSR 단계에서는 window/localStorage가 없어 임시 저장소를 씁니다.
const memoryStorage = new Map<string, string>();
const serverAuthStorage = {
  getItem: async (key: string) => memoryStorage.get(key) ?? null,
  setItem: async (key: string, value: string) => {
    memoryStorage.set(key, value);
  },
  removeItem: async (key: string) => {
    memoryStorage.delete(key);
  },
};

// 웹 브라우저에서는 localStorage를 써야 세션이 유지됩니다. (앱은 AsyncStorage)
const webAuthStorage = {
  getItem: async (key: string) => {
    try {
      return window.localStorage.getItem(key);
    } catch {
      return null;
    }
  },
  setItem: async (key: string, value: string) => {
    try {
      window.localStorage.setItem(key, value);
    } catch {
      // 사파리 사생활 보호 모드 등에서 저장이 막힐 수 있습니다.
    }
  },
  removeItem: async (key: string) => {
    try {
      window.localStorage.removeItem(key);
    } catch {
      // 무시
    }
  },
};

function createSupabaseClient(mode: 'browser' | 'native' | 'ssr'): SupabaseClient {
  if (mode === 'ssr') {
    return createClient(supabaseUrl!, supabaseAnonKey!, {
      auth: {
        storage: serverAuthStorage,
        persistSession: false,
        autoRefreshToken: false,
        // SSR에서는 URL/세션 자동 복구를 하지 않습니다.
        detectSessionInUrl: false,
        flowType: 'pkce',
        skipAutoInitialize: true,
      },
      global: {
        fetch: fetchWithRetry,
      },
    });
  }

  return createClient(supabaseUrl!, supabaseAnonKey!, {
    auth: {
      storage: mode === 'browser' ? webAuthStorage : AsyncStorage,
      persistSession: true,
      autoRefreshToken: true,
      // OAuth는 /auth/callback 에서 exchangeCodeForSession 으로 직접 처리합니다.
      // true면 일반 페이지 로드에서도 URL을 파싱하다 Failed to fetch 가 LogBox에 뜹니다.
      detectSessionInUrl: false,
      flowType: 'pkce',
    },
    global: {
      fetch: fetchWithRetry,
    },
  });
}

// 브라우저/네이티브는 싱글톤. SSR 번들은 별도 모듈이므로 서로 섞이지 않습니다.
const globalKey = '__missiotrack_supabase__';

function getSupabaseClient(): SupabaseClient {
  if (isWeb && !isBrowser) {
    return createSupabaseClient('ssr');
  }

  if (isWeb && isBrowser) {
    const globalStore = globalThis as typeof globalThis & {
      [key: string]: SupabaseClient | undefined;
    };

    if (!globalStore[globalKey]) {
      globalStore[globalKey] = createSupabaseClient('browser');
    }

    return globalStore[globalKey];
  }

  const globalStore = globalThis as typeof globalThis & {
    [key: string]: SupabaseClient | undefined;
  };

  if (!globalStore[globalKey]) {
    globalStore[globalKey] = createSupabaseClient('native');
  }

  return globalStore[globalKey];
}

export const supabase = getSupabaseClient();
