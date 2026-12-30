package com.jojaden.ourmoney.core.calc

import com.jojaden.ourmoney.core.model.Account
import com.jojaden.ourmoney.core.model.AccountKind
import com.jojaden.ourmoney.core.model.AppData
import com.jojaden.ourmoney.core.model.CalEvent
import com.jojaden.ourmoney.core.model.Check
import com.jojaden.ourmoney.core.model.CheckKind
import com.jojaden.ourmoney.core.model.GROUP_ORDER
import com.jojaden.ourmoney.core.model.Group
import com.jojaden.ourmoney.core.model.InflowKind
import com.jojaden.ourmoney.core.model.Method
import com.jojaden.ourmoney.core.model.Month
import com.jojaden.ourmoney.core.model.MonthInflow
import com.jojaden.ourmoney.core.model.MonthItem
import com.jojaden.ourmoney.core.model.Owner
import com.jojaden.ourmoney.core.model.PayKind
import com.jojaden.ourmoney.core.model.Person
import com.jojaden.ourmoney.core.model.PlanItem
import com.jojaden.ourmoney.core.model.Repeat
import com.jojaden.ourmoney.core.model.Settings
import com.jojaden.ourmoney.core.model.SplitMode
import com.jojaden.ourmoney.core.model.Spending
import kotlinx.datetime.DatePeriod
import kotlinx.datetime.plus

// 플랜과 기록에서 이체 목록, 카드값, 정산, 예산 사용을 계산한다.
// 화면에 보이는 모든 합계는 여기서 행(row)을 더해서 만든다. (웹 apps/web/src/lib/calc.ts 와 같은 규칙)

/* ---------- 사람과 비율 ---------- */

/**
 * 화면에 쓰는 두 사람 이름을 로그인한 계정(users)의 이름으로 맞춘다.
 * 아직 로그인하지 않았거나 이름이 비어 있는 사람은 settings 의 이름을 그대로 쓴다. (웹 withUserNames 와 같음)
 */
fun AppData.withUserNames(): AppData {
    fun nameFor(p: Person) = users.firstOrNull { it.person == p }?.name?.trim().orEmpty()
    val a = nameFor(Person.A).ifEmpty { settings.nameA }
    val b = nameFor(Person.B).ifEmpty { settings.nameB }
    if (a == settings.nameA && b == settings.nameB) return this
    return copy(settings = settings.copy(nameA = a, nameB = b))
}

fun Settings.nameOf(o: Owner): String = when (o) {
    Owner.A -> nameA.ifBlank { "A" }
    Owner.B -> nameB.ifBlank { "B" }
    Owner.JOINT -> "공동"
}

fun Settings.nameOf(p: Person): String = nameOf(p.owner)

/** 실제로 낼 사람: 정했으면 그 사람(fundedBy), 아니면 payer — 공동이면 비율로. 나눠 낸 줄은 줄마다 정해진 사람 (웹 fundOf 와 같음) */
fun MonthItem.fundOf(): Owner = if (pairId != null) payer else fundedBy?.owner ?: payer

/** 갚기로 하고 대신 내는 항목 — fundedBy 를 지우면 repayIn 은 뜻이 없다 (웹 repayIn 과 같음) */
private fun MonthItem.repayWhen(): Int? =
    if (fundedBy != null && pairId == null && payer != Owner.JOINT && fundedBy.owner != payer) repayIn else null

/** 갚기로 한 항목은 비율을 정할 때 주인이 낸 것으로 본다 — 내준 사람 몫으로 보면 공동비 몫이 움직여 갚아도 원래대로 맞지 않는다 */
private fun MonthItem.ownerForRatio(): Owner = if (repayWhen() == null) fundOf() else payer

/** 이번 달만 옮겨 두는 돈(더 들어온 돈·남는 돈 둘 곳)의 항목인가 (웹 stashId 와 같은 모양) */
private fun MonthItem.isStash(): Boolean = planItemId == null && ":stash-" in id

/**
 * 이 사람이 내는 개인 고정비·저축 — '남는 돈 비율'에서 월급에서 먼저 빼는 몫 (웹 personalOf 와 같음).
 * 누구 것이 개인이고(공동·나눠 낸 항목은 빼고) 이 사람이 내는 것: 상대의 개인 항목을 대신 내면 내 몫이다.
 * 이번 달만 옮겨 두는 돈은 뺀다 — 상여금이나 남는 돈을 어디에 두는지로 공동비 비율이 움직이면 안 된다.
 */
fun personalOf(items: List<MonthItem>, p: Person): Long =
    items.filter { it.payer != Owner.JOINT && it.pairId == null && !it.isStash() && it.ownerForRatio() == p.owner && (it.group == Group.FIXED || it.group == Group.SAVING) }.sumOf { it.amount }

/** 이 사람이 맡아 다 내는 공동 항목 (어느 종류든) — 남는 돈 비율에서 이것도 먼저 뺀다 (웹 assignedJointOf 와 같음) */
fun assignedJointOf(items: List<MonthItem>, p: Person): Long =
    items.filter { it.payer == Owner.JOINT && it.pairId == null && it.fundedBy == p }.sumOf { it.amount }

/**
 * A 가 공동비용을 부담하는 비율 (0~1). (웹 ratioA 와 같음)
 * - FIXED: 정한 비율 / INCOME: 그달 월급 비율
 * - RESIDUAL: 그달 월급에서 개인 몫(personalOf)을 뺀 남는 돈의 비율. 남는 돈이 0 아래면 0 으로 보고, 둘 다 0 이면 월급 비율로
 */
fun ratioA(s: Settings, m: Month?, items: List<MonthItem>): Double {
    if (s.splitMode == SplitMode.RESIDUAL && m != null) {
        val a = maxOf(0L, m.incomeA - personalOf(items, Person.A) - assignedJointOf(items, Person.A))
        val b = maxOf(0L, m.incomeB - personalOf(items, Person.B) - assignedJointOf(items, Person.B))
        if (a + b > 0) return a.toDouble() / (a + b)
    }
    if ((s.splitMode == SplitMode.INCOME || s.splitMode == SplitMode.RESIDUAL) && m != null) {
        val total = m.incomeA + m.incomeB
        if (total > 0) return m.incomeA.toDouble() / total
    }
    return s.ratioA.coerceIn(0, 100) / 100.0
}

