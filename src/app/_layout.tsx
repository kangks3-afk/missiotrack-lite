// src/app/_layout.tsx
// 앱 루트 레이아웃입니다.
// LanguageProvider로 UI 언어를, AuthProvider로 세션·직분을 전역 제공합니다.
// 최초 실행(isFirstLaunch)이면 언어 선택 화면을 먼저 보여줍니다.

import '../global.css';
import { DarkTheme, DefaultTheme, router, Slot, ThemeProvider, useSegments } from 'expo-router';
import { useEffect } from 'react';
import { ActivityIndicator, StyleSheet, Text, useColorScheme, View } from 'react-native';
import { SafeAreaProvider, initialWindowMetrics } from 'react-native-safe-area-context';

import { AnimatedSplashOverlay } from '@/components/animated-icon';
import AppTabs from '@/components/app-tabs';
import { AuthProvider, useAuth } from '@/contexts/AuthContext';
import { LanguageProvider, useLanguage } from '@/contexts/LanguageContext';

function RootNavigator() {
  const colorScheme = useColorScheme();
  const segments = useSegments();
  const isAuthRoute = segments[0] === 'auth';
  const isAuthCallback = isAuthRoute && segments[1] === 'callback';
  const isLanguageSelectRoute = segments[0] === 'language-select';
  const { session, isAuthLoading } = useAuth();
  const { isFirstLaunch, isLanguageLoading } = useLanguage();

  useEffect(() => {
    // 언어·세션 로딩이 끝날 때까지 리다이렉트하지 않습니다.
    if (isLanguageLoading || isAuthLoading) {
      return;
    }

    // 최초 실행: 언어 선택 화면으로 보냅니다.
    if (isFirstLaunch) {
      if (!isLanguageSelectRoute) {
        router.replace('/language-select' as never);
      }
      return;
    }

    // 언어를 이미 고른 뒤 language-select에 남아 있으면 로그인/메인으로 보냅니다.
    if (isLanguageSelectRoute) {
      router.replace((session ? '/present-gospel' : '/auth') as never);
      return;
    }

    // 로그인하지 않은 사용자는 로그인 화면으로 보냅니다.
    if (!session && !isAuthRoute) {
      router.replace('/auth' as never);
      return;
    }

    // 로그인 화면에서만 복음전하기(첫 탭)로 보냅니다. OAuth callback 처리 중에는 건드리지 않습니다.
    if (session && isAuthRoute && !isAuthCallback) {
      router.replace('/present-gospel');
    }
  }, [
    isAuthCallback,
    isAuthLoading,
    isAuthRoute,
    isFirstLaunch,
    isLanguageLoading,
    isLanguageSelectRoute,
    session,
  ]);

  const showBootstrapLoading = isLanguageLoading || (isAuthLoading && !isLanguageSelectRoute);

  return (
    <ThemeProvider value={colorScheme === 'dark' ? DarkTheme : DefaultTheme}>
      <AnimatedSplashOverlay />
      {showBootstrapLoading ? (
        <View style={styles.loadingContainer}>
          <ActivityIndicator color="#d4a843" size="large" />
          <Text style={styles.loadingText}>
            {isLanguageLoading
              ? '언어 설정을 확인하는 중입니다...'
              : '로그인 상태를 확인하는 중입니다...'}
          </Text>
        </View>
      ) : isFirstLaunch || isLanguageSelectRoute ? (
        // 최초 언어 선택 화면 (탭 밖)
        <Slot />
      ) : isAuthRoute ? (
        // 로그인/OAuth callback 화면은 탭 밖 단독 화면으로 렌더링합니다.
        <Slot />
      ) : isAuthLoading || !session ? (
        <View style={styles.loadingContainer}>
          <ActivityIndicator color="#d4a843" size="large" />
          <Text style={styles.loadingText}>
            {isAuthLoading
              ? '로그인 상태를 확인하는 중입니다...'
              : '로그인 화면으로 이동하는 중입니다...'}
          </Text>
        </View>
      ) : (
        <AppTabs />
      )}
    </ThemeProvider>
  );
}

export default function RootLayout() {
  // Provider는 반드시 루트에서 Slot/Tabs보다 바깥에 둡니다.
  // (웹 HMR·탭 화면에서 useLanguage가 Provider 밖으로 빠지지 않게)
  return (
    <SafeAreaProvider initialMetrics={initialWindowMetrics}>
      <AuthProvider>
        <LanguageProvider>
          <RootNavigator />
        </LanguageProvider>
      </AuthProvider>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  loadingContainer: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#f4f1ea',
    paddingHorizontal: 24,
  },
  loadingText: {
    marginTop: 14,
    color: '#6b7180',
    fontSize: 14,
    textAlign: 'center',
  },
});
