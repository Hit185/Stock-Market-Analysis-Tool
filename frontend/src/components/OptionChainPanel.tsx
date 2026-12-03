import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  ArrowDownCircle,
  ArrowUpCircle,
  BarChart2,
  Compass,
  Flame,
  Pause,
  Play,
  RefreshCw,
  ShieldCheck,
  Target,
  Zap,
} from 'lucide-react';
import type {
  OptionBuyingPrediction,
  OptionChainResponse,
  OptionContractPick,
  OptionTradeSetup,
} from '../types';
import { formatIndianVolume, formatInr, formatSignedInr, formatSignedPct } from '../utils/format';

interface OptionChainPanelProps {
  initialSymbol?: string;
}

const PRESET_UNDERLYINGS = [
  { symbol: 'SENSEX', label: 'BSE SENSEX', badge: 'BSE LIVE' },
  { symbol: 'NIFTY', label: 'NIFTY 50', badge: 'NSE LIVE' },
  { symbol: 'BANKNIFTY', label: 'BANKNIFTY', badge: 'NSE LIVE' },
  { symbol: 'HDFCBANK', label: 'HDFCBANK', badge: 'NSE F&O' },
  { symbol: 'SBIN', label: 'SBIN', badge: 'NSE F&O' },
  { symbol: 'TATASTEEL', label: 'TATASTEEL', badge: 'NSE F&O' },
  { symbol: 'RELIANCE', label: 'RELIANCE', badge: 'NSE F&O' },
];

function formatStrike(val: number): string {
  return Number.isInteger(val) ? val.toLocaleString('en-IN') : val.toFixed(2);
}

