// src/app/import-data.tsx
// 예전 사역 기록(엑셀·구글시트 CSV)을 Supabase encounters로 가져옵니다.
// - CSV 텍스트를 붙여넣기 → 미리보기 → 일괄 저장
// - GPS가 있으면 지도 핀 + amphoe(군) 코드를 자동 채웁니다 (치앙마이·송클라/핫야이 포함)
// - GPS 없이도 장소명에 핫야이/치앙마이 등이 있으면 시 중심 대략 좌표를 채울 수 있습니다

import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';

import { ScreenShell } from '@/components/ScreenShell';
import { useLanguage } from '@/contexts/LanguageContext';
import { resolveAdminArea } from '@/lib/geoLookup';
import {
  applyApproxGpsFromPlaceNames,
  ENCOUNTER_IMPORT_TEMPLATE_CSV,
  parseEncounterImportCsv,
  type ParsedImportRow,
} from '@/lib/import-encounters-csv';
import { supabase } from '@/lib/supabase';

const colors = {
  paper: '#f4f1ea',
  white: '#ffffff',
  ink: '#1a1f2e',
  muted: '#6b7180',
  gold: '#d4a843',
  green: '#2f9e6e',
  red: '#d84848',
  line: 'rgba(26,31,46,0.08)',
};

export default function ImportDataScreen() {
  const { t } = useLanguage();
  const [csvText, setCsvText] = useState('');
  const [isImporting, setIsImporting] = useState(false);
  const [progress, setProgress] = useState('');
  /** 장소명으로 핫야이/치앙마이 등 대략 GPS 채우기 */
  const [useApproxPlaceGps, setUseApproxPlaceGps] = useState(true);
  /** GPS(또는 대략 GPS) 있는 행만 가져오기 */
  const [gpsOnly, setGpsOnly] = useState(false);

  const parsed = useMemo(() => {
    if (!csvText.trim()) {
      return null;
    }
    const base = parseEncounterImportCsv(csvText);
    if (!useApproxPlaceGps) {
      return { ...base, approxCount: 0 };
    }
    const filled = applyApproxGpsFromPlaceNames(base.rows);
    return {
      ...base,
      rows: filled.rows,
      gpsCount: filled.rows.filter((row) => row.hasGps).length,
      noGpsCount: filled.rows.filter((row) => !row.hasGps).length,
      approxCount: filled.approxCount,
    };
  }, [csvText, useApproxPlaceGps]);

  const rowsToImport = useMemo(() => {
    if (!parsed) {
      return [];
    }
    return gpsOnly ? parsed.rows.filter((row) => row.hasGps) : parsed.rows;
  }, [gpsOnly, parsed]);

  const header = (
    <View style={styles.header}>
      <Pressable onPress={() => router.back()} style={styles.backButton}>
        <Text style={styles.backButtonText}>← {t('common.back')}</Text>
      </Pressable>
      <Text style={styles.eyebrow}>DATA</Text>
      <Text style={styles.title}>{t('import.title')}</Text>
      <Text style={styles.description}>{t('import.description')}</Text>
    </View>
  );

  function handleLoadTemplate() {
    setCsvText(ENCOUNTER_IMPORT_TEMPLATE_CSV);
  }

  async function handleImport() {
    if (rowsToImport.length === 0) {
      Alert.alert(t('import.title'), t('import.no_valid_rows'));
      return;
    }

    setIsImporting(true);
    setProgress('');
    try {
      const {
        data: { user },
        error: userError,
      } = await supabase.auth.getUser();
      if (userError) throw userError;
      if (!user) throw new Error(t('import.need_login'));

      let saved = 0;
      let failed = 0;
      const total = rowsToImport.length;

      // 일괄 속도: Google reverse geocode는 생략하고 오프라인 amphoe만 채웁니다.
      for (let i = 0; i < rowsToImport.length; i += 1) {
        const row = rowsToImport[i];
        setProgress(`${i + 1} / ${total}`);
        try {
          await insertEncounterRowFast(user.id, row);
          saved += 1;
        } catch (error) {
          failed += 1;
          console.warn('[import] row failed', row.line, error);
        }
      }

      const gpsSaved = rowsToImport.filter((row) => row.hasGps).length;
      const doneMessage = fillTemplate(t('import.done_body'), {
        saved,
        failed,
        gps: Math.min(gpsSaved, saved),
      });
      // 웹: Alert 버튼이 약해서 window.confirm으로 지도 이동 여부를 묻습니다.
      if (Platform.OS === 'web' && typeof window !== 'undefined') {
        const goMap = window.confirm(`${t('import.done_title')}\n\n${doneMessage}\n\n${t('import.open_map')}?`);
        if (goMap) {
          router.push('/map');
        }
      } else {
        Alert.alert(t('import.done_title'), doneMessage, [
          { text: t('import.open_map'), onPress: () => router.push('/map') },
          { text: t('common.close'), style: 'cancel' },
        ]);
      }
    } catch (error) {
      const message =
        error instanceof Error ? error.message : t('import.error_generic');
      if (Platform.OS === 'web' && typeof window !== 'undefined') {
        window.alert(message);
      } else {
        Alert.alert(t('import.title'), message);
      }
    } finally {
      setIsImporting(false);
      setProgress('');
    }
  }

  return (
    <ScreenShell header={header} contentPadding={18}>
      <View style={styles.bodyPad}>
        <View style={styles.guideCard}>
          <Text style={styles.guideTitle}>{t('import.guide_title')}</Text>
          <Text style={styles.guideLine}>1. {t('import.guide_1')}</Text>
          <Text style={styles.guideLine}>2. {t('import.guide_2')}</Text>
          <Text style={styles.guideLine}>3. {t('import.guide_3')}</Text>
          <Text style={styles.guideHint}>{t('import.guide_hatyai_cm')}</Text>
        </View>

        <View style={styles.toggleRow}>
          <Pressable
            onPress={() => setUseApproxPlaceGps((v) => !v)}
            style={[styles.toggleChip, useApproxPlaceGps ? styles.toggleChipOn : null]}
          >
            <Text style={[styles.toggleText, useApproxPlaceGps ? styles.toggleTextOn : null]}>
              {t('import.approx_gps_toggle')}
            </Text>
          </Pressable>
          <Pressable
            onPress={() => setGpsOnly((v) => !v)}
            style={[styles.toggleChip, gpsOnly ? styles.toggleChipOn : null]}
          >
            <Text style={[styles.toggleText, gpsOnly ? styles.toggleTextOn : null]}>
              {t('import.gps_only_toggle')}
            </Text>
          </Pressable>
        </View>

        <View style={styles.actionRow}>
          <Pressable onPress={handleLoadTemplate} style={styles.secondaryButton}>
            <Text style={styles.secondaryButtonText}>{t('import.load_template')}</Text>
          </Pressable>
          <Pressable onPress={() => router.push('/export-data')} style={styles.linkButton}>
            <Text style={styles.linkButtonText}>{t('import.go_export')}</Text>
          </Pressable>
        </View>

        <Text style={styles.label}>{t('import.paste_label')}</Text>
        <TextInput
          value={csvText}
          onChangeText={setCsvText}
          multiline
          textAlignVertical="top"
          autoCapitalize="none"
          autoCorrect={false}
          placeholder={t('import.paste_placeholder')}
          placeholderTextColor={colors.muted}
          style={styles.csvInput}
        />

        {parsed ? (
          <View style={styles.previewCard}>
            <Text style={styles.previewTitle}>{t('import.preview_title')}</Text>
            <Text style={styles.previewLine}>
              {fillTemplate(t('import.preview_summary'), {
                total: parsed.rows.length,
                gps: parsed.gpsCount,
                noGps: parsed.noGpsCount,
                errors: parsed.errors.length,
              })}
            </Text>
            {parsed.approxCount > 0 ? (
              <Text style={styles.approxLine}>
                {fillTemplate(t('import.approx_summary'), { n: parsed.approxCount })}
              </Text>
            ) : null}
            <Text style={styles.previewLine}>
              {fillTemplate(t('import.will_import'), { n: rowsToImport.length })}
            </Text>
            {parsed.errors.slice(0, 5).map((err) => (
              <Text key={`${err.line}-${err.message}`} style={styles.errorLine}>
                L{err.line}: {err.message}
              </Text>
            ))}
            {rowsToImport.slice(0, 5).map((row) => (
              <Text key={`${row.line}-${row.encountered_at}`} style={styles.previewRow}>
                {row.approxGps ? '📌' : row.hasGps ? '📍' : '·'}{' '}
                {row.location_name || t('import.unnamed')} · {row.response_type} ·{' '}
                {row.encountered_at.slice(0, 10)}
              </Text>
            ))}
          </View>
        ) : null}

        <Pressable
          disabled={isImporting || rowsToImport.length === 0}
          onPress={handleImport}
          style={[
            styles.primaryButton,
            isImporting || rowsToImport.length === 0 ? styles.primaryButtonDisabled : null,
          ]}
        >
          {isImporting ? (
            <View style={styles.progressRow}>
              <ActivityIndicator color={colors.white} />
              {progress ? <Text style={styles.progressText}>{progress}</Text> : null}
            </View>
          ) : (
            <Text style={styles.primaryButtonText}>{t('import.run')}</Text>
          )}
        </Pressable>
      </View>
    </ScreenShell>
  );
}

