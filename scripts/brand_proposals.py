#!/usr/bin/env python3
"""브랜드·사람 표시 시안 비교 페이지 — 재설계(iOS 16 키트 인용)에서 고를 값을 한 화면에 나란히 그린다.

    python3 scripts/brand_proposals.py   → docs/design-system/proposals/brand.html (커밋하지 않음)

세 시안은 iOS 16 구조(inset grouped 목록, 단색 층, 머티리얼 바, 44 리듬)를 똑같이 쓰고
노랑의 온도·감도, 회색의 온도, 숫자 글꼴, 스위치 색만 다르다. 대비는 여기서 계산해 함께 적는다.
고른 시안의 값은 PR 3 에서 tokens.json 으로 옮긴다.
"""
from __future__ import annotations

import html
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "docs" / "design-system" / "proposals" / "brand.html"
ICONS = ROOT / "apps" / "web" / "node_modules" / "lucide-react" / "dist" / "esm" / "icons"
REL = "../../../apps/web"  # proposals/ 에서 앱 폴더까지

# 사람 색 제안: iOS 시스템 색에서 골라 두 사람이 지금(주황·분홍)보다 멀어지게 한다
PERSON = {"a": "#FF9500", "b": "#32ADE6"}

PROPOSALS = [
    {
        "id": "A", "name": "iOS 그대로",
        "idea": "iOS systemYellow 와 systemGray 를 그대로 쓴다. 노랑은 맑고 중립, 회색은 살짝 차갑다. 숫자는 SF 와 가장 비슷한 Pretendard 고정폭.",
        "figure": "'Pretendard Variable', Pretendard", "switch": "#34C759", "switch_name": "iOS green",
        "light": dict(grouped="#F2F2F7", elevated="#FFFFFF", label1="#000000", label2="#6C6C70", label3="#C4C4C7",
                      fill1="#E9E9EB", fill2="#EEEEEF", line="#C6C6C8", brand="#FFCC00", on_brand="#1C1C1E",
                      brand_ink="#7A5900", brand_soft="#FFF4CC", positive="#1E7B34", negative="#D70015",
                      material="rgba(249,249,249,.94)"),
        "dark": dict(grouped="#000000", elevated="#1C1C1E", label1="#FFFFFF", label2="#98989F", label3="#5A5A5F",
                     fill1="#39393D", fill2="#2C2C2E", line="#38383A", brand="#FFD60A", on_brand="#1C1C1E",
                     brand_ink="#FFD60A", brand_soft="#3A3110", positive="#30D158", negative="#FF453A",
                     material="rgba(22,22,24,.92)"),
    },
    {
        "id": "B", "name": "따뜻한 꿀색",
        "idea": "노랑을 앰버 쪽으로 데우고 채도를 조금 눌러 차분하게. 회색도 따뜻하게 기울인다. 숫자는 지금의 Alan Sans, 스위치도 브랜드 색.",
        "figure": "'Alan Sans', 'Pretendard Variable', Pretendard", "switch": None, "switch_name": "brand",
        "light": dict(grouped="#F5F3EF", elevated="#FFFFFF", label1="#1C1A17", label2="#6B665E", label3="#C9C4BC",
                      fill1="#E8E4DD", fill2="#EFECE6", line="#D9D3CA", brand="#F7B731", on_brand="#2A1E05",
                      brand_ink="#7A4A00", brand_soft="#FDF0D2", positive="#2E7D32", negative="#C62828",
                      material="rgba(250,248,245,.94)"),
        "dark": dict(grouped="#0C0B09", elevated="#1D1B18", label1="#FAF7F2", label2="#A39D93", label3="#5E5950",
                     fill1="#3A3631", fill2="#2C2924", line="#36322C", brand="#FFC247", on_brand="#2A1E05",
                     brand_ink="#FFC247", brand_soft="#3A2C12", positive="#66BB6A", negative="#FF6B60",
                     material="rgba(26,24,21,.92)"),
    },
    {
        "id": "C", "name": "맑은 레몬",
        "idea": "노랑을 차갑고 밝은 레몬으로, 회색은 푸른 기가 도는 차가운 회색으로. 숫자는 SF 비례와 가까운 Inter 고정폭이라 금액이 단단해 보인다.",
        "figure": "Inter, 'Pretendard Variable', Pretendard", "switch": "#34C759", "switch_name": "iOS green",
        "light": dict(grouped="#F0F2F6", elevated="#FFFFFF", label1="#0B0D12", label2="#5F6673", label3="#C2C7D0",
                      fill1="#E4E7EC", fill2="#ECEEF2", line="#CED3DB", brand="#FFE433", on_brand="#1A1A0A",
                      brand_ink="#665A00", brand_soft="#FFF8C2", positive="#187A3D", negative="#D42A2A",
                      material="rgba(246,247,250,.94)"),
        "dark": dict(grouped="#000000", elevated="#181A1F", label1="#F5F7FA", label2="#9AA1AD", label3="#4F5560",
                     fill1="#33363D", fill2="#262930", line="#30333A", brand="#FFE94D", on_brand="#1A1A0A",
                     brand_ink="#FFE94D", brand_soft="#33300F", positive="#3DDC84", negative="#FF5A52",
                     material="rgba(20,22,26,.92)"),
    },
]