function TradeSetupCard({ setup }: { setup: OptionTradeSetup }) {
  const isBuy = setup.side === 'BUY';
  return (
    <div
      className={`rounded-2xl p-4 sm:p-5 border transition ${
        isBuy
          ? setup.is_primary
            ? 'bg-gradient-to-br from-emerald-950/50 via-[#0D1624] to-[#0D1422] border-emerald-400/50 shadow-lg shadow-emerald-950/30'
            : 'bg-[#0D1422] border-emerald-500/25'
          : setup.is_primary
            ? 'bg-gradient-to-br from-rose-950/50 via-[#0D1624] to-[#0D1422] border-rose-400/50 shadow-lg shadow-rose-950/30'
            : 'bg-[#0D1422] border-rose-500/25'
      }`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
        <div className="flex items-center gap-2">
          {isBuy ? (
            <ArrowUpCircle className="w-5 h-5 text-emerald-400" />
          ) : (
            <ArrowDownCircle className="w-5 h-5 text-rose-400" />
          )}
          <div>
            <div className="flex items-center gap-2">
              <span className={`text-sm font-bold ${isBuy ? 'text-emerald-300' : 'text-rose-300'}`}>
                {setup.side} / {isBuy ? 'LONG' : 'SHORT'} ZONE
              </span>
              <span
                className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wide ${
                  setup.is_primary
                    ? isBuy
                      ? 'bg-emerald-500 text-slate-950'
                      : 'bg-rose-500 text-white'
                    : 'bg-slate-800 text-slate-300 border border-slate-700'
                }`}
              >
                {setup.is_primary ? 'Primary OI Bias' : 'Alternate Level'}
              </span>
            </div>
            <p className="text-[11px] text-slate-400 mt-0.5">{setup.title}</p>
          </div>
        </div>

        <span className="px-2.5 py-1 rounded-lg bg-slate-900 border border-slate-700 text-xs font-mono-num text-cyan-300 font-semibold">
          R:R {setup.risk_reward}
        </span>
      </div>

      <p className="text-xs text-slate-300 bg-slate-950/70 border border-slate-800/80 rounded-xl px-3 py-2 mb-3">
        <b className="text-slate-100">Trigger:</b> {setup.trigger}
      </p>

      <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5 font-mono-num text-xs">
        <div className="rounded-xl bg-slate-900/80 border border-slate-800 p-2.5">
          <div className="text-[10px] font-sans text-slate-400">Entry Zone</div>
          <div className={`text-sm font-bold mt-0.5 ${isBuy ? 'text-emerald-300' : 'text-rose-300'}`}>
            {formatStrike(setup.entry_low)}–{formatStrike(setup.entry_high)}
          </div>
        </div>

        <div className="rounded-xl bg-rose-950/30 border border-rose-500/30 p-2.5">
          <div className="text-[10px] font-sans text-rose-300 flex items-center gap-1">
            <ShieldCheck className="w-3 h-3" />
            Stop Loss (SL)
          </div>
          <div className="text-sm font-bold text-rose-300 mt-0.5">{formatStrike(setup.stop_loss)}</div>
        </div>

        <div className="rounded-xl bg-emerald-950/25 border border-emerald-500/25 p-2.5">
          <div className="text-[10px] font-sans text-emerald-300 flex items-center gap-1">
            <Target className="w-3 h-3" />
            Target 1
          </div>
          <div className="text-sm font-bold text-emerald-300 mt-0.5">{formatStrike(setup.target_1)}</div>
        </div>

        <div className="rounded-xl bg-emerald-950/25 border border-emerald-500/25 p-2.5">
          <div className="text-[10px] font-sans text-emerald-300 flex items-center gap-1">
            <Target className="w-3 h-3" />
            Target 2
          </div>
          <div className="text-sm font-bold text-emerald-200 mt-0.5">{formatStrike(setup.target_2)}</div>
        </div>

        <div className="rounded-xl bg-emerald-950/25 border border-emerald-500/25 p-2.5">
          <div className="text-[10px] font-sans text-emerald-300 flex items-center gap-1">
            <Target className="w-3 h-3" />
            Target 3
          </div>
          <div className="text-sm font-bold text-emerald-100 mt-0.5">{formatStrike(setup.target_3)}</div>
        </div>
      </div>

      <div className="mt-3 pt-2.5 border-t border-slate-800/80 flex items-center justify-between text-xs">
        <span className="text-slate-400">Contract Idea:</span>
        <span className="font-mono-num font-semibold text-cyan-300">{setup.option_idea}</span>
      </div>
    </div>
  );
}

function OptionContractCard({
  pick,
  highlighted,
  lotSize,
}: {
  pick: OptionContractPick;
  highlighted: boolean;
  lotSize: number;
}) {
  const isCe = pick.option_type === 'CE';
  const inZone = pick.entry_status === 'IN BUY ZONE';
  const waitDip = pick.entry_status === 'WAIT FOR DIP';

  return (
    <div
      className={`rounded-2xl p-4 border transition ${
        highlighted
          ? isCe
            ? 'bg-gradient-to-br from-emerald-950/45 via-[#0E1726] to-[#0D1422] border-emerald-400/50 shadow-lg'
            : 'bg-gradient-to-br from-rose-950/45 via-[#0E1726] to-[#0D1422] border-rose-400/50 shadow-lg'
          : 'bg-[#0D1422] border-slate-800/90'
      }`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <span className={`text-base font-bold font-mono-num ${isCe ? 'text-emerald-300' : 'text-rose-300'}`}>
              {pick.contract}
            </span>
            <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-slate-800 text-slate-300 border border-slate-700">
              {pick.tier}
            </span>
            {highlighted && (
              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-cyan-500 text-slate-950">
                TOP PICK
              </span>
            )}
            <span
              className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                inZone
                  ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                  : waitDip
                    ? 'bg-amber-500/20 text-amber-300 border border-amber-500/40'
                    : 'bg-rose-500/20 text-rose-300 border border-rose-500/40'
              }`}
            >
              {pick.entry_status}
            </span>
          </div>
          <p className="text-[11px] text-slate-400 mt-0.5">{pick.spot_trigger}</p>
        </div>

        <div className="text-right font-mono-num">
          <div className="text-xs text-slate-400">
            Market Now: <b className="text-white text-sm">₹{formatInr(pick.ltp)}</b>{' '}
            <span className={pick.day_change_pct >= 0 ? 'text-emerald-400' : 'text-rose-400'}>
              ({formatSignedPct(pick.day_change_pct)})
            </span>
          </div>
          <div className="text-xs font-bold text-cyan-300">
            Big-Buyer Limit: ₹{formatInr(pick.ideal_buy_price)}
            {waitDip && (
              <span className="text-amber-300 font-normal ml-1">
                (Wait −₹{formatInr(Math.max(0, pick.distance_from_buy_pts))})
              </span>
            )}
          </div>
        </div>
      </div>

      <p className="text-[11px] text-slate-300 bg-slate-950/60 border border-slate-800/80 rounded-lg px-2.5 py-1.5 mb-2.5">
        {pick.demand_reason}
      </p>

      <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 text-xs font-mono-num">
        <div className="rounded-xl bg-cyan-950/30 border border-cyan-500/35 p-2">
          <div className="text-[10px] font-sans text-cyan-300">Big-Buyer Zone</div>
          <div className="text-xs font-bold text-cyan-200 mt-0.5">
            ₹{formatInr(pick.entry_low)}–{formatInr(pick.entry_high)}
          </div>
        </div>
        <div className="rounded-xl bg-rose-950/30 border border-rose-500/30 p-2">
          <div className="text-[10px] font-sans text-rose-300">Option SL (−{pick.risk_pct}%)</div>
          <div className="text-xs font-bold text-rose-300 mt-0.5">₹{formatInr(pick.stop_loss)}</div>
        </div>
        <div className="rounded-xl bg-emerald-950/25 border border-emerald-500/25 p-2">
          <div className="text-[10px] font-sans text-emerald-300">Target 1</div>
          <div className="text-xs font-bold text-emerald-300 mt-0.5">₹{formatInr(pick.target_1)}</div>
        </div>
        <div className="rounded-xl bg-emerald-950/25 border border-emerald-500/25 p-2">
          <div className="text-[10px] font-sans text-emerald-300">Target 2</div>
          <div className="text-xs font-bold text-emerald-200 mt-0.5">₹{formatInr(pick.target_2)}</div>
        </div>
        <div className="rounded-xl bg-emerald-950/25 border border-emerald-500/25 p-2">
          <div className="text-[10px] font-sans text-emerald-300">Target 3</div>
          <div className="text-xs font-bold text-emerald-100 mt-0.5">₹{formatInr(pick.target_3)}</div>
        </div>
      </div>

      <div className="mt-2.5 pt-2 border-t border-slate-800/80 flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono-num text-slate-400">
        <span>
          Limit Lot Cost ({lotSize}): <b className="text-slate-200">₹{pick.lot_cost.toLocaleString('en-IN')}</b>
        </span>
        <span>
          Max Risk/Lot: <b className="text-rose-300">₹{pick.max_risk_per_lot.toLocaleString('en-IN')}</b>
        </span>
        <span>
          {pick.buy_pressure_pct != null ? (
            <>
              Buy Book: <b className="text-cyan-300">{pick.buy_pressure_pct}%</b>
            </>
          ) : (
            <>OI: <b className="text-slate-200">{formatIndianVolume(pick.oi)}</b></>
          )}
        </span>
      </div>
    </div>
  );
}

