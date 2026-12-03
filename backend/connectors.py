"""Multi-source market data connectors for TradingView, Groww, Yahoo/NSE, and Zerodha."""

from __future__ import annotations

import asyncio
import time
from dataclasses import dataclass
from typing import Any

import httpx

from symbols import StockMeta

USER_AGENT = (
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) "
    "AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36"
)

TV_SCANNER_URL = "https://scanner.tradingview.com/india/scan"
GROWW_LIVE_PRICE_URL = (
    "https://groww.in/v1/api/stocks_data/v1/tr_live_prices/exchange/NSE/segment/CASH/{symbol}/latest"
)
GROWW_CHART_URL = (
    "https://groww.in/v1/api/charting_service/v2/chart/exchange/NSE/segment/CASH/{symbol}"
)
GROWW_OFFICIAL_QUOTE_URL = "https://api.groww.in/v1/live-data/quote"
YAHOO_CHART_URL = "https://query1.finance.yahoo.com/v8/finance/chart/{symbol}"
ZERODHA_QUOTE_URL = "https://api.kite.trade/quote"

TV_COLUMNS = [
    "name",
    "description",
    "close",
    "open",
    "high",
    "low",
    "volume",
    "change",
    "change_abs",
    "Volatility.D",
    "Volatility.W",
    "ATR",
    "relative_volume_10d_calc",
    "Value.Traded",
    "Recommend.All",
    "RSI",
    "price_52_week_high",
    "price_52_week_low",
]


@dataclass
class ConnectorCredentials:
    """Optional user-supplied API credentials for Groww Trading API and Zerodha Kite."""

    groww_access_token: str = ""
    zerodha_api_key: str = ""
    zerodha_access_token: str = ""


class TTLCache:
    """Minimal in-memory TTL cache to respect upstream rate limits."""

    def __init__(self, ttl_seconds: float = 15.0) -> None:
        self.ttl_seconds = ttl_seconds
        self._store: dict[str, tuple[float, Any]] = {}

    def get(self, key: str) -> Any | None:
        entry = self._store.get(key)
        if not entry:
            return None
        expires_at, value = entry
        if time.monotonic() > expires_at:
            self._store.pop(key, None)
            return None
        return value

    def set(self, key: str, value: Any) -> None:
        self._store[key] = (time.monotonic() + self.ttl_seconds, value)

    def clear(self) -> None:
        self._store.clear()


async def fetch_tradingview_quotes(
    client: httpx.AsyncClient, metas: list[StockMeta]
) -> tuple[dict[str, dict[str, Any]], dict[str, Any]]:
    """Fetch snapshot quotes, volatility, ATR, and technical ratings from TradingView India Scanner."""
    t0 = time.perf_counter()
    tickers = [m.tv_ticker for m in metas]
    ticker_to_symbol = {m.tv_ticker: m.symbol for m in metas}
    payload = {"symbols": {"tickers": tickers}, "columns": TV_COLUMNS}
    try:
        resp = await client.post(
            TV_SCANNER_URL,
            json=payload,
            headers={"User-Agent": USER_AGENT, "Content-Type": "application/json"},
            timeout=10.0,
        )
        resp.raise_for_status()
        body = resp.json()
        parsed: dict[str, dict[str, Any]] = {}
        for row in body.get("data", []):
            tv_sym = row.get("s", "")
            symbol = ticker_to_symbol.get(tv_sym, tv_sym.replace("NSE:", ""))
            vals = row.get("d", [])
            mapped = dict(zip(TV_COLUMNS, vals))
            close = mapped.get("close")
            change_abs = mapped.get("change_abs")
            prev_close = (
                round(float(close) - float(change_abs), 4)
                if close is not None and change_abs is not None
                else None
            )
            mapped["prev_close"] = prev_close
            parsed[symbol] = mapped
        elapsed_ms = round((time.perf_counter() - t0) * 1000)
        return parsed, {
            "platform": "TradingView",
            "status": "connected",
            "mode": "Public India Scanner",
            "latency_ms": elapsed_ms,
            "count": len(parsed),
            "note": "Live quotes, Volatility.D, ATR, RVOL & RSI",
        }
    except Exception as exc:
        elapsed_ms = round((time.perf_counter() - t0) * 1000)
        return {}, {
            "platform": "TradingView",
            "status": "degraded",
            "mode": "Public India Scanner",
            "latency_ms": elapsed_ms,
            "count": 0,
            "note": f"Unavailable: {type(exc).__name__}",
        }


