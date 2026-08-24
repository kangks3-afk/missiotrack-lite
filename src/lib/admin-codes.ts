// src/lib/admin-codes.ts
// 행정구역 코드를 나라 접두어(TH:, KR:, US:, IN:)로 통일합니다.
// 접두어 없는 기존 태국 amp_code/pro_code는 TH로 봅니다.

export const MAP_COUNTRY_CODES = ['TH', 'KR', 'US', 'IN'] as const;

export type MapCountryCode = (typeof MAP_COUNTRY_CODES)[number];

export const DEFAULT_MAP_COUNTRY: MapCountryCode = 'TH';

const PREFIX_PATTERN = /^([A-Za-z]{2}):(.+)$/;

export function isMapCountryCode(value: string | null | undefined): value is MapCountryCode {
  return (MAP_COUNTRY_CODES as readonly string[]).includes(String(value ?? ''));
}

export function adminCountryOf(
  code: string | null | undefined,
  fallback: MapCountryCode = DEFAULT_MAP_COUNTRY
): MapCountryCode {
  return countryFromAdminCode(code) ?? fallback;
}

/**
 * 행정 코드에서 나라를 읽습니다.
 * - `TH:` / `KR:` / `US:` / `IN:` 접두어가 있으면 그 나라
 * - 접두어 없는 기존 태국 코드는 TH
 * - 비어 있으면 null
 */
export function countryFromAdminCode(code: string | null | undefined): MapCountryCode | null {
  const raw = String(code ?? '').trim();
  if (!raw) {
    return null;
  }
  const match = raw.match(PREFIX_PATTERN);
  if (match) {
    const prefix = match[1].toUpperCase();
    return isMapCountryCode(prefix) ? prefix : null;
  }
  return DEFAULT_MAP_COUNTRY;
}

/** 저장·비교용 코드. 이미 접두어가 있으면 유지하고, 없으면 fallback 나라를 붙입니다. */
export function prefixedAdminCode(
  code: string | null | undefined,
  fallbackCountry: MapCountryCode = DEFAULT_MAP_COUNTRY
): string {
  const raw = String(code ?? '').trim();
  if (!raw) {
    return '';
  }
  const match = raw.match(PREFIX_PATTERN);
  if (match) {
    return `${match[1].toUpperCase()}:${match[2]}`;
  }
  return `${fallbackCountry}:${raw}`;
}

export function sameAdminCode(
  left: string | null | undefined,
  right: string | null | undefined
): boolean {
  const a = prefixedAdminCode(left);
  const b = prefixedAdminCode(right);
  return Boolean(a) && a === b;
}
