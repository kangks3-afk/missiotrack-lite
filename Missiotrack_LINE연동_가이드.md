# ⛪ Missiotrack Lite — LINE 연동 가이드

*LINE 로그인(가입) + LINE 공식계정을 통한 앱 배포 (안드로이드 + 아이폰)*

---

## 📋 전체 그림

"LINE으로 연결해서 사용한다"는 것은 실제로 **서로 다른 두 가지 작업**입니다. 둘은 독립적이라 따로 진행할 수 있습니다.

| 구분 | 내용 | 사용자가 겪는 경험 |
|---|---|---|
| **A. LINE 로그인** | 이메일/비밀번호 대신 LINE 계정으로 가입·로그인 | 앱 첫 실행 → "LINE으로 시작하기" 한 번 탭 → 끝 |
| **B. LINE 배포 (안드로이드)** | LINE 공식계정으로 APK 다운로드 링크 배포 | LINE에서 링크 탭 → 설치 → 사용 |
| **C. LINE 배포 (아이폰)** | LINE 공식계정으로 TestFlight 링크 배포 | LINE에서 링크 탭 → TestFlight 앱에서 설치 → 사용 |

> ⚠️ **LINE 자체는 iOS 설치 제한을 풀어주지 않습니다.** LINE은 링크를 전달하는 메신저일 뿐이고, 안드로이드는 APK 링크, 아이폰은 TestFlight 링크로 **서로 다른 배포 경로**를 준비해야 합니다. 파트 B는 안드로이드, 파트 C는 아이폰을 다룹니다.

**왜 이게 태국에서 특히 중요한가:**
태국 사용자는 거의 모두 LINE을 이미 쓰고 있습니다. 이메일 주소를 새로 만들거나 비밀번호를 기억할 필요 없이, 이미 갖고 있는 LINE 계정으로 바로 시작할 수 있다는 점이 현장 전도팀에게는 큰 차이를 만듭니다. 특히 5일 훈련처럼 짧은 기간에 여러 명이 동시에 앱을 설치해야 하는 상황에서 가입 마찰이 사라집니다.

---

# 🔐 파트 A — LINE 로그인 (가입)

## A-0. 작동 원리 (개념 이해)

```
사용자가 앱에서 "LINE으로 시작하기" 탭
        ↓
브라우저가 열리며 LINE 로그인 화면 표시
        ↓
사용자가 LINE에서 "허용" 탭
        ↓
Supabase가 LINE으로부터 사용자 정보(LINE userId, 이름, 프로필사진) 받음
        ↓
Supabase에 사용자 계정 자동 생성 (또는 기존 계정으로 로그인)
        ↓
앱으로 돌아와서 로그인 완료 상태
```

핵심은 **Supabase의 "Custom OAuth Provider"** 기능입니다. Supabase는 기본 제공하지 않는 로그인 제공자(LINE 같은)도 직접 등록해서 쓸 수 있게 해줍니다. 무료 플랜에서 최대 3개까지 등록 가능하므로 LINE 하나 등록하는 데는 문제없습니다.

> 💡 LINE은 OIDC(OpenID Connect) 표준을 지원하기 때문에 Supabase의 Custom Provider와 잘 맞습니다.

---

## A-1. LINE Developers 채널 만들기 (웹에서 직접 작업)

Cursor가 아니라 브라우저에서 직접 하는 작업입니다.

**순서:**

1. https://developers.line.biz/console/ 접속 → LINE 계정으로 로그인
2. **Provider 생성** — 이름은 조직명으로 (예: `Missiotrack` 또는 `MVC`)
3. Provider 안에서 **"Create a new channel" → "LINE Login" 선택**
4. 채널 정보 입력:
   - Channel name: `Missiotrack Lite`
   - Channel description: 선교 전도 기록 앱
   - App types: **Web app** 체크 (⚠️ Native app이 아니라 Web app입니다 — Supabase가 웹 방식으로 중개하기 때문)
   - Region: Thailand (또는 해당 지역)
5. 생성 후 **Basic settings** 탭에서 아래 두 가지를 메모해두세요:
   - **Channel ID**
   - **Channel secret**
