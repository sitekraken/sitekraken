"""Build a standalone public site from an explicit list of public assets."""

import re
from pathlib import Path
from shutil import copyfile
from zipfile import ZIP_DEFLATED, ZipFile

root = Path(__file__).resolve().parents[1]
assets = root / "app/static"
out = root / "public-site"
files = [
    "about/index.html",
    "about/preview.js",
    "about/tour.css",
    "code-xml.svg",
    "chart-no-axes-combined.svg",
    "privacy/index.html",
    "disclaimer/index.html",
    "security/index.html",
    "accessibility/index.html",
    "support/index.html",
    "docs/index.html",
    "docs/guide.js",
    "demo/index.html",
    "demo/demo.js",
    "public.css",
    "style.css",
    "charts.js",
    "select.js",
    "modal.js",
    "help.js",
    "reports.js",
    "world.json",
    "world-license.txt",
    "lucide-license.txt",
    "logos/current-brand.svg",
    "logos/kraken.svg",
    "logos/openai.svg",
    "logos/claude-color.svg",
    "logos/gemini-color.svg",
    "lobe-icons-license.txt",
    "logos/kraken-small.svg",
    "files.svg",
    "calendar-days.svg",
    "mouse-pointer-2.svg",
    "users.svg",
    "globe.svg",
    "messages-square.svg",
    "settings-2.svg",
    "x.svg",
    "chevron-down.svg",
]
sources = {name: assets / name for name in files}
sources["index.html"] = assets / "about/index.html"
sources["license.txt"] = root / "LICENSE"
unexpected = [
    p for p in out.rglob("*") if p.is_file() and str(p.relative_to(out)) not in sources
]
if unexpected:
    raise SystemExit(
        f"Move unexpected files out of public-site before building: {unexpected}"
    )
with ZipFile(root / "sitekraken-public.zip", "w", compression=ZIP_DEFLATED) as archive:
    for name, source in sources.items():
        target = out / name
        target.parent.mkdir(parents=True, exist_ok=True)
        if target.suffix == ".html":
            # Resolve links from the exported page, including the root copy of /about/.
            prefix = "../" * (len(Path(name).parts) - 1) or "./"
            html = re.sub(
                r'((?:href|src)=")/(?!/)',
                lambda m, prefix=prefix: m[1] + prefix,
                source.read_text(encoding="utf-8"),
            )
            target.write_text(html, encoding="utf-8")
        else:
            copyfile(source, target)
        archive.write(target, name)
print("Built public-site/ and sitekraken-public.zip")
