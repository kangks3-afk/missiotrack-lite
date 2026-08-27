// src/screens/LinkMemberScreen.tsx
// 로그인 계정과 members.user_id 를 연결합니다.
// 연결되면 AuthContext가 member_roles / members.role 로 직분을 읽습니다.

import { router, useFocusEffect } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';

import { ScreenShell } from '@/components/ScreenShell';
import { useAuth } from '@/contexts/AuthContext';
import { useLanguage } from '@/contexts/LanguageContext';
import { useRequireFeature } from '@/hooks/use-require-feature';
import { supabase } from '@/lib/supabase';

type MemberRole = 'leader' | 'co_leader' | 'member';

type LinkedMember = {
  id: string;
  displayName: string;
  churchName: string;
};

type UnlinkedMember = {
  id: string;
  displayName: string;
  role: MemberRole;
  houseChurchId: string | null;
  churchName: string;
};

type ChurchGroup = {
  key: string;
  churchName: string;
  members: UnlinkedMember[];
};

const ROLE_I18N_KEYS: Record<MemberRole, string> = {
  leader: 'settings.role_leader',
  co_leader: 'settings.role_co_leader',
  member: 'settings.role_member',
};

function interpolate(template: string, vars: Record<string, string | number>) {
  return Object.entries(vars).reduce(
    (acc, [key, value]) => acc.split(`{{${key}}}`).join(String(value)),
    template
  );
}

function isMemberRole(value: string | null | undefined): value is MemberRole {
  return value === 'leader' || value === 'co_leader' || value === 'member';
}

function churchNameFromJoin(
  joined: { name?: string | null } | { name?: string | null }[] | null | undefined,
  fallback: string
) {
  if (Array.isArray(joined)) {
    return joined[0]?.name?.trim() || fallback;
  }
  return joined?.name?.trim() || fallback;
}

function confirmAction(title: string, message: string, onConfirm: () => void, cancelLabel: string, okLabel: string) {
  if (Platform.OS === 'web' && typeof window !== 'undefined') {
    if (window.confirm(`${title}\n\n${message}`)) {
      onConfirm();
    }
    return;
  }

  Alert.alert(title, message, [
    { text: cancelLabel, style: 'cancel' },
    { text: okLabel, onPress: onConfirm },
  ]);
}

