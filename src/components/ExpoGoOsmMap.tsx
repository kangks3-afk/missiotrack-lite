// src/components/ExpoGoOsmMap.tsx
// Expo Go(Android)에서는 Google Maps API 키가 앱에 주입되지 않아
// react-native-maps 타일이 검게/빈 화면으로 남는 경우가 많습니다.
// 이 컴포넌트는 OpenStreetMap(Leaflet) WebView로 대체 지도를 보여줍니다.
// 군(Amphoe) 보기에서 최초 개척(area_breakthroughs) ⭐ 배지·흐림 필터도 그립니다.

import { useMemo } from 'react';
import { StyleSheet, View } from 'react-native';
import { WebView } from 'react-native-webview';

export type OsmMapMarker = {
  id: string;
  latitude: number;
  longitude: number;
  /** Leaflet 색상 문자열 (예: #2f9e6e) */
  color: string;
  title?: string;
  subtitle?: string;
  /** circle = 전도 기록, plus = 가정교회 */
  icon?: 'circle' | 'plus';
};

export type OsmBoundaryMode = 'off' | 'amphoe' | 'province';

/** 군 중심 위에 올릴 최초 개척 배지 (군 보기 전용) */
export type OsmBreakthroughBadge = {
  amp_code: string;
  latitude: number;
  longitude: number;
  /** recent = 30일 이내 금색 강조, past = 작은 별만 */
  kind: 'recent' | 'past';
};

type ExpoGoOsmMapProps = {
  latitude: number;
  longitude: number;
  latitudeDelta?: number;
  longitudeDelta?: number;
  markers?: OsmMapMarker[];
  /** GeoJSON FeatureCollection 문자열 (군 경계 등, 선택) */
  geoJson?: string | null;
  /** amp_code → 목장 수 (폴리곤 색상용) */
  ampHouseCounts?: Record<string, number>;
  /** off: 경계 없음 · amphoe: 목장 있는 군 · province: 목장 있는 도 */
  boundaryMode?: OsmBoundaryMode;
  /** amp_code → breakthrough_at ISO (군 보기 배지·필터용) */
  breakthroughByAmp?: Record<string, string>;
  /** 켜면 개척 기록 없는 군을 흐리게 */
  dimNonBreakthrough?: boolean;
  /** 군 중심 ⭐ 배지 */
  breakthroughBadges?: OsmBreakthroughBadge[];
  /** 선택한 전도 기록 마커 id (예: e-uuid) — 팝업을 엽니다 */
  selectedMarkerId?: string | null;
};

/** 대략적인 latitudeDelta → Leaflet zoom */
function deltaToZoom(latitudeDelta: number) {
  const clamped = Math.max(0.01, Math.min(latitudeDelta, 40));
  return Math.round(Math.log2(360 / clamped));
}

