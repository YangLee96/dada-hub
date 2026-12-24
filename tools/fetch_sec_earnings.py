#!/usr/bin/env python3
"""
从美国证监会 SEC EDGAR 官方 XBRL API（data.sec.gov）拉取核心美股科技与 AI 龙头
最近 8 个完整季度的 10-K / 10-Q 财报数据，输出至 finance/earnings/data/earnings.json。
仅使用 Python 标准库；每次请求带合法 User-Agent 并节流 0.25s。
"""
import datetime as dt
import json
import pathlib
import time
import urllib.request

ROOT = pathlib.Path(__file__).resolve().parent.parent
OUT_PATH = ROOT / "finance" / "earnings" / "data" / "earnings.json"
UA = "dada-lab-finance-research/1.0 (https://lab.dada.you/finance/)"

COMPANIES = [
    {
        "id": "nvda", "symbol": "NVDA", "cik": "0001045810",
        "name": "NVIDIA", "cnName": "英伟达", "sector": "AI 芯片",
        "aiId": "nvidia-gpu",
        "tagline": "全球 AI 算力核心卖水人，数据中心业务决定整条产业链景气度。",
        "watchpoints": [
            "数据中心营收增速与毛利率能否维持 70%+ 高位",
            "新一代架构产能爬坡节奏与大客户（微软/Meta/谷歌/亚马逊）CapEx 持续性",
            "定制 ASIC（博通/Google TPU）与 AMD 带来的中长期份额博弈"
        ]
    },
    {
        "id": "msft", "symbol": "MSFT", "cik": "0000789019",
        "name": "Microsoft", "cnName": "微软", "sector": "智算云与软件",
        "aiId": "azure-ai",
        "tagline": "Azure 智算云与企业软件双引擎，最能直观验证 AI 商业化付费转化。",
        "watchpoints": [
            "Azure 增速中 AI 服务贡献占比是否持续扩大",
            "巨额资本开支（CapEx）折旧对营业利润率的阶段性挤压",
            "Copilot 商业席位渗透率与传统 Office/云基盘稳健度"
        ]
    },
    {
        "id": "googl", "symbol": "GOOGL", "cik": "0001652044",
        "name": "Alphabet", "cnName": "谷歌母公司", "sector": "智算云与大模型",
        "aiId": "google-gemini",
        "tagline": "手握搜索现金牛、自研 TPU 与 Google Cloud，全栈自研 AI 成本优势最明显。",
        "watchpoints": [
            "搜索广告在 AI Overview 时代能否保持两位数增长与点击变现",
            "Google Cloud 营收增速与营业利润率扩张斜率",
            "自研 TPU 带来的算力成本控制与资本开支回报效率"
        ]
    },
    {
        "id": "amzn", "symbol": "AMZN", "cik": "0001018724",
        "name": "Amazon", "cnName": "亚马逊", "sector": "智算云与零售",
        "aiId": "aws-bedrock",
        "tagline": "全球第一公有云 AWS 叠加高效率零售物流，重资产投入换长期护城河。",
        "watchpoints": [
            "AWS 营收再加速节奏与 30%+ 高营业利润率可持续性",
            "自研芯片 Trainium 放量进度与全公司年度千亿级 CapEx 现金流覆盖",
            "北美零售履约降本与广告业务高毛利拉动"
        ]
    },
    {
        "id": "aapl", "symbol": "AAPL", "cik": "0000320193",
        "name": "Apple", "cnName": "苹果", "sector": "端侧生态",
        "aiId": None,
        "tagline": "极低 CapEx、超高自由现金流的消费电子与服务印钞机，观察端侧 AI 换机周期。",
        "watchpoints": [
            "iPhone 出货量与端侧 AI 功能是否真正拉动高端换机周期",
            "高毛利服务业务（App Store/iCloud/搜索分成）占比与增速",
            "大中华区营收企稳情况与极高回购分红节奏"
        ]
    },
    {
        "id": "meta", "symbol": "META", "cik": "0001326801",
        "name": "Meta", "cnName": "Meta 平台", "sector": "AI 广告与社交",
        "aiId": None,
        "tagline": "把 AI 推荐算法直接变现成广告印钞机，同时是全球最激进的算力买家之一。",
        "watchpoints": [
            "AI 推荐与广告投放提效带来的展示量与单价双升",
            "激进上调的 AI 基础设施 CapEx 预算与 Reality Labs 亏损控制",
            "自由现金流在千亿级资本开支下能否保持充裕"
        ]
    },
    {
        "id": "avgo", "symbol": "AVGO", "cik": "0001730168",
        "name": "Broadcom", "cnName": "博通", "sector": "AI 芯片与网络",
        "aiId": "broadcom-asic",
        "tagline": "云巨头自研 AI ASIC 与高速以太网交换芯片双龙头，叠加高毛利企业软件现金流。",
        "watchpoints": [
            "定制 AI XPU（ASIC）订单放量与大客户扩展进度",
            "AI 集群以太网高速互联芯片需求增速",
            "高盈利软件业务整合后的整体毛利率与自由现金流转化率"
        ]
    },
    {
        "id": "amd", "symbol": "AMD", "cik": "0000002488",
        "name": "AMD", "cnName": "超威半导体", "sector": "AI 芯片",
        "aiId": "amd-instinct",
        "tagline": "数据中心 CPU 持续攻城略地，Instinct GPU 作为第二供应商承接溢出算力需求。",
        "watchpoints": [
            "数据中心 GPU（Instinct 系列）季度放量与客户复购节奏",
            "EPYC 服务器 CPU 份额扩张与整体毛利率爬坡",
            "ROCm 软件生态追赶进度与研发费用投入比"
        ]
    },
    {
        "id": "tsla", "symbol": "TSLA", "cik": "0001318605",
        "name": "Tesla", "cnName": "特斯拉", "sector": "物理世界 AI",
        "aiId": "tesla-optimus",
        "tagline": "汽车与储能撑起当下现金流，资本市场估值重心已向 FSD 智驾与人形机器人倾斜。",
        "watchpoints": [
            "汽车整车毛利率底部企稳与储能业务高速放量对冲",
            "AI 训练集群与机器人研发推动的 CapEx / R&D 攀升",
            "FSD 订阅变现与 Robotaxi / Optimus 商业化节点"
        ]
    },
    {
        "id": "crwv", "symbol": "CRWV", "cik": "0001769628",
        "name": "CoreWeave", "cnName": "CoreWeave", "sector": "AI 专属算力云",
        "aiId": "coreweave",
        "tagline": "纯血 GPU 算力云（Neocloud）风向标，直观折射 AI 算力租赁需求与重资产杠杆。",
        "watchpoints": [
            "超高速营收增长与在手算力长约履约节奏",
            "高额资本开支（GPU 采购）与利息支出对净利润和现金流的压力",
            "大客户集中度变化与机房交付爬坡效率"
        ]
    }
]

