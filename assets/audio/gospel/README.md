# Gospel presentation audio (Google Cloud TTS)

번들에 넣는 사전 생성 MP3입니다. 앱은 런타임에 번역/TTS API를 호출하지 않고 이 파일만 재생합니다.

## 파일 이름 규칙

```
{method}-{unit}-{lang}.mp3
```

| method | unit | 예 |
|--------|------|-----|
| `booklet` | `p` + 페이지 번호(2자리) | `booklet-p03-th.mp3` |
| `any3` | `s` + 스텝 번호(2자리) | `any3-s01-ms.mp3` |
| `c2c` | `s` + 스텝 번호(2자리) | `c2c-s12-en.mp3` |

언어 코드는 JSON과 동일합니다: `en`, `ko`, `th`, `ms`, `lo`, `my`, `hi`.

클립 ID(레지스트리 키)는 확장자 없는 파일명과 같습니다.  
예: `booklet-p03-th`

## 생성 방법

프로젝트 루트에서:

```powershell
# 어떤 파일이 만들어질지 확인만
node scripts/prepare-gospel-audio.mjs --dry-run

# Google Cloud TTS로 MP3 생성 + 소스 맵 갱신
$env:GOOGLE_TTS_API_KEY="your-api-key"
node scripts/prepare-gospel-audio.mjs

# 특정 방법/언어만
node scripts/prepare-gospel-audio.mjs --method booklet --lang th
node scripts/prepare-gospel-audio.mjs --method booklet --lang hi
node scripts/prepare-gospel-audio.mjs --force

# 이미 만든 mp3만 소스 맵에 다시 등록
node scripts/prepare-gospel-audio.mjs --register-only
```

생성 후 `src/lib/gospel-audio-sources.ts`가 자동으로 갱신됩니다. Metro가 `require()`할 수 있도록 **파일이 있을 때만** 맵에 등록합니다.

## 라이선스

배포 전에 [Google Cloud Text-to-Speech 서비스 약관](https://cloud.google.com/terms)을 확인하세요.  
Translate 웹 TTS URL 스크래핑은 사용하지 않습니다.
