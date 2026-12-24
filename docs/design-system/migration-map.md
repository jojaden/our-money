# 옛 → 새 판정표 (재설계 2026-12)

지금 디자인 시스템의 모든 요소를 **유지 · 수정 · 통합 · 제거 · 신규 · 보류** 중 하나로 판정한다. 기준은 iOS 16 키트 인용([research.md](research.md)), 근거가 되는 현황은 [audit.md](audit.md).

- PR 2에서는 이름과 구조를 바꾸고 별칭을 유지했다. PR 3에서 중복 역할을 통합하고 시안 C 값을 적용했다. [토큰 원본](tokens.json)에서 `apps/web/src/app/tokens.css`를 생성한다. 별칭은 PR 9-2에서 지웠다.
- 아래 표는 초기 이관 판정이다. 색과 치수의 “시안”은 당시 후보이며 확정값은 [디자인 규칙](README.md)과 토큰을 따른다. [다음 작업과 검증](../DESIGN-HANDOFF.md)을 먼저 확인한다.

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
| `a`·`a-soft`·`a-ink` | `person-a`·`person-a-soft`·`person-a-ink` | 수정 | 기존 사람 색 유지, 모양은 P1 확정 |
| `b`·`b-soft`·`b-ink` | `person-b`·… | 수정 | 위와 같음 |
| `joint`·`joint-soft`·`joint-ink` | `person-joint`·… | 수정 | 브랜드 계열 참조 |
| `g-fixed`·`g-living`·`g-allowance`·`g-saving`·`g-left` | `bucket-fixed`·`bucket-living`·`bucket-allowance`·`bucket-saving`·`bucket-left` | 수정 | iOS 시스템 색 계열로 맞출지 시안 |
| `kind-card`·`kind-cash`·`kind-transfer` | `method-card`·`method-cash`·`method-transfer` | 수정 | |
| `warm-100`·`warm-50` | `stage-warm-100`·`stage-warm-50` | 보류 | 로그인·로딩 무대. 화면 단계(PR 8)에서 iOS What's New식으로 바꿀지 정함 |
| `glow`·`lilac` | `stage-glow`·`stage-edge` | 보류 | 축하 화면 |
| `coin-glint` | `stage-glint` | 보류 | 동전 그림, 사람 표시 결정에 따름 |
| `sky-50` | `bg-highlight` | 수정 | 강조 카드 바탕 |
| `tab-active-bg` | — | 보류 | iOS 표준 탭 바에는 선택 바탕이 없음. 캡슐형을 남기면 유지 |
| `glass` | `material-regular` | 수정 | iOS 바 머티리얼(라이트 #F9F9F9 계열 + blur) |
| `scrim` | `scrim` | 수정 | iOS dim 검정 40% |
| `toast`·`toast-action` | `toast-bg`·`toast-action` | 수정 | 기존 메시지 배경을 진한 머티리얼로 참조(적용 이름은 `toast-bg`) |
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
| `nav-inset`·`nav-gap` | 10·8 | `tabbar-inset`·`tabbar-gap` | 보류 | 캡슐을 남기면 유지(캡슐을 남겨 새 이름으로 옮김) |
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
| `radius-control` | 16 | `radius-sm` / `radius-cta` | 통합 | 버튼 8, 큰 CTA 12 |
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

iOS Dynamic Type을 참고해 한글 행간을 조정한 PR 3 값이다. 각 사용처 연결은 PR 4~8에서 진행한다.

| 옛 스타일 | 옛 값 | 새 스타일 | 새 크기/줄 높이 |
|---|---|---|---|
| `large-title` | 32/36 | `large-title` | 34/42 |
| `moment-title` | 26/32 | `title-1` | 28/34 |
| `sheet-title` | 22/28 | `title-2` | 22/30 |
| `headline` | 20/28 | `title-3` | 20/25 |
| — | — | `headline` | 17/24 · 600 |
| `body` · `row-title` | 16/24 | `body` | 17/24 |
| — | — | `callout` | 16/21 |
| `subhead` · `small` | 14.5/20 | `subhead` | 15/22 |
| `meta` | 12.5/16 | `footnote` | 13/19 |
| `tab-label` | 12/16 | `caption-1` | 12/17 |
| `caption` | 11/14 | `caption-2` | 11/13 |
| `figure` · `amount-input` | 36/40 | `figure-xl` | 40/48 |
| `figure-compact` | 28/32 | `figure-l` | 32/40 |
| — | — | `figure-m` | 24/32 |
| — | — | `figure-s` | 20/26 |
| — | — | `figure-caption` | 13/18 |
| `row-amount` | 16/24 | `figure-row` | 17/24, 숫자 고정폭 |
| `celebrate` | 120/120 | `celebrate` | 120/120 |

## 7. 기존 컴포넌트

| 기존 | 판정 | 새 자리 |
|---|---|---|
| Button(`.btn`)·Chip·ListRow·TopBar·TabBar·Segmented·TextTabs | 수정(tsx로) | 같은 이름의 ds 컴포넌트 |
| Toggle·CheckButton·SkeletonRows·EmptyState | 수정 | Switch·Checkbox·Skeleton·EmptyState |
| Meter·GoalBar·StepTrack | 통합 (GoalBar는 플랜 개편에서 삭제) | Progress(linear·segmented) |
| CenterPop·ZoomPop | 통합 | Popover |
| HoldMenu | 통합 | Menu(iOS Context Menu) |
| Sheet·Celebrate·Wallet 상세 | 통합 | 공통 Layer 위에서 동작 |
| Toasts·Receipt | 통합 | Toast(+영수증 본문) |
| StatTiles·hero 금액 | 통합 | Stat |
| HighlightCard | 통합 | Card `variant="highlight"` |
| SpendCurve·DailyBars | 수정 | Chart 프레임 안으로 |
| SplitBar | 삭제 | 플랜 개편에서 [PlanFlow](components/PlanFlow/README.md)로 바꿈 |
| Calendar·TimeWheel | 수정 | 날짜·시간 고르기(iOS 피커) |
| MonthHeader·Shell | 분해 | Page Header 패턴 + TopBar·TabBar·NavRail |
| BudgetCard·MonthReport·Nudges·Bell | 재구성 | Summary Widget·Detail Panel·List 패턴 |
| ItemSheet·AddPass·EventSheet·SpendingSheet | 재구성 | Form Section 패턴 |
| TaskRow | 수정 | ListRow + Checkbox |
| PersonGlyph | 교체 — **PR 4 완료** | `components/ds/PersonMark.tsx` P1(개인 실루엣·공동 겹친 두 원). `PersonGlyph`·`Who` 삭제. 옛 `.who`·`.chip-owner` CSS는 PR 9 |
| 기관 로고(`logoOf`, `public/inst/`, `components/pass.tsx` `InstMark`) | 수정 — **PR 4 완료** | `components/ds/InstitutionLogo.tsx`로 `InstMark`·`InstLogo`·`chip-logo`를 통합. 옛 `.who-dot`·`.chip-logo` CSS는 PR 9 |
| CategoryIcon·Money·Arrange·Morph·PageTransition | 유지 | 크기·색·시간만 새 토큰 |
| Wallet·Suggest·Login·Loading·Celebrate | 유지 | 새 토큰으로 다시 칠함(특별 화면) |
| Cover | 수정 | 미리보기 표지 — 새 시스템으로 다시 그림 |
| `Chips`(ui.tsx) | 제거 | 쓰는 곳 0 |
| 분류 색(`lib/categories.ts` 16개)·`StatTiles.tsx` hex 4개 | 토큰화 | `palette-cat-*` |

## 8. 요청 목록 컴포넌트

| 범주 | 컴포넌트 | 판정 | 핵심 |
|---|---|---|---|
| Primitive | Button | 수정 — **PR 4 완료** | filled·tinted·gray·plain(iOS 4종) + danger, sm·md·lg, block, loading(`aria-disabled`, 중복 제출 방지). `.btn` 클래스 그대로 출력. 링크형 `.btn` 4곳은 `<Link>`로 둠 |
| | Icon | 신규 — **PR 4 완료(일부)** | `components/ds/Icon.tsx`(16·20·24, 굵기 2). 버튼 안에서만 씀. 화면의 lucide 직접 사용 수백 곳과 "고르면 채운 형태"는 PR 9 |
| | Text | 신규 — **PR 4 완료(클래스만)** | `design_preview.py`가 `tokens.css`에 `.t-<스타일>`을 생성. React 부품은 없음. 화면별 글자 전환은 PR 5~8 |
| | Label | 신규 — **PR 5 적용** | Label의 htmlFor와 입력칸 id 연결 |
| | Badge | 통합 — **PR 4 완료** | `count`(+`variant="alert"` 벨 개수, `max`)·`dot`. 상태 알약 `.pill`은 [Tag](components/Tag/README.md)(PR 7) |
| | Avatar | 신규 설계 — **PR 4 완료** | PersonMark + InstitutionLogo(프로필 사진은 별도 PR) |
| | Divider | 신규 — **PR 4 완료(칩 줄 분리선)** | 헤어라인·inset·vertical. 목록 구분선은 ListRow(#205)가 내는 `.row`의 CSS(`.rows > .row + .row::before`)와 접는 줄 `.ruled`로 유지한다. 줄과 줄 사이의 관계로 긋는 선이라 Divider 요소를 끼워 넣지 않는다(PR 9-1 판단) |
| | Spinner | 보류 | 버튼 loading 안에서만 |
| | Skeleton | 수정 — **PR 4 완료** | row·text·block. 쓰는 곳은 HistorySheet 하나뿐 |
| Form | Input | PR 5 적용 | Label·도움말·오류·지우기(44px) |
| | AmountInput | PR 5 적용 | 원 단위·부호·빈 값·0·불러오는 중, 저장 때 한도 검사 |
| | Textarea | PR 5 적용 | 일정 메모 |
| | Select | 일부 보류 | SourcePicker·PayeePicker 유지. 단순 선택은 네이티브 select로 두어 중첩 시트 추가를 피함 |
| | Checkbox | PR 5 적용 | 완료 체크 원·aria-checked |
| | Radio | PR 5 적용 | RadioGroup + Segmented·Chip 외형 |
| | Switch | PR 5 적용 | 51×31 |
| | Slider | 보류 | 설정 분담률은 네이티브 range를 유지한다. 기본 높이 16px와 방향키·포인터 조작 확인 |
| | Date Picker | PR 5 적용 | DateField와 CalendarCard·TimeWheel 키보드 조작 |
| | Search Field | PR 5 적용 | 높이 36·지우기 44 |
| Navigation | Navbar | 수정 | Large Title 접힘, 머티리얼 |
| | Sidebar | 수정 | 데스크톱 NavRail |
| | Tabs | 역할 분리 유지 | TabBar / Segmented / TextTabs |
| | Breadcrumb | 제거 | 화면 깊이 2단계 이하 |
| | Pagination | 보류 | keyset "더 보기" |
| | Menu·Dropdown | 통합 | Menu |
| Feedback | Alert | PR 6 적용 | [InlineAlert](components/InlineAlert/README.md)로 지출 저장 실패와 검토 안내 구분 |
| | Toast | PR 6 적용 | [Toast](components/Toast/README.md)에 영수증·대기·복구·실패 표시 |
| | Tooltip | 보류 | 포인터에만 필요한 설명이 없다. 터치에서도 읽도록 안내 글 유지 |
| | Popover | 기존 유지 | 달력 요약의 CenterPop·ZoomPop에 Layer 적용. 위치와 전환이 달라 하나로 합치지 않음 |
| | Modal·Dialog | PR 6 적용 | [Layer](components/Layer/README.md)와 Sheet로 닫기·초점 처리. 별도 확인 Dialog·Action Sheet는 기존 시트·HoldMenu 밖의 용도가 없어 보류 |
| | Progress | PR 6 적용 | [Progress](components/Progress/README.md)로 연속 막대 통합. 칸별 단계는 StepTrack, 목표 도장은 GoalBar 유지 |
| | Empty State | PR 6 적용 | ds/EmptyState로 이관. 자료 없음과 불러오기 오류 구분 |
| Data | Table | 보류 | 폰 우선, List로 대체 |
| | Card | 수정 — **PR 8-1 적용** | [Card·CardHeader](components/Card/README.md): `.card` 48곳(`as`로 section·button·Link·Morph), 카드 안 머리 11곳. 옛 클래스를 그대로 내서 렌더된 DOM이 같다. 묶음 머리(`group-head`)는 카드 밖 구조라 옮기지 않았다 |
| | List | 수정 — **PR 7 CSS · PR 8-1 부품** | 목록(`.rows`·`.owner-parts`)이 15em보다 좁아지면(큰 글자) 금액을 제목 아래로 내리는 [ListRow](components/ListRow/README.md) 규칙(PR 7). 줄 50곳을 `ds/ListRow`로 옮겼다(PR 8-1, 분류 줄은 `variant="catrow"`). `.rows` 묶음은 클래스로 둔다 |
| | Accordion | 수정 — **PR 7 적용** | [Disclosure](components/Disclosure/README.md): 접는 줄 7곳(체크 4·플랜 묶음·분담표·항목 시트). 상태 글은 줄바꿈, 미리 보기만 `clip` |
| | Statistic | 보류 | 쓰는 곳이 StatTiles 하나와 큰 금액(`BreakableAmount`)뿐이라 부품을 만들지 않았다. StatTiles는 360px에서 금액이 잘려 아이콘을 위로 올리고, 큰 글자에서 한 칸씩 놓는다 |
| | Tag | 통합 — **PR 7 적용** | [Tag](components/Tag/README.md)(상태, `span`) / Chip(선택, 버튼). 11곳 전환. 링크인 "예시 데이터"와 문장형 `.pace-pill`은 Tag가 아니다 |
| | Chart Container | 보류 | 그래프 셋(누적 SpendCurve·하루별 DailyBars·SplitBar)이 이미 제목·범례·읽기 요약을 각자 갖고 구조가 달라 틀만 씌우는 이득이 없다. PR 7은 DailyBars 막대 묶음에 이름과 평균을 붙였다. 누적 그래프 범례는 색으로만 선을 가르므로 PR 8에서 선 모양을 더한다 |
| Pattern | Data Table Toolbar·Command Menu | 보류 | 데스크톱 표가 없음 |

## PR 순서

1. `docs/ds-audit-research` — 이 문서들, 시안 페이지, 스크린샷 도구 → **#186 머지 · C와 P1 선택 완료**
2. `feat/ds-tokens-structure` — 새 구조·생성기(CSS·legacy·Android), 값 유지 **#187 머지**
3. `feat/ds-tokens-values` — 시안 C 값 전환 **#198 머지**
4. `feat/ds-primitives` — **완료**. Button·Icon·Text(`.t-*`)·Badge·PersonMark·InstitutionLogo·Divider·Skeleton(Label은 PR 5로 보류)
5. `feat/ds-forms` — [PR 5 결과](../DESIGN-HANDOFF.md)
6. `feat/ds-overlays` — [PR 6 결과](../DESIGN-HANDOFF.md)
7. `feat/ds-data` — [PR 7 결과](../DESIGN-HANDOFF.md)
8. `feat/ds-screens-cards` — 카드·목록 부품 전환(PR 8-1, 화면 변화 없음) **#205 머지**, `feat/ds-screens-visible` — 보이는 화면 변경(PR 8-2)
9. `feat/ds-cleanup` — 셋으로 나눔. 9-1 안 쓰는 옛 CSS와 사용처 0인 별칭 삭제, 9-2 별칭을 새 이름으로 옮기고 별칭 생성 제거, 9-3 Icon·IconButton·링크 버튼·`.t-*` 통합과 스크린샷 재촬영

## PR 9 단계별 범위

- **PR 9-1(cleanup) 결과:** 화면 코드가 내지 않는 옛 규칙을 지웠다 — `.who`·`.pass .who-dot`·`.pass .inst-initial`·`.pass .inst-owner`(옛 사람·기관 표시), `.chip-owner`·`.chip-logo`·`.chip-sep`, `.btn.saved`·`saved-pop`, `.nw`·`.span-12`·`.kpi-sub .sep/.clause`·`.todo-progress`·`.todo-top`·`.close-slot`·`.share-items`·`.share-item`·`.share-h`. 별칭은 92개 중 사용처가 0인 `joint-ink` 하나만 지웠다(`pass-*` 8개는 `var(--pass-${색})`로 조합해 쓴다).
- **PR 9-2(alias-rename) 결과:** 별칭 91개의 사용처 1,886곳을 새 이름으로 옮기고 `legacy` 82개와 `legacy_decls`를 지웠다. 앱 코드에는 옛 이름이 없다. 위 대응표는 옛 이름을 찾는 기록으로 남긴다. [인수인계](../DESIGN-HANDOFF.md) "PR 9-2 결과".
- **PR 9-2 계획(기록):** 남은 별칭 91개를 새 이름으로 옮기고 `legacy`와 별칭 생성(`legacy_decls`)을 지운다. 부품별 `preview.html`과 `scripts/design_preview.py`의 색인 CSS를 함께 옮긴다. `--check`는 색인을 만들기 전에 종료되므로 일반 실행으로 `index.html`을 생성해 색인과 부품을 모두 확인한다. 부품 문서의 백틱 토큰 이름도 바꾼다(이관표 대응표와 인수인계 기록은 그대로). `getPropertyValue("--…")` 문자열과 `var(--pass-${색})` 조합도 대상이다. 완료 조건은 픽셀·DOM 차이 0(두 테마).
- **PR 9-3(components) 결과:** lucide 직접 사용 120곳을 `Icon`으로, 유리·닫기 아이콘 버튼 9곳을 `IconButton variant`로, 링크 버튼 4곳을 `buttonClasses()`로 옮겼다. `.t-*`는 토큰과 정확히 같은 글자 규칙이 없어 옮기지 않았다(화면이 바뀜, 별도 결정). [인수인계](../DESIGN-HANDOFF.md) "PR 9-3 결과".
- **PR 9-3 계획(기록):** 화면의 lucide 직접 사용을 `Icon`으로, `glass-btn`·`back-btn`·`cal-close` 같은 아이콘 단독 버튼의 `IconButton` 통합(이름은 이미 모두 있음), `.btn`이 아닌 `<Link className="btn">` 4곳, `StatTiles` 등에 남은 글자 하드코딩의 `.t-*` 전환. DOM이 바뀌므로 요소 상자와 픽셀로 확인한다.

## PR 8-2 이후 남은 것

- **실기기 확인** — Android WebView와 iOS 키보드, 화면 읽기에서 겹 화면 초점과 저장 알림을 확인한다. 단순 선택은 네이티브 select를 유지한다.
- **PR 8-2(screens) 결과:** 좁은 달력의 요약 알약 자리, 알약·칸 금액의 큰 글자 넘침, 누적 그래프 범례 선 모양과 말풍선 위치, 지출 시트 위 홈 안내, 설정 두 사람 머리 간격을 고쳤다. `.fab-btn`은 확인만 했다(고칠 것 없음). [인수인계](../DESIGN-HANDOFF.md) "PR 8-2 결과".
- **홈 강조와 요약 카드(#208)** — 하단 메뉴와 레일은 선택 칸을 회색(`tab-active-bg`)으로 표시하고 본문색(`label-1`)과 아이콘 선 두께 2.4를 쓴다. 홈 예산과 가계부 누적 지출은 `radius-summary` 16px, 일반 카드는 `radius-card` 10px다.
- **PR 9 정리** — 9-1(#207)은 옛 CSS와 미사용 별칭 삭제, 9-2는 별칭 이관(별칭 없음), 9-3은 Icon·IconButton·링크 버튼 통합(글자 스타일은 보류)이다.
