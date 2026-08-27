-- 대시보드 '목장 재생산' 섹션용 집계 뷰입니다.
-- Supabase SQL Editor에서 이 파일 전체를 한 번 실행하세요.
-- security_invoker: 조회하는 사용자의 RLS가 그대로 적용됩니다.

DROP VIEW IF EXISTS public.v_lineage_depth;
DROP VIEW IF EXISTS public.v_house_church_summary;

CREATE VIEW public.v_house_church_summary
WITH (security_invoker = true)
AS
SELECT
  hc.id,
  hc.name,
  hc.parent_house_church_id,
  (
    SELECT COUNT(*)::integer
    FROM public.members m
    WHERE m.house_church_id = hc.id
  ) AS member_count,
  (
    SELECT COUNT(*)::integer
    FROM public.house_churches c
    WHERE c.parent_house_church_id = hc.id
      AND c.is_active IS DISTINCT FROM false
  ) AS child_count,
  (
    SELECT COUNT(*)::integer
    FROM public.meeting_logs ml
    WHERE ml.house_church_id = hc.id
      AND ml.meeting_date > CURRENT_DATE - 90
  ) AS meetings_90d,
  (
    SELECT ROUND(AVG(ml.attendee_count), 1)
    FROM public.meeting_logs ml
    WHERE ml.house_church_id = hc.id
      AND ml.meeting_date > CURRENT_DATE - 90
  ) AS avg_attendance_90d,
  hc.created_at
FROM public.house_churches hc
WHERE hc.is_active IS DISTINCT FROM false;

CREATE VIEW public.v_lineage_depth
WITH (security_invoker = true)
AS
WITH RECURSIVE visible AS (
  SELECT
    id,
    name,
    parent_house_church_id
  FROM public.house_churches
  WHERE is_active IS DISTINCT FROM false
),
lineage AS (
  SELECT
    v.id,
    v.name,
    v.parent_house_church_id,
    1 AS depth
  FROM visible v
  WHERE v.parent_house_church_id IS NULL
     OR NOT EXISTS (
       SELECT 1 FROM visible p WHERE p.id = v.parent_house_church_id
     )
  UNION ALL
  SELECT
    c.id,
    c.name,
    c.parent_house_church_id,
    l.depth + 1
  FROM visible c
  JOIN lineage l ON c.parent_house_church_id = l.id
)
SELECT * FROM lineage;

GRANT SELECT ON public.v_house_church_summary TO authenticated;
GRANT SELECT ON public.v_lineage_depth TO authenticated;

NOTIFY pgrst, 'reload schema';
