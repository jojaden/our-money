# 옛 → 새 판정표 (재설계 2026-12)

지금 디자인 시스템의 모든 요소를 **유지 · 수정 · 통합 · 제거 · 신규 · 보류** 중 하나로 판정한다. 기준은 iOS 16 키트 인용([research.md](research.md)), 근거가 되는 현황은 [audit.md](audit.md).

- **토큰 표**는 `tokens.legacy.css`(옛 이름 → 새 이름 별칭)의 원천이다.
- **PR 2는 1:1 이름 바꾸기만 한다.** 옛 토큰 하나마다 새 이름 하나를 두고 지금 값을 그대로 넣는다(화면 차이 0). 값이 다른 옛 토큰 여럿을 한 이름으로 합치는 "통합" 줄(`muted`+`faint` → `label-2`, `row`+`prop-row` → `size-row-md`, `dur-press`+`dur-page` → `dur-fast`, `ease-press`+`ease-pop` → `ease-spring`, `surface-card` → `bg-elevated` 등)은 PR 2에서 임시 이름으로 따로 두고, **PR 3에서 하나로 합친다.**
- **PR 3 완료.** 시안 C ‘맑은 레몬’으로 바꿨다. 최종 타이포와 적용 기준은 [디자인 시스템 규칙](README.md)을 따른다.
- 새 값 칸의 "시안"은 브랜드 시안(A·B·C)에서 정한다는 뜻이다.

## 이름 규칙

- **raw:** `palette-<색>-<단계>`(예: `palette-yellow-500`, `palette-gray-100`). 화면 코드는 쓰지 않고 semantic만 이것을 가리킨다.
- **semantic:** 역할 이름. `bg-*`, `fill-*`, `label-*`, `line*`, `brand*`, `status`(`positive`·`negative`·`warning`·`info` + `-soft`·`-ink`·`on-`), `person-*`, `bucket-*`, `method-*`, `stage-*`, `material-*`.
- **치수:** `space-<n>`(4pt 단계), `size-<부품>-<크기>`, `radius-<크기>`, `elevation-<n>`, `z-<층>`, `opacity-<상태>`, `border-<굵기>`, `bp-<창 크기>`.
- **움직임:** `dur-<빠르기>`, `ease-<성격>`.
- **글자:** `--t-<스타일>-size/lh/weight/ls`와 유틸 클래스 `.t-<스타일>`.

## 1. 색

