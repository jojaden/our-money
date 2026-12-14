# 디자인 시스템 점검 (2026-12-11, 재설계 전)

> PR 1 이전 기준선이다. PR 2에서 생성 구조, PR 3에서 시안 C 값과 대비 검사를 적용했다. 과거 개수와 누락 목록을 현재 결함으로 간주하지 말고 [인수인계](../DESIGN-HANDOFF.md)와 최신 코드를 확인한다.

재설계(iOS 16 키트 인용) 전에 지금 디자인 시스템이 어떻게 생겼고 어디가 무너져 있는지 적는다. 숫자는 `grep`으로 센 값이라 "약"이 붙는다. 옛 요소를 어디로 옮기는지는 [migration-map.md](migration-map.md), 참고 자료 분석은 [research.md](research.md).

## 한 줄 결론

색 토큰은 정리돼 있지만 **글자 크기 단계가 CSS로 나가지 않아** 글자 크기가 약 280곳에 하드코딩돼 있다. 간격 토큰은 단계가 아니라 부품 치수다. 상태·z-index·breakpoint 토큰이 없다. 토큰 값은 Android 위젯·매니페스트·JS fallback에 손으로 복사돼 있어서, 값을 바꾸면 이 자리들이 소리 없이 어긋난다.

## 1. 구조

| 자리 | 하는 일 |
|---|---|
| `docs/design-system/tokens.json` | 값의 원천. 색 75, 간격 20, 모서리 8, 그림자 5, 곡선 6, 시간 11, 글자 스타일 16 + 서체 2 |
| `scripts/design_preview.py` | `tokens.json` → `apps/web/src/app/tokens.css`(커밋) + `index.html`(미리보기, 커밋 안 함). CI가 `--check`로 바이트 비교 |
| `docs/design-system/README.md` | 규칙(말투·알리는 법·색·글꼴·모양·레이아웃·움직임) |
| `docs/design-system/components/<이름>/` | README 31개 + preview.html 31개(폴더 32개) |
| `apps/web/src/app/*.css` | `globals`·`controls`·`cards`·`shell`·`wallet`·`moments` 6개를 `layout.tsx`에서 전역으로 읽음. CSS Modules·Tailwind 없음 |
| `apps/web/src/components/ui.tsx` | 공용 부품: Money, useRolling, CategoryIcon, Mark, EmptyState, SkeletonRows, PersonGlyph, Who, CheckButton, Toggle, radioKeys/radioTab, Seg, TextTabs, Chips, useLayer, useBackToClose, afterSheet, Sheet, Toasts, AmountInput, MAX_* |
| `apps/web/src/lib/theme.ts` + `layout.tsx:32` | `<html data-theme="light|dark|system">`. 첫 그림 전에 인라인 스크립트가 고름. CSS 안 `[data-theme]` 분기는 0개(규칙대로) |

## 2. 토큰

| 묶음 | 지금 | 문제 |
|---|---|---|
| 색 | 75개, 평평한 kebab-case. `X`/`X-soft`/`X-ink` 짝. 다크 값 약 52개 | raw와 semantic 층이 없다. 같은 값을 가리키는 별칭이 여럿(`accent`=`joint`=`g-living`=`kind-card`=`primary`). 안 쓰는 토큰 5개: `card-edge`, `dur-count`, `joint-ink`, `step-done`, `step-todo` |
| 글자 | 스타일 16개가 `tokens.json`에만 있다 | **`tokens.css`로 나가지 않는다**(`design_preview.py:22` FAMILIES에 type 없음). 그래서 CSS가 크기를 직접 적는다 |
| 간격 | 20개 | 단계가 아니라 부품 치수(`fab-wide-w`, `wheel-row`, `pass-peek`) |
| 모서리 | 8개 | `radius-inner`와 `radius-control`이 둘 다 16px. 9px·22px·`50%`가 따로 쓰임 |
| 그림자 | 5개 | README는 "네 가지뿐"이라고 적음 |
| 없는 것 | — | z-index, opacity, breakpoint, border-width, 아이콘 크기, 줄 높이 단계, 상태(hover·pressed·disabled) |

