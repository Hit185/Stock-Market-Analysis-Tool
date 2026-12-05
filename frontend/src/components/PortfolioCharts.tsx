import type { PortfolioAnalysisResponse } from "../types";
import { fmtInr, fmtSignedPct } from "../utils/format";

const PALETTE = ["#B45309", "#0D8A5E", "#CF3636", "#4F46E5", "#0E7490", "#9333EA", "#CA8A04"];

export function PortfolioCharts({ report }: { report: PortfolioAnalysisResponse }) {
  const { holdings, portfolio_summary } = report;
  const totalVal = Math.max(1, portfolio_summary.total_current_value);
  const maxBar = Math.max(
    1,
    ...holdings.flatMap((h) => [h.invested_amount, h.current_value])
  );

  // Build SVG Donut arcs using stroke-dasharray around circumference C = 2*pi*54 = 339.292
  const R = 54;
  const C = 2 * Math.PI * R;
  let offset = 0;
  const segments = holdings.map((h, i) => {
    const frac = Math.max(0.01, h.current_value / totalVal);
    const len = frac * C;
    const seg = {
      symbol: h.symbol,
      weight: h.weight_pct,
      color: PALETTE[i % PALETTE.length],
      dasharray: `${len} ${C}`,
      dashoffset: -offset,
      value: h.current_value,
    };
    offset += len;
    return seg;
  });

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
      {/* 1. Capital & Sector Allocation Donut */}
      <div className="tp-card p-5">
        <div className="mb-3">
          <h3 className="font-display text-sm font-bold">Capital Allocation &amp; Sectors</h3>
          <p className="text-xs text-[var(--text-muted)]">Weight per holding &amp; concentration balance.</p>
        </div>

        <div className="flex flex-col items-center gap-4 sm:flex-row lg:flex-col xl:flex-row">
          <div className="relative h-36 w-36 shrink-0">
            <svg viewBox="0 0 140 140" className="h-full w-full -rotate-90">
              <circle
                cx="70"
                cy="70"
                r={R}
                fill="none"
                stroke="var(--bg-subtle)"
                strokeWidth="16"
              />
              {segments.map((seg) => (
                <circle
                  key={seg.symbol}
                  cx="70"
                  cy="70"
                  r={R}
                  fill="none"
                  stroke={seg.color}
                  strokeWidth="16"
                  strokeDasharray={seg.dasharray}
                  strokeDashoffset={seg.dashoffset}
                />
              ))}
            </svg>
            <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
              <span className="text-[10px] font-semibold text-[var(--text-muted)]">Value</span>
              <span className="mono text-xs font-extrabold">₹{fmtInr(totalVal, 0)}</span>
            </div>
          </div>

          <div className="w-full space-y-2 text-xs">
            {segments.map((seg) => (
              <div key={seg.symbol} className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span
                    className="inline-block h-2.5 w-2.5 rounded-full"
                    style={{ backgroundColor: seg.color }}
                  />
                  <span className="font-semibold">{seg.symbol}</span>
                </div>
                <span className="mono text-[var(--text-secondary)]">{seg.weight}%</span>
              </div>
            ))}

            <div className="border-t border-[var(--border-hairline)] pt-2">
              <div className="mb-1 text-[10px] font-bold uppercase text-[var(--text-muted)]">Sectors</div>
              {portfolio_summary.sector_allocation.slice(0, 4).map((sec) => (
                <div key={sec.sector} className="flex justify-between text-[11px] text-[var(--text-secondary)]">
                  <span className="truncate pr-2">{sec.sector}</span>
                  <span className="mono font-semibold">{sec.weight_pct}%</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* 2. Invested Cost vs Current Value Comparison */}
      <div className="tp-card p-5">
        <div className="mb-3">
          <h3 className="font-display text-sm font-bold">Invested Cost vs Live Value</h3>
          <p className="text-xs text-[var(--text-muted)]">Gain/loss per holding vs your buy price.</p>
        </div>

        <div className="space-y-3.5">
          {holdings.map((h) => {
            const invW = Math.max(4, Math.round((h.invested_amount / maxBar) * 100));
            const curW = Math.max(4, Math.round((h.current_value / maxBar) * 100));
            const isGain = h.pnl_amount >= 0;
            return (
              <div key={h.symbol} className="space-y-1 text-xs">
                <div className="flex items-center justify-between">
                  <span className="font-bold">{h.symbol}</span>
                  <span className="mono font-bold" style={{ color: isGain ? "var(--bull)" : "var(--bear)" }}>
                    {isGain ? "+" : ""}₹{fmtInr(h.pnl_amount, 0)} ({fmtSignedPct(h.pnl_pct)})
                  </span>
                </div>
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <span className="w-12 text-[10px] text-[var(--text-muted)]">Cost</span>
                    <div className="h-2 flex-1 rounded-full bg-[var(--bg-subtle)]">
                      <div
                        className="h-full rounded-full bg-[var(--text-muted)]"
                        style={{ width: `${invW}%` }}
                      />
                    </div>
                    <span className="mono w-20 text-right text-[11px] text-[var(--text-secondary)]">
                      ₹{fmtInr(h.invested_amount, 0)}
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="w-12 text-[10px] text-[var(--text-muted)]">Live</span>
                    <div className="h-2 flex-1 rounded-full bg-[var(--bg-subtle)]">
                      <div
                        className="h-full rounded-full"
                        style={{
                          width: `${curW}%`,
                          backgroundColor: isGain ? "var(--bull)" : "var(--bear)",
                        }}
                      />
                    </div>
                    <span className="mono w-20 text-right text-[11px] font-semibold">
                      ₹{fmtInr(h.current_value, 0)}
                    </span>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* 3. Multi-Factor Holding Risk Breakdown */}
      <div className="tp-card p-5">
        <div className="mb-3 flex items-start justify-between gap-2">
          <div>
            <h3 className="font-display text-sm font-bold">Risk Breakdown (Keeping It)</h3>
            <p className="text-xs text-[var(--text-muted)]">News + Volatility + Technical + Drawdown (0–100).</p>
          </div>
          <span
            className={`rounded-md px-2 py-0.5 text-[10px] font-bold ${
              portfolio_summary.overall_risk_score >= 65
                ? "tp-pill-bear"
                : portfolio_summary.overall_risk_score >= 45
                  ? "tp-pill-accent"
                  : "tp-pill-bull"
            }`}
          >
            Avg {portfolio_summary.overall_risk_score}/100
          </span>
        </div>

        <div className="mb-3 flex flex-wrap gap-2 text-[10px] text-[var(--text-muted)]">
          <span className="flex items-center gap-1">
            <span className="h-2 w-2 rounded-xs bg-[#D97706]" /> News
          </span>
          <span className="flex items-center gap-1">
            <span className="h-2 w-2 rounded-xs bg-[#DC2626]" /> Volatility
          </span>
          <span className="flex items-center gap-1">
            <span className="h-2 w-2 rounded-xs bg-[#6366F1]" /> Order Block/SR
          </span>
          <span className="flex items-center gap-1">
            <span className="h-2 w-2 rounded-xs bg-[#0891B2]" /> Drawdown/Wt
          </span>
        </div>

        <div className="space-y-3 text-xs">
          {holdings.map((h) => {
            const rb = h.risk_breakdown;
            return (
              <div key={h.symbol} className="space-y-1">
                <div className="flex items-center justify-between">
                  <span className="font-bold">{h.symbol}</span>
                  <span className="mono text-[11px] font-semibold">
                    {h.risk_score}/100 · {h.risk_level}
                  </span>
                </div>
                <div className="flex h-2.5 w-full overflow-hidden rounded-full bg-[var(--bg-subtle)]">
                  <div title={`News Risk ${rb.news_risk}/25`} style={{ width: `${rb.news_risk}%`, backgroundColor: "#D97706" }} />
                  <div title={`Volatility Risk ${rb.volatility_risk}/25`} style={{ width: `${rb.volatility_risk}%`, backgroundColor: "#DC2626" }} />
                  <div title={`Technical Risk ${rb.technical_risk}/25`} style={{ width: `${rb.technical_risk}%`, backgroundColor: "#6366F1" }} />
                  <div title={`Position Risk ${rb.position_risk}/25`} style={{ width: `${rb.position_risk}%`, backgroundColor: "#0891B2" }} />
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
