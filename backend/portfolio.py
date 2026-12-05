"""Pure-Python Portfolio Risk Analysis, Live News Exposure & Best Option Advisor."""

from __future__ import annotations

import asyncio
from datetime import datetime, timedelta, timezone
from typing import Any

from analytics import merge_stock_snapshot
from connectors import (
    fetch_chart_series_batch,
    fetch_groww_quotes,
    fetch_tradingview_quotes,
    fetch_zerodha_quotes,
)
from intelligence import (
    build_stock_prediction,
    detect_order_blocks,
    detect_support_resistance,
    fetch_stock_news,
)
from option_chain import GROWW_OC_URLS, get_option_chain_snapshot
from service import (
    NSE_INDEX_NAME_MAP,
    _get_http_client,
    format_chart_series,
    runtime_credentials,
    sr_candles_cache,
)
from symbols import StockMeta, resolve_symbol_meta

IST = timezone(timedelta(hours=5, minutes=30))

HELD_DURATION_LABELS: dict[str, str] = {
    "lt_1m": "Under 1 Month",
    "1_6m": "1 – 6 Months",
    "6_12m": "6 – 12 Months",
    "gt_1y": "1+ Year",
}

HORIZON_LABELS: dict[str, str] = {
    "short": "Short-Term (< 3 Months)",
    "medium": "Swing / Medium (3 – 12 Months)",
    "long": "Long-Term (1+ Year)",
}


def _clamp(val: float, lo: float, hi: float) -> float:
    return max(lo, min(hi, val))


def _risk_tier(score: float) -> str:
    if score >= 75:
        return "High Risk"
    if score >= 55:
        return "Elevated Risk"
    if score >= 33:
        return "Moderate Risk"
    return "Low Risk"


def _compute_holding_risk(
    stock: dict[str, Any],
    buy_price: float,
    pnl_pct: float,
    weight_pct: float,
    held_duration: str,
    target_horizon: str,
    risk_appetite: str,
    order_blocks: dict[str, Any],
    sr_data: dict[str, Any],
    news_data: dict[str, Any],
    prediction: dict[str, Any],
) -> tuple[int, dict[str, int], list[str]]:
    """Compute transparent 0-100 risk score split across News, Volatility, Technicals & Position."""
    reasons: list[str] = []

    # 1. News Sentiment Risk (0 - 25)
    raw_ns = float(news_data.get("score") or 0.0)  # -100 to +100
    bear_cnt = int(news_data.get("bearish_count") or 0)
    bull_cnt = int(news_data.get("bullish_count") or 0)
    if raw_ns <= -25:
        news_risk = int(round(_clamp(17 + abs(raw_ns) * 0.08, 17, 25)))
        reasons.append(f"Bearish live news flow ({bear_cnt} negative vs {bull_cnt} positive headlines).")
    elif raw_ns < 0:
        news_risk = int(round(_clamp(11 + abs(raw_ns) * 0.22, 11, 17)))
        reasons.append("Mildly cautious news tone with weak positive catalysts.")
    elif raw_ns >= 25:
        news_risk = int(round(_clamp(7 - raw_ns * 0.04, 3, 7)))
    else:
        news_risk = 9

    # 2. Volatility & Horizon Mismatch Risk (0 - 25)
    vol_d = float(stock["volatility"].get("daily_pct") or 1.5)
    atr_pct = float(stock["volatility"].get("atr_pct") or vol_d)
    eff_vol = max(vol_d, atr_pct)
    horizon_mult = 1.25 if target_horizon == "short" else (0.9 if target_horizon == "long" else 1.05)
    appetite_mult = 1.2 if risk_appetite == "conservative" else (0.85 if risk_appetite == "aggressive" else 1.0)
    vol_risk = int(round(_clamp((eff_vol * 4.8) * horizon_mult * appetite_mult, 4, 25)))
    if eff_vol >= 2.8:
        reasons.append(f"Elevated daily swing volatility ({eff_vol:.2f}%, tier: {stock['volatility']['tier']}).")

    # 3. Structural / Order Block / S-R Risk (0 - 25)
    bias_score = float(prediction.get("bias_score") or 0.0)
    nearest_ob_bull = order_blocks.get("nearest_demand")
    nearest_ob_bear = order_blocks.get("nearest_supply")
    tech_base = 12.0 - (bias_score * 0.12)
    if nearest_ob_bear and nearest_ob_bear.get("status") == "Testing":
        tech_base += 4.5
        reasons.append(f"Price is pressing directly into overhead {nearest_ob_bear['label']}.")
    if nearest_ob_bull and nearest_ob_bull.get("status") == "Testing":
        tech_base -= 3.5
    s1 = sr_data.get("nearest_support")
    if s1 and stock["ltp"] < s1["price"]:
        tech_base += 5.0
        reasons.append(f"Price slipped below support shelf ₹{s1['price']}.")
    tech_risk = int(round(_clamp(tech_base, 3, 25)))

    # 4. Position Drawdown & Concentration Risk (0 - 25)
    pos_base = 6.0
    if pnl_pct <= -15:
        pos_base += 11.0
        reasons.append(f"Deep unrealized drawdown ({pnl_pct:.1f}%) below your buy price ₹{buy_price:,.2f}.")
    elif pnl_pct <= -5:
        pos_base += 6.0
        reasons.append(f"Position is {abs(pnl_pct):.1f}% below entry ₹{buy_price:,.2f}.")
    elif pnl_pct >= 15:
        pos_base -= 2.0

    if weight_pct >= 45:
        pos_base += 8.0
        reasons.append(f"Heavy portfolio concentration ({weight_pct:.1f}% weight in one stock).")
    elif weight_pct >= 30:
        pos_base += 4.0
        reasons.append(f"Moderate concentration risk ({weight_pct:.1f}% of capital).")

    if held_duration == "gt_1y" and pnl_pct < 0:
        pos_base += 3.0
        reasons.append("Capital stuck underwater for 1+ year with opportunity cost.")

    pos_risk = int(round(_clamp(pos_base, 3, 25)))
    total_risk = int(round(_clamp(news_risk + vol_risk + tech_risk + pos_risk, 10, 96)))

    if not reasons:
        reasons.append("Balanced technical structure and steady news flow support holding this position.")

    breakdown = {
        "news_risk": news_risk,
        "volatility_risk": vol_risk,
        "technical_risk": tech_risk,
        "position_risk": pos_risk,
    }
    return total_risk, breakdown, reasons[:4]