## 3. 컴포넌트

**문서는 있는데 tsx 없이 CSS 클래스만 있는 것:** Button(`.btn` + sm/secondary/block/ghost/danger/tonal, `controls.css:264-297`), Chip(`.chip`), ListRow(`.row`/`.rows`), TopBar·TabBar(`Shell.tsx` 안 함수), Loading·Login(`Stage.tsx`).

**많이 쓰는데 문서가 없는 것:** Morph(import 25), Shell(11), Meter(7), Sheet(17개 파일에서 19번), Toasts·Receipt, Bell, CenterPop, ZoomPop, TaskRow, MonthHeader, Toggle, CheckButton.

**ui.tsx 부품 쓰임(파일 / 횟수):** Money 14/40 · Sheet 17/19 · Seg 9/20 · CategoryIcon 9/12 · EmptyState 7/10 · PersonGlyph 6/12 · Toggle 5/9 · AmountInput 4/10 · **Chips 0/0(죽은 코드)**.

**겹(overlay) 뼈대가 6벌:** Sheet(vaul), CenterPop, ZoomPop, HoldMenu, Celebrate, Wallet 상세. 초점 가두기·되돌리기는 `useLayer` 하나로 모았지만 모양·움직임·z-index는 제각각이다.

**Cover:** 앱 부품이 아니라 미리보기 페이지의 표지 그림이다(README 없음).

## 4. 하드코딩

| 종류 | 수량과 대표 위치 |
|---|---|
| 글자 크기 | `font:`/`font-size` 하드코딩 약 280곳, 서로 다른 px 크기 27가지(9.5–120) |
| px | 약 1,940개. padding·gap은 12·8·4·6·2·10px 순으로 많음 |
| tsx·ts의 hex | 약 23개. `lib/categories.ts:16-36` 분류 색 16개, `StatTiles.tsx:26-29` 4개, `layout.tsx:32,40` |
| CSS의 hex | 사실상 0(마스크용 `#000` 7개) |
| 인라인 `style={{` | 145개. settings 29, Bell 21, SpendingSheet 8 순. 대부분 여백이나 CSS 변수 넣기 |
| 그림자 | 토큰 밖 inset 링 약 20가지 |
| 시간 | 토큰 밖 ms 값(160·120·220·90ms 등) |
| z-index | 1–70 사이 약 16가지(시트 40/41, 메뉴 60, 축하 70) |

## 5. 문서와 코드가 다른 곳

| 항목 | 문서 | 코드 |
|---|---|---|
| 답 숫자 | 토큰 `figure` 36px | `.hero-amt` 34px(`cards.css:124`), README도 34px |
| 작은 답 숫자 | `figure-compact` 28/32 | `controls.css:726` 28/34 |
| 숫자 뒤 "원" | 0.62em · 600 | `.hero-amt small` 22px · 700 |
| 카드 제목 | 토큰 headline 20px, README 19px | payday·sum의 h3 17px/600 |
| 시트 제목 | `sheet-title` 22px | page 시트 26px(`controls.css:474`) |
| 포커스 링 색 | README "모양과 깊이"는 `accent` | 코드·README "색"은 `accent-ink`(`globals.css:39`) |
| 아이콘 버튼 | — | `.iconbtn` 40, `.glass-btn`·`.page-back` 44, `.nudge-x` 28 |
| 빈 상태 | `EmptyState` | `.empty`·`.empty-state`·`.cal-empty`·`.pass-empty` 4벌 |
| disabled | — | `.btn` 0.45, `.toggle`·`.chip` 0.4, `.check`는 점선 |
| loading | — | 버튼 loading·`aria-busy` 없음 |
| 숫자 올라가기 | `dur-count` 900ms | `useRolling` 기본 720ms(`ui.tsx:29`), 토큰 안 씀 |
| 입력 포커스 | `:focus-visible` 규칙 | `.input:focus`(`controls.css:326`)는 `:focus-visible` 아님 |

