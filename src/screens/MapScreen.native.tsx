// src/screens/MapScreen.native.tsx
// TRACKING(추적) 지도 화면입니다.
// - 컴팩트 지도 카드(짧은 화면 약 30%, 그 외 약 40%) + 스크롤 본문 (ScreenShell)
// - '지도 크게 보기' → 전체 화면 모달에서 핀/행정구역/상세 조작
// - 전도 기록·목장 핀, 군/도 경계 레이어(꺼짐이 기본), 범례·필터·목록 유지
// - 군 레이어: amphoe 색(0 빨강 / 1 노랑 / 2+ 초록) + 개척 ⭐
// - 도 레이어: 목장 유무로 도 색. 전체화면에도 군/도 칩 표시

import * as Location from 'expo-location';
import Constants from 'expo-constants';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';
import MapView, { Callout, Marker, Polygon, PROVIDER_GOOGLE, Region } from 'react-native-maps';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ExpoGoOsmMap } from '@/components/ExpoGoOsmMap';
import { MapPinLegend } from '@/components/MapPinLegend';
import { ScreenShell } from '@/components/ScreenShell';
import { confirmDestructiveAction } from '@/lib/confirm-destructive';
import { deleteEncounterRecord } from '@/lib/delete-encounter';
import { getCompactMapCardHeight } from '@/lib/compact-media-layout';
import { hasFeature } from '@/config/features';
import { useLanguage } from '@/contexts/LanguageContext';
import {
  type AreaBreakthrough,
  buildBreakthroughBadgeMarkers,
  getAmphoeCentroid,
  getBreakthroughBadgeKind,
  getBreakthroughDateParts,
  indexBreakthroughsByAmpCode,
  withFillOpacity,
} from '@/lib/area-breakthroughs';
import { useMapCountry } from '@/contexts/MapCountryContext';
import { type MapCountryCode } from '@/lib/admin-codes';
import { getAdminFeatureCollection, getLayerFocusRegion } from '@/lib/admin-geo';
import { resolveAdminArea, withResolvedAmpCodes } from '@/lib/geoLookup';
import { filterForMapCountry } from '@/lib/map-country-filter';
import {
  gpsBelongsToMapCountry,
  latestRecordStartPoint,
  MAP_START_GPS_DELTA,
  regionAround,
} from '@/lib/map-start-region';
import {
  AdminBoundaryMode,
  buildAdminPolygonPieces,
  CHIANG_MAI_REGION,
  countHouseChurchesByAmpCode,
  getAmphoeInfo,
  getCoveredAdminRegion,
  getProvinceInfo,
  listAmphoesInProvince,
} from '@/lib/map-admin-polygons';
import { supabase } from '@/lib/supabase';
import { getDisplayName } from '@/utils/privacy';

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

/** amp_code가 비어 있던 기존 GPS 행을 DB에 조용히 채웁니다 (통계·색상 영구 반영). */
async function backfillMissingAmpCodes(
  table: 'house_churches' | 'encounters',
  rows: {
    id: string;
    amp_code?: string | null;
    latitude?: number | null;
    longitude?: number | null;
  }[]
) {
  const targets = rows.filter(
    (row) =>
      (!row.amp_code || String(row.amp_code).trim() === '') &&
      row.latitude != null &&
      row.longitude != null
  );
  if (targets.length === 0) {
    return;
  }

  await Promise.all(
    targets.map(async (row) => {
      const area = resolveAdminArea(row.latitude as number, row.longitude as number);
      if (!area) {
        return;
      }
      // 전체 행정 컬럼 저장 → 실패 시 amp_code만 재시도
      const full = await supabase
        .from(table)
        .update({
          amp_code: area.amp_code,
          amp_th: area.amp_th,
          amp_en: area.amp_en,
          pro_code: area.pro_code,
          pro_th: area.pro_th,
          pro_en: area.pro_en,
          updated_at: new Date().toISOString(),
        })
        .eq('id', row.id);

      if (full.error && isMissingColumnError(full.error)) {
        await supabase.from(table).update({ amp_code: area.amp_code }).eq('id', row.id);
      }
    })
  );
}

/** 선택한 나라 안의 폰 위치만 첫 화면으로 씁니다. 거부·다른 나라는 조용히 건너뜁니다. */
async function probeDeviceStartPoint(country: MapCountryCode) {
  try {
    const current = await Location.getForegroundPermissionsAsync();
    let status = current.status;
    if (status === Location.PermissionStatus.UNDETERMINED) {
      const asked = await Location.requestForegroundPermissionsAsync();
      status = asked.status;
    }
    if (status !== Location.PermissionStatus.GRANTED) {
      return null;
    }

    const pickIfInCountry = (latitude: number, longitude: number) =>
      gpsBelongsToMapCountry(latitude, longitude, country)
        ? { latitude, longitude }
        : null;

    const last = await Location.getLastKnownPositionAsync();
    if (last?.coords) {
      const hit = pickIfInCountry(last.coords.latitude, last.coords.longitude);
      if (hit) {
        return hit;
      }
    }

    const fresh = await Location.getCurrentPositionAsync({
      accuracy: Location.Accuracy.Balanced,
    });
    return pickIfInCountry(fresh.coords.latitude, fresh.coords.longitude);
  } catch {
    return null;
  }
}

/** Expo Go에서는 앱 설정의 Google Maps 키가 적용되지 않습니다. */
const isExpoGo = Constants.appOwnership === 'expo';
/**
 * Android(APK/Expo Go)에서는 Google Maps 타일이 키·서명 제한으로 자주 비어
 * OpenStreetMap WebView로 표시합니다. iOS는 네이티브 MapView를 유지합니다.
 */
const useOsmMapFallback = Platform.OS === 'android';
/** iOS에서만 Google provider를 사용합니다. */
const mapProvider =
  Platform.OS === 'ios' && !isExpoGo ? PROVIDER_GOOGLE : undefined;

/** 컴팩트 지도 카드 높이는 getCompactMapCardHeight()로 화면마다 계산합니다. */

type ResponseType = 'accepted' | 'interested' | 'declined' | 'revisit';
type FilterType = 'all' | ResponseType | 'language';
type PeriodFilterType = 'all' | 'today' | 'week' | 'month';

type Encounter = {
  id: string;
  latitude: number | null;
  longitude: number | null;
  location_name: string | null;
  alias: string | null;
  name: string | null;
  response_type: ResponseType;
  language_code: string;
  language_name: string;
  gospel_step_reached: number;
  notes: string | null;
  encountered_at: string;
  /** 태국 amphoe 코드 (지역 상세 시트용) */
  amp_code: string | null;
  /** ISO 국가 코드 (지도 나라 필터용) */
  country_code: string | null;
};

/** 지도 핀용 (좌표 있는 목장만) */
type HouseChurchPin = {
  id: string;
  name: string;
  latitude: number;
  longitude: number;
  meetingDay: string | null;
  meetingTime: string | null;
  locationAddress: string | null;
};

/** 지역 상세 시트용 목장 레코드 (좌표 없어도 포함) */
type HouseChurchRecord = {
  id: string;
  name: string;
  ampCode: string | null;
  createdAt: string | null;
  latitude: number | null;
  longitude: number | null;
  meetingDay: string | null;
  meetingTime: string | null;
  locationAddress: string | null;
};

const defaultRegion: Region = {
  // 현재 행정구역 데이터(치앙마이·송클라) 중심으로 시작합니다.
  // 저장된 GPS 기록이 있으면 그 위치로 자동 이동합니다.
  ...CHIANG_MAI_REGION,
};

/** 목장 마커 색상 (전도 기록 핀과 구분) */
const HOUSE_CHURCH_PIN_COLOR = '#2563eb';

const responseColors: Record<ResponseType, string> = {
  accepted: '#2f9e6e',
  interested: '#e8b53a',
  declined: '#d84848',
  revisit: '#8a6fc4',
};

const lightMapStyle = [
  {
    elementType: 'geometry',
    stylers: [{ color: '#e8efe7' }],
  },
  {
    elementType: 'labels.text.fill',
    stylers: [{ color: '#1a1f2e' }],
  },
  {
    elementType: 'labels.text.stroke',
    stylers: [{ color: '#ffffff' }],
  },
  {
    featureType: 'road',
    elementType: 'geometry',
    stylers: [{ color: '#ffffff' }],
  },
  {
    featureType: 'road.arterial',
    elementType: 'geometry',
    stylers: [{ color: '#d6dce4' }],
  },
  {
    featureType: 'road.highway',
    elementType: 'geometry',
    stylers: [{ color: '#f1d08a' }],
  },
  {
    featureType: 'road',
    elementType: 'labels.text.fill',
    stylers: [{ color: '#4b5563' }],
  },
  {
    featureType: 'poi',
    elementType: 'geometry',
    stylers: [{ color: '#edf5e8' }],
  },
  {
    featureType: 'poi',
    elementType: 'labels.text.fill',
    stylers: [{ color: '#5f6b5f' }],
  },
  {
    featureType: 'water',
    elementType: 'geometry',
    stylers: [{ color: '#9fd0ff' }],
  },
  {
    featureType: 'poi.park',
    elementType: 'geometry',
    stylers: [{ color: '#bfe7c8' }],
  },
];


