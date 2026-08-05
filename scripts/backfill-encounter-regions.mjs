/**
 * scripts/backfill-encounter-regions.mjs
 * 기존 encounters 중 GPS는 있지만 region_key가 비어 있는 행을 채웁니다.
 *
 * 사용:
 *   node scripts/backfill-encounter-regions.mjs
 *
 * .env 의 EXPO_PUBLIC_SUPABASE_URL / ANON_KEY / GOOGLE_MAPS_API_KEY 필요
 * (로그인 세션 없이 anon으로는 RLS에 막힐 수 있습니다. Dashboard 앱 내 버튼 사용을 권장합니다.)
 */

console.log(
  '지역 backfill은 앱 분석 탭의 「기존 GPS 기록에 지역 정보 채우기」 버튼을 사용하세요.\n' +
    'SQL은 supabase/sql/20260721_encounter_regions.sql 을 먼저 실행해야 합니다.'
);
