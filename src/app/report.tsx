// src/app/report.tsx
// 사역 리포트 화면입니다.
// Supabase에 저장된 전도 기록을 월간/전체 요약으로 정리하고, 메시지로 공유할 수 있는 텍스트를 만듭니다.

import { router, useFocusEffect } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Pressable,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';

import { useMapCountry } from '@/contexts/MapCountryContext';
import { withResolvedAmpCodes } from '@/lib/geoLookup';
import { filterForMapCountry } from '@/lib/map-country-filter';
import { supabase } from '@/lib/supabase';

type ResponseType = 'accepted' | 'interested' | 'declined' | 'revisit';
type PeriodFilterType = 'all' | 'today' | 'week' | 'month';

type Encounter = {
  id: string;
  response_type: ResponseType;
  language_code: string | null;
  language_name: string | null;
  gospel_step_reached: number | null;
  encountered_at: string;
  amp_code: string | null;
  latitude: number | null;
  longitude: number | null;
};

const responseOrder: ResponseType[] = ['accepted', 'interested', 'declined', 'revisit'];

const responseMeta: Record<ResponseType, { label: string; color: string }> = {
  accepted: { label: '영접', color: '#2f9e6e' },
  interested: { label: '관심', color: '#e8b53a' },
  declined: { label: '거절', color: '#d84848' },
  revisit: { label: '재방문', color: '#8a6fc4' },
};

const periodFilters: { value: PeriodFilterType; label: string }[] = [
  { value: 'all', label: '전체 기간' },
  { value: 'today', label: '오늘' },
  { value: 'week', label: '최근 7일' },
  { value: 'month', label: '이번 달' },
];