def _rgb(hexc: str) -> tuple[float, float, float]:
    h = hexc.lstrip("#")
    return tuple(int(h[i:i + 2], 16) / 255 for i in (0, 2, 4))


def _lum(color: str | tuple[float, float, float]) -> float:
    def ch(c: float) -> float:
        return c / 12.92 if c <= 0.03928 else ((c + 0.055) / 1.055) ** 2.4
    r, g, b = (ch(c) for c in (_rgb(color) if isinstance(color, str) else color))
    return 0.2126 * r + 0.7152 * g + 0.0722 * b


def contrast(fg: str, bg: str | tuple[float, float, float]) -> float:
    a, b = sorted((_lum(fg), _lum(bg)), reverse=True)
    return (a + 0.05) / (b + 0.05)


CHECKS = [  # (이름, 글자, 바탕, 기준)
    ("본문 label-1 / 카드", "label1", "elevated", 4.5),
    ("보조 label-2 / 카드", "label2", "elevated", 4.5),
    ("보조 label-2 / 바탕", "label2", "grouped", 4.5),
    ("글자 tint brand-ink / 카드", "brand_ink", "elevated", 4.5),
    ("노랑 위 글자 on-brand / brand", "on_brand", "brand", 4.5),
    ("tinted 버튼 brand-ink / brand-soft", "brand_ink", "brand_soft", 4.5),
    ("지출 빨강 negative / 카드", "negative", "elevated", 4.5),
    ("수입 초록 positive / 카드", "positive", "elevated", 4.5),
    ("노랑 채움 / 카드 (그래픽 3:1, 미달이면 얇은 막대·선에 brand-ink 테두리)", "brand", "elevated", 3.0),
]


def contrast_table(p: dict) -> str:
    rows = []
    for label, fg, bg, need in CHECKS:
        cells = []
        for theme in ("light", "dark"):
            v = contrast(p[theme][fg], p[theme][bg])
            cells.append(f'<td class="{"ok" if v >= need else "bad"}">{v:.1f}</td>')
        rows.append(f"<tr><th>{label}</th>{''.join(cells)}<td>{need:g}</td></tr>")
    return '<table class="ct"><tr><th></th><th>라이트</th><th>다크</th><th>기준</th></tr>' + "".join(rows) + "</table>"


def icon(name: str, size: int = 22, sw: float = 2, fill: str = "none") -> str:
    src = (ICONS / f"{name}.mjs").read_text(encoding="utf-8")
    parts = []
    for tag, attrs in re.findall(r'\[\s*"(\w+)",\s*\{([^}]*)\}\s*\]', src):
        kv = [(k, v) for k, v in re.findall(r'(\w+):\s*"([^"]*)"', attrs) if k != "key"]
        parts.append(f"<{tag} " + " ".join(f'{k}="{v}"' for k, v in kv) + "/>")
    return (f'<svg width="{size}" height="{size}" viewBox="0 0 24 24" fill="{fill}" stroke="currentColor" '
            f'stroke-width="{sw}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">{"".join(parts)}</svg>')


SIL = '<circle cx="12" cy="9.2" r="3.6"/><path d="M4.8 20.4c.9-3.7 3.8-5.6 7.2-5.6s6.3 1.9 7.2 5.6z"/>'


