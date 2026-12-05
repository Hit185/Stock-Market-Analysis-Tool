"""Live BSE SENSEX & NSE Option Chain connectors and OI-based Buy/Sell/SL price action analyzer."""

from __future__ import annotations

import math
import time
from datetime import datetime, timedelta, timezone
from typing import Any

import httpx

IST = timezone(timedelta(hours=5, minutes=30))

USER_AGENT = (
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) "
    "AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36"
)

NSE_HOME_URL = "https://www.nseindia.com/option-chain"
NSE_ALL_INDICES_URL = "https://www.nseindia.com/api/allIndices"
NSE_CONTRACT_INFO_URL = "https://www.nseindia.com/api/option-chain-contract-info"
NSE_OPTION_CHAIN_V3_URL = "https://www.nseindia.com/api/option-chain-v3"

GROWW_OC_URLS: dict[str, str] = {
    "SENSEX": "https://groww.in/v1/api/option_chain_service/v1/option_chain/derivatives/sp-bse-sensex",
    "NIFTY": "https://groww.in/v1/api/option_chain_service/v1/option_chain/derivatives/nifty",
    "BANKNIFTY": "https://groww.in/v1/api/option_chain_service/v1/option_chain/derivatives/nifty-bank",
    "FINNIFTY": "https://groww.in/v1/api/option_chain_service/v1/option_chain/derivatives/nifty-financial-services",
    "HDFCBANK": "https://groww.in/v1/api/option_chain_service/v1/option_chain/derivatives/hdfc-bank-ltd",
    "SBIN": "https://groww.in/v1/api/option_chain_service/v1/option_chain/derivatives/state-bank-of-india",
    "TATASTEEL": "https://groww.in/v1/api/option_chain_service/v1/option_chain/derivatives/tata-steel-ltd",
    "RELIANCE": "https://groww.in/v1/api/option_chain_service/v1/option_chain/derivatives/reliance-industries-ltd",
}

TV_SCANNER_URL = "https://scanner.tradingview.com/india/scan"

INDEX_SYMBOLS = {"SENSEX", "NIFTY", "BANKNIFTY", "FINNIFTY", "MIDCPNIFTY"}

STRIKE_STEPS: dict[str, float] = {
    "SENSEX": 100.0,
    "BANKNIFTY": 100.0,
    "NIFTY": 50.0,
    "FINNIFTY": 50.0,
    "MIDCPNIFTY": 25.0,
}

OPTION_CHAIN_UNDERLYINGS: list[dict[str, Any]] = [
    {"symbol": "SENSEX", "name": "BSE SENSEX", "exchange": "BSE", "type": "Indices", "step": 100},
    {"symbol": "NIFTY", "name": "NSE NIFTY 50", "exchange": "NSE", "type": "Indices", "step": 50},
    {"symbol": "BANKNIFTY", "name": "NSE BANK NIFTY", "exchange": "NSE", "type": "Indices", "step": 100},
    {"symbol": "HDFCBANK", "name": "HDFC Bank Ltd", "exchange": "NSE", "type": "Equity", "step": 10},
    {"symbol": "SBIN", "name": "State Bank of India", "exchange": "NSE", "type": "Equity", "step": 10},
    {"symbol": "TATASTEEL", "name": "Tata Steel Ltd", "exchange": "NSE", "type": "Equity", "step": 2.5},
    {"symbol": "RELIANCE", "name": "Reliance Industries", "exchange": "NSE", "type": "Equity", "step": 20},
]


class NseSessionManager:
    """Maintains a fast cookie-warmed httpx client with cooldown on throttled NSE endpoints."""

    def __init__(self) -> None:
        self._client: httpx.AsyncClient | None = None
        self._warmed_at: float = 0.0
        self._cooldown_until: float = 0.0

    async def _get_client(self, force_refresh: bool = False) -> httpx.AsyncClient:
        now = time.monotonic()
        if self._client is None or force_refresh or (now - self._warmed_at) > 240:
            if self._client is not None:
                await self._client.aclose()
            self._client = httpx.AsyncClient(
                headers={
                    "User-Agent": USER_AGENT,
                    "Accept": "application/json, text/plain, */*",
                    "Accept-Language": "en-US,en;q=0.9",
                },
                follow_redirects=True,
                timeout=3.5,
            )
            try:
                await self._client.get(NSE_HOME_URL, timeout=3.0)
                self._warmed_at = now
            except Exception:
                self._warmed_at = 0.0
                self._cooldown_until = now + 45.0
        return self._client

    async def get_json(self, url: str, params: dict[str, Any] | None = None) -> dict[str, Any] | None:
        now = time.monotonic()
        if now < self._cooldown_until:
            return None
        client = await self._get_client(force_refresh=False)
        try:
            resp = await client.get(
                url,
                params=params,
                headers={"Referer": NSE_HOME_URL},
                timeout=3.5,
            )
            if resp.status_code == 200:
                data = resp.json()
                if isinstance(data, dict) and data:
                    return data
            if resp.status_code in (401, 403, 429):
                self._cooldown_until = time.monotonic() + 60.0
        except Exception:
            self._cooldown_until = time.monotonic() + 45.0
        return None


nse_session = NseSessionManager()
_shared_http_client: httpx.AsyncClient | None = None
_nse_expiry_cache: dict[str, tuple[float, list[str]]] = {}
_nse_oc_cooldown: dict[str, float] = {}
_nse_indices_cache: tuple[float, float, dict[str, dict[str, Any]], dict[str, Any]] | None = None
_demand_profile_cache: dict[str, tuple[float, dict[str, float]]] = {}
_option_anchor_cache: dict[str, tuple[float, float, dict[str, Any]]] = {}

YAHOO_SPOT_CHART_URL = "https://query1.finance.yahoo.com/v8/finance/chart/{symbol}"
YAHOO_SPOT_MAP = {
    "SENSEX": "^BSESN",
    "NIFTY": "^NSEI",
    "BANKNIFTY": "^NSEBANK",
}


def _get_shared_client() -> httpx.AsyncClient:
    global _shared_http_client
    if _shared_http_client is None or _shared_http_client.is_closed:
        _shared_http_client = httpx.AsyncClient(
            headers={"User-Agent": USER_AGENT, "Accept": "application/json, text/plain, */*"},
            timeout=10.0,
        )
    return _shared_http_client


