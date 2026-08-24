// src/app/auth/callback.tsx
// OAuth 콜백 처리 화면입니다. (웹 + 네이티브 딥링크)
// detectSessionInUrl 을 끄고, URL의 code/token을 직접 세션으로 교환합니다.
// 네이티브에서는 window.location 이 없으므로 Linking / 라우트 파라미터를 사용합니다.

import * as Linking from 'expo-linking';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Platform, StyleSheet, Text, View } from 'react-native';

import { completeOAuthFromUrl, ensureGoogleProfile } from '@/lib/auth-oauth';
import { isLineUser, upsertLineProfileFromSession } from '@/lib/lineAuth';
import { NATIVE_OAUTH_REDIRECT_TO } from '@/lib/oauth-redirect';
import { supabase } from '@/lib/supabase';

function firstParam(value: string | string[] | undefined): string | undefined {
  if (typeof value === 'string' && value) {
    return value;
  }
  if (Array.isArray(value) && typeof value[0] === 'string' && value[0]) {
    return value[0];
  }
  return undefined;
}

/** 라우트 쿼리만으로 콜백 URL을 재구성합니다. (딥링크가 Linking에 없을 때 보조) */
function buildCallbackUrlFromParams(params: Record<string, string | string[] | undefined>): string | null {
  const code = firstParam(params.code);
  const accessToken = firstParam(params.access_token);
  const refreshToken = firstParam(params.refresh_token);
  const error = firstParam(params.error);
  const errorDescription = firstParam(params.error_description);
  const errorCode = firstParam(params.error_code);

  if (!code && !(accessToken && refreshToken) && !error && !errorDescription) {
    return null;
  }

  const query = new URLSearchParams();
  if (code) {
    query.set('code', code);
  }
  if (accessToken) {
    query.set('access_token', accessToken);
  }
  if (refreshToken) {
    query.set('refresh_token', refreshToken);
  }
  if (error) {
    query.set('error', error);
  }
  if (errorDescription) {
    query.set('error_description', errorDescription);
  }
  if (errorCode) {
    query.set('error_code', errorCode);
  }

  return `${NATIVE_OAUTH_REDIRECT_TO}?${query.toString()}`;
}

async function resolveCallbackUrl(
  linkingUrl: string | null,
  params: Record<string, string | string[] | undefined>
): Promise<string> {
  if (Platform.OS === 'web' && typeof window !== 'undefined' && window.location?.href) {
    return window.location.href;
  }

  if (linkingUrl) {
    return linkingUrl;
  }

  const initialUrl = await Linking.getInitialURL();
  if (initialUrl) {
    return initialUrl;
  }

  const fromParams = buildCallbackUrlFromParams(params);
  if (fromParams) {
    return fromParams;
  }

  return '';
}

export default function AuthCallbackScreen() {
  const [message, setMessage] = useState('로그인을 마무리하는 중입니다...');
  const linkingUrl = Linking.useLinkingURL();
  const params = useLocalSearchParams();

  const code = firstParam(params.code);
  const accessToken = firstParam(params.access_token);
  const oauthError = firstParam(params.error) ?? firstParam(params.error_description);

  useEffect(() => {
    let isActive = true;

    async function finishOAuth() {
      try {
        // openAuthSessionAsync 가 이미 세션을 만든 뒤 딥링크로 들어온 경우
        const { data: existing } = await supabase.auth.getSession();
        if (existing.session) {
          if (!isActive) {
            return;
          }
          router.replace('/present-gospel');
          return;
        }

        const callbackUrl = await resolveCallbackUrl(
          linkingUrl,
          params as Record<string, string | string[] | undefined>
        );

        if (!callbackUrl) {
          throw new Error('OAuth callback URL을 읽지 못했습니다.');
        }

        const session = await completeOAuthFromUrl(callbackUrl);

        // LINE이면 LINE 프로필 upsert, 그 외(Google 등)는 기존 Google 프로필 헬퍼
        if (isLineUser(session.user)) {
          await upsertLineProfileFromSession(session);
        } else {
          await ensureGoogleProfile(session);
        }

        if (!isActive) {
          return;
        }

        // 쿼리 파라미터(code)를 남겨두면 새로고침 시 재사용 오류가 납니다.
        if (Platform.OS === 'web' && typeof window !== 'undefined' && window.history?.replaceState) {
          window.history.replaceState({}, document.title, '/');
        }

        router.replace('/present-gospel');
      } catch (error) {
        if (!isActive) {
          return;
        }

        // 레이스로 코드 교환이 한 번 실패해도 세션이 있으면 성공으로 처리합니다.
        const { data: existing } = await supabase.auth.getSession();
        if (existing.session) {
          router.replace('/present-gospel');
          return;
        }

        const text = error instanceof Error ? error.message : '알 수 없는 오류가 발생했습니다.';
        console.error('[auth/callback]', text);
        setMessage(`로그인 처리 실패: ${text}`);
      }
    }

    void finishOAuth();

    return () => {
      isActive = false;
    };
    // params 객체 전체가 아니라 OAuth 관련 값만 의존해 불필요한 재실행을 막습니다.
  }, [linkingUrl, code, accessToken, oauthError]);

  return (
    <View style={styles.container}>
      <ActivityIndicator color="#d4a843" size="large" />
      <Text style={styles.text}>{message}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#f4f1ea',
    paddingHorizontal: 24,
  },
  text: {
    marginTop: 14,
    color: '#6b7180',
    fontSize: 14,
    textAlign: 'center',
    lineHeight: 20,
  },
});
