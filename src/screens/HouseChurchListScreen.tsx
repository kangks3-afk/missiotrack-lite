// src/screens/HouseChurchListScreen.tsx
// Lite용 목장 목록 화면입니다.
// - 카드 탭 → 이름/위치/모임 일정 간단 팝업 (상세 화면으로 이동하지 않음)
// - '+' 새 목장 만들기 (이름, 장소, 모임 요일/시간)
// - 팝업에서 GPS 위치 등록 유지
// - 목장원·모임 기록·분가는 제거

import * as Location from 'expo-location';
import { useFocusEffect, router, type Href } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';

import { hasFeature } from '@/config/features';
import { ScreenShell } from '@/components/ScreenShell';
import { useAuth } from '@/contexts/AuthContext';
import { useLanguage } from '@/contexts/LanguageContext';
import { useMapCountry } from '@/contexts/MapCountryContext';
import { resolveAdminArea, withResolvedAmpCodes } from '@/lib/geoLookup';
import { filterForMapCountry } from '@/lib/map-country-filter';
import { supabase } from '@/lib/supabase';

type HouseChurchRow = {
  id: string;
  name: string;
  meeting_day: string | null;
  meeting_time: string | null;
  location_address: string | null;
  latitude: number | null;
  longitude: number | null;
  amp_code: string | null;
  is_active: boolean | null;
  parent_house_church_id: string | null;
};

type HouseChurchCard = {
  id: string;
  name: string;
  meetingDay: string | null;
  meetingTime: string | null;
  locationAddress: string | null;
  latitude: number | null;
  longitude: number | null;
  amp_code: string | null;
  parentHouseChurchId: string | null;
};

const MEETING_DAYS = ['월', '화', '수', '목', '금', '토', '일'] as const;

const colors = {
  paper: '#f4f1ea',
  white: '#ffffff',
  ink: '#1a1f2e',
  muted: '#6b7180',
  softMuted: '#8a90a0',
  gold: '#d4a843',
  green: '#2f9e6e',
  line: 'rgba(26,31,46,0.08)',
  shadow: '#000000',
};

