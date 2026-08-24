// src/app/follow-up.tsx
// 후속 방문/관심자 관리 화면입니다.
// 전도 기록 중 "관심"과 "재방문"만 모아서 다시 만날 사람들을 빠르게 확인합니다.

import { router, useFocusEffect } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';

import { useMapCountry } from '@/contexts/MapCountryContext';
import { withResolvedAmpCodes } from '@/lib/geoLookup';
import { filterForMapCountry } from '@/lib/map-country-filter';
import { supabase } from '@/lib/supabase';

type FollowUpResponseType = 'interested' | 'revisit';
type PeriodFilterType = 'all' | 'today' | 'week' | 'month';

type FollowUpEncounter = {
  id: string;
  response_type: FollowUpResponseType;
  language_code: string;
  language_name: string;
  gospel_step_reached: number;
  notes: string | null;
  location_name: string | null;
  encountered_at: string;
  amp_code: string | null;
  latitude: number | null;
  longitude: number | null;
};

const responseMeta: Record<FollowUpResponseType, { label: string; color: string; guide: string }> = {
  interested: {
    label: '관심',
    color: '#e8b53a',
    guide: '복음을 더 듣고 싶어한 사람입니다.',
  },
  revisit: {
    label: '재방문',
    color: '#8a6fc4',
    guide: '다시 만나기로 한 사람입니다.',
  },
};

const periodFilters: { value: PeriodFilterType; label: string }[] = [
  { value: 'all', label: '전체 기간' },
  { value: 'today', label: '오늘' },
  { value: 'week', label: '최근 7일' },
  { value: 'month', label: '이번 달' },
];

