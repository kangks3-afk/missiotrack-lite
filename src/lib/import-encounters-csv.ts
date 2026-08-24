// src/lib/import-encounters-csv.ts
// 엑셀/구글시트에서 내보낸 CSV를 encounters 행으로 변환합니다.
// - 최소: encountered_at, response_type (+ 지도용 latitude/longitude)
// - 헤더 별칭(한글/영문)을 허용합니다.

export type ImportResponseType = 'accepted' | 'interested' | 'declined' | 'revisit';

export type ParsedImportRow = {
  /** CSV상 1-based 줄 번호 (헤더=1) */
  line: number;
  encountered_at: string;
  response_type: ImportResponseType;
  method: 'any3' | 'c2c' | 'booklet';
  language_code: string;
  language_name: string;
  gospel_step_reached: number;
  location_name: string | null;
  latitude: number | null;
  longitude: number | null;
  notes: string | null;
  /** 지도 핀에 쓸 GPS가 있는지 */
  hasGps: boolean;
  /** 장소명으로 시 중심 좌표를 채웠는지 (대략 위치) */
  approxGps?: boolean;
};

/**
 * GPS가 없을 때 장소명으로 채울 수 있는 대표 좌표
 * (핫야이·치앙마이 예전 메모 기록용 — 정확한 핀이 아니라 시/군 중심)
 */
export const KNOWN_PLACE_CENTERS: {
  patterns: RegExp[];
  latitude: number;
  longitude: number;
  label: string;
}[] = [
  {
    patterns: [/hat\s*yai/i, /hatyai/i, /หาดใหญ่/, /핫\s*야이/, /핫야이/],
    latitude: 7.0086,
    longitude: 100.4767,
    label: 'Hat Yai',
  },
  {
    patterns: [/singhanakhon/i, /สิงหนคร/, /싱하나콘/],
    latitude: 7.2325,
    longitude: 100.545,
    label: 'Singhanakhon',
  },
  {
    patterns: [/songkhla/i, /สงขลา/, /송클라/],
    latitude: 7.1988,
    longitude: 100.5951,
    label: 'Songkhla',
  },
  {
    patterns: [/chiang\s*mai/i, /chiangmai/i, /เชียงใหม่/, /치앙\s*마이/, /치앙마이/],
    latitude: 18.7877,
    longitude: 98.9931,
    label: 'Chiang Mai',
  },
  {
    patterns: [/mae\s*rim/i, /แม่ริม/, /매림/],
    latitude: 18.9135,
    longitude: 98.945,
    label: 'Mae Rim',
  },
  {
    patterns: [/san\s*sai/i, /สันทราย/, /산사/],
    latitude: 18.85,
    longitude: 99.045,
    label: 'San Sai',
  },
];

export type ImportParseResult = {
  rows: ParsedImportRow[];
  errors: { line: number; message: string }[];
  gpsCount: number;
  noGpsCount: number;
};

/** 앱에 붙여넣을 수 있는 템플릿 (엑셀 1행으로 복사) */
export const ENCOUNTER_IMPORT_TEMPLATE_CSV = [
  'encountered_at,response_type,location_name,latitude,longitude,language_code,language_name,gospel_step_reached,method,notes',
  '2024-07-15,interested,Hat Yai Night Market,7.0086,100.4767,th,Thai,3,booklet,Hot Yai old record sample',
  '2023-11-02,accepted,Chiang Mai Sunday Market,18.7877,98.9931,th,Thai,6,any3,Chiang Mai old record sample',
].join('\n');

const RESPONSE_ALIASES: Record<string, ImportResponseType> = {
  accepted: 'accepted',
  interested: 'interested',
  declined: 'declined',
  revisit: 'revisit',
  영접: 'accepted',
  관심: 'interested',
  거절: 'declined',
  재방문: 'revisit',
};