async def fetch_tradingview_market_movers(
    client: httpx.AsyncClient, limit: int = 5
) -> dict[str, list[dict[str, Any]]]:
    """Fetch top bullish gainers and bearish losers across liquid NSE stocks."""
    base_filter = [
        {"left": "exchange", "operation": "equal", "right": "NSE"},
        {"left": "type", "operation": "equal", "right": "stock"},
        {"left": "volume", "operation": "greater", "right": 500000},
        {"left": "close", "operation": "greater", "right": 15},
    ]

    async def _scan(sort_order: str) -> list[dict[str, Any]]:
        payload = {
            "filter": base_filter,
            "options": {"lang": "en"},
            "markets": ["india"],
            "columns": [
                "name",
                "description",
                "close",
                "high",
                "low",
                "change",
                "change_abs",
                "volume",
                "Volatility.D",
                "Value.Traded",
            ],
            "sort": {"sortBy": "change", "sortOrder": sort_order},
            "range": [0, limit],
        }
        try:
            resp = await client.post(
                TV_SCANNER_URL,
                json=payload,
                headers={"User-Agent": USER_AGENT},
                timeout=10.0,
            )
            resp.raise_for_status()
            rows = []
            for item in resp.json().get("data", []):
                vals = item.get("d", [])
                if len(vals) < 10:
                    continue
                rows.append(
                    {
                        "symbol": vals[0],
                        "name": vals[1],
                        "ltp": vals[2],
                        "high": vals[3],
                        "low": vals[4],
                        "change_pct": vals[5],
                        "change_abs": vals[6],
                        "volume": vals[7],
                        "volatility_d": vals[8],
                        "turnover_cr": round((vals[9] or 0) / 1e7, 2),
                    }
                )
            return rows
        except Exception:
            return []

    gainers, losers = await asyncio.gather(_scan("desc"), _scan("asc"))
    return {"top_bullish": gainers, "top_bearish": losers}


async def _fetch_single_groww_quote(
    client: httpx.AsyncClient,
    meta: StockMeta,
    credentials: ConnectorCredentials,
) -> tuple[str, dict[str, Any] | None]:
    """Fetch quote from official Groww Trading API (if token provided) or public Groww quote."""
    if credentials.groww_access_token:
        try:
            resp = await client.get(
                GROWW_OFFICIAL_QUOTE_URL,
                params={
                    "exchange": "NSE",
                    "segment": "CASH",
                    "trading_symbol": meta.groww_symbol,
                },
                headers={
                    "Accept": "application/json",
                    "Authorization": f"Bearer {credentials.groww_access_token}",
                    "X-API-VERSION": "1.0",
                },
                timeout=8.0,
            )
            if resp.status_code == 200:
                payload = resp.json().get("payload", resp.json())
                return meta.symbol, {
                    "ltp": payload.get("last_price"),
                    "prev_close": payload.get("ohlc", {}).get("close"),
                    "open": payload.get("ohlc", {}).get("open"),
                    "high": payload.get("ohlc", {}).get("high"),
                    "low": payload.get("ohlc", {}).get("low"),
                    "day_change": payload.get("day_change"),
                    "day_change_pct": payload.get("day_change_perc"),
                    "volume": payload.get("volume"),
                    "total_buy_qty": payload.get("total_buy_quantity"),
                    "total_sell_qty": payload.get("total_sell_quantity"),
                    "source_mode": "Official Groww API",
                }
        except Exception:
            pass

    if meta.is_index:
        return meta.symbol, None

    try:
        resp = await client.get(
            GROWW_LIVE_PRICE_URL.format(symbol=meta.groww_symbol),
            headers={"User-Agent": USER_AGENT},
            timeout=8.0,
        )
        if resp.status_code != 200:
            return meta.symbol, None
        data = resp.json()
        if data.get("ltp") is None:
            return meta.symbol, None
        return meta.symbol, {
            "ltp": data.get("ltp"),
            "prev_close": data.get("close"),
            "open": data.get("open"),
            "high": data.get("high"),
            "low": data.get("low"),
            "day_change": data.get("dayChange"),
            "day_change_pct": data.get("dayChangePerc"),
            "volume": data.get("volume"),
            "total_buy_qty": data.get("totalBuyQty"),
            "total_sell_qty": data.get("totalSellQty"),
            "last_trade_time": data.get("lastTradeTime"),
            "year_high": data.get("yearHighPrice"),
            "year_low": data.get("yearLowPrice"),
            "source_mode": "Groww Live Feed",
        }
    except Exception:
        return meta.symbol, None