/** 가져오기 전용: 오프라인 amphoe만 채우고 빠르게 insert */
async function insertEncounterRowFast(userId: string, row: ParsedImportRow) {
  const adminArea =
    row.latitude != null && row.longitude != null
      ? resolveAdminArea(row.latitude, row.longitude)
      : null;

  const { error } = await supabase.from('encounters').insert({
    user_id: userId,
    method: row.method,
    latitude: row.latitude,
    longitude: row.longitude,
    location_name: row.location_name,
    country_code: adminArea ? 'TH' : null,
    admin_level_1: adminArea?.pro_en ?? null,
    admin_level_2: adminArea?.amp_en ?? null,
    locality: row.location_name,
    region_key: adminArea
      ? `TH-${adminArea.pro_code}-${adminArea.amp_code}`
      : row.hasGps
        ? 'UNKNOWN'
        : 'UNKNOWN',
    region_label: adminArea
      ? `${adminArea.amp_en || adminArea.amp_th}, ${adminArea.pro_en || adminArea.pro_th}`
      : row.hasGps
        ? '위치 미상'
        : 'GPS 없음',
    amp_code: adminArea?.amp_code ?? null,
    amp_th: adminArea?.amp_th ?? null,
    amp_en: adminArea?.amp_en ?? null,
    pro_code: adminArea?.pro_code ?? null,
    pro_th: adminArea?.pro_th ?? null,
    pro_en: adminArea?.pro_en ?? null,
    response_type: row.response_type,
    language_code: row.language_code,
    language_name: row.language_name,
    gospel_step_reached: row.gospel_step_reached,
    notes: row.notes,
    encountered_at: row.encountered_at,
  });

  if (error) {
    throw error;
  }
}

