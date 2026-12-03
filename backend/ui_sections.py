"""Pure Python UI rendering components for TradePulse India (Dash + Plotly)."""

from __future__ import annotations

from typing import Any

import dash_bootstrap_components as dbc
from dash import dcc, html

from charts_py import build_heatmap_figure, build_oi_walls_figure


def fmt_inr(val: float | int | None, decimals: int = 2) -> str:
    if val is None:
        return "—"
    return f"{float(val):,.{decimals}f}"


def fmt_signed_pct(val: float | None) -> str:
    if val is None:
        return "—"
    sign = "+" if val > 0 else ""
    return f"{sign}{val:.2f}%"


def fmt_signed_inr(val: float | None) -> str:
    if val is None:
        return "—"
    sign = "+" if val > 0 else ("-" if val < 0 else "")
    return f"{sign}₹{abs(val):,.2f}"


def fmt_vol(vol: float | int | None) -> str:
    if vol is None:
        return "—"
    v = float(vol)
    if v >= 1e7:
        return f"{v / 1e7:.2f} Cr"
    if v >= 1e5:
        return f"{v / 1e5:.2f} L"
    if v >= 1e3:
        return f"{v / 1e3:.1f} K"
    return f"{int(v):,}"


def fmt_strike(val: float | int | None) -> str:
    if val is None:
        return "—"
    f = float(val)
    return f"{int(f):,}" if f.is_integer() else f"{f:,.2f}"


def render_day_range_bar(low: float, high: float, ltp: float, prev_close: float) -> html.Div:
    span = high - low
    clamp = lambda x: max(0.0, min(100.0, x))
    ltp_pct = clamp(((ltp - low) / span) * 100.0) if span > 0 else 50.0
    prev_pct = clamp(((prev_close - low) / span) * 100.0) if span > 0 else 50.0
    is_up = ltp >= prev_close
    fill_color = "#10B981" if is_up else "#F43F5E"

    return html.Div(
        [
            html.Div(
                [
                    html.Span(f"L ₹{fmt_inr(low)}", className="mono-num text-muted-xs"),
                    html.Span(f"H ₹{fmt_inr(high)}", className="mono-num text-muted-xs"),
                ],
                className="d-flex justify-content-between mb-1",
            ),
            html.Div(
                [
                    html.Div(
                        style={
                            "position": "absolute",
                            "top": 0,
                            "bottom": 0,
                            "left": f"{min(ltp_pct, prev_pct):.1f}%",
                            "width": f"{max(3.0, abs(ltp_pct - prev_pct)):.1f}%",
                            "background": fill_color,
                            "opacity": 0.75,
                            "borderRadius": "999px",
                        }
                    ),
                    html.Div(
                        title=f"Prev Close: ₹{fmt_inr(prev_close)}",
                        style={
                            "position": "absolute",
                            "top": "-3px",
                            "bottom": "-3px",
                            "left": f"calc({prev_pct:.1f}% - 1px)",
                            "width": "2px",
                            "background": "#CBD5E1",
                            "borderRadius": "2px",
                        },
                    ),
                    html.Div(
                        title=f"LTP: ₹{fmt_inr(ltp)}",
                        style={
                            "position": "absolute",
                            "top": "50%",
                            "transform": "translateY(-50%)",
                            "left": f"calc({ltp_pct:.1f}% - 6px)",
                            "width": "12px",
                            "height": "12px",
                            "borderRadius": "999px",
                            "background": "#34D399" if is_up else "#FB7185",
                            "border": "2px solid #070B12",
                        },
                    ),
                ],
                style={
                    "position": "relative",
                    "height": "8px",
                    "borderRadius": "999px",
                    "background": "#152033",
                    "border": "1px solid #24324A",
                },
            ),
        ],
        style={"minWidth": "145px"},
    )


def render_kpi_cards(summary: dict[str, Any]) -> html.Div:
    if not summary:
        return html.Div()

    strong = summary["strongest_mover"]
    bear = summary["most_bearish"]
    vol = summary["highest_volatility"]
    act = summary["most_active_volume"]

    cards = [
        (
            "Top Bullish Mover" if strong["is_positive"] else "Strongest Relative Hold",
            strong["symbol"],
            strong["name"],
            fmt_signed_pct(strong["change_pct"]),
            f"₹{fmt_inr(strong['ltp'])} ({fmt_signed_inr(strong['change'])})",
            "#10B981" if strong["change_pct"] >= 0 else "#F59E0B",
            "kpi-card-bull",
        ),
        (
            "Most Bearish Stock",
            bear["symbol"],
            bear["name"],
            fmt_signed_pct(bear["change_pct"]),
            f"₹{fmt_inr(bear['ltp'])} ({fmt_signed_inr(bear['change'])})",
            "#F43F5E",
            "kpi-card-bear",
        ),
        (
            f"Highest Volatility ({vol['tier']})",
            vol["symbol"],
            vol["name"],
            f"{vol['volatility_pct']:.2f}%",
            f"Day Range {vol['intraday_range_pct']:.2f}%",
            "#F59E0B",
            "kpi-card-vol",
        ),
        (
            f"Most Active · Peak {act['peak_bar_time']}",
            act["symbol"],
            f"Turnover Leader: {act['turnover_leader_symbol']} (₹{fmt_inr(act['turnover_cr'], 0)} Cr)",
            fmt_vol(act["volume"]),
            f"{act['peak_15m_window']} ({act['peak_volume_surge_x']}x)",
            "#22D3EE",
            "kpi-card-act",
        ),
    ]

    return dbc.Row(
        [
            dbc.Col(
                html.Button(
                    html.Div(
                        [
                            html.Div(title, className="tp-kpi-label", style={"color": accent}),
                            html.Div(
                                [
                                    html.Div(
                                        [
                                            html.Div(sym, className="tp-kpi-sym"),
                                            html.Div(sub, className="tp-kpi-sub"),
                                        ]
                                    ),
                                    html.Div(
                                        [
                                            html.Div(main_val, className="tp-kpi-val mono-num", style={"color": accent}),
                                            html.Div(sec_val, className="tp-kpi-sec mono-num"),
                                        ],
                                        style={"textAlign": "right"},
                                    ),
                                ],
                                className="d-flex justify-content-between align-items-end gap-2 mt-2",
                            ),
                        ],
                        className=f"tp-card tp-kpi {cls}",
                    ),
                    id={"type": "open-chart-btn", "symbol": sym, "source": f"kpi-{idx}"},
                    n_clicks=0,
                    className="tp-btn-reset w-100 text-start",
                ),
                xs=12,
                sm=6,
                xl=3,
                className="mb-3",
            )
            for idx, (title, sym, sub, main_val, sec_val, accent, cls) in enumerate(cards)
        ],
        className="g-3",
    )


