import type {
  ChartsResponse,
  DashboardResponse,
  IndexesResponse,
  OptionChainResponse,
  OptionPulseResponse,
  PortfolioAnalysisResponse,
  PortfolioHoldingInput,
  StockDetailResponse,
  Timeframe,
} from "./types";

async function apiGet<T>(url: string, signal?: AbortSignal): Promise<T> {
  const res = await fetch(url, { signal });
  if (!res.ok) {
    let msg = `HTTP ${res.status}`;
    try {
      const err = await res.json();
      if (err?.detail) msg = err.detail;
    } catch {
      // ignore json parse failure
    }
    throw new Error(msg);
  }
  return res.json();
}

export function getDashboard(
  symbols?: string[],
  refresh = false,
  signal?: AbortSignal
): Promise<DashboardResponse> {
  const params = new URLSearchParams();
  if (symbols && symbols.length) params.set("symbols", symbols.join(","));
  if (refresh) params.set("refresh", "true");
  return apiGet<DashboardResponse>(`/api/dashboard?${params.toString()}`, signal);
}

export function getIndexes(refresh = false, signal?: AbortSignal): Promise<IndexesResponse> {
  return apiGet<IndexesResponse>(`/api/indexes?refresh=${refresh ? "true" : "false"}`, signal);
}

export function getStockDetail(
  symbol: string,
  timeframe: Timeframe = "5m",
  refresh = false,
  signal?: AbortSignal
): Promise<StockDetailResponse> {
  const params = new URLSearchParams({ timeframe, refresh: refresh ? "true" : "false" });
  return apiGet<StockDetailResponse>(
    `/api/stock/${encodeURIComponent(symbol)}?${params.toString()}`,
    signal
  );
}

export function getCharts(
  symbols: string[],
  timeframe: Timeframe = "5m",
  refresh = false,
  signal?: AbortSignal
): Promise<ChartsResponse> {
  const params = new URLSearchParams({
    symbols: symbols.join(","),
    timeframe,
    refresh: refresh ? "true" : "false",
  });
  return apiGet<ChartsResponse>(`/api/charts?${params.toString()}`, signal);
}

export function getOptionChain(
  symbol: string,
  expiry?: string,
  strikesWindow = 14,
  refresh = false,
  signal?: AbortSignal
): Promise<OptionChainResponse> {
  const params = new URLSearchParams({
    symbol,
    strikes_window: String(strikesWindow),
    refresh: refresh ? "true" : "false",
  });
  if (expiry) params.set("expiry", expiry);
  return apiGet<OptionChainResponse>(`/api/option-chain?${params.toString()}`, signal);
}

export function getOptionBuyingPulse(
  refresh = false,
  signal?: AbortSignal
): Promise<OptionPulseResponse> {
  return apiGet<OptionPulseResponse>(
    `/api/option-buying-pulse?refresh=${refresh ? "true" : "false"}`,
    signal
  );
}

export async function analyzePortfolio(payload: {
  holdings: PortfolioHoldingInput[];
  risk_appetite: string;
  primary_goal: string;
}): Promise<PortfolioAnalysisResponse> {
  const res = await fetch("/api/portfolio/analyze", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    let msg = `HTTP ${res.status}`;
    try {
      const err = await res.json();
      if (err?.detail) msg = err.detail;
    } catch {
      // ignore
    }
    throw new Error(msg);
  }
  return res.json();
}

export async function saveCredentials(payload: {
  groww_access_token: string;
  zerodha_api_key: string;
  zerodha_access_token: string;
}): Promise<{ updated: boolean; groww_official_configured: boolean; zerodha_configured: boolean }> {
  const res = await fetch("/api/connectors/credentials", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  if (!res.ok) throw new Error("Failed to save credentials");
  return res.json();
}