## 6. 접근성

- 전역 `:focus-visible`(`globals.css:39`) + 부품별 보완 약 15곳.
- aria-hidden 198, aria-label 96, labelledby 48, expanded·checked 각 17. role은 radio 17, radiogroup 14, alert 12.
- `inert` 24곳, `.sr-only` 있음.
- 움직임 줄이기: CSS `prefers-reduced-motion` 29곳 + JS 10개 파일. `prefers-reduced-transparency` 2곳.
- 컴포넌트 README 24개에 접근성·키보드 절이 없다.

## 7. 손으로 복사된 토큰 값 (값을 바꾸면 소리 없이 어긋남)

| 자리 | 복사된 것 |
|---|---|
| `androidApp/.../widget/CalendarLayout.kt:59-80` | text·faint·muted·accent-ink·negative·saturday·positive 라이트/다크, a·b·primary·g-fixed·on-primary |
| `androidApp/src/main/res/values{,-night}/colors.xml`, 위젯 drawable 7개 | 위젯 바탕(surface)·나눔선(rule) |
| `MainActivity.kt:327-328` | 시스템 막대·웹뷰 바탕 |
| `apps/web/src/app/layout.tsx:32,40` | `#17171c`, `#f3f3f1` |
| `apps/web/public/manifest.webmanifest` | `theme_color #f3f3f1`, `background_color #18213a`(토큰에 없는 값) |
| JS fallback | `Morph.tsx:28-30`, `Meter.tsx:58`, `monthMotion.ts:63-68`, `Wallet.tsx:217,241`, `Shell.tsx:372,494`, `Stage.tsx:37` — 토큰을 읽되 없으면 기본값으로 돌아서, 이름을 바꿔도 오류가 나지 않음 |
| `components/*/preview.html` | 미리보기마다 자체 CSS 약 1,790줄, hex 46개 |
| `ui.tsx:119` PersonGlyph | SVG path에 `--a/--b/--accent/--control` 고정 |

Compose `ui` 모듈(`App.kt`, `NoticeScreen.kt`)은 토큰과 무관한 iOS풍 색을 쓴다. 웹과 공유하는 테마는 없다.

## 8. 그 밖에 깨지기 쉬운 곳

- CI `test.yml:65`의 `--check`는 바이트 비교라, 생성기와 `tokens.json` 구조를 같이 바꿔야 한다.
- `ui.test.mjs:38`이 `ui.tsx` 소스를 직접 읽는다. 부품을 다른 파일로 옮기면 테스트도 고쳐야 한다.
- README의 "실제 은행·카드사 로고 금지"는 지금 코드와 다르다. 앱은 이미 `lib/institutions.ts`의 `logoOf`로 `public/inst/*.png` 공식 로고를 쓴다. 사용자는 실제 로고를 쓰기로 했다(2026-12-11).
- 스크린샷: `docs/screenshots/` 35장을 다시 만들 도구가 없었다. `apps/web/scripts/shots.mjs`는 리눅스 경로의 외부 라이브러리를 불러서 맥에서 돌지 않았다 → `apps/web/scripts/shots.py`(Python Playwright, 시계 고정)로 바꿨다.

## 9. 개편 범위

| 묶음 | 파일 수(약) |
|---|---|
| CSS | 7 |
| tsx·ts | 67 + lib 몇 개 |
| 문서 | README 1 + 31, preview.html 31 |
| Android | 약 12(위젯·values·MainActivity) |
| 합계 | 약 110 |

순서와 PR 단위는 [migration-map.md](migration-map.md) 끝의 "PR 순서"를 따른다.
