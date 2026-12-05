"""Shared pure-Python service layer with 1-second tick caching and request coalescing."""

from __future__ import annotations

import asyncio
from datetime import datetime, timedelta, timezone
from typing import Any

import httpx

from analytics import build_dashboard_summary, merge_stock_snapshot
from connectors import (
    TIMEFRAME_CONFIG,
    ConnectorCredentials,
    TTLCache,
    fetch_chart_series_batch,
    fetch_groww_quotes,
    fetch_intraday_candles_batch,
    fetch_tradingview_market_movers,
    fetch_tradingview_quotes,
    fetch_zerodha_quotes,
)
from intelligence import (
    build_stock_prediction,
    detect_order_blocks,
    detect_support_resistance,
    fetch_stock_news,
)
from option_chain import fetch_nse_live_indices, get_option_chain_snapshot
from symbols import DEFAULT_WATCHLIST, INDEX_WATCHLIST, StockMeta, resolve_symbol_meta

IST = timezone(timedelta(hours=5, minutes=30))

tick_cache = TTLCache(ttl_seconds=1.0)
oc_cache = TTLCache(ttl_seconds=1.0)
candles_cache = TTLCache(ttl_seconds=45.0)
sr_candles_cache = TTLCache(ttl_seconds=60.0)
movers_cache = TTLCache(ttl_seconds=60.0)
runtime_credentials = ConnectorCredentials()

_shared_http: httpx.AsyncClient | None = None
_key_locks: dict[str, asyncio.Lock] = {}


def _get_lock(key: str) -> asyncio.Lock:
    lock = _key_locks.get(key)
    if lock is None:
        lock = asyncio.Lock()
        _key_locks[key] = lock
    return lock


def _get_http_client() -> httpx.AsyncClient:
    global _shared_http
    if _shared_http is None or _shared_http.is_closed:
        _shared_http = httpx.AsyncClient(
            timeout=5.0,
            limits=httpx.Limits(max_connections=40, max_keepalive_connections=20),
        )
    return _shared_http


def resolve_metas(symbols: str | None) -> list[StockMeta]:
    if not symbols:
        return list(DEFAULT_WATCHLIST)
    raw_list = [s.strip() for s in symbols.split(",") if s.strip()]
    seen: set[str] = set()
    metas: list[StockMeta] = []
    for raw in raw_list:
        meta = resolve_symbol_meta(raw)
        if meta.symbol not in seen:
            seen.add(meta.symbol)
            metas.append(meta)
    if not metas:
        raise ValueError("At least one NSE symbol is required.")
    return metas


def format_chart_series(candles: list[dict[str, Any]], timeframe: str) -> list[dict[str, Any]]:
    if not candles:
        return []
    ordered = sorted(candles, key=lambda c: c["ts"])
    if timeframe == "5m" and len(ordered) > 155:
        ordered = ordered[-155:]
    base_price = ordered[0]["open"] or ordered[0]["close"] or 1.0
    series: list[dict[str, Any]] = []
    for c in ordered:
        dt = datetime.fromtimestamp(c["ts"], tz=timezone.utc).astimezone(IST)
        pct_from_start = round(((c["close"] - base_price) / base_price) * 100.0, 2)
        series.append(
            {
                "ts": c["ts"],
                "date_ist": dt.strftime("%Y-%m-%d"),
                "time_ist": dt.strftime("%H:%M"),
                "label_ist": dt.strftime("%d %b %y") if timeframe == "1d" else dt.strftime("%d %b %H:%M"),
                "open": round(c["open"], 2),
                "high": round(c["high"], 2),
                "low": round(c["low"], 2),
                "close": round(c["close"], 2),
                "volume": c["volume"],
                "pct_from_start": pct_from_start,
            }
        )
    return series


