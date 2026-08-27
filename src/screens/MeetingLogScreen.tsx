// src/screens/MeetingLogScreen.tsx
// 목장 모임 기록 작성 화면입니다.
// - 날짜 선택, 출석 체크, 나눔/기도/다음 모임 입력
// - meeting_logs 테이블에 INSERT 후 상세 화면으로 돌아갑니다.

import DateTimePicker, { DateTimePickerEvent } from '@react-native-community/datetimepicker';
import { useLocalSearchParams, router, type Href } from 'expo-router';
import { useCallback, useEffect, useMemo, useState } from 'react';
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

import { useLanguage, type Language } from '@/contexts/LanguageContext';
import { useRequireFeature } from '@/hooks/use-require-feature';
import { supabase } from '@/lib/supabase';

type GrowthStage = 'seed' | 'sprout' | 'tree' | 'minister';

type Member = {
  id: string;
  display_name: string;
  growth_stage: GrowthStage;
};

/** HouseChurchDetailScreen과 동일한 성장 단계 배지 스타일 (라벨은 화면에 안 씀) */
const GROWTH_META: Record<
  GrowthStage,
  { emoji: string; background: string; text: string }
> = {
  seed: { emoji: '🌱', background: '#e8f5d8', text: '#4a7c23' },
  sprout: { emoji: '🌿', background: '#d8f0e2', text: '#1f7a4d' },
  tree: { emoji: '🌳', background: '#c8e6d0', text: '#145c38' },
  minister: { emoji: '⭐', background: '#f7e8b8', text: '#8a6a12' },
};

/** Date.getDay() 0=일 … 6=토 — DB에 저장하지 않고 날짜 라벨 표시에만 사용 */
const WEEKDAY_I18N_KEYS = [
  'meeting_log.weekday_sun',
  'meeting_log.weekday_mon',
  'meeting_log.weekday_tue',
  'meeting_log.weekday_wed',
  'meeting_log.weekday_thu',
  'meeting_log.weekday_fri',
  'meeting_log.weekday_sat',
] as const;

const UI_DATE_LOCALES: Record<Language, string> = {
  ko: 'ko-KR',
  en: 'en-US',
  th: 'th-TH',
  hi: 'hi-IN',
};

const MAX_TEXT_LENGTH = 500;

function interpolate(template: string, vars: Record<string, string | number>) {
  return Object.entries(vars).reduce(
    (acc, [key, value]) => acc.split(`{{${key}}}`).join(String(value)),
    template
  );
}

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

