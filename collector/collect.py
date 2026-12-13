import argparse, datetime as dt, json, os, time
import akshare as ak, baostock as bs, requests
from ths import reasons
from logic import last_days, find_pairs, promoted

def retry(fn):
    for i in range(3):
        try: return fn()
        except Exception as e:
            err = e; time.sleep(5 * (i + 1))
    raise err

def num(v):
    try:
        f = float(v); return None if f != f else f
    except (TypeError, ValueError): return None

def pool(date):
    df = retry(lambda: ak.stock_zt_pool_em(date=date.replace("-", "")))
    if df is None or df.empty: raise RuntimeError(f"{date} 涨停池为空")
    cols = dict(name="名称", industry="所属行业", first_seal="首次封板时间", last_seal="最后封板时间")
    nums = dict(boards="连板数", breaks="炸板次数", seal_fund="封板资金", amount="成交额", turnover="换手率", pct="涨跌幅", float_cap="流通市值")
    out = []
    for r in df.to_dict("records"):
        row = {"code": str(r["代码"]).zfill(6), "trade_date": date, "source": "akshare:eastmoney", "raw": json.dumps(r, ensure_ascii=False, default=str)}
        row.update({k: r.get(v) for k, v in cols.items()})
        row.update({k: num(r.get(v)) for k, v in nums.items()})
        out.append(row)
    return out

def bar(code, date):
    if code[0] not in "036": return None  # BaoStock 不含北交所
    rs = bs.query_history_k_data_plus(("sh." if code[0] == "6" else "sz.") + code, "open,high,low,close,preclose,tradestatus", start_date=date, end_date=date, frequency="d", adjustflag="3")
    if rs.error_code != "0" or not rs.next(): return None
    r = dict(zip(rs.fields, rs.get_row_data()))
    return r if r["tradestatus"] == "1" else None

def optional(fn, errors):
    try: return retry(fn)
    except Exception as e:
        errors.append(str(e)[:120]); return None

def build(target):
    cal = [str(d)[:10] for d in ak.calendar_trade_date_hist_sina()["trade_date"]]
    days = last_days(cal, target)
    if not days: return None
    d0, d1, d2 = days
    p0, p1, p2 = pool(d0), pool(d1), pool(d2)
    errors, follow, quotes = [], [], []
    for day, rows in ((d1, p1), (d2, p2)):
        why = optional(lambda: reasons(day), errors) or {}
        for r in rows: r["reason"] = why.get(r["code"])
    bs.login()
    for r in find_pairs(p0, p1):
        b = optional(lambda: bar(r["code"], d2), errors)
        f = dict(code=r["code"], date2=d1, next_date=d2, source="akshare+baostock", promoted=promoted(r["code"], p2))
        if b:
            pre = float(b["preclose"])
            for k in ("open", "high", "close"): f[k+"_pct"] = round((float(b[k]) / pre - 1) * 100, 2)
            quotes.append(dict(code=r["code"], trade_date=d2, source="baostock", **{k: num(b[k]) for k in ("open","high","low","close","preclose")}))
        elif r["code"][0] in "036": f["promoted"] = None  # 停牌或行情缺失,不计入统计
        follow.append(f)
    bs.logout()
    market = dict(trade_date=d2, source="akshare", up_count=len(p2), multi_count=sum(r["boards"] >= 2 for r in p2))
    for key, sym in (("sh","sh000001"), ("sz","sz399001"), ("cyb","sz399006")):
        df = optional(lambda: ak.stock_zh_index_daily_em(symbol=sym), errors)
        if df is not None:
            hit = df[df["date"].astype(str) == d2]
            market[key] = None if hit.empty else float(hit.iloc[-1]["close"])
    down = optional(lambda: ak.stock_zt_pool_dtgc_em(date=d2.replace("-", "")), errors)
    market["down_count"] = None if down is None or down.empty else len(down)
    pairs = [dict(code=r["code"], date1=d1, date2=d2, source="akshare") for r in find_pairs(p1, p2)]
    stocks = [dict(code=r["code"], name=r["name"], industry=r["industry"], source="akshare") for r in p2]
    return dict(trade_date=d2, stocks=stocks, limitup_daily=p1+p2, limitup_pairs=pairs + [dict(code=r["code"], date1=d0, date2=d1, source="akshare") for r in find_pairs(p0, p1)],
        limitup_followups=follow, daily_quotes=quotes, market_summary=[market],
        scan_runs=[dict(trade_date=d2, status="partial" if errors else "ok", message="; ".join(errors)[:500], source="akshare+baostock")])