def update_connector_credentials(
    groww_access_token: str = "",
    zerodha_api_key: str = "",
    zerodha_access_token: str = "",
) -> dict[str, Any]:
    runtime_credentials.groww_access_token = groww_access_token.strip()
    runtime_credentials.zerodha_api_key = zerodha_api_key.strip()
    runtime_credentials.zerodha_access_token = zerodha_access_token.strip()
    tick_cache.clear()
    oc_cache.clear()
    return {
        "updated": True,
        "groww_official_configured": bool(runtime_credentials.groww_access_token),
        "zerodha_configured": bool(
            runtime_credentials.zerodha_api_key and runtime_credentials.zerodha_access_token
        ),
    }


async def fetch_dashboard_data(symbols: str | None = None, refresh: bool = False) -> dict[str, Any]:
    metas = resolve_metas(symbols)
    sym_key = ",".join(m.symbol for m in metas)
    cache_key = "dash:" + sym_key

    if not refresh:
        cached = tick_cache.get(cache_key)
        if cached is not None:
            return cached

    async with _get_lock(cache_key):
        if not refresh:
            cached = tick_cache.get(cache_key)
            if cached is not None:
                return cached

        client = _get_http_client()
        cached_candles = None if refresh else candles_cache.get("c:" + sym_key)
        cached_movers = None if refresh else movers_cache.get("movers")

        async def _candles_task() -> tuple[dict[str, dict[str, Any]], dict[str, Any]]:
            if cached_candles is not None:
                return cached_candles
            res = await fetch_intraday_candles_batch(client, metas)
            candles_cache.set("c:" + sym_key, res)
            return res

        async def _movers_task() -> dict[str, list[dict[str, Any]]]:
            if cached_movers is not None:
                return cached_movers
            res = await fetch_tradingview_market_movers(client, limit=5)
            movers_cache.set("movers", res)
            return res

        (
            (tv_quotes, tv_status),
            (groww_quotes, groww_status),
            (candles_map, candles_status),
            (zerodha_quotes, zerodha_status),
            (nse_indices, nse_status),
            market_movers,
        ) = await asyncio.gather(
            fetch_tradingview_quotes(client, metas),
            fetch_groww_quotes(client, metas, runtime_credentials),
            _candles_task(),
            fetch_zerodha_quotes(client, metas, runtime_credentials),
            fetch_nse_live_indices(),
            _movers_task(),
        )

        stocks = [
            merge_stock_snapshot(
                meta=meta,
                tv_data=tv_quotes.get(meta.symbol),
                groww_data=groww_quotes.get(meta.symbol),
                candle_bundle=candles_map.get(meta.symbol),
                zerodha_data=zerodha_quotes.get(meta.symbol),
                nse_data=nse_indices.get("NIFTY 50") if meta.symbol == "NIFTY" else None,
            )
            for meta in metas
        ]

        vix_row = nse_indices.get("INDIA VIX", {})
        payload = {
            "generated_at_ist": datetime.now(IST).strftime("%Y-%m-%d %H:%M:%S IST"),
            "summary": build_dashboard_summary(stocks),
            "stocks": stocks,
            "market_movers": market_movers,
            "india_vix": round(float(vix_row["last"]), 2) if vix_row.get("last") is not None else None,
            "sources": [nse_status, tv_status, groww_status, candles_status, zerodha_status],
        }
        tick_cache.set(cache_key, payload)
        return payload


