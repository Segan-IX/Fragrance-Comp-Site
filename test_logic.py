"""Run with: python -m unittest -v"""
import unittest

from comparison import compare_notes, differs, related_notes
from load_fragrantica import match, title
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

    def test_accords_count_when_both_have_them(self):
        a = dict(perfume("a", ["Musk"]), accords=["woody", "amber"])
        b = dict(perfume("b", ["Musk"]), accords=["woody", "citrus"])
        self.assertEqual(similarity(a, b, PARENTS)["parts"]["accords"], 0.33)


class ImportTests(unittest.TestCase):
    def entry(self, concentration=None, notes=("Musk",), ident="fra-1"):
        return {"id": ident, "brand": "Dior", "name": "Sauvage", "gender": "men",
                "concentration": concentration, "popularity": 1,
                "notes": {"top": list(notes), "middle": [], "base": []}}

    def test_names_from_addresses(self):
        self.assertEqual(title("terre-d-hermes"), "Terre d'Hermes")
        self.assertEqual(title("l-eau-d-issey"), "L'Eau d'Issey")

    def test_stated_strength_picks_that_record(self):
        ours = {("dior", "sauvage"): [
            {"id": 1, "name": "Sauvage", "concentration": "eau-de-toilette", "notes": ["Pepper"]},
            {"id": 2, "name": "Sauvage", "concentration": "eau-de-parfum", "notes": ["Vanilla"]}]}
        enrich, new = match([self.entry("eau-de-parfum")], ours)
        self.assertEqual((list(enrich), new), ([2], []))

    def test_unclear_strength_is_left_alone(self):
        ours = {("dior", "sauvage"): [
            {"id": 1, "name": "Sauvage", "concentration": "eau-de-toilette", "notes": ["Pepper"]},
            {"id": 2, "name": "Sauvage", "concentration": "eau-de-parfum", "notes": ["Vanilla"]}]}
        self.assertEqual(match([self.entry()], ours), ({}, []))

    def test_strength_written_in_our_name_still_matches(self):
        ours = {("dior", "sauvageeaudeparfum"): [
            {"id": 1, "name": "Sauvage Eau de Parfum",
             "concentration": "eau-de-parfum", "notes": ["Vanilla"]}]}
        enrich, new = match([self.entry("eau-de-parfum")], ours)
        self.assertEqual((list(enrich), new), ([1], []))


if __name__ == "__main__":
    unittest.main()
