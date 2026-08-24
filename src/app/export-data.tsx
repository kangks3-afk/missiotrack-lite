// src/app/export-data.tsx
// 전도 기록 데이터 내보내기 화면입니다.
// Supabase에 저장된 내 기록을 CSV 텍스트로 만들어 메시지, 이메일, 메모 앱 등에 공유할 수 있습니다.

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

import { supabase } from '@/lib/supabase';

type ResponseType = 'accepted' | 'interested' | 'declined' | 'revisit';
type PeriodFilterType = 'all' | 'today' | 'week' | 'month';

type ExportEncounter = {
  id: string;
  latitude: number | null;
  longitude: number | null;
  location_name: string | null;
  response_type: ResponseType;
  language_code: string | null;
  language_name: string | null;
  gospel_step_reached: number | null;
  notes: string | null;
  encountered_at: string;
  created_at: string;
};

const responseLabels: Record<ResponseType, string> = {
  accepted: '영접',
  interested: '관심',
  declined: '거절',
  revisit: '재방문',
};

const periodFilters: { value: PeriodFilterType; label: string }[] = [
  { value: 'all', label: '전체 기간' },
  { value: 'today', label: '오늘' },
  { value: 'week', label: '최근 7일' },
  { value: 'month', label: '이번 달' },
];

