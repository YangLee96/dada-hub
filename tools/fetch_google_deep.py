#!/usr/bin/env python3
"""
从美国证监会 SEC EDGAR 官方 API 与 Yahoo Finance 拉取 Alphabet (Google) 一手数据：
  1) FY2015–FY2025 共 11 年年度 GAAP 财报 + 最近 8 个自然季（至 2026 Q3）完整单季财务
  2) FY2018–FY2025 连续 8 年 + 2026 Q3 单季官方分部营收、分部营业利润与地域分布（10-K/10-Q Details 表）
  3) 2004 IPO S-1 + FY2004–FY2025 全部 10-K + 2025–2026 近期 10-Q 的真实官方原件直达链接
  4) GOOGL 2004–2026 完整月度前复权股价曲线与各周期涨幅统计

仅使用 Python 标准库。生成 finance/google/data/google.json。
"""
import datetime as dt
import json
import os
import re
import time
import urllib.request
import xml.etree.ElementTree as ET
from html.parser import HTMLParser
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUT_PATH = ROOT / "finance" / "google" / "data" / "google.json"

SEC_UA = {"User-Agent": "DadaLabResearch/1.0 (contact@dada.you)"}
YF_UA = {"User-Agent": "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36"}

ALPHABET_CIK = "0001652044"
OLD_GOOGLE_CIK = "0001288776"

CONCEPTS = {
    "revenue": [
        "RevenueFromContractWithCustomerExcludingAssessedTax",
        "Revenues",
        "SalesRevenueNet",
    ],
    "costOfRevenue": ["CostOfRevenue", "CostOfGoodsAndServicesSold"],
    "grossProfit": ["GrossProfit"],
    "rd": ["ResearchAndDevelopmentExpense"],
    "operatingIncome": ["OperatingIncomeLoss"],
    "netIncome": ["NetIncomeLoss", "ProfitLoss"],
    "ocf": ["NetCashProvidedByUsedInOperatingActivities"],
    "capex": [
        "PaymentsToAcquirePropertyPlantAndEquipment",
        "PaymentsToAcquireProductiveAssets",
    ],
    "buyback": ["PaymentsForRepurchaseOfCommonStock"],
    "dividends": ["PaymentsOfDividendsCommonStock", "PaymentsOfDividends"],
}

CASH_CONCEPTS = [
    "CashCashEquivalentsAndShortTermInvestments",
    "CashAndCashEquivalentsAtCarryingValue",
]


def http_text(url, headers=SEC_UA, retries=3):
    for attempt in range(retries):
        try:
            req = urllib.request.Request(url, headers=headers)
            with urllib.request.urlopen(req, timeout=25) as r:
                return r.read().decode("utf-8", errors="replace")
        except Exception as e:
            if attempt == retries - 1:
                raise
            time.sleep(1.0 + attempt)


def http_json(url, headers=SEC_UA):
    return json.loads(http_text(url, headers=headers))


def parse_date(s):
    return dt.date.fromisoformat(s)


def round_b(val):
    return None if val is None else round(val / 1e9, 2)


def round_pct(val):
    return None if val is None else round(val, 1)


def parse_num_millions(s):
    """解析 SEC 表格里的百万美元数字，如 '$ (127)' / '402,836' / '(7,515)' -> 亿美元 ($B)。"""
    if not s:
        return None
    clean = s.replace("$", "").replace(",", "").replace(" ", "").strip()
    if not clean or clean in ("—", "-", "N/A"):
        return None
    neg = clean.startswith("(") and clean.endswith(")")
    if neg:
        clean = clean[1:-1]
    try:
        v = float(clean)
        if neg:
            v = -v
        return round(v / 1000.0, 2)
    except ValueError:
        return None


class SimpleTableParser(HTMLParser):
    def __init__(self):
        super().__init__()
        self.rows, self.row, self.cell, self.in_td = [], [], [], False

    def handle_starttag(self, tag, attrs):
        if tag == "tr":
            self.row = []
        elif tag in ("td", "th"):
            self.in_td = True
            self.cell = []

    def handle_endtag(self, tag):
        if tag in ("td", "th") and self.in_td:
            self.row.append(" ".join("".join(self.cell).split()))
            self.in_td = False
        elif tag == "tr" and self.row:
            self.rows.append(self.row)

    def handle_data(self, data):
        if self.in_td:
            self.cell.append(data)


