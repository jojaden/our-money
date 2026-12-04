# WorkManager 2.7.1(Glance 가 끌어옴)과 Room 2.2.5 의 규칙은 클래스 이름만 지키고 생성자는 지키지 않는다.
# R8 풀 모드가 리플렉션으로 만드는 클래스의 기본 생성자를 지우면 앱이 시작 때 죽거나 위젯이 로딩에서 멈춘다.
# - WorkDatabase_Impl: 지워지면 Room 이 DB 를 못 만들어 앱 시작 때 바로 죽는다.
# - InputMerger: 지워지면 작업이 시작도 못 해서 Glance 위젯이 로딩 표시에서 멈춘다.
-keep class androidx.work.impl.WorkDatabase_Impl {
    <init>();
}
-keep class * extends androidx.work.InputMerger {
    <init>();
}