# 各核心财务科目的 us-gaap 候选标签（按优先级排序）
CONCEPTS = {
    "revenue": [
        "RevenueFromContractWithCustomerExcludingAssessedTax",
        "Revenues",
        "SalesRevenueNet",
        "RevenueFromContractWithCustomerIncludingAssessedTax"
    ],
    "grossProfit": [
        "GrossProfit"
    ],
    "costOfRevenue": [
        "CostOfGoodsAndServicesSold",
        "CostOfRevenue",
        "CostOfGoodsAndServiceExcludingDepreciationDepletionAndAmortization"
    ],
    "opIncome": [
        "OperatingIncomeLoss"
    ],
    "netIncome": [
        "NetIncomeLoss",
        "ProfitLoss"
    ],
    "rd": [
        "ResearchAndDevelopmentExpense",
        "ResearchAndDevelopmentExpenseExcludingAcquiredInProcessCost",
        "TechnologyAndContentExpense"
    ],
    "ocf": [
        "NetCashProvidedByUsedInOperatingActivities",
        "NetCashProvidedByUsedInOperatingActivitiesContinuingOperations"
    ],
    "capex": [
        "PaymentsToAcquirePropertyPlantAndEquipment",
        "PaymentsToAcquireProductiveAssets",
        "CapitalExpendituresIncurredButNotYetPaid"
    ]
}

CASH_CONCEPTS = [
    "CashCashEquivalentsAndShortTermInvestments",
    "CashAndCashEquivalentsAtCarryingValue"
]


def parse_date(s):
    return dt.date.fromisoformat(s)


def fetch_json(url):
    req = urllib.request.Request(url, headers={"User-Agent": UA, "Accept": "application/json"})
    with urllib.request.urlopen(req, timeout=20) as resp:
        return json.loads(resp.read().decode("utf-8"))


