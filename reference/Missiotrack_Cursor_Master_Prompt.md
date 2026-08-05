# 🗺️ MISSIOTRACK — Cursor AI 마스터 코딩 프롬프트

> **사용법:** 이 문서 전체를 복사해서 Cursor의 채팅창(Cmd/Ctrl + L)에 붙여넣으세요.
> 비개발자도 따라 할 수 있도록 "복사 → 붙여넣기 → 실행" 순서로 작성되었습니다.
> 한 번에 모든 코드를 받으려면 아래 **[PROMPT 1]** 부터 순서대로 진행하세요.

---

## 📌 프로젝트 한 줄 요약

> **선교 현장에서 6가지 그림 전도지로 복음을 제시하고(비전트립 방식 + AI 다국어 번역),
> 복음을 전한 위치(GPS)와 상대방의 반응을 기록하며, 그 데이터를 지도/대시보드로 분석하는 앱.**

---

# 🎯 Cursor에게 줄 컨텍스트 (먼저 이 블록을 통째로 붙여넣기)

```
너는 시니어 React Native + Supabase 풀스택 개발자야.
나는 비개발자인 선교사이고, 너의 코드를 복사-붙여넣기만 해서 앱을 만들 거야.
그러니 다음 원칙을 반드시 지켜줘:

1. 항상 "전체 파일 코드"를 통째로 줘. (일부만 수정하라는 식으로 말하지 마.)
2. 파일 경로를 코드 블록 맨 위에 주석으로 표시해줘. 예: // app/screens/Dashboard.tsx
3. 새 라이브러리가 필요하면 설치 명령어(npm install ...)를 먼저 알려줘.
4. 코드 안에 한글 주석을 충분히 달아서 내가 무슨 코드인지 이해하게 해줘.
5. 한 번에 한 단계씩만 진행하고, 끝나면 "다음 단계 진행할까요?"라고 물어봐.
6. 에러가 날 만한 부분은 미리 경고하고 해결법을 같이 적어줘.

[프로젝트명] Missiotrack
[기술 스택]
- 프론트엔드: React Native (Expo) + TypeScript + NativeWind(Tailwind)
- 백엔드/DB/인증: Supabase (PostgreSQL + Auth + Storage)
- 지도: react-native-maps (Google Maps)
- 번역: 번역 결과는 DB에 캐싱, 신규 언어는 번역 API 호출
- 상태관리: 가벼운 Zustand 또는 React Context

[앱의 3대 기능 — KapTrack 모델 차용]
1. CAPTURE(기록): 복음 전한 위치(GPS) + 상대 반응 + 사용 언어 + 메모를 저장
2. TRACKING(추적): 저장된 기록을 구글 지도 위에 핀으로 표시 + 필터링
3. INSIGHT(분석): 반응별/언어별/지역별/기간별 통계를 보여주는 관리자 대시보드

[복음 콘텐츠 — 6단계 그림 전도지 (비전트립 방식: 현지어로 직접 제시)]
각 그림은 다국어 스크립트를 가지며, 사용자가 언어를 고르면 해당 언어 텍스트를 보여줌.
1) 빛이신 하나님 (God is light / 창조주, 사랑)
2) 죄와 십자가 (Sin & the Cross / 예수님이 죄값을 치르심)
3) 무덤과 군병 (Tomb & Guards / 장사되심)
4) 부활 (Resurrection / 사망을 이기심)
5) 유일한 길 (The One Way / 예수님을 통해서만 하나님께)
6) 결단 (Decision / 영접 초청)

이 6단계를 다 이해했으면 "이해했습니다"라고만 답하고, 내가 PROMPT를 줄 때까지 기다려.
```

---

# 🗄️ [PROMPT 1] — 데이터베이스 스키마 설계

Cursor(또는 Supabase SQL Editor)에 줄 프롬프트:

```
Missiotrack의 Supabase 데이터베이스 스키마를 SQL로 만들어줘.
다음 테이블이 필요해. 각 테이블에 RLS(Row Level Security) 정책도 포함해줘
(로그인한 본인 데이터만 읽고 쓸 수 있도록).

1. profiles — 사용자(선교사) 정보
   - id (auth.users 참조), display_name, team_name, home_country, created_at

2. encounters — 복음을 전한 "한 건"의 기록 (앱의 핵심 데이터)
   - id, user_id, latitude, longitude, location_name
   - response_type: 'accepted'(영접) / 'interested'(관심) / 'declined'(거절) / 'revisit'(재방문)
   - language_code (예: 'th', 'en', 'ko'), language_name
   - gospel_step_reached (1~6, 어느 그림까지 진행했는지)
   - notes (메모), encountered_at, created_at

3. gospel_scripts — 6단계 그림별 다국어 스크립트
   - id, step_number (1~6), step_title
   - language_code, content (해당 언어 본문)
   - is_ai_translated (boolean: AI 번역본인지 검수된 원본인지)

4. media — encounter에 첨부하는 사진/녹음 (Supabase Storage 연동)
   - id, encounter_id, media_url, media_type, created_at

스키마 SQL 전체를 주고, 각 컬럼에 한글 주석을 달아줘.
그리고 이 SQL을 Supabase 대시보드 어디에 붙여넣어 실행하는지도 단계별로 설명해줘.
```

