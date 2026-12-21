"""scripts/version_assets.py: deploy-time version query on local script and stylesheet URLs."""
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
import version_assets as va  # noqa: E402


class VersionAssetsTest(unittest.TestCase):
    def test_html_local_script_and_stylesheet(self):
        html = '<link rel="stylesheet" href="../assets/css/main.css">\n<script type="module" src="assets/js/pages/portada.js"></script>'
        out = va.version_html(html, "abc123")
        self.assertIn('href="../assets/css/main.css?v=abc123"', out)
        self.assertIn('src="assets/js/pages/portada.js?v=abc123"', out)

    def test_html_leaves_absolute_and_other_urls(self):
        html = '<script src="https://cdn.example/x.js"></script><a href="pages/precios.html">x</a><link rel="icon" href="../assets/img/favicon.svg">'
        self.assertEqual(va.version_html(html, "abc"), html)

    def test_js_static_and_dynamic_imports(self):
        js = "import { a } from '../layout.js';\nimport { b } from './config.js';\nconst m = ['./industria.js'].map((x) => import(x));"
        out = va.version_js(js, "v1")
        self.assertIn("from '../layout.js?v=v1'", out)
        self.assertIn("from './config.js?v=v1'", out)
        self.assertIn("['./industria.js?v=v1']", out)

    def test_js_leaves_cdn_urls_and_data_paths(self):
        js = "const u = 'https://cdnjs.cloudflare.com/ajax/libs/plotly.js/3.1.0/plotly-basic.min.js';\nfetch(DATA_ROOT + 'manifest.json');"
        self.assertEqual(va.version_js(js, "v1"), js)


if __name__ == "__main__":
    unittest.main()
