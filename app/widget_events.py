"""Only allow predefined interactions and coarsen time to a UTC day."""

import time

from fastapi import HTTPException

OPTIONS = {
    "Larger text",
    "Easy reading",
    "Line height",
    "Letter spacing",
    "Word spacing",
    "Align left",
    "Dark contrast",
    "Light contrast",
    "Grayscale",
    "Hide images",
    "Reduce motion",
    "Reading guide",
    "Highlight links",
    "Show headings",
    "Focus outline",
}
ALLOWED = {
    "consent": {"Allowed", "Declined"},
    "accessibility": {"Opened", "Closed", "Reset all"},
    "feedback_widget": {
        "Opened",
        "Closed",
        "Rating clicked",
        "Send clicked",
        "Submitted",
        "Done clicked",
    },
    "enabled": OPTIONS,
    "disabled": OPTIONS,
    "retained": OPTIONS,
}


def row(key, config, event):
    module = "feedback" if event.kind == "feedback_widget" else "accessibility"
    enabled = config.get(module)
    if event.kind == "consent":
        enabled = config.get("cookies") and config.get("banner")
    if not enabled or event.target not in ALLOWED[event.kind]:
        raise HTTPException(400)
    return {
        "site": key,
        "ts": int(time.time() // 86400) * 86400,
        "kind": event.kind,
        "target": event.target,
    }
