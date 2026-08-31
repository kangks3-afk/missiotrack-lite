// src/screens/HouseChurchPrinciplesScreen.tsx
// 가정교회 탭: 5 Things(자녀됨) 자료를 6가지 원칙으로 한 페이지씩 보여줍니다.
// 복음 전하기(그림 전도지)와 같이 가로 스와이프 + 이전/다음으로 진행합니다.

import { useCallback, useMemo, useRef, useState } from 'react';
import {
  Alert,
  NativeScrollEvent,
  NativeSyntheticEvent,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';
import { useFocusEffect } from 'expo-router';

import { ExpandableImage } from '@/components/ExpandableImage';
import { GospelListenButton } from '@/components/GospelListenButton';
import { ScreenShell } from '@/components/ScreenShell';
import { getCompactMediaHeight, isShortScreen } from '@/lib/compact-media-layout';
import { useLanguage } from '@/contexts/LanguageContext';
import { buildBookletPageClipId } from '@/lib/gospel-audio';
import {
  GospelLanguageCode,
  GospelPage,
  getLocalizedGospelText,
  gospelLanguages,
  gospelPageImages,
  isGospelTextFallbackToEnglish,
  nurturePages,
  houseChurchPrinciplePages,
} from '@/lib/gospel-content';
import {
  DEFAULT_GOSPEL_LANGUAGE,
  DEFAULT_KOREAN_HELPER_VISIBLE,
  loadGospelLanguagePreference,
  loadKoreanHelperPreference,
  saveGospelLanguagePreference,
  saveKoreanHelperPreference,
} from '@/lib/language-preference';

/** 가정교회 6가지 원칙 = gospelContent page 10~15 */
const principlePages: GospelPage[] = houseChurchPrinciplePages;

export default function HouseChurchPrinciplesScreen() {
  const { width, height } = useWindowDimensions();
  const { t } = useLanguage();
  const sliderRef = useRef<ScrollView>(null);
  const slideWidth = Math.max(width - 44, 280);
  const imageHeight = getCompactMediaHeight(height);
  const showShortScreenHint = isShortScreen(height);

  const [selectedLanguage, setSelectedLanguage] = useState<GospelLanguageCode>(DEFAULT_GOSPEL_LANGUAGE);
  const [showKoreanHelper, setShowKoreanHelper] = useState(DEFAULT_KOREAN_HELPER_VISIBLE);
  const [currentIndex, setCurrentIndex] = useState(0);

  const total = principlePages.length;
  const currentPage = principlePages[currentIndex];
  const isFirst = currentIndex === 0;
  const isLast = currentIndex === total - 1;

  const principleLabels = useMemo(
    () => [
      t('house_church.principle_1'),
      t('house_church.principle_2'),
      t('house_church.principle_3'),
      t('house_church.principle_4'),
      t('house_church.principle_5'),
      t('house_church.principle_6'),
    ],
    [t]
  );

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

  const moveToSlide = useCallback(
    (nextIndex: number) => {
      const safeIndex = Math.max(0, Math.min(nextIndex, total - 1));
      setCurrentIndex(safeIndex);
      sliderRef.current?.scrollTo({ x: safeIndex * slideWidth, animated: true });
    },
    [slideWidth, total]
  );

  function handleSlideEnd(event: NativeSyntheticEvent<NativeScrollEvent>) {
    const nextIndex = Math.round(event.nativeEvent.contentOffset.x / slideWidth);
    setCurrentIndex(Math.max(0, Math.min(nextIndex, total - 1)));
  }

  async function handleSelectLanguage(languageCode: GospelLanguageCode) {
    setSelectedLanguage(languageCode);

    try {
      await saveGospelLanguagePreference(languageCode);
    } catch {
      Alert.alert('언어 저장 오류', '선택한 언어를 휴대폰에 저장하지 못했습니다. 다시 선택해주세요.');
    }
  }

  async function handleToggleKoreanHelper() {
    const nextValue = !showKoreanHelper;
    setShowKoreanHelper(nextValue);

    try {
      await saveKoreanHelperPreference(nextValue);
    } catch {
      Alert.alert('설정 저장 오류', '한국어 보조 텍스트 설정을 저장하지 못했습니다.');
    }
  }

  const principlesHeader = (
    <View style={styles.header}>
      <Text style={styles.eyebrow}>HOUSE CHURCH</Text>
      <Text style={styles.title}>{t('house_church.principles_title')}</Text>
      <Text style={styles.description}>{t('house_church.principles_desc')}</Text>
    </View>
  );

  return (
    <ScreenShell header={principlesHeader} contentPadding={18} showsVerticalScrollIndicator>
      <View style={styles.bodyPad}>
        <View style={styles.languageBox}>
          <Text style={styles.sectionLabel}>
            {t('house_church.display_language')} · {selectedLanguageMeta.nativeName}
          </Text>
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
                </Pressable>
              );
            })}
          </View>
        </View>

        {selectedLanguage !== 'ko' ? (
          <View style={styles.helperToggleBox}>
            <View style={styles.helperToggleTextBox}>
              <Text style={styles.helperToggleTitle}>{t('gospel.korean_helper')}</Text>
              <Text style={styles.helperToggleDescription}>{t('gospel.korean_helper_desc')}</Text>
            </View>
            <Pressable
              onPress={handleToggleKoreanHelper}
              style={[styles.helperToggleButton, showKoreanHelper ? styles.helperToggleButtonOn : null]}
            >
              <Text
                style={[
                  styles.helperToggleButtonText,
                  showKoreanHelper ? styles.helperToggleButtonTextOn : null,
                ]}
              >
                {showKoreanHelper ? t('common.on') : t('common.off')}
              </Text>
            </Pressable>
          </View>
        ) : null}

        <View style={styles.progressRow}>
          <Text style={styles.progressText}>
            {t('house_church.principle_progress')} {currentIndex + 1} / {total}
            {currentPage ? ` · ${principleLabels[currentIndex] ?? ''}` : ''}
          </Text>
          <View style={styles.dotRow}>
            {principlePages.map((page, index) => (
              <Pressable
                key={page.page}
                onPress={() => moveToSlide(index)}
                style={[styles.dot, index === currentIndex ? styles.dotActive : null]}
              />
            ))}
          </View>
        </View>

        {currentPage && currentPage.page <= 14 ? (
          <GospelListenButton
            key={`house-church-audio-${currentPage.page}-${selectedLanguage}`}
            clipId={buildBookletPageClipId(currentPage.page, selectedLanguage)}
            label={`${t('gospel.listen_prefix')} ${selectedLanguageMeta.nativeName}`}
          />
        ) : null}

        <ScrollView
          ref={sliderRef}
          horizontal
          pagingEnabled
          decelerationRate="fast"
          showsHorizontalScrollIndicator={false}
          onMomentumScrollEnd={handleSlideEnd}
          style={styles.slider}
          contentContainerStyle={styles.sliderContent}
        >
          {principlePages.map((page, index) => (
            <PrincipleSlide
              key={page.page}
              page={page}
              principleLabel={principleLabels[index] ?? ''}
              selectedLanguage={selectedLanguage}
              showKoreanHelper={showKoreanHelper}
              slideWidth={slideWidth}
              imageHeight={imageHeight}
              showShortScreenHint={showShortScreenHint}
              t={t}
            />
          ))}
        </ScrollView>

        <View style={styles.navRow}>
          <Pressable
            disabled={isFirst}
            onPress={() => moveToSlide(currentIndex - 1)}
            style={[styles.navButton, isFirst ? styles.navButtonDisabled : null]}
          >
            <Text style={[styles.navButtonText, isFirst ? styles.navButtonTextDisabled : null]}>
              {t('common.prev')}
            </Text>
          </Pressable>
          <Pressable
            disabled={isLast}
            onPress={() => moveToSlide(currentIndex + 1)}
            style={[styles.navButton, styles.navButtonPrimary, isLast ? styles.navButtonDisabled : null]}
          >
            <Text
              style={[
                styles.navButtonText,
                styles.navButtonPrimaryText,
                isLast ? styles.navButtonTextDisabled : null,
              ]}
            >
              {t('common.next')}
            </Text>
          </Pressable>
        </View>

        {isLast ? (
          <View style={styles.endCard}>
            <Text style={styles.endTitle}>{t('house_church.end_title')}</Text>
            <Text style={styles.endText}>{t('house_church.end_body')}</Text>
          </View>
        ) : null}
      </View>
    </ScreenShell>
  );
}

