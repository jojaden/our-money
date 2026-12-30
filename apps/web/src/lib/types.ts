// 데이터 모델. 테이블 이름과 컬럼은 supabase/schema.sql 과 1:1로 맞춘다.

export type Person = "a" | "b";
export type Owner = Person | "joint";

export type Group = "fixed" | "living" | "allowance" | "saving";

/** 돈이 실제로 나가는 방식 */
export type Method = "card_auto" | "account_auto" | "manual" | "cash";

/** 지출 한 건의 결제수단 */
export type PayKind = "card" | "cash" | "transfer";

export type AccountKind = "bank" | "card";

/**
 * 서버(트리거)가 채우는 칸 — supabase/migrations/004.
 * rev 는 읽은 그대로 돌려보내야 한다: 그사이 다른 폰이 고쳤으면 서버가 저장을 거절한다(충돌).
 */
export interface Meta {
  rev?: number;
  created_at?: string;
  created_by?: Person | null;
  updated_at?: string;
  updated_by?: Person | null;
}

export interface Settings extends Meta {
  id: 1;
  name_a: string;
  name_b: string;
  salary_a: number;
  salary_b: number;
  salary_account_a: string | null;
  salary_account_b: string | null;
  /** fixed: ratio_a 고정 / income: 그달 소득 비율 / residual: 그달 소득에서 개인 고정비·저축을 뺀 남는 돈 비율 (migrations/022) */
  split_mode: "fixed" | "income" | "residual";
  /** A가 공동비용을 부담하는 비율 (0~100) */
  ratio_a: number;
  /** 가계부 한 달의 시작일 (1~28). 25면 11월 = 10/25 ~ 11/24. 공동 생활비·정산·플랜 달은 이 기준 */
  cycle_start: number;
  /** 사람별 한 달 시작일 (1~28, migrations/017). 용돈·내 지출은 이 기준. 비우면 공동 기준 — cycleOf() 로 읽는다 */
  cycle_start_a?: number | null;
  cycle_start_b?: number | null;
  /** 월급날이 쉬는 날(주말·공휴일)이면 앞 영업일에 들어오는가 (migrations/018, 비우면 그렇다. 끄면 정한 날짜 그대로) — holidayShiftOf() 로 읽는다 */
  payday_holiday_a?: boolean | null;
  payday_holiday_b?: boolean | null;
  /**
   * 그 사람의 월급이 어느 달 플랜에 드는가 (migrations/023): true 면 다음 달(25일 월급 → 다음 달 카드값·고정비를 낸다),
   * false 면 받은 달. 정하면 용돈도 월급날부터 다음 월급 전날까지 센다. 비우면 예전대로 공동 기간 안의 월급날 — paydayNextOf() 로 읽는다
   */
  payday_next_a?: boolean | null;
  payday_next_b?: boolean | null;
  /** 예전 공통 월급날 (v0.1). 사람별 월급날이 없을 때(migrations/006 전)만 쓴다 — paydayOf() 로 읽는다 */
  payday: number;
  /** 사람별 월급날 (1~31, 그달에 없는 날이면 말일) */
  payday_a?: number;
  payday_b?: number;
  /**
   * 결혼 준비를 화면에 보일까 (migrations/031). 꺼도 적은 것은 남는다.
   * 칸이 없으면(undefined) 031 전 DB 라 쓸 수 없다 — weddingReady() 로 읽는다. defaultSettings 에 넣지 않는다
   */
  wedding_on?: boolean;
  wedding_date?: string | null;
  /** 결혼 준비로 모아 둔 돈 */
  wedding_saved?: number | null;
}

export interface Account extends Meta {
  id: string;
  name: string;
  kind: AccountKind;
  owner: Owner;
  /** 은행·카드사 이름 */
  institution: string;
  /** 카드: 결제 대금이 빠져나가는 계좌 */
  billing_account_id: string | null;
  /** 카드: 결제일 */
  pay_day: number | null;
  /** 카드: 이용기간 시작일 (1~31, migrations/023, 그 날이 없는 달은 말일). 18 이면 18일 ~ 다음 달 17일 사용분을 그 뒤 첫 결제일에 낸다. 비우면 지난 공동 달 사용분 */
  usage_start?: number | null;
  sort: number;
  archived: boolean;
  /** 카드 번호 끝 4자리 — 카드 알림 자동 기록에서 카드를 찾을 때 */
  last4?: string | null;
  /** 통장 계좌번호 (선택, migrations/024) — 숫자·하이픈·빈칸 30자까지, 적힌 그대로 보여 준다. 024 전 DB 에서 받아 온 통장에는 칸이 없다 */
  account_no?: string | null;
  note?: string;
  /** 지갑 카드 그림 색 (migrations/008, 카드만). 비면 이번 달 쓴 버킷 색 */
  color?: PassColor | null;
}