def p1(who: str, s: int) -> str:
    """P1 원 안 실루엣(Wanted placeholder 규칙을 사람 색으로). 두 사람은 색으로만 다르다."""
    if who == "joint":
        return f'<span class="pair" style="width:{s * 1.55:.0f}px;height:{s}px">{p1("a", s)}{p1("b", s)}</span>'
    c = PERSON[who]
    return (f'<svg class="pm" width="{s}" height="{s}" viewBox="0 0 24 24"><circle cx="12" cy="12" r="12" fill="{c}" fill-opacity=".18"/>'
            f'<g fill="{c}">{SIL}</g></svg>')


GLYPHS = {  # P2 고를 수 있는 그림 중 일부 (두 톤)
    "해": '<circle cx="12" cy="12" r="5"/><g stroke-width="2" stroke-linecap="round"><path d="M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M5.3 18.7l1.4-1.4M17.3 6.7l1.4-1.4"/></g>',
    "달": '<path d="M15.5 3.5a8.5 8.5 0 1 0 5 13.6A7 7 0 0 1 15.5 3.5z"/>',
    "잎": '<path d="M5 19c0-8 5-13.5 14-14 .4 9-5 14-13 14z"/><path d="M5 19 13 11" stroke-width="1.8" stroke-linecap="round" fill="none"/>',
    "별": '<path d="m12 3 2.6 5.6 6 .7-4.5 4.1 1.2 6L12 16.4 6.7 19.4l1.2-6L3.4 9.3l6-.7z"/>',
    "물결": '<path d="M3 10c3-3 6 3 9 0s6 3 9 0v6c-3 3-6-3-9 0s-6-3-9 0z"/>',
    "구름": '<path d="M7 18a4.5 4.5 0 0 1-.6-9A6 6 0 0 1 18 9.5 4.3 4.3 0 0 1 17.5 18z"/>',
    "지붕": '<path d="M3 11.5 12 4l9 7.5V20H3z"/><rect x="9.5" y="13" width="5" height="7" rx="1" fill="#fff" fill-opacity=".85"/>',
}


def p2(who: str, s: int) -> str:
    """P2 각자 고르는 그림(예: 현빈=해, 예진=달). 공동은 '지붕'."""
    g, c = {"a": ("해", PERSON["a"]), "b": ("달", PERSON["b"]), "joint": ("지붕", "var(--brand)")}[who]
    return (f'<svg class="pm" width="{s}" height="{s}" viewBox="0 0 24 24"><rect width="24" height="24" rx="12" fill="{c}" fill-opacity=".18"/>'
            f'<g transform="translate(4.2 4.2) scale(.65)" fill="{c}" stroke="{c}">{GLYPHS[g]}</g></svg>')


def p3(who: str, s: int) -> str:
    """P3 도형으로 구분: 현빈=원, 예진=둥근 사각, 공동=둘을 겹친 모양. 옆에 이름 글자를 함께 둔다."""
    if who == "a":
        shape = f'<circle cx="12" cy="12" r="10" fill="{PERSON["a"]}"/>'
    elif who == "b":
        shape = f'<rect x="2.5" y="2.5" width="19" height="19" rx="5.5" fill="{PERSON["b"]}"/>'
    else:
        shape = (f'<circle cx="9" cy="12" r="7.5" fill="{PERSON["a"]}"/>'
                 f'<rect x="9" y="4.5" width="13" height="15" rx="4.5" fill="{PERSON["b"]}" fill-opacity=".9"/>')
    return f'<svg class="pm" width="{s}" height="{s}" viewBox="0 0 24 24">{shape}</svg>'


MARKS = [("P1", "원 안 실루엣 + 공동은 겹친 두 원",
          "Wanted 아바타 placeholder 규칙(바탕 옅게, 그림 진하게)을 사람 색으로. 공동은 iOS 연락처 그룹처럼 둘을 겹친다. 두 사람은 색으로만 달라서, 색이 안 보이는 사람을 위해 늘 이름 글자와 함께 써야 한다.", p1),
         ("P2", "각자 고르는 그림 + 공동은 지붕",
          "설정에서 그림 12개 중 하나를 고른다(예: 해·달·잎·별·물결·구름). 공동은 앱 이름의 지붕. 고른 값을 두 기기가 나눠 보려면 DB 열이 하나 필요하다.", p2),
         ("P3", "도형 + 이름",
          "현빈은 원, 예진은 둥근 사각, 공동은 둘을 겹친 모양. 작은 자리에서도 모양이 또렷하고 이름 글자와 함께 쓴다.", p3)]