6. **LINE Login** 탭 → **Callback URL**에 아래 주소 입력:
   ```
   https://<당신의-supabase-프로젝트-ref>.supabase.co/auth/v1/callback
   ```
   > Supabase 대시보드 → Settings → API 에서 Project URL을 확인하면 `https://xxxxx.supabase.co` 형태입니다. 그 뒤에 `/auth/v1/callback`을 붙이면 됩니다.

> ⚠️ **이메일 주소 관련 주의:** LINE은 사용자 이메일을 받으려면 별도 심사 신청이 필요합니다. 심사 없이도 로그인은 완전히 작동하므로, **이메일 없이 LINE userId를 기준으로 사용자를 식별하는 방식**을 권장합니다. 앱에서 이메일이 꼭 필요한 기능은 만들지 마세요.

---

## A-2. Supabase에 LINE을 Custom Provider로 등록 (웹에서 직접 작업)

**순서:**

1. Supabase 대시보드 → **Authentication** → **Sign In / Providers**
2. 맨 아래 **Custom Providers** 섹션 → **New Provider** 클릭
3. 아래 정보 입력:

| 항목 | 값 |
|---|---|
| Provider name | `line` |
| Issuer URL | `https://access.line.me` |
| Client ID | A-1에서 메모한 **Channel ID** |
| Client Secret | A-1에서 메모한 **Channel secret** |
| Scopes | `openid profile` |

4. 저장하면 앱에서 쓸 provider 식별자는 **`custom:line`** 이 됩니다.
5. **URL Configuration** 에서 앱으로 돌아올 딥링크를 Redirect URLs에 추가:
   ```
   missiotracklite://auth/callback
   ```

> 💡 무료 플랜은 Custom Provider를 3개까지 만들 수 있습니다. LINE 하나만 쓰므로 충분합니다.

---

## A-3. 앱에 LINE 로그인 버튼 구현

### Cursor 채팅(Ctrl+L)에 아래를 그대로 붙여넣으세요 (missiotrack-lite 창에서)

```
LINE 로그인 기능을 앱에 추가할 거야.
Supabase에 이미 'line'이라는 이름의 Custom OAuth Provider를 등록해뒀어.
앱에서 사용할 provider 식별자는 'custom:line' 이야.

1. 필요한 패키지를 설치하는 방법을 알려줘:
   - expo-web-browser
   - expo-linking
   (이미 설치되어 있으면 건너뛰어도 돼)

2. app.json에 딥링크 스킴을 설정해줘:
   - "scheme": "missiotracklite"
   (이미 다른 scheme이 있으면 알려주고 어떻게 할지 물어봐)

3. lib/lineAuth.ts 파일을 새로 만들어서 아래 기능을 구현해줘:

   - signInWithLine() 함수:
     · supabase.auth.signInWithOAuth({
         provider: 'custom:line',
         options: {
           redirectTo: 'missiotracklite://auth/callback',
           skipBrowserRedirect: true
         }
       }) 호출해서 로그인 URL을 받아옴
     · WebBrowser.openAuthSessionAsync(url, 'missiotracklite://auth/callback') 로 브라우저 열기
     · 돌아온 URL에서 code(또는 토큰)를 추출해서
       supabase.auth.exchangeCodeForSession() 으로 세션 생성
     · 성공/실패를 반환

   - signOut() 함수: supabase.auth.signOut() 호출

4. 로그인 화면(LoginScreen 또는 AuthScreen)에 LINE 로그인 버튼을 추가해줘:
   - 버튼 텍스트: 언어 설정에 따라 t('auth.line_login') 사용
     (한국어: "LINE으로 시작하기" / 영어: "Continue with LINE" / 태국어: "เข้าสู่ระบบด้วย LINE")
   - 버튼 색상: LINE 브랜드 색상 (#06C755) 배경에 흰색 글씨
   - 버튼을 누르면 signInWithLine() 실행
   - 로딩 중에는 스피너 표시
   - 실패 시 사용자에게 친절한 에러 메시지 (3개 언어로)

5. 기존 이메일/비밀번호 로그인은 당장 지우지 말고 그대로 두되,
   LINE 로그인 버튼을 화면 위쪽에 크게 배치하고
   이메일 로그인은 아래쪽에 작게 배치해줘.
   (나중에 LINE 로그인이 안정화되면 그때 이메일 방식을 제거)

6. locales/ko.json, en.json, th.json 의 "auth" 섹션에 아래 키를 추가해줘:
   - line_login: "LINE으로 시작하기" / "Continue with LINE" / "เข้าสู่ระบบด้วย LINE"
   - line_login_error: "LINE 로그인에 실패했습니다. 다시 시도해주세요"
     / "LINE login failed. Please try again"
     / "เข้าสู่ระบบ LINE ไม่สำเร็จ กรุณาลองใหม่"

한글 주석으로 각 부분 설명해줘.
파일 경로를 맨 위에 표시해.
한 항목씩 진행하고, 끝나면 멈춰서 다음을 물어봐.
```

