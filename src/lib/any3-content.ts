// src/lib/any3-content.ts
// assets/any3Content.json을 앱 안에 직접 포함해서 사용하는 오프라인 Any3 콘텐츠 유틸입니다.
// 복음 제시 화면에서는 인터넷을 호출하지 않고 이 JSON 데이터만 읽습니다.

import any3ContentJson from '../../assets/any3Content.json';

export type Any3LanguageCode = 'en' | 'ko' | 'th' | 'ms';

export type Any3LocalizedText = Partial<Record<Any3LanguageCode, string>> & {
  en: string;
};

export type Any3Step = {
  step: number;
  section: string;
  pdf_pages: number[];
  diagram_state: string[];
  primary: Any3LocalizedText;
  secondary_en: string;
  is_prayer?: boolean;
};

type Any3Content = {
  method: {
    id: 'any3';
    name: Any3LocalizedText;
    target: string;
    description: Any3LocalizedText;
  };
  steps: Any3Step[];
};

export const any3Content = any3ContentJson as Any3Content;
export const any3Steps = any3Content.steps;

export const any3Languages: {
  code: Any3LanguageCode;
  label: string;
  nativeName: string;
  flag: string;
}[] = [
  { code: 'en', label: '영어', nativeName: 'English', flag: 'EN' },
  { code: 'ko', label: '한국어', nativeName: '한국어', flag: 'KO' },
  { code: 'th', label: '태국어', nativeName: 'ภาษาไทย', flag: 'TH' },
  { code: 'ms', label: '말레이어', nativeName: 'Bahasa Melayu', flag: 'MS' },
];

export function isAny3LanguageCode(value: string | null): value is Any3LanguageCode {
  return any3Languages.some((language) => language.code === value);
}

export function getAny3LanguageName(code: Any3LanguageCode) {
  return any3Languages.find((language) => language.code === code)?.nativeName ?? code;
}

export function getLocalizedAny3Text(texts: Partial<Record<Any3LanguageCode, string>>, languageCode: Any3LanguageCode) {
  const selectedText = texts[languageCode]?.trim();

  if (selectedText) {
    return selectedText;
  }

  return texts.en?.trim() ?? '';
}

export function isAny3TextFallbackToEnglish(
  texts: Partial<Record<Any3LanguageCode, string>>,
  languageCode: Any3LanguageCode
) {
  return languageCode !== 'en' && !texts[languageCode]?.trim() && Boolean(texts.en?.trim());
}
