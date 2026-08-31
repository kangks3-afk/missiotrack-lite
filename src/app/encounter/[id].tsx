// src/app/encounter/[id].tsx
// 전도 기록 '수정 모드' 화면 (목록 상세 모달의 수정 버튼 / 지도에서 진입).
// 기존 값을 불러와 채운 뒤 저장 시 encounters UPDATE, 삭제는 DELETE 합니다.
// 새 기록 작성은 복음 제시 저장 플로우를 쓰고, 이 화면은 수정 전용입니다.

import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Linking,
  Platform,
  Pressable,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { EncounterPhotoField } from '@/components/EncounterPhotoField';
import { useLanguage } from '@/contexts/LanguageContext';
import { useMapCountry } from '@/contexts/MapCountryContext';
import { getDeviceCoordinates } from '@/lib/device-location';
import {
  getEncounterPhotoDisplayUrl,
  isMissingColumnError,
  saveEncounterPhoto,
} from '@/lib/encounter-photo';
import { confirmDestructiveAction } from '@/lib/confirm-destructive';
import { deleteEncounterRecord } from '@/lib/delete-encounter';
import { resolveAdminArea } from '@/lib/geoLookup';
import { supabase } from '@/lib/supabase';
import { getDisplayName } from '@/utils/privacy';

type ResponseType = 'accepted' | 'interested' | 'declined' | 'revisit';

type EncounterDetail = {
  id: string;
  latitude: number | null;
  longitude: number | null;
  location_name: string | null;
  alias: string | null;
  name: string | null;
  response_type: ResponseType;
  language_code: string;
  language_name: string;
  gospel_step_reached: number;
  notes: string | null;
  encountered_at: string;
  created_at: string;
  photo_url: string | null;
};

const responseOptions: { value: ResponseType; label: string; color: string; description: string }[] = [
  { value: 'accepted', label: '영접', color: '#2f9e6e', description: '예수님을 영접함' },
  { value: 'interested', label: '관심', color: '#e8b53a', description: '더 듣고 싶어함' },
  { value: 'declined', label: '거절', color: '#d84848', description: '지금은 원하지 않음' },
  { value: 'revisit', label: '재방문', color: '#8a6fc4', description: '다시 만나기로 함' },
];

const stepOptions = [1, 2, 3, 4, 5, 6];

const followUpNoteTemplate = [
  '이름:',
  '연락 방법:',
  '기도 제목:',
  '다음 만남 약속:',
  '특이사항:',
].join('\n');

