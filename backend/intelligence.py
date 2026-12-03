"""Pure-Python Stock Intelligence: News Sentiment, Institutional Order Blocks, Support/Resistance & Price Prediction."""

from __future__ import annotations

import email.utils
import html
import re
import statistics
import xml.etree.ElementTree as ET
from datetime import datetime, timedelta, timezone
from typing import Any
from urllib.parse import quote_plus

import httpx

from connectors import TTLCache, USER_AGENT
from symbols import StockMeta

IST = timezone(timedelta(hours=5, minutes=30))

GOOGLE_NEWS_RSS_URL = (
    "https://news.google.com/rss/search?q={query}&hl=en-IN&gl=IN&ceid=IN:en"
)
YAHOO_NEWS_RSS_URL = (
    "https://feeds.finance.yahoo.com/rss/2.0/headline?s={symbol}&region=IN&lang=en-IN"
)

news_cache = TTLCache(ttl_seconds=120.0)

BULLISH_TERMS: dict[str, float] = {
    "surge": 1.0,
    "surges": 1.0,
    "rally": 1.0,
    "rallies": 1.0,
    "jump": 0.9,
    "jumps": 0.9,
    "soar": 1.0,
    "soars": 1.0,
    "gain": 0.75,
    "gains": 0.75,
    "rise": 0.7,
    "rises": 0.7,
    "high": 0.55,
    "breakout": 1.0,
    "upgrade": 1.0,
    "upgraded": 1.0,
    "outperform": 0.95,
    "buy": 0.85,
    "bullish": 1.0,
    "profit": 0.75,
    "profits": 0.75,
    "beat": 0.9,
    "beats": 0.9,
    "strong": 0.7,
    "record": 0.8,
    "dividend": 0.75,
    "order": 0.8,
    "orders": 0.8,
    "win": 0.85,
    "wins": 0.85,
    "contract": 0.75,
    "expansion": 0.8,
    "growth": 0.75,
    "boost": 0.8,
    "boosts": 0.8,
    "rebound": 0.8,
    "recovery": 0.75,
    "target raised": 1.1,
    "accumulate": 0.85,
    "fii buying": 0.95,
    "dii buying": 0.85,
    "approval": 0.8,
    "partnership": 0.7,
}

BEARISH_TERMS: dict[str, float] = {
    "fall": 0.8,
    "falls": 0.8,
    "drop": 0.85,
    "drops": 0.85,
    "slump": 1.0,
    "slumps": 1.0,
    "plunge": 1.1,
    "plunges": 1.1,
    "tumble": 1.0,
    "crash": 1.1,
    "decline": 0.8,
    "declines": 0.8,
    "loss": 0.9,
    "losses": 0.9,
    "downgrade": 1.05,
    "downgraded": 1.05,
    "sell": 0.85,
    "bearish": 1.0,
    "weak": 0.8,
    "miss": 0.9,
    "misses": 0.9,
    "cut": 0.85,
    "cuts": 0.85,
    "probe": 0.95,
    "penalty": 1.0,
    "fine": 0.85,
    "lawsuit": 1.0,
    "debt": 0.65,
    "default": 1.1,
    "selloff": 1.0,
    "breakdown": 1.0,
    "warning": 0.9,
    "pressure": 0.65,
    "drag": 0.7,
    "concern": 0.7,
    "concerns": 0.7,
    "low": 0.55,
    "target cut": 1.1,
    "underperform": 0.95,
    "fii selling": 0.95,
}

NEGATIONS = {"not", "no", "never", "despite", "halts", "ends", "avoids"}

GENERIC_PAGE_PREFIXES = (
    "share price today",
    "stock price today",
    "live share price",
    "share price live",
)


def _score_headline(title: str) -> tuple[str, float, list[str]]:
    clean = re.sub(r"[^a-z0-9\s]", " ", title.lower())
    words = clean.split()
    score = 0.0
    cues: list[str] = []

    for phrase, weight in BULLISH_TERMS.items():
        if " " in phrase and phrase in clean:
            score += weight
            cues.append(f"+{phrase}")
    for phrase, weight in BEARISH_TERMS.items():
        if " " in phrase and phrase in clean:
            score -= weight
            cues.append(f"-{phrase}")

    for idx, word in enumerate(words):
        prev_neg = idx > 0 and words[idx - 1] in NEGATIONS
        if word in BULLISH_TERMS:
            delta = -BULLISH_TERMS[word] * 0.7 if prev_neg else BULLISH_TERMS[word]
            score += delta
            cues.append(("-" if prev_neg else "+") + word)
        elif word in BEARISH_TERMS:
            delta = BEARISH_TERMS[word] * 0.65 if prev_neg else -BEARISH_TERMS[word]
            score += delta
            cues.append(("+" if prev_neg else "-") + word)

    norm = max(-1.0, min(1.0, score / 2.2))
    if norm >= 0.2:
        sentiment = "Bullish"
    elif norm <= -0.2:
        sentiment = "Bearish"
    else:
        sentiment = "Neutral"
    return sentiment, round(norm, 2), cues[:4]


