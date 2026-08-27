-- supabase/sql/20260826_rls_by_role.sql
-- 이 파일은 이미 운영 DB에 적용된 상태를 문서화한 것입니다.
-- 정책 목록은 Supabase에서 뽑은 현재 RLS와 동일합니다.
-- 함수 본문은 정책이 호출하는 my_church_role / my_member_ids / my_house_church_ids
-- (STEP 8 정의)입니다. DROP POLICY IF EXISTS 후 다시 만들므로 여러 번 실행해도 안전합니다.

-- ============================================================
-- 함수 (정책보다 먼저 — 정책 USING/WITH CHECK가 이 함수에 의존)
-- ============================================================

CREATE OR REPLACE FUNCTION public.my_church_role()
RETURNS TEXT
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT COALESCE(
    (
      SELECT mr.church_role
      FROM member_roles mr
      JOIN members m ON m.id = mr.member_id
      WHERE m.user_id = auth.uid()
        AND mr.is_current
      ORDER BY CASE mr.church_role
                 WHEN 'pastor'          THEN 1
                 WHEN 'district_leader' THEN 2
                 WHEN 'leader'          THEN 3
                 WHEN 'co_leader'       THEN 4
                 ELSE 5
               END
      LIMIT 1
    ),
    'member'
  );
$$;

CREATE OR REPLACE FUNCTION public.my_member_ids()
RETURNS SETOF UUID
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT id
  FROM members
  WHERE user_id = auth.uid();
$$;

-- house_churches.leader_id / co_leader_id → auth.users.id
-- districts.leader_id 는 계획서상 members.id 를 가리킵니다.
CREATE OR REPLACE FUNCTION public.my_house_church_ids()
RETURNS SETOF UUID
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT hc.id
  FROM house_churches hc
  WHERE hc.leader_id = auth.uid()
     OR hc.co_leader_id = auth.uid()
     OR hc.id IN (SELECT house_church_id FROM members WHERE user_id = auth.uid())
     OR (
          public.my_church_role() = 'district_leader'
          AND hc.district_id IN (
            SELECT d.id
            FROM districts d
            WHERE d.leader_id IN (SELECT public.my_member_ids())
          )
        )
     OR public.my_church_role() = 'pastor';
$$;

GRANT EXECUTE ON FUNCTION public.my_church_role() TO authenticated;
GRANT EXECUTE ON FUNCTION public.my_member_ids() TO authenticated;
GRANT EXECUTE ON FUNCTION public.my_house_church_ids() TO authenticated;

ALTER TABLE public.districts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.encounters ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.house_churches ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.meeting_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.member_roles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.members ENABLE ROW LEVEL SECURITY;

-- ============================================================
-- districts
-- ============================================================

DROP POLICY IF EXISTS "districts_select_all" ON public.districts;
CREATE POLICY "districts_select_all"
  ON public.districts
  FOR SELECT
  TO authenticated
  USING (true);

DROP POLICY IF EXISTS "districts_write_leader" ON public.districts;
CREATE POLICY "districts_write_leader"
  ON public.districts
  FOR ALL
  TO authenticated
  USING (my_church_role() = ANY (ARRAY['district_leader'::text, 'pastor'::text]))
  WITH CHECK (my_church_role() = ANY (ARRAY['district_leader'::text, 'pastor'::text]));

-- ============================================================
-- encounters
-- ============================================================

DROP POLICY IF EXISTS "enc_own" ON public.encounters;
CREATE POLICY "enc_own"
  ON public.encounters
  FOR ALL
  TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

DROP POLICY IF EXISTS "encounters_delete_own" ON public.encounters;
CREATE POLICY "encounters_delete_own"
  ON public.encounters
  FOR DELETE
  TO authenticated
  USING (user_id = auth.uid());

DROP POLICY IF EXISTS "encounters_insert_own" ON public.encounters;
CREATE POLICY "encounters_insert_own"
  ON public.encounters
  FOR INSERT
  TO authenticated
  WITH CHECK (user_id = auth.uid());

