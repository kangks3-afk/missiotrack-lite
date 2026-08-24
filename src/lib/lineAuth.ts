// src/lib/lineAuth.ts
// LINE Custom OAuth(Supabase provider 식별자: custom:line) 로그인/로그아웃 헬퍼입니다.
// 딥링크 scheme — app.json의 "missiotrack" → missiotrack://auth/callback (고정)
//
// Supabase Dashboard 필수(프로필 오류 방지):
// - Custom OAuth "line" → Manual configuration (OAuth2), NOT Auto-discovery OIDC
// - Authorization: https://access.line.me/oauth2/v2.1/authorize
// - Token: https://api.line.me/oauth2/v2.1/token
// - Userinfo: https://api.line.me/oauth2/v2.1/userinfo
// - Scopes: openid profile (email은 선택)
// - Allow users without email: ON
// - LINE Developers Callback: https://<project>.supabase.co/auth/v1/callback

import * as WebBrowser from 'expo-web-browser';
import { Platform } from 'react-native';
import type { Provider, Session, User } from '@supabase/supabase-js';

import { getStoredPreferredLanguage } from '@/contexts/LanguageContext';
import { completeOAuthFromUrl } from '@/lib/auth-oauth';
import { getOAuthRedirectTo } from '@/lib/oauth-redirect';
import { supabase } from '@/lib/supabase';

// 브라우저 인증 세션이 앱으로 돌아온 뒤 정리되도록 한 번 호출합니다.
WebBrowser.maybeCompleteAuthSession();

/** Supabase에 등록한 LINE Custom OAuth provider 식별자 */
export const LINE_OAUTH_PROVIDER = 'custom:line' as Provider;

/** LINE Login v2.1 — openid+profile. email은 계정에 없을 수 있어 필수로 두지 않습니다. */
const LINE_OAUTH_SCOPES = 'openid profile';

/** 세션/유저가 LINE Custom OAuth로 로그인했는지 판별합니다. */
export function isLineUser(user: User): boolean {
  const provider = user.app_metadata?.provider;
  if (provider === LINE_OAUTH_PROVIDER || provider === 'line') {
    return true;
  }

  const identities = user.identities ?? [];
  return identities.some(
    (identity) => identity.provider === LINE_OAUTH_PROVIDER || identity.provider === 'line'
  );
}

export type LineAuthResult =
  | {
      ok: true;
      session: Session;
    }
  | {
      /** 웹에서 전체 페이지로 OAuth URL에 이동 — /auth/callback에서 세션 마무리 */
      ok: true;
      redirectedOnWeb: true;
    }
  | {
      ok: false;
      /** 사용자가 브라우저에서 취소한 경우 */
      cancelled?: boolean;
      error: string;
    };

/**
 * user_metadata에서 LINE 프로필 필드(name, picture, sub)를 꺼냅니다.
 * Custom OAuth 매핑에 따라 키가 조금 다를 수 있어 보조 키도 함께 봅니다.
 */
function extractLineProfile(user: User) {
  const meta = (user.user_metadata ?? {}) as Record<string, unknown>;

  const name =
    (typeof meta.name === 'string' && meta.name) ||
    (typeof meta.full_name === 'string' && meta.full_name) ||
    (typeof meta.display_name === 'string' && meta.display_name) ||
    null;

  const picture =
    (typeof meta.picture === 'string' && meta.picture) ||
    (typeof meta.avatar_url === 'string' && meta.avatar_url) ||
    null;

  const sub =
    (typeof meta.sub === 'string' && meta.sub) ||
    (typeof meta.provider_id === 'string' && meta.provider_id) ||
    null;

  return { name, picture, sub };
}

/**
 * LINE 로그인 세션으로 profiles 행을 upsert합니다.
 * preferred_language는 앱에 저장된 UI 언어(기본 th)를 사용합니다.
 */
export async function upsertLineProfileFromSession(session: Session): Promise<void> {
  const { name, picture, sub } = extractLineProfile(session.user);
  const preferredLanguage = await getStoredPreferredLanguage();

  const { error } = await supabase.from('profiles').upsert({
    id: session.user.id,
    display_name: name || session.user.email || 'LINE User',
    avatar_url: picture,
    line_user_id: sub,
    preferred_language: preferredLanguage,
  });

  if (error) {
    throw error;
  }
}

/**
 * LINE OAuth로 로그인합니다.
 * 1) signInWithOAuth로 인증 URL 발급
 * 2) 시스템 브라우저에서 로그인
 * 3) 콜백 URL의 code를 exchangeCodeForSession으로 세션 생성
 * 4) profiles에 LINE 프로필 upsert
 */
export async function signInWithLine(): Promise<LineAuthResult> {
  try {
    const redirectTo = getOAuthRedirectTo();

    const { data, error } = await supabase.auth.signInWithOAuth({
      provider: LINE_OAUTH_PROVIDER,
      options: {
        redirectTo,
        scopes: LINE_OAUTH_SCOPES,
        skipBrowserRedirect: true,
      },
    });

    if (error) {
      return { ok: false, error: error.message };
    }

    if (!data.url) {
      return { ok: false, error: 'LINE 로그인 URL을 만들지 못했습니다.' };
    }

    // 웹: 전체 페이지 이동 후 /auth/callback에서 세션 교환 (Google과 동일 패턴)
    if (Platform.OS === 'web') {
      if (typeof window !== 'undefined' && window.location?.assign) {
        window.location.assign(data.url);
      }
      return { ok: true, redirectedOnWeb: true };
    }

    const result = await WebBrowser.openAuthSessionAsync(data.url, redirectTo);

    if (result.type !== 'success' || !result.url) {
      return {
        ok: false,
        cancelled: result.type !== 'success',
        error:
          result.type === 'success'
            ? 'LINE 로그인 콜백 URL을 받지 못했습니다.'
            : 'LINE 로그인이 취소되었습니다.',
      };
    }

    const session = await completeOAuthFromUrl(result.url);
    await upsertLineProfileFromSession(session);

    return { ok: true, session };
  } catch (error) {
    const message =
      error instanceof Error ? error.message : 'LINE 로그인 중 알 수 없는 오류가 발생했습니다.';
    return { ok: false, error: message };
  }
}

/** LINE(및 현재 Supabase) 세션을 종료합니다. */
export async function signOut(): Promise<{ ok: true } | { ok: false; error: string }> {
  try {
    const { error } = await supabase.auth.signOut();
    if (error) {
      return { ok: false, error: error.message };
    }
    return { ok: true };
  } catch (error) {
    const message =
      error instanceof Error ? error.message : '로그아웃 중 알 수 없는 오류가 발생했습니다.';
    return { ok: false, error: message };
  }
}