def _parse_rss_items(xml_text: str) -> list[dict[str, Any]]:
    root = ET.fromstring(xml_text)
    items: list[dict[str, Any]] = []
    for node in root.findall(".//item"):
        raw_title = html.unescape((node.findtext("title") or "").strip())
        if not raw_title:
            continue
        source_el = node.find("source")
        source_name = (source_el.text or "").strip() if source_el is not None else ""
        title = raw_title
        if not source_name and " - " in raw_title:
            parts = raw_title.rsplit(" - ", 1)
            if len(parts[1]) <= 40:
                title, source_name = parts[0].strip(), parts[1].strip()
        elif source_name and title.endswith(f" - {source_name}"):
            title = title[: -len(f" - {source_name}")].strip()

        link = (node.findtext("link") or "").strip()
        pub_raw = (node.findtext("pubDate") or "").strip()
        pub_ts = 0
        pub_label = "Recent"
        if pub_raw:
            try:
                dt = email.utils.parsedate_to_datetime(pub_raw)
                if dt.tzinfo is None:
                    dt = dt.replace(tzinfo=timezone.utc)
                dt_ist = dt.astimezone(IST)
                pub_ts = int(dt_ist.timestamp())
                pub_label = dt_ist.strftime("%d %b, %H:%M IST")
            except Exception:
                pub_label = pub_raw[:22]

        low_t = title.lower()
        is_generic = any(p in low_t for p in GENERIC_PAGE_PREFIXES)
        sentiment, score, cues = _score_headline(title)
        items.append(
            {
                "title": title,
                "source": source_name or "Market Wire",
                "url": link,
                "published_at": pub_label,
                "pub_ts": pub_ts,
                "sentiment": sentiment,
                "score": score,
                "cues": cues,
                "_generic": is_generic,
            }
        )
    return items


async def fetch_stock_news(
    client: httpx.AsyncClient,
    meta: StockMeta,
    limit: int = 8,
    refresh: bool = False,
) -> dict[str, Any]:
    """Fetch recent Indian market news via RSS and compute headline sentiment in pure Python."""
    cache_key = f"news:{meta.symbol}"
    if not refresh:
        cached = news_cache.get(cache_key)
        if cached is not None:
            return cached

    if meta.is_index:
        query = f'"{meta.name}" OR "{meta.symbol}" India stock market news'
    else:
        clean_name = (
            meta.name.replace(" Limited", "")
            .replace(" Ltd", "")
            .replace(" (CV)", "")
            .strip()
        )
        query = f'"{clean_name}" OR "{meta.symbol}" share news India'

    articles: list[dict[str, Any]] = []
    feed_status = "connected"
    try:
        resp = await client.get(
            GOOGLE_NEWS_RSS_URL.format(query=quote_plus(query)),
            headers={"User-Agent": USER_AGENT},
            timeout=8.0,
        )
        if resp.status_code == 200 and resp.text:
            articles = _parse_rss_items(resp.text)
    except Exception:
        feed_status = "degraded"

    if not articles:
        try:
            resp = await client.get(
                YAHOO_NEWS_RSS_URL.format(symbol=quote_plus(meta.yahoo_symbol)),
                headers={"User-Agent": USER_AGENT},
                timeout=8.0,
            )
            if resp.status_code == 200 and resp.text:
                articles = _parse_rss_items(resp.text)
                feed_status = "connected"
        except Exception:
            pass

    # Prefer catalyst/event headlines over generic price-quote tracker pages, then sort newest first.
    seen_titles: set[str] = set()
    curated: list[dict[str, Any]] = []
    for item in sorted(articles, key=lambda x: (x["_generic"], -x["pub_ts"])):
        key = re.sub(r"[^a-z0-9]", "", item["title"].lower())[:48]
        if key in seen_titles:
            continue
        seen_titles.add(key)
        cleaned = {k: v for k, v in item.items() if k != "_generic"}
        curated.append(cleaned)
        if len(curated) >= limit:
            break

    bull_cnt = sum(1 for a in curated if a["sentiment"] == "Bullish")
    bear_cnt = sum(1 for a in curated if a["sentiment"] == "Bearish")
    neut_cnt = sum(1 for a in curated if a["sentiment"] == "Neutral")

    if curated:
        avg_score = statistics.mean(a["score"] for a in curated)
        # Weight non-neutral sentiment slightly higher so clear catalysts stand out.
        directional = [a["score"] for a in curated if abs(a["score"]) >= 0.2]
        if directional:
            avg_score = 0.65 * statistics.mean(directional) + 0.35 * avg_score
        news_score = round(avg_score * 100.0, 1)
    else:
        news_score = 0.0

    if news_score >= 16:
        news_bias = "Bullish"
    elif news_score <= -16:
        news_bias = "Bearish"
    else:
        news_bias = "Neutral"

    if curated:
        top_title = curated[0]["title"]
        summary = (
            f"{bull_cnt} bullish, {bear_cnt} bearish, {neut_cnt} neutral headlines scanned. "
            f"Latest: \"{top_title}\""
        )
    else:
        summary = f"No recent RSS catalysts found for {meta.symbol}; relying on chart structure."

    payload = {
        "status": feed_status,
        "bias": news_bias,
        "score": news_score,
        "bullish_count": bull_cnt,
        "bearish_count": bear_cnt,
        "neutral_count": neut_cnt,
        "summary": summary,
        "articles": curated,
    }
    news_cache.set(cache_key, payload)
    return payload


