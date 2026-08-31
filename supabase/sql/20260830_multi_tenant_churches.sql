-- supabase/sql/20260830_multi_tenant_churches.sql
-- 멀티테넌트(교회 구분)를 기존 스키마 위에 얹습니다.
--
-- 실제 DB 상태 (2026-08-31 확인):
--   public.churches 는 이미 있음
--     id, name, pastor_id, location_address, member_count, created_at
--   districts.church_id 는 이미 있음
--   members / encounters / house_churches / meeting_logs 에는 church_id 없음
--
-- 이 파일은 churches 를 CREATE / DROP 하지 않습니다.
-- DELETE · DROP TABLE 없음. DROP POLICY IF EXISTS 후 정책만 다시 만듭니다.
--
-- 실행: Supabase 대시보드 → SQL Editor (앱/터미널에서 실행하지 마세요)
-- 여러 번 실행해도 안전합니다.

-- ============================================================
-- 1. 기존 churches 에 테넌트용 컬럼만 추가
-- ============================================================

ALTER TABLE public.churches
  ADD COLUMN IF NOT EXISTS slug TEXT,
  ADD COLUMN IF NOT EXISTS country_code TEXT,
  ADD COLUMN IF NOT EXISTS logo_url TEXT,
  ADD COLUMN IF NOT EXISTS theme_color TEXT,
  ADD COLUMN IF NOT EXISTS enabled_tracks JSONB NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS phase TEXT,
  ADD COLUMN IF NOT EXISTS parent_church_id UUID REFERENCES public.churches(id) ON DELETE SET NULL;

COMMENT ON TABLE public.churches IS '지역교회(테넌트). 기존 교회 정보 컬럼을 유지하고 slug 등으로 테넌트를 구분합니다.';
COMMENT ON COLUMN public.churches.slug IS '교회 고유 키. 기존 데이터는 home';

CREATE UNIQUE INDEX IF NOT EXISTS churches_slug_key
  ON public.churches (slug)
  WHERE slug IS NOT NULL;

ALTER TABLE public.churches ENABLE ROW LEVEL SECURITY;

-- ============================================================
-- 2. 테넌트 FK 컬럼 (districts 는 이미 있으므로 IF NOT EXISTS)
-- ============================================================

ALTER TABLE public.members
  ADD COLUMN IF NOT EXISTS church_id UUID REFERENCES public.churches(id);

ALTER TABLE public.encounters
  ADD COLUMN IF NOT EXISTS church_id UUID REFERENCES public.churches(id);

ALTER TABLE public.house_churches
  ADD COLUMN IF NOT EXISTS church_id UUID REFERENCES public.churches(id);

ALTER TABLE public.districts
  ADD COLUMN IF NOT EXISTS church_id UUID REFERENCES public.churches(id);

ALTER TABLE public.meeting_logs
  ADD COLUMN IF NOT EXISTS church_id UUID REFERENCES public.churches(id);

CREATE INDEX IF NOT EXISTS idx_members_church_id ON public.members (church_id);
CREATE INDEX IF NOT EXISTS idx_encounters_church_id ON public.encounters (church_id);
CREATE INDEX IF NOT EXISTS idx_house_churches_church_id ON public.house_churches (church_id);
CREATE INDEX IF NOT EXISTS idx_districts_church_id ON public.districts (church_id);
CREATE INDEX IF NOT EXISTS idx_meeting_logs_church_id ON public.meeting_logs (church_id);

-- districts.church_id 가 컬럼만 있고 FK 가 없을 수 있어, 없을 때만 붙입니다.
DO $fk$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'districts_church_id_fkey'
      AND conrelid = 'public.districts'::regclass
  ) THEN
    ALTER TABLE public.districts
      ADD CONSTRAINT districts_church_id_fkey
      FOREIGN KEY (church_id) REFERENCES public.churches(id);
  END IF;
EXCEPTION
  WHEN others THEN
    RAISE NOTICE 'districts.church_id FK 생략: %', SQLERRM;