def render_pulse_banner(pulse_items: list[dict[str, Any]]) -> html.Div:
    if not pulse_items:
        return html.Div()

    cols = []
    for item in pulse_items:
        pick = item.get("top_pick")
        rec = item["recommended_type"]
        accent = "#34D399" if rec == "CE" else ("#FB7185" if rec == "PE" else "#FBBF24")
        cols.append(
            dbc.Col(
                html.Button(
                    html.Div(
                        [
                            html.Div(
                                [
                                    html.Div(
                                        [
                                            html.Div(
                                                f"LIVE OPTION BUYING SIGNAL · {item['exchange']} {item['symbol']}",
                                                className="tp-kpi-label",
                                                style={"color": "#22D3EE"},
                                            ),
                                            html.Div(
                                                [
                                                    html.Span(item["verdict"], style={"color": accent, "fontWeight": "700", "fontSize": "14px"}),
                                                    html.Span(
                                                        f"{item['momentum_score']}% · PCR {item['pcr_oi']:.2f}",
                                                        className="tp-pill mono-num ms-2",
                                                    ),
                                                ],
                                                className="mt-1",
                                            ),
                                            html.Div(
                                                f"Spot {fmt_inr(item['spot'])} ({fmt_signed_pct(item['day_change_pct'])}) · Exp {item['active_expiry']}",
                                                className="text-muted-xs mono-num mt-1",
                                            ),
                                        ]
                                    ),
                                    html.Div(
                                        [
                                            html.Div(
                                                [
                                                    html.Span(pick["contract"], className="fw-bold text-white"),
                                                    html.Span(f" Now ₹{fmt_inr(pick['ltp'])}", className="text-muted-xs ms-1"),
                                                    html.Span(f" · Buy @ ₹{fmt_inr(pick['ideal_buy_price'])}", style={"color": "#22D3EE", "fontWeight": "700"}),
                                                ],
                                                className="mono-num",
                                                style={"fontSize": "12px"},
                                            ),
                                            html.Div(
                                                f"SL ₹{fmt_inr(pick['stop_loss'])} | T1 ₹{fmt_inr(pick['target_1'])} · T2 ₹{fmt_inr(pick['target_2'])} · T3 ₹{fmt_inr(pick['target_3'])}",
                                                className="mono-num mt-1",
                                                style={"fontSize": "11px", "color": "#6EE7B7"},
                                            ),
                                        ],
                                        className="tp-subbox text-end",
                                    )
                                    if pick
                                    else html.Div(),
                                ],
                                className="d-flex flex-wrap justify-content-between align-items-center gap-2",
                            )
                        ],
                        className="tp-card tp-pulse-card",
                    ),
                    id={"type": "pulse-jump-btn", "symbol": item["symbol"]},
                    n_clicks=0,
                    className="tp-btn-reset w-100 text-start",
                ),
                xs=12,
                lg=6,
            )
        )

    return dbc.Row(cols, className="g-3 mb-4")


