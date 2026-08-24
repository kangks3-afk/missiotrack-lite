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

const ROLE_LABELS: Record<MemberRole, string> = {
  leader: '목자',
  co_leader: '부목자',
  member: '성도',
};

const GROWTH_META: Record<
  GrowthStage,
  { label: string; emoji: string; background: string; text: string }
> = {
  seed: { label: '씨앗', emoji: '🌱', background: '#e8f5d8', text: '#4a7c23' },
  sprout: { label: '새싹', emoji: '🌿', background: '#d8f0e2', text: '#1f7a4d' },
  tree: { label: '나무', emoji: '🌳', background: '#c8e6d0', text: '#145c38' },
  minister: { label: '사역자', emoji: '⭐', background: '#f7e8b8', text: '#8a6a12' },
};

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
              'id, name, meeting_day, meeting_time, location_address, latitude, longitude, parent_house_church_id, created_at'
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
        Alert.alert('목장 없음', '이 목장 정보를 찾지 못했습니다.');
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
      const message = error instanceof Error ? error.message : '목장 정보를 불러오지 못했습니다.';
      Alert.alert('상세 오류', message);
    } finally {
      setIsLoading(false);
    }
  }, [houseChurchId]);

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
      Alert.alert('입력 필요', '목장 이름을 입력해주세요.');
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
      const message = error instanceof Error ? error.message : '목장 정보를 저장하지 못했습니다.';
      Alert.alert('저장 오류', message);
    } finally {
      setIsSaving(false);
    }
  }

  function openLocationModal() {
    setGeocodeAddress(church?.location_address?.trim() || '');
    setIsLocationModalVisible(true);
  }

  /** house_churches.latitude / longitude 업데이트 */
  async function saveChurchCoordinates(latitude: number, longitude: number, address?: string | null) {
    if (!houseChurchId) {
      return;
    }

    const payload: {
      latitude: number;
      longitude: number;
      updated_at: string;
      location_address?: string;
    } = {
      latitude,
      longitude,
      updated_at: new Date().toISOString(),
    };

    const trimmedAddress = address?.trim();
    if (trimmedAddress) {
      payload.location_address = trimmedAddress;
    }

    const { error } = await supabase.from('house_churches').update(payload).eq('id', houseChurchId);

    if (error) {
      throw error;
    }
  }

  /** 현재 GPS로 목장 위치 등록 */
  async function handleRegisterGpsLocation() {
    setIsSavingLocation(true);

    try {
      const { status } = await Location.requestForegroundPermissionsAsync();

      if (status !== 'granted') {
        Alert.alert(
          '위치 권한 필요',
          '현재 위치를 등록하려면 설정에서 위치 권한을 허용해주세요.'
        );
        return;
      }

      const location = await Location.getCurrentPositionAsync({
        accuracy: Location.Accuracy.Balanced,
      });

      await saveChurchCoordinates(location.coords.latitude, location.coords.longitude);
      setIsLocationModalVisible(false);
      await loadDetail();
      Alert.alert('위치 등록 완료', '현재 GPS 위치가 목장 좌표로 저장되었습니다.');
    } catch (error) {
      const message = error instanceof Error ? error.message : 'GPS 위치를 저장하지 못했습니다.';
      Alert.alert('위치 오류', message);
    } finally {
      setIsSavingLocation(false);
    }
  }

  /** 주소 → Google Geocoding API → 좌표 저장 */
  async function handleGeocodeAndSave() {
    const trimmed = geocodeAddress.trim();

    if (!trimmed) {
      Alert.alert('입력 필요', '주소를 입력해주세요.');
      return;
    }

    const apiKey = process.env.EXPO_PUBLIC_GOOGLE_MAPS_API_KEY;

    if (!apiKey) {
      Alert.alert(
        'API 키 없음',
        '.env에 EXPO_PUBLIC_GOOGLE_MAPS_API_KEY를 설정한 뒤 앱을 다시 시작해주세요.'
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
        throw new Error(json.error_message || '주소를 좌표로 변환하지 못했습니다.');
      }

      const { lat, lng } = json.results[0].geometry.location;
      const formatted = json.results[0].formatted_address ?? trimmed;

      await saveChurchCoordinates(lat, lng, formatted);
      setIsLocationModalVisible(false);
      await loadDetail();
      Alert.alert('위치 등록 완료', '주소가 좌표로 변환되어 저장되었습니다.');
    } catch (error) {
      const message = error instanceof Error ? error.message : '주소 변환에 실패했습니다.';
      Alert.alert('지오코딩 오류', message);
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
      Alert.alert('입력 필요', '새 목장 이름을 입력해주세요.');
      return;
    }

    if (!trimmedLeader) {
      Alert.alert('입력 필요', '새 목자 이름을 입력해주세요.');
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

      // 1) 자녀 목장 생성 (모체는 현재 목장)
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
        })
        .select('id')
        .single();

      if (insertError) {
        throw insertError;
      }

      if (!createdChurch?.id) {
        throw new Error('분가 목장 id를 받지 못했습니다.');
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
      Alert.alert('분가 완료', `'${trimmedName}' 목장이 분가되었습니다.`);
    } catch (error) {
      const message = error instanceof Error ? error.message : '분가를 저장하지 못했습니다.';
      Alert.alert('분가 오류', message);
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
      Alert.alert('입력 필요', '성도 이름을 입력해주세요.');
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
      const message = error instanceof Error ? error.message : '성도를 추가하지 못했습니다.';
      Alert.alert('추가 오류', message);
    } finally {
      setIsSaving(false);
    }
  }

  function openMemberActions(member: Member) {
    Alert.alert(member.display_name, '원하는 작업을 선택해주세요.', [
      {
        text: '목자로 변경',
        onPress: () => changeMemberRole(member, 'leader'),
      },
      {
        text: '부목자로 변경',
        onPress: () => changeMemberRole(member, 'co_leader'),
      },
      {
        text: '목장에서 제거',
        style: 'destructive',
        onPress: () => confirmRemoveMember(member),
      },
      { text: '취소', style: 'cancel' },
    ]);
  }

  function confirmRemoveMember(member: Member) {
    Alert.alert('목장에서 제거', `${member.display_name} 님을 목장에서 제거할까요?`, [
      { text: '취소', style: 'cancel' },
      {
        text: '제거',
        style: 'destructive',
        onPress: () => removeMember(member),
      },
    ]);
  }

  async function removeMember(member: Member) {
    try {
      const { error } = await supabase.from('members').delete().eq('id', member.id);
      if (error) {
        throw error;
      }
      await loadDetail();
    } catch (error) {
      const message = error instanceof Error ? error.message : '성도를 제거하지 못했습니다.';
      Alert.alert('제거 오류', message);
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
      const message = error instanceof Error ? error.message : '역할을 변경하지 못했습니다.';
      Alert.alert('역할 변경 오류', message);
    }
  }

  function formatMeetingLabel(day: string | null, time: string | null) {
    if (!day && !time) {
      return '모임 일정 미정';
    }
    if (day && time) {
      return `${day}요일 · ${time}`;
    }
    if (day) {
      return `${day}요일`;
    }
    return time ?? '모임 일정 미정';
  }

  function formatKoreanDate(dateValue: string) {
    const date = new Date(`${dateValue}T00:00:00`);
    if (Number.isNaN(date.getTime())) {
      return dateValue;
    }
    return `${date.getFullYear()}년 ${date.getMonth() + 1}월 ${date.getDate()}일`;
  }

  function formatYearMonth(createdAt: string | null) {
    if (!createdAt) {
      return '';
    }

    const date = new Date(createdAt);
    if (Number.isNaN(date.getTime())) {
      return '';
    }

    return `${date.getFullYear()}년 ${date.getMonth() + 1}월`;
  }

  function truncatePrayer(text: string | null) {
    const value = text?.trim();
    if (!value) {
      return '기록 없음';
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
          <Text style={styles.emptyTitle}>목장 ID가 없습니다</Text>
          <Pressable onPress={() => router.back()} style={styles.backChip}>
            <Text style={styles.backChipText}>목록으로</Text>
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
          <Text style={styles.centerHint}>목장 정보를 불러오는 중입니다...</Text>
        </View>
      </SafeAreaView>
    );
  }

  if (!church) {
    return (
      <SafeAreaView style={styles.safeArea}>
        <View style={styles.centerBox}>
          <Text style={styles.emptyTitle}>목장을 찾을 수 없습니다</Text>
          <Pressable onPress={() => router.back()} style={styles.backChip}>
            <Text style={styles.backChipText}>목록으로</Text>
          </Pressable>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safeArea}>
      <View style={styles.header}>
        <Pressable onPress={() => router.back()} style={styles.backChip}>
          <Text style={styles.backChipText}>← 목록</Text>
        </Pressable>
        <Pressable onPress={openEditModal} style={styles.editChip}>
          <Text style={styles.editChipText}>편집</Text>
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
              <Text style={styles.parentLinkText}>🌿 모체 목장: {parentChurchName}</Text>
            </Pressable>
          ) : null}
          <Text style={styles.churchName}>{church.name}</Text>
          <Text style={styles.churchSchedule}>
            {formatMeetingLabel(church.meeting_day, church.meeting_time)}
          </Text>
          <Text style={styles.churchLocation}>
            {church.location_address?.trim() || '장소 미정'}
          </Text>

          {/* 지도 좌표가 없으면 위치 등록 CTA */}
          {church.latitude == null || church.longitude == null ? (
            <Pressable
              onPress={openLocationModal}
              style={({ pressed }) => [styles.locationRegisterButton, pressed ? styles.pressed : null]}
            >
              <Text style={styles.locationRegisterButtonText}>📍 위치 등록</Text>
              <Text style={styles.locationRegisterButtonSub}>
                GPS 또는 주소로 지도에 목장 핀을 표시합니다
              </Text>
            </Pressable>
          ) : (
            <View style={styles.locationRegisteredBox}>
              <Text style={styles.locationRegisteredText}>
                📍 지도 좌표 등록됨 ({church.latitude.toFixed(5)}, {church.longitude.toFixed(5)})
              </Text>
              <Pressable onPress={openLocationModal} hitSlop={8}>
                <Text style={styles.locationChangeLink}>위치 변경</Text>
              </Pressable>
            </View>
          )}
        </View>

        {/* 2) 목장원 명단 */}
        <View style={styles.card}>
          <View style={styles.sectionHeader}>
            <Text style={styles.sectionTitle}>목장원</Text>
            <Pressable onPress={openAddMemberModal} style={styles.sectionAction}>
              <Text style={styles.sectionActionText}>+ 추가</Text>
            </Pressable>
          </View>

          {members.length === 0 ? (
            <Text style={styles.emptySectionText}>아직 등록된 목장원이 없습니다.</Text>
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
                    <Text style={styles.memberRole}>{ROLE_LABELS[member.role] ?? '성도'}</Text>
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
        <View style={styles.card}>
          <View style={styles.sectionHeader}>
            <Text style={styles.sectionTitle}>자녀 목장</Text>
            <Text style={styles.childCountBadge}>{childChurches.length}개</Text>
          </View>

          {childChurches.length === 0 ? (
            <Text style={styles.emptySectionText}>아직 분가된 목장이 없어요</Text>
          ) : (
            childChurches.map((child) => (
              <Pressable
                key={child.id}
                onPress={() => router.push(`/house-church/${child.id}` as Href)}
                style={styles.childRow}
              >
                <Text style={styles.childName}>🌱 {child.name}</Text>
                <Text style={styles.childMeta}>
                  설립 {formatYearMonth(child.createdAt) || '미상'}
                  {' · '}
                  구성원 {child.memberCount}명
                </Text>
              </Pressable>
            ))
          )}
        </View>

        {/* 4) 최근 모임 */}
        <View style={styles.card}>
          <View style={styles.sectionHeader}>
            <Text style={styles.sectionTitle}>최근 모임</Text>
            <Pressable
              onPress={() =>
                router.push({
                  pathname: '/house-church/meeting-log',
                  params: { house_church_id: houseChurchId },
                } as Href)
              }
              style={styles.sectionAction}
            >
              <Text style={styles.sectionActionText}>기록하기</Text>
            </Pressable>
          </View>

          {meetingLogs.length === 0 ? (
            <Text style={styles.emptySectionText}>아직 모임 기록이 없어요</Text>
          ) : (
            meetingLogs.map((log) => (
              <View key={log.id} style={styles.logRow}>
                <Text style={styles.logDate}>{formatKoreanDate(log.meeting_date)}</Text>
                <Text style={styles.logMeta}>출석 {log.attendee_count ?? 0}명</Text>
                <Text style={styles.logPrayer}>{truncatePrayer(log.prayer_requests)}</Text>
              </View>
            ))
          )}
        </View>

        {/* 5) 분가 목장 만들기 (하단 액션) */}
        <Pressable
          onPress={openBranchModal}
          style={({ pressed }) => [styles.branchCtaButton, pressed ? styles.pressed : null]}
        >
          <Text style={styles.branchCtaButtonText}>분가 목장 만들기</Text>
          <Text style={styles.branchCtaButtonSub}>이 목장에서 새 자녀 목장을 독립시킵니다</Text>
        </Pressable>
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
            <Text style={styles.modalTitle}>목장 정보 수정</Text>

            <Text style={styles.fieldLabel}>목장 이름 *</Text>
            <TextInput
              value={editName}
              onChangeText={setEditName}
              placeholder="목장 이름"
              placeholderTextColor={colors.softMuted}
              style={styles.input}
            />

            <Text style={styles.fieldLabel}>모임 요일</Text>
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
                      {day}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            <Text style={styles.fieldLabel}>모임 시간</Text>
            <TextInput
              value={editTime}
              onChangeText={setEditTime}
              placeholder="예: 오후 7시"
              placeholderTextColor={colors.softMuted}
              style={styles.input}
            />

            <Text style={styles.fieldLabel}>장소</Text>
            <TextInput
              value={editLocation}
              onChangeText={setEditLocation}
              placeholder="모임 장소"
              placeholderTextColor={colors.softMuted}
              style={styles.input}
            />

            <View style={styles.modalActions}>
              <Pressable
                disabled={isSaving}
                onPress={() => setIsEditModalVisible(false)}
                style={[styles.modalButton, styles.modalButtonGhost]}
              >
                <Text style={styles.modalButtonGhostText}>취소</Text>
              </Pressable>
              <Pressable
                disabled={isSaving}
                onPress={handleSaveChurchEdit}
                style={[styles.modalButton, styles.modalButtonPrimary, isSaving ? styles.disabled : null]}
              >
                {isSaving ? (
                  <ActivityIndicator color={colors.white} />
                ) : (
                  <Text style={styles.modalButtonPrimaryText}>저장</Text>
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
            <Text style={styles.modalTitle}>목장원 추가</Text>
            <Text style={styles.modalDescription}>목자는 명단 ··· 메뉴에서 지정할 수 있습니다.</Text>

            <Text style={styles.fieldLabel}>이름 *</Text>
            <TextInput
              value={memberName}
              onChangeText={setMemberName}
              placeholder="예: 김전도"
              placeholderTextColor={colors.softMuted}
              style={styles.input}
            />

            <Text style={styles.fieldLabel}>역할</Text>
            <View style={styles.choiceRow}>
              {(
                [
                  { value: 'member', label: '성도' },
                  { value: 'co_leader', label: '부목자' },
                ] as const
              ).map((option) => {
                const selected = memberRole === option.value;
                return (
                  <Pressable
                    key={option.value}
                    onPress={() => setMemberRole(option.value)}
                    style={[styles.choiceButton, selected ? styles.choiceButtonSelected : null]}
                  >
                    <Text style={[styles.choiceButtonText, selected ? styles.choiceButtonTextSelected : null]}>
                      {option.label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            <Text style={styles.fieldLabel}>성장 단계</Text>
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
                      {meta.emoji} {meta.label}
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
                <Text style={styles.modalButtonGhostText}>취소</Text>
              </Pressable>
              <Pressable
                disabled={isSaving}
                onPress={handleAddMember}
                style={[styles.modalButton, styles.modalButtonPrimary, isSaving ? styles.disabled : null]}
              >
                {isSaving ? (
                  <ActivityIndicator color={colors.white} />
                ) : (
                  <Text style={styles.modalButtonPrimaryText}>저장</Text>
                )}
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>

      {/* 분가 목장 만들기 모달 */}
      <Modal
        visible={isBranchModalVisible}
        animationType="slide"
        transparent
        onRequestClose={() => !isSaving && setIsBranchModalVisible(false)}
      >
        <View style={styles.modalBackdrop}>
          <ScrollView contentContainerStyle={styles.modalScrollContent} keyboardShouldPersistTaps="handled">
            <View style={styles.modalCard}>
              <Text style={styles.modalTitle}>분가 목장 만들기</Text>

              {/* 모체 목장은 자동 표시 */}
              <View style={styles.parentBanner}>
                <Text style={styles.parentBannerLabel}>이 목장에서 분가</Text>
                <Text style={styles.parentBannerName}>🌿 {church.name}</Text>
              </View>

              <Text style={styles.fieldLabel}>새 목장 이름 *</Text>
              <TextInput
                value={branchName}
                onChangeText={setBranchName}
                placeholder="예: 새싹 목장"
                placeholderTextColor={colors.softMuted}
                style={styles.input}
              />

              <Text style={styles.fieldLabel}>새 목자 이름 *</Text>
              <TextInput
                value={branchLeaderName}
                onChangeText={setBranchLeaderName}
                placeholder="예: 김목자"
                placeholderTextColor={colors.softMuted}
                style={styles.input}
              />

              <Text style={styles.fieldLabel}>모임 요일 (선택)</Text>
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
                        {day}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>

              <Text style={styles.fieldLabel}>모임 시간 (선택)</Text>
              <TextInput
                value={branchTime}
                onChangeText={setBranchTime}
                placeholder="예: 오후 7시"
                placeholderTextColor={colors.softMuted}
                style={styles.input}
              />

              <Text style={styles.fieldLabel}>장소 (선택)</Text>
              <TextInput
                value={branchLocation}
                onChangeText={setBranchLocation}
                placeholder="모임 장소"
                placeholderTextColor={colors.softMuted}
                style={styles.input}
              />

              <View style={styles.modalActions}>
                <Pressable
                  disabled={isSaving}
                  onPress={() => setIsBranchModalVisible(false)}
                  style={[styles.modalButton, styles.modalButtonGhost]}
                >
                  <Text style={styles.modalButtonGhostText}>취소</Text>
                </Pressable>
                <Pressable
                  disabled={isSaving}
                  onPress={handleCreateBranch}
                  style={[styles.modalButton, styles.modalButtonPrimary, isSaving ? styles.disabled : null]}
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

      {/* 목장 지도 위치 등록 모달 */}
      <Modal
        visible={isLocationModalVisible}
        animationType="slide"
        transparent
        onRequestClose={() => !isSavingLocation && setIsLocationModalVisible(false)}
      >
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>위치 등록</Text>
            <Text style={styles.locationModalHint}>
              현재 GPS를 쓰거나, 주소를 입력해 좌표로 변환할 수 있습니다. 저장된 좌표는 지도에 파란색
              목장 핀으로 표시됩니다.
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
                  <Text style={styles.gpsLocationButtonText}>현재 GPS 위치로 등록</Text>
                  <Text style={styles.gpsLocationButtonSub}>지금 서 있는 곳을 목장 좌표로 저장</Text>
                </>
              )}
            </Pressable>

            <View style={styles.locationOrDivider}>
              <View style={styles.locationOrLine} />
              <Text style={styles.locationOrText}>또는</Text>
              <View style={styles.locationOrLine} />
            </View>

            <Text style={styles.fieldLabel}>주소로 등록</Text>
            <TextInput
              value={geocodeAddress}
              onChangeText={setGeocodeAddress}
              placeholder="예: Bangkok, Sukhumvit 21"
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
                <Text style={styles.modalButtonGhostText}>취소</Text>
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
                  <Text style={styles.modalButtonPrimaryText}>주소로 저장</Text>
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