def fetch_sec_table_rows(cik_num, accn_nodash, r_file):
    url = f"https://www.sec.gov/Archives/edgar/data/{cik_num}/{accn_nodash}/{r_file}"
    p = SimpleTableParser()
    p.feed(http_text(url))
    out = []
    for r in p.rows:
        if r and r[0] == "X":
            break
        if any(r):
            out.append(r)
    return out


# ---------- 1. SEC XBRL 年度 & 季度财务 ----------
def collect_concept_rows(us_gaap, tags):
    best = {}
    for prio, tag in enumerate(tags):
        if tag not in us_gaap:
            continue
        rows = us_gaap[tag].get("units", {}).get("USD") or []
        for r in rows:
            form = r.get("form", "")
            if form not in ("10-K", "10-Q"):
                continue
            start, end, val = r.get("start"), r.get("end"), r.get("val")
            if not start or not end or val is None:
                continue
            try:
                days = (parse_date(end) - parse_date(start)).days
            except Exception:
                continue
            if days < 70 or days > 385:
                continue
            filed = r.get("filed", "")
            key = (start, end)
            prev = best.get(key)
            if prev is None or prio < prev["prio"] or (prio == prev["prio"] and filed > prev["filed"]):
                best[key] = {
                    "start": start, "end": end, "days": days, "val": float(val),
                    "form": form, "filed": filed, "accn": r.get("accn", ""), "prio": prio,
                }
    return list(best.values())


def extract_annuals(us_gaap):
    """提取 FY2015–FY2025 完整年度 GAAP 财务数据。"""
    series = {}
    for metric, tags in CONCEPTS.items():
        rows = collect_concept_rows(us_gaap, tags)
        by_yr = {}
        for r in rows:
            if 345 <= r["days"] <= 380 and r["form"] == "10-K":
                yr = parse_date(r["end"]).year
                prev = by_yr.get(yr)
                if prev is None or r["filed"] > prev["filed"]:
                    by_yr[yr] = r
        series[metric] = by_yr

    # 年末现金及短期投资（资产负债表瞬时点）
    cash_by_yr = {}
    for prio, tag in enumerate(CASH_CONCEPTS):
        if tag not in us_gaap:
            continue
        for r in us_gaap[tag].get("units", {}).get("USD") or []:
            if r.get("form") != "10-K" or r.get("val") is None or not r.get("end"):
                continue
            end_d = parse_date(r["end"])
            if end_d.month == 12 and end_d.day >= 28:
                yr = end_d.year
                prev = cash_by_yr.get(yr)
                if prev is None or prio < prev["prio"] or (prio == prev["prio"] and r.get("filed", "") > prev["filed"]):
                    cash_by_yr[yr] = {"val": float(r["val"]), "prio": prio, "filed": r.get("filed", "")}

    years = sorted(y for y in series["revenue"].keys() if 2015 <= y <= 2025)
    out = []
    for yr in years:
        rev = series["revenue"][yr]["val"]
        gp = series["grossProfit"][yr]["val"] if yr in series["grossProfit"] else None
        cor = series["costOfRevenue"][yr]["val"] if yr in series["costOfRevenue"] else None
        if gp is None and cor is not None:
            gp = rev - cor
        oi = series["operatingIncome"][yr]["val"] if yr in series["operatingIncome"] else None
        ni = series["netIncome"][yr]["val"] if yr in series["netIncome"] else None
        rd = series["rd"][yr]["val"] if yr in series["rd"] else None
        ocf = series["ocf"][yr]["val"] if yr in series["ocf"] else None
        capex = abs(series["capex"][yr]["val"]) if yr in series["capex"] else None
        fcf = (ocf - capex) if (ocf is not None and capex is not None) else None
        buyback = abs(series["buyback"][yr]["val"]) if yr in series["buyback"] else None
        div = abs(series["dividends"][yr]["val"]) if yr in series["dividends"] else None
        cash = cash_by_yr[yr]["val"] if yr in cash_by_yr else None

        out.append({
            "year": yr,
            "end": series["revenue"][yr]["end"],
            "revB": round_b(rev),
            "gpB": round_b(gp),
            "oiB": round_b(oi),
            "niB": round_b(ni),
            "rdB": round_b(rd),
            "ocfB": round_b(ocf),
            "capexB": round_b(capex),
            "fcfB": round_b(fcf),
            "buybackB": round_b(buyback),
            "divB": round_b(div),
            "cashB": round_b(cash),
            "gmPct": round_pct(gp / rev * 100) if (gp is not None and rev) else None,
            "omPct": round_pct(oi / rev * 100) if (oi is not None and rev) else None,
            "nmPct": round_pct(ni / rev * 100) if (ni is not None and rev) else None,
            "rdPct": round_pct(rd / rev * 100) if (rd is not None and rev) else None,
            "capexPct": round_pct(capex / rev * 100) if (capex is not None and rev) else None,
            "revYoY": None,
        })

    rev_map = {x["year"]: x["revB"] for x in out}
    for x in out:
        prev = rev_map.get(x["year"] - 1)
        if prev and prev > 0:
            x["revYoY"] = round_pct((x["revB"] - prev) / prev * 100)
    return out


