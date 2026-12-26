#!/usr/bin/env python3
"""
抓取「价值与红利 Top 10」观察池（美股 5 只 + A 股 5 只）近 5 年官方财报、
现金流、分红回购与兜底行情快照，输出至 finance/value/data/fundamentals.json。

数据源：
  - 美股 5 只：美国证监会 SEC EDGAR 官方 XBRL API（10-K 经审计年报）
  - A 股 5 只：东方财富 F10 经审计年报主指标 + 现金流量表 + 历年分红明细
  - 兜底行情快照：Yahoo Finance 延迟行情与近 30 日收盘折线

仅使用 Python 标准库；带合规 User-Agent 并节流请求。
"""
import datetime as dt
import json
import pathlib
import re
import time
import urllib.request
import xml.etree.ElementTree as ET

ROOT = pathlib.Path(__file__).resolve().parent.parent
OUT_PATH = ROOT / "finance" / "value" / "data" / "fundamentals.json"
SEC_UA = "dada-lab-finance-research/1.0 (https://lab.dada.you/finance/)"
WEB_UA = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36"

US_STOCKS = [
    {
        "id": "msft", "symbol": "MSFT", "quoteSymbol": "MSFT",
        "cik": "0000789019", "track": "compounder",
        "name": "Microsoft", "cnName": "微软", "sector": "智算云与企业软件",
    },
    {
        "id": "googl", "symbol": "GOOGL", "quoteSymbol": "GOOGL",
        "cik": "0001652044", "track": "compounder",
        "name": "Alphabet", "cnName": "谷歌母公司", "sector": "搜索、云与全栈 AI",
    },
    {
        "id": "v", "symbol": "V", "quoteSymbol": "V",
        "cik": "0001403161", "track": "compounder",
        "name": "Visa", "cnName": "维萨", "sector": "全球支付清算网络",
    },
    {
        "id": "jnj", "symbol": "JNJ", "quoteSymbol": "JNJ",
        "cik": "0000200406", "track": "dividend",
        "name": "Johnson & Johnson", "cnName": "强生", "sector": "创新药与医疗器械",
    },
    {
        "id": "pg", "symbol": "PG", "quoteSymbol": "PG",
        "cik": "0000080424", "track": "dividend",
        "name": "Procter & Gamble", "cnName": "宝洁", "sector": "全球日用必需消费品",
    },
]

CN_STOCKS = [
    {
        "id": "600519", "symbol": "600519.SH", "quoteSymbol": "600519.SS",
        "emCode": "SH600519", "secCode": "600519", "track": "compounder",
        "name": "Kweichow Moutai", "cnName": "贵州茅台", "sector": "高端白酒消费",
    },
    {
        "id": "000333", "symbol": "000333.SZ", "quoteSymbol": "000333.SZ",
        "emCode": "SZ000333", "secCode": "000333", "track": "compounder",
        "name": "Midea Group", "cnName": "美的集团", "sector": "全球家电与工业技术",
    },
    {
        "id": "600900", "symbol": "600900.SH", "quoteSymbol": "600900.SS",
        "emCode": "SH600900", "secCode": "600900", "track": "dividend",
        "name": "Yangtze Power", "cnName": "长江电力", "sector": "水电公用事业",
    },
    {
        "id": "601088", "symbol": "601088.SH", "quoteSymbol": "601088.SS",
        "emCode": "SH601088", "secCode": "601088", "track": "dividend",
        "name": "China Shenhua", "cnName": "中国神华", "sector": "煤电运一体化能源",
    },
    {
        "id": "600941", "symbol": "600941.SH", "quoteSymbol": "600941.SS",
        "emCode": "SH600941", "secCode": "600941", "track": "dividend",
        "name": "China Mobile", "cnName": "中国移动", "sector": "电信运营与算力网络",
    },
]