async def fetch_charts_data(
    symbols: str,
    timeframe: str = "5m",
    refresh: bool = False,
) -> dict[str, Any]:
    tf = timeframe.lower().strip()
    if tf not in TIMEFRAME_CONFIG:
        raise ValueError(f"Unsupported timeframe '{timeframe}'. Choose from 1m, 5m, 30m, 1d.")

    metas = resolve_metas(symbols)
    cache_key = f"charts:{tf}:" + ",".join(m.symbol for m in metas)
    if not refresh:
        cached = tick_cache.get(cache_key)
        if cached is not None:
            return cached

    async with _get_lock(cache_key):
        if not refresh:
            cached = tick_cache.get(cache_key)
            if cached is not None:
                return cached
        client = _get_http_client()
        bundles = await fetch_chart_series_batch(client, metas, timeframe=tf)

        series_by_symbol: dict[str, Any] = {}
        for meta in metas:
            bundle = bundles.get(meta.symbol, {})
            yf_meta = bundle.get("meta", {})
            candles = bundle.get("candles", [])
            prev_close = yf_meta.get("chartPreviousClose") or yf_meta.get("previousClose")
            series_by_symbol[meta.symbol] = {
                "symbol": meta.symbol,
                "name": meta.name,
                "is_index": meta.is_index,
                "prev_close": round(float(prev_close), 2) if prev_close is not None else None,
                "bars": format_chart_series(candles, tf),
            }

        payload = {
            "timeframe": tf,
            "generated_at_ist": datetime.now(IST).strftime("%Y-%m-%d %H:%M:%S IST"),
            "series": series_by_symbol,
        }
        tick_cache.set(cache_key, payload)
        return payload


async def fetch_option_chain_data(
    symbol: str = "SENSEX",
    expiry: str | None = None,
    strikes_window: int = 14,
    refresh: bool = False,
) -> dict[str, Any]:
    cache_key = f"oc:{symbol.upper().strip()}:{expiry or 'nearest'}:{strikes_window}"
    if not refresh:
        cached = oc_cache.get(cache_key)
        if cached is not None:
            return cached
    async with _get_lock(cache_key):
        if not refresh:
            cached = oc_cache.get(cache_key)
            if cached is not None:
                return cached
        data = await get_option_chain_snapshot(
            symbol=symbol,
            expiry=expiry,
            strikes_window=strikes_window,
        )
        oc_cache.set(cache_key, data)
        return data


async def fetch_option_buying_pulse_data(refresh: bool = False) -> dict[str, Any]:
    cache_key = "pulse:sensex_nifty"
    if not refresh:
        cached = oc_cache.get(cache_key)
        if cached is not None:
            return cached
    async with _get_lock(cache_key):
        if not refresh:
            cached = oc_cache.get(cache_key)
            if cached is not None:
                return cached
        results = await asyncio.gather(
            get_option_chain_snapshot("SENSEX", strikes_window=8),
            get_option_chain_snapshot("NIFTY", strikes_window=8),
            return_exceptions=True,
        )
        items: list[dict[str, Any]] = []
        for res in results:
            if isinstance(res, dict) and res.get("signals", {}).get("option_buying"):
                ob = res["signals"]["option_buying"]
                items.append(
                    {
                        "symbol": res["symbol"],
                        "name": res["name"],
                        "exchange": res["exchange"],
                        "spot": res["spot"],
                        "day_change_pct": res["day_change_pct"],
                        "active_expiry": res["active_expiry_label"],
                        "pcr_oi": res["signals"]["pcr_oi"],
                        "verdict": ob["verdict"],
                        "recommended_type": ob["recommended_type"],
                        "momentum_score": ob["momentum_score"],
                        "theta_risk": ob["theta_risk"],
                        "short_covering_signal": ob["short_covering_signal"],
                        "top_pick": ob["primary_picks"][0] if ob["primary_picks"] else None,
                        "best_ce": ob["best_ce"],
                        "best_pe": ob["best_pe"],
                    }
                )
        payload = {
            "generated_at_ist": datetime.now(IST).strftime("%Y-%m-%d %H:%M:%S IST"),
            "items": items,
        }
        oc_cache.set(cache_key, payload)
        return payload


NSE_INDEX_NAME_MAP: dict[str, str] = {
    "NIFTY": "NIFTY 50",
    "BANKNIFTY": "NIFTY BANK",
    "FINNIFTY": "NIFTY FIN SERVICE",
    "INDIAVIX": "INDIA VIX",
}


