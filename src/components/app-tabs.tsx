// src/components/app-tabs.tsx
// Missiotrack Lite 하단 탭입니다.
// 복음전하기 · 지도 · 가정교회 · 대시보드 · 더보기
// (홈·자녀됨은 탭에서 숨기고 라우트만 유지 — 더보기/5 Things로 진입)

import { Ionicons } from '@expo/vector-icons';
import { Tabs } from 'expo-router';
import { Text, useColorScheme, type ColorValue } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import {
  canSeeDashboard,
  canSeeHouseChurchTab,
  useAuth,
} from '@/contexts/AuthContext';
import { useLanguage } from '@/contexts/LanguageContext';

export default function AppTabs() {
  const scheme = useColorScheme();
  const insets = useSafeAreaInsets();
  const { userRole, isRoleAssigned } = useAuth();
  const { t } = useLanguage();
  const isDark = scheme === 'dark';
  const activeColor = '#d4a843';
  const inactiveColor = isDark ? '#a8adbb' : '#6b7180';
  const backgroundColor = isDark ? '#111827' : '#ffffff';
  const borderColor = isDark ? 'rgba(255,255,255,0.08)' : 'rgba(26,31,46,0.08)';
  const bottomInset = Math.max(insets.bottom, 10);

  const showDashboard = canSeeDashboard(userRole, isRoleAssigned);
  const showHouseChurch = canSeeHouseChurchTab(userRole, isRoleAssigned);

  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: activeColor,
        tabBarInactiveTintColor: inactiveColor,
        tabBarStyle: {
          height: 58 + bottomInset,
          paddingTop: 8,
          paddingBottom: bottomInset,
          backgroundColor,
          borderTopColor: borderColor,
        },
        tabBarLabelStyle: {
          fontSize: 11,
          fontWeight: '800',
        },
      }}
    >
      {/* —— 노출 탭 (순서 = 탭 바 순서) —— */}
      <Tabs.Screen
        name="present-gospel"
        options={{
          title: t('tabs.gospel'),
          tabBarIcon: ({ color }) => <TabIcon color={color} label="GOSPEL" />,
        }}
      />
      <Tabs.Screen
        name="map"
        options={{
          title: t('tabs.map'),
          tabBarIcon: ({ color }) => <TabIcon color={color} label="MAP" />,
        }}
      />
      <Tabs.Screen
        name="house-church"
        options={{
          title: t('tabs.house_church'),
          href: showHouseChurch ? undefined : null,
          tabBarIcon: ({ color, size }) => (
            <Ionicons name="home-outline" color={color} size={size ?? 22} />
          ),
        }}
      />
      <Tabs.Screen
        name="dashboard"
        options={{
          title: t('tabs.dashboard'),
          href: showDashboard ? undefined : null,
          tabBarIcon: ({ color }) => <TabIcon color={color} label="DATA" />,
        }}
      />
      <Tabs.Screen
        name="explore"
        options={{
          title: t('tabs.more'),
          tabBarIcon: ({ color }) => <TabIcon color={color} label="MORE" />,
        }}
      />

      {/* —— 탭 바에서 숨김 (라우트는 유지) —— */}
      <Tabs.Screen name="index" options={{ href: null }} />
      <Tabs.Screen name="nurture" options={{ href: null }} />
      <Tabs.Screen name="auth" options={{ href: null }} />
      <Tabs.Screen name="language-select" options={{ href: null }} />
      <Tabs.Screen name="map-country-select" options={{ href: null }} />
      <Tabs.Screen name="encounter/[id]" options={{ href: null }} />
      <Tabs.Screen name="encounters" options={{ href: null }} />
      <Tabs.Screen name="follow-up" options={{ href: null }} />
      <Tabs.Screen name="report" options={{ href: null }} />
      <Tabs.Screen name="quick-record" options={{ href: null }} />
      <Tabs.Screen name="export-data" options={{ href: null }} />
      <Tabs.Screen name="import-data" options={{ href: null }} />
      <Tabs.Screen name="guide" options={{ href: null }} />
      <Tabs.Screen name="five-things-intro" options={{ href: null }} />
      <Tabs.Screen name="five-things/[item]" options={{ href: null }} />
      <Tabs.Screen name="role-management" options={{ href: null }} />
      <Tabs.Screen name="district-management" options={{ href: null }} />
      <Tabs.Screen name="link-member" options={{ href: null }} />
      <Tabs.Screen name="house-church/[id]" options={{ href: null }} />
      <Tabs.Screen name="house-church/meeting-log" options={{ href: null }} />
    </Tabs>
  );
}

function TabIcon({ color, label }: { color: ColorValue; label: string }) {
  return (
    <Text
      style={{
        color,
        fontSize: 9,
        fontWeight: '900',
        letterSpacing: -0.2,
      }}
    >
      {label}
    </Text>
  );
}
