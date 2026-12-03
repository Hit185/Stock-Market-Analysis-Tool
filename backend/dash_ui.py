"""100% Pure Python Dash Trading & Live Option Chain Platform."""

from __future__ import annotations

import json
from typing import Any

import dash
import dash_bootstrap_components as dbc
from dash import ALL, Input, Output, State, ctx, dcc, html, no_update
from flask import jsonify, request

from async_bridge import run_coro
from charts_py import (
    build_candlestick_figure,
    build_comparison_figure,
    build_heatmap_figure,
)
from service import (
    fetch_charts_data,
    fetch_dashboard_data,
    fetch_option_buying_pulse_data,
    fetch_option_chain_data,
    resolve_metas,
    update_connector_credentials,
)
from symbols import DEFAULT_WATCHLIST, resolve_symbol_meta
from ui_sections import (
    fmt_inr,
    fmt_signed_pct,
    render_comparison_table,
    render_inspector_card,
    render_kpi_cards,
    render_market_movers,
    render_multiday_table,
    render_option_chain_view,
    render_pulse_banner,
    render_sources_cards,
    render_watchlist_table,
)

DEFAULT_SYMBOL_LIST = [m.symbol for m in DEFAULT_WATCHLIST]
DEFAULT_SYMBOL_SET = set(DEFAULT_SYMBOL_LIST)
QUICK_SUGGESTIONS = ["RELIANCE", "TCS", "INFY", "ICICIBANK", "ADANIENT"]

OC_PRESETS = [
    ("SENSEX", "BSE SENSEX (BSE LIVE)"),
    ("NIFTY", "NIFTY 50 (NSE LIVE)"),
    ("BANKNIFTY", "BANKNIFTY (NSE LIVE)"),
    ("HDFCBANK", "HDFCBANK (NSE F&O)"),
    ("SBIN", "SBIN (NSE F&O)"),
    ("TATASTEEL", "TATASTEEL (NSE F&O)"),
    ("RELIANCE", "RELIANCE (NSE F&O)"),
]

CUSTOM_INDEX_HTML = """<!DOCTYPE html>
<html>
    <head>
        {%metas%}
        <title>TradePulse India · Pure Python Live NSE & SENSEX Terminal</title>
        {%favicon%}
        {%css%}
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
        <link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&family=JetBrains+Mono:wght@400;500;600;700&family=Space+Grotesk:wght@600;700&display=swap" rel="stylesheet" />
        <style>
            body {
                background-color: #070B12 !important;
                color: #E2E8F0 !important;
                font-family: 'Inter', system-ui, sans-serif !important;
            }
            h1, h2, h3, .font-display {
                font-family: 'Space Grotesk', 'Inter', sans-serif !important;
            }
            .mono-num {
                font-family: 'JetBrains Mono', monospace !important;
                font-variant-numeric: tabular-nums;
            }
            .text-muted-xs {
                font-size: 11px;
                color: #94A3B8;
            }
            .tp-header {
                position: sticky;
                top: 0;
                z-index: 1020;
                background: rgba(7, 11, 18, 0.94);
                backdrop-filter: blur(10px);
                border-bottom: 1px solid #1E293B;
            }
            .tp-card {
                background: #0D1422;
                border: 1px solid #1E293B;
                border-radius: 16px;
                padding: 16px 18px;
                box-shadow: 0 10px 25px rgba(0, 0, 0, 0.35);
            }
            .tp-pulse-card {
                border-color: rgba(6, 182, 212, 0.35);
                transition: border-color 0.15s ease;
            }
            .tp-pulse-card:hover {
                border-color: #22D3EE;
            }
            .tp-kpi {
                transition: transform 0.12s ease, border-color 0.15s ease;
            }
            .tp-kpi:hover {
                border-color: #38BDF8;
                transform: translateY(-1px);
            }
            .kpi-card-bull { background: linear-gradient(135deg, rgba(6,78,59,0.32), #0D1422 65%); border-color: rgba(16,185,129,0.35); }
            .kpi-card-bear { background: linear-gradient(135deg, rgba(136,19,55,0.32), #0D1422 65%); border-color: rgba(244,63,94,0.35); }
            .kpi-card-vol  { background: linear-gradient(135deg, rgba(120,53,15,0.32), #0D1422 65%); border-color: rgba(245,158,11,0.35); }
            .kpi-card-act  { background: linear-gradient(135deg, rgba(8,51,68,0.45), #0D1422 65%); border-color: rgba(6,182,212,0.40); }
            .tp-kpi-label {
                font-size: 11px;
                font-weight: 700;
                letter-spacing: 0.06em;
                text-transform: uppercase;
            }
            .tp-kpi-sym { font-size: 22px; font-weight: 700; color: #FFFFFF; }
            .tp-kpi-sub { font-size: 11px; color: #94A3B8; max-width: 170px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
            .tp-kpi-val { font-size: 20px; font-weight: 700; }
            .tp-kpi-sec { font-size: 11px; color: #CBD5E1; }
            .tp-subbox {
                background: rgba(10, 16, 27, 0.85);
                border: 1px solid #1E293B;
                border-radius: 10px;
                padding: 8px 10px;
            }
            .tp-btn-reset {
                background: transparent;
                border: none;
                padding: 0;
                color: inherit;
                cursor: pointer;
            }
            .tp-sym-btn:hover .tp-link-sym, .tp-link-sym:hover {
                color: #22D3EE !important;
                text-decoration: underline;
            }
            .tp-link-sym {
                font-weight: 700;
                color: #FFFFFF;
                text-decoration: underline;
                text-decoration-color: #334155;
                text-underline-offset: 4px;
            }
            .tp-pill {
                display: inline-block;
                padding: 2px 8px;
                border-radius: 999px;
                font-size: 10px;
                font-weight: 600;
                background: #131E31;
                color: #CBD5E1;
                border: 1px solid #26354D;
            }
            .tp-pill-cyan {
                display: inline-block;
                padding: 2px 8px;
                border-radius: 999px;
                font-size: 10px;
                font-weight: 700;
                background: #06B6D4;
                color: #070B12;
            }
            .tp-badge-idx {
                padding: 1px 6px;
                border-radius: 4px;
                font-size: 9px;
                font-weight: 700;
                background: rgba(99, 102, 241, 0.2);
                color: #A5B4FC;
                border: 1px solid rgba(99, 102, 241, 0.35);
            }
            .tp-chg-pill {
                display: inline-block;
                padding: 3px 8px;
                border-radius: 8px;
                font-size: 12px;
                font-weight: 700;
            }
            .tp-bull { background: rgba(16, 185, 129, 0.16); color: #34D399; border: 1px solid rgba(16, 185, 129, 0.3); }
            .tp-bear { background: rgba(244, 63, 94, 0.16); color: #FB7185; border: 1px solid rgba(244, 63, 94, 0.3); }
            .tp-mini-btn {
                background: #0F172A;
                color: #CBD5E1;
                border: 1px solid #26354D;
                border-radius: 8px;
                padding: 4px 10px;
                font-size: 11px;
                font-weight: 600;
                cursor: pointer;
            }
            .tp-mini-btn:hover { border-color: #22D3EE; color: #FFFFFF; }
            .tp-mini-btn-active {
                background: rgba(6, 182, 212, 0.2) !important;
                color: #22D3EE !important;
                border-color: rgba(6, 182, 212, 0.55) !important;
            }
            .tp-table th {
                font-size: 10px;
                text-transform: uppercase;
                letter-spacing: 0.06em;
                color: #94A3B8;
                background: #080D17;
                padding: 10px 10px;
                border-bottom: 1px solid #1E293B;
                white-space: nowrap;
            }
            .tp-table td {
                padding: 10px 10px;
                border-bottom: 1px solid rgba(30, 41, 59, 0.65);
                font-size: 13px;
                vertical-align: middle;
            }
            .tp-table tbody tr:hover { background: rgba(30, 41, 59, 0.35); }
            .tp-row-selected { background: rgba(6, 182, 212, 0.10) !important; }
            .tp-tape-btn {
                background: #0D1422;
                border: 1px solid #1E293B;
                border-radius: 8px;
                padding: 4px 10px;
                font-size: 12px;
                color: #E2E8F0;
                white-space: nowrap;
                cursor: pointer;
            }
            .tp-tape-btn:hover { border-color: #22D3EE; }
            .tp-tape-active { background: rgba(6, 182, 212, 0.16); border-color: #22D3EE; }
            .modal-content {
                background: #0A101B !important;
                border: 1px solid #334155 !important;
                border-radius: 16px !important;
                color: #E2E8F0 !important;
            }
            .Select-control, .form-select, .form-control {
                background-color: #0A101B !important;
                color: #E2E8F0 !important;
                border-color: #334155 !important;
            }
        </style>
    </head>
    <body>
        {%app_entry%}
        <footer>
            {%config%}
            {%scripts%}
            {%renderer%}
        </footer>
    </body>
</html>"""