function OptionBuyingSection({ ob }: { ob: OptionBuyingPrediction }) {
  const [tab, setTab] = useState<'recommended' | 'CE' | 'PE'>('recommended');

  const tableRows =
    tab === 'CE' ? ob.ce_picks : tab === 'PE' ? ob.pe_picks : ob.primary_picks;

  return (
    <section className="rounded-2xl bg-gradient-to-br from-[#0F1829] via-[#0D1422] to-[#0B111C] border border-cyan-500/35 p-5 shadow-xl space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-cyan-400">
            <Zap className="w-4 h-4" />
            Live Market Option Buying Predictor
          </div>
          <div className="flex flex-wrap items-center gap-2.5 mt-1">
            <h3
              className={`text-lg sm:text-xl font-bold ${
                ob.recommended_type === 'CE'
                  ? 'text-emerald-300'
                  : ob.recommended_type === 'PE'
                    ? 'text-rose-300'
                    : 'text-amber-300'
              }`}
            >
              {ob.verdict}
            </h3>
            <span className="px-2.5 py-0.5 rounded-full text-xs font-mono-num font-bold bg-cyan-500/15 text-cyan-300 border border-cyan-500/30">
              Buyer Momentum: {ob.momentum_score}%
            </span>
            <span className="px-2.5 py-0.5 rounded-full text-[11px] font-medium bg-amber-500/15 text-amber-300 border border-amber-500/30">
              Theta: {ob.theta_risk}
            </span>
          </div>
          <p className="text-xs text-slate-400 mt-1">
            {ob.momentum_label} · OI Flow: <b className="text-slate-200">{ob.short_covering_signal}</b>
          </p>
        </div>

        <div className="inline-flex items-center rounded-xl bg-slate-900 border border-slate-800 p-1 text-xs">
          {(
            [
              ['recommended', 'Top Signal'],
              ['CE', 'Call Buying (CE)'],
              ['PE', 'Put Buying (PE)'],
            ] as const
          ).map(([k, label]) => (
            <button
              key={k}
              type="button"
              onClick={() => setTab(k)}
              className={`px-2.5 py-1 rounded-lg font-medium transition cursor-pointer ${
                tab === k ? 'bg-cyan-500 text-slate-950 font-semibold' : 'text-slate-400 hover:text-white'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {/* Best Call & Put Buying Cards Side-by-Side */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {ob.best_ce && (
          <OptionContractCard
            pick={ob.best_ce}
            highlighted={ob.recommended_type === 'CE'}
            lotSize={ob.lot_size}
          />
        )}
        {ob.best_pe && (
          <OptionContractCard
            pick={ob.best_pe}
            highlighted={ob.recommended_type === 'PE'}
            lotSize={ob.lot_size}
          />
        )}
      </div>

      {/* Tiered Strikes Ladder (ATM, 1-ITM, 1-OTM) */}
      {tableRows.length > 0 && (
        <div className="overflow-x-auto rounded-xl border border-slate-800/80 bg-slate-950/50">
          <table className="w-full text-left border-collapse text-xs font-mono-num">
            <thead>
              <tr className="border-b border-slate-800 text-[10px] uppercase tracking-wider text-slate-400">
                <th className="py-2.5 px-3 font-sans">Contract / Tier</th>
                <th className="py-2.5 px-3 text-right">Market Now</th>
                <th className="py-2.5 px-3 text-right">Big-Buyer Limit</th>
                <th className="py-2.5 px-3 text-center font-sans">Status</th>
                <th className="py-2.5 px-3 text-right">Option SL</th>
                <th className="py-2.5 px-3 text-right">T1 / T2 / T3</th>
                <th className="py-2.5 px-3 text-right">Lot Cost (Risk)</th>
                <th className="py-2.5 px-3 font-sans">Demand Anchor</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/60">
              {tableRows.map((p) => (
                <tr key={`${p.contract}-${p.tier}`} className="hover:bg-slate-800/30">
                  <td className="py-2.5 px-3 font-sans">
                    <span className={`font-bold font-mono-num ${p.option_type === 'CE' ? 'text-emerald-300' : 'text-rose-300'}`}>
                      {p.contract}
                    </span>
                    <span className="ml-2 text-[10px] text-slate-400">{p.tier}</span>
                  </td>
                  <td className="py-2.5 px-3 text-right">
                    <span className="text-white font-semibold">₹{formatInr(p.ltp)}</span>
                    <span className={`ml-1.5 text-[10px] ${p.day_change_pct >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                      {formatSignedPct(p.day_change_pct)}
                    </span>
                  </td>
                  <td className="py-2.5 px-3 text-right text-cyan-300 font-semibold">
                    ₹{formatInr(p.ideal_buy_price)}{' '}
                    <span className="text-[10px] font-normal text-slate-400">
                      (₹{formatInr(p.entry_low)}–{formatInr(p.entry_high)})
                    </span>
                  </td>
                  <td className="py-2.5 px-3 text-center font-sans">
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                        p.entry_status === 'IN BUY ZONE'
                          ? 'bg-emerald-500/20 text-emerald-300'
                          : p.entry_status === 'WAIT FOR DIP'
                            ? 'bg-amber-500/20 text-amber-300'
                            : 'bg-rose-500/20 text-rose-300'
                      }`}
                    >
                      {p.entry_status}
                    </span>
                  </td>
                  <td className="py-2.5 px-3 text-right text-rose-300 font-semibold">
                    ₹{formatInr(p.stop_loss)}
                  </td>
                  <td className="py-2.5 px-3 text-right text-emerald-300">
                    ₹{formatInr(p.target_1)} / ₹{formatInr(p.target_2)} / <b className="text-emerald-200">₹{formatInr(p.target_3)}</b>
                  </td>
                  <td className="py-2.5 px-3 text-right text-slate-300">
                    ₹{p.lot_cost.toLocaleString('en-IN')}{' '}
                    <span className="text-rose-400">(−₹{p.max_risk_per_lot.toLocaleString('en-IN')})</span>
                  </td>
                  <td className="py-2.5 px-3 font-sans text-slate-300">{p.spot_trigger}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400">
        <Flame className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
        <span>Live Cues: {ob.cues.join(' · ')}</span>
      </div>
    </section>
  );
}

export function OptionChainPanel({ initialSymbol = 'SENSEX' }: OptionChainPanelProps) {
  const [symbol, setSymbol] = useState<string>(initialSymbol);
  const [expiry, setExpiry] = useState<string>('');
  const [strikesWindow, setStrikesWindow] = useState<number>(14);
  const [customSymbol, setCustomSymbol] = useState<string>('');
  const [data, setData] = useState<OptionChainResponse | null>(null);
  const [loadedKey, setLoadedKey] = useState<string>('');
  const [manualRefreshing, setManualRefreshing] = useState<boolean>(false);
  const [autoRefresh, setAutoRefresh] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const inFlightRef = useRef<boolean>(false);

  const requestKey = `${symbol}:${expiry}:${strikesWindow}`;
  const isLoading = loadedKey !== requestKey;

  const fetchOptionChain = useCallback(
    async (sym: string, exp: string, win: number, force = false) => {
      if (!force && inFlightRef.current) return;
      inFlightRef.current = true;
      if (force) setManualRefreshing(true);
      try {
        const params = new URLSearchParams({
          symbol: sym,
          strikes_window: String(win),
          ...(exp ? { expiry: exp } : {}),
          ...(force ? { refresh: 'true' } : {}),
        });
        const res = await fetch(`/api/option-chain?${params.toString()}`);
        if (!res.ok) {
          const errJson = await res.json().catch(() => ({}));
          throw new Error(errJson.detail || `HTTP ${res.status}`);
        }
        const json: OptionChainResponse = await res.json();
        setData(json);
        setLoadedKey(`${sym}:${exp}:${win}`);
        setError(null);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Unable to load option chain');
        setLoadedKey(`${sym}:${exp}:${win}`);
      } finally {
        inFlightRef.current = false;
        setManualRefreshing(false);
      }
    },
    [],
  );

  useEffect(() => {
    let cancelled = false;
    const params = new URLSearchParams({
      symbol,
      strikes_window: String(strikesWindow),
      ...(expiry ? { expiry } : {}),
    });
    fetch(`/api/option-chain?${params.toString()}`)
      .then(async (res) => {
        if (!res.ok) {
          const errJson = await res.json().catch(() => ({}));
          throw new Error(errJson.detail || `HTTP ${res.status}`);
        }
        return res.json() as Promise<OptionChainResponse>;
      })
      .then((json) => {
        if (cancelled) return;
        setData(json);
        setLoadedKey(requestKey);
        setError(null);
      })
      .catch((err) => {
        if (cancelled) return;
        setError(err instanceof Error ? err.message : 'Unable to load option chain');
        setLoadedKey(requestKey);
      });

    return () => {
      cancelled = true;
    };
  }, [expiry, requestKey, strikesWindow, symbol]);

  // Live 1-second polling during market session (non-overlapping).
  useEffect(() => {
    if (!autoRefresh) return;
    const id = window.setInterval(() => {
      void fetchOptionChain(symbol, expiry, strikesWindow, false);
    }, 1000);
    return () => window.clearInterval(id);
  }, [autoRefresh, expiry, fetchOptionChain, strikesWindow, symbol]);

  function handleSelectUnderlying(nextSym: string) {
    setSymbol(nextSym);
    setExpiry('');
  }

  const maxOi = useMemo(() => {
    if (!data) return 1;
    let peak = 1;
    for (const r of data.rows) {
      if ((r.ce?.oi ?? 0) > peak) peak = r.ce!.oi;
      if ((r.pe?.oi ?? 0) > peak) peak = r.pe!.oi;
    }
    return peak;
  }, [data]);

  const oiWallRows = useMemo(() => {
    if (!data) return [];
    const atm = data.signals.atm_strike;
    const idx = data.rows.findIndex((r) => r.strike === atm);
    if (idx === -1) return data.rows.slice(0, 15);
    return data.rows.slice(Math.max(0, idx - 6), Math.min(data.rows.length, idx + 7));
  }, [data]);

  return (
    <div className="space-y-6">
      {/* Underlying & Expiry Control Bar */}
      <section className="rounded-2xl bg-[#0D1422] border border-slate-800/90 p-4 sm:p-5 shadow-xl space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2 text-cyan-400 text-xs font-semibold uppercase tracking-wider">
              <Compass className="w-4 h-4" />
              Live Option Chain &amp; OI Price Action Predictor
            </div>
            <h2 className="text-lg sm:text-xl font-bold text-white mt-0.5">
              BSE SENSEX &amp; NSE Live Option Chain (Buy · Sell · Stop Loss Levels)
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const clean = customSymbol.trim().toUpperCase();
                if (clean) {
                  handleSelectUnderlying(clean);
                  setCustomSymbol('');
                }
              }}
              className="flex items-center rounded-xl bg-slate-900 border border-slate-700/80 px-2.5 py-1.5"
            >
              <input
                type="text"
                value={customSymbol}
                onChange={(e) => setCustomSymbol(e.target.value)}
                placeholder="F&O ticker (e.g. INFY)"
                className="bg-transparent text-xs text-white placeholder:text-slate-500 focus:outline-none w-32"
              />
              <button
                type="submit"
                className="ml-1 px-2 py-0.5 rounded bg-cyan-500/20 text-cyan-300 text-[11px] font-semibold cursor-pointer"
              >
                Load
              </button>
            </form>

            {data && data.expiries.length > 0 && (
              <select
                value={expiry || data.active_expiry}
                onChange={(e) => setExpiry(e.target.value)}
                className="rounded-xl bg-slate-900 border border-slate-700/80 px-3 py-1.5 text-xs font-mono-num text-white focus:outline-none focus:border-cyan-500 cursor-pointer"
              >
                {data.expiries.map((exp) => (
                  <option key={exp} value={exp}>
                    Expiry: {exp}
                  </option>
                ))}
              </select>
            )}

            <select
              value={strikesWindow}
              onChange={(e) => setStrikesWindow(Number(e.target.value))}
              className="rounded-xl bg-slate-900 border border-slate-700/80 px-3 py-1.5 text-xs text-slate-200 focus:outline-none cursor-pointer"
            >
              <option value={10}>ATM ±10 Strikes</option>
              <option value={14}>ATM ±14 Strikes</option>
              <option value={22}>ATM ±22 Strikes</option>
            </select>

            <button
              type="button"
              onClick={() => setAutoRefresh((v) => !v)}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs font-medium transition cursor-pointer ${
                autoRefresh
                  ? 'bg-emerald-500/15 border-emerald-500/35 text-emerald-300'
                  : 'bg-slate-900 border-slate-700/80 text-slate-400'
              }`}
            >
              {autoRefresh ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
              <span>{autoRefresh ? 'Live 1s' : 'Paused'}</span>
            </button>

            <button
              type="button"
              onClick={() => void fetchOptionChain(symbol, expiry, strikesWindow, true)}
              disabled={manualRefreshing || isLoading}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 text-xs font-semibold transition cursor-pointer disabled:opacity-60"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${manualRefreshing || isLoading ? 'animate-spin' : ''}`} />
              Refresh
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {PRESET_UNDERLYINGS.map((u) => {
            const active = symbol === u.symbol;
            return (
              <button
                key={u.symbol}
                type="button"
                onClick={() => handleSelectUnderlying(u.symbol)}
                className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-xl border text-xs font-semibold transition cursor-pointer ${
                  active
                    ? 'bg-cyan-500/20 border-cyan-400/60 text-white shadow'
                    : 'bg-slate-900/80 border-slate-800 text-slate-300 hover:border-slate-700'
                }`}
              >
                <span>{u.label}</span>
                <span
                  className={`px-1.5 py-0.2 rounded text-[9px] font-bold ${
                    u.badge === 'BSE LIVE'
                      ? 'bg-amber-500/20 text-amber-300'
                      : 'bg-emerald-500/15 text-emerald-300'
                  }`}
                >
                  {u.badge}
                </span>
              </button>
            );
          })}
        </div>
      </section>

      {error && (
        <div className="rounded-xl bg-rose-500/10 border border-rose-500/30 px-4 py-3 text-sm text-rose-200 flex items-center justify-between">
          <span>Option chain error: {error}</span>
          <button
            type="button"
            onClick={() => handleSelectUnderlying('SENSEX')}
            className="px-3 py-1 rounded-lg bg-rose-500/20 text-xs font-semibold cursor-pointer"
          >
            Back to SENSEX
          </button>
        </div>
      )}

      {data && (
        <>
          {/* Live Telemetry Summary Strip */}
          <section className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
            <div className="rounded-2xl bg-[#0D1422] border border-slate-800 p-4">
              <div className="text-[11px] text-slate-400">
                {data.exchange} Spot ({data.symbol})
              </div>
              <div className="text-xl font-bold font-mono-num text-white mt-0.5">
                {formatInr(data.spot)}
              </div>
              <div
                className={`text-xs font-mono-num font-semibold mt-0.5 ${
                  data.day_change_pct >= 0 ? 'text-emerald-400' : 'text-rose-400'
                }`}
              >
                {formatSignedInr(data.day_change)} ({formatSignedPct(data.day_change_pct)})
              </div>
            </div>

            <div className="rounded-2xl bg-[#0D1422] border border-slate-800 p-4">
              <div className="text-[11px] text-slate-400">Put-Call Ratio (PCR)</div>
              <div
                className={`text-xl font-bold font-mono-num mt-0.5 ${
                  data.signals.pcr_oi >= 1.1
                    ? 'text-emerald-400'
                    : data.signals.pcr_oi <= 0.8
                      ? 'text-rose-400'
                      : 'text-amber-300'
                }`}
              >
                {data.signals.pcr_oi.toFixed(2)}
              </div>
              <div className="text-[11px] font-mono-num text-slate-400 mt-0.5">
                Chg-OI PCR: {data.signals.pcr_chg_oi.toFixed(2)}
              </div>
            </div>

            <div className="rounded-2xl bg-[#0D1422] border border-slate-800 p-4">
              <div className="text-[11px] text-slate-400">Max Pain Strike</div>
              <div className="text-xl font-bold font-mono-num text-cyan-300 mt-0.5">
                {formatStrike(data.signals.max_pain)}
              </div>
              <div className="text-[11px] text-slate-400 mt-0.5">
                ATM: <b className="text-slate-200 font-mono-num">{formatStrike(data.signals.atm_strike)}</b>
              </div>
            </div>

            <div className="rounded-2xl bg-[#0D1422] border border-slate-800 p-4">
              <div className="text-[11px] text-slate-400">ATM Straddle Move</div>
              <div className="text-xl font-bold font-mono-num text-amber-300 mt-0.5">
                ±{formatInr(data.signals.straddle_premium)}
              </div>
              <div className="text-[11px] font-mono-num text-slate-400 mt-0.5">
                Expected ±{data.signals.expected_move_pct.toFixed(2)}%
              </div>
            </div>

            <div className="rounded-2xl bg-[#0D1422] border border-slate-800 p-4">
              <div className="text-[11px] text-slate-400">Put Support Wall (S1)</div>
              <div className="text-xl font-bold font-mono-num text-emerald-400 mt-0.5">
                {formatStrike(data.signals.support_1)}
              </div>
              <div className="text-[11px] font-mono-num text-slate-400 mt-0.5">
                S2: {formatStrike(data.signals.support_2)}
              </div>
            </div>

            <div className="rounded-2xl bg-[#0D1422] border border-slate-800 p-4">
              <div className="text-[11px] text-slate-400">Call Resistance Wall (R1)</div>
              <div className="text-xl font-bold font-mono-num text-rose-400 mt-0.5">
                {formatStrike(data.signals.resistance_1)}
              </div>
              <div className="text-[11px] font-mono-num text-slate-400 mt-0.5">
                R2: {formatStrike(data.signals.resistance_2)} · VIX {data.india_vix ?? '—'}
              </div>
            </div>
          </section>

          {/* Live Market Option Buying Predictor */}
          {data.signals.option_buying && <OptionBuyingSection ob={data.signals.option_buying} />}

          {/* Price Action Predictor: Buy / Sell / Stop Loss Trade Plans */}
          <section className="rounded-2xl bg-[#0D1422] border border-slate-800/90 p-5 shadow-xl space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-cyan-400">
                  <Activity className="w-4 h-4" />
                  Option Chain Price Action Signal ({data.active_expiry_label})
                </div>
                <div className="flex flex-wrap items-center gap-2.5 mt-1">
                  <h3 className="text-lg font-bold text-white">{data.signals.bias}</h3>
                  <span className="px-2.5 py-0.5 rounded-full text-xs font-mono-num font-bold bg-cyan-500/15 text-cyan-300 border border-cyan-500/30">
                    OI Conviction: {data.signals.confidence_pct}%
                  </span>
                </div>
              </div>

              <div className="text-right text-[11px] text-slate-400">
                <div>Source: <b className="text-slate-200">{data.source}</b></div>
                <div className="font-mono-num">Lot Size: {data.lot_size} · Updated {data.generated_at_ist}</div>
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <TradeSetupCard setup={data.signals.buy_setup} />
              <TradeSetupCard setup={data.signals.sell_setup} />
            </div>

            <div className="rounded-xl bg-slate-950/70 border border-slate-800/80 p-3.5 space-y-1.5">
              <div className="text-xs font-semibold text-slate-200">Why These Levels Were Derived:</div>
              <ul className="space-y-1 text-xs text-slate-400 list-disc pl-5">
                {data.signals.reasons.map((reason) => (
                  <li key={reason}>{reason}</li>
                ))}
              </ul>
              <p className="pt-1.5 flex items-center gap-1.5 text-[11px] text-amber-300/90">
                <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                Algorithmic OI &amp; price-action levels for analytical reference only — always validate with live chart price action and your own risk management.
              </p>
            </div>
          </section>

          {/* Visual Call vs Put OI Wall Distribution */}
          <section className="rounded-2xl bg-[#0D1422] border border-slate-800/90 p-5 shadow-xl">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
              <div className="flex items-center gap-2">
                <BarChart2 className="w-4 h-4 text-cyan-400" />
                <h3 className="text-base font-bold text-white">
                  Call Resistance OI vs Put Support OI Around ATM ({formatStrike(data.signals.atm_strike)})
                </h3>
              </div>
              <div className="flex items-center gap-4 text-xs">
                <span className="inline-flex items-center gap-1.5 text-rose-300">
                  <span className="w-2.5 h-2.5 rounded-sm bg-rose-500" />
                  Call OI (Resistance)
                </span>
                <span className="inline-flex items-center gap-1.5 text-emerald-300">
                  <span className="w-2.5 h-2.5 rounded-sm bg-emerald-500" />
                  Put OI (Support)
                </span>
              </div>
            </div>

            <div className="space-y-2">
              {oiWallRows.map((row) => {
                const ceOi = row.ce?.oi ?? 0;
                const peOi = row.pe?.oi ?? 0;
                const cePct = Math.round((ceOi / maxOi) * 100);
                const pePct = Math.round((peOi / maxOi) * 100);
                const isAtm = row.strike === data.signals.atm_strike;

                return (
                  <div
                    key={row.strike}
                    className={`grid grid-cols-[1fr_92px_1fr] items-center gap-2 text-xs font-mono-num rounded-lg px-2 py-1 ${
                      isAtm ? 'bg-cyan-500/10 ring-1 ring-cyan-500/40' : ''
                    }`}
                  >
                    <div className="flex items-center justify-end gap-2">
                      <span className="text-[11px] text-slate-400">{formatIndianVolume(ceOi)}</span>
                      <div className="w-full max-w-[260px] h-2.5 rounded-full bg-slate-900 flex justify-end overflow-hidden">
                        <div className="h-full bg-rose-500/80 rounded-full" style={{ width: `${cePct}%` }} />
                      </div>
                    </div>

                    <div className="text-center font-bold text-white">
                      {formatStrike(row.strike)}
                    </div>

                    <div className="flex items-center gap-2">
                      <div className="w-full max-w-[260px] h-2.5 rounded-full bg-slate-900 overflow-hidden">
                        <div className="h-full bg-emerald-500/80 rounded-full" style={{ width: `${pePct}%` }} />
                      </div>
                      <span className="text-[11px] text-slate-400">{formatIndianVolume(peOi)}</span>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>

          {/* Full Live Option Chain Table: CALLS | STRIKE | PUTS */}
          <section className="rounded-2xl bg-[#0D1422] border border-slate-800/90 shadow-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-800 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-base font-bold text-white">
                  Live Option Chain · {data.name} ({data.active_expiry_label})
                </h3>
                <p className="text-xs text-slate-400">
                  Shaded rows indicate In-The-Money (ITM) options · Total CE OI {formatIndianVolume(data.signals.total_ce_oi)} vs PE OI {formatIndianVolume(data.signals.total_pe_oi)}
                </p>
              </div>
              <span className="text-xs font-mono-num text-cyan-300">
                Showing {data.rows.length} of {data.total_strikes} strikes
              </span>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-xs border-collapse font-mono-num">
                <thead>
                  <tr className="border-b border-slate-800 bg-slate-950/70 text-[10px] uppercase tracking-wider text-slate-400">
                    <th colSpan={4} className="py-2 text-center text-rose-300 border-r border-slate-800">
                      CALLS (CE)
                    </th>
                    <th className="py-2 text-center text-cyan-300 bg-slate-900/80">STRIKE</th>
                    <th colSpan={4} className="py-2 text-center text-emerald-300 border-l border-slate-800">
                      PUTS (PE)
                    </th>
                  </tr>
                  <tr className="border-b border-slate-800 text-[10px] uppercase text-slate-400 bg-slate-950/40">
                    <th className="py-2.5 px-2.5 text-right">OI (Chg)</th>
                    <th className="py-2.5 px-2 text-right">Vol</th>
                    <th className="py-2.5 px-2 text-right">IV%</th>
                    <th className="py-2.5 px-2.5 text-right border-r border-slate-800">LTP (Chg%)</th>
                    <th className="py-2.5 px-3 text-center bg-slate-900/70">Strike</th>
                    <th className="py-2.5 px-2.5 text-left border-l border-slate-800">LTP (Chg%)</th>
                    <th className="py-2.5 px-2 text-right">IV%</th>
                    <th className="py-2.5 px-2 text-right">Vol</th>
                    <th className="py-2.5 px-2.5 text-right">OI (Chg)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/50">
                  {data.rows.map((row) => {
                    const ce = row.ce;
                    const pe = row.pe;
                    const isAtm = row.strike === data.signals.atm_strike;
                    const ceItm = row.strike < data.spot;
                    const peItm = row.strike > data.spot;
                    const isR1 = row.strike === data.signals.resistance_1;
                    const isS1 = row.strike === data.signals.support_1;
                    const isMp = row.strike === data.signals.max_pain;

                    return (
                      <tr
                        key={row.strike}
                        className={`hover:bg-slate-800/40 transition ${
                          isAtm ? 'ring-1 ring-inset ring-cyan-500/60 bg-cyan-500/10' : ''
                        }`}
                      >
                        {/* CALL SIDE */}
                        <td className={`py-2 px-2.5 text-right ${ceItm ? 'bg-emerald-950/15' : ''}`}>
                          <div className="text-slate-100">{ce ? formatIndianVolume(ce.oi) : '—'}</div>
                          <div
                            className={`text-[10px] ${
                              (ce?.chg_oi ?? 0) >= 0 ? 'text-rose-400' : 'text-emerald-400'
                            }`}
                          >
                            {ce ? `${ce.chg_oi >= 0 ? '+' : ''}${formatIndianVolume(ce.chg_oi)}` : ''}
                          </div>
                        </td>
                        <td className={`py-2 px-2 text-right text-slate-400 ${ceItm ? 'bg-emerald-950/15' : ''}`}>
                          {ce ? formatIndianVolume(ce.volume) : '—'}
                        </td>
                        <td className={`py-2 px-2 text-right text-slate-400 ${ceItm ? 'bg-emerald-950/15' : ''}`}>
                          {ce?.iv ? `${ce.iv.toFixed(1)}` : '—'}
                        </td>
                        <td
                          className={`py-2 px-2.5 text-right border-r border-slate-800 ${
                            ceItm ? 'bg-emerald-950/15' : ''
                          }`}
                        >
                          <div className="font-semibold text-white">{ce ? formatInr(ce.ltp) : '—'}</div>
                          {ce && (
                            <div
                              className={`text-[10px] ${
                                ce.change_pct >= 0 ? 'text-emerald-400' : 'text-rose-400'
                              }`}
                            >
                              {formatSignedPct(ce.change_pct)}
                            </div>
                          )}
                        </td>

                        {/* CENTER STRIKE */}
                        <td className="py-2 px-3 text-center bg-slate-900/75 font-bold text-white">
                          <div>{formatStrike(row.strike)}</div>
                          <div className="flex items-center justify-center gap-1 mt-0.5 flex-wrap">
                            {isAtm && (
                              <span className="px-1 rounded text-[9px] bg-cyan-500 text-slate-950 font-extrabold">
                                ATM
                              </span>
                            )}
                            {isR1 && (
                              <span className="px-1 rounded text-[9px] bg-rose-500/25 text-rose-300 border border-rose-500/40">
                                R1
                              </span>
                            )}
                            {isS1 && (
                              <span className="px-1 rounded text-[9px] bg-emerald-500/25 text-emerald-300 border border-emerald-500/40">
                                S1
                              </span>
                            )}
                            {isMp && (
                              <span className="px-1 rounded text-[9px] bg-amber-500/25 text-amber-300 border border-amber-500/40">
                                MP
                              </span>
                            )}
                          </div>
                        </td>

                        {/* PUT SIDE */}
                        <td
                          className={`py-2 px-2.5 text-left border-l border-slate-800 ${
                            peItm ? 'bg-emerald-950/15' : ''
                          }`}
                        >
                          <div className="font-semibold text-white">{pe ? formatInr(pe.ltp) : '—'}</div>
                          {pe && (
                            <div
                              className={`text-[10px] ${
                                pe.change_pct >= 0 ? 'text-emerald-400' : 'text-rose-400'
                              }`}
                            >
                              {formatSignedPct(pe.change_pct)}
                            </div>
                          )}
                        </td>
                        <td className={`py-2 px-2 text-right text-slate-400 ${peItm ? 'bg-emerald-950/15' : ''}`}>
                          {pe?.iv ? `${pe.iv.toFixed(1)}` : '—'}
                        </td>
                        <td className={`py-2 px-2 text-right text-slate-400 ${peItm ? 'bg-emerald-950/15' : ''}`}>
                          {pe ? formatIndianVolume(pe.volume) : '—'}
                        </td>
                        <td className={`py-2 px-2.5 text-right ${peItm ? 'bg-emerald-950/15' : ''}`}>
                          <div className="text-slate-100">{pe ? formatIndianVolume(pe.oi) : '—'}</div>
                          <div
                            className={`text-[10px] ${
                              (pe?.chg_oi ?? 0) >= 0 ? 'text-emerald-400' : 'text-rose-400'
                            }`}
                          >
                            {pe ? `${pe.chg_oi >= 0 ? '+' : ''}${formatIndianVolume(pe.chg_oi)}` : ''}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>
        </>
      )}
    </div>
  );
}