/** 공동 금액을 두 사람 몫으로 나눈다. A 몫을 원 단위로 반올림하고 나머지는 B 몫 — 금액은 천·만 원 단위로 끊지 않는다(웹 split 과 같다) */
fun split(amount: Long, rA: Double): Pair<Long, Long> {
    val a = (amount * rA).roundHalfUp()
    return a to (amount - a)
}

/** 이 사람이 월급날 내는 금액 (이체 기준) */
fun shareOf(item: MonthItem, person: Person, rA: Double): Long = partOf(item, item.fundOf(), person, rA)

/** 이 사람이 그달에 실제로 부담하는 금액 (남는 돈 기준): 같은 달에 갚기로 했으면 처음부터 주인 몫이다 */
fun burdenOf(item: MonthItem, person: Person, rA: Double): Long =
    partOf(item, if (item.repayWhen() == 0) item.payer else item.fundOf(), person, rA)

private fun partOf(item: MonthItem, funder: Owner, person: Person, rA: Double): Long = when (funder) {
    person.owner -> item.amount
    Owner.JOINT -> split(item.amount, rA).let { if (person == Person.A) it.first else it.second }
    else -> 0
}

fun Settings.salaryAccount(p: Person): String? = if (p == Person.A) salaryAccountA else salaryAccountB

/** 이 사람의 월급날 (1~31). 사람별 월급날이 없으면(migrations/006 전) 예전 공통 월급날 */
fun Settings.paydayOf(p: Person): Int = (if (p == Person.A) paydayA else paydayB) ?: payday

/** 이 가계부 달 안에서 이 사람의 월급날 (YYYY-MM-DD). 주말이면 월급이 실제로 들어오는 앞 평일 */
/** 이 사람의 한 달 시작일 (1~28). 따로 정하지 않았으면 공동 기준 */
fun Settings.cycleOf(p: Person): Int = (if (p == Person.A) cycleStartA else cycleStartB) ?: cycleStart

/** 이 사람의 용돈·내 지출을 세는 한 달: 월급 달을 정했으면 월급 기간, 아니면 사람별(없으면 공동) 시작일. 웹 personCycle 과 같다 */
fun Settings.personCycle(p: Person): Cycle = if (paydayNextOf(p) == null) dayCycle(cycleOf(p)) else salaryCycle(p)

/** 이 사람이 공동 기준과 다른 한 달을 쓰는가 */
private fun Settings.ownCycle(p: Person): Boolean = paydayNextOf(p) != null || cycleOf(p) != cycleStart

/**
 * 공동 달 month 에 맞는 이 사람의 달(키): 오늘이 든 공동 달과 오늘이 든 개인 달의 차이만큼 옮긴다.
 * 지금 달을 보면 늘 오늘이 든 개인 기간이다. 웹 personalMonth 와 같다.
 */
fun Settings.personalMonth(month: String, p: Person, today: String = todayString()): String {
    if (!ownCycle(p)) return month
    val cur = currentMonth(cycleStart, today)
    val live = personCycle(p).monthOf(today)
    // 월급 달을 정했으면(023) 달 이름이 곧 월급의 플랜 달 — 지금 달만 오늘이 든 월급 기간
    if (paydayNextOf(p) != null) return if (month == cur) live else month
    return addMonths(month, monthsBetween(cur, live))
}

/** 이 사람의 그날이 드는 개인 기간에 맞는 공동 달 — personalMonth 의 반대. 웹 sharedMonthOf 와 같다 */
fun Settings.sharedMonthOf(date: String, p: Person, today: String = todayString()): String {
    if (!ownCycle(p)) return monthOf(date, cycleStart)
    val cur = currentMonth(cycleStart, today)
    val live = personCycle(p).monthOf(today)
    val key = personCycle(p).monthOf(date)
    if (paydayNextOf(p) != null) return if (key == live) cur else key
    return addMonths(key, -monthsBetween(cur, live))
}

/** 이 사람의 월급이 쉬는 날(주말·공휴일)이면 앞 영업일에 들어오는가 (018 전·비워 두면 그렇다고 본다). 끄면 정한 날짜 그대로 */
fun Settings.holidayShiftOf(p: Person): Boolean = (if (p == Person.A) paydayHolidayA else paydayHolidayB) ?: true

/** 이 사람의 월급이 다음 달 플랜에 드는가 (migrations/023). null 이면 정하지 않음 — 예전대로 공동 기간 안의 월급날 */
fun Settings.paydayNextOf(p: Person): Boolean? = if (p == Person.A) paydayNextA else paydayNextB

/** 플랜 달 month 에 드는 이 사람의 월급날 (당기기 전). 다음 달 플랜이면 전 달력 달의 월급날. 웹 paydayNominal 과 같다 */
fun Settings.paydayNominal(month: String, p: Person): String = when (val next = paydayNextOf(p)) {
    null -> dateInMonth(month, paydayOf(p), cycleStart)
    else -> onDay(if (next) addMonths(month, -1) else month, paydayOf(p))
}

/** 플랜 달 month 에 드는 이 사람의 월급날. holidayShiftOf 면 주말·공휴일일 때 실제로 들어오는 앞 영업일, 아니면 정한 날짜 그대로. 웹 paydayDate 와 같다 */
fun Settings.paydayDate(month: String, p: Person): String = paydayNominal(month, p).let { if (holidayShiftOf(p)) businessDayOnOrBefore(it, true) else it }