> ⚠️ **Expo Go에서는 딥링크가 제대로 안 될 수 있습니다.** LINE 로그인 테스트는 실제 APK를 빌드하거나 `npx expo run:android`로 개발 빌드를 만들어서 테스트하는 것이 정확합니다. Expo Go에서 로그인이 안 돌아온다고 코드가 잘못된 게 아닐 수 있으니 참고하세요.

---

## A-4. 사용자 정보 저장 처리

### Cursor 채팅에 붙여넣으세요

```
LINE으로 로그인한 사용자의 정보를 Supabase에 저장하려고 해.

1. Supabase SQL Editor에서 실행할 SQL을 만들어줘:
   - profiles 테이블이 이미 있는지 확인하고, 없으면 생성:

   CREATE TABLE IF NOT EXISTS profiles (
     id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
     display_name TEXT,
     avatar_url TEXT,
     line_user_id TEXT UNIQUE,
     preferred_language TEXT DEFAULT 'th',
     created_at TIMESTAMPTZ DEFAULT now()
   );

   ALTER TABLE profiles ENABLE ROW LEVEL SECURITY;

   CREATE POLICY "users_own_profile" ON profiles
     FOR ALL TO authenticated
     USING (auth.uid() = id);

2. 앱에서 LINE 로그인 성공 직후:
   - Supabase 세션의 user.user_metadata 에서
     LINE 프로필 정보(name, picture, sub)를 꺼내서
   - profiles 테이블에 upsert (있으면 업데이트, 없으면 삽입)
   - preferred_language 는 앱에서 선택한 언어 설정값을 저장

3. 이 로직을 lib/lineAuth.ts 안의 signInWithLine() 함수 마지막에 추가해줘.

SQL은 Supabase SQL Editor에서 실행하는 거고, 코드는 프로젝트에 추가하는 거야.
정책 이름은 반드시 큰따옴표를 사용해줘 (작은따옴표는 문법 오류 발생).
끝나면 멈춰서 다음을 물어봐.
```

---

# 📦 파트 B — LINE 공식계정으로 앱 배포 (안드로이드)

> 이 파트는 **안드로이드 기기**를 위한 배포입니다. 아이폰 사용자를 위한 배포는 뒤의 **파트 C**를 참고하세요.

## B-0. 배포 흐름 전체 그림

```
Cursor에서 EAS Build로 APK 생성
        ↓
APK를 GitHub Releases에 업로드 (무료 안정적 호스팅)
        ↓
설치 안내 웹페이지 제작 (다운로드 버튼 + 설치법 3개 국어)
        ↓
LINE 공식계정 개설 + 리치메뉴에 "앱 다운로드" 버튼 연결
        ↓
전도팀에게 LINE 공식계정 QR코드 공유
        ↓
팀원이 친구추가 → 리치메뉴 탭 → 설치
```

---

## B-1. APK 빌드

### Cursor 채팅에 붙여넣으세요

