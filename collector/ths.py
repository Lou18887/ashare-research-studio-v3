"""同花顺涨停原因。非官方接口,可能随时变更;失败时由调用方记录,不编造。"""
import time, requests

URL = "https://data.10jqka.com.cn/dataapi/limit_up/limit_up_pool"

def parse(payload):
    info = (payload.get("data") or {}).get("info")
    if info is None: raise ValueError("同花顺返回结构异常")
    return {str(r["code"]).zfill(6): (r.get("reason_type") or "").strip() or None for r in info}

def reasons(date, get=requests.get):
    out = {}
    for page in range(1, 11):
        r = get(URL, params={"page": page, "limit": 100, "field": "199112,9001,9002", "filter": "HS,GEM2STAR",
            "order_field": "199112", "order_type": "0", "date": date.replace("-", "")},
            headers={"User-Agent": "Mozilla/5.0", "Referer": "https://data.10jqka.com.cn/"}, timeout=20)
        r.raise_for_status()
        got = parse(r.json())
        new = set(got) - set(out); out.update(got)
        if len(got) < 100 or not new: break
        time.sleep(1)
    if not out: raise ValueError(f"{date} 同花顺涨停原因为空")
    return out
