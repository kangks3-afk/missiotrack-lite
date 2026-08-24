// src/lib/map-admin-polygons.ts
// 나라별 행정구역 GeoJSON → react-native-maps Polygon 용 좌표/색상으로 변환합니다.
// 경계 레이어가 켜져 있을 때만 그립니다. 목장 0개는 빨강으로 표시합니다.

import type { MultiPolygon, Polygon, Position } from 'geojson';

import { DEFAULT_MAP_COUNTRY, prefixedAdminCode, sameAdminCode, type MapCountryCode } from './admin-codes';
import { getAdminFeatures, getCountryDefaultRegion, type AdminDistrictFeature } from './admin-geo';
import { filterForMapCountry } from './map-country-filter';

export type AdminBoundaryMode = 'off' | 'amphoe' | 'province';

export type MapLatLng = {
  latitude: number;
  longitude: number;
};

/** 지도에 그릴 개별 Polygon 한 조각 */
export type AdminPolygonPiece = {
  /** React key */
  key: string;
  /** amphoe 모드: amp_code / province 모드: pro_code */
  code: string;
  /** 표시용 이름 */
  label: string;
  coordinates: MapLatLng[];
  holes?: MapLatLng[][];
  fillColor: string;
};

type DistrictFeature = AdminDistrictFeature;

const FILL_ZERO = 'rgba(239, 68, 68, 0.35)';
const FILL_ONE = 'rgba(234, 179, 8, 0.35)';
const FILL_MANY = 'rgba(34, 197, 94, 0.35)';

function toText(value: string | number | null | undefined): string {
  if (value == null) {
    return '';
  }
  return String(value).trim();
}

/** GeoJSON [lng, lat] → react-native-maps { latitude, longitude } */
function ringToLatLng(ring: Position[]): MapLatLng[] {
  return ring.map(([longitude, latitude]) => ({
    latitude: Number(latitude),
    longitude: Number(longitude),
  }));
}

/**
 * Polygon / MultiPolygon 한 feature에서 외곽선(+홀) 목록을 꺼냅니다.
 * MultiPolygon이면 각 polygon을 따로 반환합니다.
 */
function extractPolygonParts(
  geometry: Polygon | MultiPolygon
): { coordinates: MapLatLng[]; holes?: MapLatLng[][] }[] {
  const polygons =
    geometry.type === 'MultiPolygon' ? geometry.coordinates : [geometry.coordinates];

  const parts: { coordinates: MapLatLng[]; holes?: MapLatLng[][] }[] = [];

  for (const polygon of polygons) {
    if (!polygon?.length) {
      continue;
    }
    const [outer, ...inner] = polygon;
    if (!outer?.length) {
      continue;
    }
    parts.push({
      coordinates: ringToLatLng(outer),
      holes: inner.length > 0 ? inner.map((hole) => ringToLatLng(hole)) : undefined,
    });
  }

  return parts;
}

/** amphoe 목장 수 → 빨강(0) / 노랑(1) / 초록(2+) */
export function fillColorForAmphoeCount(count: number): string {
  if (count <= 0) {
    return FILL_ZERO;
  }
  if (count === 1) {
    return FILL_ONE;
  }
  return FILL_MANY;
}

/** province: 목장 있는 군이 하나라도 있으면 초록, 없으면 빨강 */
export function fillColorForProvinceHasHouse(hasHouse: boolean): string {
  return hasHouse ? FILL_MANY : FILL_ZERO;
}

/** house_churches 행에서 amp_code별 개수 집계 */
export function countHouseChurchesByAmpCode(
  rows: { amp_code?: string | null }[]
): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const row of rows) {
    const code = prefixedAdminCode(row.amp_code);
    if (!code) {
      continue;
    }
    counts[code] = (counts[code] ?? 0) + 1;
  }
  return counts;
}

/**
 * 선택된 경계 레이어에 맞는 Polygon 조각 목록을 만듭니다.
 * off이면 그리지 않습니다. 군 레이어는 미개척(0) 군도 빨강으로 표시합니다.
 * @param ampCounts amp_code → 목장 수
 */
