/**
 * 벵갈루루 BBMP 존 KML을 앱 행정구역 포맷으로 변환합니다.
 *
 * 사용법:
 *   node scripts/prepare-india-bengaluru.mjs
 *
 * 원본: OpenCity BBMP Zone Boundaries 2022 (KSRSAC)
 *   https://data.opencity.in/dataset/bbmp-ward-information
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const sourcePath = path.join(root, 'assets', 'geo', '_source_bengaluru_zones.kml');
const outputPath = path.join(root, 'assets', 'geo', 'india_bengaluru_zones.json');

const ZONE_META = {
  East: { code: 'BBMP-EAST', kn: 'ಪೂರ್ವ', en: 'East' },
  West: { code: 'BBMP-WEST', kn: 'ಪಶ್ಚಿಮ', en: 'West' },
  South: { code: 'BBMP-SOUTH', kn: 'ದಕ್ಷಿಣ', en: 'South' },
  Bommanahalli: { code: 'BBMP-BOMMANAHALLI', kn: 'ಬೊಮ್ಮನಹಳ್ಳಿ', en: 'Bommanahalli' },
  Dasarahalli: { code: 'BBMP-DASARAHALLI', kn: 'ದಾಸರಹಳ್ಳಿ', en: 'Dasarahalli' },
  Mahadevpura: { code: 'BBMP-MAHADEVPURA', kn: 'ಮಹದೇವಪುರ', en: 'Mahadevapura' },
  'Raja Rajeswari Nagar': { code: 'BBMP-RRNAGAR', kn: 'ರಾಜರಾಜೇಶ್ವರಿ ನಗರ', en: 'RR Nagar' },
  Yelahanka: { code: 'BBMP-YELAHANKA', kn: 'ಯಲಹಂಕ', en: 'Yelahanka' },
};

function parseKmlCoordinates(text) {
  return String(text ?? '')
    .trim()
    .split(/\s+/)
    .map((pair) => {
      const [lng, lat] = pair.split(',').map(Number);
      return [lng, lat];
    })
    .filter(([lng, lat]) => Number.isFinite(lng) && Number.isFinite(lat));
}

function parsePolygons(kmlChunk) {
  const polygons = [];
  const polygonRe = /<Polygon>([\s\S]*?)<\/Polygon>/g;
  let polygonMatch;
  while ((polygonMatch = polygonRe.exec(kmlChunk))) {
    const body = polygonMatch[1];
    const outerMatch = body.match(
      /<outerBoundaryIs>[\s\S]*?<coordinates>([\s\S]*?)<\/coordinates>/
    );
    if (!outerMatch) {
      continue;
    }
    const outer = parseKmlCoordinates(outerMatch[1]);
    if (outer.length < 4) {
      continue;
    }
    const holes = [];
    const innerRe = /<innerBoundaryIs>[\s\S]*?<coordinates>([\s\S]*?)<\/coordinates>/g;
    let innerMatch;
    while ((innerMatch = innerRe.exec(body))) {
      const hole = parseKmlCoordinates(innerMatch[1]);
      if (hole.length >= 4) {
        holes.push(hole);
      }
    }
    polygons.push([outer, ...holes]);
  }
  return polygons;
}

const kml = fs.readFileSync(sourcePath, 'utf8');
const placemarks = [...kml.matchAll(/<Placemark>([\s\S]*?)<\/Placemark>/g)].map(
  (match) => match[1]
);
if (!placemarks.length) {
  throw new Error('벵갈루루 존 KML에 Placemark가 없습니다.');
}

const features = placemarks
  .map((chunk) => {
    const zoneName = chunk.match(/<SimpleData name="Zone">([^<]+)<\/SimpleData>/)?.[1]?.trim();
    const meta = ZONE_META[zoneName];
    if (!zoneName || !meta) {
      throw new Error(`알 수 없는 BBMP 존: ${zoneName ?? '(empty)'}`);
    }
    const polygons = parsePolygons(chunk);
    if (!polygons.length) {
      throw new Error(`${zoneName} 존에 다각형이 없습니다.`);
    }
    return {
      type: 'Feature',
      properties: {
        country_code: 'IN',
        amp_code: `IN:${meta.code}`,
        amp_th: meta.kn,
        amp_en: meta.en,
        pro_code: 'IN:BLR',
        pro_th: 'ಬೆಂಗಳೂರು',
        pro_en: 'Bengaluru',
      },
      geometry:
        polygons.length === 1
          ? { type: 'Polygon', coordinates: polygons[0] }
          : { type: 'MultiPolygon', coordinates: polygons },
    };
  })
  .sort((a, b) => a.properties.amp_en.localeCompare(b.properties.amp_en));

const output = { type: 'FeatureCollection', features };
fs.writeFileSync(outputPath, JSON.stringify(output), 'utf8');

const sizeKb = (fs.statSync(outputPath).size / 1024).toFixed(1);
console.log('Saved:', outputPath);
console.log(`Bengaluru zone count: ${features.length}`);
console.log(`Zones: ${features.map((row) => row.properties.amp_en).join(', ')}`);
console.log(`Output size: ${sizeKb} KB`);
