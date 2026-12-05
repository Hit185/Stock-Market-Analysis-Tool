import { useCallback, useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  ArrowDownRight,
  ArrowUpRight,
  Briefcase,
  Flame,
  Plus,
  Search,
  Sparkles,
  TrendingDown,
  TrendingUp,
} from "lucide-react";
import { getCharts } from "../api";
import { CompareChart } from "../components/CompareChart";
import type { ChartsResponse, DashboardResponse, Timeframe } from "../types";
import { fmtFixed, fmtInr, fmtSignedPct, fmtVolume } from "../utils/format";

interface Props {
  dashboard: DashboardResponse | null;
  symbols: string[];
  onAddSymbol: (sym: string) => void;
  onRemoveSymbol: (sym: string) => void;
  loading: boolean;
  liveEnabled: boolean;
  refreshNonce: number;
}

const TIMEFRAMES: Timeframe[] = ["1m", "5m", "30m", "1d"];
const QUICK_ADDS = ["RELIANCE", "TCS", "INFY", "ICICIBANK", "ADANIENT"];

export function StocksPage({
  dashboard,
  symbols,
  onAddSymbol,
  onRemoveSymbol,
  loading,
  refreshNonce,
}: Props) {
  const navigate = useNavigate();
  const [tickerInput, setTickerInput] = useState("");
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<"all" | "bullish" | "bearish" | "high_vol" | "most_active">("all");
  const [sortBy, setSortBy] = useState<"turnover_cr" | "change_pct" | "volatility" | "volume" | "ltp">(
    "turnover_cr"
  );
  const [compareList, setCompareList] = useState<string[]>(["HDFCBANK", "SBIN", "TATASTEEL"]);
  const [compareTf, setCompareTf] = useState<Timeframe>("5m");
  const [compareData, setCompareData] = useState<ChartsResponse | null>(null);

  const equities = useMemo(() => {
    const all = dashboard?.stocks || [];
    const stocksOnly = all.filter((s) => !s.is_index);
    return stocksOnly.length ? stocksOnly : all;
  }, [dashboard]);

  const summary = useMemo(() => {
    if (!equities.length) return null;
    const topGainer = [...equities].sort((a, b) => (b.change_pct ?? 0) - (a.change_pct ?? 0))[0];
    const topLoser = [...equities].sort((a, b) => (a.change_pct ?? 0) - (b.change_pct ?? 0))[0];
    const highVol = [...equities].sort(
      (a, b) => (b.volatility?.daily_pct ?? 0) - (a.volatility?.daily_pct ?? 0)
    )[0];
    const mostActive = [...equities].sort((a, b) => (b.volume ?? 0) - (a.volume ?? 0))[0];
    return { topGainer, topLoser, highVol, mostActive };
  }, [equities]);

  const filteredRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = equities.filter((s) => {
      if (q && !s.symbol.toLowerCase().includes(q) && !s.name.toLowerCase().includes(q)) return false;
      if (filter === "bullish" && (s.change_pct ?? 0) < 0 && (s.technicals?.score ?? 0) <= 0.1) return false;
      if (filter === "bearish" && (s.change_pct ?? 0) >= 0) return false;
      if (filter === "high_vol" && (s.volatility?.daily_pct ?? 0) < 2.0) return false;
      return true;
    });
    const activeSort = filter === "most_active" ? "volume" : sortBy;
    return [...list].sort((a, b) => {
      if (activeSort === "volatility") return (b.volatility?.daily_pct ?? 0) - (a.volatility?.daily_pct ?? 0);
      if (activeSort === "volume") return (b.volume ?? 0) - (a.volume ?? 0);
      if (activeSort === "ltp") return (b.ltp ?? 0) - (a.ltp ?? 0);
      if (activeSort === "change_pct") return (b.change_pct ?? 0) - (a.change_pct ?? 0);
      return (b.turnover_cr ?? 0) - (a.turnover_cr ?? 0);
    });
  }, [equities, search, filter, sortBy]);

  const compareKey = compareList.join(",");
  const fetchCompare = useCallback(
    async (signal?: AbortSignal) => {
      const valid = compareList.filter((c) => symbols.includes(c));
      const target = valid.length >= 2 ? valid : symbols.filter((s) => s !== "NIFTY").slice(0, 3);
      if (target.length < 2) return;
      const res = await getCharts(target, compareTf, false, signal);
      setCompareData(res);
    },
    [compareKey, compareTf, symbols]
  );

  // Load comparison chart cleanly on selection/timeframe/refresh (without spamming every 1s).
  useEffect(() => {
    const controller = new AbortController();
    fetchCompare(controller.signal).catch(() => {});
    return () => controller.abort();
  }, [fetchCompare, refreshNonce]);

  function toggleCompare(sym: string) {
    setCompareList((prev) => {
      if (prev.includes(sym)) {
        if (prev.length <= 2) return prev;
        return prev.filter((x) => x !== sym);
      }
      return [...prev, sym];
    });
  }

  function handleTrackSubmit(e: React.FormEvent) {
    e.preventDefault();
    const clean = tickerInput.trim().toUpperCase();
    if (!clean) return;
    onAddSymbol(clean);
    setTickerInput("");
  }

  const quickAddList = QUICK_ADDS.filter((q) => !symbols.includes(q));

  if (loading && !dashboard) {
    return (
      <div className="space-y-4 py-6">
        <div className="tp-card h-28 animate-pulse" />
        <div className="tp-card h-96 animate-pulse" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Page Title & Quick Search */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-extrabold tracking-tight">Equities Watchlist</h1>
          <p className="text-sm text-[var(--text-secondary)]">
            Live day change vs previous close, volatility, busiest trading times &amp; click any stock for News, Order Blocks &amp; S/R predictions.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={() => navigate("/portfolio")}
            className="tp-pill-accent flex cursor-pointer items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-bold transition hover:opacity-90"
          >
            <Briefcase className="h-3.5 w-3.5" />
            Analyze My Portfolio
          </button>

          <form onSubmit={handleTrackSubmit} className="flex flex-wrap items-center gap-2">
            <input
              type="text"
              value={tickerInput}
              onChange={(e) => setTickerInput(e.target.value)}
              placeholder="Track NSE stock (e.g. TCS)"
              className="w-48 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3.5 py-2 text-xs outline-none focus:border-[var(--accent)]"
            />
            <button
              type="submit"
              className="flex cursor-pointer items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold text-white transition hover:opacity-90"
              style={{ backgroundColor: "var(--accent)" }}
            >
              <Plus className="h-3.5 w-3.5" />
              Track
            </button>
          </form>
        </div>
      </div>

      {/* 4 Clean Highlights */}
      {summary && (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <HighlightCard
            label="Top Mover"
            icon={<TrendingUp className="h-4 w-4 text-[var(--bull)]" />}
            symbol={summary.topGainer.symbol}
            name={summary.topGainer.name}
            metric={`₹${fmtInr(summary.topGainer.ltp)}`}
            badge={fmtSignedPct(summary.topGainer.change_pct)}
            tone={summary.topGainer.change_pct >= 0 ? "bull" : "bear"}
            onClick={() => navigate(`/stock/${summary.topGainer.symbol}`)}
          />
          <HighlightCard
            label="Most Bearish"
            icon={<TrendingDown className="h-4 w-4 text-[var(--bear)]" />}
            symbol={summary.topLoser.symbol}
            name={summary.topLoser.name}
            metric={`₹${fmtInr(summary.topLoser.ltp)}`}
            badge={fmtSignedPct(summary.topLoser.change_pct)}
            tone="bear"
            onClick={() => navigate(`/stock/${summary.topLoser.symbol}`)}
          />
          <HighlightCard
            label="Highest Volatility"
            icon={<Flame className="h-4 w-4 text-[var(--accent)]" />}
            symbol={summary.highVol.symbol}
            name={`${summary.highVol.volatility?.tier || "Moderate"} · ATR ₹${fmtInr(summary.highVol.volatility?.atr)}`}
            metric={`${fmtFixed(summary.highVol.volatility?.daily_pct)}%`}
            badge={`Range ${fmtFixed(summary.highVol.day_range_pct)}%`}
            tone="accent"
            onClick={() => navigate(`/stock/${summary.highVol.symbol}`)}
          />
          <HighlightCard
            label="Most Active Traders"
            icon={<Sparkles className="h-4 w-4 text-[var(--accent)]" />}
            symbol={summary.mostActive.symbol}
            name={`Peak window: ${summary.mostActive.activity?.peak_15m_window || "N/A"}`}
            metric={fmtVolume(summary.mostActive.volume)}
            badge={`Spike ${fmtFixed(summary.mostActive.activity?.peak_volume_surge_x, 1, "1.0")}x`}
            tone="neutral"
            onClick={() => navigate(`/stock/${summary.mostActive.symbol}`)}
          />
        </div>
      )}

      {/* Quick Suggestions Strip */}
      {quickAddList.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="text-[var(--text-muted)]">Quick add:</span>
          {quickAddList.map((sym) => (
            <button
              key={sym}
              onClick={() => onAddSymbol(sym)}
              className="cursor-pointer rounded-full border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3 py-1 font-medium text-[var(--text-secondary)] hover:border-[var(--accent)] hover:text-[var(--text-primary)]"
            >
              + {sym}
            </button>
          ))}
        </div>
      )}

      {/* Main Watchlist Table */}
      <div className="tp-card overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border-hairline)] px-5 py-4">
          <div>
            <h2 className="font-display text-base font-bold">Tracked Watchlist</h2>
            <p className="text-xs text-[var(--text-muted)]">
              Click any stock name to open Order Blocks, Support/Resistance &amp; News prediction.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="pointer-events-none absolute top-2.5 left-2.5 h-3.5 w-3.5 text-[var(--text-muted)]" />
              <input
                type="text"
                placeholder="Search..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="w-36 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] py-1.5 pr-3 pl-8 text-xs outline-none focus:border-[var(--accent)]"
              />
            </div>
            <select
              value={filter}
              onChange={(e) => setFilter(e.target.value as any)}
              className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2.5 py-1.5 text-xs outline-none"
            >
              <option value="all">All Stocks</option>
              <option value="bullish">Bullish</option>
              <option value="bearish">Bearish</option>
              <option value="high_vol">High Volatility (2%+)</option>
              <option value="most_active">Most Active</option>
            </select>
            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as any)}
              className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2.5 py-1.5 text-xs outline-none"
            >
              <option value="turnover_cr">Sort: Turnover</option>
              <option value="change_pct">Sort: Change %</option>
              <option value="volatility">Sort: Volatility</option>
              <option value="volume">Sort: Volume</option>
              <option value="ltp">Sort: Price</option>
            </select>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr
                className="border-b border-[var(--border-hairline)] text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]"
                style={{ backgroundColor: "var(--bg-subtle)" }}
              >
                <th className="px-5 py-3">Stock</th>
                <th className="px-4 py-3 text-right">Live Price</th>
                <th className="px-4 py-3 text-right">Prev Close Chg</th>
                <th className="px-4 py-3">Day Low — High</th>
                <th className="px-4 py-3 text-right">Volatility</th>
                <th className="px-4 py-3">Peak Trader Activity</th>
                <th className="px-4 py-3 text-center">Compare</th>
                <th className="px-4 py-3 text-right">Predict</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-hairline)]">
              {filteredRows.map((s) => {
                const isUp = (s.change_pct ?? 0) >= 0;
                const isCompared = compareList.includes(s.symbol);
                const pos = Math.max(4, Math.min(96, s.day_range_pos_pct ?? 50));
                const isCustom = !["HDFCBANK", "SBIN", "TATASTEEL", "TMCV", "TMPV", "RPOWER"].includes(s.symbol);

                return (
                  <tr key={s.symbol} className="transition-colors hover:bg-[var(--bg-hover)]">
                    <td className="px-5 py-3.5">
                      <button
                        onClick={() => navigate(`/stock/${s.symbol}`)}
                        className="group cursor-pointer text-left"
                      >
                        <div className="flex items-center gap-2">
                          <span className="font-display font-bold text-[var(--text-primary)] underline decoration-[var(--border-strong)] underline-offset-4 group-hover:text-[var(--accent)]">
                            {s.symbol}
                          </span>
                          <span
                            className={`rounded-md px-1.5 py-0.5 text-[10px] font-semibold ${
                              s.direction === "bullish"
                                ? "tp-pill-bull"
                                : s.direction === "bearish"
                                  ? "tp-pill-bear"
                                  : "tp-subtle text-[var(--text-secondary)]"
                            }`}
                          >
                            {s.bias_label}
                          </span>
                        </div>
                        <div className="mt-0.5 text-xs text-[var(--text-muted)]">
                          {s.name} · {s.sector}
                        </div>
                      </button>
                    </td>

                    <td className="px-4 py-3.5 text-right">
                      <div className="mono font-bold">₹{fmtInr(s.ltp)}</div>
                      <div className="mono text-[11px] text-[var(--text-muted)]">Prev ₹{fmtInr(s.prev_close)}</div>
                    </td>

                    <td className="px-4 py-3.5 text-right">
                      <span
                        className={`mono inline-flex items-center gap-0.5 rounded-lg px-2 py-0.5 text-xs font-bold ${
                          isUp ? "tp-pill-bull" : "tp-pill-bear"
                        }`}
                      >
                        {isUp ? <ArrowUpRight className="h-3.5 w-3.5" /> : <ArrowDownRight className="h-3.5 w-3.5" />}
                        {fmtSignedPct(s.change_pct)}
                      </span>
                      <div className="mono mt-0.5 text-[11px] text-[var(--text-muted)]">
                        {(s.change ?? 0) >= 0 ? "+" : ""}
                        ₹{fmtInr(s.change)}
                      </div>
                    </td>

                    <td className="px-4 py-3.5">
                      <div className="w-36">
                        <div className="mono mb-1 flex justify-between text-[11px] text-[var(--text-secondary)]">
                          <span>₹{fmtInr(s.low)}</span>
                          <span>₹{fmtInr(s.high)}</span>
                        </div>
                        <div className="relative h-1.5 w-full rounded-full bg-[var(--bg-subtle)]">
                          <div
                            className="h-full rounded-full"
                            style={{
                              width: `${pos}%`,
                              backgroundColor: isUp ? "var(--bull)" : "var(--bear)",
                            }}
                          />
                        </div>
                      </div>
                    </td>

                    <td className="px-4 py-3.5 text-right">
                      <div className="mono font-semibold">{fmtFixed(s.volatility?.daily_pct)}%</div>
                      <div className="text-[11px] text-[var(--text-muted)]">
                        {s.volatility?.tier || "Moderate"} · ATR ₹{fmtInr(s.volatility?.atr)}
                      </div>
                    </td>

                    <td className="px-4 py-3.5">
                      <div className="mono text-xs font-semibold text-[var(--text-primary)]">
                        {s.activity?.peak_15m_window || "N/A"}
                      </div>
                      <div className="text-[11px] text-[var(--text-muted)]">
                        Spike @ {s.activity?.peak_bar_time || "N/A"} ({fmtFixed(s.activity?.peak_volume_surge_x, 1, "1.0")}x)
                      </div>
                    </td>

                    <td className="px-4 py-3.5 text-center">
                      <button
                        onClick={() => toggleCompare(s.symbol)}
                        className={`cursor-pointer rounded-lg border px-2.5 py-1 text-xs font-semibold transition ${
                          isCompared
                            ? "tp-pill-accent"
                            : "border-[var(--border-hairline)] text-[var(--text-secondary)] hover:border-[var(--border-strong)]"
                        }`}
                      >
                        {isCompared ? "Comparing ✓" : "+ Compare"}
                      </button>
                    </td>

                    <td className="px-4 py-3.5 text-right">
                      <div className="flex items-center justify-end gap-1.5">
                        <button
                          onClick={() => navigate(`/stock/${s.symbol}`)}
                          className="cursor-pointer rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-subtle)] px-2.5 py-1 text-xs font-semibold hover:border-[var(--accent)] hover:text-[var(--accent)]"
                        >
                          Analysis →
                        </button>
                        {isCustom && (
                          <button
                            onClick={() => onRemoveSymbol(s.symbol)}
                            title="Remove custom stock"
                            className="cursor-pointer rounded-lg px-1.5 py-1 text-xs text-[var(--text-muted)] hover:text-[var(--bear)]"
                          >
                            ×
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Multi-Stock Comparison */}
      <div className="tp-card p-5">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-base font-bold">Compare 2+ Stocks (% Return)</h2>
            <p className="text-xs text-[var(--text-muted)]">
              Toggle “+ Compare” in the table above or pick timeframe intervals (1m, 5m, 30m, 1D).
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            {TIMEFRAMES.map((tf) => (
              <button
                key={tf}
                onClick={() => setCompareTf(tf)}
                className={`cursor-pointer rounded-lg border px-3 py-1 text-xs font-bold uppercase ${
                  compareTf === tf
                    ? "tp-pill-accent"
                    : "border-[var(--border-hairline)] text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)]"
                }`}
              >
                {tf}
              </button>
            ))}
          </div>
        </div>

        {compareData?.series ? (
          <CompareChart series={compareData.series} height={320} />
        ) : (
          <div className="py-16 text-center text-xs text-[var(--text-muted)]">Loading comparison chart...</div>
        )}
      </div>

      {/* Top Market Gainers & Bearish Losers */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <MoversCard
          title="Broader NSE Bullish Leaders"
          items={dashboard?.market_movers?.top_bullish || []}
          tone="bull"
          onOpen={(sym) => navigate(`/stock/${sym}`)}
        />
        <MoversCard
          title="Broader NSE Bearish Movers"
          items={dashboard?.market_movers?.top_bearish || []}
          tone="bear"
          onOpen={(sym) => navigate(`/stock/${sym}`)}
        />
      </div>
    </div>
  );
}

function HighlightCard({
  label,
  icon,
  symbol,
  name,
  metric,
  badge,
  tone,
  onClick,
}: {
  label: string;
  icon: React.ReactNode;
  symbol: string;
  name: string;
  metric: string;
  badge: string;
  tone: "bull" | "bear" | "accent" | "neutral";
  onClick: () => void;
}) {
  const pillClass =
    tone === "bull"
      ? "tp-pill-bull"
      : tone === "bear"
        ? "tp-pill-bear"
        : tone === "accent"
          ? "tp-pill-accent"
          : "tp-subtle text-[var(--text-primary)]";

  return (
    <button onClick={onClick} className="tp-card tp-card-hover cursor-pointer p-4 text-left">
      <div className="mb-2 flex items-center justify-between text-xs font-semibold text-[var(--text-secondary)]">
        <span>{label}</span>
        {icon}
      </div>
      <div className="flex items-baseline justify-between gap-2">
        <span className="font-display text-lg font-extrabold">{symbol}</span>
        <span className={`mono rounded-md px-2 py-0.5 text-xs font-bold ${pillClass}`}>{badge}</span>
      </div>
      <div className="mt-1 flex items-center justify-between text-xs">
        <span className="truncate text-[var(--text-muted)]">{name}</span>
        <span className="mono font-semibold text-[var(--text-primary)]">{metric}</span>
      </div>
    </button>
  );
}

function MoversCard({
  title,
  items,
  tone,
  onOpen,
}: {
  title: string;
  items: Array<Record<string, any>>;
  tone: "bull" | "bear";
  onOpen: (sym: string) => void;
}) {
  return (
    <div className="tp-card p-5">
      <h3 className="mb-3 font-display text-sm font-bold">{title}</h3>
      <div className="divide-y divide-[var(--border-hairline)]">
        {(items || []).slice(0, 5).map((item) => (
          <div key={item.symbol} className="flex items-center justify-between py-2.5 text-xs">
            <button onClick={() => onOpen(item.symbol)} className="cursor-pointer text-left hover:text-[var(--accent)]">
              <span className="font-display text-sm font-bold underline decoration-[var(--border-hairline)] underline-offset-4">
                {item.symbol}
              </span>
              <span className="ml-2 text-[var(--text-muted)]">{item.name}</span>
            </button>
            <div className="flex items-center gap-3">
              <span className="mono font-semibold">₹{fmtInr(item.ltp)}</span>
              <span
                className={`mono rounded-md px-2 py-0.5 font-bold ${
                  tone === "bull" ? "tp-pill-bull" : "tp-pill-bear"
                }`}
              >
                {fmtSignedPct(item.change_pct)}
              </span>
            </div>
          </div>
        ))}
        {!items?.length && <div className="py-4 text-xs text-[var(--text-muted)]">No scanner items returned.</div>}
      </div>
    </div>
  );
}
