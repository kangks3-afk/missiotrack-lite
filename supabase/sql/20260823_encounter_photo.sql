-- supabase/sql/20260823_encounter_photo.sql
-- 전도 기록에 만난 사람과 함께 찍은 사진을 저장합니다.
-- 지도 핀에는 쓰지 않고, 기록 상세에서만 보여 줍니다.
-- Supabase Dashboard → SQL Editor 에서 이 파일 내용을 실행하세요.

ALTER TABLE encounters
  ADD COLUMN IF NOT EXISTS photo_url TEXT;

COMMENT ON COLUMN encounters.photo_url IS
  'encounter-photos 버킷 경로(user_id/encounter_id.jpg). 공개 URL이 아닙니다.';

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'encounter-photos',
  'encounter-photos',
  false,
  5242880,
  ARRAY['image/jpeg', 'image/jpg', 'image/png', 'image/webp', 'image/heic']
)
ON CONFLICT (id) DO NOTHING;

DROP POLICY IF EXISTS "encounter_photos_insert_own" ON storage.objects;
CREATE POLICY "encounter_photos_insert_own"
  ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'encounter-photos'
    AND (storage.foldername(name))[1] = auth.uid()::text
  );

DROP POLICY IF EXISTS "encounter_photos_select_own" ON storage.objects;
CREATE POLICY "encounter_photos_select_own"
  ON storage.objects FOR SELECT TO authenticated
  USING (
    bucket_id = 'encounter-photos'
    AND (storage.foldername(name))[1] = auth.uid()::text
  );

DROP POLICY IF EXISTS "encounter_photos_update_own" ON storage.objects;
CREATE POLICY "encounter_photos_update_own"
  ON storage.objects FOR UPDATE TO authenticated
  USING (
    bucket_id = 'encounter-photos'
    AND (storage.foldername(name))[1] = auth.uid()::text
  )
  WITH CHECK (
    bucket_id = 'encounter-photos'
    AND (storage.foldername(name))[1] = auth.uid()::text
  );

DROP POLICY IF EXISTS "encounter_photos_delete_own" ON storage.objects;
CREATE POLICY "encounter_photos_delete_own"
  ON storage.objects FOR DELETE TO authenticated
  USING (
    bucket_id = 'encounter-photos'
    AND (storage.foldername(name))[1] = auth.uid()::text
  );