export default function LinkMemberScreen() {
  useRequireFeature('roleBasedUi');
  const { t } = useLanguage();
  const { user, refreshUserRole } = useAuth();
  const unnamedChurch = t('link_member.unnamed_church');

  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [linked, setLinked] = useState<LinkedMember | null>(null);
  const [unlinked, setUnlinked] = useState<UnlinkedMember[]>([]);

  const load = useCallback(async () => {
    if (!user?.id) {
      setLinked(null);
      setUnlinked([]);
      setIsLoading(false);
      return;
    }

    setIsLoading(true);

    try {
      const { data: linkedRows, error: linkedError } = await supabase
        .from('members')
        .select('id, display_name, house_churches ( name )')
        .eq('user_id', user.id)
        .order('created_at', { ascending: true });

      if (linkedError) {
        throw linkedError;
      }

      const firstLinked = linkedRows?.[0];
      setLinked(
        firstLinked
          ? {
              id: firstLinked.id as string,
              displayName: (firstLinked.display_name as string) || '',
              churchName: churchNameFromJoin(
                firstLinked.house_churches as { name?: string } | { name?: string }[] | null,
                unnamedChurch
              ),
            }
          : null
      );

      const { data: openRows, error: openError } = await supabase
        .from('members')
        .select('id, display_name, role, house_church_id, house_churches ( name )')
        .is('user_id', null)
        .order('display_name', { ascending: true });

      if (openError) {
        throw openError;
      }

      setUnlinked(
        (openRows ?? []).map((row) => ({
          id: row.id as string,
          displayName: (row.display_name as string) || '',
          role: isMemberRole(row.role as string) ? (row.role as MemberRole) : 'member',
          houseChurchId: (row.house_church_id as string | null) ?? null,
          churchName: churchNameFromJoin(
            row.house_churches as { name?: string } | { name?: string }[] | null,
            unnamedChurch
          ),
        }))
      );
    } catch (error) {
      const message = error instanceof Error ? error.message : t('link_member.error_load');
      if (Platform.OS === 'web' && typeof window !== 'undefined') {
        window.alert(`${t('link_member.error_load')}\n\n${message}`);
      } else {
        Alert.alert(t('link_member.error_load'), message);
      }
    } finally {
      setIsLoading(false);
    }
  }, [t, unnamedChurch, user?.id]);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load])
  );

  const groups = useMemo<ChurchGroup[]>(() => {
    const byChurch = new Map<string, ChurchGroup>();

    for (const member of unlinked) {
      const key = member.houseChurchId ?? '__none__';
      const existing = byChurch.get(key);
      if (existing) {
        existing.members.push(member);
        continue;
      }
      byChurch.set(key, {
        key,
        churchName: member.churchName,
        members: [member],
      });
    }

    return [...byChurch.values()].sort((a, b) => a.churchName.localeCompare(b.churchName));
  }, [unlinked]);

  async function linkMember(member: UnlinkedMember) {
    if (!user?.id) {
      Alert.alert(t('link_member.need_login'));
      return;
    }

    setIsSaving(true);

    try {
      const { error: clearError } = await supabase
        .from('members')
        .update({ user_id: null })
        .eq('user_id', user.id);

      if (clearError) {
        throw clearError;
      }

      const { error: linkError } = await supabase
        .from('members')
        .update({ user_id: user.id })
        .eq('id', member.id);

      if (linkError) {
        throw linkError;
      }

      await refreshUserRole();
      await load();
    } catch (error) {
      const message = error instanceof Error ? error.message : t('link_member.error_link');
      if (Platform.OS === 'web' && typeof window !== 'undefined') {
        window.alert(`${t('link_member.error_link')}\n\n${message}`);
      } else {
        Alert.alert(t('link_member.error_link'), message);
      }
    } finally {
      setIsSaving(false);
    }
  }

  async function unlinkMember() {
    if (!user?.id) {
      Alert.alert(t('link_member.need_login'));
      return;
    }

    setIsSaving(true);

    try {
      const { error } = await supabase.from('members').update({ user_id: null }).eq('user_id', user.id);

      if (error) {
        throw error;
      }

      await refreshUserRole();
      await load();
    } catch (error) {
      const message = error instanceof Error ? error.message : t('link_member.error_unlink');
      if (Platform.OS === 'web' && typeof window !== 'undefined') {
        window.alert(`${t('link_member.error_unlink')}\n\n${message}`);
      } else {
        Alert.alert(t('link_member.error_unlink'), message);
      }
    } finally {
      setIsSaving(false);
    }
  }

  const header = (
    <View style={styles.header}>
      <Pressable onPress={() => router.back()} style={styles.backChip}>
        <Text style={styles.backChipText}>{t('common.back')}</Text>
      </Pressable>
      <Text style={styles.title}>{t('link_member.title')}</Text>
      <Text style={styles.description}>{t('link_member.description')}</Text>
    </View>
  );

  return (
    <ScreenShell header={header} contentPadding={18}>
      {!user ? (
        <Text style={styles.emptyText}>{t('link_member.need_login')}</Text>
      ) : isLoading ? (
        <View style={styles.centerBox}>
          <ActivityIndicator color="#d4a843" />
        </View>
      ) : (
        <>
          {linked ? (
            <View style={styles.linkedCard}>
              <Text style={styles.linkedLabel}>
                {interpolate(t('link_member.linked'), {
                  name: linked.displayName,
                  church: linked.churchName,
                })}
              </Text>
              <Pressable
                disabled={isSaving}
                onPress={() =>
                  confirmAction(
                    t('link_member.unlink'),
                    t('link_member.unlink_confirm'),
                    () => {
                      void unlinkMember();
                    },
                    t('common.cancel'),
                    t('link_member.unlink')
                  )
                }
                style={[styles.unlinkButton, isSaving ? styles.disabled : null]}
              >
                {isSaving ? (
                  <ActivityIndicator color="#ffffff" />
                ) : (
                  <Text style={styles.unlinkButtonText}>{t('link_member.unlink')}</Text>
                )}
              </Pressable>
            </View>
          ) : (
            <>
              <Text style={styles.sectionTitle}>{t('link_member.section_unlinked')}</Text>
              {groups.length === 0 ? (
                <Text style={styles.emptyText}>{t('link_member.empty')}</Text>
              ) : (
                groups.map((group) => (
                  <View key={group.key} style={styles.group}>
                    <Text style={styles.groupTitle}>{group.churchName}</Text>
                    {group.members.map((member) => (
                      <Pressable
                        key={member.id}
                        disabled={isSaving}
                        onPress={() =>
                          confirmAction(
                            t('link_member.confirm_title'),
                            interpolate(t('link_member.confirm_body'), { name: member.displayName }),
                            () => {
                              void linkMember(member);
                            },
                            t('common.cancel'),
                            t('common.confirm')
                          )
                        }
                        style={({ pressed }) => [styles.memberCard, pressed ? styles.pressed : null]}
                      >
                        <Text style={styles.memberName}>{member.displayName}</Text>
                        <Text style={styles.memberRole}>{t(ROLE_I18N_KEYS[member.role])}</Text>
                      </Pressable>
                    ))}
                  </View>
                ))
              )}
            </>
          )}
        </>
      )}
    </ScreenShell>
  );
}

