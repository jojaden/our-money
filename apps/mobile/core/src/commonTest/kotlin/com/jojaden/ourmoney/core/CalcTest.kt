package com.jojaden.ourmoney.core

import com.jojaden.ourmoney.core.calc.*
import com.jojaden.ourmoney.core.model.*
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertNull
import kotlin.test.assertTrue

// 웹(apps/web/src/lib/calc.ts)과 같은 결과가 나오는지 확인하는 테스트

class CalcTest {
    private val settings = Settings(
        nameA = "현빈", nameB = "예진", salaryA = 3_800_000, salaryB = 3_200_000,
        salaryAccountA = "acc-a", salaryAccountB = "acc-b", ratioA = 50, cycleStart = 25, payday = 25,
    )
    private val accounts = listOf(
        Account("acc-a", "현빈 급여통장", AccountKind.BANK, Owner.A),
        Account("acc-b", "예진 급여통장", AccountKind.BANK, Owner.B),
        Account("acc-joint", "공동 생활비통장", AccountKind.BANK, Owner.JOINT),
        Account("acc-fixed", "고정비 통장", AccountKind.BANK, Owner.JOINT),
        Account("card-joint", "공동 신용카드", AccountKind.CARD, Owner.JOINT, billingAccountId = "acc-joint", payDay = 14),
    )
    private fun item(id: String, group: Group, amount: Long, payer: Owner, method: Method, account: String? = null, card: String? = null, due: Int? = null, month: String = "2026-11") =
        MonthItem("$month:$id", month, id, group, id, amount, payer, account, method, card, due)

    private val nov = listOf(
        item("rent", Group.FIXED, 1_100_000, Owner.JOINT, Method.ACCOUNT_AUTO, "acc-fixed", due = 27),
        item("phone", Group.FIXED, 98_001, Owner.JOINT, Method.CARD_AUTO, card = "card-joint", due = 3),
        item("living", Group.LIVING, 1_400_000, Owner.JOINT, Method.MANUAL, "acc-joint"),
        item("ins-a", Group.FIXED, 42_000, Owner.A, Method.ACCOUNT_AUTO, "acc-a", due = 10),
    )
    private val month = Month("2026-11", incomeA = 3_800_000, incomeB = 3_200_000)

    @Test fun user_names_override_settings() {
        val data = AppData(settings = settings, users = listOf(User("u-a", "a@example.com", Person.A, " 빈이 ")))
        val named = data.withUserNames()
        assertEquals("빈이", named.settings.nameOf(Person.A))
        assertEquals("예진", named.settings.nameOf(Person.B)) // 로그인 전이면 settings 이름
        val blank = AppData(settings = settings, users = listOf(User("u-b", "b@example.com", Person.B, "")))
        assertEquals("예진", blank.withUserNames().settings.nameB) // 빈 이름이면 settings 이름
        val plain = AppData(settings = settings)
        assertTrue(plain.withUserNames() === plain) // 바뀔 게 없으면 그대로
    }

    @Test fun residual_ratio_subtracts_personal_fixed_and_saving() {
        val s = settings.copy(splitMode = SplitMode.RESIDUAL)
        val m = Month("2026-11", incomeA = 4_000_000, incomeB = 2_600_000)
        val items = listOf(
            item("joint", Group.FIXED, 1_200_000, Owner.JOINT, Method.ACCOUNT_AUTO, "acc-fixed"),
            item("phone-a", Group.FIXED, 300_000, Owner.A, Method.ACCOUNT_AUTO, "acc-a"),
            item("phone-b", Group.FIXED, 200_000, Owner.B, Method.ACCOUNT_AUTO, "acc-b"),
            item("save-a", Group.SAVING, 1_500_000, Owner.A, Method.ACCOUNT_AUTO, "acc-a"),
            item("save-b", Group.SAVING, 1_500_000, Owner.B, Method.ACCOUNT_AUTO, "acc-b"),
            // 용돈과 나눠 낸 공동 항목은 개인 몫이 아니다
            item("allow-a", Group.ALLOWANCE, 300_000, Owner.A, Method.MANUAL, "acc-a"),
            item("pair-a", Group.FIXED, 100_000, Owner.A, Method.ACCOUNT_AUTO, "acc-a").copy(pairId = "p1"),
        )
        assertEquals(1_800_000, personalOf(items, Person.A))
        assertEquals(1_700_000, personalOf(items, Person.B))
        // 남는 돈 220만 : 90만
        val rA = ratioA(s, m, items)
        assertEquals(2_200_000.0 / 3_100_000, rA)
        assertEquals(851_613L to 348_387L, split(1_200_000, rA))
        // 다른 방식은 항목과 상관없다
        assertEquals(4_000_000.0 / 6_600_000, ratioA(settings.copy(splitMode = SplitMode.INCOME), m, items))
        assertEquals(0.5, ratioA(settings, m, items))
    }

    @Test fun residual_ratio_falls_back_when_nothing_left() {
        val s = settings.copy(splitMode = SplitMode.RESIDUAL)
        val m = Month("2026-11", incomeA = 4_000_000, incomeB = 2_600_000)
        // 예진 개인 몫이 월급보다 크면 예진 남는 돈은 0 — 공동은 현빈이 모두
        val over = listOf(item("save-b", Group.SAVING, 3_000_000, Owner.B, Method.ACCOUNT_AUTO, "acc-b"))
        assertEquals(1.0, ratioA(s, m, over))
        // 둘 다 남는 돈이 없으면 월급 비율, 월급도 없으면 정한 비율
        val both = over + item("save-a", Group.SAVING, 5_000_000, Owner.A, Method.ACCOUNT_AUTO, "acc-a")
        assertEquals(4_000_000.0 / 6_600_000, ratioA(s, m, both))
        assertEquals(0.5, ratioA(s, Month("2026-11"), both))
        assertEquals(0.5, ratioA(s, null, both))
    }

    @Test fun share_split_is_exact_to_the_won() {
        // 천·만 원 단위로 끊지 않는다: 관리비 240,000원 × 55% = 132,000원(130,000원이 아님)
        assertEquals(132_000L to 108_000L, split(240_000, 0.55))
        assertEquals(645_480L to 454_520L, split(1_100_000, 0.5868))
        assertEquals(15_900L to 14_100L, split(30_000, 0.53))
        // 원 아래는 A 몫을 반올림하고 나머지가 B 몫
        assertEquals(49_001L to 49_000L, split(98_001, 0.5))
        assertEquals(0L to 800L, split(800, 0.0))
        assertEquals(98_001L to 0L, split(98_001, 1.0))
        // 비율로 나눈 공동 항목은 두 몫을 더하면 늘 항목 금액
        for (x in nov) assertEquals(x.amount, shareOf(x, Person.A, 0.537) + shareOf(x, Person.B, 0.537))
        // 12월도 11월과 같은 규칙(2026-12에 있던 단위 반올림을 없앰)
        val dec = nov[1].copy(month = "2026-12")
        assertEquals(49_001L, shareOf(dec, Person.A, 0.5))
    }

    @Test fun funded_by_pays_whole_item() {
        // 월세는 현빈, 생활비·휴대폰은 예진이 다 낸다 → 비율로 쪼개지 않아 서로 돈이 오가지 않는다
        val items = listOf(
            nov[0].copy(fundedBy = Person.A),
            nov[1].copy(fundedBy = Person.B),
            nov[2].copy(fundedBy = Person.B),
            nov[3],
        )
        val plan = transfersOf(settings, month, items, accounts)
        val byId = plan.transfers.associateBy { it.id }
        assertEquals(1_100_000, byId.getValue("acc-a>acc-fixed").amount)
        assertEquals(98_001 + 1_400_000, byId.getValue("acc-b>acc-joint").amount)
        assertEquals(setOf("acc-a>acc-fixed", "acc-b>acc-joint"), byId.keys)
        // 모두 정했으면 나누는 방식과 상관없다
        for (mode in SplitMode.entries) {
            val l = lanes(settings.copy(splitMode = mode), month, items).associateBy { it.person }
            assertEquals(1_100_000 + 42_000L, l.getValue(Person.A).allocated)
            assertEquals(98_001 + 1_400_000L, l.getValue(Person.B).allocated)
            // 맡아 내는 공동 항목도 공동 부담이다
            assertEquals(1_100_000L, l.getValue(Person.A).jointShare)
        }
        for (x in items) assertEquals(x.amount, shareOf(x, Person.A, 0.5) + shareOf(x, Person.B, 0.5))
    }

