// src/lib/gospel-content.ts
// assets/gospelContent.json을 앱 안에 직접 포함해서 사용하는 오프라인 복음 콘텐츠 파일입니다.

import gospelContentJson from '../../assets/gospelContent.json';
import { gospelPageImages } from './gospel-page-images';

export type GospelLanguageCode = 'en' | 'ko' | 'th' | 'ms' | 'lo' | 'my' | 'hi';

export type LocalizedText = Partial<Record<GospelLanguageCode, string>> & {
  en: string;
};

export type GospelPage = {
  page: number;
  image: string;
  section: string;
  step?: number;
  title: LocalizedText;
  body: LocalizedText;
  has_contact_field?: boolean;
  editable_contact?: boolean;
};

type GospelContent = {
  booklet_title: LocalizedText;
  source: string;
  pages: GospelPage[];
};

export const gospelContent = gospelContentJson as GospelContent;
export { gospelPageImages };

export const gospelLanguages: {
  code: GospelLanguageCode;
  label: string;
  nativeName: string;
  flag: string;
  searchKeywords?: string[];
}[] = [
  { code: 'en', label: '영어', nativeName: 'English', flag: 'EN' },
  { code: 'ko', label: '한국어', nativeName: '한국어', flag: 'KO' },
  { code: 'th', label: '태국어', nativeName: 'ภาษาไทย', flag: 'TH' },
  { code: 'ms', label: '말레이어', nativeName: 'Bahasa Melayu', flag: 'MS', searchKeywords: ['말레이시아어', 'Malay', 'Malaysia'] },
  { code: 'lo', label: '라오어', nativeName: 'ພາສາລາວ', flag: 'LO', searchKeywords: ['Lao', 'Laos'] },
  { code: 'my', label: '버마어', nativeName: 'မြန်မာဘာသာ', flag: 'MY', searchKeywords: ['미얀마어', 'Burmese', 'Myanmar'] },
  { code: 'hi', label: '힌디어', nativeName: 'हिन्दी', flag: 'HI', searchKeywords: ['Hindi', 'India', 'Indian', 'हिंदी'] },
];

export const coverPage = gospelContent.pages.find((page) => page.section === 'cover');
export const introPage = gospelContent.pages.find((page) => page.section === 'intro');
export const gospelStepPages = gospelContent.pages.filter((page) => page.section === 'gospel_step');
export const decisionPrayerPage = gospelContent.pages.find(
  (page) => page.section === 'decision_prayer'
);
export const nurturePages = gospelContent.pages.filter((page) =>
  ['new_life', 'discipleship', 'family'].includes(page.section)
);

/** 영접 후: 영접 기도(9) + 하나님의 자녀(10) + 5가지 사명(11–14) */
export const aftercarePages: GospelPage[] = gospelContent.pages.filter(
  (page) => page.page >= 9 && page.page <= 14
);

/** 가정교회 탭에서 쓰는 6가지 원칙 (page 10~15) */
export const houseChurchPrinciplePages = nurturePages;

export function isGospelLanguageCode(value: string | null | undefined): value is GospelLanguageCode {
  return gospelLanguages.some((language) => language.code === value);
}

export function getLanguageName(code: GospelLanguageCode) {
  return gospelLanguages.find((language) => language.code === code)?.nativeName ?? code;
}

export function getLocalizedGospelText(
  texts: Partial<Record<GospelLanguageCode, string>>,
  languageCode: GospelLanguageCode
) {
  const selectedText = texts[languageCode]?.trim();

  if (selectedText) {
    return selectedText;
  }

  return texts.en?.trim() ?? '';
}

export function isGospelTextFallbackToEnglish(
  texts: Partial<Record<GospelLanguageCode, string>>,
  languageCode: GospelLanguageCode
) {
  return languageCode !== 'en' && !texts[languageCode]?.trim() && Boolean(texts.en?.trim());
}
