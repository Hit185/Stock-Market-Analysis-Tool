"""NSE symbol registry and multi-platform ticker mapping."""

from dataclasses import dataclass


@dataclass(frozen=True)
class StockMeta:
    """Normalized symbol metadata across TradingView, Groww, Yahoo, and Zerodha."""

    symbol: str
    name: str
    sector: str
    is_index: bool = False
    tv_ticker: str = ""
    groww_symbol: str = ""
    yahoo_symbol: str = ""
    zerodha_symbol: str = ""

    def __post_init__(self) -> None:
        if not self.tv_ticker:
            object.__setattr__(self, "tv_ticker", f"NSE:{self.symbol}")
        if not self.groww_symbol:
            object.__setattr__(self, "groww_symbol", self.symbol)
        if not self.yahoo_symbol:
            object.__setattr__(self, "yahoo_symbol", f"{self.symbol}.NS")
        if not self.zerodha_symbol:
            object.__setattr__(self, "zerodha_symbol", f"NSE:{self.symbol}")


DEFAULT_WATCHLIST: tuple[StockMeta, ...] = (
    StockMeta(
        symbol="NIFTY",
        name="Nifty 50 Index",
        sector="Benchmark Index",
        is_index=True,
        tv_ticker="NSE:NIFTY",
        groww_symbol="NIFTY",
        yahoo_symbol="^NSEI",
        zerodha_symbol="NSE:NIFTY 50",
    ),
    StockMeta(
        symbol="HDFCBANK",
        name="HDFC Bank Limited",
        sector="Private Banking",
    ),
    StockMeta(
        symbol="SBIN",
        name="State Bank of India",
        sector="PSU Banking",
    ),
    StockMeta(
        symbol="TATASTEEL",
        name="Tata Steel Limited",
        sector="Metals & Steel",
    ),
    StockMeta(
        symbol="TMCV",
        name="Tata Motors Ltd (CV)",
        sector="Auto · Commercial",
    ),
    StockMeta(
        symbol="TMPV",
        name="Tata Motors PV Ltd",
        sector="Auto · PV & EV",
    ),
    StockMeta(
        symbol="RPOWER",
        name="Reliance Power Limited",
        sector="Power & Utilities",
    ),
)

INDEX_WATCHLIST: tuple[StockMeta, ...] = (
    StockMeta(
        symbol="NIFTY",
        name="Nifty 50",
        sector="NSE Benchmark",
        is_index=True,
        tv_ticker="NSE:NIFTY",
        groww_symbol="NIFTY",
        yahoo_symbol="^NSEI",
        zerodha_symbol="NSE:NIFTY 50",
    ),
    StockMeta(
        symbol="SENSEX",
        name="BSE Sensex 30",
        sector="BSE Benchmark",
        is_index=True,
        tv_ticker="BSE:SENSEX",
        groww_symbol="SENSEX",
        yahoo_symbol="^BSESN",
        zerodha_symbol="BSE:SENSEX",
    ),
    StockMeta(
        symbol="BANKNIFTY",
        name="Nifty Bank",
        sector="Banking Benchmark",
        is_index=True,
        tv_ticker="NSE:BANKNIFTY",
        groww_symbol="BANKNIFTY",
        yahoo_symbol="^NSEBANK",
        zerodha_symbol="NSE:NIFTY BANK",
    ),
    StockMeta(
        symbol="FINNIFTY",
        name="Nifty Fin Service",
        sector="Financials Benchmark",
        is_index=True,
        tv_ticker="NSE:CNXFINANCE",
        groww_symbol="FINNIFTY",
        yahoo_symbol="NIFTY_FIN_SERVICE.NS",
        zerodha_symbol="NSE:NIFTY FIN SERVICE",
    ),
    StockMeta(
        symbol="INDIAVIX",
        name="India VIX",
        sector="Volatility Index",
        is_index=True,
        tv_ticker="NSE:INDIAVIX",
        groww_symbol="INDIAVIX",
        yahoo_symbol="^INDIAVIX",
        zerodha_symbol="NSE:INDIA VIX",
    ),
)

WATCHLIST_BY_SYMBOL: dict[str, StockMeta] = {
    item.symbol: item for item in (*INDEX_WATCHLIST, *DEFAULT_WATCHLIST)
}

SYMBOL_ALIASES: dict[str, str] = {
    "TATAMOTORS": "TMPV",
    "NIFTY50": "NIFTY",
    "NIFTY 50": "NIFTY",
    "^NSEI": "NIFTY",
    "^BSESN": "SENSEX",
    "BSE:SENSEX": "SENSEX",
    "NIFTY BANK": "BANKNIFTY",
    "NIFTYBANK": "BANKNIFTY",
    "^NSEBANK": "BANKNIFTY",
    "CNXFINANCE": "FINNIFTY",
    "INDIA VIX": "INDIAVIX",
    "^INDIAVIX": "INDIAVIX",
    "RELIANCEPOWER": "RPOWER",
    "HDFC": "HDFCBANK",
    "SBI": "SBIN",
}


def resolve_symbol_meta(raw_symbol: str, display_name: str | None = None) -> StockMeta:
    """Normalize a user-provided symbol or alias into platform-specific identifiers."""
    clean = raw_symbol.strip().upper().replace("NSE:", "").replace("BSE:", "").replace(".NS", "")
    clean = SYMBOL_ALIASES.get(clean, clean)
    if clean in WATCHLIST_BY_SYMBOL:
        return WATCHLIST_BY_SYMBOL[clean]
    return StockMeta(
        symbol=clean,
        name=display_name or clean,
        sector="NSE Equity",
    )