async def fetch_groww_quotes(
    client: httpx.AsyncClient,
    metas: list[StockMeta],
    credentials: ConnectorCredentials,
) -> tuple[dict[str, dict[str, Any]], dict[str, Any]]:
    """Fetch Groww live prices and orderbook buy/sell depth across watchlist symbols."""
    t0 = time.perf_counter()
    results = await asyncio.gather(
        *[_fetch_single_groww_quote(client, meta, credentials) for meta in metas]
    )
    parsed = {sym: payload for sym, payload in results if payload is not None}
    elapsed_ms = round((time.perf_counter() - t0) * 1000)
    has_token = bool(credentials.groww_access_token)
    mode = "Official API (Bearer)" if has_token else "Public Live Price Feed"
    return parsed, {
        "platform": "Groww",
        "status": "connected" if parsed else "degraded",
        "mode": mode,
        "latency_ms": elapsed_ms,
        "count": len(parsed),
        "note": "LTP, Prev Close, Orderbook Buy/Sell Qty",
    }


async def _fetch_single_yahoo_candles(
    client: httpx.AsyncClient,
    meta: StockMeta,
    interval: str = "5m",
    range_str: str = "5d",
) -> tuple[str, dict[str, Any]]:
    """Fetch multi-day intraday candles from Yahoo Finance NSE feed."""
    try:
        resp = await client.get(
            YAHOO_CHART_URL.format(symbol=meta.yahoo_symbol),
            params={"interval": interval, "range": range_str},
            headers={"User-Agent": USER_AGENT},
            timeout=10.0,
        )
        if resp.status_code != 200:
            return meta.symbol, {}
        result = resp.json().get("chart", {}).get("result", [])
        if not result:
            return meta.symbol, {}
        item = result[0]
        timestamps = item.get("timestamp") or []
        quote = (item.get("indicators", {}).get("quote") or [{}])[0]
        opens = quote.get("open") or []
        highs = quote.get("high") or []
        lows = quote.get("low") or []
        closes = quote.get("close") or []
        volumes = quote.get("volume") or []

        candles = []
        for idx, ts in enumerate(timestamps):
            o = opens[idx] if idx < len(opens) else None
            h = highs[idx] if idx < len(highs) else None
            l = lows[idx] if idx < len(lows) else None
            c = closes[idx] if idx < len(closes) else None
            v = volumes[idx] if idx < len(volumes) else 0
            if None in (o, h, l, c):
                continue
            candles.append(
                {
                    "ts": int(ts),
                    "open": float(o),
                    "high": float(h),
                    "low": float(l),
                    "close": float(c),
                    "volume": int(v or 0),
                }
            )
        return meta.symbol, {"meta": item.get("meta", {}), "candles": candles}
    except Exception:
        return meta.symbol, {}


TIMEFRAME_CONFIG: dict[str, tuple[str, str, int, int]] = {
    "1m": ("1m", "1d", 1, 2),
    "5m": ("5m", "5d", 5, 5),
    "30m": ("30m", "1mo", 30, 30),
    "1d": ("1d", "1y", 1440, 365),
}


async def _fetch_groww_fallback_candles(
    client: httpx.AsyncClient,
    meta: StockMeta,
    interval_minutes: int = 5,
    lookback_days: int = 5,
) -> list[dict[str, Any]]:
    """Fallback to Groww public charting_service candles if Yahoo returns empty."""
    now_ms = int(time.time() * 1000)
    start_ms = now_ms - lookback_days * 24 * 3600 * 1000
    try:
        resp = await client.get(
            GROWW_CHART_URL.format(symbol=meta.groww_symbol),
            params={
                "endTimeInMillis": now_ms,
                "intervalInMinutes": interval_minutes,
                "startTimeInMillis": start_ms,
            },
            headers={"User-Agent": USER_AGENT},
            timeout=10.0,
        )
        if resp.status_code != 200:
            return []
        raw_candles = resp.json().get("candles") or []
        candles: list[dict[str, Any]] = []
        prev_cum_vol: int | None = None
        prev_day_key: str | None = None
        is_intraday = interval_minutes < 1440
        for row in raw_candles:
            if len(row) < 6:
                continue
            ts = int(row[0])
            raw_vol = int(row[5] or 0)
            if is_intraday:
                # Groww intraday candle volumes are cumulative per trading day.
                day_key = time.strftime("%Y-%m-%d", time.gmtime(ts + 19800))
                if prev_day_key != day_key or prev_cum_vol is None or raw_vol < prev_cum_vol:
                    bar_vol = raw_vol
                else:
                    bar_vol = raw_vol - prev_cum_vol
                prev_day_key = day_key
                prev_cum_vol = raw_vol
            else:
                bar_vol = raw_vol
            candles.append(
                {
                    "ts": ts,
                    "open": float(row[1]),
                    "high": float(row[2]),
                    "low": float(row[3]),
                    "close": float(row[4]),
                    "volume": max(0, bar_vol),
                }
            )
        return candles
    except Exception:
        return []