/** 이 사람의 월급 기간: 그 플랜 달 월급날부터 다음 달 월급날 전날까지. 웹 salaryCycle 과 같다 */
fun Settings.salaryCycle(p: Person): Cycle {
    val s = this
    return object : Cycle {
        override fun period(key: String): Period {
            val start = s.paydayDate(key, p)
            val end = s.paydayDate(addMonths(key, 1), p)
            return Period(start, end, shiftDays(end, -1))
        }

        override fun monthOf(date: String): String {
            var key = addMonths(date.substring(0, 7), if (s.paydayNextOf(p) == true) 1 else 0)
            while (date < period(key).start) key = addMonths(key, -1)
            while (date >= period(key).end) key = addMonths(key, 1)
            return key
        }
    }
}

/** 돈이 나가는 곳: 방식 · 카드 · 통장 */
data class PaySource(val method: Method, val cardId: String?, val accountId: String?)

/**
 * 이 사람 몫이 나가는 곳. 비율로 나누는 공동 항목에서 B 몫만 따로 정했으면(methodB, migrations/027) B 몫은 그곳,
 * 그 밖에는 항목의 곳 하나가 두 사람 몫 모두의 나가는 곳이다 (웹 sourceFor 와 같다)
 */
fun MonthItem.sourceFor(p: Person): PaySource =
    // 비율로 나누는 공동 항목에만 있는 칸이다 (DB CHECK 와 같다) — 누가 낼지·직접 나누기로 바뀐 뒤 남은 값은 쓰지 않는다
    if (p == Person.B && methodB != null && payer == Owner.JOINT && pairId == null && fundedBy == null) PaySource(methodB, cardIdB, accountIdB) else PaySource(method, cardId, accountId)

/** 이 항목의 돈이 결제일에 있어야 하는 계좌 */
fun destinationOf(item: MonthItem, accounts: Map<String, Account>): String? = destinationOf(PaySource(item.method, item.cardId, item.accountId), accounts)

fun destinationOf(src: PaySource, accounts: Map<String, Account>): String? {
    if (src.method == Method.CARD_AUTO && src.cardId != null) {
        return accounts[src.cardId]?.billingAccountId ?: src.accountId
    }
    return src.accountId
}

/* ---------- 월 데이터 ---------- */

fun AppData.itemsOf(month: String): List<MonthItem> =
    monthItems.filter { !it.skipped && it.month == month }.sortedWith(compareBy({ GROUP_ORDER.indexOf(it.group) }, { it.sort }))

fun AppData.monthRow(month: String): Month? = months.find { it.id == month }

fun incomeOf(m: Month?): Long = if (m == null) 0 else m.incomeA + m.incomeB + m.extraIncome

fun groupTotals(items: List<MonthItem>): Map<Group, Long> =
    GROUP_ORDER.associateWith { g -> items.filter { it.group == g }.sumOf { it.amount } }

data class Lane(
    val person: Person,
    val income: Long,
    val byGroup: Map<Group, Long>,
    /** 공동 부담 몫 (그룹 무관) */
    val jointShare: Long,
    val allocated: Long,
    /** 월급 말고 들어온 돈 (더 들어온 돈·저축에서 꺼낸 돈) */
    val inflow: Long,
    /** 지난달에 대신 내준 돈을 돌려받는 금액 */
    val receive: Long,
    /** 지난달에 상대가 내준 돈을 갚는 금액 */
    val repay: Long,
    val left: Long,
)

/** 월급·플랜 항목 밖에서 오가는 돈 — flowsOf() */
data class Flow(val inflow: Long = 0, val receive: Long = 0, val repay: Long = 0)

/** 사람별로 월급이 어디에 쓰이는지 */
fun lanes(s: Settings, m: Month?, items: List<MonthItem>, flows: Map<Person, Flow> = emptyMap()): List<Lane> {
    val rA = ratioA(s, m, items)
    return Person.entries.map { p ->
        val byGroup = GROUP_ORDER.associateWith { g -> items.filter { it.group == g }.sumOf { burdenOf(it, p, rA) } }
        // 나눠 낸 공동 항목의 내 몫도 공동 부담이다
        val jointShare = items.filter { it.payer == Owner.JOINT || it.pairId != null }.sumOf { burdenOf(it, p, rA) }
        val allocated = byGroup.values.sum()
        val income = if (m == null) 0 else if (p == Person.A) m.incomeA else m.incomeB
        val f = flows[p] ?: Flow()
        Lane(p, income, byGroup, jointShare, allocated, f.inflow, f.receive, f.repay, income + f.inflow + f.receive - f.repay - allocated)
    }
}

/** 상대가 대신 내준 돈을 이 달에 갚는 것 — 같은 달에 갚기로 한 이달 항목 + 다음 달에 갚기로 한 지난달 항목 */
data class Repay(val item: MonthItem, val from: Person, val to: Person, val amount: Long)

fun AppData.repaysOf(month: String): List<Repay> {
    fun of(m: String, whenIn: Int) = itemsOf(m).filter { it.repayWhen() == whenIn }.map { Repay(it, it.payer.person!!, it.fundedBy!!, it.amount) }
    // 가운데 달을 만들지 않고 건너뛰었으면 그다음에 만든 달에서 갚는다
    val before = monthRow(month)?.let { latestMonthBefore(month) } ?: addMonths(month, -1)
    return (of(before, 1) + of(month, 0)).filter { it.amount > 0 }
}

fun AppData.inflowsOf(month: String): List<MonthInflow> = monthInflows.filter { it.month == month }

fun AppData.flowsOf(month: String): Map<Person, Flow> {
    // 같은 달에 갚는 돈은 burdenOf 가 이미 주인 몫으로 셌다
    val repays = repaysOf(month).filter { it.item.month != month }
    val inflows = inflowsOf(month)
    return Person.entries.associateWith { p ->
        Flow(
            inflow = inflows.filter { it.person == p }.sumOf { it.amount },
            receive = repays.filter { it.to == p }.sumOf { it.amount },
            repay = repays.filter { it.from == p }.sumOf { it.amount },
        )
    }
}

/* ---------- 이체 ---------- */

data class TransferPart(val item: MonthItem, val amount: Long)

