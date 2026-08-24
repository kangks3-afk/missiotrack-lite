// src/components/ExpandableImage.tsx
// 컴팩트 높이를 유지하고, 탭하면 전체 화면으로 그림을 보여 줍니다.

import { useState } from 'react';
import {
  Image,
  type ImageSourcePropType,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

type ExpandableImageProps = {
  source: ImageSourcePropType;
  height: number;
  enlargeLabel: string;
  closeLabel: string;
};

export function ExpandableImage({
  source,
  height,
  enlargeLabel,
  closeLabel,
}: ExpandableImageProps) {
  const insets = useSafeAreaInsets();
  const [isExpanded, setIsExpanded] = useState(false);

  return (
    <>
      <Pressable
        onPress={() => setIsExpanded(true)}
        style={[styles.preview, { height }]}
        accessibilityRole="imagebutton"
        accessibilityLabel={enlargeLabel}
      >
        <Image source={source} style={styles.previewImage} resizeMode="contain" />
        <View style={styles.enlargeBadge}>
          <Text style={styles.enlargeBadgeText}>🔍 {enlargeLabel}</Text>
        </View>
      </Pressable>

      <Modal
        visible={isExpanded}
        transparent
        animationType="fade"
        onRequestClose={() => setIsExpanded(false)}
      >
        <View style={styles.expandedRoot}>
          <Image source={source} style={styles.expandedImage} resizeMode="contain" />
          <Pressable
            onPress={() => setIsExpanded(false)}
            style={[styles.closeButton, { top: Math.max(insets.top, 12) + 8 }]}
            accessibilityLabel={closeLabel}
          >
            <Text style={styles.closeButtonText}>✕ {closeLabel}</Text>
          </Pressable>
        </View>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  preview: {
    width: '100%',
    backgroundColor: '#fbfaf7',
    overflow: 'hidden',
    position: 'relative',
  },
  previewImage: {
    width: '100%',
    height: '100%',
  },
  enlargeBadge: {
    position: 'absolute',
    right: 10,
    bottom: 10,
    borderRadius: 999,
    backgroundColor: 'rgba(26,31,46,0.72)',
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  enlargeBadgeText: {
    color: '#ffffff',
    fontSize: 11,
    fontWeight: '800',
  },
  expandedRoot: {
    flex: 1,
    backgroundColor: 'rgba(10,12,16,0.94)',
    justifyContent: 'center',
  },
  expandedImage: {
    width: '100%',
    height: '80%',
  },
  closeButton: {
    position: 'absolute',
    right: 16,
    borderRadius: 999,
    backgroundColor: 'rgba(255,255,255,0.16)',
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  closeButtonText: {
    color: '#ffffff',
    fontSize: 13,
    fontWeight: '800',
  },
});
