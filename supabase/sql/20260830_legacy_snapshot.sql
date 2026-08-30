-- supabase/sql/20260830_legacy_snapshot.sql
-- 웹 전환(멀티테넌트 church_id 추가) 직전 안전 스냅샷.
--
-- 하는 일: public 스키마의 모든 테이블을 legacy 스키마로 통째 복사합니다.
--          원본 public 테이블은 전혀 건드리지 않습니다. (복사만, 삭제·수정 없음)
-- 결과 예: public.encounters  ->  legacy.encounters_20260830
--
-- 실행 위치: Supabase 대시보드 → SQL Editor (Cursor 터미널 아님)
-- 여러 번 실행해도 안전합니다 (IF NOT EXISTS).

-- ============================================================
-- STEP 1. 스냅샷 뜨기
-- ============================================================
DO $snap$
DECLARE
  r      RECORD;
  stamp  TEXT := to_char(now(), 'YYYYMMDD');
  target TEXT;
BEGIN
  EXECUTE 'CREATE SCHEMA IF NOT EXISTS legacy';

  FOR r IN
    SELECT tablename
    FROM pg_tables
    WHERE schemaname = 'public'
    ORDER BY tablename
  LOOP
    target := r.tablename || '_' || stamp;
    EXECUTE format(
      'CREATE TABLE IF NOT EXISTS legacy.%I AS SELECT * FROM public.%I',
      target, r.tablename
    );
    RAISE NOTICE '복사 완료: public.% -> legacy.%', r.tablename, target;
  END LOOP;
END
$snap$;

-- ============================================================
-- STEP 1-B. 사본 테이블에 RLS 켜기 (정책은 만들지 않음)
--           = 앱(anon/authenticated)에서는 아무것도 안 보임.
--             대시보드(관리자 권한)에서는 그대로 보입니다.
-- ============================================================
DO $rls$
DECLARE r RECORD;
BEGIN
  FOR r IN
    SELECT tablename FROM pg_tables WHERE schemaname = 'legacy'
  LOOP
    EXECUTE format('ALTER TABLE legacy.%I ENABLE ROW LEVEL SECURITY', r.tablename);
    EXECUTE format('ALTER TABLE legacy.%I FORCE ROW LEVEL SECURITY', r.tablename);
  END LOOP;
END
$rls$;

-- ============================================================
-- STEP 2. 실수로도 못 고치게 잠그기
-- ============================================================
REVOKE INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA legacy FROM authenticated, anon;
REVOKE USAGE ON SCHEMA legacy FROM authenticated, anon;

-- ============================================================
-- STEP 3. 검증 — 원본과 사본의 행 수가 같아야 합니다
--          (아래 SELECT를 따로 실행해서 눈으로 확인하세요)
-- ============================================================
SELECT
  o.relname                        AS 원본테이블,
  o.n_live_tup                     AS 원본_대략행수,
  c.relname                        AS 사본테이블,
  (SELECT count(*)
     FROM pg_class x
     WHERE x.oid = c.oid)          AS 사본존재
FROM pg_stat_user_tables o
LEFT JOIN pg_class c
  ON c.relname = o.relname || '_' || to_char(now(), 'YYYYMMDD')
 AND c.relnamespace = 'legacy'::regnamespace
WHERE o.schemaname = 'public'
ORDER BY o.relname;

-- 정확한 행 수를 보고 싶으면 테이블별로 직접 비교하세요:
-- SELECT (SELECT count(*) FROM public.encounters) AS 원본,
--        (SELECT count(*) FROM legacy.encounters_20260830) AS 사본;
