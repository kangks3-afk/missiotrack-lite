/**
 * scripts/filterThailandGeo.js
 *
 * 태국 행정구역(amphoe/district) GeoJSON에서 필요한 province만 골라
 * Metro가 바로 import할 수 있는 .json 으로 저장합니다.
 *
 * 사용법:
 *   node scripts/filterThailandGeo.js
 *
 * 다른 지역을 추가하려면 아래 TARGET_PROVINCES 배열에
 * 영문 province 이름만 추가한 뒤 스크립트를 다시 실행하세요.
 * 예) "Bangkok", "Chiang Rai"
 *
 * 원본(_source_districts.geojson)은 용량이 커서 .gitignore 대상입니다.
 * 커밋할 파일은 thailand_districts.json 만입니다.
 */

const fs = require('fs');
const path = require('path');

/** 앱에 포함할 태국 province (영문 이름, properties.pro_en 기준) */
const TARGET_PROVINCES = [
  'Amnat Charoen',
  'Ang Thong',
  'Bangkok',
  'Bueng Kan',
  'Buriram',
  'Chachoengsao',
  'Chainat',
  'Chaiyaphum',
  'Chanthaburi',
  'Chiang Mai',
  'Chiang Rai',
  'Chonburi',
  'Chumphon',
  'Kalasin',
  'Kamphaeng Phet',
  'Kanchanaburi',
  'Khon Kaen',
  'Krabi',
  'Lampang',
  'Lamphun',
  'Loei',
  'Lopburi',
  'Mae Hong Son',
  'Maha Sarakham',
  'Mukdahan',
  'Nakhon Nayok',
  'Nakhon Pathom',
  'Nakhon Phanom',
  'Nakhon Ratchasima',
  'Nakhon Sawan',
  'Nakhon Si Thammarat',
  'Nan',
  'Narathiwat',
  'Nong Bua Lamphu',
  'Nong Khai',
  'Nonthaburi',
  'Pathum Thani',
  'Pattani',
  'Phang Nga',
  'Phatthalung',
  'Phayao',
  'Phetchabun',
  'Phetchaburi',
  'Phichit',
  'Phitsanulok',
  'Phra Nakhon Si Ayutthaya',
  'Phrae',
  'Phuket',
  'Prachin Buri',
  'Prachuap Khiri Khan',
  'Ranong',
  'Ratchaburi',
  'Rayong',
  'Roi Et',
  'Sa Kaeo',
  'Sakon Nakhon',
  'Samut Prakan',
  'Samut Sakhon',
  'Samut Songkhram',
  'Saraburi',
  'Satun',
  'Sing Buri',
  'Sisaket',
  'Songkhla',
  'Sukhothai',
  'Suphan Buri',
  'Surat Thani',
  'Surin',
  'Tak',
  'Trang',
  'Trat',
  'Ubon Ratchathani',
  'Udon Thani',
  'Uthai Thani',
  'Uttaradit',
  'Yala',
  'Yasothon',
];

const ROOT = path.join(__dirname, '..');
const SOURCE_PATH = path.join(ROOT, 'assets', 'geo', '_source_districts.geojson');
const OUTPUT_PATH = path.join(ROOT, 'assets', 'geo', 'thailand_districts.json');

function main() {
  if (!fs.existsSync(SOURCE_PATH)) {
    console.error('원본 파일이 없습니다:', SOURCE_PATH);
    console.error('먼저 아래처럼 다운로드하세요:');
    console.error(
      '  Invoke-WebRequest -Uri "https://raw.githubusercontent.com/chingchai/OpenGISData-Thailand/master/districts.geojson" -OutFile "assets/geo/_source_districts.geojson"'
    );
    process.exit(1);
  }

  console.log('Reading:', SOURCE_PATH);
  const raw = fs.readFileSync(SOURCE_PATH, 'utf8');
  const geojson = JSON.parse(raw);

  if (!geojson || !Array.isArray(geojson.features)) {
    console.error('유효한 GeoJSON FeatureCollection이 아닙니다.');
    process.exit(1);
  }

  const targetSet = new Set(TARGET_PROVINCES);
  const filteredFeatures = geojson.features.filter((feature) => {
    const proEn = feature?.properties?.pro_en;
    return typeof proEn === 'string' && targetSet.has(proEn);
  });

  const output = {
    type: 'FeatureCollection',
    features: filteredFeatures,
  };

  fs.mkdirSync(path.dirname(OUTPUT_PATH), { recursive: true });
  fs.writeFileSync(OUTPUT_PATH, JSON.stringify(output), 'utf8');

  const countsByProvince = {};
  for (const province of TARGET_PROVINCES) {
    countsByProvince[province] = 0;
  }
  for (const feature of filteredFeatures) {
    const proEn = feature.properties.pro_en;
    countsByProvince[proEn] = (countsByProvince[proEn] || 0) + 1;
  }

  const sizeBytes = fs.statSync(OUTPUT_PATH).size;
  const sizeKb = (sizeBytes / 1024).toFixed(1);

  console.log('');
  console.log('Saved:', OUTPUT_PATH);
  console.log(`Filtered amphoe (district) count: ${filteredFeatures.length}`);
  console.log('By province:');
  for (const province of TARGET_PROVINCES) {
    console.log(`  - ${province}: ${countsByProvince[province] ?? 0}`);
  }
  console.log(`Output size: ${sizeKb} KB (${sizeBytes} bytes)`);
  console.log('');
  console.log(
    'Tip: add more English province names to TARGET_PROVINCES (e.g. "Bangkok", "Chiang Rai") and re-run.'
  );
}

main();
