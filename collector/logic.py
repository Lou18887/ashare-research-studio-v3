from decimal import Decimal, ROUND_HALF_UP

def limit_ratio(code, is_st, date):
    if code.startswith(("8", "4", "920")): return "0.30"
    if code.startswith(("688", "689")): return "0.20"
    if code.startswith(("300", "301")):
        if date >= "2020-08-24": return "0.20"
    return "0.05" if is_st and date < "2026-07-06" else "0.10"

def is_limit_up(preclose, close, code, is_st, date):
    top = (Decimal(str(preclose)) * (1 + Decimal(limit_ratio(code, is_st, date)))).quantize(Decimal("0.01"), ROUND_HALF_UP)
    return Decimal(str(close)).quantize(Decimal("0.01")) >= top

def last_days(calendar, target, n=3):
    """非交易日返回 None"""
    if target not in calendar: return None
    i = calendar.index(target)
    return calendar[i-n+1:i+1] if i >= n-1 else None

def find_pairs(prev_pool, pool):
    prev = {r["code"] for r in prev_pool}
    return [r for r in pool if r["boards"] == 2 and r["code"] in prev]

def promoted(code, next_pool):
    return int(any(r["code"] == code for r in next_pool))