export default function EncounterDetailScreen() {
  const { t } = useLanguage();
  const { mapCountry } = useMapCountry();
  const params = useLocalSearchParams<{ id?: string | string[] }>();
  const encounterId = Array.isArray(params.id) ? params.id[0] : params.id;

  const [encounter, setEncounter] = useState<EncounterDetail | null>(null);
  const [selectedResponse, setSelectedResponse] = useState<ResponseType>('interested');
  const [selectedStep, setSelectedStep] = useState(6);
  const [locationName, setLocationName] = useState('');
  const [alias, setAlias] = useState('');
  const [notes, setNotes] = useState('');
  const [photoUri, setPhotoUri] = useState<string | null>(null);
  const [photoPath, setPhotoPath] = useState<string | null>(null);
  const [photoDirty, setPhotoDirty] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [isSharing, setIsSharing] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [isSavingLocation, setIsSavingLocation] = useState(false);

  const responseMeta = useMemo(
    () => responseOptions.find((option) => option.value === selectedResponse) ?? responseOptions[1],
    [selectedResponse]
  );

  const loadEncounter = useCallback(async () => {
    if (!encounterId) {
      Alert.alert('기록 오류', '불러올 기록 ID가 없습니다.');
      router.back();
      return;
    }

    setIsLoading(true);

    try {
      // RLS 정책 때문에 로그인한 본인의 기록만 조회됩니다.
      const columnSets = [
        'id, latitude, longitude, location_name, alias, name, response_type, language_code, language_name, gospel_step_reached, notes, encountered_at, created_at, photo_url',
        'id, latitude, longitude, location_name, alias, name, response_type, language_code, language_name, gospel_step_reached, notes, encountered_at, created_at',
        'id, latitude, longitude, location_name, alias, response_type, language_code, language_name, gospel_step_reached, notes, encountered_at, created_at, photo_url',
        'id, latitude, longitude, location_name, name, response_type, language_code, language_name, gospel_step_reached, notes, encountered_at, created_at, photo_url',
        'id, latitude, longitude, location_name, response_type, language_code, language_name, gospel_step_reached, notes, encountered_at, created_at, photo_url',
        'id, latitude, longitude, location_name, response_type, language_code, language_name, gospel_step_reached, notes, encountered_at, created_at',
      ];

      let data: Record<string, unknown> | null = null;
      let error: { message?: string } | null = null;

      for (const columns of columnSets) {
        const result = await supabase
          .from('encounters')
          .select(columns)
          .eq('id', encounterId)
          .maybeSingle();
        data = (result.data as Record<string, unknown> | null) ?? null;
        error = result.error;
        if (!error) {
          break;
        }
      }

      if (error) {
        throw error;
      }

      if (!data) {
        Alert.alert('기록 없음', '해당 전도 기록을 찾지 못했습니다.');
        router.back();
        return;
      }

      const nextEncounter: EncounterDetail = {
        id: String(data.id),
        latitude: data.latitude != null ? Number(data.latitude) : null,
        longitude: data.longitude != null ? Number(data.longitude) : null,
        location_name: (data.location_name as string | null) ?? null,
        alias: data.alias != null ? String(data.alias) : null,
        name: data.name != null ? String(data.name) : null,
        response_type: data.response_type as ResponseType,
        language_code: String(data.language_code ?? ''),
        language_name: String(data.language_name ?? ''),
        gospel_step_reached: Number(data.gospel_step_reached ?? 0),
        notes: (data.notes as string | null) ?? null,
        encountered_at: String(data.encountered_at ?? ''),
        created_at: String(data.created_at ?? ''),
        photo_url: typeof data.photo_url === 'string' ? data.photo_url : null,
      };
      setEncounter(nextEncounter);
      setSelectedResponse(nextEncounter.response_type);
      setSelectedStep(nextEncounter.gospel_step_reached);
      setLocationName(nextEncounter.location_name ?? '');
      setAlias(nextEncounter.alias ?? nextEncounter.name ?? '');
      setNotes(nextEncounter.notes ?? '');
      setPhotoPath(nextEncounter.photo_url);
      setPhotoUri(await getEncounterPhotoDisplayUrl(nextEncounter.photo_url));
      setPhotoDirty(false);
    } catch (error) {
      const message = error instanceof Error ? error.message : '기록을 불러오지 못했습니다.';
      Alert.alert('불러오기 오류', message);
    } finally {
      setIsLoading(false);
    }
  }, [encounterId]);

  useFocusEffect(
    useCallback(() => {
      loadEncounter();
    }, [loadEncounter])
  );

  async function handleRegisterGpsLocation() {
    if (!encounterId) {
      return;
    }

    setIsSavingLocation(true);
    try {
      const coords = await getDeviceCoordinates();
      if (!coords) {
        Alert.alert(
          t('encounter.gps_permission_title'),
          t('encounter.gps_permission_body')
        );
        return;
      }

      const adminArea = resolveAdminArea(coords.latitude, coords.longitude);
      const payload: Record<string, unknown> = {
        latitude: coords.latitude,
        longitude: coords.longitude,
        country_code: mapCountry,
        amp_code: adminArea?.amp_code ?? null,
        amp_th: adminArea?.amp_th ?? null,
        amp_en: adminArea?.amp_en ?? null,
        pro_code: adminArea?.pro_code ?? null,
        pro_th: adminArea?.pro_th ?? null,
        pro_en: adminArea?.pro_en ?? null,
        updated_at: new Date().toISOString(),
      };

      let { error } = await supabase.from('encounters').update(payload).eq('id', encounterId);

      // region/amp 컬럼이 없으면 좌표만 저장합니다.
      if (
        error &&
        (isMissingColumnError(error, 'amp_code') ||
          isMissingColumnError(error, 'country_code') ||
          isMissingColumnError(error, 'updated_at'))
      ) {
        const fallback = await supabase
          .from('encounters')
          .update({
            latitude: coords.latitude,
            longitude: coords.longitude,
          })
          .eq('id', encounterId);
        error = fallback.error;
      }

      if (error) {
        throw error;
      }

      setEncounter((current) =>
        current
          ? {
              ...current,
              latitude: coords.latitude,
              longitude: coords.longitude,
            }
          : current
      );

      Alert.alert(t('encounter.gps_saved_title'), t('encounter.gps_saved_body'));
    } catch (error) {
      const message =
        error instanceof Error ? error.message : t('encounter.gps_error_fallback');
      Alert.alert(t('encounter.gps_error_title'), message);
    } finally {
      setIsSavingLocation(false);
    }
  }

  async function handleSave() {
    if (!encounterId) {
      return;
    }

    setIsSaving(true);

    try {
      // 수정 가능한 현장 정보만 업데이트합니다. 위치와 언어는 당시 기록 보존을 위해 그대로 둡니다.
      const aliasValue = alias.trim() || null;
      const { error } = await supabase
        .from('encounters')
        .update({
          response_type: selectedResponse,
          gospel_step_reached: selectedStep,
          location_name: locationName.trim() || null,
          alias: aliasValue,
          notes: notes.trim() || null,
        })
        .eq('id', encounterId);

      if (error && isMissingColumnError(error, 'alias')) {
        const fallback = await supabase
          .from('encounters')
          .update({
            response_type: selectedResponse,
            gospel_step_reached: selectedStep,
            location_name: locationName.trim() || null,
            name: aliasValue,
            notes: notes.trim() || null,
          })
          .eq('id', encounterId);
        if (fallback.error) {
          throw fallback.error;
        }
      } else if (error) {
        throw error;
      }

      let nextPhotoPath = photoPath;
      if (photoDirty) {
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

        const photoResult = await saveEncounterPhoto({
          userId: user.id,
          encounterId,
          localUri: photoUri,
          previousPath: photoPath,
        });
        nextPhotoPath = photoResult.photoPath;
        setPhotoPath(photoResult.photoPath);
        setPhotoUri(await getEncounterPhotoDisplayUrl(photoResult.photoPath ?? photoUri));
        setPhotoDirty(false);

        if (photoResult.warning === 'photo_column_missing') {
          Alert.alert('저장 완료', t('gospel.photo_column_missing'));
          return;
        }
        if (photoResult.warning) {
          Alert.alert('저장 완료', t('gospel.photo_upload_failed'));
          return;
        }
      }

      setEncounter((currentEncounter) =>
        currentEncounter
          ? {
              ...currentEncounter,
              response_type: selectedResponse,
              gospel_step_reached: selectedStep,
              location_name: locationName.trim() || null,
              alias: alias.trim() || null,
              notes: notes.trim() || null,
              photo_url: nextPhotoPath,
            }
          : currentEncounter
      );

      Alert.alert('저장 완료', '전도 기록이 수정되었습니다. 이 화면에서 계속 확인할 수 있습니다.');
    } catch (error) {
      const message = error instanceof Error ? error.message : '기록 수정에 실패했습니다.';
      Alert.alert('저장 오류', message);
    } finally {
      setIsSaving(false);
    }
  }

  function confirmDelete() {
    confirmDestructiveAction({
      title: t('encounter.delete_confirm_title'),
      message: t('encounter.delete_confirm_body'),
      confirmLabel: t('encounter.delete'),
      cancelLabel: t('common.cancel'),
      onConfirm: handleDelete,
    });
  }

  async function handleDelete() {
    if (!encounterId) {
      return;
    }

    setIsDeleting(true);

    try {
      await deleteEncounterRecord(encounterId);

      Alert.alert('삭제 완료', '전도 기록이 삭제되었습니다.', [
        {
          text: '확인',
          onPress: () => router.replace('/encounters'),
        },
      ]);
    } catch (error) {
      const message = error instanceof Error ? error.message : t('encounter.delete_error');
      Alert.alert(t('encounter.delete'), message);
    } finally {
      setIsDeleting(false);
    }
  }

  async function openInMapApp() {
    if (!encounter) {
      return;
    }

    if (encounter.latitude === null || encounter.longitude === null) {
      Alert.alert('GPS 위치 없음', '이 기록에는 지도 앱으로 열 수 있는 GPS 좌표가 없습니다.');
      return;
    }

    const label = encodeURIComponent(encounter.location_name || `${encounter.language_name} 전도 기록`);
    const latitude = encounter.latitude;
    const longitude = encounter.longitude;
    const mapUrl =
      Platform.OS === 'ios'
        ? `http://maps.apple.com/?ll=${latitude},${longitude}&q=${label}`
        : `geo:${latitude},${longitude}?q=${latitude},${longitude}(${label})`;
    const fallbackUrl = `https://www.google.com/maps/search/?api=1&query=${latitude},${longitude}`;

    try {
      const canOpenMapUrl = await Linking.canOpenURL(mapUrl);
      await Linking.openURL(canOpenMapUrl ? mapUrl : fallbackUrl);
    } catch (error) {
      const message = error instanceof Error ? error.message : '지도 앱을 열지 못했습니다.';
      Alert.alert('지도 열기 오류', message);
    }
  }

  function insertFollowUpNoteTemplate() {
    setNotes((currentNotes) =>
      currentNotes.trim() ? `${currentNotes.trim()}\n\n${followUpNoteTemplate}` : followUpNoteTemplate
    );
  }

  async function shareEncounter() {
    if (!encounter) {
      return;
    }

    setIsSharing(true);

    try {
      await Share.share({
        title: 'Missiotrack 전도 기록',
        message: buildEncounterShareText({
          languageName: encounter.language_name,
          responseLabel: responseMeta.label,
          gospelStepReached: selectedStep,
          locationName: locationName.trim() || locationText,
          encounteredAt: formatDate(encounter.encountered_at),
          notes: notes.trim() || '메모 없음',
        }),
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : '전도 기록을 공유하지 못했습니다.';
      Alert.alert('공유 오류', message);
    } finally {
      setIsSharing(false);
    }
  }

  function formatDate(value?: string) {
    if (!value) {
      return '-';
    }

    return new Intl.DateTimeFormat('ko-KR', {
      year: 'numeric',
      month: 'long',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date(value));
  }

  const locationText =
    encounter?.latitude != null && encounter?.longitude != null
      ? `${encounter?.latitude.toFixed(5)}, ${encounter?.longitude.toFixed(5)}`
      : 'GPS 위치 없음';
  const hasGpsLocation = encounter?.latitude != null && encounter?.longitude != null;

  return (
    <SafeAreaView style={styles.safeArea}>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={styles.keyboardArea}
      >
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          <View style={styles.header}>
            <Pressable onPress={() => router.back()} style={styles.backButton}>
              <Text style={styles.backButtonText}>← 뒤로</Text>
            </Pressable>
            <Text style={styles.eyebrow}>ENCOUNTER DETAIL</Text>
            <Text style={styles.title}>전도 기록 상세</Text>
            <Text style={styles.description}>
              현장에서 저장한 기록을 확인하고, 반응과 메모를 나중에 정리할 수 있습니다.
            </Text>
          </View>

          {isLoading ? (
            <View style={styles.stateCard}>
              <ActivityIndicator color={colors.gold} />
              <Text style={styles.stateText}>기록을 불러오는 중입니다...</Text>
            </View>
          ) : !encounter ? (
            <View style={styles.stateCard}>
              <Text style={styles.emptyTitle}>기록을 찾지 못했습니다</Text>
              <Text style={styles.stateText}>지도 화면으로 돌아가 다시 선택해주세요.</Text>
            </View>
          ) : (
            <>
              <View style={styles.summaryCard}>
                <View style={[styles.responseBadge, { backgroundColor: responseMeta.color }]}>
                  <Text style={styles.responseBadgeText}>{responseMeta.label}</Text>
                </View>
                <Text style={styles.summaryTitle}>
                  {getDisplayName(encounter, t('privacy.no_name'))}
                </Text>
                <Text style={styles.summaryDate}>{formatDate(encounter.encountered_at)}</Text>
              </View>

              <View style={styles.card}>
                <Text style={styles.sectionTitle}>기록 정보</Text>
                <InfoRow label={t('privacy.alias_label')} value={getDisplayName({ alias, name: encounter.name }, t('privacy.no_name'))} />
                <InfoRow label="언어" value={`${encounter.language_name} (${encounter.language_code})`} />
                <InfoRow label="위치" value={encounter.location_name || locationText} />
                <InfoRow label="저장일" value={formatDate(encounter.created_at)} />

                {hasGpsLocation ? (
                  <>
                    <Pressable
                      onPress={() =>
                        router.push({ pathname: '/map', params: { encounter: encounter.id } })
                      }
                      style={styles.mapButton}
                    >
                      <Text style={styles.mapButtonText}>{t('map.show_on_map')}</Text>
                    </Pressable>
                    <Pressable onPress={openInMapApp} style={[styles.mapButton, styles.externalMapButton]}>
                      <Text style={styles.mapButtonText}>지도 앱으로 열기</Text>
                    </Pressable>
                  </>
                ) : (
                  <Text style={styles.mapUnavailableText}>
                    GPS 좌표가 없는 기록입니다. 아래에서 현재 위치를 등록할 수 있습니다.
                  </Text>
                )}

                <Pressable
                  onPress={handleRegisterGpsLocation}
                  disabled={isSavingLocation}
                  style={[styles.mapButton, styles.gpsRegisterButton, isSavingLocation ? styles.disabledButton : null]}
                >
                  {isSavingLocation ? (
                    <ActivityIndicator color={colors.white} />
                  ) : (
                    <Text style={styles.mapButtonText}>
                      {hasGpsLocation
                        ? t('encounter.update_gps')
                        : t('encounter.register_gps')}
                    </Text>
                  )}
                </Pressable>
              </View>

              <View style={styles.card}>
                <Text style={styles.sectionTitle}>{t('privacy.alias_label')}</Text>
                <TextInput
                  value={alias}
                  onChangeText={setAlias}
                  placeholder={t('privacy.alias_placeholder')}
                  placeholderTextColor={colors.muted}
                  style={styles.locationInput}
                />
                <Text style={styles.helpText}>{t('privacy.alias_hint')}</Text>
              </View>

              <View style={styles.card}>
                <Text style={styles.sectionTitle}>장소 이름 수정</Text>
                <TextInput
                  value={locationName}
                  onChangeText={setLocationName}
                  placeholder="예: 치앙마이 야시장, 학교 앞, 카페"
                  placeholderTextColor={colors.muted}
                  style={styles.locationInput}
                />
                <Text style={styles.helpText}>{t('encounter.location_name_help')}</Text>
              </View>

              <View style={styles.card}>
                <Text style={styles.sectionTitle}>반응 수정</Text>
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
                        <Text style={[styles.responseLabel, isSelected ? styles.responseLabelSelected : null]}>
                          {option.label}
                        </Text>
                        <Text style={styles.responseDescription}>{option.description}</Text>
                      </Pressable>
                    );
                  })}
                </View>
              </View>

              <View style={styles.card}>
                <Text style={styles.sectionTitle}>도달 단계</Text>
                <View style={styles.stepRow}>
                  {stepOptions.map((step) => {
                    const isSelected = selectedStep === step;

                    return (
                      <Pressable
                        key={step}
                        onPress={() => setSelectedStep(step)}
                        style={[styles.stepButton, isSelected ? styles.stepButtonSelected : null]}
                      >
                        <Text style={[styles.stepText, isSelected ? styles.stepTextSelected : null]}>
                          {step}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
                <Text style={styles.helpText}>
                  복음 그림을 어디까지 설명했는지 나중에 정확히 조정할 수 있습니다.
                </Text>
              </View>

              <View style={styles.card}>
                <Text style={styles.sectionTitle}>메모</Text>
                <TextInput
                  value={notes}
                  onChangeText={setNotes}
                  placeholder="상대방 이름, 재방문 약속, 기도 제목 등을 적어주세요."
                  placeholderTextColor={colors.muted}
                  multiline
                  style={styles.notesInput}
                  textAlignVertical="top"
                />
                <Pressable onPress={insertFollowUpNoteTemplate} style={styles.templateButton}>
                  <Text style={styles.templateButtonText}>후속 메모 템플릿 넣기</Text>
                </Pressable>
              </View>

              <View style={styles.card}>
                <EncounterPhotoField
                  uri={photoUri}
                  onChangeUri={(nextUri) => {
                    setPhotoUri(nextUri);
                    setPhotoDirty(true);
                  }}
                  disabled={isSaving || isDeleting}
                />
              </View>

              <Pressable
                disabled={isSaving || isSharing || isDeleting}
                onPress={shareEncounter}
                style={[styles.shareButton, isSaving || isSharing || isDeleting ? styles.disabledButton : null]}
              >
                {isSharing ? (
                  <ActivityIndicator color={colors.ink} />
                ) : (
                  <Text style={styles.shareButtonText}>이 기록 공유하기</Text>
                )}
              </Pressable>

              <Pressable
                disabled={isSaving || isSharing || isDeleting}
                onPress={handleSave}
                style={[styles.saveButton, isSaving || isSharing || isDeleting ? styles.disabledButton : null]}
              >
                {isSaving ? (
                  <ActivityIndicator color={colors.white} />
                ) : (
                  <Text style={styles.saveButtonText}>수정 내용 저장</Text>
                )}
              </Pressable>

              <Pressable
                disabled={isSaving || isSharing || isDeleting}
                onPress={confirmDelete}
                style={[styles.deleteButton, isSaving || isSharing || isDeleting ? styles.disabledButton : null]}
              >
                {isDeleting ? (
                  <ActivityIndicator color={colors.danger} />
                ) : (
                  <Text style={styles.deleteButtonText}>기록 삭제</Text>
                )}
              </Pressable>
            </>
          )}
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

function InfoRow({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.infoRow}>
      <Text style={styles.infoLabel}>{label}</Text>
      <Text style={styles.infoValue}>{value}</Text>
    </View>
  );
}

function buildEncounterShareText({
  languageName,
  responseLabel,
  gospelStepReached,
  locationName,
  encounteredAt,
  notes,
}: {
  languageName: string;
  responseLabel: string;
  gospelStepReached: number;
  locationName: string;
  encounteredAt: string;
  notes: string;
}) {
  return [
    '[Missiotrack] 전도 기록',
    '',
    `날짜: ${encounteredAt}`,
    `언어: ${languageName}`,
    `반응: ${responseLabel}`,
    `복음 도달 단계: ${gospelStepReached} / 6`,
    `장소: ${locationName}`,
    '',
    '메모:',
    notes,
  ].join('\n');
}

const colors = {
  ink: '#1a1f2e',
  paper: '#f4f1ea',
  white: '#ffffff',
  gold: '#d4a843',
  muted: '#6b7180',
  line: 'rgba(26,31,46,0.08)',
  danger: '#d84848',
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
  stateCard: {
    minHeight: 180,
    borderRadius: 24,
    backgroundColor: colors.white,
    borderWidth: 1,
    borderColor: colors.line,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },
  stateText: {
    marginTop: 12,
    color: colors.muted,
    fontSize: 14,
    lineHeight: 21,
    textAlign: 'center',
  },
  emptyTitle: {
    color: colors.ink,
    fontSize: 18,
    fontWeight: '900',
  },
  summaryCard: {
    borderRadius: 26,
    backgroundColor: colors.ink,
    padding: 22,
    marginBottom: 14,
  },
  responseBadge: {
    alignSelf: 'flex-start',
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 7,
    marginBottom: 14,
  },
  responseBadgeText: {
    color: colors.white,
    fontSize: 12,
    fontWeight: '900',
  },
  summaryTitle: {
    color: colors.white,
    fontSize: 22,
    fontWeight: '900',
    letterSpacing: -0.5,
  },
  summaryDate: {
    marginTop: 8,
    color: 'rgba(255,255,255,0.72)',
    fontSize: 13,
    fontWeight: '700',
  },
  card: {
    borderRadius: 22,
    backgroundColor: colors.white,
    borderWidth: 1,
    borderColor: colors.line,
    padding: 18,
    marginBottom: 14,
    shadowColor: '#000000',
    shadowOpacity: 0.06,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 8 },
    elevation: 2,
  },
  sectionTitle: {
    color: colors.ink,
    fontSize: 17,
    fontWeight: '900',
    marginBottom: 14,
  },
  infoRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 14,
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: colors.line,
  },
  infoLabel: {
    color: colors.muted,
    fontSize: 13,
    fontWeight: '800',
  },
  infoValue: {
    flex: 1,
    color: colors.ink,
    fontSize: 14,
    fontWeight: '800',
    textAlign: 'right',
  },
  mapButton: {
    minHeight: 48,
    borderRadius: 15,
    backgroundColor: colors.ink,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 16,
  },
  externalMapButton: {
    backgroundColor: '#3d4454',
    marginTop: 10,
  },
  mapButtonText: {
    color: colors.white,
    fontSize: 14,
    fontWeight: '900',
  },
  mapUnavailableText: {
    marginTop: 14,
    color: colors.muted,
    fontSize: 12,
    lineHeight: 18,
  },
  gpsRegisterButton: {
    marginTop: 10,
    backgroundColor: colors.gold,
  },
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
  responseGrid: {
    gap: 10,
  },
  responseButton: {
    minHeight: 72,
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
  responseLabelSelected: {
    letterSpacing: -0.2,
  },
  responseDescription: {
    marginTop: 4,
    color: colors.muted,
    fontSize: 12,
    lineHeight: 17,
  },
  stepRow: {
    flexDirection: 'row',
    gap: 9,
    flexWrap: 'wrap',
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
  helpText: {
    marginTop: 12,
    color: colors.muted,
    fontSize: 12,
    lineHeight: 18,
  },
  notesInput: {
    minHeight: 130,
    borderRadius: 17,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: '#fbfaf7',
    padding: 14,
    color: colors.ink,
    fontSize: 15,
    lineHeight: 22,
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
  shareButton: {
    minHeight: 52,
    borderRadius: 17,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.white,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 4,
  },
  shareButtonText: {
    color: colors.ink,
    fontSize: 15,
    fontWeight: '900',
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
  deleteButton: {
    minHeight: 52,
    borderRadius: 17,
    borderWidth: 1,
    borderColor: 'rgba(216,72,72,0.24)',
    backgroundColor: 'rgba(216,72,72,0.08)',
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 12,
  },
  deleteButtonText: {
    color: colors.danger,
    fontSize: 15,
    fontWeight: '900',
  },
  disabledButton: {
    opacity: 0.55,
  },
});
