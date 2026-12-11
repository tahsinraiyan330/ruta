"""Build the dependency-free site and a standalone offline HTML copy."""
from base64 import b64encode
from pathlib import Path
from shutil import copy2

root = Path(__file__).resolve().parent
site = root / "site"
(site / "assets").mkdir(parents=True, exist_ok=True)
for filename in ("index.html", "app.js", "styles.css", "assets/pier.jpg"):
    copy2(root / filename, site / filename)

photo = b64encode((root / "assets/pier.jpg").read_bytes()).decode()
script = (root / "app.js").read_text(encoding="utf-8")
script = script.replace("'assets/pier.jpg'", f"'data:image/jpeg;base64,{photo}'", 1)
css = (root / "styles.css").read_text(encoding="utf-8")
html = (root / "index.html").read_text(encoding="utf-8")
html = html.replace('<link rel="stylesheet" href="styles.css">', f"<style>\n{css}\n</style>")
html = html.replace('<script src="app.js" defer></script>', "")
html = html.replace("</body>", f"<script>\n{script}\n</script>\n</body>")
(site / "casefile.html").write_text(html, encoding="utf-8")
