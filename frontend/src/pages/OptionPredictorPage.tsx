import { useCallback, useState } from "react";
import { ShieldAlert, TrendingDown, TrendingUp, Zap } from "lucide-react";
import { getOptionBuyingPulse, getOptionChain } from "../api";
import type { OptionChainResponse, OptionContractPick, OptionPulseResponse } from "../types";
import { fmtFixed, fmtInr, fmtOi, fmtSignedPct } from "../utils/format";
import { useLivePoll } from "../utils/useLivePoll";

const OC_PRESETS = [
  { symbol: "SENSEX", label: "BSE SENSEX" },
  { symbol: "NIFTY", label: "NIFTY 50" },
  { symbol: "BANKNIFTY", label: "BANKNIFTY" },
  { symbol: "HDFCBANK", label: "HDFCBANK" },
  { symbol: "SBIN", label: "SBIN" },
  { symbol: "TATASTEEL", label: "TATASTEEL" },
  { symbol: "RELIANCE", label: "RELIANCE" },
];

export function OptionPredictorPage({
  liveEnabled,
  refreshNonce,
}: {
  liveEnabled: boolean;
  refreshNonce: number;
}) {
  const [symbol, setSymbol] = useState("SENSEX");
  const [expiry, setExpiry] = useState<string>("");
  const [strikesWindow, setStrikesWindow] = useState(14);
  const [pickTab, setPickTab] = useState<"recommended" | "ce" | "pe">("recommended");
  const [oc, setOc] = useState<OptionChainResponse | null>(null);
  const [pulse, setPulse] = useState<OptionPulseResponse | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);

  const pollOptionChain = useCallback(
    async (signal: AbortSignal, isFirst: boolean) => {
      try {
        const ocPromise = getOptionChain(symbol, expiry || undefined, strikesWindow, false, signal);
        // Fetch cross-index pulse on first load or every ~5s without blocking 1s chain ticks.
        if (isFirst || !pulse) {
          const [ocRes, pulseRes] = await Promise.all([
            ocPromise,
            getOptionBuyingPulse(false, signal),
          ]);
          setOc(ocRes);
          setPulse(pulseRes);
          if (!expiry && ocRes.active_expiry) setExpiry(ocRes.active_expiry);
        } else {
          const ocRes = await ocPromise;
          setOc(ocRes);
          if (!expiry && ocRes.active_expiry) setExpiry(ocRes.active_expiry);
        }
        setError("");
        setLoading(false);
      } catch (e: any) {
        if (e?.name !== "AbortError") {
          setError(e?.message || "Unable to fetch option chain");
          setLoading(false);
        }
      }
    },
    [symbol, expiry, strikesWindow, pulse]
  );

  useLivePoll(pollOptionChain, [symbol, expiry, strikesWindow, refreshNonce], liveEnabled, 1000);

  function handlePresetChange(nextSym: string) {
    setSymbol(nextSym);
    setExpiry("");
  }

  const ob = oc?.signals?.option_buying;
  const activePick: OptionContractPick | null =
    pickTab === "ce"
      ? ob?.best_ce || null
      : pickTab === "pe"
        ? ob?.best_pe || null
        : ob?.primary_picks?.[0] || ob?.best_ce || ob?.best_pe || null;

  const maxOi = Math.max(1, ...(oc?.rows || []).flatMap((r) => [r.ce?.oi || 0, r.pe?.oi || 0]));

  const computeRR = (pick: OptionContractPick) => {
    const risk = Math.max(0.1, pick.ideal_buy_price - pick.stop_loss);
    const rew = Math.max(0, pick.target_2 - pick.ideal_buy_price);
    return `1 : ${(rew / risk).toFixed(1)}`;
  };

  return (
    <div className="space-y-6">
      {/* Header & Index Switcher */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-extrabold tracking-tight">
            Option Price Moving Predictor &amp; Live Option Chain
          </h1>
          <p className="text-sm text-[var(--text-secondary)]">
            Finds where big institutional buyers are defending premiums so you enter at the structural Buy Zone instead of chasing spikes.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {oc?.expiries?.length ? (
            <select
              value={expiry || oc.active_expiry}
              onChange={(e) => setExpiry(e.target.value)}
              className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3 py-2 text-xs font-semibold outline-none"
            >
              {oc.expiries.map((exp) => (
                <option key={exp} value={exp}>
                  Expiry: {exp}
                </option>
              ))}
            </select>
          ) : null}

          <select
            value={strikesWindow}
            onChange={(e) => setStrikesWindow(Number(e.target.value))}
            className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3 py-2 text-xs font-semibold outline-none"
          >
            <option value={10}>±10 Strikes</option>
            <option value={14}>±14 Strikes</option>
            <option value={20}>±20 Strikes</option>
          </select>
        </div>
      </div>

      {/* Quick Symbol Pills */}
      <div className="flex flex-wrap gap-2">
        {OC_PRESETS.map((p) => (
          <button
            key={p.symbol}
            onClick={() => handlePresetChange(p.symbol)}
            className={`cursor-pointer rounded-xl border px-3.5 py-2 text-xs font-bold transition ${
              symbol === p.symbol
                ? "tp-pill-accent"
                : "border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]"
            }`}
          >
            {p.label}
          </button>
        ))}
      </div>

      {/* Live Cross-Index Option Buying Pulse (SENSEX & NIFTY) */}
      {!!pulse?.items?.length && (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {pulse.items.map((item) => {
            const pick = item.top_pick;
            const isPe = item.recommended_type === "PE";
            return (
              <div
                key={item.symbol}
                onClick={() => handlePresetChange(item.symbol)}
                className="tp-card tp-card-hover cursor-pointer p-4"
              >
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-display text-base font-extrabold">{item.symbol}</span>
                      <span className="tp-subtle rounded px-1.5 py-0.5 text-[10px] font-bold">
                        {item.exchange}
                      </span>
                      <span
                        className={`rounded-md px-2 py-0.5 text-[10px] font-extrabold ${
                          isPe ? "tp-pill-bear" : "tp-pill-bull"
                        }`}
                      >
                        {item.verdict}
                      </span>
                    </div>
                    <div className="mono mt-0.5 text-xs text-[var(--text-muted)]">
                      Spot {fmtInr(item.spot)} ({fmtSignedPct(item.day_change_pct)}) · PCR {item.pcr_oi} · Exp{" "}
                      {item.active_expiry}
                    </div>
                  </div>
                  <Zap className="h-4 w-4 text-[var(--accent)]" />
                </div>

                {pick && (
                  <div className="mt-3 grid grid-cols-5 gap-2 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-subtle)] p-2.5 text-center">
                    <div>
                      <div className="text-[10px] text-[var(--text-muted)]">{pick.contract}</div>
                      <div className="mono text-xs font-bold">CMP ₹{fmtInr(pick.ltp)}</div>
                    </div>
                    <div>
                      <div className="text-[10px] font-semibold text-[var(--accent)]">Buy At</div>
                      <div className="mono text-xs font-extrabold text-[var(--accent)]">
                        ₹{fmtInr(pick.ideal_buy_price)}
                      </div>
                    </div>
                    <div>
                      <div className="text-[10px] text-[var(--bear)]">SL</div>
                      <div className="mono text-xs font-bold text-[var(--bear)]">₹{fmtInr(pick.stop_loss)}</div>
                    </div>
                    <div>
                      <div className="text-[10px] text-[var(--bull)]">T1 / T2</div>
                      <div className="mono text-xs font-bold text-[var(--bull)]">
                        ₹{Math.round(pick.target_1)} / ₹{Math.round(pick.target_2)}
                      </div>
                    </div>
                    <div>
                      <div className="text-[10px] text-[var(--bull)]">Target 3</div>
                      <div className="mono text-xs font-extrabold text-[var(--bull)]">
                        ₹{Math.round(pick.target_3)}
                      </div>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {error && <div className="tp-pill-bear rounded-xl p-4 text-xs font-semibold">{error}</div>}

      {loading && !oc ? (
        <div className="tp-card h-80 animate-pulse" />
      ) : oc ? (
        <>
          {/* Main Big-Buyer Option Prediction Card */}
          <div className="tp-card p-5 sm:p-6">
            <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[var(--border-hairline)] pb-4">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="font-display text-xl font-extrabold">
                    {oc.name} ({oc.exchange})
                  </h2>
                  <span className="tp-subtle rounded-md px-2 py-0.5 text-xs font-bold">{oc.source}</span>
                </div>
                <p className="mono mt-1 text-xs text-[var(--text-secondary)]">
                  Spot: {fmtInr(oc.spot)} ({fmtSignedPct(oc.day_change_pct)}) · ATM: {oc.signals.atm_strike} · Max Pain:{" "}
                  {oc.signals.max_pain} · PCR(OI): {oc.signals.pcr_oi} · Lot: {oc.lot_size}
                </p>
              </div>

              <div className="flex gap-1.5">
                <button
                  onClick={() => setPickTab("recommended")}
                  className={`cursor-pointer rounded-lg border px-3 py-1.5 text-xs font-bold ${
                    pickTab === "recommended"
                      ? "tp-pill-accent"
                      : "border-[var(--border-hairline)] text-[var(--text-secondary)]"
                  }`}
                >
                  Top Setup
                </button>
                <button
                  onClick={() => setPickTab("ce")}
                  className={`cursor-pointer rounded-lg border px-3 py-1.5 text-xs font-bold ${
                    pickTab === "ce"
                      ? "tp-pill-bull"
                      : "border-[var(--border-hairline)] text-[var(--text-secondary)]"
                  }`}
                >
                  Best Call (CE)
                </button>
                <button
                  onClick={() => setPickTab("pe")}
                  className={`cursor-pointer rounded-lg border px-3 py-1.5 text-xs font-bold ${
                    pickTab === "pe"
                      ? "tp-pill-bear"
                      : "border-[var(--border-hairline)] text-[var(--text-secondary)]"
                  }`}
                >
                  Best Put (PE)
                </button>
              </div>
            </div>

            {activePick ? (
              <div className="mt-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-2.5">
                    <span className="font-display text-2xl font-extrabold">{activePick.contract}</span>
                    <span className="tp-subtle rounded-md px-2.5 py-1 text-xs font-bold">{activePick.tier}</span>
                    <span
                      className={`rounded-full px-3 py-1 text-xs font-extrabold ${
                        activePick.entry_status === "IN BUY ZONE"
                          ? "tp-pill-bull"
                          : activePick.entry_status === "BELOW SL"
                            ? "tp-pill-bear"
                            : "tp-pill-accent"
                      }`}
                    >
                      {activePick.entry_status}
                    </span>
                  </div>
                  <div className="text-right text-xs text-[var(--text-secondary)]">
                    <span className="mr-3">
                      Risk:Reward (T2) <strong className="mono text-[var(--bull)]">{computeRR(activePick)}</strong>
                    </span>
                    <span>
                      1 Lot Cost: <strong className="mono">₹{fmtInr(activePick.lot_cost, 0)}</strong>
                    </span>
                  </div>
                </div>

                {/* Big-Buyer Entry / CMP / SL / Targets 1-2-3 */}
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
                  <div className="tp-subtle rounded-xl p-3.5">
                    <div className="text-[11px] font-semibold text-[var(--text-muted)]">Market CMP</div>
                    <div className="mono mt-1 text-xl font-extrabold">₹{fmtInr(activePick.ltp)}</div>
                    <div className="text-[11px] text-[var(--text-muted)]">
                      {fmtFixed(activePick.distance_from_buy_pct, 1)}% vs Ideal
                    </div>
                  </div>

                  <div className="tp-pill-accent rounded-xl p-3.5">
                    <div className="text-[11px] font-bold uppercase">Big-Buyer Entry</div>
                    <div className="mono mt-1 text-xl font-extrabold">₹{fmtInr(activePick.ideal_buy_price)}</div>
                    <div className="mono text-[10px]">
                      Zone ₹{fmtInr(activePick.entry_low)}–₹{fmtInr(activePick.entry_high)}
                    </div>
                  </div>

                  <div className="tp-pill-bear rounded-xl p-3.5">
                    <div className="text-[11px] font-bold uppercase">Stop Loss</div>
                    <div className="mono mt-1 text-xl font-extrabold">₹{fmtInr(activePick.stop_loss)}</div>
                    <div className="text-[11px]">Max risk ₹{fmtInr(activePick.max_risk_per_lot, 0)}/lot</div>
                  </div>

                  <div className="tp-pill-bull rounded-xl p-3.5">
                    <div className="text-[11px] font-bold uppercase">Target 1</div>
                    <div className="mono mt-1 text-xl font-extrabold">₹{fmtInr(activePick.target_1)}</div>
                    <div className="text-[11px]">First scalp level</div>
                  </div>

                  <div className="tp-pill-bull rounded-xl p-3.5">
                    <div className="text-[11px] font-bold uppercase">Target 2</div>
                    <div className="mono mt-1 text-xl font-extrabold">₹{fmtInr(activePick.target_2)}</div>
                    <div className="text-[11px]">Momentum extension</div>
                  </div>

                  <div className="tp-pill-bull rounded-xl p-3.5">
                    <div className="text-[11px] font-bold uppercase">Target 3</div>
                    <div className="mono mt-1 text-xl font-extrabold">₹{fmtInr(activePick.target_3)}</div>
                    <div className="text-[11px]">Short-covering push</div>
                  </div>
                </div>

                {/* Why Big Buyers Sit Here */}
                <div className="tp-subtle rounded-xl p-4">
                  <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="font-bold text-[var(--text-primary)]">
                      Spot Trigger: {activePick.spot_trigger} (Anchor {fmtInr(activePick.demand_spot, 0)})
                    </span>
                    <span className="text-[var(--text-muted)]">
                      OI: {fmtOi(activePick.oi)} · Chg OI: {fmtOi(activePick.chg_oi)} · Theta Risk:{" "}
                      {ob?.theta_risk || "Moderate"}
                    </span>
                  </div>
                  <p className="text-xs font-medium text-[var(--text-primary)]">{activePick.demand_reason}</p>
                  {!!ob?.cues?.length && (
                    <ul className="mt-2 space-y-1 text-xs text-[var(--text-secondary)]">
                      {ob.cues.map((cue, i) => (
                        <li key={i}>• {cue}</li>
                      ))}
                    </ul>
                  )}
                </div>
              </div>
            ) : (
              <div className="mt-4 flex items-center gap-2 text-xs text-[var(--text-muted)]">
                <ShieldAlert className="h-4 w-4" />
                No directional option buying edge detected at this instant.
              </div>
            )}
          </div>

          {/* Support / Resistance Levels & Verdict */}
          <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
            <div className="tp-card p-4">
              <div className="flex items-center justify-between text-xs font-semibold text-[var(--text-muted)]">
                <span>Put Support Walls</span>
                <TrendingUp className="h-4 w-4 text-[var(--bull)]" />
              </div>
              <div className="mono mt-2 text-xl font-extrabold text-[var(--bull)]">
                S1: {oc.signals.support_1} · S2: {oc.signals.support_2}
              </div>
              <div className="mt-1 text-xs text-[var(--text-secondary)]">
                Short covering cue: {ob?.short_covering_signal || "Neutral"}
              </div>
            </div>

            <div className="tp-card p-4">
              <div className="flex items-center justify-between text-xs font-semibold text-[var(--text-muted)]">
                <span>Call Resistance Walls</span>
                <TrendingDown className="h-4 w-4 text-[var(--bear)]" />
              </div>
              <div className="mono mt-2 text-xl font-extrabold text-[var(--bear)]">
                R1: {oc.signals.resistance_1} · R2: {oc.signals.resistance_2}
              </div>
              {oc.signals.buy_setup && (
                <div className="mt-1 text-xs text-[var(--text-secondary)]">
                  Spot Buy Setup: {oc.signals.buy_setup.entry_low}–{oc.signals.buy_setup.entry_high} (T1{" "}
                  {oc.signals.buy_setup.target_1})
                </div>
              )}
            </div>

            <div className="tp-card p-4">
              <div className="text-xs font-semibold text-[var(--text-muted)]">Chain Structural Bias</div>
              <div className="mt-2 font-display text-lg font-extrabold">
                {oc.signals.bias} ({oc.signals.confidence_pct}%)
              </div>
              <div className="mt-1 text-xs text-[var(--text-secondary)]">
                {oc.signals.reasons?.[0] || ob?.verdict}
              </div>
            </div>
          </div>

          {/* Live Option Chain Strike Table with Visual OI Bars */}
          <div className="tp-card overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-hairline)] px-5 py-3.5">
              <h3 className="font-display text-base font-bold">
                Live {oc.symbol} Option Chain ({oc.active_expiry_label})
              </h3>
              <span className="mono text-xs text-[var(--text-muted)]">Synced {oc.generated_at_ist}</span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr
                    className="border-b border-[var(--border-hairline)] text-[11px] font-semibold uppercase text-[var(--text-muted)]"
                    style={{ backgroundColor: "var(--bg-subtle)" }}
                  >
                    <th className="px-3 py-2.5 text-right">Call OI</th>
                    <th className="px-3 py-2.5 text-right">Chg OI</th>
                    <th className="px-3 py-2.5 text-right">IV %</th>
                    <th className="px-3 py-2.5 text-right">CE LTP</th>
                    <th className="px-4 py-2.5 text-center">Strike</th>
                    <th className="px-3 py-2.5 text-left">PE LTP</th>
                    <th className="px-3 py-2.5 text-left">IV %</th>
                    <th className="px-3 py-2.5 text-left">Chg OI</th>
                    <th className="px-3 py-2.5 text-left">Put OI</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-hairline)]">
                  {(oc.rows || []).map((row) => {
                    const isAtm = row.strike === oc.signals.atm_strike;
                    const ceBar = Math.round(((row.ce?.oi || 0) / maxOi) * 100);
                    const peBar = Math.round(((row.pe?.oi || 0) / maxOi) * 100);

                    return (
                      <tr
                        key={row.strike}
                        className={isAtm ? "bg-[var(--accent-bg)] font-semibold" : "hover:bg-[var(--bg-hover)]"}
                      >
                        <td className="px-3 py-2 text-right">
                          <div className="mono">{fmtOi(row.ce?.oi || 0)}</div>
                          <div className="mt-1 ml-auto h-1 w-20 overflow-hidden rounded-full bg-[var(--bg-subtle)]">
                            <div className="ml-auto h-full bg-[var(--bear)]" style={{ width: `${ceBar}%` }} />
                          </div>
                        </td>
                        <td
                          className="mono px-3 py-2 text-right"
                          style={{ color: (row.ce?.chg_oi || 0) >= 0 ? "var(--bear)" : "var(--bull)" }}
                        >
                          {fmtOi(row.ce?.chg_oi || 0)}
                        </td>
                        <td className="mono px-3 py-2 text-right text-[var(--text-muted)]">
                          {row.ce?.iv ? `${row.ce.iv}%` : "—"}
                        </td>
                        <td className="mono px-3 py-2 text-right font-bold">
                          {row.ce ? `₹${fmtInr(row.ce.ltp)}` : "—"}
                        </td>

                        <td className="mono px-4 py-2 text-center font-extrabold">
                          {row.strike.toLocaleString("en-IN")}
                          {isAtm && (
                            <span className="ml-1.5 rounded bg-[var(--accent)] px-1.5 py-0.5 text-[9px] font-bold text-white">
                              ATM
                            </span>
                          )}
                        </td>

                        <td className="mono px-3 py-2 text-left font-bold">
                          {row.pe ? `₹${fmtInr(row.pe.ltp)}` : "—"}
                        </td>
                        <td className="mono px-3 py-2 text-left text-[var(--text-muted)]">
                          {row.pe?.iv ? `${row.pe.iv}%` : "—"}
                        </td>
                        <td
                          className="mono px-3 py-2 text-left"
                          style={{ color: (row.pe?.chg_oi || 0) >= 0 ? "var(--bull)" : "var(--bear)" }}
                        >
                          {fmtOi(row.pe?.chg_oi || 0)}
                        </td>
                        <td className="px-3 py-2 text-left">
                          <div className="mono">{fmtOi(row.pe?.oi || 0)}</div>
                          <div className="mt-1 h-1 w-20 overflow-hidden rounded-full bg-[var(--bg-subtle)]">
                            <div className="h-full bg-[var(--bull)]" style={{ width: `${peBar}%` }} />
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </>
      ) : null}
    </div>
  );
}
