// src/screens/MapScreen.tsx
// TRACKING(추적) 지도 화면입니다.
// - 전도 기록(encounters): 반응별 색상 핀
// - 목장(house_churches): 좌표가 있는 목장을 파란색 집 핀으로 표시
// - 태국 amphoe/province 경계 Polygon + 목장 수 색상(빨강/노랑/초록)
// - Polygon 탭 시 바텀시트로 군/도 상세(목장·전도 기록) 표시
// - 범례: 전도 기록 / 목장 / 미전도·개척·교회 있음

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
} from 'react-native';
import MapView, { Callout, Marker, Polygon, PROVIDER_GOOGLE, Region } from 'react-native-maps';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';

import { ExpoGoOsmMap } from '@/components/ExpoGoOsmMap';
import { hasFeature } from '@/config/features';
import { useLanguage } from '@/contexts/LanguageContext';
import {
  AdminBoundaryMode,
  buildAdminPolygonPieces,
  CHIANG_MAI_REGION,
  countHouseChurchesByAmpCode,
  getAmphoeInfo,
  getProvinceInfo,
  listAmphoesInProvince,
} from '@/lib/map-admin-polygons';
import { supabase } from '@/lib/supabase';
import thailandDistricts from '../../assets/geo/thailand_districts.json';

/** Expo Go에서는 앱 설정의 Google Maps 키가 적용되지 않습니다. */
const isExpoGo = Constants.appOwnership === 'expo';
/**
 * Expo Go + Android: Google Maps 타일이 자주 비어 있어 OSM WebView를 씁니다.
 * (Expo Go는 앱의 android.config.googleMaps.apiKey를 쓰지 않습니다.)
 */
const useExpoGoOsmFallback = isExpoGo && Platform.OS === 'android';
/** 개발 빌드/스토어 빌드(Android)에서만 Google provider를 강제합니다. */
const mapProvider =
  Platform.OS === 'android' && !isExpoGo ? PROVIDER_GOOGLE : undefined;

type ResponseType = 'accepted' | 'interested' | 'declined' | 'revisit';
type FilterType = 'all' | ResponseType | 'language';
type PeriodFilterType = 'all' | 'today' | 'week' | 'month';

