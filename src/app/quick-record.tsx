// src/app/quick-record.tsx
// 빠른 전도 기록 화면입니다.
// 복음 제시 슬라이드를 다시 넘기지 않고, 현장에서 만난 사람의 기록을 바로 저장할 수 있습니다.

import * as Location from 'expo-location';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { EncounterPhotoField } from '@/components/EncounterPhotoField';
import { LocationPrecisionChips } from '@/components/location-precision-chips';
import { useLanguage } from '@/contexts/LanguageContext';
import { saveEncounterPhoto } from '@/lib/encounter-photo';
import { GospelLanguageCode, getLanguageName, gospelLanguages } from '@/lib/gospel-content';
import {
  DEFAULT_GOSPEL_LANGUAGE,
  loadGospelLanguagePreference,
  saveGospelLanguagePreference,
} from '@/lib/language-preference';
import { insertEncounterReturningId } from '@/lib/insert-encounter';
import { resolveAdminArea } from '@/lib/geoLookup';
import { buildEncounterRegionPayload } from '@/lib/reverse-geocode';
import { supabase } from '@/lib/supabase';
import {
  DEFAULT_LOCATION_PRECISION,
  blurCoordinates,
  type LocationPrecision,
} from '@/utils/privacy';

type ResponseType = 'accepted' | 'interested' | 'declined' | 'revisit';

const responseOptions: { value: ResponseType; label: string; color: string; guide: string }[] = [
  { value: 'accepted', label: '영접', color: '#2f9e6e', guide: '예수님을 영접함' },
  { value: 'interested', label: '관심', color: '#e8b53a', guide: '더 듣고 싶어함' },
  { value: 'declined', label: '거절', color: '#d84848', guide: '지금은 원하지 않음' },
  { value: 'revisit', label: '재방문', color: '#8a6fc4', guide: '다시 만나기로 함' },
];

const stepOptions = [1, 2, 3, 4, 5, 6];

const followUpNoteTemplate = [
  '이름:',
  '연락 방법:',
  '기도 제목:',
  '다음 만남 약속:',
  '특이사항:',
].join('\n');

