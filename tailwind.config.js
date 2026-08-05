// tailwind.config.js
// NativeWind가 어떤 파일에서 Tailwind className을 찾아야 하는지 알려주는 설정입니다.

/** @type {import('tailwindcss').Config} */
module.exports = {
  content: ['./src/**/*.{js,jsx,ts,tsx}', './app/**/*.{js,jsx,ts,tsx}'],
  presets: [require('nativewind/preset')],
  theme: {
    extend: {},
  },
  plugins: [],
};