def _calc_atr(bars: list[dict[str, Any]], period: int = 14) -> float:
    if len(bars) < 2:
        return (bars[0]["high"] - bars[0]["low"]) if bars else 1.0
    trs: list[float] = []
    for i in range(1, len(bars)):
        h, l, pc = bars[i]["high"], bars[i]["low"], bars[i - 1]["close"]
        trs.append(max(h - l, abs(h - pc), abs(l - pc)))
    recent = trs[-period:] if len(trs) >= period else trs
    atr = statistics.mean(recent) if recent else 1.0
    return max(atr, 0.01)


def _scan_order_blocks_for_tf(
    bars: list[dict[str, Any]],
    tf_label: str,
    current_price: float,
) -> list[dict[str, Any]]:
    """Detect institutional Bullish (Demand) and Bearish (Supply) Order Blocks from OHLCV candles."""
    if len(bars) < 6:
        return []
    ordered = sorted(bars, key=lambda b: b["ts"])
    atr = _calc_atr(ordered, period=14)
    avg_vol = statistics.mean([b["volume"] for b in ordered if b.get("volume", 0) > 0] or [1.0])
    blocks: list[dict[str, Any]] = []

    for i in range(1, len(ordered) - 2):
        candle = ordered[i]
        c_open, c_close = candle["open"], candle["close"]
        c_high, c_low = candle["high"], candle["low"]
        is_red = c_close <= c_open
        is_green = c_close >= c_open

        look = ordered[i + 1 : min(len(ordered), i + 4)]
        max_close_after = max(b["close"] for b in look)
        min_close_after = min(b["close"] for b in look)
        max_high_after = max(b["high"] for b in look)
        min_low_after = min(b["low"] for b in look)
        follow_vol = max((b.get("volume", 0) for b in look), default=0)
        vol_mult = round(follow_vol / avg_vol, 2) if avg_vol > 0 and follow_vol > 0 else 1.0

        # Bullish Order Block: last down/indecision candle before strong upward displacement.
        up_displacement = max_close_after - c_high
        up_pct = ((max_high_after - c_low) / c_low * 100.0) if c_low > 0 else 0.0
        if is_red and up_displacement >= 0.9 * atr and max_high_after > ordered[i - 1]["high"]:
            zone_low = round(c_low, 2)
            zone_high = round(max(c_open, c_close, (c_high + c_open) * 0.5), 2)
            if zone_high <= zone_low:
                zone_high = round(c_high, 2)
            subsequent = ordered[i + 2 :]
            broken = any(b["close"] < zone_low for b in subsequent)
            testing = zone_low <= current_price <= zone_high * 1.006
            status = "Mitigated" if broken else ("Testing" if testing else "Fresh")
            mid = round((zone_low + zone_high) * 0.5, 2)
            dist_pct = round(((current_price - mid) / current_price) * 100.0, 2) if current_price else 0.0
            strength_score = round((up_displacement / atr) * (1.2 if status == "Fresh" else 0.7), 2)
            blocks.append(
                {
                    "type": "bullish",
                    "label": f"{tf_label} Bullish Order Block",
                    "timeframe": tf_label,
                    "zone_low": zone_low,
                    "zone_high": zone_high,
                    "midpoint": mid,
                    "formed_at": candle.get("label_ist") or candle.get("time_ist") or "",
                    "impulse_pct": round(up_pct, 2),
                    "vol_multiple": vol_mult,
                    "status": status,
                    "distance_pct": dist_pct,
                    "strength": "Strong" if strength_score >= 1.8 else "Moderate",
                    "_rank": (2 if status == "Testing" else 1 if status == "Fresh" else 0, strength_score),
                    "reason": (
                        f"Institutional demand candle on {tf_label} before +{round(up_pct, 1)}% "
                        f"displacement{' (' + str(vol_mult) + 'x vol)' if vol_mult > 1.2 else ''}."
                    ),
                }
            )

        # Bearish Order Block: last up candle before sharp downward displacement.
        down_displacement = c_low - min_close_after
        down_pct = ((c_high - min_low_after) / c_high * 100.0) if c_high > 0 else 0.0
        if is_green and down_displacement >= 0.9 * atr and min_low_after < ordered[i - 1]["low"]:
            zone_low = round(min(c_open, c_close, (c_low + c_open) * 0.5), 2)
            zone_high = round(c_high, 2)
            if zone_low >= zone_high:
                zone_low = round(c_low, 2)
            subsequent = ordered[i + 2 :]
            broken = any(b["close"] > zone_high for b in subsequent)
            testing = zone_low * 0.994 <= current_price <= zone_high
            status = "Mitigated" if broken else ("Testing" if testing else "Fresh")
            mid = round((zone_low + zone_high) * 0.5, 2)
            dist_pct = round(((mid - current_price) / current_price) * 100.0, 2) if current_price else 0.0
            strength_score = round((down_displacement / atr) * (1.2 if status == "Fresh" else 0.7), 2)
            blocks.append(
                {
                    "type": "bearish",
                    "label": f"{tf_label} Bearish Order Block",
                    "timeframe": tf_label,
                    "zone_low": zone_low,
                    "zone_high": zone_high,
                    "midpoint": mid,
                    "formed_at": candle.get("label_ist") or candle.get("time_ist") or "",
                    "impulse_pct": round(down_pct, 2),
                    "vol_multiple": vol_mult,
                    "status": status,
                    "distance_pct": dist_pct,
                    "strength": "Strong" if strength_score >= 1.8 else "Moderate",
                    "_rank": (2 if status == "Testing" else 1 if status == "Fresh" else 0, strength_score),
                    "reason": (
                        f"Institutional supply origin on {tf_label} before -{round(down_pct, 1)}% "
                        f"selloff{' (' + str(vol_mult) + 'x vol)' if vol_mult > 1.2 else ''}."
                    ),
                }
            )

    return blocks


