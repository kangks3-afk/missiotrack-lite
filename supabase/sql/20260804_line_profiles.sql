-- supabase/sql/20260804_line_profiles.sql
-- LINE 로그인 사용자용 profiles 컬럼/RLS 정책입니다.
-- Supabase Dashboard → SQL Editor에서 실행하세요.
--
-- 주의: 이미 profiles 테이블이 있으면 CREATE TABLE IF NOT EXISTS는 건너뜁니다.
--       그래서 LINE용 컬럼은 아래에서 ADD COLUMN IF NOT EXISTS로 보강합니다.

-- 1) 테이블이 없을 때만 생성
CREATE TABLE IF NOT EXISTS profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  display_name TEXT,
  avatar_url TEXT,
  line_user_id TEXT UNIQUE,
  preferred_language TEXT DEFAULT 'th',
  created_at TIMESTAMPTZ DEFAULT now()
);

-- 2) 기존 profiles에 LINE 관련 컬럼이 없으면 추가
ALTER TABLE profiles ADD COLUMN IF NOT EXISTS avatar_url TEXT;
ALTER TABLE profiles ADD COLUMN IF NOT EXISTS line_user_id TEXT;
ALTER TABLE profiles ADD COLUMN IF NOT EXISTS preferred_language TEXT DEFAULT 'th';
ALTER TABLE profiles ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ DEFAULT now();

-- line_user_id UNIQUE (NULL은 PostgreSQL에서 여러 행 허용)
CREATE UNIQUE INDEX IF NOT EXISTS profiles_line_user_id_key ON profiles (line_user_id);

-- 3) RLS
ALTER TABLE profiles ENABLE ROW LEVEL SECURITY;

-- 정책 이름은 반드시 큰따옴표 (작은따옴표면 문법 오류)
DROP POLICY IF EXISTS "users_own_profile" ON profiles;

CREATE POLICY "users_own_profile" ON profiles
  FOR ALL TO authenticated
  USING (auth.uid() = id)
  WITH CHECK (auth.uid() = id);