data class Transfer(
    val id: String,
    /** 월급통장을 정하지 않았으면 null (체크에 '계좌 미지정'으로) */
    val from: String?,
    /** 나가는 곳을 정하지 않았으면 null */
    val to: String?,
    val person: Person,
    val amount: Long,
    val parts: List<TransferPart>,
    /** 이 이체로 채워야 하는 가장 이른 결제일 (없으면 null) */
    val dueDay: Int?,
    /** 남의 개인 항목을 대신 내는 몫의 앞 단계: 도착이 그 항목 주인의 월급통장이다 (주인이 거기서 항목의 나가는 곳으로 옮기는 건 주인의 이체) */
    val viaSalaryOf: Person? = null,
)

enum class IssueReason { NO_DESTINATION, NO_SALARY_ACCOUNT }

data class TransferIssue(val item: MonthItem, val reason: IssueReason)

data class TransferPlan(val transfers: List<Transfer>, val issues: List<TransferIssue>)

/**
 * 월급 통장에서 각 항목의 돈이 있어야 하는 계좌로 옮길 금액을 모은다.
 * 같은 (출발, 도착) 쌍은 한 줄로 합친다.
 */
fun transfersOf(s: Settings, m: Month?, items: List<MonthItem>, accounts: List<Account>): TransferPlan {
    val rA = ratioA(s, m, items)
    val acc = accounts.associateBy { it.id }
    val map = linkedMapOf<String, Transfer>()
    val issues = mutableListOf<TransferIssue>()
    val shared = s.salaryAccountA != null && s.salaryAccountA == s.salaryAccountB

    // p 가 자기 월급통장(from)에서 to 로 amount 를 옮긴다. 같은 (출발, 도착) 쌍은 한 줄로 합친다
    fun move(p: Person, from: String?, to: String?, item: MonthItem, amount: Long, via: Person? = null) {
        if (from == null) issues += TransferIssue(item, IssueReason.NO_SALARY_ACCOUNT)
        if (from != null && from == to) return
        // 두 사람이 같은 월급통장을 쓰거나 월급통장을 몰라도 섞이지 않게 사람별로 나눈다
        val id = if (shared || from == null) "${from ?: "none"}>${to ?: "none"}:${p.name.lowercase()}" else "$from>${to ?: "none"}"
        val t = map[id] ?: Transfer(id, from, to, p, 0, emptyList(), null, via)
        val due = item.dueDay
        map[id] = t.copy(
            amount = t.amount + amount,
            parts = t.parts + TransferPart(item, amount),
            dueDay = if (due != null && (t.dueDay == null || due < t.dueDay)) due else t.dueDay,
        )
    }

    // 나가는 곳이나 월급통장을 정하지 않은 항목도 빼지 않고 그쪽을 null('계좌 미지정')로 둔 이체에 넣는다 (웹 transfersOf 와 같다)
    for (item in items) {
        var noDest = false
        for (p in Person.entries) {
            val amount = shareOf(item, p, rA)
            if (amount <= 0) continue
            val to = destinationOf(item.sourceFor(p), acc)
            if (to == null && !noDest) {
                noDest = true
                issues += TransferIssue(item, IssueReason.NO_DESTINATION)
            }
            val ownerPerson = item.payer.person
            if (ownerPerson != null && item.pairId == null && ownerPerson != p) {
                // 남의 개인 항목을 대신 내면: 내 월급통장 → 주인 월급통장 (내 이체), 주인이 거기서 항목의 나가는 곳으로 (주인 이체)
                val home = s.salaryAccount(ownerPerson)
                move(p, s.salaryAccount(p), home, item, amount, ownerPerson)
                move(ownerPerson, home, to, item, amount)
            } else {
                move(p, s.salaryAccount(p), to, item, amount)
            }
        }
    }
    val transfers = map.values.sortedWith(compareBy<Transfer>({ if (it.person == Person.A) 0 else 1 }).thenByDescending { it.amount })
    return TransferPlan(transfers, issues)
}

/** 체크 하나로 끝내는 이체 — 급한 몫을 떼어 냈으면 같은 이체가 두 줄이 된다. early: 월급날보다 먼저 나가서 미리 옮겨야 한다 */
data class TransferStep(val id: String, val kind: CheckKind, val transfer: Transfer, val early: Boolean)

/**
 * 그달 이체를 체크할 단위로 (웹 transferSteps 와 같음). 월급날보다 먼저 나가는 항목이 섞여 있으면 그 몫만 '미리 옮기기'로 떼어 낸다.
 * 지난 달과 이미 한 번에 체크한 이체는 나누지 않는다 — 끝낸 기록이 바뀌지 않게.
 */
fun AppData.transferSteps(month: String, today: String = todayString()): List<TransferStep> {
    val open = month >= currentMonth(settings.cycleStart, today)
    return transfersOf(settings, monthRow(month), itemsOf(month), accounts).transfers.flatMap { t ->
        val payday = settings.paydayDate(month, t.person)
        fun isEarly(day: Int?) = day != null && dateInMonth(month, day, settings.cycleStart) < payday
        fun pick(early: Boolean): Transfer {
            val parts = t.parts.filter { isEarly(it.item.dueDay) == early }
            return t.copy(parts = parts, amount = parts.sumOf { it.amount }, dueDay = parts.mapNotNull { it.item.dueDay }.minOrNull())
        }
        val id = checkId(CheckKind.TRANSFER, month, t.id)
        val whole = listOf(TransferStep(id, CheckKind.TRANSFER, t, isEarly(t.dueDay)))
        val first = pick(true)
        val rest = pick(false)
        val earlyId = checkId(CheckKind.MOVE, month, "e:${t.id}")
        if (first.parts.isEmpty()) return@flatMap whole
        // 미리 옮긴 뒤 나머지 항목이 빠졌으면 그 체크를 이어 쓴다 — 같은 돈을 다시 보내라고 하지 않게
        if (rest.parts.isEmpty()) return@flatMap if (checks.find(earlyId) != null) listOf(TransferStep(earlyId, CheckKind.MOVE, first, true)) else whole
        val done = checks.find(id)
        val parted = checks.find(earlyId) != null || (open && (done == null || done.amount == rest.amount))
        if (parted) listOf(TransferStep(earlyId, CheckKind.MOVE, first, true), TransferStep(id, CheckKind.TRANSFER, rest, false)) else whole
    }
}