def collect_periods(us_gaap, tag_list):
    """提取指定指标的所有合法 10-K/10-Q 周期值（按 (start, end) 去重，保留最新提交的修正值）。"""
    best = {}  # (start, end) -> dict
    for prio, tag in enumerate(tag_list):
        if tag not in us_gaap:
            continue
        units = us_gaap[tag].get("units", {})
        rows = units.get("USD") or []
        for r in rows:
            form = r.get("form")
            if form not in ("10-K", "10-Q", "10-K/A", "10-Q/A"):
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
            # 优先使用更靠前的标准标签；同一标签优先取最新 filed 的报告（处理重述）
            prev = best.get(key)
            if prev is None or (prio < prev["prio"]) or (prio == prev["prio"] and filed > prev["filed"]):
                best[key] = {
                    "start": start, "end": end, "days": days, "val": float(val),
                    "form": form, "fy": r.get("fy"), "fp": r.get("fp"),
                    "filed": filed, "accn": r.get("accn", ""), "prio": prio, "tag": tag
                }
    return list(best.values())


def extract_quarterly_series(rows):
    """
    从混合周期（单季 ~90d、半年 ~180d、9M ~270d、全年 ~365d）中精确还原全部单季值：
    1) 直接收录 75–108 天的单季记录；
    2) 用 YTD 差分（如 180d - 90d、270d - 180d）补齐现金流等只报累计值的单季；
    3) 用 10-K 全年（345–380d）减去同财年前三季之和（覆盖区间连续拼接）精确反推 Q4！
    """
    q_by_end = {}
    # 1. 直接单季（75–108 天）
    for r in rows:
        if 75 <= r["days"] <= 108:
            cur = q_by_end.get(r["end"])
            if cur is None or r["filed"] > cur["filed"]:
                q_by_end[r["end"]] = {
                    "start": r["start"], "end": r["end"], "val": r["val"],
                    "form": r["form"], "filed": r["filed"], "accn": r["accn"], "derived": False
                }

    # 按 start 建 YTD 索引，支持差分补单季（重点解决 Q2/Q3 OCF & CapEx 仅报 YTD 的常见情况）
    by_start = {}
    for r in rows:
        by_start.setdefault(r["start"], []).append(r)

    for start, group in by_start.items():
        # 按天数升序：~90 -> ~180 -> ~270 -> ~365
        group.sort(key=lambda x: x["days"])
        for i, cur in enumerate(group):
            if cur["end"] in q_by_end:
                continue
            # 找恰好比它少一个季度（差 75–108 天）且同 start 的前期累计
            for prev in reversed(group[:i]):
                diff = (parse_date(cur["end"]) - parse_date(prev["end"])).days
                if 75 <= diff <= 108:
                    q_start = (parse_date(prev["end"]) + dt.timedelta(days=1)).isoformat()
                    q_by_end[cur["end"]] = {
                        "start": q_start, "end": cur["end"], "val": cur["val"] - prev["val"],
                        "form": cur["form"], "filed": cur["filed"], "accn": cur["accn"], "derived": True
                    }
                    break

    # 3. 用 10-K 全年减去连续前三季，精确反推 Q4
    annuals = [r for r in rows if 345 <= r["days"] <= 380]
    for ann in sorted(annuals, key=lambda x: x["end"]):
        if ann["end"] in q_by_end:
            continue
        # 找落在 [ann.start, ann.end) 内的 3 个已有单季（按时间排序）
        a_start = parse_date(ann["start"])
        a_end = parse_date(ann["end"])
        inside = [
            q for q in q_by_end.values()
            if (parse_date(q["start"]) >= a_start - dt.timedelta(days=5))
            and (parse_date(q["end"]) < a_end - dt.timedelta(days=60))
        ]
        inside.sort(key=lambda x: x["end"])
        if len(inside) == 3:
            span = (parse_date(inside[-1]["end"]) - parse_date(inside[0]["start"])).days
            if 240 <= span <= 290:
                q4_start = (parse_date(inside[-1]["end"]) + dt.timedelta(days=1)).isoformat()
                q4_val = ann["val"] - sum(q["val"] for q in inside)
                q_by_end[ann["end"]] = {
                    "start": q4_start, "end": ann["end"], "val": q4_val,
                    "form": ann["form"], "filed": ann["filed"], "accn": ann["accn"], "derived": True
                }

    return q_by_end


