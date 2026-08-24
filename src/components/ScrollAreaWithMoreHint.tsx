// src/components/ScrollAreaWithMoreHint.tsx
// 안쪽 스크롤이 더 있을 때 아래 힌트를 보여, 처음 쓰는 사람이 밀어 보게 합니다.

import { useRef, useState, type ReactNode } from 'react';
import {
  NativeScrollEvent,
  NativeSyntheticEvent,
  ScrollView,
  StyleSheet,
  Text,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';

type ScrollAreaWithMoreHintProps = {
  children: ReactNode;
  hint: string;
  style?: StyleProp<ViewStyle>;
  contentContainerStyle?: StyleProp<ViewStyle>;
};

export function ScrollAreaWithMoreHint({
  children,
  hint,
  style,
  contentContainerStyle,
}: ScrollAreaWithMoreHintProps) {
  const contentHeightRef = useRef(0);
  const layoutHeightRef = useRef(0);
  const offsetYRef = useRef(0);
  const [showHint, setShowHint] = useState(false);

  function refreshHint() {
    const contentHeight = contentHeightRef.current;
    const layoutHeight = layoutHeightRef.current;
    const offsetY = offsetYRef.current;
    const hasOverflow = contentHeight - layoutHeight > 12;
    const atEnd = offsetY + layoutHeight >= contentHeight - 20;
    setShowHint(hasOverflow && !atEnd);
  }

  function handleScroll(event: NativeSyntheticEvent<NativeScrollEvent>) {
    offsetYRef.current = event.nativeEvent.contentOffset.y;
    refreshHint();
  }

  return (
    <View style={[styles.wrap, style]}>
      <ScrollView
        style={styles.scroll}
        contentContainerStyle={contentContainerStyle}
        showsVerticalScrollIndicator
        nestedScrollEnabled
        keyboardShouldPersistTaps="handled"
        scrollEventThrottle={16}
        onScroll={handleScroll}
        onContentSizeChange={(_width, height) => {
          contentHeightRef.current = height;
          refreshHint();
        }}
        onLayout={(event) => {
          layoutHeightRef.current = event.nativeEvent.layout.height;
          refreshHint();
        }}
      >
        {children}
      </ScrollView>
      {showHint ? (
        <View pointerEvents="none" style={styles.hintBar}>
          <Text style={styles.hintText}>▾ {hint}</Text>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    flex: 1,
    minHeight: 0,
  },
  scroll: {
    flex: 1,
    minHeight: 0,
  },
  hintBar: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    alignItems: 'center',
    paddingVertical: 6,
    backgroundColor: 'rgba(244,241,234,0.92)',
  },
  hintText: {
    color: '#6b7180',
    fontSize: 12,
    fontWeight: '800',
  },
});
