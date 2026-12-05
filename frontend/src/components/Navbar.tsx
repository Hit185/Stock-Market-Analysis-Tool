import {
  BarChart3,
  Briefcase,
  LineChart,
  Moon,
  Pause,
  Play,
  RefreshCw,
  SlidersHorizontal,
  Sun,
  Zap,
} from "lucide-react";
import { NavLink } from "react-router-dom";
import { useTheme } from "../theme";

interface Props {
  liveEnabled: boolean;
  onToggleLive: () => void;
  onRefresh: () => void;
  onOpenSources: () => void;
  indiaVix: number | null;
  syncedAt?: string;
}

export function Navbar({
  liveEnabled,
  onToggleLive,
  onRefresh,
  onOpenSources,
  indiaVix,
  syncedAt,
}: Props) {
  const { theme, toggleTheme } = useTheme();

  const navLinkClass = ({ isActive }: { isActive: boolean }) =>
    `flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs sm:text-sm font-semibold transition-all ${
      isActive
        ? "tp-pill-accent shadow-xs"
        : "text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]"
    }`;

  return (
    <header
      className="sticky top-0 z-40 border-b backdrop-blur-md"
      style={{
        backgroundColor: theme === "dark" ? "rgba(18, 18, 16, 0.92)" : "rgba(246, 244, 239, 0.92)",
        borderColor: "var(--border-hairline)",
      }}
    >
      <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
        {/* Brand */}
        <div className="flex items-center gap-3">
          <div
            className="flex h-9 w-9 items-center justify-center rounded-xl font-display text-sm font-extrabold"
            style={{
              backgroundColor: "var(--accent)",
              color: "#FFFFFF",
            }}
          >
            TP
          </div>
          <div>
            <div className="flex items-center gap-2">
              <span className="font-display text-base font-extrabold tracking-tight text-[var(--text-primary)]">
                TradePulse India
              </span>
              <span className="hidden rounded-full border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2 py-0.5 text-[10px] font-semibold text-[var(--text-secondary)] sm:inline-block">
                NSE · BSE
              </span>
            </div>
            <p className="text-[11px] text-[var(--text-muted)]">
              Stocks, Indexes, Options &amp; Portfolio Risk Desk
            </p>
          </div>
        </div>

        {/* Dedicated Pages Navigation */}
        <nav className="flex flex-wrap items-center gap-1 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-1">
          <NavLink to="/stocks" className={navLinkClass}>
            <BarChart3 className="h-4 w-4" />
            Stocks
          </NavLink>
          <NavLink to="/indexes" className={navLinkClass}>
            <LineChart className="h-4 w-4" />
            Indexes
          </NavLink>
          <NavLink to="/options" className={navLinkClass}>
            <Zap className="h-4 w-4" />
            Option Predictor
          </NavLink>
          <NavLink to="/portfolio" className={navLinkClass}>
            <Briefcase className="h-4 w-4" />
            Portfolio Risk
          </NavLink>
        </nav>

        {/* Utilities */}
        <div className="flex flex-wrap items-center gap-2">
          {indiaVix !== null && (
            <div className="hidden items-center gap-1.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2.5 py-1.5 text-xs md:flex">
              <span className="text-[var(--text-muted)]">VIX</span>
              <span className="mono font-bold text-[var(--text-primary)]">{indiaVix.toFixed(2)}</span>
            </div>
          )}

          <button
            onClick={onToggleLive}
            title="Toggle 1-second live refresh"
            className={`flex cursor-pointer items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition ${
              liveEnabled ? "tp-pill-bull" : "tp-subtle text-[var(--text-secondary)]"
            }`}
          >
            {liveEnabled ? (
              <>
                <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-[var(--bull)]" />
                <Pause className="h-3 w-3" />
                Live 1s
              </>
            ) : (
              <>
                <Play className="h-3 w-3" />
                Paused
              </>
            )}
          </button>

          <button
            onClick={onRefresh}
            title={syncedAt ? `Last synced: ${syncedAt}` : "Refresh now"}
            className="flex cursor-pointer items-center gap-1.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2.5 py-1.5 text-xs font-medium text-[var(--text-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Refresh</span>
          </button>

          <button
            onClick={onOpenSources}
            title="Data Sources & Broker API Keys"
            className="flex cursor-pointer items-center gap-1.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2.5 py-1.5 text-xs font-medium text-[var(--text-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]"
          >
            <SlidersHorizontal className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Feeds</span>
          </button>

          <button
            onClick={toggleTheme}
            title={theme === "light" ? "Switch to Obsidian Dark theme" : "Switch to Daylight Paper theme"}
            className="flex cursor-pointer items-center gap-1.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2.5 py-1.5 text-xs font-semibold text-[var(--text-primary)] hover:border-[var(--border-strong)]"
          >
            {theme === "light" ? <Moon className="h-3.5 w-3.5" /> : <Sun className="h-3.5 w-3.5" />}
            <span>{theme === "light" ? "Dark" : "Light"}</span>
          </button>
        </div>
      </div>
    </header>
  );
}
