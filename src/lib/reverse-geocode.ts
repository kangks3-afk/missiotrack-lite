// src/lib/reverse-geocode.ts
// GPS 좌표 → 나라별 행정지역(region_key / region_label) 변환 유틸입니다.
// - 태국(TH): 짱왓(administrative_area_level_1)
// - 한국(KR): 구(sublocality / admin2) + 시·도
// - 미국(US): 도시(locality) + 주
// Google Geocoding Reverse API를 사용합니다 (EXPO_PUBLIC_GOOGLE_MAPS_API_KEY).

export type EncounterRegionFields = {
  country_code: string | null;
  admin_level_1: string | null;
  admin_level_2: string | null;
  locality: string | null;
  region_key: string | null;
  region_label: string | null;
};

type AddressComponent = {
  long_name: string;
  short_name: string;
  types: string[];
};

type GeocodeResult = {
  address_components?: AddressComponent[];
  formatted_address?: string;
};

type GeocodeResponse = {
  status: string;
  error_message?: string;
  results?: GeocodeResult[];
};

const UNKNOWN_REGION: EncounterRegionFields = {
  country_code: null,
  admin_level_1: null,
  admin_level_2: null,
  locality: null,
  region_key: 'UNKNOWN',
  region_label: '위치 미상',
};

function findComponent(components: AddressComponent[], type: string) {
  return components.find((item) => item.types.includes(type)) ?? null;
}

function findFirstComponent(components: AddressComponent[], types: string[]) {
  for (const type of types) {
    const found = findComponent(components, type);
    if (found) {
      return found;
    }
  }
  return null;
}

/** 나라별 표시용 행정단위로 region_key / region_label 을 만듭니다. */
export function mapAddressComponentsToRegion(components: AddressComponent[]): EncounterRegionFields {
  const country = findComponent(components, 'country');
  const countryCode = (country?.short_name || '').toUpperCase() || null;
  const admin1 = findComponent(components, 'administrative_area_level_1');
  const admin2 = findComponent(components, 'administrative_area_level_2');
  const locality = findComponent(components, 'locality');
  // 한국 구 단위는 API에 따라 sublocality_level_1 / sublocality 로 옵니다.
  const sublocality = findFirstComponent(components, [
    'sublocality_level_1',
    'sublocality',
    'administrative_area_level_3',
  ]);

  const adminLevel1 = admin1?.long_name?.trim() || null;
  const adminLevel2 = admin2?.long_name?.trim() || null;
  const localityName = locality?.long_name?.trim() || null;
  const guName = sublocality?.long_name?.trim() || null;

  if (!countryCode) {
    return { ...UNKNOWN_REGION };
  }

  // ----- 태국: 짱왓(จังหวัด) -----
  if (countryCode === 'TH') {
    const changwat = adminLevel1 || localityName;
    if (!changwat) {
      return {
        country_code: countryCode,
        admin_level_1: adminLevel1,
        admin_level_2: adminLevel2,
        locality: localityName,
        region_key: 'TH:UNKNOWN',
        region_label: '태국 · 지역 미상',
      };
    }
    return {
      country_code: countryCode,
      admin_level_1: changwat,
      admin_level_2: adminLevel2,
      locality: localityName,
      region_key: `TH:${changwat}`,
      region_label: changwat,
    };
  }

  // ----- 한국: 구 단위 (없으면 시·군) -----
  if (countryCode === 'KR') {
    const sido = adminLevel1;
    const gu = guName || adminLevel2;
    if (sido && gu) {
      return {
        country_code: countryCode,
        admin_level_1: sido,
        admin_level_2: gu,
        locality: localityName,
        region_key: `KR:${sido}:${gu}`,
        region_label: `${sido} ${gu}`,
      };
    }
    if (sido) {
      return {
        country_code: countryCode,
        admin_level_1: sido,
        admin_level_2: adminLevel2,
        locality: localityName,
        region_key: `KR:${sido}`,
        region_label: sido,
      };
    }
    return {
      country_code: countryCode,
      admin_level_1: adminLevel1,
      admin_level_2: adminLevel2,
      locality: localityName,
      region_key: 'KR:UNKNOWN',
      region_label: '한국 · 지역 미상',
    };
  }

  // ----- 미국: 도시 + 주 -----
  if (countryCode === 'US') {
    const stateShort = admin1?.short_name?.trim() || adminLevel1;
    const city = localityName || adminLevel2;
    if (city && stateShort) {
      return {
        country_code: countryCode,
        admin_level_1: adminLevel1,
        admin_level_2: adminLevel2,
        locality: city,
        region_key: `US:${stateShort}:${city}`,
        region_label: `${city}, ${stateShort}`,
      };
    }
    if (city) {
      return {
        country_code: countryCode,
        admin_level_1: adminLevel1,
        admin_level_2: adminLevel2,
        locality: city,
        region_key: `US:${city}`,
        region_label: city,
      };
    }
    return {
      country_code: countryCode,
      admin_level_1: adminLevel1,
      admin_level_2: adminLevel2,
      locality: localityName,
      region_key: 'US:UNKNOWN',
      region_label: '미국 · 지역 미상',
    };
  }

  // ----- 그 외 국가: admin1 우선, 없으면 도시 -----
  const fallback = adminLevel1 || localityName || adminLevel2;
  if (!fallback) {
    return {
      country_code: countryCode,
      admin_level_1: adminLevel1,
      admin_level_2: adminLevel2,
      locality: localityName,
      region_key: `${countryCode}:UNKNOWN`,
      region_label: `${countryCode} · 지역 미상`,
    };
  }

  return {
    country_code: countryCode,
    admin_level_1: adminLevel1,
    admin_level_2: adminLevel2,
    locality: localityName,
    region_key: `${countryCode}:${fallback}`,
    region_label: fallback,
  };
}

