import { useEffect, useMemo, useRef, useState } from 'react';
import {
  CandlestickSeries,
  ColorType,
  CrosshairMode,
  HistogramSeries,
  createChart,
  type Time,
  type UTCTimestamp,
} from 'lightweight-charts';
import {
  BarChart3,
  CalendarDays,
  CandlestickChart,
  GitCompareArrows,
  Maximize2,
  Sparkles,
} from 'lucide-react';
import type { ChartBar, ChartTimeframe, ChartsApiResponse, StockSnapshot } from '../types';
import {
  formatIndianVolume,
  formatInr,
  formatIstDateTime,
  formatIstTime,
  formatSignedPct,
} from '../utils/format';

interface IntradayChartProps {
  stock: StockSnapshot;
  chartHeight?: number;
  onExpandChart?: (stock: StockSnapshot) => void;
  onCompareStock?: (symbol: string) => void;
  initialTimeframe?: ChartTimeframe;
}

type ChartMode = 'candles' | 'tradingview' | 'multiday';

const TIMEFRAMES: { key: ChartTimeframe; label: string; sub: string; tvInterval: string }[] = [
  { key: '1m', label: '1m', sub: '1 Min', tvInterval: '1' },
  { key: '5m', label: '5m', sub: '5 Min', tvInterval: '5' },
  { key: '30m', label: '30m', sub: '30 Min', tvInterval: '30' },
  { key: '1d', label: '1D', sub: 'Daily', tvInterval: 'D' },
];