def create_dash_app() -> dash.Dash:
    app = dash.Dash(
        __name__,
        external_stylesheets=[dbc.themes.CYBORG],
        suppress_callback_exceptions=True,
        title="TradePulse India · Pure Python Terminal",
    )
    app.index_string = CUSTOM_INDEX_HTML
    server = app.server

    # ------------------------------------------------------------------
    # Pure Python JSON API endpoints mounted cleanly on Flask server
    # ------------------------------------------------------------------
    @server.get("/api/health")
    def api_health() -> Any:
        from datetime import datetime, timedelta, timezone

        ist = timezone(timedelta(hours=5, minutes=30))
        return jsonify(
            {
                "status": "ok",
                "engine": "pure-python-dash",
                "server_time_ist": datetime.now(ist).strftime("%Y-%m-%d %H:%M:%S IST"),
                "default_symbols": DEFAULT_SYMBOL_LIST,
            }
        )

    @server.get("/api/dashboard")
    def api_dashboard() -> Any:
        symbols = request.args.get("symbols")
        refresh = request.args.get("refresh", "false").lower() == "true"
        try:
            return jsonify(run_coro(fetch_dashboard_data(symbols=symbols, refresh=refresh)))
        except ValueError as exc:
            return jsonify({"detail": str(exc)}), 400

    @server.get("/api/charts")
    def api_charts() -> Any:
        symbols = request.args.get("symbols", "")
        timeframe = request.args.get("timeframe", "5m")
        refresh = request.args.get("refresh", "false").lower() == "true"
        try:
            return jsonify(
                run_coro(fetch_charts_data(symbols=symbols, timeframe=timeframe, refresh=refresh))
            )
        except ValueError as exc:
            return jsonify({"detail": str(exc)}), 400

    @server.get("/api/option-chain")
    def api_option_chain() -> Any:
        symbol = request.args.get("symbol", "SENSEX")
        expiry = request.args.get("expiry") or None
        strikes_window = int(request.args.get("strikes_window", "14"))
        refresh = request.args.get("refresh", "false").lower() == "true"
        try:
            return jsonify(
                run_coro(
                    fetch_option_chain_data(
                        symbol=symbol,
                        expiry=expiry,
                        strikes_window=strikes_window,
                        refresh=refresh,
                    )
                )
            )
        except ValueError as exc:
            return jsonify({"detail": str(exc)}), 404

    @server.get("/api/option-buying-pulse")
    def api_option_pulse() -> Any:
        refresh = request.args.get("refresh", "false").lower() == "true"
        return jsonify(run_coro(fetch_option_buying_pulse_data(refresh=refresh)))

    @server.post("/api/connectors/credentials")
    def api_credentials() -> Any:
        body = request.get_json(silent=True) or {}
        return jsonify(
            update_connector_credentials(
                groww_access_token=str(body.get("groww_access_token", "")),
                zerodha_api_key=str(body.get("zerodha_api_key", "")),
                zerodha_access_token=str(body.get("zerodha_access_token", "")),
            )
        )

    # ------------------------------------------------------------------
    # Pure Python App Layout
    # ------------------------------------------------------------------
    app.layout = html.Div(
        [
            dcc.Interval(id="live-tick-interval", interval=1000, n_intervals=0, disabled=False),
            dcc.Store(id="store-symbols", data=DEFAULT_SYMBOL_LIST),
            dcc.Store(id="store-active-tab", data="stocks"),
            dcc.Store(id="store-selected-symbol", data="TATASTEEL"),
            dcc.Store(id="store-compare-symbols", data=["HDFCBANK", "SBIN", "TATASTEEL"]),
            dcc.Store(id="store-inline-tf", data="5m"),
            dcc.Store(id="store-compare-tf", data="5m"),
            dcc.Store(id="store-modal-symbol", data=None),
            dcc.Store(id="store-modal-tf", data="5m"),
            dcc.Store(id="store-oc-symbol", data="SENSEX"),
            dcc.Store(id="store-oc-pick-tab", data="recommended"),
            dcc.Store(id="store-live-enabled", data=True),
            # Sticky Header
            html.Header(
                dbc.Container(
                    [
                        html.Div(
                            [
                                html.Div(
                                    [
                                        html.Div(
                                            [
                                                html.Span("TradePulse India", className="fs-5 fw-bold text-white font-display"),
                                                html.Span("PYTHON LIVE 1S", className="tp-pill-cyan ms-2"),
                                            ],
                                            className="d-flex align-items-center",
                                        ),
                                        html.Div(
                                            "NSE · BSE SENSEX · Groww · TradingView · Zerodha · 100% Python",
                                            className="text-muted-xs",
                                        ),
                                    ]
                                ),
                                html.Div(
                                    [
                                        html.Div(
                                            [
                                                html.Button("Stocks", id="tab-stocks-btn", n_clicks=0, className="tp-mini-btn tp-mini-btn-active me-1"),
                                                html.Button("SENSEX & NSE Options", id="tab-options-btn", n_clicks=0, className="tp-mini-btn"),
                                            ],
                                            className="tp-subbox py-1 px-1 d-inline-flex",
                                        ),
                                        dbc.InputGroup(
                                            [
                                                dbc.Input(
                                                    id="add-symbol-input",
                                                    placeholder="Add NSE ticker (e.g. TCS)",
                                                    size="sm",
                                                    style={"width": "165px"},
                                                ),
                                                dbc.Button("Track", id="add-symbol-btn", color="info", size="sm", n_clicks=0),
                                            ],
                                            size="sm",
                                            style={"width": "auto"},
                                        ),
                                        dbc.Button("Sources", id="open-sources-btn", color="secondary", outline=True, size="sm", n_clicks=0),
                                        dbc.Button("Live 1s", id="toggle-live-btn", color="success", size="sm", n_clicks=0),
                                        dbc.Button("Refresh", id="manual-refresh-btn", color="info", size="sm", n_clicks=0),
                                    ],
                                    className="d-flex flex-wrap align-items-center gap-2",
                                ),
                            ],
                            className="d-flex flex-wrap justify-content-between align-items-center gap-3 py-2",
                        ),
                        html.Div(id="ticker-tape-container", className="py-2 border-top border-secondary-subtle d-flex flex-wrap align-items-center gap-2"),
                    ],
                    fluid="xxl",
                ),
                className="tp-header",
            ),
            # Main Content Area
            dbc.Container(
                [
                    # Stocks Dashboard Panel
                    html.Div(
                        [
                            html.Div(id="session-status-bar", className="d-flex flex-wrap justify-content-between align-items-center text-muted-xs mb-3"),
                            html.Div(id="kpi-cards-container", className="mb-3"),
                            html.Div(id="pulse-banner-container"),
                            # Watchlist Controls + Table
                            html.Div(
                                [
                                    html.Div(
                                        [
                                            html.Div(
                                                [
                                                    html.H5("Watchlist Price Action, Day High/Low, Volatility & Activity", className="fw-bold text-white mb-0"),
                                                    html.Div("Click any stock name to open its 1m / 5m / 30m / 1D chart modal, or toggle + Compare to overlay 2+ stocks.", className="text-muted-xs"),
                                                ]
                                            ),
                                            html.Div(
                                                [
                                                    dbc.Input(id="filter-search-input", placeholder="Filter ticker...", size="sm", style={"width": "135px"}),
                                                    dbc.Select(
                                                        id="filter-mode-select",
                                                        options=[
                                                            {"label": "All Stocks", "value": "all"},
                                                            {"label": "Bullish", "value": "bullish"},
                                                            {"label": "Bearish", "value": "bearish"},
                                                            {"label": "High Volatility (≥2%)", "value": "high_vol"},
                                                            {"label": "Most Active Volume", "value": "most_active"},
                                                        ],
                                                        value="all",
                                                        size="sm",
                                                        style={"width": "175px"},
                                                    ),
                                                    dbc.Select(
                                                        id="sort-field-select",
                                                        options=[
                                                            {"label": "Sort: Turnover (₹ Cr)", "value": "turnover_cr"},
                                                            {"label": "Sort: Day Change %", "value": "change_pct"},
                                                            {"label": "Sort: Volatility %", "value": "volatility"},
                                                            {"label": "Sort: Share Volume", "value": "volume"},
                                                            {"label": "Sort: Price (₹)", "value": "ltp"},
                                                        ],
                                                        value="turnover_cr",
                                                        size="sm",
                                                        style={"width": "185px"},
                                                    ),
                                                ],
                                                className="d-flex flex-wrap gap-2",
                                            ),
                                        ],
                                        className="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-3",
                                    ),
                                    html.Div(id="watchlist-table-container"),
                                ],
                                className="tp-card mb-4",
                            ),
                            # Deep-Dive Selected Stock Studio
                            dbc.Row(
                                [
                                    dbc.Col(
                                        html.Div(
                                            [
                                                html.Div(
                                                    [
                                                        html.Div(id="inline-chart-title", className="fw-bold text-white"),
                                                        html.Div(
                                                            [
                                                                html.Button("1m", id={"type": "inline-tf-btn", "tf": "1m"}, n_clicks=0, className="tp-mini-btn me-1"),
                                                                html.Button("5m", id={"type": "inline-tf-btn", "tf": "5m"}, n_clicks=0, className="tp-mini-btn tp-mini-btn-active me-1"),
                                                                html.Button("30m", id={"type": "inline-tf-btn", "tf": "30m"}, n_clicks=0, className="tp-mini-btn me-1"),
                                                                html.Button("1D", id={"type": "inline-tf-btn", "tf": "1d"}, n_clicks=0, className="tp-mini-btn me-2"),
                                                                html.Button("Popout Chart", id="popout-selected-btn", n_clicks=0, className="tp-mini-btn"),
                                                            ],
                                                            className="d-flex flex-wrap align-items-center",
                                                        ),
                                                    ],
                                                    className="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-2",
                                                ),
                                                dcc.Graph(id="inline-stock-graph", config={"displayModeBar": True, "scrollZoom": True}),
                                                html.Div(id="inline-multiday-container", className="mt-3"),
                                            ],
                                            className="tp-card h-100",
                                        ),
                                        xs=12,
                                        xl=8,
                                    ),
                                    dbc.Col(html.Div(id="stock-inspector-container"), xs=12, xl=4),
                                ],
                                className="g-3 mb-4",
                            ),
                            # 2+ Stock Comparison Studio
                            html.Div(
                                [
                                    html.Div(
                                        [
                                            html.Div(
                                                [
                                                    html.Div("MULTI-STOCK PERFORMANCE OVERLAY (2 OR MORE STOCKS)", className="tp-kpi-label", style={"color": "#22D3EE"}),
                                                    html.H5("Compare Stocks Side-by-Side (% Return, Volatility & Peak Time)", className="fw-bold text-white mb-0"),
                                                ]
                                            ),
                                            html.Div(
                                                [
                                                    html.Button("1m", id={"type": "cmp-tf-btn", "tf": "1m"}, n_clicks=0, className="tp-mini-btn me-1"),
                                                    html.Button("5m", id={"type": "cmp-tf-btn", "tf": "5m"}, n_clicks=0, className="tp-mini-btn tp-mini-btn-active me-1"),
                                                    html.Button("30m", id={"type": "cmp-tf-btn", "tf": "30m"}, n_clicks=0, className="tp-mini-btn me-1"),
                                                    html.Button("1D", id={"type": "cmp-tf-btn", "tf": "1d"}, n_clicks=0, className="tp-mini-btn"),
                                                ]
                                            ),
                                        ],
                                        className="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-3",
                                    ),
                                    html.Div(
                                        [
                                            dbc.Checklist(
                                                id="compare-checklist",
                                                options=[{"label": s, "value": s} for s in DEFAULT_SYMBOL_LIST],
                                                value=["HDFCBANK", "SBIN", "TATASTEEL"],
                                                inline=True,
                                                className="small text-white",
                                            ),
                                            html.Div(
                                                [
                                                    html.Button("Banks (HDFC vs SBI)", id={"type": "cmp-preset", "key": "banks"}, n_clicks=0, className="tp-mini-btn me-1"),
                                                    html.Button("Tata Group", id={"type": "cmp-preset", "key": "tata"}, n_clicks=0, className="tp-mini-btn me-1"),
                                                    html.Button("NIFTY vs RPOWER", id={"type": "cmp-preset", "key": "beta"}, n_clicks=0, className="tp-mini-btn me-1"),
                                                    html.Button("All Tracked", id={"type": "cmp-preset", "key": "all"}, n_clicks=0, className="tp-mini-btn"),
                                                ],
                                                className="d-flex flex-wrap gap-1 mt-2",
                                            ),
                                        ],
                                        className="tp-subbox mb-3",
                                    ),
                                    dcc.Graph(id="compare-overlay-graph", config={"displayModeBar": False}),
                                    html.Div(id="compare-table-container", className="mt-3"),
                                ],
                                className="tp-card mb-4",
                            ),
                            # 15-Min Trader Activity Heatmap
                            html.Div(
                                [
                                    html.Div("TRADER ACTIVITY CLOCK · 09:15 TO 15:30 IST", className="tp-kpi-label", style={"color": "#22D3EE"}),
                                    html.H5("When Were Traders Most Active? (15-Min Volume & Surge Heatmap)", className="fw-bold text-white"),
                                    dcc.Graph(id="activity-heatmap-graph", config={"displayModeBar": False}),
                                ],
                                className="tp-card mb-4",
                            ),
                            # Broader NSE Market Pulse
                            html.Div(id="market-movers-container"),
                        ],
                        id="stocks-view-wrapper",
                    ),
                    # SENSEX & NSE Option Chain Panel
                    html.Div(
                        [
                            html.Div(
                                [
                                    html.Div(
                                        [
                                            html.Div(
                                                [
                                                    html.Div("LIVE OPTION CHAIN & BIG-BUYER PRICE ACTION", className="tp-kpi-label", style={"color": "#22D3EE"}),
                                                    html.H5("BSE SENSEX & NSE Live Option Chain (Limit Entry · SL · T1/T2/T3)", className="fw-bold text-white mb-0"),
                                                ]
                                            ),
                                            html.Div(
                                                [
                                                    dbc.InputGroup(
                                                        [
                                                            dbc.Input(id="oc-custom-input", placeholder="F&O ticker (e.g. INFY)", size="sm", style={"width": "150px"}),
                                                            dbc.Button("Load", id="oc-custom-btn", color="info", size="sm", n_clicks=0),
                                                        ],
                                                        size="sm",
                                                        style={"width": "auto"},
                                                    ),
                                                    dbc.Select(id="oc-expiry-select", options=[], value="", size="sm", style={"width": "175px"}),
                                                    dbc.Select(
                                                        id="oc-window-select",
                                                        options=[
                                                            {"label": "ATM ±10 Strikes", "value": "10"},
                                                            {"label": "ATM ±14 Strikes", "value": "14"},
                                                            {"label": "ATM ±22 Strikes", "value": "22"},
                                                        ],
                                                        value="14",
                                                        size="sm",
                                                        style={"width": "155px"},
                                                    ),
                                                ],
                                                className="d-flex flex-wrap gap-2",
                                            ),
                                        ],
                                        className="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-3",
                                    ),
                                    html.Div(
                                        [
                                            html.Button(
                                                label,
                                                id={"type": "oc-preset-btn", "symbol": sym},
                                                n_clicks=0,
                                                className=f"tp-mini-btn me-2 mb-1 {'tp-mini-btn-active' if sym == 'SENSEX' else ''}",
                                            )
                                            for sym, label in OC_PRESETS
                                        ],
                                        id="oc-preset-pills",
                                        className="d-flex flex-wrap",
                                    ),
                                ],
                                className="tp-card mb-4",
                            ),
                            html.Div(id="option-chain-content"),
                        ],
                        id="options-view-wrapper",
                        style={"display": "none"},
                    ),
                ],
                fluid="xxl",
                className="py-4",
            ),
            # Click-to-Open Stock Chart Modal
            dbc.Modal(
                [
                    dbc.ModalHeader(dbc.ModalTitle(id="chart-modal-title"), close_button=True),
                    dbc.ModalBody(
                        [
                            html.Div(
                                [
                                    html.Div(
                                        [
                                            html.Button("1m", id={"type": "modal-tf-btn", "tf": "1m"}, n_clicks=0, className="tp-mini-btn me-1"),
                                            html.Button("5m", id={"type": "modal-tf-btn", "tf": "5m"}, n_clicks=0, className="tp-mini-btn tp-mini-btn-active me-1"),
                                            html.Button("30m", id={"type": "modal-tf-btn", "tf": "30m"}, n_clicks=0, className="tp-mini-btn me-1"),
                                            html.Button("1D", id={"type": "modal-tf-btn", "tf": "1d"}, n_clicks=0, className="tp-mini-btn"),
                                        ]
                                    ),
                                    html.Div(id="modal-quick-switch", className="d-flex flex-wrap gap-1"),
                                ],
                                className="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-3",
                            ),
                            dcc.Graph(id="modal-stock-graph", config={"displayModeBar": True, "scrollZoom": True}),
                            html.Div(id="modal-metrics-container", className="mt-3"),
                        ]
                    ),
                ],
                id="stock-chart-modal",
                size="xl",
                is_open=False,
            ),
            # Data Sources & Broker Connectors Modal
            dbc.Modal(
                [
                    dbc.ModalHeader(dbc.ModalTitle("Market Data Sources & Broker Connectors"), close_button=True),
                    dbc.ModalBody(
                        [
                            html.Div(id="sources-modal-body", className="mb-3"),
                            html.Div(
                                [
                                    html.Div("Optional: Connect Zerodha Kite & Groww Official API Keys", className="fw-semibold text-white mb-2"),
                                    dbc.Row(
                                        [
                                            dbc.Col(dbc.Input(id="cred-kite-key", placeholder="Zerodha Kite API Key", size="sm"), md=6, className="mb-2"),
                                            dbc.Col(dbc.Input(id="cred-kite-token", type="password", placeholder="Zerodha Kite Access Token", size="sm"), md=6, className="mb-2"),
                                        ]
                                    ),
                                    dbc.Input(id="cred-groww-token", type="password", placeholder="Optional Groww Bearer Token (leave blank for public feed)", size="sm", className="mb-2"),
                                    html.Div(id="cred-save-msg", className="text-success small mb-2"),
                                    dbc.Button("Save & Refresh Feeds", id="save-creds-btn", color="info", size="sm", n_clicks=0),
                                ],
                                className="tp-subbox",
                            ),
                        ]
                    ),
                ],
                id="sources-modal",
                size="lg",
                is_open=False,
            ),
        ]
    )

    # ------------------------------------------------------------------
    # Callbacks (100% Python)
    # ------------------------------------------------------------------
    @app.callback(
        Output("store-active-tab", "data"),
        Output("store-oc-symbol", "data"),
        Output("stocks-view-wrapper", "style"),
        Output("options-view-wrapper", "style"),
        Output("tab-stocks-btn", "className"),
        Output("tab-options-btn", "className"),
        Input("tab-stocks-btn", "n_clicks"),
        Input("tab-options-btn", "n_clicks"),
        Input({"type": "pulse-jump-btn", "symbol": ALL}, "n_clicks"),
        Input({"type": "oc-preset-btn", "symbol": ALL}, "n_clicks"),
        Input("oc-custom-btn", "n_clicks"),
        State("oc-custom-input", "value"),
        State("store-active-tab", "data"),
        State("store-oc-symbol", "data"),
    )
    def handle_navigation(
        _st_clicks: int,
        _opt_clicks: int,
        _pulse_clicks: list[int],
        _preset_clicks: list[int],
        _custom_clicks: int,
        custom_val: str | None,
        cur_tab: str,
        cur_oc_sym: str,
    ) -> tuple[Any, ...]:
        trig = ctx.triggered_id
        next_tab = cur_tab
        next_oc = cur_oc_sym

        if trig == "tab-stocks-btn":
            next_tab = "stocks"
        elif trig == "tab-options-btn":
            next_tab = "options"
        elif isinstance(trig, dict) and trig.get("type") == "pulse-jump-btn":
            if any(c for c in (_pulse_clicks or []) if c):
                next_tab = "options"
                next_oc = trig["symbol"]
        elif isinstance(trig, dict) and trig.get("type") == "oc-preset-btn":
            if any(c for c in (_preset_clicks or []) if c):
                next_tab = "options"
                next_oc = trig["symbol"]
        elif trig == "oc-custom-btn" and custom_val and custom_val.strip():
            next_tab = "options"
            next_oc = custom_val.strip().upper()

        stocks_style = {"display": "block"} if next_tab == "stocks" else {"display": "none"}
        opts_style = {"display": "block"} if next_tab == "options" else {"display": "none"}
        st_cls = f"tp-mini-btn me-1 {'tp-mini-btn-active' if next_tab == 'stocks' else ''}"
        op_cls = f"tp-mini-btn {'tp-mini-btn-active' if next_tab == 'options' else ''}"
        return next_tab, next_oc, stocks_style, opts_style, st_cls, op_cls

    @app.callback(
        Output("store-live-enabled", "data"),
        Output("live-tick-interval", "disabled"),
        Output("toggle-live-btn", "children"),
        Output("toggle-live-btn", "color"),
        Input("toggle-live-btn", "n_clicks"),
        State("store-live-enabled", "data"),
        prevent_initial_call=True,
    )
    def toggle_live_refresh(_n: int, enabled: bool) -> tuple[bool, bool, str, str]:
        nxt = not bool(enabled)
        return nxt, (not nxt), ("Live 1s" if nxt else "Paused"), ("success" if nxt else "secondary")

    @app.callback(
        Output("store-symbols", "data"),
        Output("add-symbol-input", "value"),
        Output("store-compare-symbols", "data"),
        Output("compare-checklist", "options"),
        Output("compare-checklist", "value"),
        Input("add-symbol-btn", "n_clicks"),
        Input({"type": "quick-add-btn", "symbol": ALL}, "n_clicks"),
        Input({"type": "track-mover-btn", "symbol": ALL}, "n_clicks"),
        Input({"type": "remove-sym-btn", "symbol": ALL}, "n_clicks"),
        Input({"type": "toggle-compare-btn", "symbol": ALL}, "n_clicks"),
        Input({"type": "cmp-preset", "key": ALL}, "n_clicks"),
        Input("compare-checklist", "value"),
        State("add-symbol-input", "value"),
        State("store-symbols", "data"),
        State("store-compare-symbols", "data"),
        prevent_initial_call=True,
    )
    def manage_watchlist_and_compare(
        _add_n: int,
        quick_clicks: list[int],
        mover_clicks: list[int],
        rem_clicks: list[int],
        cmp_clicks: list[int],
        preset_clicks: list[int],
        checklist_val: list[str] | None,
        input_val: str | None,
        cur_symbols: list[str],
        cur_compare: list[str],
    ) -> tuple[list[str], Any, list[str], list[dict[str, str]], list[str]]:
        trig = ctx.triggered_id
        symbols = list(cur_symbols or DEFAULT_SYMBOL_LIST)
        compare = list(cur_compare or ["HDFCBANK", "SBIN", "TATASTEEL"])
        cleared_input = no_update

        if trig == "add-symbol-btn" and input_val and input_val.strip():
            sym = resolve_symbol_meta(input_val).symbol
            if sym not in symbols:
                symbols.append(sym)
            cleared_input = ""
        elif isinstance(trig, dict) and trig.get("type") in ("quick-add-btn", "track-mover-btn"):
            clicks = quick_clicks if trig["type"] == "quick-add-btn" else mover_clicks
            if any(c for c in (clicks or []) if c):
                sym = resolve_symbol_meta(trig["symbol"]).symbol
                if sym not in symbols:
                    symbols.append(sym)
        elif isinstance(trig, dict) and trig.get("type") == "remove-sym-btn":
            if any(c for c in (rem_clicks or []) if c) and len(symbols) > 2:
                symbols = [s for s in symbols if s != trig["symbol"]]
                compare = [s for s in compare if s in symbols]
        elif isinstance(trig, dict) and trig.get("type") == "toggle-compare-btn":
            if any(c for c in (cmp_clicks or []) if c):
                sym = trig["symbol"]
                if sym in compare and len(compare) > 2:
                    compare = [s for s in compare if s != sym]
                elif sym not in compare:
                    compare.append(sym)
        elif isinstance(trig, dict) and trig.get("type") == "cmp-preset":
            if any(c for c in (preset_clicks or []) if c):
                key = trig["key"]
                presets = {
                    "banks": [s for s in ("HDFCBANK", "SBIN") if s in symbols],
                    "tata": [s for s in ("TMCV", "TMPV", "TATASTEEL") if s in symbols],
                    "beta": [s for s in ("NIFTY", "RPOWER", "TATASTEEL") if s in symbols],
                    "all": list(symbols),
                }
                cand = presets.get(key, compare)
                if len(cand) >= 2:
                    compare = cand
        elif trig == "compare-checklist" and checklist_val:
            if len(checklist_val) >= 2:
                compare = [s for s in checklist_val if s in symbols]

        if len(compare) < 2:
            compare = symbols[: min(3, len(symbols))]

        opts = [{"label": s, "value": s} for s in symbols]
        return symbols, cleared_input, compare, opts, compare

    @app.callback(
        Output("store-inline-tf", "data"),
        Output({"type": "inline-tf-btn", "tf": ALL}, "className"),
        Input({"type": "inline-tf-btn", "tf": ALL}, "n_clicks"),
        State("store-inline-tf", "data"),
        prevent_initial_call=True,
    )
    def set_inline_tf(clicks: list[int], cur_tf: str) -> tuple[str, list[str]]:
        trig = ctx.triggered_id
        nxt = trig["tf"] if isinstance(trig, dict) and any(c for c in (clicks or []) if c) else cur_tf
        tfs = ["1m", "5m", "30m", "1d"]
        classes = [
            f"tp-mini-btn {'tp-mini-btn-active' if tf == nxt else ''} {'me-2' if tf == '1d' else 'me-1'}"
            for tf in tfs
        ]
        return nxt, classes

    @app.callback(
        Output("store-compare-tf", "data"),
        Output({"type": "cmp-tf-btn", "tf": ALL}, "className"),
        Input({"type": "cmp-tf-btn", "tf": ALL}, "n_clicks"),
        State("store-compare-tf", "data"),
        prevent_initial_call=True,
    )
    def set_compare_tf(clicks: list[int], cur_tf: str) -> tuple[str, list[str]]:
        trig = ctx.triggered_id
        nxt = trig["tf"] if isinstance(trig, dict) and any(c for c in (clicks or []) if c) else cur_tf
        tfs = ["1m", "5m", "30m", "1d"]
        classes = [
            f"tp-mini-btn {'tp-mini-btn-active' if tf == nxt else ''} {'' if tf == '1d' else 'me-1'}"
            for tf in tfs
        ]
        return nxt, classes

    @app.callback(
        Output("store-selected-symbol", "data"),
        Output("store-modal-symbol", "data"),
        Output("stock-chart-modal", "is_open"),
        Output("store-modal-tf", "data"),
        Output({"type": "modal-tf-btn", "tf": ALL}, "className"),
        Input({"type": "open-chart-btn", "symbol": ALL, "source": ALL}, "n_clicks"),
        Input({"type": "select-inline-btn", "symbol": ALL}, "n_clicks"),
        Input({"type": "modal-switch-btn", "symbol": ALL}, "n_clicks"),
        Input({"type": "modal-tf-btn", "tf": ALL}, "n_clicks"),
        Input("popout-selected-btn", "n_clicks"),
        State("store-selected-symbol", "data"),
        State("store-modal-symbol", "data"),
        State("stock-chart-modal", "is_open"),
        State("store-modal-tf", "data"),
        prevent_initial_call=True,
    )
    def handle_modal_and_selection(
        open_clicks: list[int],
        sel_clicks: list[int],
        switch_clicks: list[int],
        modal_tf_clicks: list[int],
        _pop_clicks: int,
        cur_sel: str,
        cur_modal_sym: str | None,
        cur_open: bool,
        cur_modal_tf: str,
    ) -> tuple[str, str | None, bool, str, list[str]]:
        trig = ctx.triggered_id
        next_sel, next_modal_sym, next_open, next_tf = cur_sel, cur_modal_sym, cur_open, cur_modal_tf
        if trig == "popout-selected-btn":
            next_modal_sym, next_open = cur_sel, True
        elif isinstance(trig, dict):
            t = trig.get("type")
            if t == "open-chart-btn" and any(c for c in (open_clicks or []) if c):
                next_sel = next_modal_sym = trig["symbol"]
                next_open = True
            elif t == "select-inline-btn" and any(c for c in (sel_clicks or []) if c):
                next_sel = trig["symbol"]
            elif t == "modal-switch-btn" and any(c for c in (switch_clicks or []) if c):
                next_sel = next_modal_sym = trig["symbol"]
                next_open = True
            elif t == "modal-tf-btn" and any(c for c in (modal_tf_clicks or []) if c):
                next_tf = trig["tf"]

        tfs = ["1m", "5m", "30m", "1d"]
        classes = [
            f"tp-mini-btn {'tp-mini-btn-active' if tf == next_tf else ''} {'' if tf == '1d' else 'me-1'}"
            for tf in tfs
        ]
        return next_sel, next_modal_sym, next_open, next_tf, classes

    @app.callback(
        Output("ticker-tape-container", "children"),
        Output("session-status-bar", "children"),
        Output("kpi-cards-container", "children"),
        Output("pulse-banner-container", "children"),
        Output("watchlist-table-container", "children"),
        Output("inline-chart-title", "children"),
        Output("inline-stock-graph", "figure"),
        Output("inline-multiday-container", "children"),
        Output("stock-inspector-container", "children"),
        Output("compare-overlay-graph", "figure"),
        Output("compare-table-container", "children"),
        Output("activity-heatmap-graph", "figure"),
        Output("market-movers-container", "children"),
        Output("sources-modal-body", "children"),
        Input("live-tick-interval", "n_intervals"),
        Input("manual-refresh-btn", "n_clicks"),
        Input("store-symbols", "data"),
        Input("store-selected-symbol", "data"),
        Input("store-compare-symbols", "data"),
        Input("store-inline-tf", "data"),
        Input("store-compare-tf", "data"),
        Input("filter-search-input", "value"),
        Input("filter-mode-select", "value"),
        Input("sort-field-select", "value"),
        State("store-active-tab", "data"),
    )
    def update_stocks_dashboard(
        _n_int: int,
        _n_ref: int,
        symbols: list[str],
        selected_sym: str,
        compare_syms: list[str],
        inline_tf: str,
        compare_tf: str,
        search_q: str | None,
        filter_mode: str,
        sort_field: str,
        active_tab: str,
    ) -> tuple[Any, ...]:
        trig = ctx.triggered_id
        # Avoid wasting work on 1s ticks while user is viewing Option Chain tab (keep initial load!).
        if trig == "live-tick-interval" and active_tab != "stocks" and _n_int > 1:
            return (no_update,) * 14

        force = trig == "manual-refresh-btn"
        sym_str = ",".join(symbols or DEFAULT_SYMBOL_LIST)
        dash_data = run_coro(fetch_dashboard_data(symbols=sym_str, refresh=force))
        pulse_data = run_coro(fetch_option_buying_pulse_data(refresh=force))

        stocks = dash_data["stocks"]
        summary = dash_data["summary"]
        if not stocks:
            return (no_update,) * 14

        sel_stock = next((s for s in stocks if s["symbol"] == selected_sym), stocks[0])

        # Ticker Tape
        tape_children: list[Any] = [
            html.Span("WATCHLIST TAPE:", className="text-muted-xs fw-bold me-1")
        ]
        for s in stocks:
            is_up = s["change_pct"] >= 0
            is_sel = s["symbol"] == sel_stock["symbol"]
            tape_children.append(
                html.Button(
                    [
                        html.Span(s["symbol"], className="fw-bold me-1"),
                        html.Span(f"₹{fmt_inr(s['ltp'])}", className="mono-num me-1"),
                        html.Span(
                            fmt_signed_pct(s["change_pct"]),
                            className="mono-num fw-semibold",
                            style={"color": "#34D399" if is_up else "#FB7185"},
                        ),
                    ],
                    id={"type": "open-chart-btn", "symbol": s["symbol"], "source": "tape"},
                    n_clicks=0,
                    className=f"tp-tape-btn {'tp-tape-active' if is_sel else ''}",
                )
            )
        quick_adds = [q for q in QUICK_SUGGESTIONS if q not in symbols][:3]
        if quick_adds:
            tape_children.append(html.Span("Quick add:", className="text-muted-xs ms-auto me-1"))
            for q in quick_adds:
                tape_children.append(
                    html.Button(
                        f"+{q}",
                        id={"type": "quick-add-btn", "symbol": q},
                        n_clicks=0,
                        className="tp-mini-btn",
                    )
                )

        # Status Bar
        vix = dash_data.get("india_vix")
        status_left = html.Div(
            [
                html.Span(f"Session: {summary.get('session_date') or 'Live'}", className="me-3"),
                html.Span(f"Breadth: {summary.get('bullish_count', 0)} Bullish / {summary.get('bearish_count', 0)} Bearish", className="me-3"),
                html.Span(f"India VIX: {vix:.2f}", style={"color": "#FCD34D", "fontWeight": "700"}) if vix is not None else None,
            ]
        )
        status_right = html.Div(f"Synced: {dash_data['generated_at_ist']}", className="mono-num")

        # Filter & Sort Watchlist
        q = (search_q or "").strip().lower()
        filtered = []
        for s in stocks:
            if q and q not in s["symbol"].lower() and q not in s["name"].lower():
                continue
            if filter_mode == "bullish" and s["change_pct"] < 0 and s["technicals"]["score"] <= 0.1:
                continue
            if filter_mode == "bearish" and s["change_pct"] >= 0:
                continue
            if filter_mode == "high_vol" and s["volatility"]["daily_pct"] < 2.0:
                continue
            filtered.append(s)

        active_sort = "volume" if filter_mode == "most_active" else (sort_field or "turnover_cr")
        filtered.sort(
            key=lambda s: (
                s["volatility"]["daily_pct"]
                if active_sort == "volatility"
                else s["volume"]
                if active_sort == "volume"
                else s["turnover_cr"]
                if active_sort == "turnover_cr"
                else s["ltp"]
                if active_sort == "ltp"
                else s["change_pct"]
            ),
            reverse=True,
        )

        # Inline Stock Chart (1m / 5m / 30m / 1D)
        inline_chart_bundle = run_coro(
            fetch_charts_data(symbols=sel_stock["symbol"], timeframe=inline_tf, refresh=force)
        )
        inline_series = inline_chart_bundle["series"].get(sel_stock["symbol"], {})
        inline_fig = build_candlestick_figure(
            symbol=sel_stock["symbol"],
            bars=inline_series.get("bars") or sel_stock["activity"]["bars"],
            prev_close=sel_stock["prev_close"],
            timeframe=inline_tf,
            is_index=sel_stock["is_index"],
            height=380,
        )

        # Multi-Stock Comparison Chart
        cmp_list = [c for c in (compare_syms or []) if any(s["symbol"] == c for s in stocks)]
        if len(cmp_list) < 2:
            cmp_list = [s["symbol"] for s in stocks[: min(3, len(stocks))]]
        cmp_bundle = run_coro(
            fetch_charts_data(symbols=",".join(cmp_list), timeframe=compare_tf, refresh=force)
        )
        cmp_fig = build_comparison_figure(cmp_bundle["series"], cmp_list, timeframe=compare_tf)

        return (
            tape_children,
            [status_left, status_right],
            render_kpi_cards(summary),
            render_pulse_banner(pulse_data.get("items", [])),
            render_watchlist_table(filtered, sel_stock["symbol"], cmp_list, DEFAULT_SYMBOL_SET),
            f"{sel_stock['symbol']} — {sel_stock['name']} ({inline_tf.upper()})",
            inline_fig,
            render_multiday_table(sel_stock),
            render_inspector_card(sel_stock),
            cmp_fig,
            render_comparison_table(stocks, cmp_list),
            build_heatmap_figure(stocks),
            render_market_movers(dash_data["market_movers"], symbols),
            render_sources_cards(dash_data["sources"]),
        )

    @app.callback(
        Output("chart-modal-title", "children"),
        Output("modal-quick-switch", "children"),
        Output("modal-stock-graph", "figure"),
        Output("modal-metrics-container", "children"),
        Input("stock-chart-modal", "is_open"),
        Input("store-modal-symbol", "data"),
        Input("store-modal-tf", "data"),
        Input("live-tick-interval", "n_intervals"),
        State("store-symbols", "data"),
    )
    def update_chart_modal(
        is_open: bool,
        modal_sym: str | None,
        modal_tf: str,
        _n_int: int,
        symbols: list[str],
    ) -> tuple[Any, ...]:
        if not is_open or not modal_sym:
            return no_update, no_update, no_update, no_update

        dash_data = run_coro(fetch_dashboard_data(symbols=",".join(symbols or DEFAULT_SYMBOL_LIST)))
        stocks = dash_data["stocks"]
        stock = next((s for s in stocks if s["symbol"] == modal_sym), stocks[0])

        charts_res = run_coro(fetch_charts_data(symbols=stock["symbol"], timeframe=modal_tf))
        bars = charts_res["series"].get(stock["symbol"], {}).get("bars") or stock["activity"]["bars"]
        fig = build_candlestick_figure(
            symbol=stock["symbol"],
            bars=bars,
            prev_close=stock["prev_close"],
            timeframe=modal_tf,
            is_index=stock["is_index"],
            height=430,
        )

        quick_pills = [
            html.Button(
                f"{s['symbol']} {fmt_signed_pct(s['change_pct'])}",
                id={"type": "modal-switch-btn", "symbol": s["symbol"]},
                n_clicks=0,
                className=f"tp-mini-btn {'tp-mini-btn-active' if s['symbol'] == stock['symbol'] else ''}",
            )
            for s in stocks
        ]
        title = (
            f"{stock['symbol']} ({stock['name']}) · ₹{fmt_inr(stock['ltp'])} "
            f"({fmt_signed_pct(stock['change_pct'])}) · {modal_tf.upper()}"
        )
        metrics = dbc.Row(
            [
                dbc.Col(render_inspector_card(stock), xs=12, lg=5),
                dbc.Col(html.Div(render_multiday_table(stock), className="tp-card h-100"), xs=12, lg=7),
            ],
            className="g-3",
        )
        return title, quick_pills, fig, metrics

    @app.callback(
        Output("store-oc-pick-tab", "data"),
        Input({"type": "oc-pick-tab", "tab": ALL}, "n_clicks"),
        State("store-oc-pick-tab", "data"),
        prevent_initial_call=True,
    )
    def update_oc_pick_tab(clicks: list[int], cur_tab: str) -> str:
        trig = ctx.triggered_id
        if isinstance(trig, dict) and any(c for c in (clicks or []) if c):
            return trig["tab"]
        return cur_tab

    @app.callback(
        Output("option-chain-content", "children"),
        Output("oc-expiry-select", "options"),
        Output("oc-expiry-select", "value"),
        Output("oc-preset-pills", "children"),
        Input("store-active-tab", "data"),
        Input("store-oc-symbol", "data"),
        Input("oc-expiry-select", "value"),
        Input("oc-window-select", "value"),
        Input("store-oc-pick-tab", "data"),
        Input("live-tick-interval", "n_intervals"),
        Input("manual-refresh-btn", "n_clicks"),
    )
    def update_option_chain_panel(
        active_tab: str,
        oc_symbol: str,
        expiry_val: str,
        window_val: str,
        pick_tab: str,
        _n_int: int,
        _n_ref: int,
    ) -> tuple[Any, list[dict[str, str]], str, list[Any]]:
        if active_tab != "options":
            return no_update, no_update, no_update, no_update

        trig = ctx.triggered_id
        force = trig == "manual-refresh-btn"
        use_expiry = None if trig == "store-oc-symbol" or not expiry_val else expiry_val
        win = int(window_val or 14)

        try:
            oc_data = run_coro(
                fetch_option_chain_data(
                    symbol=oc_symbol,
                    expiry=use_expiry,
                    strikes_window=win,
                    refresh=force,
                )
            )
            content = render_option_chain_view(oc_data, pick_tab=pick_tab)
            exp_opts = [{"label": f"Expiry: {e}", "value": e} for e in oc_data["expiries"]]
            active_exp = oc_data["active_expiry"]
        except Exception as exc:
            content = dbc.Alert(f"Option chain unavailable: {exc}", color="danger")
            exp_opts = []
            active_exp = ""

        pills = [
            html.Button(
                label,
                id={"type": "oc-preset-btn", "symbol": sym},
                n_clicks=0,
                className=f"tp-mini-btn me-2 mb-1 {'tp-mini-btn-active' if sym == oc_symbol else ''}",
            )
            for sym, label in OC_PRESETS
        ]
        return content, exp_opts, active_exp, pills

    @app.callback(
        Output("sources-modal", "is_open"),
        Input("open-sources-btn", "n_clicks"),
        State("sources-modal", "is_open"),
        prevent_initial_call=True,
    )
    def toggle_sources_modal(_n: int, is_open: bool) -> bool:
        return not is_open

    @app.callback(
        Output("cred-save-msg", "children"),
        Input("save-creds-btn", "n_clicks"),
        State("cred-kite-key", "value"),
        State("cred-kite-token", "value"),
        State("cred-groww-token", "value"),
        prevent_initial_call=True,
    )
    def save_credentials(
        _n: int,
        kite_key: str | None,
        kite_token: str | None,
        groww_token: str | None,
    ) -> str:
        res = update_connector_credentials(
            groww_access_token=groww_token or "",
            zerodha_api_key=kite_key or "",
            zerodha_access_token=kite_token or "",
        )
        return (
            f"Saved for this session · Groww API: {res['groww_official_configured']} · "
            f"Zerodha Kite: {res['zerodha_configured']}"
        )

    return app