def detect_order_blocks(
    daily_bars: list[dict[str, Any]],
    swing_bars: list[dict[str, Any]],
    intraday_bars: list[dict[str, Any]],
    current_price: float,
) -> dict[str, Any]:
    """Identify top fresh/testing Bullish & Bearish Order Blocks across 1D, 30m, and 5m."""
    raw: list[dict[str, Any]] = []
    raw.extend(_scan_order_blocks_for_tf(daily_bars[-120:], "1D", current_price))
    raw.extend(_scan_order_blocks_for_tf(swing_bars[-120:], "30m", current_price))
    raw.extend(_scan_order_blocks_for_tf(intraday_bars[-120:], "5m", current_price))

    # Deduplicate overlapping zones of the same polarity within 0.45% price proximity.
    def _dedup(cands: list[dict[str, Any]], want_below: bool) -> list[dict[str, Any]]:
        filtered = [b for b in cands if b["status"] != "Mitigated"]
        if want_below:
            filtered = [b for b in filtered if b["zone_low"] <= current_price * 1.008]
            filtered.sort(key=lambda b: (0 if b["status"] == "Testing" else 1, abs(current_price - b["zone_high"])))
        else:
            filtered = [b for b in filtered if b["zone_high"] >= current_price * 0.992]
            filtered.sort(key=lambda b: (0 if b["status"] == "Testing" else 1, abs(b["zone_low"] - current_price)))

        kept: list[dict[str, Any]] = []
        for b in filtered:
            if any(abs(b["midpoint"] - k["midpoint"]) / max(current_price, 1.0) < 0.0045 for k in kept):
                continue
            kept.append({k: v for k, v in b.items() if k != "_rank"})
            if len(kept) >= 3:
                break
        return kept

    bullish_blocks = _dedup([b for b in raw if b["type"] == "bullish"], want_below=True)
    bearish_blocks = _dedup([b for b in raw if b["type"] == "bearish"], want_below=False)

    return {
        "bullish_blocks": bullish_blocks,
        "bearish_blocks": bearish_blocks,
        "nearest_demand": bullish_blocks[0] if bullish_blocks else None,
        "nearest_supply": bearish_blocks[0] if bearish_blocks else None,
    }