function PrincipleSlide({
  page,
  principleLabel,
  selectedLanguage,
  showKoreanHelper,
  slideWidth,
  imageHeight,
  showShortScreenHint,
  t,
}: {
  page: GospelPage;
  principleLabel: string;
  selectedLanguage: GospelLanguageCode;
  showKoreanHelper: boolean;
  slideWidth: number;
  imageHeight: number;
  showShortScreenHint: boolean;
  t: (key: string) => string;
}) {
  const titleText = getLocalizedGospelText(page.title, selectedLanguage);
  const bodyText = getLocalizedGospelText(page.body, selectedLanguage);
  const isUsingFallback =
    isGospelTextFallbackToEnglish(page.body, selectedLanguage) ||
    isGospelTextFallbackToEnglish(page.title, selectedLanguage);
  const shouldShowKoreanHelper = selectedLanguage !== 'ko' && showKoreanHelper;

  return (
    <View style={[styles.slide, { width: slideWidth }]}>
      <View style={[styles.visual, { height: imageHeight, maxHeight: imageHeight }]}>
        <ExpandableImage
          source={gospelPageImages[page.page]}
          height={imageHeight}
          enlargeLabel={t('common.tap_to_enlarge')}
          closeLabel={t('common.close')}
        />
      </View>
      {showShortScreenHint ? (
        <Text style={styles.scrollHint}>{t('common.scroll_for_more')}</Text>
      ) : null}

      <View style={styles.scriptBody}>
        <Text style={styles.stepLabel}>
          {t('house_church.principles_title')} · {principleLabel}
        </Text>
        {isUsingFallback ? (
          <Text style={styles.fallbackNotice}>{t('gospel.fallback_english')}</Text>
        ) : null}
        <Text style={styles.stepTitle}>{titleText}</Text>
        <Text style={styles.stepContent}>{bodyText}</Text>

        {shouldShowKoreanHelper ? (
          <View style={styles.koreanHelper}>
            <Text style={styles.koreanHelperLabel}>{t('gospel.korean_helper_label')}</Text>
            <Text style={styles.koreanHelperTitle}>{getLocalizedGospelText(page.title, 'ko')}</Text>
            <Text style={styles.koreanHelperBody}>{getLocalizedGospelText(page.body, 'ko')}</Text>
          </View>
        ) : null}
      </View>
    </View>
  );
}