/** 지갑에서 고르는 카드 색 — tokens.json 의 pass-* 와 DB CHECK(migrations/008) 이 같은 목록 */
export const PASS_COLORS = ["black", "silver", "gold", "rose", "red", "green", "blue", "purple"] as const;
export type PassColor = (typeof PASS_COLORS)[number];
export const PASS_COLOR_LABEL: Record<PassColor, string> = { black: "검정", silver: "은색", gold: "금색", rose: "분홍", red: "빨강", green: "초록", blue: "파랑", purple: "보라" };

interface ItemFields extends Meta {
  group: Group;
  name: string;
  amount: number;
  /** 누구 돈에서 나가는가 */
  payer: Owner;
  /** 이 돈이 있어야 하는 계좌 (카드 결제면 비워두고 카드의 결제계좌를 쓴다) */
  account_id: string | null;
  method: Method;
  card_id: string | null;
  due_day: number | null;
  sort: number;
  note: string;
  /**
   * 공동 항목을 나눠 낼 때 두 사람 몫을 묶는 값 (migrations/016). 묶인 두 줄은 payer 가 a·b 이고
   * 줄마다 금액·나가는 곳·납부 확인을 따로 가진다. 화면은 두 줄을 공동 항목 하나로 보여 준다 — pairOf()
   */
  pair_id?: string | null;
  /**
   * 누구 월급에서 내는가 (migrations/025). 비우면 payer 그대로 — 공동이면 비율로 나누고 개인이면 그 사람이 낸다.
   * 정하면 그 사람이 다 낸다(공동 월세를 A 가, A 의 휴대폰 요금을 B 가). 나눠 낸 두 줄에는 쓰지 않는다 — fundOf().
   * 025 전 DB 에서 받아 온 줄에는 칸이 없다(undefined)
   */
  funded_by?: Person | null;
  /**
   * 상대가 대신 낸 개인 항목을 주인이 언제 갚는가 (migrations/030): 0 같은 플랜 달, 1 다음 플랜 달의 주인 월급날.
   * 비우면 그냥 내주기. funded_by 가 상대일 때만 쓴다 — repaysOf(). 030 전 DB 의 줄에는 칸이 없다(undefined)
   */
  repay_in?: 0 | 1 | null;
  /**
   * 비율로 나누는 공동 항목(공동 · 누가 낼지 비움 · 나눠 내기 아님)에서 B 몫이 나가는 곳 (migrations/027).
   * method_b 가 비면 위 method·card_id·account_id 하나가 두 사람 몫 모두의 나가는 곳이다. 정하면 위 값은 A 몫 — sourceFor().
   * 027 전 DB 에서 받아 온 줄에는 칸이 없다(undefined)
   */
  method_b?: Method | null;
  card_id_b?: string | null;
  account_id_b?: string | null;
  /**
   * 받는 곳 (migrations/020): 지갑의 내 통장 또는 글(받는 사람·은행·계좌번호). 둘 중 하나만 쓴다.
   * 화면에만 보이고 이체 계산(account_id 기준)에는 쓰지 않는다 — payeeOf()
   */
  to_account_id?: string | null;
  to_name?: string;
}

/** 매달 반복되는 플랜 항목 (템플릿) */
export interface PlanItem extends ItemFields {
  id: string;
  active: boolean;
  /** 저축 목표 */
  goal_amount: number | null;
  goal_start: number | null;
  /** 이 달(YYYY-MM)부터 / 이 달까지만 — 대출·할부처럼 끝이 있는 항목 */
  start_month?: string | null;
  end_month?: string | null;
}

export interface Month extends Meta {
  /** YYYY-MM */
  id: string;
  income_a: number;
  income_b: number;
  extra_income: number;
  extra_note: string;
  created_at: string;
  note?: string;
  /** 그달을 마감한 시각 */
  closed_at?: string | null;
  favorite_a?: string | null;
  favorite_b?: string | null;
}

/** 그달에 고정된 플랜 항목 */
export interface MonthItem extends ItemFields {
  /** `${month}:${plan_item_id}` */
  id: string;
  month: string;
  plan_item_id: string | null;
  /** 이번 달만 쉰다 (migrations/030): 줄은 남기고 계산에서 뺀다 — itemsOf() 가 거른다. 다음 달에는 원래 플랜대로 */
  skipped?: boolean;
  paid: boolean;
  paid_at: string | null;
  paid_by: Person | null;
  /** 실제로 나간 금액 (플랜 금액과 다를 때) */
  paid_amount?: number | null;
}