export default function ExportDataScreen() {
  const insets = useSafeAreaInsets();

  const [encounters, setEncounters] = useState<ExportEncounter[]>([]);
  const [periodFilter, setPeriodFilter] = useState<PeriodFilterType>('all');
  const [isLoading, setIsLoading] = useState(true);
  const [isSharing, setIsSharing] = useState(false);

  const loadExportData = useCallback(async () => {
    setIsLoading(true);

    try {
      // RLS 정책 때문에 로그인한 본인의 전도 기록만 내려옵니다.
      const { data, error } = await supabase
        .from('encounters')
        .select(
          'id, latitude, longitude, location_name, response_type, language_code, language_name, gospel_step_reached, notes, encountered_at, created_at'
        )
        .order('encountered_at', { ascending: false });

      if (error) {
        throw error;
      }

      setEncounters((data ?? []) as ExportEncounter[]);
    } catch (error) {
      const message = error instanceof Error ? error.message : '내보낼 기록을 불러오지 못했습니다.';
      Alert.alert('내보내기 오류', message);
    } finally {
      setIsLoading(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      loadExportData();
    }, [loadExportData])
  );

  const exportEncounters = useMemo(() => {
    return encounters.filter((encounter) => isWithinPeriod(encounter.encountered_at, periodFilter));
  }, [encounters, periodFilter]);
  const csvText = useMemo(() => buildCsvText(exportEncounters), [exportEncounters]);
  const previewRows = exportEncounters.slice(0, 5);
  const bottomContentPadding = Math.max(insets.bottom + 110, 130);

  async function handleShareCsv() {
    if (exportEncounters.length === 0) {
      Alert.alert('내보낼 기록 없음', '선택한 기간에 내보낼 전도 기록이 없습니다.');
      return;
    }

    setIsSharing(true);

    try {
      await Share.share({
        title: 'Missiotrack 전도 기록 백업',
        message: csvText,
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : '데이터 공유에 실패했습니다.';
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
          <Text style={styles.eyebrow}>EXPORT</Text>
          <Text style={styles.title}>데이터 내보내기</Text>
          <Text style={styles.description}>
            저장된 전도 기록을 CSV 텍스트로 만들어 이메일, 메모 앱, 메시지로 백업할 수 있습니다.
          </Text>
        </View>

        <View style={styles.summaryCard}>
          <Text style={styles.summaryLabel}>내보낼 전도 기록</Text>
          <Text style={styles.summaryValue}>{exportEncounters.length}건</Text>
          <Text style={styles.summaryText}>
            선택한 기간의 기록만 CSV로 내보냅니다. CSV는 엑셀, 구글 스프레드시트, 메모 앱에서 열기 쉽습니다.
          </Text>
        </View>

        <View style={styles.periodSection}>
          <Text style={styles.periodTitle}>내보낼 기간</Text>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.periodFilterRow}
          >
            {periodFilters.map((filter) => {
              const isActive = periodFilter === filter.value;

              return (
                <Pressable
                  key={filter.value}
                  onPress={() => setPeriodFilter(filter.value)}
                  style={[styles.periodChip, isActive ? styles.periodChipActive : null]}
                >
                  <Text style={[styles.periodChipText, isActive ? styles.periodChipTextActive : null]}>
                    {filter.label}
                  </Text>
                </Pressable>
              );
            })}
          </ScrollView>
        </View>

        <View style={styles.noticeCard}>
          <Text style={styles.noticeTitle}>개인정보 주의</Text>
          <Text style={styles.noticeText}>
            메모에 이름, 연락처, 기도 제목이 들어갈 수 있습니다. 공유할 때는 믿을 수 있는 사람이나
            본인의 백업 공간으로만 보내주세요.
          </Text>
        </View>

        <Pressable
          onPress={() => router.push('/import-data')}
          style={styles.importLinkButton}
        >
          <Text style={styles.importLinkText}>예전 기록 가져오기 (CSV) →</Text>
        </Pressable>

        {isLoading ? (
          <View style={styles.stateCard}>
            <ActivityIndicator color={colors.gold} />
            <Text style={styles.stateText}>전도 기록을 불러오는 중입니다...</Text>
          </View>
        ) : exportEncounters.length === 0 ? (
          <View style={styles.stateCard}>
            <Text style={styles.emptyTitle}>내보낼 기록이 없습니다</Text>
            <Text style={styles.stateText}>
              {encounters.length === 0
                ? '복음 전하기 또는 빠른 기록 화면에서 기록을 먼저 저장해주세요.'
                : '선택한 기간에 기록이 없습니다. 다른 기간을 선택하면 내보낼 기록을 찾을 수 있습니다.'}
            </Text>
          </View>
        ) : (
          <>
            <View style={styles.previewCard}>
              <Text style={styles.sectionTitle}>미리보기</Text>
              {previewRows.map((encounter) => (
                <View key={encounter.id} style={styles.previewRow}>
                  <Text style={styles.previewTitle}>
                    {responseLabels[encounter.response_type]} · {encounter.language_name || '언어 없음'}
                  </Text>
                  <Text style={styles.previewMeta}>
                    {formatDate(encounter.encountered_at)} · {encounter.gospel_step_reached ?? 0}/6단계
                  </Text>
                  <Text style={styles.previewNote} numberOfLines={1}>
                    {encounter.notes || '메모 없음'}
                  </Text>
                </View>
              ))}
              {exportEncounters.length > previewRows.length ? (
                <Text style={styles.moreText}>
                  외 {exportEncounters.length - previewRows.length}건이 함께 내보내집니다.
                </Text>
              ) : null}
            </View>

            <View style={styles.csvCard}>
              <Text style={styles.sectionTitle}>CSV 텍스트 일부</Text>
              <Text style={styles.csvText} numberOfLines={8}>
                {csvText}
              </Text>
            </View>

            <Pressable
              disabled={isSharing}
              onPress={handleShareCsv}
              style={[styles.shareButton, isSharing ? styles.disabledButton : null]}
            >
              {isSharing ? (
                <ActivityIndicator color={colors.white} />
              ) : (
                <Text style={styles.shareButtonText}>CSV 데이터 공유하기</Text>
              )}
            </Pressable>
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

function buildCsvText(encounters: ExportEncounter[]) {
  const headers = [
    'id',
    'encountered_at',
    'response_type',
    'response_label',
    'language_code',
    'language_name',
    'gospel_step_reached',
    'location_name',
    'latitude',
    'longitude',
    'notes',
    'created_at',
  ];

  const rows = encounters.map((encounter) => [
    encounter.id,
    encounter.encountered_at,
    encounter.response_type,
    responseLabels[encounter.response_type],
    encounter.language_code ?? '',
    encounter.language_name ?? '',
    String(encounter.gospel_step_reached ?? ''),
    encounter.location_name ?? '',
    String(encounter.latitude ?? ''),
    String(encounter.longitude ?? ''),
    encounter.notes ?? '',
    encounter.created_at,
  ]);

  return [headers, ...rows].map((row) => row.map(toCsvCell).join(',')).join('\n');
}

function toCsvCell(value: string) {
  const escapedValue = value.replace(/"/g, '""');
  return `"${escapedValue}"`;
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
  danger: '#d84848',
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
  summaryText: {
    marginTop: 8,
    color: 'rgba(255,255,255,0.72)',
    fontSize: 13,
    lineHeight: 19,
  },
  periodSection: {
    marginBottom: 14,
  },
  periodTitle: {
    color: colors.ink,
    fontSize: 14,
    fontWeight: '900',
    marginBottom: 10,
  },
  periodFilterRow: {
    gap: 9,
    paddingBottom: 2,
  },
  periodChip: {
    borderRadius: 999,
    paddingHorizontal: 14,
    paddingVertical: 10,
    backgroundColor: colors.white,
    borderWidth: 1,
    borderColor: colors.line,
  },
  periodChipActive: {
    borderColor: colors.gold,
    backgroundColor: '#fff8e6',
  },
  periodChipText: {
    color: colors.muted,
    fontSize: 13,
    fontWeight: '800',
  },
  periodChipTextActive: {
    color: colors.ink,
  },
  noticeCard: {
    borderRadius: 22,
    backgroundColor: 'rgba(216,72,72,0.08)',
    borderWidth: 1,
    borderColor: 'rgba(216,72,72,0.22)',
    padding: 18,
    marginBottom: 14,
  },
  noticeTitle: {
    color: colors.danger,
    fontSize: 16,
    fontWeight: '900',
  },
  noticeText: {
    marginTop: 8,
    color: '#7a4a4a',
    fontSize: 13,
    lineHeight: 20,
  },
  importLinkButton: {
    marginBottom: 14,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: 'rgba(212,168,67,0.35)',
    backgroundColor: '#fff8e6',
    paddingVertical: 12,
    paddingHorizontal: 14,
  },
  importLinkText: {
    color: colors.ink,
    fontSize: 14,
    fontWeight: '800',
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
  previewCard: {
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
  previewRow: {
    paddingVertical: 11,
    borderTopWidth: 1,
    borderTopColor: colors.line,
  },
  previewTitle: {
    color: colors.ink,
    fontSize: 14,
    fontWeight: '900',
  },
  previewMeta: {
    marginTop: 4,
    color: colors.muted,
    fontSize: 12,
    fontWeight: '700',
  },
  previewNote: {
    marginTop: 5,
    color: '#3c4254',
    fontSize: 12,
    lineHeight: 17,
  },
  moreText: {
    marginTop: 12,
    color: colors.muted,
    fontSize: 12,
    lineHeight: 18,
  },
  csvCard: {
    borderRadius: 22,
    backgroundColor: '#fbfaf7',
    borderWidth: 1,
    borderColor: colors.line,
    padding: 18,
    marginBottom: 14,
  },
  csvText: {
    color: '#3c4254',
    fontSize: 12,
    lineHeight: 18,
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
