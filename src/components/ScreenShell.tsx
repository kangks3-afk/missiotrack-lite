// src/components/ScreenShell.tsx
// 탭 화면 공통 레이아웃 틀입니다.
// - SafeAreaView로 전체 감싸기
// - header는 스크롤 밖(상단 고정)
// - 본문은 ScrollView(기본) 또는 고정 View

import type { ReactNode } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

type ScreenShellProps = {
  children: ReactNode;
  /** 상단 고정 영역(제목·액션). ScrollView 밖에 두어 스크롤되지 않습니다. */
  header?: ReactNode;
  /** false면 스크롤 없이 flex 고정 레이아웃 (지도·제시 화면용) */
  scrollable?: boolean;
  /** 본문 좌우(및 기본 하단) 여백. 기존 화면의 18~22 단위를 따릅니다. */
  contentPadding?: number;
  /** true면 세로 스크롤바를 보여 아래에 내용이 더 있음을 알립니다. */
  showsVerticalScrollIndicator?: boolean;
};

/** 기존 화면 StyleSheet와 맞춘 공통 색·여백 */
const SHELL = {
  paper: '#f4f1ea',
  defaultPadding: 22,
};

export function ScreenShell({
  children,
  header,
  scrollable = true,
  contentPadding = SHELL.defaultPadding,
  showsVerticalScrollIndicator = false,
}: ScreenShellProps) {
  const contentStyle = [
    styles.contentBase,
    {
      paddingHorizontal: contentPadding,
      paddingBottom: contentPadding + 6,
    },
    // 내용이 짧아도 영역을 채우고, 길면 스크롤되게 합니다.
    scrollable ? styles.contentGrow : styles.contentFill,
  ];

  return (
    <SafeAreaView style={styles.safeArea} className="flex-1">
      {header ? <View style={styles.headerSlot}>{header}</View> : null}

      {scrollable ? (
        <ScrollView
          style={styles.scroll}
          contentContainerStyle={contentStyle}
          showsVerticalScrollIndicator={showsVerticalScrollIndicator}
          keyboardShouldPersistTaps="handled"
          className="flex-1"
        >
          {children}
        </ScrollView>
      ) : (
        <View style={[styles.fixedBody, { paddingHorizontal: contentPadding }]} className="flex-1">
          {children}
        </View>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: SHELL.paper,
  },
  /** header는 화면이 패딩을 자체적으로 쓰는 경우가 많아 여기는 슬롯만 둡니다. */
  headerSlot: {
    flexGrow: 0,
    flexShrink: 0,
  },
  scroll: {
    flex: 1,
  },
  contentBase: {
    paddingTop: 0,
  },
  contentGrow: {
    flexGrow: 1,
  },
  contentFill: {
    flex: 1,
  },
  fixedBody: {
    flex: 1,
  },
});
