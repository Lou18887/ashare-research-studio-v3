import sys, unittest; sys.path.insert(0, "collector")
try:
    import requests
    from ths import parse
except ImportError: parse = None
@unittest.skipIf(parse is None, "未安装 requests")
class T(unittest.TestCase):
    def test_parse(self):  # 测试数据
        self.assertEqual(parse({"data": {"info": [{"code": "600000", "reason_type": "A+B"}]}}), {"600000": "A+B"})
        with self.assertRaises(ValueError): parse({})
