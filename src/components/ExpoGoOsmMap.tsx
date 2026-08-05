// src/components/ExpoGoOsmMap.tsx
// Expo Go(Android)에서는 Google Maps API 키가 앱에 주입되지 않아
// react-native-maps 타일이 검게/빈 화면으로 남는 경우가 많습니다.
// 이 컴포넌트는 OpenStreetMap(Leaflet) WebView로 대체 지도를 보여줍니다.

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
};

type ExpoGoOsmMapProps = {
  latitude: number;
  longitude: number;
  latitudeDelta?: number;
  longitudeDelta?: number;
  markers?: OsmMapMarker[];
  /** GeoJSON FeatureCollection 문자열 (군 경계 등, 선택) */
  geoJson?: string | null;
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
      }))
    );
    // geoJson은 이미 JSON 문자열. 한 번만 파싱되도록 JS 리터럴로 삽입합니다.
    const geoLiteral = geoJson && geoJson.trim() ? geoJson : 'null';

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
    markers.forEach((m) => {
      const circle = L.circleMarker([m.lat, m.lng], {
        radius: 8,
        color: '#ffffff',
        weight: 2,
        fillColor: m.color || '#d4a843',
        fillOpacity: 0.95,
      });
      const html = '<strong>' + (m.title || '') + '</strong><br/>' + (m.subtitle || '');
      circle.bindPopup(html);
      circle.addTo(map);
    });

    const geo = ${geoLiteral};
    if (geo) {
      try {
        L.geoJSON(geo, {
          style: function () {
            return { color: '#666666', weight: 1, fillColor: '#ef4444', fillOpacity: 0.25 };
          }
        }).addTo(map);
      } catch (e) {}
    }

    setTimeout(function () { map.invalidateSize(); }, 300);
  </script>
</body>
</html>`;
  }, [geoJson, latitude, latitudeDelta, longitude, longitudeDelta, markers]);

  return (
    <View style={styles.wrap}>
      <WebView
        originWhitelist={['*']}
        source={{ html }}
        style={styles.web}
        javaScriptEnabled
        domStorageEnabled
        setSupportMultipleWindows={false}
        // Android WebView에서 지도 제스처가 끊기지 않게
        nestedScrollEnabled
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