export function IntradayChart({
  stock,
  chartHeight = 360,
  onExpandChart,
  onCompareStock,
  initialTimeframe = '5m',
}: IntradayChartProps) {
  const [mode, setMode] = useState<ChartMode>('candles');
  const [timeframe, setTimeframe] = useState<ChartTimeframe>(initialTimeframe);
  const [tfCache, setTfCache] = useState<Record<string, ChartBar[]>>({});
  const [loadingTf, setLoadingTf] = useState<boolean>(false);
  const [hoveredState, setHoveredState] = useState<{
    key: string;
    bar: { timeLabel: string; open: number; high: number; low: number; close: number; volume: number; swingPct: number };
  } | null>(null);

  const chartContainerRef = useRef<HTMLDivElement | null>(null);
  const tvWidgetRef = useRef<HTMLDivElement | null>(null);

  const cacheKey = `${stock.symbol}:${timeframe}`;

  // Fetch bars for 1m, 5m, 30m, 1d from /api/charts.
  useEffect(() => {
    if (mode !== 'candles') return;
    if (tfCache[cacheKey]) return;

    let cancelled = false;
    setLoadingTf(true);
    fetch(`/api/charts?symbols=${encodeURIComponent(stock.symbol)}&timeframe=${timeframe}`)
      .then((res) => (res.ok ? res.json() : Promise.reject(new Error('Chart fetch failed'))))
      .then((json: ChartsApiResponse) => {
        if (cancelled) return;
        const bars = json.series[stock.symbol]?.bars ?? [];
        setTfCache((prev) => ({ ...prev, [cacheKey]: bars }));
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setLoadingTf(false);
      });

    return () => {
      cancelled = true;
    };
  }, [cacheKey, mode, stock.symbol, tfCache, timeframe]);

  const activeBars = useMemo(() => {
    const cached = tfCache[cacheKey];
    if (cached && cached.length > 0) {
      return cached.map((b) => ({
        ts: b.ts,
        timeLabel: formatIstDateTime(b.ts, timeframe),
        open: b.open,
        high: b.high,
        low: b.low,
        close: b.close,
        volume: b.volume,
        swingPct: b.open > 0 ? ((b.high - b.low) / b.open) * 100 : 0,
      }));
    }
    if (timeframe === '5m') {
      return stock.activity.bars.map((b) => ({
        ts: b.ts,
        timeLabel: `${b.time_ist} IST`,
        open: b.open,
        high: b.high,
        low: b.low,
        close: b.close,
        volume: b.volume,
        swingPct: b.swing_pct,
      }));
    }
    return [];
  }, [cacheKey, stock.activity.bars, tfCache, timeframe]);

  const hoveredBar = hoveredState?.key === cacheKey ? hoveredState.bar : null;
  const fallbackBar = activeBars[activeBars.length - 1] ?? null;
  const displayBar = hoveredBar ?? fallbackBar;

  // Render Lightweight Charts Candlesticks + Volume Histogram.
  useEffect(() => {
    if (mode !== 'candles' || !chartContainerRef.current) return;
    const container = chartContainerRef.current;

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
        timeFormatter: (time: Time) => {
          if (typeof time === 'number') {
            return formatIstDateTime(time, timeframe);
          }
          return String(time);
        },
      },
      timeScale: {
        borderColor: '#1E293B',
        timeVisible: timeframe !== '1d',
        secondsVisible: false,
        tickMarkFormatter: (time: Time) => {
          if (typeof time === 'number') {
            if (timeframe === '1d') {
              return new Intl.DateTimeFormat('en-IN', {
                timeZone: 'Asia/Kolkata',
                day: '2-digit',
                month: 'short',
              }).format(new Date(time * 1000));
            }
            if (timeframe === '30m') {
              return new Intl.DateTimeFormat('en-IN', {
                timeZone: 'Asia/Kolkata',
                day: '2-digit',
                month: 'short',
              }).format(new Date(time * 1000));
            }
            return formatIstTime(time);
          }
          return String(time);
        },
      },
      width: container.clientWidth,
      height: chartHeight,
    });

    const candleSeries = chart.addSeries(CandlestickSeries, {
      upColor: '#10B981',
      downColor: '#F43F5E',
      borderVisible: false,
      wickUpColor: '#34D399',
      wickDownColor: '#FB7185',
    });

    if (timeframe === '1m' || timeframe === '5m') {
      candleSeries.createPriceLine({
        price: stock.prev_close,
        color: '#94A3B8',
        lineWidth: 1,
        lineStyle: 2,
        axisLabelVisible: true,
        title: 'Prev Close',
      });
    }

    candleSeries.setData(
      activeBars.map((b) => ({
        time: b.ts as UTCTimestamp,
        open: b.open,
        high: b.high,
        low: b.low,
        close: b.close,
      })),
    );

    const volumeSeries = chart.addSeries(HistogramSeries, {
      priceFormat: { type: 'volume' },
      priceScaleId: 'volume',
    });
    chart.priceScale('volume').applyOptions({
      scaleMargins: { top: 0.76, bottom: 0 },
    });

    const useProxy = stock.is_index || activeBars.every((b) => b.volume === 0);
    const maxMetric = Math.max(
      ...activeBars.map((b) => (useProxy ? b.swingPct : b.volume)),
      1,
    );

    volumeSeries.setData(
      activeBars.map((b) => {
        const val = useProxy ? b.swingPct : b.volume;
        const isPeak = val >= maxMetric * 0.82;
        const isUp = b.close >= b.open;
        return {
          time: b.ts as UTCTimestamp,
          value: useProxy ? b.swingPct * 100 : b.volume,
          color: isPeak
            ? 'rgba(34, 211, 238, 0.9)'
            : isUp
              ? 'rgba(16, 185, 129, 0.48)'
              : 'rgba(244, 63, 94, 0.48)',
        };
      }),
    );

    chart.timeScale().fitContent();

    const barByTs = new Map(activeBars.map((b) => [b.ts, b]));
    chart.subscribeCrosshairMove((param) => {
      if (typeof param.time === 'number') {
        const match = barByTs.get(param.time);
        if (match) setHoveredState({ key: cacheKey, bar: match });
      } else {
        setHoveredState(null);
      }
    });

    const ro = new ResizeObserver(() => {
      if (chartContainerRef.current) {
        chart.applyOptions({ width: chartContainerRef.current.clientWidth });
      }
    });
    ro.observe(container);

    return () => {
      ro.disconnect();
      chart.remove();
    };
  }, [activeBars, cacheKey, chartHeight, mode, stock.is_index, stock.prev_close, timeframe]);

  // Render official TradingView Embedded Advanced Chart Widget synced to selected timeframe.
  useEffect(() => {
    if (mode !== 'tradingview' || !tvWidgetRef.current) return;
    const host = tvWidgetRef.current;
    host.innerHTML = '';
    const wrapper = document.createElement('div');
    wrapper.className = 'tradingview-widget-container__widget';
    wrapper.style.height = `${chartHeight + 20}px`;
    wrapper.style.width = '100%';
    host.appendChild(wrapper);

    const tvInterval = TIMEFRAMES.find((t) => t.key === timeframe)?.tvInterval ?? '5';
    const script = document.createElement('script');
    script.src = 'https://s3.tradingview.com/external-embedding/embed-widget-advanced-chart.js';
    script.type = 'text/javascript';
    script.async = true;
    script.innerHTML = JSON.stringify({
      autosize: true,
      symbol: stock.tv_ticker,
      interval: tvInterval,
      timezone: 'Asia/Kolkata',
      theme: 'dark',
      style: '1',
      locale: 'en',
      backgroundColor: 'rgba(10, 16, 27, 1)',
      gridColor: 'rgba(30, 41, 59, 0.5)',
      hide_top_toolbar: false,
      allow_symbol_change: false,
      save_image: false,
      support_host: 'https://www.tradingview.com',
    });
    host.appendChild(script);

    return () => {
      host.innerHTML = '';
    };
  }, [chartHeight, mode, stock.tv_ticker, timeframe]);

  return (
    <div className="rounded-2xl bg-[#0D1422] border border-slate-800/90 p-4 sm:p-5 shadow-xl">
      {/* Top Toolbar: Chart Mode + Timeframe Switcher (1m, 5m, 30m, 1D) + Actions */}
      <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setMode('candles')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition cursor-pointer ${
              mode === 'candles'
                ? 'bg-cyan-500/15 text-cyan-300 border border-cyan-500/40'
                : 'bg-slate-900/80 text-slate-400 border border-slate-800 hover:text-slate-200'
            }`}
          >
            <CandlestickChart className="w-3.5 h-3.5" />
            Candles &amp; Volume
          </button>
          <button
            type="button"
            onClick={() => setMode('tradingview')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition cursor-pointer ${
              mode === 'tradingview'
                ? 'bg-cyan-500/15 text-cyan-300 border border-cyan-500/40'
                : 'bg-slate-900/80 text-slate-400 border border-slate-800 hover:text-slate-200'
            }`}
          >
            <Sparkles className="w-3.5 h-3.5" />
            TradingView Live
          </button>
          <button
            type="button"
            onClick={() => setMode('multiday')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition cursor-pointer ${
              mode === 'multiday'
                ? 'bg-cyan-500/15 text-cyan-300 border border-cyan-500/40'
                : 'bg-slate-900/80 text-slate-400 border border-slate-800 hover:text-slate-200'
            }`}
          >
            <CalendarDays className="w-3.5 h-3.5" />
            5-Day Volatility
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* 1m, 5m, 30m, 1D Timeframe Selector */}
          {mode !== 'multiday' && (
            <div className="inline-flex items-center rounded-xl bg-slate-900/90 border border-slate-800 p-1">
              {TIMEFRAMES.map((tf) => (
                <button
                  key={tf.key}
                  type="button"
                  onClick={() => setTimeframe(tf.key)}
                  title={`${tf.sub} timeframe`}
                  className={`px-2.5 py-1 rounded-lg text-xs font-mono-num font-semibold transition cursor-pointer ${
                    timeframe === tf.key
                      ? 'bg-cyan-500 text-slate-950 shadow'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  {tf.label}
                </button>
              ))}
            </div>
          )}

          {onCompareStock && (
            <button
              type="button"
              onClick={() => onCompareStock(stock.symbol)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900 border border-slate-700 hover:border-cyan-500/50 text-xs font-medium text-cyan-300 transition cursor-pointer"
            >
              <GitCompareArrows className="w-3.5 h-3.5" />
              Compare
            </button>
          )}

          {onExpandChart && (
            <button
              type="button"
              onClick={() => onExpandChart(stock)}
              title="Open expanded stock chart modal"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900 border border-slate-700 hover:border-cyan-500/50 text-xs font-medium text-slate-200 transition cursor-pointer"
            >
              <Maximize2 className="w-3.5 h-3.5" />
              Popout
            </button>
          )}
        </div>
      </div>

      {/* Live OHLCV Crosshair Readout */}
      {mode === 'candles' && displayBar && (
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2 text-xs font-mono-num bg-slate-900/80 border border-slate-800 rounded-lg px-3 py-1.5">
          <div className="flex flex-wrap items-center gap-3">
            <span className="text-cyan-300 font-semibold">{displayBar.timeLabel}</span>
            <span className="text-slate-400">O <b className="text-slate-200">{formatInr(displayBar.open)}</b></span>
            <span className="text-slate-400">H <b className="text-emerald-300">{formatInr(displayBar.high)}</b></span>
            <span className="text-slate-400">L <b className="text-rose-300">{formatInr(displayBar.low)}</b></span>
            <span className="text-slate-400">C <b className="text-slate-100">{formatInr(displayBar.close)}</b></span>
            {displayBar.volume > 0 ? (
              <span className="text-amber-300">
                Vol <b>{formatIndianVolume(displayBar.volume)}</b>
              </span>
            ) : (
              <span className="text-amber-300">
                Swing <b>{displayBar.swingPct.toFixed(2)}%</b>
              </span>
            )}
          </div>
          {loadingTf && <span className="text-[11px] font-sans text-cyan-300 animate-pulse">Loading {timeframe} bars...</span>}
        </div>
      )}

      {mode === 'candles' && (
        <div>
          <div ref={chartContainerRef} className="w-full rounded-xl overflow-hidden border border-slate-800/70" />
          <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-400">
            <div className="flex items-center gap-4">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-sm bg-cyan-400" />
                Peak Activity Bars
              </span>
              {(timeframe === '1m' || timeframe === '5m') && (
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-4 border-t border-dashed border-slate-400" />
                  Prev Close (₹{formatInr(stock.prev_close)})
                </span>
              )}
            </div>
            <span>
              Timeframe: <b className="text-slate-200 font-mono-num">{timeframe.toUpperCase()}</b> ({activeBars.length} bars) · Hover to inspect exact OHLCV
            </span>
          </div>
        </div>
      )}

      {mode === 'tradingview' && (
        <div>
          <div
            ref={tvWidgetRef}
            style={{ height: `${chartHeight + 20}px` }}
            className="tradingview-widget-container w-full rounded-xl overflow-hidden border border-slate-800/70 bg-[#0A101B]"
          />
          <p className="mt-2 text-[11px] text-slate-400">
            Official TradingView interactive chart for <span className="text-slate-200 font-mono-num">{stock.tv_ticker}</span> ({timeframe.toUpperCase()} interval, IST).
          </p>
        </div>
      )}

      {mode === 'multiday' && (
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="border-b border-slate-800 text-[11px] uppercase tracking-wider text-slate-400">
                <th className="py-2.5 pr-3">Session Date</th>
                <th className="py-2.5 px-3 text-right">Open</th>
                <th className="py-2.5 px-3 text-right">Day High</th>
                <th className="py-2.5 px-3 text-right">Day Low</th>
                <th className="py-2.5 px-3 text-right">Close</th>
                <th className="py-2.5 px-3 text-right">Change %</th>
                <th className="py-2.5 px-3 text-right">Range Volatility</th>
                <th className="py-2.5 pl-3 text-right">Volume</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/60 font-mono-num">
              {stock.activity.multi_day_summary.map((day) => {
                const isUp = day.change_pct >= 0;
                return (
                  <tr key={day.date} className="hover:bg-slate-800/30 transition">
                    <td className="py-3 pr-3 font-sans font-medium text-slate-200 flex items-center gap-2">
                      <BarChart3 className="w-3.5 h-3.5 text-cyan-400" />
                      {day.date}
                    </td>
                    <td className="py-3 px-3 text-right text-slate-300">₹{formatInr(day.open)}</td>
                    <td className="py-3 px-3 text-right text-emerald-300">₹{formatInr(day.high)}</td>
                    <td className="py-3 px-3 text-right text-rose-300">₹{formatInr(day.low)}</td>
                    <td className="py-3 px-3 text-right text-slate-100 font-semibold">₹{formatInr(day.close)}</td>
                    <td className={`py-3 px-3 text-right font-semibold ${isUp ? 'text-emerald-400' : 'text-rose-400'}`}>
                      {formatSignedPct(day.change_pct)}
                    </td>
                    <td className="py-3 px-3 text-right">
                      <span className="px-2 py-0.5 rounded-md bg-amber-500/10 text-amber-300 border border-amber-500/20 text-xs">
                        {day.range_volatility_pct.toFixed(2)}%
                      </span>
                    </td>
                    <td className="py-3 pl-3 text-right text-slate-300">
                      {day.volume > 0 ? formatIndianVolume(day.volume) : 'Index'}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
