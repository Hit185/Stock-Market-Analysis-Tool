"""FastAPI backend for TradePulse NSE Market Intelligence platform."""

from __future__ import annotations

import asyncio
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any

import httpx
from fastapi import FastAPI, HTTPException, Query
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel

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
from option_chain import fetch_nse_live_indices, get_option_chain_snapshot
from symbols import DEFAULT_WATCHLIST, StockMeta, resolve_symbol_meta

IST = timezone(timedelta(hours=5, minutes=30))
FRONTEND_DIST = Path(__file__).resolve().parent.parent / "frontend" / "dist"

app = FastAPI(title="TradePulse India API", version="1.0.0")
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)

cache = TTLCache(ttl_seconds=1.0)
oc_cache = TTLCache(ttl_seconds=1.0)
candles_cache = TTLCache(ttl_seconds=10.0)
movers_cache = TTLCache(ttl_seconds=15.0)
runtime_credentials = ConnectorCredentials()
_shared_client: httpx.AsyncClient | None = None
_key_locks: dict[str, asyncio.Lock] = {}


def _get_lock(key: str) -> asyncio.Lock:
    lock = _key_locks.get(key)
    if lock is None:
        lock = asyncio.Lock()
        _key_locks[key] = lock
    return lock


def _get_shared_http() -> httpx.AsyncClient:
    global _shared_client
    if _shared_client is None or _shared_client.is_closed:
        _shared_client = httpx.AsyncClient(timeout=10.0)
    return _shared_client


class CredentialsPayload(BaseModel):
    groww_access_token: str = ""
    zerodha_api_key: str = ""
    zerodha_access_token: str = ""


@app.get("/api/health")
async def health() -> dict[str, Any]:
    return {
        "status": "ok",
        "server_time_ist": datetime.now(IST).strftime("%Y-%m-%d %H:%M:%S IST"),
        "default_symbols": [s.symbol for s in DEFAULT_WATCHLIST],
    }


@app.get("/api/connectors/status")
async def get_connector_config_status() -> dict[str, Any]:
    return {
        "groww_official_configured": bool(runtime_credentials.groww_access_token),
        "zerodha_configured": bool(
            runtime_credentials.zerodha_api_key and runtime_credentials.zerodha_access_token
        ),
    }


@app.post("/api/connectors/credentials")
async def update_credentials(payload: CredentialsPayload) -> dict[str, Any]:
    runtime_credentials.groww_access_token = payload.groww_access_token.strip()
    runtime_credentials.zerodha_api_key = payload.zerodha_api_key.strip()
    runtime_credentials.zerodha_access_token = payload.zerodha_access_token.strip()
    cache.clear()
    oc_cache.clear()
    return {
        "updated": True,
        "groww_official_configured": bool(runtime_credentials.groww_access_token),
        "zerodha_configured": bool(
            runtime_credentials.zerodha_api_key and runtime_credentials.zerodha_access_token
        ),
    }


def _resolve_metas(symbols: str | None) -> list[StockMeta]:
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
        raise HTTPException(status_code=400, detail="At least one NSE symbol is required.")
    return metas


def _format_chart_series(candles: list[dict[str, Any]], timeframe: str) -> list[dict[str, Any]]:
    if not candles:
        return []
    ordered = sorted(candles, key=lambda c: c["ts"])
    # For 5m/30m keep recent crisp history; 1m keeps full day; 1d keeps full 1y.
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
                "open": round(c["open"], 2),
                "high": round(c["high"], 2),
                "low": round(c["low"], 2),
                "close": round(c["close"], 2),
                "volume": c["volume"],
                "pct_from_start": pct_from_start,
            }
        )
    return series


