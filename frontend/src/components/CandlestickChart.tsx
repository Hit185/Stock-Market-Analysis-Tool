import { useEffect, useRef } from "react";
import {
  ColorType,
  CrosshairMode,
  LineStyle,
  createChart,
  type IChartApi,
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
  bars,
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
  const { theme } = useTheme();

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const isDark = theme === "dark";
    const chart: IChartApi = createChart(el, {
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
      rightPriceScale: {
        borderColor: isDark ? "#2C2A26" : "#E4E0D6",
      },
      timeScale: {
        borderColor: isDark ? "#2C2A26" : "#E4E0D6",
        timeVisible: true,
        secondsVisible: false,
      },
      localization: {
        priceFormatter: (p: number) => `₹${p.toFixed(2)}`,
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
    chart.priceScale("").applyOptions({
      scaleMargins: { top: 0.78, bottom: 0 },
    });

    const seenTs = new Set<number>();
    const candleData: Array<{ time: Time; open: number; high: number; low: number; close: number }> = [];
    const volData: Array<{ time: Time; value: number; color: string }> = [];

    const sorted = [...bars].sort((a, b) => a.ts - b.ts);
    for (const b of sorted) {
      // Shift to IST epoch so Lightweight Charts axis labels show exact IST clock time.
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
      chart.timeScale().fitContent();
    }

    if (prevClose) {
      candleSeries.createPriceLine({
        price: prevClose,
        color: isDark ? "#78736A" : "#8F897E",
        lineWidth: 1,
        lineStyle: LineStyle.Dotted,
        axisLabelVisible: true,
        title: "Prev Close",
      });
    }

    if (showLevels) {
      supports.slice(0, 2).forEach((s) => {
        candleSeries.createPriceLine({
          price: s.price,
          color: isDark ? "#22C55E" : "#0D8A5E",
          lineWidth: 1,
          lineStyle: LineStyle.Dashed,
          axisLabelVisible: true,
          title: `${s.tag} Supp`,
        });
      });

      resistances.slice(0, 2).forEach((r) => {
        candleSeries.createPriceLine({
          price: r.price,
          color: isDark ? "#F25C5C" : "#CF3636",
          lineWidth: 1,
          lineStyle: LineStyle.Dashed,
          axisLabelVisible: true,
          title: `${r.tag} Res`,
        });
      });

      orderBlocks.slice(0, 2).forEach((ob) => {
        const isBull = ob.type === "bullish";
        candleSeries.createPriceLine({
          price: ob.midpoint,
          color: isBull ? "#F59E0B" : "#D97706",
          lineWidth: 1,
          lineStyle: LineStyle.SparseDotted,
          axisLabelVisible: true,
          title: isBull ? `${ob.timeframe} Bull OB` : `${ob.timeframe} Bear OB`,
        });
      });

      if (entryPrice) {
        candleSeries.createPriceLine({
          price: entryPrice,
          color: "#D97706",
          lineWidth: 2,
          lineStyle: LineStyle.Solid,
          axisLabelVisible: true,
          title: "Entry",
        });
      }
      if (stopLoss) {
        candleSeries.createPriceLine({
          price: stopLoss,
          color: isDark ? "#F25C5C" : "#CF3636",
          lineWidth: 2,
          lineStyle: LineStyle.Solid,
          axisLabelVisible: true,
          title: "Stop Loss",
        });
      }
      if (target1) {
        candleSeries.createPriceLine({
          price: target1,
          color: isDark ? "#22C55E" : "#0D8A5E",
          lineWidth: 2,
          lineStyle: LineStyle.Solid,
          axisLabelVisible: true,
          title: "Target 1",
        });
      }
    }

    const onResize = () => {
      if (el) chart.applyOptions({ width: el.clientWidth });
    };
    window.addEventListener("resize", onResize);

    return () => {
      window.removeEventListener("resize", onResize);
      chart.remove();
    };
  }, [bars, prevClose, height, theme, supports, resistances, orderBlocks, entryPrice, stopLoss, target1, showLevels]);

  return <div ref={containerRef} className="w-full" />;
}