    @Test fun partner_can_pay_my_personal_item() {
        // 현빈 보험을 예진이 낸다: 예진 월급통장 → 현빈 통장(보험이 나가는 곳)으로 옮긴다
        val items = listOf(nov[3].copy(fundedBy = Person.B))
        assertEquals(0L, shareOf(items[0], Person.A, 0.5))
        assertEquals(42_000L, shareOf(items[0], Person.B, 0.5))
        assertEquals(0L, personalOf(items, Person.A))
        assertEquals(42_000L, personalOf(items, Person.B))
        val t = transfersOf(settings, month, items, accounts).transfers.single()
        assertEquals("acc-b>acc-a", t.id)
        assertEquals(42_000L, t.amount)
        // 누구 것은 그대로 현빈 것: 공동 부담이 아니다
        assertEquals(0L, lanes(settings, month, items).single { it.person == Person.B }.jointShare)
    }

    @Test fun residual_ratio_subtracts_assigned_joint() {
        val s = settings.copy(splitMode = SplitMode.RESIDUAL)
        val m = Month("2026-11", incomeA = 4_000_000, incomeB = 2_600_000)
        val items = listOf(
            item("rent", Group.FIXED, 1_000_000, Owner.JOINT, Method.ACCOUNT_AUTO, "acc-fixed").copy(fundedBy = Person.A),
            item("living", Group.LIVING, 600_000, Owner.JOINT, Method.MANUAL, "acc-joint"),
        )
        // 현빈이 맡은 월세를 먼저 빼고 남는 돈 300만 : 260만 으로 생활비를 나눈다
        assertEquals(3_000_000.0 / 5_600_000, ratioA(s, m, items))
        assertEquals(0L, assignedJointOf(items, Person.B))
    }

    @Test fun settlement_follows_who_funds_living() {
        // 생활비를 예진이 다 내면, 현빈이 개인 카드로 먼저 낸 공동 지출은 예진이 전부 돌려준다
        val items = nov.map { if (it.group == Group.LIVING) it.copy(fundedBy = Person.B) else it }
        val data = AppData(
            settings = settings, accounts = accounts, months = listOf(month), monthItems = items,
            spendings = listOf(Spending("s2", "2026-10-28", 64_000, null, PayKind.CARD, null, Owner.JOINT, Person.A, "저녁")),
        )
        val st = data.settlementOf("2026-11")!!
        assertEquals(Person.B, st.from)
        assertEquals(64_000L, st.amount)
    }

    @Test fun missing_accounts_still_listed() {
        // 나가는 곳을 정하지 않은 항목도 이체에서 빼지 않는다: 도착을 모르는 이체(to = null)로 남고 issues 로 알린다
        val rent = item("rent", Group.FIXED, 1_000_000, Owner.JOINT, Method.ACCOUNT_AUTO)
        val none = transfersOf(settings, month, listOf(rent), accounts)
        assertEquals(setOf("acc-a>none", "acc-b>none"), none.transfers.map { it.id }.toSet())
        assertEquals(listOf(IssueReason.NO_DESTINATION), none.issues.map { it.reason })
        // 월급통장을 정하지 않았으면 플랜에서 나가는 곳을 지정해도 '월급통장 없음'이 남는다 — 체크 안내는 설정으로 보낸다
        val noSalary = settings.copy(salaryAccountA = null, salaryAccountB = null)
        val plan = transfersOf(noSalary, month, listOf(rent.copy(accountId = "acc-fixed")), accounts)
        assertEquals(setOf("none>acc-fixed:a", "none>acc-fixed:b"), plan.transfers.map { it.id }.toSet())
        assertTrue(plan.transfers.all { it.from == null && it.amount == 500_000L })
        assertTrue(plan.issues.all { it.reason == IssueReason.NO_SALARY_ACCOUNT })
    }

    @Test fun period_with_cycle_25() {
        val p = periodOf("2026-11", 25)
        assertEquals("2026-10-25", p.start)
        assertEquals("2026-11-25", p.end)
        assertEquals("2026-11-24", p.last)
        assertEquals("2026-11", monthOf("2026-10-25", 25))
        assertEquals("2026-10", monthOf("2026-10-24", 25))
        assertEquals("2026-11", currentMonth(25, "2026-11-03"))
        assertEquals("2026-12-01", periodOf("2026-12", 1).start)
        assertEquals("2027-01", addMonths("2026-12", 1))
    }

    @Test fun due_date_lands_inside_period() {
        assertEquals("2026-10-27", dateInMonth("2026-11", 27, 25))
        assertEquals("2026-11-14", dateInMonth("2026-11", 14, 25))
    }

    @Test fun weekend_payday_moves_to_friday() {
        assertEquals("2026-10-23", businessDayOnOrBefore("2026-10-25", false)) // 일
        assertEquals("2026-10-23", businessDayOnOrBefore("2026-10-24", false)) // 토
        assertEquals("2026-10-23", businessDayOnOrBefore("2026-10-23", false)) // 금 그대로
        assertEquals("2026-10-26", businessDayOnOrBefore("2026-10-26", false)) // 월 그대로
    }

    @Test fun holiday_payday_moves_to_business_day_before() {
        // 2026 추석 9/24~26(목~토) → 9/25 월급은 9/23(수)에. 공휴일을 보지 않는 사람은 그날(9/25, 금)
        assertEquals("2026-09-23", businessDayOnOrBefore("2026-09-25", true))
        assertEquals("2026-09-25", businessDayOnOrBefore("2026-09-25", false))
        // 대체공휴일 2026-10-05(월) → 앞 금요일 10/2. 개천절 10/3 은 토요일이라 주말로 이미 당겨진다
        assertEquals("2026-10-02", businessDayOnOrBefore("2026-10-05", true))
        assertEquals("2026-10-05", businessDayOnOrBefore("2026-10-05", false))
        // 표에 없는 해는 주말만
        assertEquals("2031-01-01", businessDayOnOrBefore("2031-01-01", true))
        assertTrue(isHoliday("2027-02-09")) // 설 대체공휴일
        val s = settings.copy(paydayA = 25, paydayB = 25, paydayHolidayB = false)
        // 2026-12-25(금) 성탄절: 현빈은 12/24(목), 예진은 공휴일에도 받아 12/25
        assertEquals("2026-12-24", s.paydayDate("2027-01", Person.A))
        assertEquals("2026-12-25", s.paydayDate("2027-01", Person.B))
    }

    @Test fun payday_stays_on_the_date_when_shift_is_off() {
        // 스위치를 끄면 주말·공휴일이어도 정한 날짜 그대로: 2026-10-24 토, 10-25 일
        val off = settings.copy(paydayA = 24, paydayB = 25, paydayHolidayA = false, paydayHolidayB = false)
        assertEquals("2026-10-24", off.paydayDate("2026-10", Person.A)) // 토 (10월 플랜 = 9/25~10/24)
        assertEquals("2026-10-25", off.paydayDate("2026-11", Person.B)) // 일
        // 켜 두면(기본) 앞 금요일
        val on = settings.copy(paydayA = 24, paydayB = 25)
        assertEquals("2026-10-23", on.paydayDate("2026-10", Person.A))
        assertEquals("2026-10-23", on.paydayDate("2026-11", Person.B))
    }