```
missiotrack-lite를 APK로 빌드하려고 해.

1. EAS CLI가 설치되어 있는지 확인하고, 없으면 설치 방법을 알려줘:
   npm install -g eas-cli

2. eas login 으로 Expo 계정에 로그인하는 방법을 알려줘.

3. eas.json 파일을 확인하고, APK를 만드는 "preview" 프로필이 있는지 봐줘.
   없으면 아래처럼 추가해줘:

   {
     "build": {
       "preview": {
         "android": {
           "buildType": "apk"
         },
         "distribution": "internal"
       },
       "production": {
         "android": {
           "buildType": "app-bundle"
         }
       }
     }
   }

   ⚠️ "preview" 프로필이 apk를 만드는 게 중요해.
   기본값인 app-bundle(aab)은 Play Store 전용이라 직접 설치가 안 돼.

4. 아래 명령으로 APK를 빌드하는 방법을 알려줘:
   eas build --platform android --profile preview

5. 빌드가 끝나면 Expo 웹사이트에서 APK 다운로드 링크를 받게 되는데,
   그 링크를 어디서 확인하는지 알려줘.

6. 빌드에는 보통 10~20분이 걸린다는 점과,
   빌드 중에는 터미널을 닫아도 된다는 점도 알려줘.

끝나면 멈춰서 다음을 물어봐.
```

> 💡 **EAS 빌드 링크는 시간이 지나면 만료될 수 있습니다.** 따라서 다운받은 APK 파일을 다음 단계(GitHub Releases)에 다시 올려서 영구 링크를 만드는 것을 권장합니다.

---

## B-2. APK 호스팅 (GitHub Releases 권장)

APK 파일을 어딘가 올려두고 영구적인 다운로드 링크를 만들어야 합니다.

| 방법 | 장점 | 단점 |
|---|---|---|
| **GitHub Releases** ✅ 추천 | 무료, 영구 링크, 버전 관리 자동, 용량 제한 넉넉 | GitHub 계정 필요 |
| Google Drive | 익숙함 | 다운로드 링크가 바이러스 검사 경고 페이지를 거침, 대용량 시 불편 |
| Firebase App Distribution | 테스터 관리 기능 | 설정 복잡, 테스터를 일일이 등록해야 함 |

### Cursor 채팅에 붙여넣으세요

```
빌드한 APK를 GitHub Releases에 올려서 영구 다운로드 링크를 만들려고 해.

1. missiotrack-lite 프로젝트가 GitHub 저장소에 연결되어 있는지 확인해줘.
   연결이 안 되어 있으면, GitHub에 새 저장소(비공개도 가능)를 만들고
   연결하는 방법을 단계별로 알려줘.

   ⚠️ 저장소가 비공개(private)면 Releases 링크도 비공개라 일반 사용자가
   다운로드할 수 없어. APK 배포용으로는 공개(public) 저장소가 필요하거나,
   또는 코드는 비공개로 두고 APK만 별도 공개 저장소에 올리는 방법이 있어.
   두 가지 방법의 장단점을 설명해줘.

2. GitHub 웹사이트에서 Releases를 만드는 방법을 알려줘:
   - Releases → Create a new release
   - Tag: v1.0.0-lite
   - Title: Missiotrack Lite v1.0.0
   - APK 파일을 Attach binaries 영역에 드래그해서 업로드

3. 업로드 후 APK의 직접 다운로드 링크가 어떤 형태인지 알려줘.
   (보통 https://github.com/<계정>/<저장소>/releases/download/v1.0.0-lite/xxx.apk 형태)

4. 앞으로 새 버전을 낼 때마다 반복할 절차를 간단히 정리해줘.

끝나면 멈춰서 다음을 물어봐.
```

---

## B-3. ⚠️ 가장 중요한 함정 — LINE 인앱 브라우저

**LINE 안에서 APK 다운로드 링크를 바로 누르면 대부분 실패합니다.** LINE은 자체 내장 브라우저로 링크를 열고, 이 브라우저는 APK 파일 다운로드를 차단하거나 제대로 처리하지 못합니다.

**해결책: 중간 안내 페이지를 하나 만듭니다.**

```
LINE 리치메뉴 버튼
      ↓
안내 웹페이지 (LINE 내장 브라우저에서 열림)
      ↓
"Chrome으로 열기" 안내 + 버튼
      ↓
외부 브라우저에서 APK 다운로드 → 설치
```

### Cursor 채팅에 붙여넣으세요

