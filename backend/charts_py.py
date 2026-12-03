"""Pure Python Plotly chart generators for candlesticks, multi-stock overlay, heatmap, and OI walls."""

from __future__ import annotations

from typing import Any

import plotly.graph_objects as go
from plotly.subplots import make_subplots

LINE_COLORS = [
    "#06B6D4",  # Cyan
    "#10B981",  # Emerald
    "#F59E0B",  # Amber
    "#F43F5E",  # Rose
    "#A855F7",  # Violet
    "#38BDF8",  # Sky
    "#EC4899",  # Pink
]

DARK_BG = "#0A101B"
CARD_BG = "#0D1422"
GRID_COLOR = "#162236"


def build_candlestick_figure(
    symbol: str,
    bars: list[dict[str, Any]],
    prev_close: float | None = None,
    timeframe: str = "5m",
    is_index: bool = False,
    height: int = 420,
) -> go.Figure:
    """Create dark-themed Candlestick + Trader Volume / Activity subplot."""
    fig = make_subplots(
        rows=2,
        cols=1,
        shared_xaxes=True,
        vertical_spacing=0.04,
        row_heights=[0.74, 0.26],
    )

    if not bars:
        fig.update_layout(
            template="plotly_dark",
            paper_bgcolor=DARK_BG,
            plot_bgcolor=DARK_BG,
            height=height,
            title=f"{symbol} ({timeframe.upper()}) — No intraday bars returned",
        )
        return fig

    x_labels = [b.get("label_ist") or b.get("time_ist") or str(i) for i, b in enumerate(bars)]
    opens = [b["open"] for b in bars]
    highs = [b["high"] for b in bars]
    lows = [b["low"] for b in bars]
    closes = [b["close"] for b in bars]
    vols = [b.get("volume", 0) for b in bars]

    use_proxy = is_index or all(v == 0 for v in vols)
    bar_metric = [
        round(((h - l) / o * 100.0), 3) if (use_proxy and o > 0) else v
        for o, h, l, v in zip(opens, highs, lows, vols)
    ]
    peak_metric = max(bar_metric) if bar_metric else 1.0
    vol_colors = [
        "#22D3EE"
        if m >= peak_metric * 0.82
        else ("rgba(16, 185, 129, 0.65)" if c >= o else "rgba(244, 63, 94, 0.65)")
        for o, c, m in zip(opens, closes, bar_metric)
    ]

    fig.add_trace(
        go.Candlestick(
            x=x_labels,
            open=opens,
            high=highs,
            low=lows,
            close=closes,
            name=symbol,
            increasing_line_color="#10B981",
            decreasing_line_color="#F43F5E",
            increasing_fillcolor="#10B981",
            decreasing_fillcolor="#F43F5E",
        ),
        row=1,
        col=1,
    )

    if prev_close is not None and timeframe in ("1m", "5m"):
        fig.add_hline(
            y=prev_close,
            line_dash="dash",
            line_color="#94A3B8",
            line_width=1,
            annotation_text=f"Prev Close ₹{prev_close:,.2f}",
            annotation_font_color="#CBD5E1",
            row=1,
            col=1,
        )

    fig.add_trace(
        go.Bar(
            x=x_labels,
            y=bar_metric,
            marker_color=vol_colors,
            name="Swing %" if use_proxy else "Volume",
            showlegend=False,
        ),
        row=2,
        col=1,
    )

    fig.update_layout(
        template="plotly_dark",
        paper_bgcolor=DARK_BG,
        plot_bgcolor=DARK_BG,
        height=height,
        margin=dict(l=12, r=16, t=32, b=24),
        xaxis_rangeslider_visible=False,
        hovermode="x unified",
        font=dict(family="JetBrains Mono, monospace", size=11, color="#94A3B8"),
        title=dict(
            text=f"{symbol} · {timeframe.upper()} Price & {'Price Velocity' if use_proxy else 'Trader Volume'}",
            font=dict(size=13, color="#E2E8F0"),
            x=0.01,
        ),
    )
    fig.update_xaxes(gridcolor=GRID_COLOR, showgrid=True, nticks=10)
    fig.update_yaxes(gridcolor=GRID_COLOR, showgrid=True, side="right")
    return fig


def build_comparison_figure(
    series_map: dict[str, dict[str, Any]],
    symbols: list[str],
    timeframe: str = "5m",
    height: int = 380,
) -> go.Figure:
    """Create normalized % return overlay chart across 2+ stocks."""
    fig = go.Figure()

    for idx, sym in enumerate(symbols):
        bundle = series_map.get(sym, {})
        bars = bundle.get("bars") or []
        if not bars:
            continue
        color = LINE_COLORS[idx % len(LINE_COLORS)]
        x_vals = [b.get("label_ist") or b.get("time_ist") for b in bars]
        y_vals = [b["pct_from_start"] for b in bars]
        custom_prices = [b["close"] for b in bars]
        fig.add_trace(
            go.Scatter(
                x=x_vals,
                y=y_vals,
                mode="lines",
                name=sym,
                line=dict(color=color, width=2.4),
                customdata=custom_prices,
                hovertemplate=f"<b>{sym}</b>: %{{y:+.2f}}% (₹%{{customdata:,.2f}})<extra></extra>",
            )
        )

    fig.add_hline(y=0, line_dash="dot", line_color="#475569", line_width=1)
    fig.update_layout(
        template="plotly_dark",
        paper_bgcolor=DARK_BG,
        plot_bgcolor=DARK_BG,
        height=height,
        margin=dict(l=14, r=20, t=34, b=28),
        hovermode="x unified",
        legend=dict(orientation="h", yanchor="bottom", y=1.02, xanchor="left", x=0),
        font=dict(family="JetBrains Mono, monospace", size=11, color="#94A3B8"),
        yaxis_title="% Change from Start",
        title=dict(
            text=f"Multi-Stock Normalized Performance ({timeframe.upper()})",
            font=dict(size=13, color="#E2E8F0"),
            x=0.01,
        ),
    )
    fig.update_xaxes(gridcolor=GRID_COLOR, nticks=10)
    fig.update_yaxes(gridcolor=GRID_COLOR, side="right", ticksuffix="%")
    return fig