| 옛 이름 | 새 이름 | 판정 | 메모 |
|---|---|---|---|
| `ground` | `bg-grouped` | 수정 | iOS grouped 바탕(라이트 #F2F2F7 계열, 다크 #000) — 시안 |
| `surface` | `bg-elevated` | 수정 | 셀·카드·시트(라이트 #FFF, 다크 #1C1C1E) |
| `surface-card` | `bg-elevated` | 통합 | 그라데이션 카드 폐지: iOS는 단색 층으로 깊이를 낸다 |
| — | `chart-comparison` | 신규 | 누적 지출 비교선과 점, 그래픽 3:1. |
| `raised` | `fill-3` | 통합 | 줄 hover·누름 채움 |
| `well` | `fill-2` | 수정 | 입력·검색·세그먼트 트랙(iOS fill 12% 계열) |
| — | `fill-1` | 신규 | 꺼진 스위치·진행 트랙(iOS fill 16% 계열) |
| `border` | `line-strong` | 수정 | 차트 축·기준선 |
| `rule` | `line` | 수정 | 헤어라인 구분선 |
| `card-edge` | — | 제거 | 쓰는 곳 없음 |
| `control` | `label-3` | 수정 | 장식용 chevron·grabber. 빈 체크 링과 꺼진 스위치는 `control-outline`. |
| `text` | `label-1` | 수정 | 제목·금액·본문 |
| `muted` | `label-2` | 통합 | iOS는 읽는 보조 글자가 한 단계(secondary)뿐 |
| `faint` | `label-2` | 통합 | 위와 같음. iOS secondary(60%)는 흰 바탕 3.4:1이라 **4.5:1이 되도록 진하게 조정**(시안) |
| — | `label-4` | 신규 | disabled 글자·placeholder 장식(iOS quaternary) |
| `primary` | `brand` | 수정 | 노랑 채움 — 시안 |
| `primary-press` | `brand-press` | 수정 | |
| `primary-line` | `brand-line` | 유지 | 그래프 선·점(3:1) |
| `on-primary` | `on-brand` | 수정 | |
| `accent` | `brand` | 통합 | `primary`와 같은 값 |
| `accent-soft` | `brand-soft` | 수정 | tinted 버튼·고른 칩 바탕(iOS tinted 15%) |
| `accent-ink` | `brand-ink` | 수정 | iOS tint 자리(글자 버튼·링크·뒤로·포커스) |
| `on-dark` | `on-dark` | 유지 | |
| `a`·`a-soft`·`a-ink` | `person-a`·`person-a-soft`·`person-a-ink` | 수정 | 값·모양은 사람 표시 시안(P1·P2·P3) |
| `b`·`b-soft`·`b-ink` | `person-b`·… | 수정 | 위와 같음 |
| `joint`·`joint-soft`·`joint-ink` | `person-joint`·… | 수정 | 지금은 `accent` 별칭, 새 값은 시안 |
| `g-fixed`·`g-living`·`g-allowance`·`g-saving`·`g-left` | `bucket-fixed`·`bucket-living`·`bucket-allowance`·`bucket-saving`·`bucket-left` | 수정 | iOS 시스템 색 계열로 맞출지 시안 |
| `kind-card`·`kind-cash`·`kind-transfer` | `method-card`·`method-cash`·`method-transfer` | 수정 | |
| `warm-100`·`warm-50` | `stage-warm-100`·`stage-warm-50` | 보류 | 로그인·로딩 무대. 화면 단계(PR 8)에서 iOS What's New식으로 바꿀지 정함 |
| `glow`·`lilac` | `stage-glow`·`stage-edge` | 보류 | 축하 화면 |
| `coin-glint` | `stage-glint` | 보류 | 동전 그림, 사람 표시 결정에 따름 |
| `sky-50` | `bg-highlight` | 수정 | 강조 카드 바탕 |
| `tab-active-bg` | — | 보류 | iOS 표준 탭 바에는 선택 바탕이 없음. 캡슐형을 남기면 유지 |
| `glass` | `material-regular` | 수정 | iOS 바 머티리얼(라이트 #F9F9F9 계열 + blur) |
| `scrim` | `scrim` | 수정 | iOS dim 검정 40% |
| `toast`·`toast-action` | `material-thick`·`toast-action` | 수정 | 기존 메시지 배경을 진한 머티리얼로 참조 |
| `cat-base`·`cat-tint` | `cat-base`·`cat-tint` | 유지 | 분류 색 16개는 `lib/categories.ts`에서 `palette-cat-*`로 옮김 |
| `pass-*` (9개) | `palette-pass-*` | 유지 | 사용자가 고르는 지갑 카드 색(데이터 색). 화면이 직접 써도 되는 예외 |
| `step-done`·`step-todo` | — | 제거 | 앱 참조 없음. 미리보기는 `positive`·`control-outline`, 진행은 `brand`·`fill-1` |
| `saturday` | `calendar-saturday` | 유지 | |
| `positive`·`on-positive` | `positive`·`on-positive` | 유지 | iOS green 계열로 조정(시안) |
| `negative`·`on-negative` | `negative`·`on-negative` | 유지 | iOS red 계열로 조정(시안) |
| `warning` | `warning` | 유지 | |
| — | `info` | 신규 | InlineAlert info |
| `pill-positive-bg/ink` | `positive-soft`·`positive-ink` | 통합 | 상태 알약 → Tag |
| `pill-negative-bg/ink` | `negative-soft`·`negative-ink` | 통합 | |
| `pill-warning-bg/ink` | `warning-soft`·`warning-ink` | 통합 | |
| `pill-neutral-bg/ink` | `fill-2`·`label-2` | 통합 | |
| — | `bg-base` | 신규 | 묶음 목록이 아닌 평평한 화면 바탕(iOS systemBackground) |
| — | `focus-ring` | 신규 | 지금은 `accent-ink` 직접 사용 |

## 2. 간격·크기

| 옛 이름 | 값 | 새 이름 | 판정 | 메모 |
|---|---|---|---|---|
| `edge` | 12 | `layout-margin` | 수정 | iOS 16 |
| `text-inset` | 8 | — | 제거 | iOS는 섹션 머리 글자를 셀 글자 시작점에 맞춤 |
| `gap` | 10 | `layout-section-gap` | 수정 | iOS 묶음 사이 간격 |
| `pad` | 24 | `cell-padding-x` | 수정 | iOS 셀 안쪽 16 |
| `list-inset` | 52 | `separator-inset` | 수정 | 아이콘 없는 줄 16, 아이콘 줄은 글자 시작점 |
| `control-height` | 48 | `size-control-lg` | 수정 | iOS 큰 CTA 50 |
| `topbar-btn` | 44 | `size-control-md` | 통합 | 44 리듬 |
| `row` | 64 | `size-row-md` | 수정 | 적용 57px. iOS 실측: Settings 44 · 설명 셀 57 · Wallet 거래 줄 75 |
| `prop-row` | 56 | `size-row-md` | 통합 | |
| `nav-h` | 60 | `size-tabbar` | 보류 | iOS 표준 49 + 안전 영역 vs 캡슐(화면 단계) |
| `nav-inset`·`nav-gap` | 10·8 | — | 보류 | 캡슐을 남기면 유지 |
| `fab-wide-w`·`fab-wide-h`·`fab-clear`·`fab-compose-h` | 224·44·12·122 | — | 보류 | 떠 있는 원형 버튼을 남길지(화면 단계) |
| `suggest-h` | 34 | `size-chip` | 수정 | |
| `pass-peek` | 58 | `wallet-peek` | 유지 | 지갑 카드 겹침 |
| `wheel-row` | 40 | `size-picker-row` | 수정 | iOS 휠 피커 행 |
| `slide-x` | 28 | `motion-slide-x` | 유지 | |
| — | — | `space-0…64` | 신규 | 0, 2, 4, 6, 8, 12, 16, 20, 24, 32, 40, 48, 64 |
| — | — | `size-icon-*`, `size-avatar-*`, `size-switch-*`, `size-search` | 신규 | |

## 3. 모서리

| 옛 이름 | 값 | 새 이름 | 판정 | 메모 |
|---|---|---|---|---|
| `radius-card` | 24 | `radius-md` | 수정 | iOS 묶음 10 |
| `radius-sheet` | 28 | `radius-sheet` / `radius-md` | 수정 | 떠 있는 시트 38, 바닥 시트 10 |
| `radius-inner` | 16 | `radius-sm` | 통합 | |
| `radius-control` | 16 | `radius-sm` / `radius-cta` | 통합 | 버튼 8, 큰 CTA 12–14(시트 CTA 12, What's New 14 — 시안에서 하나로) |
| `radius-small` | 12 | `radius-cta` | 통합 | |
| `radius-pass` | 14 | `radius-pass` | 수정 | Wallet 카드 실측 12 |
| `radius-logo` | 7 | `radius-icon` | 유지 | iOS 29pt 아이콘 타일 |
| `radius-chip` | 999 | `radius-full` | 수정 | `50%` 19곳도 이것으로 |
| — | — | `radius-xs`·`radius-lg`·`radius-xl` | 신규 | 6 / 14 / 20 |

## 4. 그림자 → 높이

| 옛 이름 | 새 이름 | 판정 | 메모 |
|---|---|---|---|
| `shadow-card` | `elevation-0` | 통합 | `none`을 참조. 옛 이름은 PR 9에서 정리 |
| `shadow-raise` | `elevation-1` | 수정 | 세그먼트 선택 칸·스위치 손잡이 |
| `shadow-float` | `elevation-2` | 수정 | 원형 버튼·메뉴·팝오버 |
| `shadow-lift` | `elevation-3` | 수정 | 끌어서 옮길 때 |
| `shadow-nav` | `material-chrome` + `line` | 통합 | 바는 그림자 대신 머티리얼 + 헤어라인 |

## 5. 움직임

| 옛 이름 | 새 이름 | 판정 |
|---|---|---|
| `ease-press`·`ease-pop` | `ease-spring` | 통합 |
| `ease-drawer` | `ease-sheet` | 유지(iOS 시트 곡선과 같음) |
| `ease-out` | `ease-decelerate` | 수정 |
| `ease-value` | `ease-standard` | 수정 |
| `ease-breathe` | `ease-breathe` | 유지(무대 전용) |
| `dur-press` 180 · `dur-page` 200 | `dur-fast` | 통합 |
| `dur-swap` 260 | `dur-base` | 수정 |
| `dur-tab` 420 · `dur-bloom` 400 | `dur-slow` | 통합 |
| `dur-pop` 560 | `dur-pop` | 유지 |
| `dur-value` 800 | `dur-value` | 유지 |
| `dur-ring` 1100 | `dur-intro` | 수정 |
| `dur-count` 900 | — | 제거(안 쓰임, `useRolling`은 720ms 하드코딩 → `dur-value`) |
| `dur-breathe`·`dur-rays` | 같은 이름 | 유지(무대 전용) |
| — | `dur-instant` | 신규 |

## 6. 글자

iOS Dynamic Type 기본 단계를 쓴다. 크기 34·17은 키트 실측, 나머지는 HIG 값.

| 옛 스타일 | 옛 값 | 새 스타일 | 새 크기/줄 높이 |
|---|---|---|---|
| `large-title` | 32/36 | `large-title` | 34/41 |
| `moment-title` | 26/32 | `title-1` | 28/34 |
| `sheet-title` | 22/28 | `title-2` | 22/28 |
| `headline` | 20/28 | `title-3` | 20/25 |
| — | — | `headline` | 17/22 · 600 |
| `body` · `row-title` | 16/24 | `body` | 17/22(한글 줄 높이는 시안에서 넓힘) |
| — | — | `callout` | 16/21 |
| `subhead` · `small` | 14.5/20 | `subhead` | 15/20 |
| `meta` | 12.5/16 | `footnote` | 13/18 |
| `tab-label` | 12/16 | `caption-1` | 12/16 |
| `caption` | 11/14 | `caption-2` | 11/13 |
| `figure` · `amount-input` | 36/40 | `figure-xl` | 시안 |
| `figure-compact` | 28/32 | `figure-l` | 시안 |
| `row-amount` | 16/24 | `figure-row` | 17, 숫자 고정폭 |
| `celebrate` | 120/120 | `figure-celebrate` | 유지 |

## 7. 기존 컴포넌트

| 기존 | 판정 | 새 자리 |
|---|---|---|
| Button(`.btn`)·Chip·ListRow·TopBar·TabBar·Segmented·TextTabs | 수정(tsx로) | 같은 이름의 ds 컴포넌트 |
| Toggle·CheckButton·SkeletonRows·EmptyState | 수정 | Switch·Checkbox·Skeleton·EmptyState |
| Meter·GoalBar·StepTrack | 통합 | Progress(linear·segmented) |
| CenterPop·ZoomPop | 통합 | Popover |
| HoldMenu | 통합 | Menu(iOS Context Menu) |
| Sheet·Celebrate·Wallet 상세 | 통합 | 공통 Layer 위에서 동작 |
| Toasts·Receipt | 통합 | Toast(+영수증 본문) |
| StatTiles·hero 금액 | 통합 | Stat |
| HighlightCard | 통합 | Card `variant="highlight"` |
| SpendCurve·DailyBars | 수정 | Chart 프레임 안으로 |
| SplitBar | 유지 | Chart의 쌓은 막대 |
| Calendar·TimeWheel | 수정 | 날짜·시간 고르기(iOS 피커) |
| MonthHeader·Shell | 분해 | Page Header 패턴 + TopBar·TabBar·NavRail |
| BudgetCard·MonthReport·Nudges·Bell | 재구성 | Summary Widget·Detail Panel·List 패턴 |
| ItemSheet·AddPass·EventSheet·SpendingSheet | 재구성 | Form Section 패턴 |
| TaskRow | 수정 | ListRow + Checkbox |
| PersonGlyph | 교체 | PersonMark(사람 표시 시안에서 고름) |
| 기관 로고(`logoOf`, `public/inst/`, `components/pass.tsx` `InstMark`) | 수정 | 이미 있는 `InstMark`를 넓혀 InstitutionLogo로 만들고 모든 사용처 통일 |
| CategoryIcon·Money·Arrange·Morph·PageTransition | 유지 | 크기·색·시간만 새 토큰 |
| Wallet·ShareCalc·Suggest·Login·Loading·Celebrate | 유지 | 새 토큰으로 다시 칠함(특별 화면) |
| Cover | 수정 | 미리보기 표지 — 새 시스템으로 다시 그림 |
| `Chips`(ui.tsx) | 제거 | 쓰는 곳 0 |
| 분류 색(`lib/categories.ts` 16개)·`StatTiles.tsx` hex 4개 | 토큰화 | `palette-cat-*` |

## 8. 요청 목록 컴포넌트

| 범주 | 컴포넌트 | 판정 | 핵심 |
|---|---|---|---|
| Primitive | Button | 수정 | filled·tinted·gray·plain(iOS 4종) + danger, sm·md·lg, block, loading |
| | Icon | 신규 | lucide 래퍼, 크기·선 굵기 고정, 고르면 채운 형태 |
| | Text | 신규 | `.t-*` 유틸 |
| | Label | 신규 | 필수·도움말·오류 |
| | Badge | 통합 | count·dot |
| | Avatar | 신규 설계 | PersonMark + InstitutionLogo |
| | Divider | 신규 | 헤어라인, inset·full |
| | Spinner | 보류 | 버튼 loading 안에서만 |
| | Skeleton | 수정 | row·text·block |
| Form | Input | 수정 | 라벨·도움말·오류·지우기(iOS clear) |
| | Textarea | 신규 | 메모 |
| | Select | 통합 | 바닥 시트 Picker |
| | Checkbox | 수정 | 완료 체크 원 |
| | Radio | 통합 | RadioGroup 훅 + Segmented·Chip 외형 |
| | Switch | 수정 | 51×31 |
| | Slider | 보류 | 쓰는 화면 없음 |
| | Date Picker | 수정 | Calendar·TimeWheel |
| | Search Field | 신규 | 높이 36 |
| Navigation | Navbar | 수정 | Large Title 접힘, 머티리얼 |
| | Sidebar | 수정 | 데스크톱 NavRail |
| | Tabs | 역할 분리 유지 | TabBar / Segmented / TextTabs |
| | Breadcrumb | 제거 | 화면 깊이 2단계 이하 |
| | Pagination | 보류 | keyset "더 보기" |
| | Menu·Dropdown | 통합 | Menu |
| Feedback | Alert | 신규 | InlineAlert |
| | Toast | 수정 | |
| | Tooltip | 신규 | 정밀 포인터에서만, Wanted 명세 |
| | Popover | 통합 | |
| | Modal·Dialog | 통합 | Layer 위 Sheet·Dialog(iOS Alert 270)·Action Sheet |
| | Progress | 통합 | |
| | Empty State | 수정 | |
| Data | Table | 보류 | 폰 우선, List로 대체 |
| | Card | 수정 | Card + CardHeader |
| | List | 수정 | iOS Table View(inset grouped) |
| | Accordion | 수정 | Disclosure |
| | Statistic | 통합 | Stat |
| | Tag | 통합 | Tag(상태) / Chip(선택) |
| | Chart Container | 신규 | 제목·범례·빈 상태·aria 요약 |
| Pattern | Data Table Toolbar·Command Menu | 보류 | 데스크톱 표가 없음 |

## PR 순서

1. `docs/ds-audit-research` — 이 문서들, 시안 페이지, 스크린샷 도구 → **시안 선택 대기**
2. `feat/ds-tokens-structure` — 새 구조·생성기(CSS·legacy·Android), 값은 그대로(스크린샷 차이 0)
3. `feat/ds-tokens-values` — 시안 C 값 전환 **완료**
4. `feat/ds-primitives` 5. `feat/ds-forms` 6. `feat/ds-overlays` 7. `feat/ds-data`
8. `feat/ds-screens-<탭>` — 패턴과 화면 적용
9. `feat/ds-cleanup` — 별칭·옛 클래스 삭제, 스크린샷 재촬영
