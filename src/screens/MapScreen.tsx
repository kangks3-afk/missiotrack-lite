// src/screens/MapScreen.tsx
// 웹·기본 엔트리: react-native-maps를 로드하지 않습니다.
// 네이티브(iOS/Android)는 MapScreen.native.tsx를 Metro가 자동 선택합니다.
// 웹 지도 탭은 src/app/map.web.tsx가 담당합니다.

import { StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { useLanguage } from '@/contexts/LanguageContext';

export default function MapScreenWebFallback() {
  const { t } = useLanguage();

  return (
    <SafeAreaView style={styles.safeArea}>
      <View style={styles.card}>
        <Text style={styles.title}>{t('tabs.map')}</Text>
        <Text style={styles.body}>
          Interactive map is available on the iOS/Android app. On web, open the Map tab for
          recent encounter records.
        </Text>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: '#f4f1ea',
    justifyContent: 'center',
    padding: 24,
  },
  card: {
    backgroundColor: '#ffffff',
    borderRadius: 18,
    borderWidth: 1,
    borderColor: '#e4e0d6',
    padding: 20,
  },
  title: {
    color: '#1a1f2e',
    fontSize: 22,
    fontWeight: '900',
    marginBottom: 10,
  },
  body: {
    color: '#6b7180',
    fontSize: 14,
    lineHeight: 21,
  },
});
