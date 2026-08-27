// src/app/auth/index.tsx
// Missiotrack 로그인 화면입니다.
// LINE / Google / 이메일·비밀번호 로그인, 회원가입, profiles 자동 생성을 담당합니다.

import * as WebBrowser from 'expo-web-browser';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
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

import { useAuth } from '@/contexts/AuthContext';
import { useLanguage } from '@/contexts/LanguageContext';
import {
  completeOAuthFromUrl,
  consumeOAuthErrorFromUrl,
  ensureGoogleProfile,
} from '@/lib/auth-oauth';
import { signInWithLine } from '@/lib/lineAuth';
import { getOAuthRedirectTo } from '@/lib/oauth-redirect';
import { supabase } from '@/lib/supabase';

WebBrowser.maybeCompleteAuthSession();

type AuthMode = 'signIn' | 'signUp';
/** 어떤 로그인 버튼이 로딩 중인지 구분합니다 */
type LoadingAction = 'email' | 'google' | 'line' | null;

function wait(ms: number) {
  return new Promise<void>((resolve) => {
    setTimeout(resolve, ms);
  });
}

export default function AuthScreen() {
  const { t } = useLanguage();
  const { hydrateSession } = useAuth();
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

  // LINE/Google 실패 후 Site URL로 돌아올 때 URL의 error를 화면에 보여줍니다.
  useEffect(() => {
    const oauthError = consumeOAuthErrorFromUrl();
    if (oauthError) {
      setErrorMessage(`${t('auth.line_login')}: ${oauthError}`);
    }
  }, [t]);

  function showAuthError(title: string, message: string) {
    console.error(`[auth] ${title}:`, message);
    setErrorMessage(`${title}: ${message}`);
    // 웹의 Alert.alert는 막히거나 확인 버튼이 동작하지 않아, 화면 문구로 보여줍니다.
    if (Platform.OS !== 'web') {
      Alert.alert(title, message);
    }
  }

  /**
   * 이메일 계정용 profiles upsert.
   * 스키마에 없는 컬럼(team_name 등)이나 RLS 실패가 있어도 로그인은 막지 않습니다.
   */
  async function createProfileIfNeeded(userId: string, fallbackEmail?: string) {
    const baseProfile = {
      id: userId,
      display_name: displayName.trim() || fallbackEmail || 'Missiotrack User',
      preferred_language: 'th',
    };

    // 1차: 기존 Full 스키마 필드 포함
    const withExtras = {
      ...baseProfile,
      team_name: teamName.trim() || null,
      home_country: homeCountry.trim() || null,
    };

    const first = await supabase.from('profiles').upsert(withExtras);
    if (!first.error) {
      return;
    }

    console.warn('[auth] profiles upsert(with extras) failed, retrying minimal:', first.error.message);

    // 2차: LINE 스키마에 맞는 최소 필드만 (team_name/home_country 없는 DB 대응)
    const second = await supabase.from('profiles').upsert(baseProfile);
    if (second.error) {
      // 프로필 실패는 로그인 자체를 실패로 만들지 않습니다.
      console.warn('[auth] profiles upsert(minimal) failed:', second.error.message);
    }
  }

  async function handleEmailAuth() {
    const normalizedEmail = email.trim().toLowerCase();

    if (!normalizedEmail || !password.trim()) {
      showAuthError('입력 필요', '이메일과 비밀번호를 입력해주세요.');
      return;
    }

    if (password.length < 6) {
      showAuthError('비밀번호 확인', 'Supabase 기본 설정상 비밀번호는 보통 6자 이상이어야 합니다.');
      return;
    }

    if (isSignUp && !displayName.trim()) {
      showAuthError('이름 입력 필요', '회원가입 시 표시 이름을 입력해주세요.');
      return;
    }

    setLoadingAction('email');
    setErrorMessage(null);

    try {
      if (isSignUp) {
        // 이메일 회원가입
        const { data, error } = await supabase.auth.signUp({
          email: normalizedEmail,
          password,
        });

        if (error) {
          throw error;
        }

        // Supabase에서 이메일 확인을 켜둔 경우 session이 바로 없을 수 있습니다.
        if (!data.session || !data.user) {
          showAuthError(
            '이메일 확인 필요',
            '가입 확인 메일을 보냈습니다. 메일 인증 후 다시 로그인해주세요.'
          );
          return;
        }

        hydrateSession(data.session);
        void Promise.race([
          createProfileIfNeeded(data.user.id, data.user.email ?? undefined),
          wait(2500),
        ]);
        router.replace('/present-gospel');
        return;
      }

      // 이메일 로그인
      const { data, error } = await supabase.auth.signInWithPassword({
        email: normalizedEmail,
        password,
      });

      if (error) {
        throw error;
      }

      if (!data.session) {
        throw new Error('세션을 만들지 못했습니다. 이메일 인증 상태를 확인해주세요.');
      }

      // onAuthStateChange가 잠겨 있어도 로그인 직후 탭으로 넘어가게 세션을 먼저 심습니다.
      hydrateSession(data.session);

      if (data.user) {
        void Promise.race([
          createProfileIfNeeded(data.user.id, data.user.email ?? undefined),
          wait(2500),
        ]);
      }

      router.replace('/present-gospel');
    } catch (error) {
      const message = error instanceof Error ? error.message : '알 수 없는 오류가 발생했습니다.';
      const friendly =
        message.toLowerCase().includes('invalid login credentials')
          ? '이메일 또는 비밀번호가 올바르지 않습니다.'
          : message.toLowerCase().includes('email not confirmed')
            ? '이메일 인증이 끝나지 않았습니다. 메일함의 확인 링크를 눌러주세요.'
            : message;
      showAuthError('로그인 오류', friendly);
    } finally {
      setLoadingAction(null);
    }
  }

  async function handleGoogleLogin() {
    setLoadingAction('google');
    setErrorMessage(null);

    try {
      const redirectTo = getOAuthRedirectTo();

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
        if (typeof window !== 'undefined' && window.location?.assign) {
          window.location.assign(data.url);
        }
        return;
      }

      const result = await WebBrowser.openAuthSessionAsync(data.url, redirectTo);

      if (result.type !== 'success' || !result.url) {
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
        // 실제 원인(예: href/딥링크)을 화면에 보여 재현·확인을 쉽게 합니다.
        showAuthError(t('auth.line_login'), result.error || t('auth.line_login_error'));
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
                autoCorrect={false}
                autoComplete="email"
                textContentType="emailAddress"
                returnKeyType="next"
                editable={!loading}
                style={styles.inputSmall}
              />

              <TextInput
                value={password}
                onChangeText={setPassword}
                placeholder={t('auth.password')}
                placeholderTextColor="#8a90a0"
                secureTextEntry
                autoComplete={isSignUp ? 'new-password' : 'password'}
                textContentType={isSignUp ? 'newPassword' : 'password'}
                returnKeyType="go"
                onSubmitEditing={() => {
                  void handleEmailAuth();
                }}
                editable={!loading}
                style={styles.inputSmall}
              />

              {errorMessage ? <Text style={styles.errorText}>{errorMessage}</Text> : null}

              <Pressable
                accessibilityRole="button"
                disabled={loading}
                onPress={() => {
                  void handleEmailAuth();
                }}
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
          </View>

          <Text style={styles.warning}>
            주의: LINE은 Supabase Custom OAuth를 Manual(OAuth2)+Userinfo URL로 두어야 합니다.
            Redirect URL 예: missiotrack://auth/callback , http://localhost:8085/auth/callback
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
    marginBottom: 8,
    marginTop: 4,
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
