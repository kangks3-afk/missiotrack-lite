// src/screens/Dashboard.tsx
// INSIGHT(분석) 대시보드 화면입니다.
// 밝은 크림 배경 + 흰색 카드 + 선교 현장에서 보기 쉬운 고대비 색상으로 구성했습니다.
// - 반응/언어/행정지역/추이 차트 (기존)
// - 개척 현황 카드: amphoe·province 도달률, 도별 표, 지도 지역 분석 링크
// - 최근 개척 지역 피드: area_breakthroughs 최신 10건 → 탭 시 지도 해당 군 확대
// - 개척 추이: 누적 군/도 카드 + 최근 6개월 막대 (웹 recharts / 네이티브 chart-kit)
// - 목장 재생산(Full): 요약 카드 · 돌봄 목록 · 계보 트리
// 설치 명령어:
// npx expo install react-native-chart-kit react-native-svg nativewind tailwindcss
// npm install recharts

import { router, useFocusEffect } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Dimensions,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { BarChart, LineChart, PieChart } from 'react-native-chart-kit';

import { BreakthroughTrendSection } from '@/components/BreakthroughTrendSection';
import {
  HouseChurchReproductionSection,
  type HouseChurchSummaryRow,
  type LineageDepthRow,
} from '@/components/HouseChurchReproductionSection';
import { ScreenShell } from '@/components/ScreenShell';
import { hasFeature } from '@/config/features';
import { useLanguage } from '@/contexts/LanguageContext';
import { useMapCountry } from '@/contexts/MapCountryContext';
import {
  type AreaBreakthrough,
  buildMonthlyBreakthroughCounts,
  getBreakthroughDateParts,
} from '@/lib/area-breakthroughs';
import { withResolvedAmpCodes } from '@/lib/geoLookup';
import { confirmDestructiveAction } from '@/lib/confirm-destructive';
import { deleteEncounterRecord } from '@/lib/delete-encounter';
import { filterForMapCountry } from '@/lib/map-country-filter';
import {
  computePlantingProgress,
  getAmphoeInfo,
  listAllAmphoes,
  listAllProvinces,
} from '@/lib/map-admin-polygons';
import { buildEncounterRegionPayload } from '@/lib/reverse-geocode';
import { supabase } from '@/lib/supabase';

type ResponseType = 'accepted' | 'interested' | 'declined' | 'revisit';
type PeriodFilterType = 'all' | 'today' | 'week' | 'month';
type GospelMethod = 'any3' | 'c2c' | 'booklet' | 'unknown';

type Encounter = {
  id: string;
  response_type: ResponseType;
  method: string | null;
  language_code: string | null;
  language_name: string | null;
  gospel_step_reached: number | null;
  encountered_at: string;
  notes: string | null;
  latitude: number | null;
  longitude: number | null;
  location_name: string | null;
  country_code: string | null;
  region_key: string | null;
  region_label: string | null;
  /** 태국 amphoe 코드 (개척 현황 집계용, 없으면 null) */
  amp_code: string | null;
};

/** 개척 현황용 목장 최소 필드 */
type HouseChurchRow = {
  id: string;
  amp_code: string | null;
  created_at: string | null;
  latitude: number | null;
  longitude: number | null;
};

type RegionStatRow = {
  regionKey: string;
  regionLabel: string;
  countryCode: string | null;
  total: number;
  accepted: number;
  interested: number;
  declined: number;
  revisit: number;
};

/** 지역 컬럼이 아직 없을 때도 동작하도록 기본 조회 컬럼을 분리합니다. */
const ENCOUNTER_BASE_COLUMNS =
  'id, response_type, method, language_code, language_name, gospel_step_reached, encountered_at, notes, latitude, longitude, location_name';
const ENCOUNTER_REGION_COLUMNS = `${ENCOUNTER_BASE_COLUMNS}, country_code, region_key, region_label`;
const ENCOUNTER_ADMIN_COLUMNS = `${ENCOUNTER_REGION_COLUMNS}, amp_code`;
const HOUSE_CHURCH_ADMIN_COLUMNS = 'id, amp_code, created_at, latitude, longitude';
const HOUSE_CHURCH_BASE_COLUMNS = 'id, created_at, latitude, longitude';

function isMissingColumnError(error: { message?: string; code?: string } | null) {
  const message = (error?.message ?? '').toLowerCase();
  return (
    message.includes('column') ||
    message.includes('does not exist') ||
    message.includes('schema cache') ||
    error?.code === '42703' ||
    error?.code === 'PGRST204'
  );
}

function normalizeEncounter(row: Record<string, unknown>): Encounter {
  const toCoord = (value: unknown): number | null => {
    if (value == null || value === '') return null;
    const n = Number(value);
    return Number.isFinite(n) ? n : null;
  };

  return {
    id: String(row.id),
    response_type: row.response_type as ResponseType,
    method: (row.method as string | null) ?? null,
    language_code: (row.language_code as string | null) ?? null,
    language_name: (row.language_name as string | null) ?? null,
    gospel_step_reached: (row.gospel_step_reached as number | null) ?? null,
    encountered_at: String(row.encountered_at),
    notes: (row.notes as string | null) ?? null,
    latitude: toCoord(row.latitude),
    longitude: toCoord(row.longitude),
    location_name: (row.location_name as string | null) ?? null,
    country_code: (row.country_code as string | null) ?? null,
    region_key: (row.region_key as string | null) ?? null,
    region_label: (row.region_label as string | null) ?? null,
    amp_code: row.amp_code != null ? String(row.amp_code) : null,
  };
}

function normalizeHouseChurch(row: Record<string, unknown>): HouseChurchRow {
  return {
    id: String(row.id),
    amp_code: row.amp_code != null ? String(row.amp_code) : null,
    created_at: row.created_at != null ? String(row.created_at) : null,
    latitude: (row.latitude as number | null) ?? null,
    longitude: (row.longitude as number | null) ?? null,
  };
}

function toCount(value: unknown): number {
  const n = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(n) ? n : 0;
}

function normalizeSummaryRow(row: Record<string, unknown>): HouseChurchSummaryRow {
  const avgRaw = row.avg_attendance_90d;
  const avg = avgRaw == null || avgRaw === '' ? null : Number(avgRaw);
  return {
    id: String(row.id),
    name: String(row.name ?? ''),
    parentHouseChurchId:
      row.parent_house_church_id != null ? String(row.parent_house_church_id) : null,
    memberCount: toCount(row.member_count),
    childCount: toCount(row.child_count),
    meetings90d: toCount(row.meetings_90d),
    avgAttendance90d: avg != null && Number.isFinite(avg) ? avg : null,
  };
}

function normalizeLineageRow(row: Record<string, unknown>): LineageDepthRow {
  return {
    id: String(row.id),
    name: String(row.name ?? ''),
    parentHouseChurchId:
      row.parent_house_church_id != null ? String(row.parent_house_church_id) : null,
    depth: Math.max(1, toCount(row.depth)),
  };
}