# SEC us-gaap 候选标签（按优先级）
US_DURATION_TAGS = {
    "rev": [
        "RevenueFromContractWithCustomerExcludingAssessedTax",
        "Revenues",
        "SalesRevenueNet",
        "RevenueFromContractWithCustomerIncludingAssessedTax",
    ],
    "gp": ["GrossProfit"],
    "cor": [
        "CostOfGoodsAndServicesSold",
        "CostOfRevenue",
        "CostOfGoodsAndServiceExcludingDepreciationDepletionAndAmortization",
    ],
    "opInc": ["OperatingIncomeLoss"],
    "ni": ["NetIncomeLoss", "ProfitLoss"],
    "tax": ["IncomeTaxExpenseBenefit"],
    "pretax": ["IncomeLossFromContinuingOperationsBeforeIncomeTaxesExtraordinaryItemsNoncontrollingInterest"],
    "interest": ["InterestExpenseNonoperating", "InterestExpense"],
    "ocf": [
        "NetCashProvidedByUsedInOperatingActivities",
        "NetCashProvidedByUsedInOperatingActivitiesContinuingOperations",
    ],
    "capex": [
        "PaymentsToAcquirePropertyPlantAndEquipment",
        "PaymentsToAcquireProductiveAssets",
    ],
    "div": [
        "PaymentsOfDividendsCommonStock",
        "PaymentsOfOrdinaryDividends",
        "PaymentsOfDividends",
    ],
    "buyback": [
        "PaymentsForRepurchaseOfCommonStock",
    ],
}

US_INSTANT_TAGS = {
    "assets": ["Assets"],
    "liab": ["Liabilities"],
    "equity": [
        "StockholdersEquity",
        "StockholdersEquityIncludingPortionAttributableToNoncontrollingInterest",
    ],
    "cash": [
        "CashCashEquivalentsAndShortTermInvestments",
        "CashAndCashEquivalentsAtCarryingValue",
    ],
    "ltDebt": [
        "LongTermDebtNoncurrent",
        "LongTermDebtAndCapitalLeaseObligations",
        "LongTermDebt",
    ],
    "stDebt": [
        "LongTermDebtCurrent",
        "DebtCurrent",
        "ShortTermBorrowings",
        "CommercialPaper",
    ],
}

US_PER_SHARE_TAGS = {
    "eps": ["EarningsPerShareDiluted", "EarningsPerShareBasic"],
    "dps": [
        "CommonStockDividendsPerShareDeclared",
        "CommonStockDividendsPerShareCashPaid",
    ],
}

US_SHARE_TAGS = [
    "WeightedAverageNumberOfDilutedSharesOutstanding",
    "WeightedAverageNumberOfSharesOutstandingBasic",
]


def fetch_json(url, ua=WEB_UA):
    req = urllib.request.Request(url, headers={"User-Agent": ua, "Accept": "application/json"})
    with urllib.request.urlopen(req, timeout=20) as resp:
        return json.loads(resp.read().decode("utf-8"))


def parse_date(s):
    return dt.date.fromisoformat(s[:10])


def r2(v):
    return None if v is None else round(float(v), 2)


def r1(v):
    return None if v is None else round(float(v), 1)


def cagr(start_val, end_val, periods):
    if not start_val or not end_val or start_val <= 0 or end_val <= 0 or periods <= 0:
        return None
    return round(((end_val / start_val) ** (1.0 / periods) - 1.0) * 100.0, 1)


def avg_valid(vals):
    clean = [v for v in vals if v is not None]
    return round(sum(clean) / len(clean), 1) if clean else None


def fetch_yahoo_quote(symbol):
    try:
        url = f"https://query1.finance.yahoo.com/v8/finance/chart/{symbol}?range=1mo&interval=1d"
        d = fetch_json(url, ua=WEB_UA)
        item = d["chart"]["result"][0]
        m = item["meta"]
        price = float(m["regularMarketPrice"])
        closes = [
            round(float(x), 2)
            for x in (item.get("indicators", {}).get("quote", [{}])[0].get("close") or [])
            if isinstance(x, (int, float))
        ]
        prev = m.get("chartPreviousClose") or (closes[-2] if len(closes) >= 2 else price)
        chg_pct = m.get("regularMarketChangePercent")
        if chg_pct is None and len(closes) >= 2 and closes[-2]:
            chg = price - closes[-2]
            chg_pct = (chg / closes[-2]) * 100.0
        elif chg_pct is None and prev:
            chg = price - prev
            chg_pct = (chg / prev) * 100.0
        else:
            chg = price - price / (1.0 + (chg_pct or 0) / 100.0)
        spark = closes[-22:]
        if not spark or abs(spark[-1] - price) > price * 0.0005:
            spark.append(round(price, 2))
        return {
            "p": round(price, 2),
            "c": round(float(chg), 2),
            "pct": round(float(chg_pct or 0), 2),
            "cur": str(m.get("currency") or "USD"),
            "ex": str(m.get("fullExchangeName") or m.get("exchangeName") or ""),
            "t": int(m.get("regularMarketTime") or 0),
            "s": spark,
        }
    except Exception as e:
        print(f"  [warn] Yahoo quote failed for {symbol}: {e}")
        return None


