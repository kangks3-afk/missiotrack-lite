// src/app/five-things/[item].tsx
// 5 Things 각 항목의 상세 화면입니다.
// gospelContent.json의 양육 페이지를 오프라인으로 보여주고, 실천 다짐과 완료 상태를 Supabase에 저장합니다.

import AsyncStorage from '@react-native-async-storage/async-storage';
import { router, useFocusEffect, useLocalSearchParams, type Href } from 'expo-router';
import { ArrowRight, Check, Sprout } from 'lucide-react-native';
import { useCallback, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Image,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  useWindowDimensions,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import {
  GospelLanguageCode,
  GospelPage,
  getLocalizedGospelText,
  gospelContent,
  gospelPageImages,
} from '@/lib/gospel-content';
import { DEFAULT_GOSPEL_LANGUAGE, loadGospelLanguagePreference } from '@/lib/language-preference';
import { supabase } from '@/lib/supabase';

type FiveThingKey = 'love' | 'word' | 'prayer' | 'fellowship' | 'evangelism';
type ProgressColumn =
  | 'love_done'
  | 'word_done'
  | 'prayer_done'
  | 'fellowship_done'
  | 'evangelism_done';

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

type CommitmentNotes = Partial<Record<FiveThingKey, string>>;

type FiveThingConfig = {
  key: FiveThingKey;
  titleKo: string;
  titleEn: string;
  titleTh: string;
  pageNumber: number;
  progressColumn: ProgressColumn;
  bibleVerses: string[];
  smallPracticeKo: string;
  smallPracticeEn: string;
  smallPracticeTh: string;
  nextKey: FiveThingKey | null;
};

const PROGRESS_CACHE_KEY = 'missiotrack:five-things-progress';

const emptyProgress: FiveThingsProgress = {
  assurance_done: false,
  love_done: false,
  word_done: false,
  prayer_done: false,
  fellowship_done: false,
  evangelism_done: false,
  commitment_notes: null,
};

const itemConfigs: Record<FiveThingKey, FiveThingConfig> = {
  love: {
    key: 'love',
    titleKo: '사랑',
    titleEn: 'Love',
    titleTh: 'ความรัก',
    pageNumber: 11,
    progressColumn: 'love_done',
    bibleVerses: ['마태복음 22:37-39', '요한일서 4:7'],
    smallPracticeKo: '이번 주 한 사람 섬기기',
    smallPracticeEn: 'Serve one person this week',
    smallPracticeTh: 'รับใช้คนหนึ่งคนในสัปดาห์นี้',
    nextKey: 'word',
  },
  word: {
    key: 'word',
    titleKo: '말씀',
    titleEn: 'Word',
    titleTh: 'พระวจนะ',
    pageNumber: 11,
    progressColumn: 'word_done',
    bibleVerses: ['로마서 15:4', '디모데후서 3:16-17'],
    smallPracticeKo: '이번 주 매일 한 구절 읽기',
    smallPracticeEn: 'Read one Bible verse each day this week',
    smallPracticeTh: 'อ่านพระคัมภีร์หนึ่งข้อทุกวันในสัปดาห์นี้',
    nextKey: 'prayer',
  },
  prayer: {
    key: 'prayer',
    titleKo: '기도',
    titleEn: 'Prayer',
    titleTh: 'การอธิษฐาน',
    pageNumber: 12,
    progressColumn: 'prayer_done',
    bibleVerses: ['빌립보서 4:6', '데살로니가전서 5:17', '에베소서 6:18'],
    smallPracticeKo: '이번 주 매일 3분 기도하기',
    smallPracticeEn: 'Pray for three minutes each day this week',
    smallPracticeTh: 'อธิษฐานวันละ 3 นาทีในสัปดาห์นี้',
    nextKey: 'fellowship',
  },
  fellowship: {
    key: 'fellowship',
    titleKo: '교제',
    titleEn: 'Fellowship',
    titleTh: 'สามัคคีธรรม',
    pageNumber: 13,
    progressColumn: 'fellowship_done',
    bibleVerses: ['히브리서 10:25', '마태복음 18:20'],
    smallPracticeKo: '이번 주 믿는 사람 한 명 만나기',
    smallPracticeEn: 'Meet one believer this week',
    smallPracticeTh: 'พบผู้เชื่อหนึ่งคนในสัปดาห์นี้',
    nextKey: 'evangelism',
  },
  evangelism: {
    key: 'evangelism',
    titleKo: '전도',
    titleEn: 'Evangelism',
    titleTh: 'การประกาศข่าวดี',
    pageNumber: 14,
    progressColumn: 'evangelism_done',
    bibleVerses: ['베드로전서 3:15'],
    smallPracticeKo: '이번 주 한 사람에게 새 삶 이야기 나누기',
    smallPracticeEn: 'Share your new-life story with one person this week',
    smallPracticeTh: 'แบ่งปันเรื่องชีวิตใหม่กับคนหนึ่งคนในสัปดาห์นี้',
    nextKey: null,
  },
};

export default function FiveThingDetailScreen() {
  const { item } = useLocalSearchParams<{ item?: string }>();
  const { height } = useWindowDimensions();
  const imageHeight = Math.min(Math.max(height * 0.34, 220), 340);
  const itemKey = normalizeItemKey(Array.isArray(item) ? item[0] : item);
  const config = itemConfigs[itemKey];

  const [selectedLanguage, setSelectedLanguage] = useState<GospelLanguageCode>(DEFAULT_GOSPEL_LANGUAGE);
  const [progress, setProgress] = useState<FiveThingsProgress>(emptyProgress);
  const [commitmentText, setCommitmentText] = useState('');
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);

  const page = useMemo(
    () => gospelContent.pages.find((contentPage) => contentPage.page === config.pageNumber),
    [config.pageNumber]
  );

  useFocusEffect(
    useCallback(() => {
      let isMounted = true;

      async function loadDetailData() {
        setIsLoading(true);

        try {
          const savedLanguage = await loadGospelLanguagePreference();
          const safeLanguage =
            savedLanguage === 'ko' ||
            savedLanguage === 'en' ||
            savedLanguage === 'th' ||
            savedLanguage === 'hi'
              ? savedLanguage
              : 'ko';
          const cachedProgress = await loadCachedProgress();
          const cachedNotes = parseCommitmentNotes(cachedProgress.commitment_notes);

          if (isMounted) {
            setSelectedLanguage(safeLanguage);
            setProgress(cachedProgress);
            setCommitmentText(cachedNotes[itemKey] ?? getSmallPractice(config, safeLanguage));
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

          const syncedProgress = normalizeProgress(data);
          const syncedNotes = parseCommitmentNotes(syncedProgress.commitment_notes);
          await saveCachedProgress(syncedProgress);

          if (isMounted) {
            setProgress(syncedProgress);
            setCommitmentText(syncedNotes[itemKey] ?? getSmallPractice(config, safeLanguage));
          }
        } finally {
          if (isMounted) {
            setIsLoading(false);
          }
        }
      }

      loadDetailData();

      return () => {
        isMounted = false;
      };
    }, [config, itemKey])
  );

  async function handleSaveCommitment({ markDone }: { markDone: boolean }) {
    setIsSaving(true);

    try {
      const nextNotes = {
        ...parseCommitmentNotes(progress.commitment_notes),
        [itemKey]: commitmentText.trim(),
      };
      const nextProgress = normalizeProgress({
        ...progress,
        [config.progressColumn]: markDone ? true : progress[config.progressColumn],
        commitment_notes: JSON.stringify(nextNotes),
      });

      setProgress(nextProgress);
      await saveCachedProgress(nextProgress);

      const {
        data: { user },
        error: userError,
      } = await supabase.auth.getUser();

      if (userError || !user) {
        Alert.alert('오프라인 저장', '휴대폰에는 저장했습니다. 인터넷 연결 후 다시 동기화됩니다.');
        return;
      }

      const { data, error } = await supabase
        .from('five_things_progress')
        .upsert(
          {
            user_id: user.id,
            assurance_done: nextProgress.assurance_done,
            love_done: nextProgress.love_done,
            word_done: nextProgress.word_done,
            prayer_done: nextProgress.prayer_done,
            fellowship_done: nextProgress.fellowship_done,
            evangelism_done: nextProgress.evangelism_done,
            commitment_notes: nextProgress.commitment_notes,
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

      if (markDone) {
        goNextAfterComplete();
      } else {
        Alert.alert('저장되었습니다', '이번 주 작은 실천을 저장했습니다.');
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : '저장에 실패했습니다.';
      Alert.alert('저장 오류', `${message}\n\n휴대폰에는 임시 저장했습니다.`);
    } finally {
      setIsSaving(false);
    }
  }

  function goNextAfterComplete() {
    if (config.nextKey) {
      router.push(`/five-things/${config.nextKey}` as Href);
      return;
    }
  }

  const title = getLocalizedTitle(config, selectedLanguage);
  const body = page ? getDetailBody(config.key, page, selectedLanguage) : '';
  const isDone = Boolean(progress[config.progressColumn]);
  const isLastItemDone = config.key === 'evangelism' && isDone;

  return (
    <SafeAreaView style={styles.safeArea}>
      <ScrollView contentContainerStyle={styles.content}>
        <Pressable onPress={() => router.back()} style={styles.backButton}>
          <Text style={styles.backButtonText}>← 5 Things</Text>
        </Pressable>

        <View style={styles.heroCard}>
          <Text style={styles.eyebrow}>5 THINGS</Text>
          <Text style={styles.title}>{title}</Text>
          <Text style={styles.description}>부담 없이 한 가지씩 배우고, 이번 주에 해볼 작은 실천을 정해보세요.</Text>
        </View>

        {page ? (
          <View style={styles.imageCard}>
            <Image
              source={gospelPageImages[page.page]}
              style={[styles.image, { height: imageHeight, maxHeight: imageHeight }]}
              resizeMode="contain"
            />
          </View>
        ) : null}

        <View style={styles.card}>
          <Text style={styles.sectionLabel}>본문</Text>
          <Text style={styles.bodyText}>{body}</Text>
        </View>

        <View style={styles.card}>
          <Text style={styles.sectionLabel}>성경구절</Text>
          <View style={styles.verseList}>
            {config.bibleVerses.map((verse) => (
              <View key={verse} style={styles.versePill}>
                <Text style={styles.verseText}>{verse}</Text>
              </View>
            ))}
          </View>
        </View>

        <View style={styles.card}>
          <Text style={styles.sectionLabel}>이번 주 작은 실천</Text>
          <TextInput
            value={commitmentText}
            onChangeText={setCommitmentText}
            multiline
            placeholder={getSmallPractice(config, selectedLanguage)}
            placeholderTextColor="#8a90a0"
            style={styles.commitmentInput}
          />
          <Pressable
            disabled={isSaving || isLoading}
            onPress={() => handleSaveCommitment({ markDone: false })}
            style={[styles.secondaryButton, isSaving ? styles.disabledButton : null]}
          >
            <Text style={styles.secondaryButtonText}>실천 다짐 저장</Text>
          </Pressable>
        </View>

        <Pressable
          disabled={isSaving || isLoading}
          onPress={() => handleSaveCommitment({ markDone: true })}
          style={[styles.completeButton, isDone ? styles.completeButtonDone : null, isSaving ? styles.disabledButton : null]}
        >
          {isSaving ? (
            <ActivityIndicator color={colors.white} />
          ) : (
            <>
              <Check color={colors.white} size={20} strokeWidth={3} />
              <Text style={styles.completeButtonText}>{isDone ? '완료됨' : '완료'}</Text>
            </>
          )}
        </Pressable>

        {isLastItemDone ? (
          <View style={styles.finalCard}>
            <View style={styles.finalIcon}>
              <Sprout color={colors.green} size={30} strokeWidth={2.6} />
            </View>
            <Text style={styles.finalTitle}>5가지를 다 배웠어요.</Text>
            <Text style={styles.finalText}>
              그런데 마지막 전도는 끝이 아니라 시작입니다. 이제 당신이 전할 차례입니다.
            </Text>
            <Pressable onPress={() => router.push('/present-gospel')} style={styles.discipleButton}>
              <Text style={styles.discipleButtonText}>복음 전하러 가기</Text>
              <ArrowRight color={colors.white} size={18} strokeWidth={2.8} />
            </Pressable>
          </View>
        ) : null}

        {isLoading ? (
          <View style={styles.loadingBox}>
            <ActivityIndicator color={colors.gold} />
            <Text style={styles.loadingText}>진도를 불러오는 중입니다...</Text>
          </View>
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
}

function normalizeItemKey(value: string | undefined): FiveThingKey {
  if (value === 'love' || value === 'word' || value === 'prayer' || value === 'fellowship' || value === 'evangelism') {
    return value;
  }

  return 'love';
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

function parseCommitmentNotes(value: string | null): CommitmentNotes {
  if (!value) {
    return {};
  }

  try {
    const parsed = JSON.parse(value) as CommitmentNotes;
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return { love: value };
  }
}

function getLocalizedTitle(config: FiveThingConfig, languageCode: GospelLanguageCode) {
  if (languageCode === 'en') {
    return config.titleEn;
  }

  if (languageCode === 'th') {
    return config.titleTh;
  }

  return config.titleKo;
}

function getSmallPractice(config: FiveThingConfig, languageCode: GospelLanguageCode) {
  if (languageCode === 'en') {
    return config.smallPracticeEn;
  }

  if (languageCode === 'th') {
    return config.smallPracticeTh;
  }

  return config.smallPracticeKo;
}

function getDetailBody(key: FiveThingKey, page: GospelPage, languageCode: GospelLanguageCode) {
  const body = getLocalizedGospelText(page.body, languageCode);

  if (key === 'love') {
    return getLoveBody(body, languageCode);
  }

  if (key === 'word') {
    return getWordBody(body, languageCode);
  }

  return body;
}

function getLoveBody(body: string, languageCode: GospelLanguageCode) {
  if (languageCode === 'ko') {
    return body.split('하나님의 말씀')[0]?.trim() || body;
  }

  if (languageCode === 'th') {
    return body.split('จงอ่าน')[0]?.trim() || body;
  }

  return body.split('Read and study')[0]?.trim() || body;
}

function getWordBody(body: string, languageCode: GospelLanguageCode) {
  if (languageCode === 'ko') {
    const marker = '하나님의 말씀인 성경을';
    return body.includes(marker) ? body.slice(body.indexOf(marker)).trim() : body;
  }

  if (languageCode === 'th') {
    const marker = 'จงอ่าน';
    return body.includes(marker) ? body.slice(body.indexOf(marker)).trim() : body;
  }

  const marker = 'Read and study';
  return body.includes(marker) ? body.slice(body.indexOf(marker)).trim() : body;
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
    borderRadius: 24,
    backgroundColor: colors.white,
    borderWidth: 1,
    borderColor: colors.line,
    padding: 22,
    marginBottom: 14,
  },
  eyebrow: { color: colors.gold, fontSize: 12, fontWeight: '900', letterSpacing: 1.6 },
  title: { marginTop: 8, color: colors.ink, fontSize: 28, fontWeight: '900', lineHeight: 35 },
  description: { marginTop: 10, color: colors.muted, fontSize: 14, lineHeight: 22 },
  imageCard: {
    borderRadius: 22,
    backgroundColor: '#fbfaf7',
    borderWidth: 1,
    borderColor: colors.line,
    overflow: 'hidden',
    marginBottom: 14,
  },
  image: { width: '100%' },
  card: {
    borderRadius: 22,
    backgroundColor: colors.white,
    borderWidth: 1,
    borderColor: colors.line,
    padding: 18,
    marginBottom: 14,
  },
  sectionLabel: { color: colors.gold, fontSize: 12, fontWeight: '900', letterSpacing: 1.4, marginBottom: 10 },
  bodyText: { color: '#3c4254', fontSize: 15, lineHeight: 25 },
  verseList: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  versePill: {
    borderRadius: 999,
    backgroundColor: '#fff8e6',
    borderWidth: 1,
    borderColor: 'rgba(212,168,67,0.35)',
    paddingHorizontal: 11,
    paddingVertical: 7,
  },
  verseText: { color: colors.ink, fontSize: 12, fontWeight: '900' },
  commitmentInput: {
    minHeight: 94,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: '#fbfaf7',
    paddingHorizontal: 14,
    paddingVertical: 12,
    color: colors.ink,
    fontSize: 15,
    lineHeight: 22,
    textAlignVertical: 'top',
  },
  secondaryButton: {
    minHeight: 48,
    borderRadius: 15,
    backgroundColor: colors.white,
    borderWidth: 1,
    borderColor: colors.line,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 12,
  },
  secondaryButtonText: { color: colors.ink, fontSize: 14, fontWeight: '900' },
  completeButton: {
    minHeight: 56,
    borderRadius: 17,
    backgroundColor: colors.ink,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    marginBottom: 14,
  },
  completeButtonDone: { backgroundColor: colors.green },
  completeButtonText: { color: colors.white, fontSize: 16, fontWeight: '900' },
  finalCard: {
    borderRadius: 24,
    backgroundColor: '#eafaf2',
    borderWidth: 1,
    borderColor: 'rgba(47,158,110,0.35)',
    padding: 20,
    marginBottom: 14,
  },
  finalIcon: {
    width: 56,
    height: 56,
    borderRadius: 20,
    backgroundColor: colors.white,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 14,
  },
  finalTitle: { color: colors.ink, fontSize: 22, fontWeight: '900' },
  finalText: { marginTop: 8, color: '#3c4254', fontSize: 15, lineHeight: 24 },
  discipleButton: {
    minHeight: 52,
    borderRadius: 16,
    backgroundColor: colors.green,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    marginTop: 16,
  },
  discipleButtonText: { color: colors.white, fontSize: 15, fontWeight: '900' },
  loadingBox: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    paddingVertical: 12,
  },
  loadingText: { color: colors.muted, fontSize: 13, fontWeight: '800' },
  disabledButton: { opacity: 0.6 },
});
