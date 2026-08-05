// src/app/auth/callback.tsx
// OAuth 콜백 처리 화면입니다. (웹: Google / LINE)
// detectSessionInUrl 을 끄고, URL의 code/token을 직접 세션으로 교환합니다.

import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';

import { completeOAuthFromUrl, ensureGoogleProfile } from '@/lib/auth-oauth';
import { isLineUser, upsertLineProfileFromSession } from '@/lib/lineAuth';

export default function AuthCallbackScreen() {
  const [message, setMessage] = useState('로그인을 마무리하는 중입니다...');

  useEffect(() => {
    let isActive = true;

    async function finishOAuth() {
      try {
        const callbackUrl = typeof window !== 'undefined' ? window.location.href : '';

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
        if (typeof window !== 'undefined') {
          window.history.replaceState({}, document.title, '/');
        }

        router.replace('/present-gospel');
      } catch (error) {
        if (!isActive) {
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
  }, []);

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