/** locales 템플릿의 {{n}} / {{m}} 자리를 숫자로 치환합니다. */
function fillTemplate(template: string, values: Record<string, string | number>) {
  return Object.entries(values).reduce(
    (text, [key, value]) => text.replaceAll(`{{${key}}}`, String(value)),
    template
  );
}

type ResponseMeta = {
  label: string;
  color: string;
};

const colors = {
  paper: '#f4f1ea',
  white: '#ffffff',
  ink: '#1a1f2e',
  muted: '#8a90a0',
  accepted: '#2f9e6e',
  interested: '#e8b53a',
  declined: '#d84848',
  revisit: '#8a6fc4',
  gold: '#d4a843',
  blue: '#3a7bd5',
  line: 'rgba(26,31,46,0.08)',
  shadow: '#000000',
};

const responseOrder: ResponseType[] = ['accepted', 'interested', 'declined', 'revisit'];

const methodOrder: GospelMethod[] = ['any3', 'c2c', 'booklet', 'unknown'];

const screenWidth = Dimensions.get('window').width;
const chartWidth = Math.max(screenWidth - 54, 280);

const baseChartConfig = {
  backgroundGradientFrom: colors.white,
  backgroundGradientTo: colors.white,
  decimalPlaces: 0,
  color: (opacity = 1) => `rgba(26, 31, 46, ${opacity})`,
  labelColor: (opacity = 1) => `rgba(138, 144, 160, ${opacity})`,
  propsForBackgroundLines: {
    stroke: colors.line,
  },
  propsForLabels: {
    fontSize: 11,
    fontWeight: '700',
  },
};

/** 지역명 표시: 영문(태국어) 예) Singhanakhon(สิงหนคร) */
function formatAmphoePlace(ampTh: string | null, ampEn: string | null, ampCode: string) {
  const th = ampTh?.trim() || '';
  const en = ampEn?.trim() || '';
  if (en && th) {
    return `${en}(${th})`;
  }
  return en || th || ampCode;
}

