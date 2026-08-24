// src/contexts/AuthContext.tsx
// 로그인 세션 + 현재 사용자 직분(userRole)을 앱 전역으로 제공합니다.
// 사용: const { session, user, userRole, refreshUserRole } = useAuth();

import type { Session, User } from '@supabase/supabase-js';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';

import { supabase } from '@/lib/supabase';
import { hasFeature } from '@/config/features';

/** 교회 직분 코드 (member_roles.church_role 과 동일) */
export type ChurchRole = 'pastor' | 'district_leader' | 'leader' | 'co_leader' | 'member';

type AuthContextValue = {
  session: Session | null;
  user: User | null;
  /** 현재 직분. 이력 없으면 'member' 기본값 */
  userRole: ChurchRole;
  /** member_roles 에 is_current 행이 있으면 true (없으면 직분 미지정 안내) */
  isRoleAssigned: boolean;
  /** 세션 초기 로딩 */
  isAuthLoading: boolean;
  /** 직분 조회 중 */
  isRoleLoading: boolean;
  /** 직분 다시 조회 (임명 직후 등) */
  refreshUserRole: () => Promise<void>;
  signOut: () => Promise<void>;
};

const AuthContext = createContext<AuthContextValue | null>(null);

/** 여러 member 행이 있을 때 더 높은 직분을 택합니다. */
const ROLE_PRIORITY: ChurchRole[] = [
  'pastor',
  'district_leader',
  'leader',
  'co_leader',
  'member',
];

function isChurchRole(value: string | null | undefined): value is ChurchRole {
  return (
    value === 'pastor' ||
    value === 'district_leader' ||
    value === 'leader' ||
    value === 'co_leader' ||
    value === 'member'
  );
}

function pickHighestRole(roles: ChurchRole[]): ChurchRole {
  for (const role of ROLE_PRIORITY) {
    if (roles.includes(role)) {
      return role;
    }
  }
  return 'member';
}

function isAuthNetworkError(error: unknown) {
  const message =
    error instanceof Error
      ? error.message
      : typeof error === 'object' && error && 'message' in error
        ? String((error as { message: unknown }).message)
        : String(error);

  const normalized = message.toLowerCase();

  return (
    normalized.includes('failed to fetch') ||
    normalized.includes('network request failed') ||
    normalized.includes('load failed') ||
    (typeof error === 'object' &&
      error !== null &&
      'status' in error &&
      (error as { status?: number }).status === 0)
  );
}

function wait(ms: number) {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

/** auth user → members.user_id → member_roles(is_current) */
async function fetchRoleForUser(userId: string): Promise<{
  role: ChurchRole;
  assigned: boolean;
}> {
  const { data: memberRows, error: memberError } = await supabase
    .from('members')
    .select('id, role')
    .eq('user_id', userId);

  if (memberError) {
    throw memberError;
  }

  const members = memberRows ?? [];
  if (members.length === 0) {
    // members 에 연결되지 않은 신규 계정 → 성도 기본
    return { role: 'member', assigned: false };
  }

  const memberIds = members.map((row) => row.id as string);

  const { data: roleRows, error: roleError } = await supabase
    .from('member_roles')
    .select('church_role')
    .in('member_id', memberIds)
    .eq('is_current', true);

  if (roleError) {
    throw roleError;
  }

  const currentRoles = (roleRows ?? [])
    .map((row) => row.church_role as string)
    .filter(isChurchRole);

  if (currentRoles.length > 0) {
    return { role: pickHighestRole(currentRoles), assigned: true };
  }

  // 이력 테이블에 현재 직분이 없으면 members.role 보조, 그래도 없으면 member
  const fallbackRoles = members
    .map((row) => row.role as string | null)
    .filter(isChurchRole);

  if (fallbackRoles.length > 0) {
    // members.role 만 있고 member_roles 현재 행이 없으면 '미지정' 안내를 띄우기 위해 assigned=false
    return { role: pickHighestRole(fallbackRoles), assigned: false };
  }

  return { role: 'member', assigned: false };
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [isAuthLoading, setIsAuthLoading] = useState(true);
  const [userRole, setUserRole] = useState<ChurchRole>('member');
  const [isRoleAssigned, setIsRoleAssigned] = useState(false);
  const [isRoleLoading, setIsRoleLoading] = useState(false);

  const refreshUserRole = useCallback(async () => {
    const userId = session?.user?.id;
    if (!userId) {
      setUserRole('member');
      setIsRoleAssigned(false);
      return;
    }

    setIsRoleLoading(true);
    try {
      // members/member_roles 조회가 지연돼도 UI를 오래 막지 않습니다.
      const result = await Promise.race([
        fetchRoleForUser(userId),
        wait(5000).then(() => ({ role: 'member' as ChurchRole, assigned: false })),
      ]);
      setUserRole(result.role);
      setIsRoleAssigned(result.assigned);
    } catch {
      // 직분 조회 실패 시에도 앱은 성도 권한으로 계속 사용
      setUserRole('member');
      setIsRoleAssigned(false);
    } finally {
      setIsRoleLoading(false);
    }
  }, [session?.user?.id]);

  useEffect(() => {
    let isActive = true;

    // 웹 SSR 단계에서는 브라우저 세션 API를 호출하지 않습니다.
    if (typeof window === 'undefined') {
      setIsAuthLoading(false);
      return;
    }

    // getSession이 멈추면 초기 화면이 영원히 로딩으로 남는 것을 막습니다.
    const loadingWatchdog = setTimeout(() => {
      if (isActive) {
        console.warn('[auth] isAuthLoading watchdog: forcing loading=false');
        setIsAuthLoading(false);
      }
    }, 8000);

    async function loadInitialSession() {
      try {
        // onAuthStateChange 구독 후 getSession을 호출하면 INITIAL_SESSION 이벤트와 맞물립니다.
        let result = await supabase.auth.getSession();

        if (result.error && isAuthNetworkError(result.error)) {
          await wait(800);
          result = await supabase.auth.getSession();
        }

        if (!isActive) {
          return;
        }

        if (result.error) {
          if (!isAuthNetworkError(result.error)) {
            // 깨진 토큰이면 로컬 세션만 정리합니다. 네트워크 오류는 기존 화면을 유지합니다.
            await supabase.auth.signOut({ scope: 'local' });
          }
          setSession(null);
          return;
        }

        setSession(result.data.session);
      } catch (error) {
        if (!isActive) {
          return;
        }

        if (!isAuthNetworkError(error)) {
          try {
            await supabase.auth.signOut({ scope: 'local' });
          } catch {
            // 로그아웃 자체 실패는 무시
          }
        }
        setSession(null);
      } finally {
        if (isActive) {
          setIsAuthLoading(false);
        }
      }
    }

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      if (!isActive) {
        return;
      }

      setSession(nextSession);
      setIsAuthLoading(false);

      if (!nextSession) {
        setUserRole('member');
        setIsRoleAssigned(false);
      }
    });

    void loadInitialSession();

    return () => {
      isActive = false;
      clearTimeout(loadingWatchdog);
      subscription.unsubscribe();
    };
  }, []);

  useEffect(() => {
    if (!session?.user?.id) {
      return;
    }
    refreshUserRole();
  }, [session?.user?.id, refreshUserRole]);

  const signOut = useCallback(async () => {
    const { error } = await supabase.auth.signOut();
    if (error) {
      throw error;
    }
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({
      session,
      user: session?.user ?? null,
      userRole,
      isRoleAssigned,
      isAuthLoading,
      isRoleLoading,
      refreshUserRole,
      signOut,
    }),
    [
      session,
      userRole,
      isRoleAssigned,
      isAuthLoading,
      isRoleLoading,
      refreshUserRole,
      signOut,
    ]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth는 AuthProvider 안에서만 사용할 수 있습니다.');
  }
  return context;
}