def collect_sec_annual_duration(us_gaap, tag_list, unit="USD"):
    """按财年结束日提取 10-K 全年（340–385天）周期值，优先靠前标签与最新重述。"""
    best = {}  # end_date -> dict
    for prio, tag in enumerate(tag_list):
        if tag not in us_gaap:
            continue
        rows = us_gaap[tag].get("units", {}).get(unit) or []
        for r in rows:
            if r.get("form") not in ("10-K", "10-K/A"):
                continue
            start, end, val = r.get("start"), r.get("end"), r.get("val")
            if not start or not end or val is None:
                continue
            try:
                days = (parse_date(end) - parse_date(start)).days
            except Exception:
                continue
            if not (340 <= days <= 385):
                continue
            filed = r.get("filed", "")
            prev = best.get(end)
            if prev is None or prio < prev["prio"] or (prio == prev["prio"] and filed > prev["filed"]):
                best[end] = {"end": end, "val": float(val), "filed": filed, "prio": prio, "fy": r.get("fy")}
    return best


def collect_sec_instant(us_gaap, tag_list, unit="USD"):
    """提取 10-K 期末时点值（资产负债表）。"""
    best = {}  # end_date -> dict
    for prio, tag in enumerate(tag_list):
        if tag not in us_gaap:
            continue
        rows = us_gaap[tag].get("units", {}).get(unit) or []
        for r in rows:
            if r.get("form") not in ("10-K", "10-K/A"):
                continue
            end, val = r.get("end"), r.get("val")
            if not end or val is None:
                continue
            filed = r.get("filed", "")
            prev = best.get(end)
            if prev is None or prio < prev["prio"] or (prio == prev["prio"] and filed > prev["filed"]):
                best[end] = {"end": end, "val": float(val), "filed": filed, "prio": prio}
    return best


def fetch_text(url, ua=SEC_UA):
    req = urllib.request.Request(url, headers={"User-Agent": ua})
    with urllib.request.urlopen(req, timeout=20) as resp:
        return resp.read().decode("utf-8", errors="ignore")


def fetch_sec_class_a_per_share(cik):
    """
    针对多类别普通股公司（如 Visa），SEC companyfacts 的扁平 API 不含分维度 Class A 稀释股本与 EPS。
    从该公司最近 2 份官方 10-K 的 FilingSummary.xml -> 合并利润表（R*.htm）直接解析官方披露的
    Class A Diluted EPS 与 Diluted Weighted-average Shares Outstanding（5 年全覆盖）。
    """
    sub = fetch_json(f"https://data.sec.gov/submissions/CIK{cik}.json", ua=SEC_UA)
    recent = sub["filings"]["recent"]
    ten_ks = []
    for i, form in enumerate(recent["form"]):
        if form == "10-K":
            ten_ks.append((recent["filingDate"][i], recent["accessionNumber"][i]))
            if len(ten_ks) >= 3:
                break

    cik_int = str(int(cik))
    eps_by_yr, sh_by_yr = {}, {}
    for _, accn in ten_ks:
        accn_nodash = accn.replace("-", "")
        base = f"https://www.sec.gov/Archives/edgar/data/{cik_int}/{accn_nodash}/"
        try:
            xml_txt = fetch_text(base + "FilingSummary.xml", ua=SEC_UA)
            root = ET.fromstring(xml_txt)
            ops_file = None
            for rep in root.findall(".//Report"):
                sn = (rep.findtext("ShortName") or "").upper()
                if "STATEMENTS OF OPERATIONS" in sn or "STATEMENT OF OPERATIONS" in sn:
                    ops_file = rep.findtext("HtmlFileName")
                    break
            if not ops_file:
                continue
            time.sleep(0.2)
            html = fetch_text(base + ops_file, ua=SEC_UA)
            years = []
            in_class_a = False
            for tr in re.findall(r"<tr[^>]*>.*?</tr>", html, re.S):
                cells = [
                    re.sub(r"\s+", " ", re.sub(r"<[^>]+>", "", c)).replace("&#160;", "").strip()
                    for c in re.findall(r"<t[hd][^>]*>.*?</t[hd]>", tr, re.S)
                ]
                non_empty = [c for c in cells if c]
                if not non_empty:
                    continue
                if not years and all(re.search(r"20\d\d", c) for c in non_empty) and len(non_empty) >= 2:
                    years = [int(re.search(r"(20\d\d)", c).group(1)) for c in non_empty]
                    continue
                head = non_empty[0].lower()
                if "class a common stock" in head:
                    in_class_a = True
                    continue
                if in_class_a and ("class b" in head or "class c" in head):
                    in_class_a = False
                    continue
                if not in_class_a or not years:
                    continue
                nums = [
                    float(m.group(0).replace(",", ""))
                    for c in non_empty[1:]
                    for m in [re.search(r"\d[\d,]*\.?\d*", c)]
                    if m
                ]
                if len(nums) < len(years):
                    continue
                if "diluted earnings per share" in head:
                    for y, val in zip(years, nums):
                        eps_by_yr.setdefault(y, val)
                elif "diluted weighted-average shares" in head:
                    # 表格单位为 Millions -> 转为股数
                    for y, val in zip(years, nums):
                        sh_by_yr.setdefault(y, val * 1e6)
        except Exception as e:
            print(f"  [warn] R-table parse failed for CIK {cik} {accn}: {e}")
        time.sleep(0.2)
    return eps_by_yr, sh_by_yr


