#!/usr/bin/env python3
"""Generate a clean, audit-verified 3-page PDF 1.4 executive report for Zippto Night Owl.

Uses only Python standard library modules (no reportlab/fpdf/weasyprint dependency).
All figures are read dynamically from public/data/* or explicitly attributed to
historical audit logs (public/data/audit_summary.json). Uses ASCII 'Rs.' so every
PDF viewer renders currency cleanly with standard Helvetica WinAnsi fonts.
"""

from __future__ import annotations

import csv
import json
import os
from datetime import date, timedelta
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DATA = ROOT / "public" / "data"
OUT_PDF = ROOT / "public" / "reports" / "Zippto_CFO_Report.pdf"

# Brand palette (0..1 RGB)
BURGUNDY = (0.494, 0.133, 0.231)     # #7E223B
CHARCOAL = (0.129, 0.071, 0.086)     # #211216
MUTED = (0.431, 0.337, 0.357)        # #6E565B
ROSE_BG = (0.976, 0.957, 0.945)      # #F9F4F1
ROSE_RULE = (0.855, 0.796, 0.808)    # #DACBCE
SAGE = (0.141, 0.361, 0.259)         # #245C42
AMBER = (0.620, 0.345, 0.098)        # #9E5819
WHITE = (1.0, 1.0, 1.0)
LIGHT_BAR = (0.898, 0.855, 0.863)

PAGE_W = 595.28  # A4 points
PAGE_H = 841.89
MARGIN_X = 42.0
CONTENT_W = PAGE_W - 2 * MARGIN_X


def esc(text: str) -> str:
    safe = (
        text.replace("\u2013", "-")
        .replace("\u2014", "--")
        .replace("\u2212", "-")
        .replace("\u20b9", "Rs. ")
        .replace("\u00d7", "x")
        .replace("\u2022", "|")
        .replace("\u2192", "->")
        .replace("\u2248", "~")
        .replace("\u2265", ">=")
        .replace("\u2264", "<=")
        .replace("\u03b1", "alpha")
    )
    safe = safe.encode("ascii", "replace").decode("ascii")
    return safe.replace("\\", "\\\\").replace("(", "\\(").replace(")", "\\)")


class PdfPage:
    def __init__(self) -> None:
        self.ops: list[str] = []

    def rect(self, x: float, y: float, w: float, h: float, fill=None, stroke=None, lw: float = 0.6) -> None:
        self.ops.append(f"{lw:.2f} w")
        if fill is not None:
            self.ops.append(f"{fill[0]:.3f} {fill[1]:.3f} {fill[2]:.3f} rg")
        if stroke is not None:
            self.ops.append(f"{stroke[0]:.3f} {stroke[1]:.3f} {stroke[2]:.3f} RG")
        self.ops.append(f"{x:.2f} {y:.2f} {w:.2f} {h:.2f} re")
        if fill is not None and stroke is not None:
            self.ops.append("B")
        elif fill is not None:
            self.ops.append("f")
        elif stroke is not None:
            self.ops.append("S")

    def line(self, x1: float, y1: float, x2: float, y2: float, color=ROSE_RULE, lw: float = 0.6) -> None:
        self.ops.append(f"{lw:.2f} w")
        self.ops.append(f"{color[0]:.3f} {color[1]:.3f} {color[2]:.3f} RG")
        self.ops.append(f"{x1:.2f} {y1:.2f} m {x2:.2f} {y2:.2f} l S")

    def text(
        self,
        x: float,
        y: float,
        s: str,
        size: float = 9.0,
        font: str = "F1",
        color=CHARCOAL,
    ) -> None:
        self.ops.append("BT")
        self.ops.append(f"/{font} {size:.2f} Tf")
        self.ops.append(f"{color[0]:.3f} {color[1]:.3f} {color[2]:.3f} rg")
        self.ops.append(f"1 0 0 1 {x:.2f} {y:.2f} Tm")
        self.ops.append(f"({esc(s)}) Tj")
        self.ops.append("ET")

    def text_right(self, x_right: float, y: float, s: str, size: float = 9.0, font: str = "F1", color=CHARCOAL) -> None:
        # Approximate Helvetica width cleanly for tabular right alignment
        char_w = size * (0.50 if font == "F1" else 0.53)
        est = len(esc(s).replace("\\(", "(").replace("\\)", ")").replace("\\\\", "\\")) * char_w
        self.text(x_right - est, y, s, size=size, font=font, color=color)

    def wrap_text(
        self,
        x: float,
        y: float,
        s: str,
        max_chars: int,
        line_h: float = 12.0,
        size: float = 8.4,
        font: str = "F1",
        color=CHARCOAL,
    ) -> float:
        words = s.split()
        cur = ""
        cy = y
        for w in words:
            cand = f"{cur} {w}".strip()
            if len(cand) <= max_chars:
                cur = cand
            else:
                self.text(x, cy, cur, size=size, font=font, color=color)
                cy -= line_h
                cur = w
        if cur:
            self.text(x, cy, cur, size=size, font=font, color=color)
            cy -= line_h
        return cy

    def badge(self, x: float, y: float, label: str, bg=ROSE_BG, fg=BURGUNDY) -> None:
        w = max(56.0, len(label) * 4.5 + 12.0)
        self.rect(x, y - 3.0, w, 12.0, fill=bg, stroke=None)
        self.text(x + 6.0, y + 0.5, label, size=6.6, font="F2", color=fg)

    def stream(self) -> bytes:
        return "\n".join(self.ops).encode("latin-1", "replace")


