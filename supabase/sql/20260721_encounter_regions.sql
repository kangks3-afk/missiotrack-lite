-- supabase/sql/20260721_encounter_regions.sql
-- 전도 기록에 나라별 행정지역(지역 집계용) 컬럼을 추가합니다.
-- Supabase SQL Editor에서 실행하세요.

ALTER TABLE encounters
  ADD COLUMN IF NOT EXISTS country_code TEXT,
  ADD COLUMN IF NOT EXISTS admin_level_1 TEXT,
  ADD COLUMN IF NOT EXISTS admin_level_2 TEXT,
  ADD COLUMN IF NOT EXISTS locality TEXT,
  ADD COLUMN IF NOT EXISTS region_key TEXT,
  ADD COLUMN IF NOT EXISTS region_label TEXT;

CREATE INDEX IF NOT EXISTS encounters_region_key_idx ON encounters (region_key);
CREATE INDEX IF NOT EXISTS encounters_country_code_idx ON encounters (country_code);

COMMENT ON COLUMN encounters.country_code IS 'ISO 국가 코드 (예: TH, KR, US)';
COMMENT ON COLUMN encounters.admin_level_1 IS '짱왓/도/주 등 1차 행정구역';
COMMENT ON COLUMN encounters.admin_level_2 IS '구/군 등 2차 행정구역';
COMMENT ON COLUMN encounters.locality IS '도시(city)명';
COMMENT ON COLUMN encounters.region_key IS '집계용 정규화 키 (예: TH:Chiang Mai)';
COMMENT ON COLUMN encounters.region_label IS '분석 화면에 표시할 지역명';
