package com.jojaden.ourmoney.core.model

import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable

// 데이터 모델 — supabase/schema.sql 과 1:1 (웹 apps/web/src/lib/types.ts 와 같은 구조)
// Supabase 로 보낼 때 Json 은 explicitNulls = false 로 둔다: upsert 에 rev: null 을 보내면 서버가 충돌로 거절한다 (migrations/004).

@Serializable
enum class Person {
    @SerialName("a") A,
    @SerialName("b") B;

    val other: Person get() = if (this == A) B else A
    val owner: Owner get() = if (this == A) Owner.A else Owner.B
}

/** 비용귀속·소유: 두 사람 또는 공동 */
@Serializable
enum class Owner {
    @SerialName("a") A,
    @SerialName("b") B,
    @SerialName("joint") JOINT;

    val person: Person? get() = when (this) { A -> Person.A; B -> Person.B; JOINT -> null }
}

@Serializable
enum class Group(val label: String, val shortLabel: String) {
    @SerialName("fixed") FIXED("고정비", "고정비"),
    @SerialName("living") LIVING("공동 생활비", "생활비"),
    @SerialName("allowance") ALLOWANCE("용돈", "용돈"),
    @SerialName("saving") SAVING("저축·투자", "저축·투자"),
}

/** 돈이 실제로 나가는 방식 */
@Serializable
enum class Method(val label: String) {
    @SerialName("card_auto") CARD_AUTO("카드 자동결제"),
    @SerialName("account_auto") ACCOUNT_AUTO("자동이체"),
    @SerialName("manual") MANUAL("직접 이체"),
    @SerialName("cash") CASH("현금"),
}

/** 지출 한 건의 결제수단 */
@Serializable
enum class PayKind(val label: String) {
    @SerialName("card") CARD("카드"),
    @SerialName("cash") CASH("현금"),
    @SerialName("transfer") TRANSFER("계좌이체"),
}

@Serializable
enum class AccountKind {
    @SerialName("bank") BANK,
    @SerialName("card") CARD,
}

@Serializable
enum class SplitMode {
    @SerialName("fixed") FIXED,
    @SerialName("income") INCOME,
    /** 그달 월급에서 개인 고정비·저축을 뺀 남는 돈 비율 (migrations/022) */
    @SerialName("residual") RESIDUAL,
}

@Serializable
data class Settings(
    val id: Int = 1,
    @SerialName("name_a") val nameA: String = "",
    @SerialName("name_b") val nameB: String = "",
    @SerialName("salary_a") val salaryA: Long = 0,
    @SerialName("salary_b") val salaryB: Long = 0,
    @SerialName("salary_account_a") val salaryAccountA: String? = null,
    @SerialName("salary_account_b") val salaryAccountB: String? = null,
    @SerialName("split_mode") val splitMode: SplitMode = SplitMode.FIXED,
    /** A가 공동비용을 부담하는 비율 (0~100) */
    @SerialName("ratio_a") val ratioA: Int = 50,
    /** 가계부 한 달의 시작일 (1~28). 25면 11월 = 10/25 ~ 11/24 */
    @SerialName("cycle_start") val cycleStart: Int = 1,
    /** 예전 공통 월급날 (v0.1). 사람별 월급날이 없을 때(migrations/006 전)만 쓴다 — paydayOf() 로 읽는다 */
    val payday: Int = 25,
    /** 사람별 월급날 (1~31, 그달에 없는 날이면 말일) */
    @SerialName("payday_a") val paydayA: Int? = null,
    @SerialName("payday_b") val paydayB: Int? = null,
    /** 사람별 한 달 시작일 (1~28, migrations/017). 용돈·내 지출은 이 기준, 비우면 cycleStart — cycleOf() 로 읽는다 */
    @SerialName("cycle_start_a") val cycleStartA: Int? = null,
    @SerialName("cycle_start_b") val cycleStartB: Int? = null,
    /** 월급날이 쉬는 날(주말·공휴일)이면 앞 영업일에 들어오는가 (migrations/018, 비우면 그렇다. 끄면 정한 날짜 그대로) — holidayShiftOf() 로 읽는다 */
    @SerialName("payday_holiday_a") val paydayHolidayA: Boolean? = null,
    @SerialName("payday_holiday_b") val paydayHolidayB: Boolean? = null,
    /** 월급이 다음 달 플랜에 드는가 (migrations/023). 정하면 용돈도 월급날부터 다음 월급 전날까지, 비우면 예전대로 — paydayNextOf() 로 읽는다 */
    @SerialName("payday_next_a") val paydayNextA: Boolean? = null,
    @SerialName("payday_next_b") val paydayNextB: Boolean? = null,
    @SerialName("created_at") val createdAt: String? = null,
    /** 서버가 채우는 칸 (migrations/004). rev 는 읽은 그대로 돌려보낸다 — 다른 기기가 그사이 고쳤으면 저장 거절 */
    val rev: Int? = null,
    @SerialName("created_by") val createdBy: Person? = null,
    @SerialName("updated_at") val updatedAt: String? = null,
    @SerialName("updated_by") val updatedBy: Person? = null,
)