```
LINE에서 APK를 배포하기 위한 안내 웹페이지를 만들어줘.

요구사항:
1. 단일 HTML 파일 (index.html) 하나로 만들어줘.
   외부 라이브러리 없이 인라인 CSS만 사용해줘.

2. 3개 언어(태국어/영어/한국어)를 페이지 상단 버튼으로 전환할 수 있게 해줘.
   기본 언어는 태국어로 설정해줘.

3. 페이지 내용:
   - 상단: Missiotrack Lite 로고/제목
   - navigator.userAgent 로 두 가지를 감지해줘:
     (a) LINE 내장 브라우저인지 ('Line' 포함 여부)
     (b) 안드로이드인지 아이폰(iOS)인지 ('Android' 또는 'iPhone'/'iPad' 포함 여부)
   - 분기 로직:
     · LINE 브라우저 + 안드로이드: 큰 안내 박스 표시
       "LINE 브라우저에서는 설치할 수 없습니다.
        오른쪽 위 [···] 메뉴 → '다른 브라우저로 열기'를 눌러주세요"
       (3개 언어 모두), 그 아래 APK 다운로드 버튼
     · LINE 브라우저 + 아이폰: TestFlight 링크는 LINE 브라우저 안에서도
       바로 열리므로 안내 없이 "TestFlight로 설치하기" 버튼 바로 표시
     · 일반 브라우저 + 안드로이드: APK 다운로드 버튼 표시
     · 일반 브라우저 + 아이폰: "TestFlight로 설치하기" 버튼 표시
     · 판별이 애매하면 안드로이드/아이폰 버튼 둘 다 보여주고
       사용자가 직접 고르게 해줘
   - 안드로이드 설치 방법 안내 (번호 매긴 단계, 3개 언어):
     1. 다운로드 버튼을 누릅니다
     2. "이 유형의 파일은 기기에 위험할 수 있습니다" 경고가 뜨면 [확인]을 누릅니다
     3. 다운로드된 파일을 엽니다
     4. "출처를 알 수 없는 앱" 경고가 뜨면
        [설정] → "이 출처 허용" 켜기 → 뒤로 가기
     5. [설치] 를 누릅니다
   - 아이폰 설치 방법 안내 (번호 매긴 단계, 3개 언어):
     1. "TestFlight로 설치하기" 버튼을 누릅니다
     2. TestFlight 앱이 없으면 App Store로 이동 → TestFlight 설치 → 다시 링크 열기
     3. TestFlight에서 "Accept" 또는 "받기"를 누릅니다
     4. 설치가 끝나면 TestFlight 안에서 [열기]를 누릅니다
   - 하단: 문의처 (LINE 공식계정으로 문의하라는 안내)

4. APK 다운로드 URL과 TestFlight URL을 코드 상단에 상수로 빼서
   나중에 버전이 바뀔 때 한 줄만 고치면 되게 해줘:
   const APK_URL = "여기에_GitHub_Releases_링크";
   const TESTFLIGHT_URL = "여기에_TestFlight_공개링크"; // 파트 C에서 발급받음

5. 모바일 화면 기준으로 디자인해줘 (세로 화면, 큰 버튼, 읽기 쉬운 글씨).

6. 이 HTML 파일을 무료로 호스팅하는 방법도 알려줘
   (GitHub Pages, Netlify, Vercel 중 가장 쉬운 방법 하나를 추천해줘).

파일 경로를 맨 위에 표시해.
끝나면 멈춰서 다음을 물어봐.
```

---

## B-4. LINE 공식계정 개설 및 리치메뉴 설정 (웹에서 직접 작업)

**순서:**

1. https://manager.line.biz/ 접속 → LINE 계정으로 로그인
2. **새 공식계정 생성**
   - 계정명: `Missiotrack` (또는 사역 이름)
   - 카테고리: 종교/단체 관련 항목 선택
   - 국가: Thailand
3. **리치메뉴 만들기** — 홈 → 리치메뉴 → 작성
   - 템플릿: 4칸 또는 6칸 선택
   - 각 칸에 이미지와 링크 설정:

| 칸 | 라벨 (태국어/영어) | 동작 |
|---|---|---|
| 1 | ดาวน์โหลดแอป / Download App | B-3에서 만든 안내 페이지 URL |
| 2 | วิธีใช้ / How to Use | 사용법 안내 페이지 또는 텍스트 |
| 3 | ติดต่อ / Contact | 채팅으로 연결 |
| 4 | อธิษฐาน / Prayer | 기도제목 나눔 안내 |