enum class MoveKind { REPAY, WITHDRAW }

/** 이체 말고 두 사람·통장 사이에 오가는 돈: 대신 내준 돈 갚기, 저축에서 꺼내기. person 이 자기 월급날에 옮긴다 */
data class Move(val id: String, val kind: MoveKind, val person: Person, val from: String?, val to: String?, val amount: Long, val name: String)

fun AppData.movesOf(month: String): List<Move> =
    // 두 사람이 같은 월급통장을 쓰면 옮길 것이 없다
    (repaysOf(month).map {
        Move(checkId(CheckKind.MOVE, month, "r:${it.item.id}"), MoveKind.REPAY, it.from, settings.salaryAccount(it.from), settings.salaryAccount(it.to), it.amount, it.item.name)
    } + inflowsOf(month).filter { it.kind == InflowKind.WITHDRAW }.map {
        Move(checkId(CheckKind.MOVE, month, "w:${it.id}"), MoveKind.WITHDRAW, it.person, it.accountId, settings.salaryAccount(it.person), it.amount, it.name)
    }).filter { it.from == null || it.from != it.to }

fun checkId(kind: CheckKind, month: String, key: String = ""): String = when (kind) {
    CheckKind.TRANSFER -> "t:$month:$key"
    CheckKind.CARD -> "c:$month:$key"
    CheckKind.SETTLE -> "s:$month"
    CheckKind.EVENT -> "e:$month:$key"
    CheckKind.MOVE -> "m:$month:$key"
}

fun List<Check>.find(id: String): Check? = firstOrNull { it.id == id }

/* ---------- 지출 ---------- */

/** 할부 개월 (카드만, 1 = 일시불) */
val Spending.installments: Int get() = if (payKind == PayKind.CARD) maxOf(1, installmentMonths) else 1

/** 할부 no 회차(1부터)의 금액 — 매달 똑같이 나누고 남는 원은 첫 달에 */
fun installmentShare(amount: Long, months: Int, no: Int): Long {
    val base = amount / months
    return if (no == 1) amount - base * (months - 1) else base
}

/**
 * 그 달 기간의 지출. 할부는 산 달부터 개월 수만큼 매달 나눈 금액이 그 달 지출이 된다
 * (예산·카드값·정산 모두 이 금액). 2회차부터는 산 날과 같은 날짜에 둔다. 웹 spendingsIn 과 같다.
 */
fun AppData.spendingsIn(month: String, c: Int = settings.cycleStart): List<Spending> = spendingsIn(month, dayCycle(c))

fun AppData.spendingsIn(month: String, cycle: Cycle): List<Spending> = householdSpendings.spreadIn(month, cycle)

/** 결혼 준비로 옮긴 지출(migrations/031)을 뺀 가계 지출. 웹 householdSpendings 와 같다 */
val AppData.householdSpendings: List<Spending>
    get() {
        val moved = weddingPayments.mapNotNull { it.spendingId }.toSet()
        return if (moved.isEmpty()) spendings else spendings.filter { it.id !in moved }
    }

/** 카드로 낸 결혼 결제를 지출 모양으로 — 할부와 이용기간을 지출과 똑같이 나눠 카드값에 넣는다. 웹 weddingCharges 와 같다 */
private val AppData.weddingCharges: List<Spending>
    get() = weddingPayments.mapNotNull { p ->
        val on = p.paidOn
        val amount = p.paidAmount
        if (p.payKind != PayKind.CARD || on == null || amount == null) return@mapNotNull null
        Spending(p.id, on, amount, null, PayKind.CARD, p.accountId, Owner.JOINT, Person.A, p.name, p.createdAt, installmentMonths = p.installmentMonths)
    }

private fun List<Spending>.spreadIn(month: String, cycle: Cycle): List<Spending> {
    val p = cycle.period(month)
    val out = mutableListOf<Spending>()
    for (x in this) {
        val n = x.installments
        if (n == 1) {
            if (x.date in p) out += x
            continue
        }
        val no = monthsBetween(cycle.monthOf(x.date), month) + 1
        if (no < 1 || no > n) continue
        val at = if (no == 1) x.date else parseDate(x.date).plus(DatePeriod(months = no - 1)).toString()
        out += x.copy(date = if (at in p) at else p.start, amount = installmentShare(x.amount, n, no))
    }
    return out.sortedWith(compareByDescending<Spending> { it.date }.thenByDescending { it.createdAt })
}

data class BudgetStatus(
    val budget: Long,
    val spent: Long,
    val left: Long,
    /** 단발 공동 일정에 남겨 둔 생활비 중 아직 쓰지 않은 금액 (공동 생활비만) */
    val reserved: Long,
    /** 남은 돈에서 예약을 뺀 금액 — 하루 금액은 이것으로 나눈다 */
    val available: Long,
    val byKind: Map<PayKind, Long>,
    /** 오늘까지 써도 되는 금액 (기간 경과 비율 × 예산) */
    val pace: Long?,
    val daysLeft: Int,
    val perDay: Long?,
    /** 쓴 돈을 센 기간 (start, last). 용돈은 그 사람의 한 달 기준 */
    val periodStart: String,
    val periodLast: String,
    /** 공동 기간과 다른 개인 기간인가 */
    val own: Boolean,
)

fun CalEvent.hasLivingReserve(): Boolean =
    owner == Owner.JOINT && repeat == Repeat.NONE && !todo && !dday && (livingReserve ?: 0) > 0

/**
 * 예산 대비 사용. owner 가 JOINT 면 공동 생활비, 사람이면 그 사람의 용돈.
 * 월급 달을 정한 사람(migrations/023)의 용돈은 그 월급 기간의 플랜 달 예산이다(그 달이 아직 없으면 보는 달). 웹 budgetStatus 와 같다.
 */
