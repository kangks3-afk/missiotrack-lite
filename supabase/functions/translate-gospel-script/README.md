# translate-gospel-script 배포 방법

이 함수는 `gospel_scripts` 테이블에 없는 언어를 Google Cloud Translation API로 번역하고, 결과를 다시 `gospel_scripts`에 저장합니다.

## 1. 캐싱용 SQL 실행

Supabase Dashboard에서 `SQL Editor`를 열고 아래 파일 내용을 실행하세요.

`supabase/sql/20260603_gospel_scripts_unique.sql`

이 SQL은 같은 언어의 같은 단계가 중복 저장되지 않게 해줍니다.

## 2. Google Cloud Translation API Key를 Supabase 비밀값으로 저장

터미널에서 실행하세요.

```bash
supabase secrets set GOOGLE_TRANSLATION_API_KEY=여기에_본인의_Google_Translation_API_Key
```

주의: 이 키는 `.env`나 앱 코드에 넣지 마세요. 앱에 넣으면 사용자에게 노출될 수 있습니다.

## 3. Edge Function 배포

터미널에서 실행하세요.

```bash
supabase functions deploy translate-gospel-script
```

## 4. 앱에서 사용하는 방식

앱은 `gospel_scripts`에서 선택한 언어를 먼저 찾습니다.

- 이미 6단계가 있으면 DB에서 바로 표시합니다.
- 없으면 `translate-gospel-script` Edge Function을 호출합니다.
- Edge Function이 Google 번역으로 번역한 뒤 `gospel_scripts`에 저장합니다.
- 다음부터 같은 언어는 번역 API를 다시 부르지 않습니다.

## 5. 에러가 날 수 있는 경우

- `GOOGLE_TRANSLATION_API_KEY`가 Supabase secrets에 없으면 번역이 실패합니다.
- Google Cloud Console에서 Cloud Translation API가 활성화되어 있지 않으면 번역이 실패합니다.
- `gospel_scripts`에 영어 원본 `language_code='en'` 6개가 없으면 번역이 실패합니다.
- Supabase CLI 로그인이 안 되어 있으면 배포 명령이 실패합니다.
