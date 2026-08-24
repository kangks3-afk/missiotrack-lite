// src/screens/LanguageSelectScreen.tsx
// 앱 최초 실행 시 한 번만 보여주는 UI 언어 선택 화면입니다.
// 선택 후 AsyncStorage에 저장되고, 로그인 화면으로 replace 이동합니다.

import { router } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { useLanguage, type Language } from '@/contexts/LanguageContext';

/** 태국어를 맨 위에 두는 Lite 현장 우선 순서 */
const LANGUAGE_OPTIONS: {
  code: Language;
  flag: string;
  label: string;
}[] = [
  { code: 'th', flag: '🇹🇭', label: 'ภาษาไทย' },
  { code: 'ko', flag: '🇰🇷', label: '한국어' },
  { code: 'en', flag: '🇺🇸', label: 'English' },
  { code: 'hi', flag: '🇮🇳', label: 'हिन्दी' },
];

export default function LanguageSelectScreen() {
  const { setLanguage } = useLanguage();
  const [selected, setSelected] = useState<Language | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  async function handleSelect(lang: Language) {
    if (isSaving) {
      return;
    }

    setSelected(lang);
    setIsSaving(true);

    try {
      // 선택한 언어를 Context + AsyncStorage에 저장합니다. (isFirstLaunch → false)
      await setLanguage(lang);
      // 뒤로가기로 이 화면으로 돌아오지 못하도록 replace 사용합니다.
      router.replace('/auth' as never);
    } catch {
      setIsSaving(false);
    }
  }

  return (
    <SafeAreaView style={styles.safeArea}>
      <ScrollView contentContainerStyle={styles.container} keyboardShouldPersistTaps="handled">
        {/* 앱 이름 */}
        <Text style={styles.brand}>Missiotrack Lite</Text>

        {/* 안내 문구 동시 표시 (태국어 → 영어 → 한국어 → 힌디어) */}
        <View style={styles.promptBox}>
          <Text style={styles.promptPrimary}>เลือกภาษาของคุณ</Text>
          <Text style={styles.promptSecondary}>Select your language</Text>
          <Text style={styles.promptSecondary}>사용 언어를 선택하세요</Text>
          <Text style={styles.promptSecondary}>अपनी भाषा चुनें</Text>
        </View>

        {/* 언어 선택 버튼 (동일한 크기, 카드형) */}
        <View style={styles.buttonList}>
          {LANGUAGE_OPTIONS.map((option) => {
            const isActive = selected === option.code;

            return (
              <Pressable
                key={option.code}
                disabled={isSaving}
                onPress={() => handleSelect(option.code)}
                style={[
                  styles.languageCard,
                  isActive ? styles.languageCardSelected : null,
                  isSaving && !isActive ? styles.languageCardDisabled : null,
                ]}
              >
                <Text style={styles.flag}>{option.flag}</Text>
                <Text style={[styles.languageLabel, isActive ? styles.languageLabelSelected : null]}>
                  {option.label}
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
  gold: '#d4a843',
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
    gap: 6,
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
  },
  buttonList: {
    gap: 12,
  },
  languageCard: {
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
  languageCardSelected: {
    backgroundColor: colors.ink,
    borderColor: colors.ink,
  },
  languageCardDisabled: {
    opacity: 0.55,
  },
  flag: {
    fontSize: 28,
  },
  languageLabel: {
    flex: 1,
    color: colors.ink,
    fontSize: 18,
    fontWeight: '800',
  },
  languageLabelSelected: {
    color: colors.white,
  },
});
