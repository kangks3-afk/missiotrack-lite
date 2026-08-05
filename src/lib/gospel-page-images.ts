// src/lib/gospel-page-images.ts
// React Native 정적 이미지 매핑 파일입니다.
// require()는 변수 경로를 사용할 수 없으므로 page_1~page_16을 모두 직접 연결합니다.

import type { ImageSourcePropType } from 'react-native';

export const gospelPageImages: Record<number, ImageSourcePropType> = {
  1: require('../../assets/gospel_pages/page_1.jpg'),
  2: require('../../assets/gospel_pages/page_2.jpg'),
  3: require('../../assets/gospel_pages/page_3.jpg'),
  4: require('../../assets/gospel_pages/page_4.jpg'),
  5: require('../../assets/gospel_pages/page_5.jpg'),
  6: require('../../assets/gospel_pages/page_6.jpg'),
  7: require('../../assets/gospel_pages/page_7.jpg'),
  8: require('../../assets/gospel_pages/page_8.jpg'),
  9: require('../../assets/gospel_pages/page_9.jpg'),
  10: require('../../assets/gospel_pages/page_10.jpg'),
  11: require('../../assets/gospel_pages/page_11.jpg'),
  12: require('../../assets/gospel_pages/page_12.jpg'),
  13: require('../../assets/gospel_pages/page_13.jpg'),
  14: require('../../assets/gospel_pages/page_14.jpg'),
  15: require('../../assets/gospel_pages/page_15.jpg'),
  16: require('../../assets/gospel_pages/page_16.jpg'),
};
