/**
 * 캘리포니아 카운티 GeoJSON을 앱 행정구역 포맷으로 변환합니다.
 * 주(state) 단위로 카운티를 자르고, 코드는 US: FIPS 입니다.
 *
 * 사용법:
 *   node scripts/prepare-usa-california.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const sourcePath = path.join(root, 'assets', 'geo', '_source_california_counties.geojson');
const outputPath = path.join(root, 'assets', 'geo', 'usa_california_counties.json');

/** Census county FIPS (state 06 + county). */
const CA_COUNTY_FIPS = {
  Alameda: '06001',
  Alpine: '06003',
  Amador: '06005',
  Butte: '06007',
  Calaveras: '06009',
  Colusa: '06011',
  'Contra Costa': '06013',
  'Del Norte': '06015',
  'El Dorado': '06017',
  Fresno: '06019',
  Glenn: '06021',
  Humboldt: '06023',
  Imperial: '06025',
  Inyo: '06027',
  Kern: '06029',
  Kings: '06031',
  Lake: '06033',
  Lassen: '06035',
  'Los Angeles': '06037',
  Madera: '06039',
  Marin: '06041',
  Mariposa: '06043',
  Mendocino: '06045',
  Merced: '06047',
  Modoc: '06049',
  Mono: '06051',
  Monterey: '06053',
  Napa: '06055',
  Nevada: '06057',
  Orange: '06059',
  Placer: '06061',
  Plumas: '06063',
  Riverside: '06065',
  Sacramento: '06067',
  'San Benito': '06069',
  'San Bernardino': '06071',
  'San Diego': '06073',
  'San Francisco': '06075',
  'San Joaquin': '06077',
  'San Luis Obispo': '06079',
  'San Mateo': '06081',
  'Santa Barbara': '06083',
  'Santa Clara': '06085',
  'Santa Cruz': '06087',
  Shasta: '06089',
  Sierra: '06091',
  Siskiyou: '06093',
  Solano: '06095',
  Sonoma: '06097',
  Stanislaus: '06099',
  Sutter: '06101',
  Tehama: '06103',
  Trinity: '06105',
  Tulare: '06107',
  Tuolumne: '06109',
  Ventura: '06111',
  Yolo: '06113',
  Yuba: '06115',
};

const source = JSON.parse(fs.readFileSync(sourcePath, 'utf8'));
if (!source?.features?.length) {
  throw new Error('캘리포니아 원본 GeoJSON이 비어 있습니다.');
}

const missing = [];
const features = source.features
  .map((feature) => {
    const name = String(feature.properties?.name ?? '').trim();
    const fips = CA_COUNTY_FIPS[name];
    if (!name || !feature.geometry) {
      return null;
    }
    if (!fips) {
      missing.push(name);
      return null;
    }

    const label = `${name} County`;
    return {
      type: 'Feature',
      properties: {
        country_code: 'US',
        amp_code: `US:${fips}`,
        amp_th: label,
        amp_en: label,
        pro_code: 'US:CA',
        pro_th: 'California',
        pro_en: 'California',
      },
      geometry: feature.geometry,
    };
  })
  .filter(Boolean);

if (missing.length) {
  throw new Error(`FIPS 없는 카운티: ${missing.join(', ')}`);
}

const output = { type: 'FeatureCollection', features };
fs.writeFileSync(outputPath, JSON.stringify(output), 'utf8');

const sizeKb = (fs.statSync(outputPath).size / 1024).toFixed(1);
console.log('Saved:', outputPath);
console.log(`California county count: ${features.length}`);
console.log(`Output size: ${sizeKb} KB`);
