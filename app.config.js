// app.config.js
// Lite / Full 변형에 따라 앱 이름·slug·패키지명을 나눕니다.
// Lite 식별자(스토어·EAS 프로젝트)는 바꾸지 않습니다.

const googleMapsApiKey = process.env.EXPO_PUBLIC_GOOGLE_MAPS_API_KEY || '';
const appVariant = (process.env.EXPO_PUBLIC_APP_VARIANT ?? 'lite').toLowerCase();
const isLite = appVariant !== 'full';

const LITE_SLUG = 'missiotrack-lite';
const FULL_SLUG = 'missiotrack';
const LITE_PACKAGE = 'com.kangks3.missiotrack.lite';
const FULL_PACKAGE = 'com.kangks3.missiotrack';
const LITE_EAS_PROJECT_ID = '40edb68e-6659-41b8-8a69-491e01cf3079';
const FULL_EAS_PROJECT_ID = '959b5479-f72f-469a-82bf-9e21b4e5feb2';

module.exports = ({ config }) => ({
  ...config,
  name: isLite ? 'Missiotrack Lite' : 'Missiotrack',
  slug: isLite ? LITE_SLUG : FULL_SLUG,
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
    package: isLite ? LITE_PACKAGE : FULL_PACKAGE,
    config: {
      ...config.android?.config,
      googleMaps: {
        apiKey: googleMapsApiKey,
      },
    },
  },
  ios: {
    ...config.ios,
    bundleIdentifier: isLite ? LITE_PACKAGE : FULL_PACKAGE,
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
    // Lite는 기존 EAS 프로젝트, Full은 slug `missiotrack` 새 프로젝트입니다.
    eas: {
      ...(config.extra?.eas ?? {}),
      projectId: isLite ? LITE_EAS_PROJECT_ID : FULL_EAS_PROJECT_ID,
    },
  },
});