4. **친구추가 QR코드 다운로드** — 홈 → 친구 추가 도구 → QR코드
   - 이 QR코드를 훈련 자료, 포스터, 카톡 등에 넣어서 배포

5. **인사말 메시지 설정** — 친구추가 시 자동 발송되는 메시지를 3개 언어로 작성
   - 예: "Missiotrack에 오신 것을 환영합니다! 아래 메뉴에서 앱을 다운로드하세요 🙏"

---

## B-5. 업데이트 배포 전략

앱을 수정할 때마다 매번 APK를 다시 배포하면 사용자가 지칩니다. 두 가지 경로로 나눠서 관리하세요.

| 변경 유형 | 방법 | 사용자 경험 |
|---|---|---|
| **화면/텍스트/로직만 변경** (대부분의 경우) | `eas update --branch production` | 앱 재실행하면 자동 반영, 재설치 불필요 ✅ |
| **패키지 추가, 권한 변경, 앱 이름 변경 등** | 새 APK 빌드 → GitHub Releases → LINE 공지 | 재설치 필요 |

### Cursor 채팅에 붙여넣으세요

```
EAS Update(OTA 업데이트)를 설정해서, 코드만 바뀌었을 때
사용자가 앱을 다시 설치하지 않아도 되게 하고 싶어.

1. expo-updates 패키지가 설치되어 있는지 확인하고, 없으면 설치해줘.

2. eas update 를 처음 설정하는 방법을 알려줘:
   eas update:configure

3. app.json에 updates 설정이 제대로 들어갔는지 확인해줘.

4. 코드를 수정한 뒤 사용자에게 배포하는 명령을 알려줘:
   eas update --branch production --message "수정 내용 설명"

5. ⚠️ 중요: OTA 업데이트로 반영되지 않는 변경사항이 무엇인지
   목록으로 알려줘 (새 네이티브 패키지 설치, 권한 변경 등).
   이 경우에는 APK를 다시 빌드해야 한다는 점도 설명해줘.

6. 사용자 입장에서 업데이트가 언제 반영되는지 설명해줘
   (앱을 완전히 종료했다가 다시 열 때 등).

끝나면 멈춰서 다음을 물어봐.
```

---

# 🍎 파트 C — LINE 배포 (아이폰 / TestFlight)

## C-0. 작동 원리 (개념 이해)

아이폰은 App Store를 거치지 않은 앱을 설치할 수 없습니다. 유일하게 실용적인 우회로가 Apple의 공식 베타 테스트 플랫폼인 **TestFlight**입니다.

```
Cursor에서 EAS Build로 iOS 빌드 생성
        ↓
eas submit 으로 App Store Connect(Apple)에 업로드
        ↓
App Store Connect에서 "외부 테스터 그룹" 생성 + 공개 링크 발급
        ↓
Apple 베타 심사 (첫 빌드만, 보통 24~48시간)
        ↓
공개 링크를 LINE 리치메뉴/안내 페이지에 연결
        ↓
사용자가 링크 탭 → TestFlight 앱 설치(최초 1회) → 앱 설치
```

**알아두어야 할 제약:**

| 항목 | 내용 |
|---|---|
| 비용 | Apple Developer Program 연 $99 (개인/조직 계정) |
| 테스터 수 | 공개 링크로 최대 10,000명까지 — 팀 규모에 충분 |
| 심사 | 첫 배포 시 Apple 베타 심사 필요 (보통 24~48시간, 그 이후 버전은 대부분 자동 통과) |
| **빌드 만료** | ⚠️ **90일마다 만료됩니다.** 만료되면 사용자가 앱을 열 수 없고 데이터 접근도 끊깁니다. 90일 안에 새 빌드를 올려야 합니다 |
| TestFlight 앱 | 사용자가 최초 1회 App Store에서 "TestFlight" 앱을 설치해야 함 (Apple 공식 앱, 무료) |

> 💡 안드로이드(파트 B)는 재설치 마찰이 낮은 대신 배포가 자유롭고, 아이폰(파트 C)은 초기 설정이 조금 더 필요한 대신 이후엔 TestFlight 앱이 업데이트를 자동으로 알려줘서 오히려 관리가 편해지는 면도 있습니다.