def render_watchlist_table(
    stocks: list[dict[str, Any]],
    selected_symbol: str,
    compare_symbols: list[str],
    default_symbols: set[str],
) -> html.Div:
    rows = []
    for s in stocks:
        sym = s["symbol"]
        is_up = s["change_pct"] >= 0
        is_selected = sym == selected_symbol
        is_compared = sym in compare_symbols
        is_custom = sym not in default_symbols
        sig = s["technicals"]["signal"]
        sig_color = "#34D399" if "Buy" in sig else ("#FB7185" if "Sell" in sig else "#CBD5E1")

        name_cell_children: list[Any] = [
            html.Button(
                [
                    html.Span(sym, className="tp-link-sym"),
                    html.Span(" 📈", style={"fontSize": "11px", "opacity": 0.8}),
                ],
                id={"type": "open-chart-btn", "symbol": sym, "source": "table"},
                n_clicks=0,
                title=f"Click to open {sym} 1m / 5m / 30m / 1D chart",
                className="tp-btn-reset tp-sym-btn",
            )
        ]
        if s["is_index"]:
            name_cell_children.append(html.Span("INDEX", className="tp-badge-idx ms-1"))
        if is_custom:
            name_cell_children.append(
                html.Button(
                    "×",
                    id={"type": "remove-sym-btn", "symbol": sym},
                    n_clicks=0,
                    title=f"Remove {sym}",
                    className="tp-btn-reset text-danger ms-2 fw-bold",
                )
            )

        rows.append(
            html.Tr(
                [
                    html.Td(
                        [
                            html.Div(name_cell_children, className="d-flex align-items-center"),
                            html.Button(
                                s["name"],
                                id={"type": "open-chart-btn", "symbol": sym, "source": "name"},
                                n_clicks=0,
                                className="tp-btn-reset text-muted-xs text-start d-block",
                            ),
                        ]
                    ),
                    html.Td(
                        [
                            html.Div(f"₹{fmt_inr(s['ltp'])}", className="fw-bold text-white mono-num"),
                            html.Div(f"Prev ₹{fmt_inr(s['prev_close'])}", className="text-muted-xs mono-num"),
                        ],
                        className="text-end",
                    ),
                    html.Td(
                        [
                            html.Span(
                                fmt_signed_pct(s["change_pct"]),
                                className=f"tp-chg-pill mono-num {'tp-bull' if is_up else 'tp-bear'}",
                            ),
                            html.Div(
                                fmt_signed_inr(s["change"]),
                                className="mono-num mt-1",
                                style={"fontSize": "11px", "color": "#34D399" if is_up else "#FB7185"},
                            ),
                        ],
                        className="text-end",
                    ),
                    html.Td(render_day_range_bar(s["low"], s["high"], s["ltp"], s["prev_close"])),
                    html.Td(
                        [
                            html.Div(f"{s['volatility']['daily_pct']:.2f}%", className="mono-num fw-semibold", style={"color": "#FCD34D"}),
                            html.Div(f"{s['volatility']['tier']} · ATR ₹{fmt_inr(s['volatility']['atr'])}", className="text-muted-xs mono-num"),
                        ],
                        className="text-end",
                    ),
                    html.Td(
                        [
                            html.Div(fmt_vol(s["volume"]), className="mono-num text-white fw-semibold"),
                            html.Div(
                                f"₹{fmt_inr(s['turnover_cr'], 1)} Cr" if s["turnover_cr"] > 0 else "Index Vol",
                                className="mono-num",
                                style={"fontSize": "11px", "color": "#22D3EE"},
                            ),
                        ],
                        className="text-end",
                    ),
                    html.Td(
                        [
                            html.Div(f"🕒 {s['activity']['peak_bar_time']}", className="mono-num fw-semibold", style={"color": "#22D3EE", "fontSize": "12px"}),
                            html.Div(
                                f"{s['activity']['peak_15m_window']} ({s['activity']['peak_volume_surge_x']}x)",
                                className="text-muted-xs mono-num",
                            ),
                        ]
                    ),
                    html.Td(
                        [
                            html.Div(s["bias_label"], style={"fontSize": "12px", "fontWeight": "600", "color": "#E2E8F0"}),
                            html.Div(
                                [
                                    html.Span("TV: ", className="text-muted-xs"),
                                    html.Span(sig, style={"fontSize": "11px", "color": sig_color, "fontWeight": "600"}),
                                ]
                            ),
                        ]
                    ),
                    html.Td(
                        html.Div(
                            [
                                html.Button(
                                    "Inspect",
                                    id={"type": "select-inline-btn", "symbol": sym},
                                    n_clicks=0,
                                    className="tp-mini-btn me-1",
                                ),
                                html.Button(
                                    "Compared ✓" if is_compared else "+ Compare",
                                    id={"type": "toggle-compare-btn", "symbol": sym},
                                    n_clicks=0,
                                    className=f"tp-mini-btn {'tp-mini-btn-active' if is_compared else ''}",
                                ),
                            ],
                            className="d-flex justify-content-center",
                        ),
                        className="text-center",
                    ),
                ],
                className="tp-row-selected" if is_selected else "",
            )
        )

    return html.Div(
        html.Table(
            [
                html.Thead(
                    html.Tr(
                        [
                            html.Th("Stock / Sector"),
                            html.Th("LTP & Prev Close", className="text-end"),
                            html.Th("Day Change", className="text-end"),
                            html.Th("Day Low ↔ Day High"),
                            html.Th("Volatility & ATR", className="text-end"),
                            html.Th("Volume & Turnover", className="text-end"),
                            html.Th("Peak Trader Time"),
                            html.Th("Bias & TV Signal"),
                            html.Th("Actions", className="text-center"),
                        ]
                    )
                ),
                html.Tbody(rows),
            ],
            className="tp-table w-100",
        ),
        style={"overflowX": "auto"},
    )


