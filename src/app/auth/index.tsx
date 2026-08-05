// src/app/auth/index.tsx
// Missiotrack 로그인 화면입니다.
// LINE / Google / 이메일·비밀번호 로그인, 회원가입, profiles 자동 생성을 담당합니다.

import * as Linking from 'expo-linking';
import * as WebBrowser from 'expo-web-browser';
import { useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { useLanguage } from '@/contexts/LanguageContext';
import { completeOAuthFromUrl, ensureGoogleProfile } from '@/lib/auth-oauth';
import { signInWithLine } from '@/lib/lineAuth';
import { supabase } from '@/lib/supabase';

WebBrowser.maybeCompleteAuthSession();

type AuthMode = 'signIn' | 'signUp';
/** 어떤 로그인 버튼이 로딩 중인지 구분합니다 */
type LoadingAction = 'email' | 'google' | 'line' | null;

export default function AuthScreen() {
  const { t } = useLanguage();
  const [mode, setMode] = useState<AuthMode>('signIn');
  const [displayName, setDisplayName] = useState('');
  const [teamName, setTeamName] = useState('');
  const [homeCountry, setHomeCountry] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');

  const [loadingAction, setLoadingAction] = useState<LoadingAction>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const isSignUp = mode === 'signUp';
  const loading = loadingAction != null;

  function showAuthError(title: string, message: string) {
    console.error(`[auth] ${title}:`, message);
    setErrorMessage(`${title}: ${message}`);
    Alert.alert(title, message);
  }

  async function createProfileIfNeeded(userId: string, fallbackEmail?: string) {
    // profiles 테이블에 본인 프로필이 없으면 생성하고, 있으면 기본 정보만 업데이트합니다.
    // DB 스키마의 RLS 정책 때문에 로그인한 본인 id만 insert/update 가능합니다.
    const { error } = await supabase.from('profiles').upsert({
      id: userId,
      display_name: displayName.trim() || fallbackEmail || 'Missiotrack User',
      team_name: teamName.trim() || null,
      home_country: homeCountry.trim() || null,
    });

    if (error) {
      throw error;
    }
  }

  async function handleEmailAuth() {
    if (!email.trim() || !password.trim()) {
      Alert.alert('입력 필요', '이메일과 비밀번호를 입력해주세요.');
      return;
    }

    if (password.length < 6) {
      Alert.alert('비밀번호 확인', 'Supabase 기본 설정상 비밀번호는 보통 6자 이상이어야 합니다.');
      return;
    }

    if (isSignUp && !displayName.trim()) {
      Alert.alert('이름 입력 필요', '회원가입 시 표시 이름을 입력해주세요.');
      return;
    }

    setLoadingAction('email');
    setErrorMessage(null);

    try {
      if (isSignUp) {
        // 이메일 회원가입
        const { data, error } = await supabase.auth.signUp({
          email: email.trim(),
          password,
        });

        if (error) {
          throw error;
        }

        // Supabase에서 이메일 확인을 켜둔 경우 session이 바로 없을 수 있습니다.
        if (!data.session || !data.user) {
          Alert.alert(
            '이메일 확인 필요',
            '가입 확인 메일을 보냈습니다. 메일 인증 후 다시 로그인해주세요.'
          );
          return;
        }

        await createProfileIfNeeded(data.user.id, data.user.email ?? undefined);

        Alert.alert('가입 완료', 'Missiotrack에 오신 것을 환영합니다.');
        return;
      }

      // 이메일 로그인
      const { data, error } = await supabase.auth.signInWithPassword({
        email: email.trim(),
        password,
      });

      if (error) {
        throw error;
      }

      if (data.user) {
        await createProfileIfNeeded(data.user.id, data.user.email ?? undefined);
      }

      // 세션 반영 후 _layout.tsx가 홈으로 이동시킵니다.
    } catch (error) {
      const message = error instanceof Error ? error.message : '알 수 없는 오류가 발생했습니다.';
      showAuthError('로그인 오류', message);
    } finally {
      setLoadingAction(null);
    }
  }

  async function handleGoogleLogin() {
    setLoadingAction('google');
    setErrorMessage(null);

    try {
      // app.json의 scheme이 missiotrack으로 되어 있어야 합니다.
      const redirectTo = Linking.createURL('auth/callback');

      const { data, error } = await supabase.auth.signInWithOAuth({
        provider: 'google',
        options: {
          redirectTo,
          skipBrowserRedirect: true,
        },
      });

      if (error) {
        throw error;
      }

      if (!data.url) {
        throw new Error('Google 로그인 URL을 만들지 못했습니다.');
      }

      if (Platform.OS === 'web') {
        // 웹에서는 팝업 대신 전체 페이지 이동 후 /auth/callback에서 세션을 마무리합니다.
        window.location.assign(data.url);
        return;
      }

      const result = await WebBrowser.openAuthSessionAsync(data.url, redirectTo);

      if (result.type !== 'success') {
        return;
      }

      const session = await completeOAuthFromUrl(result.url);
      await ensureGoogleProfile(session);
    } catch (error) {
      const message = error instanceof Error ? error.message : '알 수 없는 오류가 발생했습니다.';
      showAuthError('Google 로그인 오류', message);
    } finally {
      setLoadingAction(null);
    }
  }

  /** LINE Custom OAuth 로그인 (provider: custom:line) */
  async function handleLineLogin() {
    setLoadingAction('line');
    setErrorMessage(null);

    try {
      const result = await signInWithLine();

      if (!result.ok) {
        // 사용자가 브라우저에서 취소한 경우는 에러 알림을 띄우지 않습니다.
        if (result.cancelled) {
          return;
        }
        showAuthError(t('auth.line_login'), t('auth.line_login_error'));
        console.error('[auth] LINE login failed:', result.error);
        return;
      }

      // 웹은 /auth/callback에서 세션을 마무리합니다.
      // 네이티브는 signInWithLine() 안에서 profiles upsert까지 끝냅니다.
      if ('redirectedOnWeb' in result && result.redirectedOnWeb) {
        return;
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : t('auth.line_login_error');
      showAuthError(t('auth.line_login'), message);
    } finally {
      setLoadingAction(null);
    }
  }

  return (
    <SafeAreaView style={styles.safeArea}>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={styles.container}
      >
        <ScrollView
          contentContainerStyle={styles.scrollContent}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          <View style={styles.header}>
            <View style={styles.brandRow}>
              <View style={styles.goldDot} />
              <Text style={styles.brand}>Missiotrack</Text>
            </View>
            <Text style={styles.subtitle}>선교 복음 트래커</Text>
          </View>

          <View style={styles.card}>
            <Text style={styles.title}>{isSignUp ? '회원가입' : t('auth.login')}</Text>
            <Text style={styles.description}>
              복음 전도 기록, 지도 추적, 사역 인사이트를 안전하게 저장합니다.
            </Text>

            {/* 5번 레이아웃: LINE을 화면 상단에 크게, 이메일/Google은 아래에 작게 */}
            <Pressable
              disabled={loading}
              onPress={handleLineLogin}
              style={({ pressed }) => [
                styles.lineButton,
                pressed && !loading ? styles.pressed : null,
                loading ? styles.disabledButton : null,
              ]}
            >
              {loadingAction === 'line' ? (
                <ActivityIndicator color={colors.white} />
              ) : (
                <Text style={styles.lineButtonText}>{t('auth.line_login')}</Text>
              )}
            </Pressable>

            {/* 구분선 — LINE(주) vs 이메일(부) */}
            <View style={styles.dividerRow}>
              <View style={styles.dividerLine} />
              <Text style={styles.dividerText}>{t('auth.or_email')}</Text>
              <View style={styles.dividerLine} />
            </View>

            {/* 보조 로그인 영역: 입력·버튼 크기를 줄여 시각적 우선순위를 낮춤 */}
            <View style={styles.secondarySection}>
              {isSignUp && (
                <>
                  <TextInput
                    value={displayName}
                    onChangeText={setDisplayName}
                    placeholder="표시 이름"
                    placeholderTextColor="#8a90a0"
                    style={styles.inputSmall}
                  />

                  <TextInput
                    value={teamName}
                    onChangeText={setTeamName}
                    placeholder="팀 이름"
                    placeholderTextColor="#8a90a0"
                    style={styles.inputSmall}
                  />

                  <TextInput
                    value={homeCountry}
                    onChangeText={setHomeCountry}
                    placeholder="파송 국가 또는 출신 국가"
                    placeholderTextColor="#8a90a0"
                    style={styles.inputSmall}
                  />
                </>
              )}

              <TextInput
                value={email}
                onChangeText={setEmail}
                placeholder={t('auth.email')}
                placeholderTextColor="#8a90a0"
                keyboardType="email-address"
                autoCapitalize="none"
                style={styles.inputSmall}
              />

              <TextInput
                value={password}
                onChangeText={setPassword}
                placeholder={t('auth.password')}
                placeholderTextColor="#8a90a0"
                secureTextEntry
                style={styles.inputSmall}
              />

              <Pressable
                disabled={loading}
                onPress={handleEmailAuth}
                style={({ pressed }) => [
                  styles.secondaryButton,
                  pressed && !loading ? styles.pressed : null,
                  loading ? styles.disabledButton : null,
                ]}
              >
                {loadingAction === 'email' ? (
                  <ActivityIndicator color={colors.ink} />
                ) : (
                  <Text style={styles.secondaryButtonText}>
                    {isSignUp ? '이메일로 회원가입' : '이메일로 로그인'}
                  </Text>
                )}
              </Pressable>

              <Pressable
                disabled={loading}
                onPress={handleGoogleLogin}
                style={({ pressed }) => [
                  styles.secondaryOutlineButton,
                  pressed && !loading ? styles.pressed : null,
                  loading ? styles.disabledButton : null,
                ]}
              >
                {loadingAction === 'google' ? (
                  <ActivityIndicator color={colors.muted} />
                ) : (
                  <Text style={styles.secondaryOutlineButtonText}>Google로 계속하기</Text>
                )}
              </Pressable>

              <Pressable
                disabled={loading}
                onPress={() => {
                  setErrorMessage(null);
                  setMode(isSignUp ? 'signIn' : 'signUp');
                }}
                style={styles.switchButton}
              >
                <Text style={styles.switchButtonText}>
                  {isSignUp ? '이미 계정이 있나요? 로그인' : '처음이신가요? 회원가입'}
                </Text>
              </Pressable>
            </View>

            {errorMessage ? <Text style={styles.errorText}>{errorMessage}</Text> : null}
          </View>

          <Text style={styles.warning}>
            주의: LINE/Google 로그인을 쓰려면 Supabase Authentication에 Provider와 Redirect URL(
            missiotrack://auth/callback) 설정이 필요합니다.
          </Text>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const colors = {
  ink: '#1a1f2e',
  paper: '#f4f1ea',
  gold: '#d4a843',
  green: '#2f9e6e',
  /** LINE 브랜드 초록 */
  lineGreen: '#06C755',
  muted: '#6b7180',
  line: 'rgba(26,31,46,0.08)',
  white: '#ffffff',
};

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: colors.paper,
  },
  container: {
    flex: 1,
    paddingHorizontal: 22,
  },
  scrollContent: {
    flexGrow: 1,
    justifyContent: 'center',
    paddingVertical: 28,
  },
  header: {
    marginBottom: 22,
  },
  brandRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
  },
  goldDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: colors.gold,
  },
  brand: {
    fontSize: 28,
    fontWeight: '800',
    color: colors.ink,
    letterSpacing: -0.8,
  },
  subtitle: {
    marginTop: 4,
    color: colors.muted,
    fontSize: 13,
    letterSpacing: 1.4,
  },
  card: {
    backgroundColor: colors.white,
    borderRadius: 24,
    padding: 22,
    borderWidth: 1,
    borderColor: colors.line,
    shadowColor: '#000000',
    shadowOpacity: 0.1,
    shadowRadius: 28,
    shadowOffset: { width: 0, height: 12 },
    elevation: 5,
  },
  title: {
    fontSize: 24,
    fontWeight: '800',
    color: colors.ink,
    marginBottom: 6,
  },
  description: {
    fontSize: 14,
    lineHeight: 21,
    color: colors.muted,
    marginBottom: 18,
  },
  /** LINE 주 버튼 — 크게·강조 */
  lineButton: {
    minHeight: 60,
    borderRadius: 16,
    backgroundColor: colors.lineGreen,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 4,
  },
  lineButtonText: {
    color: colors.white,
    fontSize: 18,
    fontWeight: '800',
    letterSpacing: -0.2,
  },
  dividerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginVertical: 16,
  },
  dividerLine: {
    flex: 1,
    height: StyleSheet.hairlineWidth,
    backgroundColor: 'rgba(26,31,46,0.16)',
  },
  dividerText: {
    color: colors.muted,
    fontSize: 12,
    fontWeight: '600',
  },
  /** 이메일·Google 보조 영역 */
  secondarySection: {
    opacity: 0.92,
  },
  inputSmall: {
    minHeight: 44,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: 12,
    paddingHorizontal: 13,
    marginBottom: 8,
    color: colors.ink,
    backgroundColor: '#fbfaf7',
    fontSize: 14,
  },
  secondaryButton: {
    minHeight: 44,
    borderRadius: 12,
    backgroundColor: 'rgba(26,31,46,0.06)',
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 4,
  },
  secondaryButtonText: {
    color: colors.ink,
    fontSize: 13,
    fontWeight: '700',
  },
  secondaryOutlineButton: {
    minHeight: 42,
    borderRadius: 12,
    backgroundColor: colors.white,
    borderWidth: 1,
    borderColor: colors.line,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 8,
  },
  secondaryOutlineButtonText: {
    color: colors.muted,
    fontSize: 13,
    fontWeight: '600',
  },
  switchButton: {
    alignItems: 'center',
    paddingTop: 14,
  },
  switchButtonText: {
    color: colors.green,
    fontSize: 13,
    fontWeight: '600',
  },
  errorText: {
    marginTop: 12,
    color: '#d84848',
    fontSize: 13,
    lineHeight: 18,
  },
  warning: {
    marginTop: 16,
    color: colors.muted,
    fontSize: 12,
    lineHeight: 18,
  },
  pressed: {
    opacity: 0.88,
  },
  disabledButton: {
    opacity: 0.55,
  },
});
