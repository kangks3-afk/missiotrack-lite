// src/app/encounters.tsx
// 전도 기록 목록 화면입니다.
// 지도 화면을 열지 않아도 저장된 복음 전도 기록을 최신순으로 보고, 상세 수정 화면으로 이동할 수 있습니다.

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

import { supabase } from '@/lib/supabase';

type ResponseType = 'accepted' | 'interested' | 'declined' | 'revisit';
type FilterType = 'all' | ResponseType;
type PeriodFilterType = 'all' | 'today' | 'week' | 'month';

type Encounter = {
  id: string;
  response_type: ResponseType;
  language_code: string;
  language_name: string;
  gospel_step_reached: number;
  notes: string | null;
  location_name: string | null;
  encountered_at: string;
};

const responseMeta: Record<ResponseType, { label: string; color: string }> = {
  accepted: { label: '영접', color: '#2f9e6e' },
  interested: { label: '관심', color: '#e8b53a' },
  declined: { label: '거절', color: '#d84848' },
  revisit: { label: '재방문', color: '#8a6fc4' },
};

const filters: { value: FilterType; label: string }[] = [
  { value: 'all', label: '전체' },
  { value: 'accepted', label: '영접' },
  { value: 'interested', label: '관심' },
  { value: 'declined', label: '거절' },
  { value: 'revisit', label: '재방문' },
];

const periodFilters: { value: PeriodFilterType; label: string }[] = [
  { value: 'all', label: '전체 기간' },
  { value: 'today', label: '오늘' },
  { value: 'week', label: '최근 7일' },
  { value: 'month', label: '이번 달' },
];