fun AppData.budgetStatus(month: String, owner: Owner, today: String = todayString()): BudgetStatus {
    // 예산은 그 공동 달의 플랜에서, 용돈의 쓴 돈은 그 사람의 한 달 기준 기간에서
    val person = Person.entries.firstOrNull { it.owner == owner }
    val cycle = if (person == null) dayCycle(settings.cycleStart) else settings.personCycle(person)
    val key = if (person == null) month else settings.personalMonth(month, person, today)
    // 다음 달 플랜에 드는 월급은 그 달이 열리기 전에 들어온다(12/24 월급 → 1월 플랜) — 아직 없으면 보는 달 예산으로
    val planMonth = if (person != null && settings.paydayNextOf(person) != null && monthRow(key) != null) key else month
    val items = itemsOf(planMonth).filter {
        if (owner == Owner.JOINT) it.group == Group.LIVING else it.group == Group.ALLOWANCE && it.payer == owner
    }
    val budget = items.sumOf { it.amount }
    val rows = spendingsIn(key, cycle).filter { it.owner == owner }
    val spent = rows.sumOf { it.amount }
    val byKind = PayKind.entries.associateWith { k -> rows.filter { it.payKind == k }.sumOf { it.amount } }
    val prog = periodProgress(key, cycle, today)
    val period = cycle.period(key)
    val left = budget - spent
    val reserves = mutableMapOf<String, Long>()
    if (owner == Owner.JOINT) {
        // 시작일이 속한 생활비 기간 한 곳에 예약을 잡고, 그 기간 예산에 이미 반영된 회차만 사용액에 넣는다.
        for (event in events) if (event.hasLivingReserve() && event.startDate in period) reserves[event.id] = event.livingReserve!!
        for (row in rows) {
            val id = row.eventId ?: continue
            val reserve = reserves[id] ?: continue
            reserves[id] = maxOf(0, reserve - row.amount)
        }
    }
    val reserved = reserves.values.sum()
    val available = left - reserved
    val current = prog.state == PeriodState.CURRENT
    return BudgetStatus(
        budget = budget,
        spent = spent,
        left = left,
        reserved = reserved,
        available = available,
        byKind = byKind,
        pace = if (current) (budget * prog.ratio).roundHalfUp() else null,
        daysLeft = prog.daysLeft,
        perDay = if (current && prog.daysLeft > 0 && available > 0) available / prog.daysLeft else null,
        periodStart = period.start,
        periodLast = period.last,
        own = person != null && settings.ownCycle(person),
    )
}

fun AppData.livingStatus(month: String, today: String = todayString()) = budgetStatus(month, Owner.JOINT, today)

fun AppData.allowanceStatus(month: String, person: Person, today: String = todayString()) = budgetStatus(month, person.owner, today)

data class CategoryUse(val id: String?, val name: String, val budget: Long, val spent: Long)

fun AppData.categoryUse(month: String): List<CategoryUse> {
    val rows = spendingsIn(month).filter { it.owner == Owner.JOINT }
    val out = categories.sortedBy { it.sort }.map { c ->
        CategoryUse(c.id, c.name, c.budget, rows.filter { it.categoryId == c.id }.sumOf { it.amount })
    }.toMutableList()
    val ids = categories.map { it.id }.toSet()
    val none = rows.filter { it.categoryId == null || it.categoryId !in ids }.sumOf { it.amount }
    if (none > 0) out += CategoryUse(null, "미분류", 0, none)
    return out
}

/* ---------- 카드값 ---------- */

data class CardBill(
    val card: Account,
    /** 이번 달에 결제되는 금액 (지난 기간 사용분). 결혼 준비로 카드에 낸 돈까지 든, 통장에서 실제로 나가는 합계 */
    val dueAmount: Long,
    val dueDate: String?,
    /** 이번 기간에 쌓이는 중인 금액 (다음 달 청구). 이용기간을 정한 카드는 다음 결제분 */
    val usingAmount: Long,
    val billing: Account?,
    /** 이번 결제분의 이용기간 (이용기간 시작일을 정한 카드만) */
    val usage: Period? = null,
    /** dueAmount 중 결혼 준비 */
    val dueWedding: Long = 0,
    /** usingAmount 중 결혼 준비 */
    val usingWedding: Long = 0,
)

private class CardUse(val total: Long, val wedding: Long)

/** 그달에 실제로 나간 금액: 납부 확인 때 다른 금액을 적었으면 그 금액, 아니면 플랜 금액 */
val MonthItem.actualAmount: Long get() = if (paid && paidAmount != null) paidAmount else amount

/** 그 카드로 key 기간에 쓴 금액 + 자동결제 고정비 + 결혼 준비로 낸 금액(wedding). 이용기간(cycle)이 있으면 고정비는 카드에 찍힌 날로 가른다. 웹 cardUsage 와 같다 */
private fun AppData.cardUsage(cardId: String, key: String, cycle: Cycle?): CardUse {
    val cs = settings.cycleStart
    val p = cycle?.period(key)
    val onCard = { rows: List<Spending> -> rows.filter { it.payKind == PayKind.CARD && it.accountId == cardId }.sumOf { it.amount } }
    val spent = onCard(spendingsIn(key, cycle ?: dayCycle(cs)))
    val ratios = mutableMapOf<String, Double>()
    val ratioOf = { month: String -> ratios.getOrPut(month) { ratioA(settings, monthRow(month), itemsOf(month)) } }
    val fixed = monthItems.filter { !it.skipped && (if (p != null) chargeDate(it, cs) in p else it.month == key) }.sumOf { cardShare(it, cardId, ratioOf) }
    val wedding = onCard(weddingCharges.spreadIn(key, cycle ?: dayCycle(cs)))
    return CardUse(spent + fixed + wedding, wedding)
}

/**
 * 이 항목 중 그 카드로 자동결제되는 금액 (실제로 낸 금액 기준). 항목의 곳 하나면 전체,
 * B 몫을 따로 정한 항목(migrations/027)이면 두 사람 몫을 비율로 나눠 그 카드로 정한 쪽만. 웹 cardShare 와 같다
 */
