import unittest

import scento_api

PERFUME = {"scento_id": "creed-aventus", "brand": "Creed", "name": "Aventus",
           "concentration": "eau-de-parfum"}


def answer(**detail):
    base = {"name": "Aventus", "house": "Creed", "concentration": "eau de parfum",
            "year": 2010, "perfumer": None}
    return {"lede": "A line.", "detail": {**base, **detail},
            "scento_page": {"url": "https://www.scento.com/perfumes/aventus-creed"},
            "cite": "Scento Perfume API, scento.com"}


class LiveLookup(unittest.TestCase):
    def setUp(self):
        scento_api._cache.clear()

    def test_matching_answer_is_used(self):
        self.assertEqual(scento_api.read_answer(answer(), PERFUME)["year"], 2010)

    def test_wrong_perfume_or_strength_is_ignored(self):
        for wrong in (answer(name="Silver Mountain Water"), answer(house="Armaf"),
                      answer(concentration="eau de toilette"), answer(found=False)):
            self.assertIsNone(scento_api.read_answer(wrong, PERFUME))

    def test_answer_is_reused_and_failure_is_quiet(self):
        calls = []

        def down(_):
            calls.append(1)
            raise OSError("offline")

        self.assertIsNone(scento_api.lookup(PERFUME, fetch=down))
        self.assertIsNone(scento_api.lookup(PERFUME, fetch=down))
        self.assertEqual(len(calls), 1)


if __name__ == "__main__":
    unittest.main()