def extract_quarterly_series(rows):
    q_by_end = {}
    for r in rows:
        if 75 <= r["days"] <= 108:
            cur = q_by_end.get(r["end"])
            if cur is None or r["filed"] > cur["filed"]:
                q_by_end[r["end"]] = {
                    "start": r["start"], "end": r["end"], "val": r["val"],
                    "form": r["form"], "filed": r["filed"], "accn": r["accn"],
                }

    by_start = {}
    for r in rows:
        by_start.setdefault(r["start"], []).append(r)
    for start, grp in by_start.items():
        grp.sort(key=lambda x: x["days"])
        for i, cur in enumerate(grp):
            if cur["end"] in q_by_end:
                continue
            for prev in reversed(grp[:i]):
                diff = (parse_date(cur["end"]) - parse_date(prev["end"])).days
                if 75 <= diff <= 108:
                    q_start = (parse_date(prev["end"]) + dt.timedelta(days=1)).isoformat()
                    q_by_end[cur["end"]] = {
                        "start": q_start, "end": cur["end"], "val": cur["val"] - prev["val"],
                        "form": cur["form"], "filed": cur["filed"], "accn": cur["accn"],
                    }
                    break

    for ann in sorted((r for r in rows if 345 <= r["days"] <= 380), key=lambda x: x["end"]):
        if ann["end"] in q_by_end:
            continue
        a_start, a_end = parse_date(ann["start"]), parse_date(ann["end"])
        inside = sorted(
            [q for q in q_by_end.values()
             if parse_date(q["start"]) >= a_start - dt.timedelta(days=5)
             and parse_date(q["end"]) < a_end - dt.timedelta(days=60)],
            key=lambda x: x["end"],
        )
        if len(inside) == 3:
            span = (parse_date(inside[-1]["end"]) - parse_date(inside[0]["start"])).days
            if 240 <= span <= 290:
                q4_start = (parse_date(inside[-1]["end"]) + dt.timedelta(days=1)).isoformat()
                q_by_end[ann["end"]] = {
                    "start": q4_start, "end": ann["end"],
                    "val": ann["val"] - sum(q["val"] for q in inside),
                    "form": ann["form"], "filed": ann["filed"], "accn": ann["accn"],
                }
    return q_by_end


def calendar_quarter_label(end_str):
    mid = parse_date(end_str) - dt.timedelta(days=45)
    return f"{mid.year} Q{(mid.month - 1) // 3 + 1}"


