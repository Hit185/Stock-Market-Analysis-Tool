import { useCallback, useState } from "react";
import { BrowserRouter, Navigate, Route, Routes, useLocation } from "react-router-dom";
import { getDashboard } from "./api";
import { ErrorBoundary } from "./components/ErrorBoundary";
import { Navbar } from "./components/Navbar";
import { SourcesModal } from "./components/SourcesModal";
import { IndexesPage } from "./pages/IndexesPage";
import { OptionPredictorPage } from "./pages/OptionPredictorPage";
import { PortfolioPage } from "./pages/PortfolioPage";
import { StockDetailPage } from "./pages/StockDetailPage";
import { StocksPage } from "./pages/StocksPage";
import { ThemeProvider } from "./theme";
import type { DashboardResponse } from "./types";
import { useLivePoll } from "./utils/useLivePoll";

const DEFAULT_SYMBOLS = ["NIFTY", "HDFCBANK", "SBIN", "TATASTEEL", "TMCV", "TMPV", "RPOWER"];

function AppShell() {
  const location = useLocation();
  const isStocksRoute = location.pathname === "/" || location.pathname === "/stocks";

  const [symbols, setSymbols] = useState<string[]>(DEFAULT_SYMBOLS);
  const [dashboard, setDashboard] = useState<DashboardResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [liveEnabled, setLiveEnabled] = useState(true);
  const [refreshNonce, setRefreshNonce] = useState(0);
  const [sourcesOpen, setSourcesOpen] = useState(false);

  const pollDashboard = useCallback(
    async (signal: AbortSignal) => {
      const res = await getDashboard(symbols, false, signal);
      setDashboard(res);
      setLoading(false);
    },
    [symbols]
  );

  // Only poll /api/dashboard at 1s when user is on /stocks (other routes run their own focused endpoints).
  useLivePoll(pollDashboard, [symbols, refreshNonce, isStocksRoute], liveEnabled && isStocksRoute, 1000);

  function handleAddSymbol(raw: string) {
    const clean = raw.trim().toUpperCase().replace("NSE:", "").replace(".NS", "");
    if (!clean) return;
    setSymbols((prev) => (prev.includes(clean) ? prev : [...prev, clean]));
  }

  function handleRemoveSymbol(sym: string) {
    setSymbols((prev) => prev.filter((s) => s !== sym));
  }

  function handleManualRefresh() {
    getDashboard(symbols, true)
      .then((res) => setDashboard(res))
      .catch(() => {});
    setRefreshNonce((n) => n + 1);
  }

  return (
    <div className="min-h-screen">
      <Navbar
        liveEnabled={liveEnabled}
        onToggleLive={() => setLiveEnabled((v) => !v)}
        onRefresh={handleManualRefresh}
        onOpenSources={() => setSourcesOpen(true)}
        indiaVix={dashboard?.india_vix ?? null}
        syncedAt={dashboard?.generated_at_ist}
      />

      <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6">
        <ErrorBoundary>
          <Routes>
            <Route path="/" element={<Navigate to="/stocks" replace />} />
            <Route
              path="/stocks"
              element={
                <StocksPage
                  dashboard={dashboard}
                  symbols={symbols}
                  onAddSymbol={handleAddSymbol}
                  onRemoveSymbol={handleRemoveSymbol}
                  loading={loading}
                  liveEnabled={liveEnabled}
                  refreshNonce={refreshNonce}
                />
              }
            />
            <Route
              path="/indexes"
              element={<IndexesPage liveEnabled={liveEnabled} refreshNonce={refreshNonce} />}
            />
            <Route
              path="/options"
              element={<OptionPredictorPage liveEnabled={liveEnabled} refreshNonce={refreshNonce} />}
            />
            <Route path="/portfolio" element={<PortfolioPage />} />
            <Route
              path="/stock/:symbol"
              element={<StockDetailPage liveEnabled={liveEnabled} refreshNonce={refreshNonce} />}
            />
            <Route path="*" element={<Navigate to="/stocks" replace />} />
          </Routes>
        </ErrorBoundary>
      </main>

      <SourcesModal
        open={sourcesOpen}
        onClose={() => setSourcesOpen(false)}
        sources={dashboard?.sources || []}
        onSaved={handleManualRefresh}
      />
    </div>
  );
}

export default function App() {
  return (
    <ThemeProvider>
      <BrowserRouter>
        <AppShell />
      </BrowserRouter>
    </ThemeProvider>
  );
}