def _build_best_option_advice(
    symbol: str,
    ltp: float,
    buy_price: float,
    pnl_pct: float,
    weight_pct: float,
    total_risk: int,
    target_horizon: str,
    risk_appetite: str,
    prediction: dict[str, Any],
    order_blocks: dict[str, Any],
    sr_data: dict[str, Any],
    news_data: dict[str, Any],
    live_oc: dict[str, Any] | None,
) -> dict[str, Any]:
    """Recommend best action for keeping, averaging, hedging, or exiting the holding."""
    bias = float(prediction.get("bias_score") or 0.0)
    bull_ob = order_blocks.get("nearest_demand")
    bear_ob = order_blocks.get("nearest_supply")
    s1 = sr_data.get("nearest_support")
    r1 = sr_data.get("nearest_resistance")
    sl = float(prediction["stop_loss"])
    t1 = float(prediction["target_1"])
    t2 = float(prediction["target_2"])

    if total_risk >= 72 and bias < 0:
        verdict = "High Risk · Trim / Exit on Bounce"
        action_tag = "REDUCE / HEDGE"
        summary = (
            f"Keeping full exposure is risky ({total_risk}/100) due to weak news/technical pressure. "
            f"Use bounces toward ₹{r1['price'] if r1 else t1:,.2f} to trim 40–50% or protect with a strict SL at ₹{sl:,.2f}."
        )
    elif pnl_pct <= -6 and bias >= 15 and bull_ob:
        verdict = "Hold & Average at Order Block"
        action_tag = "BUY ON DIP"
        summary = (
            f"Structure remains supportive despite drawdown. Wait for dip into {bull_ob['label']} "
            f"(₹{bull_ob['zone_low']:,.2f}–₹{bull_ob['zone_high']:,.2f}) before averaging rather than adding blindly."
        )
    elif pnl_pct >= 18 and (bias < 10 or (bear_ob and bear_ob.get("status") == "Testing")):
        verdict = "Book Partial Profit (25–40%)"
        action_tag = "BOOK PARTIAL"
        summary = (
            f"You sit on strong +{pnl_pct:.1f}% gains near supply/resistance (₹{r1['price'] if r1 else t1:,.2f}). "
            f"Lock partial profits and trail stop loss on remaining shares above ₹{max(buy_price, sl):,.2f}."
        )
    elif total_risk >= 55 or (risk_appetite == "conservative" and total_risk >= 48):
        verdict = "Keep With Strict Stop Loss"
        action_tag = "HOLD + PROTECT"
        summary = (
            f"Elevated risk ({total_risk}/100) for keeping unhedged. Hold only while closing above support "
            f"₹{s1['price'] if s1 else sl:,.2f}; keep hard stop loss at ₹{sl:,.2f}."
        )
    else:
        verdict = "Safe to Keep / Hold"
        action_tag = "KEEP / HOLD"
        summary = (
            f"Risk stays controlled ({total_risk}/100) for your {HORIZON_LABELS.get(target_horizon, 'holding')} view. "
            f"Upside targets sit at ₹{t1:,.2f} and ₹{t2:,.2f}, invalidated only below ₹{sl:,.2f}."
        )

    alternatives: list[dict[str, str]] = [
        {
            "title": "Primary Equity Plan",
            "detail": summary,
        }
    ]

    if bull_ob:
        alternatives.append(
            {
                "title": "Smart Re-Entry / Average Zone",
                "detail": (
                    f"Best accumulation zone is ₹{bull_ob['zone_low']:,.2f}–₹{bull_ob['zone_high']:,.2f} "
                    f"({bull_ob['label']}) — avoids catching falling knives at market price ₹{ltp:,.2f}."
                ),
            }
        )

    # Live F&O option overlay if available for that stock
    option_hedge: dict[str, Any] | None = None
    if live_oc:
        ob = live_oc.get("signals", {}).get("option_buying", {})
        best_pe = ob.get("best_pe")
        best_ce = ob.get("best_ce")
        if total_risk >= 50 or bias < 0:
            chosen = best_pe or best_ce
            strategy_name = "Protective Put Hedge" if best_pe else "Range Income Setup"
        else:
            chosen = best_ce or best_pe
            strategy_name = "Bullish Call / Covered Call" if best_ce else "Downside Insurance Put"

        if chosen:
            option_hedge = {
                "strategy": strategy_name,
                "contract": chosen["contract"],
                "ltp": chosen["ltp"],
                "ideal_entry": chosen["ideal_buy_price"],
                "stop_loss": chosen["stop_loss"],
                "target_1": chosen["target_1"],
                "lot_size": live_oc.get("lot_size", 1),
                "lot_cost": chosen["lot_cost"],
                "reason": chosen["demand_reason"],
            }
            alternatives.append(
                {
                    "title": f"Live F&O Option ({strategy_name})",
                    "detail": (
                        f"{chosen['contract']} · CMP ₹{chosen['ltp']:.2f} "
                        f"(Ideal zone ₹{chosen['ideal_buy_price']:.2f}, 1 lot ₹{chosen['lot_cost']:,})."
                    ),
                }
            )
    elif weight_pct >= 35 or total_risk >= 60:
        alternatives.append(
            {
                "title": "Risk-Reducing Allocation Option",
                "detail": (
                    f"{symbol} holds {weight_pct:.1f}% of your capital. Rebalancing 20–30% into diversified NIFTY/banking "
                    f"leaders lowers single-stock news shock."
                ),
            }
        )

    return {
        "verdict": verdict,
        "action_tag": action_tag,
        "summary": summary,
        "alternatives": alternatives,
        "option_hedge": option_hedge,
    }