def logo(file: str, alt: str, size: int = 30) -> str:
    return f'<img class="logo" src="{REL}/public/inst/{file}.png" alt="{alt}" width="{size}" height="{size}">'


def cat_tile(icon_name: str, color: str) -> str:
    return f'<span class="tile" style="background:{color}">{icon(icon_name, 18, 2.2)}</span>'


def row(lead: str, title: str, sub: str, amount: str, neg: bool = True) -> str:
    cls = "amt" if neg else "amt pos"
    return (f'<div class="row">{lead}<div class="rt"><b>{title}</b><small>{sub}</small></div>'
            f'<span class="{cls}">{amount}</span><span class="chev">{icon("chevron-right", 16, 2.4)}</span></div>')


def phone(p: dict, theme: str, mark) -> str:
    c = p[theme]
    sw = p["switch"] or c["brand"]
    style = ";".join(f"--{k.replace('_', '-')}:{v}" for k, v in c.items()) + f";--switch:{sw};--figure:{p['figure']}"
    tabs = [("house", "홈", True), ("layers", "플랜", False), ("list-checks", "체크", False), ("receipt-text", "가계부", False), ("calendar", "달력", False)]
    tabbar = "".join(
        f'<span class="tab{" on" if on else ""}">{icon(n, 24, 2 if not on else 2.3, "var(--brand-soft)" if on else "none")}<i>{t}</i></span>'
        for n, t, on in tabs)
    return f"""
<div class="phone {theme}" style="{style}">
  <div class="nav"><div class="navrow"><span class="lt">12월</span><span class="nav-icons">{icon("bell", 22)}{icon("settings", 22)}</span></div>
    <div class="period">11월 25일 – 12월 24일 · 14일 남음</div></div>
  <div class="group card">
    <div class="eyebrow">남은 공동 생활비 <span class="link">가계부 {icon("chevron-right", 14, 2.4)}</span></div>
    <div class="figure">804,900<span class="won">원</span></div>
    <div class="track"><span style="width:43%"></span></div>
    <div class="foot">1,400,000원 중 595,100원 썼어요 · 43%</div>
    <div class="btns"><span class="btn tinted">나중에</span><span class="btn filled">지출 기록하기</span></div>
  </div>
  <div class="sh"><span>최근 기록</span><span class="link">전체 보기</span></div>
  <div class="dayh"><span>12월 10일 (수)</span><span>−27,800원 · 2건</span></div>
  <div class="group">
    {row(logo("kakaobank", "카카오뱅크"), "편의점", "현빈 용돈 · 카카오뱅크 체크", "−32,500원")}
    {row(cat_tile("shopping-basket", "#34C759"), "과일가게", "장보기 · 현금", "−23,000원")}
    {row(logo("shinhancard", "신한카드"), "커피", "공동 생활비 · 신한카드", "−4,800원")}
    {row(logo("tossbank", "토스뱅크"), "12월 월급", "현빈 · 토스뱅크 급여통장", "+3,800,000원", neg=False)}
  </div>
  <div class="group">
    <div class="row ctl"><span class="who">{mark("a", 24)}</span><div class="rt"><b>현빈 용돈</b><small>남은 돈 246,200원</small></div></div>
    <div class="row ctl"><span class="who">{mark("joint", 24)}</span><div class="rt"><b>결제 알림으로 기록</b></div><span class="switch"><i></i></span></div>
    <div class="row ctl seg-row"><span class="seg"><i class="on">목록</i><i>달력</i><i>분류</i></span></div>
    <div class="row ctl btn-row"><span class="btn gray">닫기</span><span class="btn plain">되돌리기</span></div>
  </div>
  <div class="tabbar">{tabbar}</div>
</div>"""


def swatches(p: dict) -> str:
    keys = ["brand", "brand_ink", "brand_soft", "grouped", "elevated", "label2", "line"]
    out = []
    for theme in ("light", "dark"):
        cells = "".join(f'<span class="sw"><i style="background:{p[theme][k]}"></i><b>{k.replace("_", "-")}</b><code>{p[theme][k]}</code></span>' for k in keys)
        out.append(f'<div class="sws"><em>{"라이트" if theme == "light" else "다크"}</em>{cells}</div>')
    return "".join(out)