async def fetch_nse_live_indices() -> tuple[dict[str, dict[str, Any]], dict[str, Any]]:
    """Fetch live index snapshots directly from NSE India /api/allIndices (10s cache / 45s failure cooldown)."""
    global _nse_indices_cache
    now = time.monotonic()
    if _nse_indices_cache is not None and now < _nse_indices_cache[1]:
        return _nse_indices_cache[2], _nse_indices_cache[3]

    t0 = time.perf_counter()
    data = await nse_session.get_json(NSE_ALL_INDICES_URL)
    elapsed_ms = round((time.perf_counter() - t0) * 1000)
    if not data or not data.get("data"):
        degraded_meta = {
            "platform": "NSE India Direct",
            "status": "degraded",
            "mode": "nseindia.com/api/allIndices",
            "latency_ms": elapsed_ms,
            "count": 0,
            "note": "NSE session unavailable; using TradingView/Groww feeds",
        }
        _nse_indices_cache = (now, now + 45.0, {}, degraded_meta)
        return {}, degraded_meta

    by_name: dict[str, dict[str, Any]] = {}
    for row in data["data"]:
        idx_sym = row.get("indexSymbol") or row.get("index")
        if idx_sym:
            by_name[idx_sym] = row

    status_meta = {
        "platform": "NSE India Direct",
        "status": "connected",
        "mode": "Live NSE Indices & Option Chain v3",
        "latency_ms": elapsed_ms,
        "count": len(by_name),
        "note": "Direct NSE spot indices, India VIX & option chain OI",
    }
    _nse_indices_cache = (now, now + 10.0, by_name, status_meta)
    return by_name, status_meta


def _norm_cdf(x: float) -> float:
    return 0.5 * (1.0 + math.erf(x / math.sqrt(2.0)))


def _bs_price(spot: float, strike: float, t_years: float, r: float, sigma: float, is_call: bool) -> float:
    if t_years <= 0 or sigma <= 0 or spot <= 0 or strike <= 0:
        return max(0.0, spot - strike) if is_call else max(0.0, strike - spot)
    sqrt_t = math.sqrt(t_years)
    d1 = (math.log(spot / strike) + (r + 0.5 * sigma * sigma) * t_years) / (sigma * sqrt_t)
    d2 = d1 - sigma * sqrt_t
    if is_call:
        return spot * _norm_cdf(d1) - strike * math.exp(-r * t_years) * _norm_cdf(d2)
    return strike * math.exp(-r * t_years) * _norm_cdf(-d2) - spot * _norm_cdf(-d1)


def _estimate_iv(
    ltp: float,
    spot: float,
    strike: float,
    expiry_str: str,
    is_call: bool,
) -> float | None:
    """Estimate implied volatility (%) via bisection when feed omits IV (e.g. Groww SENSEX)."""
    if ltp <= 0.1 or spot <= 0 or strike <= 0:
        return None
    intrinsic = max(0.0, spot - strike) if is_call else max(0.0, strike - spot)
    if ltp <= intrinsic + 0.05:
        return None
    try:
        exp_dt = datetime.strptime(expiry_str, "%Y-%m-%d").replace(hour=15, minute=30, tzinfo=IST)
    except ValueError:
        return None
    now_ist = datetime.now(IST)
    seconds_left = max(1800.0, (exp_dt - now_ist).total_seconds())
    t_years = seconds_left / (365.0 * 24.0 * 3600.0)
    r = 0.065

    low, high = 0.03, 2.50
    for _ in range(28):
        mid = 0.5 * (low + high)
        price = _bs_price(spot, strike, t_years, r, mid, is_call)
        if price > ltp:
            high = mid
        else:
            low = mid
    iv_pct = round(0.5 * (low + high) * 100.0, 2)
    return iv_pct if 2.0 <= iv_pct <= 200.0 else None


def _normalize_expiry_label(raw: str) -> str:
    """Convert YYYY-MM-DD or DD-MMM-YYYY into clean display format."""
    for fmt in ("%Y-%m-%d", "%d-%b-%Y"):
        try:
            return datetime.strptime(raw, fmt).strftime("%d-%b-%Y")
        except ValueError:
            continue
    return raw


def _parse_groww_leg(leg: dict[str, Any] | None, spot: float, expiry: str, is_call: bool) -> dict[str, Any] | None:
    if not leg:
        return None
    strike = round(float(leg.get("strikePrice", 0)) / 100.0, 2)
    oi = int(leg.get("openInterest") or 0)
    prev_oi = int(leg.get("prevOpenInterest") or 0)
    chg_oi = oi - prev_oi
    ltp = round(float(leg.get("ltp") or 0.0), 2)
    day_chg = round(float(leg.get("dayChange") or 0.0), 2)
    day_chg_pct = round(float(leg.get("dayChangePerc") or 0.0), 2)
    iv = _estimate_iv(ltp, spot, strike, expiry, is_call)
    return {
        "strike": strike,
        "ltp": ltp,
        "open": round(float(leg.get("open") or ltp), 2),
        "high": round(float(leg.get("high") or ltp), 2),
        "low": round(float(leg.get("low") or ltp), 2),
        "prev_close": round(float(leg.get("close") or ltp), 2),
        "change": day_chg,
        "change_pct": day_chg_pct,
        "oi": oi,
        "chg_oi": chg_oi,
        "volume": int(leg.get("volume") or 0),
        "iv": iv,
        "buy_qty": int(leg.get("totalBuyQty") or 0),
        "sell_qty": int(leg.get("totalSellQty") or 0),
    }


def _parse_nse_leg(leg: dict[str, Any] | None) -> dict[str, Any] | None:
    if not leg:
        return None
    strike = round(float(leg.get("strikePrice") or 0.0), 2)
    iv_raw = leg.get("impliedVolatility")
    iv = round(float(iv_raw), 2) if iv_raw and float(iv_raw) > 0 else None
    ltp = round(float(leg.get("lastPrice") or 0.0), 2)
    day_chg = round(float(leg.get("change") or 0.0), 2)
    prev_close = round(max(0.05, ltp - day_chg), 2)
    return {
        "strike": strike,
        "ltp": ltp,
        "open": prev_close,
        "high": max(ltp, prev_close),
        "low": min(ltp, prev_close),
        "prev_close": prev_close,
        "change": day_chg,
        "change_pct": round(float(leg.get("pChange") or 0.0), 2),
        "oi": int(leg.get("openInterest") or 0),
        "chg_oi": int(leg.get("changeinOpenInterest") or 0),
        "volume": int(leg.get("totalTradedVolume") or 0),
        "iv": iv,
        "buy_qty": int(leg.get("totalBuyQuantity") or 0),
        "sell_qty": int(leg.get("totalSellQuantity") or 0),
    }


