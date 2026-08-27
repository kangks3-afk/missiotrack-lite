// src/app/explore.tsx
// Missiotrack 더보기/설정 화면입니다.
// 계정 정보, 직분별 메뉴 분기, 데이터 연결 상태, 로그아웃을 제공합니다.

import type { User } from '@supabase/supabase-js';
import { router, useFocusEffect, type Href } from 'expo-router';
import { useCallback, useMemo, useState, type ReactNode } from 'react';
import {
  ActivityIndicator,
  Alert,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ScreenShell } from '@/components/ScreenShell';
import {
  ROLE_BADGE_COLORS,
  canManageDistricts,
  canManageRoles,
  useAuth,
  type ChurchRole,
} from '@/contexts/AuthContext';
import { useLanguage, type Language } from '@/contexts/LanguageContext';
import { useMapCountry } from '@/contexts/MapCountryContext';
import { MAP_COUNTRY_OPTIONS } from '@/lib/admin-geo';
import { APP_VARIANT, APP_VARIANT_LABEL } from '@/config/app-variant';
import { hasFeature } from '@/config/features';
import { GospelLanguageCode, gospelLanguages } from '@/lib/gospel-content';
import {
  DEFAULT_GOSPEL_LANGUAGE,
  DEFAULT_KOREAN_HELPER_VISIBLE,
  loadGospelLanguagePreference,
  loadKoreanHelperPreference,
  saveGospelLanguagePreference,
  saveKoreanHelperPreference,
} from '@/lib/language-preference';
import { computePlantingProgress, type PlantingProgressStats } from '@/lib/map-admin-polygons';
import { withResolvedAmpCodes } from '@/lib/geoLookup';
import { filterForMapCountry } from '@/lib/map-country-filter';
import { supabase } from '@/lib/supabase';

/** 앱 UI 언어 선택 목록 (Lite: 태국어 우선) */
const UI_LANGUAGE_OPTIONS: { code: Language; flag: string; label: string }[] = [
  { code: 'th', flag: '🇹🇭', label: 'ภาษาไทย' },
  { code: 'ko', flag: '🇰🇷', label: '한국어' },
  { code: 'en', flag: '🇺🇸', label: 'English' },
  { code: 'hi', flag: '🇮🇳', label: 'हिन्दी' },
];

const CHURCH_ROLE_I18N_KEYS: Record<ChurchRole, string> = {
  pastor: 'settings.role_pastor',
  district_leader: 'settings.role_district_leader',
  leader: 'settings.role_leader',
  co_leader: 'settings.role_co_leader',
  member: 'settings.role_member',
};

type Profile = {
  display_name: string;
  team_name: string | null;
  home_country: string | null;
};

type DataStatus = {
  encounters: number;
  scripts: number;
};