export function buildAdminPolygonPieces(
  mode: AdminBoundaryMode,
  ampCounts: Record<string, number>,
  country: MapCountryCode = DEFAULT_MAP_COUNTRY
): AdminPolygonPiece[] {
  if (mode === 'off') {
    return [];
  }

  const features = getAdminFeatures(country);
  const pieces: AdminPolygonPiece[] = [];

  if (mode === 'amphoe') {
    features.forEach((feature, featureIndex) => {
      const ampCode = toText(feature.properties?.amp_code);
      if (!ampCode || !feature.geometry) {
        return;
      }
      const fillColor = fillColorForAmphoeCount(
        ampCounts[prefixedAdminCode(ampCode)] ?? ampCounts[ampCode] ?? 0
      );
      const label =
        toText(feature.properties?.amp_en) ||
        toText(feature.properties?.amp_th) ||
        ampCode;

      extractPolygonParts(feature.geometry).forEach((part, partIndex) => {
        pieces.push({
          key: `amp-${ampCode}-${featureIndex}-${partIndex}`,
          code: ampCode,
          label,
          coordinates: part.coordinates,
          holes: part.holes,
          fillColor,
        });
      });
    });
    return pieces;
  }

  // province 레이어: 같은 도의 군 조각을 모두 그리되 색은 도 단위로 통일
  const provinceHasHouse = new Map<string, boolean>();
  const provinceLabel = new Map<string, string>();

  for (const feature of features) {
    const proCode = toText(feature.properties?.pro_code);
    const ampCode = toText(feature.properties?.amp_code);
    if (!proCode) {
      continue;
    }
    if ((ampCounts[prefixedAdminCode(ampCode)] ?? ampCounts[ampCode] ?? 0) > 0) {
      provinceHasHouse.set(proCode, true);
    } else if (!provinceHasHouse.has(proCode)) {
      provinceHasHouse.set(proCode, false);
    }
    if (!provinceLabel.has(proCode)) {
      provinceLabel.set(
        proCode,
        toText(feature.properties?.pro_en) ||
          toText(feature.properties?.pro_th) ||
          proCode
      );
    }
  }

  features.forEach((feature, featureIndex) => {
    const proCode = toText(feature.properties?.pro_code);
    if (!proCode || !feature.geometry) {
      return;
    }
    const fillColor = fillColorForProvinceHasHouse(provinceHasHouse.get(proCode) === true);
    const label = provinceLabel.get(proCode) ?? proCode;

    extractPolygonParts(feature.geometry).forEach((part, partIndex) => {
      pieces.push({
        key: `pro-${proCode}-${featureIndex}-${partIndex}`,
        code: proCode,
        label,
        coordinates: part.coordinates,
        holes: part.holes,
        fillColor,
      });
    });
  });

  return pieces;
}

/** 치앙마이 일대 기본 지도 영역 (태국 기본 카메라) */
export const CHIANG_MAI_REGION = getCountryDefaultRegion('TH');

/** 선택된 나라 경계 전체를 한 화면에 넣는 영역 */
export function getCoveredAdminRegion(country: MapCountryCode = DEFAULT_MAP_COUNTRY) {
  let minLat = Infinity;
  let maxLat = -Infinity;
  let minLng = Infinity;
  let maxLng = -Infinity;

  for (const feature of getAdminFeatures(country)) {
    if (!feature.geometry) {
      continue;
    }
    for (const part of extractPolygonParts(feature.geometry)) {
      for (const point of part.coordinates) {
        minLat = Math.min(minLat, point.latitude);
        maxLat = Math.max(maxLat, point.latitude);
        minLng = Math.min(minLng, point.longitude);
        maxLng = Math.max(maxLng, point.longitude);
      }
    }
  }

  if (!Number.isFinite(minLat) || !Number.isFinite(maxLat)) {
    return getCountryDefaultRegion(country);
  }

  const padLat = Math.max((maxLat - minLat) * 0.12, 0.35);
  const padLng = Math.max((maxLng - minLng) * 0.12, 0.35);
  return {
    latitude: (minLat + maxLat) / 2,
    longitude: (minLng + maxLng) / 2,
    latitudeDelta: maxLat - minLat + padLat * 2,
    longitudeDelta: maxLng - minLng + padLng * 2,
  };
}