def extract_quarters(us_gaap):
    series = {m: extract_quarterly_series(collect_concept_rows(us_gaap, tags)) for m, tags in CONCEPTS.items()}
    ends = sorted(series["revenue"].keys())
    recent = ends[-8:]
    rev_by_lbl = {calendar_quarter_label(e): series["revenue"][e]["val"] for e in ends}

    out = []
    for e in recent:
        rev_rec = series["revenue"][e]
        rev = rev_rec["val"]
        lbl = calendar_quarter_label(e)
        yr, qn = int(lbl[:4]), int(lbl[-1])
        prev_rev = rev_by_lbl.get(f"{yr - 1} Q{qn}")

        gp = series["grossProfit"][e]["val"] if e in series["grossProfit"] else None
        cor = series["costOfRevenue"][e]["val"] if e in series["costOfRevenue"] else None
        if gp is None and cor is not None:
            gp = rev - cor
        oi = series["operatingIncome"][e]["val"] if e in series["operatingIncome"] else None
        ni = series["netIncome"][e]["val"] if e in series["netIncome"] else None
        rd = series["rd"][e]["val"] if e in series["rd"] else None
        ocf = series["ocf"][e]["val"] if e in series["ocf"] else None
        capex = abs(series["capex"][e]["val"]) if e in series["capex"] else None
        fcf = (ocf - capex) if (ocf is not None and capex is not None) else None

        out.append({
            "label": lbl,
            "end": e,
            "form": rev_rec["form"],
            "revB": round_b(rev),
            "gpB": round_b(gp),
            "oiB": round_b(oi),
            "niB": round_b(ni),
            "rdB": round_b(rd),
            "ocfB": round_b(ocf),
            "capexB": round_b(capex),
            "fcfB": round_b(fcf),
            "gmPct": round_pct(gp / rev * 100) if (gp is not None and rev) else None,
            "omPct": round_pct(oi / rev * 100) if (oi is not None and rev) else None,
            "nmPct": round_pct(ni / rev * 100) if (ni is not None and rev) else None,
            "rdPct": round_pct(rd / rev * 100) if (rd is not None and rev) else None,
            "capexPct": round_pct(capex / rev * 100) if (capex is not None and rev) else None,
            "revYoY": round_pct((rev - prev_rev) / prev_rev * 100) if (prev_rev and prev_rev > 0) else None,
        })

    # 最新账上现金
    latest_cash = None
    for prio, tag in enumerate(CASH_CONCEPTS):
        if tag not in us_gaap:
            continue
        valid = [r for r in (us_gaap[tag].get("units", {}).get("USD") or [])
                 if r.get("form") in ("10-K", "10-Q") and r.get("val") is not None and r.get("end")]
        if not valid:
            continue
        valid.sort(key=lambda r: (r["end"], r.get("filed", "")))
        top = valid[-1]
        if latest_cash is None or top["end"] > latest_cash["end"]:
            latest_cash = {"val": float(top["val"]), "end": top["end"]}

    return out, round_b(latest_cash["val"]) if latest_cash else None


# ---------- 2. 官方分部营收、分部营业利润、地域分布 ----------
def parse_segment_revenue_table(rows, year_cols):
    """解析 R44/R41/R37 等收入拆分表，返回 {year: {search, youtube, network, subs, cloud, otherBets, hedging, total}}。"""
    data = {y: {} for y in year_cols.values()}
    cur_section = None
    for r in rows:
        label = (r[0] or "").strip()
        if not label:
            continue
        low = label.lower()
        # 识别上下文块标题
        if len(r) >= 2 and all(c == "" for c in r[1:]):
            if "google search" in low:
                cur_section = "search"
            elif "youtube ads" in low:
                cur_section = "youtube"
            elif "google network" in low:
                cur_section = "network"
            elif "google advertising" in low:
                cur_section = "adsTotal"
            elif "subscriptions, platforms" in low or "google other" in low:
                cur_section = "subs"
            elif low == "google services":
                cur_section = "services"
            elif low == "google cloud":
                cur_section = "cloud"
            elif low == "other bets":
                cur_section = "otherBets"
            elif "line items" not in low:
                cur_section = None
            continue

        for col_idx, yr in year_cols.items():
            if col_idx >= len(r):
                continue
            val = parse_num_millions(r[col_idx])
            if val is None:
                continue
            if "hedging" in low:
                data[yr]["hedging"] = val
            elif "total revenues" in low or (cur_section is None and "revenue" in low and "contract" in low):
                data[yr]["total"] = val
            elif cur_section and "revenue" in low:
                data[yr][cur_section] = val
    return data


