// src/lib/auth-oauth.ts
// OAuth 콜백 URL 파싱·세션 교환·에러 안내 공통 헬퍼입니다.

import type { Session } from '@supabase/supabase-js';

import { supabase } from '@/lib/supabase';

function parseOAuthUrl(url: string) {
  // query(?...)와 hash(#...) 모두에서 OAuth 파라미터를 읽습니다.
  const withHashAsQuery = url.includes('#') ? url.replace('#', '?') : url;
  const parsedUrl = new URL(withHashAsQuery);

  return {
    code: parsedUrl.searchParams.get('code'),
    accessToken: parsedUrl.searchParams.get('access_token'),
    refreshToken: parsedUrl.searchParams.get('refresh_token'),
    error: parsedUrl.searchParams.get('error_description') ?? parsedUrl.searchParams.get('error'),
    errorCode: parsedUrl.searchParams.get('error_code'),
  };
}

/** LINE/Google OAuth 실패 문구를 현장용 안내로 바꿉니다. */
export function formatOAuthErrorMessage(raw: string | null | undefined): string | null {
  if (!raw) {
    return null;
  }

  const text = decodeURIComponent(raw.replace(/\+/g, ' '));

  if (/user profile from external provider/i.test(text)) {
    return (
      'LINE 프로필을 Supabase가 가져오지 못했습니다. ' +
      'Authentication → Custom OAuth(line)를 Manual(OAuth2)로 두고 ' +
      'Userinfo URL(https://api.line.me/oauth2/v2.1/userinfo)과 ' +
      'Allow users without email=ON을 확인하세요.'
    );
  }

  if (/user email from external provider/i.test(text)) {
    return (
      'LINE에서 이메일을 받지 못했습니다. ' +
      'Supabase Custom OAuth(line)에서 Allow users without email을 켜세요.'
    );
  }

  return text;
}

/**
 * 현재 URL(또는 인자 URL)에 OAuth error가 있으면 메시지를 반환하고,
 * 웹이면 주소창에서 error 파라미터를 지웁니다.
 */
export function consumeOAuthErrorFromUrl(url?: string): string | null {
  const target =
    url ??
    (typeof window !== 'undefined' && window.location?.href ? window.location.href : '');

  if (!target) {
    return null;
  }

  const { error } = parseOAuthUrl(target);
  const message = formatOAuthErrorMessage(error);

  if (
    message &&
    typeof window !== 'undefined' &&
    window.location &&
    (window.location.search?.includes('error') || window.location.hash?.includes('error'))
  ) {
    window.history.replaceState({}, document.title, window.location.pathname);
  }

  return message;
}

async function getExistingSessionOrNull(): Promise<Session | null> {
  const { data } = await supabase.auth.getSession();
  return data.session ?? null;
}

export async function completeOAuthFromUrl(url: string): Promise<Session> {
  const { code, accessToken, refreshToken, error } = parseOAuthUrl(url);

  if (error) {
    throw new Error(formatOAuthErrorMessage(error) ?? error);
  }

  if (code) {
    const { data, error: exchangeError } = await supabase.auth.exchangeCodeForSession(code);

    if (exchangeError) {
      // openAuthSessionAsync 와 /auth/callback 이 동시에 코드를 쓸 수 있습니다.
      const existing = await getExistingSessionOrNull();
      if (existing) {
        return existing;
      }
      throw exchangeError;
    }

    if (!data.session) {
      throw new Error('OAuth 코드를 세션으로 바꾸지 못했습니다.');
    }

    return data.session;
  }

  if (accessToken && refreshToken) {
    const { data, error: sessionError } = await supabase.auth.setSession({
      access_token: accessToken,
      refresh_token: refreshToken,
    });

    if (sessionError) {
      const existing = await getExistingSessionOrNull();
      if (existing) {
        return existing;
      }
      throw sessionError;
    }

    if (!data.session) {
      throw new Error('OAuth 토큰으로 세션을 만들지 못했습니다.');
    }

    return data.session;
  }

  throw new Error('OAuth 응답에서 code 또는 token을 찾지 못했습니다.');
}

export async function ensureGoogleProfile(session: Session) {
  const user = session.user;
  const googleName =
    user.user_metadata?.full_name ||
    user.user_metadata?.name ||
    user.email ||
    'Missiotrack User';

  const base = {
    id: user.id,
    display_name: googleName,
    preferred_language: 'th',
  };

  const withExtras = { ...base, team_name: null, home_country: null };
  const first = await supabase.from('profiles').upsert(withExtras);
  if (!first.error) {
    return;
  }

  // team_name 등이 없는 스키마면 최소 필드로 재시도 (로그인 흐름을 깨지 않음)
  const second = await supabase.from('profiles').upsert(base);
  if (second.error) {
    console.warn('[auth-oauth] ensureGoogleProfile failed:', second.error.message);
  }
}