END
$fk$;

-- ============================================================
-- 3. slug=home 교회 + 기존 행 church_id 채우기 (INSERT/UPDATE만)
-- ============================================================

-- 이미 교회 행이 있으면 가장 오래된 행에 slug=home 을 붙입니다.
UPDATE public.churches
SET
  slug = COALESCE(slug, 'home'),
  enabled_tracks = COALESCE(enabled_tracks, '["gospel","map","dashboard"]'::jsonb),
  phase = COALESCE(phase, 'existing')
WHERE id = (
  SELECT id
  FROM public.churches
  ORDER BY created_at ASC NULLS LAST
  LIMIT 1
)
  AND NOT EXISTS (SELECT 1 FROM public.churches WHERE slug = 'home');

-- 교회 행이 하나도 없을 때만 새로 넣습니다. (기존 name NOT NULL 가정)
INSERT INTO public.churches (name, slug, enabled_tracks, phase)
SELECT
  'Home Church',
  'home',
  '["gospel","map","dashboard"]'::jsonb,
  'existing'
WHERE NOT EXISTS (SELECT 1 FROM public.churches WHERE slug = 'home')
  AND NOT EXISTS (SELECT 1 FROM public.churches);

-- 위 INSERT 가 스킵됐고 slug=home 도 없으면, 아무 행에나 home 을 부여합니다.
UPDATE public.churches
SET slug = 'home'
WHERE slug IS NULL
  AND NOT EXISTS (SELECT 1 FROM public.churches WHERE slug = 'home')
  AND id = (
    SELECT id FROM public.churches ORDER BY created_at ASC NULLS LAST LIMIT 1
  );

UPDATE public.members
SET church_id = (SELECT id FROM public.churches WHERE slug = 'home' LIMIT 1)
WHERE church_id IS NULL;

UPDATE public.encounters
SET church_id = (SELECT id FROM public.churches WHERE slug = 'home' LIMIT 1)
WHERE church_id IS NULL;

UPDATE public.house_churches
SET church_id = (SELECT id FROM public.churches WHERE slug = 'home' LIMIT 1)
WHERE church_id IS NULL;

UPDATE public.districts
SET church_id = (SELECT id FROM public.churches WHERE slug = 'home' LIMIT 1)
WHERE church_id IS NULL;

UPDATE public.meeting_logs
SET church_id = (SELECT id FROM public.churches WHERE slug = 'home' LIMIT 1)
WHERE church_id IS NULL;

-- enabled_tracks 보정 (중요)
--   컬럼을 NOT NULL DEFAULT '[]' 로 추가했기 때문에, 기존 행은 NULL 이 아니라
--   빈 배열 '[]' 이 됩니다. 그래서 위쪽 COALESCE(enabled_tracks, ...) 는
--   기본 트랙을 절대 넣지 못하고 '[]' 그대로 남습니다.
--   앱이 enabled_tracks 로 화면을 켜고 끄게 되면 아무 트랙도 안 켜집니다.
UPDATE public.churches
SET enabled_tracks = '["gospel","map","dashboard"]'::jsonb
WHERE slug = 'home'
  AND (enabled_tracks IS NULL OR enabled_tracks = '[]'::jsonb);

-- ============================================================
-- 4. my_church_id() — 로그인한 사용자의 members.church_id
-- ============================================================

CREATE OR REPLACE FUNCTION public.my_church_id()
RETURNS UUID
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT m.church_id
  FROM public.members m
  WHERE m.user_id = auth.uid()
    AND m.church_id IS NOT NULL
  ORDER BY m.created_at ASC NULLS LAST
  LIMIT 1
$$;

GRANT EXECUTE ON FUNCTION public.my_church_id() TO authenticated;

-- 자기 교회만 조회. 정책은 함수 정의 뒤에 둡니다.
DROP POLICY IF EXISTS "churches_select_own" ON public.churches;
CREATE POLICY "churches_select_own"
  ON public.churches
  FOR SELECT
  TO authenticated
  USING (id = public.my_church_id());

