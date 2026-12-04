# Copyright (c) 2026 Samuel Ubiedo Cerqueira. Kerf: https://github.com/Print-Samuel/kerf. Licensed under the licence in the repository's LICENSE file.
"""Build the single-file web page: inline the JS core and the example genome into the template."""
import pathlib, re

root = pathlib.Path(__file__).resolve().parent
core = (root / "kerf_core.js").read_text()
version = re.search(r"VERSION = '([^']+)'", core).group(1)
genome = (root.parent / "data" / "example_genome.fa").read_text()
assert "`" not in genome and "${" not in genome
vector = (root.parent / "data" / "example_vector.fa").read_text()
assert "`" not in vector and "${" not in vector
page = (root / "template.html").read_text()
page = page.replace("/*__STYLE__*/", (root / "style.css").read_text()).replace("<!--__BODY__-->", (root / "body.html").read_text()).replace("/*__APP__*/", (root / "app.js").read_text() + "\n" + (root / "ui.js").read_text())
import base64, urllib.parse
svg = (root / "favicon.svg").read_text().strip()
page = page.replace("__FAVICON_SVG__", "data:image/svg+xml," + urllib.parse.quote(svg, safe="/:=,;()' "))
page = page.replace("__FAVICON_PNG__", "data:image/png;base64," + base64.b64encode((root / "favicon.png").read_bytes()).decode())
page = page.replace("/*__CORE__*/", core).replace("__EXAMPLE_GENOME__", genome).replace("__EXAMPLE_VECTOR__", vector).replace("__VERSION__", version)
out = root.parent / "docs" / "index.html"
out.parent.mkdir(exist_ok=True)
out.write_text(page, encoding="utf-8")
print(f"wrote {out} ({len(page) / 1024:.0f} KB)")
