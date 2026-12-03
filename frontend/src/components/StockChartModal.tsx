import { useEffect } from 'react';
import { Clock, Gauge, GitCompareArrows, TrendingDown, TrendingUp, X } from 'lucide-react';
import type { StockSnapshot } from '../types';
import { formatIndianVolume, formatInr, formatSignedInr, formatSignedPct } from '../utils/format';
import { DayRangeBar } from './DayRangeBar';
import { IntradayChart } from './IntradayChart';

interface StockChartModalProps {
  stock: StockSnapshot | null;
  allStocks: StockSnapshot[];
  onSelectStock: (symbol: string) => void;
  onClose: () => void;
  onCompareWith: (symbol: string) => void;
}

export function StockChartModal({
  stock,
  allStocks,
  onSelectStock,
  onClose,
  onCompareWith,
}: StockChartModalProps) {
  useEffect(() => {
    if (!stock) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [stock, onClose]);

  if (!stock) return null;

  const isUp = stock.change_pct >= 0;

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/85 backdrop-blur-sm p-3 sm:p-5 overflow-y-auto"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-6xl rounded-2xl bg-[#0A101B] border border-slate-700/80 shadow-2xl overflow-hidden my-auto"
      >
        {/* Top Modal Header */}
        <div className="px-5 py-4 border-b border-slate-800 flex flex-wrap items-center justify-between gap-3 bg-[#0D1422]">
          <div className="flex flex-wrap items-center gap-3">
            <div>
              <div className="flex items-center gap-2">
                <h3 className="text-xl font-bold text-white">{stock.symbol}</h3>
                <span className="text-[11px] px-2 py-0.5 rounded-full bg-slate-800 text-slate-300 border border-slate-700">
                  {stock.sector}
                </span>
                <span
                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-mono-num font-bold ${
                    isUp
                      ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30'
                      : 'bg-rose-500/15 text-rose-300 border border-rose-500/30'
                  }`}
                >
                  {isUp ? <TrendingUp className="w-3.5 h-3.5" /> : <TrendingDown className="w-3.5 h-3.5" />}
                  ₹{formatInr(stock.ltp)} ({formatSignedPct(stock.change_pct)} / {formatSignedInr(stock.change)})
                </span>
              </div>
              <p className="text-xs text-slate-400 mt-0.5">
                {stock.name} · Prev Close ₹{formatInr(stock.prev_close)} · Open ₹{formatInr(stock.open)}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                onCompareWith(stock.symbol);
                onClose();
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 text-xs font-semibold transition cursor-pointer"
            >
              <GitCompareArrows className="w-3.5 h-3.5" />
              Compare with Stocks
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close chart modal"
              className="p-2 rounded-xl text-slate-400 hover:text-white hover:bg-slate-800 transition cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Quick Stock Switcher Strip */}
        <div className="px-5 py-2.5 border-b border-slate-800/80 bg-slate-950/70 flex items-center gap-1.5 overflow-x-auto">
          <span className="text-[10px] uppercase tracking-wider text-slate-500 font-semibold shrink-0 mr-1">
            Switch Stock:
          </span>
          {allStocks.map((s) => {
            const active = s.symbol === stock.symbol;
            const up = s.change_pct >= 0;
            return (
              <button
                key={s.symbol}
                type="button"
                onClick={() => onSelectStock(s.symbol)}
                className={`shrink-0 px-2.5 py-1 rounded-lg text-xs font-mono-num border transition cursor-pointer ${
                  active
                    ? 'bg-cyan-500/20 border-cyan-500/50 text-white font-semibold'
                    : 'bg-slate-900/80 border-slate-800 text-slate-300 hover:border-slate-700'
                }`}
              >
                <span className="font-sans mr-1.5">{s.symbol}</span>
                <span className={up ? 'text-emerald-400' : 'text-rose-400'}>
                  {formatSignedPct(s.change_pct)}
                </span>
              </button>
            );
          })}
        </div>

        {/* Modal Body: Interactive Chart + Key Metrics Strip */}
        <div className="p-4 sm:p-5 space-y-4 max-h-[82vh] overflow-y-auto">
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
            <div className="sm:col-span-2 rounded-xl bg-slate-900/75 border border-slate-800 p-3.5">
              <div className="text-[11px] text-slate-400 mb-1.5">Day Low ↔ Day High Range</div>
              <DayRangeBar low={stock.low} high={stock.high} ltp={stock.ltp} prevClose={stock.prev_close} />
            </div>

            <div className="rounded-xl bg-slate-900/75 border border-slate-800 p-3.5">
              <div className="flex items-center gap-1.5 text-[11px] text-amber-400 font-medium">
                <Gauge className="w-3.5 h-3.5" />
                Volatility &amp; ATR
              </div>
              <div className="text-base font-bold font-mono-num text-white mt-1">
                {stock.volatility.daily_pct.toFixed(2)}%{' '}
                <span className="text-xs font-normal text-amber-300">({stock.volatility.tier})</span>
              </div>
              <div className="text-[11px] font-mono-num text-slate-400">
                ATR ₹{formatInr(stock.volatility.atr)} · Range {stock.day_range_pct.toFixed(2)}%
              </div>
            </div>

            <div className="rounded-xl bg-slate-900/75 border border-slate-800 p-3.5">
              <div className="flex items-center gap-1.5 text-[11px] text-cyan-400 font-medium">
                <Clock className="w-3.5 h-3.5" />
                Peak Trader Time
              </div>
              <div className="text-base font-bold font-mono-num text-white mt-1">
                {stock.activity.peak_bar_time}
              </div>
              <div className="text-[11px] font-mono-num text-slate-400">
                {stock.activity.peak_15m_window} · Vol {formatIndianVolume(stock.volume)}
              </div>
            </div>
          </div>

          <IntradayChart
            key={stock.symbol}
            stock={stock}
            chartHeight={420}
            onCompareStock={(sym) => {
              onCompareWith(sym);
              onClose();
            }}
          />
        </div>
      </div>
    </div>
  );
}
