// src/app/index.tsx
// Missiotrack 로그인 후 첫 홈 화면입니다.
// 현재 로그인한 사용자의 프로필을 보여주고, 다음 개발 단계로 갈 기능 카드를 표시합니다.

import type { User } from '@supabase/supabase-js';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { useMapCountry } from '@/contexts/MapCountryContext';
import { withResolvedAmpCodes } from '@/lib/geoLookup';
import { filterForMapCountry } from '@/lib/map-country-filter';
import { supabase } from '@/lib/supabase';

type Profile = {
  display_name: string;
  team_name: string | null;
  home_country: string | null;
};

type ResponseType = 'accepted' | 'interested' | 'declined' | 'revisit';

type EncounterSummary = {
  id: string;
  response_type: ResponseType;
  language_name: string;
  gospel_step_reached: number;
  notes: string | null;
  encountered_at: string;
  amp_code: string | null;
  latitude: number | null;
  longitude: number | null;
};

const responseLabels: Record<ResponseType, string> = {
  accepted: '영접',
  interested: '관심',
  declined: '거절',
  revisit: '재방문',
};

export default function HomeScreen() {
  const { mapCountry } = useMapCountry();
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [encounters, setEncounters] = useState<EncounterSummary[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isSigningOut, setIsSigningOut] = useState(false);

  const loadMyProfile = useCallback(async () => {
    setIsLoading(true);

    try {
      // 현재 로그인한 사용자 정보를 가져옵니다.
      const {
        data: { user: currentUser },
        error: userError,
      } = await supabase.auth.getUser();

      if (userError) {
        throw userError;
      }

      setUser(currentUser);

      if (!currentUser) {
        return;
      }

      // profiles 테이블에서 내 프로필만 가져옵니다.
      // RLS 정책 때문에 다른 사용자의 프로필은 읽을 수 없습니다.
      const { data: profileData, error: profileError } = await supabase
        .from('profiles')
        .select('display_name, team_name, home_country')
        .eq('id', currentUser.id)
        .maybeSingle();

      if (profileError) {
        throw profileError;
      }

      setProfile(profileData);

      // 홈 요약에 쓸 전도 기록을 최신순으로 가져옵니다.
      // RLS 정책 때문에 로그인한 본인의 기록만 내려옵니다.
      const { data: encounterData, error: encounterError } = await supabase
        .from('encounters')
        .select('id, response_type, language_name, gospel_step_reached, notes, encountered_at, amp_code, latitude, longitude')
        .order('encountered_at', { ascending: false });

      if (encounterError) {
        throw encounterError;
      }

      setEncounters(
        withResolvedAmpCodes(
          ((encounterData ?? []) as Record<string, unknown>[]).map((row) => ({
            id: String(row.id),
            response_type: row.response_type as ResponseType,
            language_name: String(row.language_name ?? ''),
            gospel_step_reached: Number(row.gospel_step_reached ?? 0),
            notes: (row.notes as string | null) ?? null,
            encountered_at: String(row.encountered_at ?? ''),
            amp_code: row.amp_code != null ? String(row.amp_code) : null,
            latitude: row.latitude != null ? Number(row.latitude) : null,
            longitude: row.longitude != null ? Number(row.longitude) : null,
          }))
        )
      );
    } catch (error) {
      const message = error instanceof Error ? error.message : '프로필을 불러오지 못했습니다.';
      Alert.alert('홈 화면 오류', message);
    } finally {
      setIsLoading(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      loadMyProfile();
    }, [loadMyProfile])
  );

  async function handleSignOut() {
    setIsSigningOut(true);

    try {
      // 로그아웃하면 _layout.tsx의 세션 감지가 /auth 화면으로 자동 이동시킵니다.
      const { error } = await supabase.auth.signOut();

      if (error) {
        throw error;
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : '로그아웃에 실패했습니다.';
      Alert.alert('로그아웃 오류', message);
    } finally {
      setIsSigningOut(false);
    }
  }

  const displayName = profile?.display_name || user?.email || 'Missiotrack User';
  const countryEncounters = useMemo(
    () => filterForMapCountry(encounters, mapCountry),
    [encounters, mapCountry]
  );
  const todayCount = countryEncounters.filter((encounter) => isToday(encounter.encountered_at)).length;
  const acceptedCount = countryEncounters.filter((encounter) => encounter.response_type === 'accepted').length;
  const revisitCount = countryEncounters.filter((encounter) => encounter.response_type === 'revisit').length;
  const recentEncounters = countryEncounters.slice(0, 3);

  return (
    <SafeAreaView style={styles.safeArea}>
      <ScrollView contentContainerStyle={styles.scrollContent}>
        <View style={styles.header}>
          <View style={styles.brandRow}>
            <View style={styles.goldDot} />
            <Text style={styles.brand}>Missiotrack</Text>
          </View>
          <Text style={styles.subtitle}>선교 복음 트래커</Text>
        </View>

        <View style={styles.heroCard}>
          {isLoading ? (
            <View style={styles.loadingBox}>
              <ActivityIndicator color={colors.gold} />
              <Text style={styles.loadingText}>프로필을 불러오는 중입니다...</Text>
            </View>
          ) : (
            <>
              <Text style={styles.eyebrow}>WELCOME</Text>
              <Text style={styles.title}>{displayName}님, 평안합니다.</Text>
              <Text style={styles.description}>
                오늘 전한 복음의 발걸음을 기록하고, 지도와 대시보드에서 사역의 흐름을
                확인할 수 있습니다.
              </Text>

              <View style={styles.profileBox}>
                <Text style={styles.profileLabel}>팀</Text>
                <Text style={styles.profileValue}>{profile?.team_name || '아직 입력되지 않음'}</Text>

                <View style={styles.divider} />

                <Text style={styles.profileLabel}>국가</Text>
                <Text style={styles.profileValue}>
                  {profile?.home_country || '아직 입력되지 않음'}
                </Text>
              </View>
            </>
          )}
        </View>

        <View style={styles.section}>
          <Text style={styles.sectionTitle}>오늘의 사역 요약</Text>

          <View style={styles.statsGrid}>
            <StatCard label="오늘 기록" value={`${todayCount}건`} accentColor={colors.gold} />
            <StatCard label="전체 기록" value={`${countryEncounters.length}건`} accentColor={colors.green} />
            <StatCard label="영접" value={`${acceptedCount}건`} accentColor="#2f9e6e" />
            <StatCard label="재방문" value={`${revisitCount}건`} accentColor="#8a6fc4" />
          </View>

          <View style={styles.recentPanel}>
            <View style={styles.recentHeader}>
              <Text style={styles.recentTitle}>최근 기록</Text>
              <Pressable onPress={() => router.push('/encounters')}>
                <Text style={styles.recentLink}>전체 보기</Text>
              </Pressable>
            </View>

            {isLoading ? (
              <View style={styles.recentState}>
                <ActivityIndicator color={colors.gold} />
                <Text style={styles.recentStateText}>요약을 불러오는 중입니다...</Text>
              </View>
            ) : recentEncounters.length === 0 ? (
              <View style={styles.recentState}>
                <Text style={styles.recentEmptyTitle}>아직 기록이 없습니다</Text>
                <Text style={styles.recentStateText}>
                  복음 전하기 화면에서 첫 기록을 저장하면 여기에 표시됩니다.
                </Text>
              </View>
            ) : (
              recentEncounters.map((encounter) => (
                <Pressable
                  key={encounter.id}
                  onPress={() =>
                    encounter.latitude != null && encounter.longitude != null
                      ? router.push({ pathname: '/map', params: { encounter: encounter.id } })
                      : router.push(`/encounter/${encounter.id}`)
                  }
                  style={({ pressed }) => [styles.recentItem, pressed ? styles.pressed : null]}
                >
                  <View style={styles.recentBadge}>
                    <Text style={styles.recentBadgeText}>{responseLabels[encounter.response_type]}</Text>
                  </View>
                  <View style={styles.recentBody}>
                    <Text style={styles.recentItemTitle}>{encounter.language_name} 복음 제시</Text>
                    <Text style={styles.recentItemMeta}>
                      {formatShortDate(encounter.encountered_at)} · {encounter.gospel_step_reached}/6단계
                    </Text>
                    <Text style={styles.recentItemNote} numberOfLines={1}>
                      {encounter.notes || '메모 없음'}
                    </Text>
                  </View>
                </Pressable>
              ))
            )}
          </View>
        </View>

        <View style={styles.section}>
          <Text style={styles.sectionTitle}>바로 시작하기</Text>

          <Pressable
            onPress={() => router.push('/guide')}
            style={({ pressed }) => [styles.featureCard, pressed ? styles.pressed : null]}
          >
            <View style={[styles.featureIcon, { backgroundColor: '#fff8e6' }]}>
              <Text style={styles.featureIconText}>?</Text>
            </View>
            <View style={styles.featureBody}>
              <Text style={styles.featureTitle}>사용 가이드</Text>
              <Text style={styles.featureText}>
                현장에서 앱을 어떤 순서로 쓰면 되는지 단계별로 확인합니다.
              </Text>
            </View>
            <Text style={styles.featureArrow}>안내</Text>
          </Pressable>

          <Pressable
            onPress={() => router.push('/present-gospel')}
            style={({ pressed }) => [styles.featureCard, pressed ? styles.pressed : null]}
          >
            <View style={[styles.featureIcon, { backgroundColor: '#eafaf2' }]}>
              <Text style={styles.featureIconText}>1</Text>
            </View>
            <View style={styles.featureBody}>
              <Text style={styles.featureTitle}>CAPTURE 기록</Text>
              <Text style={styles.featureText}>
                현지어로 6단계 복음을 제시하고 GPS와 함께 전도 기록을 저장합니다.
              </Text>
            </View>
            <Text style={styles.featureArrow}>시작</Text>
          </Pressable>

          <Pressable
            onPress={() => router.push('/quick-record')}
            style={({ pressed }) => [styles.featureCard, pressed ? styles.pressed : null]}
          >
            <View style={[styles.featureIcon, { backgroundColor: '#e8f8f2' }]}>
              <Text style={styles.featureIconText}>2</Text>
            </View>
            <View style={styles.featureBody}>
              <Text style={styles.featureTitle}>빠른 기록</Text>
              <Text style={styles.featureText}>
                복음 제시 화면 없이 언어, 반응, 단계, 메모를 바로 저장합니다.
              </Text>
            </View>
            <Text style={styles.featureArrow}>저장</Text>
          </Pressable>

          <Pressable
            onPress={() => router.push('/map')}
            style={({ pressed }) => [styles.featureCard, pressed ? styles.pressed : null]}
          >
            <View style={[styles.featureIcon, { backgroundColor: '#eef4ff' }]}>
              <Text style={styles.featureIconText}>3</Text>
            </View>
            <View style={styles.featureBody}>
              <Text style={styles.featureTitle}>TRACKING 지도</Text>
              <Text style={styles.featureText}>
                저장된 전도 기록을 지도 위에 반응별 색상 핀으로 표시합니다.
              </Text>
            </View>
            <Text style={styles.featureArrow}>보기</Text>
          </Pressable>

          <Pressable
            onPress={() => router.push('/encounters')}
            style={({ pressed }) => [styles.featureCard, pressed ? styles.pressed : null]}
          >
            <View style={[styles.featureIcon, { backgroundColor: '#f3ecff' }]}>
              <Text style={styles.featureIconText}>4</Text>
            </View>
            <View style={styles.featureBody}>
              <Text style={styles.featureTitle}>기록 목록</Text>
              <Text style={styles.featureText}>
                저장된 전도 기록을 최신순으로 보고, 메모와 반응을 수정합니다.
              </Text>
            </View>
            <Text style={styles.featureArrow}>목록</Text>
          </Pressable>

          <Pressable
            onPress={() => router.push('/follow-up')}
            style={({ pressed }) => [styles.featureCard, pressed ? styles.pressed : null]}
          >
            <View style={[styles.featureIcon, { backgroundColor: '#fff0f4' }]}>
              <Text style={styles.featureIconText}>5</Text>
            </View>
            <View style={styles.featureBody}>
              <Text style={styles.featureTitle}>후속 방문 관리</Text>
              <Text style={styles.featureText}>
                관심자와 재방문 대상을 따로 모아 다시 만날 준비를 합니다.
              </Text>
            </View>
            <Text style={styles.featureArrow}>관리</Text>
          </Pressable>

          <Pressable
            onPress={() => router.push('/report')}
            style={({ pressed }) => [styles.featureCard, pressed ? styles.pressed : null]}
          >
            <View style={[styles.featureIcon, { backgroundColor: '#eaf7ff' }]}>
              <Text style={styles.featureIconText}>6</Text>
            </View>
            <View style={styles.featureBody}>
              <Text style={styles.featureTitle}>사역 리포트</Text>
              <Text style={styles.featureText}>
                월간/전체 전도 기록을 요약하고 팀과 공유할 리포트를 만듭니다.
              </Text>
            </View>
            <Text style={styles.featureArrow}>공유</Text>
          </Pressable>

          <Pressable
            onPress={() => router.push('/export-data')}
            style={({ pressed }) => [styles.featureCard, pressed ? styles.pressed : null]}
          >
            <View style={[styles.featureIcon, { backgroundColor: '#f1f7e8' }]}>
              <Text style={styles.featureIconText}>7</Text>
            </View>
            <View style={styles.featureBody}>
              <Text style={styles.featureTitle}>데이터 내보내기</Text>
              <Text style={styles.featureText}>
                전도 기록을 CSV 텍스트로 백업하거나 이메일로 공유합니다.
              </Text>
            </View>
            <Text style={styles.featureArrow}>백업</Text>
          </Pressable>

          <Pressable
            onPress={() => router.push('/import-data')}
            style={({ pressed }) => [styles.featureCard, pressed ? styles.pressed : null]}
          >
            <View style={[styles.featureIcon, { backgroundColor: '#eef4ff' }]}>
              <Text style={styles.featureIconText}>8</Text>
            </View>
            <View style={styles.featureBody}>
              <Text style={styles.featureTitle}>예전 기록 가져오기</Text>
              <Text style={styles.featureText}>
                엑셀·구글시트 CSV를 붙여넣어 치앙마이·핫야이 등 예전 GPS 기록을 지도에 올립니다.
              </Text>
            </View>
            <Text style={styles.featureArrow}>가져오기</Text>
          </Pressable>

          <Pressable
            onPress={() => router.push('/dashboard')}
            style={({ pressed }) => [styles.featureCard, pressed ? styles.pressed : null]}
          >
            <View style={[styles.featureIcon, { backgroundColor: '#fff7df' }]}>
              <Text style={styles.featureIconText}>8</Text>
            </View>
            <View style={styles.featureBody}>
              <Text style={styles.featureTitle}>INSIGHT 분석</Text>
              <Text style={styles.featureText}>
                영접, 관심, 거절, 재방문 데이터를 대시보드로 분석합니다.
              </Text>
            </View>
            <Text style={styles.featureArrow}>분석</Text>
          </Pressable>
        </View>

        <Pressable
          disabled={isSigningOut}
          onPress={handleSignOut}
          style={({ pressed }) => [
            styles.logoutButton,
            pressed && !isSigningOut ? styles.pressed : null,
            isSigningOut ? styles.disabledButton : null,
          ]}
        >
          {isSigningOut ? (
            <ActivityIndicator color={colors.ink} />
          ) : (
            <Text style={styles.logoutButtonText}>로그아웃</Text>
          )}
        </Pressable>
      </ScrollView>
    </SafeAreaView>
  );
}

function StatCard({
  label,
  value,
  accentColor,
}: {
  label: string;
  value: string;
  accentColor: string;
}) {
  return (
    <View style={styles.statCard}>
      <View style={[styles.statDot, { backgroundColor: accentColor }]} />
      <Text style={styles.statValue}>{value}</Text>
      <Text style={styles.statLabel}>{label}</Text>
    </View>
  );
}

function isToday(value: string) {
  const targetDate = new Date(value);
  const today = new Date();

  return (
    targetDate.getFullYear() === today.getFullYear() &&
    targetDate.getMonth() === today.getMonth() &&
    targetDate.getDate() === today.getDate()
  );
}

function formatShortDate(value: string) {
  return new Intl.DateTimeFormat('ko-KR', {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(value));
}

const colors = {
  ink: '#1a1f2e',
  paper: '#f4f1ea',
  gold: '#d4a843',
  green: '#2f9e6e',
  muted: '#6b7180',
  line: 'rgba(26,31,46,0.08)',
  white: '#ffffff',
};

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: colors.paper,
  },
  scrollContent: {
    paddingHorizontal: 22,
    paddingTop: 18,
    paddingBottom: 120,
  },
  header: {
    marginBottom: 18,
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
  heroCard: {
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
  loadingBox: {
    minHeight: 190,
    alignItems: 'center',
    justifyContent: 'center',
  },
  loadingText: {
    marginTop: 12,
    color: colors.muted,
    fontSize: 14,
  },
  eyebrow: {
    color: colors.gold,
    fontSize: 12,
    fontWeight: '800',
    letterSpacing: 1.8,
    marginBottom: 8,
  },
  title: {
    color: colors.ink,
    fontSize: 26,
    fontWeight: '800',
    letterSpacing: -0.7,
    lineHeight: 34,
  },
  description: {
    marginTop: 10,
    color: colors.muted,
    fontSize: 14,
    lineHeight: 22,
  },
  profileBox: {
    marginTop: 20,
    padding: 16,
    borderRadius: 16,
    backgroundColor: '#fbfaf7',
    borderWidth: 1,
    borderColor: colors.line,
  },
  profileLabel: {
    color: colors.muted,
    fontSize: 12,
    fontWeight: '700',
    marginBottom: 4,
  },
  profileValue: {
    color: colors.ink,
    fontSize: 15,
    fontWeight: '700',
  },
  divider: {
    height: 1,
    backgroundColor: colors.line,
    marginVertical: 12,
  },
  section: {
    marginTop: 24,
    gap: 12,
  },
  sectionTitle: {
    color: colors.ink,
    fontSize: 18,
    fontWeight: '800',
    marginBottom: 2,
  },
  statsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  statCard: {
    width: '48%',
    minHeight: 112,
    backgroundColor: colors.white,
    borderRadius: 18,
    padding: 16,
    borderWidth: 1,
    borderColor: colors.line,
  },
  statDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
    marginBottom: 14,
  },
  statValue: {
    color: colors.ink,
    fontSize: 24,
    fontWeight: '900',
    letterSpacing: -0.7,
  },
  statLabel: {
    marginTop: 5,
    color: colors.muted,
    fontSize: 13,
    fontWeight: '700',
  },
  recentPanel: {
    backgroundColor: colors.white,
    borderRadius: 22,
    padding: 18,
    borderWidth: 1,
    borderColor: colors.line,
  },
  recentHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 14,
  },
  recentTitle: {
    color: colors.ink,
    fontSize: 17,
    fontWeight: '900',
  },
  recentLink: {
    marginLeft: 'auto',
    color: colors.green,
    fontSize: 13,
    fontWeight: '900',
  },
  recentState: {
    minHeight: 96,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 12,
  },
  recentEmptyTitle: {
    color: colors.ink,
    fontSize: 15,
    fontWeight: '900',
    marginBottom: 6,
  },
  recentStateText: {
    marginTop: 8,
    color: colors.muted,
    fontSize: 13,
    lineHeight: 19,
    textAlign: 'center',
  },
  recentItem: {
    flexDirection: 'row',
    gap: 12,
    paddingVertical: 12,
    borderTopWidth: 1,
    borderTopColor: colors.line,
  },
  recentBadge: {
    width: 48,
    height: 48,
    borderRadius: 16,
    backgroundColor: '#fff8e6',
    alignItems: 'center',
    justifyContent: 'center',
  },
  recentBadgeText: {
    color: colors.ink,
    fontSize: 12,
    fontWeight: '900',
  },
  recentBody: {
    flex: 1,
  },
  recentItemTitle: {
    color: colors.ink,
    fontSize: 14,
    fontWeight: '900',
  },
  recentItemMeta: {
    marginTop: 4,
    color: colors.muted,
    fontSize: 12,
    fontWeight: '700',
  },
  recentItemNote: {
    marginTop: 5,
    color: '#3c4254',
    fontSize: 12,
    lineHeight: 17,
  },
  featureCard: {
    flexDirection: 'row',
    gap: 14,
    backgroundColor: colors.white,
    borderRadius: 18,
    padding: 16,
    borderWidth: 1,
    borderColor: colors.line,
  },
  featureIcon: {
    width: 42,
    height: 42,
    borderRadius: 13,
    alignItems: 'center',
    justifyContent: 'center',
  },
  featureIconText: {
    color: colors.ink,
    fontSize: 16,
    fontWeight: '900',
  },
  featureBody: {
    flex: 1,
  },
  featureTitle: {
    color: colors.ink,
    fontSize: 15,
    fontWeight: '800',
    marginBottom: 5,
  },
  featureText: {
    color: colors.muted,
    fontSize: 13,
    lineHeight: 19,
  },
  featureArrow: {
    alignSelf: 'center',
    color: colors.green,
    fontSize: 12,
    fontWeight: '900',
  },
  logoutButton: {
    minHeight: 54,
    borderRadius: 15,
    backgroundColor: colors.white,
    borderWidth: 1,
    borderColor: colors.line,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 24,
  },
  logoutButtonText: {
    color: colors.ink,
    fontSize: 15,
    fontWeight: '800',
  },
  disabledButton: {
    opacity: 0.6,
  },
  pressed: {
    transform: [{ scale: 0.98 }],
  },
});
