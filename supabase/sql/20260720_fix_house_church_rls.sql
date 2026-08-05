-- supabase/sql/20260720_fix_house_church_rls.sql
-- 목장 저장이 RLS에 막힐 때 실행하세요.
-- (INSERT/SELECT 정책이 없거나 WITH CHECK 가 빠지면 저장이 실패합니다.)

-- 기존 광역 정책이 있으면 제거 후 재생성
DROP POLICY IF EXISTS "authenticated_all_hc" ON house_churches;
DROP POLICY IF EXISTS "authenticated_all_hc_select" ON house_churches;
DROP POLICY IF EXISTS "authenticated_all_hc_insert" ON house_churches;
DROP POLICY IF EXISTS "authenticated_all_hc_update" ON house_churches;
DROP POLICY IF EXISTS "authenticated_all_hc_delete" ON house_churches;

ALTER TABLE house_churches ENABLE ROW LEVEL SECURITY;

CREATE POLICY "authenticated_all_hc_select"
  ON house_churches FOR SELECT TO authenticated
  USING (true);

CREATE POLICY "authenticated_all_hc_insert"
  ON house_churches FOR INSERT TO authenticated
  WITH CHECK (true);

CREATE POLICY "authenticated_all_hc_update"
  ON house_churches FOR UPDATE TO authenticated
  USING (true) WITH CHECK (true);

CREATE POLICY "authenticated_all_hc_delete"
  ON house_churches FOR DELETE TO authenticated
  USING (true);

-- members / meeting_logs 도 동일하게 보정아 둡니다 (성도·모임 저장 대비)
DROP POLICY IF EXISTS "authenticated_all_members" ON members;
CREATE POLICY "authenticated_all_members"
  ON members FOR ALL TO authenticated USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "authenticated_all_logs" ON meeting_logs;
CREATE POLICY "authenticated_all_logs"
  ON meeting_logs FOR ALL TO authenticated USING (true) WITH CHECK (true);

GRANT SELECT, INSERT, UPDATE, DELETE ON house_churches TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON members TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON meeting_logs TO authenticated;