---

# 📊 [PROMPT 2] — 관리자 대시보드 화면 (Dashboard.tsx)

```
이제 INSIGHT(분석) 대시보드 화면 전체 코드를 만들어줘. 파일명은 Dashboard.tsx.
다음 위젯을 포함해줘:

1. 상단 요약 카드 4개:
   - 총 전도 건수 / 영접 수 / 관심 수 / 거절 수
2. 반응 분포 도넛 차트 (영접·관심·거절·재방문 비율)
3. 언어별 전도 건수 막대 차트 (어떤 언어로 가장 많이 전했는지)
4. 최근 7일 추이 라인 차트
5. 단계별 도달률 (6단계 중 평균 몇 단계까지 갔는지 — 깔때기 형태)

요구사항:
- 데이터는 Supabase encounters 테이블에서 useEffect로 불러와줘.
- 차트는 react-native-chart-kit 또는 victory-native 중 설치가 쉬운 걸로.
- 로딩 중 스피너, 데이터 없을 때 빈 상태 메시지도 넣어줘.
- 필요한 npm install 명령어를 맨 위에 적어줘.
- NativeWind(Tailwind) 스타일로 깔끔하게. 색상은 영접=초록, 관심=노랑, 거절=빨강, 재방문=파랑.
- 전체 코드를 한 파일로 통째로 주고 한글 주석을 충분히.
```

---

# 🗺️ [PROMPT 3] — 지도 추적 화면 (MapScreen.tsx)

```
TRACKING(추적) 지도 화면 전체 코드를 만들어줘. 파일명은 MapScreen.tsx.

기능:
- react-native-maps로 구글 지도 표시
- encounters 데이터를 지도 위에 핀(Marker)으로 표시
- 핀 색상은 반응별로 다르게 (영접=초록, 관심=노랑, 거절=빨강, 재방문=파랑)
- 상단에 필터 버튼: 전체 / 영접만 / 관심만 / 언어별
- 핀을 누르면 하단에 그 기록의 상세 정보(언어, 도달 단계, 메모, 날짜) 표시
- 현재 내 위치로 이동하는 버튼

설치 명령어 먼저 알려주고, 구글 지도 API 키를 어디에 넣는지(app.json 설정)도 단계별로 설명해줘.
전체 코드를 통째로, 한글 주석 충분히.
```

---

# 📝 [PROMPT 4] — 복음 제시 + 기록 화면 (PresentGospel.tsx)

```
CAPTURE(기록)와 복음 제시를 합친 화면을 만들어줘. 파일명은 PresentGospel.tsx.
비전트립 앱처럼 "현지어로 직접 복음을 제시"하는 게 핵심이야.

흐름:
1. 먼저 언어 선택 (드롭다운: 태국어, 영어, 한국어 등 + 검색)
2. 6단계 그림을 좌우로 넘기는 슬라이드(스와이프) — 각 그림 아래에 선택한 언어의 스크립트 표시
   (이미지는 일단 placeholder, 스크립트는 gospel_scripts 테이블에서 가져옴)
3. 마지막 6단계 후 "기록 저장" 버튼 → 다음 정보를 입력받아 encounters에 저장:
   - 자동: 현재 GPS 위치(expo-location), 사용 언어, 도달 단계
   - 수동 입력: 반응(영접/관심/거절/재방문 버튼), 메모
4. 저장 성공하면 "기록되었습니다" 알림 후 지도 화면으로 이동

설치 명령어(expo-location 등) 먼저, 전체 코드 통째로, 한글 주석 충분히.
GPS 위치 권한 요청 코드도 포함해줘.
```

---

# 🌐 [PROMPT 5] — AI 다국어 번역 연동 (선택, 나중 단계)

```
gospel_scripts 테이블에 없는 언어를 사용자가 선택하면,
번역 API로 6단계 스크립트를 자동 번역해서 화면에 보여주고,
번역 결과를 gospel_scripts 테이블에 is_ai_translated=true로 캐싱하는 로직을 만들어줘.
(같은 언어를 다음에 또 쓰면 API를 다시 부르지 않고 DB에서 바로 가져오도록.)

Supabase Edge Function으로 번역 호출을 처리하는 방식으로 설계해줘.
API 키가 앱에 노출되지 않도록 서버(Edge Function)에서만 호출하는 게 중요해.
전체 코드와 배포 방법을 단계별로.
```