GRANT SELECT ON TABLE public.churches TO authenticated;

-- ============================================================
-- 5. 20260826_rls_by_role.sql 정책을 다시 만들되
--    기존 USING/WITH CHECK 는 유지하고 church_id = my_church_id() 만 AND
--    member_roles 에는 church_id 컬럼이 없어 members 조인으로 제한합니다.
-- ============================================================

-- districts
-- 기존 SELECT 는 USING (true) 였음 → 테넌트만 남깁니다.
DROP POLICY IF EXISTS "districts_select_all" ON public.districts;
CREATE POLICY "districts_select_all"
  ON public.districts
  FOR SELECT
  TO authenticated
  USING (church_id = public.my_church_id());

DROP POLICY IF EXISTS "districts_write_leader" ON public.districts;
CREATE POLICY "districts_write_leader"
  ON public.districts
  FOR ALL
  TO authenticated
  USING (
    my_church_role() = ANY (ARRAY['district_leader'::text, 'pastor'::text])
    AND church_id = public.my_church_id()
  )
  WITH CHECK (
    my_church_role() = ANY (ARRAY['district_leader'::text, 'pastor'::text])
    AND church_id = public.my_church_id()
  );

-- encounters
DROP POLICY IF EXISTS "enc_own" ON public.encounters;
CREATE POLICY "enc_own"
  ON public.encounters
  FOR ALL
  TO authenticated
  USING (user_id = auth.uid() AND church_id = public.my_church_id())
  WITH CHECK (user_id = auth.uid() AND church_id = public.my_church_id());

DROP POLICY IF EXISTS "encounters_delete_own" ON public.encounters;
CREATE POLICY "encounters_delete_own"
  ON public.encounters
  FOR DELETE
  TO authenticated
  USING (user_id = auth.uid() AND church_id = public.my_church_id());

DROP POLICY IF EXISTS "encounters_insert_own" ON public.encounters;
CREATE POLICY "encounters_insert_own"
  ON public.encounters
  FOR INSERT
  TO authenticated
  WITH CHECK (user_id = auth.uid() AND church_id = public.my_church_id());

DROP POLICY IF EXISTS "encounters_select_own" ON public.encounters;
CREATE POLICY "encounters_select_own"
  ON public.encounters
  FOR SELECT
  TO authenticated
  USING (user_id = auth.uid() AND church_id = public.my_church_id());

DROP POLICY IF EXISTS "encounters_update_own" ON public.encounters;
CREATE POLICY "encounters_update_own"
  ON public.encounters
  FOR UPDATE
  TO authenticated
  USING (user_id = auth.uid() AND church_id = public.my_church_id())
  WITH CHECK (user_id = auth.uid() AND church_id = public.my_church_id());

-- house_churches
DROP POLICY IF EXISTS "hc_delete_pastor" ON public.house_churches;
CREATE POLICY "hc_delete_pastor"
  ON public.house_churches
  FOR DELETE
  TO authenticated
  USING (my_church_role() = 'pastor'::text AND church_id = public.my_church_id());

DROP POLICY IF EXISTS "hc_insert_leader" ON public.house_churches;
CREATE POLICY "hc_insert_leader"
  ON public.house_churches
  FOR INSERT
  TO authenticated
  WITH CHECK (
    my_church_role() = ANY (ARRAY['leader'::text, 'district_leader'::text, 'pastor'::text])
    AND church_id = public.my_church_id()
  );

DROP POLICY IF EXISTS "hc_select_scoped" ON public.house_churches;
CREATE POLICY "hc_select_scoped"
  ON public.house_churches
  FOR SELECT
  TO authenticated
  USING (
    id IN (SELECT my_house_church_ids() AS my_house_church_ids)
    AND church_id = public.my_church_id()
  );

