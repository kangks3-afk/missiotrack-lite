-- supabase/sql/20260830_legacy_verify.sql
-- legacy 스냅샷 검증: public 원본과 legacy 사본의 행 수를 나란히 비교합니다.
-- 읽기만 하는 쿼리입니다. 아무것도 바꾸지 않습니다.
--
-- 보는 법:
--   사본테이블이 비어 있음  -> 그 테이블은 아직 복사 안 됨
--   원본행수 = 사본행수      -> 정상
--   원본행수 > 사본행수      -> 복사 후 새 데이터가 들어옴 (문제 아님)

SELECT
  p.tablename AS 원본테이블,
  (xpath('/row/c/text()',
     query_to_xml(format('SELECT count(*) AS c FROM public.%I', p.tablename),
                  false, true, '')))[1]::text::bigint AS 원본행수,
  l.tablename AS 사본테이블,
  CASE WHEN l.tablename IS NULL THEN NULL ELSE
    (xpath('/row/c/text()',
       query_to_xml(format('SELECT count(*) AS c FROM legacy.%I', l.tablename),
                    false, true, '')))[1]::text::bigint
  END AS 사본행수,
  CASE
    WHEN l.tablename IS NULL THEN '❌ 사본 없음'
    ELSE '✅ 사본 있음'
  END AS 상태
FROM pg_tables p
LEFT JOIN pg_tables l
  ON l.schemaname = 'legacy'
 AND l.tablename  = p.tablename || '_' || to_char(now(), 'YYYYMMDD')
WHERE p.schemaname = 'public'
ORDER BY p.tablename;
