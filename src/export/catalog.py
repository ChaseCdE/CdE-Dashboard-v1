"""
Index of every series on the site (site/data/catalog.json), for the "Índice de series" page.

Built from the exported dataset files themselves, so it never disagrees with them: one entry per
manifest dataset with its descriptive metadata (source, frequency, series, fields with units and
adjustment notes) and the first and last observation. The page reads only this file; it fetches a
dataset only when the reader downloads it.

Usage (rebuild from the current site/data/ without running the pipeline):
    python -m src.export.catalog
"""

from __future__ import annotations

import json
from pathlib import Path

from .core import SITE_DATA_DIR


def first_observation(obj: dict) -> str | None:
    """Earliest x with at least one non-null value in any series (None for cross-sections)."""
    if obj.get("frequency") == "X":
        return None
    firsts = []
    # Rows are sorted by x; leading all-null rows are skipped.
    for s in obj["series"]:
        for row in s["data"]:
            if any(v is not None for v in row[1:]):
                firsts.append(row[0])
                break
    return min(firsts) if firsts else None


def entry(obj: dict) -> dict:
    return {
        "id": obj["id"],
        "title_es": obj["title_es"],
        **({"description_es": obj["description_es"]} if obj.get("description_es") else {}),
        "source": {k: obj["source"][k] for k in ("name", "dataset", "url") if obj["source"].get(k)},
        "frequency": obj["frequency"],
        "first_observation": first_observation(obj),
        "last_observation": obj["last_observation"],
        "series": [{"key": s["key"], "label_es": s["label_es"]} for s in obj["series"]],
        "fields": [{k: f[k] for k in ("key", "label_es", "unit", "note_es") if f.get(k) is not None}
                   for f in obj["fields"]],
    }


def build(data_dir: Path, manifest: dict) -> dict:
    """Catalog of the datasets listed in `manifest`, read from their files under `data_dir`."""
    datasets = []
    for e in manifest["datasets"]:
        obj = json.loads((data_dir / e["path"]).read_text(encoding="utf-8"))
        datasets.append(entry(obj))
    return {"contract_version": manifest["contract_version"], "generated_at": manifest["generated_at"],
            "datasets": datasets}


def main() -> int:
    from .export_site_data import write_json
    manifest = json.loads((SITE_DATA_DIR / "manifest.json").read_text(encoding="utf-8"))
    cat = build(SITE_DATA_DIR, manifest)
    write_json(SITE_DATA_DIR / "catalog.json", cat)
    print(f"catalog.json: {len(cat['datasets'])} datasets")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
