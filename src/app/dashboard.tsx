// src/app/dashboard.tsx
// Expo Router: /dashboard → 분석 대시보드 (Full 전용)

import Dashboard from '@/screens/Dashboard';
import { useRequireFeature } from '@/hooks/use-require-feature';

export default function DashboardRoute() {
  useRequireFeature('dashboard');
  return <Dashboard />;
}