async def _fetch_underlying_demand_profile(
    symbol: str,
    spot: float,
    day_low: float,
    day_high: float,
) -> dict[str, float]:
    """Identify intraday price shelves where big buyers/sellers concentrated (cached 20s)."""
    now = time.monotonic()
    cached = _demand_profile_cache.get(symbol)
    if cached and (now - cached[0]) < 20.0:
        return cached[1]

    yf_sym = YAHOO_SPOT_MAP.get(symbol, f"{symbol}.NS")
    fallback = {
        "vwap_spot": round((spot + day_low + day_high) / 3.0, 2) if day_low > 0 else spot,
        "buyer_demand_spot": round(day_low + (spot - day_low) * 0.35, 2) if day_low > 0 and spot > day_low else spot,
        "seller_supply_spot": round(day_high - (day_high - spot) * 0.35, 2) if day_high > spot else spot,
    }
    try:
        client = _get_shared_client()
        resp = await client.get(
            YAHOO_SPOT_CHART_URL.format(symbol=yf_sym),
            params={"interval": "5m", "range": "1d"},
            timeout=6.0,
        )
        if resp.status_code != 200:
            _demand_profile_cache[symbol] = (now, fallback)
            return fallback
        result = resp.json().get("chart", {}).get("result", [])
        if not result:
            _demand_profile_cache[symbol] = (now, fallback)
            return fallback
        quote = (result[0].get("indicators", {}).get("quote") or [{}])[0]
        opens = quote.get("open") or []
        highs = quote.get("high") or []
        lows = quote.get("low") or []
        closes = quote.get("close") or []
        volumes = quote.get("volume") or []

        total_weight = 0.0
        weighted_tp = 0.0
        bull_weight = 0.0
        bull_level_sum = 0.0
        bear_weight = 0.0
        bear_level_sum = 0.0

        for idx in range(len(closes)):
            o = opens[idx] if idx < len(opens) else None
            h = highs[idx] if idx < len(highs) else None
            l = lows[idx] if idx < len(lows) else None
            c = closes[idx] if idx < len(closes) else None
            v = volumes[idx] if idx < len(volumes) else 0
            if None in (o, h, l, c):
                continue
            tp = (float(h) + float(l) + float(c)) / 3.0
            rng = max(0.01, float(h) - float(l))
            w = float(v) if (v and v > 0) else rng
            total_weight += w
            weighted_tp += tp * w
            # Bullish candle bodies/wicks below current spot mark buyer accumulation.
            if float(c) >= float(o) or tp <= spot:
                bull_weight += w
                bull_level_sum += float(l) * w
            # Bearish candle rejections/wicks above or near spot mark seller/put-buyer entry.
            if float(c) < float(o) or tp >= spot:
                bear_weight += w
                bear_level_sum += float(h) * w

        if total_weight <= 0:
            _demand_profile_cache[symbol] = (now, fallback)
            return fallback

        vwap_spot = round(weighted_tp / total_weight, 2)
        buyer_demand_spot = round(bull_level_sum / bull_weight, 2) if bull_weight > 0 else fallback["buyer_demand_spot"]
        seller_supply_spot = round(bear_level_sum / bear_weight, 2) if bear_weight > 0 else fallback["seller_supply_spot"]
        profile = {
            "vwap_spot": vwap_spot,
            "buyer_demand_spot": buyer_demand_spot,
            "seller_supply_spot": seller_supply_spot,
        }
        _demand_profile_cache[symbol] = (now, profile)
        return profile
    except Exception:
        _demand_profile_cache[symbol] = (now, fallback)
        return fallback


async def _fetch_tv_spot(ticker: str) -> dict[str, Any]:
    try:
        client = _get_shared_client()
        resp = await client.post(
            TV_SCANNER_URL,
            json={
                "symbols": {"tickers": [ticker, "NSE:INDIAVIX"]},
                "columns": ["name", "close", "open", "high", "low", "change", "change_abs"],
            },
            timeout=8.0,
        )
        if resp.status_code != 200:
            return {}
        out: dict[str, Any] = {}
        for row in resp.json().get("data", []):
            vals = row.get("d", [])
            if len(vals) >= 7:
                out[row["s"]] = {
                    "ltp": vals[1],
                    "open": vals[2],
                    "high": vals[3],
                    "low": vals[4],
                    "change_pct": vals[5],
                    "change": vals[6],
                }
        return out
    except Exception:
        return {}


async def _fetch_groww_chain(symbol: str, expiry: str | None) -> dict[str, Any] | None:
    url = GROWW_OC_URLS.get(symbol)
    if not url:
        return None
    params = {"expiry": expiry} if expiry else None
    client = _get_shared_client()
    resp = await client.get(url, params=params, timeout=8.0)
    if resp.status_code != 200:
        return None
    data = resp.json()

    oc = data.get("optionChain", {})
    raw_rows = oc.get("optionChains") or []
    if not raw_rows:
        return None
    expiry_dto = oc.get("expiryDetailsDto") or {}
    expiries = expiry_dto.get("expiryDates") or []
    active_expiry = expiry or expiry_dto.get("currentExpiry") or (expiries[0] if expiries else "")

    tv_ticker = "BSE:SENSEX" if symbol == "SENSEX" else f"NSE:{symbol}"
    live_price = data.get("livePrice") or {}
    tv_extra = await _fetch_tv_spot(tv_ticker)
    tv_spot = tv_extra.get(tv_ticker, {})
    vix_data = tv_extra.get("NSE:INDIAVIX", {})

    spot = float(live_price.get("value") or tv_spot.get("ltp") or 0.0)
    prev_close = float(live_price.get("close") or (spot - float(tv_spot.get("change") or 0.0)) or spot)
    day_change = round(float(live_price.get("dayChange") or (spot - prev_close)), 2)
    day_change_pct = round(
        float(live_price.get("dayChangePerc") or ((day_change / prev_close) * 100.0 if prev_close else 0.0)),
        2,
    )

    rows: list[dict[str, Any]] = []
    for item in raw_rows:
        ce = _parse_groww_leg(item.get("callOption"), spot, active_expiry, is_call=True)
        pe = _parse_groww_leg(item.get("putOption"), spot, active_expiry, is_call=False)
        strike = (ce or pe or {}).get("strike")
        if strike is None:
            continue
        rows.append({"strike": strike, "ce": ce, "pe": pe})

    rows.sort(key=lambda r: r["strike"])
    is_bse = symbol == "SENSEX"
    lot_map = {"SENSEX": 20, "NIFTY": 65, "BANKNIFTY": 30, "FINNIFTY": 25, "HDFCBANK": 550, "SBIN": 750, "TATASTEEL": 5500, "RELIANCE": 500}
    return {
        "symbol": symbol,
        "name": "BSE SENSEX" if is_bse else f"NSE {symbol}",
        "exchange": "BSE" if is_bse else "NSE",
        "source": "Groww BSE Derivatives Feed + TradingView" if is_bse else "Groww NSE Derivatives Feed + TradingView",
        "spot": round(spot, 2),
        "prev_close": round(prev_close, 2),
        "open": round(float(live_price.get("open") or tv_spot.get("open") or spot), 2),
        "high": round(float(live_price.get("high") or tv_spot.get("high") or spot), 2),
        "low": round(float(live_price.get("low") or tv_spot.get("low") or spot), 2),
        "day_change": day_change,
        "day_change_pct": day_change_pct,
        "india_vix": round(float(vix_data.get("ltp")), 2) if vix_data.get("ltp") else None,
        "lot_size": int(expiry_dto.get("expiryLotSize") or lot_map.get(symbol, 1)),
        "expiries": expiries,
        "active_expiry": active_expiry,
        "active_expiry_label": _normalize_expiry_label(active_expiry),
        "rows": rows,
    }


