"""Unit tests for symbol resolution, intraday activity peak detection, and summary logic."""

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from analytics import analyze_intraday_activity, build_dashboard_summary, merge_stock_snapshot
from symbols import DEFAULT_WATCHLIST, resolve_symbol_meta


def test_symbol_resolution_and_aliases() -> None:
    assert resolve_symbol_meta("TATAMOTORS").symbol == "TMPV"
    assert resolve_symbol_meta("nifty 50").symbol == "NIFTY"
    assert resolve_symbol_meta("NSE:SBIN").symbol == "SBIN"
    assert resolve_symbol_meta("RELIANCE.NS").tv_ticker == "NSE:RELIANCE"
    assert len(DEFAULT_WATCHLIST) == 7


def test_peak_trader_activity_time_window() -> None:
    # 2026-12-02 09:15 IST = 2026-12-02 03:45 UTC = 1796183100? Wait: verify epoch dynamically.
    from datetime import datetime, timedelta, timezone

    ist = timezone(timedelta(hours=5, minutes=30))
    t0 = int(datetime(2026, 12, 2, 9, 15, tzinfo=ist).timestamp())
    candles = [
        {"ts": t0, "open": 100.0, "high": 102.0, "low": 99.5, "close": 101.0, "volume": 100000},
        {"ts": t0 + 300, "open": 101.0, "high": 101.5, "low": 100.5, "close": 101.2, "volume": 120000},
        {"ts": t0 + 600, "open": 101.2, "high": 104.0, "low": 101.0, "close": 103.5, "volume": 550000},
        {"ts": t0 + 900, "open": 103.5, "high": 103.8, "low": 102.0, "close": 102.5, "volume": 90000},
    ]
    res = analyze_intraday_activity(candles, is_index=False, ltp=102.5)
    assert res["session_date"] == "2026-12-02"
    assert res["peak_bar_time"] == "09:25 IST"
    assert res["peak_bar_volume"] == 550000
    assert res["peak_15m_window"] == "09:15–09:30 IST"
    assert res["peak_volume_surge_x"] > 3.0
    assert res["realized_volatility_pct"] > 0.0


def test_merge_and_summary_gainer_vs_bearish() -> None:
    meta_bull = resolve_symbol_meta("HDFCBANK")
    meta_bear = resolve_symbol_meta("RPOWER")

    bull = merge_stock_snapshot(
        meta=meta_bull,
        tv_data={"close": 880.0, "open": 865.0, "high": 885.0, "low": 862.0, "volume": 20000000, "change": 2.33, "change_abs": 20.0, "Volatility.D": 2.4, "Recommend.All": 0.6},
        groww_data={"ltp": 880.0, "prev_close": 860.0, "open": 865.0, "high": 885.0, "low": 862.0, "volume": 20000000, "total_buy_qty": 7000, "total_sell_qty": 3000},
        candle_bundle={"meta": {}, "candles": [{"ts": 1796183100, "open": 865.0, "high": 885.0, "low": 862.0, "close": 880.0, "volume": 500000}]},
        zerodha_data=None,
    )
    bear = merge_stock_snapshot(
        meta=meta_bear,
        tv_data={"close": 17.0, "open": 17.8, "high": 17.9, "low": 16.8, "volume": 35000000, "change": -4.49, "change_abs": -0.8, "Volatility.D": 4.2, "Recommend.All": -0.7},
        groww_data=None,
        candle_bundle={"meta": {}, "candles": [{"ts": 1796183100, "open": 17.8, "high": 17.9, "low": 16.8, "close": 17.0, "volume": 900000}]},
        zerodha_data=None,
    )

    assert bull["direction"] == "bullish"
    assert bull["technicals"]["buy_pressure_pct"] == 70.0
    assert bear["direction"] == "bearish"
    assert bear["volatility"]["tier"] == "Extreme"

    summary = build_dashboard_summary([bull, bear])
    assert summary["strongest_mover"]["symbol"] == "HDFCBANK"
    assert summary["most_bearish"]["symbol"] == "RPOWER"
    assert summary["highest_volatility"]["symbol"] == "RPOWER"
    assert summary["most_active_volume"]["symbol"] == "RPOWER"
    assert summary["most_active_volume"]["turnover_leader_symbol"] == "HDFCBANK"


