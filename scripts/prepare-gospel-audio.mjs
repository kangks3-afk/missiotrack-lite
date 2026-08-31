// scripts/prepare-gospel-audio.mjs
// 개발/준비 단계에서만 실행하는 Google Cloud Text-to-Speech 준비 스크립트입니다.
// 앱 런타임에서는 TTS API를 호출하지 않습니다.
// 생성 결과: assets/audio/gospel/*.mp3 + src/lib/gospel-audio-sources.ts

import fs from 'node:fs/promises';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const projectRoot = path.resolve(__dirname, '..');
const audioDir = path.join(projectRoot, 'assets', 'audio', 'gospel');
const sourcesPath = path.join(projectRoot, 'src', 'lib', 'gospel-audio-sources.ts');
const gospelContentPath = path.join(projectRoot, 'assets', 'gospelContent.json');
const any3ContentPath = path.join(projectRoot, 'assets', 'any3Content.json');
const c2cContentPath = path.join(projectRoot, 'assets', 'c2cContent.json');

const maxBytesPerRequest = 4500;

/** Google Cloud TTS voice names (Neural2 when available). */
const voiceByLanguage = {
  en: { languageCode: 'en-US', name: 'en-US-Neural2-D' },
  ko: { languageCode: 'ko-KR', name: 'ko-KR-Neural2-A' },
  th: { languageCode: 'th-TH', name: 'th-TH-Neural2-C' },
  ms: { languageCode: 'ms-MY', name: 'ms-MY-Wavenet-A' },
  hi: { languageCode: 'hi-IN', name: 'hi-IN-Neural2-A' },
  // Google TTS may not support lao/burmese in all projects — skip or fallback noted in dry-run.
  lo: { languageCode: 'lo-LA', name: 'lo-LA-Standard-A', optional: true },
  my: { languageCode: 'my-MM', name: 'my-MM-Standard-A', optional: true },
};

const argv = process.argv.slice(2);
const dryRun = argv.includes('--dry-run');
const force = argv.includes('--force');
const registerOnly = argv.includes('--register-only');
const methodFilter = readFlagValue(argv, '--method'); // booklet | any3 | c2c
const langFilter = readFlagValue(argv, '--lang');

function readFlagValue(args, flag) {
  const index = args.indexOf(flag);
  if (index === -1) {
    return null;
  }
  return args[index + 1] ?? null;
}

function pad2(value) {
  return String(value).padStart(2, '0');
}

function clipId(method, unitKind, unitNumber, languageCode) {
  return `${method}-${unitKind}${pad2(unitNumber)}-${languageCode}`;
}

function escapeXml(text) {
  return text
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&apos;');
}

function toSpeakChunks(text) {
  const cleaned = text.replace(/\s+/g, ' ').trim();
  if (!cleaned) {
    return [];
  }

  if (Buffer.byteLength(cleaned, 'utf8') <= maxBytesPerRequest) {
    return [cleaned];
  }

  const sentences = cleaned.split(/(?<=[.!?。！？])\s+/);
  const chunks = [];
  let current = '';

  for (const sentence of sentences) {
    const next = current ? `${current} ${sentence}` : sentence;
    if (Buffer.byteLength(next, 'utf8') > maxBytesPerRequest) {
      if (current) {
        chunks.push(current);
      }
      current = sentence;
    } else {
      current = next;
    }
  }

  if (current) {
    chunks.push(current);
  }

  return chunks;
}

function buildSsml(text) {
  // 제시용: 조금 천천히, 문장 사이 짧은 쉼
  const safe = escapeXml(text);
  return `<speak><prosody rate="95%">${safe}<break time="300ms"/></prosody></speak>`;
}

function joinLocalized(texts, languageCode) {
  const title = texts.title?.[languageCode]?.trim() || texts.title?.en?.trim() || '';
  const body = texts.body?.[languageCode]?.trim() || texts.body?.en?.trim() || '';
  return [title, body].filter(Boolean).join('. ').trim();
}

