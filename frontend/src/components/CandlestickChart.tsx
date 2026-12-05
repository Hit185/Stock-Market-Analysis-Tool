import { useEffect, useMemo, useRef } from "react";
import {
  ColorType,
  CrosshairMode,
  LineStyle,
  createChart,
  type IChartApi,
  type IPriceLine,
  type ISeriesApi,
  type Time,
  type UTCTimestamp,
} from "lightweight-charts";
import { useTheme } from "../theme";
import type { OHLCVBar, OrderBlockZone, SRLevel } from "../types";

interface Props {
  bars: OHLCVBar[];
  prevClose?: number;
  height?: number;
  supports?: SRLevel[];
  resistances?: SRLevel[];
  orderBlocks?: OrderBlockZone[];
  entryPrice?: number;
  stopLoss?: number;
  target1?: number;
  showLevels?: boolean;
}

const IST_OFFSET_SEC = 5 * 3600 + 30 * 60;

export function CandlestickChart({
  bars = [],
  prevClose,
  height = 420,
  supports = [],
  resistances = [],
  orderBlocks = [],
  entryPrice,
  stopLoss,
  target1,
  showLevels = true,
}: Props) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const chartRef = useRef<IChartApi | null>(null);
  const candleRef = useRef<ISeriesApi<"Candlestick"> | null>(null);
  const volRef = useRef<ISeriesApi<"Histogram"> | null>(null);
  const priceLinesRef = useRef<IPriceLine[]>([]);
  const lastFitLenRef = useRef<number>(0);
  const { theme } = useTheme();

  // Stable signature so 1s polls don't needlessly redraw identical candles & levels.
  const dataSig = useMemo(() => {
    const firstTs = bars[0]?.ts || 0;
    const last = bars[bars.length - 1];
    return JSON.stringify([
      bars.length,
      firstTs,
      last?.ts,
      last?.close,
      last?.volume,
      prevClose,
      showLevels,
      entryPrice,
      stopLoss,
      target1,
      (supports || []).slice(0, 2).map((s) => s.price),
      (resistances || []).slice(0, 2).map((r) => r.price),
      (orderBlocks || []).slice(0, 2).map((o) => o.midpoint),
    ]);
  }, [bars, prevClose, showLevels, entryPrice, stopLoss, target1, supports, resistances, orderBlocks]);

  // Create chart once per container mount / height; apply theme changes smoothly.
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const isDark = theme === "dark";
    const chart = createChart(el, {
      height,
      layout: {
        background: { type: ColorType.Solid, color: isDark ? "#1A1A18" : "#FFFFFF" },
        textColor: isDark ? "#A19C92" : "#68635A",
        fontFamily: "'JetBrains Mono', monospace",
        fontSize: 11,
      },
      grid: {
        vertLines: { color: isDark ? "#252420" : "#F0EDE6" },
        horzLines: { color: isDark ? "#252420" : "#F0EDE6" },
      },
      crosshair: { mode: CrosshairMode.Normal },
      rightPriceScale: { borderColor: isDark ? "#2C2A26" : "#E4E0D6" },
      timeScale: {
        borderColor: isDark ? "#2C2A26" : "#E4E0D6",
        timeVisible: true,
        secondsVisible: false,
      },
      localization: {
        priceFormatter: (p: number) => (typeof p === "number" && Number.isFinite(p) ? `₹${p.toFixed(2)}` : ""),
      },
    });

    const candleSeries = chart.addCandlestickSeries({
      upColor: isDark ? "#22C55E" : "#0D8A5E",
      downColor: isDark ? "#F25C5C" : "#CF3636",
      borderVisible: false,
      wickUpColor: isDark ? "#22C55E" : "#0D8A5E",
      wickDownColor: isDark ? "#F25C5C" : "#CF3636",
    });

    const volumeSeries = chart.addHistogramSeries({
      priceFormat: { type: "volume" },
      priceScaleId: "",
    });
    chart.priceScale("").applyOptions({ scaleMargins: { top: 0.78, bottom: 0 } });

    chartRef.current = chart;
    candleRef.current = candleSeries;
    volRef.current = volumeSeries;
    priceLinesRef.current = [];
    lastFitLenRef.current = 0;

    const onResize = () => {
      if (el) chart.applyOptions({ width: el.clientWidth });
    };
    window.addEventListener("resize", onResize);

    return () => {
      window.removeEventListener("resize", onResize);
      chart.remove();
      chartRef.current = null;
      candleRef.current = null;
      volRef.current = null;
      priceLinesRef.current = [];
    };
  }, [theme, height]);

  // Update candles & overlay price lines in-place when dataSig actually changes.
  useEffect(() => {
    const chart = chartRef.current;
    const candleSeries = candleRef.current;
    const volumeSeries = volRef.current;
    if (!chart || !candleSeries || !volumeSeries) return;

    const isDark = theme === "dark";
    const seenTs = new Set<number>();
    const candleData: Array<{ time: Time; open: number; high: number; low: number; close: number }> = [];
    const volData: Array<{ time: Time; value: number; color: string }> = [];

    const sorted = [...(bars || [])].sort((a, b) => a.ts - b.ts);
    for (const b of sorted) {
      if (!b || typeof b.ts !== "number" || typeof b.close !== "number") continue;
      const t = (b.ts + IST_OFFSET_SEC) as UTCTimestamp;
      if (seenTs.has(t as number)) continue;
      seenTs.add(t as number);

      candleData.push({ time: t, open: b.open, high: b.high, low: b.low, close: b.close });
      const isUp = b.close >= b.open;
      volData.push({
        time: t,
        value: b.volume > 0 ? b.volume : (b.activity_score || 0) * 1000,
        color: isUp
          ? isDark
            ? "rgba(34, 197, 94, 0.35)"
            : "rgba(13, 138, 94, 0.28)"
          : isDark
            ? "rgba(242, 92, 92, 0.35)"
            : "rgba(207, 54, 54, 0.28)",
      });
    }

    if (candleData.length) {
      candleSeries.setData(candleData);
      volumeSeries.setData(volData);
      if (lastFitLenRef.current === 0 || Math.abs(candleData.length - lastFitLenRef.current) > 3) {
        chart.timeScale().fitContent();
        lastFitLenRef.current = candleData.length;
      }
    }

    // Clear old price lines in-place before adding updated lines
    for (const line of priceLinesRef.current) {
      try {
        candleSeries.removePriceLine(line);
      } catch {
        // ignore already removed
      }
    }
    priceLinesRef.current = [];

    const addLine = (opts: Parameters<typeof candleSeries.createPriceLine>[0]) => {
      priceLinesRef.current.push(candleSeries.createPriceLine(opts));
    };

    if (typeof prevClose === "number" && Number.isFinite(prevClose) && prevClose > 0) {
      addLine({
        price: prevClose,
        color: isDark ? "#78736A" : "#8F897E",
        lineWidth: 1,
        lineStyle: LineStyle.Dotted,
        axisLabelVisible: true,
        title: "Prev Close",
      });
    }

    if (showLevels) {
      (supports || []).slice(0, 2).forEach((s) => {
        if (!s || typeof s.price !== "number") return;
        addLine({
          price: s.price,
          color: isDark ? "#22C55E" : "#0D8A5E",
          lineWidth: 1,
          lineStyle: LineStyle.Dashed,
          axisLabelVisible: true,
          title: `${s.tag} Supp`,
        });
      });

      (resistances || []).slice(0, 2).forEach((r) => {
        if (!r || typeof r.price !== "number") return;
        addLine({
          price: r.price,
          color: isDark ? "#F25C5C" : "#CF3636",
          lineWidth: 1,
          lineStyle: LineStyle.Dashed,
          axisLabelVisible: true,
          title: `${r.tag} Res`,
        });
      });

      (orderBlocks || []).slice(0, 2).forEach((ob) => {
        if (!ob || typeof ob.midpoint !== "number") return;
        const isBull = ob.type === "bullish";
        addLine({
          price: ob.midpoint,
          color: isBull ? "#F59E0B" : "#D97706",
          lineWidth: 1,
          lineStyle: LineStyle.SparseDotted,
          axisLabelVisible: true,
          title: isBull ? `${ob.timeframe} Bull OB` : `${ob.timeframe} Bear OB`,
        });
      });

      if (typeof entryPrice === "number" && entryPrice > 0) {
        addLine({
          price: entryPrice,
          color: "#D97706",
          lineWidth: 2,
          lineStyle: LineStyle.Solid,
          axisLabelVisible: true,
          title: "Entry",
        });
      }
      if (typeof stopLoss === "number" && stopLoss > 0) {
        addLine({
          price: stopLoss,
          color: isDark ? "#F25C5C" : "#CF3636",
          lineWidth: 2,
          lineStyle: LineStyle.Solid,
          axisLabelVisible: true,
          title: "Stop Loss",
        });
      }
      if (typeof target1 === "number" && target1 > 0) {
        addLine({
          price: target1,
          color: isDark ? "#22C55E" : "#0D8A5E",
          lineWidth: 2,
          lineStyle: LineStyle.Solid,
          axisLabelVisible: true,
          title: "Target 1",
        });
      }
    }
  }, [dataSig, theme]);

  return <div ref={containerRef} className="w-full" />;
}
