// src/app/house-church/_layout.tsx
// 가정교회 Stack: 원칙 설명(index) + 목장 목록(list)

import { Stack } from 'expo-router';

export default function HouseChurchLayout() {
  return (
    <Stack
      screenOptions={{
        headerShown: false,
        animation: 'slide_from_right',
      }}
    >
      <Stack.Screen name="index" />
      <Stack.Screen name="list" />
    </Stack>
  );
}
