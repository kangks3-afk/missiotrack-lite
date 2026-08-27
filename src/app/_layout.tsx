// src/app/_layout.tsx
// 앱 루트 레이아웃입니다.
// LanguageProvider로 UI 언어를, AuthProvider로 세션·직분을 전역 제공합니다.
// 최초 실행(isFirstLaunch)이면 언어 선택 → 로그인 → 지도 나라(미선택 시 한 번) 순서입니다.

import '../global.css';
import { DarkTheme, DefaultTheme, router, Slot, ThemeProvider, useSegments } from 'expo-router';
import { useEffect } from 'react';
import { ActivityIndicator, Platform, StyleSheet, Text, useColorScheme, View } from 'react-native';
import { SafeAreaProvider, initialWindowMetrics } from 'react-native-safe-area-context';

import { AnimatedSplashOverlay } from '@/components/animated-icon';
import AppTabs from '@/components/app-tabs';
import { AuthProvider, useAuth } from '@/contexts/AuthContext';
import { LanguageProvider, useLanguage } from '@/contexts/LanguageContext';
import { MapCountryProvider, useMapCountry } from '@/contexts/MapCountryContext';

function getWebPreview() {
  return (
    __DEV__ &&
    typeof window !== 'undefined' &&
    !!window.location &&
    new URLSearchParams(window.location.search).get('preview') === '1'
  );
}

function RootNavigator() {
  const colorScheme = useColorScheme();
  const segments = useSegments();
  const isAuthRoute = segments[0] === 'auth';
  const isAuthCallback = isAuthRoute && segments[1] === 'callback';
  const isLanguageSelectRoute = segments[0] === 'language-select';
  const isMapCountrySelectRoute = segments[0] === 'map-country-select';
  const { session, isAuthLoading } = useAuth();
  const { isFirstLaunch, isLanguageLoading } = useLanguage();
  const { hasChosenMapCountry, isMapCountryLoading } = useMapCountry();
  const isWebPreview = getWebPreview();

  useEffect(() => {
    // 언어·세션·지도 나라 로딩이 끝날 때까지 리다이렉트하지 않습니다.
    if (isLanguageLoading || isAuthLoading) {
      return;
    }
    if (session && isMapCountryLoading) {
      return;
    }

    // 최초 실행: 언어 선택 화면으로 보냅니다.
    if (isFirstLaunch) {
      if (!isLanguageSelectRoute) {
        router.replace('/language-select' as never);
      }
      return;
    }

    // 언어를 이미 고른 뒤 language-select에 남아 있으면 로그인/지역 선택/메인으로 보냅니다.
    if (isLanguageSelectRoute) {
      if (!session) {
        router.replace('/auth' as never);
        return;
      }
      router.replace(
        (hasChosenMapCountry ? '/present-gospel' : '/map-country-select') as never
      );
      return;
    }

    // 로그인하지 않은 사용자는 로그인 화면으로 보냅니다.
    // 개발(__DEV__) 웹에서 ?preview=1 이면 UI 확인용으로 탭을 허용합니다.
    if (!session && !isAuthRoute && !isWebPreview) {
      // OAuth 실패 시 Site URL(/?error=...)로 오는 경우 로그인 화면으로 에러를 넘깁니다.
      if (typeof window !== 'undefined' && window.location) {
        const search = window.location.search || '';
        const hash = window.location.hash || '';
        const hasOauthError = /[?&#]error=/.test(`${search}${hash}`);
        if (hasOauthError) {
          const qs = search.includes('error=')
            ? search
            : `?${hash.replace(/^#/, '')}`;
          router.replace(`/auth${qs}` as never);
          return;
        }
      }
      router.replace('/auth' as never);
      return;
    }

    if (!session) {
      if (isMapCountrySelectRoute) {
        router.replace('/auth' as never);
      }
      return;
    }

    // OAuth callback 처리 중(프로필 upsert 등)에는 건드리지 않습니다.
    if (isAuthCallback) {
      return;
    }

    if (!hasChosenMapCountry && !isMapCountrySelectRoute && !isWebPreview) {
      router.replace('/map-country-select' as never);
      return;
    }

    if (isMapCountrySelectRoute && hasChosenMapCountry) {
      router.replace('/present-gospel' as never);
      return;
    }

    // 로그인 화면에서만 다음 화면으로 보냅니다.
    if (isAuthRoute) {
      router.replace(
        (hasChosenMapCountry ? '/present-gospel' : '/map-country-select') as never
      );
    }
  }, [
    hasChosenMapCountry,
    isAuthCallback,
    isAuthLoading,
    isAuthRoute,
    isFirstLaunch,
    isLanguageLoading,
    isLanguageSelectRoute,
    isMapCountryLoading,
    isMapCountrySelectRoute,
    isWebPreview,
    session,
  ]);

  const needsMapCountrySelect =
    Boolean(session) && !hasChosenMapCountry && !isWebPreview && !isAuthCallback;
  // 세션이 이미 있으면 auth 로딩 스피너에 붙잡지 않습니다 (이메일 로그인 직후 멈춤 방지).
  // 지역을 아직 안 골랐으면 탭을 올리지 않고, 선택 화면으로 갈 때까지 대기합니다.
  const showBootstrapLoading =
    isLanguageLoading ||
    (isAuthLoading && !session && !isLanguageSelectRoute) ||
    Boolean(session && isMapCountryLoading && !isLanguageSelectRoute && !isAuthRoute) ||
    Boolean(
      needsMapCountrySelect &&
        !isMapCountrySelectRoute &&
        !isAuthRoute &&
        !isLanguageSelectRoute
    );
  const previewUnlocked = getWebPreview();

  return (
    <ThemeProvider value={colorScheme === 'dark' ? DarkTheme : DefaultTheme}>
      <AnimatedSplashOverlay />
      {showBootstrapLoading ? (
        <View style={styles.loadingContainer}>
          <ActivityIndicator color="#d4a843" size="large" />
          <Text style={styles.loadingText}>
            {isLanguageLoading
              ? '언어 설정을 확인하는 중입니다...'
              : session && (isMapCountryLoading || needsMapCountrySelect)
                ? '지역 설정을 확인하는 중입니다...'
                : '로그인 상태를 확인하는 중입니다...'}
          </Text>
        </View>
      ) : Platform.OS === 'web' ? (
        // Web expo-router/ui tabs crash if this layout switches Slot (stack) → Tabs.
        // Keep Tabs mounted for auth / language / map-country (tab bar is hidden there).
        <AppTabs />
      ) : isFirstLaunch || isLanguageSelectRoute ? (
        // 최초 언어 선택 화면 (탭 밖)
        <Slot />
      ) : isAuthRoute ? (
        // 로그인/OAuth callback 화면은 탭 밖 단독 화면으로 렌더링합니다.
        <Slot />
      ) : isMapCountrySelectRoute ? (
        // 로그인 직후 지도 나라 선택 (탭 밖)
        <Slot />
      ) : session ? (
        // 세션이 있으면 탭을 바로 엽니다 (isAuthLoading 잔여 상태와 무관).
        <AppTabs />
      ) : !previewUnlocked ? (
        <View style={styles.loadingContainer}>
          <ActivityIndicator color="#d4a843" size="large" />
          <Text style={styles.loadingText}>로그인 화면으로 이동하는 중입니다...</Text>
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
          <MapCountryProvider>
            <RootNavigator />
          </MapCountryProvider>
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
