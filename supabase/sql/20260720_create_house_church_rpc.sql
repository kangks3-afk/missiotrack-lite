-- supabase/sql/20260720_create_house_church_rpc.sql
-- 목장 생성 RPC (RLS에 막혀도 로그인한 사용자는 생성 가능)
-- Supabase SQL Editor에서 이 파일 전체를 실행하세요.

-- 1) RLS 정책도 함께 보정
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

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE house_churches TO authenticated;
GRANT USAGE ON SCHEMA public TO authenticated;

-- 2) 목장 생성 함수 (SECURITY DEFINER → RLS 우회, 로그인 필수)
CREATE OR REPLACE FUNCTION public.create_house_church(
  p_name TEXT,
  p_meeting_day TEXT DEFAULT NULL,
  p_meeting_time TEXT DEFAULT NULL,
  p_location_address TEXT DEFAULT NULL
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user_id UUID;
  v_id UUID;
BEGIN
  v_user_id := auth.uid();

  IF v_user_id IS NULL THEN
    RAISE EXCEPTION '로그인이 필요합니다.';
  END IF;

  IF p_name IS NULL OR btrim(p_name) = '' THEN
    RAISE EXCEPTION '목장 이름을 입력해주세요.';
  END IF;

  INSERT INTO public.house_churches (
    name,
    meeting_day,
    meeting_time,
    location_address,
    leader_id,
    is_active
  )
  VALUES (
    btrim(p_name),
    p_meeting_day,
    NULLIF(btrim(COALESCE(p_meeting_time, '')), ''),
    NULLIF(btrim(COALESCE(p_location_address, '')), ''),
    v_user_id,
    TRUE
  )
  RETURNING id INTO v_id;

  RETURN v_id;
END;
$$;

REVOKE ALL ON FUNCTION public.create_house_church(TEXT, TEXT, TEXT, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.create_house_church(TEXT, TEXT, TEXT, TEXT) TO authenticated;