async def fetch_indexes_data(refresh: bool = False) -> dict[str, Any]:
    """Fetch dedicated Indian market benchmark indexes (NIFTY, SENSEX, BANKNIFTY, FINNIFTY, INDIA VIX)."""
    cache_key = "indexes:main"
    if not refresh:
        cached = tick_cache.get(cache_key)
        if cached is not None:
            return cached

    async with _get_lock(cache_key):
        if not refresh:
            cached = tick_cache.get(cache_key)
            if cached is not None:
                return cached

        metas = list(INDEX_WATCHLIST)
        client = _get_http_client()
        sym_key = ",".join(m.symbol for m in metas)
        cached_candles = None if refresh else candles_cache.get("c:" + sym_key)

        async def _candles_task() -> tuple[dict[str, dict[str, Any]], dict[str, Any]]:
            if cached_candles is not None:
                return cached_candles
            res = await fetch_intraday_candles_batch(client, metas)
            candles_cache.set("c:" + sym_key, res)
            return res

        (
            (tv_quotes, tv_status),
            (groww_quotes, _groww_status),
            (candles_map, candles_status),
            (zerodha_quotes, _zk_status),
            (nse_indices, nse_status),
        ) = await asyncio.gather(
            fetch_tradingview_quotes(client, metas),
            fetch_groww_quotes(client, metas, runtime_credentials),
            _candles_task(),
            fetch_zerodha_quotes(client, metas, runtime_credentials),
            fetch_nse_live_indices(),
        )

        indexes: list[dict[str, Any]] = []
        for meta in metas:
            nse_row = nse_indices.get(NSE_INDEX_NAME_MAP.get(meta.symbol, ""))
            snap = merge_stock_snapshot(
                meta=meta,
                tv_data=tv_quotes.get(meta.symbol),
                groww_data=groww_quotes.get(meta.symbol),
                candle_bundle=candles_map.get(meta.symbol),
                zerodha_data=zerodha_quotes.get(meta.symbol),
                nse_data=nse_row,
            )
            if nse_row:
                snap["valuation"] = {
                    "pe": nse_row.get("pe"),
                    "pb": nse_row.get("pb"),
                    "dy": nse_row.get("dy"),
                    "advances": nse_row.get("advances"),
                    "declines": nse_row.get("declines"),
                    "unchanged": nse_row.get("unchanged"),
                }
            else:
                snap["valuation"] = None
            indexes.append(snap)

        nifty_nse = nse_indices.get("NIFTY 50", {})
        nifty_breadth = {
            "advances": nifty_nse.get("advances"),
            "declines": nifty_nse.get("declines"),
            "unchanged": nifty_nse.get("unchanged"),
        }
        sectoral_rows = []
        for idx_name in (
            "NIFTY 50",
            "NIFTY BANK",
            "NIFTY IT",
            "NIFTY AUTO",
            "NIFTY PHARMA",
            "NIFTY METAL",
            "NIFTY FMCG",
            "NIFTY ENERGY",
            "NIFTY MIDCAP 100",
        ):
            row = nse_indices.get(idx_name)
            if row and row.get("last") is not None:
                sectoral_rows.append(
                    {
                        "name": idx_name,
                        "last": round(float(row["last"]), 2),
                        "change_pct": round(float(row.get("percentChange") or 0.0), 2),
                        "high": row.get("high"),
                        "low": row.get("low"),
                    }
                )

        payload = {
            "generated_at_ist": datetime.now(IST).strftime("%Y-%m-%d %H:%M:%S IST"),
            "indexes": indexes,
            "nifty_breadth": nifty_breadth,
            "sectoral": sectoral_rows,
            "sources": [nse_status, tv_status, candles_status],
        }
        tick_cache.set(cache_key, payload)
        return payload