@Serializable
data class Account(
    val id: String,
    val name: String,
    val kind: AccountKind,
    val owner: Owner,
    val institution: String = "",
    /** 카드: 결제 대금이 빠져나가는 계좌 */
    @SerialName("billing_account_id") val billingAccountId: String? = null,
    /** 카드: 결제일 */
    @SerialName("pay_day") val payDay: Int? = null,
    /** 카드: 이용기간 시작일 (1~31, migrations/023, 그 날이 없는 달은 말일). 18 이면 18일 ~ 다음 달 17일 사용분을 그 뒤 첫 결제일에 낸다 */
    @SerialName("usage_start") val usageStart: Int? = null,
    val sort: Int = 0,
    val archived: Boolean = false,
    /** 카드 번호 끝 4자리 — 카드 알림 자동 기록에서 카드를 찾을 때 */
    val last4: String? = null,
    /** 통장 계좌번호 (선택, migrations/024) — 숫자·하이픈·빈칸 30자까지, 보여 주기만 한다 */
    @SerialName("account_no") val accountNo: String? = null,
    val note: String = "",
    /** 지갑 카드 그림 색 (migrations/008, 카드만). 비면 이번 달 쓴 버킷 색 */
    val color: String? = null,
    @SerialName("created_at") val createdAt: String? = null,
    /** 서버가 채우는 칸 (migrations/004). rev 는 읽은 그대로 돌려보낸다 — 다른 기기가 그사이 고쳤으면 저장 거절 */
    val rev: Int? = null,
    @SerialName("created_by") val createdBy: Person? = null,
    @SerialName("updated_at") val updatedAt: String? = null,
    @SerialName("updated_by") val updatedBy: Person? = null,
)

/** 매달 반복되는 플랜 항목 (템플릿) */
@Serializable
data class PlanItem(
    val id: String,
    val group: Group,
    val name: String,
    val amount: Long,
    val payer: Owner,
    @SerialName("account_id") val accountId: String? = null,
    val method: Method,
    @SerialName("card_id") val cardId: String? = null,
    @SerialName("due_day") val dueDay: Int? = null,
    val sort: Int = 0,
    val note: String = "",
    val active: Boolean = true,
    @SerialName("goal_amount") val goalAmount: Long? = null,
    @SerialName("goal_start") val goalStart: Long? = null,
    /** 이 달(YYYY-MM)부터 / 이 달까지만 — 대출·할부처럼 끝이 있는 항목 */
    @SerialName("start_month") val startMonth: String? = null,
    @SerialName("end_month") val endMonth: String? = null,
    /** 공동 항목을 나눠 낼 때 두 사람 몫(payer A·B) 두 줄을 묶는 값 (migrations/016) */
    @SerialName("pair_id") val pairId: String? = null,
    /** 누구 월급에서 내는가 (migrations/025). 비우면 payer — 공동이면 비율로. 정하면 그 사람이 다 낸다 — fundOf() */
    @SerialName("funded_by") val fundedBy: Person? = null,
    /** 상대의 개인 항목을 대신 낼 때 돌려받는 때 (migrations/030): 0 같은 달, 1 다음 달. 비우면 그냥 내준다 */
    @SerialName("repay_in") val repayIn: Int? = null,
    /** 비율로 나누는 공동 항목에서 B 몫이 나가는 곳 (migrations/027). methodB 가 비면 위 method·cardId·accountId 하나로 두 몫 — sourceFor() */
    @SerialName("method_b") val methodB: Method? = null,
    @SerialName("card_id_b") val cardIdB: String? = null,
    @SerialName("account_id_b") val accountIdB: String? = null,
    /** 받는 곳 (migrations/020): 지갑의 내 통장 또는 글. 화면에만 쓰고 이체 계산에는 쓰지 않는다 */
    @SerialName("to_account_id") val toAccountId: String? = null,
    @SerialName("to_name") val toName: String = "",
    @SerialName("created_at") val createdAt: String? = null,
    /** 서버가 채우는 칸 (migrations/004). rev 는 읽은 그대로 돌려보낸다 — 다른 기기가 그사이 고쳤으면 저장 거절 */
    val rev: Int? = null,
    @SerialName("created_by") val createdBy: Person? = null,
    @SerialName("updated_at") val updatedAt: String? = null,
    @SerialName("updated_by") val updatedBy: Person? = null,
)

