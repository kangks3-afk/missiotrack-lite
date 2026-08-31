-- supabase/sql/20260830_multi_tenant_verify.sql
-- 멀티테넌트 적용 결과 확인. 읽기만 합니다. 아무것도 바꾸지 않습니다.
-- Supabase 대시보드 → SQL Editor 에서 실행하세요.

-- ① 교회 목록 — slug='home' 한 줄이 있어야 하고,
--    enabled_tracks 가 [] 가 아니라 실제 트랙 목록이어야 합니다.
SELECT id, name, slug, enabled_tracks, phase, created_at
FROM public.churches
ORDER BY created_at;

-- ② 소속 없는 데이터 — 모든 숫자가 0 이어야 정상입니다.
--    하나라도 0 이 아니면 그 테이블의 데이터는 앱에서 보이지 않습니다.
SELECT 'members'        AS 테이블, count(*) AS church_id_없는_행 FROM public.members        WHERE church_id IS NULL
UNION ALL SELECT 'encounters',     count(*) FROM public.encounters     WHERE church_id IS NULL
UNION ALL SELECT 'house_churches', count(*) FROM public.house_churches WHERE church_id IS NULL
UNION ALL SELECT 'districts',      count(*) FROM public.districts      WHERE church_id IS NULL
UNION ALL SELECT 'meeting_logs',   count(*) FROM public.meeting_logs   WHERE church_id IS NULL;

-- ③ members 행이 없는 로그인 계정 — 0 이어야 합니다.
--    0 이 아니면 그 계정으로 로그인했을 때 화면이 텅 빕니다.
SELECT count(*) AS members_없는_계정
FROM auth.users u
WHERE NOT EXISTS (SELECT 1 FROM public.members m WHERE m.user_id = u.id);

-- ④ 아직 교회 구분이 안 붙은 테이블 (참고용)
--    gospel_scripts 는 모든 교회가 공유하는 콘텐츠라 없어도 괜찮습니다.
--    area_breakthroughs 는 교회별 사역 기록이므로 나중에 붙이는 것을 검토하세요.
SELECT t.tablename AS 테이블,
       CASE WHEN c.column_name IS NULL THEN '❌ church_id 없음' ELSE '✅ 있음' END AS 상태
FROM pg_tables t
LEFT JOIN information_schema.columns c
  ON c.table_schema = 'public'
 AND c.table_name   = t.tablename
 AND c.column_name  = 'church_id'
WHERE t.schemaname = 'public'
ORDER BY 2 DESC, 1;

-- ⑤ 각 테이블에 걸린 정책 개수 (0 이면 그 테이블은 보호되지 않습니다)
SELECT tablename AS 테이블, count(*) AS 정책수
FROM pg_policies
WHERE schemaname = 'public'
GROUP BY tablename
ORDER BY tablename;
