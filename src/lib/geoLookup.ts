// src/lib/geoLookup.ts
// GPS 좌표가 로드된 나라의 어느 행정구역 안에 있는지 판별합니다.
// - 오프라인: admin-geo (태국 군 + 서울 구 + 캘리포니아 카운티 + 벵갈루루 존)
// - 저장 코드는 나라 접두어(TH:, KR:, US:, IN:)를 붙입니다.

import booleanPointInPolygon from '@turf/boolean-point-in-polygon';
import { point } from '@turf/helpers';

import { getAdminFeatures, type AdminDistrictProperties } from './admin-geo';

/** DB(house_churches / encounters)에 저장하는 행정구역 필드 */
export type ThailandAdminArea = {
  amp_code: string;
  amp_th: string;
  amp_en: string;
  pro_code: string;
  pro_th: string;
  pro_en: string;
};

function propertiesToAdminArea(
  properties: AdminDistrictProperties | null | undefined
): ThailandAdminArea | null {
  if (!properties?.amp_code || !properties.pro_code) {
    return null;
  }
  return {
    amp_code: properties.amp_code,
    amp_th: properties.amp_th,
    amp_en: properties.amp_en,
    pro_code: properties.pro_code,
    pro_th: properties.pro_th,
    pro_en: properties.pro_en,
  };
}

/**
 * 위도/경도로 행정구역을 찾습니다. 태국·서울·캘리포니아·벵갈루루 등 로드된 팩을 모두 봅니다.
 * @returns 매칭되면 접두어 포함 필드, 데이터에 없으면 null
 */
export function resolveAdminArea(
  latitude: number,
  longitude: number
): ThailandAdminArea | null {
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) {
    return null;
  }

  const gpsPoint = point([longitude, latitude]);

  for (const feature of getAdminFeatures()) {
    if (!feature?.geometry) {
      continue;
    }

    try {
      if (booleanPointInPolygon(gpsPoint, feature)) {
        return propertiesToAdminArea(feature.properties);
      }
    } catch (error) {
      console.warn('[geoLookup] polygon check failed', feature?.properties?.amp_code, error);
    }
  }

  console.log('이 지역은 아직 행정구역 데이터에 없습니다');
  return null;
}

type AmpCodeRow = {
  amp_code?: string | null;
  latitude?: number | null;
  longitude?: number | null;
};

/**
 * amp_code가 비어 있고 GPS가 있으면 GeoJSON으로 군 코드를 채웁니다.
 * (지도 개편 전 저장된 기존 행이 통계/색상에 안 잡히는 문제를 읽기 시점에 보정)
 */
export function withResolvedAmpCode<T extends AmpCodeRow>(row: T): T {
  if (row.amp_code != null && String(row.amp_code).trim() !== '') {
    return row;
  }
  if (row.latitude == null || row.longitude == null) {
    return row;
  }
  const area = resolveAdminArea(row.latitude, row.longitude);
  if (!area) {
    return row;
  }
  return { ...row, amp_code: area.amp_code };
}

/** 여러 행에 대해 amp_code를 좌표로 보정합니다. */
export function withResolvedAmpCodes<T extends AmpCodeRow>(rows: T[]): T[] {
  return rows.map((row) => withResolvedAmpCode(row));
}