/** 탭/메뉴 표시용 헬퍼 (Lite 변형에서는 Full 전용 기능을 먼저 끕니다) */
export function canSeeDashboard(role: ChurchRole, isRoleAssigned = true) {
  if (!hasFeature('dashboard')) {
    return false;
  }
  // Lite: 직분 분기 없이 분석 탭을 모두에게 표시
  if (!hasFeature('roleBasedUi')) {
    return true;
  }
  // Full: 직분 미지정 사용자는 분석 탭도 열어 둡니다(계정-성도 미연결 대비).
  if (!isRoleAssigned) {
    return true;
  }
  return role === 'pastor' || role === 'district_leader';
}

/**
 * 목장 탭 표시 여부
 * - Lite(roleBasedUi off): 단순화된 목장 목록 탭을 모두에게 표시
 * - Full + 직분 미지정: 표시 (members.user_id 미연결 시 탭이 통째로 사라지는 문제 방지)
 * - Full + 명시적 성도(member)만 숨김
 */
export function canSeeHouseChurchTab(role: ChurchRole, isRoleAssigned = true) {
  if (!hasFeature('houseChurch')) {
    return false;
  }
  if (!hasFeature('roleBasedUi')) {
    return true;
  }
  if (!isRoleAssigned) {
    return true;
  }
  return role !== 'member';
}

export function canManageRoles(role: ChurchRole, isRoleAssigned = true) {
  if (!hasFeature('roleManagement')) {
    return false;
  }
  if (!hasFeature('roleBasedUi')) {
    return true;
  }
  if (!isRoleAssigned) {
    return true;
  }
  return role === 'pastor';
}

export function canManageDistricts(role: ChurchRole, isRoleAssigned = true) {
  if (!hasFeature('districtManagement')) {
    return false;
  }
  if (!hasFeature('roleBasedUi')) {
    return true;
  }
  if (!isRoleAssigned) {
    return true;
  }
  return role === 'pastor' || role === 'district_leader';
}

export function canManageHouseChurches(role: ChurchRole, isRoleAssigned = true) {
  if (!hasFeature('houseChurch')) {
    return false;
  }
  return canSeeHouseChurchTab(role, isRoleAssigned);
}

export const ROLE_LABELS: Record<ChurchRole, string> = {
  pastor: '담임/교역자',
  district_leader: '구역장',
  leader: '목자',
  co_leader: '부목자',
  member: '성도',
};

export const ROLE_BADGE_COLORS: Record<ChurchRole, { background: string; text: string }> = {
  pastor: { background: '#ede9fe', text: '#6d28d9' },
  district_leader: { background: '#dbeafe', text: '#1d4ed8' },
  leader: { background: '#dcfce7', text: '#15803d' },
  co_leader: { background: '#ecfdf5', text: '#047857' },
  member: { background: '#f3f4f6', text: '#4b5563' },
};