private fun cardShare(i: MonthItem, cardId: String, ratioOf: (String) -> Double): Long {
    val a = i.method == Method.CARD_AUTO && i.cardId == cardId
    val second = i.sourceFor(Person.B)
    if (second == PaySource(i.method, i.cardId, i.accountId)) return if (a) i.actualAmount else 0
    val b = second.method == Method.CARD_AUTO && second.cardId == cardId
    if (!a && !b) return 0
    val parts = split(i.actualAmount, ratioOf(i.month))
    return (if (a) parts.first else 0) + (if (b) parts.second else 0)
}

/** 카드 자동결제 항목이 카드에 찍히는 날: 그달의 결제일, 없으면 그달 기간 첫날 */
private fun chargeDate(i: MonthItem, cs: Int): String = i.dueDay?.let { dateInMonth(i.month, it, cs) } ?: periodOf(i.month, cs).start

/** 그 달에 결제되는 카드값. 이용기간을 정한 카드(migrations/023)는 결제일 전에 끝난 이용기간 사용분. 웹 cardBills 와 같다 */
fun AppData.cardBills(month: String): List<CardBill> {
    val acc = accounts.associateBy { it.id }
    val cs = settings.cycleStart
    return accounts.filter { it.kind == AccountKind.CARD && !it.archived }.sortedBy { it.sort }.map { card ->
        val dueDate = card.payDay?.let { dateInMonth(month, it, cs) }
        val cycle = if (card.usageStart != null && dueDate != null) dayCycle(card.usageStart) else null
        // 결제일이 든 이용기간은 아직 안 끝났으니 그 앞 기간이 이번 결제분
        val key = if (cycle != null && dueDate != null) addMonths(cycle.monthOf(dueDate), -1) else addMonths(month, -1)
        val due = cardUsage(card.id, key, cycle)
        val using = cardUsage(card.id, addMonths(key, 1), cycle)
        CardBill(
            card = card,
            dueAmount = due.total,
            dueDate = dueDate,
            usingAmount = using.total,
            billing = card.billingAccountId?.let { acc[it] },
            usage = cycle?.period(key),
            dueWedding = due.wedding,
            usingWedding = using.wedding,
        )
    }
}

/* ---------- 정산 ---------- */

data class Settlement(
    /** 돈을 보내야 하는 사람 */
    val from: Person,
    val to: Person,
    val amount: Long,
    /** 각자 공동비용을 개인 돈으로 먼저 낸 금액 */
    val advanced: Map<Person, Long>,
)

/** 공동 지출을 개인 카드·계좌·현금으로 먼저 낸 만큼 서로 정산한다. */
fun AppData.settlementOf(month: String): Settlement? {
    val acc = accounts.associateBy { it.id }
    val items = itemsOf(month)
    // 공동 생활비를 누가 얼마나 내는가의 비율로 나눈다 (공동 생활비가 없으면 공동비 비율) — 웹 settlementOf 와 같다
    val living = items.filter { it.group == Group.LIVING && (it.payer == Owner.JOINT || it.pairId != null) }
    val rA0 = ratioA(settings, monthRow(month), items)
    val livingTotal = living.sumOf { it.amount }
    // 생활비에 누가 낼지를 정하지 않았으면 예전과 똑같이 공동비 비율 (이미 체크한 정산 금액이 바뀌지 않게)
    val rA = if (livingTotal > 0 && living.any { it.fundedBy != null }) living.sumOf { shareOf(it, Person.A, rA0) }.toDouble() / livingTotal else rA0
    val advanced = mutableMapOf(Person.A to 0L, Person.B to 0L)
    for (x in spendingsIn(month)) {
        if (x.owner != Owner.JOINT) continue
        val account = x.accountId?.let { acc[it] }
        if (account != null && account.owner == Owner.JOINT) continue
        advanced[x.paidBy] = advanced.getValue(x.paidBy) + x.amount
    }
    // A가 먼저 낸 공동비용 중 B 몫, B가 먼저 낸 것 중 A 몫
    val bOwesA = split(advanced.getValue(Person.A), rA).second
    val aOwesB = split(advanced.getValue(Person.B), rA).first
    val net = bOwesA - aOwesB
    if (net == 0L) return if (advanced.values.sum() > 0) Settlement(Person.A, Person.B, 0, advanced) else null
    return if (net > 0) Settlement(Person.B, Person.A, net, advanced) else Settlement(Person.A, Person.B, -net, advanced)
}

/* ---------- 납부 확인·저축 목표 ---------- */

/** 따로 납부 확인이 필요한 항목. 생활비·용돈은 예산, 직접 이체하는 저축은 '옮길 돈' 체크가 곧 납입이다. */
fun needsPayCheck(i: MonthItem): Boolean = i.group == Group.FIXED || (i.group == Group.SAVING && i.method != Method.MANUAL)

/** 항목이 그달에 실제로 나갔는가 */
/**
 * 체크 화면 '저축·투자 납입'에 올라가는 항목. 고정비는 납부 확인 대신 월급날 '옮길 돈'으로 챙기니 여기서 뺀다
 * (달력의 납부 표시는 needsPayCheck 그대로. 웹 paysOnCheck 와 같다)
 */
fun paysOnCheck(i: MonthItem): Boolean = needsPayCheck(i) && i.group != Group.FIXED

fun AppData.itemDone(item: MonthItem): Boolean {
    if (needsPayCheck(item)) return item.paid
    if (item.group == Group.SAVING) {
        val related = transferSteps(item.month).filter { t -> t.transfer.parts.any { it.item.id == item.id } }
        if (related.isEmpty()) return item.paid
        return related.all { checks.find(it.id) != null }
    }
    return false
}

data class GoalProgress(val saved: Long, val target: Long)

