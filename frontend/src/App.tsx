import { useEffect, useState } from "react";
import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import { getDashboard } from "./api";
import { ErrorBoundary } from "./components/ErrorBoundary";
import { Navbar } from "./components/Navbar";
import { SourcesModal } from "./components/SourcesModal";
import { IndexesPage } from "./pages/IndexesPage";
import { OptionPredictorPage } from "./pages/OptionPredictorPage";
import { StockDetailPage } from "./pages/StockDetailPage";
import { StocksPage } from "./pages/StocksPage";
import { ThemeProvider } from "./theme";
import type { DashboardResponse } from "./types";

const DEFAULT_SYMBOLS = ["NIFTY", "HDFCBANK", "SBIN", "TATASTEEL", "TMCV", "TMPV", "RPOWER"];

function AppShell() {
  const [symbols, setSymbols] = useState<string[]>(DEFAULT_SYMBOLS);
  const [dashboard, setDashboard] = useState<DashboardResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [liveEnabled, setLiveEnabled] = useState(true);
  const [tickCount, setTickCount] = useState(0);
  const [sourcesOpen, setSourcesOpen] = useState(false);

  useEffect(() => {
    if (!liveEnabled) return;
    const id = window.setInterval(() => {
      setTickCount((c) => c + 1);
    }, 1000);
    return () => window.clearInterval(id);
  }, [liveEnabled]);

  useEffect(() => {
    let cancelled = false;
    getDashboard(symbols)
      .then((res) => {
        if (!cancelled) {
          setDashboard(res);
          setLoading(false);
        }
      })
      .catch(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [symbols, tickCount]);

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
    setTickCount((c) => c + 1);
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
                />
              }
            />
            <Route path="/indexes" element={<IndexesPage tickCount={tickCount} />} />
            <Route path="/options" element={<OptionPredictorPage tickCount={tickCount} />} />
            <Route path="/stock/:symbol" element={<StockDetailPage tickCount={tickCount} />} />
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