def render_inspector_card(stock: dict[str, Any]) -> html.Div:
    is_up = stock["change_pct"] >= 0
    pq = stock["platform_quotes"]
    tv = pq["tradingview"]
    gw = pq["groww"]
    zk = pq["zerodha"]
    nse = pq.get("nse_direct", {})

    phase_bars = [
        html.Div(
            [
                html.Div(
                    [
                        html.Span(f"{ph['phase']} ({ph['window']})", style={"fontSize": "11px", "color": "#CBD5E1"}),
                        html.Span(
                            f"{ph['share_pct']:.1f}% ({fmt_signed_pct(ph['price_change_pct'])})",
                            className="mono-num",
                            style={"fontSize": "11px", "color": "#34D399" if ph["price_change_pct"] >= 0 else "#FB7185"},
                        ),
                    ],
                    className="d-flex justify-content-between mb-1",
                ),
                html.Div(
                    html.Div(
                        style={
                            "width": f"{min(100.0, ph['share_pct']):.1f}%",
                            "height": "6px",
                            "borderRadius": "999px",
                            "background": "linear-gradient(90deg, #06B6D4, #10B981)",
                        }
                    ),
                    style={"background": "#152033", "borderRadius": "999px", "height": "6px", "overflow": "hidden"},
                ),
            ],
            className="mb-2",
        )
        for ph in stock["activity"]["session_phases"]
    ]

    return html.Div(
        [
            html.Div(
                [
                    html.Div(
                        [
                            html.Div(
                                [
                                    html.Span(stock["symbol"], className="fw-bold text-white fs-5"),
                                    html.Span(stock["sector"], className="tp-pill ms-2"),
                                ]
                            ),
                            html.Div(stock["name"], className="text-muted-xs"),
                        ]
                    ),
                    html.Div(
                        [
                            html.Div(f"₹{fmt_inr(stock['ltp'])}", className="fw-bold text-white fs-4 mono-num"),
                            html.Div(
                                f"{fmt_signed_inr(stock['change'])} ({fmt_signed_pct(stock['change_pct'])})",
                                className="mono-num fw-semibold",
                                style={"fontSize": "12px", "color": "#34D399" if is_up else "#FB7185"},
                            ),
                        ],
                        className="text-end",
                    ),
                ],
                className="d-flex justify-content-between align-items-start mb-3",
            ),
            render_day_range_bar(stock["low"], stock["high"], stock["ltp"], stock["prev_close"]),
            dbc.Row(
                [
                    dbc.Col(
                        html.Div(
                            [
                                html.Div("Prev Close", className="text-muted-xs"),
                                html.Div(f"₹{fmt_inr(stock['prev_close'])}", className="fw-bold text-white mono-num"),
                            ],
                            className="tp-subbox",
                        ),
                        xs=4,
                    ),
                    dbc.Col(
                        html.Div(
                            [
                                html.Div("Open (Gap)", className="text-muted-xs"),
                                html.Div(f"₹{fmt_inr(stock['open'])} ({fmt_signed_pct(stock['gap_pct'])})", className="fw-bold text-white mono-num", style={"fontSize": "12px"}),
                            ],
                            className="tp-subbox",
                        ),
                        xs=4,
                    ),
                    dbc.Col(
                        html.Div(
                            [
                                html.Div("Volatility", className="text-muted-xs"),
                                html.Div(f"{stock['volatility']['daily_pct']:.2f}% ({stock['volatility']['tier']})", className="fw-bold mono-num", style={"color": "#FCD34D", "fontSize": "12px"}),
                            ],
                            className="tp-subbox",
                        ),
                        xs=4,
                    ),
                ],
                className="g-2 mt-2 mb-3",
            ),
            html.Div(
                [
                    html.Div(f"Peak Activity: {stock['activity']['peak_bar_time']} · {stock['activity']['peak_15m_window']} ({stock['activity']['peak_volume_surge_x']}x surge)", className="fw-semibold mb-2", style={"color": "#22D3EE", "fontSize": "12px"}),
                    *phase_bars,
                ],
                className="tp-subbox mb-3",
            ),
            html.Div(
                [
                    html.Div("Cross-Platform Feed Verification", className="tp-kpi-label mb-2"),
                    html.Div(
                        [
                            html.Span("TradingView", className="fw-semibold text-white"),
                            html.Span(f"RSI {stock['technicals']['rsi_14'] or '—'} · {tv['signal']} · ₹{fmt_inr(tv['ltp'])}", className="mono-num text-muted-xs"),
                        ],
                        className="d-flex justify-content-between py-1 border-bottom border-secondary-subtle",
                    ),
                    html.Div(
                        [
                            html.Span("Groww", className="fw-semibold", style={"color": "#34D399"}),
                            html.Span(f"₹{fmt_inr(gw['ltp'])} · Vol {fmt_vol(gw['volume'])}" if gw["available"] else "Charting Live", className="mono-num text-muted-xs"),
                        ],
                        className="d-flex justify-content-between py-1 border-bottom border-secondary-subtle",
                    ),
                    html.Div(
                        [
                            html.Span("NSE Direct / Zerodha", className="fw-semibold", style={"color": "#38BDF8"}),
                            html.Span(
                                f"NSE ₹{fmt_inr(nse['ltp'])}" if nse.get("available") else ("Zerodha Live" if zk["available"] else "Zerodha Optional Key"),
                                className="mono-num text-muted-xs",
                            ),
                        ],
                        className="d-flex justify-content-between pt-1",
                    ),
                ],
                className="tp-subbox",
            ),
        ],
        className="tp-card",
    )


def render_multiday_table(stock: dict[str, Any]) -> html.Div:
    rows = []
    for day in stock["activity"]["multi_day_summary"]:
        is_up = day["change_pct"] >= 0
        rows.append(
            html.Tr(
                [
                    html.Td(day["date"], className="fw-semibold text-white"),
                    html.Td(f"₹{fmt_inr(day['open'])}", className="text-end mono-num"),
                    html.Td(f"₹{fmt_inr(day['high'])}", className="text-end mono-num text-success"),
                    html.Td(f"₹{fmt_inr(day['low'])}", className="text-end mono-num text-danger"),
                    html.Td(f"₹{fmt_inr(day['close'])}", className="text-end mono-num fw-bold text-white"),
                    html.Td(
                        fmt_signed_pct(day["change_pct"]),
                        className="text-end mono-num fw-bold",
                        style={"color": "#34D399" if is_up else "#FB7185"},
                    ),
                    html.Td(f"{day['range_volatility_pct']:.2f}%", className="text-end mono-num", style={"color": "#FCD34D"}),
                    html.Td(fmt_vol(day["volume"]) if day["volume"] > 0 else "Index", className="text-end mono-num"),
                ]
            )
        )
    return html.Div(
        html.Table(
            [
                html.Thead(
                    html.Tr(
                        [
                            html.Th("Date"),
                            html.Th("Open", className="text-end"),
                            html.Th("High", className="text-end"),
                            html.Th("Low", className="text-end"),
                            html.Th("Close", className="text-end"),
                            html.Th("Change %", className="text-end"),
                            html.Th("Range Vol", className="text-end"),
                            html.Th("Volume", className="text-end"),
                        ]
                    )
                ),
                html.Tbody(rows),
            ],
            className="tp-table w-100",
        ),
        style={"overflowX": "auto"},
    )


def render_comparison_table(stocks: list[dict[str, Any]], compare_symbols: list[str]) -> html.Div:
    smap = {s["symbol"]: s for s in stocks}
    rows = []
    for sym in compare_symbols:
        s = smap.get(sym)
        if not s:
            continue
        is_up = s["change_pct"] >= 0
        rows.append(
            html.Tr(
                [
                    html.Td(
                        html.Button(
                            sym,
                            id={"type": "open-chart-btn", "symbol": sym, "source": "cmp"},
                            n_clicks=0,
                            className="tp-btn-reset tp-link-sym fw-bold",
                        )
                    ),
                    html.Td(f"₹{fmt_inr(s['ltp'])} (Prev ₹{fmt_inr(s['prev_close'])})", className="text-end mono-num text-white"),
                    html.Td(fmt_signed_pct(s["change_pct"]), className="text-end mono-num fw-bold", style={"color": "#34D399" if is_up else "#FB7185"}),
                    html.Td(f"₹{fmt_inr(s['low'])} – ₹{fmt_inr(s['high'])}", className="text-end mono-num"),
                    html.Td(f"{s['volatility']['daily_pct']:.2f}%", className="text-end mono-num", style={"color": "#FCD34D"}),
                    html.Td(f"{fmt_vol(s['volume'])} (₹{fmt_inr(s['turnover_cr'], 0)} Cr)", className="text-end mono-num"),
                    html.Td(f"{s['activity']['peak_bar_time']} ({s['activity']['peak_volume_surge_x']}x)", className="mono-num", style={"color": "#22D3EE"}),
                    html.Td(s["technicals"]["signal"]),
                ]
            )
        )

    return html.Div(
        html.Table(
            [
                html.Thead(
                    html.Tr(
                        [
                            html.Th("Stock"),
                            html.Th("LTP (Prev)", className="text-end"),
                            html.Th("Day Change", className="text-end"),
                            html.Th("Day Low – High", className="text-end"),
                            html.Th("Volatility", className="text-end"),
                            html.Th("Volume / Turnover", className="text-end"),
                            html.Th("Peak Time"),
                            html.Th("TV Bias"),
                        ]
                    )
                ),
                html.Tbody(rows),
            ],
            className="tp-table w-100",
        ),
        style={"overflowX": "auto"},
    )