@Serializable
data class Month(
    /** YYYY-MM */
    val id: String,
    @SerialName("income_a") val incomeA: Long = 0,
    @SerialName("income_b") val incomeB: Long = 0,
    @SerialName("extra_income") val extraIncome: Long = 0,
    @SerialName("extra_note") val extraNote: String = "",
    val note: String = "",
    /** 그달을 마감한 시각 */
    @SerialName("closed_at") val closedAt: String? = null,
    @SerialName("created_at") val createdAt: String? = null,
    /** 서버가 채우는 칸 (migrations/004). rev 는 읽은 그대로 돌려보낸다 — 다른 기기가 그사이 고쳤으면 저장 거절 */
    val rev: Int? = null,
    @SerialName("created_by") val createdBy: Person? = null,
    @SerialName("updated_at") val updatedAt: String? = null,
    @SerialName("updated_by") val updatedBy: Person? = null,
)

/** 그달에 고정된 플랜 항목 */
@Serializable
data class MonthItem(
    /** `${month}:${plan_item_id}` */
    val id: String,
    val month: String,
    @SerialName("plan_item_id") val planItemId: String? = null,
    val group: Group,
    val name: String,
    val amount: Long,
    val payer: Owner,
    @SerialName("account_id") val accountId: String? = null,
    val method: Method,
    @SerialName("card_id") val cardId: String? = null,
    @SerialName("due_day") val dueDay: Int? = null,
    val sort: Int = 0,
    val note: String = "",
    val paid: Boolean = false,
    @SerialName("paid_at") val paidAt: String? = null,
    @SerialName("paid_by") val paidBy: Person? = null,
    /** 그달만 쉬는 반복 항목 (migrations/030). 계산에서 빼고 다음 달에는 다시 들어간다 */
    val skipped: Boolean = false,
    /** 실제로 나간 금액 (플랜 금액과 다를 때) */
    @SerialName("paid_amount") val paidAmount: Long? = null,
    /** 공동 항목을 나눠 낼 때 두 사람 몫(payer A·B) 두 줄을 묶는 값 (migrations/016) */
    @SerialName("pair_id") val pairId: String? = null,
    /** 누구 월급에서 내는가 (migrations/025). 비우면 payer — 공동이면 비율로. 정하면 그 사람이 다 낸다 — fundOf() */
    @SerialName("funded_by") val fundedBy: Person? = null,
    /** 상대의 개인 항목을 대신 낼 때 돌려받는 때 (migrations/030): 0 같은 달, 1 다음 달. 비우면 그냥 내준다 */
    @SerialName("repay_in") val repayIn: Int? = null,
    /** 비율로 나누는 공동 항목에서 B 몫이 나가는 곳 (migrations/027). methodB 가 비면 위 method·cardId·accountId 하나로 두 몫 — sourceFor() */
    @SerialName("method_b") val methodB: Method? = null,
    @SerialName("card_id_b") val cardIdB: String? = null,
    @SerialName("account_id_b") val accountIdB: String? = null,
    /** 받는 곳 (migrations/020): 지갑의 내 통장 또는 글. 화면에만 쓰고 이체 계산에는 쓰지 않는다 */
    @SerialName("to_account_id") val toAccountId: String? = null,
    @SerialName("to_name") val toName: String = "",
    @SerialName("created_at") val createdAt: String? = null,
    /** 서버가 채우는 칸 (migrations/004). rev 는 읽은 그대로 돌려보낸다 — 다른 기기가 그사이 고쳤으면 저장 거절 */
    val rev: Int? = null,
    @SerialName("created_by") val createdBy: Person? = null,
    @SerialName("updated_at") val updatedAt: String? = null,
    @SerialName("updated_by") val updatedBy: Person? = null,
)

