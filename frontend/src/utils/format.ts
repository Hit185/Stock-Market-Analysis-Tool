export function safeNum(val: number | null | undefined, fallback = 0): number {
  return typeof val === "number" && Number.isFinite(val) ? val : fallback;
}

export function fmtFixed(val: number | null | undefined, decimals = 2, fallback = "0.00"): string {
  if (typeof val !== "number" || !Number.isFinite(val)) return fallback;
  return val.toFixed(decimals);
}

export function fmtInr(val: number | null | undefined, decimals = 2): string {
  if (typeof val !== "number" || !Number.isFinite(val)) return "—";
  return val.toLocaleString("en-IN", {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
}

export function fmtSignedPct(val: number | null | undefined): string {
  if (typeof val !== "number" || !Number.isFinite(val)) return "—";
  const sign = val > 0 ? "+" : "";
  return `${sign}${val.toFixed(2)}%`;
}

export function fmtVolume(v: number | null | undefined): string {
  if (typeof v !== "number" || !Number.isFinite(v) || v <= 0) return "0";
  if (v >= 1e7) return `${(v / 1e7).toFixed(2)} Cr`;
  if (v >= 1e5) return `${(v / 1e5).toFixed(2)} L`;
  if (v >= 1e3) return `${(v / 1e3).toFixed(1)} K`;
  return v.toLocaleString("en-IN");
}

export function fmtOi(v: number | null | undefined): string {
  if (typeof v !== "number" || !Number.isFinite(v)) return "—";
  const abs = Math.abs(v);
  const prefix = v > 0 ? "+" : v < 0 ? "-" : "";
  if (abs >= 1e7) return `${prefix}${(abs / 1e7).toFixed(2)} Cr`;
  if (abs >= 1e5) return `${prefix}${(abs / 1e5).toFixed(2)} L`;
  if (abs >= 1e3) return `${prefix}${(abs / 1e3).toFixed(1)} K`;
  return `${v}`;
}