async def fetch_stock_detail_data(
    symbol: str,
    timeframe: str = "5m",
    refresh: bool = False,
) -> dict[str, Any]:
    """Deep single-stock or index detail with News, Order Blocks, Support/Resistance & Prediction."""
    tf = timeframe.lower().strip()
    if tf not in TIMEFRAME_CONFIG:
        raise ValueError(f"Unsupported timeframe '{timeframe}'. Choose from 1m, 5m, 30m, 1d.")

    meta = resolve_symbol_meta(symbol)
    cache_key = f"detail:{meta.symbol}:{tf}"
    if not refresh:
        cached = tick_cache.get(cache_key)
        if cached is not None:
            return cached

    async with _get_lock(cache_key):
        if not refresh:
            cached = tick_cache.get(cache_key)
            if cached is not None:
                return cached

        client = _get_http_client()
        metas = [meta]

        async def _get_mtf_bars(tf_key: str) -> list[dict[str, Any]]:
            m_key = f"mtf:{meta.symbol}:{tf_key}"
            if not refresh:
                hit = sr_candles_cache.get(m_key)
                if hit is not None:
                    return hit
            res = await fetch_chart_series_batch(client, metas, timeframe=tf_key)
            raw = res.get(meta.symbol, {}).get("candles", [])
            formatted = format_chart_series(raw, tf_key)
            sr_candles_cache.set(m_key, formatted)
            return formatted

        (
            (tv_quotes, _tv_st),
            (groww_quotes, _gw_st),
            (zerodha_quotes, _zk_st),
            (nse_indices, _nse_st),
            active_chart,
            bars_1d,
            bars_30m,
            bars_5m,
            news_data,
        ) = await asyncio.gather(
            fetch_tradingview_quotes(client, metas),
            fetch_groww_quotes(client, metas, runtime_credentials),
            fetch_zerodha_quotes(client, metas, runtime_credentials),
            fetch_nse_live_indices(),
            fetch_chart_series_batch(client, metas, timeframe=tf),
            _get_mtf_bars("1d"),
            _get_mtf_bars("30m"),
            _get_mtf_bars("5m"),
            fetch_stock_news(client, meta, limit=8, refresh=refresh),
        )

        # Prefer raw candles for merge_stock_snapshot when available.
        raw_5m_bundle = active_chart.get(meta.symbol) if tf == "5m" else None
        if not raw_5m_bundle:
            raw_5m_bundle = {"meta": {}, "candles": bars_5m}

        nse_row = nse_indices.get(NSE_INDEX_NAME_MAP.get(meta.symbol, ""))
        snapshot = merge_stock_snapshot(
            meta=meta,
            tv_data=tv_quotes.get(meta.symbol),
            groww_data=groww_quotes.get(meta.symbol),
            candle_bundle=raw_5m_bundle,
            zerodha_data=zerodha_quotes.get(meta.symbol),
            nse_data=nse_row,
        )

        active_bundle = active_chart.get(meta.symbol, {})
        yf_meta = active_bundle.get("meta", {})
        active_bars = format_chart_series(active_bundle.get("candles", []), tf)
        prev_close = yf_meta.get("chartPreviousClose") or yf_meta.get("previousClose") or snapshot["prev_close"]

        order_blocks = detect_order_blocks(
            daily_bars=bars_1d,
            swing_bars=bars_30m,
            intraday_bars=bars_5m,
            current_price=snapshot["ltp"],
        )
        sr_data = detect_support_resistance(
            daily_bars=bars_1d,
            swing_bars=bars_30m,
            intraday_bars=bars_5m,
            current_price=snapshot["ltp"],
            day_high=snapshot["high"],
            day_low=snapshot["low"],
            prev_close=snapshot["prev_close"],
        )
        prediction = build_stock_prediction(
            stock=snapshot,
            order_blocks=order_blocks,
            sr_data=sr_data,
            news_data=news_data,
        )

        payload = {
            "generated_at_ist": datetime.now(IST).strftime("%Y-%m-%d %H:%M:%S IST"),
            "stock": snapshot,
            "chart": {
                "timeframe": tf,
                "prev_close": round(float(prev_close), 2) if prev_close is not None else snapshot["prev_close"],
                "bars": active_bars,
            },
            "news": news_data,
            "order_blocks": order_blocks,
            "support_resistance": sr_data,
            "prediction": prediction,
        }
        tick_cache.set(cache_key, payload)
        return payload
