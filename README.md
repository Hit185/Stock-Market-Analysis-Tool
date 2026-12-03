# TradePulse India (100% Pure Python)

Live NSE & BSE SENSEX trading intelligence and option-chain analytics platform built **entirely in Python** (`Dash`, `Plotly`, `Dash Bootstrap Components`, and `httpx`).

## Tracked Default Symbols
- `NIFTY` — Nifty 50 Index
- `HDFCBANK` — HDFC Bank Limited
- `SBIN` — State Bank of India
- `TATASTEEL` — Tata Steel Limited
- `TMCV` — Tata Motors Limited (Commercial Vehicles)
- `TMPV` — Tata Motors Passenger Vehicles Limited
- `RPOWER` — Reliance Power Limited

*(Plus dynamic `+ Track` support for any NSE stock symbol, and live Option Chain support for `SENSEX`, `NIFTY`, `BANKNIFTY`, and NSE F&O stocks.)*

## Features
- **1-Second Live Auto-Refresh (`Live 1s`)**: Non-overlapping 1-second updates across stocks, charts, and option chains.
- **Click-on-Stock-Name Chart Modal**: Click any stock name to open interactive `1m`, `5m`, `30m`, and `1D` Plotly Candlestick + Volume charts and 5-day volatility history.
- **2+ Stock Comparison Studio**: Compare 2 or more stocks on a normalized `% Return` overlay chart (`1m`, `5m`, `30m`, `1D`) and side-by-side metrics table.
- **Price Action, Day High/Low, Volatility & Peak Trader Time**: Highlights Strongest Mover, Most Bearish, Highest Volatility, Most Active Stock (volume & ₹ turnover), exact Peak IST timestamps, and a 15-min Cross-Stock Activity Heatmap.
- **Live BSE SENSEX & NSE Option Chain + Big-Buyer Option Buying Predictor**: Connects directly to NSE India and Groww BSE Derivatives feeds, locating structural Big-Buyer Demand Zones (`WAIT FOR DIP` / `IN BUY ZONE`), **Stop Loss**, and **Target 1, Target 2, Target 3**.

## Run Locally
```powershell
python run.py
```
Then open `http://127.0.0.1:8000` in your browser.
