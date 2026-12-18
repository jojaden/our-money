#!/usr/bin/env python3
"""디자인 시스템 미리보기 — docs/design-system 의 토큰과 컴포넌트 미리보기를 한 페이지로 묶는다.

    python3 scripts/design_preview.py          → docs/design-system/index.html 을 브라우저로 연다
    python3 scripts/design_preview.py --check  → 생성물이 tokens.json 과 같은지만 본다 (CI)

돌릴 때마다 tokens.json 에서 아래 생성물을 다시 만든다 (모두 커밋한다):
- apps/web/src/app/tokens.css — 앱이 읽는 CSS 변수. 옛 이름(토큰의 legacy)은 새 이름을 가리키는 별칭으로 둔다
- apps/web/src/lib/tokens.gen.ts — 첫 그림 전 스크립트가 쓰는 테마 바탕색
- apps/web/public/manifest.webmanifest 의 theme_color
- Android: res/values{,-night}/ds_colors.xml(위젯·창 바탕), DsColors.kt(위젯·MainActivity 가 쓰는 색 상수)
위젯과 매니페스트는 CSS 변수를 못 읽어서 값을 옮겨 적어야 하는데, 손으로 옮기면 토큰을 바꿀 때 어긋난다.

components/<이름>/preview.html 은 토큰 CSS 변수(--bg-grouped, --font-display …)를 쓰는 조각이라
그대로 열면 색과 글꼴이 빠진다. tokens.json 을 CSS 변수로 바꿔 조각마다 iframe 에 넣는다.
만든 index.html 은 커밋하지 않는다(.gitignore) — 토큰이나 미리보기를 고치면 다시 돌린다.
"""
import html
import json
import re
import sys
from pathlib import Path
from typing import Optional

from brand_proposals import CHECKS, _rgb, contrast

ROOT = Path(__file__).resolve().parent.parent
DS = ROOT / "docs" / "design-system"
APP_TOKENS = ROOT / "apps" / "web" / "src" / "app" / "tokens.css"
WEB_GEN = ROOT / "apps" / "web" / "src" / "lib" / "tokens.gen.ts"
MANIFEST = ROOT / "apps" / "web" / "public" / "manifest.webmanifest"
ANDROID = ROOT / "apps" / "mobile" / "androidApp" / "src" / "main"
DS_KT = ANDROID / "kotlin" / "com" / "jojaden" / "ourmoney" / "DsColors.kt"
PREVIEW_PUBLIC = "../../apps/web/public"
FAMILIES = ("color", "spacing", "radius", "shadow", "easing", "duration")
REF = re.compile(r"\{([\w-]+)\}")
PROPOSAL_ROLES = {
    "label1": "label-1", "label2": "label-2",
    "grouped": "bg-grouped", "elevated": "bg-elevated",
}
# 노랑 단색 채움은 글자·상태 표식 또는 경계로 판별한다. 그래픽은 실제 윤곽색을 검사한다.
CONTRAST_CHECKS = [
    (PROPOSAL_ROLES.get(fg, fg.replace("_", "-")), PROPOSAL_ROLES.get(bg, bg.replace("_", "-")), need)
    for _, fg, bg, need in CHECKS if (fg, bg) != ("brand", "elevated")
] + [
    ("label-1", "bg-grouped", 4.5),
    ("label-2", "fill-2", 4.5),
    ("positive-ink", "bg-grouped", 4.5),
    ("positive-ink", "fill-2", 4.5),
    ("positive-ink", "positive-soft", 4.5),
    ("negative-ink", "bg-elevated", 4.5),
    ("negative-ink", "bg-grouped", 4.5),
    ("negative-ink", "fill-2", 4.5),
    ("negative-ink", "negative-soft", 4.5),
    ("warning-ink", "warning-soft", 4.5),
    ("on-brand", "brand-press", 4.5),
    ("on-negative", "negative", 4.5),
    ("on-positive", "positive", 4.5),
    ("calendar-saturday", "bg-grouped", 4.5),
    ("control-outline", "bg-elevated", 3),
    ("control-outline", "bg-grouped", 3),
    ("control-outline", "fill-1", 3),
    ("chart-comparison", "bg-elevated", 3),
    ("brand-line", "bg-elevated", 3),
    ("brand-line", "fill-1", 3),
    ("brand-line", "fill-2", 3),
    ("negative", "fill-2", 3),
    ("focus-ring", "bg-grouped", 3),
    ("focus-ring", "bg-elevated", 3),
    ("focus-ring", "fill-2", 3),
    ("focus-ring", "brand-soft", 3),
    ("person-a-ink", "person-a-soft", 3),
    ("person-b-ink", "person-b-soft", 3),
]
MATERIAL_CHECKS = [
    ("label-1", "material-chrome", "bg-grouped", 4.5),
    ("label-2", "material-chrome", "bg-grouped", 4.5),
    ("focus-ring", "material-chrome", "bg-grouped", 3),
    ("label-1", "material-chrome", "bg-elevated", 4.5),
    ("label-2", "material-chrome", "bg-elevated", 4.5),
    ("on-dark", "material-thick", "bg-grouped", 4.5),
    ("toast-action", "material-thick", "bg-elevated", 4.5),
]


