// src/app/district-management.tsx
// Expo Router: /district-management → 구역 관리 (Full 전용)

import DistrictManagementScreen from '@/screens/DistrictManagementScreen';
import { useRequireFeature } from '@/hooks/use-require-feature';

export default function DistrictManagementRoute() {
  useRequireFeature('districtManagement');
  return <DistrictManagementScreen />;
}
