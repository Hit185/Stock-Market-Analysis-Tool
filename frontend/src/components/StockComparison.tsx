import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ColorType,
  CrosshairMode,
  LineSeries,
  createChart,
  type Time,
  type UTCTimestamp,
} from 'lightweight-charts';
import { Check, GitCompareArrows, Layers } from 'lucide-react';
import type { ChartTimeframe, ChartsApiResponse, StockSnapshot } from '../types';
import {
  formatIndianVolume,
  formatInr,
  formatIstDateTime,
  formatIstTime,
  formatSignedPct,
} from '../utils/format';

interface StockComparisonProps {
  stocks: StockSnapshot[];
  compareSymbols: string[];
  onChangeCompareSymbols: (symbols: string[]) => void;
  onOpenStockChart: (stock: StockSnapshot) => void;
}

const LINE_COLORS = [
  '#06B6D4', // Cyan
  '#10B981', // Emerald
  '#F59E0B', // Amber
  '#F43F5E', // Rose
  '#A855F7', // Violet
  '#38BDF8', // Sky
  '#EC4899', // Pink
];

const TIMEFRAMES: { key: ChartTimeframe; label: string; desc: string }[] = [
  { key: '1m', label: '1m', desc: '1 Min (Today)' },
  { key: '5m', label: '5m', desc: '5 Min (5 Days)' },
  { key: '30m', label: '30m', desc: '30 Min (1 Month)' },
  { key: '1d', label: '1D', desc: '1 Day (1 Year)' },
];

