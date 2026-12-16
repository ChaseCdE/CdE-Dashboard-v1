"""site/data/catalog.json ("Índice de series" page): built from the dataset files."""
import unittest

from src.export import catalog


def ds(frequency="M", series=None, fields=None):
    return {
        "id": "ine.x", "title_es": "X", "frequency": frequency, "last_observation": "2026-03-01",
        "source": {"name": "INE", "dataset": "1", "url": "https://www.ine.es"},
        "fields": fields or [{"key": "value", "label_es": "Valor", "unit": "index"},
                             {"key": "yoy", "label_es": "Variación anual", "unit": "pct_change", "note_es": "Original"}],
        "series": series or [{"key": "es", "label_es": "España",
                              "data": [["2025-01-01", None, None], ["2025-02-01", 100.0, None], ["2026-03-01", 101.0, 1.0]]}],
    }


class CatalogTest(unittest.TestCase):
    def test_first_observation_skips_all_null_rows(self):
        self.assertEqual(catalog.first_observation(ds()), "2025-02-01")

    def test_first_observation_is_earliest_across_series(self):
        series = [{"key": "a", "label_es": "A", "data": [["2024-06-01", 1.0, None]]},
                  {"key": "b", "label_es": "B", "data": [["2023-01-01", None, 2.0]]}]
        self.assertEqual(catalog.first_observation(ds(series=series)), "2023-01-01")

    def test_cross_section_has_no_first_observation(self):
        self.assertIsNone(catalog.first_observation(ds(frequency="X")))

    def test_entry_keeps_metadata_not_data(self):
        e = catalog.entry(ds())
        self.assertEqual(e["series"], [{"key": "es", "label_es": "España"}])
        self.assertEqual([f["key"] for f in e["fields"]], ["value", "yoy"])
        self.assertEqual(e["fields"][1]["note_es"], "Original")
        self.assertNotIn("note_es", e["fields"][0])
        self.assertNotIn("data", e["series"][0])


if __name__ == "__main__":
    unittest.main()