def parse_segment_opinc_table(rows, year_cols):
    """解析 R90/R89/R83/R84 等分部营业利润表，返回 {year: {servicesOi, cloudOi, otherBetsOi, unallocatedOi, totalOi}}。"""
    data = {y: {} for y in year_cols.values()}
    cur_section = None
    for r in rows:
        label = (r[0] or "").strip()
        if not label:
            continue
        low = label.lower()
        if len(r) >= 2 and all(c == "" for c in r[1:]):
            if "operating segments" in low and "google services" in low:
                cur_section = "servicesOi"
            elif "operating segments" in low and "google cloud" in low:
                cur_section = "cloudOi"
            elif "operating segments" in low and "other bets" in low:
                cur_section = "otherBetsOi"
            elif "reconciling" in low:
                cur_section = "unallocatedOi"
            elif "line items" not in low:
                cur_section = None
            continue

        if "income from operations" in low or "segment operating income" in low:
            for col_idx, yr in year_cols.items():
                if col_idx >= len(r):
                    continue
                val = parse_num_millions(r[col_idx])
                if val is None:
                    continue
                if cur_section:
                    data[yr][cur_section] = val
                elif "totalOi" not in data[yr]:
                    data[yr]["totalOi"] = val
    return data


def extract_segments_and_geo():
    """从 2020/2022/2025 10-K 和 2026 Q3 10-Q 抓取 FY2018–FY2025 连续 8 年 + 2026 Q3 单季分部与地域数据。"""
    # 1. 年度分部收入（2020/2022/2025 10-K，较新年报覆盖重合年份确保口径最新）
    rev_sources = [
        ("000165204421000010", "R37.htm", {1: 2020, 2: 2019, 3: 2018}),
        ("000165204423000016", "R41.htm", {1: 2022, 2: 2021, 3: 2020}),
        ("000165204426000018", "R44.htm", {1: 2025, 2: 2024, 3: 2023}),
    ]
    seg_rev = {}
    for accn, rf, cols in rev_sources:
        rows = fetch_sec_table_rows(1652044, accn, rf)
        parsed = parse_segment_revenue_table(rows, cols)
        for yr, d in parsed.items():
            seg_rev.setdefault(yr, {}).update(d)

    # 2. 年度分部营业利润（注意 R83/R89 列偏移，动态按表头日期找列下标）
    oi_sources = [
        ("000165204421000010", "R83.htm", [2020, 2019, 2018]),
        ("000165204423000016", "R89.htm", [2022, 2021, 2020]),
        ("000165204426000018", "R90.htm", [2025, 2024, 2023]),
    ]
    seg_oi = {}
    for accn, rf, target_years in oi_sources:
        rows = fetch_sec_table_rows(1652044, accn, rf)
        header = rows[1] if len(rows) > 1 else []
        # header 缺第 0 列（指标名列），数据行第 col_idx 列对应 header[col_idx - 1]
        col_map = {}
        for idx, h in enumerate(header):
            for y in target_years:
                if f"Dec. 31, {y}" in h and ("EUR" not in h):
                    col_map[idx + 1] = y
        parsed = parse_segment_opinc_table(rows, col_map)
        for yr, d in parsed.items():
            seg_oi.setdefault(yr, {}).update(d)

    annual_segments = []
    for yr in sorted(seg_rev.keys()):
        r = seg_rev[yr]
        o = seg_oi.get(yr, {})
        annual_segments.append({
            "year": yr,
            "searchB": r.get("search"),
            "youtubeB": r.get("youtube"),
            "networkB": r.get("network"),
            "subsB": r.get("subs"),
            "servicesB": r.get("services"),
            "cloudB": r.get("cloud"),
            "otherBetsB": r.get("otherBets"),
            "hedgingB": r.get("hedging"),
            "totalB": r.get("total"),
            "servicesOiB": o.get("servicesOi"),
            "cloudOiB": o.get("cloudOi"),
            "otherBetsOiB": o.get("otherBetsOi"),
            "unallocatedOiB": o.get("unallocatedOi"),
            "totalOiB": o.get("totalOi"),
        })

    # 3. 2026 Q3 最新单季与 9M 分部数据（R39 & R84）
    q3_rev_rows = fetch_sec_table_rows(1652044, "000165204426000084", "R39.htm")
    q3_rev = parse_segment_revenue_table(q3_rev_rows, {1: "2026Q3", 2: "2025Q3", 3: "2026_9M", 4: "2025_9M"})
    q3_oi_rows = fetch_sec_table_rows(1652044, "000165204426000084", "R84.htm")
    q3_oi = parse_segment_opinc_table(q3_oi_rows, {1: "2026Q3", 2: "2025Q3", 3: "2026_9M", 4: "2025_9M"})

    def pack_q(k):
        r, o = q3_rev[k], q3_oi[k]
        return {
            "period": k,
            "searchB": r.get("search"), "youtubeB": r.get("youtube"),
            "networkB": r.get("network"), "subsB": r.get("subs"),
            "servicesB": r.get("services"), "cloudB": r.get("cloud"),
            "otherBetsB": r.get("otherBets"), "hedgingB": r.get("hedging"),
            "totalB": r.get("total"),
            "servicesOiB": o.get("servicesOi"), "cloudOiB": o.get("cloudOi"),
            "otherBetsOiB": o.get("otherBetsOi"), "unallocatedOiB": o.get("unallocatedOi"),
            "totalOiB": o.get("totalOi"),
        }

    # 4. 地域分布（2025 10-K R45）
    geo_rows = fetch_sec_table_rows(1652044, "000165204426000018", "R45.htm")
    geo_map = {}
    cur_geo = None
    for r in geo_rows:
        lbl = (r[0] or "").strip()
        if lbl in ("United States", "EMEA", "APAC", "Other Americas"):
            cur_geo = lbl
            continue
        if cur_geo and "revenue" in lbl.lower() and len(r) > 1:
            v = parse_num_millions(r[1])
            if v is not None:
                geo_map[cur_geo] = v
                cur_geo = None

    geo_total = sum(geo_map.values()) or 1
    geo_labels = {
        "United States": "美国本土",
        "EMEA": "欧洲、中东与非洲 (EMEA)",
        "APAC": "亚太区 (APAC)",
        "Other Americas": "美洲其他地区",
    }
    geo_list = [
        {"key": k, "name": geo_labels[k], "revB": geo_map[k], "sharePct": round(geo_map[k] / geo_total * 100, 1)}
        for k in ("United States", "EMEA", "APAC", "Other Americas") if k in geo_map
    ]

    return annual_segments, {"q3_2026": pack_q("2026Q3"), "q3_2025": pack_q("2025Q3"), "m9_2026": pack_q("2026_9M")}, geo_list