def nearest_instant(instant_map, target_end):
    if target_end in instant_map:
        return instant_map[target_end]["val"]
    td = parse_date(target_end)
    for k, v in instant_map.items():
        if abs((parse_date(k) - td).days) <= 7:
            return v["val"]
    return None


def build_us_stock(cfg):
    print(f"[US] Fetching {cfg['symbol']} (CIK {cfg['cik']}) from SEC EDGAR...")
    facts = fetch_json(f"https://data.sec.gov/api/xbrl/companyfacts/CIK{cfg['cik']}.json", ua=SEC_UA)
    ug = facts["facts"].get("us-gaap", {})

    dur = {k: collect_sec_annual_duration(ug, tags, "USD") for k, tags in US_DURATION_TAGS.items()}
    ins = {k: collect_sec_instant(ug, tags, "USD") for k, tags in US_INSTANT_TAGS.items()}
    eps_map = collect_sec_annual_duration(ug, US_PER_SHARE_TAGS["eps"], "USD/shares")
    dps_map = collect_sec_annual_duration(ug, US_PER_SHARE_TAGS["dps"], "USD/shares")
    sh_map = collect_sec_annual_duration(ug, US_SHARE_TAGS, "shares")

    # 若 companyfacts 缺失 EPS / 稀释股本（多类别普通股，如 Visa），从官方 10-K 合并利润表直接解析
    class_a_eps, class_a_sh = ({}, {})
    if not sh_map or not eps_map:
        class_a_eps, class_a_sh = fetch_sec_class_a_per_share(cfg["cik"])

    # 取营收和净利都存在的最近 5 个完整财年
    valid_ends = sorted(set(dur["rev"].keys()) & set(dur["ni"].keys()))
    # 去重相近日期（如 52/53 周财年重述日期差几天）
    dedup_ends = []
    for e in valid_ends:
        if dedup_ends and abs((parse_date(e) - parse_date(dedup_ends[-1])).days) < 60:
            dedup_ends[-1] = e
        else:
            dedup_ends.append(e)
    recent_ends = dedup_ends[-5:]

    annuals = []
    scale = 1e9  # $B
    for end in recent_ends:
        fy_year = (parse_date(end) - dt.timedelta(days=15)).year
        rev = dur["rev"][end]["val"]
        ni = dur["ni"][end]["val"]
        gp = dur["gp"].get(end, {}).get("val")
        cor = dur["cor"].get(end, {}).get("val")
        if gp is None and cor is not None:
            gp = rev - cor
        op_inc = dur["opInc"].get(end, {}).get("val")
        pretax = dur["pretax"].get(end, {}).get("val")
        interest = abs(dur["interest"].get(end, {}).get("val") or 0.0)
        if op_inc is None and pretax is not None:
            op_inc = pretax + interest
        ocf = dur["ocf"].get(end, {}).get("val")
        capex = abs(dur["capex"].get(end, {}).get("val") or 0.0) if end in dur["capex"] else None
        fcf = (ocf - capex) if (ocf is not None and capex is not None) else None
        div_raw = abs(dur["div"].get(end, {}).get("val") or 0.0)
        buyback_raw = abs(dur["buyback"].get(end, {}).get("val") or 0.0)

        assets = nearest_instant(ins["assets"], end)
        liab = nearest_instant(ins["liab"], end)
        equity = nearest_instant(ins["equity"], end)
        cash = nearest_instant(ins["cash"], end) or 0.0
        lt_debt = nearest_instant(ins["ltDebt"], end) or 0.0
        st_debt = nearest_instant(ins["stDebt"], end) or 0.0
        total_debt = lt_debt + st_debt

        shares = sh_map.get(end, {}).get("val") or class_a_sh.get(fy_year)
        eps = eps_map.get(end, {}).get("val") or class_a_eps.get(fy_year)
        if eps is None and shares:
            eps = ni / shares
        dps = dps_map.get(end, {}).get("val")
        implied_dps = (div_raw / shares) if (div_raw > 0 and shares) else None
        # 若公司 XBRL 仅把单季派息率标在了 12 个月标签上（如 Visa 标 0.67 而非全年 2.68），按现金分红总额/股本还原全年 DPS
        if implied_dps and (dps is None or dps == 0 or dps < implied_dps * 0.5):
            dps = implied_dps
        if dps is None:
            dps = 0.0

        gm_pct = (gp / rev * 100.0) if (gp is not None and rev) else None
        om_pct = (op_inc / rev * 100.0) if (op_inc is not None and rev) else None
        nm_pct = (ni / rev * 100.0) if rev else None
        roe_pct = (ni / equity * 100.0) if (equity and equity > 0) else None

        # ROIC = NOPAT / Invested Capital（对净现金巨头设底，避免分母过小扭曲）
        roic_pct = None
        if op_inc is not None and equity and equity > 0:
            tax = dur["tax"].get(end, {}).get("val")
            eff_tax = (tax / pretax) if (tax is not None and pretax and pretax > 0) else 0.21
            eff_tax = max(0.10, min(0.30, eff_tax))
            nopat = op_inc * (1.0 - eff_tax)
            inv_cap = max(equity + total_debt - cash, equity * 0.65)
            roic_pct = nopat / inv_cap * 100.0

        fcf_conv = (fcf / ni * 100.0) if (fcf is not None and ni and ni > 0) else None
        debt_ratio = (liab / assets * 100.0) if (liab is not None and assets and assets > 0) else None

        annuals.append({
            "fy": f"FY{fy_year}",
            "end": end,
            "rev": r2(rev / scale),
            "ni": r2(ni / scale),
            "gmPct": r1(gm_pct),
            "omPct": r1(om_pct),
            "nmPct": r1(nm_pct),
            "roePct": r1(roe_pct),
            "roicPct": r1(roic_pct),
            "ocf": r2(ocf / scale) if ocf is not None else None,
            "capex": r2(capex / scale) if capex is not None else None,
            "fcf": r2(fcf / scale) if fcf is not None else None,
            "fcfConvPct": r1(fcf_conv),
            "divTotal": r2(div_raw / scale),
            "buyback": r2(buyback_raw / scale),
            "dps": round(dps, 2),
            "eps": round(eps, 2) if eps is not None else None,
            "sharesUnit": round(shares / scale, 3) if shares else None,
            "debtRatioPct": r1(debt_ratio),
        })

    latest = annuals[-1]
    first = annuals[0]
    n_span = len(annuals) - 1
    drops = sum(
        1 for i in range(1, len(annuals))
        if annuals[i]["ni"] is not None and annuals[i - 1]["ni"] and annuals[i]["ni"] < annuals[i - 1]["ni"] * 0.8
    )
    fcf_payout = (latest["divTotal"] / latest["fcf"] * 100.0) if (latest["fcf"] and latest["fcf"] > 0) else None
    sum_div_5y = sum(a["divTotal"] or 0.0 for a in annuals)
    sum_fcf_5y = sum(a["fcf"] or 0.0 for a in annuals if a["fcf"] is not None)
    fcf_payout_5y = (sum_div_5y / sum_fcf_5y * 100.0) if sum_fcf_5y > 0 else None
    ni_payout = (latest["divTotal"] / latest["ni"] * 100.0) if (latest["ni"] and latest["ni"] > 0) else None
    fcf_ps = round(latest["fcf"] / latest["sharesUnit"], 2) if (latest["fcf"] is not None and latest["sharesUnit"]) else None

    time.sleep(0.25)
    quote = fetch_yahoo_quote(cfg["quoteSymbol"])

    return {
        "id": cfg["id"],
        "symbol": cfg["symbol"],
        "quoteSymbol": cfg["quoteSymbol"],
        "market": "US",
        "currency": "USD",
        "unitLabel": "$B",
        "track": cfg["track"],
        "name": cfg["name"],
        "cnName": cfg["cnName"],
        "sector": cfg["sector"],
        "sourceLabel": "SEC EDGAR 10-K",
        "sourceUrl": f"https://www.sec.gov/cgi-bin/browse-edgar?action=getcompany&CIK={cfg['cik']}&type=10-K",
        "latestFY": latest["fy"],
        "latestEnd": latest["end"],
        "sharesUnit": latest["sharesUnit"],
        "eps": latest["eps"],
        "dps": latest["dps"],
        "fcfPerShare": fcf_ps,
        "divTotalUnit": latest["divTotal"],
        "buybackUnit": latest["buyback"],
        "shareholderReturnUnit": r2((latest["divTotal"] or 0) + (latest["buyback"] or 0)),
        "buybackIncluded": True,
        "summary": {
            "revLatest": latest["rev"],
            "revCagr": cagr(first["rev"], latest["rev"], n_span),
            "niLatest": latest["ni"],
            "niCagr": cagr(first["ni"], latest["ni"], n_span),
            "gmLatest": latest["gmPct"],
            "omLatest": latest["omPct"],
            "nmLatest": latest["nmPct"],
            "roeLatest": latest["roePct"],
            "roeAvg5y": avg_valid([a["roePct"] for a in annuals]),
            "roicLatest": latest["roicPct"],
            "roicAvg5y": avg_valid([a["roicPct"] for a in annuals]),
            "ocfLatest": latest["ocf"],
            "capexLatest": latest["capex"],
            "fcfLatest": latest["fcf"],
            "fcfConvLatest": latest["fcfConvPct"],
            "fcfConvAvg5y": avg_valid([a["fcfConvPct"] for a in annuals]),
            "fcfPayoutPct": r1(fcf_payout),
            "fcfPayout5yPct": r1(fcf_payout_5y),
            "niPayoutPct": r1(ni_payout),
            "debtRatioPct": latest["debtRatioPct"],
            "dpsCagr": cagr(first["dps"], latest["dps"], n_span),
            "profitDropYears": drops,
        },
        "annuals": annuals,
        "fallbackQuote": quote,
    }