def test_chart_timeframe_config_and_normalization() -> None:
    from connectors import TIMEFRAME_CONFIG
    from fastapi.testclient import TestClient
    from main import _format_chart_series, app

    assert set(TIMEFRAME_CONFIG.keys()) == {"1m", "5m", "30m", "1d"}
    series = _format_chart_series(
        [
            {"ts": 1796183100, "open": 100.0, "high": 102.0, "low": 99.0, "close": 101.0, "volume": 1000},
            {"ts": 1796183400, "open": 101.0, "high": 105.0, "low": 100.5, "close": 105.0, "volume": 1500},
        ],
        timeframe="1m",
    )
    assert len(series) == 2
    assert series[0]["pct_from_start"] == 1.0
    assert series[1]["pct_from_start"] == 5.0

    bad = TestClient(app).get("/api/charts?symbols=NIFTY&timeframe=15m")
    assert bad.status_code == 400


def test_option_chain_price_action_signals() -> None:
    from option_chain import _option_anchor_cache, analyze_option_chain_signals

    _option_anchor_cache.clear()
    mock_chain = {
        "symbol": "SENSEX",
        "active_expiry": "2099-12-31",
        "spot": 83450.0,
        "day_change_pct": 0.45,
        "rows": [
            {"strike": 83200.0, "ce": {"oi": 20000, "chg_oi": 1000, "ltp": 410.0, "low": 350.0, "open": 380.0}, "pe": {"oi": 140000, "chg_oi": 65000, "ltp": 75.0, "low": 60.0, "open": 70.0}},
            {"strike": 83300.0, "ce": {"oi": 35000, "chg_oi": 2000, "ltp": 330.0, "low": 270.0, "open": 300.0}, "pe": {"oi": 95000, "chg_oi": 30000, "ltp": 110.0, "low": 88.0, "open": 102.0}},
            {"strike": 83400.0, "ce": {"oi": 60000, "chg_oi": 12000, "ltp": 240.0, "low": 180.0, "open": 210.0}, "pe": {"oi": 88000, "chg_oi": 24000, "ltp": 165.0, "low": 135.0, "open": 152.0}},
            {"strike": 83500.0, "ce": {"oi": 110000, "chg_oi": 15000, "ltp": 175.0, "low": 140.0, "open": 158.0}, "pe": {"oi": 70000, "chg_oi": 18000, "ltp": 215.0, "low": 175.0, "open": 195.0}},
            {"strike": 83600.0, "ce": {"oi": 165000, "chg_oi": 25000, "ltp": 120.0, "low": 95.0, "open": 110.0}, "pe": {"oi": 30000, "chg_oi": 2000, "ltp": 280.0, "low": 240.0, "open": 265.0}},
            {"strike": 83700.0, "ce": {"oi": 130000, "chg_oi": 10000, "ltp": 80.0, "low": 65.0, "open": 75.0}, "pe": {"oi": 15000, "chg_oi": 1000, "ltp": 360.0, "low": 310.0, "open": 340.0}},
        ],
    }

    sig = analyze_option_chain_signals(
        mock_chain,
        demand_profile={"vwap_spot": 83390.0, "buyer_demand_spot": 83320.0, "seller_supply_spot": 83540.0},
    )
    assert sig["atm_strike"] == 83400.0
    assert sig["support_1"] == 83200.0
    assert sig["resistance_1"] == 83600.0
    assert sig["pcr_oi"] > 0.8
    assert sig["buy_setup"]["stop_loss"] < sig["buy_setup"]["entry_low"]
    assert sig["buy_setup"]["target_3"] > sig["buy_setup"]["target_2"] > sig["buy_setup"]["target_1"]
    assert sig["sell_setup"]["stop_loss"] > sig["sell_setup"]["entry_high"]
    assert sig["sell_setup"]["target_3"] < sig["sell_setup"]["target_2"] < sig["sell_setup"]["target_1"]
    assert sig["max_pain"] in {83200.0, 83300.0, 83400.0, 83500.0, 83600.0, 83700.0}
    ob = sig["option_buying"]
    assert ob["recommended_type"] in {"CE", "PE", "WAIT"}
    assert ob["best_ce"] is not None and ob["best_pe"] is not None
    assert ob["best_ce"]["ideal_buy_price"] < ob["best_ce"]["ltp"]
    assert ob["best_ce"]["stop_loss"] < ob["best_ce"]["ideal_buy_price"]
    assert ob["best_ce"]["target_3"] > ob["best_ce"]["target_2"] > ob["best_ce"]["target_1"] > ob["best_ce"]["ideal_buy_price"]