export function ExpoGoOsmMap({
  latitude,
  longitude,
  latitudeDelta = 0.5,
  longitudeDelta = 0.5,
  markers = [],
  geoJson = null,
  ampHouseCounts = {},
  boundaryMode = 'off',
  breakthroughByAmp = {},
  dimNonBreakthrough = false,
  breakthroughBadges = [],
  selectedMarkerId = null,
}: ExpoGoOsmMapProps) {
  const html = useMemo(() => {
    const zoom = deltaToZoom(Math.max(latitudeDelta, longitudeDelta));
    const safeMarkers = JSON.stringify(
      markers.map((marker) => ({
        id: marker.id,
        lat: marker.latitude,
        lng: marker.longitude,
        color: marker.color,
        title: marker.title ?? '',
        subtitle: marker.subtitle ?? '',
        icon: marker.icon ?? 'circle',
      }))
    );
    // geoJson은 이미 JSON 문자열. 한 번만 파싱되도록 JS 리터럴로 삽입합니다.
    const geoLiteral = geoJson && geoJson.trim() ? geoJson : 'null';
    const countsLiteral = JSON.stringify(ampHouseCounts ?? {});
    const modeLiteral = JSON.stringify(boundaryMode);
    const breakthroughLiteral = JSON.stringify(breakthroughByAmp ?? {});
    const dimLiteral = JSON.stringify(Boolean(dimNonBreakthrough));
    const badgesLiteral = JSON.stringify(
      breakthroughBadges.map((b) => ({
        amp: b.amp_code,
        lat: b.latitude,
        lng: b.longitude,
        kind: b.kind,
      }))
    );

    return `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no" />
  <link rel="stylesheet" href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css" />
  <script src="https://unpkg.com/leaflet@1.9.4/dist/leaflet.js"></script>
  <style>
    html, body, #map { height: 100%; margin: 0; padding: 0; background: #dce8d6; }
    .leaflet-container { font: 14px/1.4 system-ui, sans-serif; }
    .bt-badge {
      display: flex; align-items: center; justify-content: center;
      border-radius: 999px; font-size: 14px; line-height: 1;
      box-shadow: 0 1px 4px rgba(0,0,0,0.25);
    }
    .bt-badge.past {
      width: 22px; height: 22px; background: #fff; border: 1px solid #c9cdd6;
    }
    .bt-badge.recent {
      width: 28px; height: 28px; background: #fff8e6;
      border: 2.5px solid #d4a843;
      box-shadow: 0 0 10px rgba(212,168,67,0.75);
      font-size: 16px;
    }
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
    const selectedId = ${JSON.stringify(selectedMarkerId ?? '')};
    let selectedLayer = null;
    markers.forEach((m) => {
      const isSelected = selectedId && m.id === selectedId;
      const isHouse = m.icon === 'plus';
      let layer;
      if (isHouse) {
        const size = isSelected ? 28 : 22;
        const icon = L.divIcon({
          className: 'mt-house-icon',
          html: '<div class="mt-house-plus' + (isSelected ? ' selected' : '') + '" style="background:' + (m.color || '#2563eb') + '">+</div>',
          iconSize: [size, size],
          iconAnchor: [size / 2, size / 2],
          popupAnchor: [0, -size / 2],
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
      const popupHtml = '<strong>' + (m.title || '') + '</strong><br/>' + (m.subtitle || '');
      layer.bindPopup(popupHtml);
      layer.addTo(map);
      if (isSelected) {
        selectedLayer = layer;
      }
    });
    if (selectedLayer) {
      var sel = markers.find(function (m) { return m.id === selectedId; });
      if (sel) {
        map.setView([sel.lat, sel.lng], Math.max(${zoom}, 15));
      }
      setTimeout(function () { selectedLayer.openPopup(); }, 250);
    }

    const geo = ${geoLiteral};
    const ampCounts = ${countsLiteral};
    const boundaryMode = ${modeLiteral};
    const breakthroughByAmp = ${breakthroughLiteral};
    const dimNonBreakthrough = ${dimLiteral};
    const breakthroughBadges = ${badgesLiteral};

    function amphoeFill(count) {
      if (count <= 0) return '#ef4444';
      if (count === 1) return '#eab308';
      return '#22c55e';
    }

    function isRecent(iso) {
      if (!iso) return false;
      var at = new Date(iso).getTime();
      if (isNaN(at)) return false;
      return (Date.now() - at) <= 30 * 24 * 60 * 60 * 1000;
    }

    if (geo && boundaryMode !== 'off') {
      try {
        var provinceHas = {};
        if (boundaryMode === 'province' && geo.features) {
          geo.features.forEach(function (f) {
            var props = f.properties || {};
            var amp = String(props.amp_code == null ? '' : props.amp_code);
            var pro = String(props.pro_code == null ? '' : props.pro_code);
            if (!pro) return;
            if ((ampCounts[amp] || 0) > 0) provinceHas[pro] = true;
            else if (provinceHas[pro] == null) provinceHas[pro] = false;
          });
        }

        L.geoJSON(geo, {
          style: function (feature) {
            var props = (feature && feature.properties) || {};
            var amp = String(props.amp_code == null ? '' : props.amp_code);
            var pro = String(props.pro_code == null ? '' : props.pro_code);
            var fill = '#ef4444';
            var weight = 1;
            var color = '#666666';
            var fillOpacity = 0.35;

            if (boundaryMode === 'province') {
              fill = provinceHas[pro] ? '#22c55e' : '#ef4444';
            } else {
              fill = amphoeFill(ampCounts[amp] || 0);
              var bt = breakthroughByAmp[amp];
              if (bt && isRecent(bt)) {
                color = '#d4a843';
                weight = 2.5;
                fillOpacity = 0.42;
              }
              if (dimNonBreakthrough && !bt) {
                fillOpacity = 0.08;
              }
            }
            return { color: color, weight: weight, fillColor: fill, fillOpacity: fillOpacity };
          }
        }).addTo(map);
      } catch (e) {}
    }

    // 군 보기일 때만 ⭐ 배지 (도 보기에서는 빈 배열)
    if (boundaryMode === 'amphoe') {
      breakthroughBadges.forEach(function (b) {
        var cls = b.kind === 'recent' ? 'bt-badge recent' : 'bt-badge past';
        var icon = L.divIcon({
          className: '',
          html: '<div class=\"' + cls + '\">⭐</div>',
          iconSize: b.kind === 'recent' ? [28, 28] : [22, 22],
          iconAnchor: b.kind === 'recent' ? [14, 14] : [11, 11],
        });
        L.marker([b.lat, b.lng], { icon: icon, interactive: false }).addTo(map);
      });
    }

    setTimeout(function () { map.invalidateSize(); }, 300);
  </script>
</body>
</html>`;
  }, [
    ampHouseCounts,
    boundaryMode,
    breakthroughBadges,
    breakthroughByAmp,
    dimNonBreakthrough,
    geoJson,
    latitude,
    latitudeDelta,
    longitude,
    longitudeDelta,
    markers,
    selectedMarkerId,
  ]);

  return (
    <View style={styles.wrap}>
      <WebView
        originWhitelist={['*']}
        source={{ html }}
        style={styles.web}
        javaScriptEnabled
        domStorageEnabled
        setSupportMultipleWindows={false}
        nestedScrollEnabled
        key={`${latitude}-${longitude}-${selectedMarkerId ?? ''}-${markers.length}`}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    flex: 1,
    width: '100%',
    height: '100%',
    backgroundColor: '#dce8d6',
  },
  web: {
    flex: 1,
    backgroundColor: 'transparent',
  },
});