/**
 * 위도/경도로 행정지역 필드를 채웁니다.
 * API 키 없거나 실패하면 UNKNOWN 지역으로 돌려 저장은 막지 않습니다.
 */
export async function reverseGeocodeToRegion(
  latitude: number | null | undefined,
  longitude: number | null | undefined
): Promise<EncounterRegionFields> {
  if (
    latitude == null ||
    longitude == null ||
    Number.isNaN(latitude) ||
    Number.isNaN(longitude)
  ) {
    return { ...UNKNOWN_REGION };
  }

  const apiKey = process.env.EXPO_PUBLIC_GOOGLE_MAPS_API_KEY;
  if (!apiKey) {
    console.warn('[reverse-geocode] EXPO_PUBLIC_GOOGLE_MAPS_API_KEY 없음');
    return { ...UNKNOWN_REGION };
  }

  try {
    const url =
      `https://maps.googleapis.com/maps/api/geocode/json` +
      `?latlng=${encodeURIComponent(`${latitude},${longitude}`)}` +
      `&key=${encodeURIComponent(apiKey)}` +
      `&language=en`;

    const response = await fetch(url);
    const json = (await response.json()) as GeocodeResponse;

    if (json.status !== 'OK' || !json.results?.[0]?.address_components?.length) {
      console.warn('[reverse-geocode] geocode 실패', json.status, json.error_message);
      return { ...UNKNOWN_REGION };
    }

    return mapAddressComponentsToRegion(json.results[0].address_components);
  } catch (error) {
    console.warn('[reverse-geocode] 요청 오류', error);
    return { ...UNKNOWN_REGION };
  }
}

/** DB insert/update 에 바로 넣을 수 있는 객체 */
export async function buildEncounterRegionPayload(
  latitude: number | null | undefined,
  longitude: number | null | undefined
): Promise<EncounterRegionFields> {
  return reverseGeocodeToRegion(latitude, longitude);
}