DROP POLICY IF EXISTS "hc_update_scoped" ON public.house_churches;
CREATE POLICY "hc_update_scoped"
  ON public.house_churches
  FOR UPDATE
  TO authenticated
  USING (
    (
      (leader_id = auth.uid())
      OR (co_leader_id = auth.uid())
      OR (my_church_role() = ANY (ARRAY['district_leader'::text, 'pastor'::text]))
    )
    AND church_id = public.my_church_id()
  )
  WITH CHECK (
    (
      (leader_id = auth.uid())
      OR (co_leader_id = auth.uid())
      OR (my_church_role() = ANY (ARRAY['district_leader'::text, 'pastor'::text]))
    )
    AND church_id = public.my_church_id()
  );

-- 미연결 계정용 SELECT (20260826_house_church_list_visibility.sql)
-- my_church_id() 는 members 가 없으면 NULL 이라, home 교회로 고정합니다.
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
    AND church_id = (SELECT id FROM public.churches WHERE slug = 'home' LIMIT 1)
  );

-- meeting_logs
DROP POLICY IF EXISTS "logs_scoped" ON public.meeting_logs;
CREATE POLICY "logs_scoped"
  ON public.meeting_logs
  FOR ALL
  TO authenticated
  USING (
    house_church_id IN (SELECT my_house_church_ids() AS my_house_church_ids)
    AND church_id = public.my_church_id()
  )
  WITH CHECK (
    house_church_id IN (SELECT my_house_church_ids() AS my_house_church_ids)
    AND church_id = public.my_church_id()
  );

-- member_roles (church_id 컬럼 없음 → members.church_id)
DROP POLICY IF EXISTS "roles_select_scoped" ON public.member_roles;
CREATE POLICY "roles_select_scoped"
  ON public.member_roles
  FOR SELECT
  TO authenticated
  USING (
    (
      (member_id IN (SELECT my_member_ids() AS my_member_ids))
      OR (
        member_id IN (
          SELECT members.id
          FROM members
          WHERE members.house_church_id IN (SELECT my_house_church_ids() AS my_house_church_ids)
        )
      )
    )
    AND EXISTS (
      SELECT 1
      FROM public.members m
      WHERE m.id = member_roles.member_id
        AND m.church_id = public.my_church_id()
    )
  );

DROP POLICY IF EXISTS "roles_write_pastor" ON public.member_roles;
CREATE POLICY "roles_write_pastor"
  ON public.member_roles
  FOR ALL
  TO authenticated
  USING (
    my_church_role() = 'pastor'::text
    AND EXISTS (
      SELECT 1
      FROM public.members m
      WHERE m.id = member_roles.member_id
        AND m.church_id = public.my_church_id()
    )
  )
  WITH CHECK (
    my_church_role() = 'pastor'::text
    AND EXISTS (
      SELECT 1
      FROM public.members m
      WHERE m.id = member_roles.member_id
        AND m.church_id = public.my_church_id()
    )
  );

-- members
DROP POLICY IF EXISTS "members_select_scoped" ON public.members;
CREATE POLICY "members_select_scoped"
  ON public.members
  FOR SELECT
  TO authenticated
  USING (
    (
      (user_id = auth.uid())
      OR (house_church_id IN (SELECT my_house_church_ids() AS my_house_church_ids))
    )
    AND church_id = public.my_church_id()
  );

DROP POLICY IF EXISTS "members_write_scoped" ON public.members;
CREATE POLICY "members_write_scoped"
  ON public.members
  FOR ALL
  TO authenticated
  USING (
    (
      (user_id = auth.uid())
      OR (house_church_id IN (SELECT my_house_church_ids() AS my_house_church_ids))
    )
    AND church_id = public.my_church_id()
  )
  WITH CHECK (
    (
      (user_id = auth.uid())
      OR (house_church_id IN (SELECT my_house_church_ids() AS my_house_church_ids))
    )
    AND church_id = public.my_church_id()
  );

