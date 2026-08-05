-- supabase/sql/20260803_thailand_admin_columns.sql
-- 태국 행정구역(amphoe / province) 컬럼을 house_churches · encounters 에 추가합니다.
-- Supabase Dashboard → SQL Editor 에서 이 파일 내용을 실행하세요.

-- 목장 테이블에 행정구역 컬럼 추가
ALTER TABLE house_churches
  ADD COLUMN IF NOT EXISTS amp_code TEXT,
  ADD COLUMN IF NOT EXISTS amp_th TEXT,
  ADD COLUMN IF NOT EXISTS amp_en TEXT,
  ADD COLUMN IF NOT EXISTS pro_code TEXT,
  ADD COLUMN IF NOT EXISTS pro_th TEXT,
  ADD COLUMN IF NOT EXISTS pro_en TEXT;

-- 전도 기록 테이블에도 동일하게 추가 (지역별 전도 현황 집계용)
ALTER TABLE encounters
  ADD COLUMN IF NOT EXISTS amp_code TEXT,
  ADD COLUMN IF NOT EXISTS amp_th TEXT,
  ADD COLUMN IF NOT EXISTS amp_en TEXT,
  ADD COLUMN IF NOT EXISTS pro_code TEXT,
  ADD COLUMN IF NOT EXISTS pro_th TEXT,
  ADD COLUMN IF NOT EXISTS pro_en TEXT;

-- 조회 속도를 위한 인덱스
CREATE INDEX IF NOT EXISTS idx_house_churches_amp_code ON house_churches(amp_code);
CREATE INDEX IF NOT EXISTS idx_encounters_amp_code ON encounters(amp_code);

COMMENT ON COLUMN house_churches.amp_code IS '태국 amphoe(군) 코드';
COMMENT ON COLUMN house_churches.amp_th IS '태국 amphoe 태국어 이름';
COMMENT ON COLUMN house_churches.amp_en IS '태국 amphoe 영문 이름';
COMMENT ON COLUMN house_churches.pro_code IS '태국 province(도) 코드';
COMMENT ON COLUMN house_churches.pro_th IS '태국 province 태국어 이름';
COMMENT ON COLUMN house_churches.pro_en IS '태국 province 영문 이름';

COMMENT ON COLUMN encounters.amp_code IS '태국 amphoe(군) 코드';
COMMENT ON COLUMN encounters.amp_th IS '태국 amphoe 태국어 이름';
COMMENT ON COLUMN encounters.amp_en IS '태국 amphoe 영문 이름';
COMMENT ON COLUMN encounters.pro_code IS '태국 province(도) 코드';
COMMENT ON COLUMN encounters.pro_th IS '태국 province 태국어 이름';
COMMENT ON COLUMN encounters.pro_en IS '태국 province 영문 이름';
