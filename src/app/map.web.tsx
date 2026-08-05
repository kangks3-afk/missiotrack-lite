// src/app/map.web.tsx
// 웹 전용 지도 대체 화면입니다.
// react-native-maps는 iOS/Android용이므로 웹에서는 안내 + 최근 전도 기록을 보여줍니다.

import { useFocusEffect } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { hasFeature } from '@/config/features';
import { useLanguage } from '@/contexts/LanguageContext';
import { supabase } from '@/lib/supabase';

type Encounter = {
  id: string;
  response_type: 'accepted' | 'interested' | 'declined' | 'revisit';
  language_name: string;
  gospel_step_reached: number;
  notes: string | null;
  encountered_at: string;
};

export default function MapWebScreen() {
  const { t } = useLanguage();
  const [encounters, setEncounters] = useState<Encounter[]>([]);

  const responseLabel = useMemo(
    () => ({
      accepted: t('response.accepted'),
      interested: t('response.interested'),
      declined: t('response.declined'),
      revisit: t('response.revisit'),
    }),
    [t]
  );
  const [isLoading, setIsLoading] = useState(true);
  const showHousePins = hasFeature('houseChurchMapPins');

  const loadEncounters = useCallback(async () => {
    setIsLoading(true);

    const { data } = await supabase
      .from('encounters')
      .select('id, response_type, language_name, gospel_step_reached, notes, encountered_at')
      .order('encountered_at', { ascending: false })
      .limit(10);

    setEncounters((data ?? []) as Encounter[]);
    setIsLoading(false);
  }, []);

  useFocusEffect(
    useCallback(() => {
      loadEncounters();
    }, [loadEncounters])
  );

  return (
    <SafeAreaView style={styles.safeArea}>
      <ScrollView contentContainerStyle={styles.content}>
        <Text style={styles.eyebrow}>TRACKING</Text>
        <Text style={styles.title}>{t('map.title')}</Text>
        <Text style={styles.description}>{t('map.web_notice')}</Text>

        <View style={styles.legend}>
          <Text style={styles.legendItem}>🔴 {t('map.legend_encounter')}</Text>
          {showHousePins ? (
            <Text style={styles.legendItem}>🔵 {t('map.legend_house_church')}</Text>
          ) : null}
        </View>

        <View style={styles.panel}>
          <Text style={styles.panelTitle}>{t('map.recent_records')}</Text>

          {isLoading ? (
            <View style={styles.loadingBox}>
              <ActivityIndicator color="#d4a843" />
              <Text style={styles.loadingText}>{t('common.loading')}</Text>
            </View>
          ) : encounters.length === 0 ? (
            <Text style={styles.emptyText}>{t('map.no_records')}</Text>
          ) : (
            encounters.map((encounter) => (
              <View key={encounter.id} style={styles.record}>
                <Text style={styles.recordTitle}>{responseLabel[encounter.response_type]}</Text>
                <Text style={styles.recordText}>
                  {encounter.language_name} · {encounter.gospel_step_reached}
                  {t('map.step_of_six')}
                </Text>
                <Text style={styles.recordNote}>{encounter.notes || t('map.no_notes')}</Text>
              </View>
            ))
          )}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: '#f4f1ea',
  },
  content: {
    paddingHorizontal: 22,
    paddingTop: 18,
    paddingBottom: 110,
  },
  eyebrow: {
    color: '#d4a843',
    fontSize: 12,
    fontWeight: '900',
    letterSpacing: 1.8,
    marginBottom: 7,
  },
  title: {
    color: '#1a1f2e',
    fontSize: 28,
    fontWeight: '900',
    letterSpacing: -0.9,
  },
  description: {
    marginTop: 8,
    color: '#6b7180',
    fontSize: 14,
    lineHeight: 22,
  },
  legend: {
    marginTop: 14,
    flexDirection: 'row',
    gap: 16,
    backgroundColor: '#ffffff',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: 'rgba(26,31,46,0.08)',
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  legendItem: {
    color: '#1a1f2e',
    fontSize: 13,
    fontWeight: '800',
  },
  panel: {
    marginTop: 18,
    backgroundColor: '#ffffff',
    borderRadius: 22,
    borderWidth: 1,
    borderColor: 'rgba(26,31,46,0.08)',
    padding: 18,
  },
  panelTitle: {
    color: '#1a1f2e',
    fontSize: 18,
    fontWeight: '900',
    marginBottom: 14,
  },
  loadingBox: {
    alignItems: 'center',
    paddingVertical: 28,
  },
  loadingText: {
    marginTop: 10,
    color: '#6b7180',
    fontSize: 13,
  },
  emptyText: {
    color: '#6b7180',
    fontSize: 14,
    lineHeight: 21,
  },
  record: {
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(26,31,46,0.08)',
  },
  recordTitle: {
    color: '#1a1f2e',
    fontSize: 15,
    fontWeight: '900',
  },
  recordText: {
    marginTop: 4,
    color: '#6b7180',
    fontSize: 13,
  },
  recordNote: {
    marginTop: 6,
    color: '#3c4254',
    fontSize: 13,
    lineHeight: 19,
  },
});
