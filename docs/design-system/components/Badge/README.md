# Badge

개수와 점입니다. 상태 알약(`.pill`)은 Badge가 아니라 [Tag](../Tag/README.md)입니다.

## 모양
- **개수(`count`):** 칩·제목 곁의 숫자 — `.count`, `label-2`, 고정폭 숫자. 고른 칩에서는 글자색을 따라갑니다. 글의 일부라 그대로 읽힙니다("확인 필요 3").
- **알림 개수(`variant="alert"`):** 벨 위의 `negative` 알약 — `.badge num`, 최소 18px, `on-negative` 11px/700. `max`를 넘으면 "9+"입니다. 벨 버튼의 이름("알림 N개 새로 있음")이 이미 개수를 말하므로 숫자는 `aria-hidden`입니다.
- **점(`dot`):** 5px 원. `label`이 있으면 `role="img" aria-label`로 뜻을 읽히고("플랜 있음"), 없으면 장식(`aria-hidden`)입니다. `<i>`에 `aria-label`만 두면 role이 없어 읽히지 않을 수 있어 `role="img"`를 붙입니다.

## 하지 말 것
- 색만으로 뜻을 전하지 않습니다(점은 곁 글이나 `label`이 말합니다).