@app.get("/api/charts")
async def get_charts(
    symbols: str = Query(..., description="Comma-separated NSE symbols"),
    timeframe: str = Query(default="5m", description="Chart timeframe: 1m, 5m, 30m, or 1d"),
    refresh: bool = Query(default=False, description="Bypass 15s cache"),
) -> dict[str, Any]:
    tf = timeframe.lower().strip()
    if tf not in TIMEFRAME_CONFIG:
        raise HTTPException(
            status_code=400,
            detail=f"Unsupported timeframe '{timeframe}'. Choose from 1m, 5m, 30m, 1d.",
        )

    metas = _resolve_metas(symbols)
    cache_key = f"charts:{tf}:" + ",".join(m.symbol for m in metas)
    if not refresh:
        cached = cache.get(cache_key)
        if cached is not None:
            return cached

    async with httpx.AsyncClient() as client:
        bundles = await fetch_chart_series_batch(client, metas, timeframe=tf)

    series_by_symbol: dict[str, Any] = {}
    for meta in metas:
        bundle = bundles.get(meta.symbol, {})
        yf_meta = bundle.get("meta", {})
        candles = bundle.get("candles", [])
        formatted = _format_chart_series(candles, tf)
        prev_close = yf_meta.get("chartPreviousClose") or yf_meta.get("previousClose")
        series_by_symbol[meta.symbol] = {
            "symbol": meta.symbol,
            "name": meta.name,
            "is_index": meta.is_index,
            "prev_close": round(float(prev_close), 2) if prev_close is not None else None,
            "bars": formatted,
        }

    payload = {
        "timeframe": tf,
        "generated_at_ist": datetime.now(IST).strftime("%Y-%m-%d %H:%M:%S IST"),
        "series": series_by_symbol,
    }
    cache.set(cache_key, payload)
    return payload


@app.get("/api/option-chain")
async def get_option_chain(
    symbol: str = Query(
        default="SENSEX",
        description="Underlying symbol (e.g. SENSEX, NIFTY, BANKNIFTY, HDFCBANK, SBIN, TATASTEEL)",
    ),
    expiry: str | None = Query(default=None, description="Optional expiry date"),
    strikes_window: int = Query(default=14, ge=4, le=40, description="Strikes around ATM to return"),
    refresh: bool = Query(default=False, description="Bypass 1s option-chain cache"),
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
        try:
            data = await get_option_chain_snapshot(
                symbol=symbol,
                expiry=expiry,
                strikes_window=strikes_window,
            )
        except ValueError as exc:
            raise HTTPException(status_code=404, detail=str(exc)) from exc
        oc_cache.set(cache_key, data)
        return data


@app.get("/api/option-buying-pulse")
async def get_option_buying_pulse(refresh: bool = Query(default=False)) -> dict[str, Any]:
    """Return live Option Buying prediction snapshots for SENSEX and NIFTY."""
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
        sx_task = get_option_chain_snapshot("SENSEX", strikes_window=8)
        nf_task = get_option_chain_snapshot("NIFTY", strikes_window=8)
        results = await asyncio.gather(sx_task, nf_task, return_exceptions=True)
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


@app.get("/api/dashboard")
async def get_dashboard(
    symbols: str | None = Query(
        default=None,
        description="Comma-separated NSE symbols (defaults to Nifty 50, HDFC Bank, SBI, Tata Steel, Tata Motors TMCV & TMPV, Reliance Power)",
    ),
    refresh: bool = Query(default=False, description="Bypass 1s live tick cache"),
) -> dict[str, Any]:
    metas = _resolve_metas(symbols)

    sym_key = ",".join(m.symbol for m in metas)
    cache_key = "dash:" + sym_key
    if not refresh:
        cached = cache.get(cache_key)
        if cached is not None:
            return cached

    async with _get_lock(cache_key):
        if not refresh:
            cached = cache.get(cache_key)
            if cached is not None:
                return cached

        client = _get_shared_http()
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
        response_payload = {
            "generated_at_ist": datetime.now(IST).strftime("%Y-%m-%d %H:%M:%S IST"),
            "summary": build_dashboard_summary(stocks),
            "stocks": stocks,
            "market_movers": market_movers,
            "india_vix": round(float(vix_row["last"]), 2) if vix_row.get("last") is not None else None,
            "sources": [nse_status, tv_status, groww_status, candles_status, zerodha_status],
        }
        cache.set(cache_key, response_payload)
        return response_payload


if FRONTEND_DIST.exists():
    assets_dir = FRONTEND_DIST / "assets"
    if assets_dir.exists():
        app.mount("/assets", StaticFiles(directory=str(assets_dir)), name="assets")

    @app.get("/{full_path:path}")
    async def serve_spa(full_path: str) -> FileResponse:
        if full_path.startswith("api/"):
            raise HTTPException(status_code=404, detail="Not found")
        candidate = FRONTEND_DIST / full_path
        if full_path and candidate.is_file():
            return FileResponse(str(candidate))
        return FileResponse(str(FRONTEND_DIST / "index.html"))