async def _fetch_nse_chain(symbol: str, expiry: str | None) -> dict[str, Any] | None:
    clean = symbol.upper().strip()
    now = time.monotonic()
    if now < _nse_oc_cooldown.get(clean, 0.0):
        return await _fetch_groww_chain(clean, expiry)

    is_idx = clean in INDEX_SYMBOLS
    oc_type = "Indices" if is_idx else "Equity"

    cached_exp = _nse_expiry_cache.get(clean)
    if cached_exp and (now - cached_exp[0]) < 300.0:
        expiries = cached_exp[1]
    else:
        contract_info = await nse_session.get_json(NSE_CONTRACT_INFO_URL, params={"symbol": clean})
        expiries = (contract_info or {}).get("expiryDates") or []
        if expiries:
            _nse_expiry_cache[clean] = (now, expiries)
    active_expiry = expiry if (expiry and expiry in expiries) else (expiries[0] if expiries else "")

    raw_oc = None
    if active_expiry:
        raw_oc = await nse_session.get_json(
            NSE_OPTION_CHAIN_V3_URL,
            params={"type": oc_type, "symbol": clean, "expiry": active_expiry},
        )

    records = (raw_oc or {}).get("records") or {}
    raw_rows = records.get("data") or []
    if not raw_rows:
        _nse_oc_cooldown[clean] = time.monotonic() + 60.0
        return await _fetch_groww_chain(clean, expiry)

    spot = float(records.get("underlyingValue") or 0.0)
    indices_map, _ = await fetch_nse_live_indices()
    vix_row = indices_map.get("INDIA VIX", {})
    idx_key = "NIFTY 50" if clean == "NIFTY" else ("NIFTY BANK" if clean == "BANKNIFTY" else "")
    idx_row = indices_map.get(idx_key, {}) if idx_key else {}

    tv_ticker = f"NSE:{'BANKNIFTY' if clean == 'BANKNIFTY' else clean}"
    tv_extra = await _fetch_tv_spot(tv_ticker)
    tv_spot = tv_extra.get(tv_ticker, {})

    if spot <= 0:
        spot = float(idx_row.get("last") or tv_spot.get("ltp") or 0.0)
    prev_close = float(
        idx_row.get("previousClose")
        or (spot - float(tv_spot.get("change") or 0.0))
        or spot
    )
    day_change = round(float(idx_row.get("variation") or (spot - prev_close)), 2)
    day_change_pct = round(
        float(idx_row.get("percentChange") or ((day_change / prev_close) * 100.0 if prev_close else 0.0)),
        2,
    )

    rows: list[dict[str, Any]] = []
    for item in raw_rows:
        ce = _parse_nse_leg(item.get("CE"))
        pe = _parse_nse_leg(item.get("PE"))
        strike = (ce or pe or {}).get("strike")
        if strike is None:
            continue
        rows.append({"strike": strike, "ce": ce, "pe": pe})

    rows.sort(key=lambda r: r["strike"])
    lot_map = {"NIFTY": 65, "BANKNIFTY": 30, "HDFCBANK": 550, "SBIN": 750, "TATASTEEL": 5500, "RELIANCE": 500}
    return {
        "symbol": clean,
        "name": f"NSE {clean}",
        "exchange": "NSE",
        "source": "NSE India Direct (option-chain-v3)",
        "spot": round(spot, 2),
        "prev_close": round(prev_close, 2),
        "open": round(float(idx_row.get("open") or tv_spot.get("open") or spot), 2),
        "high": round(float(idx_row.get("high") or tv_spot.get("high") or spot), 2),
        "low": round(float(idx_row.get("low") or tv_spot.get("low") or spot), 2),
        "day_change": day_change,
        "day_change_pct": day_change_pct,
        "india_vix": round(float(vix_row.get("last")), 2) if vix_row.get("last") else None,
        "lot_size": lot_map.get(clean, 1),
        "expiries": expiries[:10],
        "active_expiry": active_expiry,
        "active_expiry_label": active_expiry,
        "rows": rows,
    }


def _compute_max_pain(rows: list[dict[str, Any]]) -> float | None:
    if not rows:
        return None
    best_strike = rows[0]["strike"]
    min_payout = float("inf")
    for candidate in rows:
        k = candidate["strike"]
        payout = 0.0
        for row in rows:
            s = row["strike"]
            ce_oi = (row.get("ce") or {}).get("oi", 0)
            pe_oi = (row.get("pe") or {}).get("oi", 0)
            if k > s:
                payout += (k - s) * ce_oi
            elif k < s:
                payout += (s - k) * pe_oi
        if payout < min_payout:
            min_payout = payout
            best_strike = k
    return best_strike


def _round_level(val: float, step: float) -> float:
    if step >= 50:
        return round(val / 5.0) * 5.0
    if step >= 10:
        return round(val * 2.0) / 2.0
    return round(val, 2)


def _round_opt_price(val: float) -> float:
    if val >= 40.0:
        return float(round(val))
    return round(val * 2.0) / 2.0


