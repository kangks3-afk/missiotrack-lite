// 지도 나라에 맞는 전도 기록·가정교회만 남깁니다.
// 접두어 코드가 있으면 그 나라를 쓰고, 없으면 GPS로 행정구역을 찾습니다.

import { countryFromAdminCode, isMapCountryCode, type MapCountryCode } from '@/lib/admin-codes';
import { resolveAdminArea } from '@/lib/geoLookup';

export type MapCountryPlaceRow = {
  amp_code?: string | null;
  ampCode?: string | null;
  country_code?: string | null;
  latitude?: number | null;
  longitude?: number | null;
};

function adminCodeOf(row: MapCountryPlaceRow): string | null {
  return row.amp_code ?? row.ampCode ?? null;
}

/** 이 행이 어느 지도 나라에 속하는지 판별합니다. 알 수 없으면 null. */
export function mapCountryOfRow(row: MapCountryPlaceRow): MapCountryCode | null {
  if (isMapCountryCode(row.country_code)) {
    return row.country_code;
  }

  const fromCode = countryFromAdminCode(adminCodeOf(row));
  if (fromCode) {
    return fromCode;
  }

  if (row.latitude != null && row.longitude != null) {
    const area = resolveAdminArea(row.latitude, row.longitude);
    return countryFromAdminCode(area?.amp_code);
  }

  return null;
}

export function belongsToMapCountry(row: MapCountryPlaceRow, country: MapCountryCode): boolean {
  const detected = mapCountryOfRow(row);
  // 나라·행정코드를 알 수 없으면(GPS 없음·region 미적용) 목록/대시보드에서 숨기지 않습니다.
  // 다른 나라로 명확히 판정된 행만 제외합니다.
  if (detected == null) {
    return true;
  }
  return detected === country;
}

export function filterForMapCountry<T extends MapCountryPlaceRow>(
  rows: T[],
  country: MapCountryCode
): T[] {
  return rows.filter((row) => belongsToMapCountry(row, country));
}

/** 현재 지도 나라 필터 때문에 가려진 GPS 핀 개수 */
export function countHiddenByMapCountry<T extends MapCountryPlaceRow>(
  rows: T[],
  country: MapCountryCode
): number {
  return rows.filter((row) => {
    const hasCoords =
      row.latitude != null &&
      row.longitude != null &&
      Number.isFinite(row.latitude) &&
      Number.isFinite(row.longitude);
    return hasCoords && !belongsToMapCountry(row, country);
  }).length;
}