const HEADER_ALIASES: Record<string, string> = {
  encountered_at: 'encountered_at',
  date: 'encountered_at',
  datetime: 'encountered_at',
  날짜: 'encountered_at',
  일시: 'encountered_at',
  response_type: 'response_type',
  response: 'response_type',
  반응: 'response_type',
  result: 'response_type',
  location_name: 'location_name',
  location: 'location_name',
  place: 'location_name',
  장소: 'location_name',
  latitude: 'latitude',
  lat: 'latitude',
  위도: 'latitude',
  longitude: 'longitude',
  lng: 'longitude',
  lon: 'longitude',
  경도: 'longitude',
  language_code: 'language_code',
  lang: 'language_code',
  언어코드: 'language_code',
  language_name: 'language_name',
  language: 'language_name',
  언어: 'language_name',
  gospel_step_reached: 'gospel_step_reached',
  step: 'gospel_step_reached',
  단계: 'gospel_step_reached',
  method: 'method',
  방식: 'method',
  notes: 'notes',
  note: 'notes',
  memo: 'notes',
  메모: 'notes',
};

/** RFC4180에 가까운 간단 CSV 파서 (따옴표·쉼표 지원) */
export function parseCsvText(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let inQuotes = false;

  const pushCell = () => {
    row.push(cell);
    cell = '';
  };
  const pushRow = () => {
    // 완전히 빈 줄은 건너뜀
    if (row.length === 1 && row[0].trim() === '') {
      row = [];
      return;
    }
    rows.push(row);
    row = [];
  };

  const input = text.replace(/^\uFEFF/, '');
  for (let i = 0; i < input.length; i += 1) {
    const ch = input[i];
    const next = input[i + 1];

    if (inQuotes) {
      if (ch === '"' && next === '"') {
        cell += '"';
        i += 1;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        cell += ch;
      }
      continue;
    }

    if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      pushCell();
    } else if (ch === '\n') {
      pushCell();
      pushRow();
    } else if (ch === '\r') {
      // ignore CR (handle CRLF via \n)
    } else {
      cell += ch;
    }
  }
  pushCell();
  if (row.length > 1 || (row.length === 1 && row[0].trim() !== '')) {
    pushRow();
  }
  return rows;
}

function normalizeHeader(raw: string): string | null {
  const key = raw.trim().toLowerCase().replace(/\s+/g, '_');
  return HEADER_ALIASES[key] ?? null;
}

function parseResponse(raw: string): ImportResponseType | null {
  const key = raw.trim().toLowerCase();
  return RESPONSE_ALIASES[key] ?? RESPONSE_ALIASES[raw.trim()] ?? null;
}

function parseMethod(raw: string | undefined): 'any3' | 'c2c' | 'booklet' {
  const key = (raw ?? '').trim().toLowerCase();
  if (key === 'any3') return 'any3';
  if (key === 'c2c') return 'c2c';
  return 'booklet';
}

function parseNumber(raw: string | undefined): number | null {
  if (raw == null || String(raw).trim() === '') return null;
  const n = Number(String(raw).trim().replace(',', '.'));
  return Number.isFinite(n) ? n : null;
}

function parseDateIso(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  // 이미 ISO면 통과
  const asDate = new Date(trimmed);
  if (!Number.isNaN(asDate.getTime())) {
    return asDate.toISOString();
  }
  // YYYY/MM/DD or YYYY.MM.DD
  const m = trimmed.match(/^(\d{4})[./-](\d{1,2})[./-](\d{1,2})(?:[ T](\d{1,2}):(\d{2})(?::(\d{2}))?)?$/);
  if (!m) return null;
  const y = Number(m[1]);
  const mo = Number(m[2]);
  const d = Number(m[3]);
  const hh = Number(m[4] ?? 12);
  const mm = Number(m[5] ?? 0);
  const ss = Number(m[6] ?? 0);
  const dt = new Date(Date.UTC(y, mo - 1, d, hh, mm, ss));
  if (Number.isNaN(dt.getTime())) return null;
  return dt.toISOString();
}