@Serializable
enum class CheckKind {
    @SerialName("transfer") TRANSFER,
    @SerialName("card") CARD,
    @SerialName("settle") SETTLE,
    @SerialName("event") EVENT,
    @SerialName("move") MOVE,
}

@Serializable
data class Check(
    /** transfer: `t:${month}:${from}>${to}`  card: `c:${month}:${cardId}`  settle: `s:${month}`  event: `e:${month}:${eventId}@${start}`  move: `m:${month}:${r|w|e}:${id}` (갚기·꺼내기·미리 옮기기) */
    val id: String,
    val month: String,
    val kind: CheckKind,
    val amount: Long = 0,
    @SerialName("done_at") val doneAt: String = "",
    @SerialName("done_by") val doneBy: Person,
)

@Serializable
data class Category(
    val id: String,
    val name: String,
    /** 월 예산 (0이면 미설정) */
    val budget: Long = 0,
    val sort: Int = 0,
    @SerialName("created_at") val createdAt: String? = null,
    /** 서버가 채우는 칸 (migrations/004). rev 는 읽은 그대로 돌려보낸다 — 다른 기기가 그사이 고쳤으면 저장 거절 */
    val rev: Int? = null,
    @SerialName("created_by") val createdBy: Person? = null,
    @SerialName("updated_at") val updatedAt: String? = null,
    @SerialName("updated_by") val updatedBy: Person? = null,
)

@Serializable
data class Spending(
    val id: String,
    /** YYYY-MM-DD */
    val date: String,
    val amount: Long,
    @SerialName("category_id") val categoryId: String? = null,
    @SerialName("pay_kind") val payKind: PayKind,
    /** 카드 또는 계좌 */
    @SerialName("account_id") val accountId: String? = null,
    /** 비용귀속 */
    val owner: Owner,
    /** 실제로 결제한 사람 */
    @SerialName("paid_by") val paidBy: Person,
    val memo: String = "",
    @SerialName("created_at") val createdAt: String? = null,
    /** 어떻게 기록됐나 */
    val source: SpendingSource = SpendingSource.MANUAL,
    val tags: List<String> = emptyList(),
    /** 할부 개월 (1 = 일시불) */
    @SerialName("installment_months") val installmentMonths: Int = 1,
    /** 카드 승인번호 — 같은 승인 건이 두 번 기록되지 않게 */
    @SerialName("approval_no") val approvalNo: String? = null,
    /** 확인이 필요한 칸 (migrations/010: card·category·owner·installment·merchant·duplicate·canceled). 사람이 고쳐 저장하면 비운다 */
    val review: List<String> = emptyList(),
    /** 서버가 채우는 칸 (migrations/004). rev 는 읽은 그대로 돌려보낸다 — 다른 기기가 그사이 고쳤으면 저장 거절 */
    val rev: Int? = null,
    @SerialName("created_by") val createdBy: Person? = null,
    @SerialName("updated_at") val updatedAt: String? = null,
    @SerialName("updated_by") val updatedBy: Person? = null,
    /** 생활비를 남겨 둔 공동 일정과 연결 (migrations/028) */
    @SerialName("event_id") val eventId: String? = null,
)

@Serializable
enum class SpendingSource {
    @SerialName("manual") MANUAL,
    @SerialName("preset") PRESET,
    @SerialName("notification") NOTIFICATION,
    @SerialName("import") IMPORT,
}

@Serializable
data class Member(val email: String, val person: Person)

/** 로그인한 계정 (supabase/migrations/003_users.sql). 이름은 그 계정 본인만 바꾼다. */
@Serializable
data class User(
    /** auth.users.id */
    val id: String,
    val email: String,
    val person: Person,
    val name: String = "",
)

@Serializable
enum class Repeat {
    @SerialName("none") NONE,
    @SerialName("monthly") MONTHLY,
    @SerialName("yearly") YEARLY,
}

