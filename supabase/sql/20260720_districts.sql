-- supabase/sql/20260720_districts.sql
-- 구역(districts) 테이블 + house_churches.district_id
-- Supabase SQL Editor에서 실행하세요.

-- =============================================
-- 1. 구역 테이블
-- =============================================
CREATE TABLE IF NOT EXISTS districts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  -- 구역장: members.id (구역장 직분 성도)
  leader_id UUID REFERENCES members(id) ON DELETE SET NULL,
  notes TEXT,
  is_active BOOLEAN DEFAULT TRUE,
  created_at TIMESTAMPTZ DEFAULT now(),
  updated_at TIMESTAMPTZ DEFAULT now()
);

CREATE INDEX IF NOT EXISTS districts_leader_id_idx ON districts (leader_id);

-- =============================================
-- 2. 목장 ↔ 구역 연결
-- =============================================
ALTER TABLE house_churches
  ADD COLUMN IF NOT EXISTS district_id UUID REFERENCES districts(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS house_churches_district_id_idx ON house_churches (district_id);

-- =============================================
-- 3. RLS
-- =============================================
ALTER TABLE districts ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "authenticated_all_districts" ON districts;
CREATE POLICY "authenticated_all_districts"
  ON districts FOR ALL TO authenticated USING (true) WITH CHECK (true);
