# TradePulse India

Clean, real-time Indian Stock, Benchmark Index & Option-Buying Analytics Platform.

## Architecture
- **100% Pure Python Backend** ([backend/](file:///c:/stock%20market%20analysis/backend/main.py)): FastAPI JSON API, TradingView India Scanner, Groww Live Price/Option Chain, NSE India Direct (`allIndices` & `option-chain-v3`), Yahoo/Groww multi-timeframe OHLCV, optional Zerodha Kite v3, plus **Google News RSS sentiment**, **Order Block detection**, **Support & Resistance clustering**, and **Big-Buyer Option Demand Zone** analysis.
- **Modern Web UI** ([frontend/](file:///c:/stock%20market%20analysis/frontend/src/App.tsx)): React + TypeScript + Tailwind CSS + TradingView Lightweight Charts featuring warm Daylight Paper (Light) and Obsidian (Dark) themes, dedicated pages for **Stocks**, **Indexes**, **Option Predictor**, and **Stock Detail Prediction** with `1s` live updates.

## Quick Start

### 1. Run Pure Python Server (serves API + compiled UI on port 8000)
```powershell
pip install -r requirements.txt
python run.py
```
Open **http://127.0.0.1:8000** in your browser.

### 2. Frontend Development Mode (Optional)
```powershell
cd frontend
npm.cmd install
npm.cmd run build
```

## Tests
```powershell
python -m pytest backend/tests -v
```
