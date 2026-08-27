// src/app/house-church/_layout.tsx
// 가정교회 Stack: 원칙(index) + 목록(list) + 상세([id]) + 모임 기록(meeting-log)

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
      <Stack.Screen name="meeting-log" />
      <Stack.Screen name="[id]" />
    </Stack>
  );
}
