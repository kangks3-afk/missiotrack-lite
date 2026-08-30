// src/lib/device-location.ts
// 기기/브라우저에서 현재 GPS를 읽습니다. 웹에서 expo-location 실패 시 Geolocation API로 재시도합니다.

import * as Location from 'expo-location';
import { Platform } from 'react-native';

export type DeviceCoordinates = {
  latitude: number;
  longitude: number;
  source: 'expo' | 'browser';
};

function readBrowserGeolocation(): Promise<DeviceCoordinates | null> {
  return new Promise((resolve) => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      resolve(null);
      return;
    }

    navigator.geolocation.getCurrentPosition(
      (pos) => {
        resolve({
          latitude: pos.coords.latitude,
          longitude: pos.coords.longitude,
          source: 'browser',
        });
      },
      (err) => {
        console.warn('[device-location] browser geolocation failed', err);
        resolve(null);
      },
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 30000 }
    );
  });
}

/**
 * 현재 위치를 가져옵니다. 권한 거부·타임아웃이면 null.
 * 웹에서는 expo-location 실패 시 navigator.geolocation을 사용합니다.
 */
export async function getDeviceCoordinates(): Promise<DeviceCoordinates | null> {
  try {
    const { status } = await Location.requestForegroundPermissionsAsync();
    if (status === 'granted') {
      try {
        const position = await Location.getCurrentPositionAsync({
          accuracy: Location.Accuracy.High,
        });
        const latitude = position.coords.latitude;
        const longitude = position.coords.longitude;
        if (Number.isFinite(latitude) && Number.isFinite(longitude)) {
          return { latitude, longitude, source: 'expo' };
        }
      } catch (expoError) {
        console.warn('[device-location] expo-location failed', expoError);
      }
    } else {
      console.warn('[device-location] permission not granted', status);
    }

    if (Platform.OS === 'web') {
      return readBrowserGeolocation();
    }

    return null;
  } catch (error) {
    console.warn('[device-location] unavailable', error);
    if (Platform.OS === 'web') {
      return readBrowserGeolocation();
    }
    return null;
  }
}
