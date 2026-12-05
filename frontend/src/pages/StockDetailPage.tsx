import { useCallback, useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import {
  ArrowLeft,
  ExternalLink,
  Layers,
  Newspaper,
  ShieldCheck,
  Target,
} from "lucide-react";
import { getStockDetail } from "../api";
import { CandlestickChart } from "../components/CandlestickChart";
import type { OrderBlockZone, StockDetailResponse, Timeframe } from "../types";
import { fmtFixed, fmtInr, fmtSignedPct, fmtVolume } from "../utils/format";
import { useLivePoll } from "../utils/useLivePoll";

const TIMEFRAMES: Timeframe[] = ["1m", "5m", "30m", "1d"];

export function StockDetailPage({
  liveEnabled,
  refreshNonce,
}: {
  liveEnabled: boolean;
  refreshNonce: number;
}) {
  const { symbol = "TATASTEEL" } = useParams();
  const navigate = useNavigate();
  const [tf, setTf] = useState<Timeframe>("5m");
  const [showLevels, setShowLevels] = useState(true);
  const [detail, setDetail] = useState<StockDetailResponse | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setLoading(true);
    setError("");
  }, [symbol]);

  const pollDetail = useCallback(
    async (signal: AbortSignal) => {
      try {
        const res = await getStockDetail(symbol, tf, false, signal);
        setDetail(res);
        setError("");
        setLoading(false);
      } catch (e: any) {
        if (e?.name !== "AbortError") {
          setError(e?.message || "Failed to load stock prediction");
          setLoading(false);
        }
      }
    },
    [symbol, tf]
  );

  useLivePoll(pollDetail, [symbol, tf, refreshNonce], liveEnabled, 1000);

  if (loading && !detail) {
    return (
      <div className="space-y-4 py-6">
        <div className="tp-card h-36 animate-pulse" />
        <div className="tp-card h-96 animate-pulse" />
      </div>
    );
  }

  if (error && !detail) {
    return (
      <div className="tp-card p-8 text-center">
        <p className="text-sm font-semibold text-[var(--bear)]">{error}</p>
        <button
          onClick={() => navigate("/stocks")}
          className="mt-4 cursor-pointer rounded-xl border border-[var(--border-hairline)] px-4 py-2 text-xs font-semibold"
        >
          ← Back to Stocks
        </button>
      </div>
    );
  }

  if (!detail) return null;

  const { stock, chart, news, order_blocks, support_resistance, prediction } = detail;
  const isUp = (stock.change_pct ?? 0) >= 0;
  const bullBlocks = order_blocks?.bullish_blocks || [];
  const bearBlocks = order_blocks?.bearish_blocks || [];
  const allOrderBlocks: OrderBlockZone[] = [...bullBlocks, ...bearBlocks];
  const supports = support_resistance?.supports || [];
  const resistances = support_resistance?.resistances || [];
  const floor = support_resistance?.floor_pivots || { pp: 0, r1: 0, r2: 0, s1: 0, s2: 0 };
  const multiDay = stock.activity?.multi_day_summary || [];

  const verdictTone =
    prediction.bias_score >= 22
      ? "tp-pill-bull"
      : prediction.bias_score <= -22
        ? "tp-pill-bear"
        : "tp-pill-accent";

  const slPct =
    prediction.ideal_entry > 0
      ? ((prediction.stop_loss - prediction.ideal_entry) / prediction.ideal_entry) * 100
      : 0;
  const t1Pct =
    prediction.ideal_entry > 0
      ? ((prediction.target_1 - prediction.ideal_entry) / prediction.ideal_entry) * 100
      : 0;
  const t2Pct =
    prediction.ideal_entry > 0
      ? ((prediction.target_2 - prediction.ideal_entry) / prediction.ideal_entry) * 100
      : 0;

  return (
    <div className="space-y-6">
      {/* Header Bar */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex items-start gap-3">
          <button
            onClick={() => navigate("/stocks")}
            className="mt-1 flex cursor-pointer items-center gap-1 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3 py-2 text-xs font-semibold text-[var(--text-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Back
          </button>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="font-display text-2xl font-extrabold">{stock.symbol}</h1>
              <span className="tp-subtle rounded-md px-2 py-0.5 text-[11px] font-semibold text-[var(--text-secondary)]">
                {stock.sector}
              </span>
              <span className={`rounded-md px-2.5 py-0.5 text-xs font-bold ${isUp ? "tp-pill-bull" : "tp-pill-bear"}`}>
                {stock.bias_label}
              </span>
            </div>
            <p className="mt-0.5 text-sm text-[var(--text-secondary)]">{stock.name}</p>
          </div>
        </div>

        <div className="text-right">
          <div className="mono text-3xl font-extrabold">₹{fmtInr(stock.ltp)}</div>
          <div className="mt-0.5 flex items-center justify-end gap-2 text-xs">
            <span className={`mono font-bold ${isUp ? "text-[var(--bull)]" : "text-[var(--bear)]"}`}>
              {(stock.change ?? 0) >= 0 ? "+" : ""}
              ₹{fmtInr(stock.change)} ({fmtSignedPct(stock.change_pct)})
            </span>
            <span className="text-[var(--text-muted)]">Prev ₹{fmtInr(stock.prev_close)}</span>
          </div>
        </div>
      </div>

      {/* Quick Telemetry Strip */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        <StatTile label="Day Low" value={`₹${fmtInr(stock.low)}`} />
        <StatTile label="Day High" value={`₹${fmtInr(stock.high)}`} />
        <StatTile
          label="Volatility (1D)"
          value={`${fmtFixed(stock.volatility?.daily_pct)}%`}
          sub={stock.volatility?.tier || "Moderate"}
        />
        <StatTile
          label="ATR (14)"
          value={`₹${fmtInr(stock.volatility?.atr)}`}
          sub={`${fmtFixed(stock.volatility?.atr_pct)}% of CMP`}
        />
        <StatTile label="Volume" value={fmtVolume(stock.volume)} sub={`Turnover ₹${stock.turnover_cr ?? 0} Cr`} />
        <StatTile
          label="Peak Activity"
          value={stock.activity?.peak_15m_window || "N/A"}
          sub={`Spike @ ${stock.activity?.peak_bar_time || "N/A"}`}
        />
      </div>

      {/* Prediction Card (News + Order Blocks + S/R + Trend) */}
      <div className="tp-card p-5 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[var(--border-hairline)] pb-4">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-bold uppercase tracking-wider text-[var(--text-muted)]">
                Combined Price Prediction
              </span>
              <span className={`rounded-full px-3 py-0.5 text-xs font-extrabold ${verdictTone}`}>
                {prediction.verdict} · {prediction.action_call}
              </span>
            </div>
            <p className="mt-1 text-xs text-[var(--text-secondary)]">
              Synthesized from real News Headlines, Institutional Order Blocks, Multi-Timeframe Support &amp; Resistance, and Orderflow.
            </p>
          </div>
          <div className="flex items-center gap-4 text-right">
            <div>
              <div className="text-[11px] text-[var(--text-muted)]">Confidence</div>
              <div className="mono text-lg font-extrabold">{prediction.confidence_pct}%</div>
            </div>
            <div>
              <div className="text-[11px] text-[var(--text-muted)]">Risk : Reward</div>
              <div className="mono text-lg font-extrabold text-[var(--bull)]">{prediction.risk_reward}</div>
            </div>
          </div>
        </div>

        {/* Actionable Entry / Stop Loss / Target 1 / Target 2 */}
        <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className="tp-pill-accent rounded-xl p-3.5">
            <div className="text-[11px] font-bold uppercase tracking-wider">Best Buy / Entry Zone</div>
            <div className="mono mt-1 text-xl font-extrabold">₹{fmtInr(prediction.ideal_entry)}</div>
            <div className="mono text-[11px]">
              Zone: ₹{fmtInr(prediction.entry_zone_low)} – ₹{fmtInr(prediction.entry_zone_high)}
            </div>
            <p className="mt-1.5 text-[11px] opacity-90">{prediction.entry_reason}</p>
          </div>

          <div className="tp-pill-bear rounded-xl p-3.5">
            <div className="text-[11px] font-bold uppercase tracking-wider">Stop Loss</div>
            <div className="mono mt-1 text-xl font-extrabold">₹{fmtInr(prediction.stop_loss)}</div>
            <div className="mono text-[11px]">Risk: {fmtFixed(slPct)}%</div>
            <p className="mt-1.5 text-[11px] opacity-90">{prediction.sl_reason}</p>
          </div>

          <div className="tp-pill-bull rounded-xl p-3.5">
            <div className="text-[11px] font-bold uppercase tracking-wider">Target 1</div>
            <div className="mono mt-1 text-xl font-extrabold">₹{fmtInr(prediction.target_1)}</div>
            <div className="mono text-[11px]">Move: {fmtFixed(t1Pct)}%</div>
            <p className="mt-1.5 text-[11px] opacity-90">{prediction.t1_reason}</p>
          </div>

          <div className="tp-pill-bull rounded-xl p-3.5">
            <div className="text-[11px] font-bold uppercase tracking-wider">Target 2</div>
            <div className="mono mt-1 text-xl font-extrabold">₹{fmtInr(prediction.target_2)}</div>
            <div className="mono text-[11px]">Move: {fmtFixed(t2Pct)}%</div>
            <p className="mt-1.5 text-[11px] opacity-90">{prediction.t2_reason}</p>
          </div>
        </div>

        {/* 4 Transparent Factors */}
        <div className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-4">
          {(prediction.factors || []).map((f) => {
            const sigClass =
              f.signal === "Bullish" ? "tp-pill-bull" : f.signal === "Bearish" ? "tp-pill-bear" : "tp-subtle";
            return (
              <div key={f.name} className="tp-subtle rounded-xl p-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold">{f.name}</span>
                  <span className={`rounded-md px-2 py-0.5 text-[10px] font-bold ${sigClass}`}>{f.signal}</span>
                </div>
                <p className="mt-2 text-xs leading-relaxed text-[var(--text-secondary)]">{f.explanation}</p>
              </div>
            );
          })}
        </div>
      </div>

      {/* Candlestick Chart with Order Block & Support/Resistance Overlays */}
      <div className="tp-card p-5">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-base font-bold">
              {stock.symbol} Price Chart ({tf.toUpperCase()})
            </h2>
            <p className="text-xs text-[var(--text-muted)]">
              Candlestick + Volume with automatic Support, Resistance, Order Blocks &amp; Entry/SL/Target lines.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              onClick={() => setShowLevels((v) => !v)}
              className={`cursor-pointer rounded-lg border px-3 py-1 text-xs font-semibold ${
                showLevels
                  ? "tp-pill-accent"
                  : "border-[var(--border-hairline)] text-[var(--text-secondary)]"
              }`}
            >
              {showLevels ? "Levels & OB: Shown" : "Levels & OB: Hidden"}
            </button>
            <div className="flex gap-1">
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
        </div>

        <CandlestickChart
          bars={chart?.bars || []}
          prevClose={chart?.prev_close}
          height={440}
          supports={supports}
          resistances={resistances}
          orderBlocks={allOrderBlocks}
          entryPrice={prediction.ideal_entry}
          stopLoss={prediction.stop_loss}
          target1={prediction.target_1}
          showLevels={showLevels}
        />
      </div>

      {/* Deep 3-Column Evidence: Order Blocks | Support & Resistance | Live News */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        {/* Order Blocks */}
        <div className="tp-card p-5">
          <div className="mb-3 flex items-center gap-2">
            <Layers className="h-4 w-4 text-[var(--accent)]" />
            <h3 className="font-display text-base font-bold">Institutional Order Blocks</h3>
          </div>

          <div className="space-y-3">
            <div>
              <div className="mb-1.5 text-[11px] font-bold uppercase tracking-wider text-[var(--bull)]">
                Bullish Demand Blocks (Buyers)
              </div>
              {bullBlocks.length ? (
                <div className="space-y-2">
                  {bullBlocks.map((ob, i) => (
                    <div key={i} className="tp-subtle rounded-xl p-3 text-xs">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-bold">{ob.label}</span>
                        <span className="tp-pill-bull rounded-md px-2 py-0.5 text-[10px] font-bold">{ob.status}</span>
                      </div>
                      <div className="mono mt-1 font-bold text-[var(--bull)]">
                        ₹{fmtInr(ob.zone_low)} – ₹{fmtInr(ob.zone_high)}
                      </div>
                      <div className="mt-1 text-[11px] text-[var(--text-secondary)]">{ob.reason}</div>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-xs text-[var(--text-muted)]">No unmitigated demand blocks below CMP.</p>
              )}
            </div>

            <div className="border-t border-[var(--border-hairline)] pt-3">
              <div className="mb-1.5 text-[11px] font-bold uppercase tracking-wider text-[var(--bear)]">
                Bearish Supply Blocks (Sellers)
              </div>
              {bearBlocks.length ? (
                <div className="space-y-2">
                  {bearBlocks.map((ob, i) => (
                    <div key={i} className="tp-subtle rounded-xl p-3 text-xs">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-bold">{ob.label}</span>
                        <span className="tp-pill-bear rounded-md px-2 py-0.5 text-[10px] font-bold">{ob.status}</span>
                      </div>
                      <div className="mono mt-1 font-bold text-[var(--bear)]">
                        ₹{fmtInr(ob.zone_low)} – ₹{fmtInr(ob.zone_high)}
                      </div>
                      <div className="mt-1 text-[11px] text-[var(--text-secondary)]">{ob.reason}</div>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-xs text-[var(--text-muted)]">No unmitigated supply blocks overhead.</p>
              )}
            </div>
          </div>
        </div>

        {/* Support & Resistance Ladder */}
        <div className="tp-card p-5">
          <div className="mb-3 flex items-center gap-2">
            <ShieldCheck className="h-4 w-4 text-[var(--accent)]" />
            <h3 className="font-display text-base font-bold">Support &amp; Resistance Levels</h3>
          </div>

          <div className="space-y-3">
            <div>
              <div className="mb-1.5 text-[11px] font-bold uppercase tracking-wider text-[var(--bear)]">
                Overhead Resistance
              </div>
              <div className="space-y-2">
                {[...resistances].reverse().map((r) => (
                  <div key={r.tag} className="tp-subtle flex items-center justify-between rounded-xl px-3 py-2 text-xs">
                    <div>
                      <span className="tp-pill-bear mr-2 rounded px-1.5 py-0.5 text-[10px] font-bold">{r.tag}</span>
                      <span className="font-medium text-[var(--text-secondary)]">{r.source}</span>
                    </div>
                    <div className="text-right">
                      <div className="mono font-bold">₹{fmtInr(r.price)}</div>
                      <div className="mono text-[10px] text-[var(--text-muted)]">+{fmtFixed(r.distance_pct)}%</div>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="tp-pill-accent flex items-center justify-between rounded-xl px-3.5 py-2 text-xs font-bold">
              <span className="flex items-center gap-1.5">
                <Target className="h-3.5 w-3.5" />
                Current Price (CMP)
              </span>
              <span className="mono">₹{fmtInr(stock.ltp)}</span>
            </div>

            <div>
              <div className="mb-1.5 text-[11px] font-bold uppercase tracking-wider text-[var(--bull)]">
                Key Support Below
              </div>
              <div className="space-y-2">
                {supports.map((s) => (
                  <div key={s.tag} className="tp-subtle flex items-center justify-between rounded-xl px-3 py-2 text-xs">
                    <div>
                      <span className="tp-pill-bull mr-2 rounded px-1.5 py-0.5 text-[10px] font-bold">{s.tag}</span>
                      <span className="font-medium text-[var(--text-secondary)]">{s.source}</span>
                    </div>
                    <div className="text-right">
                      <div className="mono font-bold">₹{fmtInr(s.price)}</div>
                      <div className="mono text-[10px] text-[var(--text-muted)]">{fmtFixed(s.distance_pct)}%</div>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="border-t border-[var(--border-hairline)] pt-3 text-[11px] text-[var(--text-muted)]">
              Floor Pivots: S2 ₹{fmtInr(floor.s2)} · S1 ₹{fmtInr(floor.s1)} · PP ₹{fmtInr(floor.pp)} · R1 ₹
              {fmtInr(floor.r1)} · R2 ₹{fmtInr(floor.r2)}
            </div>
          </div>
        </div>

        {/* Live News Headlines & Sentiment */}
        <div className="tp-card p-5">
          <div className="mb-3 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Newspaper className="h-4 w-4 text-[var(--accent)]" />
              <h3 className="font-display text-base font-bold">Live News &amp; Sentiment</h3>
            </div>
            <span
              className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase ${
                news.bias === "Bullish"
                  ? "tp-pill-bull"
                  : news.bias === "Bearish"
                    ? "tp-pill-bear"
                    : "tp-subtle"
              }`}
            >
              {news.bias} ({news.score > 0 ? "+" : ""}
              {news.score})
            </span>
          </div>

          <div className="mb-3 flex gap-2 text-[11px] text-[var(--text-secondary)]">
            <span className="tp-pill-bull rounded-md px-2 py-0.5 font-semibold">{news.bullish_count} Bullish</span>
            <span className="tp-pill-bear rounded-md px-2 py-0.5 font-semibold">{news.bearish_count} Bearish</span>
            <span className="tp-subtle rounded-md px-2 py-0.5 font-semibold">{news.neutral_count} Neutral</span>
          </div>

          <div className="max-h-[430px] space-y-2.5 overflow-y-auto pr-1">
            {(news.articles || []).map((art, i) => {
              const badge =
                art.sentiment === "Bullish"
                  ? "tp-pill-bull"
                  : art.sentiment === "Bearish"
                    ? "tp-pill-bear"
                    : "tp-subtle";
              return (
                <a
                  key={i}
                  href={art.url}
                  target="_blank"
                  rel="noreferrer"
                  className="tp-subtle block rounded-xl p-3 transition hover:border-[var(--accent)]"
                >
                  <div className="flex items-center justify-between gap-2 text-[10px]">
                    <span className="font-semibold text-[var(--text-muted)]">
                      {art.source} · {art.published_at}
                    </span>
                    <span className={`rounded px-1.5 py-0.5 font-bold ${badge}`}>{art.sentiment}</span>
                  </div>
                  <div className="mt-1 flex items-start justify-between gap-2 text-xs font-semibold leading-snug text-[var(--text-primary)]">
                    <span>{art.title}</span>
                    <ExternalLink className="mt-0.5 h-3 w-3 shrink-0 text-[var(--text-muted)]" />
                  </div>
                  {!!art.cues?.length && (
                    <div className="mt-1.5 flex flex-wrap gap-1">
                      {art.cues.map((c) => (
                        <span
                          key={c}
                          className="rounded border border-[var(--border-hairline)] px-1.5 py-0.5 text-[10px] text-[var(--text-muted)]"
                        >
                          {c}
                        </span>
                      ))}
                    </div>
                  )}
                </a>
              );
            })}
            {!news.articles?.length && (
              <p className="text-xs text-[var(--text-muted)]">No recent news headlines fetched.</p>
            )}
          </div>
        </div>
      </div>

      {/* Multi-Day Volatility & Session Breakdown */}
      {!!multiDay.length && (
        <div className="tp-card p-5">
          <div className="mb-3 flex items-center justify-between">
            <h3 className="font-display text-base font-bold">Last 5 Sessions · Volatility &amp; Volume</h3>
            <span className="text-xs text-[var(--text-muted)]">
              Realized 5m volatility: {fmtFixed(stock.activity?.realized_volatility_pct)}%
            </span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-[var(--border-hairline)] text-[var(--text-muted)]">
                  <th className="py-2 pr-4">Date</th>
                  <th className="px-3 py-2 text-right">Open</th>
                  <th className="px-3 py-2 text-right">High</th>
                  <th className="px-3 py-2 text-right">Low</th>
                  <th className="px-3 py-2 text-right">Close</th>
                  <th className="px-3 py-2 text-right">Day Chg %</th>
                  <th className="px-3 py-2 text-right">Range Vol %</th>
                  <th className="pl-3 py-2 text-right">Volume</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-hairline)]">
                {multiDay.map((row) => (
                  <tr key={row.date}>
                    <td className="mono py-2 pr-4 font-semibold">{row.date}</td>
                    <td className="mono px-3 py-2 text-right">₹{fmtInr(row.open)}</td>
                    <td className="mono px-3 py-2 text-right">₹{fmtInr(row.high)}</td>
                    <td className="mono px-3 py-2 text-right">₹{fmtInr(row.low)}</td>
                    <td className="mono px-3 py-2 text-right font-bold">₹{fmtInr(row.close)}</td>
                    <td
                      className="mono px-3 py-2 text-right font-bold"
                      style={{ color: (row.change_pct ?? 0) >= 0 ? "var(--bull)" : "var(--bear)" }}
                    >
                      {fmtSignedPct(row.change_pct)}
                    </td>
                    <td className="mono px-3 py-2 text-right">{fmtFixed(row.range_volatility_pct)}%</td>
                    <td className="mono pl-3 py-2 text-right font-semibold">{fmtVolume(row.volume)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}

function StatTile({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div className="tp-card px-4 py-3">
      <div className="text-[11px] font-semibold uppercase tracking-wide text-[var(--text-muted)]">{label}</div>
      <div className="mono mt-1 text-base font-extrabold">{value}</div>
      {sub && <div className="mt-0.5 text-[11px] text-[var(--text-secondary)]">{sub}</div>}
    </div>
  );
}