def token_decls(tokens: dict) -> list[str]:
    """토큰 → '--이름: 값' 목록. 값 안의 {이름} 은 var(--이름) 으로 바꾼다. 글자 스타일, 옛 이름 별칭이 뒤따른다."""
    out = []
    for fam in FAMILIES:
        for t in tokens[fam]["tokens"]:
            out.append(f"--{t['name']}: " + REF.sub(r"var(--\1)", str(t["value"])))
    out += [f"--font-{k}: {v}" for k, v in tokens["type"]["families"].items()]
    for group in tokens["type"]["groups"]:
        for st in group["styles"]:
            n = st["name"]
            out += [f"--t-{n}-size: {st['fontSize']}", f"--t-{n}-lh: {st['lineHeight']}", f"--t-{n}-weight: {st['fontWeight']}"]
            if "letterSpacing" in st:
                out.append(f"--t-{n}-ls: {st['letterSpacing']}")
    return out + legacy_decls(tokens)


def legacy_decls(tokens: dict) -> list[str]:
    """옛 이름 → 새 이름 별칭. 화면 코드가 새 이름으로 옮겨 가는 동안만 둔다(재설계 마지막 PR 에서 지움)."""
    return [f"--{old}: var(--{t['name']})" for fam in FAMILIES for t in tokens[fam]["tokens"] for old in t.get("legacy", [])]


def text_classes(tokens: dict) -> str:
    """글자 스타일마다 .t-<이름> 한 줄 — 크기·줄 높이·굵기·자간을 --t-<이름>-* 변수에서 읽는다. 화면이 하드코딩 대신 이 클래스를 쓰도록 옮겨 간다."""
    rows = []
    for group in tokens["type"]["groups"]:
        for st in group["styles"]:
            n = st["name"]
            ls = f" letter-spacing: var(--t-{n}-ls);" if "letterSpacing" in st else ""
            rows.append(f".t-{n} {{ font-size: var(--t-{n}-size); line-height: var(--t-{n}-lh); font-weight: var(--t-{n}-weight);{ls} }}\n")
    return "".join(rows)


def font_faces(tokens: dict, prefix: str = "") -> str:
    """같은 자체 호스팅 서체를 앱과 로컬 미리보기에서 읽는다."""
    return "".join(
        f'@font-face {{\n  font-family: "{font["family"]}";\n'
        f'  src: url("{prefix}{font["src"]}") format("woff2");\n'
        f'  font-weight: {font["weight"]};\n  font-style: normal;\n'
        f'  font-display: swap;\n  unicode-range: {font["unicodeRange"]};\n}}\n'
        for font in tokens["type"]["fonts"]
    )


def dark_decls(tokens: dict) -> list[str]:
    """다크 테마에서 바뀌는 토큰만 (토큰의 dark 값). 없는 토큰은 라이트 값을 그대로 쓴다."""
    out = []
    for fam in FAMILIES:
        for t in tokens[fam]["tokens"]:
            if "dark" in t:
                out.append(f"--{t['name']}: " + REF.sub(r"var(--\1)", str(t["dark"])))
    return out


