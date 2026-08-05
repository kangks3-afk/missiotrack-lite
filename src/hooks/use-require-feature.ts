// src/hooks/use-require-feature.ts
// Full 전용 화면에서 Lite 변형 접근 시 홈으로 돌려보냅니다.

import { router } from 'expo-router';
import { useEffect } from 'react';

import { hasFeature, type AppFeature } from '@/config/features';

/**
 * @param feature 필요한 기능 키
 * @param redirectTo 기능 없을 때 이동할 경로 (기본: 홈)
 */
export function useRequireFeature(feature: AppFeature, redirectTo: '/' | '/explore' = '/') {
  useEffect(() => {
    if (!hasFeature(feature)) {
      router.replace(redirectTo as never);
    }
  }, [feature, redirectTo]);
}