    @Test fun paydays_per_person() {
        val s = settings.copy(paydayA = 25, paydayB = 10)
        // 2026-10-25 는 일요일 → 월급은 앞 금요일(10-23)에 들어온다
        assertEquals("2026-10-23", s.paydayDate("2026-11", Person.A))
        assertEquals("2026-11-10", s.paydayDate("2026-11", Person.B))
        // 006 전(사람별 월급날 없음)에는 공통 월급날
        assertEquals(25, settings.paydayOf(Person.B))
        // 그달에 없는 날은 말일
        assertEquals("2026-11-30", dateInMonth("2026-11", 31, 1))
        assertEquals("2027-02-28", dateInMonth("2027-02", 31, 1))
        assertEquals("2026-10-31", dateInMonth("2026-11", 31, 25))
    }

    @Test fun shared_salary_account_splits_transfers_by_person() {
        val s = settings.copy(salaryAccountB = "acc-a")
        val ids = transfersOf(s, month, nov, accounts).transfers.map { it.id }.toSet()
        assertTrue("acc-a>acc-joint:a" in ids && "acc-a>acc-joint:b" in ids)
    }

    @Test fun split_rounds_half_up_and_b_takes_remainder() {
        assertEquals(49_001L to 49_000L, split(98_001, 0.5))
    }

    @Test fun transfers_group_by_from_and_to() {
        val plan = transfersOf(settings, month, nov, accounts)
        val byId = plan.transfers.associateBy { it.id }
        assertEquals(550_000, byId.getValue("acc-a>acc-fixed").amount)
        // 카드 자동결제는 카드의 결제계좌(공동 생활비통장)로 + 생활비. 원 단위로 나눈다
        assertEquals(49_001 + 700_000, byId.getValue("acc-a>acc-joint").amount)
        assertEquals(49_000 + 700_000, byId.getValue("acc-b>acc-joint").amount)
        // 본인 월급통장에서 나가는 보험은 옮길 필요 없음
        assertTrue(plan.transfers.none { t -> t.parts.any { it.item.name == "ins-a" } })
        assertEquals(3, byId.getValue("acc-a>acc-joint").dueDay)
        assertTrue(plan.issues.isEmpty())
    }

    @Test fun lanes_add_up() {
        val l = lanes(settings, month, nov).associateBy { it.person }
        val a = l.getValue(Person.A)
        assertEquals(550_000 + 49_001 + 700_000 + 42_000L, a.allocated)
        assertEquals(3_800_000 - a.allocated, a.left)
    }

    @Test fun living_status_and_settlement() {
        val data = AppData(
            settings = settings, accounts = accounts, months = listOf(month), monthItems = nov,
            spendings = listOf(
                Spending("s1", "2026-10-26", 100_000, null, PayKind.CARD, "card-joint", Owner.JOINT, Person.A, "이마트"),
                Spending("s2", "2026-10-28", 64_000, null, PayKind.CARD, null, Owner.JOINT, Person.B, "저녁"),
                Spending("s3", "2026-10-29", 15_500, null, PayKind.CARD, null, Owner.A, Person.A, "점심"),
            ),
        )
        val st = data.livingStatus("2026-11", "2026-11-03")
        assertEquals(1_400_000, st.budget)
        assertEquals(164_000, st.spent)
        assertEquals(1_236_000, st.left)
        val s = data.settlementOf("2026-11")!!
        assertEquals(Person.A, s.from)
        assertEquals(32_000, s.amount)
        assertEquals(15_500, data.allowanceStatus("2026-11", Person.A, "2026-11-03").spent)
    }

    // 웹 reserve.test.mjs 와 같은 경우들
    private val trip = CalEvent("trip", "2026-11-20", Owner.JOINT, livingReserve = 300_000)
    private val hotel = Spending("hotel", "2026-11-03", 80_000, null, PayKind.CARD, "card-joint", Owner.JOINT, Person.A, "숙소", eventId = "trip")
    private fun reserveData(vararg spendings: Spending, events: List<CalEvent> = listOf(trip)) =
        AppData(settings = settings, accounts = accounts, months = listOf(month), monthItems = nov, spendings = spendings.toList(), events = events)

    @Test fun living_reserve_is_not_counted_twice_and_can_be_unlinked() {
        val empty = reserveData().livingStatus("2026-11", "2026-11-03")
        assertEquals(1_400_000, empty.left)
        assertEquals(300_000, empty.reserved)
        assertEquals(1_100_000, empty.available)
        assertEquals(22, empty.daysLeft)
        assertEquals(50_000, empty.perDay)
        val linked = reserveData(hotel).livingStatus("2026-11", "2026-11-03")
        assertEquals(220_000, linked.reserved)
        assertEquals(1_100_000, linked.available)
        assertEquals(1_020_000, reserveData(hotel.copy(eventId = null)).livingStatus("2026-11", "2026-11-03").available)
        assertEquals(1_320_000, reserveData(hotel, events = emptyList()).livingStatus("2026-11", "2026-11-03").available)
        assertEquals(0, reserveData(events = listOf(trip.copy(repeat = Repeat.MONTHLY))).livingStatus("2026-11", "2026-11-03").reserved)
        assertNull(reserveData(events = listOf(trip.copy(livingReserve = 1_500_000))).livingStatus("2026-11", "2026-11-03").perDay)
    }

    @Test fun living_reserve_installment_overspend_personal_and_period_edge() {
        fun reserved(s: Spending, e: CalEvent = trip) = reserveData(s, events = listOf(e)).livingStatus("2026-11", "2026-11-03").reserved
        val twoMonths = hotel.copy(installmentMonths = 2)
        assertEquals(260_000, reserved(twoMonths))
        assertEquals(0, reserved(twoMonths.copy(amount = 700_000)))
        assertEquals(300_000, reserved(twoMonths.copy(owner = Owner.A)))
        assertEquals(0, reserved(twoMonths, trip.copy(startDate = "2026-11-25")))
    }

    @Test fun carry_over_keeps_last_month_amounts_and_adds_new_recurring() {
        val plan = listOf(
            PlanItem("rent", Group.FIXED, "rent", 1_100_000, Owner.JOINT, "acc-fixed", Method.ACCOUNT_AUTO),
            // 11월 플랜을 만든 뒤에 새로 만든 반복 항목
            PlanItem("new", Group.SAVING, "new", 300_000, Owner.A, "acc-a", Method.MANUAL, createdAt = "2026-11-10T00:00:00Z"),
            PlanItem("gone", Group.FIXED, "gone", 1, Owner.A, "acc-a", Method.MANUAL, active = false),
        )
        val oct = listOf(
            item("rent", Group.FIXED, 1_150_000, Owner.JOINT, Method.ACCOUNT_AUTO, "acc-fixed", month = "2026-11").copy(paid = true),
            item("gone", Group.FIXED, 1, Owner.A, Method.MANUAL, month = "2026-11"),
            MonthItem("2026-11:one-x", "2026-11", null, Group.FIXED, "김장 재료", 120_000, Owner.JOINT, "acc-fixed", Method.MANUAL),
        )
        val data = AppData(settings = settings, planItems = plan, months = listOf(month), monthItems = oct)
        val dec = data.itemsFromMonth("2026-11", "2026-12")
        assertEquals(setOf("2026-12:rent", "2026-12:new"), dec.map { it.id }.toSet())
        assertEquals(1_150_000, dec.first { it.id == "2026-12:rent" }.amount)
        assertTrue(dec.none { it.paid })
        assertTrue(dec.none { it.paidAmount != null })
        assertTrue(data.itemsFromMonth("2026-11", "2026-12", oneOffs = true).any { it.id == "2026-12:one-x" })
        assertEquals("2026-11", data.latestMonthBefore("2027-01"))
        assertNull(data.latestMonthBefore("2026-11"))
    }