---

## C-1. Apple Developer Program 가입 (웹에서 직접 작업)

1. https://developer.apple.com/programs/ 접속 → Apple ID로 로그인 (없으면 생성)
2. **Enroll** 클릭 → 개인(Individual) 또는 조직(Organization) 선택
   - 개인으로 시작해도 충분합니다. 나중에 조직으로 전환 가능
3. 연회비 $99 결제 → 보통 몇 시간~하루 안에 승인
4. 승인되면 https://appstoreconnect.apple.com 에 접속 가능해집니다

---

## C-2. iOS 빌드 설정 및 생성

### Cursor 채팅(Ctrl+L)에 아래를 그대로 붙여넣으세요

```
missiotrack-lite를 iOS용으로 빌드해서 TestFlight에 올리려고 해.
Apple Developer Program 가입은 이미 완료했어.

1. eas.json에 iOS용 "preview" 빌드 설정이 있는지 확인하고,
   없으면 추가해줘:

   {
     "build": {
       "preview": {
         "ios": {
           "simulator": false
         }
       }
     }
   }

2. eas build:configure 명령으로 iOS 빌드에 필요한 설정
   (Bundle Identifier 등)을 안내하는 방법을 알려줘.
   - Bundle Identifier는 파트 A에서 설정한 것과 동일하게
     ".lite" 가 붙은 형태로 맞춰줘 (예: com.missiotrack.app.lite)

3. 아래 명령으로 iOS 빌드를 시작하는 방법을 알려줘:
   eas build --platform ios --profile preview

4. 빌드 도중 Apple 로그인, 인증서(Certificate), 프로비저닝 프로파일을
   만들지 물어보는 질문들이 나올 텐데, EAS가 자동으로 처리하도록
   "Yes"로 진행하는 방법을 안내해줘. (EAS가 Apple 계정과 연동해서
   자동으로 인증서를 만들어줌 — 수동으로 할 필요 없음)

5. 빌드는 보통 15~30분 걸린다는 점을 알려줘.

끝나면 멈춰서 결과를 보여줘.
```

---

## C-3. TestFlight에 업로드

### Cursor 채팅에 붙여넣으세요

```
방금 만든 iOS 빌드를 App Store Connect(TestFlight)에 업로드하려고 해.

1. 아래 명령으로 업로드하는 방법을 알려줘:
   eas submit --platform ios --profile preview

2. 업로드 중 App Store Connect API 키 또는 Apple ID 로그인을
   요구할 텐데, 어떻게 진행하면 되는지 안내해줘.

3. 업로드가 끝나면 App Store Connect 웹사이트
   (https://appstoreconnect.apple.com) 에서 확인하는 방법을 알려줘:
   - My Apps → 해당 앱 → TestFlight 탭에서 빌드 처리 상태 확인
   - 보통 처리(Processing)에 10~30분 걸림

끝나면 멈춰서 다음을 물어봐.
```

---

## C-4. 외부 테스터 그룹 + 공개 링크 발급 (웹에서 직접 작업)

**순서:**

1. https://appstoreconnect.apple.com → 해당 앱 → **TestFlight** 탭
2. 빌드 처리가 끝나면 **테스트 정보(Test Information)** 입력 요구:
   - 베타 앱 설명, 피드백 이메일, 개인정보처리방침 URL(간단한 페이지 하나면 충분) 등
3. **External Testing** → **새 그룹 생성** (예: "Missiotrack Lite 전도팀")
4. 그룹에 빌드 추가 → **첫 배포는 Apple 베타 심사 제출** (Submit for Review)
   - 보통 24~48시간 내 승인
5. 승인 후 **공개 링크(Public Link) 사용** 켜기 → 링크 복사
   - 이 링크가 `https://testflight.apple.com/join/xxxxxxxx` 형태입니다
   - **이 링크를 B-3에서 만든 안내 페이지의 `TESTFLIGHT_URL`에 넣으면 됩니다**

