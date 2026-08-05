-- supabase/sql/20260604_encounters_method.sql
-- 전도 기록에 어떤 방식으로 복음을 전했는지 저장하기 위한 컬럼입니다.
-- 예: any3, c2c, booklet

alter table public.encounters
add column if not exists method text;
