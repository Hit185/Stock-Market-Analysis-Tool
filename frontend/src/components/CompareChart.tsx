import { useEffect, useRef } from "react";
import { ColorType, CrosshairMode, LineStyle, createChart, type Time, type UTCTimestamp } from "lightweight-charts";
import { useTheme } from "../theme";
import type { OHLCVBar } from "../types";

export const SERIES_COLORS = [
  "#B45309", // Warm Amber
  "#0D8A5E", // Forest Emerald
  "#CF3636", // Terracotta Crimson
  "#4F46E5", // Crisp Indigo
  "#0E7490", // Deep Teal
  "#9333EA", // Plum
];

const IST_OFFSET_SEC = 5 * 3600 + 30 * 60;

interface Props {
  series: Record<string, { symbol: string; name: string; bars: OHLCVBar[] }>;
  height?: number;
}

export function CompareChart({ series = {}, height = 340 }: Props) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const { theme } = useTheme();
  const entries = Object.values(series || {});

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
        priceFormatter: (p: number) =>
          typeof p === "number" && Number.isFinite(p) ? `${p >= 0 ? "+" : ""}${p.toFixed(2)}%` : "",
      },
    });

    entries.forEach((item, idx) => {
      if (!item?.bars?.length) return;
      const color = SERIES_COLORS[idx % SERIES_COLORS.length];
      const line = chart.addLineSeries({
        color,
        lineWidth: 2,
        title: item.symbol,
      });

      if (idx === 0) {
        line.createPriceLine({
          price: 0,
          color: isDark ? "#3E3B35" : "#CFC9BC",
          lineWidth: 1,
          lineStyle: LineStyle.Dotted,
          axisLabelVisible: false,
          title: "0%",
        });
      }

      const seen = new Set<number>();
      const points: Array<{ time: Time; value: number }> = [];
      const sorted = [...item.bars].sort((a, b) => a.ts - b.ts);
      const base = sorted[0]?.open || sorted[0]?.close || 1;

      for (const b of sorted) {
        if (!b || typeof b.ts !== "number" || typeof b.close !== "number") continue;
        const t = (b.ts + IST_OFFSET_SEC) as UTCTimestamp;
        if (seen.has(t as number)) continue;
        seen.add(t as number);
        const pct = typeof b.pct_from_start === "number" ? b.pct_from_start : ((b.close - base) / base) * 100;
        if (Number.isFinite(pct)) {
          points.push({ time: t, value: Number(pct.toFixed(2)) });
        }
      }
      if (points.length) {
        line.setData(points);
      }
    });

    chart.timeScale().fitContent();

    const onResize = () => {
      if (el) chart.applyOptions({ width: el.clientWidth });
    };
    window.addEventListener("resize", onResize);

    return () => {
      window.removeEventListener("resize", onResize);
      chart.remove();
    };
  }, [series, height, theme]);

  return (
    <div>
      <div className="mb-3 flex flex-wrap gap-3">
        {entries.map((item, idx) => {
          const lastBar = item.bars?.[item.bars.length - 1];
          const pct = typeof lastBar?.pct_from_start === "number" ? lastBar.pct_from_start : 0;
          return (
            <div key={item.symbol} className="tp-subtle flex items-center gap-2 rounded-lg px-2.5 py-1 text-xs">
              <span
                className="inline-block h-2.5 w-2.5 rounded-full"
                style={{ backgroundColor: SERIES_COLORS[idx % SERIES_COLORS.length] }}
              />
              <span className="font-semibold">{item.symbol}</span>
              <span className="mono" style={{ color: pct >= 0 ? "var(--bull)" : "var(--bear)" }}>
                {pct >= 0 ? "+" : ""}
                {pct.toFixed(2)}%
              </span>
            </div>
          );
        })}
      </div>
      <div ref={containerRef} className="w-full" />
    </div>
  );
}