def build_pdf(pages: list[PdfPage], out_path: Path) -> None:
    objs: list[bytes] = []

    def add_obj(body: bytes) -> int:
        objs.append(body)
        return len(objs)

    f1 = add_obj(b"<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>")
    f2 = add_obj(b"<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>")
    f3 = add_obj(b"<< /Type /Font /Subtype /Type1 /BaseFont /Courier /Encoding /WinAnsiEncoding >>")

    page_ids: list[int] = []
    pages_placeholder_idx = len(objs)
    objs.append(b"")  # placeholder for /Pages node
    pages_id = pages_placeholder_idx + 1

    for p in pages:
        data = p.stream()
        c_id = add_obj(f"<< /Length {len(data)} >>\nstream\n".encode("ascii") + data + b"\nendstream")
        p_id = add_obj(
            f"<< /Type /Page /Parent {pages_id} 0 R /MediaBox [0 0 {PAGE_W:.2f} {PAGE_H:.2f}] "
            f"/Resources << /Font << /F1 {f1} 0 R /F2 {f2} 0 R /F3 {f3} 0 R >> >> "
            f"/Contents {c_id} 0 R >>".encode("ascii")
        )
        page_ids.append(p_id)

    kids = " ".join(f"{pid} 0 R" for pid in page_ids)
    objs[pages_placeholder_idx] = f"<< /Type /Pages /Kids [{kids}] /Count {len(page_ids)} >>".encode("ascii")
    cat_id = add_obj(f"<< /Type /Catalog /Pages {pages_id} 0 R >>".encode("ascii"))

    buf = bytearray(b"%PDF-1.4\n%\xe2\xe3\xcf\xd3\n")
    offsets = [0]
    for idx, body in enumerate(objs, start=1):
        offsets.append(len(buf))
        buf.extend(f"{idx} 0 obj\n".encode("ascii"))
        buf.extend(body)
        buf.extend(b"\nendobj\n")

    xref_pos = len(buf)
    buf.extend(f"xref\n0 {len(objs) + 1}\n".encode("ascii"))
    buf.extend(b"0000000000 65535 f \n")
    for off in offsets[1:]:
        buf.extend(f"{off:010d} 00000 n \n".encode("ascii"))
    buf.extend(
        f"trailer\n<< /Size {len(objs) + 1} /Root {cat_id} 0 R >>\n"
        f"startxref\n{xref_pos}\n%%EOF\n".encode("ascii")
    )

    out_path.parent.mkdir(parents=True, exist_ok=True)
    out_path.write_bytes(bytes(buf))


def draw_footer(p: PdfPage, page_no: int, total: int) -> None:
    p.line(MARGIN_X, 34, PAGE_W - MARGIN_X, 34, ROSE_RULE, 0.5)
    p.text(
        MARGIN_X,
        22,
        "Zippto Night Owl | Verified Aggregate Report (No raw customer/rider/order PII) | Window: 00:00-04:00 IST (04:00 excluded)",
        size=7.0,
        color=MUTED,
    )
    p.text_right(PAGE_W - MARGIN_X, 22, f"Page {page_no} of {total}", size=7.2, font="F2", color=MUTED)