def report_period(d):
    y, m = int(d[:4]), int(d[5:7])
    return f"{y}0930" if m >= 11 else f"{y}0630" if m >= 9 else f"{y}0331" if m >= 5 else f"{y-1}0930"

def research(data):
    """全市场快照、财务、K线;任一失败不影响连板数据"""
    d, errors = data["trade_date"], []
    today = dt.datetime.now(dt.timezone(dt.timedelta(hours=8))).date().isoformat()
    spot = optional(ak.stock_zh_a_spot_em, errors) if d == today else None  # 快照不能冒充历史日期
    if spot is not None and not spot.empty:
        per = report_period(d)
        fin = optional(lambda: ak.stock_yjbg_em(date=per), errors)
        fin = {} if fin is None else {str(r["股票代码"]).zfill(6): r for r in fin.to_dict("records")}
        cols = dict(price="最新价", pct="涨跌幅", pct60="60日涨跌幅", amount="成交额", turnover="换手率", pe="市盈率-动态", pb="市净率", float_cap="流通市值")
        fcols = dict(roe="净资产收益率", rev_yoy="营业总收入-同比增长", profit_yoy="净利润-同比增长", cashflow="每股经营现金流量")
        data["spot"] = []
        for r in spot.to_dict("records"):
            code = str(r["代码"]).zfill(6); f = fin.get(code, {})
            row = dict(code=code, name=r["名称"], trade_date=d, report=per, industry=f.get("所处行业") if isinstance(f.get("所处行业"), str) else None, source="akshare:eastmoney")
            row.update({k: num(r.get(v)) for k, v in cols.items()})
            row.update({k: num(f.get(v)) for k, v in fcols.items()})
            data["spot"].append(row)
        data["market_summary"][0]["amount"] = sum(x["amount"] or 0 for x in data["spot"] if x["code"][0] in "036")
    mine = optional(lambda: requests.get(os.environ["WORKER_URL"].rstrip("/") + "/api/codes", headers={"Authorization": "Bearer " + os.environ["COLLECT_SECRET"]}, timeout=30).json()["data"], errors) or []
    codes = set(mine) | {p["code"] for p in data["limitup_pairs"] if p["date2"] == d}
    bs.login()
    start = (dt.date.fromisoformat(d) - dt.timedelta(days=200)).isoformat()
    for code in sorted(codes):
        if code[0] not in "036": continue
        rs = bs.query_history_k_data_plus(("sh." if code[0] == "6" else "sz.") + code, "date,open,high,low,close,preclose,tradestatus", start_date=start, end_date=d, frequency="d", adjustflag="3")
        while rs.error_code == "0" and rs.next():
            r = dict(zip(rs.fields, rs.get_row_data()))
            if r["tradestatus"] == "1":
                data["daily_quotes"].append(dict(code=code, trade_date=r["date"], source="baostock", **{k: num(r[k]) for k in ("open","high","low","close","preclose")}))
    bs.logout()
    if errors:
        run = data["scan_runs"][0]; run["status"] = "partial"; run["message"] = (run["message"] + "; " + "; ".join(errors))[:500]
    return data

def upload_all(data):
    big = {k: data.pop(k, []) for k in ("spot", "daily_quotes")}
    upload(data)
    for k, rows in big.items():
        for i in range(0, len(rows), 1000):
            upload({"trade_date": data["trade_date"], k: rows[i:i+1000]})

def upload(data):
    r = requests.post(os.environ["WORKER_URL"].rstrip("/") + "/api/collect", json=data, headers={"Authorization": "Bearer " + os.environ["COLLECT_SECRET"]}, timeout=60)
    print(r.status_code, r.text); r.raise_for_status()

if __name__ == "__main__":
    a = argparse.ArgumentParser(); a.add_argument("--date")
    target = a.parse_args().date or dt.datetime.now(dt.timezone(dt.timedelta(hours=8))).date().isoformat()
    try:
        data = build(target)
    except Exception as e:
        upload(dict(trade_date=target, scan_runs=[dict(trade_date=target, status="failed", message=str(e)[:500], source="collector")])); raise
    if data: upload_all(research(data))
    else: print(target, "非交易日,跳过")
