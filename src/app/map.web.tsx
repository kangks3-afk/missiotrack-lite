// src/app/map.web.tsx
// 웹에서 지도·가져오기 결과를 브라우저로 확인하기 위한 화면입니다.
// - Supabase encounters/house_churches GPS 핀을 Leaflet(OSM)으로 표시
// - 컴팩트 카드 + 크게 보기 모달, 목록 탭 시 해당 좌표로 이동
// - ?amp= 파라미터가 있으면 해당 군 중심으로 확대 (대시보드 피드 연동)

import { createElement, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import {
  ActivityIndicator,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';

import { ScreenShell } from '@/components/ScreenShell';
import { MapPinLegend } from '@/components/MapPinLegend';
import { getCompactMapCardHeight } from '@/lib/compact-media-layout';
import { hasFeature } from '@/config/features';
import { useLanguage } from '@/contexts/LanguageContext';
import { useMapCountry } from '@/contexts/MapCountryContext';
import { getCountryDefaultRegion } from '@/lib/admin-geo';
import { getAmphoeCentroid } from '@/lib/area-breakthroughs';
import { withResolvedAmpCodes } from '@/lib/geoLookup';
import { countHiddenByMapCountry, filterForMapCountry } from '@/lib/map-country-filter';
import {
  latestRecordStartPoint,
  MAP_START_WEB_ZOOM,
  probeBrowserStartPoint,
} from '@/lib/map-start-region';
import { supabase } from '@/lib/supabase';
import { confirmDestructiveAction } from '@/lib/confirm-destructive';
import { deleteEncounterRecord } from '@/lib/delete-encounter';
import { getDisplayName } from '@/utils/privacy';

type EncounterPin = {
  id: string;
  latitude: number;
  longitude: number;
  response_type: 'accepted' | 'interested' | 'declined' | 'revisit';
  language_name: string;
  gospel_step_reached: number;
  location_name: string | null;
  alias: string | null;
  name: string | null;
  notes: string | null;
  encountered_at: string;
  amp_code: string | null;
  country_code: string | null;
};

type HousePin = {
  id: string;
  name: string;
  latitude: number;
  longitude: number;
  amp_code: string | null;
};

const RESPONSE_COLORS: Record<EncounterPin['response_type'], string> = {
  accepted: '#2f9e6e',
  interested: '#e8b53a',
  declined: '#d84848',
  revisit: '#8a6fc4',
};

const DEFAULT_MAP_ZOOM = 9;

type LeafletMarker = {
  id: string;
  lat: number;
  lng: number;
  color: string;
  title: string;
  subtitle: string;
  icon?: 'circle' | 'plus';
};

/** Leaflet HTML (iframe srcDoc) — 웹에서 GPS 핀 확인용 */
function buildLeafletHtml(options: {
  latitude: number;
  longitude: number;
  zoom: number;
  fitAll: boolean;
  selectedId?: string | null;
  markers: LeafletMarker[];
}) {
  const { latitude, longitude, zoom, fitAll, markers, selectedId } = options;
  const safeMarkers = JSON.stringify(markers);
  const safeSelectedId = JSON.stringify(selectedId ?? '');
  return `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1" />
  <link rel="stylesheet" href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css" />
  <script src="https://unpkg.com/leaflet@1.9.4/dist/leaflet.js"></script>
  <style>
    html, body, #map { height: 100%; margin: 0; padding: 0; background: #dce8d6; }
    .mt-house-plus {
      width: 100%; height: 100%;
      border: 2px solid #fff; border-radius: 6px;
      display: flex; align-items: center; justify-content: center;
      color: #fff; font-weight: 900; font-size: 16px; line-height: 1;
      box-shadow: 0 1px 4px rgba(0,0,0,0.35);
    }
    .mt-house-plus.selected { border-color: #1a1f2e; border-width: 3px; font-size: 18px; }
  </style>
</head>
<body>
  <div id="map"></div>
  <script>
    const map = L.map('map', { zoomControl: true }).setView([${latitude}, ${longitude}], ${zoom});
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution: '&copy; OpenStreetMap'
    }).addTo(map);
    const markers = ${safeMarkers};
    const selectedId = ${safeSelectedId};
    const layers = [];
    let selectedLayer = null;
    markers.forEach(function (m) {
      const isSelected = selectedId && m.id === selectedId;
      const isHouse = m.icon === 'plus';
      var layer;
      if (isHouse) {
        var size = isSelected ? 28 : 22;
        var icon = L.divIcon({
          className: 'mt-house-icon',
          html: '<div class="mt-house-plus' + (isSelected ? ' selected' : '') + '" style="background:' + (m.color || '#2563eb') + '">+</div>',
          iconSize: [size, size],
          iconAnchor: [size / 2, size / 2],
          popupAnchor: [0, -size / 2]
        });
        layer = L.marker([m.lat, m.lng], { icon: icon });
      } else {
        layer = L.circleMarker([m.lat, m.lng], {
          radius: isSelected ? 12 : 8,
          color: isSelected ? '#1a1f2e' : '#ffffff',
          weight: isSelected ? 3 : 2,
          fillColor: m.color || '#d4a843',
          fillOpacity: 0.95,
        });
      }
      layer.bindPopup('<strong>' + (m.title || '') + '</strong><br/>' + (m.subtitle || ''));
      layer.addTo(map);
      layers.push(layer);
      if (isSelected) {
        selectedLayer = layer;
      }
    });
    if (${fitAll ? 'true' : 'false'} && layers.length > 0 && !selectedId) {
      try {
        map.fitBounds(L.featureGroup(layers).getBounds().pad(0.35));
      } catch (e) {}
    }
    if (selectedLayer) {
      var sel = markers.find(function (m) { return m.id === selectedId; });
      if (sel) {
        map.setView([sel.lat, sel.lng], Math.max(${zoom}, 15));
      }
      setTimeout(function () { selectedLayer.openPopup(); }, 250);
    }
    setTimeout(function () { map.invalidateSize(); }, 200);
  </script>
</body>
</html>`;
}

function WebLeafletMap({
  latitude,
  longitude,
  zoom,
  markers,
  fitAll,
  selectedId,
  expanded,
}: {
  latitude: number;
  longitude: number;
  zoom: number;
  fitAll: boolean;
  selectedId?: string | null;
  markers: LeafletMarker[];
  expanded?: boolean;
}) {
  const markerKey = markers.map((m) => `${m.id}:${m.lat}:${m.lng}`).join('|');
  const html = useMemo(
    () => buildLeafletHtml({ latitude, longitude, zoom, fitAll, markers, selectedId }),
    [fitAll, latitude, longitude, markers, selectedId, zoom]
  );

  return (
    <View style={expanded ? styles.mapExpanded : styles.mapFill}>
      {createElement('iframe', {
        key: `${latitude}-${longitude}-${zoom}-${fitAll}-${selectedId ?? ''}-${markerKey}`,
        srcDoc: html,
        title: 'Missiotrack map',
        style: {
          border: 0,
          width: '100%',
          height: '100%',
          display: 'block',
        },
      })}
    </View>
  );
}

export default function MapWebScreen() {
  const { height: windowHeight } = useWindowDimensions();
  const compactMapHeight = getCompactMapCardHeight(windowHeight);
  const { t } = useLanguage();
  const { mapCountry } = useMapCountry();
  const countryCenter = useMemo(() => {
    const region = getCountryDefaultRegion(mapCountry);
    return {
      latitude: region.latitude,
      longitude: region.longitude,
      zoom: DEFAULT_MAP_ZOOM,
    };
  }, [mapCountry]);
  const params = useLocalSearchParams<{
    amp?: string | string[];
    focus?: string | string[];
    encounter?: string | string[];
  }>();
  const focusAmp = useMemo(() => {
    const raw = Array.isArray(params.amp) ? params.amp[0] : params.amp;
    return raw?.trim() || null;
  }, [params.amp]);
  const focusEncounterId = useMemo(() => {
    const raw = Array.isArray(params.encounter) ? params.encounter[0] : params.encounter;
    return raw?.trim() || null;
  }, [params.encounter]);

  const [encounters, setEncounters] = useState<EncounterPin[]>([]);
  const [houses, setHouses] = useState<HousePin[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isMapExpanded, setIsMapExpanded] = useState(false);
  const [focus, setFocus] = useState<{ latitude: number; longitude: number; zoom: number } | null>(
    null
  );
  /** true면 목록/군 포커스 — 전체 fitBounds를 쓰지 않음 */
  const [centerLocked, setCenterLocked] = useState(false);
  const [selectedEncounterId, setSelectedEncounterId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const appliedGpsForCountryRef = useRef<string | null>(null);
  const appliedEncounterParamRef = useRef<string | null>(null);
  const showHousePins = hasFeature('houseChurchMapPins');

  const responseLabel = useMemo(
    () => ({
      accepted: t('response.accepted'),
      interested: t('response.interested'),
      declined: t('response.declined'),
      revisit: t('response.revisit'),
    }),
    [t]
  );

  const loadMapData = useCallback(async () => {
    setIsLoading(true);
    try {
      const housePromise = showHousePins
        ? supabase
            .from('house_churches')
            .select('id, name, latitude, longitude, amp_code')
            .eq('is_active', true)
            .limit(100)
        : Promise.resolve({ data: [] as unknown[], error: null });

      const privacySelect =
        'id, latitude, longitude, location_name, alias, name, response_type, language_name, gospel_step_reached, notes, encountered_at, amp_code, country_code';
      const withAmpSelect =
        'id, latitude, longitude, location_name, response_type, language_name, gospel_step_reached, notes, encountered_at, amp_code, country_code';
      const baseSelect =
        'id, latitude, longitude, location_name, response_type, language_name, gospel_step_reached, notes, encountered_at, amp_code';
      const bareSelect =
        'id, latitude, longitude, location_name, response_type, language_name, gospel_step_reached, notes, encountered_at';

      let encounterQuery = await supabase
        .from('encounters')
        .select(privacySelect)
        .order('encountered_at', { ascending: false })
        .limit(200);

      if (encounterQuery.error) {
        encounterQuery = await supabase
          .from('encounters')
          .select(withAmpSelect)
          .order('encountered_at', { ascending: false })
          .limit(200);
      }
      if (encounterQuery.error) {
        encounterQuery = await supabase
          .from('encounters')
          .select(baseSelect)
          .order('encountered_at', { ascending: false })
          .limit(200);
      }
      if (encounterQuery.error) {
        encounterQuery = await supabase
          .from('encounters')
          .select(bareSelect)
          .order('encountered_at', { ascending: false })
          .limit(200);
      }

      const { data: houseData } = await housePromise;
      const encounterData = encounterQuery.data;

      const toCoord = (value: unknown): number | null => {
        if (value == null || value === '') return null;
        const n = Number(value);
        return Number.isFinite(n) ? n : null;
      };

      if (encounterQuery.error) {
        console.warn('[map.web] encounter load error', encounterQuery.error.message);
      } else {
        console.log('[map.web] encounters loaded', (encounterData ?? []).length);
      }

      const nextEncounters = withResolvedAmpCodes(
        ((encounterData ?? []) as Record<string, unknown>[]).map((row) => ({
          id: String(row.id),
          latitude: toCoord(row.latitude),
          longitude: toCoord(row.longitude),
          location_name: (row.location_name as string | null) ?? null,
          alias: row.alias != null ? String(row.alias) : null,
          name: row.name != null ? String(row.name) : null,
          response_type: row.response_type as EncounterPin['response_type'],
          language_name: String(row.language_name ?? ''),
          gospel_step_reached: Number(row.gospel_step_reached ?? 0),
          notes: (row.notes as string | null) ?? null,
          encountered_at: String(row.encountered_at ?? ''),
          amp_code: row.amp_code != null ? String(row.amp_code) : null,
          country_code: row.country_code != null ? String(row.country_code) : null,
        }))
      ).filter(
        (row): row is EncounterPin =>
          row.latitude != null &&
          row.longitude != null &&
          Number.isFinite(row.latitude) &&
          Number.isFinite(row.longitude)
      );

      console.log('[map.web] encounters with GPS pins', nextEncounters.length);

      const nextHouses = withResolvedAmpCodes(
        ((houseData ?? []) as Record<string, unknown>[]).map((row) => ({
          id: String(row.id),
          name: String(row.name ?? t('map.unnamed_house')),
          latitude: toCoord(row.latitude),
          longitude: toCoord(row.longitude),
          amp_code: row.amp_code != null ? String(row.amp_code) : null,
        }))
      ).filter(
        (row): row is HousePin =>
          row.latitude != null &&
          row.longitude != null &&
          Number.isFinite(row.latitude) &&
          Number.isFinite(row.longitude)
      );

      setEncounters(nextEncounters);
      setHouses(nextHouses);
    } finally {
      setIsLoading(false);
    }
  }, [showHousePins, t]);

  useFocusEffect(
    useCallback(() => {
      loadMapData();
    }, [loadMapData])
  );

  function confirmDeleteEncounter(encounterId: string) {
    confirmDestructiveAction({
      title: t('encounter.delete_confirm_title'),
      message: t('encounter.delete_confirm_body'),
      confirmLabel: t('encounter.delete'),
      cancelLabel: t('common.cancel'),
      onConfirm: () => {
        void (async () => {
          setDeletingId(encounterId);
          try {
            await deleteEncounterRecord(encounterId);
            if (selectedEncounterId === encounterId) {
              setSelectedEncounterId(null);
            }
            await loadMapData();
          } catch (error) {
            const message =
              error instanceof Error ? error.message : t('encounter.delete_error');
            if (typeof globalThis.alert === 'function') {
              globalThis.alert(message);
            }
          } finally {
            setDeletingId(null);
          }
        })();
      },
    });
  }

  const countryEncounters = useMemo(
    () => filterForMapCountry(encounters, mapCountry),
    [encounters, mapCountry]
  );
  const countryHouses = useMemo(
    () => filterForMapCountry(houses, mapCountry),
    [houses, mapCountry]
  );
  const hiddenEncounterCount = useMemo(
    () => countHiddenByMapCountry(encounters, mapCountry),
    [encounters, mapCountry]
  );

  useEffect(() => {
    setCenterLocked(false);
    setFocus(null);
    setSelectedEncounterId(null);
    appliedGpsForCountryRef.current = null;
    appliedEncounterParamRef.current = null;
  }, [mapCountry]);

  // 대시보드 amp 포커스 / 이 나라 GPS / 최근 기록
  useEffect(() => {
    if (focusEncounterId && countryEncounters.some((row) => row.id === focusEncounterId)) {
      return;
    }
    if (focusAmp) {
      const center = getAmphoeCentroid(focusAmp);
      if (center) {
        setFocus({ ...center, zoom: 12 });
        setCenterLocked(true);
        return;
      }
    }
    if (centerLocked) {
      return;
    }

    const record = latestRecordStartPoint(countryEncounters, countryHouses);
    if (appliedGpsForCountryRef.current !== mapCountry) {
      if (record) {
        setFocus({
          latitude: record.latitude,
          longitude: record.longitude,
          zoom: MAP_START_WEB_ZOOM,
        });
      } else {
        setFocus(countryCenter);
      }
    }

    let cancelled = false;
    void (async () => {
      if (appliedGpsForCountryRef.current === mapCountry) {
        return;
      }
      const gps = await probeBrowserStartPoint(mapCountry);
      if (cancelled || !gps) {
        return;
      }
      appliedGpsForCountryRef.current = mapCountry;
      setFocus({
        latitude: gps.latitude,
        longitude: gps.longitude,
        zoom: MAP_START_WEB_ZOOM,
      });
    })();

    return () => {
      cancelled = true;
    };
  }, [
    centerLocked,
    countryCenter,
    countryEncounters,
    countryHouses,
    focusAmp,
    focusEncounterId,
    mapCountry,
  ]);

  useEffect(() => {
    if (!focusEncounterId) {
      return;
    }
    if (appliedEncounterParamRef.current === focusEncounterId) {
      return;
    }
    const row = countryEncounters.find((encounter) => encounter.id === focusEncounterId);
    if (!row) {
      return;
    }
    appliedEncounterParamRef.current = focusEncounterId;
    setCenterLocked(true);
    setSelectedEncounterId(row.id);
    setFocus({
      latitude: row.latitude,
      longitude: row.longitude,
      zoom: 15,
    });
    setIsMapExpanded(true);
  }, [countryEncounters, focusEncounterId]);

  const leafletMarkers = useMemo(() => {
    const encounterMarkers = countryEncounters.map((row) => ({
      id: `e-${row.id}`,
      lat: row.latitude,
      lng: row.longitude,
      color: RESPONSE_COLORS[row.response_type],
      title: getDisplayName(row, t('privacy.no_name')),
      subtitle: `${responseLabel[row.response_type]} · ${row.location_name || t('map.gps_location')} · ${row.language_name}`,
      icon: 'circle' as const,
    }));
    const houseMarkers = countryHouses.map((row) => ({
      id: `h-${row.id}`,
      lat: row.latitude,
      lng: row.longitude,
      color: '#2563eb',
      title: row.name,
      subtitle: t('map.legend_house_church'),
      icon: 'plus' as const,
    }));
    return [...encounterMarkers, ...houseMarkers];
  }, [countryEncounters, countryHouses, responseLabel, t]);

  const mapCenter = focus ?? countryCenter;

  const shellHeader = (
    <View style={styles.header}>
      <Text style={styles.eyebrow}>TRACKING</Text>
      <Text style={styles.title}>{t('map.title')}</Text>
      <Text style={styles.description}>{t('map.web_preview_desc')}</Text>
      <View style={styles.headerActions}>
        <Pressable onPress={() => router.push('/import-data')} style={styles.headerChip}>
          <Text style={styles.headerChipText}>{t('settings.import_data')}</Text>
        </Pressable>
        <Pressable onPress={() => router.push('/dashboard')} style={styles.headerChip}>
          <Text style={styles.headerChipText}>{t('tabs.dashboard')}</Text>
        </Pressable>
      </View>
    </View>
  );

  return (
    <>
      <ScreenShell header={shellHeader} scrollable={false} contentPadding={18}>
        <View style={styles.bodyColumn}>
          {!isMapExpanded ? (
            <View style={[styles.mapCard, { height: compactMapHeight }]}>
              <WebLeafletMap
                latitude={mapCenter.latitude}
                longitude={mapCenter.longitude}
                zoom={mapCenter.zoom}
                fitAll={!centerLocked && leafletMarkers.length > 0}
                selectedId={selectedEncounterId ? `e-${selectedEncounterId}` : null}
                markers={leafletMarkers}
              />
              <Pressable
                onPress={() => setIsMapExpanded(true)}
                style={styles.expandMapButton}
                accessibilityLabel={t('map.expand_map')}
              >
                <Text style={styles.expandMapButtonText}>🔍 {t('map.expand_map')}</Text>
              </Pressable>
              <Text style={styles.mapHintText}>
                {t('map.compact_hint')}
                {'\n'}
                GPS {countryEncounters.length}
                {showHousePins ? ` · 🏠 ${countryHouses.length}` : ''}
                {hiddenEncounterCount > 0
                  ? `\n${fillTemplate(t('map.hidden_other_country'), { n: hiddenEncounterCount })}`
                  : ''}
              </Text>
            </View>
          ) : (
            <View style={[styles.mapCardPlaceholder, { height: compactMapHeight }]}>
              <Text style={styles.mapCardPlaceholderText}>전체 화면 지도를 보는 중…</Text>
            </View>
          )}

          <ScrollView
            style={styles.resultsScroll}
            contentContainerStyle={styles.resultsContent}
            showsVerticalScrollIndicator
          >
            <View style={styles.legendCard}>
              <MapPinLegend showHousePins={showHousePins} />
            </View>

            <View style={styles.statsCard}>
              <Text style={styles.statsTitle}>{t('map.web_stats_title')}</Text>
              <Text style={styles.statsLine}>
                {fillTemplate(t('map.web_stats_line'), {
                  encounters: countryEncounters.length,
                  houses: countryHouses.length,
                })}
              </Text>
            </View>

            <View style={styles.panel}>
              <Text style={styles.panelTitle}>{t('map.recent_records')}</Text>
              {isLoading ? (
                <View style={styles.loadingBox}>
                  <ActivityIndicator color="#d4a843" />
                  <Text style={styles.loadingText}>{t('common.loading')}</Text>
                </View>
              ) : countryEncounters.length === 0 ? (
                <View>
                  <Text style={styles.emptyText}>{t('map.no_records')}</Text>
                  <Pressable
                    onPress={() => router.push('/import-data')}
                    style={styles.importCta}
                  >
                    <Text style={styles.importCtaText}>{t('settings.import_data')} →</Text>
                  </Pressable>
                </View>
              ) : (
                countryEncounters.map((encounter) => (
                  <View
                    key={encounter.id}
                    style={[
                      styles.record,
                      selectedEncounterId === encounter.id ? styles.recordSelected : null,
                    ]}
                  >
                    <Pressable
                      onPress={() => {
                        setCenterLocked(true);
                        setSelectedEncounterId(encounter.id);
                        setFocus({
                          latitude: encounter.latitude,
                          longitude: encounter.longitude,
                          zoom: 15,
                        });
                        setIsMapExpanded(true);
                      }}
                      style={styles.recordMain}
                    >
                      <Text style={styles.recordTitle}>
                        {getDisplayName(encounter, t('privacy.no_name'))}
                        {` · ${responseLabel[encounter.response_type]}`}
                        {encounter.location_name ? ` · ${encounter.location_name}` : ''}
                      </Text>
                      <Text style={styles.recordText}>
                        {encounter.language_name} · {encounter.gospel_step_reached}
                        {t('map.step_of_six')} · {encounter.encountered_at.slice(0, 10)}
                      </Text>
                      <Text style={styles.recordNote}>
                        {encounter.notes || t('map.no_notes')}
                      </Text>
                    </Pressable>
                    <Pressable
                      disabled={deletingId === encounter.id}
                      onPress={() => confirmDeleteEncounter(encounter.id)}
                      style={styles.recordDelete}
                    >
                      {deletingId === encounter.id ? (
                        <ActivityIndicator color="#d84848" size="small" />
                      ) : (
                        <Text style={styles.recordDeleteText}>{t('encounter.delete')}</Text>
                      )}
                    </Pressable>
                  </View>
                ))
              )}
            </View>
          </ScrollView>
        </View>
      </ScreenShell>

      <Modal
        visible={isMapExpanded}
        animationType="slide"
        presentationStyle="fullScreen"
        onRequestClose={() => setIsMapExpanded(false)}
      >
        <View style={styles.expandedRoot}>
          <WebLeafletMap
            latitude={mapCenter.latitude}
            longitude={mapCenter.longitude}
            zoom={mapCenter.zoom}
            fitAll={!centerLocked && leafletMarkers.length > 0}
            selectedId={selectedEncounterId ? `e-${selectedEncounterId}` : null}
            markers={leafletMarkers}
            expanded
          />
          <Pressable
            onPress={() => setIsMapExpanded(false)}
            style={styles.expandedCloseButton}
            accessibilityLabel="닫기"
          >
            <Text style={styles.expandedCloseButtonText}>✕ {t('common.close')}</Text>
          </Pressable>
        </View>
      </Modal>
    </>
  );
}

function fillTemplate(template: string, values: Record<string, string | number>) {
  return Object.entries(values).reduce(
    (text, [key, value]) => text.replaceAll(`{{${key}}}`, String(value)),
    template
  );
}

const styles = StyleSheet.create({
  header: {
    paddingHorizontal: 4,
    paddingTop: 10,
    paddingBottom: 10,
  },
  headerActions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: 12,
  },
  headerChip: {
    borderRadius: 999,
    borderWidth: 1,
    borderColor: 'rgba(212,168,67,0.45)',
    backgroundColor: 'rgba(212,168,67,0.14)',
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  headerChipText: {
    color: '#1a1f2e',
    fontSize: 12,
    fontWeight: '800',
  },
  bodyColumn: {
    flex: 1,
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
  mapCard: {
    borderRadius: 12,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: 'rgba(26,31,46,0.08)',
    backgroundColor: '#dce8d6',
    position: 'relative',
    marginBottom: 12,
  },
  mapFill: {
    ...StyleSheet.absoluteFill,
  },
  mapExpanded: {
    ...StyleSheet.absoluteFill,
  },
  mapCardPlaceholder: {
    borderRadius: 12,
    borderWidth: 1,
    borderColor: 'rgba(26,31,46,0.08)',
    backgroundColor: 'rgba(26,31,46,0.04)',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 12,
  },
  mapCardPlaceholderText: {
    color: '#6b7180',
    fontSize: 13,
    fontWeight: '700',
  },
  expandMapButton: {
    position: 'absolute',
    top: 10,
    right: 10,
    zIndex: 20,
    borderRadius: 999,
    backgroundColor: 'rgba(26,31,46,0.88)',
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  expandMapButtonText: {
    color: '#ffffff',
    fontSize: 12,
    fontWeight: '800',
  },
  mapHintText: {
    position: 'absolute',
    left: 12,
    bottom: 12,
    zIndex: 15,
    color: '#1a1f2e',
    fontSize: 11,
    fontWeight: '700',
    backgroundColor: 'rgba(255,255,255,0.88)',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
    overflow: 'hidden',
  },
  resultsScroll: {
    flex: 1,
  },
  resultsContent: {
    paddingBottom: 40,
  },
  legendCard: {
    backgroundColor: '#ffffff',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: 'rgba(26,31,46,0.08)',
    paddingHorizontal: 14,
    paddingVertical: 12,
    marginBottom: 10,
    gap: 4,
  },
  legendTitle: {
    color: '#1a1f2e',
    fontSize: 14,
    fontWeight: '900',
    marginBottom: 4,
  },
  legendItem: {
    color: '#1a1f2e',
    fontSize: 13,
    fontWeight: '800',
  },
  statsCard: {
    backgroundColor: '#ffffff',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: 'rgba(26,31,46,0.08)',
    paddingHorizontal: 14,
    paddingVertical: 12,
    marginBottom: 10,
  },
  statsTitle: {
    color: '#1a1f2e',
    fontSize: 14,
    fontWeight: '900',
    marginBottom: 6,
  },
  statsLine: {
    color: '#6b7180',
    fontSize: 13,
    fontWeight: '700',
  },
  panel: {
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
  importCta: {
    marginTop: 12,
    alignSelf: 'flex-start',
    paddingVertical: 8,
  },
  importCtaText: {
    color: '#d4a843',
    fontSize: 14,
    fontWeight: '800',
  },
  record: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(26,31,46,0.08)',
  },
  recordMain: {
    flex: 1,
    minWidth: 0,
    cursor: 'pointer' as never,
  },
  recordDelete: {
    paddingVertical: 4,
    paddingHorizontal: 8,
    cursor: 'pointer' as never,
  },
  recordDeleteText: {
    color: '#d84848',
    fontSize: 12,
    fontWeight: '800',
  },
  recordSelected: {
    backgroundColor: 'rgba(212,168,67,0.12)',
    marginHorizontal: -8,
    paddingHorizontal: 8,
    borderRadius: 12,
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
  expandedRoot: {
    flex: 1,
    backgroundColor: '#f4f1ea',
  },
  expandedCloseButton: {
    position: 'absolute',
    top: 16,
    right: 14,
    zIndex: 30,
    borderRadius: 999,
    backgroundColor: 'rgba(26,31,46,0.9)',
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  expandedCloseButtonText: {
    color: '#ffffff',
    fontSize: 14,
    fontWeight: '800',
  },
});