/** 월급 말고 그 사람에게 들어온 돈 (migrations/030). 분담 비율에는 넣지 않고 남는 돈에만 더한다 */
export interface MonthInflow extends Meta {
  id: string;
  month: string;
  person: Person;
  /** extra: 더 들어온 돈(상여금 등) / withdraw: 저축·비상금에서 꺼낸 돈 */
  kind: "extra" | "withdraw";
  amount: number;
  name: string;
  /** withdraw: 꺼낼 통장 */
  account_id: string | null;
  /** withdraw: 모은 돈이 줄어드는 저축 목표 */
  plan_item_id: string | null;
}

export type CheckKind = "transfer" | "card" | "settle" | "event" | "move";

export interface Check {
  /** transfer: `t:${month}:${from}>${to}`  card: `c:${month}:${cardId}`  settle: `s:${month}`  event: `e:${month}:${eventId}@${start}`  move: `m:${month}:${r|w|e}:${id}` (갚기·꺼내기·미리 옮기기) */
  id: string;
  month: string;
  kind: CheckKind;
  amount: number;
  done_at: string;
  done_by: Person;
}

export interface Category extends Meta {
  id: string;
  name: string;
  /** 월 예산 (0이면 미설정) */
  budget: number;
  sort: number;
}

export type SpendingSource = "manual" | "preset" | "notification" | "import";

/** 자동 기록(카드 알림)에서 확실하지 않아 확인이 필요한 칸 — migrations/010 의 CHECK 와 같은 목록 */
export type ReviewField = "card" | "category" | "owner" | "installment" | "merchant" | "duplicate" | "canceled";
export const REVIEW_LABEL: Record<ReviewField, string> = {
  card: "카드",
  category: "분류",
  owner: "누구 돈",
  installment: "할부",
  merchant: "가게 이름",
  duplicate: "중복일 수 있음",
  canceled: "승인 취소 알림",
};

export interface Spending extends Meta {
  id: string;
  /** YYYY-MM-DD */
  date: string;
  amount: number;
  category_id: string | null;
  pay_kind: PayKind;
  /** 카드 또는 계좌 */
  account_id: string | null;
  /** 비용귀속 */
  owner: Owner;
  /** 실제로 결제한 사람 */
  paid_by: Person;
  memo: string;
  created_at: string;
  /** 어떻게 기록됐나: 직접 · 자주 쓰는 지출 · 카드 알림 · 가져오기 */
  source?: SpendingSource;
  tags?: string[];
  /** 할부 개월 (1 = 일시불) */
  installment_months?: number;
  /** 카드 승인번호 — 같은 승인 건이 두 번 기록되지 않게 */
  approval_no?: string | null;
  /** 확인이 필요한 칸 (비면 확인 끝). 사람이 고쳐 저장하면 비운다 */
  review?: ReviewField[];
  /** 명시적으로 연결한 공동 일정 */
  event_id?: string | null;
}

/** 바뀐 기록 한 줄 (supabase/migrations/004 의 history, 트리거가 남긴다). 수정이면 바뀐 칸만 담긴다 */
export interface HistoryRow {
  id: number;
  at: string;
  person: Person | null;
  table_name: string;
  row_id: string | null;
  op: "insert" | "update" | "delete";
  before: Record<string, unknown> | null;
  after: Record<string, unknown> | null;
}

export type Repeat = "none" | "monthly" | "yearly";

/** 콕 찌르기 (supabase/migrations/019) — 한 사람이 상대에게 남기는 짧은 알림. 보낸 사람은 created_by */
export interface Nudge extends Meta {
  id: string;
  to_person: Person;
  /** 어느 가계부 달의 일인지 'YYYY-MM' */
  month: string;
  title: string;
}

/** 달력 일정 (supabase/migrations/011). 하루면 end_date 가 비고, 기간이면 끝 날까지(포함) */
export interface CalEvent extends Meta {
  id: string;
  title: string;
  note: string;
  /** YYYY-MM-DD */
  start_date: string;
  end_date: string | null;
  repeat: Repeat;
  owner: Owner;
  /** D-day 를 센다 */
  dday: boolean;
  /** 기간 동안 알림 모음(종) 맨 위에 고정 */
  pin: boolean;
  /** 며칠 전에 폰 알림 (비면 없음, 0 = 당일) */
  remind_days: number | null;
  /** 낼 돈 (선택) */
  amount: number | null;
  /** 공동 생활비에서 이 일정에 남겨 둘 금액 */
  living_reserve?: number | null;
  /** 체크해서 끝내는 일 (끝낸 기록은 checks 의 event — 반복이면 회차마다) */
  todo: boolean;
  /** 'HH:MM' 24시간. 비면 하루 종일 (기간이면 시작 시간은 첫날, 끝 시간은 끝 날) */
  start_time: string | null;
  end_time: string | null;
}