def render_market_movers(movers: dict[str, Any], tracked_symbols: list[str]) -> dbc.Row:
    def _card(title: str, items: list[dict[str, Any]], is_bull: bool) -> dbc.Col:
        accent = "#34D399" if is_bull else "#FB7185"
        rows = []
        for m in items:
            sym = m["symbol"]
            rows.append(
                html.Div(
                    [
                        html.Div(
                            [
                                html.Div(sym, className="fw-bold text-white", style={"fontSize": "13px"}),
                                html.Div(m["name"], className="text-muted-xs text-truncate", style={"maxWidth": "210px"}),
                            ]
                        ),
                        html.Div(
                            [
                                html.Div(
                                    [
                                        html.Div(f"₹{fmt_inr(m['ltp'])}", className="mono-num fw-semibold text-white", style={"fontSize": "13px"}),
                                        html.Div(f"{fmt_signed_pct(m['change_pct'])} · Vol {fmt_vol(m['volume'])}", className="mono-num", style={"fontSize": "11px", "color": accent}),
                                    ],
                                    className="text-end me-2",
                                ),
                                html.Button(
                                    "Tracked" if sym in tracked_symbols else "+ Track",
                                    id={"type": "track-mover-btn", "symbol": sym},
                                    n_clicks=0,
                                    className="tp-mini-btn",
                                ),
                            ],
                            className="d-flex align-items-center",
                        ),
                    ],
                    className="tp-subbox d-flex justify-content-between align-items-center mb-2",
                )
            )
        return dbc.Col(
            html.Div(
                [
                    html.Div(title, className="fw-bold text-white mb-3", style={"fontSize": "15px", "color": accent}),
                    *rows,
                ],
                className="tp-card h-100",
            ),
            xs=12,
            lg=6,
        )

    return dbc.Row(
        [
            _card("NSE Market Pulse · Top Bullish Gainers", movers.get("top_bullish", []), True),
            _card("NSE Market Pulse · Top Bearish Movers", movers.get("top_bearish", []), False),
        ],
        className="g-3 mt-1",
    )


def _render_contract_card(pick: dict[str, Any], highlighted: bool, lot_size: int) -> html.Div:
    is_ce = pick["option_type"] == "CE"
    status = pick["entry_status"]
    st_color = "#34D399" if status == "IN BUY ZONE" else ("#FBBF24" if status == "WAIT FOR DIP" else "#FB7185")
    border = "1px solid #34D399" if (highlighted and is_ce) else ("1px solid #FB7185" if highlighted else "1px solid #1E293B")

    return html.Div(
        [
            html.Div(
                [
                    html.Div(
                        [
                            html.Span(pick["contract"], className="fw-bold mono-num fs-5", style={"color": "#34D399" if is_ce else "#FB7185"}),
                            html.Span(pick["tier"], className="tp-pill ms-2"),
                            html.Span("TOP PICK", className="tp-pill-cyan ms-1") if highlighted else None,
                            html.Span(status, className="tp-pill ms-1", style={"color": st_color, "borderColor": st_color}),
                        ]
                    ),
                    html.Div(
                        [
                            html.Div(
                                [
                                    html.Span("Market Now: ", className="text-muted-xs"),
                                    html.Span(f"₹{fmt_inr(pick['ltp'])}", className="fw-bold text-white mono-num"),
                                    html.Span(f" ({fmt_signed_pct(pick['day_change_pct'])})", className="mono-num", style={"fontSize": "11px", "color": "#34D399" if pick["day_change_pct"] >= 0 else "#FB7185"}),
                                ]
                            ),
                            html.Div(
                                f"Big-Buyer Limit: ₹{fmt_inr(pick['ideal_buy_price'])}"
                                + (f" (Wait −₹{fmt_inr(max(0, pick['distance_from_buy_pts']))})" if status == "WAIT FOR DIP" else ""),
                                className="mono-num fw-bold",
                                style={"fontSize": "12px", "color": "#22D3EE"},
                            ),
                        ],
                        className="text-end",
                    ),
                ],
                className="d-flex flex-wrap justify-content-between align-items-start gap-2 mb-2",
            ),
            html.Div(pick["demand_reason"], className="tp-subbox text-muted-xs mb-2"),
            dbc.Row(
                [
                    dbc.Col(html.Div([html.Div("Big-Buyer Zone", className="text-muted-xs"), html.Div(f"₹{fmt_inr(pick['entry_low'])}–{fmt_inr(pick['entry_high'])}", className="fw-bold mono-num", style={"color": "#22D3EE"})], className="tp-subbox"), xs=6, sm=2),
                    dbc.Col(html.Div([html.Div(f"SL (−{pick['risk_pct']}%)", className="text-muted-xs"), html.Div(f"₹{fmt_inr(pick['stop_loss'])}", className="fw-bold mono-num", style={"color": "#FB7185"})], className="tp-subbox"), xs=6, sm=2),
                    dbc.Col(html.Div([html.Div("Target 1", className="text-muted-xs"), html.Div(f"₹{fmt_inr(pick['target_1'])}", className="fw-bold mono-num", style={"color": "#34D399"})], className="tp-subbox"), xs=4, sm=3),
                    dbc.Col(html.Div([html.Div("Target 2", className="text-muted-xs"), html.Div(f"₹{fmt_inr(pick['target_2'])}", className="fw-bold mono-num", style={"color": "#6EE7B7"})], className="tp-subbox"), xs=4, sm=3),
                    dbc.Col(html.Div([html.Div("Target 3", className="text-muted-xs"), html.Div(f"₹{fmt_inr(pick['target_3'])}", className="fw-bold mono-num", style={"color": "#A7F3D0"})], className="tp-subbox"), xs=4, sm=2),
                ],
                className="g-2 mb-2",
            ),
            html.Div(
                [
                    html.Span(f"Limit Lot Cost ({lot_size}): ₹{pick['lot_cost']:,}", className="mono-num text-muted-xs"),
                    html.Span(f"Max Risk/Lot: ₹{pick['max_risk_per_lot']:,}", className="mono-num", style={"fontSize": "11px", "color": "#FB7185"}),
                    html.Span(
                        f"Buy Book: {pick['buy_pressure_pct']}%" if pick.get("buy_pressure_pct") is not None else f"OI: {fmt_vol(pick['oi'])}",
                        className="mono-num",
                        style={"fontSize": "11px", "color": "#22D3EE"},
                    ),
                ],
                className="d-flex flex-wrap justify-content-between pt-2 border-top border-secondary-subtle",
            ),
        ],
        className="tp-card h-100",
        style={"border": border},
    )