def build_heatmap_figure(stocks: list[dict[str, Any]], height: int = 320) -> go.Figure:
    """Build interactive 15-min IST Trader Activity Heatmap across all tracked stocks."""
    if not stocks:
        return go.Figure()

    windows = sorted(
        {bk["window"] for s in stocks for bk in s["activity"]["buckets_15m"]}
    )
    y_labels = [
        f"{s['symbol']} ({s['activity']['peak_bar_time']})" for s in stocks
    ]
    z_matrix: list[list[float]] = []
    hover_text: list[list[str]] = []

    for s in stocks:
        bmap = {bk["window"]: bk for bk in s["activity"]["buckets_15m"]}
        max_share = max((bk["share_pct"] for bk in bmap.values()), default=1.0) or 1.0
        row_z: list[float] = []
        row_txt: list[str] = []
        for w in windows:
            bk = bmap.get(w)
            if bk:
                row_z.append(round((bk["share_pct"] / max_share) * 100.0, 1))
                row_txt.append(
                    f"{s['symbol']} | {w} IST<br>"
                    f"Day Share: {bk['share_pct']:.1f}%<br>"
                    f"Volume: {bk['volume']:,}<br>"
                    f"Window Swing: {bk['range_pct']:.2f}%"
                )
            else:
                row_z.append(0.0)
                row_txt.append(f"{s['symbol']} | {w} IST: No data")
        z_matrix.append(row_z)
        hover_text.append(row_txt)

    fig = go.Figure(
        data=go.Heatmap(
            z=z_matrix,
            x=windows,
            y=y_labels,
            text=hover_text,
            hoverinfo="text",
            colorscale=[
                [0.0, "#0B1320"],
                [0.35, "#0E4B63"],
                [0.7, "#06B6D4"],
                [1.0, "#34D399"],
            ],
            colorbar=dict(title="Intensity %", thickness=12),
        )
    )
    fig.update_layout(
        template="plotly_dark",
        paper_bgcolor=CARD_BG,
        plot_bgcolor=CARD_BG,
        height=height,
        margin=dict(l=10, r=10, t=24, b=40),
        font=dict(family="JetBrains Mono, monospace", size=11, color="#CBD5E1"),
    )
    fig.update_xaxes(tickangle=-35, tickfont=dict(size=10))
    return fig


def build_oi_walls_figure(
    rows: list[dict[str, Any]],
    atm_strike: float,
    height: int = 330,
) -> go.Figure:
    """Plot Call Resistance OI vs Put Support OI around ATM strikes."""
    if not rows:
        return go.Figure()

    idx = min(range(len(rows)), key=lambda i: abs(rows[i]["strike"] - atm_strike))
    sliced = rows[max(0, idx - 6) : min(len(rows), idx + 7)]

    strikes = [
        f"{int(r['strike']):,}" if float(r["strike"]).is_integer() else f"{r['strike']:.2f}"
        for r in sliced
    ]
    ce_oi = [(r.get("ce") or {}).get("oi", 0) for r in sliced]
    pe_oi = [(r.get("pe") or {}).get("oi", 0) for r in sliced]

    fig = go.Figure()
    fig.add_trace(
        go.Bar(
            x=strikes,
            y=ce_oi,
            name="Call OI (Resistance)",
            marker_color="rgba(244, 63, 94, 0.85)",
        )
    )
    fig.add_trace(
        go.Bar(
            x=strikes,
            y=pe_oi,
            name="Put OI (Support)",
            marker_color="rgba(16, 185, 129, 0.85)",
        )
    )

    atm_label = f"{int(atm_strike):,}" if float(atm_strike).is_integer() else f"{atm_strike:.2f}"
    fig.update_layout(
        template="plotly_dark",
        paper_bgcolor=CARD_BG,
        plot_bgcolor=CARD_BG,
        barmode="group",
        height=height,
        margin=dict(l=12, r=12, t=34, b=30),
        legend=dict(orientation="h", yanchor="bottom", y=1.02, xanchor="left", x=0),
        font=dict(family="JetBrains Mono, monospace", size=11, color="#CBD5E1"),
        title=dict(
            text=f"Call vs Put Open Interest Walls Around ATM ({atm_label})",
            font=dict(size=13, color="#E2E8F0"),
            x=0.01,
        ),
    )
    fig.update_xaxes(gridcolor=GRID_COLOR)
    fig.update_yaxes(gridcolor=GRID_COLOR)
    return fig
