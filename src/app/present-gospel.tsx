// src/app/present-gospel.tsx
// CAPTURE(기록) + 복음 제시 화면입니다.
// assets/any3Content.json과 assets/c2cContent.json을 앱에 직접 포함해 오프라인 복음 제시를 진행합니다.

import { router, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  NativeScrollEvent,
  NativeSyntheticEvent,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  useWindowDimensions,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import AsyncStorage from '@react-native-async-storage/async-storage';

import { EncounterPhotoField } from '@/components/EncounterPhotoField';
import { ExpandableImage } from '@/components/ExpandableImage';
import { LocationPrecisionChips } from '@/components/location-precision-chips';
import { ScreenShell } from '@/components/ScreenShell';
import { ScrollAreaWithMoreHint } from '@/components/ScrollAreaWithMoreHint';
import { getCompactMediaHeight } from '@/lib/compact-media-layout';
import {
  Any3LanguageCode,
  Any3Step,
  any3Languages,
  any3Steps,
  isAny3LanguageCode,
} from '@/lib/any3-content';
import { C2CStep, c2cLanguages, c2cSteps } from '@/lib/c2c-content';
import {
  GospelLanguageCode,
  GospelPage,
  aftercarePages,
  getLanguageName,
  getLocalizedGospelText,
  gospelLanguages,
  gospelPageImages,
  gospelStepPages,
  isGospelLanguageCode,
  isGospelTextFallbackToEnglish,
} from '@/lib/gospel-content';
import {
  DEFAULT_GOSPEL_LANGUAGE,
  DEFAULT_KOREAN_HELPER_VISIBLE,
  loadGospelLanguagePreference,
  loadKoreanHelperPreference,
  saveGospelLanguagePreference,
} from '@/lib/language-preference';
import { resolveAdminArea } from '@/lib/geoLookup';
import { saveEncounterPhoto } from '@/lib/encounter-photo';
import { insertEncounterReturningId } from '@/lib/insert-encounter';
import { getDeviceCoordinates } from '@/lib/device-location';
import { buildEncounterRegionPayload } from '@/lib/reverse-geocode';
import { supabase } from '@/lib/supabase';
import { Any3Diagram } from '@/components/Any3Diagram';
import { C2CDiagram } from '@/components/C2CDiagram';
import { GospelListenButton } from '@/components/GospelListenButton';
import { useLanguage } from '@/contexts/LanguageContext';
import { useMapCountry } from '@/contexts/MapCountryContext';
import { getCountryDefaultRegion } from '@/lib/admin-geo';
import {
  buildBookletPageClipId,
  buildMethodStepClipId,
} from '@/lib/gospel-audio';
import {
  DEFAULT_LOCATION_PRECISION,
  blurCoordinates,
  type LocationPrecision,
} from '@/utils/privacy';

type ResponseType = 'accepted' | 'interested' | 'declined' | 'revisit';
type GospelMethod = 'any3' | 'c2c' | 'booklet';
type PresentationLanguageCode = GospelLanguageCode;
type PresentationStep = Any3Step | C2CStep | GospelPage;
type SessionPhase = 'presenting' | 'aftercare';

const ANY3_LANGUAGE_STORAGE_KEY = 'missiotrack:any3-language';
const C2C_LANGUAGE_STORAGE_KEY = 'missiotrack:c2c-language';
const DEFAULT_ANY3_LANGUAGE: Any3LanguageCode = 'th';
const DEFAULT_C2C_LANGUAGE: PresentationLanguageCode = 'th';
const slidePages = gospelStepPages;

const responseOptionMeta: { value: ResponseType; color: string }[] = [
  { value: 'accepted', color: '#2f9e6e' },
  { value: 'interested', color: '#e8b53a' },
  { value: 'declined', color: '#d84848' },
  { value: 'revisit', color: '#8a6fc4' },
];

const followUpNoteTemplate = [
  '이름:',
  '연락 방법:',
  '기도 제목:',
  '다음 만남 약속:',
  '특이사항:',
].join('\n');

/** Supabase PostgrestError 등 Error가 아닌 객체에서도 message를 꺼냅니다. */
function formatSaveErrorMessage(error: unknown, fallback: string) {
  if (error instanceof Error && error.message.trim()) {
    return error.message;
  }
  if (error && typeof error === 'object' && 'message' in error) {
    const message = (error as { message?: unknown }).message;
    if (typeof message === 'string' && message.trim()) {
      return message;
    }
  }
  return fallback;
}

/** 웹에서는 Alert.alert가 안 뜨는 경우가 있어 window.alert로 맞춥니다. */
function showSaveAlert(
  title: string,
  message: string,
  buttons?: { text: string; onPress?: () => void }[]
) {
  if (Platform.OS === 'web' && typeof window !== 'undefined') {
    window.alert(`${title}\n\n${message}`);
    const confirm = buttons?.find((button) => button.onPress);
    confirm?.onPress?.();
    return;
  }

  if (buttons && buttons.length > 0) {
    Alert.alert(title, message, buttons);
    return;
  }

  Alert.alert(title, message);
}

export default function PresentGospelScreen() {
  const { width, height } = useWindowDimensions();
  const { t } = useLanguage();
  const { mapCountry } = useMapCountry();
  const responseOptions = useMemo(
    () =>
      responseOptionMeta.map((option) => ({
        ...option,
        label: t(`response.${option.value}`),
        guide: t(`response.${option.value}_guide`),
      })),
    [t]
  );
  const pageScrollRef = useRef<ScrollView>(null);
  const sliderRef = useRef<ScrollView>(null);
  const aftercareSliderRef = useRef<ScrollView>(null);
  const slideWidth = Math.max(width - 44, 280);
  const gospelImageHeight = getCompactMediaHeight(height);
  /** 제시 화면 그림/다이어그램 높이 — 짧은 폰에서는 아래 제시어가 바로 보이게 줄입니다. */
  const presentationDiagramHeight = Math.min(
    getCompactMediaHeight(height),
    Math.round(slideWidth * 0.85)
  );

  const [selectedLanguage, setSelectedLanguage] = useState<PresentationLanguageCode>(DEFAULT_ANY3_LANGUAGE);
  const [currentSlideIndex, setCurrentSlideIndex] = useState(0);
  const [selectedMethod, setSelectedMethod] = useState<GospelMethod | null>(null);
  const [selectedResponse, setSelectedResponse] = useState<ResponseType>('interested');
  const [alias, setAlias] = useState('');
  const [locationPrecision, setLocationPrecision] = useState<LocationPrecision>(
    DEFAULT_LOCATION_PRECISION
  );
  /** 마지막 단계에서 미리 받아 둔 GPS (저장 시 위도/경도 누락 방지) */
  const [prefetchedCoords, setPrefetchedCoords] = useState<{
    latitude: number;
    longitude: number;
  } | null>(null);
  const [notes, setNotes] = useState('');
  const [locationName, setLocationName] = useState('');
  const [photoUri, setPhotoUri] = useState<string | null>(null);
  const [languageQuery, setLanguageQuery] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  /** Any3 제시 스테이지(카드) 실측 높이 — 슬라이드/다이어그램 flex 채우기용 */
  const [presentationStageHeight, setPresentationStageHeight] = useState(0);
  const [phase, setPhase] = useState<SessionPhase>('presenting');
  const [aftercareIndex, setAftercareIndex] = useState(0);
  const [savedEncounterId, setSavedEncounterId] = useState<string | null>(null);
  const [showKoreanHelper, setShowKoreanHelper] = useState(DEFAULT_KOREAN_HELPER_VISIBLE);

  const activeSteps = selectedMethod === 'booklet' ? slidePages : selectedMethod === 'c2c' ? c2cSteps : any3Steps;
  const activeLanguages =
    selectedMethod === 'booklet' ? gospelLanguages : selectedMethod === 'c2c' ? c2cLanguages : any3Languages;
  const activeMethodLabel =
    selectedMethod === 'booklet'
      ? t('gospel.gospel_booklet')
      : selectedMethod === 'c2c'
        ? t('gospel.c2c')
        : t('gospel.any3');
  const activeStorageKey = selectedMethod === 'c2c' ? C2C_LANGUAGE_STORAGE_KEY : ANY3_LANGUAGE_STORAGE_KEY;
  const currentStep = activeSteps[currentSlideIndex];
  const isLastStep = currentSlideIndex === activeSteps.length - 1;
  const isAftercare = phase === 'aftercare';
  const aftercarePage = aftercarePages[aftercareIndex];
  const isLastAftercare = aftercareIndex === aftercarePages.length - 1;
  const aftercareLanguage: GospelLanguageCode = isGospelLanguageCode(selectedLanguage)
    ? selectedLanguage
    : 'en';
  const aftercareLanguageMeta =
    gospelLanguages.find((language) => language.code === aftercareLanguage) ?? gospelLanguages[0];

  // 기록 입력 단계 진입 시 GPS를 미리 받아 두면 저장 순간에 좌표가 비는 일을 줄입니다.
  useEffect(() => {
    if (phase !== 'presenting' || !isLastStep || locationPrecision === 'hidden') {
      return;
    }
    let cancelled = false;
    void getDeviceCoordinates().then((coords) => {
      if (cancelled || !coords) {
        return;
      }
      setPrefetchedCoords({ latitude: coords.latitude, longitude: coords.longitude });
      console.log('[present-gospel] prefetched GPS', coords.source, coords.latitude, coords.longitude);
    });
    return () => {
      cancelled = true;
    };
  }, [isLastStep, locationPrecision, phase]);

  const currentStepReached =
    selectedMethod === 'booklet'
      ? Math.min(Math.max((currentStep as GospelPage | undefined)?.step ?? 6, 0), 6)
      : currentStep?.step ?? currentSlideIndex + 1;

  const selectedLanguageMeta = useMemo(
    () => activeLanguages.find((language) => language.code === selectedLanguage) ?? activeLanguages[0],
    [activeLanguages, selectedLanguage]
  );

  const currentAudioClipId = useMemo(() => {
    if (!selectedMethod || !currentStep) {
      return null;
    }

    if (selectedMethod === 'booklet') {
      const page = currentStep as GospelPage;
      return buildBookletPageClipId(page.page, selectedLanguage as GospelLanguageCode);
    }

    const step = currentStep as Any3Step | C2CStep;
    return buildMethodStepClipId(selectedMethod, step.step, selectedLanguage);
  }, [currentStep, selectedLanguage, selectedMethod]);

  const aftercareAudioClipId = useMemo(() => {
    if (!aftercarePage) {
      return null;
    }

    return buildBookletPageClipId(aftercarePage.page, aftercareLanguage);
  }, [aftercareLanguage, aftercarePage]);

  const filteredLanguages = useMemo(() => {
    const query = languageQuery.trim().toLowerCase();

    if (!query) {
      return activeLanguages;
    }

    // 현장에서는 한국어 이름, 현지어 이름, 언어 코드 중 기억나는 것으로 빠르게 검색할 수 있게 합니다.
    return activeLanguages.filter((language) => {
      const extraKeywords = 'searchKeywords' in language ? (language.searchKeywords ?? []) : [];
      return [language.label, language.nativeName, language.code, ...extraKeywords].some((keyword) =>
        keyword.toLowerCase().includes(query)
      );
    });
  }, [activeLanguages, languageQuery]);

  const resetPresentationSession = useCallback(() => {
    // 복음 전하기 탭을 벗어나면 진행 중이던 방식/슬라이드/기록 입력 상태를 초기화합니다.
    // 저장된 언어 설정은 AsyncStorage에 그대로 남겨두고, 다음 진입 때는 3개 방식 선택 화면부터 다시 시작합니다.
    setSelectedMethod(null);
    setCurrentSlideIndex(0);
    setLanguageQuery('');
    setSelectedLanguage(DEFAULT_ANY3_LANGUAGE);
    setSelectedResponse('interested');
    setNotes('');
    setLocationName('');
    setPhotoUri(null);
    setIsSaving(false);
    setPhase('presenting');
    setAftercareIndex(0);
    setSavedEncounterId(null);
    setPresentationStageHeight(0);
    pageScrollRef.current?.scrollTo({ y: 0, animated: false });
    sliderRef.current?.scrollTo({ x: 0, animated: false });
    aftercareSliderRef.current?.scrollTo({ x: 0, animated: false });
  }, []);

  useFocusEffect(
    useCallback(() => {
      return () => {
        resetPresentationSession();
      };
    }, [resetPresentationSession])
  );

  useFocusEffect(
    useCallback(() => {
      let isMounted = true;

      async function loadSavedPreferences() {
        try {
          const savedKoreanHelperVisible = await loadKoreanHelperPreference();
          if (isMounted) {
            setShowKoreanHelper(savedKoreanHelperVisible);
          }
        } catch {
          // 한국어 보조 설정이 없어도 기본값으로 계속합니다.
        }

        if (!selectedMethod) {
          return;
        }

        try {
          if (selectedMethod === 'booklet') {
            const savedLanguage = await loadGospelLanguagePreference();

            if (isMounted) {
              setSelectedLanguage(savedLanguage);
            }

            return;
          }

          const savedLanguage = await AsyncStorage.getItem(activeStorageKey);

          if (isMounted && isPresentationLanguageCode(savedLanguage, selectedMethod)) {
            setSelectedLanguage(savedLanguage);
          }
        } catch {
          // 저장소를 읽지 못해도 기본 언어로 계속 작동해야 합니다.
        }
      }

      loadSavedPreferences();

      return () => {
        isMounted = false;
      };
    }, [activeStorageKey, selectedMethod])
  );

  const moveToSlide = useCallback(
    (nextIndex: number) => {
      const safeIndex = Math.max(0, Math.min(nextIndex, activeSteps.length - 1));
      setCurrentSlideIndex(safeIndex);
      sliderRef.current?.scrollTo({ x: safeIndex * slideWidth, animated: true });
    },
    [activeSteps.length, slideWidth]
  );

  const moveToAftercareSlide = useCallback((nextIndex: number) => {
    setAftercareIndex(Math.max(0, Math.min(nextIndex, aftercarePages.length - 1)));
    aftercareSliderRef.current?.scrollTo({ y: 0, animated: false });
  }, []);

  function handleSlideEnd(event: NativeSyntheticEvent<NativeScrollEvent>) {
    const nextIndex = Math.round(event.nativeEvent.contentOffset.x / slideWidth);
    setCurrentSlideIndex(Math.max(0, Math.min(nextIndex, activeSteps.length - 1)));
  }

  function finishAftercare() {
    const encounterId = savedEncounterId;
    if (encounterId) {
      router.push({ pathname: '/map', params: { encounter: encounterId } });
      return;
    }
    router.push('/map');
  }

  function handleNextPress() {
    if (isLastStep) {
      // 기록 입력 폼이 펼쳐진 상단 ScrollView로 이동 (웹에서 한 프레임 뒤 높이가 잡힘)
      requestAnimationFrame(() => {
        pageScrollRef.current?.scrollTo({ y: 0, animated: true });
        setTimeout(() => {
          pageScrollRef.current?.scrollToEnd({ animated: true });
        }, 50);
      });
      if (Platform.OS === 'web' && typeof window !== 'undefined') {
        // 저장 버튼과 혼동되지 않게 안내 (웹에서 스크롤만 되면 “안 눌린다”고 느끼기 쉬움)
        window.setTimeout(() => {
          // no-op toast 대신 짧은 안내 — 반복 저장 방해하지 않게 console만
          console.info('[present-gospel] 아래에서 반응을 선택한 뒤 "기록 저장"을 눌러주세요.');
        }, 0);
      }
      return;
    }

    moveToSlide(currentSlideIndex + 1);
  }

  function handleSelectAny3() {
    // 선택한 전도 방식은 기록 저장 단계에서 나중에 함께 사용할 수 있도록 화면 상태에 보관합니다.
    setCurrentSlideIndex(0);
    setLanguageQuery('');
    setSelectedLanguage(DEFAULT_ANY3_LANGUAGE);
    setSelectedMethod('any3');
  }

  function handleSelectC2C() {
    // C2C도 Any3와 같은 구조로 JSON 콘텐츠와 SVG 다이어그램을 사용합니다.
    setCurrentSlideIndex(0);
    setLanguageQuery('');
    setSelectedLanguage(DEFAULT_C2C_LANGUAGE);
    setSelectedMethod('c2c');
  }

  function handleSelectBooklet() {
    // 원래 그림 전도지 방식입니다. 기존 gospelContent.json과 page 이미지를 그대로 사용합니다.
    setCurrentSlideIndex(0);
    setLanguageQuery('');
    setSelectedLanguage(DEFAULT_GOSPEL_LANGUAGE);
    setSelectedMethod('booklet');
  }

  async function handleSelectLanguage(languageCode: PresentationLanguageCode) {
    setSelectedLanguage(languageCode);

    try {
      if (selectedMethod === 'booklet' || phase === 'aftercare') {
        if (isGospelLanguageCode(languageCode)) {
          await saveGospelLanguagePreference(languageCode);
        }
        return;
      }

      await AsyncStorage.setItem(activeStorageKey, languageCode);
    } catch {
      Alert.alert('언어 저장 오류', '선택한 언어를 휴대폰에 저장하지 못했습니다. 다시 선택해주세요.');
    }
  }

  function insertFollowUpNoteTemplate() {
    setNotes((currentNotes) =>
      currentNotes.trim() ? `${currentNotes.trim()}\n\n${followUpNoteTemplate}` : followUpNoteTemplate
    );
  }

  async function handleSaveEncounter() {
    if (!isLastStep) {
      showSaveAlert(
        '마지막 단계까지 진행해주세요',
        `${activeMethodLabel} 마지막 축하 화면까지 본 뒤 기록을 저장할 수 있습니다.`
      );
      return;
    }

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

      let usedApproxMapCountryCenter = false;
      let rawLatitude: number | null = null;
      let rawLongitude: number | null = null;

      if (locationPrecision !== 'hidden') {
        // 1) 미리 받아 둔 좌표 2) 저장 직전 재측정 3) 지도 나라 기본 좌표
        if (prefetchedCoords) {
          rawLatitude = prefetchedCoords.latitude;
          rawLongitude = prefetchedCoords.longitude;
        }
        const fresh = await getDeviceCoordinates();
        if (fresh) {
          rawLatitude = fresh.latitude;
          rawLongitude = fresh.longitude;
          setPrefetchedCoords({ latitude: fresh.latitude, longitude: fresh.longitude });
        }
        if (rawLatitude == null || rawLongitude == null) {
          const fallback = getCountryDefaultRegion(mapCountry);
          rawLatitude = fallback.latitude;
          rawLongitude = fallback.longitude;
          usedApproxMapCountryCenter = true;
          console.warn(
            '[present-gospel] using map-country default coordinates',
            mapCountry,
            rawLatitude,
            rawLongitude
          );
        }
      }

      const precisionForSave = usedApproxMapCountryCenter
        ? 'area_only'
        : locationPrecision;
      const { latitude, longitude } = blurCoordinates(
        rawLatitude,
        rawLongitude,
        precisionForSave
      );

      console.log('[present-gospel] saving coordinates', {
        latitude,
        longitude,
        usedApproxMapCountryCenter,
        precisionForSave,
      });

      // GPS → 나라별 행정지역(짱왓/구/도시) 필드 (기존 reverse geocode)
      const regionFields = await buildEncounterRegionPayload(
        usedApproxMapCountryCenter ? null : rawLatitude,
        usedApproxMapCountryCenter ? null : rawLongitude
      );
      // 지도 나라 필터용 — GPS가 없어도 현재 선택한 나라를 남깁니다.
      if (!regionFields.country_code) {
        regionFields.country_code = mapCountry;
      }
      // GPS → 태국 amphoe/province (오프라인 GeoJSON). 데이터 밖이면 null.
      const adminArea =
        !usedApproxMapCountryCenter && rawLatitude != null && rawLongitude != null
          ? resolveAdminArea(rawLatitude, rawLongitude)
          : null;
      const aliasValue = alias.trim() || null;

      const basePayload = {
        user_id: user.id,
        method: selectedMethod ?? 'booklet',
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
        language_name: getPresentationLanguageName(selectedLanguage, selectedMethod),
        gospel_step_reached: getEncounterStepReachedForSave(selectedMethod, currentStepReached),
        notes: notes.trim() || null,
        encountered_at: new Date().toISOString(),
        alias: aliasValue,
        location_precision: precisionForSave,
      };

      const insertResult = await insertEncounterReturningId(basePayload);

      const { data: savedEncounter, error } = insertResult;

      if (error) {
        console.error('[present-gospel] encounter insert failed', error);
        throw error;
      }

      console.log('[present-gospel] encounter saved', savedEncounter?.id ?? '(no id)', {
        latitude,
        longitude,
      });

      let savedMessage = '복음 전도 기록이 저장되었습니다.';
      if (selectedResponse === 'accepted') {
        savedMessage = t('gospel.aftercare_saved_body');
      } else if (usedApproxMapCountryCenter) {
        savedMessage =
          '기록은 저장되었습니다. 기기 GPS를 쓰지 못해 선택한 지도 나라의 대략 위치에 핀을 표시합니다. 상세 화면에서 "현재 GPS로 위치 등록"을 누르면 정확한 좌표로 바꿀 수 있습니다.';
      } else if (latitude == null || longitude == null) {
        savedMessage =
          '기록은 저장되었습니다. GPS가 없어 지도에는 핀이 나타나지 않습니다. 상세 화면에서 위치를 등록해 주세요.';
      }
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

      showSaveAlert(
        selectedResponse === 'accepted' ? t('gospel.aftercare_saved_notice') : '기록되었습니다',
        savedMessage,
        [
        {
          text: '확인',
          onPress: () => {
            setNotes('');
            setAlias('');
            setLocationPrecision(DEFAULT_LOCATION_PRECISION);
            setLocationName('');
            setPhotoUri(null);
            setPrefetchedCoords(null);
            if (selectedResponse === 'accepted' && aftercarePages.length > 0) {
              setSavedEncounterId(savedEncounter?.id ? String(savedEncounter.id) : null);
              setAftercareIndex(0);
              setPresentationStageHeight(0);
              setPhase('aftercare');
              requestAnimationFrame(() => {
                aftercareSliderRef.current?.scrollTo({ x: 0, animated: false });
              });
              return;
            }

            setSelectedResponse('interested');
            moveToSlide(0);
            if (savedEncounter?.id) {
              router.push({ pathname: '/map', params: { encounter: String(savedEncounter.id) } });
            } else {
              router.push('/map');
            }
          },
        },
      ]);
    } catch (error) {
      console.error('[present-gospel] save failed', error);
      const message = formatSaveErrorMessage(error, '기록 저장에 실패했습니다.');
      showSaveAlert('저장 오류', message);
    } finally {
      setIsSaving(false);
    }
  }

  if (!selectedMethod) {
    return (
      <MethodSelectionScreen
        onSelectAny3={handleSelectAny3}
        onSelectC2C={handleSelectC2C}
        onSelectBooklet={handleSelectBooklet}
      />
    );
  }

  if (isAftercare && aftercarePage) {
    const aftercareTitle = getLocalizedGospelText(aftercarePage.title, aftercareLanguage);
    const aftercareBody = getLocalizedGospelText(aftercarePage.body, aftercareLanguage);
    const aftercareFallback =
      isGospelTextFallbackToEnglish(aftercarePage.body, aftercareLanguage) ||
      isGospelTextFallbackToEnglish(aftercarePage.title, aftercareLanguage);
    const showAftercareKoreanHelper = aftercareLanguage !== 'ko' && showKoreanHelper;
    const aftercareImageHeight = Math.min(Math.max(gospelImageHeight, 220), 360);

    return (
      <SafeAreaView style={styles.safeArea} edges={['top', 'left', 'right']}>
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          style={styles.keyboardArea}
        >
          <View style={styles.aftercareRoot}>
            <View style={styles.compactHeader}>
              <View style={styles.compactHeaderLeft}>
                <Text style={styles.compactMethodText}>{t('gospel.aftercare_title')}</Text>
                <Text style={styles.compactStepText}>
                  {getAftercareStepTitle(aftercarePage, t)} · {aftercareIndex + 1}/
                  {aftercarePages.length}
                </Text>
              </View>
              <Pressable onPress={finishAftercare} style={styles.methodResetButtonCompact}>
                <Text style={styles.methodResetButtonText}>{t('gospel.aftercare_skip')}</Text>
              </Pressable>
            </View>

            <View style={styles.aftercareNotice}>
              <Text style={styles.aftercareNoticeTitle}>{t('gospel.aftercare_saved_notice')}</Text>
              <Text style={styles.aftercareNoticeBody}>{t('gospel.aftercare_saved_body')}</Text>
            </View>

            <View style={styles.languageBoxCompact}>
              <Text style={styles.sectionLabelCompact}>{t('gospel.presentation_language')}</Text>
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.languageChipRow}
              >
                {gospelLanguages.map((language) => {
                  const isSelected = aftercareLanguage === language.code;
                  return (
                    <Pressable
                      key={language.code}
                      onPress={() => handleSelectLanguage(language.code)}
                      style={[
                        styles.languageChipCompact,
                        isSelected ? styles.languageChipCompactSelected : null,
                      ]}
                    >
                      <Text style={styles.languageChipFlag}>{language.flag}</Text>
                      <Text
                        style={[
                          styles.languageChipLabel,
                          isSelected ? styles.languageChipLabelSelected : null,
                        ]}
                      >
                        {language.nativeName}
                      </Text>
                    </Pressable>
                  );
                })}
              </ScrollView>
            </View>

            <GospelListenButton
              key={aftercareAudioClipId ?? 'no-aftercare-audio'}
              clipId={aftercareAudioClipId}
              label={`${t('gospel.listen_prefix')} ${aftercareLanguageMeta.nativeName}`}
            />

            <ScrollView
              ref={aftercareSliderRef}
              style={styles.aftercarePageScroll}
              contentContainerStyle={styles.aftercarePageContent}
              keyboardShouldPersistTaps="handled"
              showsVerticalScrollIndicator
            >
              <View style={styles.aftercareCard}>
                <View style={[styles.visual, { height: aftercareImageHeight }]}>
                  <ExpandableImage
                    source={gospelPageImages[aftercarePage.page]}
                    height={aftercareImageHeight}
                    enlargeLabel={t('common.tap_to_enlarge')}
                    closeLabel={t('common.close')}
                  />
                </View>
                <View style={styles.aftercareScript}>
                  <Text style={styles.stepLabel}>{getAftercareStepTitle(aftercarePage, t)}</Text>
                  {aftercareFallback ? (
                    <Text style={styles.fallbackNotice}>{t('gospel.fallback_english')}</Text>
                  ) : null}
                  <Text style={styles.stepTitle}>{aftercareTitle}</Text>
                  <Text style={styles.stepContent}>{aftercareBody}</Text>
                  {showAftercareKoreanHelper ? (
                    <View style={styles.aftercareKoreanHelper}>
                      <Text style={styles.aftercareKoreanHelperLabel}>
                        {t('gospel.korean_helper_label')}
                      </Text>
                      <Text style={styles.aftercareKoreanHelperTitle}>
                        {getLocalizedGospelText(aftercarePage.title, 'ko')}
                      </Text>
                      <Text style={styles.aftercareKoreanHelperBody}>
                        {getLocalizedGospelText(aftercarePage.body, 'ko')}
                      </Text>
                    </View>
                  ) : null}
                </View>
              </View>
            </ScrollView>

            <View style={styles.dotsCompact}>
              {aftercarePages.map((page, index) => (
                <Pressable
                  key={`aftercare-dot-${page.page}`}
                  onPress={() => moveToAftercareSlide(index)}
                  style={[styles.dot, index === aftercareIndex ? styles.dotSelected : null]}
                />
              ))}
            </View>

            <View style={[styles.navRow, styles.navFooter, styles.navRowCompact]}>
              <Pressable
                disabled={aftercareIndex === 0}
                onPress={() => moveToAftercareSlide(aftercareIndex - 1)}
                style={[
                  styles.navButton,
                  styles.navButtonCompact,
                  aftercareIndex === 0 ? styles.disabledButton : null,
                ]}
              >
                <Text style={[styles.navButtonText, styles.navButtonTextCompact]}>
                  {t('common.prev')}
                </Text>
              </Pressable>

              <Pressable
                onPress={() => {
                  if (isLastAftercare) {
                    finishAftercare();
                    return;
                  }
                  moveToAftercareSlide(aftercareIndex + 1);
                }}
                style={[
                  styles.navButton,
                  styles.navButtonCompact,
                  styles.navButtonPrimary,
                  isLastAftercare ? styles.finishButton : null,
                ]}
              >
                <Text style={[styles.navButtonPrimaryText, styles.navButtonTextCompact]}>
                  {isLastAftercare ? t('gospel.aftercare_finish') : t('common.next')}
                </Text>
              </Pressable>
            </View>
          </View>
        </KeyboardAvoidingView>
      </SafeAreaView>
    );
  }

  // 제시 중에는 언어/헤더를 얇게 두고 그림 영역을 최대화합니다.
  const presentationChrome = (
    <>
      <View style={styles.compactHeader}>
        <View style={styles.compactHeaderLeft}>
          <Text style={styles.compactMethodText}>{activeMethodLabel}</Text>
          <Text style={styles.compactStepText}>
            {getPresentationStepTitle(currentStep, selectedMethod, currentSlideIndex, t)} ·{' '}
            {currentSlideIndex + 1}/{activeSteps.length}
          </Text>
        </View>
        <Pressable onPress={resetPresentationSession} style={styles.methodResetButtonCompact}>
          <Text style={styles.methodResetButtonText}>{t('gospel.reset_method')}</Text>
        </Pressable>
      </View>

      <View style={styles.languageBoxCompact}>
        <Text style={styles.sectionLabelCompact}>{t('gospel.presentation_language')}</Text>
        {activeLanguages.length > 6 ? (
          <TextInput
            value={languageQuery}
            onChangeText={setLanguageQuery}
            placeholder={`${t('gospel.search_language')}...`}
            placeholderTextColor="#8a90a0"
            autoCapitalize="none"
            style={styles.languageSearchInputCompact}
          />
        ) : null}
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.languageChipRow}
        >
          {filteredLanguages.map((language) => {
            const isSelected = selectedLanguage === language.code;
            return (
              <Pressable
                key={language.code}
                onPress={() => handleSelectLanguage(language.code)}
                style={[
                  styles.languageChipCompact,
                  isSelected ? styles.languageChipCompactSelected : null,
                ]}
              >
                <Text style={styles.languageChipFlag}>{language.flag}</Text>
                <Text
                  style={[
                    styles.languageChipLabel,
                    isSelected ? styles.languageChipLabelSelected : null,
                  ]}
                >
                  {language.nativeName}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>
        {filteredLanguages.length === 0 ? (
          <Text style={styles.languageEmptyText}>{t('gospel.search_empty')}</Text>
        ) : null}
      </View>

      <GospelListenButton
        key={currentAudioClipId ?? 'no-audio'}
        clipId={currentAudioClipId}
        label={`${t('gospel.listen_prefix')} ${selectedLanguageMeta.nativeName}`}
      />
    </>
  );

  const presentationNav = (
    <View style={[styles.navRow, styles.navFooter, styles.navRowCompact]}>
      <Pressable
        disabled={currentSlideIndex === 0}
        onPress={() => moveToSlide(currentSlideIndex - 1)}
        style={[
          styles.navButton,
          styles.navButtonCompact,
          currentSlideIndex === 0 ? styles.disabledButton : null,
        ]}
      >
        <Text style={[styles.navButtonText, styles.navButtonTextCompact]}>{t('common.prev')}</Text>
      </Pressable>

      <Pressable
        onPress={handleNextPress}
        style={[
          styles.navButton,
          styles.navButtonCompact,
          styles.navButtonPrimary,
          isLastStep ? styles.finishButton : null,
        ]}
      >
        <Text style={[styles.navButtonPrimaryText, styles.navButtonTextCompact]}>
          {isLastStep ? t('gospel.enter_record') : t('common.next')}
        </Text>
      </Pressable>
    </View>
  );

  const saveSection = isLastStep ? (
    <>
      <View style={styles.readyNotice}>
        <Text style={styles.readyNoticeTitle}>{t('gospel.ready_title')}</Text>
        <Text style={styles.readyNoticeText}>{t('gospel.ready_body')}</Text>
      </View>

      <View style={styles.savePanel}>
        <Text style={styles.saveTitle}>{t('gospel.save_title')}</Text>
        <Text style={styles.saveSub}>{t('gospel.save_sub')}</Text>

        <View style={styles.gpsBox}>
          <View style={styles.gpsIcon}>
            <Text style={styles.gpsIconText}>GPS</Text>
          </View>
          <View style={styles.gpsTextBox}>
            <Text style={styles.gpsTitle}>{t('gospel.use_current_location')}</Text>
            <Text style={styles.gpsDescription}>{t('gospel.location_help')}</Text>
          </View>
        </View>

        <LocationPrecisionChips value={locationPrecision} onChange={setLocationPrecision} />
        <Text style={styles.helpText}>{t('gospel.location_help')}</Text>

        <Text style={styles.fieldLabel}>{t('privacy.alias_label')}</Text>
        <TextInput
          value={alias}
          onChangeText={setAlias}
          placeholder={t('privacy.alias_placeholder')}
          placeholderTextColor="#8a90a0"
          style={styles.locationInput}
        />
        <Text style={styles.helpText}>{t('privacy.alias_hint')}</Text>

        <Text style={styles.fieldLabel}>{t('gospel.location_name')}</Text>
        <TextInput
          value={locationName}
          onChangeText={setLocationName}
          placeholder={t('gospel.location_placeholder')}
          placeholderTextColor="#8a90a0"
          style={styles.locationInput}
        />
        <Text style={styles.helpText}>{t('gospel.location_help')}</Text>

        <Text style={styles.fieldLabel}>{t('gospel.response_section')}</Text>
        <View style={styles.responseGrid}>
          {responseOptions.map((option) => {
            const isSelected = selectedResponse === option.value;

            return (
              <Pressable
                key={option.value}
                onPress={() => setSelectedResponse(option.value)}
                style={[
                  styles.responseButton,
                  isSelected ? { backgroundColor: option.color, borderColor: option.color } : null,
                ]}
              >
                <View
                  style={[
                    styles.responseDot,
                    { backgroundColor: isSelected ? colors.white : option.color },
                  ]}
                />
                <View style={styles.responseTextBox}>
                  <Text style={[styles.responseButtonText, isSelected ? styles.responseButtonTextSelected : null]}>
                    {option.label}
                  </Text>
                  <Text style={[styles.responseGuideText, isSelected ? styles.responseGuideTextSelected : null]}>
                    {option.guide}
                  </Text>
                </View>
              </Pressable>
            );
          })}
        </View>

        <Text style={styles.fieldLabel}>{t('gospel.notes')}</Text>
        <TextInput
          value={notes}
          onChangeText={setNotes}
          multiline
          placeholder={t('gospel.notes_placeholder')}
          placeholderTextColor="#8a90a0"
          style={styles.notesInput}
        />
        <Pressable onPress={insertFollowUpNoteTemplate} style={styles.templateButton}>
          <Text style={styles.templateButtonText}>{t('gospel.followup_template')}</Text>
        </Pressable>

        <View style={styles.photoFieldBox}>
          <EncounterPhotoField uri={photoUri} onChangeUri={setPhotoUri} disabled={isSaving} />
        </View>

        <Pressable
          disabled={isSaving}
          onPress={handleSaveEncounter}
          style={[styles.saveButton, isSaving ? styles.disabledButton : null]}
        >
          {isSaving ? (
            <ActivityIndicator color={colors.white} />
          ) : (
            <Text style={styles.saveButtonText}>
              {selectedResponse === 'accepted'
                ? t('gospel.save_and_aftercare')
                : `${selectedLanguageMeta.nativeName} ${t('gospel.save_with_language')}`}
            </Text>
          )}
        </Pressable>
      </View>
    </>
  ) : null;

  // Any3/C2C/Booklet: [상단 크롬] → [그림 flex1 + 제시어] → [하단 고정 이전/다음]
  // ScreenShell은 내부 ScrollView를 강제해 flex 제시 레이아웃과 충돌하므로 쓰지 않습니다.
  // SafeArea는 여기 한 번만 (하단은 탭바와 겹치지 않게 edges에서 제외).
  return (
    <SafeAreaView style={styles.safeArea} edges={['top', 'left', 'right']}>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={styles.keyboardArea}
      >
        <View style={styles.presentationRoot}>
          <ScrollView
            ref={pageScrollRef}
            style={
              isLastStep
                ? styles.presentationChromeScrollExpanded
                : styles.presentationChromeScroll
            }
            contentContainerStyle={styles.presentationChromeContent}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
          >
            {presentationChrome}
            {saveSection}
          </ScrollView>

          {/* 기록 입력 단계에서는 스테이지를 접어 저장 폼 공간을 확보 */}
          <View
            style={[
              styles.presentationStage,
              isLastStep ? styles.presentationStageCollapsed : null,
            ]}
          >
            <View
              style={styles.cardShellFlex}
              onLayout={(event) => {
                const nextHeight = Math.round(event.nativeEvent.layout.height);
                if (nextHeight > 0 && nextHeight !== presentationStageHeight) {
                  setPresentationStageHeight(nextHeight);
                }
              }}
            >
              <ScrollView
                ref={sliderRef}
                horizontal
                pagingEnabled
                style={styles.presentationPager}
                contentContainerStyle={[
                  styles.presentationPagerContent,
                  presentationStageHeight > 0 ? { height: presentationStageHeight } : null,
                ]}
                showsHorizontalScrollIndicator={false}
                onMomentumScrollEnd={handleSlideEnd}
                scrollEventThrottle={16}
              >
                {selectedMethod === 'booklet'
                  ? slidePages.map((page, index) => (
                      <BookletSlide
                        key={`booklet-slide-${index}-${page.page}`}
                        page={page}
                        selectedLanguage={selectedLanguage as GospelLanguageCode}
                        slideWidth={slideWidth}
                        imageHeight={gospelImageHeight}
                        fillAvailableHeight
                        diagramFixedHeight={presentationDiagramHeight}
                        slideHeight={
                          presentationStageHeight > 0 ? presentationStageHeight : undefined
                        }
                      />
                    ))
                  : (activeSteps as (Any3Step | C2CStep)[]).map((step, index) => (
                      <GospelMethodSlide
                        key={`${selectedMethod}-slide-${index}-${step.step ?? 'unknown'}`}
                        method={selectedMethod}
                        step={step}
                        selectedLanguage={selectedLanguage}
                        slideWidth={slideWidth}
                        fillAvailableHeight
                        diagramFixedHeight={presentationDiagramHeight}
                        slideHeight={
                          presentationStageHeight > 0 ? presentationStageHeight : undefined
                        }
                      />
                    ))}
              </ScrollView>
            </View>

            <View style={styles.dotsCompact}>
              {Array.from({ length: activeSteps.length }, (_, index) => (
                <View
                  key={`${selectedMethod}-dot-${index}`}
                  style={[styles.dot, index === currentSlideIndex ? styles.dotSelected : null]}
                />
              ))}
            </View>
          </View>

          {presentationNav}
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

function MethodSelectionScreen({
  onSelectAny3,
  onSelectC2C,
  onSelectBooklet,
}: {
  onSelectAny3: () => void;
  onSelectC2C: () => void;
  onSelectBooklet: () => void;
}) {
  const { t } = useLanguage();

  // 상단 제목은 ScreenShell header로 고정(스크롤되지 않음)
  const methodHeader = (
    <View style={styles.methodHeader}>
      <Text style={styles.eyebrow}>CAPTURE</Text>
      <Text style={styles.title}>{t('gospel.title')}</Text>
      <Text style={styles.description}>{t('gospel.select_method')}</Text>
      <Pressable
        onPress={() => router.push('/encounters')}
        style={styles.viewRecordsLink}
        accessibilityRole="link"
      >
        <Text style={styles.viewRecordsLinkText}>{t('gospel.view_my_records')} →</Text>
      </Pressable>
    </View>
  );

  return (
    <ScreenShell header={methodHeader} contentPadding={22}>
      <View style={styles.methodList}>
        <Pressable onPress={onSelectAny3} style={[styles.methodCard, styles.methodCardActive]}>
          <View style={styles.methodCardTopRow}>
            <Text style={styles.methodCardLabel}>{t('gospel.recommended')}</Text>
            <Text style={styles.methodCardTarget}>{t('gospel.audience_muslim')}</Text>
          </View>
          <Text style={styles.methodCardTitle}>{t('gospel.any3')}</Text>
          <Text style={styles.methodCardDescription}>{t('gospel.any3_desc')}</Text>
          <Text style={styles.methodCardAction}>{t('gospel.any3')}</Text>
        </Pressable>

        <Pressable onPress={onSelectC2C} style={[styles.methodCard, styles.methodCardActive]}>
          <View style={styles.methodCardTopRow}>
            <Text style={styles.methodCardLabel}>{t('gospel.available')}</Text>
            <Text style={styles.methodCardTarget}>{t('gospel.audience_buddhist')}</Text>
          </View>
          <Text style={styles.methodCardTitle}>{t('gospel.c2c')}</Text>
          <Text style={styles.methodCardDescription}>{t('gospel.c2c_desc')}</Text>
          <Text style={styles.methodCardAction}>{t('gospel.c2c')}</Text>
        </Pressable>

        <Pressable onPress={onSelectBooklet} style={[styles.methodCard, styles.methodCardActive]}>
          <View style={styles.methodCardTopRow}>
            <Text style={styles.methodCardLabel}>{t('gospel.original')}</Text>
            <Text style={styles.methodCardTarget}>{t('gospel.gospel_booklet')}</Text>
          </View>
          <Text style={styles.methodCardTitle}>{t('gospel.gospel_booklet')}</Text>
          <Text style={styles.methodCardDescription}>{t('gospel.booklet_desc')}</Text>
          <Text style={styles.methodCardAction}>{t('gospel.gospel_booklet')}</Text>
        </Pressable>
      </View>
    </ScreenShell>
  );
}

function StartCard({
  page,
  selectedLanguage,
  compact = false,
}: {
  page?: GospelPage;
  selectedLanguage: GospelLanguageCode;
  compact?: boolean;
}) {
  const { t } = useLanguage();
  if (!page) {
    return null;
  }

  const titleText = getLocalizedGospelText(page.title, selectedLanguage);
  const bodyText = getLocalizedGospelText(page.body, selectedLanguage);
  const isUsingFallback =
    isGospelTextFallbackToEnglish(page.body, selectedLanguage) ||
    isGospelTextFallbackToEnglish(page.title, selectedLanguage);

  return (
    <View style={[styles.startCard, compact ? styles.startCardCompact : null]}>
      <View style={styles.startTextBox}>
        <Text style={styles.startLabel}>
          {page.section === 'cover' ? t('gospel.cover') : t('gospel.intro')}
        </Text>
        {isUsingFallback ? (
          <Text style={styles.startFallbackNotice}>{t('gospel.fallback_english')}</Text>
        ) : null}
        <Text style={styles.startTitle}>{titleText}</Text>
        <Text style={styles.startBody} numberOfLines={compact ? 3 : 4}>
          {bodyText}
        </Text>
      </View>
    </View>
  );
}

function BookletSlide({
  page,
  selectedLanguage,
  slideWidth,
  imageHeight,
  fillAvailableHeight = false,
  diagramFixedHeight,
  slideHeight,
}: {
  page: GospelPage;
  selectedLanguage: GospelLanguageCode;
  slideWidth: number;
  imageHeight: number;
  /** 슬라이드가 스테이지 높이를 채움. 그림은 고정 높이, 텍스트는 스크롤 */
  fillAvailableHeight?: boolean;
  diagramFixedHeight?: number;
  slideHeight?: number;
}) {
  const { t } = useLanguage();
  const titleText = getLocalizedGospelText(page.title, selectedLanguage);
  const bodyText = getLocalizedGospelText(page.body, selectedLanguage);
  const isUsingFallback =
    isGospelTextFallbackToEnglish(page.body, selectedLanguage) ||
    isGospelTextFallbackToEnglish(page.title, selectedLanguage);
  const fixedImageHeight = diagramFixedHeight ?? imageHeight;
  const sectionLabel = getBookletSectionLabel(page, t);

  const scriptBlock = (
    <View style={styles.scriptBody}>
      <View style={styles.selectedLanguageScriptBox}>
        <Text style={styles.stepLabel}>{sectionLabel}</Text>
        {isUsingFallback ? (
          <Text style={styles.fallbackNotice}>{t('gospel.fallback_english')}</Text>
        ) : null}
        <Text style={styles.stepTitle}>{titleText}</Text>
        <Text style={styles.stepContent}>{bodyText}</Text>
      </View>
    </View>
  );

  return (
    <View
      style={[
        styles.slide,
        styles.slideFillColumn,
        { width: slideWidth },
        fillAvailableHeight && slideHeight ? { height: slideHeight } : null,
        fillAvailableHeight && !slideHeight ? styles.slideFill : null,
      ]}
    >
      {/* 그림: 고정 높이. 탭하면 전체 화면으로 확대 */}
      <View style={[styles.visual, { height: fixedImageHeight }]}>
        <ExpandableImage
          source={gospelPageImages[page.page]}
          height={fixedImageHeight}
          enlargeLabel={t('common.tap_to_enlarge')}
          closeLabel={t('common.close')}
        />
      </View>

      {/* 제시어: 언어에 따라 박스 높이 확장, 넘치면 스크롤 */}
      {fillAvailableHeight ? (
        <ScrollAreaWithMoreHint hint={t('common.scroll_for_more')} contentContainerStyle={styles.scriptScrollContent}>
          {scriptBlock}
        </ScrollAreaWithMoreHint>
      ) : (
        scriptBlock
      )}
    </View>
  );
}

function GospelMethodSlide({
  method,
  step,
  selectedLanguage,
  slideWidth,
  fillAvailableHeight = false,
  diagramFixedHeight,
  slideHeight,
}: {
  method: GospelMethod;
  step: Any3Step | C2CStep;
  selectedLanguage: PresentationLanguageCode;
  slideWidth: number;
  /** 슬라이드가 스테이지 높이를 채움. 그림은 고정 높이, 텍스트는 스크롤 */
  fillAvailableHeight?: boolean;
  diagramFixedHeight?: number;
  /** onLayout으로 측정한 카드 높이(px). 가로 ScrollView에서 % height 대신 사용 */
  slideHeight?: number;
}) {
  const { t } = useLanguage();
  const primaryText = getLocalizedPresentationText(step.primary, selectedLanguage);
  const isUsingFallback = isPresentationTextFallbackToEnglish(step.primary, selectedLanguage);
  const fixedDiagramHeight = diagramFixedHeight ?? Math.round(slideWidth * 0.72);

  const scriptBlocks = (
    <>
      <View style={styles.primaryScriptBox}>
        <Text style={styles.primaryScriptLabel}>{t('gospel.script_label')}</Text>
        {isUsingFallback ? (
          <Text style={styles.fallbackNotice}>{t('gospel.fallback_english')}</Text>
        ) : null}
        <Text style={styles.primaryScriptText}>{primaryText}</Text>
      </View>

      <View style={styles.secondaryScriptBox}>
        <Text style={styles.secondaryScriptLabel}>English helper</Text>
        <Text style={styles.secondaryScriptText}>{step.secondary_en}</Text>
      </View>
    </>
  );

  return (
    <View
      style={[
        styles.slide,
        styles.slideFillColumn,
        { width: slideWidth },
        fillAvailableHeight && slideHeight ? { height: slideHeight } : null,
        fillAvailableHeight && !slideHeight ? styles.slideFill : null,
      ]}
    >
      <View style={styles.any3SlideHeaderCompact}>
        <View>
          <Text style={styles.stepLabel}>
            {step.is_prayer
              ? t('gospel.decision_prayer')
              : `${method === 'c2c' ? 'C2C' : 'ANY3'} STEP ${step.step}`}
          </Text>
          <Text style={styles.any3SectionText}>{step.section.replace(/_/g, ' ')}</Text>
        </View>
        {step.is_prayer ? (
          <View style={styles.prayerBadge}>
            <Text style={styles.prayerBadgeText}>PRAYER</Text>
          </View>
        ) : null}
      </View>

      {/* 다이어그램: 고정 높이 — 언어가 바뀌어도 그림 크기는 일정 */}
      <View style={[styles.diagramSlotFixed, { height: fixedDiagramHeight }]}>
        {method === 'c2c' ? (
          <C2CDiagram diagramState={step.diagram_state} fillContainer />
        ) : (
          <Any3Diagram diagramState={step.diagram_state} fillContainer />
        )}
      </View>

      {/* 제시어: 언어 길이에 따라 박스 확장, 넘치면 스크롤 */}
      {fillAvailableHeight ? (
        <ScrollAreaWithMoreHint hint={t('common.scroll_for_more')} contentContainerStyle={styles.scriptScrollContent}>
          {scriptBlocks}
        </ScrollAreaWithMoreHint>
      ) : (
        <View style={styles.any3SlideBody}>{scriptBlocks}</View>
      )}
    </View>
  );
}

function isPresentationLanguageCode(value: string | null, method: GospelMethod): value is PresentationLanguageCode {
  if (method === 'booklet') {
    return gospelLanguages.some((language) => language.code === value);
  }

  if (method === 'any3') {
    return isAny3LanguageCode(value);
  }

  return c2cLanguages.some((language) => language.code === value);
}

function getPresentationLanguageName(languageCode: PresentationLanguageCode, method: GospelMethod | null) {
  if (method === 'booklet') {
    return getLanguageName(languageCode);
  }

  const languages = method === 'c2c' ? c2cLanguages : any3Languages;
  return languages.find((language) => language.code === languageCode)?.nativeName ?? getLanguageName(languageCode);
}

function getPresentationStepTitle(
  step: PresentationStep | undefined,
  method: GospelMethod,
  currentSlideIndex: number,
  t: (key: string) => string
) {
  if (!step) {
    return `STEP ${currentSlideIndex + 1}`;
  }

  if (method === 'booklet') {
    const page = step as GospelPage;
    return getBookletSectionLabel(page, t);
  }

  const methodStep = step as Any3Step | C2CStep;
  return methodStep.is_prayer
    ? t('gospel.decision_prayer')
    : `STEP ${methodStep.step ?? currentSlideIndex + 1}`;
}

function getAftercareStepTitle(page: GospelPage | undefined, t: (key: string) => string) {
  if (!page) {
    return t('gospel.aftercare_title');
  }

  return getBookletSectionLabel(page, t);
}

function getBookletSectionLabel(page: GospelPage, t: (key: string) => string) {
  if (page.section === 'decision_prayer') {
    return t('gospel.aftercare_prayer');
  }

  if (page.section === 'new_life') {
    return t('gospel.aftercare_assurance');
  }

  if (page.section === 'discipleship') {
    return t('gospel.aftercare_five_things');
  }

  if (page.step != null) {
    return `${t('gospel.picture_of')} ${page.step} / 6`;
  }

  return t('gospel.picture_of');
}

function getEncounterStepReachedForSave(method: GospelMethod | null, stepReached: number) {
  // 기존 encounters 테이블은 그림 전도지 기준 1~6단계 저장을 전제로 만들어졌습니다.
  // Any3/C2C는 화면상 단계가 더 많지만, 기록 테이블에는 "복음 제시 완료" 의미로 6을 저장해 DB 제약과 호환합니다.
  if (method === 'any3' || method === 'c2c') {
    return 6;
  }

  return Math.min(Math.max(stepReached, 1), 6);
}

function getLocalizedPresentationText(
  texts: Partial<Record<PresentationLanguageCode, string>>,
  languageCode: PresentationLanguageCode
) {
  const selectedText = texts[languageCode]?.trim();

  if (selectedText) {
    return selectedText;
  }

  return texts.en?.trim() ?? '';
}

function isPresentationTextFallbackToEnglish(
  texts: Partial<Record<PresentationLanguageCode, string>>,
  languageCode: PresentationLanguageCode
) {
  return languageCode !== 'en' && !texts[languageCode]?.trim() && Boolean(texts.en?.trim());
}

const colors = {
  ink: '#1a1f2e',
  paper: '#f4f1ea',
  gold: '#d4a843',
  green: '#2f9e6e',
  muted: '#8a90a0',
  line: 'rgba(26,31,46,0.08)',
  white: '#ffffff',
};

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: colors.paper },
  keyboardArea: { flex: 1 },
  content: { paddingHorizontal: 22, paddingTop: 18, paddingBottom: 120 },
  /** ScreenShell header용 — 좌우 패딩은 Shell contentPadding과 맞춤 */
  methodHeader: {
    paddingHorizontal: 22,
    paddingTop: 10,
    paddingBottom: 8,
  },
  viewRecordsLink: {
    alignSelf: 'flex-start',
    marginTop: 10,
    paddingVertical: 4,
  },
  viewRecordsLinkText: {
    color: '#d4a843',
    fontSize: 13,
    fontWeight: '800',
  },
  /** 카드 목록 — 좌우 패딩은 ScreenShell이 담당 */
  methodList: {
    gap: 14,
    paddingBottom: 8,
  },
  /** Any3/C2C 제시: 화면 전체를 세로로 나눔 (ScreenShell 미사용) */
  presentationRoot: {
    flex: 1,
    paddingHorizontal: 18,
    paddingTop: 8,
  },
  /** 상단 언어 UI는 얇게 — 그림 영역에 더 많은 공간 할당 */
  presentationChromeScroll: {
    flexGrow: 0,
    flexShrink: 0,
    maxHeight: 132,
  },
  aftercareChromeScroll: {
    flexGrow: 0,
    flexShrink: 0,
    maxHeight: 220,
  },
  aftercareRoot: {
    flex: 1,
    paddingHorizontal: 18,
    paddingTop: 8,
  },
  aftercareNotice: {
    marginBottom: 10,
    borderRadius: 14,
    backgroundColor: '#e8f6ef',
    borderWidth: 1,
    borderColor: 'rgba(47,158,110,0.22)',
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  aftercareNoticeTitle: {
    color: colors.green,
    fontSize: 13,
    fontWeight: '900',
  },
  aftercareNoticeBody: {
    marginTop: 4,
    color: colors.ink,
    fontSize: 13,
    lineHeight: 19,
    fontWeight: '600',
  },
  aftercarePageScroll: {
    flex: 1,
    minHeight: 280,
  },
  aftercarePageContent: {
    paddingBottom: 16,
  },
  aftercareCard: {
    backgroundColor: colors.white,
    borderRadius: 20,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: colors.line,
  },
  aftercareScript: {
    padding: 16,
  },
  aftercareKoreanHelper: {
    marginTop: 14,
    borderTopWidth: 1,
    borderTopColor: colors.line,
    paddingTop: 12,
  },
  aftercareKoreanHelperLabel: {
    color: colors.muted,
    fontSize: 11,
    fontWeight: '900',
  },
  aftercareKoreanHelperTitle: {
    marginTop: 6,
    color: colors.ink,
    fontSize: 15,
    fontWeight: '800',
  },
  aftercareKoreanHelperBody: {
    marginTop: 6,
    color: colors.muted,
    fontSize: 13,
    lineHeight: 20,
  },
  /** 마지막 단계: 저장 폼을 위해 상단 영역이 화면을 채움 */
  presentationChromeScrollExpanded: {
    flex: 1,
    maxHeight: undefined,
  },
  presentationChromeContent: {
    paddingBottom: 4,
  },
  compactHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    marginBottom: 8,
  },
  compactHeaderLeft: {
    flex: 1,
    gap: 2,
  },
  compactMethodText: {
    color: colors.ink,
    fontSize: 16,
    fontWeight: '900',
  },
  compactStepText: {
    color: colors.muted,
    fontSize: 12,
    fontWeight: '700',
  },
  methodResetButtonCompact: {
    borderRadius: 999,
    backgroundColor: colors.white,
    borderWidth: 1,
    borderColor: colors.line,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  languageBoxCompact: {
    marginBottom: 6,
  },
  sectionLabelCompact: {
    color: colors.muted,
    fontSize: 11,
    fontWeight: '900',
    marginBottom: 6,
  },
  languageSearchInputCompact: {
    minHeight: 36,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.white,
    paddingHorizontal: 12,
    color: colors.ink,
    fontSize: 13,
    marginBottom: 6,
  },
  languageChipRow: {
    gap: 6,
    paddingBottom: 2,
  },
  languageChipCompact: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.white,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  languageChipCompactSelected: {
    backgroundColor: colors.ink,
    borderColor: colors.ink,
  },
  languageChipFlag: {
    fontSize: 12,
    fontWeight: '900',
  },
  languageChipLabel: {
    color: colors.ink,
    fontSize: 12,
    fontWeight: '800',
  },
  languageChipLabelSelected: {
    color: colors.white,
  },
  /** 다이어그램+제시어가 남는 세로 공간을 채움 */
  presentationStage: {
    flex: 1,
    minHeight: 320,
  },
  presentationStageCollapsed: {
    flex: 0,
    minHeight: 0,
    height: 0,
    opacity: 0,
    overflow: 'hidden',
  },
  cardShellFlex: {
    flex: 1,
    backgroundColor: colors.white,
    borderRadius: 20,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: colors.line,
  },
  presentationPager: {
    flex: 1,
  },
  presentationPagerContent: {
    flexGrow: 1,
  },
  slideFill: {
    height: '100%',
  },
  slideFillColumn: {
    flexDirection: 'column',
  },
  /** 그림 고정 높이 슬롯 */
  diagramSlotFixed: {
    width: '100%',
    flexGrow: 0,
    flexShrink: 0,
    paddingHorizontal: 10,
    paddingTop: 4,
  },
  any3SlideHeaderCompact: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    paddingHorizontal: 12,
    paddingTop: 8,
    paddingBottom: 4,
  },
  scriptScroll: {
    flex: 1,
    minHeight: 0,
  },
  scriptScrollContent: {
    paddingHorizontal: 12,
    paddingTop: 8,
    paddingBottom: 12,
    gap: 10,
  },
  dotsCompact: {
    flexDirection: 'row',
    justifyContent: 'center',
    gap: 6,
    paddingTop: 4,
    paddingBottom: 2,
  },
  /** 이전/다음 — 화면 하단, 작은 버튼 */
  navFooter: {
    marginTop: 2,
    marginBottom: 6,
    paddingBottom: 4,
  },
  navRowCompact: {
    gap: 8,
  },
  header: { marginBottom: 14 },
  eyebrow: { color: colors.gold, fontSize: 12, fontWeight: '900', letterSpacing: 1.8, marginBottom: 7 },
  title: { color: colors.ink, fontSize: 28, fontWeight: '900', letterSpacing: -0.9 },
  methodHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: 10,
    marginTop: 10,
  },
  methodBadge: {
    alignSelf: 'flex-start',
    borderRadius: 999,
    backgroundColor: '#fff8e6',
    borderWidth: 1,
    borderColor: 'rgba(212,168,67,0.32)',
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  methodBadgeText: { color: colors.ink, fontSize: 12, fontWeight: '900' },
  methodResetButton: {
    borderRadius: 999,
    backgroundColor: colors.white,
    borderWidth: 1,
    borderColor: colors.line,
    paddingHorizontal: 12,
    paddingVertical: 7,
  },
  methodResetButtonText: { color: colors.muted, fontSize: 12, fontWeight: '900' },
  description: { marginTop: 8, color: colors.muted, fontSize: 14, lineHeight: 22 },
  methodCard: {
    borderRadius: 24,
    borderWidth: 1,
    padding: 20,
    marginBottom: 14,
    shadowColor: '#000000',
    shadowOpacity: 0.06,
    shadowRadius: 18,
    shadowOffset: { width: 0, height: 8 },
    elevation: 3,
  },
  methodCardActive: {
    backgroundColor: colors.white,
    borderColor: 'rgba(212,168,67,0.38)',
  },
  methodCardDisabled: {
    backgroundColor: '#f0eee8',
    borderColor: colors.line,
    opacity: 0.72,
  },
  methodCardTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    marginBottom: 12,
  },
  methodCardLabel: {
    color: colors.ink,
    fontSize: 11,
    fontWeight: '900',
    borderRadius: 999,
    backgroundColor: '#fff8e6',
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  methodCardLabelDisabled: {
    color: colors.muted,
    fontSize: 11,
    fontWeight: '900',
    borderRadius: 999,
    backgroundColor: '#fbfaf7',
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  methodCardTarget: { color: colors.gold, fontSize: 12, fontWeight: '900' },
  methodCardTargetDisabled: { color: colors.muted, fontSize: 12, fontWeight: '900' },
  methodCardTitle: { color: colors.ink, fontSize: 30, fontWeight: '900', marginBottom: 10 },
  methodCardTitleDisabled: { color: colors.muted, fontSize: 30, fontWeight: '900', marginBottom: 10 },
  methodCardDescription: { color: '#3c4254', fontSize: 15, lineHeight: 24, marginBottom: 18 },
  methodCardDescriptionDisabled: { color: colors.muted, fontSize: 15, lineHeight: 24, marginBottom: 18 },
  methodCardAction: {
    color: colors.white,
    fontSize: 15,
    fontWeight: '900',
    textAlign: 'center',
    borderRadius: 16,
    backgroundColor: colors.ink,
    overflow: 'hidden',
    paddingVertical: 14,
  },
  methodCardActionDisabled: {
    color: colors.muted,
    fontSize: 15,
    fontWeight: '900',
    textAlign: 'center',
    borderRadius: 16,
    backgroundColor: '#fbfaf7',
    overflow: 'hidden',
    paddingVertical: 14,
  },
  sectionLabel: { color: colors.muted, fontSize: 12, fontWeight: '900', marginBottom: 9 },
  languageBox: { marginBottom: 14 },
  languageSearchInput: {
    minHeight: 48,
    borderRadius: 15,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.white,
    paddingHorizontal: 14,
    color: colors.ink,
    fontSize: 14,
    marginBottom: 10,
  },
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
  languageEmptyText: { color: colors.muted, fontSize: 12, marginTop: 8, lineHeight: 18 },
  startCard: {
    backgroundColor: colors.white,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: colors.line,
    overflow: 'hidden',
    marginBottom: 12,
    flexDirection: 'row',
  },
  startCardCompact: { marginBottom: 16 },
  startTextBox: { flex: 1, padding: 14 },
  startLabel: { color: colors.gold, fontSize: 11, fontWeight: '900', marginBottom: 4 },
  startFallbackNotice: {
    alignSelf: 'flex-start',
    marginBottom: 7,
    borderRadius: 999,
    backgroundColor: '#fff8e6',
    borderWidth: 1,
    borderColor: 'rgba(212,168,67,0.32)',
    paddingHorizontal: 9,
    paddingVertical: 5,
    color: colors.ink,
    fontSize: 10,
    fontWeight: '900',
  },
  startTitle: { color: colors.ink, fontSize: 16, fontWeight: '900', marginBottom: 6 },
  startBody: { color: '#3c4254', fontSize: 13, lineHeight: 19 },
  progressBox: {
    marginBottom: 10,
    padding: 14,
    borderRadius: 18,
    backgroundColor: colors.ink,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  progressLabel: { color: 'rgba(255,255,255,0.68)', fontSize: 11, fontWeight: '900', marginBottom: 4 },
  progressTitle: { color: colors.white, fontSize: 16, fontWeight: '900' },
  progressPill: {
    minWidth: 62,
    minHeight: 34,
    borderRadius: 999,
    backgroundColor: colors.gold,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 12,
  },
  progressPillText: { color: colors.ink, fontSize: 13, fontWeight: '900' },
  cardShell: {
    backgroundColor: colors.white,
    borderRadius: 24,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: colors.line,
    shadowColor: '#000000',
    shadowOpacity: 0.08,
    shadowRadius: 24,
    shadowOffset: { width: 0, height: 10 },
    elevation: 4,
  },
  slide: { backgroundColor: colors.white, flexShrink: 0 },
  any3SlideBody: {
    padding: 16,
    gap: 10,
  },
  any3SlideHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  any3SectionText: {
    marginTop: 4,
    color: colors.muted,
    fontSize: 12,
    fontWeight: '800',
    textTransform: 'uppercase',
  },
  prayerBadge: {
    borderRadius: 999,
    backgroundColor: '#eafaf2',
    borderWidth: 1,
    borderColor: 'rgba(47,158,110,0.22)',
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  prayerBadgeText: { color: colors.green, fontSize: 11, fontWeight: '900' },
  primaryScriptBox: {
    width: '100%',
    borderRadius: 18,
    backgroundColor: colors.white,
    borderWidth: 1,
    borderColor: colors.line,
    padding: 16,
  },
  primaryScriptLabel: { color: colors.gold, fontSize: 12, fontWeight: '900', marginBottom: 8 },
  primaryScriptText: {
    color: colors.ink,
    fontSize: 20,
    lineHeight: 32,
    fontWeight: '800',
    includeFontPadding: true,
  },
  secondaryScriptBox: {
    width: '100%',
    borderRadius: 16,
    backgroundColor: '#fbfaf7',
    borderWidth: 1,
    borderColor: colors.line,
    padding: 14,
  },
  secondaryScriptLabel: { color: colors.muted, fontSize: 11, fontWeight: '900', marginBottom: 7 },
  secondaryScriptText: {
    color: colors.muted,
    fontSize: 13,
    lineHeight: 21,
    fontWeight: '700',
    includeFontPadding: true,
  },
  visual: {
    width: '100%',
    backgroundColor: '#fbfaf7',
    position: 'relative',
    overflow: 'hidden',
  },
  gospelImage: {
    width: '100%',
  },
  gospelImageFill: {
    width: '100%',
    height: '100%',
  },
  scriptBody: {
    padding: 18,
    width: '100%',
  },
  selectedLanguageScriptBox: {
    width: '100%',
    flexShrink: 0,
    borderRadius: 18,
    backgroundColor: colors.white,
    borderWidth: 1,
    borderColor: 'rgba(26,31,46,0.08)',
    padding: 14,
    marginBottom: 14,
  },
  stepLabel: { color: colors.gold, fontSize: 12, fontWeight: '900', letterSpacing: 1.5 },
  fallbackNotice: {
    alignSelf: 'flex-start',
    marginTop: 8,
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
  stepTitle: {
    color: colors.ink,
    fontSize: 22,
    fontWeight: '900',
    marginTop: 5,
    marginBottom: 10,
    lineHeight: 30,
    includeFontPadding: true,
  },
  stepContent: {
    color: '#3c4254',
    fontSize: 17,
    lineHeight: 31,
    includeFontPadding: true,
  },
  dots: { flexDirection: 'row', justifyContent: 'center', gap: 7, paddingVertical: 16 },
  dot: { width: 7, height: 7, borderRadius: 4, backgroundColor: 'rgba(26,31,46,0.18)' },
  dotSelected: { width: 22, backgroundColor: colors.gold },
  navRow: { flexDirection: 'row', gap: 10 },
  navButton: {
    flex: 1,
    minHeight: 52,
    borderRadius: 15,
    backgroundColor: colors.white,
    borderWidth: 1,
    borderColor: colors.line,
    alignItems: 'center',
    justifyContent: 'center',
  },
  navButtonCompact: {
    minHeight: 38,
    borderRadius: 12,
    paddingVertical: 8,
  },
  navButtonPrimary: { backgroundColor: colors.ink, borderColor: colors.ink },
  finishButton: { backgroundColor: colors.green, borderColor: colors.green, opacity: 1 },
  navButtonText: { color: colors.ink, fontSize: 15, fontWeight: '900' },
  navButtonPrimaryText: { color: colors.white, fontSize: 15, fontWeight: '900' },
  navButtonTextCompact: { fontSize: 13 },
  readyNotice: {
    marginTop: 14,
    borderRadius: 18,
    backgroundColor: '#eafaf2',
    borderWidth: 1,
    borderColor: 'rgba(47,158,110,0.18)',
    padding: 15,
  },
  readyNoticeTitle: { color: colors.green, fontSize: 15, fontWeight: '900', marginBottom: 5 },
  readyNoticeText: { color: '#3c4254', fontSize: 13, lineHeight: 20 },
  savePanel: {
    marginTop: 20,
    backgroundColor: colors.white,
    borderRadius: 22,
    padding: 18,
    borderWidth: 1,
    borderColor: colors.line,
    shadowColor: '#000000',
    shadowOpacity: 0.06,
    shadowRadius: 18,
    shadowOffset: { width: 0, height: 8 },
    elevation: 3,
  },
  saveTitle: { color: colors.ink, fontSize: 21, fontWeight: '900' },
  saveSub: { marginTop: 5, marginBottom: 16, color: colors.muted, fontSize: 13, lineHeight: 20 },
  gpsBox: {
    minHeight: 70,
    backgroundColor: '#fbfaf7',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: colors.line,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 14,
    marginBottom: 18,
  },
  gpsIcon: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: '#eafaf2',
    alignItems: 'center',
    justifyContent: 'center',
  },
  gpsIconText: { color: colors.green, fontSize: 11, fontWeight: '900' },
  gpsTextBox: { flex: 1 },
  gpsTitle: { color: colors.ink, fontSize: 14, fontWeight: '900' },
  gpsDescription: { marginTop: 2, color: colors.muted, fontSize: 12 },
  fieldLabel: { color: colors.muted, fontSize: 12, fontWeight: '900', letterSpacing: 0.8, marginBottom: 10 },
  locationInput: {
    minHeight: 50,
    borderRadius: 15,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: '#fbfaf7',
    paddingHorizontal: 14,
    color: colors.ink,
    fontSize: 14,
  },
  helpText: {
    marginTop: 8,
    marginBottom: 16,
    color: colors.muted,
    fontSize: 12,
    lineHeight: 18,
  },
  responseGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginBottom: 18 },
  responseButton: {
    width: '47%',
    minHeight: 72,
    borderRadius: 15,
    borderWidth: 2,
    borderColor: colors.line,
    backgroundColor: colors.white,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-start',
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  responseTextBox: { flex: 1 },
  responseDot: { width: 10, height: 10, borderRadius: 5 },
  responseButtonText: { color: colors.ink, fontSize: 14, fontWeight: '900' },
  responseButtonTextSelected: { color: colors.white },
  responseGuideText: { color: colors.muted, fontSize: 11, fontWeight: '700', marginTop: 3, lineHeight: 15 },
  responseGuideTextSelected: { color: 'rgba(255,255,255,0.76)' },
  notesInput: {
    minHeight: 120,
    borderRadius: 15,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: '#fbfaf7',
    paddingHorizontal: 14,
    paddingVertical: 12,
    color: colors.ink,
    fontSize: 14,
    lineHeight: 20,
    textAlignVertical: 'top',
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
  photoFieldBox: {
    marginTop: 18,
  },
  saveButton: {
    minHeight: 54,
    borderRadius: 15,
    backgroundColor: colors.green,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 16,
  },
  saveButtonText: { color: colors.white, fontSize: 15, fontWeight: '900' },
  disabledButton: { opacity: 0.45 },
});