---

# 🔐 [PROMPT 6] — 로그인 / 회원 (Auth.tsx)

```
Supabase Auth로 간편 로그인 화면을 만들어줘. 파일명은 Auth.tsx.
- 이메일/비밀번호 로그인 + 구글 SNS 로그인
- 로그인 성공 시 profiles 테이블에 사용자 정보 자동 생성(없으면)
- 로그아웃 기능
보안상 비밀번호 입력은 사용자가 직접 하도록 하고, 코드에 실제 키나 비밀번호를 하드코딩하지 마.
전체 코드와 Supabase 설정 방법 단계별로.
```

---

# ✅ 진행 순서 체크리스트

비개발자를 위한 권장 순서입니다. 위에서 아래로 하나씩:

- [ ] **0단계** — Expo 프로젝트 생성 + Supabase 프로젝트 가입 (Cursor에게 "Expo + Supabase 초기 세팅 방법 알려줘"라고 먼저 요청)
- [ ] **1단계** — [PROMPT 1] DB 스키마 만들고 Supabase에 실행
- [ ] **2단계** — [PROMPT 6] 로그인 화면 (먼저 로그인이 돼야 데이터 저장 가능)
- [ ] **3단계** — [PROMPT 4] 복음 제시 + 기록 화면 (데이터를 쌓는 곳)
- [ ] **4단계** — [PROMPT 3] 지도 추적 화면 (쌓인 데이터 보기)
- [ ] **5단계** — [PROMPT 2] 대시보드 (쌓인 데이터 분석)
- [ ] **6단계** — [PROMPT 5] AI 번역 (마지막에 고도화)

> 💡 **Cursor 사용량 절약 팁:** 한 번에 한 PROMPT씩만 주세요. 코드를 받으면 바로 붙여넣고
> 실행해본 뒤, 에러가 나면 그 에러 메시지를 그대로 Cursor에 붙여넣어 "이 에러 고쳐줘"라고
> 하면 됩니다. 여러 개를 한꺼번에 요청하면 코드가 길어져 토큰만 낭비됩니다.

---

# 📎 부록 A — 6단계 그림 스크립트 (gospel_scripts 테이블 시드 데이터)

아래 영어 원본을 Cursor에게 주면서 "이 내용을 gospel_scripts INSERT SQL로 만들어줘.
language_code='en'으로. 그리고 태국어 'th', 한국어 'ko' 버전도 번역해서 같이 만들어줘"
라고 요청하면 시드 데이터가 완성됩니다.

**Step 1 — God is Light (빛이신 하나님)**
God is the light and the creator of the universe and you. God loves you so much that He
wants to give you eternal life in heaven and an abundant life on earth. But we live in
darkness — greed, pride, selfishness, hatred — so our relationship with God is broken.

**Step 2 — The Cross (죄와 십자가)**
God sent His Son, Jesus Christ, to save us. Jesus died on the Cross to pay the penalty of
our sins.

**Step 3 — The Tomb (무덤과 군병)**
Jesus was buried in a tomb. Men rolled a huge stone in front of it. Soldiers guarded the
tomb.

**Step 4 — Resurrection (부활)**
Jesus rose from the dead on the 3rd day. He appeared to His disciples and to more than
500 people before ascending to heaven. Jesus conquered death.

**Step 5 — The One Way (유일한 길)**
Jesus is the only way we can come to God. Through Jesus, God forgives our sins and opens
a new way for us to have a relationship with God.

**Step 6 — Decision (결단)**
Whoever believes in Him shall not perish but have eternal life. Salvation is a gift from
God for those who have faith in Jesus. Will you trust Jesus Christ as your Saviour right now?

---

# 📎 부록 B — 후속 단계 아이디어 (10가지 명령 양육 모듈)

업로드하신 "10 Commands of Jesus Christ" 자료는 **영접 이후의 양육(제자훈련)** 단계입니다.
encounters에서 반응이 'accepted'(영접)인 사람을 "양육 대상자(disciple)"로 전환하고,
10가지 명령(회개·세례·성찬·말씀·기도·성령·사랑·드림·전도·핍박)의 진도를 체크하는
**제자훈련 트래커**를 나중에 추가할 수 있습니다. 이건 앱이 안정화된 후 별도 모듈로 요청하세요.

---

*이 프롬프트는 비개발자 선교사가 Cursor AI와 함께 Missiotrack 앱을 단계적으로
개발할 수 있도록 설계되었습니다. 각 PROMPT는 독립적으로도 작동합니다.*