def extract_latest_cash(us_gaap):
    best = None
    for prio, tag in enumerate(CASH_CONCEPTS):
        if tag not in us_gaap:
            continue
        rows = us_gaap[tag].get("units", {}).get("USD") or []
        valid = [r for r in rows if r.get("form") in ("10-K", "10-Q") and r.get("val") is not None and r.get("end")]
        if not valid:
            continue
        valid.sort(key=lambda r: (r["end"], r.get("filed", "")))
        latest = valid[-1]
        if best is None or latest["end"] > best["end"]:
            best = {"val": float(latest["val"]), "end": latest["end"], "tag": tag}
    return best


def calendar_q_label(end_iso):
    d = parse_date(end_iso)
    # 用季度中点（end - 45 天）对齐自然季度，确保财年错位公司（如 NVDA/AVGO/AAPL/MSFT）统一落到同一自然季
    mid = d - dt.timedelta(days=45)
    q = (mid.month - 1) // 3 + 1
    return f"{mid.year} Q{q}"


def round_b(val):
    return round(val / 1e9, 2) if val is not None else None


def build_company(cfg):
    url = f"https://data.sec.gov/api/xbrl/companyfacts/CIK{cfg['cik']}.json"
    raw = fetch_json(url)
    us_gaap = raw.get("facts", {}).get("us-gaap", {})

    series = {}
    for k, tags in CONCEPTS.items():
        periods = collect_periods(us_gaap, tags)
        series[k] = extract_quarterly_series(periods)

    # 以营收的季度结束日作为主时间轴
    rev_map = series["revenue"]
    ends = sorted(rev_map.keys())
    # 过滤掉极异常早期/重复近邻（相距 < 45 天只保留最新）
    dedup_ends = []
    for e in ends:
        if dedup_ends and (parse_date(e) - parse_date(dedup_ends[-1])).days < 45:
            dedup_ends[-1] = e
        else:
            dedup_ends.append(e)

    recent_ends = dedup_ends[-12:]  # 保留最近 12 季用于算 8 季 YoY
    quarters_all = []
    for e in recent_ends:
        rev = rev_map[e]["val"]
        gp_obj = series["grossProfit"].get(e)
        cor_obj = series["costOfRevenue"].get(e)
        gp = gp_obj["val"] if gp_obj else ((rev - cor_obj["val"]) if cor_obj else None)
        op = (series["opIncome"].get(e) or {}).get("val")
        ni = (series["netIncome"].get(e) or {}).get("val")
        rd = (series["rd"].get(e) or {}).get("val")
        ocf = (series["ocf"].get(e) or {}).get("val")
        capex = (series["capex"].get(e) or {}).get("val")
        if capex is not None:
            capex = abs(capex)
        fcf = (ocf - capex) if (ocf is not None and capex is not None) else None

        quarters_all.append({
            "end": e,
            "label": calendar_q_label(e),
            "form": rev_map[e]["form"],
            "filed": rev_map[e]["filed"],
            "accn": rev_map[e]["accn"],
            "rev": rev,
            "gp": gp,
            "op": op,
            "ni": ni,
            "rd": rd,
            "ocf": ocf,
            "capex": capex,
            "fcf": fcf
        })

    # 计算 YoY 同比（与 4 个季度前对比，校验时间间隔 340–390 天）
    display_q = []
    start_idx = max(0, len(quarters_all) - 8)
    for i in range(start_idx, len(quarters_all)):
        q = quarters_all[i]
        rev_yoy = None
        ni_yoy = None
        if i >= 4:
            prev = quarters_all[i - 4]
            gap = (parse_date(q["end"]) - parse_date(prev["end"])).days
            if 340 <= gap <= 395:
                if prev["rev"] and prev["rev"] > 0:
                    rev_yoy = round((q["rev"] - prev["rev"]) / prev["rev"] * 100, 1)
                if prev["ni"] and prev["ni"] > 0 and q["ni"] is not None:
                    ni_yoy = round((q["ni"] - prev["ni"]) / prev["ni"] * 100, 1)

        gm = round(q["gp"] / q["rev"] * 100, 1) if (q["gp"] is not None and q["rev"]) else None
        om = round(q["op"] / q["rev"] * 100, 1) if (q["op"] is not None and q["rev"]) else None
        nm = round(q["ni"] / q["rev"] * 100, 1) if (q["ni"] is not None and q["rev"]) else None
        rd_pct = round(q["rd"] / q["rev"] * 100, 1) if (q["rd"] is not None and q["rev"]) else None
        capex_pct = round(q["capex"] / q["rev"] * 100, 1) if (q["capex"] is not None and q["rev"]) else None

        display_q.append({
            "label": q["label"],
            "end": q["end"],
            "form": q["form"],
            "filed": q["filed"],
            "revB": round_b(q["rev"]),
            "revYoY": rev_yoy,
            "gpB": round_b(q["gp"]),
            "gmPct": gm,
            "opB": round_b(q["op"]),
            "omPct": om,
            "niB": round_b(q["ni"]),
            "niYoY": ni_yoy,
            "nmPct": nm,
            "rdB": round_b(q["rd"]),
            "rdPct": rd_pct,
            "ocfB": round_b(q["ocf"]),
            "capexB": round_b(q["capex"]),
            "capexPct": capex_pct,
            "fcfB": round_b(q["fcf"])
        })

    # TTM（最近 4 季滚动合计）
    last4 = quarters_all[-4:] if len(quarters_all) >= 4 else quarters_all
    ttm_rev = sum(x["rev"] for x in last4)
    ttm_ni = sum(x["ni"] for x in last4 if x["ni"] is not None) if all(x["ni"] is not None for x in last4) else None
    ttm_capex = sum(x["capex"] for x in last4 if x["capex"] is not None) if all(x["capex"] is not None for x in last4) else None
    ttm_fcf = sum(x["fcf"] for x in last4 if x["fcf"] is not None) if all(x["fcf"] is not None for x in last4) else None
    ttm_rd = sum(x["rd"] for x in last4 if x["rd"] is not None) if all(x["rd"] is not None for x in last4) else None

    cash = extract_latest_cash(us_gaap)
    latest_q = display_q[-1]
    cik_int = str(int(cfg["cik"]))
    latest_accn = quarters_all[-1]["accn"]
    sec_filing_url = (
        f"https://www.sec.gov/Archives/edgar/data/{cik_int}/{latest_accn.replace('-', '')}/"
        if latest_accn else f"https://www.sec.gov/edgar/browse/?CIK={cfg['cik']}"
    )

    return {
        "id": cfg["id"],
        "symbol": cfg["symbol"],
        "cik": cfg["cik"],
        "name": cfg["name"],
        "cnName": cfg["cnName"],
        "entityName": raw.get("entityName", cfg["name"]),
        "sector": cfg["sector"],
        "aiId": cfg["aiId"],
        "tagline": cfg["tagline"],
        "watchpoints": cfg["watchpoints"],
        "secBrowseUrl": f"https://www.sec.gov/edgar/browse/?CIK={cfg['cik']}",
        "secLatestUrl": sec_filing_url,
        "cashB": round_b(cash["val"]) if cash else None,
        "ttm": {
            "revB": round_b(ttm_rev),
            "niB": round_b(ttm_ni),
            "rdB": round_b(ttm_rd),
            "capexB": round_b(ttm_capex),
            "fcfB": round_b(ttm_fcf)
        },
        "latest": latest_q,
        "quarters": display_q
    }


def main():
    out = []
    for cfg in COMPANIES:
        rec = build_company(cfg)
        lt = rec["latest"]
        print(
            f"{rec['symbol']:5s} | {lt['label']} ({lt['end']} {lt['form']:4s}) | "
            f"Rev=${lt['revB']}B (YoY {lt['revYoY']}%) | GM={lt['gmPct']}% | "
            f"NI=${lt['niB']}B (NM {lt['nmPct']}%) | CapEx=${lt['capexB']}B | FCF=${lt['fcfB']}B | q={len(rec['quarters'])}"
        )
        out.append(rec)
        time.sleep(0.25)

    payload = {
        "source": "SEC EDGAR Official XBRL (10-K / 10-Q)",
        "unit": "USD_BILLION",
        "companies": out
    }
    OUT_PATH.parent.mkdir(parents=True, exist_ok=True)
    OUT_PATH.write_text(json.dumps(payload, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"\nSaved {len(out)} companies -> {OUT_PATH} ({OUT_PATH.stat().st_size} bytes)")


if __name__ == "__main__":
    main()
