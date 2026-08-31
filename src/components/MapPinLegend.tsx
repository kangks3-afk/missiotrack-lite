// src/components/MapPinLegend.tsx
// 지도 범례: 전도 기록은 반응별 색 원, 가정교회는 파란색 플러스.

import type { ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { useLanguage } from '@/contexts/LanguageContext';

const RESPONSE_DOTS = [
  { key: 'accepted', color: '#2f9e6e' },
  { key: 'interested', color: '#e8b53a' },
  { key: 'declined', color: '#d84848' },
  { key: 'revisit', color: '#8a6fc4' },
] as const;

export function MapPinLegend({
  showHousePins,
  children,
}: {
  showHousePins: boolean;
  children?: ReactNode;
}) {
  const { t } = useLanguage();

  return (
    <>
      <Text style={styles.title}>{t('map.legend_title')}</Text>
      {RESPONSE_DOTS.map((item) => (
        <View key={item.key} style={styles.row}>
          <View style={[styles.dot, { backgroundColor: item.color }]} />
          <Text style={styles.label}>{t(`response.${item.key}`)}</Text>
        </View>
      ))}
      {showHousePins ? (
        <View style={styles.row}>
          <View style={styles.plusBox}>
            <Text style={styles.plusText}>+</Text>
          </View>
          <Text style={styles.label}>{t('map.legend_house_church')}</Text>
        </View>
      ) : null}
      {children}
    </>
  );
}

const styles = StyleSheet.create({
  title: {
    color: '#1a1f2e',
    fontSize: 11,
    fontWeight: '900',
    marginBottom: 6,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 4,
  },
  dot: {
    width: 12,
    height: 12,
    borderRadius: 6,
    borderWidth: 2,
    borderColor: '#ffffff',
  },
  plusBox: {
    width: 14,
    height: 14,
    borderRadius: 3,
    backgroundColor: '#2563eb',
    alignItems: 'center',
    justifyContent: 'center',
  },
  plusText: {
    color: '#ffffff',
    fontSize: 11,
    fontWeight: '900',
    lineHeight: 12,
    marginTop: -1,
  },
  label: {
    color: '#1a1f2e',
    fontSize: 12,
    fontWeight: '700',
  },
});