const colors = {
  paper: '#f4f1ea',
  white: '#ffffff',
  ink: '#1a1f2e',
  muted: '#6b7180',
  gold: '#d4a843',
  red: '#d84848',
  line: 'rgba(26,31,46,0.08)',
};

const styles = StyleSheet.create({
  header: {
    paddingHorizontal: 18,
    paddingTop: 10,
    paddingBottom: 8,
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
  title: {
    color: colors.ink,
    fontSize: 26,
    fontWeight: '900',
  },
  description: {
    marginTop: 8,
    color: colors.muted,
    fontSize: 14,
    lineHeight: 21,
  },
  centerBox: {
    paddingVertical: 40,
    alignItems: 'center',
  },
  linkedCard: {
    backgroundColor: colors.white,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: colors.line,
    padding: 16,
  },
  linkedLabel: {
    color: colors.ink,
    fontSize: 16,
    fontWeight: '800',
    lineHeight: 24,
    marginBottom: 14,
  },
  unlinkButton: {
    minHeight: 48,
    borderRadius: 14,
    backgroundColor: colors.red,
    alignItems: 'center',
    justifyContent: 'center',
  },
  unlinkButtonText: {
    color: colors.white,
    fontSize: 15,
    fontWeight: '800',
  },
  sectionTitle: {
    color: colors.ink,
    fontSize: 16,
    fontWeight: '900',
    marginBottom: 12,
  },
  emptyText: {
    color: colors.muted,
    fontSize: 14,
    lineHeight: 21,
  },
  group: {
    marginBottom: 16,
  },
  groupTitle: {
    color: colors.gold,
    fontSize: 13,
    fontWeight: '900',
    marginBottom: 8,
  },
  memberCard: {
    backgroundColor: colors.white,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: colors.line,
    paddingHorizontal: 14,
    paddingVertical: 14,
    marginBottom: 8,
  },
  memberName: {
    color: colors.ink,
    fontSize: 16,
    fontWeight: '800',
  },
  memberRole: {
    marginTop: 4,
    color: colors.muted,
    fontSize: 13,
    fontWeight: '700',
  },
  pressed: {
    opacity: 0.85,
  },
  disabled: {
    opacity: 0.6,
  },
});