def proposal(p: dict, mark) -> str:
    return f"""
<section class="prop">
  <header><h2>시안 {p['id']} · {p['name']}</h2><p>{p['idea']}</p>
    <p class="meta">숫자 글꼴 <b style="font-family:{p['figure']}">1,234,567원</b> · 스위치 켜짐 {p['switch_name']}</p></header>
  <div class="phones">{phone(p, "light", mark)}{phone(p, "dark", mark)}
    <aside>{swatches(p)}<h3>대비 (WCAG)</h3>{contrast_table(p)}</aside></div>
</section>"""


def marks_section() -> str:
    blocks = []
    for pid, title, note, fn in MARKS:
        grid = []
        for theme, bg, fg in (("라이트", "#FFFFFF", "#000"), ("다크", "#1C1C1E", "#FFF")):
            sizes = "".join(
                f'<div class="mk"><span>{fn(w, s)}</span><small>{n} {s}</small></div>'
                for s in (16, 24, 40) for w, n in (("a", "현빈"), ("b", "예진"), ("joint", "공동")))
            ctx = (f'<div class="mctx"><span class="chip">{fn("a", 16)} 현빈</span><span class="chip">{fn("b", 16)} 예진</span>'
                   f'<span class="chip">{fn("joint", 16)} 공동</span></div>')
            grid.append(f'<div class="mgrid" style="background:{bg};color:{fg};--brand:#FFCC00;--elevated:{bg}">{sizes}{ctx}<em>{theme}</em></div>')
        extra = ""
        if pid == "P2":
            extra = '<div class="glyphs">' + "".join(
                f'<span><svg width="28" height="28" viewBox="0 0 24 24"><g fill="#8E8E93" stroke="#8E8E93">{g}</g></svg><small>{n}</small></span>'
                for n, g in GLYPHS.items()) + "</div>"
        blocks.append(f'<div class="mark"><h3>{pid} · {title}</h3><p>{note}</p>{"".join(grid)}{extra}</div>')
    return "".join(blocks)