function fillTemplate(template: string, values: Record<string, string | number>) {
  return Object.entries(values).reduce(
    (text, [key, value]) => text.replaceAll(`{{${key}}}`, String(value)),
    template
  );
}

const styles = StyleSheet.create({
  header: {
    paddingHorizontal: 18,
    paddingTop: 10,
    paddingBottom: 4,
  },
  bodyPad: { paddingBottom: 100 },
  backButton: { alignSelf: 'flex-start', marginBottom: 8, paddingVertical: 4 },
  backButtonText: { color: colors.muted, fontSize: 14, fontWeight: '700' },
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
    marginBottom: 4,
    color: colors.muted,
    fontSize: 14,
    lineHeight: 22,
  },
  guideCard: {
    backgroundColor: colors.white,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: colors.line,
    padding: 14,
    marginBottom: 12,
  },
  guideTitle: {
    color: colors.ink,
    fontSize: 15,
    fontWeight: '900',
    marginBottom: 8,
  },
  guideLine: {
    color: colors.ink,
    fontSize: 13,
    lineHeight: 20,
    fontWeight: '600',
    marginBottom: 4,
  },
  guideHint: {
    marginTop: 8,
    color: colors.muted,
    fontSize: 12,
    lineHeight: 18,
  },
  toggleRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginBottom: 12,
  },
  toggleChip: {
    borderRadius: 999,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.white,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  toggleChipOn: {
    borderColor: colors.gold,
    backgroundColor: 'rgba(212,168,67,0.16)',
  },
  toggleText: { color: colors.muted, fontSize: 12, fontWeight: '800' },
  toggleTextOn: { color: colors.ink },
  actionRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 10,
    marginBottom: 14,
  },
  secondaryButton: {
    borderRadius: 999,
    borderWidth: 1,
    borderColor: colors.gold,
    backgroundColor: 'rgba(212,168,67,0.12)',
    paddingHorizontal: 14,
    paddingVertical: 9,
  },
  secondaryButtonText: { color: colors.ink, fontSize: 13, fontWeight: '800' },
  linkButton: { paddingVertical: 8, paddingHorizontal: 4 },
  linkButtonText: { color: colors.gold, fontSize: 13, fontWeight: '800' },
  label: {
    color: colors.ink,
    fontSize: 13,
    fontWeight: '800',
    marginBottom: 8,
  },
  csvInput: {
    minHeight: 160,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.white,
    padding: 12,
    color: colors.ink,
    fontSize: 12,
    lineHeight: 18,
    fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace',
    marginBottom: 14,
  },
  previewCard: {
    backgroundColor: colors.white,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: colors.line,
    padding: 14,
    marginBottom: 14,
  },
  previewTitle: { color: colors.ink, fontSize: 15, fontWeight: '900', marginBottom: 6 },
  previewLine: { color: colors.muted, fontSize: 13, marginBottom: 6, fontWeight: '600' },
  approxLine: { color: colors.green, fontSize: 13, marginBottom: 6, fontWeight: '700' },
  previewRow: { color: colors.ink, fontSize: 12, lineHeight: 18, marginBottom: 3 },
  errorLine: { color: colors.red, fontSize: 12, lineHeight: 18, marginBottom: 2 },
  primaryButton: {
    borderRadius: 16,
    backgroundColor: colors.ink,
    paddingVertical: 14,
    alignItems: 'center',
  },
  primaryButtonDisabled: { opacity: 0.45 },
  primaryButtonText: { color: colors.white, fontSize: 15, fontWeight: '900' },
  progressRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  progressText: { color: colors.white, fontSize: 13, fontWeight: '700' },
});