fun AppData.goalProgress(item: PlanItem): GoalProgress? {
    val goal = item.goalAmount ?: return null
    if (goal <= 0) return null
    // 나눠 내는 공동 저축은 두 사람 몫을 합쳐 하나의 목표로 (목표·모은 돈은 두 줄에 같은 값)
    val ids = if (item.pairId != null) planItems.filter { it.pairId == item.pairId }.map { it.id }.toSet() else setOf(item.id)
    val paid = monthItems.filter { !it.skipped && it.planItemId in ids && itemDone(it) }.sumOf { it.actualAmount }
    val taken = monthInflows
        .filter { it.kind == InflowKind.WITHDRAW && it.planItemId in ids && checks.find(checkId(CheckKind.MOVE, it.month, "w:${it.id}")) != null }
        .sumOf { it.amount }
    return GoalProgress((item.goalStart ?: 0) + paid - taken, goal)
}

/* ---------- 새 달·불러오기 ---------- */

/** 플랜 항목이 그 달에 들어가는가: 켜져 있고, 시작·끝 달을 정했으면 그 안 (대출·몇 달만 내는 보험 등) */
fun PlanItem.inMonth(month: String): Boolean =
    active && (startMonth == null || startMonth <= month) && (endMonth == null || month <= endMonth)

/** 템플릿에서 그달의 항목을 만든다. id 가 결정적이라 두 폰이 동시에 만들어도 중복되지 않는다. */
fun snapshotItems(month: String, plan: List<PlanItem>): List<MonthItem> = plan.filter { it.inMonth(month) }.map { p ->
    MonthItem(
        id = "$month:${p.id}", month = month, planItemId = p.id, group = p.group, name = p.name, amount = p.amount,
        payer = p.payer, accountId = p.accountId, method = p.method, cardId = p.cardId, dueDay = p.dueDay,
        sort = p.sort, note = p.note, pairId = p.pairId, fundedBy = p.fundedBy, repayIn = p.repayIn, methodB = p.methodB, cardIdB = p.cardIdB, accountIdB = p.accountIdB, toAccountId = p.toAccountId, toName = p.toName,
    )
}

/** m 보다 앞선 달 중 플랜이 있는 가장 최근 달 */
fun AppData.latestMonthBefore(m: String): String? = months.map { it.id }.filter { it < m }.maxOrNull()

/**
 * from 달의 플랜을 to 달 항목으로 그대로 옮긴다 ('다른 달에서 가져오기' — 새 달을 시작할 때는 startItems).
 * 반복 항목은 그 달의 금액·계좌·방식 그대로, 반복을 끈 항목과 기간 밖 항목은 빼고, from 달을 만든 뒤에 새로 만든 반복 항목과
 * 기간이 시작된 항목은 더한다(from 달에 일부러 넣지 않은 반복 항목은 다시 끌어오지 않는다). 일회성은 oneOffs 일 때만. 웹과 같다.
 */
fun AppData.itemsFromMonth(from: String, to: String, oneOffs: Boolean = false): List<MonthItem> {
    val active = planItems.filter { it.inMonth(to) }.map { it.id }.toSet()
    val out = mutableListOf<MonthItem>()
    for (i in itemsOf(from)) {
        val reset = i.copy(paid = false, paidAt = null, paidBy = null, paidAmount = null, month = to)
        if (i.planItemId != null) {
            if (i.planItemId !in active) continue
            out += reset.copy(id = "$to:${i.planItemId}")
        } else if (oneOffs && !i.isStash()) {
            val key = if (':' in i.id) i.id.substringAfter(':') else i.id
            out += reset.copy(id = "$to:$key")
        }
    }
    val have = out.mapNotNull { it.planItemId }.toSet()
    val since = months.firstOrNull { it.id == from }?.createdAt.orEmpty()
    out += snapshotItems(to, planItems.filter { it.id !in have && (it.createdAt.orEmpty() > since || !it.inMonth(from)) })
    return out
}

/**
 * from 달 다음으로 to 달을 시작할 때의 항목 (웹 startItems 와 같음). from 달에 있던 반복 항목(그 달만 쉰 것 포함)을 원래 플랜 값으로 넣는다 —
 * 'from 달만' 바꾼 금액·낼 사람·쉬기는 따라오지 않는다. from 달에 일부러 넣지 않은 반복 항목은 다시 끌어오지 않는다.
 */
fun AppData.startItems(from: String, to: String, oneOffs: Boolean = false): List<MonthItem> {
    val rows = monthItems.filter { it.month == from }
    val had = rows.mapNotNull { it.planItemId }.toSet()
    // 그 달만 한 줄로 합친 나눠 내기는 원래 두 줄로 돌아온다
    val pairs = planItems.filter { it.id in had }.mapNotNull { it.pairId }.toSet()
    val since = months.firstOrNull { it.id == from }?.createdAt.orEmpty()
    val out = snapshotItems(to, planItems.filter { it.id in had || it.pairId in pairs || it.createdAt.orEmpty() > since || !it.inMonth(from) })
    if (!oneOffs) return out
    // 그 달만 나눈 반복 항목의 상대 몫은 일회성이 아니다 — 원래 한 줄로 돌아왔으니 넣지 않는다
    val halves = rows.filter { it.planItemId != null }.mapNotNull { it.pairId }.toSet()
    return out + itemsFromMonth(from, to, oneOffs = true).filter { it.planItemId == null && it.pairId !in halves }
}

/** 이미 있는 달에 from 달 항목 중 빠진 것만 */
fun AppData.missingFromMonth(from: String, to: String, oneOffs: Boolean = false): List<MonthItem> {
    val cur = itemsOf(to)
    val plans = cur.mapNotNull { it.planItemId }.toSet()
    val names = cur.map { "${it.group}|${it.name.trim()}" }.toSet()
    return itemsFromMonth(from, to, oneOffs).filter {
        if (it.planItemId != null) it.planItemId !in plans else "${it.group}|${it.name.trim()}" !in names
    }
}

/** 그 달 기간의 처음부터 dayIndex 일째까지 쓴 금액 — "지난달 이맘때" 비교용 */
fun AppData.spentToDay(month: String, owner: Owner, dayIndex: Int): Long {
    val p = periodOf(month, settings.cycleStart)
    val cut = shiftDays(p.start, dayIndex + 1)
    return spendingsIn(month).filter { it.owner == owner && it.date < cut }.sumOf { it.amount }
}
