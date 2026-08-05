// src/app/nurture.tsx
// 자녀됨(Sonship) 탭 화면입니다.
// assets/gospelContent.json의 page_10~page_15 "5 Things" 콘텐츠를 앱에 직접 포함해 오프라인으로 보여줍니다.

import { useCallback, useMemo, useState } from 'react';
import { Alert, Image, Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';

import {
  GospelLanguageCode,
  getLocalizedGospelText,
  gospelLanguages,
  gospelPageImages,
  isGospelTextFallbackToEnglish,
  nurturePages,
} from '@/lib/gospel-content';
import {
  DEFAULT_KOREAN_HELPER_VISIBLE,
  DEFAULT_GOSPEL_LANGUAGE,
  loadGospelLanguagePreference,
  loadKoreanHelperPreference,
  saveGospelLanguagePreference,
} from '@/lib/language-preference';

export default function NurtureScreen() {
  const { height } = useWindowDimensions();
  const nurtureImageHeight = Math.min(Math.max(height * 0.45, 260), 420);

  const [selectedLanguage, setSelectedLanguage] = useState<GospelLanguageCode>(DEFAULT_GOSPEL_LANGUAGE);
  const [showKoreanHelper, setShowKoreanHelper] = useState(DEFAULT_KOREAN_HELPER_VISIBLE);

  const selectedLanguageMeta = useMemo(
    () => gospelLanguages.find((language) => language.code === selectedLanguage) ?? gospelLanguages[0],
    [selectedLanguage]
  );

  useFocusEffect(
    useCallback(() => {
      let isMounted = true;

      async function loadSavedPreferences() {
        const [savedLanguage, savedKoreanHelperVisible] = await Promise.all([
          loadGospelLanguagePreference(),
          loadKoreanHelperPreference(),
        ]);

        if (isMounted) {
          setSelectedLanguage(savedLanguage);
          setShowKoreanHelper(savedKoreanHelperVisible);
        }
      }

      loadSavedPreferences();

      return () => {
        isMounted = false;
      };
    }, [])
  );

  async function handleSelectLanguage(languageCode: GospelLanguageCode) {
    setSelectedLanguage(languageCode);

    try {
      await saveGospelLanguagePreference(languageCode);
    } catch {
      Alert.alert('언어 저장 오류', '선택한 언어를 휴대폰에 저장하지 못했습니다. 다시 선택해주세요.');
    }
  }

  return (
    <SafeAreaView style={styles.safeArea}>
      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.header}>
          <Text style={styles.eyebrow}>SONSHIP</Text>
          <Text style={styles.title}>하나님 자녀, 전하는 제자로</Text>
          <Text style={styles.description}>
            영접한 새가족이 공동체에 뿌리내리도록 돕는 5 Things를 오프라인으로 함께 나눕니다.
          </Text>
        </View>

        <View style={styles.languageBox}>
          <Text style={styles.sectionLabel}>표시 언어</Text>
          <View style={styles.languageRow}>
            {gospelLanguages.map((language) => {
              const isSelected = selectedLanguage === language.code;

              return (
                <Pressable
                  key={language.code}
                  onPress={() => handleSelectLanguage(language.code)}
                  style={[styles.languageButton, isSelected ? styles.languageButtonSelected : null]}
                >
                  <Text style={[styles.languageFlag, isSelected ? styles.languageFlagSelected : null]}>
                    {language.flag}
                  </Text>
                  <Text style={[styles.languageText, isSelected ? styles.languageTextSelected : null]}>
                    {language.label}
                  </Text>
                  <Text style={[styles.languageNativeText, isSelected ? styles.languageNativeTextSelected : null]}>
                    {language.nativeName}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </View>

        <View style={styles.noticeCard}>
          <Text style={styles.noticeTitle}>{selectedLanguageMeta.nativeName} 자녀됨 자료</Text>
          <Text style={styles.noticeText}>
            이 화면은 인터넷 없이도 열립니다. 영접한 새신자와 함께 천천히 읽고, 다음 만남에서 공동체와 삶의 변화를 확인하세요.
          </Text>
        </View>

        <View style={styles.pathCard}>
          <Text style={styles.pathLabel}>자녀됨 흐름</Text>
          <Text style={styles.pathTitle}>가정교회 6가지 원칙을 나눕니다</Text>
          <Text style={styles.pathText}>
            아래 자료를 함께 읽고, 가정교회 탭에서 한 페이지씩 원칙을 나눌 수 있습니다.
          </Text>
          <Pressable onPress={() => router.push('/house-church')} style={styles.discipleButton}>
            <Text style={styles.discipleButtonText}>가정교회 6가지 원칙으로 이동</Text>
          </Pressable>
        </View>

        <View style={styles.sectionHeaderCard}>
          <Text style={styles.sectionHeaderEyebrow}>PART 1</Text>
          <Text style={styles.sectionHeaderTitle}>5 Things: 새가족 기본</Text>
          <Text style={styles.sectionHeaderText}>
            전도지 10~15페이지의 기존 양육 내용을 유지합니다. 목적은 영접한 사람이 하나님 자녀로서 새 삶을 시작하고 공동체에 연결되는 것입니다.
          </Text>
        </View>

        {nurturePages.map((page) => (
          <View key={page.page} style={styles.card}>
            <View style={[styles.imageBox, { height: nurtureImageHeight, maxHeight: nurtureImageHeight }]}>
              <Image
                source={gospelPageImages[page.page]}
                style={[styles.image, { height: nurtureImageHeight, maxHeight: nurtureImageHeight }]}
                resizeMode="contain"
              />
            </View>
            <View style={styles.cardBody}>
              <View style={styles.selectedLanguageBox}>
                <Text style={styles.pageLabel}>PAGE {page.page}</Text>
                {isGospelTextFallbackToEnglish(page.body, selectedLanguage) ||
                isGospelTextFallbackToEnglish(page.title, selectedLanguage) ? (
                  <Text style={styles.fallbackNotice}>선택 언어 본문이 없어 영어로 표시합니다.</Text>
                ) : null}
                <Text style={styles.cardTitle}>{getLocalizedGospelText(page.title, selectedLanguage)}</Text>
                <Text style={styles.cardText}>{getLocalizedGospelText(page.body, selectedLanguage)}</Text>
              </View>

              {selectedLanguage !== 'ko' && showKoreanHelper ? (
                <View style={styles.koreanHelper}>
                  <Text style={styles.koreanHelperLabel}>한국어 보조</Text>
                  <Text style={styles.koreanHelperTitle}>{getLocalizedGospelText(page.title, 'ko')}</Text>
                  <Text style={styles.koreanHelperBody}>{getLocalizedGospelText(page.body, 'ko')}</Text>
                </View>
              ) : null}
            </View>
          </View>
        ))}
      </ScrollView>
    </SafeAreaView>
  );
}

const colors = {
  ink: '#1a1f2e',
  paper: '#f4f1ea',
  gold: '#d4a843',
  muted: '#8a90a0',
  line: 'rgba(26,31,46,0.08)',
  white: '#ffffff',
};

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: colors.paper },
  content: { paddingHorizontal: 22, paddingTop: 18, paddingBottom: 120 },
  header: { marginBottom: 14 },
  eyebrow: { color: colors.gold, fontSize: 12, fontWeight: '900', letterSpacing: 1.8, marginBottom: 7 },
  title: { color: colors.ink, fontSize: 28, fontWeight: '900', letterSpacing: -0.9 },
  description: { marginTop: 8, color: colors.muted, fontSize: 14, lineHeight: 22 },
  sectionLabel: { color: colors.muted, fontSize: 12, fontWeight: '900', marginBottom: 9 },
  languageBox: { marginBottom: 14 },
  languageRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 9 },
  languageButton: {
    width: '31%',
    minWidth: 96,
    flexGrow: 1,
    minHeight: 58,
    borderRadius: 16,
    backgroundColor: colors.white,
    borderWidth: 1,
    borderColor: colors.line,
    alignItems: 'center',
    justifyContent: 'center',
  },
  languageButtonSelected: { backgroundColor: colors.ink, borderColor: colors.ink },
  languageFlag: { color: colors.gold, fontSize: 12, fontWeight: '900' },
  languageFlagSelected: { color: colors.gold },
  languageText: { color: colors.ink, fontSize: 13, fontWeight: '900', marginTop: 3 },
  languageTextSelected: { color: colors.white },
  languageNativeText: {
    color: colors.muted,
    fontSize: 11,
    fontWeight: '800',
    marginTop: 3,
  },
  languageNativeTextSelected: { color: 'rgba(255,255,255,0.72)' },
  noticeCard: {
    backgroundColor: colors.white,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: colors.line,
    padding: 16,
    marginBottom: 14,
  },
  noticeTitle: { color: colors.ink, fontSize: 16, fontWeight: '900' },
  noticeText: { marginTop: 6, color: colors.muted, fontSize: 13, lineHeight: 20 },
  pathCard: {
    backgroundColor: '#fff8e6',
    borderRadius: 22,
    borderWidth: 1,
    borderColor: 'rgba(212,168,67,0.35)',
    padding: 18,
    marginBottom: 14,
  },
  pathLabel: { color: colors.gold, fontSize: 12, fontWeight: '900', letterSpacing: 1.4 },
  pathTitle: { marginTop: 6, color: colors.ink, fontSize: 20, fontWeight: '900', lineHeight: 27 },
  pathText: { marginTop: 8, color: '#3c4254', fontSize: 14, lineHeight: 22 },
  discipleButton: {
    minHeight: 50,
    borderRadius: 15,
    backgroundColor: colors.ink,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 14,
    marginTop: 14,
  },
  discipleButtonText: { color: colors.white, fontSize: 14, fontWeight: '900' },
  sectionHeaderCard: {
    backgroundColor: colors.white,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: colors.line,
    padding: 16,
    marginBottom: 14,
  },
  sectionHeaderEyebrow: { color: colors.gold, fontSize: 12, fontWeight: '900', letterSpacing: 1.4 },
  sectionHeaderTitle: { marginTop: 5, color: colors.ink, fontSize: 18, fontWeight: '900' },
  sectionHeaderText: { marginTop: 7, color: colors.muted, fontSize: 13, lineHeight: 20 },
  card: {
    backgroundColor: colors.white,
    borderRadius: 22,
    borderWidth: 1,
    borderColor: colors.line,
    overflow: 'hidden',
    marginBottom: 16,
    shadowColor: '#000000',
    shadowOpacity: 0.06,
    shadowRadius: 18,
    shadowOffset: { width: 0, height: 8 },
    elevation: 3,
  },
  imageBox: {
    width: '100%',
    backgroundColor: '#fbfaf7',
    overflow: 'hidden',
  },
  image: {
    width: '100%',
  },
  cardBody: { padding: 18 },
  selectedLanguageBox: {
    width: '100%',
    flexShrink: 0,
    borderRadius: 18,
    backgroundColor: colors.white,
    borderWidth: 1,
    borderColor: colors.line,
    padding: 14,
    marginBottom: 14,
  },
  pageLabel: { color: colors.gold, fontSize: 12, fontWeight: '900', letterSpacing: 1.5 },
  fallbackNotice: {
    alignSelf: 'flex-start',
    marginBottom: 8,
    borderRadius: 999,
    backgroundColor: '#fff8e6',
    borderWidth: 1,
    borderColor: 'rgba(212,168,67,0.32)',
    paddingHorizontal: 10,
    paddingVertical: 6,
    color: colors.ink,
    fontSize: 11,
    fontWeight: '900',
  },
  cardTitle: {
    color: colors.ink,
    fontSize: 21,
    fontWeight: '900',
    marginTop: 5,
    marginBottom: 10,
    lineHeight: 29,
    includeFontPadding: true,
  },
  cardText: { color: '#3c4254', fontSize: 15, lineHeight: 27, includeFontPadding: true },
  koreanHelper: {
    width: '100%',
    flexShrink: 0,
    padding: 14,
    borderRadius: 16,
    backgroundColor: '#fbfaf7',
    borderWidth: 1,
    borderColor: colors.line,
  },
  koreanHelperLabel: { color: colors.gold, fontSize: 11, fontWeight: '900', marginBottom: 6, lineHeight: 16 },
  koreanHelperTitle: {
    color: colors.ink,
    fontSize: 14,
    fontWeight: '900',
    marginBottom: 6,
    lineHeight: 21,
    includeFontPadding: true,
  },
  koreanHelperBody: { color: colors.muted, fontSize: 13, lineHeight: 23, includeFontPadding: true },
});