def _build_contract_pick(
    symbol: str,
    expiry: str,
    row: dict[str, Any],
    opt_type: str,
    tier: str,
    spot: float,
    lot_size: int,
    step: float,
    delta_proxy: float,
    spot_trigger: str,
    demand_spot: float,
    demand_source_label: str,
) -> dict[str, Any] | None:
    leg = row.get("ce" if opt_type == "CE" else "pe")
    if not leg:
        return None
    ltp = float(leg.get("ltp") or 0.0)
    if ltp <= 0.5:
        return None
    strike = row["strike"]

    # Reuse 25s structural demand anchor unless spot moved > 0.75 * step so levels don't jitter every 1s.
    anchor_key = f"{symbol}:{expiry}:{strike}:{opt_type}:{tier}"
    now = time.monotonic()
    cached_anchor = _option_anchor_cache.get(anchor_key)
    if (
        cached_anchor
        and (now - cached_anchor[0]) < 25.0
        and abs(spot - cached_anchor[1]) < step * 0.75
    ):
        anchor = cached_anchor[2]
    else:
        is_call = opt_type == "CE"
        # Spot distance between current spot and structural Big-Buyer demand level.
        pullback_pts = max(0.0, spot - demand_spot) if is_call else max(0.0, demand_spot - spot)
        bs_pullback_price = max(1.0, ltp - delta_proxy * pullback_pts)

        opt_low = float(leg.get("low") or 0.0)
        opt_open = float(leg.get("open") or 0.0)
        opt_prev = float(leg.get("prev_close") or 0.0)
        has_ohlc = opt_low > 0 and opt_low < ltp

        if has_ohlc:
            ref_top = min(ltp, max(opt_open, opt_prev, opt_low))
            intraday_shelf = opt_low + 0.35 * max(0.0, ref_top - opt_low)
            raw_ideal = 0.55 * bs_pullback_price + 0.45 * intraday_shelf
        else:
            # For feeds without option day-low, anchor to pullback away from spike top.
            min_pullback = min(ltp * 0.91, ltp - max(2.0, step * delta_proxy * 0.35))
            raw_ideal = min(bs_pullback_price, min_pullback) if pullback_pts < step * 0.25 else bs_pullback_price

        ideal_buy_price = _round_opt_price(max(1.0, min(ltp * 0.97, max(ltp * 0.72, raw_ideal))))
        band = max(1.5, round(ideal_buy_price * 0.03, 1))
        entry_low = round(max(0.5, ideal_buy_price - band), 2)
        entry_high = round(ideal_buy_price + band, 2)

        # Structural SL anchored to the Big-Buyer Demand Price (18%-25% disciplined risk).
        raw_sl_pts = max(ideal_buy_price * 0.18, min(ideal_buy_price * 0.25, step * delta_proxy * 0.85))
        stop_loss = _round_opt_price(max(0.25, ideal_buy_price - raw_sl_pts))
        risk_pts = max(1.0, ideal_buy_price - stop_loss)
        risk_pct = round((risk_pts / ideal_buy_price) * 100.0, 1)

        target_1 = _round_opt_price(ideal_buy_price + risk_pts * 1.5)
        target_2 = _round_opt_price(ideal_buy_price + risk_pts * 2.5)
        target_3 = _round_opt_price(ideal_buy_price + risk_pts * 3.8)

        demand_reason = (
            f"Big buyers anchored near {demand_source_label} ({demand_spot:,.0f}); "
            + (
                f"intraday option low ₹{opt_low:.1f} vs current ₹{ltp:.1f}."
                if has_ohlc
                else f"structural pullback entry below current ₹{ltp:.1f}."
            )
        )

        anchor = {
            "ideal_buy_price": ideal_buy_price,
            "entry_low": entry_low,
            "entry_high": entry_high,
            "stop_loss": stop_loss,
            "risk_pts": risk_pts,
            "risk_pct": risk_pct,
            "target_1": target_1,
            "target_2": target_2,
            "target_3": target_3,
            "demand_spot": round(demand_spot, 2),
            "demand_reason": demand_reason,
        }
        _option_anchor_cache[anchor_key] = (now, spot, anchor)

    ideal_buy = anchor["ideal_buy_price"]
    entry_low = anchor["entry_low"]
    entry_high = anchor["entry_high"]
    stop_loss = anchor["stop_loss"]
    risk_pts = anchor["risk_pts"]

    distance_pts = round(ltp - ideal_buy, 2)
    distance_pct = round(((ltp - ideal_buy) / ideal_buy) * 100.0, 1) if ideal_buy > 0 else 0.0
    if ltp <= stop_loss:
        entry_status = "BELOW SL"
    elif ltp <= entry_high:
        entry_status = "IN BUY ZONE"
    else:
        entry_status = "WAIT FOR DIP"

    buy_qty = int(leg.get("buy_qty") or 0)
    sell_qty = int(leg.get("sell_qty") or 0)
    depth_tot = buy_qty + sell_qty
    buy_pressure = round((buy_qty / depth_tot) * 100.0, 1) if depth_tot > 0 else None

    return {
        "contract": f"{strike:,.0f} {opt_type}" if float(strike).is_integer() else f"{strike:.2f} {opt_type}",
        "strike": strike,
        "option_type": opt_type,
        "tier": tier,
        "ltp": round(ltp, 2),
        "day_change_pct": round(float(leg.get("change_pct") or 0.0), 2),
        "ideal_buy_price": ideal_buy,
        "entry_low": entry_low,
        "entry_high": entry_high,
        "entry_status": entry_status,
        "distance_from_buy_pts": distance_pts,
        "distance_from_buy_pct": distance_pct,
        "stop_loss": stop_loss,
        "risk_pct": anchor["risk_pct"],
        "target_1": anchor["target_1"],
        "target_2": anchor["target_2"],
        "target_3": anchor["target_3"],
        "demand_spot": anchor["demand_spot"],
        "demand_reason": anchor["demand_reason"],
        "lot_cost": round(ideal_buy * lot_size),
        "max_risk_per_lot": round(risk_pts * lot_size),
        "target_profit_per_lot": round((anchor["target_1"] - ideal_buy) * lot_size),
        "oi": int(leg.get("oi") or 0),
        "chg_oi": int(leg.get("chg_oi") or 0),
        "volume": int(leg.get("volume") or 0),
        "iv": leg.get("iv"),
        "buy_pressure_pct": buy_pressure,
        "spot_trigger": spot_trigger,
    }