def tokens_css(tokens: dict) -> str:
    """앱이 읽는 tokens.css 본문. 테마는 <html data-theme="light|dark|system"> 이 고른다 (apps/web/src/lib/theme.ts)."""
    body = "".join(f"  {d};\n" for d in token_decls(tokens))
    dark = "".join(f"  {d};\n" for d in dark_decls(tokens))
    dark_in_media = "".join(f"    {d};\n" for d in dark_decls(tokens))
    return ("/* docs/design-system/tokens.json 에서 만든 파일. 손으로 고치지 말고 tokens.json 을 고친 뒤\n"
            "   python3 scripts/design_preview.py 를 돌린다 (CI 가 --check 로 어긋남을 막는다). */\n"
            f"{font_faces(tokens)}"
            f":root {{\n  color-scheme: light;\n{body}}}\n"
            f":root[data-theme=\"dark\"] {{\n  color-scheme: dark;\n{dark}}}\n"
            "@media (prefers-color-scheme: dark) {\n"
            f"  :root[data-theme=\"system\"] {{\n    color-scheme: dark;\n{dark_in_media}  }}\n}}\n"
            f"{text_classes(tokens)}")


def colors(tokens: dict, theme: str) -> dict[str, str]:
    """색 토큰의 실제 값(참조를 끝까지 따라감). 다크 값이 없으면 라이트 값."""
    raw = {t["name"]: t for t in tokens["color"]["tokens"]}

    def value(name: str) -> str:
        t = raw[name]
        v = str(t.get("dark", t["value"]) if theme == "dark" else t["value"])
        m = REF.fullmatch(v)
        return value(m.group(1)) if m else v
    return {n: value(n) for n in raw}


def composite(color: str, behind: str) -> tuple[float, float, float]:
    """CSS의 sRGB 성분에서 실제 뒤 배경 위로 합성한다."""
    if re.fullmatch(r"#[\da-fA-F]{8}", color):
        channels, alpha = _rgb(color[:7]), int(color[7:], 16) / 255
    else:
        match = re.fullmatch(r"rgba\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*,\s*([.\d]+)\s*\)", color)
        if not match:
            return _rgb(color)
        channels = tuple(int(n) / 255 for n in match.groups()[:3])
        alpha = float(match[4])
    return tuple(top * alpha + back * (1 - alpha) for top, back in zip(channels, _rgb(behind)))


def check_contrast(tokens: dict) -> None:
    """최종 테마의 실제 글자·그래픽 대비를 반올림 전에 검사한다."""
    failures = []
    for theme in ("light", "dark"):
        resolved = colors(tokens, theme)
        pairs = [(fg, bg, resolved[bg], need) for fg, bg, need in CONTRAST_CHECKS]
        pairs += [
            (fg, f"{bg} ({behind} 위)", composite(resolved[bg], resolved[behind]), need)
            for fg, bg, behind, need in MATERIAL_CHECKS
        ]
        for fg, bg, base, minimum in pairs:
            measured = contrast(resolved[fg], base)
            if measured < minimum:
                failures.append(f"{theme} {fg} / {bg}: {measured:.6f}:1 (최소 {minimum:g}:1)")
    if failures:
        sys.exit("디자인 토큰 대비 미달\n" + "\n".join(failures))


def argb(hex_color: str) -> Optional[str]:
    """#rrggbb / #rrggbbaa → AARRGGBB (Android). 그라데이션·퍼센트 같은 값은 None."""
    m = re.fullmatch(r"#([0-9a-fA-F]{6})([0-9a-fA-F]{2})?", hex_color)
    return ((m.group(2) or "ff") + m.group(1)).upper() if m else None


