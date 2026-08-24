// src/screens/MapCountrySelectScreen.tsx
// 로그인 직후, 이 기기에서 지도 나라를 아직 고르지 않았을 때 한 번 보여 줍니다.
// 선택 후 AsyncStorage에 저장되고 복음 제시 화면으로 이동합니다.
// 이후 변경은 더보기 → 지도 나라에서 합니다.

import { router } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { useLanguage } from '@/contexts/LanguageContext';
import { useMapCountry } from '@/contexts/MapCountryContext';
import { MAP_COUNTRY_OPTIONS } from '@/lib/admin-geo';
import type { MapCountryCode } from '@/lib/admin-codes';

export default function MapCountrySelectScreen() {
  const { t } = useLanguage();
  const { setMapCountry } = useMapCountry();
  const [selected, setSelected] = useState<MapCountryCode | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  async function handleSelect(country: MapCountryCode) {
    if (isSaving) {
      return;
    }

    setSelected(country);
    setIsSaving(true);

    try {
      await setMapCountry(country);
      router.replace('/present-gospel' as never);
    } catch {
      setIsSaving(false);
    }
  }

  return (
    <SafeAreaView style={styles.safeArea}>
      <ScrollView contentContainerStyle={styles.container} keyboardShouldPersistTaps="handled">
        <Text style={styles.brand}>Missiotrack Lite</Text>

        <View style={styles.promptBox}>
          <Text style={styles.promptPrimary}>{t('map.country_select_title')}</Text>
          <Text style={styles.promptSecondary}>{t('map.country_select_help')}</Text>
        </View>

        <View style={styles.buttonList}>
          {MAP_COUNTRY_OPTIONS.map((option) => {
            const isActive = selected === option.code;

            return (
              <Pressable
                key={option.code}
                disabled={isSaving}
                onPress={() => void handleSelect(option.code)}
                style={[
                  styles.countryCard,
                  isActive ? styles.countryCardSelected : null,
                  isSaving && !isActive ? styles.countryCardDisabled : null,
                ]}
              >
                <Text style={styles.flag}>{option.flag}</Text>
                <Text style={[styles.countryLabel, isActive ? styles.countryLabelSelected : null]}>
                  {t(option.nameKey)}
                </Text>
                {isSaving && isActive ? <ActivityIndicator color="#ffffff" /> : null}
              </Pressable>
            );
          })}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const colors = {
  paper: '#f4f1ea',
  white: '#ffffff',
  ink: '#1a1f2e',
  muted: '#6b7180',
  line: 'rgba(26,31,46,0.1)',
};

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: colors.paper,
  },
  container: {
    flexGrow: 1,
    justifyContent: 'center',
    paddingHorizontal: 28,
    paddingVertical: 40,
  },
  brand: {
    textAlign: 'center',
    color: colors.ink,
    fontSize: 32,
    fontWeight: '900',
    letterSpacing: -0.8,
  },
  promptBox: {
    marginTop: 28,
    marginBottom: 32,
    alignItems: 'center',
    gap: 8,
  },
  promptPrimary: {
    color: colors.ink,
    fontSize: 18,
    fontWeight: '800',
    textAlign: 'center',
  },
  promptSecondary: {
    color: colors.muted,
    fontSize: 15,
    fontWeight: '600',
    textAlign: 'center',
    lineHeight: 22,
  },
  buttonList: {
    gap: 12,
  },
  countryCard: {
    minHeight: 64,
    borderRadius: 18,
    borderWidth: 1.5,
    borderColor: colors.line,
    backgroundColor: colors.white,
    paddingHorizontal: 20,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
  },
  countryCardSelected: {
    backgroundColor: colors.ink,
    borderColor: colors.ink,
  },
  countryCardDisabled: {
    opacity: 0.55,
  },
  flag: {
    fontSize: 28,
  },
  countryLabel: {
    flex: 1,
    color: colors.ink,
    fontSize: 18,
    fontWeight: '800',
  },
  countryLabelSelected: {
    color: colors.white,
  },
});