    @Test fun paid_amount_feeds_card_bill_and_goal() {
        // 통신비(카드 자동결제)가 플랜 98,001원인데 실제로 103,500원 나갔다
        val items = nov.map { if (it.planItemId == "phone") it.copy(paid = true, paidAmount = 103_500) else it } +
            item("save", Group.SAVING, 300_000, Owner.A, Method.ACCOUNT_AUTO, "acc-a").copy(paid = true, paidAmount = 250_000)
        val plan = listOf(PlanItem("save", Group.SAVING, "save", 300_000, Owner.A, "acc-a", Method.ACCOUNT_AUTO, goalAmount = 1_000_000))
        val data = AppData(settings = settings, accounts = accounts, planItems = plan, months = listOf(month), monthItems = items)
        assertEquals(103_500, data.cardBills("2026-11").first().usingAmount)
        assertEquals(250_000, data.goalProgress(plan.first())!!.saved)
        // 완료가 아니면 적어 둔 금액은 보지 않는다
        assertEquals(98_001, items.first { it.planItemId == "phone" }.copy(paid = false).actualAmount)
    }

    @Test fun allowance_uses_personal_cycle() {
        // 공동 기준 25일(11월 = 10/25~11/24), 예진은 자기 월급날 10일부터. 오늘 11/12 → 예진의 지금 기간은 11/10~12/9
        val s = settings.copy(cycleStartB = 10)
        val items = nov + item("allow-b", Group.ALLOWANCE, 300_000, Owner.B, Method.MANUAL, "acc-b")
        val data = AppData(
            settings = s, accounts = accounts, months = listOf(month), monthItems = items,
            spendings = listOf(
                Spending("old", "2026-11-05", 50_000, null, PayKind.CARD, null, Owner.B, Person.B, "지난 기간"),
                Spending("new", "2026-11-11", 20_000, null, PayKind.CARD, null, Owner.B, Person.B, "이번 기간"),
            ),
        )
        assertEquals(10, s.cycleOf(Person.B))
        assertEquals(25, s.cycleOf(Person.A)) // 따로 정하지 않으면 공동 기준
        assertEquals("2026-12", s.personalMonth("2026-11", Person.B, "2026-11-12"))
        val st = data.allowanceStatus("2026-11", Person.B, "2026-11-12")
        assertEquals(300_000, st.budget) // 예산은 공동 11월 플랜에서
        assertEquals(20_000, st.spent) // 쓴 돈은 예진의 기간(11/10~)만
        assertEquals("2026-11-10", st.periodStart)
        assertEquals("2026-12-09", st.periodLast)
        assertTrue(st.own)
        // 지출 한 건이 어느 공동 달 용돈에서 빠지는지
        assertEquals("2026-11", s.sharedMonthOf("2026-11-11", Person.B, "2026-11-12"))
        assertEquals("2026-10", s.sharedMonthOf("2026-11-05", Person.B, "2026-11-12"))
        // 공동 생활비는 그대로 공동 기간
        assertTrue(!data.livingStatus("2026-11", "2026-11-12").own)
    }

    @Test fun split_joint_item_moves_each_share_from_own_source() {
        // 공동 생활비 70만을 나눠 낸다: 현빈 40만은 급여통장 → 공동통장, 예진 30만은 공동 카드로
        val pa = PlanItem("liv-a", Group.LIVING, "공동 생활비", 400_000, Owner.A, "acc-joint", Method.MANUAL, pairId = "pr-1")
        val pb = PlanItem("liv-b", Group.LIVING, "공동 생활비", 300_000, Owner.B, null, Method.CARD_AUTO, cardId = "card-joint", pairId = "pr-1")
        val items = snapshotItems("2026-11", listOf(pa, pb))
        assertEquals(listOf("pr-1", "pr-1"), items.map { it.pairId })
        val plan = transfersOf(settings, month, items, accounts)
        // 각자 자기 몫만, 분담 비율(50:50)과 상관없이
        assertEquals(400_000, plan.transfers.single { it.person == Person.A }.amount)
        assertEquals(300_000, plan.transfers.single { it.person == Person.B }.amount)
        val l = lanes(settings, month, items).associateBy { it.person }
        assertEquals(400_000, l.getValue(Person.A).jointShare)
        assertEquals(300_000, l.getValue(Person.B).jointShare)
        // 공동 생활비 예산은 두 몫의 합
        val data = AppData(settings = settings, accounts = accounts, planItems = listOf(pa, pb), months = listOf(month), monthItems = items)
        assertEquals(700_000, data.livingStatus("2026-11", "2026-11-03").budget)
    }

    @Test fun payee_is_copied_to_month_and_does_not_change_transfers() {
        // 받는 곳은 새 달 항목에 그대로 넘어가고, 옮길 돈은 나가는 곳(account_id) 기준 그대로
        val rent = PlanItem("rent", Group.FIXED, "월세", 1_000_000, Owner.JOINT, "acc-joint", Method.MANUAL, toName = "집주인 · 테스트은행 000-0000-0000")
        val save = PlanItem("save", Group.SAVING, "적금", 200_000, Owner.A, "acc-joint", Method.ACCOUNT_AUTO, toAccountId = "acc-save")
        val items = snapshotItems("2026-11", listOf(rent, save))
        assertEquals(listOf("집주인 · 테스트은행 000-0000-0000", ""), items.map { it.toName })
        assertEquals(listOf(null, "acc-save"), items.map { it.toAccountId })
        val key = { xs: List<MonthItem> -> transfersOf(settings, month, xs, accounts).transfers.map { Triple(it.from, it.to, it.amount) } }
        assertEquals(key(items.map { it.copy(toAccountId = null, toName = "") }), key(items))
    }

    @Test fun split_saving_goal_counts_both_shares() {
        val pa = PlanItem("sv-a", Group.SAVING, "여행 적금", 200_000, Owner.A, "acc-joint", Method.ACCOUNT_AUTO, pairId = "pr-2", goalAmount = 1_000_000, goalStart = 100_000)
        val pb = PlanItem("sv-b", Group.SAVING, "여행 적금", 100_000, Owner.B, "acc-joint", Method.ACCOUNT_AUTO, pairId = "pr-2", goalAmount = 1_000_000, goalStart = 100_000)
        val items = snapshotItems("2026-11", listOf(pa, pb)).map { it.copy(paid = true) }
        val data = AppData(settings = settings, accounts = accounts, planItems = listOf(pa, pb), months = listOf(month), monthItems = items)
        assertEquals(400_000, data.goalProgress(pa)!!.saved)
        assertEquals(400_000, data.goalProgress(pb)!!.saved)
    }

    @Test fun installments_split_monthly_with_remainder_first() {
        // 10/28(11월 기간)에 공동 카드로 100,000원 3개월 할부 → 33,334 / 33,333 / 33,333
        val tv = Spending("tv", "2026-10-28", 100_000, null, PayKind.CARD, "card-joint", Owner.JOINT, Person.A, "TV", installmentMonths = 3)
        val data = AppData(settings = settings, accounts = accounts, months = listOf(month), monthItems = nov, spendings = listOf(tv))
        assertEquals(listOf(33_334L, 33_333L, 33_333L, 0L), listOf("2026-11", "2026-12", "2027-01", "2027-02").map { m -> data.spendingsIn(m).sumOf { it.amount } })
        assertEquals("2026-11-28", data.spendingsIn("2026-12").single().date)
        assertEquals(33_334, data.livingStatus("2026-11", "2026-11-03").spent)
        // 카드값: 11월 사용분(통신비 + 1회차)이 12월에 청구된다
        assertEquals(98_001 + 33_334L, data.cardBills("2026-12").first().dueAmount)
        assertEquals(33_333, data.spentToDay("2026-12", Owner.JOINT, 10))
        // 카드가 아니면 할부 개월을 보지 않는다
        val cash = tv.copy(id = "cash", payKind = PayKind.CASH, accountId = null)
        assertEquals(100_000, data.copy(spendings = listOf(cash)).spendingsIn("2026-11").single().amount)
    }