# ---------- 3. SEC 完整 22 年财报原件档案库 ----------
def extract_filings_archive():
    def load_all(cik):
        sub = http_json(f"https://data.sec.gov/submissions/CIK{cik}.json")
        def collect(rec):
            items = []
            for i in range(len(rec["form"])):
                fm = rec["form"][i]
                if fm in ("10-K", "10-Q", "S-1"):
                    accn = rec["accessionNumber"][i]
                    doc = rec["primaryDocument"][i]
                    cik_num = int(cik)
                    accn_clean = accn.replace("-", "")
                    items.append({
                        "form": fm,
                        "filingDate": rec["filingDate"][i],
                        "reportDate": rec["reportDate"][i],
                        "accn": accn,
                        "cik": cik_num,
                        "docUrl": f"https://www.sec.gov/Archives/edgar/data/{cik_num}/{accn_clean}/{doc}" if doc else f"https://www.sec.gov/Archives/edgar/data/{cik_num}/{accn_clean}/",
                        "indexUrl": f"https://www.sec.gov/Archives/edgar/data/{cik_num}/{accn_clean}/{accn}-index.htm",
                    })
            return items
        out = collect(sub["filings"]["recent"])
        for f in sub["filings"]["files"]:
            out.extend(collect(http_json("https://data.sec.gov/submissions/" + f["name"])))
        return out

    alpha_all = load_all(ALPHABET_CIK)
    old_all = load_all(OLD_GOOGLE_CIK)

    # 选出：2025–2026 近期 10-Q + FY2015–FY2025 全部 10-K（Alphabet）+ FY2004–FY2014 全部 10-K & 2004 招股书 S-1（老 Google）
    selected = []
    seen = set()

    # 2025–2026 10-Q
    for f in alpha_all:
        if f["form"] == "10-Q" and f["reportDate"] >= "2025-01-01":
            lbl = calendar_quarter_label(f["reportDate"])
            key = ("10-Q", lbl)
            if key not in seen:
                seen.add(key)
                selected.append({**f, "period": lbl, "entity": "Alphabet Inc."})

    # Alphabet 10-K (2015-2025)
    for f in alpha_all:
        if f["form"] == "10-K" and f["reportDate"]:
            yr = int(f["reportDate"][:4])
            key = ("10-K", yr)
            if key not in seen:
                seen.add(key)
                selected.append({**f, "period": f"FY{yr}", "year": yr, "entity": "Alphabet Inc."})

    # 老 Google 10-K (2004-2014) + 2004 IPO S-1
    for f in old_all:
        if f["form"] == "10-K" and f["reportDate"]:
            yr = int(f["reportDate"][:4])
            key = ("10-K", yr)
            if key not in seen and 2004 <= yr <= 2014:
                seen.add(key)
                selected.append({**f, "period": f"FY{yr}", "year": yr, "entity": "Google Inc."})
        elif f["form"] == "S-1" and f["filingDate"] == "2004-04-29":
            selected.append({**f, "period": "2004 IPO", "year": 2004, "entity": "Google Inc."})

    selected.sort(key=lambda x: x["filingDate"], reverse=True)
    return selected


