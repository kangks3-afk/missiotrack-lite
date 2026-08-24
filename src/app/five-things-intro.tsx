// src/app/five-things-intro.tsx
// "하나님 자녀, 전하는 제자로" 1부 화면입니다.
// 구원의 확신을 먼저 확인하고, 그 다음 5 Things 목록으로 이어집니다.

import AsyncStorage from '@react-native-async-storage/async-storage';
import { router, useFocusEffect, type Href } from 'expo-router';
import { BookOpenCheck, Check, ChevronRight, MessageCircle, Sprout } from 'lucide-react-native';
import { useCallback, useMemo, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import {
  GospelLanguageCode,
  getLocalizedGospelText,
  gospelContent,
  gospelLanguages,
} from '@/lib/gospel-content';
import {
  DEFAULT_GOSPEL_LANGUAGE,
  loadGospelLanguagePreference,
  saveGospelLanguagePreference,
} from '@/lib/language-preference';
import { supabase } from '@/lib/supabase';

type FiveThingsProgress = {
  id?: string;
  user_id?: string;
  assurance_done: boolean;
  love_done: boolean;
  word_done: boolean;
  prayer_done: boolean;
  fellowship_done: boolean;
  evangelism_done: boolean;
  commitment_notes: string | null;
  updated_at?: string;
};

type FiveThingKey = 'love' | 'word' | 'prayer' | 'fellowship' | 'evangelism';
type ProgressColumn =
  | 'love_done'
  | 'word_done'
  | 'prayer_done'
  | 'fellowship_done'
  | 'evangelism_done';

const PROGRESS_CACHE_KEY = 'missiotrack:five-things-progress';
const supportedLanguages: GospelLanguageCode[] = ['ko', 'en', 'th', 'hi'];
const emptyProgress: FiveThingsProgress = {
  assurance_done: false,
  love_done: false,
  word_done: false,
  prayer_done: false,
  fellowship_done: false,
  evangelism_done: false,
  commitment_notes: null,
};

const page10 = gospelContent.pages.find((page) => page.page === 10);
const page11 = gospelContent.pages.find((page) => page.page === 11);
const page12 = gospelContent.pages.find((page) => page.page === 12);
const page13 = gospelContent.pages.find((page) => page.page === 13);
const page14 = gospelContent.pages.find((page) => page.page === 14);

export default function FiveThingsIntroScreen() {
  const [selectedLanguage, setSelectedLanguage] = useState<GospelLanguageCode>(DEFAULT_GOSPEL_LANGUAGE);
  const [progress, setProgress] = useState<FiveThingsProgress>(emptyProgress);
  const [isLoading, setIsLoading] = useState(true);
  const [isSavingAssurance, setIsSavingAssurance] = useState(false);

  const languageOptions = useMemo(
    () => gospelLanguages.filter((language) => supportedLanguages.includes(language.code)),
    []
  );

  const fiveThings = useMemo(
    () => [
      {
        key: 'love' as FiveThingKey,
        column: 'love_done' as ProgressColumn,
        title: getFiveThingTitle('love', selectedLanguage),
        source: 'PAGE 11',
        page: page11,
      },
      {
        key: 'word' as FiveThingKey,
        column: 'word_done' as ProgressColumn,
        title: getFiveThingTitle('word', selectedLanguage),
        source: 'PAGE 11',
        page: page11,
      },
      {
        key: 'prayer' as FiveThingKey,
        column: 'prayer_done' as ProgressColumn,
        title: getFiveThingTitle('prayer', selectedLanguage),
        source: 'PAGE 12',
        page: page12,
      },
      {
        key: 'fellowship' as FiveThingKey,
        column: 'fellowship_done' as ProgressColumn,
        title: getFiveThingTitle('fellowship', selectedLanguage),
        source: 'PAGE 13',
        page: page13,
      },
      {
        key: 'evangelism' as FiveThingKey,
        column: 'evangelism_done' as ProgressColumn,
        title: getFiveThingTitle('evangelism', selectedLanguage),
        source: 'PAGE 14',
        page: page14,
      },
    ],
    [selectedLanguage]
  );

  useFocusEffect(
    useCallback(() => {
      let isMounted = true;

      async function loadScreenData() {
        setIsLoading(true);

        try {
          const savedLanguage = await loadGospelLanguagePreference();
          const safeLanguage = supportedLanguages.includes(savedLanguage) ? savedLanguage : 'ko';
          const cachedProgress = await loadCachedProgress();

          if (isMounted) {
            setSelectedLanguage(safeLanguage);
            setProgress(cachedProgress);
          }

          const {
            data: { user },
            error: userError,
          } = await supabase.auth.getUser();

          if (userError || !user) {
            return;
          }

          const { data, error } = await supabase
            .from('five_things_progress')
            .select(
              'id, user_id, assurance_done, love_done, word_done, prayer_done, fellowship_done, evangelism_done, commitment_notes, updated_at'
            )
            .eq('user_id', user.id)
            .maybeSingle();

          if (error) {
            return;
          }

          const nextProgress = normalizeProgress(data);
          await saveCachedProgress(nextProgress);

          if (isMounted) {
            setProgress(nextProgress);
          }
        } finally {
          if (isMounted) {
            setIsLoading(false);
          }
        }
      }

      loadScreenData();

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
      Alert.alert('언어 저장 오류', '선택한 언어를 휴대폰에 저장하지 못했습니다.');
    }
  }

  async function handleConfirmAssurance() {
    if (progress.assurance_done || isSavingAssurance) {
      return;
    }

    const nextProgress = { ...progress, assurance_done: true };
    setProgress(nextProgress);
    setIsSavingAssurance(true);

    try {
      await saveCachedProgress(nextProgress);

      const {
        data: { user },
        error: userError,
      } = await supabase.auth.getUser();

      if (userError || !user) {
        Alert.alert('오프라인 저장', '휴대폰에는 저장했습니다. 로그인/인터넷 연결 후 다시 동기화됩니다.');
        return;
      }

      const { data, error } = await supabase
        .from('five_things_progress')
        .upsert(
          {
            user_id: user.id,
            assurance_done: true,
            love_done: progress.love_done,
            word_done: progress.word_done,
            prayer_done: progress.prayer_done,
            fellowship_done: progress.fellowship_done,
            evangelism_done: progress.evangelism_done,
            commitment_notes: progress.commitment_notes,
          },
          { onConflict: 'user_id' }
        )
        .select(
          'id, user_id, assurance_done, love_done, word_done, prayer_done, fellowship_done, evangelism_done, commitment_notes, updated_at'
        )
        .single();

      if (error) {
        throw error;
      }

      const syncedProgress = normalizeProgress(data);
      setProgress(syncedProgress);
      await saveCachedProgress(syncedProgress);
    } catch (error) {
      const message = error instanceof Error ? error.message : '구원의 확신 저장에 실패했습니다.';
      Alert.alert('진도 저장 오류', `${message}\n\n휴대폰에는 임시 저장했습니다.`);
    } finally {
      setIsSavingAssurance(false);
    }
  }

  const assuranceBody = page10 ? getLocalizedGospelText(page10.body, selectedLanguage) : '';

  return (
    <SafeAreaView style={styles.safeArea}>
      <ScrollView contentContainerStyle={styles.content}>
        <Pressable onPress={() => router.back()} style={styles.backButton}>
          <Text style={styles.backButtonText}>← 더보기</Text>
        </Pressable>

        <View style={styles.heroCard}>
          <View style={styles.heroIcon}>
            <Sprout color={colors.green} size={34} strokeWidth={2.6} />
          </View>
          <Text style={styles.eyebrow}>SONSHIP TO WITNESS</Text>
          <Text style={styles.title}>당신은 이제 하나님의 자녀입니다</Text>
          <Text style={styles.description}>
            1부는 구원의 확신에서 시작해 사랑, 말씀, 기도, 교제, 전도로 이어지는 새가족 기본 과정입니다.
          </Text>
        </View>

        <View style={styles.languageCard}>
          <Text style={styles.sectionLabel}>표시 언어</Text>
          <View style={styles.languageRow}>
            {languageOptions.map((language) => {
              const isSelected = selectedLanguage === language.code;

              return (
                <Pressable
                  key={language.code}
                  onPress={() => handleSelectLanguage(language.code)}
                  style={[styles.languageButton, isSelected ? styles.languageButtonSelected : null]}
                >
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

        <View style={styles.assuranceCard}>
          <View style={styles.sectionHeader}>
            <BookOpenCheck color={colors.gold} size={24} strokeWidth={2.5} />
            <View style={styles.sectionTitleBox}>
              <Text style={styles.partLabel}>첫 화면</Text>
              <Text style={styles.sectionTitle}>구원의 확신</Text>
            </View>
          </View>
          {isLoading ? (
            <View style={styles.loadingRow}>
              <ActivityIndicator color={colors.gold} />
              <Text style={styles.loadingText}>진도를 불러오는 중입니다...</Text>
            </View>
          ) : (
            <>
              <Text style={styles.assuranceTitle}>당신은 이제 하나님의 자녀입니다</Text>
              <Text style={styles.assuranceBody}>{assuranceBody}</Text>
              <Pressable
                onPress={handleConfirmAssurance}
                style={[styles.checkButton, progress.assurance_done ? styles.checkButtonDone : null]}
              >
                <View style={[styles.checkCircle, progress.assurance_done ? styles.checkCircleDone : null]}>
                  {progress.assurance_done ? <Check color={colors.white} size={18} strokeWidth={3} /> : null}
                </View>
                <Text style={[styles.checkButtonText, progress.assurance_done ? styles.checkButtonTextDone : null]}>
                  {progress.assurance_done ? '믿고 받아들였습니다' : '이 사실을 믿고 받아들입니다'}
                </Text>
              </Pressable>
            </>
          )}
        </View>

        <View style={styles.sectionCard}>
          <Text style={styles.partLabel}>그다음 화면</Text>
          <Text style={styles.sectionTitle}>5 Things 목록</Text>
          <Text style={styles.sectionText}>
            각 카드는 Supabase의 five_things_progress 진도와 연결됩니다. 상세 화면은 다음 단계에서 각 항목별로 연결합니다.
          </Text>
          <View style={styles.thingList}>
            {fiveThings.map((thing) => (
              <FiveThingCard
                key={thing.key}
                done={progress[thing.column]}
                source={thing.source}
                title={thing.title}
                body={getFiveThingPreview(thing.key, thing.page, selectedLanguage)}
                onPress={() => router.push(`/five-things/${thing.key}` as Href)}
              />
            ))}
          </View>
        </View>

        <View style={styles.noteCard}>
          <MessageCircle color={colors.ink} size={22} strokeWidth={2.4} />
          <Text style={styles.noteText}>
            오프라인에서도 마지막으로 저장된 진도를 AsyncStorage에서 먼저 보여줍니다. 인터넷이 연결되면 Supabase 진행 상태와 동기화됩니다.
          </Text>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

function FiveThingCard({
  done,
  source,
  title,
  body,
  onPress,
}: {
  done: boolean;
  source: string;
  title: string;
  body: string;
  onPress: () => void;
}) {
  return (
    <Pressable onPress={onPress} style={({ pressed }) => [styles.thingCard, pressed ? styles.pressed : null]}>
      <View style={[styles.thingCheck, done ? styles.thingCheckDone : null]}>
        {done ? <Check color={colors.white} size={16} strokeWidth={3} /> : null}
      </View>
      <View style={styles.thingBody}>
        <Text style={styles.thingSource}>{source}</Text>
        <Text style={styles.thingTitle}>{title}</Text>
        <Text style={styles.thingPreview} numberOfLines={3}>
          {body}
        </Text>
      </View>
      <ChevronRight color={colors.gold} size={22} strokeWidth={2.6} />
    </Pressable>
  );
}

function normalizeProgress(value: Partial<FiveThingsProgress> | null | undefined): FiveThingsProgress {
  return {
    ...emptyProgress,
    ...value,
    assurance_done: Boolean(value?.assurance_done),
    love_done: Boolean(value?.love_done),
    word_done: Boolean(value?.word_done),
    prayer_done: Boolean(value?.prayer_done),
    fellowship_done: Boolean(value?.fellowship_done),
    evangelism_done: Boolean(value?.evangelism_done),
    commitment_notes: value?.commitment_notes ?? null,
  };
}

async function loadCachedProgress() {
  try {
    const cachedValue = await AsyncStorage.getItem(PROGRESS_CACHE_KEY);
    return normalizeProgress(cachedValue ? JSON.parse(cachedValue) : null);
  } catch {
    return emptyProgress;
  }
}

async function saveCachedProgress(progress: FiveThingsProgress) {
  await AsyncStorage.setItem(PROGRESS_CACHE_KEY, JSON.stringify(progress));
}

function getFiveThingTitle(key: FiveThingKey, languageCode: GospelLanguageCode) {
  const titles: Record<FiveThingKey, Record<'ko' | 'en' | 'th', string>> = {
    love: { ko: '사랑', en: 'Love', th: 'ความรัก' },
    word: { ko: '말씀', en: 'Word', th: 'พระวจนะ' },
    prayer: { ko: '기도', en: 'Prayer', th: 'การอธิษฐาน' },
    fellowship: { ko: '교제', en: 'Fellowship', th: 'สามัคคีธรรม' },
    evangelism: { ko: '전도', en: 'Evangelism', th: 'การประกาศข่าวดี' },
  };

  if (languageCode === 'en' || languageCode === 'th') {
    return titles[key][languageCode];
  }

  return titles[key].ko;
}

function getFiveThingPreview(
  key: FiveThingKey,
  page: (typeof gospelContent.pages)[number] | undefined,
  languageCode: GospelLanguageCode
) {
  if (!page) {
    return '';
  }

  const body = getLocalizedGospelText(page.body, languageCode);

  if (key === 'love') {
    return getFirstSentence(body);
  }

  if (key === 'word') {
    return getWordPreview(body, languageCode);
  }

  return body;
}

function getFirstSentence(value: string) {
  return value.split(/(?<=[.!?。])\s+/)[0] || value;
}

function getWordPreview(value: string, languageCode: GospelLanguageCode) {
  if (languageCode === 'ko') {
    return value.split('성경을')[1] ? `성경을${value.split('성경을')[1]}` : value;
  }

  if (languageCode === 'th') {
    return value.includes('จงอ่าน') ? value.slice(value.indexOf('จงอ่าน')) : value;
  }

  return value.includes('Read') ? value.slice(value.indexOf('Read')) : value;
}

const colors = {
  ink: '#1a1f2e',
  paper: '#f4f1ea',
  gold: '#d4a843',
  green: '#2f9e6e',
  muted: '#6b7180',
  line: 'rgba(26,31,46,0.08)',
  white: '#ffffff',
};

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: colors.paper },
  content: { paddingHorizontal: 20, paddingTop: 18, paddingBottom: 120 },
  backButton: {
    alignSelf: 'flex-start',
    borderRadius: 999,
    backgroundColor: colors.white,
    borderWidth: 1,
    borderColor: colors.line,
    paddingHorizontal: 12,
    paddingVertical: 8,
    marginBottom: 14,
  },
  backButtonText: { color: colors.ink, fontSize: 13, fontWeight: '900' },
  heroCard: {
    borderRadius: 26,
    backgroundColor: colors.white,
    borderWidth: 1,
    borderColor: colors.line,
    padding: 22,
    marginBottom: 14,
  },
  heroIcon: {
    width: 62,
    height: 62,
    borderRadius: 22,
    backgroundColor: '#eafaf2',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 16,
  },
  eyebrow: { color: colors.gold, fontSize: 12, fontWeight: '900', letterSpacing: 1.7 },
  title: { marginTop: 8, color: colors.ink, fontSize: 28, fontWeight: '900', lineHeight: 35 },
  description: { marginTop: 10, color: colors.muted, fontSize: 14, lineHeight: 22 },
  flowCard: {
    borderRadius: 22,
    backgroundColor: '#fff8e6',
    borderWidth: 1,
    borderColor: 'rgba(212,168,67,0.35)',
    padding: 18,
    marginBottom: 14,
  },
  flowLabel: { color: colors.gold, fontSize: 12, fontWeight: '900', letterSpacing: 1.4 },
  flowRow: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 12 },
  flowStep: {
    flex: 1,
    minHeight: 96,
    borderRadius: 16,
    backgroundColor: colors.white,
    borderWidth: 1,
    borderColor: colors.line,
    padding: 14,
  },
  flowNumber: { color: colors.gold, fontSize: 12, fontWeight: '900' },
  flowTitle: { marginTop: 5, color: colors.ink, fontSize: 16, fontWeight: '900' },
  flowText: { marginTop: 5, color: colors.muted, fontSize: 12, lineHeight: 18 },
  flowArrow: { color: colors.ink, fontSize: 22, fontWeight: '900' },
  sectionCard: {
    borderRadius: 22,
    backgroundColor: colors.white,
    borderWidth: 1,
    borderColor: colors.line,
    padding: 18,
    marginBottom: 14,
  },
  sectionHeader: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  sectionTitleBox: { flex: 1 },
  partLabel: { color: colors.gold, fontSize: 12, fontWeight: '900', letterSpacing: 1.4 },
  sectionTitle: { marginTop: 4, color: colors.ink, fontSize: 19, fontWeight: '900' },
  sectionText: { marginTop: 12, color: colors.muted, fontSize: 14, lineHeight: 22 },
  languageCard: {
    borderRadius: 20,
    backgroundColor: colors.white,
    borderWidth: 1,
    borderColor: colors.line,
    padding: 16,
    marginBottom: 14,
  },
  sectionLabel: { color: colors.muted, fontSize: 12, fontWeight: '900', marginBottom: 10 },
  languageRow: { flexDirection: 'row', gap: 8 },
  languageButton: {
    flex: 1,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: '#fbfaf7',
    paddingVertical: 12,
    paddingHorizontal: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  languageButtonSelected: { backgroundColor: colors.ink, borderColor: colors.ink },
  languageText: { color: colors.ink, fontSize: 13, fontWeight: '900' },
  languageTextSelected: { color: colors.white },
  languageNativeText: { marginTop: 3, color: colors.muted, fontSize: 11, fontWeight: '800' },
  languageNativeTextSelected: { color: 'rgba(255,255,255,0.72)' },
  assuranceCard: {
    borderRadius: 22,
    backgroundColor: colors.white,
    borderWidth: 1,
    borderColor: colors.line,
    padding: 18,
    marginBottom: 14,
  },
  loadingRow: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 16 },
  loadingText: { color: colors.muted, fontSize: 13, fontWeight: '800' },
  assuranceTitle: { marginTop: 16, color: colors.ink, fontSize: 22, fontWeight: '900', lineHeight: 29 },
  assuranceBody: { marginTop: 10, color: '#3c4254', fontSize: 15, lineHeight: 25 },
  checkButton: {
    marginTop: 16,
    minHeight: 54,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: '#fbfaf7',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
    paddingHorizontal: 14,
  },
  checkButtonDone: { backgroundColor: '#eafaf2', borderColor: 'rgba(47,158,110,0.35)' },
  checkCircle: {
    width: 28,
    height: 28,
    borderRadius: 14,
    borderWidth: 2,
    borderColor: colors.green,
    backgroundColor: colors.white,
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkCircleDone: { backgroundColor: colors.green },
  checkButtonText: { color: colors.ink, fontSize: 15, fontWeight: '900' },
  checkButtonTextDone: { color: colors.green },
  thingList: { marginTop: 14, gap: 10 },
  thingCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: '#fbfaf7',
    padding: 14,
  },
  thingCheck: {
    width: 30,
    height: 30,
    borderRadius: 15,
    borderWidth: 2,
    borderColor: colors.line,
    backgroundColor: colors.white,
    alignItems: 'center',
    justifyContent: 'center',
  },
  thingCheckDone: { backgroundColor: colors.green, borderColor: colors.green },
  thingBody: { flex: 1 },
  thingSource: { color: colors.gold, fontSize: 11, fontWeight: '900', letterSpacing: 1 },
  thingTitle: { marginTop: 4, color: colors.ink, fontSize: 17, fontWeight: '900' },
  thingPreview: { marginTop: 6, color: colors.muted, fontSize: 13, lineHeight: 19 },
  noteCard: {
    flexDirection: 'row',
    gap: 12,
    borderRadius: 18,
    backgroundColor: '#fbfaf7',
    borderWidth: 1,
    borderColor: colors.line,
    padding: 16,
  },
  noteText: { flex: 1, color: colors.muted, fontSize: 13, lineHeight: 20 },
  pressed: { transform: [{ scale: 0.98 }] },
});
