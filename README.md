# TradePulse India

Interactive NSE trader intelligence dashboard combining live data from **TradingView**, **Groww**, **NSE/Yahoo 5-minute intraday feeds**, and optional **Zerodha Kite Connect v3** credentials.

## Tracked Default Symbols
- `NIFTY` — Nifty 50 Index
- `HDFCBANK` — HDFC Bank Limited
- `SBIN` — State Bank of India
- `TATASTEEL` — Tata Steel Limited
- `TMCV` — Tata Motors Limited (Commercial Vehicles)
- `TMPV` — Tata Motors Passenger Vehicles Limited
- `RPOWER` — Reliance Power Limited

*(Plus dynamic "+ Track" support for any NSE stock symbol such as `RELIANCE`, `TCS`, `INFY`, `ICICIBANK`.)*

## Features
- **Previous Day Price Comparison**: LTP, Previous Close, Opening Gap %, ₹ and % change.
- **Bullish & Bearish Movers Analysis**: Strongest relative movers, deepest bearish drops, TradingView technical ratings & RSI, and broader NSE Market Pulse top gainers/losers.
- **Day High / Low & Volatility**: Interactive Day Range slider, Daily/Weekly Volatility %, ATR, and 5-minute realized volatility.
- **Peak Trader Activity & Exact Time Windows**: Pinpoints which stock saw the heaviest volume & rupee turnover and **at what exact IST timestamp / 15-minute window** traders were most active, complete with a full `09:15–15:30 IST` heatmap.
- **Interactive Charts**: 5-minute Candlestick + Volume Histogram (`lightweight-charts`), TradingView Live Embedded Chart widget, and 5-day volatility history.

## Run Locally
```powershell
python run.py
```
Then open `http://127.0.0.1:8000` in your browser.