def ds_colors_kt(tokens: dict) -> str:
    light, dark = colors(tokens, "light"), colors(tokens, "dark")
    lines = []
    for name in light:
        day, night = argb(light[name]), argb(dark[name])
        if day:
            const = re.sub(r"\W", "_", name.upper())
            lines.append(f"    const val {const}: Long = 0x{day}")
            lines.append(f"    const val {const}_DARK: Long = 0x{night}")
    return ("// docs/design-system/tokens.json 에서 만든 파일. 손으로 고치지 말고 python3 scripts/design_preview.py 를 돌린다.\n"
            "package com.jojaden.ourmoney\n\n/** 디자인 토큰 색(ARGB). 위젯·창은 CSS 변수를 못 읽어서 여기 값을 쓴다. 이름은 토큰 이름, _DARK 는 다크 값. */\n"
            "object DsColors {\n" + "\n".join(lines) + "\n}\n")


def ds_colors_xml(tokens: dict, night: bool) -> str:
    """창 바탕(page)과 위젯 바탕·나눔선. 밤(values-night)에는 다크 값 — 런처가 기기 설정 테마에서 고른다."""
    c = colors(tokens, "dark" if night else "light")
    rows = [("page", c["bg-grouped"]), ("widget_surface", c["bg-elevated"]), ("widget_rule", c["line"])]
    if not night:
        d = colors(tokens, "dark")
        rows += [("widget_surface_light", c["bg-elevated"]), ("widget_surface_dark", d["bg-elevated"]),
                 ("widget_rule_light", c["line"]), ("widget_rule_dark", d["line"])]
    body = "".join(f'    <color name="{n}">#{argb(v)[2:]}</color>\n' for n, v in rows)
    return ("<!-- docs/design-system/tokens.json 에서 만든 파일. 손으로 고치지 말고 python3 scripts/design_preview.py 를 돌린다. -->\n"
            f"<resources>\n{body}</resources>\n")


def tokens_gen_ts(tokens: dict) -> str:
    return ("// docs/design-system/tokens.json 에서 만든 파일. 손으로 고치지 말고 python3 scripts/design_preview.py 를 돌린다.\n"
            "/** 페이지 바탕(bg-grouped) — 첫 그림 전 스크립트와 theme-color 메타가 CSS 를 읽기 전에 쓴다 */\n"
            f'export const THEME_COLOR = {{ light: "{colors(tokens, "light")["bg-grouped"]}", dark: "{colors(tokens, "dark")["bg-grouped"]}" }} as const;\n')


def manifest_text(tokens: dict) -> str:
    text = MANIFEST.read_text(encoding="utf-8")
    return re.sub(r'("theme_color":\s*")[^"]*(")', lambda m: m.group(1) + colors(tokens, "light")["bg-grouped"] + m.group(2), text)


def generated(tokens: dict) -> dict[Path, str]:
    return {
        APP_TOKENS: tokens_css(tokens),
        WEB_GEN: tokens_gen_ts(tokens),
        MANIFEST: manifest_text(tokens),
        DS_KT: ds_colors_kt(tokens),
        ANDROID / "res" / "values" / "ds_colors.xml": ds_colors_xml(tokens, night=False),
        ANDROID / "res" / "values-night" / "ds_colors.xml": ds_colors_xml(tokens, night=True),
    }


def card(path: Path, root: str) -> tuple[str, str]:
    """미리보기 하나 → (묶음 이름, 카드 HTML). 첫 줄 <!-- @dsCard group="…" height=… subtitle="…" --> 을 읽는다."""
    body = path.read_text(encoding="utf-8")
    attr = {k: a or b for k, a, b in re.findall(r'(\w+)=(?:"([^"]*)"|(\d+))', body.split("\n", 1)[0])}
    name = path.parent.name
    doc = f'<!doctype html><html lang="ko"><head><meta charset="utf-8">{preview_font_link()}<style>{root}</style></head><body>{body}</body></html>'
    link = f' · <a href="components/{name}/README.md">규칙</a>' if (path.parent / "README.md").exists() else ""
    return attr.get("group", "표지"), (
        f'<figure><figcaption><b>{name}</b>{link}<span>{html.escape(attr.get("subtitle", ""))}</span></figcaption>'
        f'<iframe title="{name}" loading="lazy" style="height:{int(attr.get("height", 400))}px" srcdoc="{html.escape(doc, quote=True)}"></iframe></figure>'
    )


