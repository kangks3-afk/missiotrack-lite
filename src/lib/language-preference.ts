// src/lib/language-preference.ts
// 복음 제시 언어를 휴대폰에 오프라인으로 저장하고 불러오는 공통 유틸입니다.
// AsyncStorage는 인터넷이 없어도 기기 안에 값을 저장하므로 "현지어 우선" 기능에 적합합니다.

import AsyncStorage from '@react-native-async-storage/async-storage';

import { GospelLanguageCode, gospelLanguages } from './gospel-content';

const GOSPEL_LANGUAGE_STORAGE_KEY = 'missiotrack:gospel-language';
const KOREAN_HELPER_STORAGE_KEY = 'missiotrack:korean-helper-visible';
export const DEFAULT_GOSPEL_LANGUAGE: GospelLanguageCode = 'th';
export const DEFAULT_KOREAN_HELPER_VISIBLE = true;

export function isGospelLanguageCode(value: string | null): value is GospelLanguageCode {
  return gospelLanguages.some((language) => language.code === value);
}

export async function loadGospelLanguagePreference() {
  try {
    const savedLanguage = await AsyncStorage.getItem(GOSPEL_LANGUAGE_STORAGE_KEY);

    if (isGospelLanguageCode(savedLanguage)) {
      return savedLanguage;
    }
  } catch {
    // 저장소를 읽지 못해도 앱은 기본 언어로 계속 작동해야 합니다.
  }

  return DEFAULT_GOSPEL_LANGUAGE;
}

export async function saveGospelLanguagePreference(languageCode: GospelLanguageCode) {
  await AsyncStorage.setItem(GOSPEL_LANGUAGE_STORAGE_KEY, languageCode);
}

export async function loadKoreanHelperPreference() {
  try {
    const savedValue = await AsyncStorage.getItem(KOREAN_HELPER_STORAGE_KEY);

    if (savedValue === 'true') {
      return true;
    }

    if (savedValue === 'false') {
      return false;
    }
  } catch {
    // 저장소를 읽지 못해도 기본값으로 계속 작동합니다.
  }

  return DEFAULT_KOREAN_HELPER_VISIBLE;
}

export async function saveKoreanHelperPreference(isVisible: boolean) {
  await AsyncStorage.setItem(KOREAN_HELPER_STORAGE_KEY, String(isVisible));
}