function getErrorMessage(error: unknown, fallback: string) {
  if (error instanceof Error && error.message) {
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

function showAlert(title: string, message: string) {
  if (Platform.OS === 'web' && typeof window !== 'undefined') {
    window.alert(`${title}\n\n${message}`);
    return;
  }
  Alert.alert(title, message);
}

/** locales 템플릿의 {{name}} / {{n}} 등을 치환합니다. */
function interpolate(template: string, vars: Record<string, string | number>) {
  return Object.entries(vars).reduce(
    (acc, [key, value]) => acc.split(`{{${key}}}`).join(String(value)),
    template
  );
}

function formatMeetingLabel(day: string | null, time: string | null, t: (key: string) => string) {
  if (!day && !time) {
    return t('house_church.schedule_unset');
  }
  if (day && time) {
    return `${day}요일 · ${time}`;
  }
  if (day) {
    return `${day}요일`;
  }
  return time ?? t('house_church.schedule_unset');
}

const HOUSE_CHURCH_LIST_COLUMNS =
  'id, name, meeting_day, meeting_time, location_address, latitude, longitude, amp_code, is_active, parent_house_church_id';

function isMissingColumnError(error: { message?: string; code?: string } | null | undefined) {
  const message = (error?.message ?? '').toLowerCase();
  return (
    message.includes('column') ||
    message.includes('does not exist') ||
    message.includes('schema cache') ||
    error?.code === '42703' ||
    error?.code === 'PGRST204' ||
    error?.code === 'PGRST202'
  );
}

function asHouseChurchRows(data: unknown): HouseChurchRow[] {
  if (!Array.isArray(data)) {
    return [];
  }
  return data as HouseChurchRow[];
}

async function fetchHouseChurchRows(): Promise<HouseChurchRow[]> {
  const rpc = await supabase.rpc('list_house_churches_for_app');
  if (!rpc.error) {
    return asHouseChurchRows(rpc.data).filter((row) => row.is_active !== false);
  }

  const full = await supabase
    .from('house_churches')
    .select(HOUSE_CHURCH_LIST_COLUMNS)
    .eq('is_active', true)
    .order('created_at', { ascending: false });

  if (!full.error) {
    return asHouseChurchRows(full.data);
  }

  if (!isMissingColumnError(full.error)) {
    throw full.error;
  }

  const simple = await supabase
    .from('house_churches')
    .select('id, name, meeting_day, meeting_time, location_address, latitude, longitude, amp_code')
    .order('created_at', { ascending: false });

  if (simple.error) {
    throw simple.error;
  }

  return asHouseChurchRows(simple.data).map((row) => ({
    ...row,
    is_active: true,
    parent_house_church_id: row.parent_house_church_id ?? null,
  }));
}

export default function HouseChurchListScreen() {
  const { user } = useAuth();
  const { t } = useLanguage();
  const { mapCountry } = useMapCountry();
  const [cards, setCards] = useState<HouseChurchCard[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [isSavingLocation, setIsSavingLocation] = useState(false);
  const [isCreateModalVisible, setIsCreateModalVisible] = useState(false);
  const [selectedCard, setSelectedCard] = useState<HouseChurchCard | null>(null);

  const [nameInput, setNameInput] = useState('');
  const [meetingDay, setMeetingDay] = useState<(typeof MEETING_DAYS)[number] | null>(null);
  const [meetingTime, setMeetingTime] = useState('');
  const [locationAddress, setLocationAddress] = useState('');

  const loadHouseChurches = useCallback(async () => {
    setIsLoading(true);

    try {
      const churches = await fetchHouseChurchRows();

      const nextCards: HouseChurchCard[] = withResolvedAmpCodes(
        churches.map((church) => ({
          id: church.id,
          name: church.name,
          meetingDay: church.meeting_day,
          meetingTime: church.meeting_time,
          locationAddress: church.location_address,
          latitude: church.latitude,
          longitude: church.longitude,
          amp_code: church.amp_code,
          parentHouseChurchId: church.parent_house_church_id,
        }))
      );

      setCards(nextCards);

      // 열려 있는 팝업이 있으면 최신 좌표 상태로 갱신합니다.
      setSelectedCard((current) => {
        if (!current) {
          return null;
        }
        return nextCards.find((card) => card.id === current.id) ?? null;
      });
    } catch (error) {
      showAlert(
        t('house_church.alert_list_error_title'),
        getErrorMessage(error, t('house_church.alert_list_error_fallback'))
      );
    } finally {
      setIsLoading(false);
    }
  }, [t]);

  useFocusEffect(
    useCallback(() => {
      loadHouseChurches();
    }, [loadHouseChurches])
  );

  const visibleCards = useMemo(() => {
    // Full 목장 관리는 지도 나라와 무관하게, 권한이 있는 목장을 모두 보여 줍니다.
    if (hasFeature('houseChurchDetail')) {
      return cards;
    }
    return filterForMapCountry(cards, mapCountry);
  }, [cards, mapCountry]);

  const childCountByParent = useMemo(() => {
    const counts = new Map<string, number>();
    for (const card of cards) {
      if (!card.parentHouseChurchId) {
        continue;
      }
      counts.set(card.parentHouseChurchId, (counts.get(card.parentHouseChurchId) ?? 0) + 1);
    }
    return counts;
  }, [cards]);

  function openCreateModal() {
    setNameInput('');
    setMeetingDay(null);
    setMeetingTime('');
    setLocationAddress('');
    setIsCreateModalVisible(true);
  }

  function closeCreateModal() {
    if (isSaving) {
      return;
    }
    setIsCreateModalVisible(false);
  }

  async function handleCreateHouseChurch() {
    const trimmedName = nameInput.trim();

    if (!trimmedName) {
      showAlert(t('house_church.alert_input_required_title'), t('house_church.alert_name_required'));
      return;
    }

    setIsSaving(true);

    try {
      if (!user) {
        showAlert(
          t('house_church.alert_login_required_title'),
          t('house_church.alert_login_required_body')
        );
        return;
      }

      const meetingTimeValue = meetingTime.trim() || null;
      const locationValue = locationAddress.trim() || null;

      const { data: rpcId, error: rpcError } = await supabase.rpc('create_house_church', {
        p_name: trimmedName,
        p_meeting_day: meetingDay,
        p_meeting_time: meetingTimeValue,
        p_location_address: locationValue,
      });

      if (!rpcError && rpcId) {
        setIsCreateModalVisible(false);
        await loadHouseChurches();
        showAlert(
          t('house_church.alert_saved_title'),
          interpolate(t('house_church.alert_created_body'), { name: trimmedName })
        );
        return;
      }

      const rpcMissing =
        rpcError &&
        (String(rpcError.message ?? '').toLowerCase().includes('could not find the function') ||
          String(rpcError.message ?? '').toLowerCase().includes('function') ||
          rpcError.code === 'PGRST202' ||
          rpcError.code === '42883');

      if (rpcError && !rpcMissing) {
        // 원본(RPC/SQL)은 개발용 로그에만 남기고, 사용자에게는 짧은 안내만 보여 줍니다.
        console.error('[HouseChurchList] create_house_church RPC failed', rpcError);
        throw new Error(t('house_church.alert_save_unavailable_body'));
      }

      const { error: insertError } = await supabase.from('house_churches').insert({
        name: trimmedName,
        meeting_day: meetingDay,
        meeting_time: meetingTimeValue,
        location_address: locationValue,
        leader_id: user.id,
        is_active: true,
      });

      if (insertError) {
        const raw = getErrorMessage(insertError, t('house_church.alert_save_error_fallback'));
        if (raw.toLowerCase().includes('row-level security') || insertError.code === '42501') {
          console.error('[HouseChurchList] create blocked by RLS', insertError);
          throw new Error(t('house_church.alert_save_permission_body'));
        }
        throw insertError;
      }

      setIsCreateModalVisible(false);
      await loadHouseChurches();
      showAlert(
        t('house_church.alert_saved_title'),
        interpolate(t('house_church.alert_created_body'), { name: trimmedName })
      );
    } catch (error) {
      console.error('[HouseChurchList] create failed', error);
      showAlert(
        t('house_church.alert_save_error_title'),
        getErrorMessage(error, t('house_church.alert_save_error_fallback'))
      );
    } finally {
      setIsSaving(false);
    }
  }

  async function handleRegisterGpsLocation(churchId: string) {
    setIsSavingLocation(true);

    try {
      const { status } = await Location.requestForegroundPermissionsAsync();

      if (status !== 'granted') {
        showAlert(
          t('house_church.alert_location_permission_title'),
          t('house_church.alert_location_permission_body')
        );
        return;
      }

      const location = await Location.getCurrentPositionAsync({
        accuracy: Location.Accuracy.Balanced,
      });

      const latitude = location.coords.latitude;
      const longitude = location.coords.longitude;

      // GPS → 태국 amphoe/province (오프라인 GeoJSON point-in-polygon)
      const adminArea = resolveAdminArea(latitude, longitude);

      const { error } = await supabase
        .from('house_churches')
        .update({
          latitude,
          longitude,
          // 매칭되면 행정구역 컬럼도 함께 저장, 없으면 null로 비워 둡니다.
          amp_code: adminArea?.amp_code ?? null,
          amp_th: adminArea?.amp_th ?? null,
          amp_en: adminArea?.amp_en ?? null,
          pro_code: adminArea?.pro_code ?? null,
          pro_th: adminArea?.pro_th ?? null,
          pro_en: adminArea?.pro_en ?? null,
          updated_at: new Date().toISOString(),
        })
        .eq('id', churchId);

      if (error) {
        throw error;
      }

      await loadHouseChurches();

      if (adminArea) {
        showAlert(
          t('house_church.alert_location_saved_title'),
          t('house_church.alert_gps_saved_body')
        );
      } else {
        // 치앙마이·송클라 등 필터된 데이터 밖이면 위치만 저장되고 지역 통계에는 안 잡힙니다.
        showAlert(t('map.area_not_covered'), t('map.area_not_covered_hint'));
      }
    } catch (error) {
      console.error('[HouseChurchList] GPS register failed', error);
      showAlert(
        t('house_church.alert_location_error_title'),
        getErrorMessage(error, t('house_church.alert_gps_error_fallback'))
      );
    } finally {
      setIsSavingLocation(false);
    }
  }

  const hasCoordinates =
    selectedCard?.latitude != null && selectedCard?.longitude != null;

  // 상단 제목·+ 버튼은 ScreenShell header로 고정(스크롤되지 않음)
  const listHeader = (
    <View style={styles.header}>
      <View>
        <Text style={styles.eyebrow}>HOUSE CHURCH</Text>
        <Text style={styles.title}>{t('house_church.title')}</Text>
      </View>

      <Pressable
        onPress={openCreateModal}
        style={({ pressed }) => [styles.addButton, pressed ? styles.pressed : null]}
        accessibilityLabel={t('house_church.new')}
      >
        <Text style={styles.addButtonText}>+</Text>
      </Pressable>
    </View>
  );

  return (
    <>
      <ScreenShell header={listHeader} contentPadding={22}>
        {isLoading ? (
          <View style={styles.centerBox}>
            <ActivityIndicator color={colors.gold} size="large" />
            <Text style={styles.centerHint}>{t('house_church.loading')}</Text>
          </View>
        ) : visibleCards.length === 0 ? (
          <View style={styles.centerBox}>
            <Text style={styles.emptyTitle}>
              {cards.length > 0
                ? t('house_church.list_empty_for_country')
                : t('house_church.list_empty')}
            </Text>
          </View>
        ) : (
          <View style={styles.listContent}>
            {visibleCards.map((card) => (
              <Pressable
                key={card.id}
                onPress={() =>
                  hasFeature('houseChurchDetail')
                    ? router.push(`/house-church/${card.id}` as Href)
                    : setSelectedCard(card)
                }
                style={({ pressed }) => [styles.card, pressed ? styles.pressed : null]}
              >
                <Text style={styles.cardName}>{card.name}</Text>
                <Text style={styles.cardSchedule}>
                  {formatMeetingLabel(card.meetingDay, card.meetingTime, t)}
                </Text>
                {card.locationAddress ? (
                  <Text style={styles.cardLocation} numberOfLines={1}>
                    {card.locationAddress}
                  </Text>
                ) : (
                  <Text style={styles.cardLocationMuted}>{t('house_church.no_location')}</Text>
                )}
                {hasFeature('houseChurchReproduction') ? (
                  <Text style={styles.cardChildCount}>
                    {interpolate(t('house_church.card_child_count'), {
                      n: childCountByParent.get(card.id) ?? 0,
                    })}
                  </Text>
                ) : null}
                <Text style={styles.cardOpenHint}>
                  {hasFeature('houseChurchDetail')
                    ? t('house_church.card_hint_open_detail')
                    : card.latitude != null && card.longitude != null
                      ? `📍 ${t('house_church.card_hint_registered')}`
                      : `${t('house_church.card_hint_register')}`}
                </Text>
              </Pressable>
            ))}
          </View>
        )}
      </ScreenShell>

      {/* 모달은 스크롤 밖에 두어 레이아웃과 분리합니다. */}
      <Modal
        visible={selectedCard != null}
        animationType="fade"
        transparent
        onRequestClose={() => setSelectedCard(null)}
      >
        <View style={styles.modalBackdrop}>
          <View style={styles.summaryCard}>
            {selectedCard ? (
              <>
                <Text style={styles.modalTitle}>{selectedCard.name}</Text>
                <Text style={styles.summaryLabel}>{t('house_church.meeting')}</Text>
                <Text style={styles.summaryValue}>
                  {formatMeetingLabel(selectedCard.meetingDay, selectedCard.meetingTime, t)}
                </Text>
                <Text style={styles.summaryLabel}>{t('house_church.location')}</Text>
                <Text style={styles.summaryValue}>
                  {selectedCard.locationAddress?.trim() || t('house_church.no_location')}
                </Text>
                {hasCoordinates ? (
                  <Text style={styles.coordsText}>
                    📍 {selectedCard.latitude!.toFixed(5)}, {selectedCard.longitude!.toFixed(5)}
                  </Text>
                ) : (
                  <Text style={styles.coordsMissing}>{t('house_church.no_location')}</Text>
                )}

                <Pressable
                  disabled={isSavingLocation}
                  onPress={() => handleRegisterGpsLocation(selectedCard.id)}
                  style={[
                    styles.locationButton,
                    isSavingLocation ? styles.disabled : null,
                  ]}
                >
                  {isSavingLocation ? (
                    <ActivityIndicator color={colors.white} />
                  ) : (
                    <Text style={styles.locationButtonText}>
                      📍 {t('house_church.register_location')}
                    </Text>
                  )}
                </Pressable>

                <Pressable
                  onPress={() => setSelectedCard(null)}
                  style={styles.closeSummaryButton}
                >
                  <Text style={styles.closeSummaryButtonText}>{t('common.close')}</Text>
                </Pressable>
              </>
            ) : null}
          </View>
        </View>
      </Modal>

      <Modal
        visible={isCreateModalVisible}
        animationType="slide"
        transparent
        onRequestClose={closeCreateModal}
      >
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>{t('house_church.new')}</Text>
            <Text style={styles.modalDescription}>{t('house_church.modal_desc')}</Text>

            <Text style={styles.fieldLabel}>{t('house_church.name')} *</Text>
            <TextInput
              value={nameInput}
              onChangeText={setNameInput}
              placeholder="예: 사랑 목장"
              placeholderTextColor={colors.softMuted}
              style={styles.input}
            />

            <Text style={styles.fieldLabel}>{t('house_church.meeting_day')}</Text>
            <View style={styles.dayRow}>
              {MEETING_DAYS.map((day) => {
                const selected = meetingDay === day;
                return (
                  <Pressable
                    key={day}
                    onPress={() => setMeetingDay(day)}
                    style={[styles.dayButton, selected ? styles.dayButtonSelected : null]}
                  >
                    <Text
                      style={[styles.dayButtonText, selected ? styles.dayButtonTextSelected : null]}
                    >
                      {day}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            <Text style={styles.fieldLabel}>{t('house_church.meeting_time')}</Text>
            <TextInput
              value={meetingTime}
              onChangeText={setMeetingTime}
              placeholder="예: 오후 7시"
              placeholderTextColor={colors.softMuted}
              style={styles.input}
            />

            <Text style={styles.fieldLabel}>{t('house_church.location')}</Text>
            <TextInput
              value={locationAddress}
              onChangeText={setLocationAddress}
              placeholder="예: 치앙마이 ○○ 아파트"
              placeholderTextColor={colors.softMuted}
              style={styles.input}
            />

            <View style={styles.modalActions}>
              <Pressable
                disabled={isSaving}
                onPress={closeCreateModal}
                style={[styles.modalButton, styles.modalButtonGhost]}
              >
                <Text style={styles.modalButtonGhostText}>{t('gospel.cancel')}</Text>
              </Pressable>

              <Pressable
                disabled={isSaving}
                onPress={handleCreateHouseChurch}
                style={[
                  styles.modalButton,
                  styles.modalButtonPrimary,
                  isSaving ? styles.disabled : null,
                ]}
              >
                {isSaving ? (
                  <ActivityIndicator color={colors.white} />
                ) : (
                  <Text style={styles.modalButtonPrimaryText}>{t('gospel.save')}</Text>
                )}
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  header: {
    paddingHorizontal: 22,
    paddingTop: 10,
    paddingBottom: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  eyebrow: {
    color: colors.muted,
    fontSize: 12,
    fontWeight: '800',
    letterSpacing: 1.2,
  },
  title: {
    marginTop: 4,
    color: colors.ink,
    fontSize: 28,
    fontWeight: '900',
    letterSpacing: -0.8,
  },
  addButton: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: colors.ink,
    alignItems: 'center',
    justifyContent: 'center',
  },
  addButtonText: {
    color: colors.white,
    fontSize: 28,
    fontWeight: '700',
    marginTop: -2,
  },
  centerBox: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 28,
  },
  centerHint: {
    marginTop: 12,
    color: colors.muted,
    fontSize: 14,
    textAlign: 'center',
  },
  emptyTitle: {
    color: colors.ink,
    fontSize: 20,
    fontWeight: '800',
    textAlign: 'center',
  },
  emptyBody: {
    marginTop: 8,
    color: colors.muted,
    fontSize: 14,
    lineHeight: 22,
    textAlign: 'center',
  },
  /** 좌우 패딩은 ScreenShell contentPadding이 담당합니다. */
  listContent: {
    gap: 12,
    paddingBottom: 6,
  },
  card: {
    backgroundColor: colors.white,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: colors.line,
    paddingHorizontal: 18,
    paddingVertical: 16,
    shadowColor: colors.shadow,
    shadowOpacity: 0.08,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 8 },
    elevation: 3,
  },
  cardName: {
    color: colors.ink,
    fontSize: 20,
    fontWeight: '900',
    letterSpacing: -0.4,
  },
  cardSchedule: {
    marginTop: 10,
    color: colors.green,
    fontSize: 14,
    fontWeight: '800',
  },
  cardLocation: {
    marginTop: 4,
    color: colors.softMuted,
    fontSize: 13,
  },
  cardLocationMuted: {
    marginTop: 4,
    color: colors.softMuted,
    fontSize: 13,
    fontStyle: 'italic',
  },
  cardChildCount: {
    marginTop: 8,
    color: colors.green,
    fontSize: 13,
    fontWeight: '800',
  },
  cardOpenHint: {
    marginTop: 12,
    color: colors.softMuted,
    fontSize: 12,
    fontWeight: '700',
  },
  pressed: {
    opacity: 0.92,
    transform: [{ scale: 0.99 }],
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(26,31,46,0.45)',
    justifyContent: 'flex-end',
    zIndex: 100,
  },
  summaryCard: {
    backgroundColor: colors.white,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    paddingHorizontal: 22,
    paddingTop: 22,
    paddingBottom: 28,
  },
  modalCard: {
    backgroundColor: colors.white,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    paddingHorizontal: 22,
    paddingTop: 22,
    paddingBottom: 28,
    maxHeight: '90%',
  },
  modalTitle: {
    color: colors.ink,
    fontSize: 22,
    fontWeight: '900',
  },
  modalDescription: {
    marginTop: 6,
    marginBottom: 16,
    color: colors.muted,
    fontSize: 14,
  },
  summaryLabel: {
    marginTop: 16,
    color: colors.muted,
    fontSize: 12,
    fontWeight: '800',
    letterSpacing: 0.4,
  },
  summaryValue: {
    marginTop: 4,
    color: colors.ink,
    fontSize: 16,
    fontWeight: '700',
    lineHeight: 24,
  },
  coordsText: {
    marginTop: 10,
    color: colors.green,
    fontSize: 13,
    fontWeight: '700',
  },
  coordsMissing: {
    marginTop: 10,
    color: colors.softMuted,
    fontSize: 13,
  },
  locationButton: {
    marginTop: 18,
    minHeight: 50,
    borderRadius: 14,
    backgroundColor: colors.ink,
    alignItems: 'center',
    justifyContent: 'center',
  },
  locationButtonText: {
    color: colors.white,
    fontSize: 15,
    fontWeight: '800',
  },
  closeSummaryButton: {
    marginTop: 10,
    minHeight: 48,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: colors.line,
    alignItems: 'center',
    justifyContent: 'center',
  },
  closeSummaryButtonText: {
    color: colors.ink,
    fontSize: 15,
    fontWeight: '800',
  },
  fieldLabel: {
    marginBottom: 8,
    color: colors.ink,
    fontSize: 13,
    fontWeight: '800',
  },
  input: {
    minHeight: 50,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: 14,
    paddingHorizontal: 14,
    marginBottom: 14,
    backgroundColor: '#fbfaf7',
    color: colors.ink,
    fontSize: 15,
  },
  dayRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginBottom: 14,
  },
  dayButton: {
    minWidth: 40,
    height: 40,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.line,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.white,
    paddingHorizontal: 10,
  },
  dayButtonSelected: {
    backgroundColor: colors.ink,
    borderColor: colors.ink,
  },
  dayButtonText: {
    color: colors.ink,
    fontSize: 14,
    fontWeight: '800',
  },
  dayButtonTextSelected: {
    color: colors.white,
  },
  modalActions: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 6,
  },
  modalButton: {
    flex: 1,
    minHeight: 52,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalButtonGhost: {
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.white,
  },
  modalButtonGhostText: {
    color: colors.ink,
    fontSize: 15,
    fontWeight: '800',
  },
  modalButtonPrimary: {
    backgroundColor: colors.ink,
  },
  modalButtonPrimaryText: {
    color: colors.white,
    fontSize: 15,
    fontWeight: '800',
  },
  disabled: {
    opacity: 0.6,
  },
});