export default function EncountersScreen() {
  const insets = useSafeAreaInsets();

  const [encounters, setEncounters] = useState<Encounter[]>([]);
  const [activeFilter, setActiveFilter] = useState<FilterType>('all');
  const [periodFilter, setPeriodFilter] = useState<PeriodFilterType>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);

  const loadEncounters = useCallback(async (showRefreshing = false) => {
    if (showRefreshing) {
      setIsRefreshing(true);
    } else {
      setIsLoading(true);
    }

    try {
      // RLS 정책 때문에 로그인한 본인의 encounters 기록만 내려옵니다.
      const { data, error } = await supabase
        .from('encounters')
        .select(
          'id, response_type, language_code, language_name, gospel_step_reached, notes, location_name, encountered_at'
        )
        .order('encountered_at', { ascending: false });

      if (error) {
        throw error;
      }

      setEncounters((data ?? []) as Encounter[]);
    } catch (error) {
      const message = error instanceof Error ? error.message : '전도 기록을 불러오지 못했습니다.';
      Alert.alert('기록 목록 오류', message);
    } finally {
      setIsLoading(false);
      setIsRefreshing(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      loadEncounters();
    }, [loadEncounters])
  );

  const periodEncounters = useMemo(() => {
    return encounters.filter((encounter) => isWithinPeriod(encounter.encountered_at, periodFilter));
  }, [encounters, periodFilter]);

  const visibleEncounters = useMemo(() => {
    const normalizedQuery = searchQuery.trim().toLowerCase();

    return periodEncounters.filter((encounter) => {
      const matchesFilter = activeFilter === 'all' || encounter.response_type === activeFilter;

      if (!matchesFilter) {
        return false;
      }

      if (!normalizedQuery) {
        return true;
      }

      const responseLabel = responseMeta[encounter.response_type].label;
      const searchableText = [
        responseLabel,
        encounter.language_name,
        encounter.language_code,
        encounter.location_name,
        encounter.notes,
        `${encounter.gospel_step_reached}단계`,
        formatDate(encounter.encountered_at),
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();

      return searchableText.includes(normalizedQuery);
    });
  }, [activeFilter, periodEncounters, searchQuery]);

  const counts = useMemo(() => {
    return periodEncounters.reduce(
      (acc, encounter) => {
        acc.all += 1;
        acc[encounter.response_type] += 1;
        return acc;
      },
      {
        all: 0,
        accepted: 0,
        interested: 0,
        declined: 0,
        revisit: 0,
      } as Record<FilterType, number>
    );
  }, [periodEncounters]);
  const bottomContentPadding = Math.max(insets.bottom + 110, 130);

  function formatDate(value: string) {
    return new Intl.DateTimeFormat('ko-KR', {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date(value));
  }

  return (
    <SafeAreaView style={styles.safeArea}>
      <ScrollView contentContainerStyle={[styles.content, { paddingBottom: bottomContentPadding }]}>
        <View style={styles.header}>
          <Pressable onPress={() => router.back()} style={styles.backButton}>
            <Text style={styles.backButtonText}>← 홈</Text>
          </Pressable>
          <Text style={styles.eyebrow}>ENCOUNTERS</Text>
          <Text style={styles.title}>전도 기록 목록</Text>
          <Text style={styles.description}>
            저장된 복음 전도 기록을 최신순으로 보고, 필요한 기록을 눌러 수정할 수 있습니다.
          </Text>
        </View>

        <View style={styles.summaryCard}>
          <Text style={styles.summaryLabel}>선택 기간 기록</Text>
          <Text style={styles.summaryValue}>{counts.all}건</Text>
          <Text style={styles.summaryText}>
            기간 필터와 반응 필터를 조합해서 필요한 전도 기록을 빠르게 확인합니다.
          </Text>
        </View>

        <View style={styles.searchBox}>
          <Text style={styles.searchLabel}>기록 검색</Text>
          <TextInput
            value={searchQuery}
            onChangeText={setSearchQuery}
            placeholder="언어, 메모, 반응, 단계로 검색"
            placeholderTextColor={colors.muted}
            autoCapitalize="none"
            style={styles.searchInput}
          />
          {searchQuery.trim() ? (
            <Pressable onPress={() => setSearchQuery('')} style={styles.clearSearchButton}>
              <Text style={styles.clearSearchText}>검색어 지우기</Text>
            </Pressable>
          ) : (
            <Text style={styles.searchHelp}>예: 태국어, 영접, 재방문, 기도 제목, 6단계</Text>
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

        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.filterRow}
        >
          {filters.map((filter) => {
            const isActive = activeFilter === filter.value;
            const dotColor = filter.value === 'all' ? colors.gold : responseMeta[filter.value].color;

            return (
              <Pressable
                key={filter.value}
                onPress={() => setActiveFilter(filter.value)}
                style={[styles.filterChip, isActive ? styles.filterChipActive : null]}
              >
                <View style={[styles.filterDot, { backgroundColor: dotColor }]} />
                <Text style={[styles.filterText, isActive ? styles.filterTextActive : null]}>
                  {filter.label} {counts[filter.value]}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>

        <Pressable
          disabled={isRefreshing}
          onPress={() => loadEncounters(true)}
          style={[styles.refreshButton, isRefreshing ? styles.disabledButton : null]}
        >
          {isRefreshing ? (
            <ActivityIndicator color={colors.ink} />
          ) : (
            <Text style={styles.refreshButtonText}>목록 새로고침</Text>
          )}
        </Pressable>

        {isLoading ? (
          <View style={styles.stateCard}>
            <ActivityIndicator color={colors.gold} />
            <Text style={styles.stateText}>전도 기록을 불러오는 중입니다...</Text>
          </View>
        ) : visibleEncounters.length === 0 ? (
          <View style={styles.stateCard}>
            <Text style={styles.emptyTitle}>표시할 기록이 없습니다</Text>
            <Text style={styles.stateText}>
              {searchQuery.trim() || periodFilter !== 'all' || activeFilter !== 'all'
                ? '검색어, 기간 필터, 반응 필터를 바꾸면 다른 기록을 찾을 수 있습니다.'
                : '복음 전하기 화면에서 기록을 저장하면 이곳에 최신순으로 표시됩니다.'}
            </Text>
          </View>
        ) : (
          <View style={styles.list}>
            {visibleEncounters.map((encounter) => {
              const meta = responseMeta[encounter.response_type];

              return (
                <Pressable
                  key={encounter.id}
                  onPress={() =>
                    router.push({ pathname: '/encounter/[id]', params: { id: encounter.id } })
                  }
                  style={({ pressed }) => [styles.recordCard, pressed ? styles.pressed : null]}
                >
                  <View style={styles.recordTop}>
                    <View style={[styles.responseBadge, { backgroundColor: meta.color }]}>
                      <Text style={styles.responseBadgeText}>{meta.label}</Text>
                    </View>
                    <Text style={styles.recordDate}>{formatDate(encounter.encountered_at)}</Text>
                  </View>

                  <Text style={styles.recordTitle}>{encounter.language_name} 복음 제시</Text>
                  <Text style={styles.recordMeta}>
                    {encounter.gospel_step_reached}/6단계 · {encounter.location_name || 'GPS 위치'}
                  </Text>

                  <Text style={styles.recordNote} numberOfLines={2}>
                    {encounter.notes || '메모가 없습니다.'}
                  </Text>

                  <Text style={styles.openText}>상세 보기 / 수정 →</Text>
                </Pressable>
              );
            })}
          </View>
        )}
      </ScrollView>
    </SafeAreaView>
  );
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
    marginBottom: 16,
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
  summaryText: {
    marginTop: 8,
    color: 'rgba(255,255,255,0.72)',
    fontSize: 13,
    lineHeight: 19,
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
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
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
  filterDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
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
  stateText: {
    marginTop: 12,
    color: colors.muted,
    fontSize: 14,
    lineHeight: 21,
    textAlign: 'center',
  },
  emptyTitle: {
    color: colors.ink,
    fontSize: 18,
    fontWeight: '900',
  },
  list: {
    gap: 12,
  },
  recordCard: {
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
  recordTop: {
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
  recordDate: {
    marginLeft: 'auto',
    color: colors.muted,
    fontSize: 12,
    fontWeight: '800',
  },
  recordTitle: {
    color: colors.ink,
    fontSize: 18,
    fontWeight: '900',
    letterSpacing: -0.3,
  },
  recordMeta: {
    marginTop: 6,
    color: colors.muted,
    fontSize: 13,
    fontWeight: '700',
  },
  recordNote: {
    marginTop: 10,
    color: '#3c4254',
    fontSize: 13,
    lineHeight: 20,
  },
  openText: {
    marginTop: 13,
    color: colors.ink,
    fontSize: 13,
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