/** CSV 텍스트 → 검증된 가져오기 행 */
export function parseEncounterImportCsv(text: string): ImportParseResult {
  const table = parseCsvText(text);
  const errors: ImportParseResult['errors'] = [];
  const rows: ParsedImportRow[] = [];

  if (table.length < 2) {
    errors.push({ line: 1, message: '헤더와 데이터 행이 필요합니다.' });
    return { rows, errors, gpsCount: 0, noGpsCount: 0 };
  }

  const headerCells = table[0];
  const colIndex: Partial<Record<string, number>> = {};
  headerCells.forEach((cell, idx) => {
    const canon = normalizeHeader(cell);
    if (canon) colIndex[canon] = idx;
  });

  if (colIndex.encountered_at == null || colIndex.response_type == null) {
    errors.push({
      line: 1,
      message: '필수 헤더: encountered_at(날짜), response_type(반응). 템플릿을 복사해 주세요.',
    });
    return { rows, errors, gpsCount: 0, noGpsCount: 0 };
  }

  for (let r = 1; r < table.length; r += 1) {
    const line = r + 1;
    const cells = table[r];
    const get = (key: string) => {
      const idx = colIndex[key];
      return idx == null ? '' : String(cells[idx] ?? '').trim();
    };

    const encounteredAt = parseDateIso(get('encountered_at'));
    if (!encounteredAt) {
      errors.push({ line, message: `날짜를 읽지 못함: "${get('encountered_at')}"` });
      continue;
    }

    const response = parseResponse(get('response_type'));
    if (!response) {
      errors.push({
        line,
        message: `반응값이 올바르지 않음: "${get('response_type')}" (accepted/interested/declined/revisit)`,
      });
      continue;
    }

    const latitude = parseNumber(get('latitude'));
    const longitude = parseNumber(get('longitude'));
    const hasGps =
      latitude != null &&
      longitude != null &&
      latitude >= -90 &&
      latitude <= 90 &&
      longitude >= -180 &&
      longitude <= 180;

    if ((latitude != null || longitude != null) && !hasGps) {
      errors.push({ line, message: '위도/경도 값이 범위를 벗어났습니다.' });
      continue;
    }

    const stepRaw = parseNumber(get('gospel_step_reached'));
    const gospel_step_reached =
      stepRaw == null ? 0 : Math.max(0, Math.min(6, Math.round(stepRaw)));

    rows.push({
      line,
      encountered_at: encounteredAt,
      response_type: response,
      method: parseMethod(get('method')),
      language_code: get('language_code') || 'th',
      language_name: get('language_name') || 'Thai',
      gospel_step_reached,
      location_name: get('location_name') || null,
      latitude: hasGps ? latitude : null,
      longitude: hasGps ? longitude : null,
      notes: get('notes') || null,
      hasGps,
    });
  }

  return {
    rows,
    errors,
    gpsCount: rows.filter((row) => row.hasGps).length,
    noGpsCount: rows.filter((row) => !row.hasGps).length,
  };
}

/** 장소명에서 알려진 시/군 중심 좌표를 찾아 반환 */
export function matchKnownPlaceCenter(
  locationName: string | null | undefined
): { latitude: number; longitude: number; label: string } | null {
  const text = (locationName ?? '').trim();
  if (!text) {
    return null;
  }
  for (const place of KNOWN_PLACE_CENTERS) {
    if (place.patterns.some((re) => re.test(text))) {
      return {
        latitude: place.latitude,
        longitude: place.longitude,
        label: place.label,
      };
    }
  }
  return null;
}

/**
 * GPS 없는 행에 장소명 기반 대략 좌표를 채웁니다.
 * @returns 보정된 행 + 보정 건수
 */
export function applyApproxGpsFromPlaceNames(rows: ParsedImportRow[]): {
  rows: ParsedImportRow[];
  approxCount: number;
} {
  let approxCount = 0;
  const next = rows.map((row) => {
    if (row.hasGps) {
      return row;
    }
    const hit = matchKnownPlaceCenter(row.location_name);
    if (!hit) {
      return row;
    }
    approxCount += 1;
    const noteTag = `[approx:${hit.label}]`;
    const notes = row.notes?.includes(noteTag)
      ? row.notes
      : [row.notes, noteTag].filter(Boolean).join(' ');
    return {
      ...row,
      latitude: hit.latitude,
      longitude: hit.longitude,
      hasGps: true,
      approxGps: true,
      notes,
    };
  });
  return { rows: next, approxCount };
}
