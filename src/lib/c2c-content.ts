// src/lib/c2c-content.ts
// assets/c2cContent.json을 앱 안에 직접 포함해서 사용하는 오프라인 C2C 콘텐츠 유틸입니다.
// 복음 제시 화면에서는 인터넷을 호출하지 않고 이 JSON 데이터만 읽습니다.

import c2cContentJson from '../../assets/c2cContent.json';

export type C2CLanguageCode = 'en' | 'ko' | 'th' | 'my';

export type C2CLocalizedText = Partial<Record<C2CLanguageCode, string>> & {
  en: string;
};

export type C2CStep = {
  step: number;
  section: string;
  pdf_pages: number[];
  diagram_state: string[];
  primary: C2CLocalizedText;
  secondary_en: string;
  is_prayer?: boolean;
};

type C2CContent = {
  method: {
    id: 'c2c';
    name: C2CLocalizedText;
    target: string;
    description: C2CLocalizedText;
  };
  steps: C2CStep[];
};

export const c2cContent = c2cContentJson as C2CContent;
export const c2cSteps = c2cContent.steps;

export const c2cLanguages: {
  code: C2CLanguageCode;
  label: string;
  nativeName: string;
  flag: string;
}[] = [
  { code: 'en', label: '영어', nativeName: 'English', flag: 'EN' },
  { code: 'ko', label: '한국어', nativeName: '한국어', flag: 'KO' },
  { code: 'th', label: '태국어', nativeName: 'ภาษาไทย', flag: 'TH' },
  { code: 'my', label: '버마어', nativeName: 'မြန်မာဘာသာ', flag: 'MY' },
];