    @Test fun wedding_card_payment_is_only_in_the_card_bill() {
        val hall = WeddingPayment("r:hall", "hall", payKind = PayKind.CARD, accountId = "card-joint", installmentMonths = 3, paidOn = "2026-10-28", paidAmount = 100_000, paidBy = Owner.JOINT)
        val none = AppData(settings = settings, accounts = accounts, months = listOf(month), monthItems = nov)
        val has = none.copy(weddingPayments = listOf(hall))
        val months = listOf("2026-12", "2027-01", "2027-02", "2027-03")
        assertEquals(listOf(33_334L, 33_333L, 33_333L, 0L), months.map { has.cardBills(it).first().dueWedding })
        assertEquals(none.cardBills("2026-12").first().dueAmount + 33_334, has.cardBills("2026-12").first().dueAmount)
        assertEquals(none.livingStatus("2026-11", "2026-11-03"), has.livingStatus("2026-11", "2026-11-03"))
        assertEquals(none.settlementOf("2026-11"), has.settlementOf("2026-11"))
        // 이용기간(18일~)을 정한 카드도 회차 합이 낸 금액과 같다
        val cycle = has.copy(accounts = accounts.map { if (it.id == "card-joint") it.copy(payDay = 14, usageStart = 18) else it })
        assertEquals(listOf(33_334L, 33_333L, 33_333L), (0..7).map { cycle.cardBills(addMonths("2026-10", it)).first().dueWedding }.filter { it > 0 })
        // 이체로 냈거나 아직 안 냈으면 카드값에 없다
        for (p in listOf(hall.copy(payKind = PayKind.TRANSFER, installmentMonths = 1), hall.copy(paidOn = null, paidAmount = null, paidBy = null))) {
            assertEquals(none.cardBills("2026-12"), none.copy(weddingPayments = listOf(p)).cardBills("2026-12"))
        }
    }

    @Test fun moved_spending_keeps_the_bill_and_leaves_the_budget() {
        val row = Spending("dress", "2026-10-28", 90_000, null, PayKind.CARD, "card-joint", Owner.JOINT, Person.A, "예복")
        val before = AppData(settings = settings, accounts = accounts, months = listOf(month), monthItems = nov, spendings = listOf(row))
        val moved = before.copy(weddingPayments = listOf(WeddingPayment("r:dress", "dress", payKind = PayKind.CARD, accountId = "card-joint", paidOn = row.date, paidAmount = row.amount, paidBy = Owner.A, spendingId = row.id)))
        assertEquals(before.cardBills("2026-12").first().dueAmount, moved.cardBills("2026-12").first().dueAmount)
        assertEquals(90_000, moved.cardBills("2026-12").first().dueWedding)
        assertEquals(before.livingStatus("2026-11", "2026-11-03").spent - 90_000, moved.livingStatus("2026-11", "2026-11-03").spent)
        assertTrue(moved.spendingsIn("2026-11").isEmpty())
    }

    @Test fun plan_period_limits_months() {
        // 보험은 2027-03 ~ 2027-08 만, 대출은 2026-12 까지
        val plan = listOf(
            PlanItem("ins", Group.FIXED, "ins", 50_000, Owner.A, "acc-a", Method.ACCOUNT_AUTO, startMonth = "2027-03", endMonth = "2027-08"),
            PlanItem("loan", Group.FIXED, "loan", 200_000, Owner.JOINT, "acc-fixed", Method.ACCOUNT_AUTO, endMonth = "2026-12"),
        )
        assertEquals(listOf("2026-12:loan"), snapshotItems("2026-12", plan).map { it.id })
        assertEquals(emptyList<String>(), snapshotItems("2027-01", plan).map { it.id })
        assertEquals(listOf("2027-03:ins"), snapshotItems("2027-03", plan).map { it.id })
        // 지난달에서 이어받을 때도: 끝난 대출은 빠지고, 시작된 보험은 더해진다
        val feb = snapshotItems("2027-02", plan)
        val data = AppData(settings = settings, planItems = plan, months = listOf(Month("2027-02")), monthItems = feb)
        assertEquals(listOf("2027-03:ins"), data.itemsFromMonth("2027-02", "2027-03").map { it.id })
        val dec = AppData(settings = settings, planItems = plan, months = listOf(Month("2026-12")), monthItems = snapshotItems("2026-12", plan))
        assertTrue(dec.itemsFromMonth("2026-12", "2027-01").isEmpty())
    }

    @Test fun carry_over_skips_recurring_left_out_of_from_month() {
        // 12월을 빈 플랜에서 인터넷 하나로 시작했다 → 1월에 12월을 가져와도 월세는 다시 끌어오지 않는다.
        // 12월을 만든 뒤에 새로 만든 반복 항목(적금)은 더한다
        val plan = listOf(
            PlanItem("rent", Group.FIXED, "rent", 1_100_000, Owner.JOINT, "acc-fixed", Method.ACCOUNT_AUTO, createdAt = "2026-10-01T00:00:00Z"),
            PlanItem("net", Group.FIXED, "net", 33_000, Owner.JOINT, "acc-fixed", Method.ACCOUNT_AUTO, createdAt = "2026-11-20T00:00:00Z"),
            PlanItem("save", Group.SAVING, "save", 300_000, Owner.A, "acc-a", Method.MANUAL, createdAt = "2026-12-05T00:00:00Z"),
        )
        val dec = Month("2026-12", createdAt = "2026-11-20T00:00:00Z")
        val data = AppData(settings = settings, planItems = plan, months = listOf(dec), monthItems = listOf(item("net", Group.FIXED, 33_000, Owner.JOINT, Method.ACCOUNT_AUTO, "acc-fixed", month = "2026-12")))
        assertEquals(setOf("2027-01:net", "2027-01:save"), data.itemsFromMonth("2026-12", "2027-01").map { it.id }.toSet())
    }

    // 월급 달·카드 이용기간 (migrations/023): 현빈 월급 25일 → 다음 달 플랜, 카드 18일~다음 달 17일 사용분을 1일 결제.
    // 예진 월급 5일 → 받은 달 플랜, 카드 22일~다음 달 21일 사용분을 5일 결제. 공동 기준은 달력 한 달(1일)
    private val paySettings = settings.copy(cycleStart = 1, paydayA = 25, paydayB = 5, paydayNextA = true, paydayNextB = false)
    private val payCards = listOf(
        Account("card-a", "현빈 카드", AccountKind.CARD, Owner.A, billingAccountId = "acc-a", payDay = 1, usageStart = 18),
        Account("card-b", "예진 카드", AccountKind.CARD, Owner.B, billingAccountId = "acc-b", payDay = 5, usageStart = 22),
    )

    @Test fun payday_next_puts_salary_in_next_month_plan() {
        val s = paySettings
        // 12월 플랜 ← 현빈 11/25(수), 예진 12/5(토)라 12/4(금). 1월 플랜 ← 현빈 12/25 성탄절이라 12/24
        assertEquals("2026-11-25", s.paydayDate("2026-12", Person.A))
        assertEquals("2026-12-04", s.paydayDate("2026-12", Person.B))
        assertEquals("2026-12-24", s.paydayDate("2027-01", Person.A))
        assertEquals("2026-12-25", s.paydayNominal("2027-01", Person.A))
        // 월급 기간: 월급날부터 다음 월급 전날까지
        assertEquals(Period("2026-11-25", "2026-12-24", "2026-12-23"), s.salaryCycle(Person.A).period("2026-12"))
        assertEquals(Period("2026-12-04", "2027-01-05", "2027-01-04"), s.salaryCycle(Person.B).period("2026-12"))
        // 11월 플랜 현빈 월급은 10/25(일)이라 10/23 — 11/24 까지는 11월, 11/25 부터 12월, 12/24 부터 1월
        assertEquals("2026-11", s.salaryCycle(Person.A).monthOf("2026-11-24"))
        assertEquals("2026-12", s.salaryCycle(Person.A).monthOf("2026-11-25"))
        assertEquals("2027-01", s.salaryCycle(Person.A).monthOf("2026-12-24"))
        assertEquals("2026-11", s.salaryCycle(Person.B).monthOf("2026-12-03"))
        assertEquals("2026-12", s.salaryCycle(Person.B).monthOf("2026-12-04"))
        // 정하지 않으면 예전대로 공동 기간 안의 월급날
        assertEquals("2026-12-24", s.copy(paydayNextA = null).paydayDate("2026-12", Person.A))
    }

