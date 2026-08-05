-- supabase/sql/20260716_house_church_system_b.sql
-- Missiotrack 2단계 시스템B: 목장(가정교회) 관리 테이블
-- Supabase SQL Editor에서 실행하세요.

-- =============================================
-- 1. 목장(가정교회) 테이블
-- =============================================
CREATE TABLE IF NOT EXISTS house_churches (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  leader_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  co_leader_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  location_address TEXT,
  latitude DOUBLE PRECISION,
  longitude DOUBLE PRECISION,
  meeting_day TEXT,
  meeting_time TEXT,
  parent_house_church_id UUID REFERENCES house_churches(id) ON DELETE SET NULL,
  notes TEXT,
  is_active BOOLEAN DEFAULT TRUE,
  created_at TIMESTAMPTZ DEFAULT now(),
  updated_at TIMESTAMPTZ DEFAULT now()
);

-- =============================================
-- 2. 성도 명단 테이블
-- =============================================
CREATE TABLE IF NOT EXISTS members (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  house_church_id UUID REFERENCES house_churches(id) ON DELETE SET NULL,
  display_name TEXT NOT NULL,
  role TEXT DEFAULT 'member'
    CHECK (role IN ('leader', 'co_leader', 'member')),
  growth_stage TEXT DEFAULT 'seed'
    CHECK (growth_stage IN ('seed', 'sprout', 'tree', 'minister')),
  joined_at DATE DEFAULT CURRENT_DATE,
  notes TEXT,
  created_at TIMESTAMPTZ DEFAULT now()
);

-- =============================================
-- 3. 모임 기록 테이블
-- =============================================
CREATE TABLE IF NOT EXISTS meeting_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  house_church_id UUID REFERENCES house_churches(id) ON DELETE CASCADE,
  meeting_date DATE NOT NULL,
  attendee_ids UUID[] DEFAULT '{}',
  attendee_count INTEGER DEFAULT 0,
  sharing_summary TEXT,
  prayer_requests TEXT,
  next_meeting_plan TEXT,
  created_by UUID REFERENCES auth.users(id),
  created_at TIMESTAMPTZ DEFAULT now()
);

-- =============================================
-- RLS (행 수준 보안)
-- =============================================
ALTER TABLE house_churches ENABLE ROW LEVEL SECURITY;
ALTER TABLE members ENABLE ROW LEVEL SECURITY;
ALTER TABLE meeting_logs ENABLE ROW LEVEL SECURITY;

-- 로그인한 사용자 전체 접근 허용
-- (3단계에서 직분별로 세분화)
DROP POLICY IF EXISTS "authenticated_all_hc" ON house_churches;
CREATE POLICY "authenticated_all_hc"
  ON house_churches FOR ALL TO authenticated USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "authenticated_all_members" ON members;
CREATE POLICY "authenticated_all_members"
  ON members FOR ALL TO authenticated USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "authenticated_all_logs" ON meeting_logs;
CREATE POLICY "authenticated_all_logs"
  ON meeting_logs FOR ALL TO authenticated USING (true) WITH CHECK (true);
