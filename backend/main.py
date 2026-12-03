"""Optional FastAPI JSON wrapper delegating to the pure-Python service layer."""

from __future__ import annotations

from datetime import datetime, timedelta, timezone
from typing import Any

from fastapi import FastAPI, HTTPException, Query
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel

from service import (
    fetch_charts_data,
    fetch_dashboard_data,
    fetch_option_buying_pulse_data,
    fetch_option_chain_data,
    format_chart_series,
    runtime_credentials,
    update_connector_credentials,
)
from symbols import DEFAULT_WATCHLIST

IST = timezone(timedelta(hours=5, minutes=30))

app = FastAPI(title="TradePulse India API", version="2.0.0")
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)

# Re-export format_chart_series under _format_chart_series for existing test compatibility.
_format_chart_series = format_chart_series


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
    return update_connector_credentials(
        groww_access_token=payload.groww_access_token,
        zerodha_api_key=payload.zerodha_api_key,
        zerodha_access_token=payload.zerodha_access_token,
    )


@app.get("/api/charts")
async def get_charts(
    symbols: str = Query(..., description="Comma-separated NSE symbols"),
    timeframe: str = Query(default="5m", description="Chart timeframe: 1m, 5m, 30m, or 1d"),
    refresh: bool = Query(default=False, description="Bypass 1s cache"),
) -> dict[str, Any]:
    try:
        return await fetch_charts_data(symbols=symbols, timeframe=timeframe, refresh=refresh)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@app.get("/api/option-chain")
async def get_option_chain(
    symbol: str = Query(default="SENSEX"),
    expiry: str | None = Query(default=None),
    strikes_window: int = Query(default=14, ge=4, le=40),
    refresh: bool = Query(default=False),
) -> dict[str, Any]:
    try:
        return await fetch_option_chain_data(
            symbol=symbol,
            expiry=expiry,
            strikes_window=strikes_window,
            refresh=refresh,
        )
    except ValueError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc


@app.get("/api/option-buying-pulse")
async def get_option_buying_pulse(refresh: bool = Query(default=False)) -> dict[str, Any]:
    return await fetch_option_buying_pulse_data(refresh=refresh)


@app.get("/api/dashboard")
async def get_dashboard(
    symbols: str | None = Query(default=None),
    refresh: bool = Query(default=False),
) -> dict[str, Any]:
    try:
        return await fetch_dashboard_data(symbols=symbols, refresh=refresh)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