def swatches(tokens: dict) -> str:
    """색 토큰 견본. 다른 토큰을 가리키는 값은 끝까지 따라가 실제 색을 적는다."""
    colors = {t["name"]: t["value"] for t in tokens["color"]["tokens"]}
    resolve = lambda v: resolve(colors[v[1:-1]]) if v.startswith("{") else v
    return "".join(
        f'<div class="sw"><i style="background:var(--{n})"></i><b>{n}</b><code>{resolve(v)}</code></div>' for n, v in colors.items()
    )


def preview_font_link() -> str:
    return f'<link rel="stylesheet" href="{PREVIEW_PUBLIC}/fonts/pretendard/pretendard.css">'


def main() -> None:
    tokens = json.loads((DS / "tokens.json").read_text(encoding="utf-8"))
    check_contrast(tokens)
    out = generated(tokens)
    if "--check" in sys.argv:
        stale = [p.relative_to(ROOT) for p, text in out.items() if not p.exists() or p.read_text(encoding="utf-8") != text]
        if stale:
            sys.exit("tokens.json 과 다른 생성물: " + ", ".join(map(str, stale)) + " — python3 scripts/design_preview.py 를 돌려 다시 만드세요.")
        print("생성물 = tokens.json")
        return
    for p, text in out.items():
        p.write_text(text, encoding="utf-8")
    root = font_faces(tokens, PREVIEW_PUBLIC) + ":root{" + ";".join(token_decls(tokens)) + "}"
    groups: dict[str, list[str]] = {}
    for p in sorted(DS.glob("components/*/preview.html")):
        g, html_card = card(p, root)
        groups.setdefault(g, []).append(html_card)
    sections = "".join(f"<h2>{g}</h2><div class='grid'>{''.join(cs)}</div>" for g, cs in sorted(groups.items(), key=lambda x: x[0] != "표지"))
    page = f"""<!doctype html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>우리 집 가계부 디자인 시스템</title>{preview_font_link()}<style>{root}
body{{margin:0;padding:24px 20px 60px;background:var(--bg-grouped);color:var(--label-1);font-family:var(--font-text);word-break:keep-all}}
h1{{margin:0;font-size:28px}} h2{{margin:40px 0 12px;font-size:18px}} p.lead{{color:var(--label-2);margin:8px 0 0}}
a{{color:var(--brand-ink)}} code{{font-size:12px;color:var(--label-2)}}
.grid{{display:grid;grid-template-columns:repeat(auto-fill,minmax(440px,1fr));gap:16px;align-items:start}}
figure{{margin:0;background:var(--bg-elevated);border-radius:16px;box-shadow:var(--shadow-card);overflow:hidden}}
figcaption{{display:grid;gap:2px;padding:12px 16px;font-size:13px;color:var(--label-2)}} figcaption b{{color:var(--label-1);font-size:15px}}
iframe{{display:block;width:100%;border:0}}
.sws{{display:grid;grid-template-columns:repeat(auto-fill,minmax(170px,1fr));gap:8px}}
.sw{{display:grid;grid-template-columns:28px 1fr;column-gap:10px;align-items:center;padding:8px;background:var(--bg-elevated);border-radius:12px;font-size:13px}}
.sw i{{grid-row:span 2;width:28px;height:28px;border-radius:8px;box-shadow:inset 0 0 0 1px #0000001a}}
</style></head><body>
<h1>우리 집 가계부 디자인 시스템</h1>
<p class="lead">규칙은 <a href="README.md">README.md</a>, 값은 <a href="tokens.json">tokens.json</a>. 고친 뒤 <code>python3 scripts/design_preview.py</code> 로 이 페이지를 다시 만든다.</p>
<h2>색</h2><div class="sws">{swatches(tokens)}</div>{sections}
</body></html>"""
    (DS / "index.html").write_text(page, encoding="utf-8")
    print(f"{DS / 'index.html'} — 미리보기 {sum(map(len, groups.values()))}개, 생성물 {len(out)}개도 다시 만듦")


if __name__ == "__main__":
    main()