def build_cn_stock(cfg):
    print(f"[CN] Fetching {cfg['symbol']} ({cfg['cnName']}) from Eastmoney F10...")
    f10 = fetch_json(
        f"https://emweb.securities.eastmoney.com/PC_HSF10/NewFinanceAnalysis/ZYZBAjaxNew?type=1&code={cfg['emCode']}"
    )["data"]
    # 取最近 5 个完整年报（降序转升序）
    f10_5 = sorted(f10[:5], key=lambda x: x["REPORT_DATE"])
    dates_str = ",".join(x["REPORT_DATE"][:10] for x in f10_5)

    cf_rows = fetch_json(
        f"https://emweb.securities.eastmoney.com/PC_HSF10/NewFinanceAnalysis/xjllbAjaxNew"
        f"?companyType=4&reportDateType=1&reportType=1&dates={dates_str}&code={cfg['emCode']}"
    ).get("data") or []
    cf_by_date = {r["REPORT_DATE"][:10]: r for r in cf_rows}

    div_rows = fetch_json(
        f"https://datacenter-web.eastmoney.com/api/data/v1/get?reportName=RPT_SHAREBONUS_DET"
        f"&columns=SECURITY_CODE,REPORT_DATE,PRETAX_BONUS_RMB,EX_DIVIDEND_DATE,IMPL_PLAN_PROFILE,TOTAL_SHARES"
        f"&filter=(SECURITY_CODE=%22{cfg['secCode']}%22)&pageSize=30&sortColumns=REPORT_DATE&sortTypes=-1"
    )["result"]["data"]

    # 按财年汇总所有已实施现金分红（含中期/三季 + 年度分红！）
    div_by_year = {}  # year_str -> {"dps": float, "total_rmb": float, "shares": float}
    latest_shares = None
    for d in div_rows:
        sh = d.get("TOTAL_SHARES")
        if sh and latest_shares is None:
            latest_shares = float(sh)
        bonus_10 = d.get("PRETAX_BONUS_RMB")
        ex_date = d.get("EX_DIVIDEND_DATE")
        if not bonus_10 or not ex_date:
            continue
        yr = d["REPORT_DATE"][:4]
        dps_piece = float(bonus_10) / 10.0
        entry = div_by_year.setdefault(yr, {"dps": 0.0, "total_rmb": 0.0, "shares": float(sh or 0)})
        entry["dps"] += dps_piece
        if sh:
            entry["total_rmb"] += dps_piece * float(sh)
            entry["shares"] = float(sh)

    scale = 1e8  # ¥亿
    annuals = []
    for row in f10_5:
        end = row["REPORT_DATE"][:10]
        yr = end[:4]
        rev = float(row["TOTALOPERATEREVE"])
        ni = float(row["PARENTNETPROFIT"])
        eps = float(row["EPSJB"]) if row.get("EPSJB") is not None else None
        gm_pct = float(row["XSMLL"]) if row.get("XSMLL") is not None else None
        nm_pct = float(row["XSJLL"]) if row.get("XSJLL") is not None else None
        roe_pct = float(row["ROEJQ"]) if row.get("ROEJQ") is not None else None
        roic_pct = float(row["ROIC"]) if row.get("ROIC") is not None else None
        debt_ratio = float(row["ZCFZL"]) if row.get("ZCFZL") is not None else None

        cf = cf_by_date.get(end, {})
        ocf = float(cf["NETCASH_OPERATE"]) if cf.get("NETCASH_OPERATE") is not None else None
        capex = abs(float(cf["CONSTRUCT_LONG_ASSET"])) if cf.get("CONSTRUCT_LONG_ASSET") is not None else None
        fcf = (ocf - capex) if (ocf is not None and capex is not None) else None
        fcf_conv = (fcf / ni * 100.0) if (fcf is not None and ni > 0) else None

        d_info = div_by_year.get(yr, {})
        dps = round(d_info.get("dps", 0.0), 3)
        shares = d_info.get("shares") or latest_shares or (ni / eps if eps else None)
        div_total = d_info.get("total_rmb") or (dps * shares if (dps and shares) else 0.0)

        annuals.append({
            "fy": f"{yr}年报",
            "end": end,
            "rev": r2(rev / scale),
            "ni": r2(ni / scale),
            "gmPct": r1(gm_pct),
            "omPct": None,
            "nmPct": r1(nm_pct),
            "roePct": r1(roe_pct),
            "roicPct": r1(roic_pct),
            "ocf": r2(ocf / scale) if ocf is not None else None,
            "capex": r2(capex / scale) if capex is not None else None,
            "fcf": r2(fcf / scale) if fcf is not None else None,
            "fcfConvPct": r1(fcf_conv),
            "divTotal": r2(div_total / scale),
            "buyback": 0.0,
            "dps": round(dps, 2),
            "eps": round(eps, 2) if eps is not None else None,
            "sharesUnit": round(shares / scale, 3) if shares else None,
            "debtRatioPct": r1(debt_ratio),
        })

    latest = annuals[-1]
    first = annuals[0]
    n_span = len(annuals) - 1
    drops = sum(
        1 for i in range(1, len(annuals))
        if annuals[i]["ni"] is not None and annuals[i - 1]["ni"] and annuals[i]["ni"] < annuals[i - 1]["ni"] * 0.8
    )
    shares_u = round(latest_shares / scale, 3) if latest_shares else latest["sharesUnit"]
    fcf_payout = (latest["divTotal"] / latest["fcf"] * 100.0) if (latest["fcf"] and latest["fcf"] > 0) else None
    sum_div_5y = sum(a["divTotal"] or 0.0 for a in annuals)
    sum_fcf_5y = sum(a["fcf"] or 0.0 for a in annuals if a["fcf"] is not None)
    fcf_payout_5y = (sum_div_5y / sum_fcf_5y * 100.0) if sum_fcf_5y > 0 else None
    ni_payout = (latest["divTotal"] / latest["ni"] * 100.0) if (latest["ni"] and latest["ni"] > 0) else None
    fcf_ps = round(latest["fcf"] / shares_u, 2) if (latest["fcf"] is not None and shares_u) else None

    time.sleep(0.25)
    quote = fetch_yahoo_quote(cfg["quoteSymbol"])

    return {
        "id": cfg["id"],
        "symbol": cfg["symbol"],
        "quoteSymbol": cfg["quoteSymbol"],
        "market": "CN",
        "currency": "CNY",
        "unitLabel": "¥亿",
        "track": cfg["track"],
        "name": cfg["name"],
        "cnName": cfg["cnName"],
        "sector": cfg["sector"],
        "sourceLabel": "A 股经审计年报",
        "sourceUrl": f"https://emweb.securities.eastmoney.com/pc_hsf10/pages/index.html?type=web&code={cfg['emCode']}#/cwfx",
        "latestFY": latest["fy"],
        "latestEnd": latest["end"],
        "sharesUnit": shares_u,
        "eps": latest["eps"],
        "dps": latest["dps"],
        "fcfPerShare": fcf_ps,
        "divTotalUnit": latest["divTotal"],
        "buybackUnit": 0.0,
        "shareholderReturnUnit": latest["divTotal"],
        "buybackIncluded": False,
        "summary": {
            "revLatest": latest["rev"],
            "revCagr": cagr(first["rev"], latest["rev"], n_span),
            "niLatest": latest["ni"],
            "niCagr": cagr(first["ni"], latest["ni"], n_span),
            "gmLatest": latest["gmPct"],
            "omLatest": latest["omPct"],
            "nmLatest": latest["nmPct"],
            "roeLatest": latest["roePct"],
            "roeAvg5y": avg_valid([a["roePct"] for a in annuals]),
            "roicLatest": latest["roicPct"],
            "roicAvg5y": avg_valid([a["roicPct"] for a in annuals]),
            "ocfLatest": latest["ocf"],
            "capexLatest": latest["capex"],
            "fcfLatest": latest["fcf"],
            "fcfConvLatest": latest["fcfConvPct"],
            "fcfConvAvg5y": avg_valid([a["fcfConvPct"] for a in annuals]),
            "fcfPayoutPct": r1(fcf_payout),
            "fcfPayout5yPct": r1(fcf_payout_5y),
            "niPayoutPct": r1(ni_payout),
            "debtRatioPct": latest["debtRatioPct"],
            "dpsCagr": cagr(first["dps"], latest["dps"], n_span),
            "profitDropYears": drops,
        },
        "annuals": annuals,
        "fallbackQuote": quote,
    }


