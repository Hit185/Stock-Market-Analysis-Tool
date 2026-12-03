import { formatInr } from '../utils/format';

interface DayRangeBarProps {
  low: number;
  high: number;
  ltp: number;
  prevClose: number;
  compact?: boolean;
}

export function DayRangeBar({ low, high, ltp, prevClose, compact = false }: DayRangeBarProps) {
  const span = high - low;
  const clamp = (val: number) => Math.max(0, Math.min(100, val));
  const ltpPct = span > 0 ? clamp(((ltp - low) / span) * 100) : 50;
  const prevPct = span > 0 ? clamp(((prevClose - low) / span) * 100) : 50;
  const isUp = ltp >= prevClose;

  return (
    <div className={compact ? 'min-w-[155px]' : 'w-full'}>
      <div className="flex items-center justify-between text-[11px] font-mono-num text-slate-400 mb-1.5">
        <span>L ₹{formatInr(low)}</span>
        <span>H ₹{formatInr(high)}</span>
      </div>
      <div className="relative h-2 rounded-full bg-slate-800/90 border border-slate-700/70">
        {/* Fill between prev close (clamped) and LTP */}
        <div
          className={`absolute top-0 bottom-0 rounded-full opacity-70 ${
            isUp ? 'bg-emerald-500' : 'bg-rose-500'
          }`}
          style={{
            left: `${Math.min(ltpPct, prevPct)}%`,
            width: `${Math.max(3, Math.abs(ltpPct - prevPct))}%`,
          }}
        />
        {/* Previous close tick */}
        <div
          title={`Prev Close: ₹${formatInr(prevClose)}`}
          className="absolute -top-1 -bottom-1 w-[2px] bg-slate-300/80 rounded-full"
          style={{ left: `calc(${prevPct}% - 1px)` }}
        />
        {/* Current LTP dot */}
        <div
          title={`Current Price: ₹${formatInr(ltp)}`}
          className={`absolute top-1/2 -translate-y-1/2 w-3 h-3 rounded-full border-2 border-slate-950 shadow ${
            isUp ? 'bg-emerald-400 shadow-emerald-500/40' : 'bg-rose-400 shadow-rose-500/40'
          }`}
          style={{ left: `calc(${ltpPct}% - 6px)` }}
        />
      </div>
    </div>
  );
}