CSS = """
@font-face{font-family:'Pretendard Variable';src:url('REL/node_modules/pretendard/dist/web/variable/woff2/PretendardVariable.woff2') format('woff2');font-weight:45 920}
@font-face{font-family:'Alan Sans';src:url('REL/public/fonts/alan-sans/alan-sans.woff2') format('woff2');font-weight:300 900}
*{box-sizing:border-box}
body{margin:0;padding:32px 28px 80px;background:#E5E5EA;color:#1C1C1E;font-family:'Pretendard Variable',Pretendard,-apple-system,system-ui,sans-serif;word-break:keep-all}
h1{font-size:30px;margin:0 0 6px} .lead{color:#48484A;max-width:860px;line-height:1.55;margin:0 0 8px}
.prop{background:#F9F9F9;border-radius:20px;padding:24px;margin:28px 0}
.prop header h2{margin:0 0 6px;font-size:24px} .prop header p{margin:0 0 4px;color:#48484A;line-height:1.5}
.meta b{font-size:20px;font-variant-numeric:tabular-nums;color:#1C1C1E}
.phones{display:flex;gap:24px;align-items:flex-start;margin-top:18px;flex-wrap:wrap}
aside{flex:1;min-width:300px}
.sws{display:flex;flex-wrap:wrap;gap:6px;margin-bottom:10px;align-items:center} .sws em{font-style:normal;font-weight:700;width:100%;font-size:13px}
.sw{display:grid;grid-template-columns:22px auto;column-gap:6px;font-size:11px;align-items:center;background:#fff;padding:5px 8px;border-radius:8px}
.sw i{grid-row:span 2;width:22px;height:22px;border-radius:6px;box-shadow:inset 0 0 0 .5px #0003} .sw code{color:#6C6C70}
.ct{border-collapse:collapse;font-size:13px;width:100%;background:#fff;border-radius:10px;overflow:hidden}
.ct th,.ct td{padding:6px 10px;text-align:left;border-bottom:.5px solid #E5E5EA} .ct th{font-weight:500}
.ct td.ok{color:#248A3D;font-weight:700} .ct td.bad{color:#D70015;font-weight:700}

.phone{width:390px;background:var(--grouped);color:var(--label1);border-radius:44px;padding:16px 0 0;overflow:hidden;
  box-shadow:0 0 0 10px #1C1C1E,0 20px 50px #0003;font-size:17px;line-height:22px;position:relative}
.nav{padding:8px 16px 6px} .navrow{display:flex;align-items:center;justify-content:space-between}
.lt{font-size:34px;line-height:41px;font-weight:700;letter-spacing:.2px;font-family:var(--figure)}
.nav-icons{display:flex;gap:18px;color:var(--brand-ink)} .period{font-size:15px;line-height:20px;color:var(--label2)}
.group{background:var(--elevated);border-radius:10px;margin:10px 16px 0;overflow:hidden}
.card{padding:14px 16px 16px}
.eyebrow{display:flex;justify-content:space-between;font-size:15px;color:var(--label2);font-weight:500}
.link{color:var(--brand-ink);display:inline-flex;align-items:center;gap:2px;font-size:15px;font-weight:500}
.figure{font-family:var(--figure);font-size:40px;line-height:46px;font-weight:700;letter-spacing:-.5px;font-variant-numeric:tabular-nums;margin-top:4px}
.won{font-size:24px;font-weight:600;color:var(--label2);margin-left:2px}
.track{height:6px;border-radius:3px;background:var(--fill1);margin:12px 0 8px;overflow:hidden} .track span{display:block;height:100%;background:var(--brand);border-radius:3px}
.foot{font-size:13px;line-height:18px;color:var(--label2)}
.btns{display:flex;gap:8px;margin-top:14px} .btns .btn{flex:1}
.btn{display:inline-flex;align-items:center;justify-content:center;height:50px;border-radius:12px;font-weight:600;font-size:17px;padding:0 16px}
.filled{background:var(--brand);color:var(--on-brand)} .tinted{background:var(--brand-soft);color:var(--brand-ink)}
.gray{background:var(--fill2);color:var(--label1);height:34px;border-radius:999px;font-size:15px} .plain{color:var(--brand-ink);height:34px;font-size:15px}
.sh{display:flex;justify-content:space-between;align-items:baseline;margin:22px 32px 0 32px;font-size:20px;line-height:25px;font-weight:700}
.dayh{display:flex;justify-content:space-between;margin:10px 32px 6px;font-size:13px;color:var(--label2);font-variant-numeric:tabular-nums}
.row{display:flex;align-items:center;gap:12px;min-height:57px;padding:8px 12px 8px 16px;position:relative}
.row+.row::before{content:"";position:absolute;top:0;left:58px;right:0;height:.5px;background:var(--line)}
.row.ctl+.row.ctl::before{left:16px}
.rt{flex:1;display:grid;min-width:0} .rt b{font-weight:500;font-size:17px} .rt small{font-size:13px;line-height:18px;color:var(--label2)}
.amt{font-family:var(--figure);font-weight:600;font-variant-numeric:tabular-nums;font-size:17px} .amt.pos{color:var(--positive)}
.chev{color:var(--label3);display:flex}
.logo{border-radius:7px;flex:none;background:#fff;box-shadow:inset 0 0 0 .5px #0002}
.tile{width:30px;height:30px;border-radius:7px;display:grid;place-items:center;color:#fff;flex:none}
.who{width:30px;display:grid;place-items:center}
.switch{width:51px;height:31px;border-radius:16px;background:var(--switch);position:relative;flex:none}
.switch i{position:absolute;right:2px;top:2px;width:27px;height:27px;border-radius:50%;background:#fff;box-shadow:0 3px 8px #00000026,0 3px 1px #0000000f}
.seg-row{min-height:52px} .seg{display:flex;flex:1;height:32px;background:var(--fill2);border-radius:9px;padding:2px}
.seg i{flex:1;font-style:normal;display:grid;place-items:center;font-size:13px;font-weight:500;border-radius:7px}
.seg i.on{background:var(--elevated);font-weight:600;box-shadow:0 3px 8px #0000001f,0 3px 1px #0000000a}
.dark .seg i.on{background:#636366}
.btn-row{gap:8px;min-height:52px}
.tabbar{margin-top:22px;display:flex;justify-content:space-around;padding:7px 0 30px;background:var(--material);backdrop-filter:blur(20px);border-top:.5px solid var(--line)}
.tab{display:grid;justify-items:center;gap:2px;color:var(--label2);font-size:11px;line-height:12px;font-weight:500} .tab i{font-style:normal}
.tab.on{color:var(--brand-ink)}
.pair{position:relative;display:inline-block} .pair .pm{position:absolute;top:0;box-shadow:0 0 0 1.5px var(--elevated);border-radius:50%;background:var(--elevated)}
.pair .pm:first-child{left:0} .pair .pm:last-child{right:0}

.marks{background:#F9F9F9;border-radius:20px;padding:24px;margin:28px 0}
.mark{margin-bottom:26px} .mark h3{margin:0 0 4px;font-size:20px} .mark p{margin:0 0 10px;color:#48484A;line-height:1.5}
.mgrid{display:inline-grid;grid-template-columns:repeat(9,auto);gap:10px 14px;padding:16px;border-radius:14px;margin:0 12px 12px 0;vertical-align:top;position:relative}
.mgrid em{position:absolute;right:12px;bottom:8px;font-style:normal;font-size:11px;opacity:.6}
.mk{display:grid;justify-items:center;gap:4px} .mk small{font-size:11px;opacity:.7}
.mctx{grid-column:1/-1;display:flex;gap:8px;margin-top:4px}
.chip{display:inline-flex;align-items:center;gap:6px;padding:5px 12px 5px 8px;border-radius:999px;background:#7878801f;font-size:15px;font-weight:500}
.glyphs{display:flex;gap:14px} .glyphs span{display:grid;justify-items:center;gap:2px;font-size:11px;color:#6C6C70}
.note{background:#fff;border-radius:14px;padding:16px 20px;line-height:1.6;color:#3A3A3C;max-width:860px}
"""