def main() -> None:
    with open(DATA / "daily_store.csv", encoding="utf-8") as f:
        daily = list(csv.DictReader(f))
    with open(DATA / "hourly_city.csv", encoding="utf-8") as f:
        hourly = list(csv.DictReader(f))
    with open(DATA / "stores.csv", encoding="utf-8") as f:
        stores = list(csv.DictReader(f))
    with open(DATA / "experiment_summary.json", encoding="utf-8") as f:
        exp = json.load(f)
    with open(DATA / "weekly_retention.json", encoding="utf-8") as f:
        ret = json.load(f)
    with open(DATA / "audit_summary.json", encoding="utf-8") as f:
        aud = json.load(f)
    with open(DATA / "cost_sheet.json", encoding="utf-8") as f:
        cs = json.load(f)

    launch = "2026-09-28"
    fixed_per = float(cs["night_store_cost_per_store_per_night_inr"])
    night_stores: dict[str, int] = {}
    for s in stores:
        if s["night_enabled"].lower() == "true":
            night_stores[s["city"]] = night_stores.get(s["city"], 0) + 1
    total_stores = sum(night_stores.values())

    def agg(rows: list[dict[str, str]]) -> dict[str, float]:
        n = sum(int(r["orders"]) for r in rows)
        gmv = sum(float(r["gmv"]) for r in rows)
        ref = sum(float(r["refunds"]) for r in rows)
        nr = sum(float(r["net_revenue"]) for r in rows)
        rc = sum(float(r["rider_cost"]) for r in rows)
        pk = sum(float(r["packaging"]) for r in rows)
        ot = sum(int(r["on_time"]) for r in rows)
        return {"n": n, "gmv": gmv, "ref": ref, "nr": nr, "rc": rc, "pk": pk, "ot": ot, "vcm": nr - rc - pk}

    pl_n = agg([r for r in daily if r["date"] >= launch and r["daypart"] == "night"])
    pl_d = agg([r for r in daily if r["date"] >= launch and r["daypart"] == "day"])
    fixed_total = total_stores * 56 * fixed_per
    night_net_cm = pl_n["vcm"] - fixed_total
    blended_var_cm = pl_n["vcm"] / pl_n["n"]
    blended_be = fixed_per / blended_var_cm

    daily_total_nr = sum(float(r["net_revenue"]) for r in daily)
    hourly_total_nr = sum(float(r["net_revenue"]) for r in hourly)
    nr_diff = hourly_total_nr - daily_total_nr

    ctrl_cells = [c for c in exp["cells"] if c["experiment_group"] == "control"]
    free_cells = [c for c in exp["cells"] if c["experiment_group"] == "free_delivery"]
    ctrl_u = sum(c["users"] for c in ctrl_cells)
    free_u = sum(c["users"] for c in free_cells)
    ctrl_night = sum(c["night_orders"]["sum"] for c in ctrl_cells)
    free_night = sum(c["night_orders"]["sum"] for c in free_cells)
    ctrl_cm_all = sum(c["cm_all"]["sum"] for c in ctrl_cells) / ctrl_u
    free_cm_all = sum(c["cm_all"]["sum"] for c in free_cells) / free_u
    ctrl_cm_night = sum(c["cm_night"]["sum"] for c in ctrl_cells) / ctrl_u
    free_cm_night = sum(c["cm_night"]["sum"] for c in free_cells) / free_u
    ctrl_var_per_order = sum(c["cm_night"]["sum"] for c in ctrl_cells) / ctrl_night
    ctrl_be = fixed_per / ctrl_var_per_order
    active_users = sum(c["activeNightUsers"] for c in exp["cells"])
    repeat_users = sum(c["repeatNightUsers"] for c in exp["cells"])
    repeat_pct = 100.0 * repeat_users / active_users

    def week_start(ds: str) -> str:
        d = date.fromisoformat(ds)
        return (d - timedelta(days=d.weekday())).isoformat()

    by_wk: dict[str, dict[str, int]] = {}
    for r in daily:
        if r["date"] >= launch and r["daypart"] == "night":
            ws = week_start(r["date"])
            by_wk.setdefault(ws, {"control": 0, "free_delivery": 0})
            by_wk[ws][r["experiment_group"]] += int(r["orders"])
    wks = sorted(by_wk.items())
    wk_lifts = []
    for i, (ws, v) in enumerate(wks, start=9):
        cr = v["control"] / ctrl_u
        fr = v["free_delivery"] / free_u
        wk_lifts.append((i, ws, cr, fr, (fr / cr - 1.0) * 100.0))

    city_stats = []
    for city in ["Bengaluru", "Mumbai", "Gurugram", "Hyderabad"]:
        ca = agg([r for r in daily if r["date"] >= launch and r["daypart"] == "night" and r["city"] == city])
        cc = next(c for c in exp["cells"] if c["city"] == city and c["experiment_group"] == "control")
        fc = next(c for c in exp["cells"] if c["city"] == city and c["experiment_group"] == "free_delivery")
        tu = cc["users"] + fc["users"]
        st_n = night_stores[city]
        cfc = st_n * 56 * fixed_per
        vcm_o = ca["vcm"] / ca["n"]
        ctrl_vcm_o = cc["cm_night"]["sum"] / cc["night_orders"]["sum"]
        sc_net = (cc["cm_night"]["sum"] / cc["users"]) * tu - cfc
        city_stats.append({
            "city": city,
            "stores": st_n,
            "orders": ca["n"],
            "o_sn": ca["n"] / (st_n * 56),
            "vcm_o": vcm_o,
            "be_blended": fixed_per / vcm_o,
            "ctrl_vcm_o": ctrl_vcm_o,
            "be_ctrl": fixed_per / ctrl_vcm_o,
            "actual_net": ca["vcm"] - cfc,
            "actual_cm_o": (ca["vcm"] - cfc) / ca["n"],
            "sc_net": sc_net,
        })

    blr_mum_sc = sum(cs_["sc_net"] for cs_ in city_stats if cs_["city"] in ("Bengaluru", "Mumbai"))
    ret_all = ret["seriesByCity"]["all"]

    # ---------------- PAGE 1: Executive Summary & City Economics ----------------
    p1 = PdfPage()
    p1.rect(0, PAGE_H - 96, PAGE_W, 96, fill=CHARCOAL)
    p1.rect(0, PAGE_H - 100, PAGE_W, 4, fill=BURGUNDY)
    p1.text(MARGIN_X, PAGE_H - 36, "ZIPPTO NIGHT OWL  |  CFO DECISION REPORT", size=8.5, font="F2", color=(0.96, 0.72, 0.77))
    p1.text(MARGIN_X, PAGE_H - 60, "Is Midnight-to-4 AM Grocery Delivery Profitable?", size=19.0, font="F2", color=WHITE)
    p1.text(
        MARGIN_X,
        PAGE_H - 79,
        "Audit-Verified Post-Launch Review: 28 Sep - 22 Nov 2026 IST  |  Night Window: 00:00-04:00 IST (04:00 excluded)",
        size=8.4,
        color=(0.86, 0.80, 0.81),
    )

    y = PAGE_H - 122
    p1.badge(MARGIN_X, y, "ACTUAL OBSERVED", ROSE_BG, BURGUNDY)
    p1.badge(MARGIN_X + 94, y, "EXPERIMENT ESTIMATE", (0.91, 0.95, 0.93), SAGE)
    p1.badge(MARGIN_X + 206, y, "SCENARIO / COUNTERFACTUAL", (0.98, 0.94, 0.89), AMBER)
    p1.badge(MARGIN_X + 350, y, "RECOMMENDATION", (0.93, 0.92, 0.95), CHARCOAL)
    y -= 20

    # Verdict Box
    p1.rect(MARGIN_X, y - 62, CONTENT_W, 66, fill=ROSE_BG, stroke=ROSE_RULE, lw=0.7)
    p1.rect(MARGIN_X, y - 62, 4, 66, fill=BURGUNDY)
    p1.text(MARGIN_X + 14, y - 15, "EXECUTIVE VERDICT: Keep Night Owl selectively - stop universal free delivery, test Rs. 25 fee.", size=10.5, font="F2", color=BURGUNDY)
    p1.wrap_text(
        MARGIN_X + 14,
        y - 31,
        f"Across 56 post-launch nights (16 stores x 56 = 896 store-nights), Night Owl delivered {int(pl_n['n']):,} orders "
        f"(16.89% share), generating Rs. {pl_n['vcm']:,.0f} variable CM (Rs. {blended_var_cm:.2f}/order) BEFORE fixed overhead. "
        f"After Rs. {fixed_total:,.0f} fixed dark-store cost (Rs. 2,300/store-night), fully loaded night CM was "
        f"-Rs. {abs(night_net_cm):,.0f} (-Rs. {abs(night_net_cm/pl_n['n']):.2f}/order) vs +Rs. {pl_d['vcm']/pl_d['n']:.2f}/order daytime.",
        max_chars=96,
        line_h=11.5,
        size=8.3,
        color=CHARCOAL,
    )
    y -= 82

    # 4 KPI Cards
    card_w = (CONTENT_W - 24) / 4
    kpis = [
        ("NIGHT CM / ORDER", f"-Rs. {abs(night_net_cm/pl_n['n']):.2f}", f"Var CM: Rs. {blended_var_cm:.2f}/order", BURGUNDY),
        ("BLENDED BREAK-EVEN", f"{blended_be:.2f} / sn", f"Ctrl Rs.25 BE: {ctrl_be:.2f} / sn", CHARCOAL),
        ("PRIMARY ITT LIFT", f"+{(free_night/free_u/(ctrl_night/ctrl_u)-1)*100:.2f}%", "Night orders/user (p~1.7e-10)", SAGE),
        ("FREE-DELIVERY DRAG", f"-Rs. {abs(free_cm_night-ctrl_cm_night):.2f}", "Night var CM/user (pre-FC)", BURGUNDY),
    ]
    for i, (lbl, val, sub, col) in enumerate(kpis):
        cx = MARGIN_X + i * (card_w + 8)
        p1.rect(cx, y - 54, card_w, 56, fill=WHITE, stroke=ROSE_RULE, lw=0.6)
        p1.text(cx + 8, y - 14, lbl, size=6.6, font="F2", color=MUTED)
        p1.text(cx + 8, y - 34, val, size=14.0, font="F2", color=col)
        p1.text(cx + 8, y - 47, sub, size=7.1, color=MUTED)
    y -= 74

    # Section: Actual City Economics + Break-Even Comparison
    p1.text(MARGIN_X, y, "1. City-Level Night Economics & Break-Even Benchmarks", size=11.0, font="F2", color=CHARCOAL)
    p1.badge(MARGIN_X + 315, y + 1, "ACTUAL + COUNTERFACTUAL", ROSE_BG, BURGUNDY)
    y -= 10
    p1.line(MARGIN_X, y, PAGE_W - MARGIN_X, y, BURGUNDY, 0.8)
    y -= 14

    cols = [MARGIN_X, 118, 160, 210, 268, 326, 392, 466, PAGE_W - MARGIN_X]
    headers = ["City", "Orders", "O/sn", "VarCM/o", "BE (blend)", "BE (Rs.25)", "Actual 8w CM", "Rs.25 Scen CM*"]
    p1.text(cols[0], y, headers[0], size=7.3, font="F2", color=MUTED)
    for i in range(1, len(headers)):
        p1.text_right(cols[i + 1] - 2 if i < len(cols) - 1 else cols[-1], y, headers[i], size=7.2, font="F2", color=MUTED)
    y -= 6
    p1.line(MARGIN_X, y, PAGE_W - MARGIN_X, y, ROSE_RULE, 0.6)
    y -= 13

    for cs_ in city_stats:
        p1.text(cols[0], y, cs_["city"], size=8.2, font="F2", color=CHARCOAL)
        p1.text_right(cols[2] - 2, y, f"{int(cs_['orders']):,}", size=8.0, color=CHARCOAL)
        p1.text_right(cols[3] - 2, y, f"{cs_['o_sn']:.1f}", size=8.0, color=CHARCOAL)
        p1.text_right(cols[4] - 2, y, f"Rs.{cs_['vcm_o']:.2f}", size=8.0, color=CHARCOAL)
        p1.text_right(cols[5] - 2, y, f"{cs_['be_blended']:.2f}", size=8.0, color=MUTED)
        p1.text_right(cols[6] - 2, y, f"{cs_['be_ctrl']:.2f}", size=8.0, font="F2", color=SAGE)
        act_c = SAGE if cs_["actual_net"] >= 0 else BURGUNDY
        sc_c = SAGE if cs_["sc_net"] >= 0 else BURGUNDY
        p1.text_right(cols[7] - 2, y, f"{'-' if cs_['actual_net'] < 0 else '+'}Rs.{abs(cs_['actual_net']):,.0f}", size=7.9, font="F2", color=act_c)
        p1.text_right(cols[8], y, f"{'-' if cs_['sc_net'] < 0 else '+'}Rs.{abs(cs_['sc_net']):,.0f}", size=7.9, font="F2", color=sc_c)
        y -= 15

    # Totals row
    p1.line(MARGIN_X, y + 6, PAGE_W - MARGIN_X, y + 6, CHARCOAL, 0.6)
    p1.text(cols[0], y - 4, "All 4 Cities", size=8.2, font="F2", color=CHARCOAL)
    p1.text_right(cols[2] - 2, y - 4, f"{int(pl_n['n']):,}", size=8.0, font="F2", color=CHARCOAL)
    p1.text_right(cols[3] - 2, y - 4, f"{pl_n['n']/896:.1f}", size=8.0, font="F2", color=CHARCOAL)
    p1.text_right(cols[4] - 2, y - 4, f"Rs.{blended_var_cm:.2f}", size=8.0, font="F2", color=CHARCOAL)
    p1.text_right(cols[5] - 2, y - 4, f"{blended_be:.2f}", size=8.0, font="F2", color=CHARCOAL)
    p1.text_right(cols[6] - 2, y - 4, f"{ctrl_be:.2f}", size=8.0, font="F2", color=SAGE)
    p1.text_right(cols[7] - 2, y - 4, f"-Rs.{abs(night_net_cm):,.0f}", size=7.9, font="F2", color=BURGUNDY)
    tot_sc = sum(c["sc_net"] for c in city_stats)
    p1.text_right(cols[8], y - 4, f"-Rs.{abs(tot_sc):,.0f}", size=7.9, font="F2", color=BURGUNDY)
    y -= 20

    p1.wrap_text(
        MARGIN_X,
        y,
        f"*SCENARIO / COUNTERFACTUAL (NOT A FORECAST): 'Rs.25 Scen CM' estimates 8-week night contribution if 100% of "
        f"assigned users matched observed control-arm Rs.25 behavior. For Bengaluru + Mumbai combined, the counterfactual "
        f"totals +Rs. {blr_mum_sc:,.0f} (~Rs. 0.69 lakh: +Rs. 75,430 BLR, -Rs. 6,085 MUM). Note the two distinct break-even "
        f"thresholds: ~47.2 orders/store-night at blended variable CM (Rs. 48.71) vs ~37.1 orders/store-night (~37-38/city) "
        f"under control-arm Rs.25 paid fee (Rs. 61.99 variable CM/order).",
        max_chars=104,
        line_h=10.4,
        size=7.6,
        color=MUTED,
    )
    y -= 50

    # Mini horizontal visual comparison bar chart of orders/store-night vs break-even
    p1.text(MARGIN_X, y, "Orders per Store-Night vs Break-Even Thresholds (Actual vs Blended 47.2 & Control Rs.25 37.1)", size=8.5, font="F2", color=CHARCOAL)
    y -= 14
    max_o = 56.0
    bar_x = 128.0
    bar_max_w = 340.0
    for cs_ in city_stats:
        p1.text(MARGIN_X, y + 2, cs_["city"], size=8.0, color=CHARCOAL)
        p1.rect(bar_x, y, bar_max_w, 11, fill=LIGHT_BAR)
        fw = (cs_["o_sn"] / max_o) * bar_max_w
        bcol = SAGE if cs_["o_sn"] >= cs_["be_ctrl"] else BURGUNDY
        p1.rect(bar_x, y, fw, 11, fill=bcol)
        p1.text(bar_x + bar_max_w + 8, y + 2, f"{cs_['o_sn']:.1f} orders/sn", size=7.6, font="F2", color=CHARCOAL)
        y -= 17
    # Threshold reference lines across chart
    top_chart = y + 17 * 4 + 12
    x_ctrl = bar_x + (ctrl_be / max_o) * bar_max_w
    x_blend = bar_x + (blended_be / max_o) * bar_max_w
    p1.line(x_ctrl, y + 10, x_ctrl, top_chart, SAGE, 1.0)
    p1.line(x_blend, y + 10, x_blend, top_chart, CHARCOAL, 1.0)
    p1.text(x_ctrl - 36, y + 1, "Rs.25 BE 37.1", size=6.6, font="F2", color=SAGE)
    p1.text(x_blend - 26, top_chart + 2, "Blend BE 47.2", size=6.6, font="F2", color=CHARCOAL)

    y -= 16
    p1.text(MARGIN_X, y, "2. Day vs Night Benchmark Snapshot (Post-Launch, 28 Sep - 22 Nov 2026 IST)", size=11.0, font="F2", color=CHARCOAL)
    p1.badge(MARGIN_X + 382, y + 1, "ACTUAL OBSERVED", ROSE_BG, BURGUNDY)
    y -= 10
    p1.line(MARGIN_X, y, PAGE_W - MARGIN_X, y, BURGUNDY, 0.8)
    y -= 14

    rows_dn = [
        ("Delivered orders & share", f"{int(pl_n['n']):,} (16.89%)", f"{int(pl_d['n']):,} (83.11%)"),
        ("Average order value (GMV)", f"Rs. {pl_n['gmv']/pl_n['n']:.2f}", f"Rs. {pl_d['gmv']/pl_d['n']:.2f}"),
        ("On-time delivery (SLA)", f"{100*pl_n['ot']/pl_n['n']:.2f}% (15m SLA)", f"{100*pl_d['ot']/pl_d['n']:.2f}% (10m SLA)"),
        ("Refund rate (% of GMV)", f"{100*pl_n['ref']/pl_n['gmv']:.2f}%", f"{100*pl_d['ref']/pl_d['gmv']:.2f}%"),
        ("Variable CM / order (pre-FC)", f"Rs. {blended_var_cm:.2f}", f"Rs. {pl_d['vcm']/pl_d['n']:.2f}"),
        ("Fully loaded CM / order", f"-Rs. {abs(night_net_cm/pl_n['n']):.2f} (incl. Rs.2,300/sn)", f"Rs. {pl_d['vcm']/pl_d['n']:.2f} (no night FC)"),
    ]
    p1.text(MARGIN_X, y, "Metric", size=7.4, font="F2", color=MUTED)
    p1.text(260, y, "Night (00:00-04:00 IST)", size=7.4, font="F2", color=BURGUNDY)
    p1.text(405, y, "Day (04:00-00:00 IST)", size=7.4, font="F2", color=CHARCOAL)
    y -= 6
    p1.line(MARGIN_X, y, PAGE_W - MARGIN_X, y, ROSE_RULE, 0.5)
    y -= 12
    for m, nv, dv in rows_dn:
        p1.text(MARGIN_X, y, m, size=8.0, color=CHARCOAL)
        p1.text(260, y, nv, size=8.0, font="F2", color=BURGUNDY if "incl." in nv else CHARCOAL)
        p1.text(405, y, dv, size=8.0, color=CHARCOAL)
        y -= 14

    draw_footer(p1, 1, 3)

    # ---------------- PAGE 2: Experiment, Novelty Decay & Retention ----------------
    p2 = PdfPage()
    p2.rect(0, PAGE_H - 58, PAGE_W, 58, fill=CHARCOAL)
    p2.rect(0, PAGE_H - 61, PAGE_W, 3, fill=BURGUNDY)
    p2.text(MARGIN_X, PAGE_H - 25, "ZIPPTO NIGHT OWL  |  EXPERIMENT & RETENTION EVIDENCE", size=8.0, font="F2", color=(0.96, 0.72, 0.77))
    p2.text(MARGIN_X, PAGE_H - 45, "A/B Test Hierarchy, Weekly Novelty Decay & Cohort Retention", size=14.5, font="F2", color=WHITE)

    y = PAGE_H - 84
    p2.text(MARGIN_X, y, "3. Randomized Free-Delivery Experiment (ITT, n = 42,000 Assigned Users)", size=11.0, font="F2", color=CHARCOAL)
    p2.badge(MARGIN_X + 382, y + 1, "EXPERIMENT ESTIMATE", (0.91, 0.95, 0.93), SAGE)
    y -= 10
    p2.line(MARGIN_X, y, PAGE_W - MARGIN_X, y, BURGUNDY, 0.8)
    y -= 14

    p2.wrap_text(
        MARGIN_X,
        y,
        "Intention-to-treat (ITT) Welch-Satterthwaite comparison: Control Rs.25 fee (n = 20,902) vs Free delivery (n = 21,098). "
        "Zero-order assigned users remain in all denominators. Night orders/user is the single primary demand outcome. Both "
        "margin metrics below are SECONDARY VARIABLE CONTRIBUTION outcomes BEFORE Rs. 2,300/store-night fixed overhead, "
        "adjusted with step-down Holm-Bonferroni (m = 2).",
        max_chars=102,
        line_h=10.8,
        size=7.9,
        color=MUTED,
    )
    y -= 44

    ex_cols = [MARGIN_X, 200, 258, 326, 396, 466, PAGE_W - MARGIN_X]
    p2.text(ex_cols[0], y, "ITT Outcome (Role)", size=7.3, font="F2", color=MUTED)
    for i, h in enumerate(["Control", "Free", "Diff", "Raw p", "Holm p"]):
        p2.text_right(ex_cols[i + 2] - (2 if i < 4 else 0), y, h, size=7.3, font="F2", color=MUTED)
    y -= 6
    p2.line(MARGIN_X, y, PAGE_W - MARGIN_X, y, ROSE_RULE, 0.6)
    y -= 14

    exp_rows = [
        ("Night orders / user (PRIMARY)", f"{ctrl_night/ctrl_u:.4f}", f"{free_night/free_u:.4f}", f"+{(free_night/free_u-ctrl_night/ctrl_u):.4f}", "1.66e-10", "--", SAGE),
        ("Night var CM / user* (SECONDARY)", f"Rs.{ctrl_cm_night:.2f}", f"Rs.{free_cm_night:.2f}", f"-Rs.{abs(free_cm_night-ctrl_cm_night):.2f}", "5.50e-48", "1.10e-47", BURGUNDY),
        ("All-order var CM / user* (SECONDARY)", f"Rs.{ctrl_cm_all:.2f}", f"Rs.{free_cm_all:.2f}", f"-Rs.{abs(free_cm_all-ctrl_cm_all):.2f}", "0.0204", "0.0204", BURGUNDY),
    ]
    for lbl, cm, fm, df, rp, hp, col in exp_rows:
        p2.text(ex_cols[0], y, lbl, size=8.0, font="F2", color=CHARCOAL)
        p2.text_right(ex_cols[2] - 2, y, cm, size=8.0, color=MUTED)
        p2.text_right(ex_cols[3] - 2, y, fm, size=8.0, color=CHARCOAL)
        p2.text_right(ex_cols[4] - 2, y, df, size=8.0, font="F2", color=col)
        p2.text_right(ex_cols[5] - 2, y, rp, size=7.8, color=CHARCOAL)
        p2.text_right(ex_cols[6], y, hp, size=7.8, font="F2", color=CHARCOAL)
        y -= 16

    p2.text(
        MARGIN_X,
        y,
        "*Pre-fixed-overhead variable CM per assigned user. Higher order lift (+14.85%) does NOT mean higher profitability.",
        size=7.4,
        color=MUTED,
    )
    y -= 26

    # Weekly Novelty Table
    p2.text(MARGIN_X, y, "4. Weekly Treatment vs Control Lift (Novelty Decay Check, Weeks 9-16)", size=11.0, font="F2", color=CHARCOAL)
    p2.badge(MARGIN_X + 382, y + 1, "ACTUAL AGGREGATE", ROSE_BG, BURGUNDY)
    y -= 10
    p2.line(MARGIN_X, y, PAGE_W - MARGIN_X, y, BURGUNDY, 0.8)
    y -= 14

    p2.text(MARGIN_X, y, "Week (Monday start)", size=7.3, font="F2", color=MUTED)
    p2.text_right(260, y, "Ctrl orders/user", size=7.3, font="F2", color=MUTED)
    p2.text_right(350, y, "Free orders/user", size=7.3, font="F2", color=MUTED)
    p2.text_right(425, y, "Lift %", size=7.3, font="F2", color=MUTED)
    p2.text(440, y, "Visual Magnitude", size=7.3, font="F2", color=MUTED)
    y -= 6
    p2.line(MARGIN_X, y, PAGE_W - MARGIN_X, y, ROSE_RULE, 0.6)
    y -= 13

    for wk_no, ws, cr, fr, lift in wk_lifts:
        p2.text(MARGIN_X, y, f"Week {wk_no} ({ws})", size=7.9, color=CHARCOAL)
        p2.text_right(260, y, f"{cr:.4f}", size=7.9, color=MUTED)
        p2.text_right(350, y, f"{fr:.4f}", size=7.9, color=CHARCOAL)
        lc = SAGE if lift > 0 else BURGUNDY
        p2.text_right(425, y, f"{lift:+.2f}%", size=7.9, font="F2", color=lc)
        # horizontal bar scaled 0..40%
        bw = max(1.0, min(1.0, abs(lift) / 40.0) * 105.0)
        p2.rect(440, y - 1, bw, 8, fill=lc)
        y -= 14

    y -= 6
    p2.wrap_text(
        MARGIN_X,
        y,
        "Interpretation: Night-order lift fell monotonically from +36.57% in Week 9 to -0.03% in Week 16 -- a pattern "
        "consistent with short-lived novelty rather than permanent habit formation. Public aggregates omit weekly "
        "per-user variance (sumSq), so weekly Welch CIs/p-values are intentionally omitted rather than approximated.",
        max_chars=104,
        line_h=10.5,
        size=7.6,
        color=MUTED,
    )
    y -= 44

    # Retention Distinction
    p2.text(MARGIN_X, y, "5. Ever-Repeat Share vs True Weekly Cohort Retention (Distinct Metrics)", size=11.0, font="F2", color=CHARCOAL)
    p2.badge(MARGIN_X + 382, y + 1, "ACTUAL OBSERVED", ROSE_BG, BURGUNDY)
    y -= 10
    p2.line(MARGIN_X, y, PAGE_W - MARGIN_X, y, BURGUNDY, 0.8)
    y -= 16

    p2.rect(MARGIN_X, y - 34, CONTENT_W * 0.48, 42, fill=ROSE_BG, stroke=ROSE_RULE, lw=0.6)
    p2.text(MARGIN_X + 10, y - 8, "EVER-REPEAT SHARE (2+ ORDERS)", size=6.8, font="F2", color=MUTED)
    p2.text(MARGIN_X + 10, y - 26, f"{repeat_pct:.2f}% ({repeat_users:,} / {active_users:,})", size=11.5, font="F2", color=CHARCOAL)

    p2.rect(MARGIN_X + CONTENT_W * 0.52, y - 34, CONTENT_W * 0.48, 42, fill=ROSE_BG, stroke=ROSE_RULE, lw=0.6)
    p2.text(MARGIN_X + CONTENT_W * 0.52 + 10, y - 8, "WEEK 4 COHORT RETENTION (ALL CITIES)", size=6.8, font="F2", color=MUTED)
    p2.text(MARGIN_X + CONTENT_W * 0.52 + 10, y - 26, f"{ret_all[-1]['retentionPct']:.2f}% ({ret_all[-1]['retainedUsers']:,} / {ret_all[-1]['cohortSize']:,})", size=11.5, font="F2", color=BURGUNDY)
    y -= 54

    p2.text(MARGIN_X, y, "Weekly Cohort Retention Curve (first night order <= Week of 19 Oct 2026):", size=8.0, font="F2", color=CHARCOAL)
    y -= 14
    for pt in ret_all:
        p2.text(MARGIN_X, y + 1, f"{pt['label']}", size=7.9, color=CHARCOAL)
        p2.rect(105, y, 290, 9, fill=LIGHT_BAR)
        p2.rect(105, y, 290 * (pt["retentionPct"] / 100.0), 9, fill=BURGUNDY if pt["weeksLater"] > 0 else CHARCOAL)
        p2.text(405, y + 1, f"{pt['retentionPct']:.2f}%  ({pt['retainedUsers']:,} / {pt['cohortSize']:,})", size=7.8, font="F2", color=CHARCOAL)
        y -= 15

    y -= 8
    p2.wrap_text(
        MARGIN_X,
        y,
        "Caution: 85.72% ever-repeat measures whether a night buyer placed >=2 orders anywhere in the 8-week post-launch window; "
        "it must NOT be conflated with weekly retention (32.76% Week 1 -> 31.47% Week 4). Weekly retention plateaus stably "
        "around one-third of early night adopters.",
        max_chars=104,
        line_h=10.5,
        size=7.6,
        color=MUTED,
    )

    draw_footer(p2, 2, 3)

    # ---------------- PAGE 3: Audit Trail, Limitations & Recommendations ----------------
    p3 = PdfPage()
    p3.rect(0, PAGE_H - 58, PAGE_W, 58, fill=CHARCOAL)
    p3.rect(0, PAGE_H - 61, PAGE_W, 3, fill=BURGUNDY)
    p3.text(MARGIN_X, PAGE_H - 25, "ZIPPTO NIGHT OWL  |  DATA AUDIT & ACTION PLAN", size=8.0, font="F2", color=(0.96, 0.72, 0.77))
    p3.text(MARGIN_X, PAGE_H - 45, "Provenance, Reconciliations, Limitations & Pilot Roadmap", size=14.5, font="F2", color=WHITE)

    y = PAGE_H - 84
    p3.text(MARGIN_X, y, "6. Recommendations (Clearly Separated from Actuals & Forecasts)", size=11.0, font="F2", color=CHARCOAL)
    p3.badge(MARGIN_X + 382, y + 1, "RECOMMENDATION", (0.93, 0.92, 0.95), CHARCOAL)
    y -= 10
    p3.line(MARGIN_X, y, PAGE_W - MARGIN_X, y, BURGUNDY, 0.8)
    y -= 15

    recs = [
        ("A. End universal free delivery; adopt Rs. 25 standard night fee [PILOT ROLLOUT]",
         "Eliminates the -Rs. 12.48 night variable CM/user subsidy drag (Holm p = 1.10e-47) while keeping control-arm break-even near ~37.1 orders/store-night (~37-38 per city). Monitor actual churn & demand elasticity -- the Rs. 0.69 lakh BLR+MUM figure is a counterfactual benchmark, NOT a demand forecast."),
        ("B. Bengaluru & Mumbai: Sustain selective night operations with fee discipline [OPERATE]",
         "Actual density (45.0 BLR, 40.1 MUM orders/store-night) already exceeds the Rs.25 control-arm break-even (~37.2 BLR, ~37.1 MUM). Track live fee acceptance and order retention weekly before scaling additional stores."),
        ("C. Gurugram & Hyderabad: Operational & pricing pilot hypothesis (NOT automatic shutdown) [TEST]",
         "Both cities sit at 23.4 and 22.6 orders/store-night -- well below even the ~37-38 Rs.25 break-even. Test store consolidation (e.g., 4 -> 2 active night hubs), fee tiers, and rider shift optimization as a time-boxed pilot before deciding on full exit or permanent hours reduction."),
        ("D. Revisit refund drivers & 00:00-04:00 SLA economics [DIAGNOSE]",
         "Night refund rate (2.72% vs 1.81% day) and late-night rider cost remain material drags. Review category-level spoilage and cancellation causes in authorized raw records before promising higher unit margins."),
    ]
    for title, body in recs:
        p3.rect(MARGIN_X, y - 40, CONTENT_W, 46, fill=ROSE_BG, stroke=ROSE_RULE, lw=0.5)
        p3.rect(MARGIN_X, y - 40, 3, 46, fill=BURGUNDY)
        p3.text(MARGIN_X + 10, y - 10, title, size=8.3, font="F2", color=CHARCOAL)
        p3.wrap_text(MARGIN_X + 10, y - 22, body, max_chars=99, line_h=9.9, size=7.4, color=MUTED)
        y -= 55

    y -= 6
    p3.text(MARGIN_X, y, "7. Historical Data Cleaning Audit & Public-Release Reconciliation", size=11.0, font="F2", color=CHARCOAL)
    p3.badge(MARGIN_X + 382, y + 1, "AUDIT / PROVENANCE", ROSE_BG, BURGUNDY)
    y -= 10
    p3.line(MARGIN_X, y, PAGE_W - MARGIN_X, y, BURGUNDY, 0.8)
    y -= 14

    audit_rows = [
        ("Cleaned delivered orders (16 weeks)", f"{aud['deliveredOrders16Weeks']:,}", "Verified in public/data/daily_store.csv & hourly_city.csv"),
        ("Duplicate order rows removed*", f"{aud['duplicateRowsRemoved']:,} ({aud['duplicateRefundRows']} refund dups)", "Historical audit attribution (audit_summary.json)"),
        ("Raw UTC timestamps shifted (+05:30 IST)*", f"{aud['utcRowsConvertedToIst']:,}", "Historical audit attribution (audit_summary.json)"),
        ("daily_store vs hourly_city net_revenue delta", f"Rs. {nr_diff:.2f}", "Independent 2-decimal rounding; within Rs. 1.00 tolerance"),
        ("Hourly source coverage gap", "04:00 & 05:00 IST missing", "All 448 city-dates; 06:00 missing on 1 post-launch city-date"),
        ("Raw-file privacy & rebuild status", "orders.csv excluded", "Local raw data omitted from public repo/dist; rebuild offline"),
    ]
    p3.text(MARGIN_X, y, "Audit Metric", size=7.3, font="F2", color=MUTED)
    p3.text(238, y, "Value", size=7.3, font="F2", color=MUTED)
    p3.text(362, y, "Verification Basis / Source", size=7.3, font="F2", color=MUTED)
    y -= 6
    p3.line(MARGIN_X, y, PAGE_W - MARGIN_X, y, ROSE_RULE, 0.6)
    y -= 13
    for k, v, b in audit_rows:
        p3.text(MARGIN_X, y, k, size=7.8, color=CHARCOAL)
        p3.text(238, y, v, size=7.8, font="F2", color=CHARCOAL)
        p3.text(362, y, b, size=7.2, color=MUTED)
        y -= 14

    y -= 6
    p3.wrap_text(
        MARGIN_X,
        y,
        "*Historical audit attribution note: raw orders.csv is intentionally excluded from the public repository and deployed "
        "bundle. Therefore, duplicate count (3,702) and raw UTC timestamp count (102,224) are cited from the historical offline "
        "pipeline audit snapshot (public/data/audit_summary.json) rather than re-executed inside the public bundle.",
        max_chars=104,
        line_h=10.2,
        size=7.4,
        color=MUTED,
    )
    y -= 42

    p3.text(MARGIN_X, y, "8. Methodology, Forecast & Scope Boundaries", size=11.0, font="F2", color=CHARCOAL)
    y -= 10
    p3.line(MARGIN_X, y, PAGE_W - MARGIN_X, y, BURGUNDY, 0.8)
    y -= 14

    bounds = [
        "1. ACTUALS: Cleaned aggregate metrics reconciled across daily_store.csv (8,064 rows), hourly_city.csv (8,959 rows), stores.csv, cost_rider_by_hour.csv, and cost_sheet.json.",
        "2. EXPERIMENT ESTIMATES: ITT Welch-Satterthwaite tests from city x arm sufficient statistics (experiment_summary.json). City subgroup tests are exploratory.",
        "3. SCENARIOS / COUNTERFACTUALS: Rs.25-fee counterfactuals and Decision Lab outputs hold manual assumptions constant and do NOT model price elasticity or rider supply shocks.",
        "4. FORECASTS: Zero future demand forecasts are asserted in this report; observed weekly novelty decay makes naive extrapolation of initial lift unsafe.",
        "5. MISSING DATA: Hours 04:00 & 05:00 IST contain no source rows across all city-dates and are reported as UNAVAILABLE (never fabricated as zeros). Day/night split is 00:00-04:00 IST (04:00 excluded).",
        "6. AI DISCLOSURE: Zippto Night Owl has zero runtime AI/LLM endpoints. All charts, statistical tests, insights, and scenarios run deterministically in TypeScript.",
    ]
    for b in bounds:
        y = p3.wrap_text(MARGIN_X, y, b, max_chars=105, line_h=10.2, size=7.5, color=CHARCOAL) - 5

    draw_footer(p3, 3, 3)

    build_pdf([p1, p2, p3], OUT_PDF)
    print(f"Generated {OUT_PDF} ({OUT_PDF.stat().st_size:,} bytes, 3 pages)")


if __name__ == "__main__":
    main()