    @Test fun allowance_runs_from_payday_to_next_payday() {
        val s = paySettings
        val items = listOf(
            item("allow-a", Group.ALLOWANCE, 300_000, Owner.A, Method.MANUAL, "acc-a", month = "2026-12"),
            item("allow-b", Group.ALLOWANCE, 200_000, Owner.B, Method.MANUAL, "acc-b", month = "2026-11"),
            item("allow-b", Group.ALLOWANCE, 250_000, Owner.B, Method.MANUAL, "acc-b", month = "2026-12"),
        )
        val data = AppData(
            settings = s, months = listOf(Month("2026-11"), Month("2026-12")), monthItems = items,
            spendings = listOf(
                Spending("a1", "2026-11-24", 10_000, null, PayKind.CASH, null, Owner.A, Person.A, "11월 월급 기간"),
                Spending("a2", "2026-11-25", 20_000, null, PayKind.CARD, "card-a", Owner.A, Person.A, "12월 월급 기간"),
                Spending("b1", "2026-12-03", 30_000, null, PayKind.CASH, null, Owner.B, Person.B, "11월 월급 기간"),
                Spending("b2", "2026-12-04", 40_000, null, PayKind.CASH, null, Owner.B, Person.B, "12월 월급 기간"),
            ),
        )
        // 12/1 에 12월을 보면: 현빈은 11/25 월급으로 보내는 12월 용돈, 예진은 아직 11/5 월급으로 보내는 11월 용돈
        val a = data.allowanceStatus("2026-12", Person.A, "2026-12-01")
        assertEquals(listOf(300_000L, 20_000L), listOf(a.budget, a.spent))
        assertEquals("2026-11-25" to "2026-12-23", a.periodStart to a.periodLast)
        assertTrue(a.own)
        val b = data.allowanceStatus("2026-12", Person.B, "2026-12-01")
        assertEquals(listOf(200_000L, 30_000L), listOf(b.budget, b.spent))
        assertEquals("2026-11-05" to "2026-12-03", b.periodStart to b.periodLast)
        // 12/4 부터 예진도 12월 용돈
        val b2 = data.allowanceStatus("2026-12", Person.B, "2026-12-04")
        assertEquals(listOf(250_000L, 40_000L), listOf(b2.budget, b2.spent))
        // 12/24 현빈 월급은 1월 플랜 몫인데 1월은 아직 없다 → 12월 예산으로 12/24~1/24 를 센다
        val late = data.allowanceStatus("2026-12", Person.A, "2026-12-24")
        assertEquals(300_000, late.budget)
        assertEquals("2026-12-24" to "2027-01-24", late.periodStart to late.periodLast)
        // 그날 홈 알림으로 1월 화면에 가도 같은 1월 월급 기간 (한 달 밀리지 않는다), 11월 화면은 11월 기간
        val jan = data.allowanceStatus("2027-01", Person.A, "2026-12-24")
        assertEquals("2026-12-24" to "2027-01-24", jan.periodStart to jan.periodLast)
        val nov = data.allowanceStatus("2026-11", Person.A, "2026-12-24")
        assertEquals("2026-10-23" to "2026-11-24", nov.periodStart to nov.periodLast)
        assertEquals(0, nov.budget) // 11월 플랜엔 현빈 용돈이 없다 — 12월 예산을 끌어오지 않는다
        // 지출 한 건이 어느 화면 달의 용돈에서 빠지는지 (12/1 기준)
        assertEquals("2026-12", s.sharedMonthOf("2026-12-03", Person.B, "2026-12-01"))
        assertEquals("2026-12", s.sharedMonthOf("2026-12-04", Person.B, "2026-12-01")) // 아직 시작 전 기간은 그 달 그대로
        assertEquals("2026-11", s.sharedMonthOf("2026-11-10", Person.B, "2026-12-04")) // 지난 기간은 그 플랜 달
        // 공동 생활비는 그대로 달력 한 달
        assertEquals("2026-12-01", data.livingStatus("2026-12", "2026-12-01").periodStart)
    }

    @Test fun card_bill_follows_usage_window() {
        val items = listOf(
            item("phone", Group.FIXED, 55_000, Owner.A, Method.CARD_AUTO, card = "card-a", due = 10, month = "2026-11"),
            item("phone", Group.FIXED, 55_000, Owner.A, Method.CARD_AUTO, card = "card-a", due = 10, month = "2026-12"),
        )
        val data = AppData(
            settings = paySettings, accounts = accounts + payCards, months = listOf(Month("2026-11"), Month("2026-12")), monthItems = items,
            spendings = listOf(
                Spending("s1", "2026-10-18", 5_000, null, PayKind.CARD, "card-a", Owner.A, Person.A, "이용기간 첫날"),
                Spending("s2", "2026-11-17", 10_000, null, PayKind.CARD, "card-a", Owner.A, Person.A, "이용기간 끝날"),
                Spending("s3", "2026-11-18", 20_000, null, PayKind.CARD, "card-a", Owner.A, Person.A, "다음 이용기간"),
                Spending("tv", "2026-11-20", 90_000, null, PayKind.CARD, "card-a", Owner.A, Person.A, "3개월 할부", installmentMonths = 3),
                Spending("b1", "2026-11-21", 7_000, null, PayKind.CARD, "card-b", Owner.B, Person.B, "예진 이용기간 끝날"),
                Spending("b2", "2026-11-22", 8_000, null, PayKind.CARD, "card-b", Owner.B, Person.B, "예진 다음 이용기간"),
            ),
        )
        val dec = data.cardBills("2026-12").associateBy { it.card.id }
        // 12/1 결제 = 10/18~11/17 사용분 + 11/10 에 찍힌 통신비 (11/25 월급으로 낸다)
        assertEquals("2026-12-01", dec.getValue("card-a").dueDate)
        assertEquals(5_000 + 10_000 + 55_000L, dec.getValue("card-a").dueAmount)
        assertEquals(Period("2026-10-18", "2026-11-18", "2026-11-17"), dec.getValue("card-a").usage)
        // 쌓이는 중 = 11/18~12/17: 20,000 + 할부 1회차 30,000 + 12/10 통신비
        assertEquals(20_000 + 30_000 + 55_000L, dec.getValue("card-a").usingAmount)
        // 1/1 결제는 그 금액, 2/1 에는 할부 2회차만
        assertEquals(20_000 + 30_000 + 55_000L, data.cardBills("2027-01").first { it.card.id == "card-a" }.dueAmount)
        assertEquals(30_000, data.cardBills("2027-02").first { it.card.id == "card-a" }.dueAmount)
        // 예진 12/5 결제 = 10/22~11/21 사용분
        assertEquals("2026-12-05", dec.getValue("card-b").dueDate)
        assertEquals(7_000, dec.getValue("card-b").dueAmount)
        assertEquals(8_000, dec.getValue("card-b").usingAmount)
        // 29~31일 시작 이용기간: 그 날이 없는 달은 말일부터 (31일 시작 → 12월 기간 11/30~12/30, 3월 기간 2/28~3/30)
        assertEquals(Period("2026-11-30", "2026-12-31", "2026-12-30"), dayCycle(31).period("2026-12"))
        assertEquals(Period("2027-02-28", "2027-03-31", "2027-03-30"), dayCycle(31).period("2027-03"))
        assertEquals("2026-12", dayCycle(31).monthOf("2026-11-30"))
        assertEquals("2026-11", dayCycle(31).monthOf("2026-11-29"))
        assertEquals("2027-03", dayCycle(30).monthOf("2027-02-28"))
        assertEquals(Period("2026-10-29", "2026-11-29", "2026-11-28"), dayCycle(29).period("2026-11"))
        // 이용기간을 비우면 예전대로 지난 공동 달(11/1~11/30) 사용분
        val legacy = data.copy(accounts = accounts + payCards.map { it.copy(usageStart = null) }).cardBills("2026-12").first { it.card.id == "card-a" }
        assertEquals(10_000 + 20_000 + 30_000 + 55_000L, legacy.dueAmount)
    }
    @Test fun partner_pays_my_item_then_I_move_it_on() {
        // 현빈 보험(나가는 곳: 고정비 통장)을 예진이 낸다: 예진 월급통장 → 현빈 월급통장은 예진의 이체,
        // 현빈 월급통장 → 고정비 통장은 현빈의 이체 (월급통장에서 바로 나가는 항목이면 뒤쪽은 없다)
        val ins = nov[3].copy(accountId = "acc-fixed", fundedBy = Person.B)
        val plan = transfersOf(settings, month, listOf(ins), accounts)
        val byId = plan.transfers.associateBy { it.id }
        assertEquals(setOf("acc-b>acc-a", "acc-a>acc-fixed"), byId.keys)
        assertEquals(Person.B, byId.getValue("acc-b>acc-a").person)
        assertEquals(Person.A, byId.getValue("acc-b>acc-a").viaSalaryOf)
        assertEquals(Person.A, byId.getValue("acc-a>acc-fixed").person)
        assertNull(byId.getValue("acc-a>acc-fixed").viaSalaryOf)
        assertEquals(42_000L, byId.getValue("acc-a>acc-fixed").amount)
        // 주인의 월급통장을 모르면 예진의 이체는 도착을 모르는 줄로 남는다
        val none = transfersOf(settings.copy(salaryAccountA = null), month, listOf(ins), accounts)
        val leg = none.transfers.single { it.person == Person.B }
        assertNull(leg.to)
        assertEquals(Person.A, leg.viaSalaryOf)
        // 공동 항목을 한 사람이 내는 건 그대로 그 사람 월급통장 → 나가는 곳
        val joint = nov[0].copy(fundedBy = Person.B)
        assertEquals(listOf("acc-b>acc-fixed"), transfersOf(settings, month, listOf(joint), accounts).transfers.map { it.id })
    }

