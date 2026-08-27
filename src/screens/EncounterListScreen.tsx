// src/screens/EncounterListScreen.tsx
// Supabase encounters를 최신순 카드 목록으로 보여 줍니다.
// - 검색(이름·지역) / 결과 필터 칩 / 당겨서 새로고침
// - 카드 탭 → 상세 모달 (수정 → /encounter/[id], 삭제 → DELETE)
// - 소유자: DB는 user_id 사용 (created_by 없음). 있으면 본인 행만 수정/삭제 버튼 표시

import { router, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Modal,
  Platform,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';

import { ScreenShell } from '@/components/ScreenShell';
import { useLanguage } from '@/contexts/LanguageContext';
import { useMapCountry } from '@/contexts/MapCountryContext';
import { withResolvedAmpCodes } from '@/lib/geoLookup';
import { filterForMapCountry } from '@/lib/map-country-filter';
import { supabase } from '@/lib/supabase';
import { getDisplayName } from '@/utils/privacy';

/** DB에 저장된 반응 코드 */
type ResponseType = 'accepted' | 'interested' | 'declined' | 'revisit';
type FilterType = 'all' | ResponseType;
type GospelMethod = 'any3' | 'c2c' | 'booklet' | 'five_things' | string;

type EncounterRow = {
  id: string;
  encountered_at: string;
  location_name: string | null;
  /** 스키마에 없으면 null (현재 저장 화면은 name을 안 넣음) */
  name: string | null;
  alias: string | null;
  method: GospelMethod | null;
  response_type: ResponseType;
  notes: string | null;
  amp_th: string | null;
  amp_en: string | null;
  pro_th: string | null;
  pro_en: string | null;
  language_name: string | null;
  gospel_step_reached: number | null;
  amp_code: string | null;
  latitude: number | null;
  longitude: number | null;
  /** 작성자 (encounters.user_id). 없으면 수정/삭제 전체 허용 */
  user_id: string | null;
};

const COLORS = {
  paper: '#f4f1ea',
  white: '#ffffff',
  ink: '#1a1f2e',
  muted: '#6b7180',
  line: 'rgba(26,31,46,0.08)',
  gold: '#d4a843',
  // 관심있음=파랑, 기도함=보라, 믿음결신=초록, 관심없음=회색
  interested: '#3a7bd5',
  revisit: '#8a6fc4',
  accepted: '#2f9e6e',
  declined: '#9aa0ab',
};

export default function EncounterListScreen() {
  const { t } = useLanguage();
  const { mapCountry } = useMapCountry();

  const [rows, setRows] = useState<EncounterRow[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [filter, setFilter] = useState<FilterType>('all');
  const [selected, setSelected] = useState<EncounterRow | null>(null);
  const [currentUserId, setCurrentUserId] = useState<string | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  useEffect(() => {
    // 수정/삭제 권한 비교용 로그인 사용자 id
    void supabase.auth.getUser().then(({ data }) => {
      setCurrentUserId(data.user?.id ?? null);
    });
  }, []);

  /**
   * user_id가 조회되면 본인 기록만 버튼 표시.
   * user_id가 없으면(컬럼 없음·미조회) 전체 허용.
   */
  const canManageSelected = useMemo(() => {
    if (!selected) return false;
    if (selected.user_id == null || selected.user_id === '') return true;
    if (!currentUserId) return false;
    return selected.user_id === currentUserId;
  }, [currentUserId, selected]);

  const responseMeta = useMemo(
    () => ({
      interested: { label: t('encounter.result_interested'), color: COLORS.interested },
      revisit: { label: t('encounter.result_prayed'), color: COLORS.revisit },
      accepted: { label: t('encounter.result_believed'), color: COLORS.accepted },
      declined: { label: t('encounter.result_not_interested'), color: COLORS.declined },
    }),
    [t]
  );

  const filters = useMemo(
    () =>
      [
        { value: 'all' as const, label: t('encounter.filter_all') },
        { value: 'interested' as const, label: t('encounter.result_interested') },
        { value: 'revisit' as const, label: t('encounter.result_prayed') },
        { value: 'accepted' as const, label: t('encounter.result_believed') },
        { value: 'declined' as const, label: t('encounter.result_not_interested') },
      ] as { value: FilterType; label: string }[],
    [t]
  );

  const load = useCallback(async (refreshing = false) => {
    if (refreshing) setIsRefreshing(true);
    else setIsLoading(true);

    try {
      // name 컬럼이 없는 프로젝트도 있어, 실패 시 name 없이 재시도합니다.
      let data: Record<string, unknown>[] | null = null;
      let error: { message?: string } | null = null;

      // user_id로 소유자 판별 (created_by 컬럼은 스키마에 없음)
      const withOwner = await supabase
        .from('encounters')
        .select(
          'id, encountered_at, location_name, name, alias, method, response_type, notes, amp_th, amp_en, pro_th, pro_en, language_name, gospel_step_reached, user_id, amp_code, latitude, longitude'
        )
        .order('encountered_at', { ascending: false });

      data = (withOwner.data as Record<string, unknown>[] | null) ?? null;
      error = withOwner.error;

      if (error) {
        const withName = await supabase
          .from('encounters')
          .select(
            'id, encountered_at, location_name, name, method, response_type, notes, amp_th, amp_en, pro_th, pro_en, language_name, gospel_step_reached, user_id, amp_code, latitude, longitude'
          )
          .order('encountered_at', { ascending: false });
        data = (withName.data as Record<string, unknown>[] | null) ?? null;
        error = withName.error;
      }

      if (error) {
        const fallback = await supabase
          .from('encounters')
          .select(
            'id, encountered_at, location_name, method, response_type, notes, amp_th, amp_en, pro_th, pro_en, language_name, gospel_step_reached, user_id, amp_code, latitude, longitude'
          )
          .order('encountered_at', { ascending: false });
        data = (fallback.data as Record<string, unknown>[] | null) ?? null;
        error = fallback.error;
      }

      // user_id 컬럼조차 없으면 소유자 없이 재시도 → 수정/삭제는 전체 허용
      if (error) {
        const bare = await supabase
          .from('encounters')
          .select(
            'id, encountered_at, location_name, method, response_type, notes, amp_th, amp_en, pro_th, pro_en, language_name, gospel_step_reached, amp_code, latitude, longitude'
          )
          .order('encountered_at', { ascending: false });
        data = (bare.data as Record<string, unknown>[] | null) ?? null;
        error = bare.error;
      }

      if (error) throw error;

      setRows(
        withResolvedAmpCodes(
          (data ?? []).map((row) => ({
            id: String(row.id),
            encountered_at: String(row.encountered_at ?? ''),
            location_name: (row.location_name as string | null) ?? null,
            name: row.name != null ? String(row.name) : null,
            alias: row.alias != null ? String(row.alias) : null,
            method: (row.method as string | null) ?? null,
            response_type: row.response_type as ResponseType,
            notes: (row.notes as string | null) ?? null,
            amp_th: (row.amp_th as string | null) ?? null,
            amp_en: (row.amp_en as string | null) ?? null,
            pro_th: (row.pro_th as string | null) ?? null,
            pro_en: (row.pro_en as string | null) ?? null,
            language_name: (row.language_name as string | null) ?? null,
            gospel_step_reached:
              row.gospel_step_reached != null ? Number(row.gospel_step_reached) : null,
            amp_code: row.amp_code != null ? String(row.amp_code) : null,
            latitude: row.latitude != null ? Number(row.latitude) : null,
            longitude: row.longitude != null ? Number(row.longitude) : null,
            user_id: row.user_id != null ? String(row.user_id) : null,
          }))
        )
      );
    } catch (e) {
      console.warn('[EncounterList]', e);
      setRows([]);
    } finally {
      setIsLoading(false);
      setIsRefreshing(false);
    }
  }, []);

  /** 삭제 확인 후 encounters DELETE → 목록 새로고침 */
  const confirmDeleteSelected = useCallback(
    (row: EncounterRow) => {
      const title = t('encounter.delete_confirm_title');
      const message = t('encounter.delete_confirm_body');

      const runDelete = async () => {
        setIsDeleting(true);
        try {
          const { error } = await supabase.from('encounters').delete().eq('id', row.id);
          if (error) throw error;
          setSelected(null);
          await load(true);
        } catch (e) {
          const msg = e instanceof Error ? e.message : t('encounter.delete_error');
          if (Platform.OS === 'web' && typeof window !== 'undefined') {
            window.alert(msg);
          } else {
            Alert.alert(t('encounter.delete'), msg);
          }
        } finally {
          setIsDeleting(false);
        }
      };

      if (Platform.OS === 'web' && typeof window !== 'undefined') {
        if (window.confirm(`${title}\n\n${message}`)) {
          void runDelete();
        }
        return;
      }

      Alert.alert(title, message, [
        { text: t('common.cancel'), style: 'cancel' },
        { text: t('encounter.delete'), style: 'destructive', onPress: () => void runDelete() },
      ]);
    },
    [load, t]
  );

  useFocusEffect(
    useCallback(() => {
      load(false);
    }, [load])
  );

  const visible = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return filterForMapCountry(rows, mapCountry).filter((row) => {
      if (filter !== 'all' && row.response_type !== filter) return false;
      if (!q) return true;
      const region = formatRegion(row).toLowerCase();
      const name = getDisplayName(row, '').toLowerCase();
      const loc = (row.location_name ?? '').toLowerCase();
      return name.includes(q) || region.includes(q) || loc.includes(q);
    });
  }, [filter, mapCountry, rows, searchQuery]);

  const header = (
    <View style={styles.header}>
      <Text style={styles.eyebrow}>ENCOUNTERS</Text>
      <Text style={styles.title}>{t('encounter.list_title')}</Text>

      <TextInput
        value={searchQuery}
        onChangeText={setSearchQuery}
        placeholder={t('encounter.search_placeholder')}
        placeholderTextColor={COLORS.muted}
        style={styles.search}
      />

      <View style={styles.chipRow}>
        {filters.map((item) => {
          const on = filter === item.value;
          return (
            <Pressable
              key={item.value}
              onPress={() => setFilter(item.value)}
              style={[styles.chip, on ? styles.chipOn : null]}
            >
              <Text style={[styles.chipText, on ? styles.chipTextOn : null]}>{item.label}</Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );

  return (
    <>
      <ScreenShell header={header} scrollable={false} contentPadding={18}>
        {isLoading ? (
          <View style={styles.center}>
            <ActivityIndicator color={COLORS.gold} />
            <Text style={styles.muted}>{t('common.loading')}</Text>
          </View>
        ) : (
          <FlatList
            data={visible}
            keyExtractor={(item) => item.id}
            contentContainerStyle={styles.listContent}
            refreshControl={
              <RefreshControl
                refreshing={isRefreshing}
                onRefresh={() => load(true)}
                tintColor={COLORS.gold}
              />
            }
            ListEmptyComponent={<Text style={styles.empty}>{t('encounter.list_empty')}</Text>}
            renderItem={({ item }) => {
              const meta = responseMeta[item.response_type] ?? {
                label: item.response_type,
                color: COLORS.muted,
              };
              const methodLabel = methodBadgeLabel(item.method, t);
              const region = formatRegion(item);

              return (
                <Pressable onPress={() => setSelected(item)} style={styles.card}>
                  <Text style={styles.date}>{formatDate(item.encountered_at)}</Text>
                  <Text style={styles.region}>{region}</Text>
                  <Text style={styles.name}>{getDisplayName(item, t('privacy.no_name'))}</Text>
                  <View style={styles.badgeRow}>
                    {methodLabel ? (
                      <View style={styles.methodBadge}>
                        <Text style={styles.methodBadgeText}>{methodLabel}</Text>
                      </View>
                    ) : null}
                    <View style={[styles.resultBadge, { backgroundColor: meta.color }]}>
                      <Text style={styles.resultBadgeText}>{meta.label}</Text>
                    </View>
                  </View>
                </Pressable>
              );
            }}
          />
        )}
      </ScreenShell>

      {/* 상세 모달: 본인 기록이면 수정(/encounter/[id] UPDATE) · 삭제(DELETE) */}
      <Modal
        visible={selected != null}
        transparent
        animationType="slide"
        onRequestClose={() => setSelected(null)}
      >
        <View style={styles.modalBackdrop}>
          <Pressable style={styles.modalDismiss} onPress={() => setSelected(null)} />
          <View style={styles.modalCard}>
            {selected ? (
              <>
                <Text style={styles.modalTitle}>{formatDate(selected.encountered_at)}</Text>
                <Text style={styles.modalLine}>{formatRegion(selected)}</Text>
                <Text style={styles.modalLine}>
                  {t('privacy.alias_label')}: {getDisplayName(selected, t('privacy.no_name'))}
                </Text>
                <Text style={styles.modalLine}>
                  {t('encounter.method')}: {methodBadgeLabel(selected.method, t) || '-'}
                </Text>
                <Text style={styles.modalLine}>
                  {t('encounter.result')}:{' '}
                  {responseMeta[selected.response_type]?.label ?? selected.response_type}
                </Text>
                {selected.language_name ? (
                  <Text style={styles.modalLine}>
                    {t('map.language')}: {selected.language_name}
                  </Text>
                ) : null}
                {selected.gospel_step_reached != null ? (
                  <Text style={styles.modalLine}>
                    {t('map.step_reached')}: {selected.gospel_step_reached}
                    {t('map.step_of_six')}
                  </Text>
                ) : null}
                <Text style={styles.notesLabel}>{t('encounter.notes')}</Text>
                <Text style={styles.notesBody}>
                  {selected.notes?.trim() || t('map.no_notes')}
                </Text>

                {/* 수정: 기존 /encounter/[id] 수정 화면(UPDATE)으로 이동 */}
                {canManageSelected ? (
                  <View style={styles.actionRow}>
                    <Pressable
                      onPress={() => {
                        const id = selected.id;
                        setSelected(null);
                        router.push({ pathname: '/encounter/[id]', params: { id } });
                      }}
                      style={styles.editBtn}
                    >
                      <Text style={styles.editBtnText}>{t('encounter.edit')}</Text>
                    </Pressable>
                    <Pressable
                      disabled={isDeleting}
                      onPress={() => confirmDeleteSelected(selected)}
                      style={[styles.deleteBtn, isDeleting ? styles.btnDisabled : null]}
                    >
                      {isDeleting ? (
                        <ActivityIndicator color={COLORS.white} />
                      ) : (
                        <Text style={styles.deleteBtnText}>{t('encounter.delete')}</Text>
                      )}
                    </Pressable>
                  </View>
                ) : null}

                <Pressable onPress={() => setSelected(null)} style={styles.closeBtn}>
                  <Text style={styles.closeBtnText}>{t('common.close')}</Text>
                </Pressable>
              </>
            ) : null}
          </View>
        </View>
      </Modal>
    </>
  );
}

/** amp_th/pro_th 우선, 없으면 location_name */
function formatRegion(row: EncounterRow) {
  const amp = (row.amp_th || row.amp_en || '').trim();
  const pro = (row.pro_th || row.pro_en || '').trim();
  if (amp && pro) return `${amp}, ${pro}`;
  if (amp) return amp;
  if (pro) return pro;
  return row.location_name?.trim() || '-';
}

function formatDate(iso: string) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return `${d.getFullYear()}.${String(d.getMonth() + 1).padStart(2, '0')}.${String(d.getDate()).padStart(2, '0')}`;
}

function methodBadgeLabel(method: GospelMethod | null, t: (k: string) => string) {
  if (!method) return null;
  const key = String(method).toLowerCase();
  if (key === 'any3') return t('gospel.any3');
  if (key === 'c2c') return t('gospel.c2c');
  if (key === 'booklet') return t('gospel.gospel_booklet');
  if (key === 'five_things' || key === '5things') return t('gospel.five_things');
  return method;
}

const styles = StyleSheet.create({
  header: { paddingHorizontal: 18, paddingTop: 10, paddingBottom: 8 },
  eyebrow: {
    color: COLORS.gold,
    fontSize: 12,
    fontWeight: '900',
    letterSpacing: 1.6,
    marginBottom: 6,
  },
  title: { color: COLORS.ink, fontSize: 26, fontWeight: '900', marginBottom: 12 },
  search: {
    borderWidth: 1,
    borderColor: COLORS.line,
    backgroundColor: COLORS.white,
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 10,
    color: COLORS.ink,
    fontSize: 14,
    marginBottom: 10,
  },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: {
    borderRadius: 999,
    borderWidth: 1,
    borderColor: COLORS.line,
    backgroundColor: COLORS.white,
    paddingHorizontal: 12,
    paddingVertical: 7,
  },
  chipOn: { borderColor: COLORS.gold, backgroundColor: 'rgba(212,168,67,0.16)' },
  chipText: { color: COLORS.muted, fontSize: 12, fontWeight: '800' },
  chipTextOn: { color: COLORS.ink },
  listContent: { paddingBottom: 110, gap: 10 },
  card: {
    backgroundColor: COLORS.white,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: COLORS.line,
    padding: 14,
  },
  date: { color: COLORS.ink, fontSize: 16, fontWeight: '900', marginBottom: 4 },
  region: { color: COLORS.muted, fontSize: 13, fontWeight: '700', marginBottom: 4 },
  name: { color: COLORS.ink, fontSize: 14, fontWeight: '800', marginBottom: 8 },
  badgeRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 4 },
  methodBadge: {
    borderRadius: 999,
    backgroundColor: 'rgba(26,31,46,0.08)',
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  methodBadgeText: { color: COLORS.ink, fontSize: 11, fontWeight: '800' },
  resultBadge: { borderRadius: 999, paddingHorizontal: 10, paddingVertical: 5 },
  resultBadgeText: { color: COLORS.white, fontSize: 11, fontWeight: '800' },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 10 },
  muted: { color: COLORS.muted, fontSize: 13 },
  empty: {
    marginTop: 40,
    textAlign: 'center',
    color: COLORS.muted,
    fontSize: 15,
    fontWeight: '700',
    lineHeight: 22,
  },
  modalBackdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.35)', justifyContent: 'flex-end' },
  modalDismiss: { flex: 1 },
  modalCard: {
    backgroundColor: COLORS.white,
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    padding: 20,
    paddingBottom: 28,
  },
  modalTitle: { color: COLORS.ink, fontSize: 20, fontWeight: '900', marginBottom: 8 },
  modalLine: { color: COLORS.ink, fontSize: 14, fontWeight: '600', marginBottom: 4 },
  notesLabel: {
    marginTop: 12,
    color: COLORS.muted,
    fontSize: 12,
    fontWeight: '800',
    marginBottom: 6,
  },
  notesBody: { color: COLORS.ink, fontSize: 14, lineHeight: 22, marginBottom: 16 },
  actionRow: { flexDirection: 'row', gap: 10, marginBottom: 10 },
  editBtn: {
    flex: 1,
    backgroundColor: COLORS.gold,
    borderRadius: 14,
    paddingVertical: 12,
    alignItems: 'center',
  },
  editBtnText: { color: COLORS.ink, fontSize: 14, fontWeight: '900' },
  deleteBtn: {
    flex: 1,
    backgroundColor: '#c44a4a',
    borderRadius: 14,
    paddingVertical: 12,
    alignItems: 'center',
  },
  deleteBtnText: { color: COLORS.white, fontSize: 14, fontWeight: '900' },
  btnDisabled: { opacity: 0.55 },
  closeBtn: {
    backgroundColor: COLORS.ink,
    borderRadius: 14,
    paddingVertical: 12,
    alignItems: 'center',
  },
  closeBtnText: { color: COLORS.white, fontSize: 14, fontWeight: '900' },
});
