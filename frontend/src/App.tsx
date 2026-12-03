import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  ArrowDownRight,
  ArrowUpDown,
  ArrowUpRight,
  CandlestickChart,
  Clock,
  Compass,
  Flame,
  Gauge,
  GitCompareArrows,
  Pause,
  Play,
  PlugZap,
  Plus,
  RefreshCw,
  Search,
  Sparkles,
  TrendingDown,
  TrendingUp,
  X,
  Zap,
} from 'lucide-react';
import { ActivityHeatmap } from './components/ActivityHeatmap';
import { ConnectorModal } from './components/ConnectorModal';
import { DayRangeBar } from './components/DayRangeBar';
import { IntradayChart } from './components/IntradayChart';
import { OptionChainPanel } from './components/OptionChainPanel';
import { StockChartModal } from './components/StockChartModal';
import { StockComparison } from './components/StockComparison';
import { StockInspector } from './components/StockInspector';
import type { DashboardResponse, OptionBuyingPulseItem, StockSnapshot } from './types';
import {
  formatIndianVolume,
  formatInr,
  formatSignedInr,
  formatSignedPct,
} from './utils/format';

const DEFAULT_SYMBOLS = ['NIFTY', 'HDFCBANK', 'SBIN', 'TATASTEEL', 'TMCV', 'TMPV', 'RPOWER'];
const QUICK_SUGGESTIONS = ['RELIANCE', 'TCS', 'INFY', 'ICICIBANK', 'ADANIENT'];

type FilterMode = 'all' | 'bullish' | 'bearish' | 'high_vol' | 'most_active';
type SortField = 'change_pct' | 'volatility' | 'volume' | 'turnover_cr' | 'ltp';