def detect_support_resistance(
    daily_bars: list[dict[str, Any]],
    swing_bars: list[dict[str, Any]],
    intraday_bars: list[dict[str, Any]],
    current_price: float,
    day_high: float,
    day_low: float,
    prev_close: float,
) -> dict[str, Any]:
    """Compute clustered multi-timeframe swing Support & Resistance + Classical Floor Pivots."""
    candidates: list[dict[str, Any]] = []

    def _add_pivots(bars: list[dict[str, Any]], lookback: int, weight: float, tag: str) -> None:
        if len(bars) < lookback * 2 + 1:
            return
        ordered = sorted(bars, key=lambda b: b["ts"])
        for i in range(lookback, len(ordered) - lookback):
            h = ordered[i]["high"]
            l = ordered[i]["low"]
            window = ordered[i - lookback : i + lookback + 1]
            if h >= max(w["high"] for w in window):
                candidates.append({"price": h, "weight": weight, "source": f"{tag} Swing High", "kind": "resistance"})
            if l <= min(w["low"] for w in window):
                candidates.append({"price": l, "weight": weight, "source": f"{tag} Swing Low", "kind": "support"})

    _add_pivots(daily_bars[-180:], lookback=3, weight=3.0, tag="1D")
    _add_pivots(swing_bars[-150:], lookback=3, weight=2.0, tag="30m")
    _add_pivots(intraday_bars[-120:], lookback=4, weight=1.2, tag="5m")

    # Floor pivots from previous full daily bar (or today's range fallback).
    ref_bar = daily_bars[-2] if len(daily_bars) >= 2 else (daily_bars[-1] if daily_bars else None)
    ph = ref_bar["high"] if ref_bar else day_high
    pl = ref_bar["low"] if ref_bar else day_low
    pc = ref_bar["close"] if ref_bar else prev_close
    pp = round((ph + pl + pc) / 3.0, 2)
    r1 = round(2 * pp - pl, 2)
    s1 = round(2 * pp - ph, 2)
    r2 = round(pp + (ph - pl), 2)
    s2 = round(pp - (ph - pl), 2)

    if ph > 0:
        candidates.append({"price": round(ph, 2), "weight": 2.5, "source": "Prev Day High", "kind": "pivot"})
    if pl > 0:
        candidates.append({"price": round(pl, 2), "weight": 2.5, "source": "Prev Day Low", "kind": "pivot"})
    if day_high > 0:
        candidates.append({"price": round(day_high, 2), "weight": 2.0, "source": "Today High", "kind": "pivot"})
    if day_low > 0:
        candidates.append({"price": round(day_low, 2), "weight": 2.0, "source": "Today Low", "kind": "pivot"})

    # Cluster levels within 0.45% tolerance.
    tol = 0.0045
    clusters: list[dict[str, Any]] = []
    for cand in sorted(candidates, key=lambda x: x["price"]):
        p = cand["price"]
        if p <= 0:
            continue
        matched = None
        for cl in clusters:
            if abs(p - cl["price"]) / cl["price"] <= tol:
                matched = cl
                break
        if matched is None:
            clusters.append(
                {
                    "prices": [p],
                    "price": p,
                    "score": cand["weight"],
                    "touches": 1,
                    "sources": [cand["source"]],
                }
            )
        else:
            matched["prices"].append(p)
            matched["price"] = statistics.mean(matched["prices"])
            matched["score"] += cand["weight"]
            matched["touches"] += 1
            if cand["source"] not in matched["sources"]:
                matched["sources"].append(cand["source"])

    supports_raw: list[dict[str, Any]] = []
    resistances_raw: list[dict[str, Any]] = []

    for cl in clusters:
        lvl = round(cl["price"], 2)
        dist_pct = round(((lvl - current_price) / current_price) * 100.0, 2) if current_price else 0.0
        strength = "Strong" if cl["score"] >= 5.0 or cl["touches"] >= 3 else ("Moderate" if cl["score"] >= 2.5 else "Minor")
        item = {
            "price": lvl,
            "touches": cl["touches"],
            "score": round(cl["score"], 1),
            "strength": strength,
            "source": " · ".join(cl["sources"][:2]),
            "distance_pct": dist_pct,
        }
        if lvl < current_price * 0.9985:
            supports_raw.append(item)
        elif lvl > current_price * 1.0015:
            resistances_raw.append(item)

    supports = sorted(supports_raw, key=lambda x: current_price - x["price"])[:4]
    resistances = sorted(resistances_raw, key=lambda x: x["price"] - current_price)[:4]

    for idx, item in enumerate(supports, start=1):
        item["tag"] = f"S{idx}"
    for idx, item in enumerate(resistances, start=1):
        item["tag"] = f"R{idx}"

    if not supports and s1 > 0:
        supports.append(
            {
                "tag": "S1",
                "price": s1,
                "touches": 1,
                "score": 2.0,
                "strength": "Moderate",
                "source": "Floor Pivot S1",
                "distance_pct": round(((s1 - current_price) / max(current_price, 1.0)) * 100.0, 2),
            }
        )
    if not resistances and r1 > 0:
        resistances.append(
            {
                "tag": "R1",
                "price": r1,
                "touches": 1,
                "score": 2.0,
                "strength": "Moderate",
                "source": "Floor Pivot R1",
                "distance_pct": round(((r1 - current_price) / max(current_price, 1.0)) * 100.0, 2),
            }
        )

    return {
        "pivot_point": pp,
        "floor_pivots": {"pp": pp, "r1": r1, "r2": r2, "s1": s1, "s2": s2},
        "supports": supports,
        "resistances": resistances,
        "nearest_support": supports[0] if supports else None,
        "nearest_resistance": resistances[0] if resistances else None,
    }