def test_order_blocks_sr_news_and_stock_prediction() -> None:
    from intelligence import (
        _score_headline,
        build_stock_prediction,
        detect_order_blocks,
        detect_support_resistance,
    )

    sentiment, score, cues = _score_headline("Tata Steel surges after major breakout and target raised")
    assert sentiment == "Bullish"
    assert score > 0.3
    assert cues

    base_ts = 1796000000
    bars_1d = [
        {"ts": base_ts + i * 86400, "open": 145.0, "high": 146.5, "low": 144.0, "close": 145.5, "volume": 1000000}
        for i in range(6)
    ]
    # Red order block candle followed by strong bullish impulse leg.
    bars_1d.extend(
        [
            {"ts": base_ts + 6 * 86400, "open": 146.0, "high": 146.2, "low": 143.0, "close": 143.5, "volume": 1800000},
            {"ts": base_ts + 7 * 86400, "open": 143.6, "high": 150.5, "low": 143.5, "close": 150.0, "volume": 4200000},
            {"ts": base_ts + 8 * 86400, "open": 150.0, "high": 154.0, "low": 149.2, "close": 153.2, "volume": 3500000},
            {"ts": base_ts + 9 * 86400, "open": 153.2, "high": 155.0, "low": 151.0, "close": 151.8, "volume": 2100000},
        ]
    )

    ob = detect_order_blocks(daily_bars=bars_1d, swing_bars=bars_1d, intraday_bars=bars_1d, current_price=151.8)
    assert ob["bullish_blocks"]
    sr = detect_support_resistance(
        daily_bars=bars_1d,
        swing_bars=bars_1d,
        intraday_bars=bars_1d,
        current_price=151.8,
        day_high=155.0,
        day_low=151.0,
        prev_close=153.2,
    )
    assert sr["supports"] and sr["resistances"]

    mock_stock = {
        "ltp": 151.8,
        "change_pct": 1.1,
        "volatility": {"atr": 2.4},
        "technicals": {"signal": "Buy", "score": 0.45, "buy_pressure_pct": 62.0},
    }
    pred = build_stock_prediction(
        stock=mock_stock,
        order_blocks=ob,
        sr_data=sr,
        news_data={"bias": "Bullish", "score": 45.0, "summary": "Positive momentum"},
    )
    assert pred["stop_loss"] < pred["ideal_entry"] < pred["target_1"] < pred["target_2"]
    assert len(pred["factors"]) == 4


def test_fastapi_routes_and_built_spa() -> None:
    from fastapi.testclient import TestClient
    from main import app

    client = TestClient(app)
    health = client.get("/api/health")
    assert health.status_code == 200
    body = health.json()
    assert body["engine"] == "pure-python-fastapi"
    assert "SENSEX" in body["default_indexes"]

    home = client.get("/stocks")
    assert home.status_code == 200
    assert "TradePulse India" in home.text

    bad_portfolio = client.post(
        "/api/portfolio/analyze",
        json={"holdings": [], "risk_appetite": "balanced", "primary_goal": "hold_or_exit"},
    )
    assert bad_portfolio.status_code == 400


def test_portfolio_risk_scoring_engine() -> None:
    from portfolio import _build_best_option_advice, _compute_holding_risk

    mock_stock = {
        "ltp": 150.0,
        "volatility": {"daily_pct": 3.5, "atr_pct": 3.8, "tier": "Extreme"},
    }
    mock_sr = {"nearest_support": {"price": 152.0}, "nearest_resistance": {"price": 162.0}}
    mock_ob = {
        "nearest_demand": {"label": "1D Bullish OB", "zone_low": 144.0, "zone_high": 147.0, "status": "Fresh"},
        "nearest_supply": {"label": "30m Bearish OB", "status": "Testing"},
    }
    mock_news = {"score": -40.0, "bullish_count": 0, "bearish_count": 3, "bias": "Bearish"}
    mock_pred = {"bias_score": -25.0, "stop_loss": 141.0, "target_1": 160.0, "target_2": 168.0}

    score, breakdown, reasons = _compute_holding_risk(
        stock=mock_stock,
        buy_price=180.0,
        pnl_pct=-16.67,
        weight_pct=55.0,
        held_duration="gt_1y",
        target_horizon="short",
        risk_appetite="conservative",
        order_blocks=mock_ob,
        sr_data=mock_sr,
        news_data=mock_news,
        prediction=mock_pred,
    )
    assert score >= 75
    assert set(breakdown.keys()) == {"news_risk", "volatility_risk", "technical_risk", "position_risk"}
    assert reasons

    advice = _build_best_option_advice(
        symbol="TATASTEEL",
        ltp=150.0,
        buy_price=180.0,
        pnl_pct=-16.67,
        weight_pct=55.0,
        total_risk=score,
        target_horizon="short",
        risk_appetite="conservative",
        prediction=mock_pred,
        order_blocks=mock_ob,
        sr_data=mock_sr,
        news_data=mock_news,
        live_oc=None,
    )
    assert advice["action_tag"] == "REDUCE / HEDGE"
    assert len(advice["alternatives"]) >= 2