const colors = {
  ink: '#1a1f2e',
  paper: '#f4f1ea',
  gold: '#d4a843',
  green: '#2f9e6e',
  muted: '#6b7180',
  softMuted: '#8a90a0',
  line: 'rgba(26,31,46,0.08)',
  white: '#ffffff',
};

const styles = StyleSheet.create({
  bodyPad: {
    paddingBottom: 100,
  },
  header: {
    paddingHorizontal: 18,
    paddingTop: 12,
    paddingBottom: 4,
    marginBottom: 12,
  },
  eyebrow: {
    color: colors.gold,
    fontSize: 12,
    fontWeight: '900',
    letterSpacing: 1.4,
  },
  title: {
    marginTop: 6,
    color: colors.ink,
    fontSize: 28,
    fontWeight: '900',
    letterSpacing: -0.8,
  },
  description: {
    marginTop: 8,
    color: colors.muted,
    fontSize: 14,
    lineHeight: 22,
  },
  languageBox: {
    marginBottom: 12,
  },
  sectionLabel: {
    color: colors.muted,
    fontSize: 12,
    fontWeight: '900',
    marginBottom: 9,
  },
  languageRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  languageButton: {
    minWidth: 72,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.white,
    paddingVertical: 10,
    paddingHorizontal: 12,
    alignItems: 'center',
  },
  languageButtonSelected: {
    backgroundColor: colors.ink,
    borderColor: colors.ink,
  },
  languageFlag: {
    color: colors.gold,
    fontSize: 11,
    fontWeight: '900',
  },
  languageFlagSelected: {
    color: colors.gold,
  },
  languageText: {
    marginTop: 2,
    color: colors.ink,
    fontSize: 12,
    fontWeight: '800',
  },
  languageTextSelected: {
    color: colors.white,
  },
  helperToggleBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: colors.white,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: colors.line,
    padding: 14,
    marginBottom: 12,
  },
  helperToggleTextBox: {
    flex: 1,
  },
  helperToggleTitle: {
    color: colors.ink,
    fontSize: 14,
    fontWeight: '900',
  },
  helperToggleDescription: {
    marginTop: 4,
    color: colors.muted,
    fontSize: 12,
    lineHeight: 18,
  },
  helperToggleButton: {
    minWidth: 64,
    minHeight: 40,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.line,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 12,
  },
  helperToggleButtonOn: {
    backgroundColor: colors.ink,
    borderColor: colors.ink,
  },
  helperToggleButtonText: {
    color: colors.muted,
    fontSize: 12,
    fontWeight: '900',
  },
  helperToggleButtonTextOn: {
    color: colors.white,
  },
  progressRow: {
    marginBottom: 12,
  },
  progressText: {
    color: colors.ink,
    fontSize: 14,
    fontWeight: '900',
  },
  dotRow: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 10,
  },
  dot: {
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: 'rgba(26,31,46,0.15)',
  },
  dotActive: {
    backgroundColor: colors.gold,
    width: 22,
  },
  slider: {
    marginHorizontal: -2,
  },
  sliderContent: {
    gap: 0,
  },
  slide: {
    marginRight: 0,
  },
  visual: {
    borderRadius: 20,
    overflow: 'hidden',
    backgroundColor: '#e8efe7',
    position: 'relative',
  },
  scrollHint: {
    marginTop: 8,
    color: colors.muted,
    fontSize: 12,
    fontWeight: '800',
    textAlign: 'center',
  },
  scriptBody: {
    marginTop: 14,
    backgroundColor: colors.white,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: colors.line,
    padding: 16,
  },
  stepLabel: {
    color: colors.gold,
    fontSize: 12,
    fontWeight: '900',
    letterSpacing: 0.4,
  },
  fallbackNotice: {
    marginTop: 8,
    color: '#b45309',
    fontSize: 12,
    fontWeight: '700',
  },
  stepTitle: {
    marginTop: 8,
    color: colors.ink,
    fontSize: 20,
    fontWeight: '900',
    letterSpacing: -0.4,
  },
  stepContent: {
    marginTop: 10,
    color: '#3c4254',
    fontSize: 15,
    lineHeight: 24,
  },
  koreanHelper: {
    marginTop: 14,
    borderTopWidth: 1,
    borderTopColor: colors.line,
    paddingTop: 12,
  },
  koreanHelperLabel: {
    color: colors.muted,
    fontSize: 11,
    fontWeight: '900',
  },
  koreanHelperTitle: {
    marginTop: 6,
    color: colors.ink,
    fontSize: 15,
    fontWeight: '800',
  },
  koreanHelperBody: {
    marginTop: 6,
    color: colors.muted,
    fontSize: 13,
    lineHeight: 20,
  },
  navRow: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 16,
  },
  navButton: {
    flex: 1,
    minHeight: 52,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.white,
    alignItems: 'center',
    justifyContent: 'center',
  },
  navButtonPrimary: {
    backgroundColor: colors.ink,
    borderColor: colors.ink,
  },
  navButtonDisabled: {
    opacity: 0.45,
  },
  navButtonText: {
    color: colors.ink,
    fontSize: 15,
    fontWeight: '800',
  },
  navButtonPrimaryText: {
    color: colors.white,
  },
  navButtonTextDisabled: {
    color: colors.softMuted,
  },
  endCard: {
    marginTop: 16,
    backgroundColor: '#fff8e6',
    borderRadius: 18,
    borderWidth: 1,
    borderColor: 'rgba(212,168,67,0.35)',
    padding: 16,
  },
  endTitle: {
    color: colors.ink,
    fontSize: 16,
    fontWeight: '900',
  },
  endText: {
    marginTop: 8,
    color: '#3c4254',
    fontSize: 14,
    lineHeight: 22,
  },
});
