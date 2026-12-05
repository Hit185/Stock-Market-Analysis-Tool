export type ThemeMode = "light" | "dark";
export type Timeframe = "1m" | "5m" | "30m" | "1d";

export interface OHLCVBar {
  ts: number;
  time_ist: string;
  date_ist?: string;
  label_ist?: string;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
  pct_from_start?: number;
  activity_score?: number;
  swing_pct?: number;
}

export interface ActivityBucket15m {
  window: string;
  volume: number;
  activity: number;
  share_pct: number;
  surge_x: number | null;
  bars: number;
}

export interface SessionPhaseStat {
  phase: string;
  window: string;
  volume: number;
  share_pct: number;
  change_pct: number;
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
  direction: "bullish" | "bearish" | "neutral";
  bias_label: string;
  volume: number;
  turnover_cr: number;
  rel_volume: number;
  volatility: {
    daily_pct: number;
    weekly_pct: number;
    intraday_range_pct: number;
    realized_5m_pct: number;
    atr: number;
    atr_pct: number;
    tier: string;
  };
  technicals: {
    signal: string;
    score: number;
    rsi_14: number | null;
    week_52_high: number | null;
    week_52_low: number | null;
    buy_pressure_pct: number | null;
  };
  activity: {
    session_date: string | null;
    bars: OHLCVBar[];
    buckets_15m: ActivityBucket15m[];
    peak_bar_time: string;
    peak_bar_volume: number;
    peak_15m_window: string;
    peak_15m_share_pct: number;
    peak_volume_surge_x: number;
    peak_activity_metric: string;
    session_phases: SessionPhaseStat[];
    realized_volatility_pct: number;
    multi_day_summary: MultiDaySummary[];
  };
  platform_quotes: Record<string, any>;
  valuation?: {
    pe?: string | number | null;
    pb?: string | number | null;
    dy?: string | number | null;
    advances?: string | number | null;
    declines?: string | number | null;
    unchanged?: string | number | null;
  } | null;
}

export interface DashboardResponse {
  generated_at_ist: string;
  summary: {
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
    busiest_market_window: {
      window: string;
      total_volume: number;
      avg_share_pct: number;
      top_stock: string;
    } | null;
    aggregate_15m_timeline: Array<{
      window: string;
      total_volume: number;
      avg_share_pct: number;
      top_stock: string;
    }>;
  };
  stocks: StockSnapshot[];
  market_movers: {
    top_bullish: Array<Record<string, any>>;
    top_bearish: Array<Record<string, any>>;
  };
  india_vix: number | null;
  sources: Array<{
    platform: string;
    status: string;
    mode: string;
    latency_ms: number;
    count: number;
    note: string;
  }>;
}

export interface IndexesResponse {
  generated_at_ist: string;
  indexes: StockSnapshot[];
  nifty_breadth: {
    advances?: string | number | null;
    declines?: string | number | null;
    unchanged?: string | number | null;
  };
  sectoral: Array<{
    name: string;
    last: number;
    change_pct: number;
    high?: number;
    low?: number;
  }>;
  sources: DashboardResponse["sources"];
}

export interface ChartsResponse {
  timeframe: Timeframe;
  generated_at_ist: string;
  series: Record<
    string,
    {
      symbol: string;
      name: string;
      is_index: boolean;
      prev_close: number | null;
      bars: OHLCVBar[];
    }
  >;
}

export interface NewsArticle {
  title: string;
  source: string;
  url: string;
  published_at: string;
  pub_ts: number;
  sentiment: "Bullish" | "Bearish" | "Neutral";
  score: number;
  cues: string[];
}

export interface OrderBlockZone {
  type: "bullish" | "bearish";
  label: string;
  timeframe: string;
  zone_low: number;
  zone_high: number;
  midpoint: number;
  formed_at: string;
  impulse_pct: number;
  vol_multiple: number;
  status: "Fresh" | "Testing" | "Mitigated";
  distance_pct: number;
  strength: "Strong" | "Moderate";
  reason: string;
}

export interface SRLevel {
  tag: string;
  price: number;
  touches: number;
  score: number;
  strength: string;
  source: string;
  distance_pct: number;
}

export interface StockDetailResponse {
  generated_at_ist: string;
  stock: StockSnapshot;
  chart: {
    timeframe: Timeframe;
    prev_close: number;
    bars: OHLCVBar[];
  };
  news: {
    status: string;
    bias: "Bullish" | "Bearish" | "Neutral";
    score: number;
    bullish_count: number;
    bearish_count: number;
    neutral_count: number;
    summary: string;
    articles: NewsArticle[];
  };
  order_blocks: {
    bullish_blocks: OrderBlockZone[];
    bearish_blocks: OrderBlockZone[];
    nearest_demand: OrderBlockZone | null;
    nearest_supply: OrderBlockZone | null;
  };
  support_resistance: {
    pivot_point: number;
    floor_pivots: { pp: number; r1: number; r2: number; s1: number; s2: number };
    supports: SRLevel[];
    resistances: SRLevel[];
    nearest_support: SRLevel | null;
    nearest_resistance: SRLevel | null;
  };
  prediction: {
    verdict: string;
    action_call: string;
    bias_score: number;
    confidence_pct: number;
    ideal_entry: number;
    entry_zone_low: number;
    entry_zone_high: number;
    entry_reason: string;
    stop_loss: number;
    sl_reason: string;
    target_1: number;
    target_2: number;
    t1_reason: string;
    t2_reason: string;
    risk_reward: string;
    factors: Array<{
      name: string;
      signal: "Bullish" | "Bearish" | "Neutral";
      score: number;
      max_score: number;
      explanation: string;
    }>;
  };
}

