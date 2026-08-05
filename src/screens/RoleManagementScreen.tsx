// src/screens/RoleManagementScreen.tsx
// 직분 임명(관리) 화면입니다.
//
// 【기능】
// 1) members 전체 성도 목록 + 현재 직분(member_roles.is_current)
// 2) '직분 변경' 모달: 5개 직분 선택 · 임명일 · 메모 → 이력 UPDATE/INSERT + members.role 동기화
// 3) 행 롱프레스(웹은 '이력' 버튼)로 직분 이력 모달
//
// 【진입】 더보기 → 직분 관리 (/role-management)

import DateTimePicker, { DateTimePickerEvent } from '@react-native-community/datetimepicker';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { useAuth } from '@/contexts/AuthContext';
import { supabase } from '@/lib/supabase';

/** 교회 직분 코드 (member_roles.church_role / members.role 과 동일) */
type ChurchRole = 'pastor' | 'district_leader' | 'leader' | 'co_leader' | 'member';

type MemberRow = {
  id: string;
  displayName: string;
  /** members.role — 이력 없을 때 모달 기본값용 */
  memberRole: ChurchRole | null;
  /**
   * 목록에 표시하는 현재 직분
   * member_roles 에서 is_current=true 인 값만 사용 (없으면 null → '미지정')
   */
  currentRole: ChurchRole | null;
};

type RoleHistoryRow = {
  id: string;
  churchRole: ChurchRole;
  appointedAt: string;
  notes: string | null;
  isCurrent: boolean;
};

/** 직분 선택 버튼 5개 (조건 3) */
const ROLE_OPTIONS: { value: ChurchRole; label: string }[] = [
  { value: 'pastor', label: '담임/교역자' },
  { value: 'district_leader', label: '구역장' },
  { value: 'leader', label: '목자' },
  { value: 'co_leader', label: '부목자' },
  { value: 'member', label: '성도' },
];

/**
 * 직분별 배지 색상 (조건 5)
 * pastor=보라 / district_leader=파랑 / leader=초록 / co_leader=연초록 / member=회색
 */
const ROLE_BADGE: Record<ChurchRole, { background: string; text: string }> = {
  pastor: { background: '#ede9fe', text: '#6d28d9' },
  district_leader: { background: '#dbeafe', text: '#1d4ed8' },
  leader: { background: '#dcfce7', text: '#15803d' },
  co_leader: { background: '#ecfdf5', text: '#047857' },
  member: { background: '#f3f4f6', text: '#4b5563' },
};

/** Missiotrack 공통 크림/잉크 팔레트 (더보기·목장 화면과 동일) */
const colors = {
  paper: '#f4f1ea',
  white: '#ffffff',
  ink: '#1a1f2e',
  muted: '#6b7180',
  softMuted: '#8a90a0',
  gold: '#d4a843',
  green: '#2f9e6e',
  line: 'rgba(26,31,46,0.08)',
};

function roleLabel(role: ChurchRole | null | undefined) {
  if (!role) {
    return '미지정';
  }
  return ROLE_OPTIONS.find((option) => option.value === role)?.label ?? role;
}

function isChurchRole(value: string | null | undefined): value is ChurchRole {
  return (
    value === 'pastor' ||
    value === 'district_leader' ||
    value === 'leader' ||
    value === 'co_leader' ||
    value === 'member'
  );
}

/** Supabase PostgrestError 등에서도 메시지를 안전하게 뽑습니다. */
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

/** 웹에서는 Alert.alert 가 안 뜨는 경우가 있어 window.alert 로 대체합니다. */
function showAlert(title: string, message: string) {
  if (Platform.OS === 'web' && typeof window !== 'undefined') {
    window.alert(`${title}\n\n${message}`);
    return;
  }
  Alert.alert(title, message);
}

function formatDateKo(value: string | Date) {
  const date = typeof value === 'string' ? new Date(value) : value;
  if (Number.isNaN(date.getTime())) {
    return String(value);
  }
  return new Intl.DateTimeFormat('ko-KR', {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  }).format(date);
}

