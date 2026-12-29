"""Run with: python -m unittest -v"""
import unittest

from comparison import compare_notes, differs, related_notes
from similarity import similarity

PARENTS = {"Jasmine Sambac": "Jasmine"}


def perfume(pid, notes, family="Floral", concentration="eau-de-parfum",
            year=None):
    """A made-up perfume, so the tests need no database."""
    return {"scento_id": pid, "family": family, "concentration": concentration,
            "release_year": year,
            "notes": {"top": notes, "middle": [], "base": []}}


class ComparisonTests(unittest.TestCase):
    def test_shared_and_unique_notes(self):
        result = compare_notes([perfume("a", ["Musk", "Rose"]),
                                perfume("b", ["Musk", "Oud"])])
        self.assertEqual(result["shared_by_all"], ["Musk"])
        self.assertEqual(result["only_in"], {"a": ["Rose"], "b": ["Oud"]})

    def test_unknown_year_is_not_the_same_as_equal(self):
        pair = [perfume("a", ["Musk"], year=2010), perfume("b", ["Musk"])]
        self.assertIsNone(differs(pair, "release_year"))

    def test_related_notes(self):
        pair = [perfume("a", ["Jasmine"]), perfume("b", ["Jasmine Sambac"])]
        self.assertEqual(related_notes(pair, PARENTS)[0]["family"], "Jasmine")


class SimilarityTests(unittest.TestCase):
    def test_identical_perfumes_score_100(self):
        a = perfume("a", ["Musk", "Rose"])
        self.assertEqual(similarity(a, a, PARENTS)["score"], 100)

    def test_no_notes_means_no_score(self):
        result = similarity(perfume("a", []), perfume("b", ["Musk"]), PARENTS)
        self.assertIsNone(result["score"])

    def test_related_note_counts_as_half(self):
        result = similarity(perfume("a", ["Jasmine"]),
                            perfume("b", ["Jasmine Sambac"]), PARENTS)
        self.assertEqual(result["parts"]["notes"], 0.5)

    def test_missing_year_is_left_out(self):
        result = similarity(perfume("a", ["Musk"], year=2010),
                            perfume("b", ["Musk"]), PARENTS)
        self.assertNotIn("release", result["parts"])
        self.assertEqual(result["weight_used"], 65)


if __name__ == "__main__":
    unittest.main()