async def analyze_user_portfolio(
    holdings_input: list[dict[str, Any]],
    risk_appetite: str = "balanced",
    primary_goal: str = "hold_or_exit",
) -> dict[str, Any]:
    """Analyze a user's stock portfolio with live quotes, news sentiment, order blocks, S/R & option ideas."""
    if not holdings_input:
        raise ValueError("Please add at least one invested stock to generate a portfolio report.")

    # Normalize & merge duplicate symbols cleanly.
    normalized_items: list[dict[str, Any]] = []
    meta_by_sym: dict[str, StockMeta] = {}
    for row in holdings_input:
        raw_sym = str(row.get("symbol") or "").strip()
        if not raw_sym:
            continue
        meta = resolve_symbol_meta(raw_sym)
        buy_price = float(row.get("buy_price") or 0.0)
        invested_amount = float(row.get("invested_amount") or 0.0)
        quantity = float(row.get("quantity") or 0.0)
        if buy_price <= 0:
            raise ValueError(f"Invested price must be greater than 0 for {meta.symbol}.")
        if invested_amount <= 0 and quantity > 0:
            invested_amount = round(quantity * buy_price, 2)
        elif quantity <= 0 and invested_amount > 0:
            quantity = round(invested_amount / buy_price, 4)
        if invested_amount <= 0 or quantity <= 0:
            raise ValueError(f"Enter invested amount or quantity for {meta.symbol}.")

        meta_by_sym[meta.symbol] = meta
        normalized_items.append(
            {
                "meta": meta,
                "buy_price": round(buy_price, 2),
                "invested_amount": round(invested_amount, 2),
                "quantity": round(quantity, 4),
                "held_duration": str(row.get("held_duration") or "1_6m"),
                "target_horizon": str(row.get("target_horizon") or "medium"),
            }
        )

    if not normalized_items:
        raise ValueError("No valid holdings supplied.")

    metas = list(meta_by_sym.values())
    client = _get_http_client()

    async def _get_mtf(tf_key: str) -> dict[str, list[dict[str, Any]]]:
        missing: list[StockMeta] = []
        out: dict[str, list[dict[str, Any]]] = {}
        for m in metas:
            hit = sr_candles_cache.get(f"mtf:{m.symbol}:{tf_key}")
            if hit is not None:
                out[m.symbol] = hit
            else:
                missing.append(m)
        if missing:
            res = await fetch_chart_series_batch(client, missing, timeframe=tf_key)
            for m in missing:
                raw = res.get(m.symbol, {}).get("candles", [])
                formatted = format_chart_series(raw, tf_key)
                sr_candles_cache.set(f"mtf:{m.symbol}:{tf_key}", formatted)
                out[m.symbol] = formatted
        return out

    # Option chains for F&O-enabled holdings + NIFTY index hedge fallback.
    oc_symbols = [m.symbol for m in metas if m.symbol in GROWW_OC_URLS][:3]
    if "NIFTY" not in oc_symbols:
        oc_symbols.append("NIFTY")

    (
        (tv_quotes, _),
        (groww_quotes, _),
        (zerodha_quotes, _),
        bars_1d_map,
        bars_30m_map,
        bars_5m_map,
        news_results,
        oc_results,
    ) = await asyncio.gather(
        fetch_tradingview_quotes(client, metas),
        fetch_groww_quotes(client, metas, runtime_credentials),
        fetch_zerodha_quotes(client, metas, runtime_credentials),
        _get_mtf("1d"),
        _get_mtf("30m"),
        _get_mtf("5m"),
        asyncio.gather(*[fetch_stock_news(client, m, limit=6) for m in metas]),
        asyncio.gather(
            *[get_option_chain_snapshot(sym, strikes_window=8) for sym in oc_symbols],
            return_exceptions=True,
        ),
    )

    news_by_sym = {m.symbol: res for m, res in zip(metas, news_results)}
    oc_by_sym: dict[str, dict[str, Any]] = {
        sym: res for sym, res in zip(oc_symbols, oc_results) if isinstance(res, dict)
    }

    snapshots: dict[str, dict[str, Any]] = {}
    for m in metas:
        b5 = bars_5m_map.get(m.symbol, [])
        snapshots[m.symbol] = merge_stock_snapshot(
            meta=m,
            tv_data=tv_quotes.get(m.symbol),
            groww_data=groww_quotes.get(m.symbol),
            candle_bundle={"meta": {}, "candles": b5},
            zerodha_data=zerodha_quotes.get(m.symbol),
            nse_data=None,
        )

    total_invested = sum(x["invested_amount"] for x in normalized_items)
    prelim_current_total = sum(x["quantity"] * snapshots[x["meta"].symbol]["ltp"] for x in normalized_items) or 1.0

    evaluated_holdings: list[dict[str, Any]] = []
    sector_totals: dict[str, float] = {}

    for item in normalized_items:
        meta = item["meta"]
        sym = meta.symbol
        snap = snapshots[sym]
        ltp = float(snap["ltp"])
        buy_price = item["buy_price"]
        invested_val = item["invested_amount"]
        qty = item["quantity"]
        current_val = round(qty * ltp, 2)
        pnl_amount = round(current_val - invested_val, 2)
        pnl_pct = round(((ltp - buy_price) / buy_price) * 100.0, 2) if buy_price else 0.0
        weight_pct = round((current_val / prelim_current_total) * 100.0, 1)

        sector_totals[meta.sector] = sector_totals.get(meta.sector, 0.0) + current_val

        news_data = news_by_sym[sym]
        ob_data = detect_order_blocks(
            daily_bars=bars_1d_map.get(sym, []),
            swing_bars=bars_30m_map.get(sym, []),
            intraday_bars=bars_5m_map.get(sym, []),
            current_price=ltp,
        )
        sr_data = detect_support_resistance(
            daily_bars=bars_1d_map.get(sym, []),
            swing_bars=bars_30m_map.get(sym, []),
            intraday_bars=bars_5m_map.get(sym, []),
            current_price=ltp,
            day_high=snap["high"],
            day_low=snap["low"],
            prev_close=snap["prev_close"],
        )
        prediction = build_stock_prediction(
            stock=snap,
            order_blocks=ob_data,
            sr_data=sr_data,
            news_data=news_data,
        )

        risk_score, risk_breakdown, risk_reasons = _compute_holding_risk(
            stock=snap,
            buy_price=buy_price,
            pnl_pct=pnl_pct,
            weight_pct=weight_pct,
            held_duration=item["held_duration"],
            target_horizon=item["target_horizon"],
            risk_appetite=risk_appetite,
            order_blocks=ob_data,
            sr_data=sr_data,
            news_data=news_data,
            prediction=prediction,
        )

        advice = _build_best_option_advice(
            symbol=sym,
            ltp=ltp,
            buy_price=buy_price,
            pnl_pct=pnl_pct,
            weight_pct=weight_pct,
            total_risk=risk_score,
            target_horizon=item["target_horizon"],
            risk_appetite=risk_appetite,
            prediction=prediction,
            order_blocks=ob_data,
            sr_data=sr_data,
            news_data=news_data,
            live_oc=oc_by_sym.get(sym),
        )

        evaluated_holdings.append(
            {
                "symbol": sym,
                "name": snap["name"],
                "sector": meta.sector,
                "buy_price": buy_price,
                "quantity": qty,
                "invested_amount": invested_val,
                "current_price": ltp,
                "current_value": current_val,
                "day_change_pct": snap["change_pct"],
                "pnl_amount": pnl_amount,
                "pnl_pct": pnl_pct,
                "weight_pct": weight_pct,
                "held_duration": HELD_DURATION_LABELS.get(item["held_duration"], item["held_duration"]),
                "target_horizon": HORIZON_LABELS.get(item["target_horizon"], item["target_horizon"]),
                "risk_score": risk_score,
                "risk_level": _risk_tier(risk_score),
                "risk_breakdown": risk_breakdown,
                "risk_reasons": risk_reasons,
                "verdict": advice["verdict"],
                "action_tag": advice["action_tag"],
                "advice_summary": advice["summary"],
                "best_options": advice["alternatives"],
                "option_hedge": advice["option_hedge"],
                "prediction": {
                    "verdict": prediction["verdict"],
                    "confidence_pct": prediction["confidence_pct"],
                    "stop_loss": prediction["stop_loss"],
                    "target_1": prediction["target_1"],
                    "target_2": prediction["target_2"],
                    "ideal_entry": prediction["ideal_entry"],
                    "risk_reward": prediction["risk_reward"],
                },
                "levels": {
                    "support": sr_data.get("nearest_support"),
                    "resistance": sr_data.get("nearest_resistance"),
                    "bullish_ob": ob_data.get("nearest_demand"),
                    "bearish_ob": ob_data.get("nearest_supply"),
                    "volatility_pct": snap["volatility"]["daily_pct"],
                    "volatility_tier": snap["volatility"]["tier"],
                },
                "news": {
                    "bias": news_data["bias"],
                    "score": news_data["score"],
                    "bullish_count": news_data["bullish_count"],
                    "bearish_count": news_data["bearish_count"],
                    "summary": news_data["summary"],
                    "articles": news_data["articles"][:4],
                },
            }
        )

    total_current = round(sum(h["current_value"] for h in evaluated_holdings), 2)
    net_pnl = round(total_current - total_invested, 2)
    net_pnl_pct = round((net_pnl / total_invested) * 100.0, 2) if total_invested else 0.0

    # Value-weighted portfolio risk score + concentration adjustment
    weighted_risk = sum(h["risk_score"] * (h["weight_pct"] / 100.0) for h in evaluated_holdings)
    max_weight = max(h["weight_pct"] for h in evaluated_holdings)
    concentration_penalty = 8.0 if len(evaluated_holdings) == 1 else (5.0 if max_weight >= 50 else 0.0)
    overall_risk = int(round(_clamp(weighted_risk + concentration_penalty, 10, 96)))
    overall_tier = _risk_tier(overall_risk)

    div_score = int(
        round(
            _clamp(
                (min(len(evaluated_holdings), 6) / 6.0) * 55.0 + max(0.0, 45.0 - max(0.0, max_weight - 25.0)),
                15,
                98,
            )
        )
    )

    sector_allocation = sorted(
        [
            {
                "sector": sec,
                "value": round(val, 2),
                "weight_pct": round((val / max(total_current, 1.0)) * 100.0, 1),
            }
            for sec, val in sector_totals.items()
        ],
        key=lambda x: x["value"],
        reverse=True,
    )

    high_risk_holdings = [h for h in evaluated_holdings if h["risk_score"] >= 60]
    bearish_news_holdings = [h for h in evaluated_holdings if h["news"]["bias"] == "Bearish"]

    if overall_risk >= 70:
        headline_risk_verdict = (
            f"High Risk ({overall_risk}/100): Keep cautiously — tighten stops on high-risk holdings and hedge downside."
        )
    elif overall_risk >= 50:
        headline_risk_verdict = (
            f"Moderate-Elevated Risk ({overall_risk}/100): Portfolio can be held, but monitor bearish headlines and key support."
        )
    else:
        headline_risk_verdict = (
            f"Balanced Risk ({overall_risk}/100): Healthy technical cushions and news sentiment support continuing your holdings."
        )

    best_portfolio_actions: list[str] = []
    if high_risk_holdings:
        names = ", ".join(h["symbol"] for h in high_risk_holdings[:3])
        best_portfolio_actions.append(
            f"Highest priority risk watch on {names} — review stop-loss floors and consider hedging or partial trimming."
        )
    if bearish_news_holdings:
        best_portfolio_actions.append(
            f"Negative headline sentiment detected in {', '.join(h['symbol'] for h in bearish_news_holdings)} — avoid fresh lump-sum adds until news cools."
        )
    if len(evaluated_holdings) < 3 or max_weight > 45:
        top_h = max(evaluated_holdings, key=lambda h: h["weight_pct"])
        best_portfolio_actions.append(
            f"Concentrated exposure: {top_h['symbol']} accounts for {top_h['weight_pct']}% of your portfolio value; spreading across 3–5 sectors cuts crash risk."
        )
    if primary_goal == "protect_downside" or overall_risk >= 55:
        best_portfolio_actions.append(
            "Protect capital: trail stop-losses strictly under each holding's Bullish Order Block / S1 shelf."
        )
    if not best_portfolio_actions:
        best_portfolio_actions.append(
            "Hold core positions with trailing stop losses and accumulate only near Fresh Bullish Order Block zones."
        )

    nifty_oc = oc_by_sym.get("NIFTY")
    nifty_hedge = None
    if nifty_oc:
        pe_pick = nifty_oc.get("signals", {}).get("option_buying", {}).get("best_pe")
        if pe_pick:
            nifty_hedge = {
                "index": "NIFTY 50",
                "contract": pe_pick["contract"],
                "ltp": pe_pick["ltp"],
                "ideal_buy_price": pe_pick["ideal_buy_price"],
                "stop_loss": pe_pick["stop_loss"],
                "target_1": pe_pick["target_1"],
                "lot_cost": pe_pick["lot_cost"],
                "reason": pe_pick["demand_reason"],
            }

    return {
        "generated_at_ist": datetime.now(IST).strftime("%Y-%m-%d %H:%M:%S IST"),
        "portfolio_summary": {
            "holdings_count": len(evaluated_holdings),
            "total_invested": round(total_invested, 2),
            "total_current_value": total_current,
            "net_pnl": net_pnl,
            "net_pnl_pct": net_pnl_pct,
            "overall_risk_score": overall_risk,
            "overall_risk_level": overall_tier,
            "risk_verdict_headline": headline_risk_verdict,
            "diversification_score": div_score,
            "risk_appetite": risk_appetite,
            "primary_goal": primary_goal,
            "sector_allocation": sector_allocation,
            "best_actions": best_portfolio_actions,
            "portfolio_hedge_option": nifty_hedge,
            "news_digest": {
                "bullish_count": sum(1 for h in evaluated_holdings if h["news"]["bias"] == "Bullish"),
                "bearish_count": sum(1 for h in evaluated_holdings if h["news"]["bias"] == "Bearish"),
                "neutral_count": sum(1 for h in evaluated_holdings if h["news"]["bias"] == "Neutral"),
            },
        },
        "holdings": evaluated_holdings,
    }
