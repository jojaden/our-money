<div align="center">

<img src="apps/web/public/icon-192.png" width="72" alt="앱 아이콘: 한 지붕 아래 두 동전">

# 한지붕 · OUR MONEY

**부부 두 사람의 월급 배분 → 이체 체크 → 지출 기록 → 일정까지, 한 달을 한 앱으로**

![version](https://img.shields.io/github/v/release/jojaden/our-money?style=flat-square&label=version&color=f5df4d&labelColor=222326)
![Next.js](https://img.shields.io/badge/Next.js_16-PWA-222326?style=flat-square)
![Supabase](https://img.shields.io/badge/Supabase-Postgres_·_RLS_·_Realtime-939597?style=flat-square&labelColor=222326)
![Kotlin](https://img.shields.io/badge/Kotlin_Multiplatform-Android-939597?style=flat-square&labelColor=222326)

<img src="docs/screenshots/home.jpg" width="19%" alt="홈"> <img src="docs/screenshots/plan.jpg" width="19%" alt="플랜"> <img src="docs/screenshots/check.jpg" width="19%" alt="체크"> <img src="docs/screenshots/ledger.jpg" width="19%" alt="가계부"> <img src="docs/screenshots/calendar.jpg" width="19%" alt="달력">

</div>

> 저희 부부 두 사람만 쓰는 앱이라 코드만 공개해요. 저장소에 실제 데이터·연결 정보는 없고, 화면의 이름(현빈·예진)과 금액은 모두 가상이에요.

## 문제 → 해결

| 전에 (구글 시트) | 이제 (이 앱) |
|---|---|
| 폰에서 칸을 찾아 고치기 어려움 | 엄지 하나로 10초 안에 지출 기록 |
| "이번 달 누가 어디로 얼마 옮기지?"를 매달 계산 | 플랜에서 **이체 목록을 자동으로** 만들고 체크 |
| 한 사람이 고치면 다른 사람은 모름 | 두 폰에 **실시간** 반영, 동시에 고쳐도 충돌을 막음 |
| "그거 옮겼어?"를 카톡으로 물어봄 | 상대의 공동 일정·공동 지출은 **알림**으로, 안 옮긴 돈은 **콕 찌르기**로 |

```mermaid
flowchart LR
  P["💰 월급날<br/>(주말·공휴일이면 앞 영업일)"] --> A["플랜<br/>같이 내는 돈 · 각자 돈 나누기"]
  A --> B["체크<br/>보낼 돈 · 나갔는지 확인 · 할 일"]
  B --> C["가계부<br/>지출 기록 · 지난달과 비교"]
  C --> D["달력<br/>일정 · 들어올/나갈 돈"]
  D --> E["알림 · 콕 찌르기<br/>한 장 결산 · 달 마감"]
  E -->|"다음 달 이어받기"| A
```

## 화면

스크린샷은 모두 **어두운 화면**이에요. 밝게 · 어둡게 · 기기 설정 중 고를 수 있어요.

### 월급날 · 플랜

| 월급날에 옮길 돈 | 누가 낼지와 돈의 흐름 | 직접 나누기 | 부족한 달 채우기 |
|:---:|:---:|:---:|:---:|
| <img src="docs/screenshots/plan-pick.jpg" width="180" alt="월급날에 옮길 돈"> | <img src="docs/screenshots/plan-items.jpg" width="180" alt="항목 등록"> | <img src="docs/screenshots/split.jpg" width="180" alt="직접 나누기"> | <img src="docs/screenshots/plan-fill.jpg" width="180" alt="부족한 달 채우기"> |
| 월급에서 어디로 얼마를 옮기고 얼마가 남는지 | 저장하기 전에 언제 어디로 가는지와 두 사람의 남는 돈 | 공동 항목을 두 사람 몫으로, 나가는 통장도 따로 | 상대가 내기 · 저축 쉬기 · 꺼내 쓰기로 0원까지 |

### 홈 · 체크 · 결산

| 이번 달 할 일 | 지금 보낼 것 | 나갔는지 확인 · 콕 찌르기 | 한 장 결산 |
|:---:|:---:|:---:|:---:|
| <img src="docs/screenshots/home-todo.jpg" width="180" alt="챙길 것과 고른 날의 지출"> | <img src="docs/screenshots/check.jpg" width="180" alt="지금 보낼 것"> | <img src="docs/screenshots/nudge.jpg" width="180" alt="나갔는지 확인과 콕 찌르기"> | <img src="docs/screenshots/report.jpg" width="180" alt="한 장 결산"> |
| 챙길 것과 이번 주, 날짜를 골라 본 그날 지출 | 내가 보낼 돈을 하나씩, 보내면 다음 것 | 저절로 나간 돈은 나갔는지만, 상대가 안 보낸 돈은 콕 찌르기 | 지난달 쓴 돈 · 구성 · 눈에 띈 것 |

### 가계부

| 하루별 지출 | 모든 기록 | 지출 기록 | 돌아보기 | 달 고르기 |
|:---:|:---:|:---:|:---:|:---:|
| <img src="docs/screenshots/ledger-daily.jpg" width="180" alt="하루별 지출"> | <img src="docs/screenshots/ledger-all.jpg" width="180" alt="모든 기록"> | <img src="docs/screenshots/spending.jpg" width="180" alt="지출 기록"> | <img src="docs/screenshots/ledger-review.jpg" width="180" alt="돌아보기"> | <img src="docs/screenshots/month-pick.jpg" width="180" alt="달 고르기"> |
| 누적 ↔ 하루별 막대, 분류를 누르면 그 기록만 | 날짜별 목록, 확인 필요 · 카드 · 현금 거르기 | 자주 쓰는 지출 한 번에 금액 · 분류 · 결제수단 | 지난달과 가장 달라진 것부터 | 지난달 · 다음 달로 옮겨 보기 |

### 달력

| 월간 | 주간 | 바로 쓰기 | 날짜 창 | 꾹 누르기 메뉴 |
|:---:|:---:|:---:|:---:|:---:|
| <img src="docs/screenshots/calendar.jpg" width="180" alt="월간"> | <img src="docs/screenshots/calendar-week.jpg" width="180" alt="주간"> | <img src="docs/screenshots/calendar-quick.jpg" width="180" alt="바로 쓰기"> | <img src="docs/screenshots/calendar-day.jpg" width="180" alt="날짜 창"> | <img src="docs/screenshots/calendar-hold.jpg" width="180" alt="꾹 누르기 메뉴"> |
| 마지막 주까지 한 화면에 | 한 주의 돈과 고른 날의 내역 | "치과 3시"를 쓰면 시간 알약으로 | 그날 일정과 쓴 돈 | 줄이 떠오르고 수정 · 복사 · 공유 · 삭제 |

### 일정

| 새 일정 | 시간 바퀴 | 모아 보기 | 기간 모아 보기 |
|:---:|:---:|:---:|:---:|
| <img src="docs/screenshots/event.jpg" width="180" alt="새 일정"> | <img src="docs/screenshots/time-wheel.jpg" width="180" alt="시간 바퀴"> | <img src="docs/screenshots/calendar-month.jpg" width="180" alt="모아 보기"> | <img src="docs/screenshots/week.jpg" width="180" alt="기간 모아 보기"> |
| 제목의 "오후 3시"를 감싸 보여 주고 시간으로 | 오전·오후 · 시 · 분 바퀴와 얼마나 칩 | 이번 달 할 일 · 일정 · D-day | 그 기간 쓴 돈 · 누구 돈 · 분류 |

### 알림 · 설정 · 지갑

| 알림 모음 | 설정 | 지갑 | 카드 열기 | 카드 넣기 |
|:---:|:---:|:---:|:---:|:---:|
| <img src="docs/screenshots/bell.jpg" width="144" alt="알림 모음"> | <img src="docs/screenshots/settings.jpg" width="144" alt="설정"> | <img src="docs/screenshots/wallet.jpg" width="144" alt="지갑"> | <img src="docs/screenshots/card.jpg" width="144" alt="카드 열기"> | <img src="docs/screenshots/wallet-add.jpg" width="144" alt="카드 넣기"> |
| 지난주 쓴 돈 · 지난달 마무리 · 지난 것 | 두 사람 · 분담 · 한 달의 기준 · 예산 · 화면 | 카드 · 통장이 실물처럼 겹친 지갑 | 카드값 · 결제일 · 이번 주 · 최근 사용 | 카드 · 통장 중 고르고 카드사는 로고로 |

### 홈 화면 위젯 · 폰 알림 (안드로이드)

<img src="docs/screenshots/widgets.jpg" width="100%" alt="홈 화면 위젯 여덟 가지">

- **위젯 여덟 가지:** 2×1 오늘 · 보낼 것, 2×2 이번 달 · 내 용돈, 4×2 일정과 달력 · 이번 주, 4×4 큰 달력 · 오늘 한눈에
- **폰 알림:** 오늘 요약 · 일정 미리 알림 · 월급날 · 내일 나갈 돈. 종류마다 따로 끌 수 있어요

### 밝은 화면 · 데스크톱

<img src="docs/screenshots/light.jpg" width="19%" alt="밝은 화면: 홈"> <img src="docs/screenshots/desktop-plan.jpg" width="79%" alt="데스크톱: 플랜">

<img src="docs/screenshots/desktop-home.jpg" width="49%" alt="데스크톱: 홈"> <img src="docs/screenshots/desktop-calendar.jpg" width="49%" alt="데스크톱: 달력">

👉 **[예시 데이터로 직접 써 보기 (사용 안내)](docs/GUIDE.md)**

## 아키텍처

```mermaid
flowchart LR
  subgraph phone["두 사람의 폰"]
    pwa["웹앱 PWA<br/>Next.js 정적 빌드"]
    android["안드로이드<br/>WebView · 카드 알림 · 위젯 · 폰 알림"]
  end
  subgraph supa["Supabase (백엔드 서버 없음)"]
    auth["Google OAuth"]
    db[("Postgres<br/>RLS · 트리거 · apply_batch")]
    rt["Realtime"]
  end
  vercel["Vercel"] -->|정적 파일| pwa
  android -.->|같은 화면| pwa
  pwa -->|PostgREST| db
  pwa --> auth
  db --> rt -->|바뀐 줄| pwa
```

### 저장 한 번이 두 폰에 닿기까지

```mermaid
sequenceDiagram
  participant A as 현빈 폰
  participant Q as 저장 대기열 (outbox)
  participant DB as Postgres
  participant B as 예진 폰
  A->>A: 화면에 먼저 반영 (낙관적)
  A->>Q: 줄 서기 · 폰에 보관
  Q->>DB: apply_batch(ops) 한 트랜잭션
  DB->>DB: stamp_row(rev 확인) · log_change(기록) · guard_bulk(200줄 한도)
  alt rev 가 낡음
    DB-->>A: OM409 → 최신 내용 다시 읽기
  else 성공
    DB-->>Q: 저장된 줄
    DB-->>B: Realtime: 바뀐 줄만
  end
```

## 왜 이렇게 만들었나 — 2명 서비스의 트레이드오프

판단 기준은 셋이에요. **혼자 만들고 고치는 비용**, **돈 정보의 정확성**, 그리고 **사용자는 2명에서 늘지 않는다**는 사실.

```mermaid
quadrantChart
  title 선택지 비교 (위·왼쪽일수록 2명 서비스에 맞음)
  x-axis "만들고 지키는 비용 낮음" --> "높음"
  y-axis "2명에게 필요한 것 적게 채움" --> "많이 채움"
  quadrant-1 "충분하지만 비쌈"
  quadrant-2 "고른 영역"
  quadrant-3 "싸지만 모자람"
  quadrant-4 "비싸고 모자람"
  "하이브리드 앱 (고름)": [0.30, 0.88]
  "전부 Kotlin 앱": [0.82, 0.90]
  "전부 웹 PWA": [0.12, 0.45]
  "Supabase, 서버 없음 (고름)": [0.18, 0.78]
  "직접 API 서버": [0.86, 0.80]
  "서버 렌더링": [0.58, 0.55]
  "낙관적 저장 + rev (고름)": [0.42, 0.95]
  "저장 끝까지 기다리기": [0.15, 0.35]
  "마지막 저장이 이김": [0.08, 0.20]
```

| 결정 | 얻는 것 | 내는 대가 | 2명이라 괜찮은 이유 | 다시 볼 때 |
|---|---|---|---|---|
| **하이브리드 앱**<br/>(vs 전부 Kotlin · 전부 PWA) | 화면 한 벌, 웹 배포로 앱 화면도 바뀜, 알림 읽기 가능 | 첫 화면이 조금 느림, 웹↔앱 다리 관리 | 체감 속도보다 **고치는 속도**가 중요(56일 PR 220개). 다리는 정해 둔 메시지만 · 우리 주소만 | 무거운 오프라인·애니메이션이 핵심이 될 때 |
| **서버 없이 Supabase**<br/>(vs 직접 API 서버) | 운영할 서버 0, 로그인·실시간 기본, **규칙을 DB 가 강제** | 로직이 SQL 로, 외부 연동·배치 작업이 어려움 | 요청이 적어 무료 플랜 안, 외부 연동이 없음 | 은행 API·정기 배치·푸시 서버가 필요할 때 |
| **정적 웹 + PWA**<br/>(vs 서버 렌더링) | 호스팅 비용 0, CDN, 어디든 배포 | 첫 로딩에 JS, 검색 노출 없음 | 공개 페이지가 없음 — 전부 로그인 뒤 | 공개 페이지·공유 링크가 생길 때 |
| **낙관적 저장 + 대기열 + rev**<br/>(vs 기다리기 · 마지막 저장이 이김) | 누르자마자 보임, 끊겨도 안 사라짐, **덮어쓰기 0** | 코드가 가장 복잡(대기열·rev 이어 맞추기·되돌리기) | 두 사람이 같은 체크·항목을 **실제로 동시에** 고치고, 돈이라 덮어쓰기는 안 됨 | 유지 (사용자가 늘어도 같은 문제) |
| **계산은 저장 없이 매번**<br/>(vs 이체 목록을 DB 에 저장) | 저장된 결과가 없어 **어긋남 0**, 플랜만 고치면 끝 | 같은 규칙이 웹·Kotlin 두 벌 | 한 달 데이터가 수백 줄이라 즉시 계산, 두 벌은 테스트로 맞춤 | 기록이 수십만 줄이 될 때 (DB 함수로) |

👉 **[결정 11가지 전체 비교와 그림](docs/DECISIONS.md)**

## 엔지니어링 포인트

| 문제 | 해결 | 결과 |
|---|---|---|
| 두 폰이 같은 줄을 동시에 고침 | 줄마다 `rev`, 트리거가 낡은 rev 를 `OM409` 로 거절 | 덮어쓰기 0, 충돌 시 자동 새로고침 |
| 지하철에서 저장이 끊김 | 대기열(outbox) + 지수 백오프·지터 재시도, id upsert 라 재전송 안전 | 저장이 사라지지 않음 |
| 달 시작 = 달 + 항목 수십 줄 | `apply_batch` 한 트랜잭션, 같은 칸 구성끼리 한 문장으로 (014) | 500줄 **114ms → 20ms** (약 5배) |
| PostgREST 는 1,000줄까지 | `(date, id)` keyset 페이지, OFFSET 없음 | 받는 도중 줄이 바뀌어도 빠짐·겹침 없음 |
| 이메일만으로 멤버가 되면 위험 | RLS 를 `auth.uid()` 에 묶고, 처음 로그인은 구글 계정만 연결 | 남이 만든 같은 이메일 계정 차단 |
| 웹·안드로이드 계산이 어긋날 위험 | 같은 규칙을 `calc.ts` · `Calc.kt` 로, 코어 테스트 107개 | 월급날 주말·공휴일 당김까지 같은 결과 |
| 카드 알림을 지출로 | 알림 해석기 + 확실하지 않은 칸은 `review` 로 남기기 | 사람이 확인할 칸만 표시 |
| 위젯·폰 알림에는 로그인이 없음 | 웹이 요약만 앱에 넘기고, 무엇을 언제 띄울지는 폰이 오늘 날짜로 `core` 에서 계산 | 앱을 열지 않은 날도 날짜에 맞게 보임 |
| 실수로 대량 삭제 | 문장 단위 트리거 `guard_bulk` (200줄 초과 거절) | 조건 빠진 DELETE 사고 방지 |

## 디자인 시스템

<img src="docs/screenshots/palette.jpg" width="100%" alt="Pantone 2021 Ultimate Gray · Illuminating 팔레트">

- 색·글꼴·간격·움직임은 [`tokens.json`](docs/design-system/tokens.json) 하나에서 → `tokens.css` 생성, CI 가 어긋남을 막음
- 노랑은 흰 바탕과 대비가 1.35:1 → **넓은 채움에만**, 글자·선은 올리브(`brand-ink` 8.1:1)
- 컴포넌트 52개마다 규칙 + 움직이는 미리보기 → [`docs/design-system/`](docs/design-system/README.md)

## 버전

```mermaid
timeline
  title 56일, 28번의 릴리스
  11.03 : v0.1.0 플랜 · 체크 · 가계부 · 구글 로그인 · 실시간
  11.05 : v0.2.0 디자인 시스템 · 지갑 · rev 충돌 막기
  11.06 : v0.3.0 할부 · 실제로 낸 금액 · 달 마무리 · 변경 이력 · 안드로이드 하이브리드
  11.10 : v0.4.0 Pantone 색 · 원형/누적 그래프 · 달력 패널 · 토스식 카드 · 지난주 돌아보기
        : v0.4.1 DB 쿼리 다듬기 (묶음 저장 5배)
  11.11 : v0.5.0 화면 구조 다듬기 (가계부·설정 요약→상세 · 체크·플랜 접기 · 스며드는 카드)
  11.12 : v0.6.0 위젯 · 어두운 화면 · 폰 알림 · 숫자 먼저(막대) · 토스식 알림 · 달력 빠른 추가 · 카드 옮기기 · 어디서나 100% 축하
        : v0.6.1 달력 고무줄 저항 · 기간 일정 얇은 줄 · 은행·카드사·증권사 로고
  11.19 : v0.7.0 둘이 쓰는 알림(공동 일정·공동 지출·콕 찌르기·예산 속도) · 공휴일 달력·위젯 · 한 장 결산 · 목표 이정표 · 나눠 내기 · 사람마다 한 달 기준
  11.20 : v0.8.0 적던 내용 지키기 · 키보드·화면 읽기 손질(초점·카드 옮기기·라디오) · 글자 대비 · 알림 되돌리기 · 앱 CSV 공유 · 달 넘기기 다듬기
  11.23 : v0.8.1 하단 메뉴 알약을 따라 바뀌는 글자 · 하루 막대 부드럽게
  11.23 : v0.8.2 일정 추가 직후 옆으로 밀면 모아 보기로 내려가던 달력 버그
  11.23 : v0.8.3 앱 안 시간 바퀴·얼마나 칩, 요약 줄로 다시 짠 일정 시트
  11.24 : v0.8.4 달력에서 접힌 메뉴 동그라미로 바로 다른 화면
  11.30 : v0.8.5 고정비 받는 곳 · 입력 추천 · 저장본으로 바로 열리는 앱
  12.01 : v0.8.6 남는 돈 비율로 공동비 나누기 · 고정비 누구별 칸
        : v0.8.7 월급마다 낼 카드값·고정비·용돈 잇기 · 카드 이용기간
        : v0.8.8 플랜 추가는 카드마다 한 줄 · 공동비 나누기는 다 적은 뒤 시트에서
  12.02 : v0.8.9 지갑 공동·사람별 묶음 · 항목마다 누가 낼지 · 계좌 미지정도 체크에 · 항목 넣기 세 단계
        : v1.0.0 이름을 한지붕으로 · 추가 버튼 하나 · 받는 곳 고르기 · 누가 낼지 알림
  12.04 : v1.0.1 달력에서 체크를 고리로 따로 · 새 시작 화면
        : v1.0.2 위젯 목록의 예시 그림 · 달 고르기 창
  12.10 : v1.0.3 꽉 찬 입력 화면 · 어디서 나가는지 체크에서 바로 정하기
        : v1.1.0 고정비 흐름 정리 · 몫마다 나갈 곳 따로
  12.24 : v1.1.1 새 홈(생활비 · 챙길 것 · 이번 주) · 월간/주간 달력 · 원 단위까지 정확한 몫
        : v1.2.0 새 플랜(저장 전 돈의 흐름 · 부족한 달 채우기)
  12.28 : v1.3.0 새 체크(지금 보낼 것부터) · 새 가계부 · 돌아보기
        : v1.3.1 위젯 네 개 추가 · 폰 알림 정리
```

## 기술

| 영역 | 사용 |
|---|---|
| 웹 | Next.js 16 (App Router, 정적 export) · React 19 · vaul · lucide-react · Pretendard / Inter |
| DB · 인증 · 실시간 | Supabase — Postgres · RLS · PL/pgSQL 트리거 · Google OAuth · Realtime |
| 모바일 | Kotlin 2.4 · Compose Multiplatform 1.12 · AGP 9.5 · supabase-kt · NotificationListenerService · Glance 위젯 · AlarmManager 알림 |
| 품질 | GitHub Actions (비밀값 3겹 · 웹 빌드 · 모바일 테스트 · PR 규칙 · 태그 릴리스) · Playwright 화면 검증 · PGlite 로 SQL 검증 |

## 더 보기

| 문서 | 내용 |
|---|---|
| [사용 안내](docs/GUIDE.md) | 예시 데이터로 모든 기능 따라 해 보기 |
| [설계 결정](docs/DECISIONS.md) | 하이브리드 · 서버 없음 · 저장 방식 등 왜 이렇게 했나 (그림) |
| [설계](docs/ARCHITECTURE.md) | 계산 규칙 · 데이터 모델 · 보안 · 성능 · 저장소 구조 · 개발 규칙 |
| [직접 구축하기](docs/SETUP.md) | Supabase · 구글 로그인 · 배포 · 폰 설치 · 안드로이드 빌드 |
| [디자인 시스템](docs/design-system/README.md) · [변경 기록](CHANGELOG.md) | 화면 규칙 · 버전별 변경 |