export default function MinistryReportScreen() {
  const insets = useSafeAreaInsets();
  const { mapCountry } = useMapCountry();

  const [encounters, setEncounters] = useState<Encounter[]>([]);
  const [reportPeriod, setReportPeriod] = useState<PeriodFilterType>('month');
  const [isLoading, setIsLoading] = useState(true);
  const [isSharing, setIsSharing] = useState(false);

  const loadReportData = useCallback(async () => {
    setIsLoading(true);

    try {
      // RLS 정책 때문에 로그인한 본인의 전도 기록만 내려옵니다.
      const { data, error } = await supabase
        .from('encounters')
        .select('id, response_type, language_code, language_name, gospel_step_reached, encountered_at, amp_code, latitude, longitude')
        .order('encountered_at', { ascending: false });

      if (error) {
        throw error;
      }

      setEncounters(
        withResolvedAmpCodes(
          ((data ?? []) as Record<string, unknown>[]).map((row) => ({
            id: String(row.id),
            response_type: row.response_type as ResponseType,
            language_code: (row.language_code as string | null) ?? null,
            language_name: (row.language_name as string | null) ?? null,
            gospel_step_reached:
              row.gospel_step_reached != null ? Number(row.gospel_step_reached) : null,
            encountered_at: String(row.encountered_at ?? ''),
            amp_code: row.amp_code != null ? String(row.amp_code) : null,
            latitude: row.latitude != null ? Number(row.latitude) : null,
            longitude: row.longitude != null ? Number(row.longitude) : null,
          }))
        )
      );
    } catch (error) {
      const message = error instanceof Error ? error.message : '사역 리포트 데이터를 불러오지 못했습니다.';
      Alert.alert('리포트 오류', message);
    } finally {
      setIsLoading(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      loadReportData();
    }, [loadReportData])
  );

  const reportEncounters = useMemo(() => {
    return filterForMapCountry(encounters, mapCountry).filter((encounter) =>
      isWithinPeriod(encounter.encountered_at, reportPeriod)
    );
  }, [encounters, mapCountry, reportPeriod]);
  const countryEncounterCount = useMemo(
    () => filterForMapCountry(encounters, mapCountry).length,
    [encounters, mapCountry]
  );

  const reportStats = useMemo(() => {
    const total = reportEncounters.length;
    const byResponse = responseOrder.reduce(
      (acc, response) => {
        acc[response] = reportEncounters.filter((encounter) => encounter.response_type === response).length;
        return acc;
      },
      {} as Record<ResponseType, number>
    );

    const averageStep =
      total === 0
        ? 0
        : reportEncounters.reduce(
            (sum, encounter) => sum + Math.min(Math.max(encounter.gospel_step_reached ?? 0, 0), 6),
            0
          ) / total;

    const languageCounts = new Map<string, number>();

    reportEncounters.forEach((encounter) => {
      const label = encounter.language_name || encounter.language_code || '미지정';
      languageCounts.set(label, (languageCounts.get(label) ?? 0) + 1);
    });

    const topLanguages = Array.from(languageCounts.entries())
      .map(([label, count]) => ({ label, count }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 5);

    return { total, byResponse, averageStep, topLanguages };
  }, [reportEncounters]);

  const reportTitle = getReportTitle(reportPeriod);
  const reportText = useMemo(
    () => buildReportText(reportTitle, reportStats),
    [reportStats, reportTitle]
  );
  const bottomContentPadding = Math.max(insets.bottom + 110, 130);

  async function handleShareReport() {
    if (reportStats.total === 0) {
      Alert.alert('공유할 기록 없음', '먼저 전도 기록을 저장한 뒤 리포트를 공유할 수 있습니다.');
      return;
    }

    setIsSharing(true);

    try {
      await Share.share({
        title: reportTitle,
        message: reportText,
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : '리포트를 공유하지 못했습니다.';
      Alert.alert('공유 오류', message);
    } finally {
      setIsSharing(false);
    }
  }

  return (
    <SafeAreaView style={styles.safeArea}>
      <ScrollView contentContainerStyle={[styles.content, { paddingBottom: bottomContentPadding }]}>
        <View style={styles.header}>
          <Pressable onPress={() => router.back()} style={styles.backButton}>
            <Text style={styles.backButtonText}>← 홈</Text>
          </Pressable>
          <Text style={styles.eyebrow}>REPORT</Text>
          <Text style={styles.title}>사역 리포트</Text>
          <Text style={styles.description}>
            저장된 전도 기록을 월간 또는 전체 리포트로 정리해서 팀과 함께 나눌 수 있습니다.
          </Text>
        </View>

        <View style={styles.modeSection}>
          <Text style={styles.modeTitle}>리포트 기간</Text>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.modeRow}
          >
            {periodFilters.map((filter) => {
              const isActive = reportPeriod === filter.value;

              return (
                <Pressable
                  key={filter.value}
                  onPress={() => setReportPeriod(filter.value)}
                  style={[styles.modeButton, isActive ? styles.modeButtonActive : null]}
                >
                  <Text style={[styles.modeButtonText, isActive ? styles.modeButtonTextActive : null]}>
                    {filter.label}
                  </Text>
                </Pressable>
              );
            })}
          </ScrollView>
        </View>

        {isLoading ? (
          <View style={styles.stateCard}>
            <ActivityIndicator color={colors.gold} />
            <Text style={styles.stateText}>사역 리포트를 만드는 중입니다...</Text>
          </View>
        ) : reportStats.total === 0 ? (
          <View style={styles.stateCard}>
            <Text style={styles.emptyTitle}>리포트에 표시할 기록이 없습니다</Text>
            <Text style={styles.stateText}>
              {countryEncounterCount === 0
                ? '복음 전하기 화면에서 전도 기록을 저장하면 리포트가 자동으로 만들어집니다.'
                : '선택한 기간에 기록이 없습니다. 다른 기간을 선택하면 리포트를 만들 수 있습니다.'}
            </Text>
          </View>
        ) : (
          <>
            <View style={styles.summaryCard}>
              <Text style={styles.summaryLabel}>{reportTitle}</Text>
              <Text style={styles.summaryValue}>{reportStats.total}건</Text>
              <Text style={styles.summaryText}>
                평균 복음 진행 단계는 {reportStats.averageStep.toFixed(1)} / 6단계입니다.
              </Text>
            </View>

            <View style={styles.card}>
              <Text style={styles.sectionTitle}>반응별 요약</Text>
              {responseOrder.map((response) => {
                const count = reportStats.byResponse[response];
                const percent = reportStats.total === 0 ? 0 : Math.round((count / reportStats.total) * 100);
                const meta = responseMeta[response];

                return (
                  <View key={response} style={styles.responseRow}>
                    <View style={[styles.responseDot, { backgroundColor: meta.color }]} />
                    <Text style={styles.responseLabel}>{meta.label}</Text>
                    <View style={styles.responseTrack}>
                      <View
                        style={[
                          styles.responseFill,
                          {
                            width: `${percent}%`,
                            backgroundColor: meta.color,
                          },
                        ]}
                      />
                    </View>
                    <Text style={styles.responseValue}>{count}건</Text>
                  </View>
                );
              })}
            </View>

            <View style={styles.card}>
              <Text style={styles.sectionTitle}>언어별 요약</Text>
              {reportStats.topLanguages.length === 0 ? (
                <Text style={styles.mutedText}>언어 기록이 없습니다.</Text>
              ) : (
                reportStats.topLanguages.map((language, index) => (
                  <View key={language.label} style={styles.languageRow}>
                    <Text style={styles.languageRank}>{index + 1}</Text>
                    <Text style={styles.languageLabel}>{language.label}</Text>
                    <Text style={styles.languageCount}>{language.count}건</Text>
                  </View>
                ))
              )}
            </View>

            <View style={styles.reportPreview}>
              <Text style={styles.sectionTitle}>공유 미리보기</Text>
              <Text style={styles.reportText}>{reportText}</Text>
            </View>

            <Pressable
              disabled={isSharing}
              onPress={handleShareReport}
              style={[styles.shareButton, isSharing ? styles.disabledButton : null]}
            >
              {isSharing ? (
                <ActivityIndicator color={colors.white} />
              ) : (
                <Text style={styles.shareButtonText}>리포트 공유하기</Text>
              )}
            </Pressable>
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

function buildReportText(
  title: string,
  stats: {
    total: number;
    byResponse: Record<ResponseType, number>;
    averageStep: number;
    topLanguages: { label: string; count: number }[];
  }
) {
  const languageText =
    stats.topLanguages.length === 0
      ? '언어 기록 없음'
      : stats.topLanguages.map((language) => `${language.label} ${language.count}건`).join(', ');

  return [
    `[Missiotrack] ${title}`,
    '',
    `총 전도 기록: ${stats.total}건`,
    `영접: ${stats.byResponse.accepted}건`,
    `관심: ${stats.byResponse.interested}건`,
    `거절: ${stats.byResponse.declined}건`,
    `재방문: ${stats.byResponse.revisit}건`,
    `평균 복음 진행: ${stats.averageStep.toFixed(1)} / 6단계`,
    `언어별 기록: ${languageText}`,
  ].join('\n');
}

function getReportTitle(period: PeriodFilterType) {
  if (period === 'today') {
    return '오늘 사역 리포트';
  }

  if (period === 'week') {
    return '최근 7일 사역 리포트';
  }

  if (period === 'month') {
    return `${new Date().getMonth() + 1}월 사역 리포트`;
  }

  return '전체 사역 리포트';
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
  modeSection: {
    marginBottom: 14,
  },
  modeTitle: {
    color: colors.ink,
    fontSize: 14,
    fontWeight: '900',
    marginBottom: 10,
  },
  modeRow: {
    gap: 9,
    paddingBottom: 2,
  },
  modeButton: {
    minHeight: 48,
    paddingHorizontal: 14,
    borderRadius: 15,
    backgroundColor: colors.white,
    borderWidth: 1,
    borderColor: colors.line,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modeButtonActive: {
    backgroundColor: colors.ink,
    borderColor: colors.ink,
  },
  modeButtonText: {
    color: colors.muted,
    fontSize: 14,
    fontWeight: '900',
  },
  modeButtonTextActive: {
    color: colors.white,
  },
  stateCard: {
    minHeight: 190,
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
  summaryText: {
    marginTop: 8,
    color: 'rgba(255,255,255,0.72)',
    fontSize: 13,
    lineHeight: 19,
  },
  card: {
    borderRadius: 22,
    backgroundColor: colors.white,
    borderWidth: 1,
    borderColor: colors.line,
    padding: 18,
    marginBottom: 14,
  },
  sectionTitle: {
    color: colors.ink,
    fontSize: 17,
    fontWeight: '900',
    marginBottom: 14,
  },
  responseRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 9,
  },
  responseDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
  },
  responseLabel: {
    width: 48,
    color: colors.ink,
    fontSize: 13,
    fontWeight: '900',
  },
  responseTrack: {
    flex: 1,
    height: 9,
    borderRadius: 999,
    backgroundColor: '#ebe7de',
    overflow: 'hidden',
  },
  responseFill: {
    height: '100%',
    borderRadius: 999,
  },
  responseValue: {
    width: 42,
    color: colors.muted,
    fontSize: 12,
    fontWeight: '800',
    textAlign: 'right',
  },
  languageRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 11,
    borderTopWidth: 1,
    borderTopColor: colors.line,
  },
  languageRank: {
    width: 30,
    color: colors.gold,
    fontSize: 14,
    fontWeight: '900',
  },
  languageLabel: {
    flex: 1,
    color: colors.ink,
    fontSize: 14,
    fontWeight: '900',
  },
  languageCount: {
    color: colors.muted,
    fontSize: 13,
    fontWeight: '800',
  },
  mutedText: {
    color: colors.muted,
    fontSize: 13,
    lineHeight: 20,
  },
  reportPreview: {
    borderRadius: 22,
    backgroundColor: '#fbfaf7',
    borderWidth: 1,
    borderColor: colors.line,
    padding: 18,
    marginBottom: 14,
  },
  reportText: {
    color: '#3c4254',
    fontSize: 13,
    lineHeight: 21,
  },
  shareButton: {
    minHeight: 56,
    borderRadius: 18,
    backgroundColor: colors.ink,
    alignItems: 'center',
    justifyContent: 'center',
  },
  shareButtonText: {
    color: colors.white,
    fontSize: 16,
    fontWeight: '900',
  },
  disabledButton: {
    opacity: 0.55,
  },
});