/** Date → YYYY-MM-DD (DB appointed_at DATE 컬럼용, 로컬 기준) */
function toDateOnly(date: Date) {
  const year = date.getFullYear();
  const month = `${date.getMonth() + 1}`.padStart(2, '0');
  const day = `${date.getDate()}`.padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/** YYYY-MM-DD 문자열을 로컬 Date 로 파싱 (웹 날짜 입력용) */
function parseDateOnly(text: string): Date | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text.trim());
  if (!match) {
    return null;
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const next = new Date(year, month - 1, day);
  if (Number.isNaN(next.getTime())) {
    return null;
  }
  return next;
}

export default function RoleManagementScreen() {
  const { refreshUserRole } = useAuth();
  const [members, setMembers] = useState<MemberRow[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);

  // —— 직분 변경 모달 상태 ——
  const [isChangeModalVisible, setIsChangeModalVisible] = useState(false);
  const [selectedMember, setSelectedMember] = useState<MemberRow | null>(null);
  const [selectedRole, setSelectedRole] = useState<ChurchRole>('member');
  const [appointedAt, setAppointedAt] = useState(new Date());
  const [showDatePicker, setShowDatePicker] = useState(false);
  const [notes, setNotes] = useState('');
  /** 웹 날짜 입력 중 임시 문자열 (타이핑 중 깨짐 방지) */
  const [webDateText, setWebDateText] = useState('');

  // —— 직분 이력 모달 상태 ——
  const [isHistoryModalVisible, setIsHistoryModalVisible] = useState(false);
  const [historyMember, setHistoryMember] = useState<MemberRow | null>(null);
  const [historyRows, setHistoryRows] = useState<RoleHistoryRow[]>([]);
  const [isHistoryLoading, setIsHistoryLoading] = useState(false);

  /** members + member_roles(is_current) 를 합쳐 목록을 만듭니다. */
  const loadMembers = useCallback(async () => {
    setIsLoading(true);

    try {
      const [{ data: memberData, error: memberError }, { data: roleData, error: roleError }] =
        await Promise.all([
          supabase
            .from('members')
            .select('id, display_name, role')
            .order('display_name', { ascending: true }),
          supabase
            .from('member_roles')
            .select('member_id, church_role, is_current')
            .eq('is_current', true),
        ]);

      if (memberError) {
        throw memberError;
      }
      if (roleError) {
        throw roleError;
      }

      // member_id → 현재 church_role
      const currentByMember = new Map<string, ChurchRole>();
      for (const row of roleData ?? []) {
        const memberId = row.member_id as string;
        const churchRole = row.church_role as string;
        if (isChurchRole(churchRole) && !currentByMember.has(memberId)) {
          currentByMember.set(memberId, churchRole);
        }
      }

      const nextMembers: MemberRow[] = (memberData ?? []).map((row) => {
        const memberRole = isChurchRole(row.role as string | null)
          ? (row.role as ChurchRole)
          : null;
        // 조건 2: is_current 행이 없으면 화면에는 '미지정' (members.role 로 표시하지 않음)
        const currentRole = currentByMember.get(row.id as string) ?? null;

        return {
          id: row.id as string,
          displayName: (row.display_name as string)?.trim() || '이름 없음',
          memberRole,
          currentRole,
        };
      });

      setMembers(nextMembers);
    } catch (error) {
      showAlert('직분 관리 오류', getErrorMessage(error, '성도 목록을 불러오지 못했습니다.'));
    } finally {
      setIsLoading(false);
    }
  }, []);

  // 화면에 들어올 때마다 최신 목록 갱신
  useFocusEffect(
    useCallback(() => {
      loadMembers();
    }, [loadMembers])
  );

  const memberCountLabel = useMemo(() => `${members.length}명`, [members.length]);

  /** '직분 변경' 버튼 → 모달 열기 (임명일은 오늘, 현재 직분 선택 상태) */
  function openChangeModal(member: MemberRow) {
    setSelectedMember(member);
    // 목록 표시용 currentRole이 없으면 members.role → 그래도 없으면 성도
    setSelectedRole(member.currentRole ?? member.memberRole ?? 'member');
    const today = new Date();
    setAppointedAt(today);
    setWebDateText(toDateOnly(today));
    setNotes('');
    setShowDatePicker(false);
    setIsChangeModalVisible(true);
  }

  function handleDateChange(event: DateTimePickerEvent, selected?: Date) {
    if (Platform.OS === 'android') {
      setShowDatePicker(false);
    }

    if (event.type === 'dismissed') {
      return;
    }

    if (selected) {
      setAppointedAt(selected);
      setWebDateText(toDateOnly(selected));
    }

    if (Platform.OS === 'ios' && event.type === 'set') {
      setShowDatePicker(false);
    }
  }

  /**
   * 저장 순서 (조건 3):
   * 1) 기존 is_current=true → false
   * 2) 새 직분 INSERT (is_current=true)
   * 3) members.role UPDATE
   */
  async function handleSaveRoleChange() {
    if (!selectedMember) {
      return;
    }

    setIsSaving(true);

    try {
      // 1) 기존 현재 직분 종료
      const { error: clearError } = await supabase
        .from('member_roles')
        .update({ is_current: false })
        .eq('member_id', selectedMember.id)
        .eq('is_current', true);

      if (clearError) {
        throw clearError;
      }

      // 2) 새 직분 INSERT
      const { error: insertError } = await supabase.from('member_roles').insert({
        member_id: selectedMember.id,
        church_role: selectedRole,
        appointed_at: toDateOnly(appointedAt),
        notes: notes.trim() || null,
        is_current: true,
      });

      if (insertError) {
        throw insertError;
      }

      // 3) members.role 동기화
      const { error: memberError } = await supabase
        .from('members')
        .update({ role: selectedRole })
        .eq('id', selectedMember.id);

      if (memberError) {
        throw memberError;
      }

      setIsChangeModalVisible(false);
      await loadMembers();
      // 본인 직분이 바뀌었을 수 있으므로 전역 userRole 갱신
      await refreshUserRole();
      showAlert('저장 완료', `${selectedMember.displayName}님의 직분이 변경되었습니다.`);
    } catch (error) {
      showAlert('저장 오류', getErrorMessage(error, '직분을 저장하지 못했습니다.'));
    } finally {
      setIsSaving(false);
    }
  }

  /** 롱프레스 / '이력' 버튼 → 해당 성도의 member_roles 전체 (날짜 내림차순) */
  async function openHistoryModal(member: MemberRow) {
    setHistoryMember(member);
    setIsHistoryModalVisible(true);
    setIsHistoryLoading(true);
    setHistoryRows([]);

    try {
      const { data, error } = await supabase
        .from('member_roles')
        .select('id, church_role, appointed_at, notes, is_current')
        .eq('member_id', member.id)
        .order('appointed_at', { ascending: false })
        .order('created_at', { ascending: false });

      if (error) {
        throw error;
      }

      setHistoryRows(
        (data ?? []).map((row) => ({
          id: row.id as string,
          churchRole: isChurchRole(row.church_role as string)
            ? (row.church_role as ChurchRole)
            : 'member',
          appointedAt: (row.appointed_at as string) ?? '',
          notes: (row.notes as string | null) ?? null,
          isCurrent: Boolean(row.is_current),
        }))
      );
    } catch (error) {
      showAlert('이력 오류', getErrorMessage(error, '직분 이력을 불러오지 못했습니다.'));
    } finally {
      setIsHistoryLoading(false);
    }
  }

  return (
    <SafeAreaView style={styles.safeArea}>
      <View style={styles.header}>
        <Pressable onPress={() => router.back()} style={styles.backChip}>
          <Text style={styles.backChipText}>← 더보기</Text>
        </Pressable>
        <Text style={styles.eyebrow}>ROLES</Text>
        <Text style={styles.title}>직분 관리</Text>
        <Text style={styles.description}>
          성도의 직분을 임명하고 이력을 남깁니다. 행을 길게 누르면 이력을 볼 수 있습니다.
          {Platform.OS === 'web' ? ' (웹에서는 ‘이력’ 버튼을 눌러주세요.)' : ''}
        </Text>
        <Text style={styles.countLabel}>성도 {memberCountLabel}</Text>
      </View>

      {isLoading ? (
        <View style={styles.centerBox}>
          <ActivityIndicator color={colors.gold} size="large" />
          <Text style={styles.centerHint}>성도 목록을 불러오는 중입니다...</Text>
        </View>
      ) : members.length === 0 ? (
        <View style={styles.centerBox}>
          <Text style={styles.emptyTitle}>등록된 성도가 없습니다</Text>
          <Text style={styles.centerHint}>목장 상세에서 성도를 먼저 추가해주세요.</Text>
        </View>
      ) : (
        <ScrollView
          contentContainerStyle={styles.listContent}
          showsVerticalScrollIndicator={false}
        >
          {members.map((member) => {
            const badgeRole = member.currentRole;
            // 미지정이면 회색(member) 배지 스타일 + '미지정' 라벨
            const badge = badgeRole ? ROLE_BADGE[badgeRole] : ROLE_BADGE.member;

            return (
              <Pressable
                key={member.id}
                onLongPress={() => openHistoryModal(member)}
                delayLongPress={350}
                style={({ pressed }) => [styles.memberCard, pressed ? styles.pressed : null]}
              >
                <View style={styles.memberMain}>
                  {/* 성도 이름 (굵게) */}
                  <Text style={styles.memberName}>{member.displayName}</Text>
                  <View style={[styles.roleBadge, { backgroundColor: badge.background }]}>
                    <Text style={[styles.roleBadgeText, { color: badge.text }]}>
                      {roleLabel(badgeRole)}
                    </Text>
                  </View>
                </View>

                <View style={styles.memberActions}>
                  {/* 웹에서는 롱프레스 대신 명시적 '이력' 버튼 */}
                  {Platform.OS === 'web' ? (
                    <Pressable
                      onPress={() => openHistoryModal(member)}
                      style={styles.historyChip}
                      hitSlop={6}
                    >
                      <Text style={styles.historyChipText}>이력</Text>
                    </Pressable>
                  ) : null}

                  <Pressable
                    onPress={() => openChangeModal(member)}
                    style={styles.changeButton}
                    hitSlop={6}
                  >
                    <Text style={styles.changeButtonText}>직분 변경</Text>
                  </Pressable>
                </View>
              </Pressable>
            );
          })}
        </ScrollView>
      )}

      {/* ========== 직분 변경 모달 ========== */}
      <Modal
        visible={isChangeModalVisible}
        animationType="slide"
        transparent
        onRequestClose={() => !isSaving && setIsChangeModalVisible(false)}
      >
        <View style={styles.modalBackdrop}>
          <ScrollView
            contentContainerStyle={styles.modalScroll}
            keyboardShouldPersistTaps="handled"
          >
            <View style={styles.modalCard}>
              <Text style={styles.modalTitle}>직분 변경</Text>
              <Text style={styles.modalMemberName}>{selectedMember?.displayName}</Text>

              <Text style={styles.fieldLabel}>직분 선택</Text>
              <View style={styles.roleGrid}>
                {ROLE_OPTIONS.map((option) => {
                  const selected = selectedRole === option.value;
                  const badge = ROLE_BADGE[option.value];

                  return (
                    <Pressable
                      key={option.value}
                      onPress={() => setSelectedRole(option.value)}
                      style={[
                        styles.roleOption,
                        { borderColor: selected ? badge.text : colors.line },
                        selected ? { backgroundColor: badge.background } : null,
                      ]}
                    >
                      <Text
                        style={[
                          styles.roleOptionText,
                          { color: selected ? badge.text : colors.ink },
                        ]}
                      >
                        {option.label}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>

              <Text style={styles.fieldLabel}>임명 날짜</Text>
              {Platform.OS === 'web' ? (
                <TextInput
                  value={webDateText}
                  onChangeText={(text) => {
                    setWebDateText(text);
                    const parsed = parseDateOnly(text);
                    if (parsed) {
                      setAppointedAt(parsed);
                    }
                  }}
                  placeholder="YYYY-MM-DD"
                  placeholderTextColor={colors.softMuted}
                  style={styles.input}
                />
              ) : (
                <>
                  <Pressable
                    onPress={() => setShowDatePicker(true)}
                    style={styles.dateButton}
                  >
                    <Text style={styles.dateButtonText}>{formatDateKo(appointedAt)}</Text>
                  </Pressable>
                  {showDatePicker ? (
                    <DateTimePicker
                      value={appointedAt}
                      mode="date"
                      display={Platform.OS === 'ios' ? 'spinner' : 'default'}
                      onChange={handleDateChange}
                      locale="ko-KR"
                    />
                  ) : null}
                  {Platform.OS === 'ios' && showDatePicker ? (
                    <Pressable
                      onPress={() => setShowDatePicker(false)}
                      style={styles.dateDoneButton}
                    >
                      <Text style={styles.dateDoneButtonText}>날짜 선택 완료</Text>
                    </Pressable>
                  ) : null}
                </>
              )}

              <Text style={styles.fieldLabel}>메모 (선택)</Text>
              <TextInput
                value={notes}
                onChangeText={setNotes}
                placeholder="임명 사유나 메모"
                placeholderTextColor={colors.softMuted}
                style={[styles.input, styles.notesInput]}
                multiline
              />

              <View style={styles.modalActions}>
                <Pressable
                  disabled={isSaving}
                  onPress={() => setIsChangeModalVisible(false)}
                  style={[styles.modalButton, styles.modalButtonGhost]}
                >
                  <Text style={styles.modalButtonGhostText}>취소</Text>
                </Pressable>
                <Pressable
                  disabled={isSaving}
                  onPress={handleSaveRoleChange}
                  style={[
                    styles.modalButton,
                    styles.modalButtonPrimary,
                    isSaving ? styles.disabled : null,
                  ]}
                >
                  {isSaving ? (
                    <ActivityIndicator color={colors.white} />
                  ) : (
                    <Text style={styles.modalButtonPrimaryText}>저장</Text>
                  )}
                </Pressable>
              </View>
            </View>
          </ScrollView>
        </View>
      </Modal>

      {/* ========== 직분 이력 모달 ========== */}
      <Modal
        visible={isHistoryModalVisible}
        animationType="slide"
        transparent
        onRequestClose={() => setIsHistoryModalVisible(false)}
      >
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>직분 이력</Text>
            <Text style={styles.modalMemberName}>{historyMember?.displayName}</Text>

            {isHistoryLoading ? (
              <View style={styles.historyLoading}>
                <ActivityIndicator color={colors.gold} />
              </View>
            ) : historyRows.length === 0 ? (
              <Text style={styles.historyEmpty}>아직 직분 이력이 없습니다.</Text>
            ) : (
              <ScrollView style={styles.historyScroll} showsVerticalScrollIndicator={false}>
                {historyRows.map((row) => {
                  const badge = ROLE_BADGE[row.churchRole];
                  return (
                    <View key={row.id} style={styles.historyRow}>
                      <View style={styles.historyTop}>
                        {/* 현재 직분은 굵게 + '현재' 표시 */}
                        <Text
                          style={[
                            styles.historyRole,
                            row.isCurrent ? styles.historyRoleCurrent : null,
                          ]}
                        >
                          {roleLabel(row.churchRole)}
                          {row.isCurrent ? ' · 현재' : ''}
                        </Text>
                        <View style={[styles.roleBadge, { backgroundColor: badge.background }]}>
                          <Text style={[styles.roleBadgeText, { color: badge.text }]}>
                            {roleLabel(row.churchRole)}
                          </Text>
                        </View>
                      </View>
                      <Text style={styles.historyDate}>{formatDateKo(row.appointedAt)}</Text>
                      {row.notes ? (
                        <Text style={styles.historyNotes}>{row.notes}</Text>
                      ) : null}
                    </View>
                  );
                })}
              </ScrollView>
            )}

            <Pressable
              onPress={() => setIsHistoryModalVisible(false)}
              style={[styles.modalButton, styles.modalButtonPrimary, styles.historyClose]}
            >
              <Text style={styles.modalButtonPrimaryText}>닫기</Text>
            </Pressable>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: colors.paper,
  },
  header: {
    paddingHorizontal: 18,
    paddingTop: 8,
    paddingBottom: 10,
  },
  backChip: {
    alignSelf: 'flex-start',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.white,
    paddingHorizontal: 12,
    paddingVertical: 8,
    marginBottom: 12,
  },
  backChipText: {
    color: colors.ink,
    fontSize: 13,
    fontWeight: '800',
  },
  eyebrow: {
    color: colors.gold,
    fontSize: 12,
    fontWeight: '900',
    letterSpacing: 1.8,
    marginBottom: 6,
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
  countLabel: {
    marginTop: 10,
    color: colors.ink,
    fontSize: 13,
    fontWeight: '800',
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
    lineHeight: 21,
  },
  emptyTitle: {
    color: colors.ink,
    fontSize: 18,
    fontWeight: '800',
    textAlign: 'center',
  },
  listContent: {
    paddingHorizontal: 18,
    paddingBottom: 40,
    gap: 10,
  },
  memberCard: {
    backgroundColor: colors.white,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: colors.line,
    paddingHorizontal: 14,
    paddingVertical: 14,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  memberMain: {
    flex: 1,
    minWidth: 0,
    gap: 8,
  },
  memberName: {
    color: colors.ink,
    fontSize: 16,
    fontWeight: '900',
  },
  roleBadge: {
    alignSelf: 'flex-start',
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  roleBadgeText: {
    fontSize: 12,
    fontWeight: '800',
  },
  memberActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  historyChip: {
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: '#fbfaf7',
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  historyChipText: {
    color: colors.ink,
    fontSize: 12,
    fontWeight: '800',
  },
  changeButton: {
    borderRadius: 12,
    backgroundColor: colors.ink,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  changeButtonText: {
    color: colors.white,
    fontSize: 12,
    fontWeight: '900',
  },
  pressed: {
    opacity: 0.92,
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(26,31,46,0.45)',
    justifyContent: 'flex-end',
  },
  modalScroll: {
    flexGrow: 1,
    justifyContent: 'flex-end',
  },
  modalCard: {
    backgroundColor: colors.white,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    paddingHorizontal: 18,
    paddingTop: 20,
    paddingBottom: 28,
    maxHeight: '92%',
  },
  modalTitle: {
    color: colors.ink,
    fontSize: 20,
    fontWeight: '900',
  },
  modalMemberName: {
    marginTop: 6,
    marginBottom: 16,
    color: colors.green,
    fontSize: 16,
    fontWeight: '800',
  },
  fieldLabel: {
    color: colors.muted,
    fontSize: 12,
    fontWeight: '900',
    letterSpacing: 0.4,
    marginBottom: 8,
    marginTop: 4,
  },
  roleGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginBottom: 12,
  },
  roleOption: {
    borderWidth: 1.5,
    borderRadius: 14,
    paddingHorizontal: 12,
    paddingVertical: 10,
    minWidth: '45%',
    flexGrow: 1,
  },
  roleOptionText: {
    fontSize: 14,
    fontWeight: '800',
    textAlign: 'center',
  },
  input: {
    minHeight: 48,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: '#fbfaf7',
    paddingHorizontal: 14,
    color: colors.ink,
    fontSize: 14,
    marginBottom: 12,
  },
  notesInput: {
    minHeight: 80,
    textAlignVertical: 'top',
    paddingTop: 12,
  },
  dateButton: {
    minHeight: 48,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: '#fbfaf7',
    paddingHorizontal: 14,
    justifyContent: 'center',
    marginBottom: 12,
  },
  dateButtonText: {
    color: colors.ink,
    fontSize: 14,
    fontWeight: '700',
  },
  dateDoneButton: {
    alignSelf: 'flex-end',
    marginBottom: 10,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  dateDoneButtonText: {
    color: colors.green,
    fontSize: 13,
    fontWeight: '800',
  },
  modalActions: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 8,
  },
  modalButton: {
    flex: 1,
    minHeight: 50,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalButtonGhost: {
    backgroundColor: '#fbfaf7',
    borderWidth: 1,
    borderColor: colors.line,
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
    fontWeight: '900',
  },
  disabled: {
    opacity: 0.55,
  },
  historyLoading: {
    paddingVertical: 28,
    alignItems: 'center',
  },
  historyEmpty: {
    color: colors.muted,
    fontSize: 14,
    lineHeight: 21,
    paddingVertical: 16,
  },
  historyScroll: {
    maxHeight: 360,
  },
  historyRow: {
    paddingVertical: 12,
    borderTopWidth: 1,
    borderTopColor: colors.line,
  },
  historyTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  historyRole: {
    flex: 1,
    color: colors.ink,
    fontSize: 15,
    fontWeight: '700',
  },
  historyRoleCurrent: {
    fontWeight: '900',
  },
  historyDate: {
    marginTop: 4,
    color: colors.muted,
    fontSize: 12,
    fontWeight: '600',
  },
  historyNotes: {
    marginTop: 6,
    color: '#3c4254',
    fontSize: 13,
    lineHeight: 19,
  },
  historyClose: {
    marginTop: 16,
    flex: 0,
  },
});