export default function MoreScreen() {
  const insets = useSafeAreaInsets();
  const {
    userRole,
    isRoleAssigned,
    refreshUserRole,
    signOut: authSignOut,
    user: authUser,
  } = useAuth();
  const { language, setLanguage, t } = useLanguage();
  const { mapCountry, setMapCountry } = useMapCountry();

  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [displayNameInput, setDisplayNameInput] = useState('');
  const [teamNameInput, setTeamNameInput] = useState('');
  const [homeCountryInput, setHomeCountryInput] = useState('');
  const [preferredGospelLanguage, setPreferredGospelLanguage] =
    useState<GospelLanguageCode>(DEFAULT_GOSPEL_LANGUAGE);
  const [showKoreanHelper, setShowKoreanHelper] = useState(DEFAULT_KOREAN_HELPER_VISIBLE);
  const [dataStatus, setDataStatus] = useState<DataStatus>({ encounters: 0, scripts: 0 });
  const [plantingHouses, setPlantingHouses] = useState<
    { amp_code?: string | null; created_at?: string | null; latitude?: number | null; longitude?: number | null }[]
  >([]);
  const [plantingEncounters, setPlantingEncounters] = useState<
    { amp_code?: string | null; latitude?: number | null; longitude?: number | null }[]
  >([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isSavingProfile, setIsSavingProfile] = useState(false);
  const [isSigningOut, setIsSigningOut] = useState(false);
  const [isLanguageModalVisible, setIsLanguageModalVisible] = useState(false);
  const [manualModal, setManualModal] = useState<{ title: string; body: string } | null>(null);

  useFocusEffect(
    useCallback(() => {
      loadSettingsData();
      // 직분을 다시 불러와 탭/메뉴가 최신 임명을 반영하게 합니다.
      refreshUserRole();
    }, [refreshUserRole])
  );

  async function loadSettingsData() {
    setIsLoading(true);

    try {
      const {
        data: { user: currentUser },
        error: userError,
      } = await supabase.auth.getUser();

      // 미리보기(미로그인)에서는 getUser 오류를 무시하고 UI만 확인합니다.
      if (userError && !userError.message?.toLowerCase().includes('session')) {
        throw userError;
      }

      setUser(currentUser);
      const [savedLanguage, savedKoreanHelperVisible] = await Promise.all([
        loadGospelLanguagePreference(),
        loadKoreanHelperPreference(),
      ]);
      setPreferredGospelLanguage(savedLanguage);
      setShowKoreanHelper(savedKoreanHelperVisible);

      if (currentUser) {
        const { data: profileData, error: profileError } = await supabase
          .from('profiles')
          .select('display_name, team_name, home_country')
          .eq('id', currentUser.id)
          .maybeSingle();

        if (profileError) {
          throw profileError;
        }

        setProfile(profileData);
        setDisplayNameInput(profileData?.display_name ?? currentUser.email ?? '');
        setTeamNameInput(profileData?.team_name ?? '');
        setHomeCountryInput(profileData?.home_country ?? '');
      }

      const { count: scriptCount, error: scriptError } = await supabase
        .from('gospel_scripts')
        .select('id', { count: 'exact', head: true });

      if (scriptError && currentUser) {
        throw scriptError;
      }

      const [{ data: houseRows }, { data: encounterRows, error: encounterRowsError }] = await Promise.all([
        supabase.from('house_churches').select('amp_code, created_at, latitude, longitude').eq('is_active', true),
        supabase.from('encounters').select('amp_code, latitude, longitude'),
      ]);

      if (encounterRowsError && currentUser) {
        throw encounterRowsError;
      }

      setPlantingHouses(
        withResolvedAmpCodes(
          (houseRows ?? []) as {
            amp_code?: string | null;
            created_at?: string | null;
            latitude?: number | null;
            longitude?: number | null;
          }[]
        )
      );
      setPlantingEncounters(
        withResolvedAmpCodes(
          (encounterRows ?? []) as {
            amp_code?: string | null;
            latitude?: number | null;
            longitude?: number | null;
          }[]
        )
      );
      setDataStatus({
        encounters: (encounterRows ?? []).length,
        scripts: scriptCount ?? 0,
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : '설정 정보를 불러오지 못했습니다.';
      Alert.alert('설정 오류', message);
    } finally {
      setIsLoading(false);
    }
  }

  async function handleSavePreferredLanguage(languageCode: GospelLanguageCode) {
    setPreferredGospelLanguage(languageCode);

    try {
      await saveGospelLanguagePreference(languageCode);
      Alert.alert('언어 저장 완료', '복음 제시 기본 언어가 휴대폰에 저장되었습니다. 인터넷 없이도 유지됩니다.');
    } catch (error) {
      const message = error instanceof Error ? error.message : '언어 저장에 실패했습니다.';
      Alert.alert('언어 저장 오류', message);
    }
  }

  async function handleToggleKoreanHelper() {
    const nextValue = !showKoreanHelper;
    setShowKoreanHelper(nextValue);

    try {
      await saveKoreanHelperPreference(nextValue);
      Alert.alert(
        '설정 저장 완료',
        nextValue
          ? '복음 제시 화면에 한국어 보조 텍스트를 표시합니다.'
          : '복음 제시 화면에서 한국어 보조 텍스트를 숨깁니다.'
      );
    } catch (error) {
      const message = error instanceof Error ? error.message : '한국어 보조 텍스트 설정 저장에 실패했습니다.';
      Alert.alert('설정 저장 오류', message);
    }
  }

  async function handleSaveProfile() {
    if (!user) {
      Alert.alert('로그인 필요', '프로필을 저장하려면 다시 로그인해주세요.');
      return;
    }

    if (!displayNameInput.trim()) {
      Alert.alert('이름 입력 필요', '닉네임 / 이름을 입력해주세요.');
      return;
    }

    setIsSavingProfile(true);

    try {
      // profiles 테이블은 RLS 정책 때문에 본인 id로만 저장할 수 있습니다.
      const nextProfile = {
        id: user.id,
        display_name: displayNameInput.trim(),
        team_name: teamNameInput.trim() || null,
        home_country: homeCountryInput.trim() || null,
      };

      const { error } = await supabase.from('profiles').upsert(nextProfile);

      if (error) {
        throw error;
      }

      setProfile({
        display_name: nextProfile.display_name,
        team_name: nextProfile.team_name,
        home_country: nextProfile.home_country,
      });

      Alert.alert('저장 완료', '프로필이 업데이트되었습니다.');
    } catch (error) {
      const message = error instanceof Error ? error.message : '프로필 저장에 실패했습니다.';
      Alert.alert('프로필 저장 오류', message);
    } finally {
      setIsSavingProfile(false);
    }
  }

  async function handleSignOut() {
    setIsSigningOut(true);

    try {
      // AuthContext signOut → _layout 이 /auth 로 이동시킵니다.
      await authSignOut();
    } catch (error) {
      const message = error instanceof Error ? error.message : '로그아웃에 실패했습니다.';
      Alert.alert('로그아웃 오류', message);
    } finally {
      setIsSigningOut(false);
    }
  }

  /** 앱 UI 언어를 즉시 바꾸고 모달을 닫습니다. (재시작 불필요) */
  async function handleSelectUiLanguage(nextLanguage: Language) {
    await setLanguage(nextLanguage);
    setIsLanguageModalVisible(false);
  }

  const currentUiLanguageLabel =
    UI_LANGUAGE_OPTIONS.find((option) => option.code === language)?.label ?? language;

  const displayName = profile?.display_name || user?.email || authUser?.email || 'Missiotrack User';
  const projectUrl = process.env.EXPO_PUBLIC_SUPABASE_URL || '환경변수 없음';
  const bottomContentPadding = Math.max(insets.bottom + 110, 130);
  const roleBadge = ROLE_BADGE_COLORS[userRole];
  const showRoleBadge = hasFeature('roleBasedUi');
  const showLinkMenu = hasFeature('roleBasedUi');
  const showLinkPrompt = showLinkMenu && !isRoleAssigned;
  const showRoleMenu = canManageRoles(userRole, isRoleAssigned);
  const showDistrictMenu = canManageDistricts(userRole, isRoleAssigned);
  const showChurchPanel = showLinkMenu || showRoleMenu || showDistrictMenu;
  const variantLabel = APP_VARIANT_LABEL[APP_VARIANT];
  const regionStats = useMemo(
    () => computePlantingProgress(plantingHouses, plantingEncounters, mapCountry),
    [mapCountry, plantingEncounters, plantingHouses]
  );

  const countryEncounterCount = useMemo(
    () => filterForMapCountry(plantingEncounters, mapCountry).length,
    [mapCountry, plantingEncounters]
  );
  const unreachedAmphoes = Math.max(regionStats.totalAmphoes - regionStats.reachedAmphoes, 0);

  const moreHeader = (
    <View style={styles.header}>
      <Text style={styles.eyebrow}>MORE</Text>
      <Text style={styles.title}>{t('settings.title')}</Text>
      <Text style={styles.description}>
        {t('settings.description')}
        {'\n'}
        {t('settings.build_version')}: {variantLabel}
      </Text>
    </View>
  );

  return (
    <>
      <ScreenShell header={moreHeader} contentPadding={18}>
        <View style={{ paddingBottom: bottomContentPadding - 24 }}>
        {isLoading ? (
          <View style={styles.loadingCard}>
            <ActivityIndicator color={colors.gold} />
            <Text style={styles.loadingText}>{t('settings.loading')}</Text>
          </View>
        ) : (
          <>
            <View style={styles.profileCard}>
              <View style={styles.avatar}>
                <Text style={styles.avatarText}>{displayName.slice(0, 1).toUpperCase()}</Text>
              </View>
              <View style={styles.profileBody}>
                <View style={styles.profileNameRow}>
                  <Text style={styles.profileName}>{displayName}</Text>
                  {showRoleBadge ? (
                    <View style={[styles.roleBadge, { backgroundColor: roleBadge.background }]}>
                      <Text style={[styles.roleBadgeText, { color: roleBadge.text }]}>
                        {t(CHURCH_ROLE_I18N_KEYS[userRole])}
                      </Text>
                    </View>
                  ) : (
                    <View style={[styles.roleBadge, styles.variantBadge]}>
                      <Text style={[styles.roleBadgeText, styles.variantBadgeText]}>{variantLabel}</Text>
                    </View>
                  )}
                </View>
                <Text style={styles.profileEmail}>{user?.email || t('settings.no_email')}</Text>
                {showRoleBadge && !isRoleAssigned ? (
                  <Text style={styles.roleUnassignedHint}>{t('settings.role_unassigned')}</Text>
                ) : null}
              </View>
            </View>

            {/* 앱 UI 언어 설정 (복음 제시 언어와 별개) */}
            <View style={styles.panel}>
              <PanelTitle title={t('settings.language')} />
              <TrainingMenuItem
                icon={<Text style={styles.trainingIconText}>文</Text>}
                title={`${t('settings.language')} / Language / ภาษา / हिन्दी`}
                subtitle={currentUiLanguageLabel}
                onPress={() => setIsLanguageModalVisible(true)}
              />
            </View>

            <View style={styles.panel}>
              <PanelTitle title={t('settings.map_country')} />
              <Text style={styles.languageHelpText}>{t('settings.map_country_help')}</Text>
              <View style={styles.languageGrid}>
                {MAP_COUNTRY_OPTIONS.map((option) => {
                  const isSelected = mapCountry === option.code;
                  return (
                    <Pressable
                      key={option.code}
                      onPress={() => {
                        void setMapCountry(option.code);
                      }}
                      style={[
                        styles.languageChip,
                        isSelected ? styles.languageChipSelected : null,
                      ]}
                    >
                      <Text
                        style={[
                          styles.languageChipFlag,
                          isSelected ? styles.languageChipFlagSelected : null,
                        ]}
                      >
                        {option.flag}
                      </Text>
                      <Text
                        style={[
                          styles.languageChipText,
                          isSelected ? styles.languageChipTextSelected : null,
                        ]}
                        numberOfLines={2}
                      >
                        {t(option.nameKey)}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>

            <View style={styles.panel}>
              <PanelTitle title={t('settings.profile_edit')} />
              <Text style={styles.inputLabel}>{t('settings.display_name')}</Text>
              <TextInput
                value={displayNameInput}
                onChangeText={setDisplayNameInput}
                placeholder={t('settings.nickname_placeholder')}
                placeholderTextColor="#8a90a0"
                style={styles.input}
              />

              <Text style={styles.inputLabel}>{t('settings.team_name')}</Text>
              <TextInput
                value={teamNameInput}
                onChangeText={setTeamNameInput}
                placeholder={t('settings.role_placeholder')}
                placeholderTextColor="#8a90a0"
                style={styles.input}
              />
              {showRoleBadge ? (
                <Text style={styles.roleHintText}>
                  {t('settings.role_system_hint')}: {t(CHURCH_ROLE_I18N_KEYS[userRole])}
                </Text>
              ) : null}

              <Text style={styles.inputLabel}>{t('settings.country')}</Text>
              <TextInput
                value={homeCountryInput}
                onChangeText={setHomeCountryInput}
                placeholder={t('settings.region_placeholder')}
                placeholderTextColor="#8a90a0"
                style={styles.input}
              />

              <Pressable
                disabled={isSavingProfile}
                onPress={handleSaveProfile}
                style={[styles.saveProfileButton, isSavingProfile ? styles.disabledButton : null]}
              >
                {isSavingProfile ? (
                  <ActivityIndicator color={colors.white} />
                ) : (
                  <Text style={styles.saveProfileButtonText}>{t('settings.save_profile')}</Text>
                )}
              </Pressable>
            </View>

            <View style={styles.panel}>
              <PanelTitle title={t('settings.gospel_language')} />
              <Text style={styles.languageHelpText}>{t('settings.gospel_language_help')}</Text>
              <View style={styles.languageGrid}>
                {gospelLanguages.map((gospelLanguage) => {
                  const isSelected = preferredGospelLanguage === gospelLanguage.code;

                  return (
                    <Pressable
                      key={gospelLanguage.code}
                      onPress={() => handleSavePreferredLanguage(gospelLanguage.code)}
                      style={[
                        styles.languageChip,
                        isSelected ? styles.languageChipSelected : null,
                      ]}
                    >
                      <Text
                        style={[
                          styles.languageChipFlag,
                          isSelected ? styles.languageChipFlagSelected : null,
                        ]}
                      >
                        {gospelLanguage.flag}
                      </Text>
                      <Text
                        style={[
                          styles.languageChipText,
                          isSelected ? styles.languageChipTextSelected : null,
                        ]}
                        numberOfLines={1}
                      >
                        {gospelLanguage.nativeName}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>

              <View style={styles.helperSettingBox}>
                <View style={styles.helperSettingTextBox}>
                  <Text style={styles.helperSettingTitle}>{t('settings.korean_helper')}</Text>
                  <Text style={styles.helperSettingDescription}>{t('settings.korean_helper_desc')}</Text>
                </View>
                <Pressable
                  onPress={handleToggleKoreanHelper}
                  style={[styles.helperToggleButton, showKoreanHelper ? styles.helperToggleButtonOn : null]}
                >
                  <Text
                    style={[
                      styles.helperToggleButtonText,
                      showKoreanHelper ? styles.helperToggleButtonTextOn : null,
                    ]}
                  >
                    {showKoreanHelper ? t('common.on') : t('common.off')}
                  </Text>
                </Pressable>
              </View>
            </View>

            {showChurchPanel ? (
              <View style={styles.panel}>
                <PanelTitle title={t('settings.church_management')} />
                {showLinkMenu ? (
                  <TrainingMenuItem
                    highlighted={showLinkPrompt}
                    icon={<Text style={styles.trainingIconText}>연</Text>}
                    title={t('settings.link_member')}
                    subtitle={t('settings.link_member_sub')}
                    onPress={() => router.push('/link-member' as Href)}
                  />
                ) : null}
                {showRoleMenu ? (
                  <TrainingMenuItem
                    icon={<Text style={styles.trainingIconText}>직</Text>}
                    title={t('settings.role_management')}
                    subtitle={t('settings.role_management_sub')}
                    onPress={() => router.push('/role-management' as Href)}
                  />
                ) : null}
                {showDistrictMenu ? (
                  <TrainingMenuItem
                    icon={<Text style={styles.trainingIconText}>구</Text>}
                    title={t('settings.district_management')}
                    subtitle={t('settings.district_management_sub')}
                    onPress={() => router.push('/district-management' as Href)}
                  />
                ) : null}
              </View>
            ) : null}

            <View style={styles.panel}>
              <PanelTitle title={t('settings.region_stats')} />
              <Text style={styles.languageHelpText}>{t('settings.region_stats_help')}</Text>
              <View style={styles.statGrid}>
                <View style={styles.statCard}>
                  <Text style={styles.statValue}>{regionStats?.totalAmphoes ?? '—'}</Text>
                  <Text style={styles.statLabel}>{t('settings.stat_total_amphoes')}</Text>
                </View>
                <View style={styles.statCard}>
                  <Text style={[styles.statValue, styles.statValueGreen]}>
                    {regionStats?.reachedAmphoes ?? '—'}
                  </Text>
                  <Text style={styles.statLabel}>{t('settings.stat_with_church')}</Text>
                </View>
                <View style={styles.statCard}>
                  <Text style={[styles.statValue, styles.statValueRed]}>
                    {regionStats ? unreachedAmphoes : '—'}
                  </Text>
                  <Text style={styles.statLabel}>{t('settings.stat_no_church')}</Text>
                </View>
                <View style={styles.statCard}>
                  <Text style={styles.statValue}>{regionStats?.totalHouseChurches ?? '—'}</Text>
                  <Text style={styles.statLabel}>{t('settings.stat_house_churches')}</Text>
                </View>
              </View>
              <Pressable
                onPress={() => router.push('/map?focus=admin' as Href)}
                style={styles.mapLinkButton}
              >
                <Text style={styles.mapLinkButtonText}>{t('settings.open_map_regions')}</Text>
              </Pressable>
            </View>

            <View style={styles.panel}>
              <PanelTitle title={t('settings.field_manual')} />
              <TrainingMenuItem
                icon={<Text style={styles.trainingIconText}>1</Text>}
                title={t('settings.manual_gospel')}
                subtitle={t('settings.manual_gospel_sub')}
                onPress={() =>
                  setManualModal({
                    title: t('settings.manual_gospel'),
                    body: t('settings.manual_gospel_body'),
                  })
                }
              />
              <TrainingMenuItem
                icon={<Text style={styles.trainingIconText}>2</Text>}
                title={t('settings.manual_house')}
                subtitle={t('settings.manual_house_sub')}
                onPress={() =>
                  setManualModal({
                    title: t('settings.manual_house'),
                    body: t('settings.manual_house_body'),
                  })
                }
              />
              <TrainingMenuItem
                icon={<Text style={styles.trainingIconText}>3</Text>}
                title={t('settings.manual_map')}
                subtitle={t('settings.manual_map_sub')}
                onPress={() =>
                  setManualModal({
                    title: t('settings.manual_map'),
                    body: t('settings.manual_map_body'),
                  })
                }
              />
            </View>

            <View style={styles.panel}>
              <PanelTitle title={t('settings.data_tools')} />
              <TrainingMenuItem
                icon={<Text style={styles.trainingIconText}>↑</Text>}
                title={t('settings.export_data')}
                subtitle={t('settings.export_data_sub')}
                onPress={() => router.push('/export-data' as Href)}
              />
              <TrainingMenuItem
                icon={<Text style={styles.trainingIconText}>↓</Text>}
                title={t('settings.import_data')}
                subtitle={t('settings.import_data_sub')}
                onPress={() => router.push('/import-data' as Href)}
              />
            </View>

            <View style={styles.panel}>
              <PanelTitle title={t('settings.data_status')} />
              <InfoRow
                label={t('settings.saved_encounters')}
                value={`${countryEncounterCount}${t('dashboard.count_unit')}`}
              />
              <InfoRow label={t('settings.gospel_scripts')} value={`${dataStatus.scripts}`} />
              <InfoRow label="Supabase URL" value={projectUrl.replace('https://', '')} />
            </View>

            <View style={styles.panel}>
              <PanelTitle title={t('settings.guide_title')} />
              <GuideStep number="1" title={t('tabs.gospel')} text={t('settings.guide_1_text')} />
              <GuideStep number="2" title={t('tabs.map')} text={t('settings.guide_2_text')} />
              <GuideStep number="3" title={t('tabs.house_church')} text={t('settings.guide_3_text')} />
              <GuideStep number="4" title={t('tabs.dashboard')} text={t('settings.guide_4_text')} />
              <GuideStep number="5" title={t('tabs.more')} text={t('settings.guide_5_text')} />
            </View>

            <Pressable onPress={loadSettingsData} style={styles.secondaryButton}>
              <Text style={styles.secondaryButtonText}>{t('settings.refresh_status')}</Text>
            </Pressable>

            <Pressable
              disabled={isSigningOut}
              onPress={handleSignOut}
              style={[styles.logoutButton, isSigningOut ? styles.disabledButton : null]}
            >
              {isSigningOut ? (
                <ActivityIndicator color={colors.white} />
              ) : (
                <Text style={styles.logoutButtonText}>{t('settings.logout')}</Text>
              )}
            </Pressable>
          </>
        )}
        </View>
      </ScreenShell>

      {/* UI 언어 선택 모달 — 선택 즉시 LanguageContext state가 바뀌며 전체 UI가 갱신됩니다. */}
      <Modal
        visible={isLanguageModalVisible}
        animationType="slide"
        transparent
        onRequestClose={() => setIsLanguageModalVisible(false)}
      >
        <View style={styles.languageModalBackdrop}>
          <View style={styles.languageModalCard}>
            <Text style={styles.languageModalTitle}>{t('settings.language')}</Text>
            <Text style={styles.languageModalHint}>
              ภาษาไทย / 한국어 / English / हिन्दी — {t('settings.language_modal_hint')}
            </Text>

            {UI_LANGUAGE_OPTIONS.map((option) => {
              const isSelected = language === option.code;

              return (
                <Pressable
                  key={option.code}
                  onPress={() => handleSelectUiLanguage(option.code)}
                  style={[
                    styles.languageOptionRow,
                    isSelected ? styles.languageOptionRowSelected : null,
                  ]}
                >
                  <Text style={styles.languageOptionFlag}>{option.flag}</Text>
                  <Text
                    style={[
                      styles.languageOptionLabel,
                      isSelected ? styles.languageOptionLabelSelected : null,
                    ]}
                  >
                    {option.label}
                  </Text>
                  {isSelected ? <Text style={styles.languageOptionCheck}>✓</Text> : null}
                </Pressable>
              );
            })}

            <Pressable
              onPress={() => setIsLanguageModalVisible(false)}
              style={styles.languageModalCloseButton}
            >
              <Text style={styles.languageModalCloseText}>{t('common.close')}</Text>
            </Pressable>
          </View>
        </View>
      </Modal>

      <Modal
        visible={manualModal != null}
        animationType="slide"
        transparent
        onRequestClose={() => setManualModal(null)}
      >
        <View style={styles.languageModalBackdrop}>
          <View style={styles.languageModalCard}>
            <Text style={styles.languageModalTitle}>{manualModal?.title}</Text>
            <Text style={styles.manualBodyText}>{manualModal?.body}</Text>
            <Pressable onPress={() => setManualModal(null)} style={styles.languageModalCloseButton}>
              <Text style={styles.languageModalCloseText}>{t('common.close')}</Text>
            </Pressable>
          </View>
        </View>
      </Modal>
    </>
  );
}

function PanelTitle({ title }: { title: string }) {
  return (
    <View style={styles.panelTitleRow}>
      <View style={styles.panelTitleMark} />
      <Text style={styles.panelTitle}>{title}</Text>
    </View>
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

function TrainingMenuItem({
  icon,
  title,
  subtitle,
  onPress,
  highlighted = false,
}: {
  icon: ReactNode;
  title: string;
  subtitle: string;
  onPress: () => void;
  highlighted?: boolean;
}) {
  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [
        styles.trainingMenuItem,
        highlighted ? styles.trainingMenuItemHighlight : null,
        pressed ? styles.pressed : null,
      ]}
    >
      <View style={styles.trainingIconBox}>{icon}</View>
      <View style={styles.trainingMenuBody}>
        <Text style={styles.trainingMenuTitle}>{title}</Text>
        <Text style={styles.trainingMenuSubtitle}>{subtitle}</Text>
      </View>
      <Text style={styles.trainingArrow}>›</Text>
    </Pressable>
  );
}

function GuideStep({ number, title, text }: { number: string; title: string; text: string }) {
  return (
    <View style={styles.guideStep}>
      <View style={styles.guideNumber}>
        <Text style={styles.guideNumberText}>{number}</Text>
      </View>
      <View style={styles.guideBody}>
        <Text style={styles.guideTitle}>{title}</Text>
        <Text style={styles.guideText}>{text}</Text>
      </View>
    </View>
  );
}

const colors = {
  ink: '#1a1f2e',
  paper: '#f4f1ea',
  gold: '#d4a843',
  green: '#2f9e6e',
  red: '#d84848',
  muted: '#6b7180',
  line: 'rgba(26,31,46,0.08)',
  white: '#ffffff',
};

const styles = StyleSheet.create({
  header: {
    paddingHorizontal: 18,
    paddingTop: 18,
    paddingBottom: 4,
    marginBottom: 14,
  },
  eyebrow: {
    color: colors.gold,
    fontSize: 12,
    fontWeight: '900',
    letterSpacing: 1.8,
    marginBottom: 7,
  },
  title: {
    color: colors.ink,
    fontSize: 28,
    fontWeight: '900',
    letterSpacing: -0.9,
  },
  description: {
    marginTop: 8,
    color: colors.muted,
    fontSize: 14,
    lineHeight: 22,
  },
  loadingCard: {
    minHeight: 220,
    backgroundColor: colors.white,
    borderRadius: 22,
    borderWidth: 1,
    borderColor: colors.line,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 22,
  },
  loadingText: {
    marginTop: 10,
    color: colors.muted,
    fontSize: 14,
  },
  profileCard: {
    backgroundColor: colors.white,
    borderRadius: 22,
    borderWidth: 1,
    borderColor: colors.line,
    padding: 18,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    marginBottom: 14,
  },
  avatar: {
    width: 56,
    height: 56,
    borderRadius: 18,
    backgroundColor: colors.ink,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: {
    color: colors.gold,
    fontSize: 24,
    fontWeight: '900',
  },
  profileBody: {
    flex: 1,
  },
  profileName: {
    color: colors.ink,
    fontSize: 18,
    fontWeight: '900',
    flexShrink: 1,
  },
  profileNameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 8,
  },
  roleBadge: {
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  roleBadgeText: {
    fontSize: 11,
    fontWeight: '800',
  },
  roleUnassignedHint: {
    marginTop: 8,
    color: '#8a6a12',
    fontSize: 12,
    lineHeight: 18,
    fontWeight: '600',
  },
  variantBadge: {
    backgroundColor: '#fef3c7',
  },
  variantBadgeText: {
    color: '#92400e',
  },
  profileEmail: {
    marginTop: 4,
    color: colors.muted,
    fontSize: 13,
  },
  panel: {
    backgroundColor: colors.white,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: colors.line,
    padding: 18,
    marginBottom: 14,
  },
  panelTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 14,
  },
  panelTitleMark: {
    width: 4,
    height: 16,
    borderRadius: 2,
    backgroundColor: colors.gold,
  },
  panelTitle: {
    color: '#3c4254',
    fontSize: 14,
    fontWeight: '900',
    letterSpacing: 0.4,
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
  },
  infoValue: {
    flex: 1,
    color: colors.ink,
    fontSize: 13,
    fontWeight: '800',
    textAlign: 'right',
  },
  trainingMenuItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: '#fbfaf7',
    padding: 14,
    marginBottom: 10,
  },
  trainingMenuItemHighlight: {
    backgroundColor: '#f7e8b8',
    borderColor: '#d4a843',
  },
  trainingIconBox: {
    width: 46,
    height: 46,
    borderRadius: 16,
    backgroundColor: colors.white,
    borderWidth: 1,
    borderColor: colors.line,
    alignItems: 'center',
    justifyContent: 'center',
  },
  trainingIconText: {
    color: colors.green,
    fontSize: 18,
    fontWeight: '900',
  },
  trainingMenuBody: {
    flex: 1,
  },
  trainingMenuTitle: {
    color: colors.ink,
    fontSize: 15,
    fontWeight: '900',
  },
  trainingMenuSubtitle: {
    marginTop: 5,
    color: colors.muted,
    fontSize: 12,
    lineHeight: 18,
  },
  trainingArrow: {
    color: colors.gold,
    fontSize: 26,
    fontWeight: '900',
  },
  inputLabel: {
    color: colors.muted,
    fontSize: 12,
    fontWeight: '900',
    letterSpacing: 0.6,
    marginBottom: 8,
  },
  input: {
    minHeight: 50,
    borderRadius: 15,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: '#fbfaf7',
    paddingHorizontal: 14,
    color: colors.ink,
    fontSize: 14,
    marginBottom: 13,
  },
  saveProfileButton: {
    minHeight: 50,
    borderRadius: 15,
    backgroundColor: colors.green,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 2,
  },
  saveProfileButtonText: {
    color: colors.white,
    fontSize: 15,
    fontWeight: '900',
  },
  languageHelpText: {
    color: colors.muted,
    fontSize: 13,
    lineHeight: 20,
    marginBottom: 14,
  },
  roleHintText: {
    marginTop: -4,
    marginBottom: 12,
    color: colors.muted,
    fontSize: 12,
    fontWeight: '600',
  },
  languageGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginBottom: 14,
  },
  languageChip: {
    width: '48%',
    flexGrow: 1,
    minHeight: 52,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: '#fbfaf7',
    paddingHorizontal: 12,
    paddingVertical: 10,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  languageChipSelected: {
    backgroundColor: colors.ink,
    borderColor: colors.ink,
  },
  languageChipFlag: {
    color: colors.gold,
    fontSize: 12,
    fontWeight: '900',
    minWidth: 24,
  },
  languageChipFlagSelected: {
    color: colors.gold,
  },
  languageChipText: {
    flex: 1,
    color: colors.ink,
    fontSize: 14,
    fontWeight: '800',
  },
  languageChipTextSelected: {
    color: colors.white,
  },
  languageRow: {
    gap: 10,
  },
  languageButton: {
    borderRadius: 17,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: '#fbfaf7',
    padding: 14,
  },
  languageButtonSelected: {
    backgroundColor: colors.ink,
    borderColor: colors.ink,
  },
  languageFlag: {
    color: colors.gold,
    fontSize: 12,
    fontWeight: '900',
    marginBottom: 8,
  },
  languageFlagSelected: {
    color: colors.gold,
  },
  languageText: {
    color: colors.ink,
    fontSize: 16,
    fontWeight: '900',
  },
  languageTextSelected: {
    color: colors.white,
  },
  languageNative: {
    marginTop: 4,
    color: colors.muted,
    fontSize: 13,
    fontWeight: '700',
  },
  languageNativeSelected: {
    color: 'rgba(255,255,255,0.72)',
  },
  statGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginBottom: 12,
  },
  statCard: {
    width: '48%',
    flexGrow: 1,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: '#fbfaf7',
    paddingVertical: 12,
    paddingHorizontal: 12,
  },
  statValue: {
    color: colors.ink,
    fontSize: 22,
    fontWeight: '900',
  },
  statValueGreen: {
    color: colors.green,
  },
  statValueRed: {
    color: '#c45c4a',
  },
  statLabel: {
    marginTop: 4,
    color: colors.muted,
    fontSize: 12,
    fontWeight: '700',
    lineHeight: 16,
  },
  mapLinkButton: {
    minHeight: 46,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: colors.line,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.white,
  },
  mapLinkButtonText: {
    color: colors.ink,
    fontSize: 14,
    fontWeight: '800',
  },
  manualBodyText: {
    color: colors.ink,
    fontSize: 14,
    lineHeight: 22,
    marginBottom: 18,
  },
  helperSettingBox: {
    marginTop: 14,
    borderRadius: 17,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: '#fbfaf7',
    padding: 14,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  helperSettingTextBox: {
    flex: 1,
  },
  helperSettingTitle: {
    color: colors.ink,
    fontSize: 14,
    fontWeight: '900',
    marginBottom: 4,
  },
  helperSettingDescription: {
    color: colors.muted,
    fontSize: 12,
    lineHeight: 18,
  },
  helperToggleButton: {
    minWidth: 58,
    minHeight: 38,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.white,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 12,
  },
  helperToggleButtonOn: {
    backgroundColor: colors.ink,
    borderColor: colors.ink,
  },
  helperToggleButtonText: {
    color: colors.muted,
    fontSize: 12,
    fontWeight: '900',
  },
  helperToggleButtonTextOn: {
    color: colors.white,
  },
  guideStep: {
    flexDirection: 'row',
    gap: 12,
    marginBottom: 14,
  },
  guideNumber: {
    width: 34,
    height: 34,
    borderRadius: 12,
    backgroundColor: '#eafaf2',
    alignItems: 'center',
    justifyContent: 'center',
  },
  guideNumberText: {
    color: colors.green,
    fontSize: 15,
    fontWeight: '900',
  },
  guideBody: {
    flex: 1,
  },
  guideTitle: {
    color: colors.ink,
    fontSize: 14,
    fontWeight: '900',
  },
  guideText: {
    marginTop: 3,
    color: colors.muted,
    fontSize: 13,
    lineHeight: 19,
  },
  secondaryButton: {
    minHeight: 52,
    borderRadius: 15,
    backgroundColor: colors.white,
    borderWidth: 1,
    borderColor: colors.line,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 10,
  },
  secondaryButtonText: {
    color: colors.ink,
    fontSize: 15,
    fontWeight: '900',
  },
  logoutButton: {
    minHeight: 52,
    borderRadius: 15,
    backgroundColor: colors.red,
    alignItems: 'center',
    justifyContent: 'center',
  },
  logoutButtonText: {
    color: colors.white,
    fontSize: 15,
    fontWeight: '900',
  },
  languageModalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(26,31,46,0.45)',
    justifyContent: 'flex-end',
  },
  languageModalCard: {
    backgroundColor: colors.white,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    paddingHorizontal: 22,
    paddingTop: 22,
    paddingBottom: 28,
  },
  languageModalTitle: {
    color: colors.ink,
    fontSize: 20,
    fontWeight: '900',
  },
  languageModalHint: {
    marginTop: 8,
    marginBottom: 16,
    color: colors.muted,
    fontSize: 13,
    lineHeight: 20,
  },
  languageOptionRow: {
    minHeight: 58,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: '#fbfaf7',
    paddingHorizontal: 16,
    marginBottom: 10,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  languageOptionRowSelected: {
    backgroundColor: colors.ink,
    borderColor: colors.ink,
  },
  languageOptionFlag: {
    fontSize: 24,
  },
  languageOptionLabel: {
    flex: 1,
    color: colors.ink,
    fontSize: 17,
    fontWeight: '800',
  },
  languageOptionLabelSelected: {
    color: colors.white,
  },
  languageOptionCheck: {
    color: colors.gold,
    fontSize: 20,
    fontWeight: '900',
  },
  languageModalCloseButton: {
    marginTop: 6,
    minHeight: 48,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: colors.line,
    alignItems: 'center',
    justifyContent: 'center',
  },
  languageModalCloseText: {
    color: colors.ink,
    fontSize: 15,
    fontWeight: '800',
  },
  disabledButton: {
    opacity: 0.55,
  },
  pressed: {
    transform: [{ scale: 0.98 }],
  },
});
