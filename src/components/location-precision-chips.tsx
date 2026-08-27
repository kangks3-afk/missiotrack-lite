// 전도 기록 GPS를 얼마나 정확히 저장할지 고르는 칩입니다.

import { Pressable, StyleSheet, Text, View } from 'react-native';

import { useLanguage } from '@/contexts/LanguageContext';
import {
  LOCATION_PRECISIONS,
  type LocationPrecision,
} from '@/utils/privacy';

const PRECISION_LABEL_KEYS: Record<LocationPrecision, string> = {
  exact: 'privacy.precision_exact',
  blurred: 'privacy.precision_blurred',
  area_only: 'privacy.precision_area_only',
  hidden: 'privacy.precision_hidden',
};

export function LocationPrecisionChips({
  value,
  onChange,
}: {
  value: LocationPrecision;
  onChange: (next: LocationPrecision) => void;
}) {
  const { t } = useLanguage();

  return (
    <View>
      <Text style={styles.label}>{t('privacy.location_accuracy')}</Text>
      <View style={styles.row}>
        {LOCATION_PRECISIONS.map((item) => {
          const on = value === item;
          return (
            <Pressable
              key={item}
              onPress={() => onChange(item)}
              style={[styles.chip, on ? styles.chipOn : null]}
            >
              <Text style={[styles.chipText, on ? styles.chipTextOn : null]}>
                {t(PRECISION_LABEL_KEYS[item])}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  label: {
    color: '#6b7180',
    fontSize: 12,
    fontWeight: '900',
    letterSpacing: 0.8,
    marginBottom: 10,
  },
  row: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  chip: {
    borderRadius: 999,
    borderWidth: 1,
    borderColor: 'rgba(26,31,46,0.08)',
    backgroundColor: '#ffffff',
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  chipOn: {
    borderColor: '#d4a843',
    backgroundColor: 'rgba(212,168,67,0.16)',
  },
  chipText: {
    color: '#6b7180',
    fontSize: 12,
    fontWeight: '800',
  },
  chipTextOn: {
    color: '#1a1f2e',
  },
});
