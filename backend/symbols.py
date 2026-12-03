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

WATCHLIST_BY_SYMBOL: dict[str, StockMeta] = {item.symbol: item for item in DEFAULT_WATCHLIST}

SYMBOL_ALIASES: dict[str, str] = {
    "TATAMOTORS": "TMPV",
    "NIFTY50": "NIFTY",
    "NIFTY 50": "NIFTY",
    "^NSEI": "NIFTY",
    "RELIANCEPOWER": "RPOWER",
    "HDFC": "HDFCBANK",
    "SBI": "SBIN",
}


def resolve_symbol_meta(raw_symbol: str, display_name: str | None = None) -> StockMeta:
    """Normalize a user-provided symbol or alias into platform-specific identifiers."""
    clean = raw_symbol.strip().upper().replace("NSE:", "").replace(".NS", "")
    clean = SYMBOL_ALIASES.get(clean, clean)
    if clean in WATCHLIST_BY_SYMBOL:
        return WATCHLIST_BY_SYMBOL[clean]
    return StockMeta(
        symbol=clean,
        name=display_name or clean,
        sector="NSE Equity",
    )
