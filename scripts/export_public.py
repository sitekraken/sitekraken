"""Build a standalone public site from an explicit list of public assets."""

import os
import re
from pathlib import Path
from shutil import copyfile
from zipfile import ZIP_DEFLATED, ZipFile

# GitHub Actions supplies this value. Local exports and forks stay untracked.
official_pages = os.getenv("GITHUB_REPOSITORY", "").lower() == "sitekraken/sitekraken"
tracker = '<script defer src="https://sitekraken.onrender.com/tracker.js" data-site="9ced097dc575e22a3f1a"></script>'
notice = """This website uses SiteKraken at sitekraken.onrender.com to measure visits.
          Page views and live activity can be recorded before your choice.
          Accepting cookies enables visitor cookies, bounce measurement, click tracking and
          journeys. Decline stores your choice. The sample dashboard and
          interactive previews use simulated data. Feedback submitted through
          the live feedback widget goes to the site operator."""

root = Path(__file__).resolve().parents[1]
assets = root / "app/static"
out = root / "public-site"
files = [
    "about/index.html",
    "about/preview.js",
    "about/tour.css",
    "code-xml.svg",
    "cookie-icon.svg",
    "toolbox.svg",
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
    "demo-dashboard.js",
    "demo-dashboard.js.LEGAL.txt",
    "refresh-cw.svg",
    "public.css",
    "wordmark.css",
    "fonts/space-grotesk-bold.woff2",
    "fonts/space-grotesk-OFL.txt",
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
    "logos/github.svg",
    "octicons-license.txt",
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
sources["404.html"] = assets / "not-found.html"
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
            if name == "404.html":
                # An unknown URL can be nested arbitrarily deep.
                repo = os.getenv("GITHUB_REPOSITORY", "").split("/")[-1]
                prefix = (
                    f"/{repo}/" if repo and not repo.endswith(".github.io") else "/"
                )
            html = re.sub(
                r'((?:href|src)=")/(?!/)',
                lambda m, prefix=prefix: m[1] + prefix,
                source.read_text(encoding="utf-8"),
            )
            if official_pages:
                html = html.replace("</head>", f"  {tracker}\n  </head>", 1)
                html = re.sub(
                    r"<!-- public-notice -->.*?<!-- /public-notice -->",
                    notice,
                    html,
                    flags=re.DOTALL,
                )
            target.write_text(html, encoding="utf-8")
        else:
            copyfile(source, target)
        archive.write(target, name)
print("Built public-site/ and sitekraken-public.zip")