def _render_spot_setup_card(setup: dict[str, Any]) -> html.Div:
    is_buy = setup["side"] == "BUY"
    accent = "#34D399" if is_buy else "#FB7185"
    return html.Div(
        [
            html.Div(
                [
                    html.Div(
                        [
                            html.Span(f"{setup['side']} / {'LONG' if is_buy else 'SHORT'} ZONE", className="fw-bold", style={"color": accent, "fontSize": "14px"}),
                            html.Span("PRIMARY BIAS" if setup["is_primary"] else "ALTERNATE", className="tp-pill ms-2"),
                        ]
                    ),
                    html.Span(f"R:R {setup['risk_reward']}", className="tp-pill mono-num"),
                ],
                className="d-flex justify-content-between align-items-center mb-2",
            ),
            html.Div(f"Trigger: {setup['trigger']}", className="tp-subbox text-muted-xs mb-2"),
            dbc.Row(
                [
                    dbc.Col(html.Div([html.Div("Entry Zone", className="text-muted-xs"), html.Div(f"{fmt_strike(setup['entry_low'])}–{fmt_strike(setup['entry_high'])}", className="fw-bold mono-num", style={"color": accent})], className="tp-subbox"), xs=6, sm=3),
                    dbc.Col(html.Div([html.Div("Stop Loss", className="text-muted-xs"), html.Div(fmt_strike(setup["stop_loss"]), className="fw-bold mono-num", style={"color": "#FB7185"})], className="tp-subbox"), xs=6, sm=2),
                    dbc.Col(html.Div([html.Div("Target 1", className="text-muted-xs"), html.Div(fmt_strike(setup["target_1"]), className="fw-bold mono-num", style={"color": "#34D399"})], className="tp-subbox"), xs=4, sm=2),
                    dbc.Col(html.Div([html.Div("Target 2", className="text-muted-xs"), html.Div(fmt_strike(setup["target_2"]), className="fw-bold mono-num", style={"color": "#6EE7B7"})], className="tp-subbox"), xs=4, sm=2),
                    dbc.Col(html.Div([html.Div("Target 3", className="text-muted-xs"), html.Div(fmt_strike(setup["target_3"]), className="fw-bold mono-num", style={"color": "#A7F3D0"})], className="tp-subbox"), xs=4, sm=3),
                ],
                className="g-2 mb-2",
            ),
            html.Div(f"Contract Idea: {setup['option_idea']}", className="mono-num text-muted-xs pt-1"),
        ],
        className="tp-card h-100",
    )