/** 일정. 계산(생활비 예약)에 쓰는 칸만 둔다 — 일정 화면과 저장은 웹에 있으므로 이 모델로 저장하면 나머지 칸을 잃는다 */
@Serializable
data class CalEvent(
    val id: String,
    @SerialName("start_date") val startDate: String,
    val owner: Owner,
    val repeat: Repeat = Repeat.NONE,
    val todo: Boolean = false,
    val dday: Boolean = false,
    /** 공동 생활비에서 이 일정에 남겨 둘 금액 (migrations/028) */
    @SerialName("living_reserve") val livingReserve: Long? = null,
)

@Serializable
enum class InflowKind {
    @SerialName("extra") EXTRA,
    @SerialName("withdraw") WITHDRAW,
}

/** 월급 말고 그달에 들어온 돈 (migrations/030) */
@Serializable
data class MonthInflow(
    val id: String,
    val month: String,
    val person: Person,
    /** EXTRA: 더 들어온 돈(상여금 등) / WITHDRAW: 저축·비상금에서 꺼낸 돈 */
    val kind: InflowKind,
    val amount: Long,
    val name: String = "",
    /** WITHDRAW: 꺼낼 통장 */
    @SerialName("account_id") val accountId: String? = null,
    /** WITHDRAW: 모은 돈이 줄어드는 저축 목표 */
    @SerialName("plan_item_id") val planItemId: String? = null,
    @SerialName("created_at") val createdAt: String? = null,
    /** 서버가 채우는 칸 (migrations/004). rev 는 읽은 그대로 돌려보낸다 — 다른 기기가 그사이 고쳤으면 저장 거절 */
    val rev: Int? = null,
    @SerialName("created_by") val createdBy: Person? = null,
    @SerialName("updated_at") val updatedAt: String? = null,
    @SerialName("updated_by") val updatedBy: Person? = null,
)

/** 결혼 준비로 나눠 내는 한 번 (migrations/031) */
@Serializable
data class WeddingPayment(
    val id: String,
    @SerialName("item_id") val itemId: String,
    /** 계약금·중도금·잔금. 비면 항목 이름으로 보인다 */
    val name: String = "",
    /** 낼 금액. null 은 나머지 전부 */
    val amount: Long? = null,
    @SerialName("due_on") val dueOn: String? = null,
    @SerialName("pay_kind") val payKind: PayKind? = null,
    @SerialName("account_id") val accountId: String? = null,
    @SerialName("installment_months") val installmentMonths: Int = 1,
    @SerialName("paid_on") val paidOn: String? = null,
    @SerialName("paid_amount") val paidAmount: Long? = null,
    /** 낸 사람. 기록만 하고 정산에 쓰지 않는다 */
    @SerialName("paid_by") val paidBy: Owner? = null,
    /** 가계부에서 옮긴 지출. 이어진 지출은 생활비·예산·정산에서 빠진다 */
    @SerialName("spending_id") val spendingId: String? = null,
    val sort: Int = 0,
    @SerialName("created_at") val createdAt: String? = null,
    /** 서버가 채우는 칸 (migrations/004). rev 는 읽은 그대로 돌려보낸다 — 다른 기기가 그사이 고쳤으면 저장 거절 */
    val rev: Int? = null,
    @SerialName("created_by") val createdBy: Person? = null,
    @SerialName("updated_at") val updatedAt: String? = null,
    @SerialName("updated_by") val updatedBy: Person? = null,
)

/** 앱이 한 번에 들고 있는 전체 데이터 */
data class AppData(
    val settings: Settings = Settings(),
    val accounts: List<Account> = emptyList(),
    val planItems: List<PlanItem> = emptyList(),
    val months: List<Month> = emptyList(),
    val monthItems: List<MonthItem> = emptyList(),
    val checks: List<Check> = emptyList(),
    val categories: List<Category> = emptyList(),
    val spendings: List<Spending> = emptyList(),
    val users: List<User> = emptyList(),
    val events: List<CalEvent> = emptyList(),
    val monthInflows: List<MonthInflow> = emptyList(),
    val weddingPayments: List<WeddingPayment> = emptyList(),
)

val GROUP_ORDER = listOf(Group.FIXED, Group.LIVING, Group.ALLOWANCE, Group.SAVING)
