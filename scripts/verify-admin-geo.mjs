/**
 * 나라 접두어 + 서울/태국 포인트 판별을 확인합니다.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import booleanPointInPolygon from '@turf/boolean-point-in-polygon';
import { point } from '@turf/helpers';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');

function prefixedAdminCode(code, fallback = 'TH') {
  const raw = String(code ?? '').trim();
  if (!raw) return '';
  const match = raw.match(/^([A-Za-z]{2}):(.+)$/);
  if (match) return `${match[1].toUpperCase()}:${match[2]}`;
  return `${fallback}:${raw}`;
}

function sameAdminCode(a, b) {
  const left = prefixedAdminCode(a);
  const right = prefixedAdminCode(b);
  return Boolean(left) && left === right;
}

const checks = [];
checks.push(['prefix legacy Thai', prefixedAdminCode('5003') === 'TH:5003']);
checks.push(['prefix already KR', prefixedAdminCode('KR:11230') === 'KR:11230']);
checks.push(['same legacy vs TH', sameAdminCode('5003', 'TH:5003')]);
checks.push(['not same TH vs KR', !sameAdminCode('TH:11230', 'KR:11230')]);

const seoul = JSON.parse(
  fs.readFileSync(path.join(root, 'assets/geo/korea_seoul_districts.json'), 'utf8')
);
const thailand = JSON.parse(
  fs.readFileSync(path.join(root, 'assets/geo/thailand_districts.json'), 'utf8')
);

function findArea(collection, lat, lng) {
  const gps = point([lng, lat]);
  for (const feature of collection.features) {
    if (feature.geometry && booleanPointInPolygon(gps, feature)) {
      return feature.properties;
    }
  }
  return null;
}

const usa = JSON.parse(
  fs.readFileSync(path.join(root, 'assets/geo/usa_california_counties.json'), 'utf8')
);

// 강남역 근처
const gangnam = findArea(seoul, 37.4979, 127.0276);
checks.push(['Seoul point found', Boolean(gangnam)]);
checks.push(['Seoul prefix KR', gangnam?.amp_code?.startsWith('KR:') === true]);
checks.push(['Seoul parent Seoul', gangnam?.pro_code === 'KR:11']);

// 치앙마이 구시가지
const chiangMai = findArea(thailand, 18.7883, 98.9853);
checks.push(['Chiang Mai point found', Boolean(chiangMai)]);
checks.push(['Chiang Mai has amp', Boolean(chiangMai?.amp_code)]);

// Livermore · Tri-Valley
const livermore = findArea(usa, 37.6819, -121.768);
const pleasanton = findArea(usa, 37.6624, -121.8747);
const sanRamon = findArea(usa, 37.7799, -121.978);
checks.push(['Livermore in Alameda', livermore?.amp_code === 'US:06001']);
checks.push(['Pleasanton in Alameda', pleasanton?.amp_code === 'US:06001']);
checks.push(['San Ramon in Contra Costa', sanRamon?.amp_code === 'US:06013']);
checks.push(['CA parent', livermore?.pro_code === 'US:CA']);

const failed = checks.filter(([, ok]) => !ok);
console.log('Admin geo checks:');
for (const [name, ok] of checks) {
  console.log(
    `  ${ok ? 'ok' : 'FAIL'}  ${name}${name.includes('Seoul') && gangnam ? ` (${gangnam.amp_en || gangnam.amp_th})` : ''}${name.includes('Livermore') && livermore ? ` (${livermore.amp_en})` : ''}`
  );
}
if (failed.length) {
  console.error(`Failed: ${failed.length}`);
  process.exit(1);
}
console.log(
  `Seoul gu: ${seoul.features.length} · Thai amphoe: ${thailand.features.length} · CA counties: ${usa.features.length}`
);
console.log('All checks passed.');
