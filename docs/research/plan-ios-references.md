# 플랜 화면의 금액과 목록 표현

삽화나 복잡한 그래프 없이 합계와 세부 금액을 비교할 수 있도록 Apple 공식 자료에서 세 가지 원칙을 추렸다.

| Apple 공식 자료 | 핵심 원칙 | 플랜 적용 제안 |
| --- | --- | --- |
| [HIG · Layout](https://developer.apple.com/design/human-interface-guidelines/layout) | 중요한 정보를 위에 두고 관련 요소를 정렬한다. | 상단에 합계와 그 의미를 함께 표시한다. 아래 목록은 항목명을 왼쪽에, 금액을 오른쪽에 맞춘다. |
| [HIG · Lists and tables](https://developer.apple.com/design/human-interface-guidelines/lists-and-tables) | iOS에서는 제목과 여백으로 관련 행을 묶을 수 있다. | 같은 유형의 항목을 한 목록에 모으고 제목 옆에 소계를 두어 세부 항목과 바로 대조할 수 있게 한다. |
| [SwiftUI · monospacedDigit()](https://developer.apple.com/documentation/swiftui/view/monospaceddigit%28%29) | 숫자만 같은 폭으로 표시하면 표에서 자릿수를 맞추기 쉽다. | 웹의 금액 열에는 같은 글자 크기와 `font-variant-numeric: tabular-nums`를 적용한다. 사용 글꼴이 고정폭 숫자를 지원하는지 확인한다. |
