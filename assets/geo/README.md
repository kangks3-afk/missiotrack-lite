# Thailand district boundaries (Lite)

Metro-friendly GeoJSON subset used by Missiotrack Lite map overlays.

## Files

| File | Purpose | Git |
|---|---|---|
| `_source_districts.geojson` | Full Thailand districts (temporary source) | ignored |
| `thailand_districts.json` | Filtered FeatureCollection for the app | committed |
| `_source_seoul_municipalities.geojson` | Seoul municipalities source | ignored |
| `korea_seoul_districts.json` | Seoul 25 gu, prefixed `KR:` codes | committed |
| `_source_california_counties.geojson` | California counties source | ignored |
| `usa_california_counties.json` | CA 58 counties, prefixed `US:` FIPS | committed |
| `_source_bengaluru_zones.kml` | BBMP 8-zone source (OpenCity / KSRSAC) | ignored |
| `india_bengaluru_zones.json` | Bengaluru BBMP zones, prefixed `IN:` | committed |

## Download source (PowerShell)

```powershell
cd C:\Users\kangk\Desktop\missiotrack-lite-fresh
New-Item -ItemType Directory -Force -Path assets\geo | Out-Null
Invoke-WebRequest `
  -Uri "https://raw.githubusercontent.com/chingchai/OpenGISData-Thailand/master/districts.geojson" `
  -OutFile "assets\geo\_source_districts.geojson"
```

## Filter to app provinces

`TARGET_PROVINCES` currently includes all 77 Thai provinces.
To limit the bundle, remove names you do not need, then run:

```powershell
node scripts/filterThailandGeo.js
```

Only English `properties.pro_en` names are needed — no other code changes.

## Seoul districts

```powershell
node scripts/prepare-korea-seoul.mjs
```

Codes are stored as `KR:11230` (gu) and `KR:11` (Seoul). Switch the map country in More → Map country.

## California counties

```powershell
node scripts/prepare-usa-california.mjs
```

Codes are `US:06001` (Alameda County) and `US:CA` (California).
The map country pack is California; the camera opens on Livermore / Tri-Valley.

## Bengaluru BBMP zones

```powershell
node scripts/prepare-india-bengaluru.mjs
```

Codes are `IN:BBMP-EAST` (zone) and `IN:BLR` (Bengaluru).
The map country pack is India; the camera opens on Bengaluru city.
