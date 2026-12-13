import sys, unittest; sys.path.insert(0, "collector")
from logic import *
def row(c, b): return {"code": c, "boards": b}  # 测试数据
class T(unittest.TestCase):
    def test_pair_and_next(self):
        self.assertEqual(len(find_pairs([row("600000",1)], [row("600000",2), row("600001",2)])), 1)
        self.assertEqual(promoted("600000", [row("600000",3)]), 1)
        self.assertEqual(promoted("600000", []), 0)
    def test_non_trading(self):
        cal = ["2026-09-29","2026-09-30","2026-10-08"]
        self.assertIsNone(last_days(cal, "2026-10-01"))
        self.assertEqual(last_days(cal, "2026-10-08"), cal)
    def test_rules(self):
        self.assertTrue(is_limit_up(10, 10.5, "600000", True, "2026-07-03"))
        self.assertFalse(is_limit_up(10, 10.5, "600000", True, "2026-07-06"))
        self.assertFalse(is_limit_up(10, 11, "300001", False, "2026-07-06"))
        self.assertTrue(is_limit_up(10, 12, "688001", False, "2026-07-06"))