export default function FollowUpScreen() {
  const insets = useSafeAreaInsets();
  const { mapCountry } = useMapCountry();

  const [followUps, setFollowUps] = useState<FollowUpEncounter[]>([]);
  const [periodFilter, setPeriodFilter] = useState<PeriodFilterType>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);

  const loadFollowUps = useCallback(async (showRefreshing = false) => {
    if (showRefreshing) {
      setIsRefreshing(true);
    } else {
      setIsLoading(true);
    }

    try {
      // RLS 정책 때문에 로그인한 본인의 기록만 내려옵니다.
      // 관심(interested), 재방문(revisit) 기록만 후속 관리 대상으로 모읍니다.
      const { data, error } = await supabase
        .from('encounters')
        .select(
          'id, response_type, language_code, language_name, gospel_step_reached, notes, location_name, encountered_at, amp_code, latitude, longitude'
        )
        .in('response_type', ['interested', 'revisit'])
        .order('encountered_at', { ascending: false });

      if (error) {
        throw error;
      }

      setFollowUps(
        withResolvedAmpCodes(
          ((data ?? []) as Record<string, unknown>[]).map((row) => ({
            id: String(row.id),
            response_type: row.response_type as FollowUpResponseType,
            language_code: String(row.language_code ?? ''),
            language_name: String(row.language_name ?? ''),
            gospel_step_reached: Number(row.gospel_step_reached ?? 0),
            notes: (row.notes as string | null) ?? null,
            location_name: (row.location_name as string | null) ?? null,
            encountered_at: String(row.encountered_at ?? ''),
            amp_code: row.amp_code != null ? String(row.amp_code) : null,
            latitude: row.latitude != null ? Number(row.latitude) : null,
            longitude: row.longitude != null ? Number(row.longitude) : null,
          }))
        )
      );
    } catch (error) {
      const message = error instanceof Error ? error.message : '후속 방문 기록을 불러오지 못했습니다.';
      Alert.alert('후속 관리 오류', message);
    } finally {
      setIsLoading(false);
      setIsRefreshing(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      loadFollowUps();
    }, [loadFollowUps])
  );

  const periodFollowUps = useMemo(() => {
    return filterForMapCountry(followUps, mapCountry).filter((followUp) =>
      isWithinPeriod(followUp.encountered_at, periodFilter)
    );
  }, [followUps, mapCountry, periodFilter]);

  const filteredFollowUps = useMemo(() => {
    const normalizedQuery = searchQuery.trim().toLowerCase();

    return periodFollowUps.filter((followUp) => {
      if (!normalizedQuery) {
        return true;
      }

      const searchableText = [
        responseMeta[followUp.response_type].label,
        followUp.language_name,
        followUp.language_code,
        followUp.location_name,
        followUp.notes,
        `${followUp.gospel_step_reached}단계`,
        formatDate(followUp.encountered_at),
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();

      return searchableText.includes(normalizedQuery);
    });
  }, [periodFollowUps, searchQuery]);

  const interestedCount = periodFollowUps.filter((item) => item.response_type === 'interested').length;
  const revisitCount = periodFollowUps.filter((item) => item.response_type === 'revisit').length;
  const bottomContentPadding = Math.max(insets.bottom + 110, 130);

  return (
    <SafeAreaView style={styles.safeArea}>
      <ScrollView
        contentContainerStyle={[styles.content, { paddingBottom: bottomContentPadding }]}
        keyboardShouldPersistTaps="handled"
      >
        <View style={styles.header}>
          <Pressable onPress={() => router.back()} style={styles.backButton}>
            <Text style={styles.backButtonText}>← 홈</Text>
          </Pressable>
          <Text style={styles.eyebrow}>FOLLOW UP</Text>
          <Text style={styles.title}>후속 방문 관리</Text>
          <Text style={styles.description}>
            관심을 보였거나 재방문이 필요한 사람들을 따로 모아 다시 만날 준비를 돕습니다.
          </Text>
        </View>

        <View style={styles.summaryCard}>
          <Text style={styles.summaryLabel}>선택 기간 후속 대상</Text>
          <Text style={styles.summaryValue}>{periodFollowUps.length}명</Text>
          <View style={styles.summaryRow}>
            <SummaryPill label="관심" value={interestedCount} color={responseMeta.interested.color} />
            <SummaryPill label="재방문" value={revisitCount} color={responseMeta.revisit.color} />
          </View>
        </View>

        <View style={styles.searchBox}>
          <Text style={styles.searchLabel}>후속 대상 검색</Text>
          <TextInput
            value={searchQuery}
            onChangeText={setSearchQuery}
            placeholder="언어, 메모, 지역, 단계로 검색"
            placeholderTextColor={colors.muted}
            autoCapitalize="none"
            style={styles.searchInput}
          />
          {searchQuery.trim() ? (
            <Pressable onPress={() => setSearchQuery('')} style={styles.clearSearchButton}>
              <Text style={styles.clearSearchText}>검색어 지우기</Text>
            </Pressable>
          ) : (
            <Text style={styles.searchHelp}>예: 태국어, 재방문, 기도 제목, 4단계</Text>
          )}
        </View>

        <View style={styles.filterSection}>
          <Text style={styles.filterSectionTitle}>기간 필터</Text>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.filterRow}
          >
            {periodFilters.map((filter) => {
              const isActive = periodFilter === filter.value;

              return (
                <Pressable
                  key={filter.value}
                  onPress={() => setPeriodFilter(filter.value)}
                  style={[styles.filterChip, isActive ? styles.filterChipActive : null]}
                >
                  <Text style={[styles.filterText, isActive ? styles.filterTextActive : null]}>
                    {filter.label}
                  </Text>
                </Pressable>
              );
            })}
          </ScrollView>
        </View>

        <Pressable
          disabled={isRefreshing}
          onPress={() => loadFollowUps(true)}
          style={[styles.refreshButton, isRefreshing ? styles.disabledButton : null]}
        >
          {isRefreshing ? (
            <ActivityIndicator color={colors.ink} />
          ) : (
            <Text style={styles.refreshButtonText}>후속 목록 새로고침</Text>
          )}
        </Pressable>

        {isLoading ? (
          <View style={styles.stateCard}>
            <ActivityIndicator color={colors.gold} />
            <Text style={styles.stateText}>후속 방문 기록을 불러오는 중입니다...</Text>
          </View>
        ) : filteredFollowUps.length === 0 ? (
          <View style={styles.stateCard}>
            <Text style={styles.emptyTitle}>후속 관리 대상이 없습니다</Text>
            <Text style={styles.stateText}>
              {searchQuery.trim() || periodFilter !== 'all'
                ? '검색어 또는 기간 필터를 바꾸면 다른 후속 기록을 찾을 수 있습니다.'
                : '전도 기록에서 반응을 관심 또는 재방문으로 저장하면 이곳에 표시됩니다.'}
            </Text>
          </View>
        ) : (
          <View style={styles.list}>
            {filteredFollowUps.map((followUp) => {
              const meta = responseMeta[followUp.response_type];

              return (
                <Pressable
                  key={followUp.id}
                  onPress={() =>
                    router.push({ pathname: '/encounter/[id]', params: { id: followUp.id } })
                  }
                  style={({ pressed }) => [styles.card, pressed ? styles.pressed : null]}
                >
                  <View style={styles.cardTop}>
                    <View style={[styles.responseBadge, { backgroundColor: meta.color }]}>
                      <Text style={styles.responseBadgeText}>{meta.label}</Text>
                    </View>
                    <Text style={styles.dateText}>{formatDate(followUp.encountered_at)}</Text>
                  </View>

                  <Text style={styles.cardTitle}>{followUp.language_name} 후속 대상</Text>
                  <Text style={styles.cardGuide}>{meta.guide}</Text>
                  <Text style={styles.cardMeta}>
                    {followUp.gospel_step_reached}/6단계 · {followUp.location_name || 'GPS 위치'}
                  </Text>
                  <Text style={styles.noteText} numberOfLines={3}>
                    {followUp.notes || '메모가 없습니다. 상세 화면에서 이름, 연락 방법, 기도 제목을 적어두세요.'}
                  </Text>

                  <View style={styles.actionRow}>
                    <Text style={styles.actionText}>상세 보기 / 메모 수정</Text>
                    <Text style={styles.actionArrow}>→</Text>
                  </View>
                </Pressable>
              );
            })}
          </View>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

function SummaryPill({ label, value, color }: { label: string; value: number; color: string }) {
  return (
    <View style={styles.summaryPill}>
      <View style={[styles.summaryDot, { backgroundColor: color }]} />
      <Text style={styles.summaryPillText}>
        {label} {value}명
      </Text>
    </View>
  );
}

function formatDate(value: string) {
  return new Intl.DateTimeFormat('ko-KR', {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(value));
}

function isWithinPeriod(value: string, period: PeriodFilterType) {
  if (period === 'all') {
    return true;
  }

  const targetDate = new Date(value);
  const now = new Date();

  if (period === 'today') {
    return (
      targetDate.getFullYear() === now.getFullYear() &&
      targetDate.getMonth() === now.getMonth() &&
      targetDate.getDate() === now.getDate()
    );
  }

  if (period === 'week') {
    const sevenDaysAgo = new Date(now);
    sevenDaysAgo.setDate(now.getDate() - 6);
    sevenDaysAgo.setHours(0, 0, 0, 0);
    return targetDate >= sevenDaysAgo;
  }

  return targetDate.getFullYear() === now.getFullYear() && targetDate.getMonth() === now.getMonth();
}

const colors = {
  ink: '#1a1f2e',
  paper: '#f4f1ea',
  white: '#ffffff',
  gold: '#d4a843',
  muted: '#6b7180',
  line: 'rgba(26,31,46,0.08)',
};

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: colors.paper,
  },
  content: {
    paddingHorizontal: 22,
    paddingTop: 18,
    paddingBottom: 120,
  },
  header: {
    marginBottom: 18,
  },
  backButton: {
    alignSelf: 'flex-start',
    minHeight: 38,
    justifyContent: 'center',
    marginBottom: 10,
  },
  backButtonText: {
    color: colors.ink,
    fontSize: 14,
    fontWeight: '800',
  },
  eyebrow: {
    color: colors.gold,
    fontSize: 12,
    fontWeight: '900',
    letterSpacing: 1.6,
    marginBottom: 7,
  },
  title: {
    color: colors.ink,
    fontSize: 28,
    fontWeight: '900',
    letterSpacing: -0.8,
  },
  description: {
    marginTop: 8,
    color: colors.muted,
    fontSize: 14,
    lineHeight: 21,
  },
  summaryCard: {
    borderRadius: 26,
    backgroundColor: colors.ink,
    padding: 22,
    marginBottom: 14,
  },
  summaryLabel: {
    color: 'rgba(255,255,255,0.72)',
    fontSize: 13,
    fontWeight: '800',
  },
  summaryValue: {
    marginTop: 8,
    color: colors.white,
    fontSize: 34,
    fontWeight: '900',
    letterSpacing: -1,
  },
  summaryRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: 16,
  },
  summaryPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    borderRadius: 999,
    backgroundColor: 'rgba(255,255,255,0.1)',
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  summaryDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  summaryPillText: {
    color: colors.white,
    fontSize: 12,
    fontWeight: '900',
  },
  searchBox: {
    borderRadius: 22,
    backgroundColor: colors.white,
    borderWidth: 1,
    borderColor: colors.line,
    padding: 16,
    marginBottom: 14,
  },
  searchLabel: {
    color: colors.ink,
    fontSize: 15,
    fontWeight: '900',
    marginBottom: 10,
  },
  searchInput: {
    minHeight: 48,
    borderRadius: 15,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: '#fbfaf7',
    paddingHorizontal: 14,
    color: colors.ink,
    fontSize: 14,
  },
  clearSearchButton: {
    alignSelf: 'flex-start',
    marginTop: 10,
    paddingVertical: 6,
  },
  clearSearchText: {
    color: colors.ink,
    fontSize: 13,
    fontWeight: '900',
  },
  searchHelp: {
    marginTop: 10,
    color: colors.muted,
    fontSize: 12,
    lineHeight: 18,
  },
  filterSection: {
    marginBottom: 4,
  },
  filterSectionTitle: {
    color: colors.ink,
    fontSize: 14,
    fontWeight: '900',
    marginBottom: 10,
  },
  filterRow: {
    gap: 9,
    paddingBottom: 14,
  },
  filterChip: {
    borderRadius: 999,
    paddingHorizontal: 14,
    paddingVertical: 10,
    backgroundColor: colors.white,
    borderWidth: 1,
    borderColor: colors.line,
  },
  filterChipActive: {
    borderColor: colors.gold,
    backgroundColor: '#fff8e6',
  },
  filterText: {
    color: colors.muted,
    fontSize: 13,
    fontWeight: '800',
  },
  filterTextActive: {
    color: colors.ink,
  },
  refreshButton: {
    minHeight: 46,
    borderRadius: 15,
    backgroundColor: colors.white,
    borderWidth: 1,
    borderColor: colors.line,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 14,
  },
  refreshButtonText: {
    color: colors.ink,
    fontSize: 14,
    fontWeight: '900',
  },
  stateCard: {
    minHeight: 180,
    borderRadius: 22,
    backgroundColor: colors.white,
    borderWidth: 1,
    borderColor: colors.line,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 22,
  },
  emptyTitle: {
    color: colors.ink,
    fontSize: 18,
    fontWeight: '900',
  },
  stateText: {
    marginTop: 12,
    color: colors.muted,
    fontSize: 14,
    lineHeight: 21,
    textAlign: 'center',
  },
  list: {
    gap: 12,
  },
  card: {
    borderRadius: 22,
    backgroundColor: colors.white,
    borderWidth: 1,
    borderColor: colors.line,
    padding: 18,
    shadowColor: '#000000',
    shadowOpacity: 0.06,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 8 },
    elevation: 2,
  },
  cardTop: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 12,
  },
  responseBadge: {
    borderRadius: 999,
    paddingHorizontal: 11,
    paddingVertical: 6,
  },
  responseBadgeText: {
    color: colors.white,
    fontSize: 12,
    fontWeight: '900',
  },
  dateText: {
    marginLeft: 'auto',
    color: colors.muted,
    fontSize: 12,
    fontWeight: '800',
  },
  cardTitle: {
    color: colors.ink,
    fontSize: 18,
    fontWeight: '900',
    letterSpacing: -0.3,
  },
  cardGuide: {
    marginTop: 6,
    color: colors.muted,
    fontSize: 13,
    lineHeight: 19,
  },
  cardMeta: {
    marginTop: 8,
    color: colors.ink,
    fontSize: 13,
    fontWeight: '800',
  },
  noteText: {
    marginTop: 10,
    color: '#3c4254',
    fontSize: 13,
    lineHeight: 20,
  },
  actionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 14,
    paddingTop: 13,
    borderTopWidth: 1,
    borderTopColor: colors.line,
  },
  actionText: {
    color: colors.ink,
    fontSize: 13,
    fontWeight: '900',
  },
  actionArrow: {
    marginLeft: 'auto',
    color: colors.ink,
    fontSize: 16,
    fontWeight: '900',
  },
  pressed: {
    transform: [{ scale: 0.99 }],
    opacity: 0.9,
  },
  disabledButton: {
    opacity: 0.55,
  },
});
