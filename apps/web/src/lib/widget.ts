// 홈 화면 위젯에 달력 요약과 함께 넘기는 보낼 것과 쓸 수 있는 돈 (폰 쪽은 apps/mobile core calendar/WidgetMoney.kt).
// 위젯은 앱을 열지 않은 날에도 그리므로 "오늘까지"나 하루 몫처럼 날마다 달라지는 값은 넘기지 않고, 폰이 오늘 날짜로 계산할 재료만 넘긴다.

import type { Data, Owner, Person } from "./types";
import { budgetStatus } from "./calc";
import { checkGroups, isMore, sendTitle } from "./check";
import { numKo } from "./format";
import { waiting, type Task } from "./tasks";

/** 내가 보낼 것 — t 어디로, n 금액 글, d 기한(없으면 null), f 이날부터 보낼 수 있다(지금이면 null) */
interface WidgetSend {
  t: string;
  n: string;
  d: string | null;
  f: string | null;
}

/** 예산 하나 — b 예산, s 쓴 돈, a 쓸 수 있는 돈(일정에 남겨 둔 돈을 뺀), e 마지막 날 */
interface WidgetBudget {
  b: number;
  s: number;
  a: number;
  e: string;
}

export interface WidgetExtra {
  send: WidgetSend[];
  money: { joint: WidgetBudget; me: WidgetBudget };
}

const MAX_SEND = 20;

export function widgetExtra(data: Data, me: Person, today: string, month: string, tasks: Task[]): WidgetExtra {
  const g = checkGroups(tasks, me, today);
  const budget = (owner: Owner): WidgetBudget => {
    const st = budgetStatus(data, month, owner, today);
    return { b: st.budget, s: st.spent, a: st.available, e: st.period.last };
  };
  return {
    send: [...g.now, ...g.later].slice(0, MAX_SEND).map((t) => ({
      t: t.route?.to && t.to && !t.pull ? t.to : sendTitle(t, data, today),
      n: `${numKo(t.amount)}원`,
      // 월급날보다 이른 기한은 월급날로 말한다 (check.ts sendWhen 과 같다)
      d: isMore(t) ? null : !t.early && t.payday && t.due && t.due < t.payday ? t.payday : t.due,
      f: waiting(t, today) ? t.payday! : null,
    })),
    money: { joint: budget("joint"), me: budget(me) },
  };
}
