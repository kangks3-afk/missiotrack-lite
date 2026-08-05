import type { Session } from '@supabase/supabase-js';

import { supabase } from '@/lib/supabase';

function parseOAuthUrl(url: string) {
  const parsedUrl = new URL(url.replace('#', '?'));

  return {
    code: parsedUrl.searchParams.get('code'),
    accessToken: parsedUrl.searchParams.get('access_token'),
    refreshToken: parsedUrl.searchParams.get('refresh_token'),
    error: parsedUrl.searchParams.get('error_description') ?? parsedUrl.searchParams.get('error'),
  };
}

export async function completeOAuthFromUrl(url: string): Promise<Session> {
  const { code, accessToken, refreshToken, error } = parseOAuthUrl(url);

  if (error) {
    throw new Error(error);
  }

  if (code) {
    const { data, error: exchangeError } = await supabase.auth.exchangeCodeForSession(code);

    if (exchangeError) {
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

  const { error } = await supabase.from('profiles').upsert({
    id: user.id,
    display_name: googleName,
    team_name: null,
    home_country: null,
  });

  if (error) {
    throw error;
  }
}
