"""100% Pure Python FastAPI Backend for TradePulse India."""

from __future__ import annotations

import asyncio
from contextlib import asynccontextmanager
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any

from fastapi import FastAPI, HTTPException, Query
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field

from portfolio import analyze_user_portfolio
from service import (
    fetch_charts_data,
    fetch_dashboard_data,
    fetch_indexes_data,
    fetch_option_buying_pulse_data,
    fetch_option_chain_data,
    fetch_stock_detail_data,
    format_chart_series,
    runtime_credentials,
    update_connector_credentials,
)
from symbols import DEFAULT_WATCHLIST, INDEX_WATCHLIST

IST = timezone(timedelta(hours=5, minutes=30))
FRONTEND_DIST = Path(__file__).resolve().parents[1] / "frontend" / "dist"


async def _warm_initial_caches() -> None:
    """Pre-warm dashboard, indexes, and SENSEX/NIFTY option pulse asynchronously on startup."""
    try:
        await asyncio.gather(
            fetch_dashboard_data(),
            fetch_indexes_data(),
            fetch_option_buying_pulse_data(),
            return_exceptions=True,
        )
    except Exception:
        pass


@asynccontextmanager
async def lifespan(_app: FastAPI):
    warm_task = asyncio.create_task(_warm_initial_caches())
    yield
    if not warm_task.done():
        warm_task.cancel()


app = FastAPI(title="TradePulse India API", version="3.1.0", lifespan=lifespan)
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)

# Re-export format_chart_series under _format_chart_series for test compatibility.
_format_chart_series = format_chart_series


class CredentialsPayload(BaseModel):
    groww_access_token: str = ""
    zerodha_api_key: str = ""
    zerodha_access_token: str = ""


class PortfolioHoldingInput(BaseModel):
    symbol: str
    buy_price: float = Field(..., gt=0)
    invested_amount: float = 0.0
    quantity: float = 0.0
    held_duration: str = "1_6m"
    target_horizon: str = "medium"


class PortfolioAnalyzeRequest(BaseModel):
    holdings: list[PortfolioHoldingInput]
    risk_appetite: str = "balanced"
    primary_goal: str = "hold_or_exit"


@app.get("/api/health")
async def health() -> dict[str, Any]:
    return {
        "status": "ok",
        "engine": "pure-python-fastapi",
        "server_time_ist": datetime.now(IST).strftime("%Y-%m-%d %H:%M:%S IST"),
        "default_symbols": [s.symbol for s in DEFAULT_WATCHLIST],
        "default_indexes": [s.symbol for s in INDEX_WATCHLIST],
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


@app.get("/api/dashboard")
async def get_dashboard(
    symbols: str | None = Query(default=None),
    refresh: bool = Query(default=False),
) -> dict[str, Any]:
    try:
        return await fetch_dashboard_data(symbols=symbols, refresh=refresh)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@app.get("/api/indexes")
async def get_indexes(refresh: bool = Query(default=False)) -> dict[str, Any]:
    return await fetch_indexes_data(refresh=refresh)


@app.get("/api/stock/{symbol}")
async def get_stock_detail(
    symbol: str,
    timeframe: str = Query(default="5m"),
    refresh: bool = Query(default=False),
) -> dict[str, Any]:
    try:
        return await fetch_stock_detail_data(symbol=symbol, timeframe=timeframe, refresh=refresh)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@app.get("/api/charts")
async def get_charts(
    symbols: str = Query(..., description="Comma-separated NSE/BSE symbols"),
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


@app.post("/api/portfolio/analyze")
async def analyze_portfolio_endpoint(payload: PortfolioAnalyzeRequest) -> dict[str, Any]:
    try:
        return await analyze_user_portfolio(
            holdings_input=[h.model_dump() for h in payload.holdings],
            risk_appetite=payload.risk_appetite,
            primary_goal=payload.primary_goal,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


# Serve built React frontend cleanly when compiled bundle exists.
if FRONTEND_DIST.exists() and (FRONTEND_DIST / "assets").exists():
    app.mount("/assets", StaticFiles(directory=str(FRONTEND_DIST / "assets")), name="assets")


@app.get("/{full_path:path}")
async def serve_spa(full_path: str) -> Any:
    if full_path.startswith("api/"):
        raise HTTPException(status_code=404, detail="API endpoint not found")
    index_file = FRONTEND_DIST / "index.html"
    if not index_file.exists():
        return {
            "message": "TradePulse India Pure-Python API is running.",
            "api_docs": "/docs",
        }
    candidate = FRONTEND_DIST / full_path
    if full_path and candidate.is_file():
        return FileResponse(str(candidate))
    return FileResponse(str(index_file))
