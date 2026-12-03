import { Activity, Clock, Gauge, Layers, TrendingDown, TrendingUp } from 'lucide-react';
import type { StockSnapshot } from '../types';
import { formatIndianVolume, formatInr, formatSignedInr, formatSignedPct } from '../utils/format';
import { DayRangeBar } from './DayRangeBar';

interface StockInspectorProps {
  stock: StockSnapshot;
}

export function StockInspector({ stock }: StockInspectorProps) {
  const isUp = stock.change_pct >= 0;
  const tv = stock.platform_quotes.tradingview;
  const gw = stock.platform_quotes.groww;
  const zk = stock.platform_quotes.zerodha;

  return (
    <div className="space-y-4">
      {/* Selected Stock Core Quote & Day Range Card */}
      <div className="rounded-2xl bg-[#0D1422] border border-slate-800/90 p-5 shadow-xl">
        <div className="flex items-start justify-between gap-3 mb-4">
          <div>
            <div className="flex items-center gap-2">
              <span className="text-lg font-bold text-white">{stock.symbol}</span>
              <span className="text-[11px] px-2 py-0.5 rounded-full bg-slate-800 text-slate-300 border border-slate-700">
                {stock.sector}
              </span>
            </div>
            <p className="text-xs text-slate-400 mt-0.5">{stock.name}</p>
          </div>
          <div className="text-right font-mono-num">
            <div className="text-2xl font-bold text-white">₹{formatInr(stock.ltp)}</div>
            <div
              className={`inline-flex items-center gap-1 text-xs font-semibold ${
                isUp ? 'text-emerald-400' : 'text-rose-400'
              }`}
            >
              {isUp ? <TrendingUp className="w-3.5 h-3.5" /> : <TrendingDown className="w-3.5 h-3.5" />}
              {formatSignedInr(stock.change)} ({formatSignedPct(stock.change_pct)})
            </div>
          </div>
        </div>

        <DayRangeBar low={stock.low} high={stock.high} ltp={stock.ltp} prevClose={stock.prev_close} />

        <div className="grid grid-cols-3 gap-2.5 mt-4 pt-4 border-t border-slate-800/80 text-xs font-mono-num">
          <div className="rounded-lg bg-slate-900/70 p-2.5">
            <div className="text-[10px] text-slate-400 font-sans">Prev Close</div>
            <div className="text-sm font-semibold text-slate-200 mt-0.5">₹{formatInr(stock.prev_close)}</div>
          </div>
          <div className="rounded-lg bg-slate-900/70 p-2.5">
            <div className="text-[10px] text-slate-400 font-sans">Day Open (Gap)</div>
            <div className="text-sm font-semibold text-slate-200 mt-0.5">
              ₹{formatInr(stock.open)}{' '}
              <span className={`text-[11px] ${stock.gap_pct >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                {formatSignedPct(stock.gap_pct)}
              </span>
            </div>
          </div>
          <div className="rounded-lg bg-slate-900/70 p-2.5">
            <div className="text-[10px] text-slate-400 font-sans">Turnover</div>
            <div className="text-sm font-semibold text-cyan-300 mt-0.5">
              {stock.turnover_cr > 0 ? `₹${formatInr(stock.turnover_cr)} Cr` : 'Index'}
            </div>
          </div>
        </div>
      </div>

      {/* Volatility & Peak Trader Time Card */}
      <div className="rounded-2xl bg-[#0D1422] border border-slate-800/90 p-5 shadow-xl space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-amber-400">
            <Gauge className="w-4 h-4" />
            Volatility &amp; Peak Trader Window
          </div>
          <span
            className={`px-2 py-0.5 rounded-full text-[11px] font-semibold border ${
              stock.volatility.tier === 'Extreme'
                ? 'bg-rose-500/15 text-rose-300 border-rose-500/30'
                : stock.volatility.tier === 'High'
                  ? 'bg-amber-500/15 text-amber-300 border-amber-500/30'
                  : 'bg-cyan-500/15 text-cyan-300 border-cyan-500/30'
            }`}
          >
            {stock.volatility.tier} Volatility
          </span>
        </div>

        <div className="grid grid-cols-2 gap-2.5 text-xs font-mono-num">
          <div className="rounded-xl bg-slate-900/70 border border-slate-800/80 p-3">
            <div className="text-[11px] text-slate-400 font-sans">Daily / Range Vol</div>
            <div className="text-base font-bold text-amber-300 mt-0.5">
              {stock.volatility.daily_pct.toFixed(2)}%{' '}
              <span className="text-xs font-normal text-slate-400">
                / {stock.volatility.intraday_range_pct.toFixed(2)}%
              </span>
            </div>
            <div className="text-[11px] text-slate-400 mt-0.5">
              ATR ₹{formatInr(stock.volatility.atr)} · 5m RV {stock.volatility.realized_5m_pct.toFixed(2)}%
            </div>
          </div>

          <div className="rounded-xl bg-cyan-950/25 border border-cyan-500/25 p-3">
            <div className="flex items-center gap-1 text-[11px] text-cyan-300 font-sans">
              <Clock className="w-3 h-3" />
              Peak Activity Time
            </div>
            <div className="text-base font-bold text-white mt-0.5">{stock.activity.peak_bar_time}</div>
            <div className="text-[11px] text-cyan-300/90 mt-0.5">
              {stock.activity.peak_15m_window} ({stock.activity.peak_volume_surge_x}x spike)
            </div>
          </div>
        </div>

        {/* 3-Phase Intraday Trader Activity Split */}
        <div>
          <div className="text-[11px] font-medium text-slate-400 mb-2 flex items-center gap-1.5">
            <Activity className="w-3.5 h-3.5 text-cyan-400" />
            Session Phase Breakdown (Where Traders Participated)
          </div>
          <div className="space-y-2">
            {stock.activity.session_phases.map((ph) => (
              <div key={ph.phase} className="text-xs">
                <div className="flex items-center justify-between mb-1">
                  <span className="text-slate-300">
                    {ph.phase}{' '}
                    <span className="text-[10px] font-mono-num text-slate-500">{ph.window}</span>
                  </span>
                  <span className="font-mono-num text-slate-200">
                    <b>{ph.share_pct.toFixed(1)}%</b>{' '}
                    <span
                      className={`text-[11px] ml-1 ${
                        ph.price_change_pct >= 0 ? 'text-emerald-400' : 'text-rose-400'
                      }`}
                    >
                      ({formatSignedPct(ph.price_change_pct)})
                    </span>
                  </span>
                </div>
                <div className="h-1.5 rounded-full bg-slate-800 overflow-hidden">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-cyan-500 to-emerald-400"
                    style={{ width: `${Math.min(100, ph.share_pct)}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Multi-Platform Comparison Card */}
      <div className="rounded-2xl bg-[#0D1422] border border-slate-800/90 p-5 shadow-xl">
        <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-slate-300 mb-3">
          <Layers className="w-4 h-4 text-cyan-400" />
          Cross-Platform Feed Verification
        </div>

        <div className="space-y-2 text-xs">
          <div className="flex items-center justify-between rounded-lg bg-slate-900/75 px-3 py-2 border border-slate-800/70">
            <div>
              <span className="font-semibold text-white">TradingView</span>
              <span className="ml-2 text-[11px] text-slate-400">
                RSI {stock.technicals.rsi_14 ?? '—'} · {tv.signal}
              </span>
            </div>
            <span className="font-mono-num text-slate-200">
              {tv.available ? `₹${formatInr(tv.ltp)} (${formatSignedPct(tv.change_pct)})` : 'Unavailable'}
            </span>
          </div>

          <div className="flex items-center justify-between rounded-lg bg-slate-900/75 px-3 py-2 border border-slate-800/70">
            <div>
              <span className="font-semibold text-emerald-300">Groww</span>
              <span className="ml-2 text-[11px] text-slate-400">
                {gw.available && gw.volume ? `Vol ${formatIndianVolume(gw.volume)}` : stock.is_index ? 'Charting' : 'Standby'}
              </span>
            </div>
            <span className="font-mono-num text-slate-200">
              {gw.available ? `₹${formatInr(gw.ltp)} (${formatSignedPct(gw.change_pct)})` : stock.is_index ? '5m Candles Live' : '—'}
            </span>
          </div>

          <div className="flex items-center justify-between rounded-lg bg-slate-900/75 px-3 py-2 border border-slate-800/70">
            <div>
              <span className="font-semibold text-sky-300">Zerodha Kite</span>
              <span className="ml-2 text-[11px] text-slate-400">
                {zk.available ? 'Live Tick Synced' : 'Needs Kite Token in Connectors'}
              </span>
            </div>
            <span className="font-mono-num text-slate-400">
              {zk.available ? `₹${formatInr(zk.ltp)}` : 'Optional'}
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
