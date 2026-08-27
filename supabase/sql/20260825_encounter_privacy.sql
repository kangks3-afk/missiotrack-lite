-- supabase/sql/20260825_encounter_privacy.sql
-- 전도 기록에 별명(alias)과 위치 정밀도(location_precision)를 저장합니다.
-- 새 기록의 앱 기본값은 blurred(약 100m)이며, exact를 고른 경우만 원본 GPS를 넣습니다.
-- Supabase Dashboard → SQL Editor 에서 이 파일 내용을 실행하세요.

ALTER TABLE encounters
  ADD COLUMN IF NOT EXISTS alias TEXT;

ALTER TABLE encounters
  ADD COLUMN IF NOT EXISTS location_precision TEXT;

COMMENT ON COLUMN encounters.alias IS
  '현장에서 입력한 별명/가명. 실명 대신 목록·지도·상세에 표시합니다.';

COMMENT ON COLUMN encounters.location_precision IS
  'exact | blurred | area_only | hidden. latitude/longitude 는 이 정밀도로 줄인 값만 저장합니다.';
