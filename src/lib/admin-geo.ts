// src/lib/admin-geo.ts
// 나라별 행정구역 GeoJSON을 한 포맷으로 모읍니다.
// 지도 색은 선택된 나라만, GPS 판별은 로드된 나라 전체를 봅니다.

import type { Feature, FeatureCollection, MultiPolygon, Polygon } from 'geojson';

import indiaBengaluruZones from '../../assets/geo/india_bengaluru_zones.json';
import koreaSeoulDistricts from '../../assets/geo/korea_seoul_districts.json';
import thailandDistricts from '../../assets/geo/thailand_districts.json';
import usaCaliforniaCounties from '../../assets/geo/usa_california_counties.json';
import {
  DEFAULT_MAP_COUNTRY,
  MAP_COUNTRY_CODES,
  prefixedAdminCode,
  type MapCountryCode,
} from './admin-codes';

export type AdminDistrictProperties = {
  country_code: MapCountryCode;
  amp_code: string;
  amp_th: string;
  amp_en: string;
  pro_code: string;
  pro_th: string;
  pro_en: string;
};

export type AdminDistrictFeature = Feature<Polygon | MultiPolygon, AdminDistrictProperties>;

export type MapCountryOption = {
  code: MapCountryCode;
  flag: string;
  nameKey: string;
  unitKey: string;
  parentKey: string;
  /** covered: 해당 나라 경계 전체 · default: defaultRegion (현장 중심) */
  layerFocus: 'covered' | 'default';
  defaultRegion: {
    latitude: number;
    longitude: number;
    latitudeDelta: number;
    longitudeDelta: number;
  };
};

type RawDistrictProperties = {
  country_code?: string | null;
  amp_code?: string | number | null;
  amp_th?: string | null;
  amp_en?: string | null;
  pro_code?: string | number | null;
  pro_th?: string | null;
  pro_en?: string | null;
};

function toText(value: string | number | null | undefined): string {
  if (value == null) {
    return '';
  }
  return String(value).trim();
}

function normalizeFeature(
  feature: Feature<Polygon | MultiPolygon, RawDistrictProperties>,
  country: MapCountryCode
): AdminDistrictFeature | null {
  if (!feature.geometry) {
    return null;
  }
  const props = feature.properties ?? {};
  const ampCode = prefixedAdminCode(toText(props.amp_code) || null, country);
  const proCode = prefixedAdminCode(toText(props.pro_code) || null, country);
  if (!ampCode || !proCode) {
    return null;
  }
  return {
    type: 'Feature',
    geometry: feature.geometry,
    properties: {
      country_code: country,
      amp_code: ampCode,
      amp_th: toText(props.amp_th),
      amp_en: toText(props.amp_en),
      pro_code: proCode,
      pro_th: toText(props.pro_th),
      pro_en: toText(props.pro_en),
    },
  };
}

function normalizeCollection(
  raw: FeatureCollection<Polygon | MultiPolygon, RawDistrictProperties>,
  country: MapCountryCode
): AdminDistrictFeature[] {
  return (raw.features ?? [])
    .map((feature) => normalizeFeature(feature, country))
    .filter((feature): feature is AdminDistrictFeature => feature != null);
}

const FEATURES_BY_COUNTRY: Record<MapCountryCode, AdminDistrictFeature[]> = {
  TH: normalizeCollection(
    thailandDistricts as FeatureCollection<Polygon | MultiPolygon, RawDistrictProperties>,
    'TH'
  ),
  KR: normalizeCollection(
    koreaSeoulDistricts as FeatureCollection<Polygon | MultiPolygon, RawDistrictProperties>,
    'KR'
  ),
  US: normalizeCollection(
    usaCaliforniaCounties as FeatureCollection<Polygon | MultiPolygon, RawDistrictProperties>,
    'US'
  ),
  IN: normalizeCollection(
    indiaBengaluruZones as FeatureCollection<Polygon | MultiPolygon, RawDistrictProperties>,
    'IN'
  ),
};

export const MAP_COUNTRY_OPTIONS: MapCountryOption[] = [
  {
    code: 'TH',
    flag: '🇹🇭',
    nameKey: 'map.country_thailand',
    unitKey: 'map.view_amphoe',
    parentKey: 'map.view_province',
    layerFocus: 'covered',
    defaultRegion: {
      latitude: 18.7883,
      longitude: 98.9853,
      latitudeDelta: 1.2,
      longitudeDelta: 1.2,
    },
  },
  {
    code: 'KR',
    flag: '🇰🇷',
    nameKey: 'map.country_korea_seoul',
    unitKey: 'map.view_gu',
    parentKey: 'map.view_sido',
    layerFocus: 'default',
    defaultRegion: {
      latitude: 37.5665,
      longitude: 126.978,
      latitudeDelta: 0.35,
      longitudeDelta: 0.35,
    },
  },
  {
    code: 'US',
    flag: '🇺🇸',
    nameKey: 'map.country_usa_california',
    unitKey: 'map.view_county',
    parentKey: 'map.view_state',
    layerFocus: 'default',
    defaultRegion: {
      // Livermore + Tri-Valley (Dublin, Pleasanton, San Ramon)
      latitude: 37.7,
      longitude: -121.87,
      latitudeDelta: 0.48,
      longitudeDelta: 0.55,
    },
  },
  {
    code: 'IN',
    flag: '🇮🇳',
    nameKey: 'map.country_india_bengaluru',
    unitKey: 'map.view_zone',
    parentKey: 'map.view_city',
    layerFocus: 'default',
    defaultRegion: {
      latitude: 12.9716,
      longitude: 77.5946,
      latitudeDelta: 0.38,
      longitudeDelta: 0.38,
    },
  },
];

export function getMapCountryOption(country: MapCountryCode): MapCountryOption {
  return MAP_COUNTRY_OPTIONS.find((option) => option.code === country) ?? MAP_COUNTRY_OPTIONS[0];
}

export function getAdminFeatures(country?: MapCountryCode): AdminDistrictFeature[] {
  if (country) {
    return FEATURES_BY_COUNTRY[country] ?? [];
  }
  return MAP_COUNTRY_CODES.flatMap((code) => FEATURES_BY_COUNTRY[code] ?? []);
}

export function getAdminFeatureCollection(
  country?: MapCountryCode
): FeatureCollection<Polygon | MultiPolygon, AdminDistrictProperties> {
  return {
    type: 'FeatureCollection',
    features: getAdminFeatures(country),
  };
}

export function getCountryDefaultRegion(country: MapCountryCode = DEFAULT_MAP_COUNTRY) {
  return getMapCountryOption(country).defaultRegion;
}

/** 경계 레이어를 켤 때 카메라. 미국은 트라이밸리, 인도는 벵갈루루 중심으로 둡니다. */
export function getLayerFocusRegion(country: MapCountryCode = DEFAULT_MAP_COUNTRY) {
  const option = getMapCountryOption(country);
  if (option.layerFocus === 'default') {
    return option.defaultRegion;
  }
  return null;
}