export const COVERED_ADMIN_REGION = getCoveredAdminRegion('TH');

/** GeoJSON feature properties에서 꺼낸 amphoe 정보 */
export type AmphoeInfo = {
  amp_code: string;
  amp_th: string;
  amp_en: string;
  pro_code: string;
  pro_th: string;
  pro_en: string;
};

export type ProvinceInfo = {
  pro_code: string;
  pro_th: string;
  pro_en: string;
};

function featureToAmphoeInfo(feature: DistrictFeature): AmphoeInfo | null {
  const ampCode = toText(feature.properties?.amp_code);
  const proCode = toText(feature.properties?.pro_code);
  if (!ampCode || !proCode) {
    return null;
  }
  return {
    amp_code: ampCode,
    amp_th: toText(feature.properties?.amp_th),
    amp_en: toText(feature.properties?.amp_en),
    pro_code: proCode,
    pro_th: toText(feature.properties?.pro_th),
    pro_en: toText(feature.properties?.pro_en),
  };
}

/** amp_code로 amphoe 메타데이터 조회 */
export function getAmphoeInfo(ampCode: string): AmphoeInfo | null {
  const code = toText(ampCode);
  if (!code) {
    return null;
  }
  for (const feature of getAdminFeatures()) {
    if (sameAdminCode(feature.properties?.amp_code, code)) {
      return featureToAmphoeInfo(feature);
    }
  }
  return null;
}

/** pro_code로 province 메타데이터 조회 */
export function getProvinceInfo(proCode: string): ProvinceInfo | null {
  const code = toText(proCode);
  if (!code) {
    return null;
  }
  for (const feature of getAdminFeatures()) {
    if (sameAdminCode(feature.properties?.pro_code, code)) {
      return {
        pro_code: code,
        pro_th: toText(feature.properties?.pro_th),
        pro_en: toText(feature.properties?.pro_en),
      };
    }
  }
  return null;
}

/** 특정 province 안의 amphoe 목록 (이름 정렬) */
export function listAmphoesInProvince(proCode: string): AmphoeInfo[] {
  const code = toText(proCode);
  if (!code) {
    return [];
  }
  const rows: AmphoeInfo[] = [];
  const seen = new Set<string>();

  for (const feature of getAdminFeatures()) {
    if (!sameAdminCode(feature.properties?.pro_code, code)) {
      continue;
    }
    const info = featureToAmphoeInfo(feature);
    if (!info || seen.has(info.amp_code)) {
      continue;
    }
    seen.add(info.amp_code);
    rows.push(info);
  }

  return rows.sort((a, b) => a.amp_en.localeCompare(b.amp_en));
}

/** GeoJSON feature(군) 전체 목록 — 중복 amp_code 제거 */
export function listAllAmphoes(country: MapCountryCode = DEFAULT_MAP_COUNTRY): AmphoeInfo[] {
  const rows: AmphoeInfo[] = [];
  const seen = new Set<string>();
  for (const feature of getAdminFeatures(country)) {
    const info = featureToAmphoeInfo(feature);
    if (!info || seen.has(info.amp_code)) {
      continue;
    }
    seen.add(info.amp_code);
    rows.push(info);
  }
  return rows;
}

/** GeoJSON에 등장하는 도(province) 목록 */
export function listAllProvinces(country: MapCountryCode = DEFAULT_MAP_COUNTRY): ProvinceInfo[] {
  const rows: ProvinceInfo[] = [];
  const seen = new Set<string>();
  for (const feature of getAdminFeatures(country)) {
    const proCode = toText(feature.properties?.pro_code);
    if (!proCode || seen.has(proCode)) {
      continue;
    }
    seen.add(proCode);
    rows.push({
      pro_code: proCode,
      pro_th: toText(feature.properties?.pro_th),
      pro_en: toText(feature.properties?.pro_en),
    });
  }
  return rows.sort((a, b) => a.pro_en.localeCompare(b.pro_en));
}

