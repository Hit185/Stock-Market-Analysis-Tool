"""Quantitative intraday analytics: movers, volatility, and peak trader activity windows."""

from __future__ import annotations

import math
import statistics
from datetime import datetime, timedelta, timezone
from typing import Any

from symbols import StockMeta

IST = timezone(timedelta(hours=5, minutes=30))


def _ts_to_ist_dt(ts: int) -> datetime:
    return datetime.fromtimestamp(ts, tz=timezone.utc).astimezone(IST)


def _format_time_ist(ts: int) -> str:
    return _ts_to_ist_dt(ts).strftime("%H:%M")


def _format_date_ist(ts: int) -> str:
    return _ts_to_ist_dt(ts).strftime("%Y-%m-%d")


def _bucket_15m_label(dt: datetime) -> str:
    # Clamp 15:30 closing tick into the final 15:15–15:30 NSE trading bucket.
    if dt.hour == 15 and dt.minute >= 30:
        return "15:15–15:30"
    minute_floor = (dt.minute // 15) * 15
    start = dt.replace(minute=minute_floor, second=0, microsecond=0)
    end = start + timedelta(minutes=15)
    return f"{start.strftime('%H:%M')}–{end.strftime('%H:%M')}"


def _session_phase(dt: datetime) -> str:
    hm = dt.hour * 60 + dt.minute
    if hm < 10 * 60 + 15:
        return "Opening Hour (09:15–10:15)"
    if hm < 13 * 60 + 30:
        return "Midday Session (10:15–13:30)"
    return "Closing Surge (13:30–15:30)"


def _classify_direction(change_pct: float, intraday_from_open_pct: float) -> tuple[str, str]:
    if change_pct >= 1.5:
        return "bullish", "Strong Bullish"
    if change_pct > 0.15:
        return "bullish", "Bullish"
    if change_pct <= -2.0:
        return "bearish", "Heavy Bearish"
    if change_pct < -0.15:
        return "bearish", "Bearish"
    if intraday_from_open_pct > 0.2:
        return "neutral", "Flat · Recovery"
    return "neutral", "Consolidating"


def _classify_volatility(vol_pct: float) -> str:
    if vol_pct >= 3.2:
        return "Extreme"
    if vol_pct >= 2.2:
        return "High"
    if vol_pct >= 1.3:
        return "Moderate"
    return "Low"


def _technical_label(recommend_all: float | None) -> str:
    if recommend_all is None:
        return "Neutral"
    if recommend_all >= 0.5:
        return "Strong Buy"
    if recommend_all >= 0.1:
        return "Buy"
    if recommend_all <= -0.5:
        return "Strong Sell"
    if recommend_all <= -0.1:
        return "Sell"
    return "Neutral"


def _compute_realized_intraday_volatility(candles: list[dict[str, Any]]) -> float:
    """Compute session-scaled realized volatility (%) from 5-minute log returns."""
    if len(candles) < 3:
        return 0.0
    returns: list[float] = []
    for i in range(1, len(candles)):
        prev_c = candles[i - 1]["close"]
        curr_c = candles[i]["close"]
        if prev_c > 0 and curr_c > 0:
            returns.append(math.log(curr_c / prev_c))
    if len(returns) < 2:
        return 0.0
    bar_std = statistics.stdev(returns)
    # 75 five-minute bars in a full 6h15m NSE session (09:15 to 15:30 IST).
    session_vol_pct = bar_std * math.sqrt(75) * 100.0
    return round(session_vol_pct, 2)


def analyze_intraday_activity(
    candles: list[dict[str, Any]],
    is_index: bool,
    ltp: float,
) -> dict[str, Any]:
    """Identify peak trading time, volume surges, and session breakdown for the latest session."""
    if not candles:
        return {
            "session_date": None,
            "bars": [],
            "buckets_15m": [],
            "peak_bar_time": "N/A",
            "peak_bar_volume": 0,
            "peak_15m_window": "N/A",
            "peak_15m_share_pct": 0.0,
            "peak_volume_surge_x": 1.0,
            "peak_activity_metric": "volume",
            "session_phases": [],
            "realized_volatility_pct": 0.0,
            "multi_day_summary": [],
        }

    # Group candles by IST trading date.
    by_date: dict[str, list[dict[str, Any]]] = {}
    for c in candles:
        d_key = _format_date_ist(c["ts"])
        by_date.setdefault(d_key, []).append(c)

    sorted_dates = sorted(by_date.keys())
    latest_date = sorted_dates[-1]
    latest_bars_raw = sorted(by_date[latest_date], key=lambda x: x["ts"])

    # Baseline volume by time-of-day across prior days (if available) for relative surge comparison.
    baseline_by_hm: dict[str, list[int]] = {}
    for d in sorted_dates[:-1]:
        for c in by_date[d]:
            hm = _format_time_ist(c["ts"])
            if c["volume"] > 0:
                baseline_by_hm.setdefault(hm, []).append(c["volume"])

    total_day_vol = sum(b["volume"] for b in latest_bars_raw)
    use_price_proxy = is_index or total_day_vol == 0

    enriched_bars: list[dict[str, Any]] = []
    bucket_map: dict[str, dict[str, Any]] = {}
    phase_map: dict[str, dict[str, Any]] = {
        "Opening Hour (09:15–10:15)": {"phase": "Opening Hour", "window": "09:15–10:15", "volume": 0, "activity": 0.0, "bars": 0, "first_open": None, "last_close": None},
        "Midday Session (10:15–13:30)": {"phase": "Midday Session", "window": "10:15–13:30", "volume": 0, "activity": 0.0, "bars": 0, "first_open": None, "last_close": None},
        "Closing Surge (13:30–15:30)": {"phase": "Closing Surge", "window": "13:30–15:30", "volume": 0, "activity": 0.0, "bars": 0, "first_open": None, "last_close": None},
    }

    for b in latest_bars_raw:
        dt = _ts_to_ist_dt(b["ts"])
        hm = dt.strftime("%H:%M")
        swing_pct = ((b["high"] - b["low"]) / b["open"] * 100.0) if b["open"] > 0 else 0.0
        # For index feeds lacking tick volume, measure trader impulse via range % + abs move %.
        move_pct = abs(b["close"] - b["open"]) / b["open"] * 100.0 if b["open"] > 0 else 0.0
        activity_val = round(swing_pct + move_pct, 4) if use_price_proxy else float(b["volume"])
        hist_vols = baseline_by_hm.get(hm, [])
        baseline_avg = statistics.mean(hist_vols) if hist_vols else None
        turnover_cr = round((b["volume"] * b["close"]) / 1e7, 2) if not use_price_proxy else 0.0

        enriched_bars.append(
            {
                "ts": b["ts"],
                "time_ist": hm,
                "open": round(b["open"], 2),
                "high": round(b["high"], 2),
                "low": round(b["low"], 2),
                "close": round(b["close"], 2),
                "volume": b["volume"],
                "turnover_cr": turnover_cr,
                "swing_pct": round(swing_pct, 3),
                "activity_score": activity_val,
                "baseline_volume": round(baseline_avg) if baseline_avg else None,
            }
        )

        b15 = _bucket_15m_label(dt)
        if b15 not in bucket_map:
            bucket_map[b15] = {
                "window": b15,
                "volume": 0,
                "activity": 0.0,
                "high": b["high"],
                "low": b["low"],
                "open": b["open"],
                "close": b["close"],
            }
        bk = bucket_map[b15]
        bk["volume"] += b["volume"]
        bk["activity"] += activity_val
        bk["high"] = max(bk["high"], b["high"])
        bk["low"] = min(bk["low"], b["low"])
        bk["close"] = b["close"]

        ph_key = _session_phase(dt)
        ph = phase_map[ph_key]
        ph["volume"] += b["volume"]
        ph["activity"] += activity_val
        ph["bars"] += 1
        if ph["first_open"] is None:
            ph["first_open"] = b["open"]
        ph["last_close"] = b["close"]

    # Peak 5m bar and peak 15m window.
    peak_bar = max(enriched_bars, key=lambda x: x["activity_score"])
    non_zero_scores = [x["activity_score"] for x in enriched_bars if x["activity_score"] > 0]
    median_activity = statistics.median(non_zero_scores) if non_zero_scores else 1.0
    peak_surge_x = round(peak_bar["activity_score"] / median_activity, 2) if median_activity > 0 else 1.0

    buckets_list = list(bucket_map.values())
    total_activity = sum(b["activity"] for b in buckets_list) or 1.0
    for bk in buckets_list:
        bk["share_pct"] = round(bk["activity"] / total_activity * 100.0, 2)
        bk["range_pct"] = round((bk["high"] - bk["low"]) / bk["open"] * 100.0, 3) if bk["open"] > 0 else 0.0
        bk["activity"] = round(bk["activity"], 2)

    peak_15m = max(buckets_list, key=lambda x: x["activity"]) if buckets_list else None

    phases_list = []
    for ph in phase_map.values():
        share = round(ph["activity"] / total_activity * 100.0, 1) if total_activity > 0 else 0.0
        phase_chg = (
            round((ph["last_close"] - ph["first_open"]) / ph["first_open"] * 100.0, 2)
            if ph["first_open"] and ph["last_close"]
            else 0.0
        )
        phases_list.append(
            {
                "phase": ph["phase"],
                "window": ph["window"],
                "volume": ph["volume"],
                "share_pct": share,
                "price_change_pct": phase_chg,
                "activity": round(ph["activity"], 2),
            }
        )

    # Multi-day daily summaries (up to 5 days) so user can inspect recent day-by-day volatility too.
    multi_day_summary = []
    prev_day_close = None
    for d in sorted_dates:
        dbars = sorted(by_date[d], key=lambda x: x["ts"])
        d_open = dbars[0]["open"]
        d_high = max(x["high"] for x in dbars)
        d_low = min(x["low"] for x in dbars)
        d_close = dbars[-1]["close"]
        d_vol = sum(x["volume"] for x in dbars)
        d_chg_pct = (
            round((d_close - prev_day_close) / prev_day_close * 100.0, 2)
            if prev_day_close
            else round((d_close - d_open) / d_open * 100.0, 2)
        )
        d_range_pct = round((d_high - d_low) / (prev_day_close or d_open) * 100.0, 2)
        multi_day_summary.append(
            {
                "date": d,
                "open": round(d_open, 2),
                "high": round(d_high, 2),
                "low": round(d_low, 2),
                "close": round(d_close, 2),
                "volume": d_vol,
                "change_pct": d_chg_pct,
                "range_volatility_pct": d_range_pct,
            }
        )
        prev_day_close = d_close

    return {
        "session_date": latest_date,
        "bars": enriched_bars,
        "buckets_15m": buckets_list,
        "peak_bar_time": f"{peak_bar['time_ist']} IST",
        "peak_bar_volume": peak_bar["volume"],
        "peak_bar_swing_pct": peak_bar["swing_pct"],
        "peak_15m_window": f"{peak_15m['window']} IST" if peak_15m else "N/A",
        "peak_15m_share_pct": peak_15m["share_pct"] if peak_15m else 0.0,
        "peak_volume_surge_x": peak_surge_x,
        "peak_activity_metric": "price_velocity" if use_price_proxy else "volume",
        "session_phases": phases_list,
        "realized_volatility_pct": _compute_realized_intraday_volatility(latest_bars_raw),
        "multi_day_summary": multi_day_summary,
    }


def _first_present(*values: Any, default: float = 0.0) -> float:
    for val in values:
        if val is not None:
            return float(val)
    return default


def merge_stock_snapshot(
    meta: StockMeta,
    tv_data: dict[str, Any] | None,
    groww_data: dict[str, Any] | None,
    candle_bundle: dict[str, Any] | None,
    zerodha_data: dict[str, Any] | None,
    nse_data: dict[str, Any] | None = None,
) -> dict[str, Any]:
    """Merge NSE Direct, TradingView, Groww, Yahoo/NSE candles, and Zerodha quotes."""
    tv = tv_data or {}
    gw = groww_data or {}
    zk = zerodha_data or {}
    nse = nse_data or {}
    yf_meta = (candle_bundle or {}).get("meta", {})
    candles = (candle_bundle or {}).get("candles", [])

    tv_prev_close = tv.get("prev_close")
    if tv_prev_close is None and tv.get("close") is not None and tv.get("change_abs") is not None:
        tv_prev_close = float(tv["close"]) - float(tv["change_abs"])

    # Priority order for live/latest quote: Zerodha (if connected) -> NSE Direct -> Groww -> TradingView -> Yahoo.
    ltp = _first_present(
        zk.get("ltp"),
        nse.get("last"),
        gw.get("ltp"),
        tv.get("close"),
        yf_meta.get("regularMarketPrice"),
        candles[-1]["close"] if candles else None,
    )
    prev_close = _first_present(
        zk.get("prev_close"),
        nse.get("previousClose"),
        gw.get("prev_close"),
        tv_prev_close,
        yf_meta.get("previousClose"),
        yf_meta.get("chartPreviousClose"),
        ltp,
    )
    open_price = _first_present(zk.get("open"), nse.get("open"), gw.get("open"), tv.get("open"), ltp)
    high_price = _first_present(
        zk.get("high"),
        nse.get("high"),
        gw.get("high"),
        tv.get("high"),
        yf_meta.get("regularMarketDayHigh"),
        ltp,
    )
    low_price = _first_present(
        zk.get("low"),
        nse.get("low"),
        gw.get("low"),
        tv.get("low"),
        yf_meta.get("regularMarketDayLow"),
        ltp,
    )
    volume = int(
        _first_present(
            zk.get("volume"),
            gw.get("volume"),
            tv.get("volume"),
            yf_meta.get("regularMarketVolume"),
            sum(c["volume"] for c in candles) if candles else None,
            default=0.0,
        )
    )

    ltp = round(float(ltp), 2)
    prev_close = round(float(prev_close), 2)
    open_price = round(float(open_price), 2)
    high_price = round(float(high_price), 2)
    low_price = round(float(low_price), 2)

    change = round(ltp - prev_close, 2)
    change_pct = round((change / prev_close) * 100.0, 2) if prev_close else 0.0
    gap_pct = round(((open_price - prev_close) / prev_close) * 100.0, 2) if prev_close else 0.0
    intraday_from_open_pct = round(((ltp - open_price) / open_price) * 100.0, 2) if open_price else 0.0

    day_span = high_price - low_price
    day_range_pct = round((day_span / prev_close) * 100.0, 2) if prev_close else 0.0
    day_range_pos_pct = round(((ltp - low_price) / day_span) * 100.0, 1) if day_span > 0 else 50.0

    intraday_analysis = analyze_intraday_activity(candles, meta.is_index, ltp)

    tv_vol_d = tv.get("Volatility.D")
    atr = tv.get("ATR")
    atr_pct = round((float(atr) / ltp) * 100.0, 2) if atr and ltp else 0.0
    composite_vol_pct = round(
        float(tv_vol_d) if tv_vol_d is not None else max(day_range_pct, intraday_analysis["realized_volatility_pct"]),
        2,
    )

    direction, bias_label = _classify_direction(change_pct, intraday_from_open_pct)
    value_traded = tv.get("Value.Traded")
    turnover_cr = (
        round(float(value_traded) / 1e7, 2)
        if value_traded
        else (round((volume * ltp) / 1e7, 2) if not meta.is_index else 0.0)
    )

    buy_qty = zk.get("buy_qty") or gw.get("total_buy_qty") or 0
    sell_qty = zk.get("sell_qty") or gw.get("total_sell_qty") or 0
    total_depth = (buy_qty or 0) + (sell_qty or 0)
    buy_pressure_pct = round((buy_qty / total_depth) * 100.0, 1) if total_depth > 0 else None

    # Cross-platform comparison snapshot so traders see Groww vs TradingView vs Zerodha live.
    platform_quotes = {
        "tradingview": {
            "available": bool(tv),
            "ltp": round(float(tv["close"]), 2) if tv.get("close") is not None else None,
            "change_pct": round(float(tv["change"]), 2) if tv.get("change") is not None else None,
            "volume": int(tv["volume"]) if tv.get("volume") is not None else None,
            "signal": _technical_label(tv.get("Recommend.All")),
        },
        "groww": {
            "available": bool(gw),
            "ltp": round(float(gw["ltp"]), 2) if gw.get("ltp") is not None else None,
            "change_pct": round(float(gw["day_change_pct"]), 2)
            if gw.get("day_change_pct") is not None
            else None,
            "volume": int(gw["volume"]) if gw.get("volume") is not None else None,
            "buy_qty": buy_qty if gw else None,
            "sell_qty": sell_qty if gw else None,
        },
        "zerodha": {
            "available": bool(zk),
            "ltp": round(float(zk["ltp"]), 2) if zk.get("ltp") is not None else None,
            "volume": int(zk["volume"]) if zk.get("volume") is not None else None,
        },
        "nse_direct": {
            "available": bool(nse),
            "ltp": round(float(nse["last"]), 2) if nse.get("last") is not None else None,
            "change_pct": round(float(nse["percentChange"]), 2)
            if nse.get("percentChange") is not None
            else None,
        },
    }

    return {
        "symbol": meta.symbol,
        "name": tv.get("description") or meta.name,
        "sector": meta.sector,
        "is_index": meta.is_index,
        "tv_ticker": meta.tv_ticker,
        "ltp": ltp,
        "prev_close": prev_close,
        "open": open_price,
        "high": high_price,
        "low": low_price,
        "change": change,
        "change_pct": change_pct,
        "gap_pct": gap_pct,
        "intraday_from_open_pct": intraday_from_open_pct,
        "day_range_pct": day_range_pct,
        "day_range_pos_pct": day_range_pos_pct,
        "direction": direction,
        "bias_label": bias_label,
        "volume": volume,
        "turnover_cr": turnover_cr,
        "rel_volume": round(float(tv["relative_volume_10d_calc"]), 2)
        if tv.get("relative_volume_10d_calc") is not None
        else 1.0,
        "volatility": {
            "daily_pct": composite_vol_pct,
            "weekly_pct": round(float(tv["Volatility.W"]), 2) if tv.get("Volatility.W") is not None else composite_vol_pct,
            "intraday_range_pct": day_range_pct,
            "realized_5m_pct": intraday_analysis["realized_volatility_pct"],
            "atr": round(float(atr), 2) if atr is not None else round(day_span, 2),
            "atr_pct": atr_pct or day_range_pct,
            "tier": _classify_volatility(composite_vol_pct),
        },
        "technicals": {
            "signal": _technical_label(tv.get("Recommend.All")),
            "score": round(float(tv["Recommend.All"]), 2) if tv.get("Recommend.All") is not None else 0.0,
            "rsi_14": round(float(tv["RSI"]), 1) if tv.get("RSI") is not None else None,
            "week_52_high": tv.get("price_52_week_high") or gw.get("year_high"),
            "week_52_low": tv.get("price_52_week_low") or gw.get("year_low"),
            "buy_pressure_pct": buy_pressure_pct,
        },
        "activity": intraday_analysis,
        "platform_quotes": platform_quotes,
    }


def build_dashboard_summary(stocks: list[dict[str, Any]]) -> dict[str, Any]:
    """Build market-wide insights: biggest gainer/outperformer, most bearish, highest volatility, peak trader activity."""
    if not stocks:
        return {}

    equities = [s for s in stocks if not s["is_index"]] or stocks

    # Strongest / Biggest Mover (highest change_pct; if all negative, least negative is relative outperformer).
    strongest_stock = max(stocks, key=lambda s: s["change_pct"])
    most_bearish_stock = min(stocks, key=lambda s: s["change_pct"])
    highest_volatility_stock = max(stocks, key=lambda s: s["volatility"]["daily_pct"])
    most_active_volume_stock = max(equities, key=lambda s: s["volume"])
    most_active_turnover_stock = max(equities, key=lambda s: s["turnover_cr"])

    # Aggregate 15m activity across all equities to find when traders overall were busiest.
    aggregate_windows: dict[str, dict[str, Any]] = {}
    for s in equities:
        total_vol = s["volume"] or 1
        for bk in s["activity"]["buckets_15m"]:
            w = bk["window"]
            if w not in aggregate_windows:
                aggregate_windows[w] = {
                    "window": w,
                    "total_volume": 0,
                    "avg_share_pct": 0.0,
                    "top_stock": s["symbol"],
                    "top_stock_volume": 0,
                    "stocks_contributing": 0,
                }
            agg = aggregate_windows[w]
            agg["total_volume"] += bk["volume"]
            agg["avg_share_pct"] += bk["share_pct"]
            agg["stocks_contributing"] += 1
            if bk["volume"] > agg["top_stock_volume"]:
                agg["top_stock_volume"] = bk["volume"]
                agg["top_stock"] = s["symbol"]

    timeline_15m = sorted(aggregate_windows.values(), key=lambda x: x["window"])
    for item in timeline_15m:
        cnt = item["stocks_contributing"] or 1
        item["avg_share_pct"] = round(item["avg_share_pct"] / cnt, 2)

    busiest_market_window = (
        max(timeline_15m, key=lambda x: x["total_volume"]) if timeline_15m else None
    )

    bullish_count = sum(1 for s in stocks if s["change_pct"] > 0)
    bearish_count = sum(1 for s in stocks if s["change_pct"] < 0)

    return {
        "session_date": stocks[0]["activity"]["session_date"],
        "tracked_count": len(stocks),
        "bullish_count": bullish_count,
        "bearish_count": bearish_count,
        "strongest_mover": {
            "symbol": strongest_stock["symbol"],
            "name": strongest_stock["name"],
            "change_pct": strongest_stock["change_pct"],
            "change": strongest_stock["change"],
            "ltp": strongest_stock["ltp"],
            "is_positive": strongest_stock["change_pct"] > 0,
        },
        "most_bearish": {
            "symbol": most_bearish_stock["symbol"],
            "name": most_bearish_stock["name"],
            "change_pct": most_bearish_stock["change_pct"],
            "change": most_bearish_stock["change"],
            "ltp": most_bearish_stock["ltp"],
        },
        "highest_volatility": {
            "symbol": highest_volatility_stock["symbol"],
            "name": highest_volatility_stock["name"],
            "volatility_pct": highest_volatility_stock["volatility"]["daily_pct"],
            "intraday_range_pct": highest_volatility_stock["day_range_pct"],
            "tier": highest_volatility_stock["volatility"]["tier"],
        },
        "most_active_volume": {
            "symbol": most_active_volume_stock["symbol"],
            "name": most_active_volume_stock["name"],
            "volume": most_active_volume_stock["volume"],
            "turnover_cr": most_active_turnover_stock["turnover_cr"],
            "turnover_leader_symbol": most_active_turnover_stock["symbol"],
            "peak_bar_time": most_active_volume_stock["activity"]["peak_bar_time"],
            "peak_15m_window": most_active_volume_stock["activity"]["peak_15m_window"],
            "peak_volume_surge_x": most_active_volume_stock["activity"]["peak_volume_surge_x"],
        },
        "busiest_market_window": busiest_market_window,
        "aggregate_15m_timeline": timeline_15m,
    }