def main():
    stocks = []
    for cfg in US_STOCKS:
        stocks.append(build_us_stock(cfg))
    for cfg in CN_STOCKS:
        stocks.append(build_cn_stock(cfg))

    out = {
        "generatedAt": dt.datetime.now(dt.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "asOf": dt.date.today().isoformat(),
        "sources": {
            "us": "美国证监会 SEC EDGAR 官方 XBRL 10-K 年报（GAAP 口径）",
            "cn": "东方财富 F10 经审计年报、现金流量表及实施分红明细（含中期+年度）",
            "quotes": "api.dada.you（Yahoo Finance 延迟行情与近 30 日折线）",
        },
        "stocks": stocks,
    }
    OUT_PATH.parent.mkdir(parents=True, exist_ok=True)
    OUT_PATH.write_text(json.dumps(out, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"\nWrote {len(stocks)} stocks to {OUT_PATH}")
    print("\n--- Verification Summary ---")
    for s in stocks:
        sm = s["summary"]
        p = (s["fallbackQuote"] or {}).get("p")
        pe = round(p / s["eps"], 1) if (p and s["eps"]) else None
        dy = round(s["dps"] / p * 100, 2) if (p and s["dps"] is not None) else None
        mc = p * s["sharesUnit"] if (p and s["sharesUnit"]) else None
        sy = round(s["shareholderReturnUnit"] / mc * 100, 2) if mc else None
        print(
            f"{s['symbol']:10s} {s['cnName']:6s} | {s['latestFY']:6s} | "
            f"P={p} PE={pe} DY={dy}% SY={sy}% | "
            f"ROE5Y={sm['roeAvg5y']}% ROIC5Y={sm['roicAvg5y']}% GM={sm['gmLatest']}% | "
            f"FCF={sm['fcfLatest']}{s['unitLabel']} Conv5Y={sm['fcfConvAvg5y']}% FCFPay={sm['fcfPayoutPct']}% (5Y:{sm['fcfPayout5yPct']}%)"
        )


if __name__ == "__main__":
    main()
