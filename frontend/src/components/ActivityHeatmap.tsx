import { useState } from 'react';
import { Clock, Flame } from 'lucide-react';
import type { AggregateTimelineBucket, Bucket15m, StockSnapshot } from '../types';
import { formatIndianVolume } from '../utils/format';

interface ActivityHeatmapProps {
  stocks: StockSnapshot[];
  timeline: AggregateTimelineBucket[];
  selectedSymbol: string;
  onSelectSymbol: (symbol: string) => void;
}

export function ActivityHeatmap({
  stocks,
  timeline,
  selectedSymbol,
  onSelectSymbol,
}: ActivityHeatmapProps) {
  const [hoveredCell, setHoveredCell] = useState<{
    symbol: string;
    bucket: Bucket15m;
    isIndex: boolean;
  } | null>(null);

  const equityStocks = stocks.filter((s) => !s.is_index);
  const displayStocks = equityStocks.length > 0 ? stocks : stocks;
  const timeColumns = timeline.length > 0
    ? timeline.map((t) => t.window)
    : stocks[0]?.activity.buckets_15m.map((b) => b.window) ?? [];

  const maxAggVol = Math.max(...timeline.map((t) => t.total_volume), 1);

  return (
    <section className="rounded-2xl bg-[#0D1422] border border-slate-800/90 p-5 shadow-xl">
      <div className="flex flex-wrap items-start justify-between gap-4 mb-5">
        <div>
          <div className="flex items-center gap-2 text-cyan-400 text-xs font-semibold uppercase tracking-wider mb-1">
            <Clock className="w-4 h-4" />
            Trader Activity Clock · 09:15 to 15:30 IST
          </div>
          <h2 className="text-lg sm:text-xl font-bold text-white">
            When Were Traders Most Active? (15-Min Volume &amp; Surge Heatmap)
          </h2>
          <p className="text-xs sm:text-sm text-slate-400 mt-0.5">
            Brighter cyan cells highlight the exact 15-minute windows where each stock experienced its heaviest trading rush.
          </p>
        </div>

        {hoveredCell ? (
          <div className="rounded-xl bg-slate-900/95 border border-cyan-500/35 px-3.5 py-2 text-xs font-mono-num">
            <div className="flex items-center gap-2 mb-0.5">
              <span className="font-bold text-cyan-300">{hoveredCell.symbol}</span>
              <span className="text-slate-400">{hoveredCell.bucket.window} IST</span>
            </div>
            <div className="flex items-center gap-3 text-slate-200">
              <span>
                Share of Day: <b className="text-cyan-300">{hoveredCell.bucket.share_pct.toFixed(1)}%</b>
              </span>
              {!hoveredCell.isIndex && (
                <span>
                  Vol: <b>{formatIndianVolume(hoveredCell.bucket.volume)}</b>
                </span>
              )}
              <span>
                Swing: <b className="text-amber-300">{hoveredCell.bucket.range_pct.toFixed(2)}%</b>
              </span>
            </div>
          </div>
        ) : (
          <div className="flex items-center gap-2 text-xs text-slate-400 bg-slate-900/70 border border-slate-800 rounded-xl px-3 py-2">
            <Flame className="w-3.5 h-3.5 text-cyan-400" />
            Hover any time cell to inspect exact shares traded &amp; swing
          </div>
        )}
      </div>

      {/* Aggregate market-wide volume bar strip */}
      {timeline.length > 0 && (
        <div className="mb-5 rounded-xl bg-slate-950/60 border border-slate-800/70 p-3.5">
          <div className="flex items-center justify-between text-xs text-slate-400 mb-2">
            <span>Combined Watchlist Share Volume by 15-Min Window</span>
            <span className="font-mono-num text-cyan-300">
              Busiest: {timeline.reduce((a, b) => (b.total_volume > a.total_volume ? b : a)).window} IST
            </span>
          </div>
          <div className="flex items-end gap-1 h-16">
            {timeline.map((t) => {
              const heightPct = Math.max(8, (t.total_volume / maxAggVol) * 100);
              const isPeak = t.total_volume >= maxAggVol * 0.85;
              return (
                <div
                  key={t.window}
                  title={`${t.window} IST · Total Vol: ${formatIndianVolume(t.total_volume)} · Leader: ${t.top_stock}`}
                  className="flex-1 flex flex-col items-center justify-end h-full group"
                >
                  <div
                    className={`w-full rounded-t transition-all ${
                      isPeak
                        ? 'bg-gradient-to-t from-cyan-500 to-emerald-400 shadow-[0_0_12px_rgba(34,211,238,0.45)]'
                        : 'bg-slate-700/80 group-hover:bg-cyan-500/60'
                    }`}
                    style={{ height: `${heightPct}%` }}
                  />
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Heatmap Matrix */}
      <div className="overflow-x-auto">
        <div className="min-w-[880px]">
          <div
            className="grid gap-1 items-center text-[10px] font-mono-num text-slate-400 pb-2"
            style={{ gridTemplateColumns: `165px repeat(${timeColumns.length}, minmax(26px, 1fr))` }}
          >
            <span className="font-sans text-xs font-semibold text-slate-300">Stock · Peak Time</span>
            {timeColumns.map((win, idx) => (
              <span key={win} className="text-center truncate">
                {idx % 2 === 0 ? win.slice(0, 5) : ''}
              </span>
            ))}
          </div>

          <div className="space-y-1.5">
            {displayStocks.map((stock) => {
              const map = new Map(stock.activity.buckets_15m.map((b) => [b.window, b]));
              const maxShare = Math.max(...stock.activity.buckets_15m.map((b) => b.share_pct), 1);
              const isSelected = stock.symbol === selectedSymbol;

              return (
                <div
                  key={stock.symbol}
                  onClick={() => onSelectSymbol(stock.symbol)}
                  className={`grid gap-1 items-center rounded-lg p-1 transition cursor-pointer ${
                    isSelected
                      ? 'bg-cyan-500/10 ring-1 ring-cyan-500/40'
                      : 'hover:bg-slate-900/70'
                  }`}
                  style={{ gridTemplateColumns: `165px repeat(${timeColumns.length}, minmax(26px, 1fr))` }}
                >
                  <div className="pr-2 flex items-center justify-between">
                    <div>
                      <div className="text-xs font-bold text-slate-100">{stock.symbol}</div>
                      <div className="text-[10px] font-mono-num text-cyan-400">
                        Peak {stock.activity.peak_bar_time}
                      </div>
                    </div>
                    <span className="text-[10px] font-mono-num text-slate-400">
                      {stock.activity.peak_volume_surge_x}x
                    </span>
                  </div>

                  {timeColumns.map((win) => {
                    const bk = map.get(win);
                    const intensity = bk ? bk.share_pct / maxShare : 0;
                    const isPeakCell = bk && intensity >= 0.92;
                    return (
                      <div
                        key={win}
                        onMouseEnter={() =>
                          bk && setHoveredCell({ symbol: stock.symbol, bucket: bk, isIndex: stock.is_index })
                        }
                        onMouseLeave={() => setHoveredCell(null)}
                        className={`h-7 rounded-[5px] transition-transform hover:scale-110 ${
                          isPeakCell ? 'ring-1 ring-white/70' : ''
                        }`}
                        style={{
                          backgroundColor: bk
                            ? `rgba(6, 182, 212, ${(0.1 + intensity * 0.85).toFixed(2)})`
                            : 'rgba(15, 23, 42, 0.5)',
                        }}
                      />
                    );
                  })}
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </section>
  );
}
