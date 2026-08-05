// src/config/app-variant.ts
// Lite / Full 앱 변형을 환경 변수로 구분합니다.
//
// .env 예:
//   EXPO_PUBLIC_APP_VARIANT=lite   → Missiotrack Lite (현장 전도 중심)
//   EXPO_PUBLIC_APP_VARIANT=full   → Missiotrack Full (목장·구역·직분 포함, 기본값)
//
// 실행 예:
//   npm run web:lite
//   npm run web:full

export type AppVariant = 'lite' | 'full';

const raw = (process.env.EXPO_PUBLIC_APP_VARIANT ?? 'lite').toLowerCase();

/** 현재 빌드/실행 변형. 잘못된 값이면 lite 로 처리합니다. */
export const APP_VARIANT: AppVariant = raw === 'full' ? 'full' : 'lite';

export function isLiteApp() {
  return APP_VARIANT === 'lite';
}

export function isFullApp() {
  return APP_VARIANT === 'full';
}

/** 더보기 화면 등에 표시할 변형 라벨 */
export const APP_VARIANT_LABEL: Record<AppVariant, string> = {
  lite: 'Lite',
  full: 'Full',
};
