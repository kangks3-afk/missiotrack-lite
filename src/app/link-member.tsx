// src/app/link-member.tsx
// Expo Router: /link-member → 계정-성도 연결 (Full 전용)

import LinkMemberScreen from '@/screens/LinkMemberScreen';
import { useRequireFeature } from '@/hooks/use-require-feature';

export default function LinkMemberRoute() {
  useRequireFeature('roleBasedUi');
  return <LinkMemberScreen />;
}
