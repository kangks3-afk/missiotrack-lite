# Thailand district boundaries (Lite)

Metro-friendly GeoJSON subset used by Missiotrack Lite map overlays.

## Files

| File | Purpose | Git |
|---|---|---|
| `_source_districts.geojson` | Full Thailand districts (temporary source) | ignored |
| `thailand_districts.json` | Filtered FeatureCollection for the app | committed |

## Download source (PowerShell)

```powershell
cd C:\Users\kangk\Desktop\missiotrack-lite-fresh
New-Item -ItemType Directory -Force -Path assets\geo | Out-Null
Invoke-WebRequest `
  -Uri "https://raw.githubusercontent.com/chingchai/OpenGISData-Thailand/master/districts.geojson" `
  -OutFile "assets\geo\_source_districts.geojson"
```

## Filter to app provinces

Edit `TARGET_PROVINCES` in `scripts/filterThailandGeo.js` if you need more areas
(e.g. `"Bangkok"`, `"Chiang Rai"`), then run:

```powershell
node scripts/filterThailandGeo.js
```

Only English `properties.pro_en` names are needed — no other code changes.