export function App() {
  const [symbols, setSymbols] = useState<string[]>(DEFAULT_SYMBOLS);
  const [data, setData] = useState<DashboardResponse | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [refreshing, setRefreshing] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);

  const [selectedSymbol, setSelectedSymbol] = useState<string>('TATASTEEL');
  const [activeTab, setActiveTab] = useState<'stocks' | 'options'>('stocks');
  const [optionSymbol, setOptionSymbol] = useState<string>('SENSEX');
  const [pulseItems, setPulseItems] = useState<OptionBuyingPulseItem[]>([]);
  const [chartModalSymbol, setChartModalSymbol] = useState<string | null>(null);
  const [compareSymbols, setCompareSymbols] = useState<string[]>(['HDFCBANK', 'SBIN', 'TATASTEEL']);
  const [filterMode, setFilterMode] = useState<FilterMode>('all');
  const [sortField, setSortField] = useState<SortField>('turnover_cr');
  const [sortAsc, setSortAsc] = useState<boolean>(false);
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [newSymbolInput, setNewSymbolInput] = useState<string>('');
  const [autoRefresh, setAutoRefresh] = useState<boolean>(true);
  const [connectorsOpen, setConnectorsOpen] = useState<boolean>(false);
  const inFlightRef = useRef<boolean>(false);

  const loadDashboard = useCallback(async (targetSymbols: string[], forceRefresh: boolean) => {
    const params = new URLSearchParams({
      symbols: targetSymbols.join(','),
      ...(forceRefresh ? { refresh: 'true' } : {}),
    });
    const [dashRes, pulseRes] = await Promise.all([
      fetch(`/api/dashboard?${params.toString()}`),
      fetch('/api/option-buying-pulse').catch(() => null),
    ]);
    if (!dashRes.ok) {
      throw new Error(`API returned ${dashRes.status}`);
    }
    const json: DashboardResponse = await dashRes.json();
    setData(json);
    setError(null);
    setSelectedSymbol((prev) =>
      json.stocks.some((s) => s.symbol === prev) ? prev : json.stocks[0]?.symbol ?? prev,
    );
    if (pulseRes && pulseRes.ok) {
      const pulseJson = (await pulseRes.json()) as { items?: OptionBuyingPulseItem[] };
      if (pulseJson.items) setPulseItems(pulseJson.items);
    }
  }, []);

  const fetchDashboard = useCallback(
    async (forceRefresh = false, customSymbols?: string[]) => {
      const targetSymbols = customSymbols ?? symbols;
      if (forceRefresh) setRefreshing(true);
      try {
        await loadDashboard(targetSymbols, forceRefresh);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Unable to fetch market feeds');
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [loadDashboard, symbols],
  );

  useEffect(() => {
    let cancelled = false;
    loadDashboard(symbols, false)
      .catch((err) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Unable to fetch market feeds');
        }
      })
      .finally(() => {
        if (!cancelled) {
          setLoading(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [loadDashboard, symbols]);

  useEffect(() => {
    if (!autoRefresh || activeTab !== 'stocks') return;
    const id = window.setInterval(() => {
      if (inFlightRef.current) return;
      inFlightRef.current = true;
      void loadDashboard(symbols, false)
        .catch(() => {})
        .finally(() => {
          inFlightRef.current = false;
        });
    }, 1000);
    return () => window.clearInterval(id);
  }, [activeTab, autoRefresh, loadDashboard, symbols]);

  function handleAddSymbol(raw: string) {
    const clean = raw.trim().toUpperCase().replace(/^NSE:/, '').replace(/\.NS$/, '');
    if (!clean) return;
    if (!symbols.includes(clean)) {
      const next = [...symbols, clean];
      setSymbols(next);
      setSelectedSymbol(clean);
      fetchDashboard(true, next);
    } else {
      setSelectedSymbol(clean);
    }
    setNewSymbolInput('');
  }

  function handleRemoveSymbol(sym: string) {
    if (symbols.length <= 2) return;
    const next = symbols.filter((s) => s !== sym);
    setSymbols(next);
    if (selectedSymbol === sym) {
      setSelectedSymbol(next[0]);
    }
  }

  function handleSort(field: SortField) {
    if (sortField === field) {
      setSortAsc((prev) => !prev);
    } else {
      setSortField(field);
      setSortAsc(false);
    }
  }

  function openStockChart(sym: string) {
    setSelectedSymbol(sym);
    setChartModalSymbol(sym);
  }

  function scrollToCompare() {
    document.getElementById('compare-studio')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  function handleCompareWith(sym: string) {
    setCompareSymbols((prev) => {
      if (prev.includes(sym)) return prev;
      return [...prev, sym];
    });
    window.setTimeout(scrollToCompare, 50);
  }

  function toggleCompareInTable(sym: string) {
    setCompareSymbols((prev) => {
      if (prev.includes(sym)) {
        return prev.length <= 2 ? prev : prev.filter((s) => s !== sym);
      }
      return [...prev, sym];
    });
  }

  const filteredStocks = useMemo(() => {
    if (!data) return [];
    const q = searchQuery.trim().toLowerCase();
    let list = data.stocks.filter((s) => {
      if (q && !s.symbol.toLowerCase().includes(q) && !s.name.toLowerCase().includes(q)) {
        return false;
      }
      if (filterMode === 'bullish') return s.change_pct >= 0 || s.technicals.score > 0.1;
      if (filterMode === 'bearish') return s.change_pct < 0;
      if (filterMode === 'high_vol') return s.volatility.daily_pct >= 2.0;
      return true;
    });

    const activeSortField: SortField = filterMode === 'most_active' ? 'volume' : sortField;
    list = [...list].sort((a, b) => {
      const valA =
        activeSortField === 'volatility'
          ? a.volatility.daily_pct
          : activeSortField === 'volume'
            ? a.volume
            : activeSortField === 'turnover_cr'
              ? a.turnover_cr
              : activeSortField === 'ltp'
                ? a.ltp
                : a.change_pct;
      const valB =
        activeSortField === 'volatility'
          ? b.volatility.daily_pct
          : activeSortField === 'volume'
            ? b.volume
            : activeSortField === 'turnover_cr'
              ? b.turnover_cr
              : activeSortField === 'ltp'
                ? b.ltp
                : b.change_pct;
      return sortAsc ? valA - valB : valB - valA;
    });
    return list;
  }, [data, filterMode, searchQuery, sortAsc, sortField]);

  const selectedStock: StockSnapshot | null = useMemo(() => {
    if (!data || data.stocks.length === 0) return null;
    return data.stocks.find((s) => s.symbol === selectedSymbol) ?? data.stocks[0];
  }, [data, selectedSymbol]);

  const modalStock: StockSnapshot | null = useMemo(() => {
    if (!data || !chartModalSymbol) return null;
    return data.stocks.find((s) => s.symbol === chartModalSymbol) ?? null;
  }, [chartModalSymbol, data]);

  const connectedSourcesCount = useMemo(
    () => (data?.sources ?? []).filter((s) => s.status === 'connected').length,
    [data],
  );

  return (
    <div className="min-h-screen bg-[#070B12] text-slate-100 relative">
      {/* Ambient Hero Glow */}
      <div
        aria-hidden
        className="pointer-events-none fixed inset-x-0 top-0 h-[420px] bg-[radial-gradient(ellipse_at_top,_rgba(6,182,212,0.12),_rgba(16,185,129,0.04)_45%,_transparent_75%)]"
      />

      {/* Sticky Top Header */}
      <header className="sticky top-0 z-40 border-b border-slate-800/80 bg-[#070B12]/90 backdrop-blur-md">
        <div className="max-w-[1440px] mx-auto px-4 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-cyan-400 via-teal-400 to-emerald-500 p-[1px] shadow-lg shadow-cyan-500/20">
              <div className="w-full h-full rounded-[11px] bg-[#09101C] flex items-center justify-center">
                <Activity className="w-5 h-5 text-cyan-400" />
              </div>
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-base sm:text-lg font-bold tracking-tight text-white">
                  TradePulse India
                </h1>
                <span className="hidden sm:inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                  NSE LIVE PULSE
                </span>
              </div>
              <p className="text-[11px] text-slate-400">
                Price Action · Volatility · Peak Trader Hours · Groww, TradingView &amp; Zerodha
              </p>
            </div>
          </div>

          {/* Mode Switch + Quick Add NSE Symbol + Controls */}
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex items-center rounded-xl bg-slate-900 border border-slate-700/80 p-1">
              <button
                type="button"
                onClick={() => setActiveTab('stocks')}
                className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-lg text-xs font-semibold transition cursor-pointer ${
                  activeTab === 'stocks'
                    ? 'bg-cyan-500 text-slate-950 shadow'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                <CandlestickChart className="w-3.5 h-3.5" />
                Stocks
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('options')}
                className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-lg text-xs font-semibold transition cursor-pointer ${
                  activeTab === 'options'
                    ? 'bg-amber-400 text-slate-950 shadow'
                    : 'text-amber-300 hover:text-amber-200'
                }`}
              >
                <Compass className="w-3.5 h-3.5" />
                SENSEX &amp; NSE Options
              </button>
            </div>

            {activeTab === 'stocks' && (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  handleAddSymbol(newSymbolInput);
                }}
                className="flex items-center rounded-xl bg-slate-900/90 border border-slate-700/80 px-2.5 py-1.5 focus-within:border-cyan-500 transition"
              >
                <Plus className="w-3.5 h-3.5 text-cyan-400 mr-1.5" />
                <input
                  type="text"
                  value={newSymbolInput}
                  onChange={(e) => setNewSymbolInput(e.target.value)}
                  placeholder="Add NSE ticker (e.g. TCS)"
                  className="bg-transparent text-xs text-white placeholder:text-slate-500 focus:outline-none w-36 sm:w-40"
                />
                <button
                  type="submit"
                  className="ml-1 px-2 py-0.5 rounded-md bg-cyan-500/20 text-cyan-300 hover:bg-cyan-500/30 text-[11px] font-semibold cursor-pointer"
                >
                  Track
                </button>
              </form>
            )}

            {activeTab === 'stocks' && (
              <button
                type="button"
                onClick={scrollToCompare}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-900 border border-slate-700/80 hover:border-cyan-500/50 text-xs font-medium text-cyan-300 transition cursor-pointer"
              >
                <GitCompareArrows className="w-3.5 h-3.5" />
                <span>Compare ({compareSymbols.length})</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => setConnectorsOpen(true)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-900 border border-slate-700/80 hover:border-cyan-500/50 text-xs font-medium text-slate-200 transition cursor-pointer"
            >
              <PlugZap className="w-3.5 h-3.5 text-cyan-400" />
              <span>Sources ({connectedSourcesCount}/{data?.sources.length ?? 4})</span>
            </button>

            <button
              type="button"
              onClick={() => setAutoRefresh((v) => !v)}
              title="Toggle 1s live auto-refresh"
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs font-medium transition cursor-pointer ${
                autoRefresh
                  ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'
                  : 'bg-slate-900 border-slate-700/80 text-slate-400'
              }`}
            >
              {autoRefresh ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
              <span className="hidden md:inline">{autoRefresh ? 'Live 1s' : 'Paused'}</span>
            </button>

            <button
              type="button"
              onClick={() => fetchDashboard(true)}
              disabled={refreshing}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 text-xs font-semibold transition cursor-pointer disabled:opacity-60"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
              <span>Refresh</span>
            </button>
          </div>
        </div>

        {/* Interactive Ticker Tape */}
        {data && (
          <div className="border-t border-slate-800/60 bg-[#05080F]/90">
            <div className="max-w-[1440px] mx-auto px-4 sm:px-6 py-2 flex items-center gap-2 overflow-x-auto">
              <span className="text-[10px] uppercase tracking-wider font-semibold text-slate-500 shrink-0 mr-1">
                Watchlist Tape:
              </span>
              {data.stocks.map((s) => {
                const isUp = s.change_pct >= 0;
                const isSel = s.symbol === selectedStock?.symbol;
                return (
                  <button
                    key={s.symbol}
                    type="button"
                    onClick={() => openStockChart(s.symbol)}
                    title={`Open ${s.symbol} chart`}
                    className={`shrink-0 inline-flex items-center gap-2 px-2.5 py-1 rounded-lg border text-xs font-mono-num transition cursor-pointer ${
                      isSel
                        ? 'bg-cyan-500/15 border-cyan-500/50 text-white'
                        : 'bg-slate-900/70 border-slate-800 hover:border-cyan-500/40 text-slate-300'
                    }`}
                  >
                    <span className="font-sans font-semibold text-slate-100">{s.symbol}</span>
                    <span>₹{formatInr(s.ltp)}</span>
                    <span className={isUp ? 'text-emerald-400' : 'text-rose-400'}>
                      {formatSignedPct(s.change_pct)}
                    </span>
                  </button>
                );
              })}

              <div className="ml-auto flex items-center gap-1.5 shrink-0 pl-3">
                <span className="text-[10px] text-slate-500">Quick add:</span>
                {QUICK_SUGGESTIONS.filter((sym) => !symbols.includes(sym)).slice(0, 3).map((sym) => (
                  <button
                    key={sym}
                    type="button"
                    onClick={() => handleAddSymbol(sym)}
                    className="px-2 py-0.5 rounded-md bg-slate-900 border border-slate-800 hover:border-cyan-500/40 text-[10px] text-slate-400 hover:text-cyan-300 cursor-pointer"
                  >
                    +{sym}
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}
      </header>

      <main className="max-w-[1440px] mx-auto px-4 sm:px-6 py-6 space-y-6 relative z-10">
        {activeTab === 'options' ? (
          <OptionChainPanel key={optionSymbol} initialSymbol={optionSymbol} />
        ) : (
          <>
            {error && (
          <div className="rounded-xl bg-rose-500/10 border border-rose-500/30 px-4 py-3 text-sm text-rose-200 flex items-center justify-between">
            <span>Feed warning: {error}</span>
            <button
              type="button"
              onClick={() => fetchDashboard(true)}
              className="px-3 py-1 rounded-lg bg-rose-500/20 hover:bg-rose-500/30 text-xs font-semibold cursor-pointer"
            >
              Retry
            </button>
          </div>
        )}

        {loading && !data ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {[1, 2, 3, 4].map((i) => (
              <div key={i} className="h-36 rounded-2xl bg-slate-900/60 border border-slate-800 animate-pulse" />
            ))}
          </div>
        ) : data && (
          <>
            {/* Session Timestamp & Quick Status Banner */}
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-400">
              <div className="flex flex-wrap items-center gap-3">
                <span>
                  Trading Session:{' '}
                  <b className="text-slate-200 font-mono-num">{data.summary.session_date ?? 'Latest'}</b>
                </span>
                <span className="text-slate-700">•</span>
                <span>
                  Breadth:{' '}
                  <b className="text-emerald-400">{data.summary.bullish_count} Bullish</b> /{' '}
                  <b className="text-rose-400">{data.summary.bearish_count} Bearish</b>
                </span>
                {data.india_vix != null && (
                  <>
                    <span className="text-slate-700">•</span>
                    <span>
                      India VIX:{' '}
                      <b className="text-amber-300 font-mono-num">{data.india_vix.toFixed(2)}</b>
                    </span>
                  </>
                )}
              </div>
              <div className="font-mono-num text-[11px] text-slate-400">
                Synced at {data.generated_at_ist}
              </div>
            </div>

            {/* 4 Executive Summary Cards */}
            <section className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
              {/* Card 1: Strongest / Bullish Mover */}
              <div
                onClick={() => openStockChart(data.summary.strongest_mover.symbol)}
                className="group rounded-2xl bg-gradient-to-br from-emerald-950/35 via-[#0D1422] to-[#0D1422] border border-emerald-500/25 hover:border-emerald-400/50 p-4 sm:p-5 transition cursor-pointer shadow-lg"
              >
                <div className="flex items-center justify-between mb-2">
                  <span className="text-xs font-semibold uppercase tracking-wider text-emerald-400 flex items-center gap-1.5">
                    <TrendingUp className="w-4 h-4" />
                    {data.summary.strongest_mover.is_positive ? 'Top Bullish Mover' : 'Strongest Relative Hold'}
                  </span>
                  <ArrowUpRight className="w-4 h-4 text-emerald-400 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 transition" />
                </div>
                <div className="flex items-baseline justify-between gap-2">
                  <div>
                    <div className="text-2xl font-bold text-white">{data.summary.strongest_mover.symbol}</div>
                    <div className="text-xs text-slate-400 truncate max-w-[170px]">{data.summary.strongest_mover.name}</div>
                  </div>
                  <div className="text-right font-mono-num">
                    <div
                      className={`text-xl font-bold ${
                        data.summary.strongest_mover.change_pct >= 0 ? 'text-emerald-400' : 'text-amber-300'
                      }`}
                    >
                      {formatSignedPct(data.summary.strongest_mover.change_pct)}
                    </div>
                    <div className="text-xs text-slate-300">
                      ₹{formatInr(data.summary.strongest_mover.ltp)} ({formatSignedInr(data.summary.strongest_mover.change)})
                    </div>
                  </div>
                </div>
              </div>

              {/* Card 2: Most Bearish Stock */}
              <div
                onClick={() => openStockChart(data.summary.most_bearish.symbol)}
                className="group rounded-2xl bg-gradient-to-br from-rose-950/35 via-[#0D1422] to-[#0D1422] border border-rose-500/25 hover:border-rose-400/50 p-4 sm:p-5 transition cursor-pointer shadow-lg"
              >
                <div className="flex items-center justify-between mb-2">
                  <span className="text-xs font-semibold uppercase tracking-wider text-rose-400 flex items-center gap-1.5">
                    <TrendingDown className="w-4 h-4" />
                    Most Bearish Stock
                  </span>
                  <ArrowDownRight className="w-4 h-4 text-rose-400 group-hover:translate-x-0.5 group-hover:translate-y-0.5 transition" />
                </div>
                <div className="flex items-baseline justify-between gap-2">
                  <div>
                    <div className="text-2xl font-bold text-white">{data.summary.most_bearish.symbol}</div>
                    <div className="text-xs text-slate-400 truncate max-w-[170px]">{data.summary.most_bearish.name}</div>
                  </div>
                  <div className="text-right font-mono-num">
                    <div className="text-xl font-bold text-rose-400">
                      {formatSignedPct(data.summary.most_bearish.change_pct)}
                    </div>
                    <div className="text-xs text-slate-300">
                      ₹{formatInr(data.summary.most_bearish.ltp)} ({formatSignedInr(data.summary.most_bearish.change)})
                    </div>
                  </div>
                </div>
              </div>

              {/* Card 3: Highest Volatility */}
              <div
                onClick={() => openStockChart(data.summary.highest_volatility.symbol)}
                className="group rounded-2xl bg-gradient-to-br from-amber-950/35 via-[#0D1422] to-[#0D1422] border border-amber-500/25 hover:border-amber-400/50 p-4 sm:p-5 transition cursor-pointer shadow-lg"
              >
                <div className="flex items-center justify-between mb-2">
                  <span className="text-xs font-semibold uppercase tracking-wider text-amber-400 flex items-center gap-1.5">
                    <Gauge className="w-4 h-4" />
                    Highest Volatility
                  </span>
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-500/15 text-amber-300 border border-amber-500/30">
                    {data.summary.highest_volatility.tier}
                  </span>
                </div>
                <div className="flex items-baseline justify-between gap-2">
                  <div>
                    <div className="text-2xl font-bold text-white">{data.summary.highest_volatility.symbol}</div>
                    <div className="text-xs text-slate-400 truncate max-w-[170px]">{data.summary.highest_volatility.name}</div>
                  </div>
                  <div className="text-right font-mono-num">
                    <div className="text-xl font-bold text-amber-300">
                      {data.summary.highest_volatility.volatility_pct.toFixed(2)}%
                    </div>
                    <div className="text-xs text-slate-300">
                      Day Range {data.summary.highest_volatility.intraday_range_pct.toFixed(2)}%
                    </div>
                  </div>
                </div>
              </div>

              {/* Card 4: Most Active Stock & Peak Time */}
              <div
                onClick={() => openStockChart(data.summary.most_active_volume.symbol)}
                className="group rounded-2xl bg-gradient-to-br from-cyan-950/40 via-[#0D1422] to-[#0D1422] border border-cyan-500/30 hover:border-cyan-400/60 p-4 sm:p-5 transition cursor-pointer shadow-lg"
              >
                <div className="flex items-center justify-between mb-2">
                  <span className="text-xs font-semibold uppercase tracking-wider text-cyan-400 flex items-center gap-1.5">
                    <Flame className="w-4 h-4" />
                    Most Active &amp; Peak Time
                  </span>
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-mono-num font-bold bg-cyan-500/15 text-cyan-300 border border-cyan-500/30">
                    {data.summary.most_active_volume.peak_bar_time}
                  </span>
                </div>
                <div className="flex items-baseline justify-between gap-2">
                  <div>
                    <div className="text-2xl font-bold text-white">{data.summary.most_active_volume.symbol}</div>
                    <div className="text-[11px] text-slate-400">
                      Turnover Leader:{' '}
                      <b className="text-slate-200">{data.summary.most_active_volume.turnover_leader_symbol}</b> (₹
                      {formatInr(data.summary.most_active_volume.turnover_cr, 0)} Cr)
                    </div>
                  </div>
                  <div className="text-right font-mono-num">
                    <div className="text-xl font-bold text-cyan-300">
                      {formatIndianVolume(data.summary.most_active_volume.volume)}
                    </div>
                    <div className="text-[11px] text-slate-300">
                      {data.summary.most_active_volume.peak_15m_window} ({data.summary.most_active_volume.peak_volume_surge_x}x)
                    </div>
                  </div>
                </div>
              </div>
            </section>

            {/* Live Market Option Buying Prediction Pulse (SENSEX & NIFTY) */}
            {pulseItems.length > 0 && (
              <section className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                {pulseItems.map((item) => {
                  const isCe = item.recommended_type === 'CE';
                  const isPe = item.recommended_type === 'PE';
                  const pick = item.top_pick;
                  return (
                    <div
                      key={item.symbol}
                      onClick={() => {
                        setOptionSymbol(item.symbol);
                        setActiveTab('options');
                      }}
                      className="rounded-2xl bg-[#0D1422] border border-cyan-500/25 hover:border-cyan-400/50 p-4 transition cursor-pointer shadow-lg flex flex-wrap items-center justify-between gap-3"
                    >
                      <div>
                        <div className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-wider text-cyan-400">
                          <Zap className="w-3.5 h-3.5" />
                          Live Option Buying Signal · {item.exchange} {item.symbol}
                        </div>
                        <div className="flex items-center gap-2 mt-1">
                          <span
                            className={`text-sm font-bold ${
                              isCe ? 'text-emerald-300' : isPe ? 'text-rose-300' : 'text-amber-300'
                            }`}
                          >
                            {item.verdict}
                          </span>
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-mono-num bg-slate-900 border border-slate-700 text-slate-300">
                            {item.momentum_score}% · PCR {item.pcr_oi.toFixed(2)}
                          </span>
                        </div>
                        <div className="text-[11px] text-slate-400 mt-0.5 font-mono-num">
                          Spot {formatInr(item.spot)} ({formatSignedPct(item.day_change_pct)}) · Exp {item.active_expiry}
                        </div>
                      </div>

                      {pick && (
                        <div className="text-right font-mono-num bg-slate-900/80 border border-slate-800 rounded-xl px-3 py-2">
                          <div className="text-xs font-bold text-white">
                            {pick.contract}{' '}
                            <span className="text-slate-400 font-normal">Now ₹{formatInr(pick.ltp)}</span>
                            <span className="text-cyan-300 ml-1.5">· Buy @ ₹{formatInr(pick.ideal_buy_price)}</span>
                          </div>
                          <div className="text-[11px] mt-0.5">
                            <span className="text-rose-300">SL ₹{formatInr(pick.stop_loss)}</span>
                            <span className="text-slate-600 mx-1.5">|</span>
                            <span className="text-emerald-300">
                              T1 ₹{formatInr(pick.target_1)} · T2 ₹{formatInr(pick.target_2)} · T3 ₹{formatInr(pick.target_3)}
                            </span>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </section>
            )}

            {/* Watchlist Table Section */}
            <section className="rounded-2xl bg-[#0D1422] border border-slate-800/90 shadow-xl overflow-hidden">
              <div className="p-4 sm:p-5 border-b border-slate-800/80 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-base sm:text-lg font-bold text-white">
                    Watchlist Price Action, Day High/Low, Volatility &amp; Activity Analysis
                  </h2>
                  <p className="text-xs text-slate-400">
                    Click any stock name to open its 1m / 5m / 30m / 1D chart, or toggle Compare to overlay 2+ stocks.
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <div className="relative">
                    <Search className="w-3.5 h-3.5 text-slate-500 absolute left-2.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="Filter ticker..."
                      className="pl-8 pr-3 py-1.5 rounded-lg bg-slate-900 border border-slate-800 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-cyan-500 w-36"
                    />
                  </div>

                  <div className="flex flex-wrap items-center gap-1 bg-slate-900/90 border border-slate-800 rounded-xl p-1">
                    {(
                      [
                        ['all', 'All'],
                        ['bullish', 'Bullish'],
                        ['bearish', 'Bearish'],
                        ['high_vol', 'High Volatility'],
                        ['most_active', 'Most Active'],
                      ] as const
                    ).map(([key, label]) => (
                      <button
                        key={key}
                        type="button"
                        onClick={() => setFilterMode(key)}
                        className={`px-2.5 py-1 rounded-lg text-xs font-medium transition cursor-pointer ${
                          filterMode === key
                            ? 'bg-cyan-500/20 text-cyan-300'
                            : 'text-slate-400 hover:text-slate-200'
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-800/80 text-[11px] uppercase tracking-wider text-slate-400 bg-slate-950/40">
                      <th className="py-3 px-4">Stock / Sector</th>
                      <th
                        onClick={() => handleSort('ltp')}
                        className="py-3 px-3 text-right cursor-pointer hover:text-white"
                      >
                        <span className="inline-flex items-center gap-1">
                          LTP &amp; Prev Close <ArrowUpDown className="w-3 h-3" />
                        </span>
                      </th>
                      <th
                        onClick={() => handleSort('change_pct')}
                        className="py-3 px-3 text-right cursor-pointer hover:text-white"
                      >
                        <span className="inline-flex items-center gap-1">
                          Day Change <ArrowUpDown className="w-3 h-3" />
                        </span>
                      </th>
                      <th className="py-3 px-4">Day Low ↔ Day High</th>
                      <th
                        onClick={() => handleSort('volatility')}
                        className="py-3 px-3 text-right cursor-pointer hover:text-white"
                      >
                        <span className="inline-flex items-center gap-1">
                          Volatility &amp; ATR <ArrowUpDown className="w-3 h-3" />
                        </span>
                      </th>
                      <th
                        onClick={() => handleSort('turnover_cr')}
                        className="py-3 px-3 text-right cursor-pointer hover:text-white"
                      >
                        <span className="inline-flex items-center gap-1">
                          Volume &amp; Turnover <ArrowUpDown className="w-3 h-3" />
                        </span>
                      </th>
                      <th className="py-3 px-3">Peak Trader Time</th>
                      <th className="py-3 px-4">Bias &amp; TV Signal</th>
                      <th className="py-3 px-3 text-center">Compare</th>
                    </tr>
                  </thead>

                  <tbody className="divide-y divide-slate-800/60 text-sm">
                    {filteredStocks.map((s) => {
                      const isUp = s.change_pct >= 0;
                      const isSelected = selectedStock?.symbol === s.symbol;
                      const isCustom = !DEFAULT_SYMBOLS.includes(s.symbol);
                      const isCompared = compareSymbols.includes(s.symbol);
                      return (
                        <tr
                          key={s.symbol}
                          onClick={() => setSelectedSymbol(s.symbol)}
                          className={`transition cursor-pointer ${
                            isSelected
                              ? 'bg-cyan-500/10'
                              : 'hover:bg-slate-800/35'
                          }`}
                        >
                          <td className="py-3.5 px-4">
                            <div className="flex items-center gap-2">
                              <div>
                                <div className="flex items-center gap-1.5">
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      openStockChart(s.symbol);
                                    }}
                                    title={`Open ${s.symbol} 1m / 5m / 30m / 1D chart`}
                                    className="group inline-flex items-center gap-1.5 font-bold text-white hover:text-cyan-300 transition cursor-pointer text-left"
                                  >
                                    <span className="underline decoration-slate-700 group-hover:decoration-cyan-400 underline-offset-4">
                                      {s.symbol}
                                    </span>
                                    <CandlestickChart className="w-3.5 h-3.5 text-cyan-400/80 group-hover:text-cyan-300" />
                                  </button>
                                  {s.is_index && (
                                    <span className="px-1.5 py-0.2 rounded text-[10px] bg-indigo-500/20 text-indigo-300 border border-indigo-500/30">
                                      INDEX
                                    </span>
                                  )}
                                  {isCustom && (
                                    <button
                                      type="button"
                                      title="Remove custom stock"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        handleRemoveSymbol(s.symbol);
                                      }}
                                      className="text-slate-500 hover:text-rose-400 cursor-pointer"
                                    >
                                      <X className="w-3.5 h-3.5" />
                                    </button>
                                  )}
                                </div>
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    openStockChart(s.symbol);
                                  }}
                                  className="text-xs text-slate-400 hover:text-cyan-300 truncate max-w-[180px] block text-left cursor-pointer"
                                >
                                  {s.name}
                                </button>
                              </div>
                            </div>
                          </td>

                          <td className="py-3.5 px-3 text-right font-mono-num">
                            <div className="font-bold text-white">₹{formatInr(s.ltp)}</div>
                            <div className="text-[11px] text-slate-400">Prev ₹{formatInr(s.prev_close)}</div>
                          </td>

                          <td className="py-3.5 px-3 text-right font-mono-num">
                            <span
                              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-xs font-bold ${
                                isUp
                                  ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/25'
                                  : 'bg-rose-500/15 text-rose-300 border border-rose-500/25'
                              }`}
                            >
                              {formatSignedPct(s.change_pct)}
                            </span>
                            <div className={`text-[11px] mt-0.5 ${isUp ? 'text-emerald-400' : 'text-rose-400'}`}>
                              {formatSignedInr(s.change)}
                            </div>
                          </td>

                          <td className="py-3.5 px-4">
                            <DayRangeBar
                              low={s.low}
                              high={s.high}
                              ltp={s.ltp}
                              prevClose={s.prev_close}
                              compact
                            />
                          </td>

                          <td className="py-3.5 px-3 text-right font-mono-num">
                            <div className="font-semibold text-amber-300">
                              {s.volatility.daily_pct.toFixed(2)}%
                            </div>
                            <div className="text-[11px] text-slate-400">
                              {s.volatility.tier} · ATR ₹{formatInr(s.volatility.atr)}
                            </div>
                          </td>

                          <td className="py-3.5 px-3 text-right font-mono-num">
                            <div className="font-semibold text-slate-100">{formatIndianVolume(s.volume)}</div>
                            <div className="text-[11px] text-cyan-300">
                              {s.turnover_cr > 0 ? `₹${formatInr(s.turnover_cr, 1)} Cr` : 'Index Vol'}
                            </div>
                          </td>

                          <td className="py-3.5 px-3 font-mono-num">
                            <div className="inline-flex items-center gap-1 text-xs font-semibold text-cyan-300">
                              <Clock className="w-3 h-3" />
                              {s.activity.peak_bar_time}
                            </div>
                            <div className="text-[11px] text-slate-400">
                              {s.activity.peak_15m_window} ({s.activity.peak_volume_surge_x}x)
                            </div>
                          </td>

                          <td className="py-3.5 px-4">
                            <div className="text-xs font-semibold text-slate-200">{s.bias_label}</div>
                            <div className="text-[11px] text-slate-400">
                              TV:{' '}
                              <span
                                className={
                                  s.technicals.signal.includes('Buy')
                                    ? 'text-emerald-400 font-medium'
                                    : s.technicals.signal.includes('Sell')
                                      ? 'text-rose-400 font-medium'
                                      : 'text-slate-300'
                                }
                              >
                                {s.technicals.signal}
                              </span>
                            </div>
                          </td>

                          <td className="py-3.5 px-3 text-center">
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                toggleCompareInTable(s.symbol);
                              }}
                              className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition cursor-pointer ${
                                isCompared
                                  ? 'bg-cyan-500/20 text-cyan-300 border-cyan-500/40'
                                  : 'bg-slate-900/80 text-slate-400 border-slate-800 hover:text-white hover:border-slate-600'
                              }`}
                            >
                              {isCompared ? 'Compared' : '+ Compare'}
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </section>

            {/* Interactive Deep-Dive Stock Studio */}
            {selectedStock && (
              <section className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
                <div className="xl:col-span-8">
                  <IntradayChart
                    stock={selectedStock}
                    onExpandChart={(st) => openStockChart(st.symbol)}
                    onCompareStock={handleCompareWith}
                  />
                </div>
                <div className="xl:col-span-4">
                  <StockInspector stock={selectedStock} />
                </div>
              </section>
            )}

            {/* 2+ Stock Side-by-Side Comparison Studio */}
            <StockComparison
              stocks={data.stocks}
              compareSymbols={compareSymbols}
              onChangeCompareSymbols={setCompareSymbols}
              onOpenStockChart={(st) => openStockChart(st.symbol)}
            />

            {/* 15-Min Cross-Stock Trader Activity Heatmap */}
            <ActivityHeatmap
              stocks={data.stocks}
              timeline={data.summary.aggregate_15m_timeline}
              selectedSymbol={selectedStock?.symbol ?? ''}
              onSelectSymbol={setSelectedSymbol}
            />

            {/* Broader NSE Market Pulse: Top Bullish vs Top Bearish */}
            <section className="grid grid-cols-1 lg:grid-cols-2 gap-5">
              <div className="rounded-2xl bg-[#0D1422] border border-slate-800/90 p-5 shadow-xl">
                <div className="flex items-center justify-between mb-3">
                  <div className="flex items-center gap-2">
                    <Sparkles className="w-4 h-4 text-emerald-400" />
                    <h3 className="text-base font-bold text-white">NSE Market Pulse · Top Bullish Gainers</h3>
                  </div>
                  <span className="text-[11px] text-slate-400">TradingView India Scanner</span>
                </div>
                <div className="space-y-2">
                  {data.market_movers.top_bullish.map((m) => (
                    <div
                      key={m.symbol}
                      className="flex items-center justify-between gap-2 rounded-xl bg-slate-900/70 border border-slate-800/80 px-3.5 py-2.5"
                    >
                      <div>
                        <div className="font-bold text-sm text-white">{m.symbol}</div>
                        <div className="text-[11px] text-slate-400 truncate max-w-[200px]">{m.name}</div>
                      </div>
                      <div className="flex items-center gap-3 font-mono-num">
                        <div className="text-right">
                          <div className="text-sm font-semibold text-white">₹{formatInr(m.ltp)}</div>
                          <div className="text-[11px] text-emerald-400 font-bold">
                            {formatSignedPct(m.change_pct)} · Vol {formatIndianVolume(m.volume)}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleAddSymbol(m.symbol)}
                          className="px-2.5 py-1 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-300 border border-emerald-500/30 text-xs font-semibold cursor-pointer"
                        >
                          {symbols.includes(m.symbol) ? 'Inspect' : '+ Track'}
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <div className="rounded-2xl bg-[#0D1422] border border-slate-800/90 p-5 shadow-xl">
                <div className="flex items-center justify-between mb-3">
                  <div className="flex items-center gap-2">
                    <TrendingDown className="w-4 h-4 text-rose-400" />
                    <h3 className="text-base font-bold text-white">NSE Market Pulse · Top Bearish Movers</h3>
                  </div>
                  <span className="text-[11px] text-slate-400">TradingView India Scanner</span>
                </div>
                <div className="space-y-2">
                  {data.market_movers.top_bearish.map((m) => (
                    <div
                      key={m.symbol}
                      className="flex items-center justify-between gap-2 rounded-xl bg-slate-900/70 border border-slate-800/80 px-3.5 py-2.5"
                    >
                      <div>
                        <div className="font-bold text-sm text-white">{m.symbol}</div>
                        <div className="text-[11px] text-slate-400 truncate max-w-[200px]">{m.name}</div>
                      </div>
                      <div className="flex items-center gap-3 font-mono-num">
                        <div className="text-right">
                          <div className="text-sm font-semibold text-white">₹{formatInr(m.ltp)}</div>
                          <div className="text-[11px] text-rose-400 font-bold">
                            {formatSignedPct(m.change_pct)} · Vol {formatIndianVolume(m.volume)}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleAddSymbol(m.symbol)}
                          className="px-2.5 py-1 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 text-rose-300 border border-rose-500/30 text-xs font-semibold cursor-pointer"
                        >
                          {symbols.includes(m.symbol) ? 'Inspect' : '+ Track'}
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </section>
          </>
        )}
          </>
        )}
      </main>

      <StockChartModal
        stock={modalStock}
        allStocks={data?.stocks ?? []}
        onSelectStock={openStockChart}
        onClose={() => setChartModalSymbol(null)}
        onCompareWith={handleCompareWith}
      />

      <ConnectorModal
        open={connectorsOpen}
        onClose={() => setConnectorsOpen(false)}
        sources={data?.sources ?? []}
        onSaved={() => fetchDashboard(true)}
      />
    </div>
  );
}

export default App;
