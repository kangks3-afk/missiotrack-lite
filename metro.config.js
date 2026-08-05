// metro.config.js
// Expo 번들러(Metro)가 NativeWind의 global.css를 읽을 수 있게 연결합니다.

const { getDefaultConfig } = require('expo/metro-config');
const { withNativeWind } = require('nativewind/metro');

const config = getDefaultConfig(__dirname);

module.exports = withNativeWind(config, { input: './src/global.css' });
