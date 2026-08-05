-- supabase/sql/20260603_gospel_scripts_unique.sql
-- AI 번역 캐싱을 안정적으로 하기 위한 SQL입니다.
-- 같은 언어(language_code)의 같은 단계(step_number)는 한 번만 저장되도록 unique 기준을 추가합니다.

create unique index if not exists gospel_scripts_language_step_unique
on public.gospel_scripts (language_code, step_number);
