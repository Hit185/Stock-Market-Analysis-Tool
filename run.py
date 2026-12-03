"""Single-command pure-Python launcher for TradePulse India (Dash + Plotly + Python Connectors)."""

import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent
BACKEND_DIR = ROOT / "backend"
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from dash_ui import create_dash_app  # noqa: E402

if __name__ == "__main__":
    app = create_dash_app()
    print("Starting TradePulse India (100% Python) at http://127.0.0.1:8000")
    app.run(host="127.0.0.1", port=8000, debug=False, threaded=True)
