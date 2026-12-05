import { useCallback, useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Activity, ArrowDownRight, ArrowUpRight } from "lucide-react";
import { getCharts, getIndexes } from "../api";
import { CompareChart } from "../components/CompareChart";
import type { ChartsResponse, IndexesResponse, Timeframe } from "../types";
import { fmtFixed, fmtInr, fmtSignedPct } from "../utils/format";
import { useLivePoll } from "../utils/useLivePoll";

const TIMEFRAMES: Timeframe[] = ["1m", "5m", "30m", "1d"];

export function IndexesPage({
  liveEnabled,
  refreshNonce,
}: {
  liveEnabled: boolean;
  refreshNonce: number;
}) {
  const navigate = useNavigate();
  const [data, setData] = useState<IndexesResponse | null>(null);
  const [tf, setTf] = useState<Timeframe>("5m");
  const [chartData, setChartData] = useState<ChartsResponse | null>(null);
  const [loading, setLoading] = useState(true);

  const pollIndexes = useCallback(async (signal: AbortSignal) => {
    const res = await getIndexes(false, signal);
    setData(res);
    setLoading(false);
  }, []);

  useLivePoll(pollIndexes, [refreshNonce], liveEnabled, 1000);

  useEffect(() => {
    const controller = new AbortController();
    getCharts(["NIFTY", "SENSEX", "BANKNIFTY"], tf, false, controller.signal)
      .then((res) => setChartData(res))
      .catch(() => {});
    return () => controller.abort();
  }, [tf, refreshNonce]);

  if (loading && !data) {
    return (
      <div className="space-y-4 py-6">
        <div className="tp-card h-40 animate-pulse" />
        <div className="tp-card h-80 animate-pulse" />
      </div>
    );
  }

  const adv = Number(data?.nifty_breadth?.advances || 0);
  const dec = Number(data?.nifty_breadth?.declines || 0);
  const totalBreadth = adv + dec;
  const advPct = totalBreadth > 0 ? Math.round((adv / totalBreadth) * 100) : 50;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-extrabold tracking-tight">Indian Market Indexes</h1>
          <p className="text-sm text-[var(--text-secondary)]">
            Live NIFTY 50, BSE SENSEX, BANK NIFTY, FINNIFTY &amp; Sectoral rotation. Click any index card for Order Blocks, Support/Resistance &amp; News prediction.
          </p>
        </div>

        {totalBreadth > 0 && (
          <div className="tp-card flex items-center gap-4 px-4 py-2.5 text-xs">
            <div>
              <div className="text-[10px] font-semibold uppercase text-[var(--text-muted)]">Nifty 50 Breadth</div>
              <div className="mono mt-0.5 font-bold">
                <span className="text-[var(--bull)]">{adv} Adv</span>
                <span className="mx-1.5 text-[var(--text-muted)]">/</span>
                <span className="text-[var(--bear)]">{dec} Dec</span>
              </div>
            </div>
            <div className="h-2 w-28 overflow-hidden rounded-full bg-[var(--bear)]">
              <div className="h-full bg-[var(--bull)]" style={{ width: `${advPct}%` }} />
            </div>
          </div>
        )}
      </div>

      {/* Primary Benchmarks Grid */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
        {(data?.indexes || []).map((idx) => {
          const isUp = (idx.change_pct ?? 0) >= 0;
          const pos = Math.max(4, Math.min(96, idx.day_range_pos_pct ?? 50));
          const isVix = idx.symbol === "INDIAVIX";

          return (
            <button
              key={idx.symbol}
              onClick={() => navigate(`/stock/${idx.symbol}`)}
              className="tp-card tp-card-hover cursor-pointer p-5 text-left"
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <span className="tp-subtle rounded-md px-2 py-0.5 text-[10px] font-bold text-[var(--text-secondary)]">
                    {idx.sector}
                  </span>
                  <h2 className="mt-1.5 font-display text-lg font-extrabold">{idx.name}</h2>
                  <p className="mono text-[11px] text-[var(--text-muted)]">{idx.symbol}</p>
                </div>
                <span
                  className={`mono inline-flex items-center gap-0.5 rounded-lg px-2.5 py-1 text-xs font-bold ${
                    isVix ? "tp-pill-accent" : isUp ? "tp-pill-bull" : "tp-pill-bear"
                  }`}
                >
                  {isUp ? <ArrowUpRight className="h-3.5 w-3.5" /> : <ArrowDownRight className="h-3.5 w-3.5" />}
                  {fmtSignedPct(idx.change_pct)}
                </span>
              </div>

              <div className="mt-4 flex items-baseline justify-between">
                <span className="mono text-2xl font-extrabold">
                  {isVix ? fmtFixed(idx.ltp) : fmtInr(idx.ltp)}
                </span>
                <span className="mono text-xs text-[var(--text-secondary)]">
                  {(idx.change ?? 0) >= 0 ? "+" : ""}
                  {fmtFixed(idx.change)} vs Prev {fmtInr(idx.prev_close)}
                </span>
              </div>

              {/* Day Low / High Range */}
              <div className="mt-4">
                <div className="mono mb-1 flex justify-between text-[11px] text-[var(--text-muted)]">
                  <span>Low {fmtInr(idx.low)}</span>
                  <span>High {fmtInr(idx.high)}</span>
                </div>
                <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--bg-subtle)]">
                  <div
                    className="h-full rounded-full"
                    style={{
                      width: `${pos}%`,
                      backgroundColor: isVix ? "var(--accent)" : isUp ? "var(--bull)" : "var(--bear)",
                    }}
                  />
                </div>
              </div>

              <div className="mt-4 flex items-center justify-between border-t border-[var(--border-hairline)] pt-3 text-xs text-[var(--text-secondary)]">
                <span>Vol: {fmtFixed(idx.volatility?.daily_pct)}%</span>
                <span>Peak: {idx.activity?.peak_15m_window || "N/A"}</span>
                <span className="font-semibold text-[var(--accent)]">Open Analysis →</span>
              </div>
            </button>
          );
        })}
      </div>

      {/* Live Index Performance Comparison */}
      <div className="tp-card p-5">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-base font-bold">NIFTY 50 vs BSE SENSEX vs BANK NIFTY</h2>
            <p className="text-xs text-[var(--text-muted)]">
              Normalized % performance overlay across intraday &amp; daily timeframes.
            </p>
          </div>
          <div className="flex gap-1.5">
            {TIMEFRAMES.map((t) => (
              <button
                key={t}
                onClick={() => setTf(t)}
                className={`cursor-pointer rounded-lg border px-3 py-1 text-xs font-bold uppercase ${
                  tf === t
                    ? "tp-pill-accent"
                    : "border-[var(--border-hairline)] text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)]"
                }`}
              >
                {t}
              </button>
            ))}
          </div>
        </div>
        {chartData?.series ? (
          <CompareChart series={chartData.series} height={330} />
        ) : (
          <div className="py-12 text-center text-xs text-[var(--text-muted)]">Loading index series...</div>
        )}
      </div>

      {/* NSE Sectoral Matrix */}
      {!!data?.sectoral?.length && (
        <div className="tp-card p-5">
          <div className="mb-3 flex items-center gap-2">
            <Activity className="h-4 w-4 text-[var(--accent)]" />
            <h2 className="font-display text-base font-bold">Sectoral Indices Heatmap</h2>
          </div>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
            {data.sectoral.map((sec) => {
              const up = (sec.change_pct ?? 0) >= 0;
              return (
                <div key={sec.name} className={`rounded-xl border p-3 ${up ? "tp-pill-bull" : "tp-pill-bear"}`}>
                  <div className="truncate text-[11px] font-bold uppercase tracking-wide">{sec.name}</div>
                  <div className="mono mt-1 text-base font-extrabold">{fmtInr(sec.last)}</div>
                  <div className="mono text-xs font-semibold">{fmtSignedPct(sec.change_pct)}</div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
