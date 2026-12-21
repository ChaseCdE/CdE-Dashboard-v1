#!/usr/bin/env python3
"""
Add a version query (?v=<id>) to every local script and stylesheet URL of a built site.

GitHub Pages lets browsers cache files for 10 minutes and the site's ES modules import each
other by plain relative URLs, so right after a deploy a browser can combine a fresh module with
a stale one it still holds (e.g. a new page importing a function an old cached module does not
export), and the whole page fails to load. With every local URL carrying the deploy's id, each
deploy is a separate set of URLs and modules are never mixed across deploys.

Rewrites, in place:
  *.html  src="....js" and href="....css" that are not absolute (http:, https:, //, data:)
  *.js    string literals './x.js' or '../x.js' (static imports and dynamic import() paths)

Usage (deploy workflow, on the copy that is published):
    python3 scripts/version_assets.py _site "$GITHUB_SHA"
"""

from __future__ import annotations

import re
import sys
from pathlib import Path

HTML_RE = re.compile(r'''((?:src|href)=")(?!https?:|//|data:)([^"?#]+\.(?:js|css))(")''')
JS_RE = re.compile(r'''(['"])(\.\.?/[^'"?#\s]+\.js)\1''')


def version_html(text: str, v: str) -> str:
    return HTML_RE.sub(lambda m: f"{m.group(1)}{m.group(2)}?v={v}{m.group(3)}", text)


def version_js(text: str, v: str) -> str:
    return JS_RE.sub(lambda m: f"{m.group(1)}{m.group(2)}?v={v}{m.group(1)}", text)


def main(argv: list[str]) -> int:
    if len(argv) != 3:
        print(__doc__)
        return 2
    root, v = Path(argv[1]), re.sub(r"[^A-Za-z0-9]", "", argv[2])[:12]
    if not v:
        print("empty version id")
        return 2
    n = 0
    for p in root.rglob("*"):
        if p.suffix not in (".html", ".js") or not p.is_file():
            continue
        text = p.read_text(encoding="utf-8")
        new = version_html(text, v) if p.suffix == ".html" else version_js(text, v)
        if new != text:
            p.write_text(new, encoding="utf-8")
            n += 1
    print(f"versioned asset URLs in {n} file(s) with ?v={v}")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv))
