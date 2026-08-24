// src/lib/area-breakthroughs.ts
// 최초 개척(area_breakthroughs) 배지·필터용 헬퍼입니다.
// - Supabase area_breakthroughs: amp_code, amp_th, amp_en, breakthrough_at
// - 군(Amphoe) 보기에서만 배지를 쓰고, 도(Province) 보기에서는 쓰지 않습니다.

import type { Position } from 'geojson';

import { prefixedAdminCode, sameAdminCode } from './admin-codes';
import { getAdminFeatures } from './admin-geo';

/** DB area_breakthroughs 한 행 */
export type AreaBreakthrough = {
  amp_code: string;
  amp_th: string | null;
  amp_en: string | null;
  breakthrough_at: string;
};

export type MapLatLng = {
  latitude: number;
  longitude: number;
};

/** 최근 개척으로 강조할 일수 (30일) */
export const BREAKTHROUGH_RECENT_DAYS = 30;

/** 배지 없음 / 예전 개척 / 최근 개척 */
export type BreakthroughBadgeKind = 'none' | 'past' | 'recent';

function toText(value: string | number | null | undefined): string {
  if (value == null) {
    return '';
  }
  return String(value).trim();
}

/** breakthrough_at이 최근 N일 이내인지 */
export function isBreakthroughRecent(
  breakthroughAt: string | null | undefined,
  withinDays = BREAKTHROUGH_RECENT_DAYS,
  now = new Date()
): boolean {
  if (!breakthroughAt) {
    return false;
  }
  const at = new Date(breakthroughAt);
  if (Number.isNaN(at.getTime())) {
    return false;
  }
  const ms = withinDays * 24 * 60 * 60 * 1000;
  return now.getTime() - at.getTime() <= ms && at.getTime() <= now.getTime() + 60_000;
}

/** amp_code → 배지 종류 */
export function getBreakthroughBadgeKind(
  breakthroughAt: string | null | undefined
): BreakthroughBadgeKind {
  if (!breakthroughAt) {
    return 'none';
  }
  return isBreakthroughRecent(breakthroughAt) ? 'recent' : 'past';
}

/**
 * 바텀시트용 날짜 조각 (로케일 템플릿 {{year}} {{month}} {{day}}에 넣음)
 * 월·일은 앞자리 0 없이 (예: 2026년 8월 9일)
 */
export function getBreakthroughDateParts(breakthroughAt: string): {
  year: number;
  month: number;
  day: number;
} | null {
  const at = new Date(breakthroughAt);
  if (Number.isNaN(at.getTime())) {
    return null;
  }
  return {
    year: at.getFullYear(),
    month: at.getMonth() + 1,
    day: at.getDate(),
  };
}

/** amp_code → AreaBreakthrough 맵으로 변환 */
export function indexBreakthroughsByAmpCode(
  rows: AreaBreakthrough[]
): Record<string, AreaBreakthrough> {
  const map: Record<string, AreaBreakthrough> = {};
  for (const row of rows) {
    const code = prefixedAdminCode(row.amp_code);
    if (!code) {
      continue;
    }
    map[code] = row;
  }
  return map;
}

/** rgba(...) 문자열의 알파만 바꿉니다. 실패 시 원본 반환 */
export function withFillOpacity(color: string, opacity: number): string {
  const match = color.match(
    /rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)(?:\s*,\s*[\d.]+)?\s*\)/i
  );
  if (!match) {
    return color;
  }
  return `rgba(${match[1]}, ${match[2]}, ${match[3]}, ${opacity})`;
}

/** 링 꼭짓점 평균 → 대략적인 중심점 */
function averageRing(ring: Position[]): MapLatLng | null {
  if (!ring?.length) {
    return null;
  }
  let latSum = 0;
  let lngSum = 0;
  let count = 0;
  for (const pos of ring) {
    const lng = Number(pos[0]);
    const lat = Number(pos[1]);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
      continue;
    }
    latSum += lat;
    lngSum += lng;
    count += 1;
  }
  if (count === 0) {
    return null;
  }
  return { latitude: latSum / count, longitude: lngSum / count };
}

/**
 * 군(amp_code) 폴리곤의 대략 중심 좌표.
 * MultiPolygon이면 꼭짓점이 가장 많은 외곽 링을 씁니다.
 */
export function getAmphoeCentroid(ampCode: string): MapLatLng | null {
  const code = toText(ampCode);
  if (!code) {
    return null;
  }

  let bestRing: Position[] | null = null;

  for (const feature of getAdminFeatures()) {
    if (!sameAdminCode(feature.properties?.amp_code, code) || !feature.geometry) {
      continue;
    }
    const polygons =
      feature.geometry.type === 'MultiPolygon'
        ? feature.geometry.coordinates
        : [feature.geometry.coordinates];

    for (const polygon of polygons) {
      const outer = polygon?.[0];
      if (!outer?.length) {
        continue;
      }
      if (!bestRing || outer.length > bestRing.length) {
        bestRing = outer;
      }
    }
  }

  return bestRing ? averageRing(bestRing) : null;
}

/**
 * 최근 N개월 버킷을 만들고, breakthrough_at을 월별로 집계합니다.
 * 예: [{ monthKey: '2026-07', label: '2026-07', count: 3 }, ...]
 */
export function buildMonthlyBreakthroughCounts(
  rows: { breakthrough_at: string }[],
  monthCount = 6,
  now = new Date()
): { monthKey: string; label: string; count: number }[] {
  const buckets: { monthKey: string; label: string; count: number }[] = [];
  const indexByKey = new Map<string, number>();

  // 오래된 달 → 최근 달 순으로 슬롯 생성
  for (let i = monthCount - 1; i >= 0; i -= 1) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    const monthKey = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
    indexByKey.set(monthKey, buckets.length);
    buckets.push({ monthKey, label: monthKey, count: 0 });
  }

  for (const row of rows) {
    const at = new Date(row.breakthrough_at);
    if (Number.isNaN(at.getTime())) {
      continue;
    }
    const monthKey = `${at.getFullYear()}-${String(at.getMonth() + 1).padStart(2, '0')}`;
    const idx = indexByKey.get(monthKey);
    if (idx == null) {
      continue;
    }
    buckets[idx].count += 1;
  }

  return buckets;
}

/** 개척 기록이 있는 군마다 배지 좌표·종류를 만듭니다 (군 보기 전용) */
export function buildBreakthroughBadgeMarkers(
  byAmp: Record<string, AreaBreakthrough>
): {
  amp_code: string;
  coordinate: MapLatLng;
  kind: Exclude<BreakthroughBadgeKind, 'none'>;
  breakthrough_at: string;
}[] {
  const markers: {
    amp_code: string;
    coordinate: MapLatLng;
    kind: Exclude<BreakthroughBadgeKind, 'none'>;
    breakthrough_at: string;
  }[] = [];

  for (const [ampCode, row] of Object.entries(byAmp)) {
    const kind = getBreakthroughBadgeKind(row.breakthrough_at);
    if (kind === 'none') {
      continue;
    }
    const coordinate = getAmphoeCentroid(ampCode);
    if (!coordinate) {
      continue;
    }
    markers.push({
      amp_code: ampCode,
      coordinate,
      kind,
      breakthrough_at: row.breakthrough_at,
    });
  }

  return markers;
}