export interface OptionContractPick {
  contract: string;
  strike: number;
  option_type: "CE" | "PE";
  tier: string;
  ltp: number;
  day_change_pct: number;
  ideal_buy_price: number;
  entry_low: number;
  entry_high: number;
  entry_status: "WAIT FOR DIP" | "IN BUY ZONE" | "BELOW SL" | string;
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

export interface OptionChainResponse {
  symbol: string;
  name: string;
  exchange: string;
  source: string;
  generated_at_ist: string;
  spot: number;
  prev_close: number;
  day_change: number;
  day_change_pct: number;
  lot_size: number;
  active_expiry: string;
  active_expiry_label: string;
  expiries: string[];
  signals: {
    atm_strike: number;
    pcr_oi: number;
    pcr_chg_oi: number;
    max_pain: number;
    support_1: number;
    support_2: number;
    resistance_1: number;
    resistance_2: number;
    bias: string;
    confidence_pct: number;
    primary_side: string;
    reasons: string[];
    buy_setup?: {
      entry_low: number;
      entry_high: number;
      stop_loss: number;
      target_1: number;
      target_2: number;
      target_3: number;
    };
    sell_setup?: {
      entry_low: number;
      entry_high: number;
      stop_loss: number;
      target_1: number;
      target_2: number;
      target_3: number;
    };
    option_buying: {
      verdict: string;
      recommended_type: "CE" | "PE" | "WAIT";
      momentum_score: number;
      theta_risk: string;
      short_covering_signal: string;
      cues: string[];
      primary_picks: OptionContractPick[];
      best_ce: OptionContractPick | null;
      best_pe: OptionContractPick | null;
    };
  };
  rows: Array<{
    strike: number;
    ce: {
      ltp: number;
      oi: number;
      chg_oi: number;
      iv: number | null;
      volume: number;
      change_pct: number;
    } | null;
    pe: {
      ltp: number;
      oi: number;
      chg_oi: number;
      iv: number | null;
      volume: number;
      change_pct: number;
    } | null;
  }>;
}

export interface OptionPulseResponse {
  generated_at_ist: string;
  items: Array<{
    symbol: string;
    name: string;
    exchange: string;
    spot: number;
    day_change_pct: number;
    active_expiry: string;
    pcr_oi: number;
    verdict: string;
    recommended_type: "CE" | "PE" | "WAIT";
    momentum_score: number;
    theta_risk: string;
    short_covering_signal: string;
    top_pick: OptionContractPick | null;
    best_ce: OptionContractPick | null;
    best_pe: OptionContractPick | null;
  }>;
}

export interface PortfolioHoldingInput {
  symbol: string;
  buy_price: number;
  invested_amount: number;
  quantity?: number;
  held_duration: "lt_1m" | "1_6m" | "6_12m" | "gt_1y";
  target_horizon: "short" | "medium" | "long";
}

export interface PortfolioAnalyzedHolding {
  symbol: string;
  name: string;
  sector: string;
  buy_price: number;
  quantity: number;
  invested_amount: number;
  current_price: number;
  current_value: number;
  day_change_pct: number;
  pnl_amount: number;
  pnl_pct: number;
  weight_pct: number;
  held_duration: string;
  target_horizon: string;
  risk_score: number;
  risk_level: string;
  risk_breakdown: {
    news_risk: number;
    volatility_risk: number;
    technical_risk: number;
    position_risk: number;
  };
  risk_reasons: string[];
  verdict: string;
  action_tag: string;
  advice_summary: string;
  best_options: Array<{ title: string; detail: string }>;
  option_hedge: {
    strategy: string;
    contract: string;
    ltp: number;
    ideal_entry: number;
    stop_loss: number;
    target_1: number;
    lot_size: number;
    lot_cost: number;
    reason: string;
  } | null;
  prediction: {
    verdict: string;
    confidence_pct: number;
    stop_loss: number;
    target_1: number;
    target_2: number;
    ideal_entry: number;
    risk_reward: string;
  };
  levels: {
    support: SRLevel | null;
    resistance: SRLevel | null;
    bullish_ob: OrderBlockZone | null;
    bearish_ob: OrderBlockZone | null;
    volatility_pct: number;
    volatility_tier: string;
  };
  news: {
    bias: "Bullish" | "Bearish" | "Neutral";
    score: number;
    bullish_count: number;
    bearish_count: number;
    summary: string;
    articles: NewsArticle[];
  };
}

export interface PortfolioAnalysisResponse {
  generated_at_ist: string;
  portfolio_summary: {
    holdings_count: number;
    total_invested: number;
    total_current_value: number;
    net_pnl: number;
    net_pnl_pct: number;
    overall_risk_score: number;
    overall_risk_level: string;
    risk_verdict_headline: string;
    diversification_score: number;
    risk_appetite: string;
    primary_goal: string;
    sector_allocation: Array<{ sector: string; value: number; weight_pct: number }>;
    best_actions: string[];
    portfolio_hedge_option: {
      index: string;
      contract: string;
      ltp: number;
      ideal_buy_price: number;
      stop_loss: number;
      target_1: number;
      lot_cost: number;
      reason: string;
    } | null;
    news_digest: {
      bullish_count: number;
      bearish_count: number;
      neutral_count: number;
    };
  };
  holdings: PortfolioAnalyzedHolding[];
}
