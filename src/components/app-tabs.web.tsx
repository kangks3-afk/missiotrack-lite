// src/components/app-tabs.web.tsx
// Missiotrack Lite 웹 하단 탭입니다.
// 복음전하기 · 지도 · 가정교회 · 대시보드 · 더보기

import {
  Tabs,
  TabList,
  TabTrigger,
  TabSlot,
  TabTriggerSlotProps,
  TabListProps,
} from 'expo-router/ui';
import { Pressable, ScrollView, View, StyleSheet } from 'react-native';

import { ThemedText } from './themed-text';
import { ThemedView } from './themed-view';

import { APP_VARIANT } from '@/config/app-variant';
import { MaxContentWidth, Spacing } from '@/constants/theme';
import {
  canSeeDashboard,
  canSeeHouseChurchTab,
  useAuth,
} from '@/contexts/AuthContext';
import { useLanguage } from '@/contexts/LanguageContext';

export default function AppTabs() {
  const { userRole, isRoleAssigned } = useAuth();
  const { t } = useLanguage();
  const showDashboard = canSeeDashboard(userRole, isRoleAssigned);
  const showHouseChurch = canSeeHouseChurchTab(userRole, isRoleAssigned);

  return (
    <Tabs style={styles.tabsRoot}>
      <TabSlot style={styles.tabSlot} />

      <TabList asChild>
        <CustomTabList>
          <TabTrigger name="present-gospel" href="/present-gospel" asChild>
            <TabButton>{t('tabs.gospel')}</TabButton>
          </TabTrigger>
          <TabTrigger name="map" href="/map" asChild>
            <TabButton>{t('tabs.map')}</TabButton>
          </TabTrigger>
          {showHouseChurch ? (
            <TabTrigger name="house-church" href={'/house-church' as never} asChild>
              <TabButton>{t('tabs.house_church')}</TabButton>
            </TabTrigger>
          ) : null}
          {showDashboard ? (
            <TabTrigger name="dashboard" href="/dashboard" asChild>
              <TabButton>{t('tabs.dashboard')}</TabButton>
            </TabTrigger>
          ) : null}
          <TabTrigger name="explore" href="/explore" asChild>
            <TabButton>{t('tabs.more')}</TabButton>
          </TabTrigger>
        </CustomTabList>
      </TabList>
    </Tabs>
  );
}

export function TabButton({ children, isFocused, ...props }: TabTriggerSlotProps) {
  return (
    <Pressable {...props} style={({ pressed }) => [styles.tabPressable, pressed && styles.pressed]}>
      <ThemedView
        type={isFocused ? 'backgroundSelected' : 'backgroundElement'}
        style={styles.tabButtonView}
      >
        <ThemedText type="small" themeColor={isFocused ? 'text' : 'textSecondary'}>
          {children}
        </ThemedText>
      </ThemedView>
    </Pressable>
  );
}

export function CustomTabList(props: TabListProps) {
  return (
    <View {...props} style={styles.tabListContainer}>
      <ThemedView type="backgroundElement" style={styles.innerContainer}>
        <ThemedText type="smallBold" style={styles.brandText}>
          {APP_VARIANT === 'lite' ? 'Missiotrack Lite' : 'Missiotrack'}
        </ThemedText>

        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.tabScrollContent}
          style={styles.tabScroll}
        >
          {props.children}
        </ScrollView>
      </ThemedView>
    </View>
  );
}

const TAB_BAR_RESERVED_HEIGHT = 72;

const styles = StyleSheet.create({
  tabsRoot: {
    flex: 1,
    width: '100%',
    height: '100%',
  },
  tabSlot: {
    flex: 1,
    width: '100%',
    paddingBottom: TAB_BAR_RESERVED_HEIGHT,
  },
  tabListContainer: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    width: '100%',
    paddingHorizontal: Spacing.three,
    paddingBottom: Spacing.three,
    paddingTop: Spacing.two,
    justifyContent: 'center',
    alignItems: 'center',
    zIndex: 20,
  },
  innerContainer: {
    paddingVertical: Spacing.two,
    paddingHorizontal: Spacing.three,
    borderRadius: Spacing.five,
    flexDirection: 'row',
    alignItems: 'center',
    flexGrow: 1,
    gap: Spacing.two,
    maxWidth: MaxContentWidth,
    width: '100%',
  },
  brandText: {
    marginRight: Spacing.two,
    flexShrink: 0,
  },
  tabScroll: {
    flexGrow: 1,
    flexShrink: 1,
  },
  tabScrollContent: {
    alignItems: 'center',
    gap: Spacing.one,
    paddingRight: Spacing.two,
  },
  tabPressable: {
    flexShrink: 0,
  },
  pressed: {
    opacity: 0.7,
  },
  tabButtonView: {
    paddingVertical: Spacing.one,
    paddingHorizontal: Spacing.three,
    borderRadius: Spacing.three,
  },
});