export default function Dashboard() {
  const { t } = useLanguage();
  const { mapCountry } = useMapCountry();
  const [encounters, setEncounters] = useState<Encounter[]>([]);
  const [houseChurches, setHouseChurches] = useState<HouseChurchRow[]>([]);
  const [reproductionSummary, setReproductionSummary] = useState<HouseChurchSummaryRow[]>([]);
  const [reproductionLineage, setReproductionLineage] = useState<LineageDepthRow[]>([]);
  const [reproductionReady, setReproductionReady] = useState(false);
  /** area_breakthroughs 전체 (추이·누적 카드용) */
  const [allBreakthroughs, setAllBreakthroughs] = useState<AreaBreakthrough[]>([]);
  const [periodFilter, setPeriodFilter] = useState<PeriodFilterType>('all');
  const [isLoading, setIsLoading] = useState(true);
  const [isBackfilling, setIsBackfilling] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  /** 피드에는 최신 10건만 */
  const recentBreakthroughs = useMemo(
    () => filterForMapCountry(allBreakthroughs, mapCountry).slice(0, 10),
    [allBreakthroughs, mapCountry]
  );

  const responseMeta = useMemo<Record<ResponseType, ResponseMeta>>(
    () => ({
      accepted: { label: t('response.accepted'), color: colors.accepted },
      interested: { label: t('response.interested'), color: colors.interested },
      declined: { label: t('response.declined'), color: colors.declined },
      revisit: { label: t('response.revisit'), color: colors.revisit },
    }),
    [t]
  );

  const methodMeta = useMemo<Record<GospelMethod, ResponseMeta>>(
    () => ({
      any3: { label: 'Any3', color: colors.gold },
      c2c: { label: 'C2C', color: colors.blue },
      booklet: { label: t('gospel.gospel_booklet'), color: colors.accepted },
      unknown: { label: t('dashboard.unspecified'), color: colors.muted },
    }),
    [t]
  );

  const periodFilters = useMemo<{ value: PeriodFilterType; label: string }[]>(
    () => [
      { value: 'all', label: t('period.all') },
      { value: 'today', label: t('period.today') },
      { value: 'week', label: t('period.week') },
      { value: 'month', label: t('period.month') },
    ],
    [t]
  );

  const loadDashboardData = useCallback(async () => {
    setIsLoading(true);

    try {
      // 1) 전도 기록: amp_code → region → base 순으로 폴백
      let data: Record<string, unknown>[] | null = null;
      let error: { message?: string; code?: string } | null = null;

      const withAdmin = await supabase
        .from('encounters')
        .select(ENCOUNTER_ADMIN_COLUMNS)
        .order('encountered_at', { ascending: false });

      data = (withAdmin.data as Record<string, unknown>[] | null) ?? null;
      error = withAdmin.error;

      if (error && isMissingColumnError(error)) {
        const withRegion = await supabase
          .from('encounters')
          .select(ENCOUNTER_REGION_COLUMNS)
          .order('encountered_at', { ascending: false });
        data = (withRegion.data as Record<string, unknown>[] | null) ?? null;
        error = withRegion.error;
      }

      // SQL 미실행으로 컬럼이 없으면 기존 컬럼만으로 재시도 (차트·최근 기록이 비지 않게)
      if (error && isMissingColumnError(error)) {
        const fallback = await supabase
          .from('encounters')
          .select(ENCOUNTER_BASE_COLUMNS)
          .order('encountered_at', { ascending: false });
        data = (fallback.data as Record<string, unknown>[] | null) ?? null;
        error = fallback.error;
      }

      if (error) {
        throw error;
      }

      // amp_code 없는 기존 GPS 기록은 좌표로 보정 (개척 현황·지역 통계)
      setEncounters(withResolvedAmpCodes((data ?? []).map((row) => normalizeEncounter(row))));

      // 2) 목장: amp_code 포함 조회 → 없으면 created_at만 (활성만)
      let houseData: Record<string, unknown>[] | null = null;
      const houseWithAdmin = await supabase
        .from('house_churches')
        .select(HOUSE_CHURCH_ADMIN_COLUMNS)
        .eq('is_active', true);

      if (houseWithAdmin.error && isMissingColumnError(houseWithAdmin.error)) {
        const houseFallback = await supabase
          .from('house_churches')
          .select(HOUSE_CHURCH_BASE_COLUMNS)
          .eq('is_active', true);
        if (houseFallback.error) {
          // is_active 컬럼이 없을 수도 있어 필터 없이 재시도
          const bare = await supabase.from('house_churches').select(HOUSE_CHURCH_BASE_COLUMNS);
          if (bare.error) {
            throw bare.error;
          }
          houseData = (bare.data as Record<string, unknown>[] | null) ?? null;
        } else {
          houseData = (houseFallback.data as Record<string, unknown>[] | null) ?? null;
        }
      } else if (houseWithAdmin.error) {
        throw houseWithAdmin.error;
      } else {
        houseData = (houseWithAdmin.data as Record<string, unknown>[] | null) ?? null;
      }

      setHouseChurches(withResolvedAmpCodes((houseData ?? []).map((row) => normalizeHouseChurch(row))));

      // 4) 목장 재생산 뷰 (Full 전용). 뷰가 없으면 이 섹션만 비우고 대시보드는 유지합니다.
      if (hasFeature('houseChurchReproduction')) {
        const [summaryQuery, lineageQuery] = await Promise.all([
          supabase
            .from('v_house_church_summary')
            .select(
              'id, name, parent_house_church_id, member_count, child_count, meetings_90d, avg_attendance_90d'
            ),
          supabase
            .from('v_lineage_depth')
            .select('id, name, parent_house_church_id, depth'),
        ]);

        if (summaryQuery.error) {
          console.warn('[dashboard] v_house_church_summary', summaryQuery.error.message);
          setReproductionSummary([]);
        } else {
          setReproductionSummary(
            ((summaryQuery.data ?? []) as Record<string, unknown>[]).map(normalizeSummaryRow)
          );
        }

        if (lineageQuery.error) {
          console.warn('[dashboard] v_lineage_depth', lineageQuery.error.message);
          setReproductionLineage([]);
        } else {
          setReproductionLineage(
            ((lineageQuery.data ?? []) as Record<string, unknown>[]).map(normalizeLineageRow)
          );
        }

        setReproductionReady(!summaryQuery.error || !lineageQuery.error);
      } else {
        setReproductionSummary([]);
        setReproductionLineage([]);
        setReproductionReady(false);
      }

      // 5) 개척 추이·피드: breakthrough_at 최신순 전체 (실패해도 대시보드는 유지)
      const breakthroughQuery = await supabase
        .from('area_breakthroughs')
        .select('amp_code, amp_th, amp_en, breakthrough_at')
        .order('breakthrough_at', { ascending: false });

      if (breakthroughQuery.error) {
        console.warn('[dashboard] area_breakthroughs', breakthroughQuery.error.message);
        setAllBreakthroughs([]);
      } else {
        const rows = ((breakthroughQuery.data ?? []) as Record<string, unknown>[])
          .map((row) => ({
            amp_code: String(row.amp_code ?? ''),
            amp_th: (row.amp_th as string | null) ?? null,
            amp_en: (row.amp_en as string | null) ?? null,
            breakthrough_at: String(row.breakthrough_at ?? ''),
          }))
          .filter((row) => row.amp_code && row.breakthrough_at);
        setAllBreakthroughs(rows);
      }
    } catch (error) {
      const message =
        error instanceof Error
          ? error.message
          : typeof error === 'object' && error && 'message' in error
            ? String((error as { message: unknown }).message)
            : '분석 데이터를 불러오지 못했습니다.';
      if (Platform.OS === 'web' && typeof window !== 'undefined') {
        window.alert(`INSIGHT 오류\n\n${message}`);
      } else {
        Alert.alert('INSIGHT 오류', message);
      }
    } finally {
      setIsLoading(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      // 분석 탭으로 돌아올 때마다 최신 전도 기록을 다시 불러옵니다.
      const timer = setTimeout(() => {
        loadDashboardData();
      }, 0);

      return () => {
        clearTimeout(timer);
      };
    }, [loadDashboardData])
  );

  /** GPS는 있지만 region_key가 없는 기존 기록을 일괄 채웁니다. */
  async function handleBackfillRegions() {
    const targets = encounters.filter(
      (item) =>
        item.latitude != null &&
        item.longitude != null &&
        (!item.region_key || item.region_key === 'UNKNOWN')
    );

    if (targets.length === 0) {
      Alert.alert('안내', '채울 지역 데이터가 없습니다. (GPS가 있는 미지정 기록만 대상입니다.)');
      return;
    }

    setIsBackfilling(true);

    try {
      let updated = 0;
      // API 쿼터 보호: 한 번에 최대 40건
      for (const item of targets.slice(0, 40)) {
        const region = await buildEncounterRegionPayload(item.latitude, item.longitude);
        const { error } = await supabase
          .from('encounters')
          .update({
            country_code: region.country_code,
            admin_level_1: region.admin_level_1,
            admin_level_2: region.admin_level_2,
            locality: region.locality,
            region_key: region.region_key,
            region_label: region.region_label,
          })
          .eq('id', item.id);

        if (error) {
          throw error;
        }
        updated += 1;
      }

      await loadDashboardData();
      Alert.alert('지역 채우기 완료', `${updated}건의 지역 정보를 업데이트했습니다.`);
    } catch (error) {
      const message =
        error instanceof Error
          ? error.message
          : typeof error === 'object' && error && 'message' in error
            ? String((error as { message: unknown }).message)
            : '지역 채우기에 실패했습니다.';
      Alert.alert(
        '지역 채우기 오류',
        `${message}\n\nSupabase에서 20260721_encounter_regions.sql 실행 여부와 Geocoding API 키를 확인하세요.`
      );
    } finally {
      setIsBackfilling(false);
    }
  }

  const filteredEncounters = useMemo(() => {
    return filterForMapCountry(encounters, mapCountry).filter((item) =>
      isWithinPeriod(item.encountered_at, periodFilter)
    );
  }, [encounters, mapCountry, periodFilter]);
  const countryEncounterCount = useMemo(
    () => filterForMapCountry(encounters, mapCountry).length,
    [encounters, mapCountry]
  );

  const countryBreakthroughs = useMemo(
    () => filterForMapCountry(allBreakthroughs, mapCountry),
    [allBreakthroughs, mapCountry]
  );

  const stats = useMemo(() => {
    const total = filteredEncounters.length;
    const byResponse = responseOrder.reduce(
      (acc, response) => {
        acc[response] = filteredEncounters.filter((item) => item.response_type === response).length;
        return acc;
      },
      {} as Record<ResponseType, number>
    );

    const byMethod = methodOrder.reduce(
      (acc, method) => {
        acc[method] = filteredEncounters.filter((item) => normalizeMethod(item.method) === method).length;
        return acc;
      },
      {} as Record<GospelMethod, number>
    );

    return { total, byResponse, byMethod };
  }, [filteredEncounters]);

  const pieData = useMemo(() => {
    return responseOrder
      .map((response) => ({
        name: responseMeta[response].label,
        population: stats.byResponse[response],
        color: responseMeta[response].color,
        legendFontColor: '#6b7180',
        legendFontSize: 12,
      }))
      .filter((item) => item.population > 0);
  }, [stats.byResponse]);

  const languageRows = useMemo(() => {
    const counts = new Map<string, { label: string; count: number }>();

    filteredEncounters.forEach((item) => {
      const label = item.language_name || item.language_code || t('dashboard.unspecified');
      const current = counts.get(label);
      counts.set(label, {
        label,
        count: (current?.count ?? 0) + 1,
      });
    });

    return Array.from(counts.values())
      .sort((a, b) => b.count - a.count)
      .slice(0, 6);
  }, [filteredEncounters, t]);

  /** 행정지역별 전도 집계 (목장별과 유사한 카드 목록) */
  const regionRows = useMemo(() => {
    const map = new Map<string, RegionStatRow>();

    filteredEncounters.forEach((item) => {
      const regionKey = item.region_key?.trim() || 'UNKNOWN';
      const regionLabel = item.region_label?.trim() || (regionKey === 'UNKNOWN' ? '위치 미상' : regionKey);
      const current = map.get(regionKey) ?? {
        regionKey,
        regionLabel,
        countryCode: item.country_code,
        total: 0,
        accepted: 0,
        interested: 0,
        declined: 0,
        revisit: 0,
      };

      current.total += 1;
      current[item.response_type] += 1;
      if (!current.countryCode && item.country_code) {
        current.countryCode = item.country_code;
      }
      map.set(regionKey, current);
    });

    return Array.from(map.values()).sort((a, b) => b.total - a.total);
  }, [filteredEncounters]);

  const regionChartData = useMemo(() => {
    const top = regionRows.slice(0, 6);
    if (top.length === 0) {
      return { labels: ['없음'], datasets: [{ data: [0] }] };
    }
    return {
      labels: top.map((row) => shortenLabel(row.regionLabel)),
      datasets: [{ data: top.map((row) => row.total) }],
    };
  }, [regionRows]);

  const needsRegionBackfill = useMemo(() => {
    return encounters.some(
      (item) =>
        item.latitude != null &&
        item.longitude != null &&
        (!item.region_key || item.region_key === 'UNKNOWN')
    );
  }, [encounters]);

  const languageChartData = useMemo(() => {
    return {
      labels: languageRows.map((row) => shortenLabel(row.label)),
      datasets: [{ data: languageRows.map((row) => row.count) }],
    };
  }, [languageRows]);

  const sevenDayRows = useMemo(() => {
    const today = new Date();

    return Array.from({ length: 7 }).map((_, index) => {
      const date = new Date(today);
      date.setDate(today.getDate() - (6 - index));

      const key = toDateKey(date);
      const count = filteredEncounters.filter((item) => toDateKey(new Date(item.encountered_at)) === key).length;

      return {
        label: `${date.getMonth() + 1}/${date.getDate()}`,
        count,
      };
    });
  }, [filteredEncounters]);

  const lineChartData = useMemo(() => {
    return {
      labels: sevenDayRows.map((row) => row.label),
      datasets: [{ data: sevenDayRows.map((row) => row.count) }],
    };
  }, [sevenDayRows]);

  /** GeoJSON 대상 군/도 기준 개척 현황 (기간 필터와 무관 — 전체 누적) */
  const plantingProgress = useMemo(
    () => computePlantingProgress(houseChurches, encounters, mapCountry),
    [encounters, houseChurches, mapCountry]
  );

  /**
   * area_breakthroughs 기준 누적·월별 추이
   * - 개척된 군: 행 수 / thailand_districts.json 전체 군
   * - 개척된 도: amp_code → GeoJSON pro_code distinct / 전체 도
   */
  const breakthroughTrend = useMemo(() => {
    const totalAmphoes = listAllAmphoes(mapCountry).length;
    const totalProvinces = listAllProvinces(mapCountry).length;
    const reachedAmphoes = countryBreakthroughs.length;
    const provinceCodes = new Set<string>();
    for (const row of countryBreakthroughs) {
      const info = getAmphoeInfo(row.amp_code);
      if (info?.pro_code) {
        provinceCodes.add(info.pro_code);
      }
    }
    return {
      reachedAmphoes,
      totalAmphoes,
      reachedProvinces: provinceCodes.size,
      totalProvinces,
      monthly: buildMonthlyBreakthroughCounts(countryBreakthroughs, 6),
    };
  }, [countryBreakthroughs, mapCountry]);

  /** 지도 탭의 amphoe Polygon(지역 분석) 뷰로 이동 */
  function openMapAdminView() {
    router.push({ pathname: '/map', params: { focus: 'admin' } });
  }

  /** 피드 항목 탭 → 지도에서 해당 군 확대 */
  function openMapAmphoe(ampCode: string) {
    router.push({
      pathname: '/map',
      params: { focus: 'admin', amp: ampCode },
    });
  }

  function openEncounterOnMap(item: Encounter) {
    if (item.latitude != null && item.longitude != null) {
      router.push({ pathname: '/map', params: { encounter: item.id } });
      return;
    }
    router.push(`/encounter/${item.id}`);
  }

  function confirmDeleteEncounter(item: Encounter) {
    confirmDestructiveAction({
      title: t('encounter.delete_confirm_title'),
      message: t('encounter.delete_confirm_body'),
      confirmLabel: t('encounter.delete'),
      cancelLabel: t('common.cancel'),
      onConfirm: () => {
        void (async () => {
          setDeletingId(item.id);
          try {
            await deleteEncounterRecord(item.id);
            await loadDashboardData();
          } catch (error) {
            const message =
              error instanceof Error ? error.message : t('encounter.delete_error');
            Alert.alert(t('encounter.delete'), message);
          } finally {
            setDeletingId(null);
          }
        })();
      },
    });
  }

  const dashboardHeader = (
    <View style={styles.header}>
      <Text style={styles.eyebrow}>INSIGHT</Text>
      <Text style={styles.title}>{t('dashboard.analysis_title')}</Text>
      <Text style={styles.description}>{t('dashboard.description')}</Text>
    </View>
  );

  if (isLoading) {
    return (
      <ScreenShell header={dashboardHeader} scrollable={false} contentPadding={18}>
        <View style={styles.loadingContainer}>
          <ActivityIndicator color={colors.gold} size="large" />
          <Text style={styles.loadingText}>{t('dashboard.loading')}</Text>
        </View>
      </ScreenShell>
    );
  }

  return (
    <ScreenShell header={dashboardHeader} contentPadding={18}>
      <View style={styles.bodyPad}>
        <View style={styles.periodSection}>
          <Text style={styles.periodTitle}>{t('dashboard.period_title')}</Text>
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

        {/* 개척 현황: 기존 차트 위에 추가. 탭하면 지도 지역 분석으로 이동 */}
        <Pressable onPress={openMapAdminView} style={styles.plantingCard}>
          <View style={styles.plantingHeaderRow}>
            <Text style={styles.plantingTitle}>{t('dashboard.planting_title')}</Text>
            <Text style={styles.plantingLink}>{t('dashboard.planting_open_map')} →</Text>
          </View>

          <Text style={styles.plantingHighlight}>
            {fillTemplate(t('dashboard.amphoe_reached'), {
              n: plantingProgress.reachedAmphoes,
              m: plantingProgress.totalAmphoes,
            })}
          </Text>
          <Text style={styles.plantingSubHighlight}>
            {fillTemplate(t('dashboard.province_reached'), {
              n: plantingProgress.reachedProvinces,
              m: plantingProgress.totalProvinces,
            })}
          </Text>

          <View style={styles.plantingStatRow}>
            <View style={styles.plantingStatBox}>
              <Text style={styles.plantingStatValue}>
                {plantingProgress.newHouseChurchesThisMonth}
              </Text>
              <Text style={styles.plantingStatLabel}>{t('dashboard.planting_new_month')}</Text>
            </View>
            <View style={styles.plantingStatBox}>
              <Text style={styles.plantingStatValue}>{plantingProgress.totalHouseChurches}</Text>
              <Text style={styles.plantingStatLabel}>{t('dashboard.planting_total_houses')}</Text>
            </View>
            <View style={styles.plantingStatBox}>
              <Text style={styles.plantingStatValue}>{plantingProgress.totalEncounters}</Text>
              <Text style={styles.plantingStatLabel}>
                {t('dashboard.planting_total_encounters')}
              </Text>
            </View>
          </View>

          <Text style={styles.plantingTableTitle}>{t('dashboard.planting_province_table')}</Text>
          <View style={styles.plantingTableHeader}>
            <Text style={[styles.plantingTh, styles.plantingColProvince]}>
              {t('dashboard.planting_col_province')}
            </Text>
            <Text style={[styles.plantingTh, styles.plantingColAmphoes]}>
              {t('dashboard.planting_col_amphoes')}
            </Text>
            <Text style={[styles.plantingTh, styles.plantingColHouses]}>
              {t('dashboard.planting_col_houses')}
            </Text>
            <Text style={[styles.plantingTh, styles.plantingColEncounters]}>
              {t('dashboard.planting_col_encounters')}
            </Text>
          </View>
          {plantingProgress.provinceRows.map((row) => (
            <View key={row.pro_code} style={styles.plantingTableRow}>
              <Text style={[styles.plantingTd, styles.plantingColProvince]} numberOfLines={2}>
                {row.pro_th || row.pro_en}
                {row.pro_en ? ` (${row.pro_en})` : ''}
              </Text>
              <Text style={[styles.plantingTd, styles.plantingColAmphoes]}>
                {row.reachedAmphoes}/{row.totalAmphoes}
              </Text>
              <Text style={[styles.plantingTd, styles.plantingColHouses]}>{row.houseCount}</Text>
              <Text style={[styles.plantingTd, styles.plantingColEncounters]}>
                {row.encounterCount}
              </Text>
            </View>
          ))}
        </Pressable>

        {/* 개척 추이: 누적 카드(군/도) + 최근 6개월 막대 그래프 */}
        <BreakthroughTrendSection
          title={t('dashboard.breakthrough_trend_title')}
          amphoeLabel={t('dashboard.breakthrough_amphoes_label')}
          provinceLabel={t('dashboard.breakthrough_provinces_label')}
          reachedAmphoes={breakthroughTrend.reachedAmphoes}
          totalAmphoes={breakthroughTrend.totalAmphoes}
          reachedProvinces={breakthroughTrend.reachedProvinces}
          totalProvinces={breakthroughTrend.totalProvinces}
          monthly={breakthroughTrend.monthly}
          chartSeriesName={t('dashboard.breakthrough_monthly_chart')}
        />

        {hasFeature('houseChurchReproduction') && reproductionReady ? (
          <HouseChurchReproductionSection
            title={t('dashboard.repro_title')}
            totalLabel={t('dashboard.repro_total')}
            branchedLabel={t('dashboard.repro_branched')}
            maxDepthLabel={t('dashboard.repro_max_depth')}
            careTitle={t('dashboard.repro_care_title')}
            careEmpty={t('dashboard.repro_care_empty')}
            careBadge={t('dashboard.repro_care_badge')}
            membersLabel={t('dashboard.repro_members')}
            avgAttendanceLabel={t('dashboard.repro_avg_attendance')}
            childrenLabel={t('dashboard.repro_children')}
            meetingsLabel={t('dashboard.repro_meetings')}
            lineageTitle={t('dashboard.repro_lineage_title')}
            lineageEmpty={t('dashboard.repro_lineage_empty')}
            summary={reproductionSummary}
            lineage={reproductionLineage}
          />
        ) : null}

        {/* 최근 개척 지역 피드 (area_breakthroughs 최신 10) */}
        <View style={styles.breakthroughFeedCard}>
          <Text style={styles.breakthroughFeedTitle}>{t('dashboard.breakthrough_feed_title')}</Text>
          {recentBreakthroughs.length === 0 ? (
            <Text style={styles.breakthroughFeedEmpty}>
              {t('dashboard.breakthrough_feed_empty')}
            </Text>
          ) : (
            recentBreakthroughs.map((row, index) => {
              const parts = getBreakthroughDateParts(row.breakthrough_at);
              const place = formatAmphoePlace(row.amp_th, row.amp_en, row.amp_code);
              // 소속 도는 GeoJSON 메타(pro_th / pro_en)에서 조회
              const amphoeMeta = getAmphoeInfo(row.amp_code);
              const provinceLabel = amphoeMeta
                ? [amphoeMeta.pro_th, amphoeMeta.pro_en].filter(Boolean).join(' / ')
                : '';
              const line = parts
                ? fillTemplate(t('dashboard.breakthrough_feed_item'), {
                    place,
                    year: parts.year,
                    month: parts.month,
                    day: parts.day,
                  })
                : `📍 ${place}`;

              return (
                <Pressable
                  key={`${row.amp_code}-${row.breakthrough_at}`}
                  onPress={() => openMapAmphoe(row.amp_code)}
                  style={[
                    styles.breakthroughFeedRow,
                    index === 0 ? styles.breakthroughFeedRowFirst : null,
                  ]}
                >
                  <Text style={styles.breakthroughFeedLine}>{line}</Text>
                  {provinceLabel ? (
                    <Text style={styles.breakthroughFeedProvince}>{provinceLabel}</Text>
                  ) : null}
                </Pressable>
              );
            })
          )}
        </View>

        {stats.total === 0 ? (
          <EmptyState
            onRefresh={loadDashboardData}
            title={
              countryEncounterCount === 0
                ? t('dashboard.empty_title')
                : t('dashboard.empty_period_title')
            }
            message={
              countryEncounterCount === 0
                ? t('dashboard.empty_help')
                : t('dashboard.empty_period_help')
            }
            reloadLabel={t('dashboard.reload')}
          />
        ) : (
          <>
            <View style={styles.summaryGrid}>
              {/* 총 전도 건수 → 전도 기록 목록 */}
              <SummaryCard
                label={t('dashboard.total')}
                value={stats.total}
                color="#1a1f2e"
                onPress={() => router.push('/encounters')}
              />
              <SummaryCard
                label={t('dashboard.accepted_count')}
                value={stats.byResponse.accepted}
                color={responseMeta.accepted.color}
              />
              <SummaryCard
                label={t('dashboard.interested_count')}
                value={stats.byResponse.interested}
                color={responseMeta.interested.color}
              />
              <SummaryCard
                label={t('dashboard.declined_count')}
                value={stats.byResponse.declined}
                color={responseMeta.declined.color}
              />
            </View>

            <Panel title={t('dashboard.panel_response')}>
              <PieChart
                accessor="population"
                absolute
                backgroundColor="transparent"
                chartConfig={baseChartConfig}
                data={pieData}
                hasLegend
                height={210}
                paddingLeft="8"
                width={chartWidth}
              />
              <View style={styles.legendList}>
                {responseOrder.map((response) => (
                  <LegendRow
                    key={response}
                    color={responseMeta[response].color}
                    label={responseMeta[response].label}
                    value={`${stats.byResponse[response]}${t('dashboard.count_unit')} · ${getPercent(stats.byResponse[response], stats.total)}%`}
                  />
                ))}
              </View>
            </Panel>

            <Panel title={t('dashboard.panel_region')}>
              <Text style={styles.methodHelpText}>{t('dashboard.region_help')}</Text>

              {needsRegionBackfill ? (
                <Pressable
                  disabled={isBackfilling}
                  onPress={handleBackfillRegions}
                  style={[styles.backfillButton, isBackfilling ? styles.backfillButtonDisabled : null]}
                >
                  {isBackfilling ? (
                    <ActivityIndicator color={colors.ink} />
                  ) : (
                    <Text style={styles.backfillButtonText}>{t('dashboard.backfill_regions')}</Text>
                  )}
                </Pressable>
              ) : null}

              {regionRows.length === 0 ? (
                <Text style={styles.methodHelpText}>{t('dashboard.no_region_data')}</Text>
              ) : (
                <>
                  <BarChart
                    chartConfig={{
                      ...baseChartConfig,
                      color: (opacity = 1) => `rgba(47, 158, 110, ${opacity})`,
                      fillShadowGradient: colors.accepted,
                      fillShadowGradientOpacity: 1,
                    }}
                    data={regionChartData}
                    fromZero
                    height={230}
                    showBarTops={false}
                    showValuesOnTopOfBars
                    style={{ borderRadius: 16, marginBottom: 12 }}
                    width={chartWidth}
                    yAxisLabel=""
                    yAxisSuffix={t('dashboard.count_unit')}
                  />

                  <View style={styles.regionList}>
                    {regionRows.slice(0, 10).map((row) => {
                      const acceptRate = getPercent(row.accepted, row.total);
                      return (
                        <View key={row.regionKey} style={styles.regionCard}>
                          <View style={styles.regionCardTop}>
                            <Text style={styles.regionName}>{row.regionLabel}</Text>
                            {row.countryCode ? (
                              <Text style={styles.regionCountry}>{row.countryCode}</Text>
                            ) : null}
                          </View>
                          <Text style={styles.regionMeta}>
                            {row.total}
                            {t('dashboard.count_unit')} · {responseMeta.accepted.label} {row.accepted} ·{' '}
                            {responseMeta.interested.label} {row.interested} ·{' '}
                            {responseMeta.declined.label} {row.declined}
                          </Text>
                          <View style={styles.regionTrack}>
                            <View
                              style={[
                                styles.regionFill,
                                { width: `${Math.max(acceptRate, row.accepted > 0 ? 6 : 0)}%` },
                              ]}
                            />
                          </View>
                          <Text style={styles.regionAcceptRate}>
                            {t('dashboard.accept_rate')} {acceptRate}%
                          </Text>
                        </View>
                      );
                    })}
                  </View>
                </>
              )}
            </Panel>

            <Panel title={t('dashboard.panel_language')}>
              <BarChart
                chartConfig={{
                  ...baseChartConfig,
                  color: (opacity = 1) => `rgba(212, 168, 67, ${opacity})`,
                  fillShadowGradient: colors.gold,
                  fillShadowGradientOpacity: 1,
                }}
                data={languageChartData}
                fromZero
                height={230}
                showBarTops={false}
                showValuesOnTopOfBars
                style={{ borderRadius: 16 }}
                width={chartWidth}
                yAxisLabel=""
                yAxisSuffix={t('dashboard.count_unit')}
              />
            </Panel>

            <Panel title={t('dashboard.panel_method')}>
              <Text style={styles.methodHelpText}>{t('dashboard.method_help')}</Text>
              <View style={styles.methodList}>
                {methodOrder.map((method) => (
                  <MethodStatRow
                    key={method}
                    color={methodMeta[method].color}
                    count={stats.byMethod[method]}
                    countUnit={t('dashboard.count_unit')}
                    label={methodMeta[method].label}
                    percent={getPercent(stats.byMethod[method], stats.total)}
                  />
                ))}
              </View>
            </Panel>

            <Panel title={t('dashboard.panel_trend')}>
              <LineChart
                bezier
                chartConfig={{
                  ...baseChartConfig,
                  color: (opacity = 1) => `rgba(58, 123, 213, ${opacity})`,
                  propsForDots: {
                    r: '5',
                    strokeWidth: '2',
                    stroke: colors.white,
                  },
                }}
                data={lineChartData}
                fromZero
                height={220}
                // 웹에서는 SVG circle에 onPressIn이 전달되어 React DOM 경고가 납니다.
                withDots={Platform.OS !== 'web'}
                style={{ borderRadius: 16 }}
                width={chartWidth}
                yAxisInterval={1}
              />
            </Panel>

            {/* 차트 아래: 이전(최근) 전도 기록 목록 */}
            <Panel title={t('dashboard.panel_recent')}>
              <Text style={styles.methodHelpText}>{t('dashboard.recent_help')}</Text>
              {filteredEncounters.length === 0 ? (
                <Text style={styles.methodHelpText}>{t('dashboard.no_period_records')}</Text>
              ) : (
                <View style={styles.recentList}>
                  {filteredEncounters.slice(0, 20).map((item) => (
                    <View key={item.id} style={styles.recentRow}>
                      <Pressable
                        onPress={() => openEncounterOnMap(item)}
                        style={({ pressed }) => [
                          styles.recentMain,
                          pressed ? styles.recentRowPressed : null,
                        ]}
                      >
                        <View
                          style={[
                            styles.recentDot,
                            { backgroundColor: responseMeta[item.response_type].color },
                          ]}
                        />
                        <View style={styles.recentBody}>
                          <View style={styles.recentTop}>
                            <Text style={styles.recentTitle}>
                              {responseMeta[item.response_type].label}
                            </Text>
                            <Text style={styles.recentDate}>{formatEncounterDate(item.encountered_at)}</Text>
                          </View>
                          <Text style={styles.recentMeta}>
                            {item.language_name || item.language_code || t('dashboard.language_unknown')}
                            {' · '}
                            {item.gospel_step_reached ?? 0}
                            {t('map.step_of_six')}
                            {item.location_name?.trim()
                              ? ` · ${item.location_name.trim()}`
                              : item.latitude != null && item.longitude != null
                                ? ` · ${t('map.gps_location')}`
                                : item.region_label && item.region_label !== '위치 미상'
                                  ? ` · ${item.region_label}`
                                  : ''}
                          </Text>
                          {item.notes ? (
                            <Text style={styles.recentNotes} numberOfLines={2}>
                              {item.notes}
                            </Text>
                          ) : null}
                        </View>
                      </Pressable>
                      <Pressable
                        disabled={deletingId === item.id}
                        onPress={() => confirmDeleteEncounter(item)}
                        style={styles.recentDelete}
                      >
                        {deletingId === item.id ? (
                          <ActivityIndicator color="#d84848" size="small" />
                        ) : (
                          <Text style={styles.recentDeleteText}>{t('encounter.delete')}</Text>
                        )}
                      </Pressable>
                    </View>
                  ))}
                </View>
              )}
            </Panel>

            <Pressable
              style={styles.refreshButton}
              onPress={loadDashboardData}
            >
              <Text style={styles.refreshText}>{t('dashboard.refresh')}</Text>
            </Pressable>
          </>
        )}
      </View>
    </ScreenShell>
  );
}

function SummaryCard({
  label,
  value,
  color,
  onPress,
}: {
  label: string;
  value: number;
  color: string;
  onPress?: () => void;
}) {
  const body = (
    <>
      <Text style={[styles.summaryNumber, { color }]}>{value}</Text>
      <Text style={styles.summaryLabel}>{label}</Text>
    </>
  );

  if (onPress) {
    return (
      <Pressable onPress={onPress} style={styles.summaryCard}>
        {body}
      </Pressable>
    );
  }

  return <View style={styles.summaryCard}>{body}</View>;
}

function Panel({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <View style={styles.panel}>
      <View style={styles.panelTitleRow}>
        <View style={styles.panelTitleLine} />
        <Text style={styles.panelTitle}>{title}</Text>
      </View>
      {children}
    </View>
  );
}

function LegendRow({ color, label, value }: { color: string; label: string; value: string }) {
  return (
    <View style={styles.legendRow}>
      <View style={[styles.legendDot, { backgroundColor: color }]} />
      <Text style={styles.legendLabel}>{label}</Text>
      <Text style={styles.legendValue}>{value}</Text>
    </View>
  );
}

function MethodStatRow({
  color,
  count,
  countUnit,
  label,
  percent,
}: {
  color: string;
  count: number;
  countUnit: string;
  label: string;
  percent: number;
}) {
  return (
    <View style={styles.methodRow}>
      <View style={[styles.methodIcon, { backgroundColor: color }]} />
      <View style={styles.methodTextBox}>
        <View style={styles.methodTopRow}>
          <Text style={styles.methodLabel}>{label}</Text>
          <Text style={styles.methodValue}>
            {count}
            {countUnit}
          </Text>
        </View>
        <View style={styles.methodTrack}>
          <View style={[styles.methodFill, { width: `${Math.max(percent, count > 0 ? 6 : 0)}%`, backgroundColor: color }]} />
        </View>
        <Text style={styles.methodPercent}>{percent}%</Text>
      </View>
    </View>
  );
}

function EmptyState({
  onRefresh,
  title,
  message,
  reloadLabel,
}: {
  onRefresh: () => void;
  title: string;
  message: string;
  reloadLabel: string;
}) {
  return (
    <View style={styles.emptyCard}>
      <Text style={styles.emptyTitle}>{title}</Text>
      <Text style={styles.emptyText}>{message}</Text>
      <Pressable style={styles.emptyButton} onPress={onRefresh}>
        <Text style={styles.emptyButtonText}>{reloadLabel}</Text>
      </Pressable>
    </View>
  );
}

function getPercent(count: number, total: number) {
  if (total === 0) {
    return 0;
  }

  return Math.round((count / total) * 100);
}

function toDateKey(date: Date) {
  return date.toISOString().slice(0, 10);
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

function normalizeMethod(value: string | null): GospelMethod {
  if (value === 'any3' || value === 'c2c' || value === 'booklet') {
    return value;
  }

  return 'unknown';
}

function shortenLabel(label: string) {
  return label.length > 5 ? `${label.slice(0, 5)}...` : label;
}

function formatEncounterDate(value: string) {
  return new Intl.DateTimeFormat('ko-KR', {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(value));
}

const styles = StyleSheet.create({
  /** ScreenShell contentPadding이 좌우를 담당. 탭바 여유만 추가합니다. */
  bodyPad: {
    paddingBottom: 100,
  },
  header: {
    paddingHorizontal: 18,
    paddingTop: 20,
    paddingBottom: 4,
    marginBottom: 14,
  },
  eyebrow: {
    color: colors.gold,
    fontSize: 12,
    fontWeight: '900',
    letterSpacing: 2,
    marginBottom: 7,
  },
  title: {
    color: colors.ink,
    fontSize: 30,
    fontWeight: '900',
    letterSpacing: -1,
  },
  description: {
    marginTop: 8,
    color: colors.muted,
    fontSize: 14,
    lineHeight: 22,
  },
  periodSection: {
    marginBottom: 16,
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
  plantingCard: {
    backgroundColor: colors.white,
    borderRadius: 24,
    borderWidth: 1,
    borderColor: colors.line,
    padding: 16,
    marginBottom: 15,
    shadowColor: colors.shadow,
    shadowOpacity: 0.06,
    shadowRadius: 18,
    shadowOffset: { width: 0, height: 8 },
    elevation: 3,
  },
  /** 최근 개척 지역 피드 카드 */
  breakthroughFeedCard: {
    backgroundColor: colors.white,
    borderRadius: 24,
    borderWidth: 1,
    borderColor: colors.line,
    padding: 16,
    marginBottom: 15,
    shadowColor: colors.shadow,
    shadowOpacity: 0.06,
    shadowRadius: 18,
    shadowOffset: { width: 0, height: 8 },
    elevation: 3,
  },
  breakthroughFeedTitle: {
    color: colors.ink,
    fontSize: 17,
    fontWeight: '900',
    marginBottom: 12,
  },
  breakthroughFeedEmpty: {
    color: colors.muted,
    fontSize: 14,
    lineHeight: 22,
    fontWeight: '600',
  },
  breakthroughFeedRow: {
    borderTopWidth: 1,
    borderTopColor: colors.line,
    paddingVertical: 12,
  },
  breakthroughFeedRowFirst: {
    borderTopWidth: 0,
    paddingTop: 0,
  },
  breakthroughFeedLine: {
    color: colors.ink,
    fontSize: 14,
    fontWeight: '800',
    lineHeight: 21,
  },
  breakthroughFeedProvince: {
    marginTop: 4,
    color: colors.muted,
    fontSize: 12,
    fontWeight: '600',
  },
  plantingHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    marginBottom: 12,
  },
  plantingTitle: {
    color: colors.ink,
    fontSize: 17,
    fontWeight: '900',
    flexShrink: 1,
  },
  plantingLink: {
    color: colors.blue,
    fontSize: 12,
    fontWeight: '800',
  },
  plantingHighlight: {
    color: colors.ink,
    fontSize: 18,
    fontWeight: '900',
    letterSpacing: -0.3,
  },
  plantingSubHighlight: {
    marginTop: 4,
    color: colors.muted,
    fontSize: 14,
    fontWeight: '800',
  },
  plantingStatRow: {
    marginTop: 14,
    flexDirection: 'row',
    gap: 8,
  },
  plantingStatBox: {
    flex: 1,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.paper,
    paddingHorizontal: 8,
    paddingVertical: 10,
  },
  plantingStatValue: {
    color: colors.ink,
    fontSize: 20,
    fontWeight: '900',
  },
  plantingStatLabel: {
    marginTop: 4,
    color: colors.muted,
    fontSize: 10,
    fontWeight: '800',
    lineHeight: 14,
  },
  plantingTableTitle: {
    marginTop: 16,
    marginBottom: 8,
    color: colors.ink,
    fontSize: 13,
    fontWeight: '900',
  },
  plantingTableHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingBottom: 6,
    borderBottomWidth: 1,
    borderBottomColor: colors.line,
  },
  plantingTableRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 8,
    borderBottomWidth: 1,
    borderBottomColor: colors.line,
  },
  plantingTh: {
    color: colors.muted,
    fontSize: 10,
    fontWeight: '900',
  },
  plantingTd: {
    color: colors.ink,
    fontSize: 11,
    fontWeight: '700',
  },
  plantingColProvince: {
    flex: 1.4,
    paddingRight: 4,
  },
  plantingColAmphoes: {
    width: 48,
    textAlign: 'center',
  },
  plantingColHouses: {
    width: 40,
    textAlign: 'center',
  },
  plantingColEncounters: {
    width: 48,
    textAlign: 'right',
  },
  loadingContainer: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 24,
  },
  loadingText: {
    marginTop: 14,
    color: colors.muted,
    fontSize: 14,
    lineHeight: 22,
    textAlign: 'center',
  },
  summaryGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 12,
    marginBottom: 16,
  },
  summaryCard: {
    width: '48%',
    minHeight: 104,
    backgroundColor: colors.white,
    borderRadius: 22,
    borderWidth: 1,
    borderColor: colors.line,
    padding: 16,
    justifyContent: 'center',
    shadowColor: colors.shadow,
    shadowOpacity: 0.05,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 8 },
    elevation: 2,
  },
  summaryNumber: {
    fontSize: 34,
    fontWeight: '900',
    letterSpacing: -1,
  },
  summaryLabel: {
    marginTop: 4,
    color: colors.muted,
    fontSize: 12,
    fontWeight: '900',
  },
  panel: {
    backgroundColor: colors.white,
    borderRadius: 24,
    borderWidth: 1,
    borderColor: colors.line,
    padding: 16,
    marginBottom: 15,
    shadowColor: colors.shadow,
    shadowOpacity: 0.06,
    shadowRadius: 18,
    shadowOffset: { width: 0, height: 8 },
    elevation: 3,
  },
  panelTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
    marginBottom: 14,
  },
  panelTitleLine: {
    width: 5,
    height: 20,
    borderRadius: 999,
    backgroundColor: colors.gold,
  },
  panelTitle: {
    color: colors.ink,
    fontSize: 15,
    fontWeight: '900',
    letterSpacing: 0.2,
  },
  legendList: {
    gap: 9,
    paddingTop: 2,
  },
  legendRow: {
    minHeight: 28,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
  },
  legendDot: {
    width: 12,
    height: 12,
    borderRadius: 4,
  },
  legendLabel: {
    color: colors.ink,
    fontSize: 13,
    fontWeight: '900',
  },
  legendValue: {
    marginLeft: 'auto',
    color: colors.muted,
    fontSize: 13,
    fontWeight: '800',
  },
  methodHelpText: {
    color: colors.muted,
    fontSize: 13,
    lineHeight: 20,
    marginBottom: 14,
  },
  backfillButton: {
    minHeight: 44,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: '#f0fdf4',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 14,
    paddingHorizontal: 12,
  },
  backfillButtonDisabled: {
    opacity: 0.6,
  },
  backfillButtonText: {
    color: colors.accepted,
    fontSize: 13,
    fontWeight: '800',
  },
  regionList: {
    gap: 10,
  },
  regionCard: {
    borderRadius: 14,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: '#fbfaf7',
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  regionCardTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  regionName: {
    flex: 1,
    color: colors.ink,
    fontSize: 15,
    fontWeight: '900',
  },
  regionCountry: {
    color: colors.muted,
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 0.6,
  },
  regionMeta: {
    marginTop: 6,
    color: colors.muted,
    fontSize: 12,
    fontWeight: '600',
  },
  regionTrack: {
    marginTop: 8,
    height: 8,
    borderRadius: 999,
    backgroundColor: colors.line,
    overflow: 'hidden',
  },
  regionFill: {
    height: '100%',
    borderRadius: 999,
    backgroundColor: colors.accepted,
  },
  regionAcceptRate: {
    marginTop: 6,
    color: colors.accepted,
    fontSize: 12,
    fontWeight: '800',
  },
  recentList: {
    gap: 8,
  },
  recentRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: '#fbfaf7',
    paddingHorizontal: 12,
    paddingVertical: 12,
  },
  recentRowPressed: {
    opacity: 0.9,
  },
  recentDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
    marginTop: 5,
  },
  recentBody: {
    flex: 1,
    minWidth: 0,
  },
  recentMain: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
    minWidth: 0,
  },
  recentDelete: {
    paddingVertical: 4,
    paddingHorizontal: 4,
  },
  recentDeleteText: {
    color: colors.declined,
    fontSize: 12,
    fontWeight: '800',
  },
  recentTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  recentTitle: {
    color: colors.ink,
    fontSize: 15,
    fontWeight: '900',
  },
  recentDate: {
    color: colors.muted,
    fontSize: 12,
    fontWeight: '700',
  },
  recentMeta: {
    marginTop: 4,
    color: colors.muted,
    fontSize: 12,
    fontWeight: '600',
  },
  recentNotes: {
    marginTop: 6,
    color: '#3c4254',
    fontSize: 12,
    lineHeight: 18,
  },
  methodList: {
    gap: 13,
  },
  methodRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  methodIcon: {
    width: 14,
    height: 42,
    borderRadius: 999,
  },
  methodTextBox: {
    flex: 1,
  },
  methodTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 7,
  },
  methodLabel: {
    color: colors.ink,
    fontSize: 14,
    fontWeight: '900',
  },
  methodValue: {
    color: colors.muted,
    fontSize: 13,
    fontWeight: '900',
  },
  methodTrack: {
    height: 10,
    borderRadius: 999,
    backgroundColor: colors.paper,
    overflow: 'hidden',
  },
  methodFill: {
    height: '100%',
    borderRadius: 999,
  },
  methodPercent: {
    marginTop: 4,
    color: colors.muted,
    fontSize: 11,
    fontWeight: '800',
    textAlign: 'right',
  },
  refreshButton: {
    minHeight: 52,
    borderRadius: 16,
    backgroundColor: colors.ink,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 2,
  },
  refreshText: {
    color: colors.white,
    fontSize: 15,
    fontWeight: '900',
  },
  emptyCard: {
    minHeight: 260,
    backgroundColor: colors.white,
    borderRadius: 24,
    borderWidth: 1,
    borderColor: colors.line,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 24,
    shadowColor: colors.shadow,
    shadowOpacity: 0.05,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 8 },
    elevation: 2,
  },
  emptyTitle: {
    color: colors.ink,
    fontSize: 20,
    fontWeight: '900',
    textAlign: 'center',
  },
  emptyText: {
    marginTop: 10,
    color: colors.muted,
    fontSize: 14,
    lineHeight: 22,
    textAlign: 'center',
  },
  emptyButton: {
    marginTop: 20,
    borderRadius: 16,
    backgroundColor: colors.ink,
    paddingHorizontal: 22,
    paddingVertical: 14,
  },
  emptyButtonText: {
    color: colors.white,
    fontWeight: '900',
  },
});
