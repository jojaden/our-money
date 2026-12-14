# Divider

헤어라인 구분선입니다. **늘 장식**(`aria-hidden`)이라 `<hr>`의 "주제가 바뀜" 뜻을 주지 않고 `span`으로 만듭니다. 색은 `line`입니다.

## 모양
- **가로(기본):** 높이 1px, 폭은 칸 가득.
- **`inset`:** 앞 표시 뒤, 글자 시작점에서 시작합니다(`separator-inset` 52px = 40px 앞 표시 + 12px 간격).
- **`vertical`:** 한 줄 안의 세로 선, 폭 1px 높이 20px(칩 줄의 분리선).

## 쓰는 곳과 남은 것
- 칩 줄의 `chip-sep`을 Divider로 바꿨습니다(가계부 전체 목록). 옛 `chip-sep`은 `--border`(`line-strong`)를 썼지만 구분선은 `line`, `line-strong`은 차트 축·기준선의 색이라 Divider는 `line`을 씁니다(다크에서 조금 더 옅어짐, 받아들인 차이).
- 목록 줄 사이 구분선(`.rows > .row + .row::before`)과 `.ruled` 같은 CSS `border` 구분선은 그대로 둡니다(ListRow·Tag와 함께 PR 7).

## 하지 말 것
- 구분선 토큰(`line`)을 글자색에 쓰지 않습니다. 카드에 `border`를 쓰지 않습니다.