> ⚠️ **90일 만료 대응:** 캘린더 알림을 90일 주기로 설정해두는 것을 추천합니다. 만료 전에 `eas build --platform ios` + `eas submit`을 다시 실행하면 됩니다 (심사는 코드 변경이 크지 않으면 보통 빠르게 통과됩니다).

---

## C-5. 안내 페이지 업데이트 (B-3에서 이미 반영됨)

파트 B의 B-3 프롬프트를 이미 iOS/안드로이드 자동 분기가 포함되도록 업데이트해두었습니다. C-4에서 받은 TestFlight 링크를 그 페이지의 `TESTFLIGHT_URL` 상수에 넣기만 하면 하나의 안내 페이지에서 두 플랫폼을 모두 처리합니다.

---

## ✅ 파트 C 체크리스트

| 항목 | 확인 |
|---|---|
| Apple Developer Program 가입 완료 ($99/년) | □ |
| eas.json에 iOS preview 프로필 설정됨 | □ |
| iOS 빌드 성공 (`eas build --platform ios`) | □ |
| TestFlight 업로드 성공 (`eas submit`) | □ |
| 외부 테스터 그룹 생성 및 Apple 베타 심사 통과 | □ |
| TestFlight 공개 링크 발급받음 | □ |
| 안내 페이지의 TESTFLIGHT_URL에 링크 반영됨 | □ |
| 실제 아이폰에서 TestFlight로 설치·로그인 테스트 완료 | □ |
| 90일 만료 알림(캘린더) 설정해둠 | □ |

---

## ✅ LINE 연동 완료 체크리스트

### 파트 A — LINE 로그인

| 항목 | 확인 |
|---|---|
| LINE Developers에서 LINE Login 채널 생성 (Web app 타입) | □ |
| Callback URL에 Supabase 콜백 주소 등록 | □ |
| Supabase에 Custom Provider `line` 등록 | □ |
| Redirect URLs에 `missiotracklite://auth/callback` 추가 | □ |
| 앱에 "LINE으로 시작하기" 버튼 표시됨 | □ |
| 실제 기기에서 LINE 로그인 성공 (Expo Go 아닌 빌드본에서 테스트) | □ |
| profiles 테이블에 LINE 사용자 정보 저장됨 | □ |

### 파트 B — LINE 배포

| 항목 | 확인 |
|---|---|
| eas.json에 apk 빌드 프로필 설정됨 | □ |
| APK 빌드 성공 | □ |
| GitHub Releases에 APK 업로드 및 영구 링크 확보 | □ |
| 설치 안내 웹페이지 제작 및 호스팅 | □ |
| LINE 브라우저 감지 → "외부 브라우저로 열기" 안내 작동 확인 | □ |
| LINE 공식계정 개설 | □ |
| 리치메뉴에 다운로드 버튼 연결 | □ |
| QR코드로 친구추가 → 다운로드 → 설치 전체 흐름 테스트 | □ |
| EAS Update 설정 완료 | □ |

---

## 🔜 진행 순서 제안

로그인과 배포 중에서는 **배포(파트 B)를 먼저** 하는 것을 추천합니다.

이유: 파트 B는 지금 앱 상태 그대로 진행할 수 있고, 실제 기기에 설치된 빌드본이 있어야 LINE 로그인(파트 A)을 제대로 테스트할 수 있습니다. Expo Go에서는 딥링크 문제로 LINE 로그인 테스트가 어렵습니다.

```
Phase 1 (Lite 분리) → Phase 2 (언어 설정) → Phase 3 (지도 분석)
   → 파트 B (APK + LINE 배포, 안드로이드)  ← 먼저
   → 파트 C (TestFlight 배포, 아이폰)      ← 팀에 아이폰 사용자가 있다면 이어서
   → 파트 A (LINE 로그인)                  ← 그 다음
```

다만 LINE 로그인이 급하다면 파트 A만 먼저 진행하고, 테스트는 `npx expo run:android`로 만든 개발 빌드에서 하셔도 됩니다.

파트 C(TestFlight)는 Apple Developer Program 가입(C-1)이 승인되기까지 시간이 걸릴 수 있으니, 승인 대기 중에 파트 B나 파트 A 작업을 먼저 진행하는 것도 좋은 방법입니다.

---
*— Missiotrack Lite: LINE 연동 가이드 —*