async def fetch_intraday_candles_batch(
    client: httpx.AsyncClient,
    metas: list[StockMeta],
    interval: str = "5m",
    range_str: str = "5d",
    groww_interval_minutes: int = 5,
    groww_lookback_days: int = 5,
) -> tuple[dict[str, dict[str, Any]], dict[str, Any]]:
    """Fetch OHLCV bars for all tracked stocks with Groww fallback."""
    t0 = time.perf_counter()
    results = await asyncio.gather(
        *[_fetch_single_yahoo_candles(client, meta, interval, range_str) for meta in metas]
    )
    parsed: dict[str, dict[str, Any]] = {}
    for meta, (sym, payload) in zip(metas, results):
        if payload and payload.get("candles"):
            parsed[sym] = payload
        else:
            fallback = await _fetch_groww_fallback_candles(
                client,
                meta,
                interval_minutes=groww_interval_minutes,
                lookback_days=groww_lookback_days,
            )
            if fallback:
                parsed[sym] = {"meta": {}, "candles": fallback}
    elapsed_ms = round((time.perf_counter() - t0) * 1000)
    return parsed, {
        "platform": f"NSE Intraday ({interval})",
        "status": "connected" if parsed else "degraded",
        "mode": "Yahoo / Groww Charting",
        "latency_ms": elapsed_ms,
        "count": len(parsed),
        "note": f"{interval} OHLCV bars for charts & trader activity timestamps",
    }


async def fetch_chart_series_batch(
    client: httpx.AsyncClient,
    metas: list[StockMeta],
    timeframe: str = "5m",
) -> dict[str, dict[str, Any]]:
    """Fetch OHLCV candle bundles for a requested chart timeframe (1m, 5m, 30m, 1d)."""
    yf_interval, yf_range, gw_min, gw_days = TIMEFRAME_CONFIG.get(
        timeframe, TIMEFRAME_CONFIG["5m"]
    )
    data, _ = await fetch_intraday_candles_batch(
        client,
        metas,
        interval=yf_interval,
        range_str=yf_range,
        groww_interval_minutes=gw_min,
        groww_lookback_days=gw_days,
    )
    return data


async def fetch_zerodha_quotes(
    client: httpx.AsyncClient,
    metas: list[StockMeta],
    credentials: ConnectorCredentials,
) -> tuple[dict[str, dict[str, Any]], dict[str, Any]]:
    """Query Zerodha Kite Connect v3 quote API when user credentials are configured."""
    if not credentials.zerodha_api_key or not credentials.zerodha_access_token:
        return {}, {
            "platform": "Zerodha Kite",
            "status": "credentials_required",
            "mode": "Kite Connect v3",
            "latency_ms": 0,
            "count": 0,
            "note": "Add Kite API Key & Access Token in Connectors to sync live ticks",
        }

    t0 = time.perf_counter()
    params = [("i", meta.zerodha_symbol) for meta in metas]
    z_to_symbol = {meta.zerodha_symbol: meta.symbol for meta in metas}
    try:
        resp = await client.get(
            ZERODHA_QUOTE_URL,
            params=params,
            headers={
                "X-Kite-Version": "3",
                "Authorization": (
                    f"token {credentials.zerodha_api_key}:{credentials.zerodha_access_token}"
                ),
            },
            timeout=8.0,
        )
        elapsed_ms = round((time.perf_counter() - t0) * 1000)
        if resp.status_code != 200:
            return {}, {
                "platform": "Zerodha Kite",
                "status": "auth_error",
                "mode": "Kite Connect v3",
                "latency_ms": elapsed_ms,
                "count": 0,
                "note": f"Kite returned HTTP {resp.status_code}",
            }
        data = resp.json().get("data", {})
        parsed: dict[str, dict[str, Any]] = {}
        for kite_key, quote in data.items():
            symbol = z_to_symbol.get(kite_key, kite_key.replace("NSE:", ""))
            ohlc = quote.get("ohlc", {})
            prev_close = ohlc.get("close")
            ltp = quote.get("last_price")
            parsed[symbol] = {
                "ltp": ltp,
                "prev_close": prev_close,
                "open": ohlc.get("open"),
                "high": ohlc.get("high"),
                "low": ohlc.get("low"),
                "volume": quote.get("volume"),
                "buy_qty": quote.get("buy_quantity"),
                "sell_qty": quote.get("sell_quantity"),
                "oi": quote.get("oi"),
            }
        return parsed, {
            "platform": "Zerodha Kite",
            "status": "connected",
            "mode": "Kite Connect v3",
            "latency_ms": elapsed_ms,
            "count": len(parsed),
            "note": "Live Kite Connect OHLC, LTP & market depth",
        }
    except Exception as exc:
        elapsed_ms = round((time.perf_counter() - t0) * 1000)
        return {}, {
            "platform": "Zerodha Kite",
            "status": "degraded",
            "mode": "Kite Connect v3",
            "latency_ms": elapsed_ms,
            "count": 0,
            "note": f"Kite error: {type(exc).__name__}",
        }
