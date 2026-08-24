// scripts/prepare-gospel-language.mjs
// 개발/준비 단계에서만 실행하는 복음 콘텐츠 번역 스크립트입니다.
// 앱 화면에서는 절대 번역 API를 호출하지 않습니다.
// 이 스크립트가 assets/gospelContent.json에 번역 결과를 미리 저장하면,
// 현장에서는 인터넷 없이 JSON에 들어 있는 번역문만 표시합니다.

import fs from 'node:fs/promises';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

const supportedTargets = {
  ms: '말레이어 / Bahasa Melayu',
  lo: '라오어 / ພາສາລາວ',
  my: '버마어 / မြန်မာဘာသာ',
  hi: '힌디어 / हिन्दी',
};

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const projectRoot = path.resolve(__dirname, '..');
const gospelContentPath = path.join(projectRoot, 'assets', 'gospelContent.json');

const targetLanguage = process.argv[2];
const forceRewrite = process.argv.includes('--force');

if (!targetLanguage || !supportedTargets[targetLanguage]) {
  console.error('사용법: node scripts/prepare-gospel-language.mjs <언어코드>');
  console.error('예: node scripts/prepare-gospel-language.mjs lo');
  console.error('예: node scripts/prepare-gospel-language.mjs my --force');
  console.error(`지원 언어: ${Object.keys(supportedTargets).join(', ')}`);
  process.exit(1);
}

const apiKey =
  process.env.GOOGLE_TRANSLATE_API_KEY ||
  process.env.GOOGLE_CLOUD_TRANSLATE_API_KEY ||
  process.env.TRANSLATE_API_KEY;

if (!apiKey) {
  console.error('Google 번역 API 키가 필요합니다.');
  console.error('PowerShell 예시:');
  console.error('$env:GOOGLE_TRANSLATE_API_KEY="AIzaSyBxiO0xYTw7JybAweNhSVmdBhk7qsvGQqQ"');
  console.error(`node scripts/prepare-gospel-language.mjs ${targetLanguage}`);
  process.exit(1);
}

async function main() {
  const rawJson = await fs.readFile(gospelContentPath, 'utf8');
  const gospelContent = JSON.parse(rawJson);

  let translatedCount = 0;

  console.log(`번역 대상 언어: ${targetLanguage} (${supportedTargets[targetLanguage]})`);
  console.log('영어(en) 원문을 기준으로 title/body를 번역합니다.');

  gospelContent.booklet_title[targetLanguage] = await translateIfNeeded({
    sourceText: gospelContent.booklet_title.en,
    currentText: gospelContent.booklet_title[targetLanguage],
    fieldLabel: 'booklet_title',
  });

  for (const page of gospelContent.pages) {
    page.title[targetLanguage] = await translateIfNeeded({
      sourceText: page.title.en,
      currentText: page.title[targetLanguage],
      fieldLabel: `page_${page.page}.title`,
    });

    page.body[targetLanguage] = await translateIfNeeded({
      sourceText: page.body.en,
      currentText: page.body[targetLanguage],
      fieldLabel: `page_${page.page}.body`,
    });
  }

  await fs.writeFile(gospelContentPath, `${JSON.stringify(gospelContent, null, 2)}\n`, 'utf8');

  console.log('');
  console.log(`완료: ${translatedCount}개 필드를 ${targetLanguage}로 번역해서 gospelContent.json에 저장했습니다.`);
  console.log('이제 앱은 인터넷 없이도 이 언어를 JSON에서 바로 표시합니다.');

  async function translateIfNeeded({ sourceText, currentText, fieldLabel }) {
    if (!sourceText?.trim()) {
      console.log(`건너뜀: ${fieldLabel} 영어 원문 없음`);
      return currentText ?? '';
    }

    if (!forceRewrite && currentText?.trim()) {
      console.log(`유지: ${fieldLabel} 기존 번역 있음`);
      return currentText;
    }

    const translatedText = await translateWithGoogle(sourceText, targetLanguage);
    translatedCount += 1;
    console.log(`번역: ${fieldLabel}`);
    return translatedText;
  }
}

async function translateWithGoogle(text, target) {
  const response = await fetch(`https://translation.googleapis.com/language/translate/v2?key=${apiKey}`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      q: text,
      source: 'en',
      target,
      format: 'text',
    }),
  });

  if (!response.ok) {
    const errorText = await response.text();
    throw new Error(`Google 번역 실패 (${response.status}): ${errorText}`);
  }

  const result = await response.json();
  const translatedText = result?.data?.translations?.[0]?.translatedText;

  if (!translatedText) {
    throw new Error('Google 번역 응답에 translatedText가 없습니다.');
  }

  return decodeHtmlEntities(translatedText);
}

function decodeHtmlEntities(value) {
  return value
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>');
}

main().catch((error) => {
  console.error('');
  console.error('번역 준비 실패');
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
