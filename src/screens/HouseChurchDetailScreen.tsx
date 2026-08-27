// src/screens/HouseChurchDetailScreen.tsx
// 목장(가정교회) 상세 화면입니다.
// - 목장 기본 정보 조회/수정
// - 목장원 명단 추가·역할 변경·제거
// - 최근 모임 기록 3건 표시 + 기록하기 이동
// - 모체/자녀 목장 표시 + 분가(재생산)
// - 지도용 위치 등록 (GPS / 주소 → Geocoding)

import * as Location from 'expo-location';
import { useFocusEffect, useLocalSearchParams, router, type Href } from 'expo-router';
import { useCallback, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { hasFeature } from '@/config/features';
import { useLanguage, type Language } from '@/contexts/LanguageContext';
import { useRequireFeature } from '@/hooks/use-require-feature';
import { resolveAdminArea, type ThailandAdminArea } from '@/lib/geoLookup';
import { supabase } from '@/lib/supabase';

type GrowthStage = 'seed' | 'sprout' | 'tree' | 'minister';
type MemberRole = 'leader' | 'co_leader' | 'member';

type HouseChurch = {
  id: string;
  name: string;
  meeting_day: string | null;
  meeting_time: string | null;
  location_address: string | null;
  latitude: number | null;
  longitude: number | null;
  amp_code: string | null;
  amp_th: string | null;
  amp_en: string | null;
  pro_code: string | null;
  pro_th: string | null;
  pro_en: string | null;
  parent_house_church_id: string | null;
  created_at: string | null;
};

type ChildChurch = {
  id: string;
  name: string;
  createdAt: string | null;
  memberCount: number;
};

type Member = {
  id: string;
  display_name: string;
  role: MemberRole;
  growth_stage: GrowthStage;
  user_id: string | null;
};

type MeetingLog = {
  id: string;
  meeting_date: string;
  attendee_count: number | null;
  prayer_requests: string | null;
};

const MEETING_DAYS = ['월', '화', '수', '목', '금', '토', '일'] as const;

/** DB에 저장되는 한글 요일 코드 → 화면 표시용 번역 키 (저장값은 바꾸지 않음) */
const MEETING_DAY_I18N_KEYS: Record<(typeof MEETING_DAYS)[number], string> = {
  월: 'house_church_detail.day_mon',
  화: 'house_church_detail.day_tue',
  수: 'house_church_detail.day_wed',
  목: 'house_church_detail.day_thu',
  금: 'house_church_detail.day_fri',
  토: 'house_church_detail.day_sat',
  일: 'house_church_detail.day_sun',
};

const ROLE_I18N_KEYS: Record<MemberRole, string> = {
  leader: 'house_church_detail.role_leader',
  co_leader: 'house_church_detail.role_co_leader',
  member: 'house_church_detail.role_member',
};

const GROWTH_I18N_KEYS: Record<GrowthStage, string> = {
  seed: 'house_church_detail.growth_seed',
  sprout: 'house_church_detail.growth_sprout',
  tree: 'house_church_detail.growth_tree',
  minister: 'house_church_detail.growth_minister',
};

const GROWTH_META: Record<
  GrowthStage,
  { emoji: string; background: string; text: string }
> = {
  seed: { emoji: '🌱', background: '#e8f5d8', text: '#4a7c23' },
  sprout: { emoji: '🌿', background: '#d8f0e2', text: '#1f7a4d' },
  tree: { emoji: '🌳', background: '#c8e6d0', text: '#145c38' },
  minister: { emoji: '⭐', background: '#f7e8b8', text: '#8a6a12' },
};

const UI_DATE_LOCALES: Record<Language, string> = {
  ko: 'ko-KR',
  en: 'en-US',
  th: 'th-TH',
  hi: 'hi-IN',
};

function interpolate(template: string, vars: Record<string, string | number>) {
  return Object.entries(vars).reduce(
    (acc, [key, value]) => acc.split(`{{${key}}}`).join(String(value)),
    template
  );
}

/** 분가 시 지도 핀은 복사하지 않고, 지역 통계용 행정구역만 모체에서 가져옵니다. */
function inheritAdminAreaFromParent(church: HouseChurch): ThailandAdminArea | null {
  const existingCode = church.amp_code?.trim();
  if (existingCode) {
    return {
      amp_code: existingCode,
      amp_th: church.amp_th?.trim() ?? '',
      amp_en: church.amp_en?.trim() ?? '',
      pro_code: church.pro_code?.trim() ?? '',
      pro_th: church.pro_th?.trim() ?? '',
      pro_en: church.pro_en?.trim() ?? '',
    };
  }

  if (church.latitude != null && church.longitude != null) {
    return resolveAdminArea(church.latitude, church.longitude);
  }

  return null;
}

function isMeetingDay(value: string | null): value is (typeof MEETING_DAYS)[number] {
  return value != null && MEETING_DAYS.includes(value as (typeof MEETING_DAYS)[number]);
}

const colors = {
  paper: '#f4f1ea',
  white: '#ffffff',
  ink: '#1a1f2e',
  muted: '#6b7180',
  softMuted: '#8a90a0',
  gold: '#d4a843',
  green: '#2f9e6e',
  danger: '#d84848',
  line: 'rgba(26,31,46,0.08)',
  shadow: '#000000',
};

export default function HouseChurchDetailScreen() {
  useRequireFeature('houseChurchDetail');
  const { language, t } = useLanguage();
  const { id } = useLocalSearchParams<{ id: string }>();
  const houseChurchId = typeof id === 'string' ? id : id?.[0];

  const [church, setChurch] = useState<HouseChurch | null>(null);
  const [members, setMembers] = useState<Member[]>([]);
  const [meetingLogs, setMeetingLogs] = useState<MeetingLog[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);

  // 목장 편집 모달
  const [isEditModalVisible, setIsEditModalVisible] = useState(false);
  const [editName, setEditName] = useState('');
  const [editDay, setEditDay] = useState<(typeof MEETING_DAYS)[number] | null>(null);
  const [editTime, setEditTime] = useState('');
  const [editLocation, setEditLocation] = useState('');

  // 성도 추가 모달
  const [isAddMemberModalVisible, setIsAddMemberModalVisible] = useState(false);
  const [memberName, setMemberName] = useState('');
  const [memberRole, setMemberRole] = useState<'member' | 'co_leader'>('member');
  const [memberStage, setMemberStage] = useState<GrowthStage>('seed');

  // 모체/자녀 목장 + 분가 모달
  const [parentChurchName, setParentChurchName] = useState<string | null>(null);
  const [childChurches, setChildChurches] = useState<ChildChurch[]>([]);
  const [isBranchModalVisible, setIsBranchModalVisible] = useState(false);
  const [branchName, setBranchName] = useState('');
  const [branchLeaderName, setBranchLeaderName] = useState('');
  const [branchDay, setBranchDay] = useState<(typeof MEETING_DAYS)[number] | null>(null);
  const [branchTime, setBranchTime] = useState('');
  const [branchLocation, setBranchLocation] = useState('');

  // 지도 위치 등록 모달 (GPS / 주소 지오코딩)
  const [isLocationModalVisible, setIsLocationModalVisible] = useState(false);
  const [geocodeAddress, setGeocodeAddress] = useState('');
  const [isSavingLocation, setIsSavingLocation] = useState(false);

  const loadDetail = useCallback(async () => {
    if (!houseChurchId) {
      setIsLoading(false);
      return;
    }

    setIsLoading(true);

    try {
      const [{ data: churchData, error: churchError }, { data: memberData, error: memberError }, { data: logData, error: logError }] =
        await Promise.all([
          supabase
            .from('house_churches')
            .select(
              'id, name, meeting_day, meeting_time, location_address, latitude, longitude, amp_code, amp_th, amp_en, pro_code, pro_th, pro_en, parent_house_church_id, created_at'
            )
            .eq('id', houseChurchId)
            .maybeSingle(),
          supabase
            .from('members')
            .select('id, display_name, role, growth_stage, user_id')
            .eq('house_church_id', houseChurchId)
            .order('created_at', { ascending: true }),
          supabase
            .from('meeting_logs')
            .select('id, meeting_date, attendee_count, prayer_requests')
            .eq('house_church_id', houseChurchId)
            .order('meeting_date', { ascending: false })
            .limit(3),
        ]);

      if (churchError) {
        throw churchError;
      }
      if (memberError) {
        throw memberError;
      }
      if (logError) {
        throw logError;
      }

      if (!churchData) {
        setChurch(null);
        setMembers([]);
        setMeetingLogs([]);
        setParentChurchName(null);
        setChildChurches([]);
        Alert.alert(
          t('house_church_detail.alert_not_found_title'),
          t('house_church_detail.alert_not_found_body')
        );
        return;
      }

      const typedChurch = churchData as HouseChurch;
      setChurch(typedChurch);
      setMembers((memberData ?? []) as Member[]);
      setMeetingLogs((logData ?? []) as MeetingLog[]);

      // 자녀 목장 목록 + 각 목장 인원 수
      const { data: childData, error: childError } = await supabase
        .from('house_churches')
        .select('id, name, created_at')
        .eq('parent_house_church_id', houseChurchId)
        .eq('is_active', true)
        .order('created_at', { ascending: false });

      if (childError) {
        throw childError;
      }

      const childRows = childData ?? [];
      let nextChildren: ChildChurch[] = [];

      if (childRows.length > 0) {
        const childIds = childRows.map((row) => row.id);
        const { data: childMembers, error: childMemberError } = await supabase
          .from('members')
          .select('house_church_id')
          .in('house_church_id', childIds);

        if (childMemberError) {
          throw childMemberError;
        }

        const countByChurch = new Map<string, number>();
        for (const row of childMembers ?? []) {
          const key = row.house_church_id as string;
          countByChurch.set(key, (countByChurch.get(key) ?? 0) + 1);
        }

        nextChildren = childRows.map((row) => ({
          id: row.id as string,
          name: row.name as string,
          createdAt: (row.created_at as string | null) ?? null,
          memberCount: countByChurch.get(row.id as string) ?? 0,
        }));
      }

      setChildChurches(nextChildren);

      // 모체 목장 이름
      if (typedChurch.parent_house_church_id) {
        const { data: parentData, error: parentError } = await supabase
          .from('house_churches')
          .select('name')
          .eq('id', typedChurch.parent_house_church_id)
          .maybeSingle();

        if (parentError) {
          throw parentError;
        }

        setParentChurchName(parentData?.name?.trim() || null);
      } else {
        setParentChurchName(null);
      }
    } catch (error) {
      const message =
        error instanceof Error ? error.message : t('house_church_detail.alert_load_error_fallback');
      Alert.alert(t('house_church_detail.alert_load_error_title'), message);
    } finally {
      setIsLoading(false);
    }
  }, [houseChurchId, t]);

  useFocusEffect(
    useCallback(() => {
      loadDetail();
    }, [loadDetail])
  );

  function openEditModal() {
    if (!church) {
      return;
    }

    setEditName(church.name);
    setEditDay(
      MEETING_DAYS.includes(church.meeting_day as (typeof MEETING_DAYS)[number])
        ? (church.meeting_day as (typeof MEETING_DAYS)[number])
        : null
    );
    setEditTime(church.meeting_time ?? '');
    setEditLocation(church.location_address ?? '');
    setIsEditModalVisible(true);
  }

  async function handleSaveChurchEdit() {
    if (!houseChurchId) {
      return;
    }

    const trimmedName = editName.trim();
    if (!trimmedName) {
      Alert.alert(
        t('house_church_detail.alert_input_required_title'),
        t('house_church_detail.alert_name_required')
      );
      return;
    }

    setIsSaving(true);

    try {
      const { error } = await supabase
        .from('house_churches')
        .update({
          name: trimmedName,
          meeting_day: editDay,
          meeting_time: editTime.trim() || null,
          location_address: editLocation.trim() || null,
          updated_at: new Date().toISOString(),
        })
        .eq('id', houseChurchId);

      if (error) {
        throw error;
      }

      setIsEditModalVisible(false);
      await loadDetail();
    } catch (error) {
      const message =
        error instanceof Error ? error.message : t('house_church_detail.alert_save_error_fallback');
      Alert.alert(t('house_church_detail.alert_save_error_title'), message);
    } finally {
      setIsSaving(false);
    }
  }

  function openLocationModal() {
    setGeocodeAddress(church?.location_address?.trim() || '');
    setIsLocationModalVisible(true);
  }

  /** house_churches 좌표 + 행정구역(amp_code) 업데이트. 위경도는 항상 저장하고, 군 매칭이 없으면 amp_* 는 null */
  async function saveChurchCoordinates(
    latitude: number,
    longitude: number,
    address?: string | null
  ): Promise<ThailandAdminArea | null> {
    if (!houseChurchId) {
      return null;
    }

    const adminArea = resolveAdminArea(latitude, longitude);

    const payload: {
      latitude: number;
      longitude: number;
      updated_at: string;
      amp_code: string | null;
      amp_th: string | null;
      amp_en: string | null;
      pro_code: string | null;
      pro_th: string | null;
      pro_en: string | null;
      location_address?: string;
    } = {
      latitude,
      longitude,
      updated_at: new Date().toISOString(),
      amp_code: adminArea?.amp_code ?? null,
      amp_th: adminArea?.amp_th ?? null,
      amp_en: adminArea?.amp_en ?? null,
      pro_code: adminArea?.pro_code ?? null,
      pro_th: adminArea?.pro_th ?? null,
      pro_en: adminArea?.pro_en ?? null,
    };

    const trimmedAddress = address?.trim();
    if (trimmedAddress) {
      payload.location_address = trimmedAddress;
    }

    const { error } = await supabase.from('house_churches').update(payload).eq('id', houseChurchId);

    if (error) {
      throw error;
    }

    return adminArea;
  }

  /** 현재 GPS로 목장 위치 등록 */
  async function handleRegisterGpsLocation() {
    setIsSavingLocation(true);

    try {
      const { status } = await Location.requestForegroundPermissionsAsync();

      if (status !== 'granted') {
        Alert.alert(
          t('house_church_detail.alert_location_permission_title'),
          t('house_church_detail.alert_location_permission_body')
        );
        return;
      }

      const location = await Location.getCurrentPositionAsync({
        accuracy: Location.Accuracy.Balanced,
      });

      const adminArea = await saveChurchCoordinates(
        location.coords.latitude,
        location.coords.longitude
      );
      setIsLocationModalVisible(false);
      await loadDetail();
      if (adminArea) {
        Alert.alert(
          t('house_church_detail.alert_location_saved_title'),
          t('house_church_detail.alert_gps_saved_body')
        );
      } else {
        Alert.alert(t('map.area_not_covered'), t('map.area_not_covered_hint'));
      }
    } catch (error) {
      const message =
        error instanceof Error ? error.message : t('house_church_detail.alert_gps_error_fallback');
      Alert.alert(t('house_church_detail.alert_location_error_title'), message);
    } finally {
      setIsSavingLocation(false);
    }
  }

  /** 주소 → Google Geocoding API → 좌표 저장 */
  async function handleGeocodeAndSave() {
    const trimmed = geocodeAddress.trim();

    if (!trimmed) {
      Alert.alert(
        t('house_church_detail.alert_input_required_title'),
        t('house_church_detail.alert_address_required')
      );
      return;
    }

    const apiKey = process.env.EXPO_PUBLIC_GOOGLE_MAPS_API_KEY;

    if (!apiKey) {
      Alert.alert(
        t('house_church_detail.alert_api_key_title'),
        t('house_church_detail.alert_api_key_body')
      );
      return;
    }

    setIsSavingLocation(true);

    try {
      const url = `https://maps.googleapis.com/maps/api/geocode/json?address=${encodeURIComponent(
        trimmed
      )}&key=${apiKey}`;
      const response = await fetch(url);
      const json = (await response.json()) as {
        status: string;
        error_message?: string;
        results?: Array<{
          formatted_address?: string;
          geometry?: { location?: { lat: number; lng: number } };
        }>;
      };

      if (json.status !== 'OK' || !json.results?.[0]?.geometry?.location) {
        throw new Error(json.error_message || t('house_church_detail.geocode_failed'));
      }

      const { lat, lng } = json.results[0].geometry.location;
      const formatted = json.results[0].formatted_address ?? trimmed;

      const adminArea = await saveChurchCoordinates(lat, lng, formatted);
      setIsLocationModalVisible(false);
      await loadDetail();
      if (adminArea) {
        Alert.alert(
          t('house_church_detail.alert_location_saved_title'),
          t('house_church_detail.alert_geocode_saved_body')
        );
      } else {
        Alert.alert(t('map.area_not_covered'), t('map.area_not_covered_hint'));
      }
    } catch (error) {
      const message =
        error instanceof Error ? error.message : t('house_church_detail.alert_geocode_error_fallback');
      Alert.alert(t('house_church_detail.alert_geocode_error_title'), message);
    } finally {
      setIsSavingLocation(false);
    }
  }

  function openAddMemberModal() {
    setMemberName('');
    setMemberRole('member');
    setMemberStage('seed');
    setIsAddMemberModalVisible(true);
  }

  function openBranchModal() {
    setBranchName('');
    setBranchLeaderName('');
    setBranchDay(null);
    setBranchTime('');
    setBranchLocation('');
    setIsBranchModalVisible(true);
  }

  async function handleCreateBranch() {
    if (!houseChurchId || !church) {
      return;
    }

    const trimmedName = branchName.trim();
    const trimmedLeader = branchLeaderName.trim();

    if (!trimmedName) {
      Alert.alert(
        t('house_church_detail.alert_input_required_title'),
        t('house_church_detail.alert_branch_name_required')
      );
      return;
    }

    if (!trimmedLeader) {
      Alert.alert(
        t('house_church_detail.alert_input_required_title'),
        t('house_church_detail.alert_branch_leader_required')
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

      // 1) 자녀 목장 생성 — 위경도는 복사하지 않고 행정구역만 모체에서 상속
      const adminArea = inheritAdminAreaFromParent(church);

      const { data: createdChurch, error: insertError } = await supabase
        .from('house_churches')
        .insert({
          name: trimmedName,
          meeting_day: branchDay,
          meeting_time: branchTime.trim() || null,
          location_address: branchLocation.trim() || null,
          parent_house_church_id: houseChurchId,
          leader_id: user?.id ?? null,
          is_active: true,
          amp_code: adminArea?.amp_code ?? null,
          amp_th: adminArea?.amp_th || null,
          amp_en: adminArea?.amp_en || null,
          pro_code: adminArea?.pro_code || null,
          pro_th: adminArea?.pro_th || null,
          pro_en: adminArea?.pro_en || null,
        })
        .select('id')
        .single();

      if (insertError) {
        throw insertError;
      }

      if (!createdChurch?.id) {
        throw new Error(t('house_church_detail.branch_id_missing'));
      }

      // 2) 새 목장을 목자로 members에 등록
      const { error: memberError } = await supabase.from('members').insert({
        house_church_id: createdChurch.id,
        display_name: trimmedLeader,
        role: 'leader',
        growth_stage: 'minister',
        user_id: user?.id ?? null,
      });

      if (memberError) {
        throw memberError;
      }

      setIsBranchModalVisible(false);
      await loadDetail();
      Alert.alert(
        t('house_church_detail.alert_branch_done_title'),
        interpolate(t('house_church_detail.alert_branch_done_body'), { name: trimmedName })
      );
    } catch (error) {
      const message =
        error instanceof Error ? error.message : t('house_church_detail.alert_branch_error_fallback');
      Alert.alert(t('house_church_detail.alert_branch_error_title'), message);
    } finally {
      setIsSaving(false);
    }
  }

  async function handleAddMember() {
    if (!houseChurchId) {
      return;
    }

    const trimmedName = memberName.trim();
    if (!trimmedName) {
      Alert.alert(
        t('house_church_detail.alert_input_required_title'),
        t('house_church_detail.alert_member_name_required')
      );
      return;
    }

    setIsSaving(true);

    try {
      const { error } = await supabase.from('members').insert({
        house_church_id: houseChurchId,
        display_name: trimmedName,
        role: memberRole,
        growth_stage: memberStage,
      });

      if (error) {
        throw error;
      }

      setIsAddMemberModalVisible(false);
      await loadDetail();
    } catch (error) {
      const message =
        error instanceof Error ? error.message : t('house_church_detail.alert_add_error_fallback');
      Alert.alert(t('house_church_detail.alert_add_error_title'), message);
    } finally {
      setIsSaving(false);
    }
  }

  function openMemberActions(member: Member) {
    Alert.alert(member.display_name, t('house_church_detail.alert_member_actions_body'), [
      {
        text: t('house_church_detail.action_make_leader'),
        onPress: () => changeMemberRole(member, 'leader'),
      },
      {
        text: t('house_church_detail.action_make_co_leader'),
        onPress: () => changeMemberRole(member, 'co_leader'),
      },
      {
        text: t('house_church_detail.action_remove'),
        style: 'destructive',
        onPress: () => confirmRemoveMember(member),
      },
      { text: t('house_church_detail.cancel'), style: 'cancel' },
    ]);
  }

  function confirmRemoveMember(member: Member) {
    Alert.alert(
      t('house_church_detail.action_remove'),
      interpolate(t('house_church_detail.alert_remove_confirm_body'), {
        name: member.display_name,
      }),
      [
        { text: t('house_church_detail.cancel'), style: 'cancel' },
        {
          text: t('house_church_detail.remove'),
          style: 'destructive',
          onPress: () => removeMember(member),
        },
      ]
    );
  }

  async function removeMember(member: Member) {
    try {
      const { error } = await supabase.from('members').delete().eq('id', member.id);
      if (error) {
        throw error;
      }
      await loadDetail();
    } catch (error) {
      const message =
        error instanceof Error ? error.message : t('house_church_detail.alert_remove_error_fallback');
      Alert.alert(t('house_church_detail.alert_remove_error_title'), message);
    }
  }

  async function changeMemberRole(member: Member, nextRole: MemberRole) {
    if (!houseChurchId) {
      return;
    }

    try {
      // 목자는 목장당 1명: 기존 목자를 성도로 내린 뒤 대상자를 목자로 올립니다.
      if (nextRole === 'leader') {
        const { error: demoteError } = await supabase
          .from('members')
          .update({ role: 'member' })
          .eq('house_church_id', houseChurchId)
          .eq('role', 'leader');

        if (demoteError) {
          throw demoteError;
        }

        // house_churches.leader_id도 가능하면 함께 맞춥니다.
        const { error: churchLeaderError } = await supabase
          .from('house_churches')
          .update({
            leader_id: member.user_id,
            updated_at: new Date().toISOString(),
          })
          .eq('id', houseChurchId);

        if (churchLeaderError) {
          throw churchLeaderError;
        }
      }

      const { error } = await supabase.from('members').update({ role: nextRole }).eq('id', member.id);
      if (error) {
        throw error;
      }

      await loadDetail();
    } catch (error) {
      const message =
        error instanceof Error ? error.message : t('house_church_detail.alert_role_error_fallback');
      Alert.alert(t('house_church_detail.alert_role_error_title'), message);
    }
  }

  function formatMeetingLabel(day: string | null, time: string | null) {
    if (!day && !time) {
      return t('house_church_detail.schedule_unset');
    }

    const dayLabel = isMeetingDay(day) ? t(MEETING_DAY_I18N_KEYS[day]) : day;

    if (dayLabel && time) {
      return interpolate(t('house_church_detail.schedule_day_time'), { day: dayLabel, time });
    }
    if (dayLabel) {
      return dayLabel;
    }
    return time ?? t('house_church_detail.schedule_unset');
  }

  function formatMeetingDate(dateValue: string) {
    const date = new Date(`${dateValue}T00:00:00`);
    if (Number.isNaN(date.getTime())) {
      return dateValue;
    }
    return new Intl.DateTimeFormat(UI_DATE_LOCALES[language], {
      calendar: 'gregory',
      year: 'numeric',
      month: 'long',
      day: 'numeric',
    }).format(date);
  }

  function formatYearMonth(createdAt: string | null) {
    if (!createdAt) {
      return '';
    }

    const date = new Date(createdAt);
    if (Number.isNaN(date.getTime())) {
      return '';
    }

    return new Intl.DateTimeFormat(UI_DATE_LOCALES[language], {
      calendar: 'gregory',
      year: 'numeric',
      month: 'long',
    }).format(date);
  }

  function truncatePrayer(text: string | null) {
    const value = text?.trim();
    if (!value) {
      return t('house_church_detail.no_notes');
    }
    if (value.length <= 40) {
      return value;
    }
    return `${value.slice(0, 40)}...`;
  }

  if (!houseChurchId) {
    return (
      <SafeAreaView style={styles.safeArea}>
        <View style={styles.centerBox}>
          <Text style={styles.emptyTitle}>{t('house_church_detail.missing_id')}</Text>
          <Pressable onPress={() => router.back()} style={styles.backChip}>
            <Text style={styles.backChipText}>{t('house_church_detail.back_to_list')}</Text>
          </Pressable>
        </View>
      </SafeAreaView>
    );
  }

  if (isLoading) {
    return (
      <SafeAreaView style={styles.safeArea}>
        <View style={styles.centerBox}>
          <ActivityIndicator color={colors.gold} size="large" />
          <Text style={styles.centerHint}>{t('house_church_detail.loading')}</Text>
        </View>
      </SafeAreaView>
    );
  }

  if (!church) {
    return (
      <SafeAreaView style={styles.safeArea}>
        <View style={styles.centerBox}>
          <Text style={styles.emptyTitle}>{t('house_church_detail.not_found')}</Text>
          <Pressable onPress={() => router.back()} style={styles.backChip}>
            <Text style={styles.backChipText}>{t('house_church_detail.back_to_list')}</Text>
          </Pressable>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safeArea}>
      <View style={styles.header}>
        <Pressable onPress={() => router.back()} style={styles.backChip}>
          <Text style={styles.backChipText}>{t('house_church_detail.back_list_arrow')}</Text>
        </Pressable>
        <Pressable onPress={openEditModal} style={styles.editChip}>
          <Text style={styles.editChipText}>{t('house_church_detail.edit')}</Text>
        </Pressable>
      </View>

      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        {/* 1) 목장 기본 정보 */}
        <View style={styles.card}>
          {church.parent_house_church_id && parentChurchName ? (
            <Pressable
              onPress={() =>
                router.push(`/house-church/${church.parent_house_church_id}` as Href)
              }
              style={styles.parentLink}
            >
              <Text style={styles.parentLinkText}>
                🌿{' '}
                {interpolate(t('house_church_detail.parent_link'), { name: parentChurchName })}
              </Text>
            </Pressable>
          ) : null}
          <Text style={styles.churchName}>{church.name}</Text>
          <Text style={styles.churchSchedule}>
            {formatMeetingLabel(church.meeting_day, church.meeting_time)}
          </Text>
          <Text style={styles.churchLocation}>
            {church.location_address?.trim() || t('house_church_detail.location_unset')}
          </Text>

          {/* 지도 좌표가 없으면 위치 등록 CTA */}
          {church.latitude == null || church.longitude == null ? (
            <Pressable
              onPress={openLocationModal}
              style={({ pressed }) => [styles.locationRegisterButton, pressed ? styles.pressed : null]}
            >
              <Text style={styles.locationRegisterButtonText}>
                {t('house_church_detail.register_location')}
              </Text>
              <Text style={styles.locationRegisterButtonSub}>
                {t('house_church_detail.register_location_sub')}
              </Text>
            </Pressable>
          ) : (
            <View style={styles.locationRegisteredBox}>
              <Text style={styles.locationRegisteredText}>
                {interpolate(t('house_church_detail.coords_registered'), {
                  lat: church.latitude.toFixed(5),
                  lng: church.longitude.toFixed(5),
                })}
              </Text>
              <Pressable onPress={openLocationModal} hitSlop={8}>
                <Text style={styles.locationChangeLink}>{t('house_church_detail.change_location')}</Text>
              </Pressable>
            </View>
          )}
        </View>

        {/* 2) 목장원 명단 */}
        <View style={styles.card}>
          <View style={styles.sectionHeader}>
            <Text style={styles.sectionTitle}>{t('house_church_detail.members')}</Text>
            <Pressable onPress={openAddMemberModal} style={styles.sectionAction}>
              <Text style={styles.sectionActionText}>{t('house_church_detail.add_member')}</Text>
            </Pressable>
          </View>

          {members.length === 0 ? (
            <Text style={styles.emptySectionText}>{t('house_church_detail.members_empty')}</Text>
          ) : (
            members.map((member) => {
              const growth = GROWTH_META[member.growth_stage] ?? GROWTH_META.seed;

              return (
                <View key={member.id} style={styles.memberRow}>
                  <View style={[styles.growthBadge, { backgroundColor: growth.background }]}>
                    <Text style={[styles.growthBadgeText, { color: growth.text }]}>
                      {growth.emoji}
                    </Text>
                  </View>

                  <View style={styles.memberTextBox}>
                    <Text style={styles.memberName}>{member.display_name}</Text>
                    <Text style={styles.memberRole}>
                      {t(ROLE_I18N_KEYS[member.role] ?? ROLE_I18N_KEYS.member)}
                    </Text>
                  </View>

                  <Pressable onPress={() => openMemberActions(member)} hitSlop={10}>
                    <Text style={styles.moreButton}>···</Text>
                  </Pressable>
                </View>
              );
            })
          )}
        </View>

        {/* 3) 자녀 목장 (이 목장에서 분가된 목록) */}
        {hasFeature('houseChurchReproduction') ? (
        <View style={styles.card}>
          <View style={styles.sectionHeader}>
            <Text style={styles.sectionTitle}>{t('house_church_detail.child_churches')}</Text>
            <Text style={styles.childCountBadge}>
              {interpolate(t('house_church_detail.child_count'), { n: childChurches.length })}
            </Text>
          </View>

          {childChurches.length === 0 ? (
            <Text style={styles.emptySectionText}>{t('house_church_detail.children_empty')}</Text>
          ) : (
            childChurches.map((child) => (
              <Pressable
                key={child.id}
                onPress={() => router.push(`/house-church/${child.id}` as Href)}
                style={styles.childRow}
              >
                <Text style={styles.childName}>🌱 {child.name}</Text>
                <Text style={styles.childMeta}>
                  {interpolate(t('house_church_detail.founded'), {
                    date: formatYearMonth(child.createdAt) || t('house_church_detail.unknown'),
                  })}
                  {' · '}
                  {interpolate(t('house_church_detail.member_count'), { n: child.memberCount })}
                </Text>
              </Pressable>
            ))
          )}
        </View>
        ) : null}

        {/* 4) 최근 모임 */}
        <View style={styles.card}>
          <View style={styles.sectionHeader}>
            <Text style={styles.sectionTitle}>{t('house_church_detail.recent_meetings')}</Text>
            {hasFeature('meetingLog') ? (
            <Pressable
              onPress={() =>
                router.push({
                  pathname: '/house-church/meeting-log',
                  params: { house_church_id: houseChurchId },
                } as Href)
              }
              style={styles.sectionAction}
            >
              <Text style={styles.sectionActionText}>{t('house_church_detail.write_log')}</Text>
            </Pressable>
            ) : null}
          </View>

          {meetingLogs.length === 0 ? (
            <Text style={styles.emptySectionText}>{t('house_church_detail.logs_empty')}</Text>
          ) : (
            meetingLogs.map((log) => (
              <View key={log.id} style={styles.logRow}>
                <Text style={styles.logDate}>{formatMeetingDate(log.meeting_date)}</Text>
                <Text style={styles.logMeta}>
                  {interpolate(t('house_church_detail.attendance_count'), {
                    n: log.attendee_count ?? 0,
                  })}
                </Text>
                <Text style={styles.logPrayer}>{truncatePrayer(log.prayer_requests)}</Text>
              </View>
            ))
          )}
        </View>

        {/* 5) 분가 목장 만들기 (하단 액션) */}
        {hasFeature('houseChurchReproduction') ? (
        <Pressable
          onPress={openBranchModal}
          style={({ pressed }) => [styles.branchCtaButton, pressed ? styles.pressed : null]}
        >
          <Text style={styles.branchCtaButtonText}>{t('house_church_detail.create_branch')}</Text>
          <Text style={styles.branchCtaButtonSub}>{t('house_church_detail.create_branch_sub')}</Text>
        </Pressable>
        ) : null}
      </ScrollView>

      {/* 목장 편집 모달 */}
      <Modal
        visible={isEditModalVisible}
        animationType="slide"
        transparent
        onRequestClose={() => !isSaving && setIsEditModalVisible(false)}
      >
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>{t('house_church_detail.edit_title')}</Text>

            <Text style={styles.fieldLabel}>{t('house_church_detail.field_name')}</Text>
            <TextInput
              value={editName}
              onChangeText={setEditName}
              placeholder={t('house_church_detail.placeholder_name')}
              placeholderTextColor={colors.softMuted}
              style={styles.input}
            />

            <Text style={styles.fieldLabel}>{t('house_church_detail.field_day')}</Text>
            <View style={styles.dayRow}>
              {MEETING_DAYS.map((day) => {
                const selected = editDay === day;
                return (
                  <Pressable
                    key={day}
                    onPress={() => setEditDay(day)}
                    style={[styles.dayButton, selected ? styles.dayButtonSelected : null]}
                  >
                    <Text style={[styles.dayButtonText, selected ? styles.dayButtonTextSelected : null]}>
                      {t(MEETING_DAY_I18N_KEYS[day])}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            <Text style={styles.fieldLabel}>{t('house_church_detail.field_time')}</Text>
            <TextInput
              value={editTime}
              onChangeText={setEditTime}
              placeholder={t('house_church_detail.placeholder_time')}
              placeholderTextColor={colors.softMuted}
              style={styles.input}
            />

            <Text style={styles.fieldLabel}>{t('house_church_detail.field_place')}</Text>
            <TextInput
              value={editLocation}
              onChangeText={setEditLocation}
              placeholder={t('house_church_detail.placeholder_place')}
              placeholderTextColor={colors.softMuted}
              style={styles.input}
            />

            <View style={styles.modalActions}>
              <Pressable
                disabled={isSaving}
                onPress={() => setIsEditModalVisible(false)}
                style={[styles.modalButton, styles.modalButtonGhost]}
              >
                <Text style={styles.modalButtonGhostText}>{t('house_church_detail.cancel')}</Text>
              </Pressable>
              <Pressable
                disabled={isSaving}
                onPress={handleSaveChurchEdit}
                style={[styles.modalButton, styles.modalButtonPrimary, isSaving ? styles.disabled : null]}
              >
                {isSaving ? (
                  <ActivityIndicator color={colors.white} />
                ) : (
                  <Text style={styles.modalButtonPrimaryText}>{t('house_church_detail.save')}</Text>
                )}
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>

      {/* 성도 추가 모달 */}
      <Modal
        visible={isAddMemberModalVisible}
        animationType="slide"
        transparent
        onRequestClose={() => !isSaving && setIsAddMemberModalVisible(false)}
      >
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>{t('house_church_detail.add_member_title')}</Text>
            <Text style={styles.modalDescription}>{t('house_church_detail.add_member_hint')}</Text>

            <Text style={styles.fieldLabel}>{t('house_church_detail.field_person_name')}</Text>
            <TextInput
              value={memberName}
              onChangeText={setMemberName}
              placeholder={t('house_church_detail.placeholder_person_name')}
              placeholderTextColor={colors.softMuted}
              style={styles.input}
            />

            <Text style={styles.fieldLabel}>{t('house_church_detail.field_role')}</Text>
            <View style={styles.choiceRow}>
              {(
                [
                  { value: 'member' as const, labelKey: ROLE_I18N_KEYS.member },
                  { value: 'co_leader' as const, labelKey: ROLE_I18N_KEYS.co_leader },
                ]
              ).map((option) => {
                const selected = memberRole === option.value;
                return (
                  <Pressable
                    key={option.value}
                    onPress={() => setMemberRole(option.value)}
                    style={[styles.choiceButton, selected ? styles.choiceButtonSelected : null]}
                  >
                    <Text style={[styles.choiceButtonText, selected ? styles.choiceButtonTextSelected : null]}>
                      {t(option.labelKey)}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            <Text style={styles.fieldLabel}>{t('house_church_detail.field_growth')}</Text>
            <View style={styles.choiceRow}>
              {(Object.keys(GROWTH_META) as GrowthStage[]).map((stage) => {
                const meta = GROWTH_META[stage];
                const selected = memberStage === stage;
                return (
                  <Pressable
                    key={stage}
                    onPress={() => setMemberStage(stage)}
                    style={[styles.choiceButton, selected ? styles.choiceButtonSelected : null]}
                  >
                    <Text style={[styles.choiceButtonText, selected ? styles.choiceButtonTextSelected : null]}>
                      {meta.emoji} {t(GROWTH_I18N_KEYS[stage])}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            <View style={styles.modalActions}>
              <Pressable
                disabled={isSaving}
                onPress={() => setIsAddMemberModalVisible(false)}
                style={[styles.modalButton, styles.modalButtonGhost]}
              >
                <Text style={styles.modalButtonGhostText}>{t('house_church_detail.cancel')}</Text>
              </Pressable>
              <Pressable
                disabled={isSaving}
                onPress={handleAddMember}
                style={[styles.modalButton, styles.modalButtonPrimary, isSaving ? styles.disabled : null]}
              >
                {isSaving ? (
                  <ActivityIndicator color={colors.white} />
                ) : (
                  <Text style={styles.modalButtonPrimaryText}>{t('house_church_detail.save')}</Text>
                )}
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>

      {/* 분가 목장 만들기 모달 */}
      {hasFeature('houseChurchReproduction') ? (
      <Modal
        visible={isBranchModalVisible}
        animationType="slide"
        transparent
        onRequestClose={() => !isSaving && setIsBranchModalVisible(false)}
      >
        <View style={styles.modalBackdrop}>
          <ScrollView contentContainerStyle={styles.modalScrollContent} keyboardShouldPersistTaps="handled">
            <View style={styles.modalCard}>
              <Text style={styles.modalTitle}>{t('house_church_detail.create_branch')}</Text>

              {/* 모체 목장은 자동 표시 */}
              <View style={styles.parentBanner}>
                <Text style={styles.parentBannerLabel}>{t('house_church_detail.branch_from_this')}</Text>
                <Text style={styles.parentBannerName}>🌿 {church.name}</Text>
              </View>
              <Text style={styles.modalDescription}>
                {inheritAdminAreaFromParent(church)
                  ? t('house_church_detail.branch_region_hint')
                  : t('house_church_detail.branch_region_unset_hint')}
              </Text>

              <Text style={styles.fieldLabel}>{t('house_church_detail.field_branch_name')}</Text>
              <TextInput
                value={branchName}
                onChangeText={setBranchName}
                placeholder={t('house_church_detail.placeholder_branch_name')}
                placeholderTextColor={colors.softMuted}
                style={styles.input}
              />

              <Text style={styles.fieldLabel}>{t('house_church_detail.field_branch_leader')}</Text>
              <TextInput
                value={branchLeaderName}
                onChangeText={setBranchLeaderName}
                placeholder={t('house_church_detail.placeholder_branch_leader')}
                placeholderTextColor={colors.softMuted}
                style={styles.input}
              />

              <Text style={styles.fieldLabel}>{t('house_church_detail.field_day_optional')}</Text>
              <View style={styles.dayRow}>
                {MEETING_DAYS.map((day) => {
                  const selected = branchDay === day;
                  return (
                    <Pressable
                      key={day}
                      onPress={() => setBranchDay(day)}
                      style={[styles.dayButton, selected ? styles.dayButtonSelected : null]}
                    >
                      <Text style={[styles.dayButtonText, selected ? styles.dayButtonTextSelected : null]}>
                        {t(MEETING_DAY_I18N_KEYS[day])}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>

              <Text style={styles.fieldLabel}>{t('house_church_detail.field_time_optional')}</Text>
              <TextInput
                value={branchTime}
                onChangeText={setBranchTime}
                placeholder={t('house_church_detail.placeholder_time')}
                placeholderTextColor={colors.softMuted}
                style={styles.input}
              />

              <Text style={styles.fieldLabel}>{t('house_church_detail.field_place_optional')}</Text>
              <TextInput
                value={branchLocation}
                onChangeText={setBranchLocation}
                placeholder={t('house_church_detail.placeholder_place')}
                placeholderTextColor={colors.softMuted}
                style={styles.input}
              />

              <View style={styles.modalActions}>
                <Pressable
                  disabled={isSaving}
                  onPress={() => setIsBranchModalVisible(false)}
                  style={[styles.modalButton, styles.modalButtonGhost]}
                >
                  <Text style={styles.modalButtonGhostText}>{t('house_church_detail.cancel')}</Text>
                </Pressable>
                <Pressable
                  disabled={isSaving}
                  onPress={handleCreateBranch}
                  style={[styles.modalButton, styles.modalButtonPrimary, isSaving ? styles.disabled : null]}
                >
                  {isSaving ? (
                    <ActivityIndicator color={colors.white} />
                  ) : (
                    <Text style={styles.modalButtonPrimaryText}>{t('house_church_detail.save')}</Text>
                  )}
                </Pressable>
              </View>
            </View>
          </ScrollView>
        </View>
      </Modal>
      ) : null}

      {/* 목장 지도 위치 등록 모달 */}
      <Modal
        visible={isLocationModalVisible}
        animationType="slide"
        transparent
        onRequestClose={() => !isSavingLocation && setIsLocationModalVisible(false)}
      >
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>{t('house_church_detail.location_modal_title')}</Text>
            <Text style={styles.locationModalHint}>
              {t('house_church_detail.location_modal_hint')}
            </Text>

            <Pressable
              disabled={isSavingLocation}
              onPress={handleRegisterGpsLocation}
              style={[
                styles.gpsLocationButton,
                isSavingLocation ? styles.disabled : null,
              ]}
            >
              {isSavingLocation ? (
                <ActivityIndicator color={colors.white} />
              ) : (
                <>
                  <Text style={styles.gpsLocationButtonText}>{t('house_church_detail.use_gps')}</Text>
                  <Text style={styles.gpsLocationButtonSub}>{t('house_church_detail.use_gps_sub')}</Text>
                </>
              )}
            </Pressable>

            <View style={styles.locationOrDivider}>
              <View style={styles.locationOrLine} />
              <Text style={styles.locationOrText}>{t('house_church_detail.or')}</Text>
              <View style={styles.locationOrLine} />
            </View>

            <Text style={styles.fieldLabel}>{t('house_church_detail.field_address')}</Text>
            <TextInput
              value={geocodeAddress}
              onChangeText={setGeocodeAddress}
              placeholder={t('house_church_detail.placeholder_address')}
              placeholderTextColor={colors.softMuted}
              style={styles.input}
              editable={!isSavingLocation}
            />

            <View style={styles.modalActions}>
              <Pressable
                disabled={isSavingLocation}
                onPress={() => setIsLocationModalVisible(false)}
                style={[styles.modalButton, styles.modalButtonGhost]}
              >
                <Text style={styles.modalButtonGhostText}>{t('house_church_detail.cancel')}</Text>
              </Pressable>
              <Pressable
                disabled={isSavingLocation}
                onPress={handleGeocodeAndSave}
                style={[
                  styles.modalButton,
                  styles.modalButtonPrimary,
                  isSavingLocation ? styles.disabled : null,
                ]}
              >
                {isSavingLocation ? (
                  <ActivityIndicator color={colors.white} />
                ) : (
                  <Text style={styles.modalButtonPrimaryText}>{t('house_church_detail.save_address')}</Text>
                )}
              </Pressable>
            </View>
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
    paddingBottom: 8,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  backChip: {
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.white,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  backChipText: {
    color: colors.ink,
    fontSize: 13,
    fontWeight: '800',
  },
  editChip: {
    borderRadius: 12,
    backgroundColor: colors.ink,
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  editChipText: {
    color: colors.white,
    fontSize: 13,
    fontWeight: '800',
  },
  content: {
    paddingHorizontal: 18,
    paddingBottom: 32,
    gap: 12,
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
  churchName: {
    color: colors.ink,
    fontSize: 26,
    fontWeight: '900',
    letterSpacing: -0.6,
  },
  parentLink: {
    alignSelf: 'flex-start',
    marginBottom: 10,
    borderRadius: 10,
    backgroundColor: '#e8f5ef',
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  parentLinkText: {
    color: colors.green,
    fontSize: 13,
    fontWeight: '800',
  },
  churchSchedule: {
    marginTop: 10,
    color: colors.green,
    fontSize: 15,
    fontWeight: '800',
  },
  churchLocation: {
    marginTop: 6,
    color: colors.muted,
    fontSize: 14,
  },
  locationRegisterButton: {
    marginTop: 14,
    borderRadius: 14,
    borderWidth: 1.5,
    borderColor: '#2563eb',
    backgroundColor: '#eff6ff',
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  locationRegisterButtonText: {
    color: '#2563eb',
    fontSize: 15,
    fontWeight: '900',
  },
  locationRegisterButtonSub: {
    marginTop: 4,
    color: colors.muted,
    fontSize: 12,
    fontWeight: '600',
  },
  locationRegisteredBox: {
    marginTop: 12,
    borderRadius: 12,
    backgroundColor: '#f0fdf4',
    borderWidth: 1,
    borderColor: '#bbf7d0',
    paddingHorizontal: 12,
    paddingVertical: 10,
    gap: 6,
  },
  locationRegisteredText: {
    color: colors.green,
    fontSize: 12,
    fontWeight: '700',
  },
  locationChangeLink: {
    color: '#2563eb',
    fontSize: 13,
    fontWeight: '800',
  },
  locationModalHint: {
    color: colors.muted,
    fontSize: 13,
    lineHeight: 20,
    marginBottom: 16,
  },
  gpsLocationButton: {
    borderRadius: 14,
    backgroundColor: '#2563eb',
    paddingHorizontal: 16,
    paddingVertical: 14,
    alignItems: 'center',
    minHeight: 56,
    justifyContent: 'center',
  },
  gpsLocationButtonText: {
    color: colors.white,
    fontSize: 15,
    fontWeight: '900',
  },
  gpsLocationButtonSub: {
    marginTop: 4,
    color: 'rgba(255,255,255,0.85)',
    fontSize: 12,
    fontWeight: '600',
  },
  locationOrDivider: {
    flexDirection: 'row',
    alignItems: 'center',
    marginVertical: 16,
    gap: 10,
  },
  locationOrLine: {
    flex: 1,
    height: 1,
    backgroundColor: colors.line,
  },
  locationOrText: {
    color: colors.softMuted,
    fontSize: 12,
    fontWeight: '700',
  },
  childRow: {
    paddingVertical: 12,
    paddingLeft: 12,
    borderTopWidth: 1,
    borderTopColor: colors.line,
    borderLeftWidth: 3,
    borderLeftColor: colors.green,
  },
  childName: {
    color: colors.ink,
    fontSize: 16,
    fontWeight: '800',
  },
  childMeta: {
    marginTop: 4,
    color: colors.muted,
    fontSize: 13,
    fontWeight: '600',
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 12,
  },
  sectionTitle: {
    color: colors.ink,
    fontSize: 18,
    fontWeight: '900',
  },
  childCountBadge: {
    color: colors.green,
    fontSize: 13,
    fontWeight: '800',
  },
  branchCtaButton: {
    borderRadius: 18,
    borderWidth: 1.5,
    borderColor: colors.green,
    backgroundColor: '#e8f5ef',
    paddingHorizontal: 18,
    paddingVertical: 16,
    alignItems: 'center',
    marginTop: 4,
  },
  branchCtaButtonText: {
    color: colors.green,
    fontSize: 17,
    fontWeight: '900',
  },
  branchCtaButtonSub: {
    marginTop: 4,
    color: colors.muted,
    fontSize: 13,
    fontWeight: '600',
  },
  pressed: {
    opacity: 0.85,
  },
  parentBanner: {
    borderRadius: 14,
    backgroundColor: '#e8f5ef',
    borderWidth: 1,
    borderColor: '#c5e8d6',
    paddingHorizontal: 14,
    paddingVertical: 12,
    marginBottom: 16,
  },
  parentBannerLabel: {
    color: colors.muted,
    fontSize: 12,
    fontWeight: '700',
  },
  parentBannerName: {
    marginTop: 4,
    color: colors.green,
    fontSize: 16,
    fontWeight: '900',
  },
  modalScrollContent: {
    paddingBottom: 8,
  },
  sectionAction: {
    borderRadius: 10,
    backgroundColor: '#fbfaf7',
    borderWidth: 1,
    borderColor: colors.line,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  sectionActionText: {
    color: colors.ink,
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
  memberTextBox: {
    flex: 1,
    minWidth: 0,
  },
  memberName: {
    color: colors.ink,
    fontSize: 16,
    fontWeight: '800',
  },
  memberRole: {
    marginTop: 2,
    color: colors.softMuted,
    fontSize: 12,
    fontWeight: '700',
  },
  moreButton: {
    color: colors.muted,
    fontSize: 20,
    fontWeight: '900',
    paddingHorizontal: 6,
  },
  logRow: {
    paddingVertical: 10,
    borderTopWidth: 1,
    borderTopColor: colors.line,
  },
  logDate: {
    color: colors.ink,
    fontSize: 15,
    fontWeight: '800',
  },
  logMeta: {
    marginTop: 4,
    color: colors.green,
    fontSize: 13,
    fontWeight: '700',
  },
  logPrayer: {
    marginTop: 4,
    color: colors.muted,
    fontSize: 13,
    lineHeight: 19,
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
    fontSize: 18,
    fontWeight: '800',
    textAlign: 'center',
    marginBottom: 14,
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(26,31,46,0.45)',
    justifyContent: 'flex-end',
  },
  modalCard: {
    backgroundColor: colors.white,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    paddingHorizontal: 22,
    paddingTop: 22,
    paddingBottom: 28,
  },
  modalTitle: {
    color: colors.ink,
    fontSize: 22,
    fontWeight: '900',
  },
  modalDescription: {
    marginTop: 6,
    marginBottom: 14,
    color: colors.muted,
    fontSize: 13,
    lineHeight: 19,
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
  choiceRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginBottom: 14,
  },
  choiceButton: {
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.white,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  choiceButtonSelected: {
    backgroundColor: colors.ink,
    borderColor: colors.ink,
  },
  choiceButtonText: {
    color: colors.ink,
    fontSize: 13,
    fontWeight: '800',
  },
  choiceButtonTextSelected: {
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
