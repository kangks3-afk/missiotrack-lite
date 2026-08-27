// src/config/features.ts
// Lite / Full 에 따라 켜지는 기능 목록입니다.
// 탭, 더보기 메뉴, 라우트 가드에서 공통으로 사용합니다.

import { isFullApp, isLiteApp } from '@/config/app-variant';

/**
 * 기능 키
 * - lite: 복음 제시 · 전도 기록 · 지도 · 분석 · 양육(5 Things) · 단순화된 목장 목록/핀
 * - full: lite + 구역 · 직분 · 역할 기반 UI · 목장 상세 · 모임 기록 · 분가
 */
export type AppFeature =
  | 'dashboard'
  | 'houseChurch'
  | 'houseChurchMapPins'
  | 'roleManagement'
  | 'districtManagement'
  | 'roleBasedUi'
  | 'houseChurchDetail'
  | 'meetingLog'
  | 'houseChurchReproduction';

const FULL_ONLY: AppFeature[] = [
  'roleManagement',
  'districtManagement',
  'roleBasedUi',
  'houseChurchDetail',
  'meetingLog',
  'houseChurchReproduction',
];

/** 변형별 기능 ON/OFF表 (한 곳에서만 정의) */
const FEATURE_MATRIX: Record<AppFeature, boolean> = {
  dashboard: true,
  // Lite도 단순화된 목장 목록·지도 핀을 유지합니다.
  houseChurch: true,
  houseChurchMapPins: true,
  roleManagement: isFullApp(),
  districtManagement: isFullApp(),
  roleBasedUi: isFullApp(),
  houseChurchDetail: isFullApp(),
  meetingLog: isFullApp(),
  houseChurchReproduction: isFullApp(),
};

export function hasFeature(feature: AppFeature): boolean {
  return FEATURE_MATRIX[feature] ?? false;
}

/** Lite 에서 숨기는 Full 전용 기능 목록 (디버그/문서용) */
export function getFullOnlyFeatures(): AppFeature[] {
  return FULL_ONLY.filter((key) => !hasFeature(key));
}

export function getVariantSummary() {
  return {
    variant: isLiteApp() ? ('lite' as const) : ('full' as const),
    features: FEATURE_MATRIX,
  };
}
