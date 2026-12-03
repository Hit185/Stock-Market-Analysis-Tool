export interface IntradayBar {
  ts: number;
  time_ist: string;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
  turnover_cr: number;
  swing_pct: number;
  activity_score: number;
  baseline_volume: number | null;
}

export interface Bucket15m {
  window: string;
  volume: number;
  activity: number;
  high: number;
  low: number;
  open: number;
  close: number;
  share_pct: number;
  range_pct: number;
}

export interface SessionPhase {
  phase: string;
  window: string;
  volume: number;
  share_pct: number;
  price_change_pct: number;
  activity: number;
}

export interface MultiDaySummary {
  date: string;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
  change_pct: number;
  range_volatility_pct: number;
}

export interface StockActivity {
  session_date: string | null;
  bars: IntradayBar[];
  buckets_15m: Bucket15m[];
  peak_bar_time: string;
  peak_bar_volume: number;
  peak_bar_swing_pct: number;
  peak_15m_window: string;
  peak_15m_share_pct: number;
  peak_volume_surge_x: number;
  peak_activity_metric: 'volume' | 'price_velocity';
  session_phases: SessionPhase[];
  realized_volatility_pct: number;
  multi_day_summary: MultiDaySummary[];
}

export interface VolatilityMetrics {
  daily_pct: number;
  weekly_pct: number;
  intraday_range_pct: number;
  realized_5m_pct: number;
  atr: number;
  atr_pct: number;
  tier: 'Extreme' | 'High' | 'Moderate' | 'Low';
}

export interface TechnicalMetrics {
  signal: string;
  score: number;
  rsi_14: number | null;
  week_52_high: number | null;
  week_52_low: number | null;
  buy_pressure_pct: number | null;
}

export interface PlatformQuotes {
  tradingview: {
    available: boolean;
    ltp: number | null;
    change_pct: number | null;
    volume: number | null;
    signal: string;
  };
  groww: {
    available: boolean;
    ltp: number | null;
    change_pct: number | null;
    volume: number | null;
    buy_qty: number | null;
    sell_qty: number | null;
  };
  zerodha: {
    available: boolean;
    ltp: number | null;
    volume: number | null;
  };
}

export interface StockSnapshot {
  symbol: string;
  name: string;
  sector: string;
  is_index: boolean;
  tv_ticker: string;
  ltp: number;
  prev_close: number;
  open: number;
  high: number;
  low: number;
  change: number;
  change_pct: number;
  gap_pct: number;
  intraday_from_open_pct: number;
  day_range_pct: number;
  day_range_pos_pct: number;
  direction: 'bullish' | 'bearish' | 'neutral';
  bias_label: string;
  volume: number;
  turnover_cr: number;
  rel_volume: number;
  volatility: VolatilityMetrics;
  technicals: TechnicalMetrics;
  activity: StockActivity;
  platform_quotes: PlatformQuotes;
}

export interface AggregateTimelineBucket {
  window: string;
  total_volume: number;
  avg_share_pct: number;
  top_stock: string;
  top_stock_volume: number;
  stocks_contributing: number;
}

export interface DashboardSummary {
  session_date: string | null;
  tracked_count: number;
  bullish_count: number;
  bearish_count: number;
  strongest_mover: {
    symbol: string;
    name: string;
    change_pct: number;
    change: number;
    ltp: number;
    is_positive: boolean;
  };
  most_bearish: {
    symbol: string;
    name: string;
    change_pct: number;
    change: number;
    ltp: number;
  };
  highest_volatility: {
    symbol: string;
    name: string;
    volatility_pct: number;
    intraday_range_pct: number;
    tier: string;
  };
  most_active_volume: {
    symbol: string;
    name: string;
    volume: number;
    turnover_cr: number;
    turnover_leader_symbol: string;
    peak_bar_time: string;
    peak_15m_window: string;
    peak_volume_surge_x: number;
  };
  busiest_market_window: AggregateTimelineBucket | null;
  aggregate_15m_timeline: AggregateTimelineBucket[];
}

export interface MarketMover {
  symbol: string;
  name: string;
  ltp: number;
  high: number;
  low: number;
  change_pct: number;
  change_abs: number;
  volume: number;
  volatility_d: number | null;
  turnover_cr: number;
}

export interface SourceStatus {
  platform: string;
  status: 'connected' | 'degraded' | 'credentials_required' | 'auth_error';
  mode: string;
  latency_ms: number;
  count: number;
  note: string;
}

export type ChartTimeframe = '1m' | '5m' | '30m' | '1d';

export interface ChartBar {
  ts: number;
  date_ist: string;
  time_ist: string;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
  pct_from_start: number;
}