async function main() {
  const apiKey =
    process.env.GOOGLE_TTS_API_KEY ||
    process.env.GOOGLE_CLOUD_TTS_API_KEY ||
    process.env.GOOGLE_TRANSLATE_API_KEY;

  if (!dryRun && !registerOnly && !apiKey) {
    console.error('Google Cloud TTS API 키가 필요합니다.');
    console.error('PowerShell 예시:');
    console.error('$env:GOOGLE_TTS_API_KEY="..."');
    console.error('node scripts/prepare-gospel-audio.mjs --dry-run');
    console.error('node scripts/prepare-gospel-audio.mjs --method booklet --lang th');
    process.exit(1);
  }

  await fs.mkdir(audioDir, { recursive: true });

  const [gospelContent, any3Content, c2cContent] = await Promise.all([
    readJson(gospelContentPath),
    readJson(any3ContentPath),
    readJson(c2cContentPath),
  ]);

  const targets = [];

  if (!methodFilter || methodFilter === 'booklet') {
    const languages = ['en', 'ko', 'th', 'ms', 'lo', 'my', 'hi'].filter(
      (code) => !langFilter || code === langFilter
    );
    const pages = gospelContent.pages.filter((page) =>
      ['cover', 'intro', 'gospel_step', 'decision_prayer', 'new_life', 'discipleship'].includes(
        page.section
      )
    );

    for (const page of pages) {
      for (const languageCode of languages) {
        targets.push({
          method: 'booklet',
          clipId: clipId('booklet', 'p', page.page, languageCode),
          languageCode,
          text: joinLocalized(page, languageCode),
        });
      }
    }
  }

  if (!methodFilter || methodFilter === 'any3') {
    const languages = ['en', 'ko', 'th', 'ms'].filter((code) => !langFilter || code === langFilter);
    for (const step of any3Content.steps) {
      for (const languageCode of languages) {
        const text = step.primary?.[languageCode]?.trim() || step.primary?.en?.trim() || '';
        targets.push({
          method: 'any3',
          clipId: clipId('any3', 's', step.step, languageCode),
          languageCode,
          text,
        });
      }
    }
  }

  if (!methodFilter || methodFilter === 'c2c') {
    const languages = Object.keys(c2cContent.steps?.[0]?.primary ?? { en: true }).filter(
      (code) => !langFilter || code === langFilter
    );
    // Prefer known c2c language list from content
    const c2cLanguages = [...new Set(languages.length ? languages : ['en', 'ko', 'th'])];

    for (const step of c2cContent.steps) {
      for (const languageCode of c2cLanguages) {
        const text = step.primary?.[languageCode]?.trim() || step.primary?.en?.trim() || '';
        targets.push({
          method: 'c2c',
          clipId: clipId('c2c', 's', step.step, languageCode),
          languageCode,
          text,
        });
      }
    }
  }

  console.log(
    `대상 클립: ${targets.length}개 ${dryRun ? '(dry-run)' : registerOnly ? '(register-only)' : ''}`
  );

  const createdClipIds = [];
  let skipped = 0;
  let failed = 0;

  if (registerOnly) {
    skipped = targets.length;
  }

  for (const target of registerOnly ? [] : targets) {
    const outPath = path.join(audioDir, `${target.clipId}.mp3`);
    const voice = voiceByLanguage[target.languageCode];

    if (!target.text) {
      console.warn(`skip empty text: ${target.clipId}`);
      skipped += 1;
      continue;
    }

    if (!voice) {
      console.warn(`skip unsupported language voice: ${target.clipId}`);
      skipped += 1;
      continue;
    }

    const alreadyExists = await fileExists(outPath);
    if (alreadyExists && !force) {
      createdClipIds.push(target.clipId);
      skipped += 1;
      continue;
    }

    if (dryRun) {
      console.log(`[dry-run] ${target.clipId} (${target.text.slice(0, 48)}...)`);
      continue;
    }

    try {
      const audioBuffer = await synthesizeToMp3({
        text: target.text,
        voice,
        apiKey,
      });
      await fs.writeFile(outPath, audioBuffer);
      createdClipIds.push(target.clipId);
      console.log(`wrote ${target.clipId}.mp3`);
    } catch (error) {
      failed += 1;
      const message = error instanceof Error ? error.message : String(error);
      if (voice.optional) {
        console.warn(`optional voice failed (${target.clipId}): ${message}`);
      } else {
        console.error(`failed ${target.clipId}: ${message}`);
      }
    }
  }

  // 소스 맵에는 디스크에 실제 존재하는 mp3만 등록합니다.
  const diskFiles = await fs.readdir(audioDir);
  const diskClipIds = diskFiles
    .filter((name) => name.endsWith('.mp3'))
    .map((name) => name.replace(/\.mp3$/, ''))
    .sort();

  if (!dryRun) {
    await writeSourcesFile(diskClipIds);
  }

  console.log('');
  console.log(
    `완료: onDisk=${diskClipIds.length}, writtenThisRun=${createdClipIds.length}, skipped=${skipped}, failed=${failed}`
  );
  if (!dryRun) {
    console.log(`소스 맵: ${path.relative(projectRoot, sourcesPath)}`);
  } else {
    console.log('dry-run: 소스 맵/파일은 변경하지 않았습니다.');
    console.log('실제 생성은 API 키와 함께 --dry-run 없이 실행하세요.');
  }
}

async function synthesizeToMp3({ text, voice, apiKey }) {
  const chunks = toSpeakChunks(text);
  const parts = [];

  for (const chunk of chunks) {
    const response = await fetch(
      `https://texttospeech.googleapis.com/v1/text:synthesize?key=${encodeURIComponent(apiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          input: { ssml: buildSsml(chunk) },
          voice: {
            languageCode: voice.languageCode,
            name: voice.name,
          },
          audioConfig: {
            audioEncoding: 'MP3',
            speakingRate: 0.95,
            pitch: 0,
          },
        }),
      }
    );

    const payload = await response.json();
    if (!response.ok) {
      throw new Error(payload?.error?.message || `HTTP ${response.status}`);
    }
    if (!payload.audioContent) {
      throw new Error('audioContent missing');
    }
    parts.push(Buffer.from(payload.audioContent, 'base64'));
  }

  return Buffer.concat(parts);
}

async function writeSourcesFile(clipIds) {
  const lines = clipIds.map(
    (id) => `  '${id}': require('../../assets/audio/gospel/${id}.mp3'),`
  );

  const contents = `// Auto-generated by scripts/prepare-gospel-audio.mjs
// Do not edit by hand. Run: node scripts/prepare-gospel-audio.mjs

import type { GospelAudioClipId } from './gospel-audio';

/** Metro static requires for bundled gospel TTS clips. */
export const gospelAudioSources: Partial<Record<GospelAudioClipId, number>> = {
${lines.join('\n')}
};
`;

  await fs.writeFile(sourcesPath, contents, 'utf8');
}

async function readJson(filePath) {
  const raw = await fs.readFile(filePath, 'utf8');
  return JSON.parse(raw);
}

async function fileExists(filePath) {
  try {
    await fs.access(filePath);
    return true;
  } catch {
    return false;
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
