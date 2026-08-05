// src/app/role-management.tsx
// Expo Router: /role-management → 직분 관리 (Full 전용)

import RoleManagementScreen from '@/screens/RoleManagementScreen';
import { useRequireFeature } from '@/hooks/use-require-feature';

export default function RoleManagementRoute() {
  useRequireFeature('roleManagement');
  return <RoleManagementScreen />;
}
