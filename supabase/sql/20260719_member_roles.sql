-- supabase/sql/20260719_member_roles.sql
-- 직분 임명(이력) 테이블 + members.role 직분 확장
-- Supabase SQL Editor에서 실행하세요.

-- =============================================
-- 1. members.role 에 pastor / district_leader 추가
-- =============================================
ALTER TABLE members DROP CONSTRAINT IF EXISTS members_role_check;

ALTER TABLE members
  ADD CONSTRAINT members_role_check
  CHECK (role IN ('pastor', 'district_leader', 'leader', 'co_leader', 'member'));

-- =============================================
-- 2. 직분 이력 테이블
-- =============================================
CREATE TABLE IF NOT EXISTS member_roles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  member_id UUID NOT NULL REFERENCES members(id) ON DELETE CASCADE,
  church_role TEXT NOT NULL
    CHECK (church_role IN ('pastor', 'district_leader', 'leader', 'co_leader', 'member')),
  appointed_at DATE NOT NULL DEFAULT CURRENT_DATE,
  notes TEXT,
  is_current BOOLEAN DEFAULT TRUE,
  created_at TIMESTAMPTZ DEFAULT now()
);

CREATE INDEX IF NOT EXISTS member_roles_member_id_idx ON member_roles (member_id);
CREATE INDEX IF NOT EXISTS member_roles_current_idx ON member_roles (member_id, is_current);

-- =============================================
-- 3. RLS
-- =============================================
ALTER TABLE member_roles ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "authenticated_all_member_roles" ON member_roles;
CREATE POLICY "authenticated_all_member_roles"
  ON member_roles FOR ALL TO authenticated USING (true) WITH CHECK (true);
