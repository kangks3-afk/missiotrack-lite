// src/lib/insert-encounter.ts
// encounters INSERT: 핵심 컬럼만 먼저 저장한 뒤, 선택 컬럼은 있으면 UPDATE로 채웁니다.
// (region/amp/alias 등 미적용 마이그레이션 때문에 저장 전체가 실패하지 않게 합니다.)

import { isMissingColumnError } from '@/lib/encounter-photo';
import { supabase } from '@/lib/supabase';

/** reverse-geocode 지역 집계 컬럼 (20260721_encounter_regions.sql) */
const REGION_COLUMNS = [
  'country_code',
  'admin_level_1',
  'admin_level_2',
  'locality',
  'region_key',
  'region_label',
] as const;

/** 태국 amphoe/province (20260803_thailand_admin_columns.sql) */
const THAI_ADMIN_COLUMNS = [
  'amp_code',
  'amp_th',
  'amp_en',
  'pro_code',
  'pro_th',
  'pro_en',
] as const;

/** 개인정보 별명·정밀도 (20260825_encounter_privacy.sql) */
const PRIVACY_COLUMNS = ['alias', 'location_precision'] as const;

/** 거의 모든 프로젝트에 있는 전도 기록 핵심 필드 (name은 없는 DB가 많아 마지막에 시도) */
const CORE_COLUMNS = [
  'user_id',
  'method',
  'latitude',
  'longitude',
  'location_name',
  'response_type',
  'language_code',
  'language_name',
  'gospel_step_reached',
  'notes',
  'encountered_at',
] as const;

function pickKeys(row: Record<string, unknown>, keys: readonly string[]) {
  const next: Record<string, unknown> = {};
  for (const key of keys) {
    if (Object.prototype.hasOwnProperty.call(row, key)) {
      next[key] = row[key];
    }
  }
  return next;
}

function omitKeys(row: Record<string, unknown>, keys: readonly string[]) {
  const next = { ...row };
  for (const key of keys) {
    delete next[key];
  }
  return next;
}

function missingOptionalGroup(
  error: { message?: string } | null | undefined,
  columns: readonly string[]
) {
  return columns.some((column) => isMissingColumnError(error, column));
}

/**
 * 선택 컬럼(region/amp/privacy)만 골라 UPDATE 합니다. 실패해도 무시합니다.
 */
async function bestEffortPatchOptionalFields(
  encounterId: string,
  fullPayload: Record<string, unknown>
) {
  const optional = pickKeys(fullPayload, [
    ...REGION_COLUMNS,
    ...THAI_ADMIN_COLUMNS,
    ...PRIVACY_COLUMNS,
  ]);

  if (Object.keys(optional).length === 0) {
    return;
  }

  // alias만 있고 name도 같이 넣었으면 patch에 name은 넣지 않습니다.
  const { error } = await supabase.from('encounters').update(optional).eq('id', encounterId);
  if (!error) {
    return;
  }

  // 일부 컬럼만 없는 경우 그룹별로 빼 가며 한 번 더 시도합니다.
  let patch = { ...optional };
  if (missingOptionalGroup(error, REGION_COLUMNS)) {
    patch = omitKeys(patch, REGION_COLUMNS);
  }
  if (missingOptionalGroup(error, THAI_ADMIN_COLUMNS)) {
    patch = omitKeys(patch, THAI_ADMIN_COLUMNS);
  }
  if (missingOptionalGroup(error, PRIVACY_COLUMNS)) {
    patch = omitKeys(patch, PRIVACY_COLUMNS);
  }

  if (Object.keys(patch).length === 0) {
    console.warn('[insert-encounter] optional patch skipped — columns not in schema', error.message);
    return;
  }

  const second = await supabase.from('encounters').update(patch).eq('id', encounterId);
  if (second.error) {
    console.warn('[insert-encounter] optional patch failed', second.error.message);
  }
}

/**
 * encounters에 한 행을 넣고 id를 반환합니다.
 * 1) 핵심 컬럼만 INSERT (저장 성공을 우선)
 * 2) 선택 컬럼은 있을 때만 UPDATE
 * 3) 구 스키마 호환: method/name 누락 시 해당 키 제거 후 재시도
 */
export async function insertEncounterReturningId(payload: Record<string, unknown>) {
  const aliasValue =
    typeof payload.alias === 'string'
      ? payload.alias
      : payload.alias === null
        ? null
        : undefined;

  // 핵심 INSERT용 — name 컬럼이 없는 DB가 많아 기본에서는 제외합니다.
  let core: Record<string, unknown> = pickKeys(payload, CORE_COLUMNS);
  // alias만 있고 name 컬럼을 쓰는 구 스키마를 위해, 별도로 name 패치를 시도할 수 있게 보관
  const nameForLegacy =
    aliasValue !== undefined
      ? aliasValue
      : typeof payload.name === 'string' || payload.name === null
        ? (payload.name as string | null)
        : undefined;

  for (let attempt = 0; attempt < 4; attempt += 1) {
    console.log('[insert-encounter] core insert attempt', attempt + 1, {
      keys: Object.keys(core),
      latitude: core.latitude,
      longitude: core.longitude,
    });
    const { data, error } = await supabase.from('encounters').insert(core).select('id').single();

    if (!error && data?.id) {
      const id = String(data.id);
      console.log('[insert-encounter] core insert ok', id, {
        latitude: core.latitude,
        longitude: core.longitude,
      });
      await bestEffortPatchOptionalFields(id, payload);
      // 구 스키마 name 컬럼이 있으면 alias를 name으로도 남겨 둡니다.
      if (nameForLegacy !== undefined) {
        const namePatch = await supabase
          .from('encounters')
          .update({ name: nameForLegacy })
          .eq('id', id);
        if (namePatch.error && !isMissingColumnError(namePatch.error, 'name')) {
          console.warn('[insert-encounter] name patch failed', namePatch.error.message);
        }
      }
      return { data: { id }, error: null as null };
    }

    if (!error) {
      return { data: null, error: { message: 'Insert returned no row id' } };
    }

    console.warn('[insert-encounter] core insert failed', error.message, error.code);

    // method 컬럼이 없는 옛 스키마
    if (isMissingColumnError(error, 'method')) {
      core = omitKeys(core, ['method']);
      continue;
    }

    // name 컬럼도 없는 경우
    if (isMissingColumnError(error, 'name')) {
      core = omitKeys(core, ['name']);
      continue;
    }

    // INSERT ... RETURNING 이 RLS로 막히면 select 없이 재시도 후 id를 못 받을 수 있음
    if (
      String(error.code ?? '') === 'PGRST116' ||
      String(error.message ?? '').toLowerCase().includes('0 rows')
    ) {
      const bare = await supabase.from('encounters').insert(core);
      if (!bare.error) {
        console.warn('[insert-encounter] insert ok without returning id (RLS select)');
        return { data: { id: '' }, error: null as null };
      }
    }

    return { data: null, error };
  }

  const { data, error } = await supabase.from('encounters').insert(core).select('id').single();
  if (!error && data?.id) {
    await bestEffortPatchOptionalFields(String(data.id), payload);
    return { data: { id: String(data.id) }, error: null as null };
  }
  return { data: null, error };
}