    @Test fun second_source_splits_by_person() {
        // 비율로 나누는 공동 월세: 현빈 몫은 고정비 통장, 예진 몫은 공동 생활비통장으로 (B 몫의 나가는 곳을 따로 정했다)
        val rent = nov[0].copy(methodB = Method.ACCOUNT_AUTO, accountIdB = "acc-joint")
        val plan = transfersOf(settings, month, listOf(rent), accounts)
        val byId = plan.transfers.associateBy { it.id }
        assertEquals(setOf("acc-a>acc-fixed", "acc-b>acc-joint"), byId.keys)
        assertEquals(550_000L, byId.getValue("acc-a>acc-fixed").amount)
        assertEquals(550_000L, byId.getValue("acc-b>acc-joint").amount)
        assertEquals(PaySource(Method.ACCOUNT_AUTO, null, "acc-joint"), rent.sourceFor(Person.B))
        assertEquals(PaySource(Method.ACCOUNT_AUTO, null, "acc-fixed"), rent.sourceFor(Person.A))
        // methodB 가 비면 예전대로 하나로 두 몫
        assertEquals(setOf("acc-a>acc-fixed", "acc-b>acc-fixed"), transfersOf(settings, month, listOf(nov[0]), accounts).transfers.map { it.id }.toSet())
        // 누가 낼지를 정한 항목은 그 사람의 곳(위 칸)만 쓴다
        assertEquals(listOf("acc-b>acc-fixed"), transfersOf(settings, month, listOf(nov[0].copy(fundedBy = Person.B)), accounts).transfers.map { it.id })
    }

    @Test fun second_card_gets_only_its_share() {
        // 통신비를 공동 카드(현빈 몫)와 예진 카드(예진 몫)로 나눠 낸다 → 카드값도 몫만큼씩
        val cards = accounts + Account("card-b", "예진 카드", AccountKind.CARD, Owner.B, billingAccountId = "acc-b", payDay = 5)
        val phone = nov[1].copy(methodB = Method.CARD_AUTO, cardIdB = "card-b")
        val data = AppData(settings = settings, accounts = cards, months = listOf(month), monthItems = listOf(phone))
        val (a, b) = split(98_001, ratioA(settings, month, listOf(phone)))
        val bills = data.cardBills("2026-12").associateBy { it.card.id }
        assertEquals(a, bills.getValue("card-joint").dueAmount)
        assertEquals(b, bills.getValue("card-b").dueAmount)
        // 예진 몫은 예진 카드의 결제 통장(예진 월급통장)으로 가니 옮길 돈이 없다
        val t = transfersOf(settings, month, listOf(phone), cards).transfers
        assertEquals(setOf("acc-a>acc-joint"), t.map { it.id }.toSet())
    }

    @Test fun fixed_items_leave_the_pay_check() {
        // 고정비는 납부 확인 대신 월급날 '옮길 돈'으로 챙긴다 — 체크 화면 '납입'에는 저축만
        assertTrue(!paysOnCheck(nov[0]))
        assertTrue(needsPayCheck(nov[0])) // 달력의 납부 표시는 그대로
        assertTrue(paysOnCheck(item("sv", Group.SAVING, 100_000, Owner.A, Method.ACCOUNT_AUTO, "acc-a")))
        assertTrue(!paysOnCheck(item("sv2", Group.SAVING, 100_000, Owner.A, Method.MANUAL, "acc-a")))
    }

    @Test fun snapshot_keeps_second_source() {
        val plan = PlanItem(
            id = "p1", group = Group.FIXED, name = "월세", amount = 1_000_000, payer = Owner.JOINT, accountId = "acc-fixed",
            method = Method.ACCOUNT_AUTO, methodB = Method.ACCOUNT_AUTO, accountIdB = "acc-joint",
        )
        val i = snapshotItems("2026-12", listOf(plan)).single()
        assertEquals(Method.ACCOUNT_AUTO, i.methodB)
        assertEquals("acc-joint", i.accountIdB)
        assertNull(i.cardIdB)
    }
    @Test fun leftover_second_source_is_ignored_when_one_person_pays() {
        // 누가 낼지를 정하거나 개인 항목이면 B 몫의 곳이 남아 있어도 쓰지 않는다 (DB CHECK 와 같다)
        val stale = nov[0].copy(methodB = Method.ACCOUNT_AUTO, accountIdB = "acc-joint")
        val funded = stale.copy(fundedBy = Person.B)
        assertEquals(listOf("acc-b>acc-fixed"), transfersOf(settings, month, listOf(funded), accounts).transfers.map { it.id })
        assertEquals(PaySource(Method.ACCOUNT_AUTO, null, "acc-fixed"), funded.sourceFor(Person.B))
        val personal = nov[3].copy(methodB = Method.ACCOUNT_AUTO, accountIdB = "acc-joint")
        assertTrue(transfersOf(settings, month, listOf(personal), accounts).transfers.isEmpty()) // 현빈 월급통장에서 바로 나가는 개인 항목
    }

