import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  AlertTriangle,
  Briefcase,
  CheckCircle2,
  ExternalLink,
  Newspaper,
  Plus,
  ShieldAlert,
  Sparkles,
  Trash2,
} from "lucide-react";
import { analyzePortfolio } from "../api";
import { PortfolioCharts } from "../components/PortfolioCharts";
import type { PortfolioAnalysisResponse, PortfolioHoldingInput } from "../types";
import { fmtFixed, fmtInr, fmtSignedPct } from "../utils/format";

const QUICK_PICKS = ["TATASTEEL", "HDFCBANK", "SBIN", "TMPV", "TMCV", "RPOWER", "RELIANCE", "TCS"];

const DEFAULT_DRAFTS: PortfolioHoldingInput[] = [
  {
    symbol: "TATASTEEL",
    buy_price: 168.5,
    invested_amount: 50000,
    held_duration: "1_6m",
    target_horizon: "medium",
  },
  {
    symbol: "HDFCBANK",
    buy_price: 850,
    invested_amount: 60000,
    held_duration: "6_12m",
    target_horizon: "long",
  },
  {
    symbol: "RPOWER",
    buy_price: 42,
    invested_amount: 25000,
    held_duration: "lt_1m",
    target_horizon: "short",
  },
];

export function PortfolioPage() {
  const navigate = useNavigate();

  const [holdings, setHoldings] = useState<PortfolioHoldingInput[]>(() => {
    try {
      const saved = localStorage.getItem("tp_portfolio_holdings");
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
    } catch {
      // ignore storage errors
    }
    return DEFAULT_DRAFTS;
  });

  const [riskAppetite, setRiskAppetite] = useState<"conservative" | "balanced" | "aggressive">("balanced");
  const [primaryGoal, setPrimaryGoal] = useState<"hold_or_exit" | "protect_downside" | "average_recovery">(
    "hold_or_exit"
  );
  const [report, setReport] = useState<PortfolioAnalysisResponse | null>(null);
  const [analyzing, setAnalyzing] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    try {
      localStorage.setItem("tp_portfolio_holdings", JSON.stringify(holdings));
    } catch {
      // ignore
    }
  }, [holdings]);

  function updateRow(idx: number, patch: Partial<PortfolioHoldingInput>) {
    setHoldings((prev) => prev.map((row, i) => (i === idx ? { ...row, ...patch } : row)));
  }

  function addEmptyRow(sym = "SBIN") {
    setHoldings((prev) => [
      ...prev,
      {
        symbol: sym,
        buy_price: 100,
        invested_amount: 25000,
        held_duration: "1_6m",
        target_horizon: "medium",
      },
    ]);
  }

  function removeRow(idx: number) {
    setHoldings((prev) => (prev.length <= 1 ? prev : prev.filter((_, i) => i !== idx)));
  }

  function loadSamplePortfolio() {
    setHoldings(DEFAULT_DRAFTS);
    setRiskAppetite("balanced");
    setPrimaryGoal("hold_or_exit");
  }

  async function handleGenerateReport(e?: React.FormEvent) {
    if (e) e.preventDefault();
    setError("");
    setAnalyzing(true);
    try {
      const cleaned = holdings.map((h) => ({
        ...h,
        symbol: h.symbol.trim().toUpperCase(),
        buy_price: Number(h.buy_price),
        invested_amount: Number(h.invested_amount),
      }));
      const res = await analyzePortfolio({
        holdings: cleaned,
        risk_appetite: riskAppetite,
        primary_goal: primaryGoal,
      });
      setReport(res);
    } catch (err: any) {
      setError(err?.message || "Could not analyze portfolio. Check stock ticker and numeric amounts.");
    } finally {
      setAnalyzing(false);
    }
  }

  // Auto-generate initial sample report cleanly on first visit so charts render immediately.
  useEffect(() => {
    handleGenerateReport();
  }, []);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-extrabold tracking-tight">
            Portfolio Risk Check &amp; News Advisory Report
          </h1>
          <p className="text-sm text-[var(--text-secondary)]">
            Enter your invested stocks, buy price, amount &amp; holding time — get a live visual risk report backed by news sentiment, Order Blocks, Support/Resistance &amp; best option suggestions.
          </p>
        </div>

        <button
          type="button"
          onClick={loadSamplePortfolio}
          className="cursor-pointer rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3.5 py-2 text-xs font-semibold text-[var(--text-secondary)] hover:border-[var(--accent)] hover:text-[var(--text-primary)]"
        >
          Reset to Sample Portfolio
        </button>
      </div>

      {/* Step-by-step Questionnaire Card */}
      <form onSubmit={handleGenerateReport} className="tp-card p-5 sm:p-6">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border-hairline)] pb-3">
          <div className="flex items-center gap-2">
            <Briefcase className="h-4 w-4 text-[var(--accent)]" />
            <h2 className="font-display text-base font-bold">
              Step 1 · Tell Us About Your Invested Stocks
            </h2>
          </div>
          <button
            type="button"
            onClick={() => addEmptyRow("")}
            className="flex cursor-pointer items-center gap-1 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-subtle)] px-3 py-1.5 text-xs font-semibold hover:border-[var(--accent)]"
          >
            <Plus className="h-3.5 w-3.5" />
            Add Another Stock
          </button>
        </div>

        <div className="space-y-3">
          {holdings.map((row, idx) => {
            const estShares =
              row.buy_price > 0 && row.invested_amount > 0 ? row.invested_amount / row.buy_price : 0;

            return (
              <div
                key={idx}
                className="tp-subtle grid grid-cols-1 gap-3 rounded-xl p-3.5 md:grid-cols-12 md:items-end"
              >
                {/* Q1: Stock Name */}
                <div className="md:col-span-3">
                  <label className="mb-1 block text-[11px] font-semibold text-[var(--text-secondary)]">
                    Stock Name / NSE Symbol
                  </label>
                  <input
                    type="text"
                    required
                    list="tp-stock-suggestions"
                    value={row.symbol}
                    onChange={(e) => updateRow(idx, { symbol: e.target.value.toUpperCase() })}
                    placeholder="e.g. TATASTEEL"
                    className="w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3 py-2 text-xs font-bold uppercase outline-none focus:border-[var(--accent)]"
                  />
                </div>

                {/* Q2: Invested Price */}
                <div className="md:col-span-2">
                  <label className="mb-1 block text-[11px] font-semibold text-[var(--text-secondary)]">
                    Invested Price (₹)
                  </label>
                  <input
                    type="number"
                    step="0.05"
                    min="0.1"
                    required
                    value={row.buy_price || ""}
                    onChange={(e) => updateRow(idx, { buy_price: parseFloat(e.target.value) || 0 })}
                    className="mono w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3 py-2 text-xs font-semibold outline-none focus:border-[var(--accent)]"
                  />
                </div>

                {/* Q3: Invested Amount */}
                <div className="md:col-span-2">
                  <label className="mb-1 flex justify-between text-[11px] font-semibold text-[var(--text-secondary)]">
                    <span>Amount (₹)</span>
                    <span className="mono text-[10px] text-[var(--text-muted)]">
                      ~{estShares.toFixed(1)} qty
                    </span>
                  </label>
                  <input
                    type="number"
                    step="100"
                    min="1"
                    required
                    value={row.invested_amount || ""}
                    onChange={(e) => updateRow(idx, { invested_amount: parseFloat(e.target.value) || 0 })}
                    className="mono w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3 py-2 text-xs font-semibold outline-none focus:border-[var(--accent)]"
                  />
                </div>

                {/* Q4: How long held */}
                <div className="md:col-span-2">
                  <label className="mb-1 block text-[11px] font-semibold text-[var(--text-secondary)]">
                    How Long Held?
                  </label>
                  <select
                    value={row.held_duration}
                    onChange={(e) => updateRow(idx, { held_duration: e.target.value as any })}
                    className="w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2.5 py-2 text-xs outline-none"
                  >
                    <option value="lt_1m">Under 1 Month</option>
                    <option value="1_6m">1 – 6 Months</option>
                    <option value="6_12m">6 – 12 Months</option>
                    <option value="gt_1y">1+ Year</option>
                  </select>
                </div>

                {/* Q5: Target Horizon */}
                <div className="md:col-span-2">
                  <label className="mb-1 block text-[11px] font-semibold text-[var(--text-secondary)]">
                    Hold Plan (Timeframe)
                  </label>
                  <select
                    value={row.target_horizon}
                    onChange={(e) => updateRow(idx, { target_horizon: e.target.value as any })}
                    className="w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2.5 py-2 text-xs outline-none"
                  >
                    <option value="short">Short-Term (&lt; 3M)</option>
                    <option value="medium">Swing (3 – 12M)</option>
                    <option value="long">Long-Term (1Y+)</option>
                  </select>
                </div>

                {/* Remove button */}
                <div className="flex justify-end md:col-span-1">
                  <button
                    type="button"
                    onClick={() => removeRow(idx)}
                    disabled={holdings.length <= 1}
                    title="Remove holding"
                    className="cursor-pointer rounded-lg border border-[var(--border-hairline)] p-2 text-[var(--text-muted)] hover:border-[var(--bear)] hover:text-[var(--bear)] disabled:opacity-40"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>

        <datalist id="tp-stock-suggestions">
          {QUICK_PICKS.map((s) => (
            <option key={s} value={s} />
          ))}
        </datalist>

        {/* Investor Risk Questions + Generate CTA */}
        <div className="mt-5 grid grid-cols-1 gap-4 border-t border-[var(--border-hairline)] pt-4 md:grid-cols-3 md:items-end">
          <div>
            <label className="mb-1.5 block text-xs font-bold text-[var(--text-secondary)]">
              Step 2 · What is your risk comfort?
            </label>
            <div className="grid grid-cols-3 gap-1.5">
              {(
                [
                  ["conservative", "Low Risk"],
                  ["balanced", "Balanced"],
                  ["aggressive", "Aggressive"],
                ] as const
              ).map(([val, lbl]) => (
                <button
                  key={val}
                  type="button"
                  onClick={() => setRiskAppetite(val)}
                  className={`cursor-pointer rounded-lg border py-2 text-xs font-semibold ${
                    riskAppetite === val
                      ? "tp-pill-accent"
                      : "border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--text-secondary)]"
                  }`}
                >
                  {lbl}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-bold text-[var(--text-secondary)]">
              Step 3 · Main goal for this report?
            </label>
            <select
              value={primaryGoal}
              onChange={(e) => setPrimaryGoal(e.target.value as any)}
              className="w-full rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3 py-2 text-xs font-semibold outline-none"
            >
              <option value="hold_or_exit">Know whether to Keep, Trim, or Exit</option>
              <option value="protect_downside">Protect capital against sudden fall / hedge</option>
              <option value="average_recovery">Smartly recover / average losing trades</option>
            </select>
          </div>

          <button
            type="submit"
            disabled={analyzing}
            className="flex cursor-pointer items-center justify-center gap-2 rounded-xl px-5 py-2.5 text-sm font-bold text-white shadow-sm transition hover:opacity-90 disabled:opacity-60"
            style={{ backgroundColor: "var(--accent)" }}
          >
            <Sparkles className="h-4 w-4" />
            {analyzing ? "Analyzing Live News & Levels..." : "Generate Portfolio Risk Report"}
          </button>
        </div>

        {error && (
          <div className="tp-pill-bear mt-4 rounded-xl px-4 py-2.5 text-xs font-semibold">{error}</div>
        )}
      </form>

      {/* Visual Report Output */}
      {report && (
        <div className="space-y-6">
          {/* Executive Summary KPI Cards */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div className="tp-card p-4">
              <div className="text-xs font-semibold text-[var(--text-muted)]">Total Invested</div>
              <div className="mono mt-1 text-2xl font-extrabold">
                ₹{fmtInr(report.portfolio_summary.total_invested, 0)}
              </div>
              <div className="mt-1 text-xs text-[var(--text-secondary)]">
                Across {report.portfolio_summary.holdings_count} stock(s)
              </div>
            </div>

            <div className="tp-card p-4">
              <div className="text-xs font-semibold text-[var(--text-muted)]">Live Value &amp; Net P&amp;L</div>
              <div className="mono mt-1 text-2xl font-extrabold">
                ₹{fmtInr(report.portfolio_summary.total_current_value, 0)}
              </div>
              <div
                className="mono mt-1 text-xs font-bold"
                style={{
                  color: report.portfolio_summary.net_pnl >= 0 ? "var(--bull)" : "var(--bear)",
                }}
              >
                {report.portfolio_summary.net_pnl >= 0 ? "+" : ""}₹{fmtInr(report.portfolio_summary.net_pnl, 0)}{" "}
                ({fmtSignedPct(report.portfolio_summary.net_pnl_pct)})
              </div>
            </div>

            <div className="tp-card p-4">
              <div className="flex items-center justify-between text-xs font-semibold text-[var(--text-muted)]">
                <span>Portfolio Keep-Risk</span>
                <ShieldAlert className="h-4 w-4 text-[var(--accent)]" />
              </div>
              <div className="mt-1 flex items-baseline gap-2">
                <span className="mono text-2xl font-extrabold">
                  {report.portfolio_summary.overall_risk_score}/100
                </span>
                <span
                  className={`rounded-md px-2 py-0.5 text-[11px] font-bold ${
                    report.portfolio_summary.overall_risk_score >= 65
                      ? "tp-pill-bear"
                      : report.portfolio_summary.overall_risk_score >= 45
                        ? "tp-pill-accent"
                        : "tp-pill-bull"
                  }`}
                >
                  {report.portfolio_summary.overall_risk_level}
                </span>
              </div>
              <div className="mt-1 text-xs text-[var(--text-secondary)]">
                News + Volatility + OB/SR + Weight
              </div>
            </div>

            <div className="tp-card p-4">
              <div className="text-xs font-semibold text-[var(--text-muted)]">Diversification &amp; News Mood</div>
              <div className="mono mt-1 text-2xl font-extrabold">
                {report.portfolio_summary.diversification_score}/100
              </div>
              <div className="mt-1 flex gap-1.5 text-[11px]">
                <span className="text-[var(--bull)]">
                  {report.portfolio_summary.news_digest.bullish_count} Bull News
                </span>
                <span>·</span>
                <span className="text-[var(--bear)]">
                  {report.portfolio_summary.news_digest.bearish_count} Bear News
                </span>
              </div>
            </div>
          </div>

          {/* 3 Interactive Charts */}
          <PortfolioCharts report={report} />

          {/* Overall Verdict + Best Portfolio Actions + Live Hedge Option */}
          <div className="tp-card p-5">
            <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[var(--border-hairline)] pb-3">
              <div>
                <div className="text-xs font-bold uppercase tracking-wider text-[var(--text-muted)]">
                  Portfolio Assessment &amp; Best Action Plan
                </div>
                <h2 className="mt-1 font-display text-lg font-extrabold">
                  {report.portfolio_summary.risk_verdict_headline}
                </h2>
              </div>
              <span className="mono text-xs text-[var(--text-muted)]">
                Generated {report.generated_at_ist}
              </span>
            </div>

            <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-3">
              <div className="space-y-2 lg:col-span-2">
                <div className="text-xs font-bold uppercase tracking-wider text-[var(--text-secondary)]">
                  Recommended Portfolio Actions
                </div>
                {report.portfolio_summary.best_actions.map((act, i) => (
                  <div key={i} className="tp-subtle flex items-start gap-2.5 rounded-xl p-3 text-xs">
                    <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[var(--accent)]" />
                    <span className="leading-relaxed text-[var(--text-primary)]">{act}</span>
                  </div>
                ))}
              </div>

              {report.portfolio_summary.portfolio_hedge_option && (
                <div className="tp-pill-accent rounded-xl p-4 text-xs">
                  <div className="font-bold uppercase tracking-wider">Best Portfolio Hedge Option</div>
                  <div className="mt-1 font-display text-base font-extrabold">
                    {report.portfolio_summary.portfolio_hedge_option.index} ·{" "}
                    {report.portfolio_summary.portfolio_hedge_option.contract}
                  </div>
                  <div className="mono mt-2 grid grid-cols-3 gap-2">
                    <div>
                      <div className="text-[10px] opacity-80">CMP</div>
                      <div className="font-bold">₹{report.portfolio_summary.portfolio_hedge_option.ltp}</div>
                    </div>
                    <div>
                      <div className="text-[10px] opacity-80">Buy Zone</div>
                      <div className="font-bold">
                        ₹{report.portfolio_summary.portfolio_hedge_option.ideal_buy_price}
                      </div>
                    </div>
                    <div>
                      <div className="text-[10px] opacity-80">1 Lot Cost</div>
                      <div className="font-bold">
                        ₹{fmtInr(report.portfolio_summary.portfolio_hedge_option.lot_cost, 0)}
                      </div>
                    </div>
                  </div>
                  <p className="mt-2 text-[11px] opacity-90">
                    {report.portfolio_summary.portfolio_hedge_option.reason}
                  </p>
                </div>
              )}
            </div>
          </div>

          {/* Per-Holding Detailed Risk & Best Option Cards */}
          <div className="space-y-4">
            <h2 className="font-display text-lg font-extrabold">
              Holding-by-Holding Risk, News Impact &amp; Best Option
            </h2>

            {report.holdings.map((h) => {
              const isGain = h.pnl_amount >= 0;
              const riskTone =
                h.risk_score >= 70
                  ? "tp-pill-bear"
                  : h.risk_score >= 50
                    ? "tp-pill-accent"
                    : "tp-pill-bull";

              return (
                <div key={h.symbol} className="tp-card p-5">
                  {/* Top Row */}
                  <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[var(--border-hairline)] pb-4">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          onClick={() => navigate(`/stock/${h.symbol}`)}
                          className="cursor-pointer font-display text-xl font-extrabold underline decoration-[var(--border-strong)] underline-offset-4 hover:text-[var(--accent)]"
                        >
                          {h.symbol}
                        </button>
                        <span className="tp-subtle rounded-md px-2 py-0.5 text-[11px] font-semibold">
                          {h.sector}
                        </span>
                        <span className={`rounded-full px-2.5 py-0.5 text-xs font-extrabold ${riskTone}`}>
                          Risk {h.risk_score}/100 ({h.risk_level})
                        </span>
                        <span className="tp-pill-accent rounded-md px-2.5 py-0.5 text-xs font-extrabold">
                          {h.action_tag}
                        </span>
                      </div>
                      <div className="mt-1 text-xs text-[var(--text-secondary)]">
                        {h.name} · Held: <strong>{h.held_duration}</strong> · Horizon: <strong>{h.target_horizon}</strong> · Weight:{" "}
                        <strong className="mono">{h.weight_pct}%</strong>
                      </div>
                    </div>

                    <div className="text-right">
                      <div className="mono text-sm font-bold">
                        Buy ₹{fmtInr(h.buy_price)} → Live ₹{fmtInr(h.current_price)}
                      </div>
                      <div
                        className="mono text-lg font-extrabold"
                        style={{ color: isGain ? "var(--bull)" : "var(--bear)" }}
                      >
                        {isGain ? "+" : ""}₹{fmtInr(h.pnl_amount, 0)} ({fmtSignedPct(h.pnl_pct)})
                      </div>
                      <div className="mono text-[11px] text-[var(--text-muted)]">
                        {h.quantity} shares · Live ₹{fmtInr(h.current_value, 0)}
                      </div>
                    </div>
                  </div>

                  {/* Risk Drivers + Best Options + Live News */}
                  <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-3">
                    {/* Risk Assessment */}
                    <div className="space-y-2.5">
                      <div className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-[var(--text-secondary)]">
                        <AlertTriangle className="h-3.5 w-3.5 text-[var(--accent)]" />
                        Why Keeping This Is {h.risk_level}
                      </div>
                      <ul className="space-y-1.5 text-xs text-[var(--text-secondary)]">
                        {h.risk_reasons.map((r, i) => (
                          <li key={i} className="tp-subtle rounded-lg px-3 py-2">
                            • {r}
                          </li>
                        ))}
                      </ul>
                      <div className="mono grid grid-cols-3 gap-2 pt-1 text-center text-[11px]">
                        <div className="tp-pill-bear rounded-lg p-2">
                          <div className="text-[10px]">Stop Loss</div>
                          <div className="font-bold">₹{fmtInr(h.prediction.stop_loss)}</div>
                        </div>
                        <div className="tp-pill-bull rounded-lg p-2">
                          <div className="text-[10px]">Target 1</div>
                          <div className="font-bold">₹{fmtInr(h.prediction.target_1)}</div>
                        </div>
                        <div className="tp-pill-bull rounded-lg p-2">
                          <div className="text-[10px]">Target 2</div>
                          <div className="font-bold">₹{fmtInr(h.prediction.target_2)}</div>
                        </div>
                      </div>
                    </div>

                    {/* Best Option / Strategy Suggestions */}
                    <div className="space-y-2.5">
                      <div className="text-xs font-bold uppercase tracking-wider text-[var(--text-secondary)]">
                        Best Options For You · {h.verdict}
                      </div>
                      <div className="space-y-2">
                        {h.best_options.map((opt, i) => (
                          <div key={i} className="tp-subtle rounded-xl p-3 text-xs">
                            <div className="font-bold text-[var(--accent)]">{opt.title}</div>
                            <p className="mt-1 leading-relaxed text-[var(--text-secondary)]">{opt.detail}</p>
                          </div>
                        ))}
                      </div>
                    </div>

                    {/* Live News Impacting Holding */}
                    <div className="space-y-2.5">
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-[var(--text-secondary)]">
                          <Newspaper className="h-3.5 w-3.5 text-[var(--accent)]" />
                          Live News Risk
                        </div>
                        <span
                          className={`rounded px-2 py-0.5 text-[10px] font-bold ${
                            h.news.bias === "Bullish"
                              ? "tp-pill-bull"
                              : h.news.bias === "Bearish"
                                ? "tp-pill-bear"
                                : "tp-subtle"
                          }`}
                        >
                          {h.news.bias} ({h.news.score > 0 ? "+" : ""}
                          {fmtFixed(h.news.score, 0, "0")})
                        </span>
                      </div>

                      <div className="space-y-2">
                        {h.news.articles.slice(0, 3).map((art, i) => (
                          <a
                            key={i}
                            href={art.url}
                            target="_blank"
                            rel="noreferrer"
                            className="tp-subtle block rounded-lg p-2.5 text-xs hover:border-[var(--accent)]"
                          >
                            <div className="flex items-center justify-between text-[10px] text-[var(--text-muted)]">
                              <span>
                                {art.source} · {art.published_at}
                              </span>
                              <span
                                className={`rounded px-1.5 py-0.5 font-bold ${
                                  art.sentiment === "Bullish"
                                    ? "tp-pill-bull"
                                    : art.sentiment === "Bearish"
                                      ? "tp-pill-bear"
                                      : "tp-subtle"
                                }`}
                              >
                                {art.sentiment}
                              </span>
                            </div>
                            <div className="mt-1 flex items-start justify-between gap-1.5 font-semibold leading-snug text-[var(--text-primary)]">
                              <span>{art.title}</span>
                              <ExternalLink className="mt-0.5 h-3 w-3 shrink-0 text-[var(--text-muted)]" />
                            </div>
                          </a>
                        ))}
                        {!h.news.articles.length && (
                          <p className="text-xs text-[var(--text-muted)]">No recent news wire items found.</p>
                        )}
                      </div>

                      <button
                        onClick={() => navigate(`/stock/${h.symbol}`)}
                        className="w-full cursor-pointer rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-subtle)] py-2 text-xs font-bold text-[var(--text-primary)] hover:border-[var(--accent)] hover:text-[var(--accent)]"
                      >
                        Open {h.symbol} Order Blocks, S/R &amp; Chart →
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
