// src/screens/DistrictManagementScreen.tsx
// 구역 관리 화면입니다.
// - districts 목록 (구역장 · 소속 목장 수)
// - 새 구역 만들기 (구역장: district_leader 직분 성도)
// - 구역 상세: 소속 목장 목록 / district_id 없는 목장 추가
// 스타일은 HouseChurchListScreen(B-2)과 같은 카드 톤을 사용합니다.

import { useFocusEffect, router } from 'expo-router';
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

type DistrictCard = {
  id: string;
  name: string;
  leaderId: string | null;
  leaderName: string;
  houseChurchCount: number;
};

type DistrictLeaderOption = {
  id: string;
  displayName: string;
};

type HouseInDistrict = {
  id: string;
  name: string;
  leaderName: string;
  memberCount: number;
};

type UnassignedHouse = {
  id: string;
  name: string;
};

const colors = {
  paper: '#f4f1ea',
  white: '#ffffff',
  ink: '#1a1f2e',
  muted: '#6b7180',
  softMuted: '#8a90a0',
  gold: '#d4a843',
  green: '#2f9e6e',
  blue: '#1d4ed8',
  line: 'rgba(26,31,46,0.08)',
  shadow: '#000000',
};

export default function DistrictManagementScreen() {
  const [districts, setDistricts] = useState<DistrictCard[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);

  // 목록 vs 상세
  const [selectedDistrictId, setSelectedDistrictId] = useState<string | null>(null);
  const [detailName, setDetailName] = useState('');
  const [detailLeaderName, setDetailLeaderName] = useState('');
  const [housesInDistrict, setHousesInDistrict] = useState<HouseInDistrict[]>([]);
  const [isDetailLoading, setIsDetailLoading] = useState(false);

  // 새 구역 모달
  const [isCreateModalVisible, setIsCreateModalVisible] = useState(false);
  const [nameInput, setNameInput] = useState('');
  const [leaderOptions, setLeaderOptions] = useState<DistrictLeaderOption[]>([]);
  const [selectedLeaderId, setSelectedLeaderId] = useState<string | null>(null);

  // 미배정 목장 추가 모달
  const [isAddHouseModalVisible, setIsAddHouseModalVisible] = useState(false);
  const [unassignedHouses, setUnassignedHouses] = useState<UnassignedHouse[]>([]);
  const [isLoadingUnassigned, setIsLoadingUnassigned] = useState(false);

  /** 구역장 후보: member_roles 현재 직분이 district_leader, 없으면 members.role */
  async function loadDistrictLeaderOptions(): Promise<DistrictLeaderOption[]> {
    const [{ data: roleRows, error: roleError }, { data: memberRows, error: memberError }] =
      await Promise.all([
        supabase
          .from('member_roles')
          .select('member_id')
          .eq('is_current', true)
          .eq('church_role', 'district_leader'),
        supabase.from('members').select('id, display_name, role').order('display_name', {
          ascending: true,
        }),
      ]);

    if (roleError) {
      throw roleError;
    }
    if (memberError) {
      throw memberError;
    }

    const fromRoles = new Set((roleRows ?? []).map((row) => row.member_id as string));
    const options: DistrictLeaderOption[] = [];

    for (const row of memberRows ?? []) {
      const id = row.id as string;
      const isLeader = fromRoles.has(id) || row.role === 'district_leader';
      if (!isLeader) {
        continue;
      }
      options.push({
        id,
        displayName: (row.display_name as string)?.trim() || '이름 없음',
      });
    }

    return options;
  }

  const loadDistricts = useCallback(async () => {
    setIsLoading(true);

    try {
      const { data: districtRows, error: districtError } = await supabase
        .from('districts')
        .select('id, name, leader_id')
        .eq('is_active', true)
        .order('created_at', { ascending: false });

      if (districtError) {
        throw districtError;
      }

      const rows = districtRows ?? [];
      if (rows.length === 0) {
        setDistricts([]);
        return;
      }

      const districtIds = rows.map((row) => row.id as string);
      const leaderIds = rows
        .map((row) => row.leader_id as string | null)
        .filter((id): id is string => Boolean(id));

      const [{ data: memberData, error: memberError }, { data: houseData, error: houseError }] =
        await Promise.all([
          leaderIds.length > 0
            ? supabase.from('members').select('id, display_name').in('id', leaderIds)
            : Promise.resolve({ data: [], error: null }),
          supabase
            .from('house_churches')
            .select('id, district_id')
            .in('district_id', districtIds)
            .eq('is_active', true),
        ]);

      if (memberError) {
        throw memberError;
      }
      if (houseError) {
        throw houseError;
      }

      const nameByMember = new Map<string, string>();
      for (const row of memberData ?? []) {
        nameByMember.set(row.id as string, (row.display_name as string)?.trim() || '미정');
      }

      const countByDistrict = new Map<string, number>();
      for (const row of houseData ?? []) {
        const districtId = row.district_id as string | null;
        if (!districtId) {
          continue;
        }
        countByDistrict.set(districtId, (countByDistrict.get(districtId) ?? 0) + 1);
      }

      setDistricts(
        rows.map((row) => {
          const leaderId = (row.leader_id as string | null) ?? null;
          return {
            id: row.id as string,
            name: (row.name as string) || '이름 없는 구역',
            leaderId,
            leaderName: leaderId ? nameByMember.get(leaderId) ?? '구역장 미지정' : '구역장 미지정',
            houseChurchCount: countByDistrict.get(row.id as string) ?? 0,
          };
        })
      );
    } catch (error) {
      const message = error instanceof Error ? error.message : '구역 목록을 불러오지 못했습니다.';
      Alert.alert('구역 관리 오류', message);
    } finally {
      setIsLoading(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      // 목록으로 돌아온 경우에도 갱신
      if (!selectedDistrictId) {
        loadDistricts();
      }
    }, [loadDistricts, selectedDistrictId])
  );

  async function loadDistrictDetail(districtId: string) {
    setIsDetailLoading(true);

    try {
      const { data: district, error: districtError } = await supabase
        .from('districts')
        .select('id, name, leader_id')
        .eq('id', districtId)
        .maybeSingle();

      if (districtError) {
        throw districtError;
      }
      if (!district) {
        Alert.alert('구역 없음', '구역 정보를 찾지 못했습니다.');
        setSelectedDistrictId(null);
        return;
      }

      setDetailName((district.name as string) || '이름 없는 구역');

      const leaderId = district.leader_id as string | null;
      if (leaderId) {
        const { data: leader, error: leaderError } = await supabase
          .from('members')
          .select('display_name')
          .eq('id', leaderId)
          .maybeSingle();

        if (leaderError) {
          throw leaderError;
        }
        setDetailLeaderName(leader?.display_name?.trim() || '구역장 미지정');
      } else {
        setDetailLeaderName('구역장 미지정');
      }

      const { data: houses, error: houseError } = await supabase
        .from('house_churches')
        .select('id, name')
        .eq('district_id', districtId)
        .eq('is_active', true)
        .order('name', { ascending: true });

      if (houseError) {
        throw houseError;
      }

      const houseRows = houses ?? [];
      if (houseRows.length === 0) {
        setHousesInDistrict([]);
        return;
      }

      const houseIds = houseRows.map((row) => row.id as string);
      const { data: members, error: memberError } = await supabase
        .from('members')
        .select('house_church_id, display_name, role')
        .in('house_church_id', houseIds);

      if (memberError) {
        throw memberError;
      }

      const memberRows = members ?? [];
      setHousesInDistrict(
        houseRows.map((house) => {
          const ofHouse = memberRows.filter((m) => m.house_church_id === house.id);
          const leader = ofHouse.find((m) => m.role === 'leader');
          return {
            id: house.id as string,
            name: (house.name as string) || '이름 없는 목장',
            leaderName: leader?.display_name?.trim() || '목자 미지정',
            memberCount: ofHouse.length,
          };
        })
      );
    } catch (error) {
      const message = error instanceof Error ? error.message : '구역 상세를 불러오지 못했습니다.';
      Alert.alert('상세 오류', message);
    } finally {
      setIsDetailLoading(false);
    }
  }

  async function openDistrictDetail(district: DistrictCard) {
    setSelectedDistrictId(district.id);
    setDetailName(district.name);
    setDetailLeaderName(district.leaderName);
    setHousesInDistrict([]);
    await loadDistrictDetail(district.id);
  }

  function backToList() {
    setSelectedDistrictId(null);
    loadDistricts();
  }

  async function openCreateModal() {
    setNameInput('');
    setSelectedLeaderId(null);
    setIsCreateModalVisible(true);

    try {
      const options = await loadDistrictLeaderOptions();
      setLeaderOptions(options);
    } catch (error) {
      const message = error instanceof Error ? error.message : '구역장 후보를 불러오지 못했습니다.';
      Alert.alert('구역장 목록 오류', message);
    }
  }

  async function handleCreateDistrict() {
    const trimmedName = nameInput.trim();
    if (!trimmedName) {
      Alert.alert('입력 필요', '구역 이름을 입력해주세요.');
      return;
    }

    setIsSaving(true);

    try {
      const { error } = await supabase.from('districts').insert({
        name: trimmedName,
        leader_id: selectedLeaderId,
        is_active: true,
      });

      if (error) {
        throw error;
      }

      setIsCreateModalVisible(false);
      await loadDistricts();
      Alert.alert('저장 완료', `'${trimmedName}' 구역이 만들어졌습니다.`);
    } catch (error) {
      const message = error instanceof Error ? error.message : '구역을 저장하지 못했습니다.';
      Alert.alert('저장 오류', message);
    } finally {
      setIsSaving(false);
    }
  }

  async function openAddHouseModal() {
    if (!selectedDistrictId) {
      return;
    }

    setIsAddHouseModalVisible(true);
    setIsLoadingUnassigned(true);

    try {
      const { data, error } = await supabase
        .from('house_churches')
        .select('id, name')
        .is('district_id', null)
        .eq('is_active', true)
        .order('name', { ascending: true });

      if (error) {
        throw error;
      }

      setUnassignedHouses(
        (data ?? []).map((row) => ({
          id: row.id as string,
          name: (row.name as string) || '이름 없는 목장',
        }))
      );
    } catch (error) {
      const message = error instanceof Error ? error.message : '미배정 목장을 불러오지 못했습니다.';
      Alert.alert('목장 목록 오류', message);
    } finally {
      setIsLoadingUnassigned(false);
    }
  }

  async function assignHouseToDistrict(houseId: string) {
    if (!selectedDistrictId) {
      return;
    }

    setIsSaving(true);

    try {
      const { error } = await supabase
        .from('house_churches')
        .update({
          district_id: selectedDistrictId,
          updated_at: new Date().toISOString(),
        })
        .eq('id', houseId);

      if (error) {
        throw error;
      }

      setIsAddHouseModalVisible(false);
      await loadDistrictDetail(selectedDistrictId);
      Alert.alert('추가 완료', '목장이 이 구역에 연결되었습니다.');
    } catch (error) {
      const message = error instanceof Error ? error.message : '목장을 구역에 추가하지 못했습니다.';
      Alert.alert('추가 오류', message);
    } finally {
      setIsSaving(false);
    }
  }

  // ---------- 구역 상세 뷰 ----------
  if (selectedDistrictId) {
    return (
      <SafeAreaView style={styles.safeArea}>
        <View style={styles.header}>
          <Pressable onPress={backToList} style={styles.backChip}>
            <Text style={styles.backChipText}>← 구역 목록</Text>
          </Pressable>
        </View>

        {isDetailLoading ? (
          <View style={styles.centerBox}>
            <ActivityIndicator color={colors.gold} size="large" />
            <Text style={styles.centerHint}>구역 정보를 불러오는 중입니다...</Text>
          </View>
        ) : (
          <ScrollView
            contentContainerStyle={styles.listContent}
            showsVerticalScrollIndicator={false}
          >
            <View style={styles.detailHero}>
              <Text style={styles.eyebrow}>DISTRICT</Text>
              <Text style={styles.detailTitle}>{detailName}</Text>
              <Text style={styles.detailLeader}>구역장 · {detailLeaderName}</Text>
            </View>

            <View style={styles.sectionHeader}>
              <Text style={styles.sectionTitle}>소속 목장</Text>
              <Pressable onPress={openAddHouseModal} style={styles.sectionAction}>
                <Text style={styles.sectionActionText}>+ 목장 추가</Text>
              </Pressable>
            </View>

            {housesInDistrict.length === 0 ? (
              <View style={styles.emptyInline}>
                <Text style={styles.emptyTitle}>아직 소속 목장이 없어요</Text>
                <Text style={styles.emptyBody}>+ 목장 추가로 구역에 연결해보세요</Text>
              </View>
            ) : (
              housesInDistrict.map((house) => (
                <View key={house.id} style={styles.card}>
                  <Text style={styles.cardName}>{house.name}</Text>
                  <Text style={styles.cardMeta}>목자 · {house.leaderName}</Text>
                  <Text style={styles.cardMeta}>구성원 · {house.memberCount}명</Text>
                </View>
              ))
            )}
          </ScrollView>
        )}

        {/* 미배정 목장 선택 모달 */}
        <Modal
          visible={isAddHouseModalVisible}
          animationType="slide"
          transparent
          onRequestClose={() => !isSaving && setIsAddHouseModalVisible(false)}
        >
          <View style={styles.modalBackdrop}>
            <View style={styles.modalCard}>
              <Text style={styles.modalTitle}>목장 추가</Text>
              <Text style={styles.modalDescription}>
                아직 구역에 속하지 않은 목장을 선택하세요.
              </Text>

              {isLoadingUnassigned ? (
                <View style={styles.modalLoading}>
                  <ActivityIndicator color={colors.gold} />
                </View>
              ) : unassignedHouses.length === 0 ? (
                <Text style={styles.emptyBody}>추가할 수 있는 목장이 없습니다.</Text>
              ) : (
                <ScrollView style={styles.pickerScroll} showsVerticalScrollIndicator={false}>
                  {unassignedHouses.map((house) => (
                    <Pressable
                      key={house.id}
                      disabled={isSaving}
                      onPress={() => assignHouseToDistrict(house.id)}
                      style={({ pressed }) => [
                        styles.pickerRow,
                        pressed ? styles.pressed : null,
                        isSaving ? styles.disabled : null,
                      ]}
                    >
                      <Text style={styles.pickerRowText}>{house.name}</Text>
                    </Pressable>
                  ))}
                </ScrollView>
              )}

              <Pressable
                disabled={isSaving}
                onPress={() => setIsAddHouseModalVisible(false)}
                style={[styles.modalButton, styles.modalButtonGhost, styles.modalCloseOnly]}
              >
                <Text style={styles.modalButtonGhostText}>닫기</Text>
              </Pressable>
            </View>
          </View>
        </Modal>
      </SafeAreaView>
    );
  }

  // ---------- 구역 목록 뷰 ----------
  return (
    <SafeAreaView style={styles.safeArea}>
      <View style={styles.headerRow}>
        <View style={styles.headerLeft}>
          <Pressable onPress={() => router.back()} style={styles.backChip}>
            <Text style={styles.backChipText}>← 더보기</Text>
          </Pressable>
          <Text style={styles.eyebrow}>DISTRICT</Text>
          <Text style={styles.title}>구역 관리</Text>
        </View>

        <Pressable
          onPress={openCreateModal}
          style={({ pressed }) => [styles.addButton, pressed ? styles.pressed : null]}
          accessibilityLabel="새 구역 만들기"
        >
          <Text style={styles.addButtonText}>+</Text>
        </Pressable>
      </View>

      {isLoading ? (
        <View style={styles.centerBox}>
          <ActivityIndicator color={colors.gold} size="large" />
          <Text style={styles.centerHint}>구역 목록을 불러오는 중입니다...</Text>
        </View>
      ) : districts.length === 0 ? (
        <View style={styles.centerBox}>
          <Text style={styles.emptyTitle}>아직 구역이 없어요</Text>
          <Text style={styles.emptyBody}>+ 버튼으로 첫 구역을 만들어보세요</Text>
        </View>
      ) : (
        <ScrollView
          contentContainerStyle={styles.listContent}
          showsVerticalScrollIndicator={false}
        >
          {districts.map((district) => (
            <Pressable
              key={district.id}
              onPress={() => openDistrictDetail(district)}
              style={({ pressed }) => [styles.card, pressed ? styles.pressed : null]}
            >
              <Text style={styles.cardName}>{district.name}</Text>
              <Text style={styles.cardMeta}>구역장 · {district.leaderName}</Text>
              <Text style={styles.cardSchedule}>소속 목장 · {district.houseChurchCount}개</Text>
              <Text style={styles.cardOpenHint}>탭하여 구역 상세 · 목장 배정 →</Text>
            </Pressable>
          ))}
        </ScrollView>
      )}

      {/* 새 구역 만들기 모달 */}
      <Modal
        visible={isCreateModalVisible}
        animationType="slide"
        transparent
        onRequestClose={() => !isSaving && setIsCreateModalVisible(false)}
      >
        <View style={styles.modalBackdrop}>
          <ScrollView
            contentContainerStyle={styles.modalScroll}
            keyboardShouldPersistTaps="handled"
          >
            <View style={styles.modalCard}>
              <Text style={styles.modalTitle}>새 구역 만들기</Text>
              <Text style={styles.modalDescription}>
                구역 이름과 구역장을 선택해주세요. 구역장은 직분이 ‘구역장’인 성도만 표시됩니다.
              </Text>

              <Text style={styles.fieldLabel}>구역 이름 *</Text>
              <TextInput
                value={nameInput}
                onChangeText={setNameInput}
                placeholder="예: 1구역"
                placeholderTextColor={colors.softMuted}
                style={styles.input}
              />

              <Text style={styles.fieldLabel}>구역장</Text>
              {leaderOptions.length === 0 ? (
                <Text style={styles.hintText}>
                  구역장 직분 성도가 없습니다. 직분 관리에서 먼저 ‘구역장’을 임명해주세요.
                </Text>
              ) : (
                <ScrollView style={styles.pickerScroll} nestedScrollEnabled>
                  {leaderOptions.map((option) => {
                    const selected = selectedLeaderId === option.id;
                    return (
                      <Pressable
                        key={option.id}
                        onPress={() => setSelectedLeaderId(option.id)}
                        style={[styles.pickerRow, selected ? styles.pickerRowSelected : null]}
                      >
                        <Text
                          style={[
                            styles.pickerRowText,
                            selected ? styles.pickerRowTextSelected : null,
                          ]}
                        >
                          {option.displayName}
                        </Text>
                      </Pressable>
                    );
                  })}
                </ScrollView>
              )}

              <View style={styles.modalActions}>
                <Pressable
                  disabled={isSaving}
                  onPress={() => setIsCreateModalVisible(false)}
                  style={[styles.modalButton, styles.modalButtonGhost]}
                >
                  <Text style={styles.modalButtonGhostText}>취소</Text>
                </Pressable>
                <Pressable
                  disabled={isSaving}
                  onPress={handleCreateDistrict}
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
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: colors.paper,
  },
  header: {
    paddingHorizontal: 22,
    paddingTop: 10,
    paddingBottom: 8,
  },
  headerRow: {
    paddingHorizontal: 22,
    paddingTop: 10,
    paddingBottom: 12,
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
  },
  headerLeft: {
    flex: 1,
    paddingRight: 12,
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
    marginTop: 28,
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
  emptyInline: {
    backgroundColor: colors.white,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: colors.line,
    padding: 22,
    alignItems: 'center',
  },
  listContent: {
    paddingHorizontal: 22,
    paddingBottom: 28,
    gap: 12,
  },
  detailHero: {
    backgroundColor: colors.white,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: colors.line,
    paddingHorizontal: 18,
    paddingVertical: 16,
    marginBottom: 4,
  },
  detailTitle: {
    marginTop: 4,
    color: colors.ink,
    fontSize: 26,
    fontWeight: '900',
    letterSpacing: -0.6,
  },
  detailLeader: {
    marginTop: 8,
    color: colors.blue,
    fontSize: 15,
    fontWeight: '800',
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 8,
    marginBottom: 4,
  },
  sectionTitle: {
    color: colors.ink,
    fontSize: 18,
    fontWeight: '900',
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
  cardMeta: {
    marginTop: 6,
    color: colors.muted,
    fontSize: 14,
    fontWeight: '600',
  },
  cardSchedule: {
    marginTop: 10,
    color: colors.green,
    fontSize: 14,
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
  modalScroll: {
    flexGrow: 1,
    justifyContent: 'flex-end',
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
    lineHeight: 21,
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
  hintText: {
    color: colors.muted,
    fontSize: 13,
    lineHeight: 20,
    marginBottom: 14,
  },
  pickerScroll: {
    maxHeight: 220,
    marginBottom: 14,
  },
  pickerRow: {
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 12,
    marginBottom: 8,
    backgroundColor: '#fbfaf7',
  },
  pickerRowSelected: {
    backgroundColor: colors.ink,
    borderColor: colors.ink,
  },
  pickerRowText: {
    color: colors.ink,
    fontSize: 15,
    fontWeight: '700',
  },
  pickerRowTextSelected: {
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
  modalCloseOnly: {
    marginTop: 12,
    flex: 0,
  },
  modalLoading: {
    paddingVertical: 28,
    alignItems: 'center',
  },
  disabled: {
    opacity: 0.6,
  },
});