export function StockComparison({
  stocks,
  compareSymbols,
  onChangeCompareSymbols,
  onOpenStockChart,
}: StockComparisonProps) {
  const [timeframe, setTimeframe] = useState<ChartTimeframe>('5m');
  const [chartData, setChartData] = useState<ChartsApiResponse | null>(null);
  const [loading, setLoading] = useState<boolean>(false);
  const [hoverPoints, setHoverPoints] = useState<Record<string, { pct: number; price: number; label: string }>>({});
  const chartHostRef = useRef<HTMLDivElement | null>(null);

  const validCompareSymbols = useMemo(() => {
    const available = new Set(stocks.map((s) => s.symbol));
    const filtered = compareSymbols.filter((sym) => available.has(sym));
    if (filtered.length >= 2) return filtered;
    return stocks.slice(0, Math.min(3, stocks.length)).map((s) => s.symbol);
  }, [compareSymbols, stocks]);

  const symbolsKey = validCompareSymbols.join(',');

  useEffect(() => {
    if (validCompareSymbols.length < 2) return;
    let cancelled = false;
    setLoading(true);

    fetch(`/api/charts?symbols=${encodeURIComponent(symbolsKey)}&timeframe=${timeframe}`)
      .then((res) => (res.ok ? res.json() : Promise.reject(new Error('Comparison fetch failed'))))
      .then((json: ChartsApiResponse) => {
        if (!cancelled) {
          setChartData(json);
          setHoverPoints({});
        }
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [symbolsKey, timeframe, validCompareSymbols.length]);

  useEffect(() => {
    if (!chartHostRef.current || !chartData) return;
    const container = chartHostRef.current;

    const chart = createChart(container, {
      layout: {
        background: { type: ColorType.Solid, color: '#0A101B' },
        textColor: '#94A3B8',
        fontFamily: "'JetBrains Mono', monospace",
      },
      grid: {
        vertLines: { color: '#152033' },
        horzLines: { color: '#152033' },
      },
      crosshair: {
        mode: CrosshairMode.Normal,
        vertLine: { color: '#38BDF8', width: 1, labelBackgroundColor: '#0E1726' },
        horzLine: { color: '#38BDF8', width: 1, labelBackgroundColor: '#0E1726' },
      },
      rightPriceScale: {
        borderColor: '#1E293B',
      },
      localization: {
        priceFormatter: (val: number) => `${val > 0 ? '+' : ''}${val.toFixed(2)}%`,
        timeFormatter: (time: Time) =>
          typeof time === 'number' ? formatIstDateTime(time, timeframe) : String(time),
      },
      timeScale: {
        borderColor: '#1E293B',
        timeVisible: timeframe !== '1d',
        secondsVisible: false,
        tickMarkFormatter: (time: Time) => {
          if (typeof time !== 'number') return String(time);
          if (timeframe === '1d' || timeframe === '30m') {
            return new Intl.DateTimeFormat('en-IN', {
              timeZone: 'Asia/Kolkata',
              day: '2-digit',
              month: 'short',
            }).format(new Date(time * 1000));
          }
          return formatIstTime(time);
        },
      },
      width: container.clientWidth,
      height: 360,
    });

    const lookupByTs = new Map<number, Record<string, { pct: number; price: number; label: string }>>();
    let baselineAdded = false;

    validCompareSymbols.forEach((sym, index) => {
      const symSeries = chartData.series[sym];
      if (!symSeries || symSeries.bars.length === 0) return;

      const color = LINE_COLORS[index % LINE_COLORS.length];
      const line = chart.addSeries(LineSeries, {
        color,
        lineWidth: 2,
        title: sym,
        priceLineVisible: false,
      });

      if (!baselineAdded) {
        line.createPriceLine({
          price: 0,
          color: '#475569',
          lineWidth: 1,
          lineStyle: 2,
          axisLabelVisible: true,
          title: '0%',
        });
        baselineAdded = true;
      }

      const lineData = symSeries.bars.map((b) => {
        const entry = lookupByTs.get(b.ts) ?? {};
        entry[sym] = {
          pct: b.pct_from_start,
          price: b.close,
          label: formatIstDateTime(b.ts, timeframe),
        };
        lookupByTs.set(b.ts, entry);
        return {
          time: b.ts as UTCTimestamp,
          value: b.pct_from_start,
        };
      });

      line.setData(lineData);
    });

    chart.timeScale().fitContent();

    chart.subscribeCrosshairMove((param) => {
      if (typeof param.time === 'number') {
        const match = lookupByTs.get(param.time);
        if (match) {
          setHoverPoints(match);
          return;
        }
      }
      setHoverPoints({});
    });

    const ro = new ResizeObserver(() => {
      if (chartHostRef.current) {
        chart.applyOptions({ width: chartHostRef.current.clientWidth });
      }
    });
    ro.observe(container);

    return () => {
      ro.disconnect();
      chart.remove();
    };
  }, [chartData, timeframe, validCompareSymbols]);

  function toggleSymbol(sym: string) {
    if (validCompareSymbols.includes(sym)) {
      if (validCompareSymbols.length <= 2) return;
      onChangeCompareSymbols(validCompareSymbols.filter((s) => s !== sym));
    } else {
      onChangeCompareSymbols([...validCompareSymbols, sym]);
    }
  }

  function applyPreset(candidates: string[]) {
    const existing = new Set(stocks.map((s) => s.symbol));
    const filtered = candidates.filter((c) => existing.has(c));
    if (filtered.length >= 2) {
      onChangeCompareSymbols(filtered);
    }
  }

  const comparedStockRows = useMemo(
    () =>
      validCompareSymbols
        .map((sym) => stocks.find((s) => s.symbol === sym))
        .filter((s): s is StockSnapshot => Boolean(s)),
    [stocks, validCompareSymbols],
  );

  // Determine best vs worst performer inside the active comparison timeframe.
  const windowStats = useMemo(() => {
    if (!chartData) return [];
    return validCompareSymbols
      .map((sym) => {
        const bars = chartData.series[sym]?.bars ?? [];
        const last = bars[bars.length - 1];
        return last ? { symbol: sym, pct: last.pct_from_start, price: last.close } : null;
      })
      .filter((x): x is { symbol: string; pct: number; price: number } => Boolean(x))
      .sort((a, b) => b.pct - a.pct);
  }, [chartData, validCompareSymbols]);

  return (
    <section
      id="compare-studio"
      className="rounded-2xl bg-[#0D1422] border border-slate-800/90 p-5 shadow-xl space-y-5"
    >
      {/* Header + Presets + Timeframe Switcher */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-cyan-400 text-xs font-semibold uppercase tracking-wider mb-1">
            <GitCompareArrows className="w-4 h-4" />
            Multi-Stock Performance Overlay (Select 2 or More)
          </div>
          <h2 className="text-lg sm:text-xl font-bold text-white">
            Compare Stocks Side-by-Side (% Return, Volatility &amp; Trader Activity)
          </h2>
          <p className="text-xs sm:text-sm text-slate-400 mt-0.5">
            Toggle any 2 or more stocks to compare normalized % moves across 1m, 5m, 30m, or 1D charts.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center rounded-xl bg-slate-900/90 border border-slate-800 p-1">
            {TIMEFRAMES.map((tf) => (
              <button
                key={tf.key}
                type="button"
                onClick={() => setTimeframe(tf.key)}
                title={tf.desc}
                className={`px-3 py-1.5 rounded-lg text-xs font-mono-num font-semibold transition cursor-pointer ${
                  timeframe === tf.key
                    ? 'bg-cyan-500 text-slate-950 shadow'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                {tf.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Stock Multi-Select Toggle Pills & Quick Presets */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-slate-950/60 border border-slate-800/80 p-3">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 mr-1">
            Comparing ({validCompareSymbols.length}):
          </span>
          {stocks.map((s) => {
            const idx = validCompareSymbols.indexOf(s.symbol);
            const active = idx !== -1;
            const color = active ? LINE_COLORS[idx % LINE_COLORS.length] : undefined;
            return (
              <button
                key={s.symbol}
                type="button"
                onClick={() => toggleSymbol(s.symbol)}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-medium border transition cursor-pointer ${
                  active
                    ? 'bg-slate-900 text-white border-slate-600 shadow-sm'
                    : 'bg-slate-950/80 text-slate-400 border-slate-800 hover:text-slate-200 hover:border-slate-700'
                }`}
              >
                <span
                  className="w-2.5 h-2.5 rounded-full border border-slate-600 flex items-center justify-center"
                  style={active ? { backgroundColor: color, borderColor: color } : undefined}
                >
                  {active && <Check className="w-2 h-2 text-slate-950 stroke-[3]" />}
                </span>
                <span>{s.symbol}</span>
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
          <span className="text-slate-500 mr-1">Presets:</span>
          <button
            type="button"
            onClick={() => applyPreset(['HDFCBANK', 'SBIN'])}
            className="px-2 py-1 rounded-md bg-slate-900 hover:bg-slate-800 text-slate-300 border border-slate-800 cursor-pointer"
          >
            Banks (HDFC vs SBI)
          </button>
          <button
            type="button"
            onClick={() => applyPreset(['TMCV', 'TMPV', 'TATASTEEL'])}
            className="px-2 py-1 rounded-md bg-slate-900 hover:bg-slate-800 text-slate-300 border border-slate-800 cursor-pointer"
          >
            Tata Group
          </button>
          <button
            type="button"
            onClick={() => applyPreset(['NIFTY', 'RPOWER', 'TATASTEEL'])}
            className="px-2 py-1 rounded-md bg-slate-900 hover:bg-slate-800 text-slate-300 border border-slate-800 cursor-pointer"
          >
            Index vs High-Beta
          </button>
          <button
            type="button"
            onClick={() => onChangeCompareSymbols(stocks.map((s) => s.symbol))}
            className="px-2 py-1 rounded-md bg-cyan-500/10 hover:bg-cyan-500/20 text-cyan-300 border border-cyan-500/30 cursor-pointer"
          >
            All ({stocks.length})
          </button>
        </div>
      </div>

      {/* Live Multi-Stock Overlay Legend + Outperformer Strip */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5">
          {validCompareSymbols.map((sym, idx) => {
            const color = LINE_COLORS[idx % LINE_COLORS.length];
            const hover = hoverPoints[sym];
            const fallbackLast = chartData?.series[sym]?.bars.slice(-1)[0];
            const pct = hover ? hover.pct : fallbackLast?.pct_from_start;
            const price = hover ? hover.price : fallbackLast?.close;
            return (
              <div
                key={sym}
                className="inline-flex items-center gap-2 rounded-lg bg-slate-900/80 border border-slate-800 px-3 py-1.5 text-xs font-mono-num"
              >
                <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: color }} />
                <span className="font-sans font-bold text-white">{sym}</span>
                {price !== undefined && <span className="text-slate-300">₹{formatInr(price)}</span>}
                {pct !== undefined && (
                  <span className={pct >= 0 ? 'text-emerald-400 font-semibold' : 'text-rose-400 font-semibold'}>
                    {formatSignedPct(pct)}
                  </span>
                )}
              </div>
            );
          })}
        </div>

        <div className="flex items-center gap-2 text-xs">
          {loading && <span className="text-cyan-300 animate-pulse">Syncing {timeframe} overlay...</span>}
          {!loading && windowStats.length >= 2 && (
            <div className="inline-flex items-center gap-2 rounded-lg bg-slate-900/80 border border-slate-800 px-3 py-1.5 font-mono-num">
              <Layers className="w-3.5 h-3.5 text-cyan-400" />
              <span className="text-slate-400 font-sans">Leader:</span>
              <span className="text-emerald-400 font-bold">
                {windowStats[0].symbol} ({formatSignedPct(windowStats[0].pct)})
              </span>
              <span className="text-slate-600">|</span>
              <span className="text-slate-400 font-sans">Laggard:</span>
              <span className="text-rose-400 font-bold">
                {windowStats[windowStats.length - 1].symbol} ({formatSignedPct(windowStats[windowStats.length - 1].pct)})
              </span>
            </div>
          )}
        </div>
      </div>

      {/* Multi-Line Normalized Performance Chart */}
      <div ref={chartHostRef} className="w-full rounded-xl overflow-hidden border border-slate-800/70" />

      {/* Side-by-Side Comparison Metrics Table */}
      <div className="overflow-x-auto">
        <table className="w-full text-left border-collapse text-xs sm:text-sm">
          <thead>
            <tr className="border-b border-slate-800 text-[11px] uppercase tracking-wider text-slate-400 bg-slate-950/40">
              <th className="py-2.5 px-3">Compared Stock</th>
              <th className="py-2.5 px-3 text-right">LTP (vs Prev)</th>
              <th className="py-2.5 px-3 text-right">Day Change</th>
              <th className="py-2.5 px-3 text-right">Day Low – High</th>
              <th className="py-2.5 px-3 text-right">Volatility %</th>
              <th className="py-2.5 px-3 text-right">Volume / Turnover</th>
              <th className="py-2.5 px-3">Peak Activity Time</th>
              <th className="py-2.5 px-3">TV Bias</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-800/60 font-mono-num">
            {comparedStockRows.map((s, idx) => {
              const color = LINE_COLORS[idx % LINE_COLORS.length];
              const isUp = s.change_pct >= 0;
              return (
                <tr key={s.symbol} className="hover:bg-slate-800/30 transition">
                  <td className="py-3 px-3 font-sans">
                    <button
                      type="button"
                      onClick={() => onOpenStockChart(s)}
                      className="inline-flex items-center gap-2 font-bold text-white hover:text-cyan-300 cursor-pointer"
                    >
                      <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: color }} />
                      <span className="underline decoration-slate-700 hover:decoration-cyan-400 underline-offset-4">
                        {s.symbol}
                      </span>
                    </button>
                  </td>
                  <td className="py-3 px-3 text-right">
                    <span className="text-white font-semibold">₹{formatInr(s.ltp)}</span>
                    <span className="text-[11px] text-slate-400 ml-1.5">(₹{formatInr(s.prev_close)})</span>
                  </td>
                  <td className={`py-3 px-3 text-right font-bold ${isUp ? 'text-emerald-400' : 'text-rose-400'}`}>
                    {formatSignedPct(s.change_pct)}
                  </td>
                  <td className="py-3 px-3 text-right text-slate-300">
                    ₹{formatInr(s.low)} – ₹{formatInr(s.high)}
                  </td>
                  <td className="py-3 px-3 text-right text-amber-300 font-semibold">
                    {s.volatility.daily_pct.toFixed(2)}%
                  </td>
                  <td className="py-3 px-3 text-right text-slate-200">
                    {formatIndianVolume(s.volume)}{' '}
                    {s.turnover_cr > 0 && (
                      <span className="text-[11px] text-cyan-300">(₹{formatInr(s.turnover_cr, 0)} Cr)</span>
                    )}
                  </td>
                  <td className="py-3 px-3 text-cyan-300">
                    {s.activity.peak_bar_time} ({s.activity.peak_volume_surge_x}x)
                  </td>
                  <td className="py-3 px-3 font-sans text-xs text-slate-300">{s.technicals.signal}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}