-- ============================================================
-- 6. 가입 시 members 행 자동 생성 (church_id NULL 이면 목록이 비는 것 방지)
-- ============================================================

CREATE OR REPLACE FUNCTION public.handle_new_user_member()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_church_id UUID;
  v_name TEXT;
BEGIN
  SELECT id INTO v_church_id
  FROM public.churches
  WHERE slug = 'home'
  LIMIT 1;

  IF v_church_id IS NULL THEN
    RETURN NEW;
  END IF;

  IF EXISTS (SELECT 1 FROM public.members WHERE user_id = NEW.id) THEN
    RETURN NEW;
  END IF;

  v_name := COALESCE(
    NEW.raw_user_meta_data->>'display_name',
    NEW.raw_user_meta_data->>'full_name',
    NULLIF(split_part(COALESCE(NEW.email, ''), '@', 1), ''),
    'member'
  );

  INSERT INTO public.members (user_id, display_name, role, church_id)
  VALUES (NEW.id, v_name, 'member', v_church_id);

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created_member ON auth.users;
CREATE TRIGGER on_auth_user_created_member
  AFTER INSERT ON auth.users
  FOR EACH ROW
  EXECUTE FUNCTION public.handle_new_user_member();

-- INSERT 시 church_id 가 비어 있으면 세션 교회로 채웁니다.
-- (앱이 church_id 를 아직 안 넣어도 RLS WITH CHECK 를 통과하게)
CREATE OR REPLACE FUNCTION public.set_church_id_if_null()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.church_id IS NULL THEN
    NEW.church_id := public.my_church_id();
  END IF;
  IF NEW.church_id IS NULL THEN
    NEW.church_id := (SELECT id FROM public.churches WHERE slug = 'home' LIMIT 1);
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_members_church_id ON public.members;
CREATE TRIGGER trg_members_church_id
  BEFORE INSERT ON public.members
  FOR EACH ROW
  EXECUTE FUNCTION public.set_church_id_if_null();

DROP TRIGGER IF EXISTS trg_encounters_church_id ON public.encounters;
CREATE TRIGGER trg_encounters_church_id
  BEFORE INSERT ON public.encounters
  FOR EACH ROW
  EXECUTE FUNCTION public.set_church_id_if_null();

DROP TRIGGER IF EXISTS trg_house_churches_church_id ON public.house_churches;
CREATE TRIGGER trg_house_churches_church_id
  BEFORE INSERT ON public.house_churches
  FOR EACH ROW
  EXECUTE FUNCTION public.set_church_id_if_null();

DROP TRIGGER IF EXISTS trg_districts_church_id ON public.districts;
CREATE TRIGGER trg_districts_church_id
  BEFORE INSERT ON public.districts
  FOR EACH ROW
  EXECUTE FUNCTION public.set_church_id_if_null();

DROP TRIGGER IF EXISTS trg_meeting_logs_church_id ON public.meeting_logs;
CREATE TRIGGER trg_meeting_logs_church_id
  BEFORE INSERT ON public.meeting_logs
  FOR EACH ROW
  EXECUTE FUNCTION public.set_church_id_if_null();

-- 이미 가입돼 있는데 members 가 없는 계정에도 home 교회 행을 만듭니다.
INSERT INTO public.members (user_id, display_name, role, church_id)
SELECT
  u.id,
  COALESCE(
    u.raw_user_meta_data->>'display_name',
    u.raw_user_meta_data->>'full_name',
    NULLIF(split_part(COALESCE(u.email, ''), '@', 1), ''),
    'member'
  ),
  'member',
  (SELECT id FROM public.churches WHERE slug = 'home' LIMIT 1)
FROM auth.users u
WHERE NOT EXISTS (
  SELECT 1 FROM public.members m WHERE m.user_id = u.id
)
  AND (SELECT id FROM public.churches WHERE slug = 'home' LIMIT 1) IS NOT NULL;

NOTIFY pgrst, 'reload schema';
