# Tag

누르지 않는 짧은 상태 글을 담는 알약입니다. 확인 필요, D-3, 목표 달성 같은 글에 씁니다. 고르는 [Chip](../Chip/README.md)과 다른 부품입니다.

## 모양
- **부품:** `ds/Tag.tsx`가 옛 `.pill` 클래스를 그대로 출력합니다. 높이 22px, `radius-full`, 600 12.5px입니다.
- **색(`tone`):**
  - `neutral`(기본): 날짜, D-day
  - `warning`: 확인 필요, 미리, 오늘
  - `negative`: 지남
  - `positive`: 목표 달성, 같은 지출
- 바탕과 글자는 `*-soft`·`*-ink` 쌍(`positive-soft`·`positive-ink` 등, 중립은 `fill-2`·`label-2`)입니다. 뜻은 늘 글로 함께 씁니다.

## 상태 알약과 선택 칩
| | Tag | Chip |
|---|---|---|
| 역할 | 상태를 알린다 | 값을 고른다 |
| 요소 | `<span>`, 초점을 받지 않는다 | `<button>` 또는 라디오, 44px 조작 영역 |
| 높이 | 22px | 38px |
| 고른 상태 | 없음 | `aria-pressed`·`aria-checked`, 채움 |

## 전환하지 않은 것
- `Shell`의 "예시 데이터"는 설정으로 가는 링크라 `<Link className="pill warning">`로 둡니다. Tag는 누르지 않는 알약입니다.
- 예산 카드의 `.pace-pill`은 아이콘과 문장을 담은 30px 안내이고, 큰 글자에서 줄을 바꿉니다. 짧은 상태 글이 아니라서 Tag가 아닙니다.

## 하지 말 것
- Tag에 `onClick`을 달지 않습니다. 누르는 것이면 Chip이나 Button을 씁니다.
- 색만으로 상태를 전하지 않습니다.