export interface ChartSymbolSeries {
  symbol: string;
  name: string;
  is_index: boolean;
  prev_close: number | null;
  bars: ChartBar[];
}

export interface ChartsApiResponse {
  timeframe: ChartTimeframe;
  generated_at_ist: string;
  series: Record<string, ChartSymbolSeries>;
}

export interface OptionLeg {
  strike: number;
  ltp: number;
  change: number;
  change_pct: number;
  oi: number;
  chg_oi: number;
  volume: number;
  iv: number | null;
  buy_qty: number;
  sell_qty: number;
}

export interface OptionChainRow {
  strike: number;
  ce: OptionLeg | null;
  pe: OptionLeg | null;
}

export interface OptionTradeSetup {
  side: 'BUY' | 'SELL';
  is_primary: boolean;
  title: string;
  trigger: string;
  entry_low: number;
  entry_high: number;
  stop_loss: number;
  target_1: number;
  target_2: number;
  target_3: number;
  risk_reward: string;
  option_idea: string;
}

export interface OptionContractPick {
  contract: string;
  strike: number;
  option_type: 'CE' | 'PE';
  tier: string;
  ltp: number;
  day_change_pct: number;
  ideal_buy_price: number;
  entry_low: number;
  entry_high: number;
  entry_status: 'WAIT FOR DIP' | 'IN BUY ZONE' | 'BELOW SL';
  distance_from_buy_pts: number;
  distance_from_buy_pct: number;
  stop_loss: number;
  risk_pct: number;
  target_1: number;
  target_2: number;
  target_3: number;
  demand_spot: number;
  demand_reason: string;
  lot_cost: number;
  max_risk_per_lot: number;
  target_profit_per_lot: number;
  oi: number;
  chg_oi: number;
  volume: number;
  iv: number | null;
  buy_pressure_pct: number | null;
  spot_trigger: string;
}

export interface OptionBuyingPrediction {
  verdict: string;
  recommended_type: 'CE' | 'PE' | 'WAIT';
  momentum_label: string;
  momentum_score: number;
  theta_risk: string;
  is_expiry_today: boolean;
  short_covering_signal: string;
  lot_size: number;
  cues: string[];
  primary_picks: OptionContractPick[];
  best_ce: OptionContractPick | null;
  best_pe: OptionContractPick | null;
  ce_picks: OptionContractPick[];
  pe_picks: OptionContractPick[];
}

export interface OptionBuyingPulseItem {
  symbol: string;
  name: string;
  exchange: string;
  spot: number;
  day_change_pct: number;
  active_expiry: string;
  pcr_oi: number;
  verdict: string;
  recommended_type: 'CE' | 'PE' | 'WAIT';
  momentum_score: number;
  theta_risk: string;
  short_covering_signal: string;
  top_pick: OptionContractPick | null;
  best_ce: OptionContractPick | null;
  best_pe: OptionContractPick | null;
}

export interface OptionChainSignals {
  bias: string;
  confidence_pct: number;
  primary_side: 'BUY' | 'SELL';
  atm_strike: number;
  strike_step: number;
  pcr_oi: number;
  pcr_chg_oi: number;
  total_ce_oi: number;
  total_pe_oi: number;
  total_ce_chg_oi: number;
  total_pe_chg_oi: number;
  max_pain: number;
  straddle_premium: number;
  expected_move_pct: number;
  support_1: number;
  support_2: number;
  resistance_1: number;
  resistance_2: number;
  max_call_addition_strike: number;
  max_put_addition_strike: number;
  reasons: string[];
  option_buying?: OptionBuyingPrediction;
  buy_setup: OptionTradeSetup;
  sell_setup: OptionTradeSetup;
}

export interface OptionChainUnderlyingMeta {
  symbol: string;
  name: string;
  exchange: string;
  type: string;
  step: number;
}

export interface OptionChainResponse {
  generated_at_ist: string;
  available_underlyings: OptionChainUnderlyingMeta[];
  symbol: string;
  name: string;
  exchange: string;
  source: string;
  spot: number;
  prev_close: number;
  open: number;
  high: number;
  low: number;
  day_change: number;
  day_change_pct: number;
  india_vix: number | null;
  lot_size: number;
  expiries: string[];
  active_expiry: string;
  active_expiry_label: string;
  signals: OptionChainSignals;
  rows: OptionChainRow[];
  total_strikes: number;
}

export interface DashboardResponse {
  generated_at_ist: string;
  summary: DashboardSummary;
  stocks: StockSnapshot[];
  market_movers: {
    top_bullish: MarketMover[];
    top_bearish: MarketMover[];
  };
  india_vix?: number | null;
  sources: SourceStatus[];
}