def main() -> None:
    body = "".join(proposal(p, p1) for p in PROPOSALS)
    page = f"""<!doctype html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>한지붕 브랜드·사람 표시 시안</title>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Inter:wght@400..800&display=swap">
<style>{CSS.replace("REL", REL)}</style></head><body>
<h1>브랜드 시안 A · B · C</h1>
<p class="lead">세 시안 모두 iOS 16 키트의 구조를 그대로 씁니다: 회색 바탕 위 흰 묶음 목록(radius 10, 좌우 16), 그림자 없는 단색 층, 헤어라인 구분선, 44·57 행, 큰 버튼 50, 머티리얼 탭 바.
다른 것은 <b>노랑의 온도와 감도, 회색의 온도, 숫자 글꼴, 스위치 색</b>뿐입니다. 노랑은 흰 바탕에서 글자로 읽히지 않아서, iOS 의 tint(파랑) 자리를 둘로 나눴습니다: 채움은 노랑(brand), 글자·아이콘 tint 는 진한 노랑(brand-ink).
은행·카드사는 실제 로고, 사람 표시는 아래 P1 로 그렸습니다. 사람 색은 iOS 시스템 색(현빈 주황 {PERSON['a']}, 예진 하늘 {PERSON['b']})으로 바꾸는 제안입니다.</p>
{body}
<section class="marks"><h2>사람 표시 시안 P1 · P2 · P3</h2>
<p class="lead">조건: 세 사람(현빈·예진·공동)이 한눈에 구분되고, 이름 첫 글자 하나로만 구분하지 않으며(두 이름이 같은 글자로 시작할 수 있음), 16px 에서도 알아볼 수 있어야 합니다. 색이 안 보이는 사람을 위해 모양이나 글자로도 구분돼야 해서, 색으로만 다른 P1 은 늘 이름과 함께 씁니다.</p>
{marks_section()}</section>
<div class="note"><b>고를 것</b> — 시안 A·B·C 중 하나(섞어도 됩니다: 예 "A 의 노랑 + B 의 숫자 글꼴"), 사람 표시 P1·P2·P3 중 하나, 사람 색을 바꿀지.
고른 값은 PR 3 에서 <code>tokens.json</code> 으로 옮기고, 그 전 PR 2 는 값은 그대로 둔 채 토큰 구조만 바꿉니다.</div>
</body></html>"""
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(page, encoding="utf-8")
    for p in PROPOSALS:
        fails = [f"{p['id']} {t} {label}" for label, fg, bg, need in CHECKS for t in ("light", "dark") if contrast(p[t][fg], p[t][bg]) < need]
        print(f"시안 {p['id']}: 대비 미달 {len(fails)}건" + ("".join(f"\n  - {f}" for f in fails)))
    print(OUT.relative_to(ROOT))


if __name__ == "__main__":
    main()