def build_stock_prediction(
    stock: dict[str, Any],
    order_blocks: dict[str, Any],
    sr_data: dict[str, Any],
    news_data: dict[str, Any],
) -> dict[str, Any]:
    """Synthesize Price Prediction from News Sentiment, Order Blocks, Support/Resistance & Trend."""
    ltp = float(stock["ltp"] or 0.0)
    atr = max(float(stock["volatility"]["atr"] or ltp * 0.015), ltp * 0.005, 0.5)

    nearest_ob_bull = order_blocks.get("nearest_demand")
    nearest_ob_bear = order_blocks.get("nearest_supply")
    s1 = sr_data.get("nearest_support")
    s2 = sr_data["supports"][1] if len(sr_data.get("supports", [])) > 1 else None
    r1 = sr_data.get("nearest_resistance")
    r2 = sr_data["resistances"][1] if len(sr_data.get("resistances", [])) > 1 else None

    # 1. Order Block score (-25 to +25)
    ob_score = 0.0
    if nearest_ob_bull and nearest_ob_bear:
        d_bull = abs(ltp - nearest_ob_bull["zone_high"]) / max(ltp, 1.0)
        d_bear = abs(nearest_ob_bear["zone_low"] - ltp) / max(ltp, 1.0)
        if nearest_ob_bull["status"] == "Testing" or d_bull < 0.012:
            ob_score = 22.0
            ob_note = f"Price is near/inside {nearest_ob_bull['label']} (₹{nearest_ob_bull['zone_low']}–₹{nearest_ob_bull['zone_high']})."
        elif nearest_ob_bear["status"] == "Testing" or d_bear < 0.010:
            ob_score = -20.0
            ob_note = f"Price faces fresh supply at {nearest_ob_bear['label']} (₹{nearest_ob_bear['zone_low']}–₹{nearest_ob_bear['zone_high']})."
        elif d_bull < d_bear:
            ob_score = 12.0
            ob_note = f"Closer to demand OB (₹{nearest_ob_bull['zone_low']}–₹{nearest_ob_bull['zone_high']}) than overhead supply."
        else:
            ob_score = -10.0
            ob_note = f"Closer to bearish supply OB (₹{nearest_ob_bear['zone_low']}–₹{nearest_ob_bear['zone_high']})."
    elif nearest_ob_bull:
        ob_score = 16.0
        ob_note = f"Active bullish demand block detected below at ₹{nearest_ob_bull['zone_low']}–₹{nearest_ob_bull['zone_high']}."
    elif nearest_ob_bear:
        ob_score = -16.0
        ob_note = f"Overhead bearish supply block at ₹{nearest_ob_bear['zone_low']}–₹{nearest_ob_bear['zone_high']}."
    else:
        ob_note = "No unmitigated order block detected nearby; awaiting fresh displacement."

    # 2. Support / Resistance structure score (-25 to +25)
    sr_score = 0.0
    if s1 and r1:
        downside = max(0.01, ltp - s1["price"])
        upside = max(0.01, r1["price"] - ltp)
        room_ratio = upside / downside
        if room_ratio >= 1.5:
            sr_score = 20.0
            sr_note = f"Strong reward room: Support S1 at ₹{s1['price']} vs Resistance R1 at ₹{r1['price']} ({round(room_ratio, 1)}x upside room)."
        elif room_ratio <= 0.65:
            sr_score = -18.0
            sr_note = f"Tight against resistance R1 ₹{r1['price']}; pullback toward Support S1 ₹{s1['price']} gives safer R:R."
        else:
            sr_score = 4.0
            sr_note = f"Mid-range between Support ₹{s1['price']} ({s1['source']}) and Resistance ₹{r1['price']} ({r1['source']})."
    elif s1:
        sr_score = 12.0
        sr_note = f"Trading above immediate Support ₹{s1['price']} with clear upside."
    elif r1:
        sr_score = -12.0
        sr_note = f"Approaching key Resistance at ₹{r1['price']}."
    else:
        sr_note = "Price near multi-timeframe equilibrium."

    # 3. News sentiment score (-20 to +20)
    raw_news_score = float(news_data.get("score") or 0.0)
    news_weight = round(max(-20.0, min(20.0, raw_news_score * 0.2)), 1)
    news_bias = news_data.get("bias", "Neutral")
    news_note = news_data.get("summary") or "Headline flow neutral."

    # 4. Technical trend + Groww/Kite orderbook flow (-30 to +30)
    tech_score_raw = float(stock["technicals"]["score"] or 0.0)
    bp = stock["technicals"].get("buy_pressure_pct")
    flow_bonus = ((bp - 50.0) / 50.0) * 10.0 if bp is not None else 0.0
    trend_score = round(max(-30.0, min(30.0, tech_score_raw * 20.0 + flow_bonus)), 1)
    trend_note = (
        f"Technical rating '{stock['technicals']['signal']}', day change {stock['change_pct']:+.2f}%"
        + (f", orderbook buy pressure {bp:.1f}%." if bp is not None else ".")
    )

    total_score = round(max(-100.0, min(100.0, ob_score + sr_score + news_weight + trend_score)), 1)
    confidence = int(min(92, max(48, round(52 + abs(total_score) * 0.45))))

    if total_score >= 22:
        verdict = "Bullish Prediction"
        if ob_score > 0 and nearest_ob_bull and ltp > nearest_ob_bull["zone_high"] * 1.008:
            action_call = "BUY ON DIP"
        else:
            action_call = "BUY ZONE"
    elif total_score <= -22:
        verdict = "Bearish Prediction"
        action_call = "BEARISH / AVOID LONGS"
    elif ob_score < -12 or sr_score < -12:
        verdict = "Wait for Pullback"
        action_call = "WAIT FOR SUPPORT"
    else:
        verdict = "Sideways / Rangebound"
        action_call = "RANGE PLAY"

    # Compute structural Entry, SL & Target 1 / Target 2 anchored to Order Blocks & S/R levels.
    if total_score >= -10:
        # Prefer structural pullback to Bullish Order Block high or Support S1 if nearby, otherwise shallow dip.
        cand_entries: list[tuple[float, str]] = []
        if nearest_ob_bull and ltp * 0.94 <= nearest_ob_bull["zone_high"] <= ltp * 1.004:
            cand_entries.append((nearest_ob_bull["zone_high"], nearest_ob_bull["label"]))
        if s1 and ltp * 0.94 <= s1["price"] <= ltp * 1.002:
            cand_entries.append((s1["price"], f"Support {s1['tag']} ({s1['source']})"))

        if cand_entries:
            best_entry, entry_src = max(cand_entries, key=lambda x: x[0])
            entry_high = round(min(ltp, best_entry * 1.002), 2)
            entry_low = round(
                max(
                    nearest_ob_bull["zone_low"] if nearest_ob_bull else best_entry * 0.992,
                    best_entry * 0.993,
                ),
                2,
            )
            entry_reason = f"Anchored at {entry_src} instead of chasing market price ₹{ltp:,.2f}."
        else:
            best_entry = round(ltp - 0.35 * atr, 2)
            entry_low = round(ltp - 0.6 * atr, 2)
            entry_high = round(ltp - 0.2 * atr, 2)
            entry_reason = "Calculated on 0.35x ATR pullback below spot for controlled risk."

        ideal_entry = round((entry_low + entry_high) * 0.5, 2)
        sl_anchor = nearest_ob_bull["zone_low"] if nearest_ob_bull and nearest_ob_bull["zone_low"] < entry_low else (
            s1["price"] if s1 and s1["price"] < entry_low else entry_low - 0.6 * atr
        )
        stop_loss = round(min(entry_low * 0.994, sl_anchor - 0.25 * atr), 2)
        sl_reason = "Below Bullish Order Block / Key Support invalidation."

        t1_candidates = [
            x["price"] if "price" in x else x["zone_low"]
            for x in [r1, nearest_ob_bear]
            if x and (x.get("price") or x.get("zone_low", 0)) > ideal_entry * 1.006
        ]
        target_1 = round(min(t1_candidates) if t1_candidates else ideal_entry + 1.4 * atr, 2)
        t2_candidates = [
            r2["price"] if r2 else 0.0,
            nearest_ob_bear["zone_high"] if nearest_ob_bear else 0.0,
        ]
        valid_t2 = [p for p in t2_candidates if p > target_1 * 1.005]
        target_2 = round(min(valid_t2) if valid_t2 else target_1 + max(atr, target_1 - ideal_entry), 2)
        t1_reason = "Nearest Resistance / Bearish Supply test."
        t2_reason = "Secondary breakout Resistance target."
        risk = max(0.01, ideal_entry - stop_loss)
        reward = max(0.01, target_1 - ideal_entry)
    else:
        # Bearish structure: Short/Rejection anchored near Bearish OB / Resistance R1
        best_entry = round(
            nearest_ob_bear["zone_low"]
            if nearest_ob_bear and nearest_ob_bear["zone_low"] <= ltp * 1.04
            else (r1["price"] if r1 and r1["price"] <= ltp * 1.04 else ltp + 0.3 * atr),
            2,
        )
        entry_low = round(best_entry * 0.996, 2)
        entry_high = round(
            nearest_ob_bear["zone_high"] if nearest_ob_bear else best_entry * 1.004,
            2,
        )
        ideal_entry = round((entry_low + entry_high) * 0.5, 2)
        entry_reason = "Supply rejection zone near Bearish Order Block / Resistance."
        stop_loss = round(max(entry_high * 1.006, (r1["price"] if r1 else entry_high) + 0.4 * atr), 2)
        sl_reason = "Above Bearish Order Block / Resistance invalidation."
        target_1 = round(
            s1["price"] if s1 and s1["price"] < ideal_entry * 0.994 else ideal_entry - 1.3 * atr,
            2,
        )
        target_2 = round(
            s2["price"] if s2 and s2["price"] < target_1 * 0.994 else target_1 - max(atr, ideal_entry - target_1),
            2,
        )
        t1_reason = "Downside target into Support S1 / Demand."
        t2_reason = "Extended Support S2 liquidity zone."
        risk = max(0.01, stop_loss - ideal_entry)
        reward = max(0.01, ideal_entry - target_1)

    rr = round(reward / risk, 2)

    return {
        "verdict": verdict,
        "action_call": action_call,
        "bias_score": total_score,
        "confidence_pct": confidence,
        "ideal_entry": ideal_entry,
        "entry_zone_low": entry_low,
        "entry_zone_high": entry_high,
        "entry_reason": entry_reason,
        "stop_loss": stop_loss,
        "sl_reason": sl_reason,
        "target_1": target_1,
        "target_2": target_2,
        "t1_reason": t1_reason,
        "t2_reason": t2_reason,
        "risk_reward": f"1 : {rr}",
        "factors": [
            {
                "name": "News Sentiment",
                "signal": news_bias,
                "score": news_weight,
                "max_score": 20,
                "explanation": news_note,
            },
            {
                "name": "Order Blocks",
                "signal": "Bullish" if ob_score > 3 else ("Bearish" if ob_score < -3 else "Neutral"),
                "score": ob_score,
                "max_score": 25,
                "explanation": ob_note,
            },
            {
                "name": "Support & Resistance",
                "signal": "Bullish" if sr_score > 3 else ("Bearish" if sr_score < -3 else "Neutral"),
                "score": sr_score,
                "max_score": 25,
                "explanation": sr_note,
            },
            {
                "name": "Trend & Orderflow",
                "signal": "Bullish" if trend_score > 3 else ("Bearish" if trend_score < -3 else "Neutral"),
                "score": trend_score,
                "max_score": 30,
                "explanation": trend_note,
            },
        ],
    }