def _build_option_buying_prediction(
    chain: dict[str, Any],
    near_rows: list[dict[str, Any]],
    atm_strike: float,
    step: float,
    pcr_oi: float,
    total_ce_chg: int,
    total_pe_chg: int,
    s_near: float,
    r_near: float,
    score: int,
    demand_profile: dict[str, float] | None = None,
) -> dict[str, Any]:
    """Generate live Option Buying recommendation (exact CE/PE contracts, premium entry, SL, T1/T2)."""
    spot = chain["spot"]
    lot_size = int(chain.get("lot_size") or 1)
    active_expiry = str(chain.get("active_expiry") or "")
    today_ymd = datetime.now(IST).strftime("%Y-%m-%d")
    today_dmy = datetime.now(IST).strftime("%d-%b-%Y")
    is_expiry_today = active_expiry in (today_ymd, today_dmy)

    row_by_strike = {r["strike"]: r for r in near_rows}
    atm_row = row_by_strike.get(atm_strike) or min(near_rows, key=lambda r: abs(r["strike"] - atm_strike))

    atm_window = [r for r in near_rows if abs(r["strike"] - atm_strike) <= step * 2]
    near_ce_chg = sum((r.get("ce") or {}).get("chg_oi", 0) for r in atm_window)
    near_pe_chg = sum((r.get("pe") or {}).get("chg_oi", 0) for r in atm_window)

    atm_ce = atm_row.get("ce") or {}
    atm_pe = atm_row.get("pe") or {}
    ce_flow_pct = float(atm_ce.get("change_pct") or 0.0)
    pe_flow_pct = float(atm_pe.get("change_pct") or 0.0)

    ce_buy_qty = int(atm_ce.get("buy_qty") or 0)
    ce_sell_qty = int(atm_ce.get("sell_qty") or 0)
    pe_buy_qty = int(atm_pe.get("buy_qty") or 0)
    pe_sell_qty = int(atm_pe.get("sell_qty") or 0)

    buyer_score = score
    cues: list[str] = []

    if near_ce_chg < 0 and chain["day_change_pct"] >= 0:
        buyer_score += 12
        cues.append(f"Call unwinding near ATM ({near_ce_chg:+,} OI) fuels CE short-covering spike.")
    elif near_pe_chg < 0 and chain["day_change_pct"] <= 0:
        buyer_score -= 12
        cues.append(f"Put unwinding near ATM ({near_pe_chg:+,} OI) accelerates PE breakdown momentum.")

    if ce_flow_pct > 5.0 and pe_flow_pct < -5.0:
        buyer_score += 8
        cues.append(f"ATM Call premium surging ({ce_flow_pct:+.1f}%) while Put decays ({pe_flow_pct:+.1f}%).")
    elif pe_flow_pct > 5.0 and ce_flow_pct < -5.0:
        buyer_score -= 8
        cues.append(f"ATM Put premium expanding ({pe_flow_pct:+.1f}%) while Call fades ({ce_flow_pct:+.1f}%).")

    if ce_buy_qty > ce_sell_qty * 1.4 and pe_sell_qty >= pe_buy_qty:
        buyer_score += 5
        cues.append("Stronger live bid demand on ATM Call orderbook.")
    elif pe_buy_qty > pe_sell_qty * 1.4 and ce_sell_qty >= ce_buy_qty:
        buyer_score -= 5
        cues.append("Stronger live bid demand on ATM Put orderbook.")

    buyer_score = max(5, min(95, buyer_score))

    if buyer_score >= 58:
        rec_type = "CE"
        verdict = "BUY CE (Call Momentum)"
        momentum_label = "Bullish Option Buying Impulse"
    elif buyer_score <= 42:
        rec_type = "PE"
        verdict = "BUY PE (Put Momentum)"
        momentum_label = "Bearish Option Buying Impulse"
    else:
        rec_type = "WAIT"
        verdict = "SCALP / WAIT (Theta Decay Risk)"
        momentum_label = "Choppy Range · Avoid Blind Buying"

    if is_expiry_today and abs(buyer_score - 50) < 12:
        theta_risk = "High (0DTE Expiry Decay)"
    elif is_expiry_today:
        theta_risk = "Elevated (0DTE Gamma/Theta)"
    elif abs(buyer_score - 50) >= 15:
        theta_risk = "Low (Directional Momentum)"
    else:
        theta_risk = "Moderate (Range Theta)"

    if near_ce_chg < 0 and near_pe_chg > 0:
        short_covering = "Call Short Covering Active"
    elif near_pe_chg < 0 and near_ce_chg > 0:
        short_covering = "Put Unwinding / Bearish Pressure"
    elif total_ce_chg > total_pe_chg * 1.3:
        short_covering = "Heavy Call Writing Overhead"
    elif total_pe_chg > total_ce_chg * 1.3:
        short_covering = "Strong Put Writing Floor"
    else:
        short_covering = "Balanced Two-Way OI Writing"

    profile = demand_profile or {}
    buyer_shelf = float(profile.get("buyer_demand_spot") or s_near)
    seller_shelf = float(profile.get("seller_supply_spot") or r_near)
    vwap_spot = float(profile.get("vwap_spot") or spot)

    # Structural demand levels where institutional buyers sit (not chasing current tick).
    ce_demand_spot = round(min(spot, max(s_near, min(vwap_spot, buyer_shelf))), 2)
    pe_demand_spot = round(max(spot, min(r_near, max(vwap_spot, seller_shelf))), 2)

    ce_specs = [
        (atm_strike, "Primary ATM", 0.50, f"Pullback to {ce_demand_spot:,.0f} Demand Shelf"),
        (atm_strike - step, "Safer 1-ITM", 0.62, f"Support hold near {s_near:,.0f} Put Wall"),
        (atm_strike + step, "High-Gamma 1-OTM", 0.36, f"Breakout above {r_near:,.0f}"),
    ]
    pe_specs = [
        (atm_strike, "Primary ATM", 0.50, f"Bounce into {pe_demand_spot:,.0f} Supply Shelf"),
        (atm_strike + step, "Safer 1-ITM", 0.62, f"Rejection at {r_near:,.0f} Call Wall"),
        (atm_strike - step, "High-Gamma 1-OTM", 0.36, f"Breakdown below {s_near:,.0f}"),
    ]

    ce_picks = []
    for k, tier, dlt, trig in ce_specs:
        r = row_by_strike.get(k)
        if r:
            p = _build_contract_pick(
                symbol=chain["symbol"],
                expiry=active_expiry,
                row=r,
                opt_type="CE",
                tier=tier,
                spot=spot,
                lot_size=lot_size,
                step=step,
                delta_proxy=dlt,
                spot_trigger=trig,
                demand_spot=ce_demand_spot,
                demand_source_label="Put Support & Intraday Volume Shelf",
            )
            if p:
                ce_picks.append(p)

    pe_picks = []
    for k, tier, dlt, trig in pe_specs:
        r = row_by_strike.get(k)
        if r:
            p = _build_contract_pick(
                symbol=chain["symbol"],
                expiry=active_expiry,
                row=r,
                opt_type="PE",
                tier=tier,
                spot=spot,
                lot_size=lot_size,
                step=step,
                delta_proxy=dlt,
                spot_trigger=trig,
                demand_spot=pe_demand_spot,
                demand_source_label="Call Wall & Intraday Supply Shelf",
            )
            if p:
                pe_picks.append(p)

    if not cues:
        cues.append(
            f"PCR at {pcr_oi:.2f}; ATM straddle pricing {atm_ce.get('ltp', 0) + atm_pe.get('ltp', 0):.1f} pts."
        )

    primary_picks = ce_picks if rec_type == "CE" else (pe_picks if rec_type == "PE" else (ce_picks[:1] + pe_picks[:1]))

    return {
        "verdict": verdict,
        "recommended_type": rec_type,
        "momentum_label": momentum_label,
        "momentum_score": buyer_score if rec_type == "CE" else (100 - buyer_score if rec_type == "PE" else 50),
        "theta_risk": theta_risk,
        "is_expiry_today": is_expiry_today,
        "short_covering_signal": short_covering,
        "lot_size": lot_size,
        "cues": cues,
        "primary_picks": primary_picks,
        "best_ce": ce_picks[0] if ce_picks else None,
        "best_pe": pe_picks[0] if pe_picks else None,
        "ce_picks": ce_picks,
        "pe_picks": pe_picks,
    }