def render_option_chain_view(oc: dict[str, Any], pick_tab: str = "recommended") -> html.Div:
    sig = oc["signals"]
    ob = sig.get("option_buying") or {}

    telemetry = dbc.Row(
        [
            dbc.Col(html.Div([html.Div(f"{oc['exchange']} Spot ({oc['symbol']})", className="text-muted-xs"), html.Div(fmt_inr(oc["spot"]), className="fs-4 fw-bold text-white mono-num"), html.Div(f"{fmt_signed_inr(oc['day_change'])} ({fmt_signed_pct(oc['day_change_pct'])})", className="mono-num", style={"fontSize": "12px", "color": "#34D399" if oc["day_change_pct"] >= 0 else "#FB7185"})], className="tp-card"), xs=6, md=4, lg=2),
            dbc.Col(html.Div([html.Div("Put-Call Ratio (PCR)", className="text-muted-xs"), html.Div(f"{sig['pcr_oi']:.2f}", className="fs-4 fw-bold mono-num", style={"color": "#34D399" if sig["pcr_oi"] >= 1.1 else ("#FB7185" if sig["pcr_oi"] <= 0.8 else "#FCD34D")}), html.Div(f"Chg-OI PCR: {sig['pcr_chg_oi']:.2f}", className="text-muted-xs mono-num")], className="tp-card"), xs=6, md=4, lg=2),
            dbc.Col(html.Div([html.Div("Max Pain Strike", className="text-muted-xs"), html.Div(fmt_strike(sig["max_pain"]), className="fs-4 fw-bold mono-num", style={"color": "#22D3EE"}), html.Div(f"ATM: {fmt_strike(sig['atm_strike'])}", className="text-muted-xs mono-num")], className="tp-card"), xs=6, md=4, lg=2),
            dbc.Col(html.Div([html.Div("ATM Straddle Move", className="text-muted-xs"), html.Div(f"±{fmt_inr(sig['straddle_premium'])}", className="fs-4 fw-bold mono-num", style={"color": "#FCD34D"}), html.Div(f"Expected ±{sig['expected_move_pct']:.2f}%", className="text-muted-xs mono-num")], className="tp-card"), xs=6, md=4, lg=2),
            dbc.Col(html.Div([html.Div("Put Support (S1)", className="text-muted-xs"), html.Div(fmt_strike(sig["support_1"]), className="fs-4 fw-bold mono-num", style={"color": "#34D399"}), html.Div(f"S2: {fmt_strike(sig['support_2'])}", className="text-muted-xs mono-num")], className="tp-card"), xs=6, md=4, lg=2),
            dbc.Col(html.Div([html.Div("Call Resistance (R1)", className="text-muted-xs"), html.Div(fmt_strike(sig["resistance_1"]), className="fs-4 fw-bold mono-num", style={"color": "#FB7185"}), html.Div(f"R2: {fmt_strike(sig['resistance_2'])} · VIX {oc.get('india_vix') or '—'}", className="text-muted-xs mono-num")], className="tp-card"), xs=6, md=4, lg=2),
        ],
        className="g-3 mb-4",
    )

    ladder_picks = (
        ob.get("ce_picks", [])
        if pick_tab == "CE"
        else (ob.get("pe_picks", []) if pick_tab == "PE" else ob.get("primary_picks", []))
    )

    ladder_rows = [
        html.Tr(
            [
                html.Td([html.Span(p["contract"], className="fw-bold mono-num", style={"color": "#34D399" if p["option_type"] == "CE" else "#FB7185"}), html.Span(f" {p['tier']}", className="text-muted-xs")]),
                html.Td(f"₹{fmt_inr(p['ltp'])} ({fmt_signed_pct(p['day_change_pct'])})", className="text-end mono-num text-white"),
                html.Td(f"₹{fmt_inr(p['ideal_buy_price'])} (₹{fmt_inr(p['entry_low'])}–{fmt_inr(p['entry_high'])})", className="text-end mono-num fw-bold", style={"color": "#22D3EE"}),
                html.Td(html.Span(p["entry_status"], className="tp-pill"), className="text-center"),
                html.Td(f"₹{fmt_inr(p['stop_loss'])}", className="text-end mono-num fw-bold", style={"color": "#FB7185"}),
                html.Td(f"₹{fmt_inr(p['target_1'])} / ₹{fmt_inr(p['target_2'])} / ₹{fmt_inr(p['target_3'])}", className="text-end mono-num", style={"color": "#34D399"}),
                html.Td(f"₹{p['lot_cost']:,} (−₹{p['max_risk_per_lot']:,})", className="text-end mono-num"),
                html.Td(p["spot_trigger"], className="text-muted-xs"),
            ]
        )
        for p in ladder_picks
    ]

    oc_rows_html = []
    for r in oc["rows"]:
        ce = r.get("ce")
        pe = r.get("pe")
        is_atm = r["strike"] == sig["atm_strike"]
        tags = []
        if is_atm:
            tags.append(html.Span("ATM", className="tp-pill-cyan ms-1"))
        if r["strike"] == sig["resistance_1"]:
            tags.append(html.Span("R1", className="tp-pill ms-1", style={"color": "#FB7185"}))
        if r["strike"] == sig["support_1"]:
            tags.append(html.Span("S1", className="tp-pill ms-1", style={"color": "#34D399"}))
        if r["strike"] == sig["max_pain"]:
            tags.append(html.Span("MP", className="tp-pill ms-1", style={"color": "#FCD34D"}))

        oc_rows_html.append(
            html.Tr(
                [
                    html.Td([html.Div(fmt_vol(ce["oi"]) if ce else "—"), html.Div(f"{ce['chg_oi']:+,}" if ce else "", className="text-muted-xs")], className="text-end mono-num"),
                    html.Td(fmt_vol(ce["volume"]) if ce else "—", className="text-end mono-num text-muted-xs"),
                    html.Td(f"{ce['iv']:.1f}" if (ce and ce.get("iv")) else "—", className="text-end mono-num text-muted-xs"),
                    html.Td([html.Div(fmt_inr(ce["ltp"]) if ce else "—", className="fw-bold text-white"), html.Div(fmt_signed_pct(ce["change_pct"]) if ce else "", className="text-muted-xs")], className="text-end mono-num"),
                    html.Td([html.Div(fmt_strike(r["strike"]), className="fw-bold text-white mono-num"), html.Div(tags)], className="text-center", style={"background": "#10192A"}),
                    html.Td([html.Div(fmt_inr(pe["ltp"]) if pe else "—", className="fw-bold text-white"), html.Div(fmt_signed_pct(pe["change_pct"]) if pe else "", className="text-muted-xs")], className="text-start mono-num"),
                    html.Td(f"{pe['iv']:.1f}" if (pe and pe.get("iv")) else "—", className="text-end mono-num text-muted-xs"),
                    html.Td(fmt_vol(pe["volume"]) if pe else "—", className="text-end mono-num text-muted-xs"),
                    html.Td([html.Div(fmt_vol(pe["oi"]) if pe else "—"), html.Div(f"{pe['chg_oi']:+,}" if pe else "", className="text-muted-xs")], className="text-end mono-num"),
                ],
                className="tp-row-selected" if is_atm else "",
            )
        )

    rec = ob.get("recommended_type", "WAIT")
    verdict_color = "#34D399" if rec == "CE" else ("#FB7185" if rec == "PE" else "#FBBF24")

    return html.Div(
        [
            telemetry,
            # Live Market Option Buying Predictor
            html.Div(
                [
                    html.Div(
                        [
                            html.Div(
                                [
                                    html.Div("⚡ LIVE MARKET OPTION BUYING PREDICTOR (BIG-BUYER DEMAND ZONES)", className="tp-kpi-label", style={"color": "#22D3EE"}),
                                    html.Div(
                                        [
                                            html.Span(ob.get("verdict", "—"), className="fs-4 fw-bold", style={"color": verdict_color}),
                                            html.Span(f"Momentum {ob.get('momentum_score', 50)}%", className="tp-pill-cyan ms-2 mono-num"),
                                            html.Span(f"Theta: {ob.get('theta_risk', '—')}", className="tp-pill ms-2"),
                                        ],
                                        className="mt-1",
                                    ),
                                    html.Div(f"{ob.get('momentum_label', '')} · OI Flow: {ob.get('short_covering_signal', '')}", className="text-muted-xs mt-1"),
                                ]
                            ),
                            html.Div(
                                [
                                    html.Button("Top Signal", id={"type": "oc-pick-tab", "tab": "recommended"}, n_clicks=0, className=f"tp-mini-btn me-1 {'tp-mini-btn-active' if pick_tab == 'recommended' else ''}"),
                                    html.Button("Call Buying (CE)", id={"type": "oc-pick-tab", "tab": "CE"}, n_clicks=0, className=f"tp-mini-btn me-1 {'tp-mini-btn-active' if pick_tab == 'CE' else ''}"),
                                    html.Button("Put Buying (PE)", id={"type": "oc-pick-tab", "tab": "PE"}, n_clicks=0, className=f"tp-mini-btn {'tp-mini-btn-active' if pick_tab == 'PE' else ''}"),
                                ]
                            ),
                        ],
                        className="d-flex flex-wrap justify-content-between align-items-start gap-2 mb-3",
                    ),
                    dbc.Row(
                        [
                            dbc.Col(_render_contract_card(ob["best_ce"], rec == "CE", oc["lot_size"]), xs=12, lg=6) if ob.get("best_ce") else None,
                            dbc.Col(_render_contract_card(ob["best_pe"], rec == "PE", oc["lot_size"]), xs=12, lg=6) if ob.get("best_pe") else None,
                        ],
                        className="g-3 mb-3",
                    ),
                    html.Div(
                        html.Table(
                            [
                                html.Thead(
                                    html.Tr(
                                        [
                                            html.Th("Contract / Tier"),
                                            html.Th("Market Now", className="text-end"),
                                            html.Th("Big-Buyer Limit", className="text-end"),
                                            html.Th("Status", className="text-center"),
                                            html.Th("Option SL", className="text-end"),
                                            html.Th("T1 / T2 / T3", className="text-end"),
                                            html.Th("Lot Cost (Risk)", className="text-end"),
                                            html.Th("Demand Anchor"),
                                        ]
                                    )
                                ),
                                html.Tbody(ladder_rows),
                            ],
                            className="tp-table w-100",
                        ),
                        style={"overflowX": "auto"},
                    ),
                ],
                className="tp-card mb-4",
                style={"border": "1px solid rgba(6, 182, 212, 0.4)"},
            ),
            # Underlying Spot Buy / Sell / SL / T1-T3
            html.Div(
                [
                    html.Div(f"OPTION CHAIN PRICE ACTION SIGNAL ({oc['active_expiry_label']}) · {sig['bias']} ({sig['confidence_pct']}%)", className="tp-kpi-label mb-3", style={"color": "#22D3EE"}),
                    dbc.Row(
                        [
                            dbc.Col(_render_spot_setup_card(sig["buy_setup"]), xs=12, lg=6),
                            dbc.Col(_render_spot_setup_card(sig["sell_setup"]), xs=12, lg=6),
                        ],
                        className="g-3 mb-3",
                    ),
                    html.Ul([html.Li(r, className="text-muted-xs") for r in sig["reasons"]], className="mb-1"),
                    html.Div("Algorithmic OI & price-action levels for analytical reference only — validate with live price action and risk management.", style={"fontSize": "11px", "color": "#FBBF24"}),
                ],
                className="tp-card mb-4",
            ),
            # Call vs Put OI Walls Chart
            html.Div(
                dcc.Graph(
                    figure=build_oi_walls_figure(oc["rows"], sig["atm_strike"]),
                    config={"displayModeBar": False},
                ),
                className="tp-card mb-4",
            ),
            # Full CALLS | STRIKE | PUTS Table
            html.Div(
                [
                    html.Div(
                        [
                            html.Div(f"Live Option Chain · {oc['name']} ({oc['active_expiry_label']})", className="fw-bold text-white"),
                            html.Div(f"Total CE OI {fmt_vol(sig['total_ce_oi'])} vs PE OI {fmt_vol(sig['total_pe_oi'])} · Source: {oc['source']} · Updated {oc['generated_at_ist']}", className="text-muted-xs mono-num"),
                        ],
                        className="d-flex flex-wrap justify-content-between align-items-center mb-3",
                    ),
                    html.Div(
                        html.Table(
                            [
                                html.Thead(
                                    html.Tr(
                                        [
                                            html.Th("CE OI (Chg)", className="text-end"),
                                            html.Th("CE Vol", className="text-end"),
                                            html.Th("CE IV%", className="text-end"),
                                            html.Th("CE LTP", className="text-end"),
                                            html.Th("STRIKE", className="text-center"),
                                            html.Th("PE LTP", className="text-start"),
                                            html.Th("PE IV%", className="text-end"),
                                            html.Th("PE Vol", className="text-end"),
                                            html.Th("PE OI (Chg)", className="text-end"),
                                        ]
                                    )
                                ),
                                html.Tbody(oc_rows_html),
                            ],
                            className="tp-table w-100",
                        ),
                        style={"overflowX": "auto"},
                    ),
                ],
                className="tp-card",
            ),
        ]
    )


def render_sources_cards(sources: list[dict[str, Any]]) -> html.Div:
    cols = []
    for src in sources:
        ok = src["status"] == "connected"
        cols.append(
            dbc.Col(
                html.Div(
                    [
                        html.Div(
                            [
                                html.Span(src["platform"], className="fw-bold text-white"),
                                html.Span(
                                    f"Live · {src['latency_ms']}ms" if ok else src["status"],
                                    className="tp-pill",
                                    style={"color": "#34D399" if ok else "#FBBF24"},
                                ),
                            ],
                            className="d-flex justify-content-between align-items-center mb-1",
                        ),
                        html.Div(f"{src['mode']} ({src['count']} symbols)", style={"fontSize": "11px", "color": "#22D3EE"}),
                        html.Div(src["note"], className="text-muted-xs mt-1"),
                    ],
                    className="tp-subbox h-100",
                ),
                xs=12,
                sm=6,
            )
        )
    return dbc.Row(cols, className="g-2")
