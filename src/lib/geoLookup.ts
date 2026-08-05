// src/lib/geoLookup.ts
// GPS 좌표가 태국 어느 amphoe(군) / province(도) 안에 있는지 판별합니다.
// - 오프라인: assets/geo/thailand_districts.json
// - Turf: @turf/boolean-point-in-polygon + @turf/helpers
//   (@turf/turf 전체는 Metro에서 splaytree-ts 해석 오류가 나서 쓰지 않습니다)
// - 데이터에 없는 지역이면 null (위치 저장은 하되 지역 통계에는 미반영)

import booleanPointInPolygon from '@turf/boolean-point-in-polygon';
import { point } from '@turf/helpers';
import type { Feature, FeatureCollection, MultiPolygon, Polygon } from 'geojson';

import thailandDistricts from '../../assets/geo/thailand_districts.json';

/** DB(house_churches / encounters)에 저장하는 태국 행정구역 필드 */
export type ThailandAdminArea = {
  amp_code: string;
  amp_th: string;
  amp_en: string;
  pro_code: string;
  pro_th: string;
  pro_en: string;
};

type DistrictProperties = {
  amp_code?: string | number | null;
  amp_th?: string | null;
  amp_en?: string | null;
  pro_code?: string | number | null;
  pro_th?: string | null;
  pro_en?: string | null;
};

type DistrictFeature = Feature<Polygon | MultiPolygon, DistrictProperties>;

const districtCollection = thailandDistricts as FeatureCollection<
  Polygon | MultiPolygon,
  DistrictProperties
>;

function toText(value: string | number | null | undefined): string {
  if (value == null) {
    return '';
  }
  return String(value);
}

function propertiesToAdminArea(properties: DistrictProperties | null | undefined): ThailandAdminArea | null {
  if (!properties) {
    return null;
  }

  const ampCode = toText(properties.amp_code).trim();
  const proCode = toText(properties.pro_code).trim();
  if (!ampCode || !proCode) {
    return null;
  }

  return {
    amp_code: ampCode,
    amp_th: toText(properties.amp_th).trim(),
    amp_en: toText(properties.amp_en).trim(),
    pro_code: proCode,
    pro_th: toText(properties.pro_th).trim(),
    pro_en: toText(properties.pro_en).trim(),
  };
}

/**
 * 위도/경도로 태국 amphoe·province를 찾습니다.
 * @returns 매칭되면 행정구역 필드, 데이터에 없으면 null
 */
export function resolveAdminArea(
  latitude: number,
  longitude: number
): ThailandAdminArea | null {
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) {
    return null;
  }

  // GeoJSON / Turf는 [경도, 위도] 순서입니다.
  const gpsPoint = point([longitude, latitude]);

  for (const feature of districtCollection.features as DistrictFeature[]) {
    if (!feature?.geometry) {
      continue;
    }

    try {
      if (booleanPointInPolygon(gpsPoint, feature)) {
        return propertiesToAdminArea(feature.properties);
      }
    } catch (error) {
      // 깨진 geometry는 건너뛰고 다음 amphoe를 확인합니다.
      console.warn('[geoLookup] polygon check failed', feature?.properties?.amp_code, error);
    }
  }

  console.log('이 지역은 아직 행정구역 데이터에 없습니다');
  return null;
}
