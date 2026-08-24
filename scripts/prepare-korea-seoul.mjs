/**
 * 서울 구(municipality) GeoJSON을 앱 행정구역 포맷으로 변환합니다.
 *
 * 사용법:
 *   node scripts/prepare-korea-seoul.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const sourcePath = path.join(root, 'assets', 'geo', '_source_seoul_municipalities.geojson');
const outputPath = path.join(root, 'assets', 'geo', 'korea_seoul_districts.json');

const source = JSON.parse(fs.readFileSync(sourcePath, 'utf8'));
if (!source?.features?.length) {
  throw new Error('서울 원본 GeoJSON이 비어 있습니다.');
}

const features = source.features
  .map((feature) => {
    const props = feature.properties ?? {};
    const rawCode = String(props.code ?? '').trim();
    if (!rawCode || !feature.geometry) {
      return null;
    }

    return {
      type: 'Feature',
      properties: {
        country_code: 'KR',
        amp_code: `KR:${rawCode}`,
        amp_th: String(props.name ?? '').trim(),
        amp_en: String(props.name_eng ?? '').trim(),
        pro_code: 'KR:11',
        pro_th: '서울특별시',
        pro_en: 'Seoul',
      },
      geometry: feature.geometry,
    };
  })
  .filter(Boolean);

const output = { type: 'FeatureCollection', features };
fs.writeFileSync(outputPath, JSON.stringify(output), 'utf8');

const sizeKb = (fs.statSync(outputPath).size / 1024).toFixed(1);
console.log('Saved:', outputPath);
console.log(`Seoul gu count: ${features.length}`);
console.log(`Output size: ${sizeKb} KB`);