def analyze_option_chain_signals(
    chain: dict[str, Any],
    demand_profile: dict[str, float] | None = None,
) -> dict[str, Any]:
    """Derive OI walls, Max Pain, PCR, and Buy/Sell/Stop-Loss price action plans from option chain."""
    rows = chain["rows"]
    spot = chain["spot"]
    symbol = chain["symbol"]
    if not rows or spot <= 0:
        return {"error": "Insufficient option chain strikes to compute price action levels."}

    # Infer strike step cleanly from adjacent strikes around ATM.
    sorted_strikes = [r["strike"] for r in rows]
    atm_row = min(rows, key=lambda r: abs(r["strike"] - spot))
    atm_strike = atm_row["strike"]
    diffs = [
        round(sorted_strikes[i + 1] - sorted_strikes[i], 2)
        for i in range(len(sorted_strikes) - 1)
        if sorted_strikes[i + 1] > sorted_strikes[i]
    ]
    step = min(diffs) if diffs else STRIKE_STEPS.get(symbol, 50.0)

    total_ce_oi = sum((r.get("ce") or {}).get("oi", 0) for r in rows)
    total_pe_oi = sum((r.get("pe") or {}).get("oi", 0) for r in rows)
    total_ce_chg = sum((r.get("ce") or {}).get("chg_oi", 0) for r in rows)
    total_pe_chg = sum((r.get("pe") or {}).get("chg_oi", 0) for r in rows)

    pcr_oi = round(total_pe_oi / total_ce_oi, 2) if total_ce_oi > 0 else 1.0
    pcr_chg = (
        round(total_pe_chg / total_ce_chg, 2)
        if total_ce_chg > 0
        else (2.5 if total_pe_chg > 0 and total_ce_chg <= 0 else 1.0)
    )

    # Focus active OI walls within reasonable range (±15 strikes from spot).
    near_rows = [r for r in rows if abs(r["strike"] - spot) <= step * 15] or rows
    tight_rows = [r for r in rows if abs(r["strike"] - spot) <= step * 5] or near_rows

    ce_candidates = [r for r in near_rows if r["strike"] >= atm_strike - step and (r.get("ce") or {}).get("oi", 0) > 0]
    pe_candidates = [r for r in near_rows if r["strike"] <= atm_strike + step and (r.get("pe") or {}).get("oi", 0) > 0]

    ce_sorted = sorted(ce_candidates or near_rows, key=lambda r: (r.get("ce") or {}).get("oi", 0), reverse=True)
    pe_sorted = sorted(pe_candidates or near_rows, key=lambda r: (r.get("pe") or {}).get("oi", 0), reverse=True)

    r1_row = ce_sorted[0]
    r2_row = next((r for r in ce_sorted[1:] if r["strike"] != r1_row["strike"]), r1_row)
    s1_row = pe_sorted[0]
    s2_row = next((r for r in pe_sorted[1:] if r["strike"] != s1_row["strike"]), s1_row)

    # Immediate intraday OI+ChgOI pivot within ±5 strikes for tight SL/Entry precision.
    ce_tight = [r for r in tight_rows if r["strike"] >= atm_strike and (r.get("ce") or {}).get("oi", 0) > 0]
    pe_tight = [r for r in tight_rows if r["strike"] <= atm_strike and (r.get("pe") or {}).get("oi", 0) > 0]
    r_near_row = max(
        ce_tight or [r1_row],
        key=lambda r: (r.get("ce") or {}).get("oi", 0) + max(0, (r.get("ce") or {}).get("chg_oi", 0)) * 1.5,
    )
    s_near_row = max(
        pe_tight or [s1_row],
        key=lambda r: (r.get("pe") or {}).get("oi", 0) + max(0, (r.get("pe") or {}).get("chg_oi", 0)) * 1.5,
    )

    s1 = s1_row["strike"]
    s2 = min(s1 - step, s2_row["strike"]) if s2_row["strike"] >= s1 else s2_row["strike"]
    r1 = r1_row["strike"]
    r2 = max(r1 + step, r2_row["strike"]) if r2_row["strike"] <= r1 else r2_row["strike"]
    s_near = s_near_row["strike"]
    r_near = r_near_row["strike"]

    max_pain = _compute_max_pain(near_rows) or atm_strike

    atm_ce_ltp = (atm_row.get("ce") or {}).get("ltp") or 0.0
    atm_pe_ltp = (atm_row.get("pe") or {}).get("ltp") or 0.0
    straddle_pts = round(atm_ce_ltp + atm_pe_ltp, 2)
    straddle_pct = round((straddle_pts / spot) * 100.0, 2) if spot else 0.0

    # Intraday Call/Put writing & short-covering cues.
    max_ce_chg_row = max(near_rows, key=lambda r: (r.get("ce") or {}).get("chg_oi", 0))
    max_pe_chg_row = max(near_rows, key=lambda r: (r.get("pe") or {}).get("chg_oi", 0))

    # Score bullishness (0-100, 50 = neutral).
    score = 50
    reasons: list[str] = []

    if pcr_oi >= 1.25:
        score += 18
        reasons.append(f"High PCR ({pcr_oi}) indicates heavy Put writing support underneath spot.")
    elif pcr_oi >= 1.02:
        score += 9
        reasons.append(f"Mildly bullish PCR ({pcr_oi}) shows Put writers outpacing Call writers.")
    elif pcr_oi <= 0.72:
        score -= 18
        reasons.append(f"Low PCR ({pcr_oi}) signals aggressive Call writing overhead.")
    elif pcr_oi <= 0.90:
        score -= 9
        reasons.append(f"Bearish-leaning PCR ({pcr_oi}) shows stronger Call OI resistance.")
    else:
        reasons.append(f"Balanced PCR ({pcr_oi}) points to two-way range-bound positioning.")

    if total_pe_chg > total_ce_chg * 1.2:
        score += 12
        reasons.append(
            f"Intraday Put OI addition ({total_pe_chg:+,}) exceeds Call OI addition ({total_ce_chg:+,})."
        )
    elif total_ce_chg > total_pe_chg * 1.2:
        score -= 12
        reasons.append(
            f"Intraday Call OI buildup ({total_ce_chg:+,}) outweighs Put addition ({total_pe_chg:+,})."
        )

    if chain["day_change_pct"] > 0.25:
        score += 8
    elif chain["day_change_pct"] < -0.25:
        score -= 8

    if max_pain > spot + step * 0.5:
        score += 6
        reasons.append(f"Max Pain sits above spot at {max_pain:,.0f}, creating an upward expiry magnet.")
    elif max_pain < spot - step * 0.5:
        score -= 6
        reasons.append(f"Max Pain sits below spot at {max_pain:,.0f}, creating downward gravity.")

    score = max(10, min(90, score))

    if score >= 62:
        bias = "Bullish · Buy on Dips"
        primary_side = "BUY"
    elif score <= 38:
        bias = "Bearish · Sell on Rise"
        primary_side = "SELL"
    else:
        bias = "Range-Bound · Trade OI Walls"
        primary_side = "SELL" if spot >= (s_near + r_near) / 2 else "BUY"

    sl_buffer = max(step * 0.65, min(step * 1.8, straddle_pts * 0.18 if straddle_pts > 0 else step))

    # Distinct tactical BUY and SELL zones anchored to intraday & major OI walls.
    if primary_side == "BUY":
        buy_entry_low = _round_level(max(s_near, spot - step * 0.8), step)
        buy_entry_high = _round_level(spot + step * 0.2, step)
        sell_entry_low = _round_level(max(r_near - step * 0.4, spot + step), step)
        sell_entry_high = _round_level(max(sell_entry_low + step * 0.5, r1), step)
    else:
        sell_entry_low = _round_level(spot - step * 0.2, step)
        sell_entry_high = _round_level(min(r_near, spot + step * 0.9), step)
        if sell_entry_high < sell_entry_low:
            sell_entry_high = _round_level(spot + step * 0.6, step)
        buy_entry_low = _round_level(s1, step)
        buy_entry_high = _round_level(min(spot - step, max(s1 + step * 0.6, s_near)), step)
        if buy_entry_high < buy_entry_low:
            buy_entry_high = _round_level(buy_entry_low + step * 0.6, step)

    buy_mid = (buy_entry_low + buy_entry_high) / 2.0
    buy_sl = _round_level(min(s_near, buy_entry_low) - sl_buffer, step)
    buy_risk = max(step * 0.5, buy_mid - buy_sl)
    buy_t1 = _round_level(max(r_near, buy_mid + buy_risk * 1.4), step)
    buy_t2 = _round_level(max(r1, buy_t1 + buy_risk * 0.8), step)
    buy_t3 = _round_level(max(r2, buy_t2 + buy_risk * 1.0), step)
    buy_rr = round((buy_t1 - buy_mid) / buy_risk, 2)

    sell_mid = (sell_entry_low + sell_entry_high) / 2.0
    sell_sl = _round_level(max(r_near, sell_entry_high) + sl_buffer, step)
    sell_risk = max(step * 0.5, sell_sl - sell_mid)
    sell_t1 = _round_level(min(s_near, sell_mid - sell_risk * 1.4), step)
    sell_t2 = _round_level(min(s1, sell_t1 - sell_risk * 0.8), step)
    sell_t3 = _round_level(min(s2, sell_t2 - sell_risk * 1.0), step)
    sell_rr = round((sell_mid - sell_t1) / sell_risk, 2)

    reasons.append(
        f"Put Support Wall: {s1:,.0f} ({(s1_row.get('pe') or {}).get('oi', 0):,} OI) | "
        f"Call Resistance Wall: {r1:,.0f} ({(r1_row.get('ce') or {}).get('oi', 0):,} OI)."
    )

    option_buying = _build_option_buying_prediction(
        chain=chain,
        near_rows=near_rows,
        atm_strike=atm_strike,
        step=step,
        pcr_oi=pcr_oi,
        total_ce_chg=total_ce_chg,
        total_pe_chg=total_pe_chg,
        s_near=s_near,
        r_near=r_near,
        score=score,
        demand_profile=demand_profile,
    )

    return {
        "bias": bias,
        "confidence_pct": score if primary_side == "BUY" else (100 - score if score < 50 else 55),
        "primary_side": primary_side,
        "atm_strike": atm_strike,
        "strike_step": step,
        "pcr_oi": pcr_oi,
        "pcr_chg_oi": pcr_chg,
        "total_ce_oi": total_ce_oi,
        "total_pe_oi": total_pe_oi,
        "total_ce_chg_oi": total_ce_chg,
        "total_pe_chg_oi": total_pe_chg,
        "max_pain": max_pain,
        "straddle_premium": straddle_pts,
        "expected_move_pct": straddle_pct,
        "support_1": s1,
        "support_2": s2,
        "resistance_1": r1,
        "resistance_2": r2,
        "max_call_addition_strike": max_ce_chg_row["strike"],
        "max_put_addition_strike": max_pe_chg_row["strike"],
        "reasons": reasons,
        "option_buying": option_buying,
        "buy_setup": {
            "side": "BUY",
            "is_primary": primary_side == "BUY",
            "title": "Bullish Long / Support Bounce Plan",
            "trigger": f"Hold above {s1:,.0f} Put Wall or breakout above {r1:,.0f}",
            "entry_low": buy_entry_low,
            "entry_high": buy_entry_high,
            "stop_loss": buy_sl,
            "target_1": buy_t1,
            "target_2": buy_t2,
            "target_3": buy_t3,
            "risk_reward": f"1 : {max(0.8, buy_rr):.2f}",
            "option_idea": f"Buy {atm_strike:,.0f} CE (or Sell {s1:,.0f} PE)",
        },
        "sell_setup": {
            "side": "SELL",
            "is_primary": primary_side == "SELL",
            "title": "Bearish Short / Resistance Rejection Plan",
            "trigger": f"Rejection near {r1:,.0f} Call Wall or breakdown below {s1:,.0f}",
            "entry_low": sell_entry_low,
            "entry_high": sell_entry_high,
            "stop_loss": sell_sl,
            "target_1": sell_t1,
            "target_2": sell_t2,
            "target_3": sell_t3,
            "risk_reward": f"1 : {max(0.8, sell_rr):.2f}",
            "option_idea": f"Buy {atm_strike:,.0f} PE (or Sell {r1:,.0f} CE)",
        },
    }