function toDateOnlyString(date: Date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function formatDateWithWeekday(date: Date, t: (key: string) => string) {
  return interpolate(t('meeting_log.date_with_weekday'), {
    year: date.getFullYear(),
    month: date.getMonth() + 1,
    day: date.getDate(),
    weekday: t(WEEKDAY_I18N_KEYS[date.getDay()]),
  });
}

export default function MeetingLogScreen() {
  useRequireFeature('meetingLog');
  const { language, t } = useLanguage();
  const { house_church_id } = useLocalSearchParams<{ house_church_id: string }>();
  const houseChurchId =
    typeof house_church_id === 'string' ? house_church_id : house_church_id?.[0];

  const [members, setMembers] = useState<Member[]>([]);
  const [isLoadingMembers, setIsLoadingMembers] = useState(true);
  const [isSaving, setIsSaving] = useState(false);

  const [meetingDate, setMeetingDate] = useState(() => new Date());
  const [showDatePicker, setShowDatePicker] = useState(false);
  const [attendedIds, setAttendedIds] = useState<Set<string>>(() => new Set());

  const [sharingSummary, setSharingSummary] = useState('');
  const [prayerRequests, setPrayerRequests] = useState('');
  const [nextMeetingPlan, setNextMeetingPlan] = useState('');

  const attendanceCount = attendedIds.size;

  const loadMembers = useCallback(async () => {
    if (!houseChurchId) {
      setIsLoadingMembers(false);
      return;
    }

    setIsLoadingMembers(true);

    try {
      const { data, error } = await supabase
        .from('members')
        .select('id, display_name, growth_stage')
        .eq('house_church_id', houseChurchId)
        .order('created_at', { ascending: true });

      if (error) {
        throw error;
      }

      setMembers((data ?? []) as Member[]);
    } catch (error) {
      const message =
        error instanceof Error ? error.message : t('meeting_log.alert_members_error_fallback');
      Alert.alert(t('meeting_log.alert_members_error_title'), message);
    } finally {
      setIsLoadingMembers(false);
    }
  }, [houseChurchId, t]);

  useEffect(() => {
    loadMembers();
  }, [loadMembers]);

  function handleDateChange(event: DateTimePickerEvent, selected?: Date) {
    // Android는 선택/취소 직후 picker를 닫습니다.
    if (Platform.OS === 'android') {
      setShowDatePicker(false);
    }

    if (event.type === 'dismissed') {
      return;
    }

    if (selected) {
      setMeetingDate(selected);
    }

    // iOS에서도 버튼을 다시 눌러 닫을 수 있게 유지하거나, 선택 후 닫습니다.
    if (Platform.OS === 'ios' && event.type === 'set') {
      // iOS spinner는 연속 선택이므로 열어 두고, 웹/기타만 닫습니다.
    }
  }

  function toggleAttendance(memberId: string) {
    setAttendedIds((previous) => {
      const next = new Set(previous);
      if (next.has(memberId)) {
        next.delete(memberId);
      } else {
        next.add(memberId);
      }
      return next;
    });
  }

  const dateLabel = useMemo(
    () => formatDateWithWeekday(meetingDate, t),
    [meetingDate, t]
  );

  async function handleSave() {
    if (!houseChurchId) {
      Alert.alert(t('meeting_log.alert_save_failed'));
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

      const attendeeIds = [...attendedIds];

      const { error } = await supabase.from('meeting_logs').insert({
        house_church_id: houseChurchId,
        meeting_date: toDateOnlyString(meetingDate),
        attendee_ids: attendeeIds,
        attendee_count: attendeeIds.length,
        sharing_summary: sharingSummary.trim() || null,
        prayer_requests: prayerRequests.trim() || null,
        next_meeting_plan: nextMeetingPlan.trim() || null,
        created_by: user?.id ?? null,
      });

      if (error) {
        throw error;
      }

      const detailHref = `/house-church/${houseChurchId}` as Href;

      // 웹의 Alert.alert 는 버튼 onPress 가 호출되지 않아, 확인을 눌러도 화면이 안 바뀝니다.
      // 안내를 먼저 보여준 뒤 목장 상세(저장된 모임 목록)로 바로 이동합니다.
      if (Platform.OS === 'web' && typeof window !== 'undefined') {
        window.alert(
          `${t('meeting_log.alert_saved_title')}\n\n${t('meeting_log.alert_saved_body')}`
        );
        router.replace(detailHref);
      } else {
        Alert.alert(t('meeting_log.alert_saved_title'), t('meeting_log.alert_saved_body'), [
          { text: t('meeting_log.confirm'), onPress: () => router.replace(detailHref) },
        ]);
      }
    } catch (error) {
      const message =
        error instanceof Error ? error.message : t('meeting_log.alert_save_failed');
      if (Platform.OS === 'web' && typeof window !== 'undefined') {
        window.alert(`${t('meeting_log.alert_save_fail_title')}\n\n${message}`);
      } else {
        Alert.alert(t('meeting_log.alert_save_fail_title'), message);
      }
    } finally {
      setIsSaving(false);
    }
  }

  if (!houseChurchId) {
    return (
      <SafeAreaView style={styles.safeArea}>
        <View style={styles.centerBox}>
          <Text style={styles.emptyTitle}>{t('meeting_log.missing_id')}</Text>
          <Pressable onPress={() => router.back()} style={styles.backChip}>
            <Text style={styles.backChipText}>{t('meeting_log.back')}</Text>
          </Pressable>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safeArea} edges={['top', 'left', 'right']}>
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <View style={styles.header}>
          <Pressable onPress={() => router.back()} style={styles.backChip}>
            <Text style={styles.backChipText}>{t('meeting_log.back_arrow')}</Text>
          </Pressable>
          <Text style={styles.headerTitle}>{t('meeting_log.title')}</Text>
          <View style={styles.headerSpacer} />
        </View>

        <ScrollView
          style={styles.flex}
          contentContainerStyle={styles.content}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          <Text style={styles.topPrivacyHint}>{t('meeting_log.privacy_hint')}</Text>

          {/* 날짜 선택 */}
          <View style={styles.card}>
            <Text style={styles.sectionTitle}>{t('meeting_log.field_date')}</Text>
            <Pressable
              onPress={() => setShowDatePicker((value) => !value)}
              style={styles.dateButton}
            >
              <Text style={styles.dateButtonText}>{dateLabel}</Text>
              <Text style={styles.dateButtonHint}>{t('meeting_log.change_date')}</Text>
            </Pressable>

            {showDatePicker ? (
              <DateTimePicker
                value={meetingDate}
                mode="date"
                display={Platform.OS === 'ios' ? 'spinner' : 'default'}
                onChange={handleDateChange}
                locale={UI_DATE_LOCALES[language]}
              />
            ) : null}

            {Platform.OS === 'ios' && showDatePicker ? (
              <Pressable onPress={() => setShowDatePicker(false)} style={styles.dateDoneButton}>
                <Text style={styles.dateDoneButtonText}>{t('meeting_log.date_done')}</Text>
              </Pressable>
            ) : null}
          </View>

          {/* 출석 체크 */}
          <View style={styles.card}>
            <View style={styles.sectionHeader}>
              <Text style={styles.sectionTitle}>{t('meeting_log.attendance')}</Text>
              <Text style={styles.attendanceCount}>
                {interpolate(t('meeting_log.attendance_count'), { n: attendanceCount })}
              </Text>
            </View>

            {isLoadingMembers ? (
              <ActivityIndicator color={colors.gold} style={{ marginVertical: 12 }} />
            ) : members.length === 0 ? (
              <Text style={styles.emptySectionText}>{t('meeting_log.members_empty')}</Text>
            ) : (
              members.map((member) => {
                const growth = GROWTH_META[member.growth_stage] ?? GROWTH_META.seed;
                const checked = attendedIds.has(member.id);

                return (
                  <Pressable
                    key={member.id}
                    onPress={() => toggleAttendance(member.id)}
                    style={styles.memberRow}
                  >
                    <View style={[styles.growthBadge, { backgroundColor: growth.background }]}>
                      <Text style={styles.growthBadgeText}>{growth.emoji}</Text>
                    </View>
                    <Text style={styles.memberName}>{member.display_name}</Text>
                    <View style={[styles.checkbox, checked ? styles.checkboxChecked : null]}>
                      {checked ? <Text style={styles.checkboxMark}>✓</Text> : null}
                    </View>
                  </Pressable>
                );
              })
            )}
          </View>

          {/* 오늘의 나눔 */}
          <View style={styles.card}>
            <Text style={styles.sectionTitle}>{t('meeting_log.sharing')}</Text>
            <TextInput
              value={sharingSummary}
              onChangeText={(text) => setSharingSummary(text.slice(0, MAX_TEXT_LENGTH))}
              placeholder={t('meeting_log.placeholder_sharing')}
              placeholderTextColor={colors.softMuted}
              multiline
              numberOfLines={5}
              textAlignVertical="top"
              style={styles.multilineInput}
            />
            <Text style={styles.counter}>
              {sharingSummary.length}/{MAX_TEXT_LENGTH}
            </Text>
          </View>

          {/* 기도제목 */}
          <View style={styles.card}>
            <Text style={styles.sectionTitle}>{t('meeting_log.prayer')}</Text>
            <Text style={styles.privacyHint}>{t('meeting_log.prayer_privacy_hint')}</Text>
            <TextInput
              value={prayerRequests}
              onChangeText={(text) => setPrayerRequests(text.slice(0, MAX_TEXT_LENGTH))}
              placeholder={t('meeting_log.placeholder_prayer')}
              placeholderTextColor={colors.softMuted}
              multiline
              numberOfLines={5}
              textAlignVertical="top"
              style={styles.multilineInput}
            />
            <Text style={styles.counter}>
              {prayerRequests.length}/{MAX_TEXT_LENGTH}
            </Text>
          </View>

          {/* 다음 모임 */}
          <View style={styles.card}>
            <Text style={styles.sectionTitle}>{t('meeting_log.next_meeting')}</Text>
            <TextInput
              value={nextMeetingPlan}
              onChangeText={setNextMeetingPlan}
              placeholder={t('meeting_log.placeholder_next')}
              placeholderTextColor={colors.softMuted}
              style={styles.singleInput}
            />
          </View>
        </ScrollView>

        {/* 하단 고정 저장 버튼 */}
        <View style={styles.footer}>
          <Pressable
            disabled={isSaving}
            onPress={handleSave}
            style={[styles.saveButton, isSaving ? styles.disabled : null]}
          >
            {isSaving ? (
              <Text style={styles.saveButtonText}>{t('meeting_log.saving')}</Text>
            ) : (
              <Text style={styles.saveButtonText}>{t('meeting_log.save')}</Text>
            )}
          </Pressable>
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: colors.paper,
  },
  flex: {
    flex: 1,
  },
  header: {
    paddingHorizontal: 18,
    paddingTop: 8,
    paddingBottom: 8,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  headerTitle: {
    color: colors.ink,
    fontSize: 17,
    fontWeight: '900',
  },
  headerSpacer: {
    width: 72,
  },
  backChip: {
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.white,
    paddingHorizontal: 12,
    paddingVertical: 8,
    minWidth: 72,
  },
  backChipText: {
    color: colors.ink,
    fontSize: 13,
    fontWeight: '800',
  },
  content: {
    paddingHorizontal: 18,
    paddingBottom: 20,
    gap: 12,
  },
  topPrivacyHint: {
    color: colors.muted,
    fontSize: 13,
    lineHeight: 20,
    paddingHorizontal: 2,
    paddingBottom: 4,
  },
  card: {
    backgroundColor: colors.white,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: colors.line,
    paddingHorizontal: 16,
    paddingVertical: 16,
    shadowColor: colors.shadow,
    shadowOpacity: 0.07,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 7 },
    elevation: 2,
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 4,
  },
  sectionTitle: {
    color: colors.ink,
    fontSize: 17,
    fontWeight: '900',
    marginBottom: 10,
  },
  attendanceCount: {
    color: colors.green,
    fontSize: 13,
    fontWeight: '800',
    marginBottom: 10,
  },
  dateButton: {
    borderRadius: 14,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: '#fbfaf7',
    paddingHorizontal: 14,
    paddingVertical: 14,
  },
  dateButtonText: {
    color: colors.ink,
    fontSize: 16,
    fontWeight: '800',
  },
  dateButtonHint: {
    marginTop: 4,
    color: colors.softMuted,
    fontSize: 12,
    fontWeight: '700',
  },
  dateDoneButton: {
    marginTop: 10,
    alignSelf: 'flex-end',
    backgroundColor: colors.ink,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  dateDoneButtonText: {
    color: colors.white,
    fontSize: 13,
    fontWeight: '800',
  },
  emptySectionText: {
    color: colors.muted,
    fontSize: 14,
    lineHeight: 21,
  },
  memberRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 10,
    borderTopWidth: 1,
    borderTopColor: colors.line,
  },
  growthBadge: {
    width: 38,
    height: 38,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 12,
  },
  growthBadgeText: {
    fontSize: 18,
  },
  memberName: {
    flex: 1,
    color: colors.ink,
    fontSize: 16,
    fontWeight: '800',
  },
  checkbox: {
    width: 26,
    height: 26,
    borderRadius: 8,
    borderWidth: 2,
    borderColor: colors.line,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.white,
  },
  checkboxChecked: {
    backgroundColor: colors.ink,
    borderColor: colors.ink,
  },
  checkboxMark: {
    color: colors.white,
    fontSize: 14,
    fontWeight: '900',
  },
  privacyHint: {
    marginTop: -4,
    marginBottom: 10,
    color: colors.muted,
    fontSize: 12,
    lineHeight: 18,
  },
  multilineInput: {
    minHeight: 120,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 12,
    backgroundColor: '#fbfaf7',
    color: colors.ink,
    fontSize: 15,
    lineHeight: 22,
  },
  singleInput: {
    minHeight: 50,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: 14,
    paddingHorizontal: 14,
    backgroundColor: '#fbfaf7',
    color: colors.ink,
    fontSize: 15,
  },
  counter: {
    marginTop: 8,
    textAlign: 'right',
    color: colors.softMuted,
    fontSize: 12,
    fontWeight: '700',
  },
  footer: {
    borderTopWidth: 1,
    borderTopColor: colors.line,
    backgroundColor: colors.paper,
    paddingHorizontal: 18,
    paddingTop: 10,
    paddingBottom: Platform.OS === 'ios' ? 18 : 14,
  },
  saveButton: {
    minHeight: 54,
    borderRadius: 15,
    backgroundColor: colors.ink,
    alignItems: 'center',
    justifyContent: 'center',
  },
  saveButtonText: {
    color: colors.white,
    fontSize: 16,
    fontWeight: '800',
  },
  disabled: {
    opacity: 0.6,
  },
  centerBox: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 28,
  },
  emptyTitle: {
    color: colors.ink,
    fontSize: 18,
    fontWeight: '800',
    textAlign: 'center',
    marginBottom: 14,
  },
});
