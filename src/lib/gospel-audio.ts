// src/lib/gospel-audio.ts
// 복음 제시용 사전 생성 MP3 클립 ID·텍스트 규칙입니다.
// 실제 파일 require 맵은 gospel-audio-sources.ts (준비 스크립트가 갱신).

import { any3Steps } from './any3-content';
import { c2cSteps } from './c2c-content';
import {
  GospelLanguageCode,
  GospelPage,
  coverPage,
  getLocalizedGospelText,
  gospelContent,
  introPage,
} from './gospel-content';
import { gospelAudioSources } from './gospel-audio-sources';

export type GospelAudioMethod = 'booklet' | 'any3' | 'c2c';
export type GospelAudioClipId = string;

export function padAudioUnit(value: number) {
  return String(value).padStart(2, '0');
}

/** booklet-p03-th / any3-s01-ms / c2c-s12-en */
export function buildGospelAudioClipId(
  method: GospelAudioMethod,
  unitKind: 'p' | 's',
  unitNumber: number,
  languageCode: string
): GospelAudioClipId {
  return `${method}-${unitKind}${padAudioUnit(unitNumber)}-${languageCode}`;
}

export function buildBookletPageClipId(pageNumber: number, languageCode: GospelLanguageCode) {
  return buildGospelAudioClipId('booklet', 'p', pageNumber, languageCode);
}

export function buildMethodStepClipId(
  method: 'any3' | 'c2c',
  stepNumber: number,
  languageCode: string
) {
  return buildGospelAudioClipId(method, 's', stepNumber, languageCode);
}

export function getGospelAudioFileName(clipId: GospelAudioClipId) {
  return `${clipId}.mp3`;
}

export function hasGospelAudio(clipId: GospelAudioClipId) {
  return Boolean(gospelAudioSources[clipId]);
}

export function getGospelAudioSource(clipId: GospelAudioClipId) {
  return gospelAudioSources[clipId] ?? null;
}

/** TTS 입력용: 제목 + 본문 (한국어 보조문 제외) */
export function buildBookletSpeakText(page: GospelPage, languageCode: GospelLanguageCode) {
  const title = getLocalizedGospelText(page.title, languageCode).trim();
  const body = getLocalizedGospelText(page.body, languageCode).trim();
  return [title, body].filter(Boolean).join('. ').trim();
}

export function listBookletAudioTargets(languageCodes: GospelLanguageCode[]) {
  const pages = gospelContent.pages.filter((page) =>
    ['cover', 'intro', 'gospel_step', 'decision_prayer', 'new_life', 'discipleship'].includes(
      page.section
    )
  );

  // cover/intro도 제시 초반에 쓸 수 있게 포함
  const byPage = new Map<number, GospelPage>();
  for (const page of pages) {
    byPage.set(page.page, page);
  }
  if (coverPage) {
    byPage.set(coverPage.page, coverPage);
  }
  if (introPage) {
    byPage.set(introPage.page, introPage);
  }

  return [...byPage.values()]
    .sort((a, b) => a.page - b.page)
    .flatMap((page) =>
      languageCodes.map((languageCode) => ({
        method: 'booklet' as const,
        clipId: buildBookletPageClipId(page.page, languageCode),
        pageNumber: page.page,
        languageCode,
        text: buildBookletSpeakText(page, languageCode),
      }))
    );
}

export function listAny3AudioTargets(languageCodes: string[]) {
  return any3Steps.flatMap((step) =>
    languageCodes.map((languageCode) => {
      const text =
        (step.primary as Record<string, string | undefined>)[languageCode]?.trim() ||
        step.primary.en.trim();

      return {
        method: 'any3' as const,
        clipId: buildMethodStepClipId('any3', step.step, languageCode),
        stepNumber: step.step,
        languageCode,
        text,
      };
    })
  );
}

export function listC2CAudioTargets(languageCodes: string[]) {
  return c2cSteps.flatMap((step) =>
    languageCodes.map((languageCode) => {
      const text =
        (step.primary as Record<string, string | undefined>)[languageCode]?.trim() ||
        step.primary.en.trim();

      return {
        method: 'c2c' as const,
        clipId: buildMethodStepClipId('c2c', step.step, languageCode),
        stepNumber: step.step,
        languageCode,
        text,
      };
    })
  );
}