type Encounter = {
  id: string;
  latitude: number | null;
  longitude: number | null;
  location_name: string | null;
  response_type: ResponseType;
  language_code: string;
  language_name: string;
  gospel_step_reached: number;
  notes: string | null;
  encountered_at: string;
  /** 태국 amphoe 코드 (지역 상세 시트용) */
  amp_code: string | null;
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
  const insets = useSafeAreaInsets();
  const { t } = useLanguage();
  /** 대시보드 개척 현황 카드에서 focus=admin 으로 진입할 때 사용 */
  const params = useLocalSearchParams<{ focus?: string | string[] }>();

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
  /** amp_code → 활성 목장 수 (폴리곤 색상용) */
  const [ampHouseCounts, setAmpHouseCounts] = useState<Record<string, number>>({});
  /** 군 단위 / 도 단위 경계 보기 */
  const [boundaryMode, setBoundaryMode] = useState<AdminBoundaryMode>('amphoe');
  /** 탭한 amphoe(amp_code) 또는 province(pro_code) — 있으면 바텀시트 표시 */
  const [selectedAdminCode, setSelectedAdminCode] = useState<string | null>(null);

  // 대시보드 → 지도: 지역 분석(군 Polygon) 모드로 맞춤
  useEffect(() => {
    const focus = Array.isArray(params.focus) ? params.focus[0] : params.focus;
    if (focus === 'admin') {
      setBoundaryMode('amphoe');
      setSelectedAdminCode(null);
    }
  }, [params.focus]);
  const [selectedEncounter, setSelectedEncounter] = useState<Encounter | null>(null);
  const [activeFilter, setActiveFilter] = useState<FilterType>('all');
  const [periodFilter, setPeriodFilter] = useState<PeriodFilterType>('all');
  const [selectedLanguageCode, setSelectedLanguageCode] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isLocating, setIsLocating] = useState(false);
  const [isMapReady, setIsMapReady] = useState(useExpoGoOsmFallback);
  /** Native MapView 재마운트용 (타일 로딩 실패 시) */
  const [mapRemountKey, setMapRemountKey] = useState(0);
  const showHousePins = hasFeature('houseChurchMapPins');

  // Expo Go가 아닌데 onMapReady가 안 오면 안내가 남도록 타임아웃
  useEffect(() => {
    if (useExpoGoOsmFallback || isMapReady) {
      return;
    }
    const timer = setTimeout(() => {
      setIsMapReady(true);
    }, 6000);
    return () => clearTimeout(timer);
  }, [isMapReady, mapRemountKey]);

  const mapBaseEncounters = useMemo(() => {
    return encounters.filter((encounter) => {
      const hasCoordinates = encounter.latitude !== null && encounter.longitude !== null;
      return hasCoordinates && isWithinPeriod(encounter.encountered_at, periodFilter);
    });
  }, [encounters, periodFilter]);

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
    () => buildAdminPolygonPieces(boundaryMode, ampHouseCounts),
    [ampHouseCounts, boundaryMode]
  );

  /** 선택된 amphoe 상세 (군 보기 모드) */
  const selectedAmphoeDetail = useMemo(() => {
    if (!selectedAdminCode || boundaryMode !== 'amphoe') {
      return null;
    }
    const info = getAmphoeInfo(selectedAdminCode);
    if (!info) {
      return null;
    }
    const churches = allHouseChurches.filter((church) => church.ampCode === selectedAdminCode);
    const encounterCount = encounters.filter(
      (encounter) => encounter.amp_code === selectedAdminCode
    ).length;
    return { info, churches, encounterCount };
  }, [allHouseChurches, boundaryMode, encounters, selectedAdminCode]);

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
      houseCount: ampHouseCounts[amphoe.amp_code] ?? 0,
    }));
    const houseCount = amphoes.reduce((sum, row) => sum + row.houseCount, 0);
    const encounterCount = encounters.filter((encounter) => {
      if (!encounter.amp_code) {
        return false;
      }
      return amphoes.some((amphoe) => amphoe.amp_code === encounter.amp_code);
    }).length;
    return { info, amphoes, houseCount, encounterCount };
  }, [ampHouseCounts, boundaryMode, encounters, selectedAdminCode]);

  /** 전도 기록 + 목장 핀 + amp_code 집계를 함께 불러옵니다. */
  const loadMapData = useCallback(async () => {
    setIsLoading(true);
    const showHousePins = hasFeature('houseChurchMapPins');

    try {
      const encounterPromise = supabase
        .from('encounters')
        .select(
          'id, latitude, longitude, location_name, response_type, language_code, language_name, gospel_step_reached, notes, encountered_at, amp_code'
        )
        .order('encountered_at', { ascending: false });

      // 핀용 좌표 + 시트용 amp_code·등록일을 함께 가져옵니다.
      const churchPromise = supabase
        .from('house_churches')
        .select(
          'id, name, latitude, longitude, meeting_day, meeting_time, location_address, amp_code, created_at'
        )
        .eq('is_active', true);

      const [{ data: encounterData, error: encounterError }, { data: churchData, error: churchError }] =
        await Promise.all([encounterPromise, churchPromise]);

      if (encounterError) {
        throw encounterError;
      }
      if (churchError) {
        throw churchError;
      }

      const nextEncounters = ((encounterData ?? []) as Record<string, unknown>[]).map((row) => ({
        id: String(row.id),
        latitude: (row.latitude as number | null) ?? null,
        longitude: (row.longitude as number | null) ?? null,
        location_name: (row.location_name as string | null) ?? null,
        response_type: row.response_type as ResponseType,
        language_code: String(row.language_code ?? ''),
        language_name: String(row.language_name ?? ''),
        gospel_step_reached: Number(row.gospel_step_reached ?? 0),
        notes: (row.notes as string | null) ?? null,
        encountered_at: String(row.encountered_at ?? ''),
        amp_code: (row.amp_code as string | null) ?? null,
      }));
      const firstWithLocation =
        nextEncounters.find((encounter) => encounter.latitude !== null && encounter.longitude !== null) ??
        null;

      setEncounters(nextEncounters);
      setSelectedEncounter(firstWithLocation);

      const churchRows = (churchData ?? []) as {
        id: string;
        name: string | null;
        latitude: number | null;
        longitude: number | null;
        meeting_day: string | null;
        meeting_time: string | null;
        location_address: string | null;
        amp_code: string | null;
        created_at: string | null;
      }[];

      // 클라이언트에서 amp_code별 목장 수 집계
      setAmpHouseCounts(countHouseChurchesByAmpCode(churchRows));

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
    } catch (error) {
      const message = error instanceof Error ? error.message : '지도 데이터를 불러오지 못했습니다.';
      Alert.alert('지도 오류', message);
    } finally {
      setIsLoading(false);
    }
  }, [t]);

  useFocusEffect(
    useCallback(() => {
      loadMapData();
    }, [loadMapData])
  );

  useEffect(() => {
    // 기록을 불러온 뒤 첫 GPS 기록이 있으면 지도 중심을 그 위치로 이동합니다.
    // 전도 기록이 없으면 첫 목장 좌표로 맞춥니다.
    const firstEncounterWithLocation = visibleEncounters[0];
    const firstHouse = houseChurches[0];

    if (!isMapReady) {
      return;
    }

    if (firstEncounterWithLocation?.latitude && firstEncounterWithLocation?.longitude) {
      mapRef.current?.animateToRegion(
        {
          latitude: firstEncounterWithLocation.latitude,
          longitude: firstEncounterWithLocation.longitude,
          latitudeDelta: 0.08,
          longitudeDelta: 0.08,
        },
        500
      );
      return;
    }

    if (firstHouse) {
      mapRef.current?.animateToRegion(
        {
          latitude: firstHouse.latitude,
          longitude: firstHouse.longitude,
          latitudeDelta: 0.08,
          longitudeDelta: 0.08,
        },
        500
      );
    }
  }, [houseChurches, isMapReady, visibleEncounters]);

  useEffect(() => {
    // 기간/반응/언어 필터가 바뀌면 선택된 상세 카드도 현재 보이는 기록 안에서 맞춥니다.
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
  }, [selectedEncounter, visibleEncounters]);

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

    mapRef.current?.animateToRegion(
      {
        latitude: encounter.latitude,
        longitude: encounter.longitude,
        latitudeDelta: 0.03,
        longitudeDelta: 0.03,
      },
      450
    );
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

  const firstEncounterWithLocation = visibleEncounters[0];
  const firstHouse = houseChurches[0];
  const initialRegion =
    firstEncounterWithLocation?.latitude && firstEncounterWithLocation?.longitude
      ? {
          latitude: firstEncounterWithLocation.latitude,
          longitude: firstEncounterWithLocation.longitude,
          latitudeDelta: 0.08,
          longitudeDelta: 0.08,
        }
      : firstHouse
        ? {
            latitude: firstHouse.latitude,
            longitude: firstHouse.longitude,
            latitudeDelta: 0.08,
            longitudeDelta: 0.08,
          }
        : defaultRegion;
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
        title: responseMeta[row.response_type].label,
        subtitle: `${row.language_name} · ${row.gospel_step_reached}${t('map.step_of_six')}`,
      }));

    const houseMarkers = showHousePins
      ? houseChurches.map((church) => ({
          id: `h-${church.id}`,
          latitude: church.latitude,
          longitude: church.longitude,
          color: HOUSE_CHURCH_PIN_COLOR,
          title: church.name,
          subtitle: formatMeetingLabel(church.meetingDay, church.meetingTime),
        }))
      : [];

    return [...encounterMarkers, ...houseMarkers];
  }, [houseChurches, responseMeta, showHousePins, t, visibleEncounters]);

  const osmGeoJson = useMemo(() => {
    if (!useExpoGoOsmFallback) {
      return null;
    }
    try {
      return JSON.stringify(thailandDistricts);
    } catch {
      return null;
    }
  }, []);

  return (
    <SafeAreaView style={styles.safeArea}>
      <View style={styles.header}>
        <Text style={styles.eyebrow}>TRACKING</Text>
        <Text style={styles.title}>{t('map.title')}</Text>
        <Text style={styles.description}>
          {showHousePins ? t('map.description_with_house') : t('map.description')}
        </Text>

        {/* 군(Amphoe) / 도(Province) 경계 보기 전환 */}
        <View style={styles.boundaryToggleRow}>
          <Pressable
            onPress={() => {
              setBoundaryMode('amphoe');
              setSelectedAdminCode(null);
            }}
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
              {t('map.view_amphoe')}
            </Text>
          </Pressable>
          <Pressable
            onPress={() => {
              setBoundaryMode('province');
              setSelectedAdminCode(null);
            }}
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
              {t('map.view_province')}
            </Text>
          </Pressable>
        </View>
      </View>

      {useExpoGoOsmFallback ? (
        <View style={styles.expoGoBanner}>
          <Text style={styles.expoGoBannerTitle}>Expo Go · OpenStreetMap</Text>
          <Text style={styles.expoGoBannerText}>
            Expo Go(Android)에서는 Google 지도 키가 적용되지 않아 OSM으로 표시합니다. 네이티브
            Google 지도는 development build(`npx expo run:android`)에서 확인하세요.
          </Text>
        </View>
      ) : null}

      <View style={styles.mapWrap}>
        {useExpoGoOsmFallback ? (
          <ExpoGoOsmMap
            latitude={initialRegion.latitude}
            longitude={initialRegion.longitude}
            latitudeDelta={initialRegion.latitudeDelta}
            longitudeDelta={initialRegion.longitudeDelta}
            markers={osmMarkers}
            geoJson={osmGeoJson}
          />
        ) : (
          <MapView
            key={`native-map-${mapRemountKey}`}
            ref={mapRef}
            style={styles.map}
            // Expo Go(Android)에서 PROVIDER_GOOGLE을 강제하면 타일이 검정으로 남는 경우가 많습니다.
            provider={mapProvider}
            initialRegion={initialRegion}
            // Android에서 customMapStyle이 타일 로딩을 깨뜨리는 경우가 있어 iOS만 적용합니다.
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
          >
            {/* 지도 타일이 준비된 뒤에만 경계 Polygon을 올려 검정 화면/버벅임을 줄입니다. */}
            {isMapReady
              ? adminPolygons.map((piece) => {
                  const isSelected = selectedAdminCode === piece.code;
                  return (
                    <Polygon
                      key={piece.key}
                      coordinates={piece.coordinates}
                      holes={piece.holes}
                      fillColor={piece.fillColor}
                      strokeColor={isSelected ? colors.ink : '#666666'}
                      strokeWidth={isSelected ? 2 : 1}
                      tappable
                      onPress={() => setSelectedAdminCode(piece.code)}
                    />
                  );
                })
              : null}

            {/* 전도 기록 마커 (반응별 색상) */}
            {visibleEncounters.map((encounter) => (
              <Marker
                key={`encounter-${encounter.id}`}
                coordinate={{
                  latitude: encounter.latitude ?? defaultRegion.latitude,
                  longitude: encounter.longitude ?? defaultRegion.longitude,
                }}
                pinColor={responseMeta[encounter.response_type].color}
                title={responseMeta[encounter.response_type].label}
                description={`${encounter.language_name} · ${encounter.gospel_step_reached}단계`}
                onPress={() => setSelectedEncounter(encounter)}
              />
            ))}

            {/* 목장 마커 — Expo Go에서는 커스텀 View 마커 대신 pinColor (타일 깨짐 방지) */}
            {showHousePins
              ? houseChurches.map((church) =>
                  isExpoGo ? (
                    <Marker
                      key={`house-${church.id}`}
                      coordinate={{
                        latitude: church.latitude,
                        longitude: church.longitude,
                      }}
                      pinColor={HOUSE_CHURCH_PIN_COLOR}
                      title={church.name}
                      description={formatMeetingLabel(church.meetingDay, church.meetingTime)}
                      onPress={() => moveToHouseChurch(church)}
                    />
                  ) : (
                    <Marker
                      key={`house-${church.id}`}
                      coordinate={{
                        latitude: church.latitude,
                        longitude: church.longitude,
                      }}
                      anchor={{ x: 0.5, y: 1 }}
                      onPress={() => moveToHouseChurch(church)}
                    >
                      <View style={styles.housePin}>
                        <Text style={styles.housePinEmoji}>🏠</Text>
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
                  )
                )
              : null}
          </MapView>
        )}

        {/* 지도 범례: 핀 + 행정구역 색상 */}
        <View style={styles.legend}>
          <Text style={styles.legendTitle}>{t('map.legend_title')}</Text>
          <Text style={styles.legendItem}>🔴 {t('map.legend_encounter')}</Text>
          {showHousePins ? (
            <Text style={styles.legendItem}>🔵 {t('map.legend_house_church')}</Text>
          ) : null}
          <Text style={styles.legendItem}>🟥 {t('map.unreached')}</Text>
          {boundaryMode === 'amphoe' ? (
            <Text style={styles.legendItem}>🟨 {t('map.planting_started')}</Text>
          ) : null}
          <Text style={styles.legendItem}>🟩 {t('map.reached')}</Text>
          {selectedAdminCode ? (
            <Text style={styles.legendSelected}>선택: {selectedAdminCode}</Text>
          ) : null}
        </View>

        {!useExpoGoOsmFallback && !isMapReady ? (
          <View style={styles.mapLoadingOverlay}>
            <ActivityIndicator color={colors.gold} />
            <Text style={styles.mapLoadingTitle}>{t('map.preparing')}</Text>
            <Text style={styles.mapLoadingText}>
              {isExpoGo
                ? '지도가 검게 보이면 앱을 종료한 뒤 QR을 다시 스캔해 주세요. Android는 development build가 필요할 수 있습니다.'
                : '화면이 계속 검정이면 Google Cloud Console에서 Maps SDK for Android 활성화와 API 키 제한을 확인해주세요.'}
            </Text>
            {isExpoGo ? (
              <Pressable
                onPress={() => {
                  setIsMapReady(false);
                  setMapRemountKey((value) => value + 1);
                }}
                style={styles.mapRetryButton}
              >
                <Text style={styles.mapRetryButtonText}>지도 다시 불러오기</Text>
              </Pressable>
            ) : null}
          </View>
        ) : null}

        {!useExpoGoOsmFallback ? (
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

      <ScrollView
        style={styles.resultsScroll}
        contentContainerStyle={[styles.resultsContent, { paddingBottom: bottomScrollPadding }]}
        showsVerticalScrollIndicator={false}
      >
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
                      selectedLanguageCode === language.code ? styles.languageChipTextActive : null,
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
              <Text style={styles.detailDate}>{formatDate(selectedEncounter.encountered_at)}</Text>
            </View>

            <View style={styles.detailRow}>
              <Text style={styles.detailLabel}>{t('map.language')}</Text>
              <Text style={styles.detailValue}>{selectedEncounter.language_name}</Text>
            </View>
            <View style={styles.detailRow}>
              <Text style={styles.detailLabel}>{t('map.step_reached')}</Text>
              <Text style={styles.detailValue}>{selectedEncounter.gospel_step_reached} / 6</Text>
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

            <Pressable
              onPress={() =>
                router.push({ pathname: '/encounter/[id]', params: { id: selectedEncounter.id } })
              }
              style={styles.detailButton}
            >
              <Text style={styles.detailButtonText}>{t('map.view_detail')}</Text>
            </Pressable>
          </View>
        ) : null}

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
              <Text style={styles.miniTitle}>{responseMeta[encounter.response_type].label}</Text>
              <Text style={styles.miniText}>{encounter.language_name}</Text>
            </Pressable>
          ))}
        </ScrollView>
      </ScrollView>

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
                {/* 군 이름 (태국어 + 영문) */}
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

                <View style={styles.sheetStatRow}>
                  <View style={styles.sheetStatBox}>
                    <Text style={styles.sheetStatLabel}>{t('map.house_church_count')}</Text>
                    <Text style={styles.sheetStatValue}>{selectedAmphoeDetail.churches.length}</Text>
                  </View>
                  <View style={styles.sheetStatBox}>
                    <Text style={styles.sheetStatLabel}>{t('map.encounter_count')}</Text>
                    <Text style={styles.sheetStatValue}>{selectedAmphoeDetail.encounterCount}</Text>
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

                {/* 도 안 군별 요약: 군 이름 / 목장 수 */}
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
  gold: '#d4a843',
  muted: '#6b7180',
  line: 'rgba(26,31,46,0.08)',
  white: '#ffffff',
  houseBlue: HOUSE_CHURCH_PIN_COLOR,
};

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: colors.paper,
  },
  header: {
    paddingHorizontal: 22,
    paddingTop: 18,
    paddingBottom: 14,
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
  boundaryToggleRow: {
    marginTop: 12,
    flexDirection: 'row',
    gap: 8,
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
  expoGoBanner: {
    marginHorizontal: 18,
    marginBottom: 8,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: 'rgba(212,168,67,0.35)',
    backgroundColor: '#fff8e6',
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  expoGoBannerTitle: {
    color: colors.ink,
    fontSize: 13,
    fontWeight: '900',
    marginBottom: 4,
  },
  expoGoBannerText: {
    color: colors.muted,
    fontSize: 12,
    lineHeight: 18,
    fontWeight: '700',
  },
  mapWrap: {
    height: 400,
    marginHorizontal: 18,
    borderRadius: 24,
    // Android MapView는 부모 overflow:'hidden'이면 타일이 검정으로 남는 경우가 많습니다.
    overflow: Platform.OS === 'ios' ? 'hidden' : 'visible',
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: '#dce8d6',
    position: 'relative',
  },
  map: {
    width: '100%',
    height: '100%',
    // Android에서는 MapView 자체에 radius를 주지 않는 편이 타일 로딩에 안전합니다.
    borderRadius: Platform.OS === 'ios' ? 24 : 0,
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
  /** 파란색 집 모양 커스텀 마커 */
  housePin: {
    width: 36,
    height: 36,
    borderRadius: 18,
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
  housePinEmoji: {
    fontSize: 16,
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
    minHeight: 46,
    borderRadius: 14,
    backgroundColor: colors.ink,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 14,
  },
  detailButtonText: {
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
