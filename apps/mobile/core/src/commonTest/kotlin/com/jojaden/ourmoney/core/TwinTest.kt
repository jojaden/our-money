package com.jojaden.ourmoney.core

import com.jojaden.ourmoney.core.notice.Payment
import com.jojaden.ourmoney.core.notice.PaymentKind
import com.jojaden.ourmoney.core.notice.SeenPayment
import com.jojaden.ourmoney.core.notice.mergeTwin
import com.jojaden.ourmoney.core.notice.twinOf
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertNotNull
import kotlin.test.assertNull

class TwinTest {
    private val pay = SeenPayment(setOf("pay"), cancel = false, amount = 12_000, last4 = null, at = 100_000)
    private fun card(amount: Long = 12_000, last4: String? = "0000", kind: PaymentKind = PaymentKind.APPROVE) =
        Payment(kind, amount, "네이버페이", last4, 1)

    @Test
    fun same_payment_from_two_apps_within_30_seconds() {
        assertNotNull(twinOf(card(), "card", 130_000, listOf(pay)))
        assertNotNull(twinOf(card(), "card", 70_000, listOf(pay)))
        assertNull(twinOf(card(), "card", 130_001, listOf(pay)))
    }

    @Test
    fun different_payments_stay_apart() {
        assertNull(twinOf(card(amount = 12_100), "card", 100_000, listOf(pay)))
        assertNull(twinOf(card(), "pay", 101_000, listOf(pay)))
        assertNull(twinOf(card(kind = PaymentKind.CANCEL), "card", 101_000, listOf(pay)))
        assertNull(twinOf(card(), "card", 101_000, listOf(pay.copy(last4 = "1111"))))
        assertNull(twinOf(card(kind = PaymentKind.WITHDRAW), "bank", 101_000, listOf(pay)))
    }

    @Test
    fun two_purchases_pair_one_to_one() {
        val first = pay.copy(apps = setOf("pay", "card"))
        val second = pay.copy(at = 105_000)
        assertEquals(second, twinOf(card(), "card", 106_000, listOf(first, second)))
    }

    @Test
    fun merge_fills_the_blanks() {
        val a = card()
        val b = Payment(PaymentKind.APPROVE, 12_000, "가상서점", null, 3)
        for (m in listOf(mergeTwin(a, b), mergeTwin(b, a))) {
            assertEquals("가상서점", m.counterpart)
            assertEquals("0000", m.last4)
            assertEquals(3, m.months)
        }
        assertEquals("네이버페이 가상서점", mergeTwin(a.copy(counterpart = "네이버페이 가상서점"), a).counterpart)
        assertEquals("네이버페이", mergeTwin(a, a).counterpart)
    }
}