/** 도별 개척 요약 한 줄 */
export type ProvincePlantingRow = {
  pro_code: string;
  pro_th: string;
  pro_en: string;
  /** 목장이 1개 이상인 군 수 */
  reachedAmphoes: number;
  /** 해당 도의 전체 군 수 */
  totalAmphoes: number;
  houseCount: number;
  encounterCount: number;
};

/** 대시보드 개척 현황 카드용 집계 */
export type PlantingProgressStats = {
  /** 대상 군 전체 (GeoJSON feature 기준) */
  totalAmphoes: number;
  /** 목장 1개 이상인 군 */
  reachedAmphoes: number;
  totalProvinces: number;
  /** 목장 있는 군이 1개라도 있는 도 */
  reachedProvinces: number;
  totalHouseChurches: number;
  newHouseChurchesThisMonth: number;
  totalEncounters: number;
  provinceRows: ProvincePlantingRow[];
};

function isCreatedThisMonth(iso: string | null | undefined, now = new Date()): boolean {
  if (!iso) {
    return false;
  }
  const date = new Date(iso);
  return date.getFullYear() === now.getFullYear() && date.getMonth() === now.getMonth();
}

/**
 * 목장·전도 기록으로 개척 현황을 계산합니다.
 * - 군/도 “개척” = 해당 구역에 목장이 1개 이상
 */
export function computePlantingProgress(
  houseChurches: { amp_code?: string | null; created_at?: string | null; latitude?: number | null; longitude?: number | null }[],
  encounters: { amp_code?: string | null; latitude?: number | null; longitude?: number | null; country_code?: string | null }[],
  country: MapCountryCode = DEFAULT_MAP_COUNTRY
): PlantingProgressStats {
  const amphoes = listAllAmphoes(country);
  const provinces = listAllProvinces(country);
  const countryHouses = filterForMapCountry(houseChurches, country);
  const countryEncounters = filterForMapCountry(encounters, country);
  const ampCounts = countHouseChurchesByAmpCode(countryHouses);

  const encounterByAmp: Record<string, number> = {};
  for (const row of countryEncounters) {
    const code = prefixedAdminCode(row.amp_code);
    if (!code) {
      continue;
    }
    encounterByAmp[code] = (encounterByAmp[code] ?? 0) + 1;
  }

  let reachedAmphoes = 0;
  for (const amphoe of amphoes) {
    if ((ampCounts[amphoe.amp_code] ?? 0) > 0) {
      reachedAmphoes += 1;
    }
  }

  const provinceRows: ProvincePlantingRow[] = provinces.map((province) => {
    const provinceAmphoes = amphoes.filter((row) => row.pro_code === province.pro_code);
    let reached = 0;
    let houseCount = 0;
    let encounterCount = 0;
    for (const amphoe of provinceAmphoes) {
      const houses = ampCounts[amphoe.amp_code] ?? 0;
      if (houses > 0) {
        reached += 1;
      }
      houseCount += houses;
      encounterCount += encounterByAmp[amphoe.amp_code] ?? 0;
    }
    return {
      pro_code: province.pro_code,
      pro_th: province.pro_th,
      pro_en: province.pro_en,
      reachedAmphoes: reached,
      totalAmphoes: provinceAmphoes.length,
      houseCount,
      encounterCount,
    };
  });

  const reachedProvinces = provinceRows.filter((row) => row.reachedAmphoes > 0).length;
  const newHouseChurchesThisMonth = countryHouses.filter((row) =>
    isCreatedThisMonth(row.created_at)
  ).length;

  return {
    totalAmphoes: amphoes.length,
    reachedAmphoes,
    totalProvinces: provinces.length,
    reachedProvinces,
    totalHouseChurches: countryHouses.length,
    newHouseChurchesThisMonth,
    totalEncounters: countryEncounters.length,
    provinceRows,
  };
}
