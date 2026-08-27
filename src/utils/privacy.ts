// 전도 기록 표시 이름·좌표 정밀도 유틸입니다.
// UI/네트워크에 의존하지 않는 순수 함수만 둡니다.

export const LOCATION_PRECISIONS = ['exact', 'blurred', 'area_only', 'hidden'] as const;

export type LocationPrecision = (typeof LOCATION_PRECISIONS)[number];

export const DEFAULT_LOCATION_PRECISION: LocationPrecision = 'blurred';

export type NamedRecord = {
  alias?: string | null;
  name?: string | null;
};

export function isLocationPrecision(value: string | null | undefined): value is LocationPrecision {
  return value != null && (LOCATION_PRECISIONS as readonly string[]).includes(value);
}

/** alias → name → unnamedLabel 순으로 목록·지도·상세에 쓸 이름을 고릅니다. */
export function getDisplayName(record: NamedRecord, unnamedLabel: string): string {
  const alias = record.alias?.trim();
  if (alias) {
    return alias;
  }

  const name = record.name?.trim();
  if (name) {
    return name;
  }

  return unnamedLabel;
}

function roundCoord(value: number, digits: number): number {
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
}

/**
 * 저장할 좌표를 정밀도에 맞춰 줄입니다.
 * exact만 원본을 유지하고, hidden은 좌표를 넣지 않습니다.
 */
export function blurCoordinates(
  lat: number | null | undefined,
  lng: number | null | undefined,
  precision: LocationPrecision
): { latitude: number | null; longitude: number | null } {
  if (
    lat == null ||
    lng == null ||
    !Number.isFinite(lat) ||
    !Number.isFinite(lng) ||
    precision === 'hidden'
  ) {
    return { latitude: null, longitude: null };
  }

  if (precision === 'exact') {
    return { latitude: lat, longitude: lng };
  }

  const digits = precision === 'area_only' ? 2 : 3;
  return {
    latitude: roundCoord(lat, digits),
    longitude: roundCoord(lng, digits),
  };
}