DROP POLICY IF EXISTS "encounters_select_own" ON public.encounters;
CREATE POLICY "encounters_select_own"
  ON public.encounters
  FOR SELECT
  TO authenticated
  USING (user_id = auth.uid());

DROP POLICY IF EXISTS "encounters_update_own" ON public.encounters;
CREATE POLICY "encounters_update_own"
  ON public.encounters
  FOR UPDATE
  TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

-- ============================================================
-- house_churches
-- ============================================================

DROP POLICY IF EXISTS "hc_delete_pastor" ON public.house_churches;
CREATE POLICY "hc_delete_pastor"
  ON public.house_churches
  FOR DELETE
  TO authenticated
  USING (my_church_role() = 'pastor'::text);

DROP POLICY IF EXISTS "hc_insert_leader" ON public.house_churches;
CREATE POLICY "hc_insert_leader"
  ON public.house_churches
  FOR INSERT
  TO authenticated
  WITH CHECK (my_church_role() = ANY (ARRAY['leader'::text, 'district_leader'::text, 'pastor'::text]));

DROP POLICY IF EXISTS "hc_select_scoped" ON public.house_churches;
CREATE POLICY "hc_select_scoped"
  ON public.house_churches
  FOR SELECT
  TO authenticated
  USING (id IN (SELECT my_house_church_ids() AS my_house_church_ids));

DROP POLICY IF EXISTS "hc_update_scoped" ON public.house_churches;
CREATE POLICY "hc_update_scoped"
  ON public.house_churches
  FOR UPDATE
  TO authenticated
  USING (
    (leader_id = auth.uid())
    OR (co_leader_id = auth.uid())
    OR (my_church_role() = ANY (ARRAY['district_leader'::text, 'pastor'::text]))
  )
  WITH CHECK (
    (leader_id = auth.uid())
    OR (co_leader_id = auth.uid())
    OR (my_church_role() = ANY (ARRAY['district_leader'::text, 'pastor'::text]))
  );

-- ============================================================
-- meeting_logs
-- ============================================================

DROP POLICY IF EXISTS "logs_scoped" ON public.meeting_logs;
CREATE POLICY "logs_scoped"
  ON public.meeting_logs
  FOR ALL
  TO authenticated
  USING (house_church_id IN (SELECT my_house_church_ids() AS my_house_church_ids))
  WITH CHECK (house_church_id IN (SELECT my_house_church_ids() AS my_house_church_ids));

-- ============================================================
-- member_roles
-- ============================================================

DROP POLICY IF EXISTS "roles_select_scoped" ON public.member_roles;
CREATE POLICY "roles_select_scoped"
  ON public.member_roles
  FOR SELECT
  TO authenticated
  USING (
    (member_id IN (SELECT my_member_ids() AS my_member_ids))
    OR (
      member_id IN (
        SELECT members.id
        FROM members
        WHERE members.house_church_id IN (SELECT my_house_church_ids() AS my_house_church_ids)
      )
    )
  );

DROP POLICY IF EXISTS "roles_write_pastor" ON public.member_roles;
CREATE POLICY "roles_write_pastor"
  ON public.member_roles
  FOR ALL
  TO authenticated
  USING (my_church_role() = 'pastor'::text)
  WITH CHECK (my_church_role() = 'pastor'::text);

-- ============================================================
-- members
-- ============================================================

DROP POLICY IF EXISTS "members_select_scoped" ON public.members;
CREATE POLICY "members_select_scoped"
  ON public.members
  FOR SELECT
  TO authenticated
  USING (
    (user_id = auth.uid())
    OR (house_church_id IN (SELECT my_house_church_ids() AS my_house_church_ids))
  );

DROP POLICY IF EXISTS "members_write_scoped" ON public.members;
CREATE POLICY "members_write_scoped"
  ON public.members
  FOR ALL
  TO authenticated
  USING (
    (user_id = auth.uid())
    OR (house_church_id IN (SELECT my_house_church_ids() AS my_house_church_ids))
  )
  WITH CHECK (
    (user_id = auth.uid())
    OR (house_church_id IN (SELECT my_house_church_ids() AS my_house_church_ids))
  );
