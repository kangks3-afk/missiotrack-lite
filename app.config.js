// app.config.js
// Missiotrack Lite 전용 Expo 동적 설정입니다.

const googleMapsApiKey = process.env.EXPO_PUBLIC_GOOGLE_MAPS_API_KEY || '';
// 이 저장소는 Missiotrack Lite 전용입니다.
const appVariant = (process.env.EXPO_PUBLIC_APP_VARIANT ?? 'lite').toLowerCase();
const isLite = appVariant !== 'full';

module.exports = ({ config }) => ({
  ...config,
  name: 'Missiotrack Lite',
  slug: 'missiotrack-lite',
  plugins: [
    ...(config.plugins || []),
    'expo-asset',
    'expo-image',
    [
      'expo-audio',
      {
        microphonePermission: false,
        recordAudioAndroid: false,
        enableBackgroundPlayback: false,
        enableBackgroundRecording: false,
      },
    ],
    [
      'expo-image-picker',
      {
        photosPermission:
          '만난 사람과 함께 찍은 사진을 전도 기록에 저장하기 위해 사진첩을 사용합니다.',
        cameraPermission:
          '만난 사람과 함께 찍은 사진을 전도 기록에 저장하기 위해 카메라를 사용합니다.',
        microphonePermission: false,
      },
    ],
    '@react-native-community/datetimepicker',
    // development build / 스토어 빌드에서 Google Maps 키를 네이티브에 심습니다.
    // Expo Go에서는 이 설정이 적용되지 않습니다.
    [
      'react-native-maps',
      {
        androidGoogleMapsApiKey: googleMapsApiKey,
        iosGoogleMapsApiKey: googleMapsApiKey,
      },
    ],
  ],
  android: {
    ...config.android,
    config: {
      ...config.android?.config,
      googleMaps: {
        apiKey: googleMapsApiKey,
      },
    },
  },
  ios: {
    ...config.ios,
    config: {
      ...config.ios?.config,
      googleMapsApiKey,
    },
  },
  extra: {
    ...config.extra,
    appVariant: isLite ? 'lite' : 'full',
    // Expo 설정 확인용 값입니다. 실제 키 값은 노출하지 않고, 키가 들어왔는지만 확인합니다.
    googleMapsApiKeyConfigured: Boolean(googleMapsApiKey),
  },
});
