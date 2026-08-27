// src/app/house-church/index.tsx
// Lite: 가정교회 6가지 원칙 화면
// Full: 목장 목록(상세·분가로 연결)

import { hasFeature } from '@/config/features';
import HouseChurchListScreen from '@/screens/HouseChurchListScreen';
import HouseChurchPrinciplesScreen from '@/screens/HouseChurchPrinciplesScreen';

export default function HouseChurchIndex() {
  if (hasFeature('houseChurchDetail')) {
    return <HouseChurchListScreen />;
  }

  return <HouseChurchPrinciplesScreen />;
}