    // 웹 plan-flows.test.mjs · month-start.test.mjs 와 같은 자료: 현빈 25일 360만, 예진 10일 240만, 60 : 40
    private val flowSettings = Settings(
        nameA = "현빈", nameB = "예진", salaryA = 3_600_000, salaryB = 2_400_000, salaryAccountA = "a-pay", salaryAccountB = "b-pay",
        ratioA = 60, cycleStart = 1, payday = 25, paydayA = 25, paydayB = 10, paydayNextA = true, paydayNextB = false,
    )
    private val flowAccounts = listOf("a-pay" to Owner.A, "b-pay" to Owner.B, "a-auto" to Owner.A, "b-auto" to Owner.B, "fixed" to Owner.JOINT, "emergency" to Owner.JOINT)
        .map { (id, owner) -> Account(id, id, AccountKind.BANK, owner) }
    private val flowPlan = listOf(
        PlanItem("rent", Group.FIXED, "월세", 1_100_000, Owner.JOINT, "fixed", Method.MANUAL, dueDay = 25),
        PlanItem("ins-b", Group.FIXED, "예진 보험", 170_000, Owner.B, "b-auto", Method.MANUAL, dueDay = 20),
        PlanItem("loan-b", Group.FIXED, "예진 학자금", 330_000, Owner.B, "b-auto", Method.MANUAL, dueDay = 15),
        PlanItem("save-b", Group.SAVING, "예진 적금", 500_000, Owner.B, "b-auto", Method.MANUAL, goalAmount = 10_000_000, goalStart = 5_000_000),
    )
    private fun flowData(mode: SplitMode = SplitMode.FIXED, patch: Map<String, (MonthItem) -> MonthItem> = emptyMap()): AppData {
        val months = listOf("2027-01", "2027-02")
        return AppData(
            settings = flowSettings.copy(splitMode = mode), accounts = flowAccounts, planItems = flowPlan,
            months = months.map { Month(it, incomeA = 3_600_000, incomeB = 2_400_000, createdAt = it) },
            monthItems = months.flatMap { m -> snapshotItems(m, flowPlan).map { patch[it.id]?.invoke(it) ?: it } },
        )
    }
    private fun AppData.leftOf(month: String) = lanes(settings, monthRow(month), itemsOf(month), flowsOf(month)).map { it.left }

    @Test fun repaying_restores_what_the_owner_would_have_paid() {
        for (mode in SplitMode.entries) {
            val base = flowData(mode)
            val sameMonth = flowData(mode, mapOf("2027-01:ins-b" to { it.copy(fundedBy = Person.A, repayIn = 0) }))
            assertEquals(base.leftOf("2027-01"), sameMonth.leftOf("2027-01"))
            val nextMonth = flowData(mode, mapOf("2027-01:ins-b" to { it.copy(fundedBy = Person.A, repayIn = 1) }))
            for (p in 0..1) assertEquals(base.leftOf("2027-01")[p] + base.leftOf("2027-02")[p], nextMonth.leftOf("2027-01")[p] + nextMonth.leftOf("2027-02")[p])
            assertEquals(170_000, nextMonth.leftOf("2027-01")[1] - base.leftOf("2027-01")[1])
        }
    }

    @Test fun repay_moves_between_salary_accounts() {
        val cover = mapOf<String, (MonthItem) -> MonthItem>("2027-01:ins-b" to { it.copy(fundedBy = Person.A, repayIn = 1) })
        assertEquals(
            listOf(Move("m:2027-02:r:2027-01:ins-b", MoveKind.REPAY, Person.B, "b-pay", "a-pay", 170_000, "예진 보험")),
            flowData(patch = cover).movesOf("2027-02"),
        )
        // 그냥 내주거나, 낼 사람을 되돌리면 갚을 돈이 없다
        assertTrue(flowData(patch = mapOf("2027-01:ins-b" to { it.copy(fundedBy = Person.A) })).movesOf("2027-02").isEmpty())
        assertTrue(flowData(patch = mapOf("2027-01:ins-b" to { it.copy(repayIn = 1) })).movesOf("2027-02").isEmpty())
    }

    @Test fun inflows_raise_only_the_receiver_and_withdrawals_lower_the_goal_once_checked() {
        val base = flowData()
        val out = MonthInflow("in-1", "2027-01", Person.B, InflowKind.WITHDRAW, 300_000, "비상금", "emergency", "save-b")
        val data = base.copy(monthInflows = listOf(out))
        assertEquals(listOf(0L, 300_000L), data.leftOf("2027-01").zip(base.leftOf("2027-01")) { x, y -> x - y })
        val goal = flowPlan.last()
        assertEquals(5_000_000, data.goalProgress(goal)!!.saved)
        val checked = data.copy(checks = listOf(Check("m:2027-01:w:in-1", "2027-01", CheckKind.MOVE, 300_000, doneBy = Person.B)))
        assertEquals(4_700_000, checked.goalProgress(goal)!!.saved)
    }

    @Test fun stashed_money_does_not_move_the_ratio() {
        val data = flowData()
        val m = data.monthRow("2027-01")
        val items = data.itemsOf("2027-01")
        val saving = items.first { it.planItemId == "save-b" }.copy(id = "2027-01:stash-1", planItemId = null, amount = 500_000)
        val residual = data.settings.copy(splitMode = SplitMode.RESIDUAL)
        assertEquals(ratioA(residual, m, items), ratioA(residual, m, items + saving))
        assertTrue(ratioA(residual, m, items) != ratioA(residual, m, items + saving.copy(id = "2027-01:once")))
    }

    @Test fun early_dues_split_the_transfer_until_it_was_checked_whole() {
        val today = "2026-12-24"
        val data = flowData(patch = mapOf("2027-01:loan-b" to { it.copy(dueDay = 5) }))
        fun AppData.steps(day: String = today) = transferSteps("2027-01", day).filter { it.transfer.to == "b-auto" }.map { it.id to it.transfer.amount }
        val parted = listOf("m:2027-01:e:b-pay>b-auto" to 330_000L, "t:2027-01:b-pay>b-auto" to 670_000L)
        val whole = listOf("t:2027-01:b-pay>b-auto" to 1_000_000L)
        assertEquals(parted, data.steps())
        assertEquals(whole, data.steps("2027-03-02"))
        val check = Check("t:2027-01:b-pay>b-auto", "2027-01", CheckKind.TRANSFER, 1_000_000, doneBy = Person.B)
        assertEquals(whole, data.copy(checks = listOf(check)).steps())
        assertEquals(parted, data.copy(checks = listOf(check.copy(amount = 670_000))).steps())
    }

    @Test fun early_check_survives_when_the_rest_is_skipped() {
        val check = Check("m:2027-01:e:b-pay>b-auto", "2027-01", CheckKind.MOVE, 330_000, doneBy = Person.B)
        val data = flowData(patch = mapOf("2027-01:loan-b" to { it.copy(dueDay = 5) }))
        val others = data.transferSteps("2027-01", "2026-12-24").first { it.id == "t:2027-01:b-pay>b-auto" }.transfer.parts.map { it.item.id }
        val left = data.copy(monthItems = data.monthItems.filter { it.id !in others }, checks = listOf(check))
        assertEquals(listOf(check.id to 330_000L), left.transferSteps("2027-01", "2026-12-24").filter { it.transfer.to == "b-auto" }.map { it.id to it.transfer.amount })
    }

    @Test fun repay_skips_a_missing_month_and_a_shared_salary_account() {
        val cover = mapOf<String, (MonthItem) -> MonthItem>("2027-01:ins-b" to { it.copy(fundedBy = Person.A, repayIn = 1) })
        val data = flowData(patch = cover)
        val gap = data.copy(months = data.months.map { if (it.id == "2027-02") it.copy(id = "2027-03") else it })
        assertEquals(listOf(170_000L), gap.movesOf("2027-03").map { it.amount })
        assertTrue(data.copy(settings = data.settings.copy(salaryAccountB = data.settings.salaryAccountA)).movesOf("2027-02").isEmpty())
    }

    @Test fun month_only_changes_do_not_carry_over() {
        val data = flowData(patch = mapOf("2027-02:rent" to { it.copy(amount = 1, fundedBy = Person.A) }, "2027-02:save-b" to { it.copy(skipped = true) }))
        assertEquals(listOf("rent", "ins-b", "loan-b"), data.itemsOf("2027-02").map { it.planItemId })
        assertEquals(snapshotItems("2027-03", flowPlan), data.startItems("2027-02", "2027-03"))
        // 예전 방식으로 지운 항목은 되살리지 않는다
        val removed = data.copy(monthItems = data.monthItems.filter { it.id != "2027-02:save-b" }, planItems = flowPlan.map { it.copy(createdAt = "2026-01-01") })
        assertTrue(removed.startItems("2027-02", "2027-03").none { it.planItemId == "save-b" })
    }
}