# ---------- 4. Yahoo Finance GOOGL 2004–2026 月线股价 ----------
def extract_stock_history():
    d = http_json("https://query1.finance.yahoo.com/v8/finance/chart/GOOGL?range=max&interval=1mo", headers=YF_UA)
    res = d["chart"]["result"][0]
    ts = res["timestamp"]
    closes = res["indicators"]["quote"][0]["close"]

    monthly = []
    seen_ym = set()
    for t, c in zip(ts, closes):
        if c is None:
            continue
        ym = dt.datetime.fromtimestamp(t, dt.timezone.utc).strftime("%Y-%m")
        if ym in seen_ym:
            # 同一月保留更晚的收盘（如当月最新一日）
            monthly[-1] = [ym, round(float(c), 2)]
        else:
            seen_ym.add(ym)
            monthly.append([ym, round(float(c), 2)])

    last_ym, last_p = monthly[-1]
    ath_pt = max(monthly, key=lambda x: x[1])
    ipo_pt = monthly[0]

    def ret_months(m):
        idx = max(0, len(monthly) - 1 - m)
        base = monthly[idx][1]
        return round((last_p - base) / base * 100, 1) if base else None

    return {
        "symbol": "GOOGL",
        "currency": "USD",
        "splitAdjustedNote": "已按 2014 年 2:1 及 2022 年 7 月 20:1 拆股完成前复权",
        "lastMonth": last_ym,
        "lastClose": last_p,
        "athMonth": ath_pt[0],
        "athClose": ath_pt[1],
        "ipoMonth": ipo_pt[0],
        "ipoClose": ipo_pt[1],
        "returnsPct": {
            "1y": ret_months(12),
            "3y": ret_months(36),
            "5y": ret_months(60),
            "10y": ret_months(120),
            "sinceIpo": round((last_p - ipo_pt[1]) / ipo_pt[1] * 100, 1),
        },
        "monthly": monthly,
    }