export default function MapScreen() {
  const mapRef = useRef<MapView>(null);
  const didMountMapCountry = useRef(false);
  const appliedGpsForCountryRef = useRef<string | null>(null);
  const appliedEncounterParamRef = useRef<string | null>(null);
  const insets = useSafeAreaInsets();
  const { height: windowHeight } = useWindowDimensions();
  const compactMapHeight = getCompactMapCardHeight(windowHeight);
  const { t } = useLanguage();
  const { mapCountry, mapCountryOption } = useMapCountry();
  const coveredAdminRegion = useMemo(
    () => getLayerFocusRegion(mapCountry) ?? getCoveredAdminRegion(mapCountry),
    [mapCountry]
  );
  /** 대시보드: focus=admin / amp=군코드 / encounter=기록 으로 진입할 때 사용 */
  const params = useLocalSearchParams<{
    focus?: string | string[];
    amp?: string | string[];
    encounter?: string | string[];
  }>();
  /** 대시보드 피드에서 넘긴 amp_code (해당 군으로 확대) */
  const focusAmpCode = useMemo(() => {
    const raw = Array.isArray(params.amp) ? params.amp[0] : params.amp;
    return raw?.trim() ? raw.trim() : null;
  }, [params.amp]);
  const focusEncounterId = useMemo(() => {
    const raw = Array.isArray(params.encounter) ? params.encounter[0] : params.encounter;
    return raw?.trim() ? raw.trim() : null;
  }, [params.encounter]);

  const responseMeta = useMemo<Record<ResponseType, { label: string; color: string }>>(
    () => ({
      accepted: { label: t('response.accepted'), color: responseColors.accepted },
      interested: { label: t('response.interested'), color: responseColors.interested },
      declined: { label: t('response.declined'), color: responseColors.declined },
      revisit: { label: t('response.revisit'), color: responseColors.revisit },
    }),
    [t]
  );

  const filters = useMemo<{ value: FilterType; label: string }[]>(
    () => [
      { value: 'all', label: t('map.filter_all') },
      { value: 'accepted', label: t('map.filter_accepted') },
      { value: 'interested', label: t('map.filter_interested') },
      { value: 'declined', label: t('map.filter_declined') },
      { value: 'revisit', label: t('map.filter_revisit') },
      { value: 'language', label: t('map.filter_language') },
    ],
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

  const [encounters, setEncounters] = useState<Encounter[]>([]);
  const [houseChurches, setHouseChurches] = useState<HouseChurchPin[]>([]);
  /** 시트용: 활성 목장 전체 (amp_code·등록일 포함) */
  const [allHouseChurches, setAllHouseChurches] = useState<HouseChurchRecord[]>([]);
  /** 군/도 경계 레이어. 기본은 꺼짐(핀만). 같은 칩을 다시 누르면 꺼집니다. */
  const [boundaryMode, setBoundaryMode] = useState<AdminBoundaryMode>('off');
  /** 탭한 amphoe(amp_code) 또는 province(pro_code) — 있으면 바텀시트 표시 */
  const [selectedAdminCode, setSelectedAdminCode] = useState<string | null>(null);
  /** area_breakthroughs 테이블 (최초 개척 기록) */
  const [areaBreakthroughs, setAreaBreakthroughs] = useState<AreaBreakthrough[]>([]);
  /** 군 보기 전용: 개척 기록 없는 군을 흐리게 */
  const [showRecentBreakthroughOnly, setShowRecentBreakthroughOnly] = useState(false);
  /** 경계 레이어를 켰을 때 OSM/카메라가 따라갈 영역 */
  const [layerViewRegion, setLayerViewRegion] = useState<Region | null>(null);
  /** GPS·최근 기록으로 정한 첫 화면 중심 (OSM props / MapView 재마운트용) */
  const [startRegion, setStartRegion] = useState<Region | null>(null);
  /** 목록/대시보드에서 고른 전도 기록 카메라 */
  const [viewRegion, setViewRegion] = useState<Region | null>(null);

  // 대시보드 → 지도: 지역 분석(군 Polygon) 모드로 맞춤
  // amp가 있으면 그 군을 선택·확대해 바텀시트까지 엽니다.
  useEffect(() => {
    const focus = Array.isArray(params.focus) ? params.focus[0] : params.focus;
    if (focus === 'admin' || focusAmpCode) {
      setBoundaryMode('amphoe');
    }
    if (focusAmpCode) {
      // 해당 군 선택(바텀시트) — 전체화면 모달과 겹치지 않게 확장은 하지 않음
      setSelectedAdminCode(focusAmpCode);
    } else if (focus === 'admin') {
      setSelectedAdminCode(null);
      setLayerViewRegion(getLayerFocusRegion(mapCountry) ?? getCoveredAdminRegion(mapCountry));
    }
  }, [focusAmpCode, mapCountry, params.focus]);

  useEffect(() => {
    if (!didMountMapCountry.current) {
      didMountMapCountry.current = true;
      return;
    }
    setSelectedAdminCode(null);
    setBoundaryMode('off');
    setLayerViewRegion(null);
    setStartRegion(null);
    setViewRegion(null);
    appliedGpsForCountryRef.current = null;
    appliedEncounterParamRef.current = null;
  }, [mapCountry]);

  function focusCoveredAdminRegion() {
    const region = getLayerFocusRegion(mapCountry) ?? getCoveredAdminRegion(mapCountry);
    setLayerViewRegion(region);
    mapRef.current?.animateToRegion(region, 500);
  }

  /** 군/도 칩을 레이어처럼 토글합니다. 켜진 칩을 다시 누르면 경계가 사라집니다. */
  function selectBoundaryLayer(next: Exclude<AdminBoundaryMode, 'off'>) {
    const nextMode = boundaryMode === next ? 'off' : next;
    setBoundaryMode(nextMode);
    setSelectedAdminCode(null);
    if (nextMode !== 'amphoe') {
      setShowRecentBreakthroughOnly(false);
    }
    if (nextMode !== 'off') {
      focusCoveredAdminRegion();
    }
  }

  const [selectedEncounter, setSelectedEncounter] = useState<Encounter | null>(null);
  const [activeFilter, setActiveFilter] = useState<FilterType>('all');
  const [periodFilter, setPeriodFilter] = useState<PeriodFilterType>('all');
  const [selectedLanguageCode, setSelectedLanguageCode] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isLocating, setIsLocating] = useState(false);
  const [isMapReady, setIsMapReady] = useState(useOsmMapFallback);
  /** Native MapView 재마운트용 (타일 로딩 실패 시) */
  const [mapRemountKey, setMapRemountKey] = useState(0);
  /** 전체 화면 지도 모달 열림 여부 */
  const [isMapExpanded, setIsMapExpanded] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const showHousePins = hasFeature('houseChurchMapPins');

  // Expo Go가 아닌데 onMapReady가 안 오면 안내가 남도록 타임아웃
  useEffect(() => {
    if (useOsmMapFallback || isMapReady) {
      return;
    }
    const timer = setTimeout(() => {
      setIsMapReady(true);
    }, 6000);
    return () => clearTimeout(timer);
  }, [isMapReady, mapRemountKey]);

  const mapBaseEncounters = useMemo(() => {
    return filterForMapCountry(encounters, mapCountry).filter((encounter) => {
      const hasCoordinates = encounter.latitude !== null && encounter.longitude !== null;
      return hasCoordinates && isWithinPeriod(encounter.encountered_at, periodFilter);
    });
  }, [encounters, mapCountry, periodFilter]);

  const countryHouseRecords = useMemo(
    () =>
      filterForMapCountry(
        allHouseChurches.map((row) => ({ ...row, amp_code: row.ampCode })),
        mapCountry
      ),
    [allHouseChurches, mapCountry]
  );

  const countryHousePins = useMemo(() => {
    const ids = new Set(countryHouseRecords.map((row) => row.id));
    return houseChurches.filter((church) => ids.has(church.id));
  }, [countryHouseRecords, houseChurches]);

  /** 기간 필터와 무관하게, 이 나라의 최근 기록으로 첫 화면을 잡습니다. */
  const countryEncountersForStart = useMemo(
    () => filterForMapCountry(encounters, mapCountry),
    [encounters, mapCountry]
  );

  const countryHousesForStart = useMemo(
    () =>
      [...countryHouseRecords]
        .filter((row) => row.latitude != null && row.longitude != null)
        .sort((a, b) => {
          const ta = a.createdAt ? Date.parse(a.createdAt) : 0;
          const tb = b.createdAt ? Date.parse(b.createdAt) : 0;
          return tb - ta;
        }),
    [countryHouseRecords]
  );

  const countryAmpHouseCounts = useMemo(
    () => countHouseChurchesByAmpCode(countryHouseRecords.map((row) => ({ amp_code: row.ampCode }))),
    [countryHouseRecords]
  );

  const countryBreakthroughs = useMemo(
    () => filterForMapCountry(areaBreakthroughs, mapCountry),
    [areaBreakthroughs, mapCountry]
  );

  useEffect(() => {
    const inCountry = filterForMapCountry(encounters, mapCountry);
    if (selectedEncounter && inCountry.some((row) => row.id === selectedEncounter.id)) {
      return;
    }
    setSelectedEncounter(
      inCountry.find((row) => row.latitude != null && row.longitude != null) ?? null
    );
  }, [encounters, mapCountry, selectedEncounter]);

  const languageOptions = useMemo(() => {
    const map = new Map<string, string>();

    mapBaseEncounters.forEach((encounter) => {
      map.set(encounter.language_code, encounter.language_name);
    });

    return Array.from(map.entries()).map(([code, name]) => ({ code, name }));
  }, [mapBaseEncounters]);

  const filterCounts = useMemo(() => {
    return mapBaseEncounters.reduce(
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
      } as Record<Exclude<FilterType, 'language'>, number>
    );
  }, [mapBaseEncounters]);

  const visibleEncounters = useMemo(() => {
    return mapBaseEncounters.filter((encounter) => {
      if (activeFilter === 'all') {
        return true;
      }

      if (activeFilter === 'language') {
        return selectedLanguageCode ? encounter.language_code === selectedLanguageCode : true;
      }

      return encounter.response_type === activeFilter;
    });
  }, [activeFilter, mapBaseEncounters, selectedLanguageCode]);

  /** amphoe/province Polygon 조각 (GeoJSON → LatLng) */
  const adminPolygons = useMemo(
    () => buildAdminPolygonPieces(boundaryMode, countryAmpHouseCounts, mapCountry),
    [countryAmpHouseCounts, boundaryMode, mapCountry]
  );

  /** amp_code → 최초 개척 행 */
  const breakthroughByAmp = useMemo(
    () => indexBreakthroughsByAmpCode(countryBreakthroughs),
    [countryBreakthroughs]
  );

  /** OSM 스타일용: amp_code → breakthrough_at */
  const breakthroughAtByAmp = useMemo(() => {
    const map: Record<string, string> = {};
    Object.entries(breakthroughByAmp).forEach(([code, row]) => {
      map[code] = row.breakthrough_at;
    });
    return map;
  }, [breakthroughByAmp]);

  /**
   * 표시용 폴리곤.
   * 군 보기 + '최근 개척 지역만 보기' ON → 개척 기록 없는 군은 투명도 낮춤.
   * 도 보기에서는 배지/흐림을 적용하지 않습니다.
   */
  const displayedAdminPolygons = useMemo(() => {
    if (boundaryMode !== 'amphoe' || !showRecentBreakthroughOnly) {
      return adminPolygons;
    }
    return adminPolygons.map((piece) => {
      if (breakthroughByAmp[piece.code]) {
        return piece;
      }
      return {
        ...piece,
        fillColor: withFillOpacity(piece.fillColor, 0.08),
      };
    });
  }, [adminPolygons, boundaryMode, breakthroughByAmp, showRecentBreakthroughOnly]);

  /** 군 보기일 때만 ⭐ 배지 (도 보기: 빈 목록) */
  const breakthroughBadges = useMemo(() => {
    if (boundaryMode !== 'amphoe') {
      return [];
    }
    return buildBreakthroughBadgeMarkers(breakthroughByAmp);
  }, [boundaryMode, breakthroughByAmp]);

  /** 선택된 군의 최초 개척 문구 (바텀시트) */
  const selectedBreakthroughLabel = useMemo(() => {
    if (!selectedAdminCode || boundaryMode !== 'amphoe') {
      return null;
    }
    const row = breakthroughByAmp[selectedAdminCode];
    if (!row?.breakthrough_at) {
      return null;
    }
    const parts = getBreakthroughDateParts(row.breakthrough_at);
    if (!parts) {
      return null;
    }
    return fillTemplate(t('map.first_house_on'), {
      year: parts.year,
      month: parts.month,
      day: parts.day,
    });
  }, [boundaryMode, breakthroughByAmp, selectedAdminCode, t]);

  /** 선택된 amphoe 상세 (군 보기 모드) */
  const selectedAmphoeDetail = useMemo(() => {
    if (!selectedAdminCode || boundaryMode !== 'amphoe') {
      return null;
    }
    const info = getAmphoeInfo(selectedAdminCode);
    if (!info) {
      return null;
    }
    const churches = countryHouseRecords.filter((church) => church.ampCode === selectedAdminCode);
    const encounterCount = filterForMapCountry(encounters, mapCountry).filter(
      (encounter) => encounter.amp_code === selectedAdminCode
    ).length;
    return { info, churches, encounterCount };
  }, [countryHouseRecords, boundaryMode, encounters, mapCountry, selectedAdminCode]);

  /** 선택된 province 요약 (도 보기 모드) */
  const selectedProvinceDetail = useMemo(() => {
    if (!selectedAdminCode || boundaryMode !== 'province') {
      return null;
    }
    const info = getProvinceInfo(selectedAdminCode);
    if (!info) {
      return null;
    }
    const amphoes = listAmphoesInProvince(selectedAdminCode).map((amphoe) => ({
      ...amphoe,
      houseCount: countryAmpHouseCounts[amphoe.amp_code] ?? 0,
    }));
    const houseCount = amphoes.reduce((sum, row) => sum + row.houseCount, 0);
    const encounterCount = filterForMapCountry(encounters, mapCountry).filter((encounter) => {
      if (!encounter.amp_code) {
        return false;
      }
      return amphoes.some((amphoe) => amphoe.amp_code === encounter.amp_code);
    }).length;
    return { info, amphoes, houseCount, encounterCount };
  }, [countryAmpHouseCounts, boundaryMode, encounters, mapCountry, selectedAdminCode]);

  /** 전도 기록 + 목장 핀 + amp_code 집계를 함께 불러옵니다. */
  const loadMapData = useCallback(async () => {
    setIsLoading(true);
    const showHousePins = hasFeature('houseChurchMapPins');

    try {
      const encounterSelectPrivacy =
        'id, latitude, longitude, location_name, alias, name, response_type, language_code, language_name, gospel_step_reached, notes, encountered_at, amp_code, country_code';
      const encounterSelectWithNameAmp =
        'id, latitude, longitude, location_name, name, response_type, language_code, language_name, gospel_step_reached, notes, encountered_at, amp_code, country_code';
      const encounterSelectWithAmpCountry =
        'id, latitude, longitude, location_name, response_type, language_code, language_name, gospel_step_reached, notes, encountered_at, amp_code, country_code';
      const encounterSelectWithAmp =
        'id, latitude, longitude, location_name, response_type, language_code, language_name, gospel_step_reached, notes, encountered_at, amp_code';
      const encounterSelectBase =
        'id, latitude, longitude, location_name, response_type, language_code, language_name, gospel_step_reached, notes, encountered_at';
      const churchSelectWithAmp =
        'id, name, latitude, longitude, meeting_day, meeting_time, location_address, amp_code, created_at';
      const churchSelectBase =
        'id, name, latitude, longitude, meeting_day, meeting_time, location_address, created_at';

      let encounterRows: Record<string, unknown>[] | null = null;
      let encounterError: { message?: string; code?: string } | null = null;
      const encounterPrivacy = await supabase
        .from('encounters')
        .select(encounterSelectPrivacy)
        .order('encountered_at', { ascending: false });
      encounterRows = (encounterPrivacy.data as Record<string, unknown>[] | null) ?? null;
      encounterError = encounterPrivacy.error;

      if (encounterError && isMissingColumnError(encounterError)) {
        const encounterWithNameAmp = await supabase
          .from('encounters')
          .select(encounterSelectWithNameAmp)
          .order('encountered_at', { ascending: false });
        encounterRows = (encounterWithNameAmp.data as Record<string, unknown>[] | null) ?? null;
        encounterError = encounterWithNameAmp.error;
      }

      if (encounterError && isMissingColumnError(encounterError)) {
        const encounterWithAmpCountry = await supabase
          .from('encounters')
          .select(encounterSelectWithAmpCountry)
          .order('encountered_at', { ascending: false });
        encounterRows = (encounterWithAmpCountry.data as Record<string, unknown>[] | null) ?? null;
        encounterError = encounterWithAmpCountry.error;
      }

      if (encounterError && isMissingColumnError(encounterError)) {
        const encounterWithAmp = await supabase
          .from('encounters')
          .select(encounterSelectWithAmp)
          .order('encountered_at', { ascending: false });
        encounterRows = (encounterWithAmp.data as Record<string, unknown>[] | null) ?? null;
        encounterError = encounterWithAmp.error;
      }

      if (encounterError && isMissingColumnError(encounterError)) {
        const encounterFallback = await supabase
          .from('encounters')
          .select(encounterSelectBase)
          .order('encountered_at', { ascending: false });
        encounterRows = (encounterFallback.data as Record<string, unknown>[] | null) ?? null;
        encounterError = encounterFallback.error;
      }

      let churchRowsRaw: Record<string, unknown>[] | null = null;
      let churchError: { message?: string; code?: string } | null = null;
      const churchWithAmp = await supabase
        .from('house_churches')
        .select(churchSelectWithAmp)
        .eq('is_active', true);
      churchRowsRaw = (churchWithAmp.data as Record<string, unknown>[] | null) ?? null;
      churchError = churchWithAmp.error;

      if (churchError && isMissingColumnError(churchError)) {
        const churchFallback = await supabase
          .from('house_churches')
          .select(churchSelectBase)
          .eq('is_active', true);
        churchRowsRaw = (churchFallback.data as Record<string, unknown>[] | null) ?? null;
        churchError = churchFallback.error;
      }

      if (encounterError) {
        throw encounterError;
      }
      if (churchError) {
        throw churchError;
      }

      const toCoord = (value: unknown): number | null => {
        if (value == null || value === '') return null;
        const n = Number(value);
        return Number.isFinite(n) ? n : null;
      };

      const rawEncounters = (encounterRows ?? []).map((row) => ({
        id: String(row.id),
        latitude: toCoord(row.latitude),
        longitude: toCoord(row.longitude),
        location_name: (row.location_name as string | null) ?? null,
        alias: row.alias != null ? String(row.alias) : null,
        name: row.name != null ? String(row.name) : null,
        response_type: row.response_type as ResponseType,
        language_code: String(row.language_code ?? ''),
        language_name: String(row.language_name ?? ''),
        gospel_step_reached: Number(row.gospel_step_reached ?? 0),
        notes: (row.notes as string | null) ?? null,
        encountered_at: String(row.encountered_at ?? ''),
        amp_code: (row.amp_code as string | null) ?? null,
        country_code: row.country_code != null ? String(row.country_code) : null,
      }));
      // 기존 데이터: amp_code 없이 좌표만 있으면 GeoJSON으로 보정
      const nextEncounters = withResolvedAmpCodes(rawEncounters);
      const countryLoaded = filterForMapCountry(nextEncounters, mapCountry);
      const firstWithLocation =
        countryLoaded.find((encounter) => encounter.latitude !== null && encounter.longitude !== null) ??
        null;

      setEncounters(nextEncounters);
      setSelectedEncounter(firstWithLocation);

      const rawChurchRows = (churchRowsRaw ?? []).map((row) => ({
        id: String(row.id),
        name: row.name != null ? String(row.name) : null,
        latitude: row.latitude != null ? Number(row.latitude) : null,
        longitude: row.longitude != null ? Number(row.longitude) : null,
        meeting_day: row.meeting_day != null ? String(row.meeting_day) : null,
        meeting_time: row.meeting_time != null ? String(row.meeting_time) : null,
        location_address: row.location_address != null ? String(row.location_address) : null,
        amp_code: row.amp_code != null ? String(row.amp_code) : null,
        created_at: row.created_at != null ? String(row.created_at) : null,
      }));
      const churchRows = withResolvedAmpCodes(rawChurchRows);

      const nextRecords: HouseChurchRecord[] = churchRows.map((row) => ({
        id: row.id,
        name: row.name?.trim() || t('map.unnamed_house'),
        ampCode: row.amp_code,
        createdAt: row.created_at,
        latitude: row.latitude,
        longitude: row.longitude,
        meetingDay: row.meeting_day,
        meetingTime: row.meeting_time,
        locationAddress: row.location_address,
      }));
      setAllHouseChurches(nextRecords);

      const nextChurches: HouseChurchPin[] = showHousePins
        ? nextRecords
            .map((row) => {
              if (row.latitude === null || row.longitude === null) {
                return null;
              }

              return {
                id: row.id,
                name: row.name,
                latitude: row.latitude,
                longitude: row.longitude,
                meetingDay: row.meetingDay,
                meetingTime: row.meetingTime,
                locationAddress: row.locationAddress,
              };
            })
            .filter((row): row is HouseChurchPin => row !== null)
        : [];

      setHouseChurches(nextChurches);

      // 최초 개척(area_breakthroughs) — 없으면 빈 목록으로 두고 지도는 계속 표시
      const breakthroughQuery = await supabase
        .from('area_breakthroughs')
        .select('amp_code, amp_th, amp_en, breakthrough_at');

      if (breakthroughQuery.error) {
        console.warn('[map] area_breakthroughs load failed', breakthroughQuery.error.message);
        setAreaBreakthroughs([]);
      } else {
        const rows = ((breakthroughQuery.data ?? []) as Record<string, unknown>[]).map((row) => ({
          amp_code: String(row.amp_code ?? ''),
          amp_th: (row.amp_th as string | null) ?? null,
          amp_en: (row.amp_en as string | null) ?? null,
          breakthrough_at: String(row.breakthrough_at ?? ''),
        }));
        setAreaBreakthroughs(rows.filter((row) => row.amp_code && row.breakthrough_at));
      }

      // UI는 즉시 반영, DB amp_code는 백그라운드로 채움 (다음부터 서버 집계도 일치)
      void backfillMissingAmpCodes('house_churches', rawChurchRows);
      void backfillMissingAmpCodes('encounters', rawEncounters);
    } catch (error) {
      const message = error instanceof Error ? error.message : '지도 데이터를 불러오지 못했습니다.';
      Alert.alert('지도 오류', message);
    } finally {
      setIsLoading(false);
    }
  }, [mapCountry, t]);

  useFocusEffect(
    useCallback(() => {
      loadMapData();
    }, [loadMapData])
  );

  useEffect(() => {
    if (!isMapReady) {
      return;
    }

    if (focusEncounterId && countryEncountersForStart.some((row) => row.id === focusEncounterId)) {
      return;
    }

    // 대시보드에서 지정한 군이 있으면 그 중심으로 확대 (기본 자동 이동보다 우선)
    if (focusAmpCode) {
      const center = getAmphoeCentroid(focusAmpCode);
      if (center) {
        const region = {
          latitude: center.latitude,
          longitude: center.longitude,
          latitudeDelta: 0.18,
          longitudeDelta: 0.18,
        };
        setStartRegion(region);
        mapRef.current?.animateToRegion(region, 600);
      }
      return;
    }

    const focus = Array.isArray(params.focus) ? params.focus[0] : params.focus;
    if (focus === 'admin') {
      setStartRegion(coveredAdminRegion);
      mapRef.current?.animateToRegion(coveredAdminRegion, 600);
      return;
    }

    const record = latestRecordStartPoint(countryEncountersForStart, countryHousesForStart);
    const fallbackRegion = record
      ? regionAround(record.latitude, record.longitude)
      : coveredAdminRegion;

    if (appliedGpsForCountryRef.current !== mapCountry) {
      setStartRegion(fallbackRegion);
      mapRef.current?.animateToRegion(fallbackRegion, 400);
    }

    let cancelled = false;
    void (async () => {
      if (appliedGpsForCountryRef.current === mapCountry) {
        return;
      }

      const gps = await probeDeviceStartPoint(mapCountry);
      if (cancelled || !gps) {
        return;
      }

      appliedGpsForCountryRef.current = mapCountry;
      const region = regionAround(gps.latitude, gps.longitude, MAP_START_GPS_DELTA);
      setStartRegion(region);
      mapRef.current?.animateToRegion(region, 500);
    })();

    return () => {
      cancelled = true;
    };
  }, [
    coveredAdminRegion,
    countryEncountersForStart,
    countryHousesForStart,
    focusAmpCode,
    focusEncounterId,
    isMapReady,
    mapCountry,
    params.focus,
  ]);

  useEffect(() => {
    if (!focusEncounterId) {
      return;
    }
    if (appliedEncounterParamRef.current === focusEncounterId) {
      return;
    }
    const row = countryEncountersForStart.find((encounter) => encounter.id === focusEncounterId);
    if (!row || row.latitude == null || row.longitude == null) {
      return;
    }
    appliedEncounterParamRef.current = focusEncounterId;
    setActiveFilter('all');
    setPeriodFilter('all');
    setSelectedLanguageCode(null);
    setSelectedEncounter(row);
    const region = {
      latitude: row.latitude,
      longitude: row.longitude,
      latitudeDelta: 0.03,
      longitudeDelta: 0.03,
    };
    setViewRegion(region);
    setStartRegion(region);
    setIsMapExpanded(true);
    mapRef.current?.animateToRegion(region, 450);
  }, [countryEncountersForStart, focusEncounterId]);

  useEffect(() => {
    // 기간/반응/언어 필터가 바뀌면 선택된 상세 카드도 현재 보이는 기록 안에서 맞춥니다.
    if (viewRegion && selectedEncounter) {
      const focusedStillVisible = visibleEncounters.some(
        (encounter) => encounter.id === selectedEncounter.id
      );
      if (focusedStillVisible) {
        return;
      }
    }

    let nextSelectedEncounter: Encounter | null | undefined;

    if (!selectedEncounter) {
      nextSelectedEncounter = visibleEncounters[0] ?? null;
    } else {
      const selectedStillVisible = visibleEncounters.some((encounter) => encounter.id === selectedEncounter.id);

      if (!selectedStillVisible) {
        nextSelectedEncounter = visibleEncounters[0] ?? null;
      }
    }

    if (nextSelectedEncounter === undefined) {
      return;
    }

    const timer = setTimeout(() => {
      setSelectedEncounter(nextSelectedEncounter ?? null);
    }, 0);

    return () => {
      clearTimeout(timer);
    };
  }, [selectedEncounter, viewRegion, visibleEncounters]);

  async function moveToMyLocation() {
    setIsLocating(true);

    try {
      // 현재 위치로 이동하기 위해 위치 권한을 요청합니다.
      const { status } = await Location.requestForegroundPermissionsAsync();

      if (status !== 'granted') {
        Alert.alert(
          '위치 권한 필요',
          '현재 위치로 이동하려면 휴대폰 설정에서 위치 권한을 허용해주세요.'
        );
        return;
      }

      const location = await Location.getCurrentPositionAsync({
        accuracy: Location.Accuracy.Balanced,
      });

      mapRef.current?.animateToRegion(
        {
          latitude: location.coords.latitude,
          longitude: location.coords.longitude,
          latitudeDelta: 0.03,
          longitudeDelta: 0.03,
        },
        500
      );
    } catch (error) {
      const message = error instanceof Error ? error.message : '현재 위치를 가져오지 못했습니다.';
      Alert.alert('위치 오류', message);
    } finally {
      setIsLocating(false);
    }
  }

  function selectFilter(nextFilter: FilterType) {
    setActiveFilter(nextFilter);

    if (nextFilter !== 'language') {
      setSelectedLanguageCode(null);
    }
  }

  function moveToEncounter(encounter: Encounter) {
    setSelectedEncounter(encounter);

    if (encounter.latitude === null || encounter.longitude === null) {
      return;
    }

    const region = {
      latitude: encounter.latitude,
      longitude: encounter.longitude,
      latitudeDelta: 0.03,
      longitudeDelta: 0.03,
    };
    setViewRegion(region);
    setStartRegion(region);
    setIsMapExpanded(true);
    mapRef.current?.animateToRegion(region, 450);
  }

  function confirmDeleteSelectedEncounter() {
    if (!selectedEncounter) {
      return;
    }
    const encounterId = selectedEncounter.id;
    confirmDestructiveAction({
      title: t('encounter.delete_confirm_title'),
      message: t('encounter.delete_confirm_body'),
      confirmLabel: t('encounter.delete'),
      cancelLabel: t('common.cancel'),
      onConfirm: () => {
        void (async () => {
          setIsDeleting(true);
          try {
            await deleteEncounterRecord(encounterId);
            setSelectedEncounter(null);
            setViewRegion(null);
            await loadMapData();
          } catch (error) {
            const message =
              error instanceof Error ? error.message : t('encounter.delete_error');
            Alert.alert(t('encounter.delete'), message);
          } finally {
            setIsDeleting(false);
          }
        })();
      },
    });
  }

  function moveToHouseChurch(church: HouseChurchPin) {
    mapRef.current?.animateToRegion(
      {
        latitude: church.latitude,
        longitude: church.longitude,
        latitudeDelta: 0.03,
        longitudeDelta: 0.03,
      },
      450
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

  function formatMeetingLabel(day: string | null, time: string | null) {
    const dayPart = day?.trim() || '요일 미정';
    const timePart = time?.trim() || '시간 미정';
    return `${dayPart} · ${timePart}`;
  }

  /** 목장 등록일을 짧게 표시 */
  function formatRegisteredDate(value: string | null) {
    if (!value) {
      return '-';
    }
    return new Intl.DateTimeFormat('ko-KR', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
    }).format(new Date(value));
  }

  function closeAdminSheet() {
    setSelectedAdminCode(null);
  }

  const focusAmphoeCenter = focusAmpCode ? getAmphoeCentroid(focusAmpCode) : null;
  const dashboardFocus = Array.isArray(params.focus) ? params.focus[0] : params.focus;
  const recordStart = latestRecordStartPoint(countryEncountersForStart, countryHousesForStart);
  const recordStartRegion = recordStart
    ? regionAround(recordStart.latitude, recordStart.longitude)
    : null;
  const initialRegion = focusAmphoeCenter
    ? {
        latitude: focusAmphoeCenter.latitude,
        longitude: focusAmphoeCenter.longitude,
        latitudeDelta: 0.18,
        longitudeDelta: 0.18,
      }
    : dashboardFocus === 'admin' && layerViewRegion
      ? layerViewRegion
      : boundaryMode !== 'off' && layerViewRegion
        ? layerViewRegion
        : startRegion ?? recordStartRegion ?? coveredAdminRegion;
  const cameraRegion = viewRegion ?? initialRegion;
  const bottomScrollPadding = Math.max(insets.bottom + 110, 130);

  /** Expo Go OSM 폴백용 마커 */
  const osmMarkers = useMemo(() => {
    const encounterMarkers = visibleEncounters
      .filter((row) => row.latitude != null && row.longitude != null)
      .map((row) => ({
        id: `e-${row.id}`,
        latitude: row.latitude as number,
        longitude: row.longitude as number,
        color: responseMeta[row.response_type].color,
        title: getDisplayName(row, t('privacy.no_name')),
        subtitle: `${responseMeta[row.response_type].label} · ${row.language_name} · ${row.gospel_step_reached}${t('map.step_of_six')}`,
        icon: 'circle' as const,
      }));

    const houseMarkers = showHousePins
      ? countryHousePins.map((church) => ({
          id: `h-${church.id}`,
          latitude: church.latitude,
          longitude: church.longitude,
          color: HOUSE_CHURCH_PIN_COLOR,
          title: church.name,
          subtitle: formatMeetingLabel(church.meetingDay, church.meetingTime),
          icon: 'plus' as const,
        }))
      : [];

    return [...encounterMarkers, ...houseMarkers];
  }, [countryHousePins, responseMeta, showHousePins, t, visibleEncounters]);

  const osmGeoJson = useMemo(() => {
    if (!useOsmMapFallback || boundaryMode === 'off') {
      return null;
    }
    try {
      return JSON.stringify(getAdminFeatureCollection(mapCountry));
    } catch {
      return null;
    }
  }, [boundaryMode, mapCountry]);

  /** 개척 현황 요약(목장 수 기준) */
  const plantingSummary = useMemo(() => {
    const counts = Object.values(countryAmpHouseCounts);
    let withChurch = 0;
    let planting = 0;
    counts.forEach((n) => {
      if (n >= 1) withChurch += 1;
      if (n === 1) planting += 1;
    });
    return {
      encounterTotal: filterForMapCountry(encounters, mapCountry).length,
      houseTotal: countryHouseRecords.length,
      amphoeWithChurch: withChurch,
      amphoePlanting: planting,
    };
  }, [countryAmpHouseCounts, countryHouseRecords.length, encounters, mapCountry]);

  /** 네이티브 MapView 레이어(폴리곤·핀·개척 배지) — 컴팩트/확장 공용 */
  function renderMapLayers() {
    return (
      <>
        {isMapReady
          ? displayedAdminPolygons.map((piece) => {
              const isSelected = selectedAdminCode === piece.code;
              // 군 보기 + 최근 30일 개척 → 금색 굵은 테두리
              const badgeKind =
                boundaryMode === 'amphoe'
                  ? getBreakthroughBadgeKind(breakthroughByAmp[piece.code]?.breakthrough_at)
                  : 'none';
              const isRecentBreakthrough = badgeKind === 'recent';
              return (
                <Polygon
                  // fillColor·강조가 바뀌면 remount되도록 key에 포함합니다.
                  key={`${piece.key}-${piece.fillColor}-${badgeKind}-${showRecentBreakthroughOnly}`}
                  coordinates={piece.coordinates}
                  holes={piece.holes}
                  fillColor={piece.fillColor}
                  strokeColor={
                    isSelected ? colors.ink : isRecentBreakthrough ? colors.gold : '#666666'
                  }
                  strokeWidth={isSelected || isRecentBreakthrough ? 2.5 : 1}
                  tappable
                  onPress={() => setSelectedAdminCode(piece.code)}
                />
              );
            })
          : null}

        {/* 군(Amphoe) 보기일 때만 폴리곤 위에 ⭐ 배지 */}
        {isMapReady && boundaryMode === 'amphoe'
          ? breakthroughBadges.map((badge) => (
              <Marker
                key={`breakthrough-${badge.amp_code}-${badge.kind}`}
                coordinate={badge.coordinate}
                anchor={{ x: 0.5, y: 0.5 }}
                tracksViewChanges={false}
                onPress={() => setSelectedAdminCode(badge.amp_code)}
              >
                <View
                  style={[
                    styles.breakthroughBadge,
                    badge.kind === 'recent'
                      ? styles.breakthroughBadgeRecent
                      : styles.breakthroughBadgePast,
                  ]}
                >
                  <Text
                    style={[
                      styles.breakthroughBadgeStar,
                      badge.kind === 'recent' ? styles.breakthroughBadgeStarRecent : null,
                    ]}
                  >
                    ⭐
                  </Text>
                </View>
              </Marker>
            ))
          : null}

        {visibleEncounters.map((encounter) => (
          <Marker
            key={`encounter-${encounter.id}`}
            coordinate={{
              latitude: encounter.latitude ?? defaultRegion.latitude,
              longitude: encounter.longitude ?? defaultRegion.longitude,
            }}
            anchor={{ x: 0.5, y: 0.5 }}
            tracksViewChanges={false}
            title={getDisplayName(encounter, t('privacy.no_name'))}
            description={`${responseMeta[encounter.response_type].label} · ${encounter.language_name} · ${encounter.gospel_step_reached}단계`}
            onPress={() => setSelectedEncounter(encounter)}
          >
            <View
              style={[
                styles.encounterDot,
                { backgroundColor: responseMeta[encounter.response_type].color },
                selectedEncounter?.id === encounter.id ? styles.encounterDotSelected : null,
              ]}
            />
          </Marker>
        ))}

        {showHousePins
          ? countryHousePins.map((church) => (
              <Marker
                key={`house-${church.id}`}
                coordinate={{
                  latitude: church.latitude,
                  longitude: church.longitude,
                }}
                anchor={{ x: 0.5, y: 0.5 }}
                tracksViewChanges={false}
                onPress={() => moveToHouseChurch(church)}
              >
                <View style={styles.housePlusWrap}>
                  <Text style={styles.housePlusText}>+</Text>
                </View>
                <Callout>
                  <View style={styles.calloutBox}>
                    <Text style={styles.calloutTitle}>{church.name}</Text>
                    <Text style={styles.calloutLine}>
                      {formatMeetingLabel(church.meetingDay, church.meetingTime)}
                    </Text>
                    <Text style={styles.calloutLine}>
                      {church.locationAddress?.trim() || t('map.address_missing')}
                    </Text>
                  </View>
                </Callout>
              </Marker>
            ))
          : null}
      </>
    );
  }

  /** 지도 본체(OSM 폴백 또는 네이티브 MapView) */
  function renderMapBody(options: { expanded: boolean }) {
    const { expanded } = options;

    if (useOsmMapFallback) {
      return (
        <ExpoGoOsmMap
          latitude={cameraRegion.latitude}
          longitude={cameraRegion.longitude}
          latitudeDelta={cameraRegion.latitudeDelta}
          longitudeDelta={cameraRegion.longitudeDelta}
          markers={osmMarkers}
          geoJson={osmGeoJson}
          ampHouseCounts={countryAmpHouseCounts}
          boundaryMode={boundaryMode}
          breakthroughByAmp={boundaryMode === 'amphoe' ? breakthroughAtByAmp : {}}
          dimNonBreakthrough={boundaryMode === 'amphoe' && showRecentBreakthroughOnly}
          breakthroughBadges={
            boundaryMode === 'amphoe'
              ? breakthroughBadges.map((badge) => ({
                  amp_code: badge.amp_code,
                  latitude: badge.coordinate.latitude,
                  longitude: badge.coordinate.longitude,
                  kind: badge.kind,
                }))
              : []
          }
          selectedMarkerId={
            viewRegion && selectedEncounter ? `e-${selectedEncounter.id}` : null
          }
        />
      );
    }

    return (
      <MapView
        key={`native-map-${mapRemountKey}-${expanded ? 'full' : 'compact'}`}
        ref={mapRef}
        style={expanded ? styles.mapExpanded : styles.map}
        provider={mapProvider}
        initialRegion={cameraRegion}
        customMapStyle={Platform.OS === 'ios' ? lightMapStyle : undefined}
        loadingBackgroundColor={colors.paper}
        loadingEnabled
        loadingIndicatorColor={colors.gold}
        mapType="standard"
        userInterfaceStyle="light"
        moveOnMarkerPress={false}
        onMapReady={() => setIsMapReady(true)}
        showsUserLocation={!isExpoGo}
        showsMyLocationButton={false}
        scrollEnabled={expanded}
        zoomEnabled={expanded}
        rotateEnabled={expanded}
        pitchEnabled={expanded}
      >
        {renderMapLayers()}
      </MapView>
    );
  }

  function renderBoundaryLayerChips() {
    return (
      <View style={styles.boundaryToggleRow}>
        <Pressable
          onPress={() => selectBoundaryLayer('amphoe')}
          style={[
            styles.boundaryToggleChip,
            boundaryMode === 'amphoe' ? styles.boundaryToggleChipActive : null,
          ]}
        >
          <Text
            style={[
              styles.boundaryToggleText,
              boundaryMode === 'amphoe' ? styles.boundaryToggleTextActive : null,
            ]}
          >
            {t(mapCountryOption.unitKey)}
          </Text>
        </Pressable>
        <Pressable
          onPress={() => selectBoundaryLayer('province')}
          style={[
            styles.boundaryToggleChip,
            boundaryMode === 'province' ? styles.boundaryToggleChipActive : null,
          ]}
        >
          <Text
            style={[
              styles.boundaryToggleText,
              boundaryMode === 'province' ? styles.boundaryToggleTextActive : null,
            ]}
          >
            {t(mapCountryOption.parentKey)}
          </Text>
        </Pressable>
      </View>
    );
  }

  const shellHeader = (
    <View style={styles.header}>
      <Text style={styles.eyebrow}>TRACKING</Text>
      <Text style={styles.title}>{t('map.title')}</Text>
      <Text style={styles.description}>
        {showHousePins ? t('map.description_with_house') : t('map.description')}
      </Text>

      <Text style={styles.boundaryLayerLabel}>{t('map.boundary_layers')}</Text>
      {renderBoundaryLayerChips()}
      <Text style={styles.boundaryLayerHint}>{t('map.boundary_layer_hint')}</Text>

      {/* 군 보기일 때만: 개척 기록 없는 군을 흐리게 */}
      {boundaryMode === 'amphoe' ? (
        <Pressable
          onPress={() => setShowRecentBreakthroughOnly((prev) => !prev)}
          style={[
            styles.breakthroughFilterChip,
            showRecentBreakthroughOnly ? styles.breakthroughFilterChipActive : null,
          ]}
        >
          <Text
            style={[
              styles.breakthroughFilterText,
              showRecentBreakthroughOnly ? styles.breakthroughFilterTextActive : null,
            ]}
          >
            {showRecentBreakthroughOnly ? '⭐ ' : ''}
            {t('map.show_recent_breakthrough_only')}
          </Text>
        </Pressable>
      ) : null}
    </View>
  );

  return (
    <>
      <ScreenShell header={shellHeader} scrollable={false} contentPadding={18}>
        <View style={styles.bodyColumn}>
          {/* 컴팩트 지도 카드 — 짧은 화면에서는 아래 목록이 바로 보이게 줄입니다 */}
          {!isMapExpanded ? (
            <View style={[styles.mapCard, { height: compactMapHeight }]}>
              {renderMapBody({ expanded: false })}

              <Pressable
                onPress={() => {
                  setIsMapReady(useOsmMapFallback);
                  setIsMapExpanded(true);
                }}
                style={styles.expandMapButton}
                accessibilityLabel="지도 크게 보기"
              >
                <Text style={styles.expandMapButtonText}>🔍 {t('map.expand_map')}</Text>
              </Pressable>

              <Text style={styles.mapHintText}>{t('map.compact_hint')}</Text>

              {!useOsmMapFallback && !isMapReady ? (
                <View style={styles.mapLoadingOverlay}>
                  <ActivityIndicator color={colors.gold} />
                  <Text style={styles.mapLoadingTitle}>{t('map.preparing')}</Text>
                </View>
              ) : null}

              {!useOsmMapFallback ? (
                <Pressable
                  disabled={isLocating}
                  onPress={moveToMyLocation}
                  style={[styles.locationButton, isLocating ? styles.disabledButton : null]}
                >
                  {isLocating ? (
                    <ActivityIndicator color={colors.ink} />
                  ) : (
                    <Text style={styles.locationButtonText}>{t('map.my_location')}</Text>
                  )}
                </Pressable>
              ) : null}
            </View>
          ) : (
            <View style={[styles.mapCardPlaceholder, { height: compactMapHeight }]}>
              <Text style={styles.mapCardPlaceholderText}>전체 화면 지도를 보는 중…</Text>
            </View>
          )}

          {/* 지도 아래 스크롤 영역 */}
          <ScrollView
            style={styles.resultsScroll}
            contentContainerStyle={[styles.resultsContent, { paddingBottom: bottomScrollPadding }]}
            showsVerticalScrollIndicator
          >
            <View style={styles.legendCard}>
              <MapPinLegend showHousePins={showHousePins}>
                {boundaryMode !== 'off' ? (
                  <Text style={styles.legendItem}>🟥 {t('map.unreached')}</Text>
                ) : null}
                {boundaryMode === 'amphoe' ? (
                  <Text style={styles.legendItem}>🟨 {t('map.planting_started')}</Text>
                ) : null}
                {boundaryMode !== 'off' ? (
                  <Text style={styles.legendItem}>🟩 {t('map.reached')}</Text>
                ) : null}
                {boundaryMode === 'amphoe' ? (
                  <Text style={styles.legendItem}>⭐ {t('map.legend_breakthrough')}</Text>
                ) : null}
                {selectedAdminCode ? (
                  <Text style={styles.legendSelected}>선택: {selectedAdminCode}</Text>
                ) : null}
              </MapPinLegend>
            </View>

            <View style={styles.statsCard}>
              <Text style={styles.statsTitle}>개척 현황</Text>
              <Text style={styles.statsLine}>
                전도 기록 {plantingSummary.encounterTotal} · 목장 {plantingSummary.houseTotal}
              </Text>
              <Text style={styles.statsLine}>
                목장 있는 군 {plantingSummary.amphoeWithChurch}
                {boundaryMode === 'amphoe'
                  ? ` · 개척 중(목장 1) ${plantingSummary.amphoePlanting}`
                  : ''}
              </Text>
            </View>

            <View style={styles.filterArea}>
              <Text style={styles.filterSectionTitle}>{t('map.period_filter')}</Text>
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.filters}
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

              <Text style={styles.filterSectionTitle}>{t('map.display_filter')}</Text>
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.filters}
              >
                {filters.map((filter) => {
                  const isActive = activeFilter === filter.value;
                  const dotColor =
                    filter.value === 'all' || filter.value === 'language'
                      ? colors.gold
                      : responseMeta[filter.value].color;
                  const countText =
                    filter.value === 'language' ? languageOptions.length : filterCounts[filter.value];

                  return (
                    <Pressable
                      key={filter.value}
                      onPress={() => selectFilter(filter.value)}
                      style={[styles.filterChip, isActive ? styles.filterChipActive : null]}
                    >
                      <View style={[styles.filterDot, { backgroundColor: dotColor }]} />
                      <Text style={[styles.filterText, isActive ? styles.filterTextActive : null]}>
                        {filter.label} {countText}
                      </Text>
                    </Pressable>
                  );
                })}
              </ScrollView>

              {activeFilter === 'language' ? (
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  contentContainerStyle={styles.languageFilters}
                >
                  <Pressable
                    onPress={() => setSelectedLanguageCode(null)}
                    style={[
                      styles.languageChip,
                      selectedLanguageCode === null ? styles.languageChipActive : null,
                    ]}
                  >
                    <Text
                      style={[
                        styles.languageChipText,
                        selectedLanguageCode === null ? styles.languageChipTextActive : null,
                      ]}
                    >
                      {t('map.all_languages')}
                    </Text>
                  </Pressable>

                  {languageOptions.map((language) => (
                    <Pressable
                      key={language.code}
                      onPress={() => setSelectedLanguageCode(language.code)}
                      style={[
                        styles.languageChip,
                        selectedLanguageCode === language.code ? styles.languageChipActive : null,
                      ]}
                    >
                      <Text
                        style={[
                          styles.languageChipText,
                          selectedLanguageCode === language.code
                            ? styles.languageChipTextActive
                            : null,
                        ]}
                      >
                        {language.name}
                      </Text>
                    </Pressable>
                  ))}
                </ScrollView>
              ) : null}
            </View>

            {isLoading ? (
              <View style={styles.stateCard}>
                <ActivityIndicator color={colors.gold} />
                <Text style={styles.stateText}>{t('map.loading')}</Text>
              </View>
            ) : visibleEncounters.length === 0 ? (
              <View style={styles.stateCard}>
                <Text style={styles.emptyTitle}>{t('map.empty')}</Text>
                <Text style={styles.stateText}>
                  {periodFilter !== 'all' || activeFilter !== 'all' || selectedLanguageCode
                    ? t('map.empty_filtered')
                    : t('map.empty_help')}
                </Text>
              </View>
            ) : selectedEncounter ? (
              <View style={styles.detailCard}>
                <View style={styles.detailTop}>
                  <View
                    style={[
                      styles.responseTag,
                      { backgroundColor: responseMeta[selectedEncounter.response_type].color },
                    ]}
                  >
                    <Text style={styles.responseTagText}>
                      {responseMeta[selectedEncounter.response_type].label}
                    </Text>
                  </View>
                  <Text style={styles.detailDate}>
                    {formatDate(selectedEncounter.encountered_at)}
                  </Text>
                </View>

                <View style={styles.detailRow}>
                  <Text style={styles.detailLabel}>{t('privacy.alias_label')}</Text>
                  <Text style={styles.detailValue}>
                    {getDisplayName(selectedEncounter, t('privacy.no_name'))}
                  </Text>
                </View>
                <View style={styles.detailRow}>
                  <Text style={styles.detailLabel}>{t('map.language')}</Text>
                  <Text style={styles.detailValue}>{selectedEncounter.language_name}</Text>
                </View>
                <View style={styles.detailRow}>
                  <Text style={styles.detailLabel}>{t('map.step_reached')}</Text>
                  <Text style={styles.detailValue}>
                    {selectedEncounter.gospel_step_reached} / 6
                  </Text>
                </View>
                <View style={styles.detailRow}>
                  <Text style={styles.detailLabel}>{t('map.location')}</Text>
                  <Text style={styles.detailValue}>
                    {selectedEncounter.location_name || t('map.gps_location')}
                  </Text>
                </View>

                {selectedEncounter.notes ? (
                  <Text style={styles.noteText}>{selectedEncounter.notes}</Text>
                ) : (
                  <Text style={styles.noteText}>{t('map.no_notes')}</Text>
                )}

                <View style={styles.detailActions}>
                  <Pressable
                    onPress={() => router.push(`/encounter/${selectedEncounter.id}`)}
                    style={styles.detailButton}
                  >
                    <Text style={styles.detailButtonText}>{t('map.view_detail')}</Text>
                  </Pressable>
                  <Pressable
                    disabled={isDeleting}
                    onPress={confirmDeleteSelectedEncounter}
                    style={[styles.deleteButton, isDeleting ? styles.deleteButtonDisabled : null]}
                  >
                    {isDeleting ? (
                      <ActivityIndicator color="#ffffff" />
                    ) : (
                      <Text style={styles.deleteButtonText}>{t('encounter.delete')}</Text>
                    )}
                  </Pressable>
                </View>
              </View>
            ) : null}

            <Text style={styles.regionListTitle}>지역별 목록</Text>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.list}
            >
              {visibleEncounters.map((encounter) => (
                <Pressable
                  key={encounter.id}
                  onPress={() => moveToEncounter(encounter)}
                  style={[
                    styles.miniCard,
                    selectedEncounter?.id === encounter.id ? styles.miniCardSelected : null,
                  ]}
                >
                  <View
                    style={[
                      styles.miniDot,
                      { backgroundColor: responseMeta[encounter.response_type].color },
                    ]}
                  />
                  <Text style={styles.miniTitle}>
                    {getDisplayName(encounter, t('privacy.no_name'))}
                  </Text>
                  <Text style={styles.miniText}>
                    {responseMeta[encounter.response_type].label} · {encounter.language_name}
                  </Text>
                </Pressable>
              ))}
            </ScrollView>
          </ScrollView>
        </View>
      </ScreenShell>

      {/* 전체 화면 지도 모달 */}
      <Modal
        visible={isMapExpanded}
        animationType="slide"
        presentationStyle="fullScreen"
        onRequestClose={() => setIsMapExpanded(false)}
      >
        <View style={styles.expandedRoot}>
          {renderMapBody({ expanded: true })}

          <View style={[styles.expandedLayerBar, { top: Math.max(insets.top, 12) + 8 }]}>
            {renderBoundaryLayerChips()}
          </View>

          <Pressable
            onPress={() => {
              setIsMapExpanded(false);
              setIsMapReady(useOsmMapFallback);
            }}
            style={[styles.expandedCloseButton, { top: Math.max(insets.top, 12) + 8 }]}
            accessibilityLabel="닫기"
          >
            <Text style={styles.expandedCloseButtonText}>✕ 닫기</Text>
          </Pressable>

          {!useOsmMapFallback ? (
            <Pressable
              disabled={isLocating}
              onPress={moveToMyLocation}
              style={[
                styles.expandedLocationButton,
                { bottom: Math.max(insets.bottom, 16) + 12 },
                isLocating ? styles.disabledButton : null,
              ]}
            >
              {isLocating ? (
                <ActivityIndicator color={colors.ink} />
              ) : (
                <Text style={styles.locationButtonText}>{t('map.my_location')}</Text>
              )}
            </Pressable>
          ) : null}

          {!useOsmMapFallback && !isMapReady ? (
            <View style={styles.mapLoadingOverlay}>
              <ActivityIndicator color={colors.gold} />
              <Text style={styles.mapLoadingTitle}>{t('map.preparing')}</Text>
            </View>
          ) : null}
        </View>
      </Modal>

      {/* 행정구역 Polygon 탭 → 하단 바텀시트 */}
      <Modal
        visible={selectedAdminCode != null}
        transparent
        animationType="slide"
        onRequestClose={closeAdminSheet}
      >
        <View style={styles.sheetBackdrop}>
          <Pressable style={styles.sheetDismissArea} onPress={closeAdminSheet} />
          <View style={[styles.sheetCard, { paddingBottom: Math.max(insets.bottom, 16) }]}>
            <View style={styles.sheetHandle} />

            {boundaryMode === 'amphoe' && selectedAmphoeDetail ? (
              <ScrollView
                style={styles.sheetScroll}
                contentContainerStyle={styles.sheetScrollContent}
                showsVerticalScrollIndicator={false}
              >
                <Text style={styles.sheetTitle}>
                  {selectedAmphoeDetail.info.amp_th || selectedAmphoeDetail.info.amp_en}
                </Text>
                <Text style={styles.sheetSubtitle}>
                  {selectedAmphoeDetail.info.amp_en}
                  {selectedAmphoeDetail.info.amp_th && selectedAmphoeDetail.info.amp_en
                    ? ` · ${selectedAmphoeDetail.info.amp_th}`
                    : ''}
                </Text>

                <Text style={styles.sheetMetaLabel}>{t('map.province_label')}</Text>
                <Text style={styles.sheetMetaValue}>
                  {selectedAmphoeDetail.info.pro_th || selectedAmphoeDetail.info.pro_en}
                  {selectedAmphoeDetail.info.pro_en
                    ? ` / ${selectedAmphoeDetail.info.pro_en}`
                    : ''}
                </Text>

                {/* 최초 개척일 (area_breakthroughs.breakthrough_at) */}
                {selectedBreakthroughLabel ? (
                  <Text style={styles.sheetBreakthroughText}>{selectedBreakthroughLabel}</Text>
                ) : null}

                <View style={styles.sheetStatRow}>
                  <View style={styles.sheetStatBox}>
                    <Text style={styles.sheetStatLabel}>{t('map.house_church_count')}</Text>
                    <Text style={styles.sheetStatValue}>
                      {selectedAmphoeDetail.churches.length}
                    </Text>
                  </View>
                  <View style={styles.sheetStatBox}>
                    <Text style={styles.sheetStatLabel}>{t('map.encounter_count')}</Text>
                    <Text style={styles.sheetStatValue}>
                      {selectedAmphoeDetail.encounterCount}
                    </Text>
                  </View>
                </View>

                <Text style={styles.sheetSectionTitle}>{t('map.house_church_list')}</Text>
                {selectedAmphoeDetail.churches.length === 0 ? (
                  <Text style={styles.sheetEmptyText}>{t('map.no_house_church_yet')}</Text>
                ) : (
                  selectedAmphoeDetail.churches.map((church) => (
                    <View key={church.id} style={styles.sheetListRow}>
                      <Text style={styles.sheetListTitle}>{church.name}</Text>
                      <Text style={styles.sheetListMeta}>
                        {t('map.registered_at')}: {formatRegisteredDate(church.createdAt)}
                      </Text>
                    </View>
                  ))
                )}
              </ScrollView>
            ) : null}

            {boundaryMode === 'province' && selectedProvinceDetail ? (
              <ScrollView
                style={styles.sheetScroll}
                contentContainerStyle={styles.sheetScrollContent}
                showsVerticalScrollIndicator={false}
              >
                <Text style={styles.sheetTitle}>
                  {selectedProvinceDetail.info.pro_th || selectedProvinceDetail.info.pro_en}
                </Text>
                <Text style={styles.sheetSubtitle}>
                  {selectedProvinceDetail.info.pro_en}
                  {selectedProvinceDetail.info.pro_th && selectedProvinceDetail.info.pro_en
                    ? ` · ${selectedProvinceDetail.info.pro_th}`
                    : ''}
                </Text>

                <View style={styles.sheetStatRow}>
                  <View style={styles.sheetStatBox}>
                    <Text style={styles.sheetStatLabel}>{t('map.house_church_count')}</Text>
                    <Text style={styles.sheetStatValue}>{selectedProvinceDetail.houseCount}</Text>
                  </View>
                  <View style={styles.sheetStatBox}>
                    <Text style={styles.sheetStatLabel}>{t('map.encounter_count')}</Text>
                    <Text style={styles.sheetStatValue}>
                      {selectedProvinceDetail.encounterCount}
                    </Text>
                  </View>
                </View>

                <Text style={styles.sheetSectionTitle}>{t('map.amphoe_summary')}</Text>
                {selectedProvinceDetail.amphoes.map((amphoe) => (
                  <View key={amphoe.amp_code} style={styles.sheetListRow}>
                    <Text style={styles.sheetListTitle}>
                      {amphoe.amp_th || amphoe.amp_en}
                      {amphoe.amp_en ? ` (${amphoe.amp_en})` : ''}
                    </Text>
                    <Text style={styles.sheetListMeta}>
                      {t('map.house_church_count')}: {amphoe.houseCount}
                    </Text>
                  </View>
                ))}
              </ScrollView>
            ) : null}

            {!selectedAmphoeDetail && !selectedProvinceDetail ? (
              <Text style={styles.sheetEmptyText}>{t('map.area_not_covered')}</Text>
            ) : null}

            <Pressable onPress={closeAdminSheet} style={styles.sheetCloseButton}>
              <Text style={styles.sheetCloseButtonText}>{t('common.close')}</Text>
            </Pressable>
          </View>
        </View>
      </Modal>
    </>
  );
}


