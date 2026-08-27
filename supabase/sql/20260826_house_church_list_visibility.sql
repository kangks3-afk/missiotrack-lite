-- 목장 목록이 STEP 8 RLS 때문에 통째로 비는 문제를 보정합니다.
-- 계정-성도 미연결(테스트 계정 포함)이거나 담임/구역장이면 목록을 볼 수 있습니다.
-- Supabase SQL Editor에서 이 파일 전체를 한 번 실행하세요.

CREATE OR REPLACE FUNCTION public.list_house_churches_for_app()
RETURNS SETOF public.house_churches
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_role text;
  v_linked boolean;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION '로그인이 필요합니다.';
  END IF;

  SELECT EXISTS (
    SELECT 1
    FROM public.members m
    WHERE m.user_id = v_uid
  )
  INTO v_linked;

  BEGIN
    v_role := public.my_church_role();
  EXCEPTION
    WHEN undefined_function THEN
      v_role := NULL;
  END;

  IF (NOT COALESCE(v_linked, false))
     OR v_role IN ('pastor', 'district_leader') THEN
    RETURN QUERY
    SELECT h.*
    FROM public.house_churches h
    WHERE h.is_active IS DISTINCT FROM false
    ORDER BY h.created_at DESC NULLS LAST;
    RETURN;
  END IF;

  RETURN QUERY
  SELECT h.*
  FROM public.house_churches h
  WHERE h.is_active IS DISTINCT FROM false
    AND (
      h.leader_id = v_uid
      OR h.id IN (
        SELECT m.house_church_id
        FROM public.members m
        WHERE m.user_id = v_uid
          AND m.house_church_id IS NOT NULL
      )
      OR h.parent_house_church_id IN (
        SELECT m.house_church_id
        FROM public.members m
        WHERE m.user_id = v_uid
          AND m.house_church_id IS NOT NULL
      )
    )
  ORDER BY h.created_at DESC NULLS LAST;
END;
$$;

REVOKE ALL ON FUNCTION public.list_house_churches_for_app() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.list_house_churches_for_app() TO authenticated;

-- 테이블 직접 SELECT도 미연결 계정에서 비지 않게 합니다 (기존 STEP 8 정책과 OR).
DROP POLICY IF EXISTS hc_select_unlinked_accounts ON public.house_churches;
CREATE POLICY hc_select_unlinked_accounts
  ON public.house_churches
  FOR SELECT
  TO authenticated
  USING (
    NOT EXISTS (
      SELECT 1
      FROM public.members m
      WHERE m.user_id = auth.uid()
    )
  );

NOTIFY pgrst, 'reload schema';
