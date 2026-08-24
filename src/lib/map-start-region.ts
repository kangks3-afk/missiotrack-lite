// 지도 첫 화면 중심을 정합니다.
// 우선순위: 이 나라 안의 GPS → 최근 전도/가정교회 기록 → 나라 기본 영역

import type { MapCountryCode } from './admin-codes';
import { belongsToMapCountry } from './map-country-filter';

/** 내 위치·최근 기록 기준의 거리감 (동네 스케일) */
export const MAP_START_DELTA = 0.045;
/** 내 위치 버튼과 같은 거리감 */
export const MAP_START_GPS_DELTA = 0.03;
/** 웹 Leaflet에서 내 위치·최근 기록 확대 */
export const MAP_START_WEB_ZOOM = 14;

export type MapStartPoint = {
  latitude: number;
  longitude: number;
};

export function regionAround(
  latitude: number,
  longitude: number,
  delta: number = MAP_START_DELTA
) {
  return {
    latitude,
    longitude,
    latitudeDelta: delta,
    longitudeDelta: delta,
  };
}

export function gpsBelongsToMapCountry(
  latitude: number,
  longitude: number,
  country: MapCountryCode
): boolean {
  return belongsToMapCountry({ latitude, longitude }, country);
}

function pointFromRow(row: {
  latitude?: number | null;
  longitude?: number | null;
}): MapStartPoint | null {
  const latitude = row.latitude;
  const longitude = row.longitude;
  if (latitude == null || longitude == null) {
    return null;
  }
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) {
    return null;
  }
  return { latitude, longitude };
}

/** 목록은 최신순이라고 가정합니다. */
export function latestRecordStartPoint(
  encounters: { latitude?: number | null; longitude?: number | null }[],
  houses: { latitude?: number | null; longitude?: number | null }[]
): MapStartPoint | null {
  for (const row of encounters) {
    const point = pointFromRow(row);
    if (point) {
      return point;
    }
  }

  for (const row of houses) {
    const point = pointFromRow(row);
    if (point) {
      return point;
    }
  }

  return null;
}

/** 브라우저 GPS. 권한 거부·타임아웃·다른 나라이면 null. */
export function probeBrowserStartPoint(
  country: MapCountryCode
): Promise<MapStartPoint | null> {
  return new Promise((resolve) => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      resolve(null);
      return;
    }

    navigator.geolocation.getCurrentPosition(
      (position) => {
        const { latitude, longitude } = position.coords;
        if (!gpsBelongsToMapCountry(latitude, longitude, country)) {
          resolve(null);
          return;
        }
        resolve({ latitude, longitude });
      },
      () => resolve(null),
      { maximumAge: 60_000, timeout: 4000, enableHighAccuracy: false }
    );
  });
}