export default function QuickRecordScreen() {
  const { t } = useLanguage();
  const [selectedLanguage, setSelectedLanguage] = useState<GospelLanguageCode>(DEFAULT_GOSPEL_LANGUAGE);
  const [selectedResponse, setSelectedResponse] = useState<ResponseType>('interested');
  const [selectedStep, setSelectedStep] = useState(6);
  const [alias, setAlias] = useState('');
  const [locationPrecision, setLocationPrecision] = useState<LocationPrecision>(
    DEFAULT_LOCATION_PRECISION
  );
  const [locationName, setLocationName] = useState('');
  const [notes, setNotes] = useState('');
  const [photoUri, setPhotoUri] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  useFocusEffect(
    useCallback(() => {
      let isMounted = true;

      async function loadSavedLanguage() {
        const savedLanguage = await loadGospelLanguagePreference();

        if (isMounted) {
          setSelectedLanguage(savedLanguage);
        }
      }

      loadSavedLanguage();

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

  async function getCurrentLocation() {
    try {
      const { status } = await Location.requestForegroundPermissionsAsync();

      if (status !== 'granted') {
        Alert.alert(
          '위치 권한 안내',
          '위치 권한이 없어도 기록은 저장됩니다. 다만 지도에는 정확한 핀이 표시되지 않을 수 있습니다.'
        );
        return null;
      }

      return await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
    } catch (error) {
      console.warn('[quick-record] location unavailable', error);
      Alert.alert(
        '위치 확인 실패',
        '현재 위치를 가져오지 못해 좌표 없이 기록합니다. 기록 자체는 계속 저장됩니다.'
      );
      return null;
    }
  }

  function insertFollowUpNoteTemplate() {
    setNotes((currentNotes) =>
      currentNotes.trim() ? `${currentNotes.trim()}\n\n${followUpNoteTemplate}` : followUpNoteTemplate
    );
  }

  async function handleSaveQuickRecord() {
    setIsSaving(true);

    try {
      const {
        data: { user },
        error: userError,
      } = await supabase.auth.getUser();

      if (userError) {
        throw userError;
      }

      if (!user) {
        throw new Error('로그인이 필요합니다. 다시 로그인해주세요.');
      }

      const location =
        locationPrecision === 'hidden' ? null : await getCurrentLocation();
      const rawLatitude = location?.coords.latitude ?? null;
      const rawLongitude = location?.coords.longitude ?? null;
      const { latitude, longitude } = blurCoordinates(
        rawLatitude,
        rawLongitude,
        locationPrecision
      );
      const regionFields = await buildEncounterRegionPayload(rawLatitude, rawLongitude);
      // GPS → 태국 amphoe/province (오프라인 GeoJSON)
      const adminArea =
        rawLatitude != null && rawLongitude != null
          ? resolveAdminArea(rawLatitude, rawLongitude)
          : null;
      const aliasValue = alias.trim() || null;

      const basePayload = {
        user_id: user.id,
        method: 'booklet' as const,
        latitude,
        longitude,
        location_name: locationName.trim() || null,
        ...regionFields,
        amp_code: adminArea?.amp_code ?? null,
        amp_th: adminArea?.amp_th ?? null,
        amp_en: adminArea?.amp_en ?? null,
        pro_code: adminArea?.pro_code ?? null,
        pro_th: adminArea?.pro_th ?? null,
        pro_en: adminArea?.pro_en ?? null,
        response_type: selectedResponse,
        language_code: selectedLanguage,
        language_name: getLanguageName(selectedLanguage),
        gospel_step_reached: selectedStep,
        notes: notes.trim() || null,
        encountered_at: new Date().toISOString(),
        alias: aliasValue,
        location_precision: locationPrecision,
      };

      const insertResult = await insertEncounterReturningId(basePayload);

      const { data: savedEncounter, error } = insertResult;

      if (error) {
        console.error('[quick-record] encounter insert failed', error);
        throw error;
      }

      let savedMessage =
        latitude != null && longitude != null
          ? '빠른 전도 기록이 저장되었습니다.'
          : '기록은 저장되었습니다. GPS가 없어 지도에는 핀이 나타나지 않습니다. 브라우저 위치 권한을 허용한 뒤 다시 저장해 주세요.';
      if (photoUri && savedEncounter?.id) {
        try {
          const photoResult = await saveEncounterPhoto({
            userId: user.id,
            encounterId: String(savedEncounter.id),
            localUri: photoUri,
          });
          if (photoResult.warning === 'photo_column_missing') {
            savedMessage = t('gospel.photo_column_missing');
          } else if (photoResult.warning) {
            savedMessage = t('gospel.photo_upload_failed');
          }
        } catch {
          savedMessage = t('gospel.photo_upload_failed');
        }
      }

      Alert.alert('기록되었습니다', savedMessage, [
        {
          text: '확인',
          onPress: () => {
            setSelectedResponse('interested');
            setSelectedStep(6);
            setAlias('');
            setLocationPrecision(DEFAULT_LOCATION_PRECISION);
            setLocationName('');
            setNotes('');
            setPhotoUri(null);
            if (savedEncounter?.id) {
              router.push({ pathname: '/map', params: { encounter: String(savedEncounter.id) } });
            } else {
              router.push('/encounters');
            }
          },
        },
      ]);
    } catch (error) {
      console.error('[quick-record] save failed', error);
      const message =
        error instanceof Error && error.message.trim()
          ? error.message
          : error &&
              typeof error === 'object' &&
              'message' in error &&
              typeof (error as { message?: unknown }).message === 'string' &&
              String((error as { message: string }).message).trim()
            ? String((error as { message: string }).message)
            : '빠른 기록 저장에 실패했습니다.';
      Alert.alert('저장 오류', message);
    } finally {
      setIsSaving(false);
    }
  }

  return (
    <SafeAreaView style={styles.safeArea}>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={styles.keyboardArea}
      >
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          <View style={styles.header}>
            <Pressable onPress={() => router.back()} style={styles.backButton}>
              <Text style={styles.backButtonText}>← 홈</Text>
            </Pressable>
            <Text style={styles.eyebrow}>QUICK RECORD</Text>
            <Text style={styles.title}>빠른 기록</Text>
            <Text style={styles.description}>
              복음 제시 화면을 다시 열지 않고도 언어, 반응, 도달 단계, 메모를 빠르게 저장합니다.
            </Text>
          </View>

          <View style={styles.noticeCard}>
            <Text style={styles.noticeTitle}>현장 메모용 기록</Text>
            <Text style={styles.noticeText}>
              저장 버튼을 누르면 현재 GPS 위치를 함께 저장합니다. 위치 권한이 없으면 기록만 저장됩니다.
            </Text>
          </View>

          <View style={styles.card}>
            <Text style={styles.sectionTitle}>사용 언어</Text>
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
                    <Text style={[styles.languageNative, isSelected ? styles.languageNativeSelected : null]}>
                      {language.nativeName}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </View>

          <View style={styles.card}>
            <Text style={styles.sectionTitle}>상대방 반응</Text>
            <View style={styles.responseGrid}>
              {responseOptions.map((option) => {
                const isSelected = selectedResponse === option.value;

                return (
                  <Pressable
                    key={option.value}
                    onPress={() => setSelectedResponse(option.value)}
                    style={[
                      styles.responseButton,
                      isSelected ? { borderColor: option.color, backgroundColor: `${option.color}18` } : null,
                    ]}
                  >
                    <View style={[styles.responseDot, { backgroundColor: option.color }]} />
                    <Text style={styles.responseLabel}>{option.label}</Text>
                    <Text style={styles.responseGuide}>{option.guide}</Text>
                  </Pressable>
                );
              })}
            </View>
          </View>

          <View style={styles.card}>
            <Text style={styles.sectionTitle}>복음 도달 단계</Text>
            <View style={styles.stepRow}>
              {stepOptions.map((step) => {
                const isSelected = selectedStep === step;

                return (
                  <Pressable
                    key={step}
                    onPress={() => setSelectedStep(step)}
                    style={[styles.stepButton, isSelected ? styles.stepButtonSelected : null]}
                  >
                    <Text style={[styles.stepText, isSelected ? styles.stepTextSelected : null]}>{step}</Text>
                  </Pressable>
                );
              })}
            </View>
            <Text style={styles.helpText}>복음 그림을 어디까지 설명했는지 선택해주세요.</Text>
          </View>

          <View style={styles.card}>
            <Text style={styles.sectionTitle}>{t('privacy.alias_label')}</Text>
            <TextInput
              value={alias}
              onChangeText={setAlias}
              placeholder={t('privacy.alias_placeholder')}
              placeholderTextColor={colors.muted}
              style={styles.input}
            />
            <Text style={styles.helpText}>{t('privacy.alias_hint')}</Text>
          </View>

          <View style={styles.card}>
            <LocationPrecisionChips value={locationPrecision} onChange={setLocationPrecision} />
            <Text style={styles.helpText}>{t('gospel.location_help')}</Text>
          </View>

          <View style={styles.card}>
            <Text style={styles.sectionTitle}>장소 이름</Text>
            <TextInput
              value={locationName}
              onChangeText={setLocationName}
              placeholder="예: 치앙마이 야시장, 학교 앞, 카페"
              placeholderTextColor={colors.muted}
              style={styles.input}
            />
            <Text style={styles.helpText}>비워두면 GPS 위치만 저장됩니다.</Text>
          </View>

          <View style={styles.card}>
            <Text style={styles.sectionTitle}>메모</Text>
            <TextInput
              value={notes}
              onChangeText={setNotes}
              placeholder="예: 이름, 기도 제목, 다시 만날 약속, 가족 상황"
              placeholderTextColor={colors.muted}
              multiline
              textAlignVertical="top"
              style={styles.notesInput}
            />
            <Pressable onPress={insertFollowUpNoteTemplate} style={styles.templateButton}>
              <Text style={styles.templateButtonText}>후속 메모 템플릿 넣기</Text>
            </Pressable>
          </View>

          <View style={styles.card}>
            <EncounterPhotoField uri={photoUri} onChangeUri={setPhotoUri} disabled={isSaving} />
          </View>

          <Pressable
            disabled={isSaving}
            onPress={handleSaveQuickRecord}
            style={[styles.saveButton, isSaving ? styles.disabledButton : null]}
          >
            {isSaving ? (
              <ActivityIndicator color={colors.white} />
            ) : (
              <Text style={styles.saveButtonText}>빠른 기록 저장</Text>
            )}
          </Pressable>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const colors = {
  ink: '#1a1f2e',
  paper: '#f4f1ea',
  white: '#ffffff',
  gold: '#d4a843',
  green: '#2f9e6e',
  muted: '#6b7180',
  line: 'rgba(26,31,46,0.08)',
};

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: colors.paper,
  },
  keyboardArea: {
    flex: 1,
  },
  content: {
    paddingHorizontal: 22,
    paddingTop: 18,
    paddingBottom: 120,
  },
  header: {
    marginBottom: 18,
  },
  backButton: {
    alignSelf: 'flex-start',
    minHeight: 38,
    justifyContent: 'center',
    marginBottom: 10,
  },
  backButtonText: {
    color: colors.ink,
    fontSize: 14,
    fontWeight: '800',
  },
  eyebrow: {
    color: colors.gold,
    fontSize: 12,
    fontWeight: '900',
    letterSpacing: 1.6,
    marginBottom: 7,
  },
  title: {
    color: colors.ink,
    fontSize: 28,
    fontWeight: '900',
    letterSpacing: -0.8,
  },
  description: {
    marginTop: 8,
    color: colors.muted,
    fontSize: 14,
    lineHeight: 21,
  },
  noticeCard: {
    borderRadius: 24,
    backgroundColor: colors.ink,
    padding: 20,
    marginBottom: 14,
  },
  noticeTitle: {
    color: colors.white,
    fontSize: 18,
    fontWeight: '900',
  },
  noticeText: {
    marginTop: 8,
    color: 'rgba(255,255,255,0.72)',
    fontSize: 13,
    lineHeight: 20,
  },
  card: {
    borderRadius: 22,
    backgroundColor: colors.white,
    borderWidth: 1,
    borderColor: colors.line,
    padding: 18,
    marginBottom: 14,
  },
  sectionTitle: {
    color: colors.ink,
    fontSize: 17,
    fontWeight: '900',
    marginBottom: 14,
  },
  languageRow: {
    gap: 10,
  },
  languageButton: {
    borderRadius: 17,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: '#fbfaf7',
    padding: 14,
  },
  languageButtonSelected: {
    backgroundColor: colors.ink,
    borderColor: colors.ink,
  },
  languageFlag: {
    color: colors.gold,
    fontSize: 12,
    fontWeight: '900',
    marginBottom: 8,
  },
  languageFlagSelected: {
    color: colors.gold,
  },
  languageText: {
    color: colors.ink,
    fontSize: 16,
    fontWeight: '900',
  },
  languageTextSelected: {
    color: colors.white,
  },
  languageNative: {
    marginTop: 4,
    color: colors.muted,
    fontSize: 13,
    fontWeight: '700',
  },
  languageNativeSelected: {
    color: 'rgba(255,255,255,0.72)',
  },
  responseGrid: {
    gap: 10,
  },
  responseButton: {
    borderRadius: 17,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: '#fbfaf7',
    padding: 14,
  },
  responseDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
    marginBottom: 8,
  },
  responseLabel: {
    color: colors.ink,
    fontSize: 16,
    fontWeight: '900',
  },
  responseGuide: {
    marginTop: 4,
    color: colors.muted,
    fontSize: 12,
    lineHeight: 18,
  },
  stepRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 9,
  },
  stepButton: {
    width: 44,
    height: 44,
    borderRadius: 22,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: '#fbfaf7',
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepButtonSelected: {
    backgroundColor: colors.ink,
    borderColor: colors.ink,
  },
  stepText: {
    color: colors.ink,
    fontSize: 15,
    fontWeight: '900',
  },
  stepTextSelected: {
    color: colors.white,
  },
  input: {
    minHeight: 50,
    borderRadius: 15,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: '#fbfaf7',
    paddingHorizontal: 14,
    color: colors.ink,
    fontSize: 14,
  },
  notesInput: {
    minHeight: 130,
    borderRadius: 15,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: '#fbfaf7',
    padding: 14,
    color: colors.ink,
    fontSize: 14,
    lineHeight: 21,
  },
  templateButton: {
    minHeight: 44,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: '#fbfaf7',
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 12,
  },
  templateButtonText: {
    color: colors.ink,
    fontSize: 13,
    fontWeight: '900',
  },
  helpText: {
    marginTop: 10,
    color: colors.muted,
    fontSize: 12,
    lineHeight: 18,
  },
  saveButton: {
    minHeight: 56,
    borderRadius: 18,
    backgroundColor: colors.ink,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 4,
  },
  saveButtonText: {
    color: colors.white,
    fontSize: 16,
    fontWeight: '900',
  },
  disabledButton: {
    opacity: 0.55,
  },
});