/** locales 템플릿의 {{year}} 등을 치환합니다. */
function fillTemplate(template: string, values: Record<string, string | number>) {
  return Object.entries(values).reduce(
    (text, [key, value]) => text.replaceAll(`{{${key}}}`, String(value)),
    template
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
  gold: '#d4a843',
  muted: '#6b7180',
  line: 'rgba(26,31,46,0.08)',
  white: '#ffffff',
  houseBlue: HOUSE_CHURCH_PIN_COLOR,
};

const styles = StyleSheet.create({
  header: {
    paddingHorizontal: 4,
    paddingTop: 10,
    paddingBottom: 10,
  },
  bodyColumn: {
    flex: 1,
  },
  eyebrow: {
    color: colors.gold,
    fontSize: 12,
    fontWeight: '900',
    letterSpacing: 1.8,
    marginBottom: 7,
  },
  title: {
    color: colors.ink,
    fontSize: 28,
    fontWeight: '900',
    letterSpacing: -0.9,
  },
  description: {
    marginTop: 8,
    color: colors.muted,
    fontSize: 14,
    lineHeight: 21,
  },
  boundaryLayerLabel: {
    marginTop: 12,
    color: colors.ink,
    fontSize: 12,
    fontWeight: '800',
  },
  boundaryToggleRow: {
    marginTop: 8,
    flexDirection: 'row',
    gap: 8,
  },
  boundaryLayerHint: {
    marginTop: 6,
    color: colors.muted,
    fontSize: 12,
    lineHeight: 18,
    fontWeight: '600',
  },
  boundaryToggleChip: {
    borderRadius: 999,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.white,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  boundaryToggleChipActive: {
    borderColor: colors.gold,
    backgroundColor: 'rgba(212,168,67,0.16)',
  },
  boundaryToggleText: {
    color: colors.muted,
    fontSize: 12,
    fontWeight: '800',
  },
  boundaryToggleTextActive: {
    color: colors.ink,
  },
  breakthroughFilterChip: {
    marginTop: 10,
    alignSelf: 'flex-start',
    borderRadius: 999,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.white,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  breakthroughFilterChipActive: {
    borderColor: colors.gold,
    backgroundColor: 'rgba(212,168,67,0.18)',
  },
  breakthroughFilterText: {
    color: colors.muted,
    fontSize: 12,
    fontWeight: '800',
  },
  breakthroughFilterTextActive: {
    color: colors.ink,
  },
  breakthroughBadge: {
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 999,
    backgroundColor: colors.white,
  },
  breakthroughBadgePast: {
    width: 22,
    height: 22,
    borderWidth: 1,
    borderColor: '#c9cdd6',
  },
  breakthroughBadgeRecent: {
    width: 30,
    height: 30,
    borderWidth: 2.5,
    borderColor: colors.gold,
    backgroundColor: '#fff8e6',
    shadowColor: colors.gold,
    shadowOpacity: 0.85,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 0 },
    elevation: 4,
  },
  breakthroughBadgeStar: {
    fontSize: 12,
    lineHeight: 14,
  },
  breakthroughBadgeStarRecent: {
    fontSize: 15,
    lineHeight: 17,
  },
  sheetBreakthroughText: {
    marginTop: 10,
    marginBottom: 4,
    color: colors.gold,
    fontSize: 14,
    fontWeight: '800',
  },
  /** 컴팩트 지도 카드 (높이는 getCompactMapCardHeight로 지정) */
  mapCard: {
    borderRadius: 12,
    // Android MapView는 부모 overflow:'hidden'이면 타일이 검정으로 남는 경우가 많습니다.
    overflow: Platform.OS === 'ios' ? 'hidden' : 'visible',
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: '#dce8d6',
    position: 'relative',
    marginBottom: 12,
  },
  mapCardPlaceholder: {
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: 'rgba(26,31,46,0.04)',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 12,
  },
  mapCardPlaceholderText: {
    color: colors.muted,
    fontSize: 13,
    fontWeight: '700',
  },
  map: {
    width: '100%',
    height: '100%',
    borderRadius: Platform.OS === 'ios' ? 12 : 0,
  },
  mapExpanded: {
    ...StyleSheet.absoluteFill,
  },
  expandMapButton: {
    position: 'absolute',
    top: 10,
    right: 10,
    zIndex: 20,
    borderRadius: 999,
    backgroundColor: 'rgba(26,31,46,0.88)',
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  expandMapButtonText: {
    color: colors.white,
    fontSize: 12,
    fontWeight: '800',
  },
  mapHintText: {
    position: 'absolute',
    left: 12,
    bottom: 58,
    zIndex: 15,
    color: colors.ink,
    fontSize: 11,
    fontWeight: '700',
    backgroundColor: 'rgba(255,255,255,0.88)',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
    overflow: 'hidden',
  },
  expandedRoot: {
    flex: 1,
    backgroundColor: colors.paper,
  },
  expandedLayerBar: {
    position: 'absolute',
    left: 14,
    right: 96,
    zIndex: 30,
    backgroundColor: 'rgba(255,255,255,0.94)',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: colors.line,
    paddingHorizontal: 8,
    paddingBottom: 8,
  },
  expandedCloseButton: {
    position: 'absolute',
    right: 14,
    zIndex: 30,
    borderRadius: 999,
    backgroundColor: 'rgba(26,31,46,0.9)',
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  expandedCloseButtonText: {
    color: colors.white,
    fontSize: 14,
    fontWeight: '800',
  },
  expandedLocationButton: {
    position: 'absolute',
    right: 14,
    zIndex: 30,
    borderRadius: 999,
    backgroundColor: colors.white,
    borderWidth: 1,
    borderColor: colors.line,
    paddingHorizontal: 14,
    paddingVertical: 10,
    minWidth: 110,
    alignItems: 'center',
  },
  legendCard: {
    backgroundColor: colors.white,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: colors.line,
    paddingHorizontal: 14,
    paddingVertical: 12,
    marginBottom: 10,
    gap: 4,
  },
  statsCard: {
    backgroundColor: colors.white,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: colors.line,
    paddingHorizontal: 14,
    paddingVertical: 12,
    marginBottom: 10,
  },
  statsTitle: {
    color: colors.ink,
    fontSize: 14,
    fontWeight: '900',
    marginBottom: 6,
  },
  statsLine: {
    color: colors.muted,
    fontSize: 13,
    fontWeight: '700',
    lineHeight: 20,
  },
  regionListTitle: {
    color: colors.ink,
    fontSize: 14,
    fontWeight: '900',
    marginBottom: 8,
    marginTop: 4,
  },
  mapRetryButton: {
    marginTop: 12,
    borderRadius: 12,
    backgroundColor: colors.ink,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  mapRetryButtonText: {
    color: colors.white,
    fontSize: 13,
    fontWeight: '900',
  },
  /** 파란색 플러스 커스텀 마커 (가정교회) */
  housePlusWrap: {
    width: 26,
    height: 26,
    borderRadius: 6,
    backgroundColor: colors.houseBlue,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    borderColor: colors.white,
    shadowColor: '#000000',
    shadowOpacity: 0.25,
    shadowRadius: 4,
    shadowOffset: { width: 0, height: 2 },
    elevation: 4,
  },
  housePlusText: {
    color: colors.white,
    fontSize: 18,
    fontWeight: '900',
    lineHeight: 20,
    marginTop: -1,
  },
  encounterDot: {
    width: 16,
    height: 16,
    borderRadius: 8,
    borderWidth: 2,
    borderColor: colors.white,
  },
  encounterDotSelected: {
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 3,
    borderColor: colors.ink,
  },
  calloutBox: {
    minWidth: 160,
    maxWidth: 220,
    padding: 8,
  },
  calloutTitle: {
    color: colors.ink,
    fontSize: 14,
    fontWeight: '900',
    marginBottom: 4,
  },
  calloutLine: {
    color: colors.muted,
    fontSize: 12,
    lineHeight: 17,
  },
  /** 좌측 상단 범례 */
  legend: {
    position: 'absolute',
    left: 12,
    top: 12,
    backgroundColor: 'rgba(255,255,255,0.94)',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.line,
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  legendTitle: {
    color: colors.ink,
    fontSize: 11,
    fontWeight: '900',
    marginBottom: 4,
  },
  legendItem: {
    color: colors.ink,
    fontSize: 12,
    fontWeight: '700',
    lineHeight: 18,
  },
  legendSelected: {
    marginTop: 4,
    color: colors.gold,
    fontSize: 11,
    fontWeight: '800',
  },
  sheetBackdrop: {
    flex: 1,
    justifyContent: 'flex-end',
    backgroundColor: 'rgba(26,31,46,0.35)',
  },
  sheetDismissArea: {
    flex: 1,
  },
  sheetCard: {
    maxHeight: '72%',
    backgroundColor: colors.white,
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    paddingHorizontal: 18,
    paddingTop: 10,
    borderWidth: 1,
    borderColor: colors.line,
  },
  sheetHandle: {
    alignSelf: 'center',
    width: 44,
    height: 4,
    borderRadius: 999,
    backgroundColor: 'rgba(26,31,46,0.16)',
    marginBottom: 12,
  },
  sheetScroll: {
    maxHeight: 420,
  },
  sheetScrollContent: {
    paddingBottom: 8,
  },
  sheetTitle: {
    color: colors.ink,
    fontSize: 22,
    fontWeight: '900',
    letterSpacing: -0.4,
  },
  sheetSubtitle: {
    marginTop: 4,
    color: colors.muted,
    fontSize: 14,
    fontWeight: '700',
  },
  sheetMetaLabel: {
    marginTop: 14,
    color: colors.muted,
    fontSize: 12,
    fontWeight: '800',
  },
  sheetMetaValue: {
    marginTop: 4,
    color: colors.ink,
    fontSize: 15,
    fontWeight: '800',
  },
  sheetStatRow: {
    marginTop: 14,
    flexDirection: 'row',
    gap: 10,
  },
  sheetStatBox: {
    flex: 1,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.paper,
    paddingHorizontal: 12,
    paddingVertical: 12,
  },
  sheetStatLabel: {
    color: colors.muted,
    fontSize: 12,
    fontWeight: '800',
  },
  sheetStatValue: {
    marginTop: 6,
    color: colors.ink,
    fontSize: 22,
    fontWeight: '900',
  },
  sheetSectionTitle: {
    marginTop: 18,
    marginBottom: 8,
    color: colors.ink,
    fontSize: 15,
    fontWeight: '900',
  },
  sheetEmptyText: {
    color: colors.muted,
    fontSize: 14,
    lineHeight: 21,
    fontWeight: '700',
    paddingVertical: 8,
  },
  sheetListRow: {
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.paper,
    paddingHorizontal: 12,
    paddingVertical: 10,
    marginBottom: 8,
  },
  sheetListTitle: {
    color: colors.ink,
    fontSize: 14,
    fontWeight: '900',
  },
  sheetListMeta: {
    marginTop: 4,
    color: colors.muted,
    fontSize: 12,
    fontWeight: '700',
  },
  sheetCloseButton: {
    marginTop: 10,
    borderRadius: 14,
    backgroundColor: colors.ink,
    alignItems: 'center',
    paddingVertical: 14,
  },
  sheetCloseButtonText: {
    color: colors.white,
    fontSize: 15,
    fontWeight: '900',
  },
  mapLoadingOverlay: {
    position: 'absolute',
    left: 16,
    right: 16,
    top: 16,
    borderRadius: 18,
    backgroundColor: 'rgba(255,255,255,0.94)',
    borderWidth: 1,
    borderColor: colors.line,
    padding: 16,
    alignItems: 'center',
    shadowColor: '#000000',
    shadowOpacity: 0.08,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 6 },
    elevation: 4,
  },
  mapLoadingTitle: {
    marginTop: 10,
    color: colors.ink,
    fontSize: 14,
    fontWeight: '900',
  },
  mapLoadingText: {
    marginTop: 6,
    color: colors.muted,
    fontSize: 12,
    lineHeight: 18,
    textAlign: 'center',
  },
  locationButton: {
    position: 'absolute',
    right: 14,
    bottom: 14,
    minHeight: 44,
    paddingHorizontal: 16,
    borderRadius: 14,
    backgroundColor: colors.white,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000000',
    shadowOpacity: 0.15,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 6 },
    elevation: 4,
  },
  locationButtonText: {
    color: colors.ink,
    fontSize: 13,
    fontWeight: '900',
  },
  filterArea: {
    paddingVertical: 14,
  },
  resultsScroll: {
    flex: 1,
  },
  resultsContent: {
    flexGrow: 1,
  },
  filterSectionTitle: {
    paddingHorizontal: 18,
    color: colors.ink,
    fontSize: 13,
    fontWeight: '900',
    marginBottom: 8,
  },
  filters: {
    paddingHorizontal: 18,
    paddingBottom: 12,
    gap: 8,
  },
  filterChip: {
    minHeight: 38,
    paddingHorizontal: 14,
    borderRadius: 30,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.white,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
  },
  filterChipActive: {
    backgroundColor: colors.ink,
    borderColor: colors.ink,
  },
  filterDot: {
    width: 9,
    height: 9,
    borderRadius: 5,
  },
  filterText: {
    color: colors.ink,
    fontSize: 13,
    fontWeight: '800',
  },
  filterTextActive: {
    color: colors.white,
  },
  languageFilters: {
    paddingHorizontal: 18,
    paddingTop: 10,
    gap: 8,
  },
  languageChip: {
    minHeight: 34,
    paddingHorizontal: 13,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.white,
    alignItems: 'center',
    justifyContent: 'center',
  },
  languageChipActive: {
    backgroundColor: colors.gold,
    borderColor: colors.gold,
  },
  languageChipText: {
    color: colors.ink,
    fontSize: 12,
    fontWeight: '800',
  },
  languageChipTextActive: {
    color: colors.ink,
  },
  stateCard: {
    marginHorizontal: 18,
    backgroundColor: colors.white,
    borderRadius: 18,
    padding: 18,
    borderWidth: 1,
    borderColor: colors.line,
    alignItems: 'center',
  },
  emptyTitle: {
    color: colors.ink,
    fontSize: 16,
    fontWeight: '900',
    marginBottom: 6,
  },
  stateText: {
    marginTop: 10,
    color: colors.muted,
    fontSize: 13,
    lineHeight: 20,
    textAlign: 'center',
  },
  detailCard: {
    marginHorizontal: 18,
    backgroundColor: colors.white,
    borderRadius: 20,
    padding: 18,
    borderWidth: 1,
    borderColor: colors.line,
    shadowColor: '#000000',
    shadowOpacity: 0.06,
    shadowRadius: 18,
    shadowOffset: { width: 0, height: 8 },
    elevation: 3,
  },
  detailTop: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 12,
  },
  responseTag: {
    paddingHorizontal: 11,
    paddingVertical: 5,
    borderRadius: 20,
  },
  responseTagText: {
    color: colors.white,
    fontSize: 12,
    fontWeight: '900',
  },
  detailDate: {
    marginLeft: 'auto',
    color: colors.muted,
    fontSize: 12,
    fontWeight: '700',
  },
  detailRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 8,
    borderBottomWidth: 1,
    borderBottomColor: colors.line,
  },
  detailLabel: {
    color: colors.muted,
    fontSize: 13,
  },
  detailValue: {
    color: colors.ink,
    fontSize: 13,
    fontWeight: '800',
  },
  noteText: {
    marginTop: 12,
    color: '#3c4254',
    fontSize: 13,
    lineHeight: 20,
    fontStyle: 'italic',
  },
  detailButton: {
    flex: 1,
    minHeight: 46,
    borderRadius: 14,
    backgroundColor: colors.ink,
    alignItems: 'center',
    justifyContent: 'center',
  },
  detailButtonText: {
    color: colors.white,
    fontSize: 14,
    fontWeight: '900',
  },
  detailActions: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 14,
  },
  deleteButton: {
    flex: 1,
    minHeight: 46,
    borderRadius: 14,
    backgroundColor: '#d84848',
    alignItems: 'center',
    justifyContent: 'center',
  },
  deleteButtonDisabled: {
    opacity: 0.6,
  },
  deleteButtonText: {
    color: colors.white,
    fontSize: 14,
    fontWeight: '900',
  },
  list: {
    paddingHorizontal: 18,
    paddingTop: 14,
    gap: 10,
  },
  miniCard: {
    width: 120,
    backgroundColor: colors.white,
    borderRadius: 16,
    padding: 14,
    borderWidth: 1,
    borderColor: colors.line,
  },
  miniCardSelected: {
    borderColor: colors.gold,
    borderWidth: 2,
  },
  miniDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
    marginBottom: 10,
  },
  miniTitle: {
    color: colors.ink,
    fontSize: 14,
    fontWeight: '900',
  },
  miniText: {
    marginTop: 3,
    color: colors.muted,
    fontSize: 12,
  },
  disabledButton: {
    opacity: 0.55,
  },
});