async def get_option_chain_snapshot(
    symbol: str = "SENSEX",
    expiry: str | None = None,
    strikes_window: int = 14,
) -> dict[str, Any]:
    """Fetch and analyze live option chain for BSE SENSEX or NSE indices/equities."""
    clean = symbol.upper().strip()
    if clean in ("SUNSEX", "BSESENSEX", "BSE:SENSEX"):
        clean = "SENSEX"
    elif clean in ("NIFTY50", "NIFTY 50", "^NSEI"):
        clean = "NIFTY"
    elif clean in ("NIFTYBANK", "NIFTY BANK"):
        clean = "BANKNIFTY"

    chain = (
        await _fetch_groww_chain("SENSEX", expiry)
        if clean == "SENSEX"
        else await _fetch_nse_chain(clean, expiry)
    )
    if not chain:
        raise ValueError(
            f"Live option chain unavailable for '{clean}'. Supported: SENSEX, NIFTY, BANKNIFTY, and NSE F&O stocks."
        )

    demand_profile = await _fetch_underlying_demand_profile(
        clean,
        spot=chain["spot"],
        day_low=chain["low"],
        day_high=chain["high"],
    )
    signals = analyze_option_chain_signals(chain, demand_profile=demand_profile)
    all_rows = chain["rows"]
    atm_strike = signals.get("atm_strike", chain["spot"])

    if strikes_window > 0 and len(all_rows) > strikes_window * 2 + 1:
        atm_idx = min(range(len(all_rows)), key=lambda i: abs(all_rows[i]["strike"] - atm_strike))
        lo = max(0, atm_idx - strikes_window)
        hi = min(len(all_rows), atm_idx + strikes_window + 1)
        visible_rows = all_rows[lo:hi]
    else:
        visible_rows = all_rows

    return {
        "generated_at_ist": datetime.now(IST).strftime("%Y-%m-%d %H:%M:%S IST"),
        "available_underlyings": OPTION_CHAIN_UNDERLYINGS,
        "symbol": chain["symbol"],
        "name": chain["name"],
        "exchange": chain["exchange"],
        "source": chain["source"],
        "spot": chain["spot"],
        "prev_close": chain["prev_close"],
        "open": chain["open"],
        "high": chain["high"],
        "low": chain["low"],
        "day_change": chain["day_change"],
        "day_change_pct": chain["day_change_pct"],
        "india_vix": chain["india_vix"],
        "lot_size": chain["lot_size"],
        "expiries": chain["expiries"],
        "active_expiry": chain["active_expiry"],
        "active_expiry_label": chain["active_expiry_label"],
        "signals": signals,
        "rows": visible_rows,
        "total_strikes": len(all_rows),
    }