export const REPEAT_LABEL: Record<Repeat, string> = { none: "안 함", monthly: "매달", yearly: "매년" };

export interface Member {
  email: string;
  person: Person;
}

/** 꾹 눌러 카드를 옮길 수 있는 화면 */
export type ArrangePage = "home" | "plan" | "check" | "ledger";
/** 화면별 카드 이름 순서 (supabase/migrations/015) — 모르는 이름은 무시하고 빠진 카드는 기본 자리에 */
export type CardOrder = Partial<Record<ArrangePage, string[]>>;

/** 로그인한 계정 (supabase/migrations/003_users.sql). 이름·카드 순서는 그 계정 본인만 바꾼다. */
export interface User {
  /** auth.users.id (데모는 `demo-a`) */
  id: string;
  email: string;
  person: Person;
  name: string;
  /** 015 전 DB 에는 없다 */
  card_order?: CardOrder;
}

export type WeddingTiming = "before" | "day" | "after";
export type WeddingSource = "ours" | "gift";

/** 결혼 준비 항목 (migrations/031) */
export interface WeddingItem extends Meta {
  id: string;
  name: string;
  /** 묶음 이름 — 같은 이름끼리 모아 보인다 */
  group_name: string;
  /** 금액이 정해졌는가. 정해졌으면 min 과 max 가 같다 */
  confirmed: boolean;
  amount_min: number;
  amount_max: number;
  /** 인원 × 한 사람 값으로 적은 항목. 곱한 값이 amount_min·max 다 */
  people: number | null;
  unit_price: number | null;
  /** before 식 전 / day 식 당일 / after 식이 끝나고 */
  timing: WeddingTiming;
  /** ours 우리 돈 / gift 축의금 */
  source: WeddingSource;
  /** 예비비: 금액에는 들지만 낼 것으로 세지 않는다 */
  reserve: boolean;
  note: string;
  sort: number;
}

/** 항목을 나눠 내는 한 번 (migrations/031) */
export interface WeddingPayment extends Meta {
  id: string;
  item_id: string;
  /** 계약금·중도금·잔금. 비면 항목 이름으로 보인다 */
  name: string;
  /** 낼 금액. null 은 나머지 전부 — 항목마다 `r:${item_id}` 한 줄뿐이고, 내고 나서도 null 그대로다 */
  amount: number | null;
  due_on: string | null;
  pay_kind: PayKind | null;
  account_id: string | null;
  installment_months: number;
  paid_on: string | null;
  paid_amount: number | null;
  /** 낸 사람. 기록만 하고 정산에 쓰지 않는다 */
  paid_by: Owner | null;
  /** 가계부에서 옮긴 지출. 이어진 지출은 생활비·예산·정산에서 빠진다 */
  spending_id: string | null;
  sort: number;
}

/** 결혼 준비 할 일 — 돈이 들지 않는 것 (migrations/031) */
export interface WeddingTodo extends Meta {
  id: string;
  title: string;
  owner: Owner;
  /** 언제까지. 비우면 날짜 없이 보인다 */
  due_on: string | null;
  done_on: string | null;
  done_by: Person | null;
  sort: number;
}

export interface Data {
  settings: Settings;
  accounts: Account[];
  plan_items: PlanItem[];
  months: Month[];
  month_items: MonthItem[];
  checks: Check[];
  categories: Category[];
  spendings: Spending[];
  users: User[];
  events: CalEvent[];
  nudges: Nudge[];
  month_inflows: MonthInflow[];
  wedding_items: WeddingItem[];
  wedding_payments: WeddingPayment[];
  wedding_todos: WeddingTodo[];
}

export type TableName = Exclude<keyof Data, "settings"> | "settings";

export type Row<T extends TableName> = T extends "settings"
  ? Settings
  : T extends keyof Data
    ? Data[T] extends (infer R)[]
      ? R
      : never
    : never;

export const GROUP_LABEL: Record<Group, string> = {
  fixed: "고정비",
  living: "공동 생활비",
  allowance: "용돈",
  saving: "저축·투자",
};

export const GROUP_ORDER: Group[] = ["fixed", "living", "allowance", "saving"];

export const METHOD_LABEL: Record<Method, string> = {
  card_auto: "카드 자동결제",
  account_auto: "자동이체",
  manual: "직접 이체",
  cash: "현금",
};

export const PAY_KIND_LABEL: Record<PayKind, string> = {
  card: "카드",
  cash: "현금",
  transfer: "계좌이체",
};