def main():
    print("1/4 Fetching SEC XBRL companyfacts for Alphabet...")
    facts = http_json(f"https://data.sec.gov/api/xbrl/companyfacts/CIK{ALPHABET_CIK}.json")
    us_gaap = facts["facts"]["us-gaap"]
    annuals = extract_annuals(us_gaap)
    quarters, latest_cash_b = extract_quarters(us_gaap)

    # TTM（近 4 季滚动）
    last4 = quarters[-4:]
    ttm = {
        "revB": round(sum(q["revB"] for q in last4 if q["revB"] is not None), 2),
        "oiB": round(sum(q["oiB"] for q in last4 if q["oiB"] is not None), 2),
        "niB": round(sum(q["niB"] for q in last4 if q["niB"] is not None), 2),
        "rdB": round(sum(q["rdB"] for q in last4 if q["rdB"] is not None), 2),
        "ocfB": round(sum(q["ocfB"] for q in last4 if q["ocfB"] is not None), 2),
        "capexB": round(sum(q["capexB"] for q in last4 if q["capexB"] is not None), 2),
        "fcfB": round(sum(q["fcfB"] for q in last4 if q["fcfB"] is not None), 2),
        "cashB": latest_cash_b,
        "latestQuarter": quarters[-1]["label"],
    }

    print("2/4 Fetching SEC 10-K/10-Q official segment & geographic tables...")
    annual_segments, latest_segments, geo = extract_segments_and_geo()

    print("3/4 Fetching 22-year SEC EDGAR filings archive (2004–2026)...")
    filings = extract_filings_archive()

    print("4/4 Fetching GOOGL 2004–2026 monthly stock history...")
    stock = extract_stock_history()

    payload = {
        "entity": "Alphabet Inc.",
        "cik": ALPHABET_CIK,
        "oldGoogleCik": OLD_GOOGLE_CIK,
        "symbol": "GOOGL",
        "sources": {
            "sec": "U.S. SEC EDGAR Official API (10-K / 10-Q / S-1)",
            "stock": "Yahoo Finance Adjusted Monthly History + api.dada.you Live Quote",
        },
        "ttm": ttm,
        "annuals": annuals,
        "quarters": quarters,
        "segmentsAnnual": annual_segments,
        "segmentsLatest": latest_segments,
        "geo2025": geo,
        "filings": filings,
        "stockHistory": stock,
    }

    OUT_PATH.parent.mkdir(parents=True, exist_ok=True)
    OUT_PATH.write_text(json.dumps(payload, ensure_ascii=False, indent=2), encoding="utf-8")
    print(f"Done! Wrote {OUT_PATH} ({OUT_PATH.stat().st_size / 1024:.1f} KB)")
    print(f"  Annuals: {annuals[0]['year']}–{annuals[-1]['year']} ({len(annuals)} yrs), FY2025 rev=${annuals[-1]['revB']}B, ni=${annuals[-1]['niB']}B, capex=${annuals[-1]['capexB']}B")
    print(f"  Quarters: {quarters[0]['label']}–{quarters[-1]['label']} ({len(quarters)} qtrs), TTM rev=${ttm['revB']}B, TTM capex=${ttm['capexB']}B, cash=${ttm['cashB']}B")
    print(f"  Segments: {annual_segments[0]['year']}–{annual_segments[-1]['year']} ({len(annual_segments)} yrs), 2026Q3 Cloud=${latest_segments['q3_2026']['cloudB']}B / OI=${latest_segments['q3_2026']['cloudOiB']}B")
    print(f"  Filings: {len(filings)} docs ({filings[-1]['period']} -> {filings[0]['period']})")
    print(f"  Stock: {len(stock['monthly'])} monthly points, {stock['ipoMonth']} ${stock['ipoClose']} -> {stock['lastMonth']} ${stock['lastClose']} (10Y {stock['returnsPct']['10y']}%)")


if __name__ == "__main__":
    main()
