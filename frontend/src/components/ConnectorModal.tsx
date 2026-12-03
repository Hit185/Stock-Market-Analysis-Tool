import { useState } from 'react';
import { CheckCircle2, KeyRound, PlugZap, ShieldAlert, X } from 'lucide-react';
import type { SourceStatus } from '../types';

interface ConnectorModalProps {
  open: boolean;
  onClose: () => void;
  sources: SourceStatus[];
  onSaved: () => void;
}

export function ConnectorModal({ open, onClose, sources, onSaved }: ConnectorModalProps) {
  const [growwToken, setGrowwToken] = useState('');
  const [zerodhaKey, setZerodhaKey] = useState('');
  const [zerodhaToken, setZerodhaToken] = useState('');
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  if (!open) return null;

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setMessage(null);
    try {
      const res = await fetch('/api/connectors/credentials', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          groww_access_token: growwToken,
          zerodha_api_key: zerodhaKey,
          zerodha_access_token: zerodhaToken,
        }),
      });
      if (!res.ok) throw new Error('Failed to update credentials');
      setMessage('Broker connector credentials saved for this session. Refreshing feeds...');
      onSaved();
    } catch {
      setMessage('Could not save credentials. Check backend server connection.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 backdrop-blur-sm p-4">
      <div className="w-full max-w-2xl rounded-2xl bg-[#0E1626] border border-slate-700/80 shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-800">
          <div className="flex items-center gap-2.5">
            <PlugZap className="w-5 h-5 text-cyan-400" />
            <div>
              <h3 className="text-base font-bold text-white">Market Data Sources &amp; Broker Connectors</h3>
              <p className="text-xs text-slate-400">
                TradingView, Groww &amp; NSE 5m feeds run live out of the box. Optionally add broker API tokens below.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 space-y-6 max-h-[80vh] overflow-y-auto">
          <div className="grid sm:grid-cols-2 gap-3">
            {sources.map((src) => {
              const ok = src.status === 'connected';
              return (
                <div
                  key={src.platform}
                  className="rounded-xl bg-slate-900/80 border border-slate-800 p-3.5 flex flex-col justify-between"
                >
                  <div className="flex items-center justify-between gap-2 mb-1.5">
                    <span className="font-semibold text-sm text-white">{src.platform}</span>
                    <span
                      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium ${
                        ok
                          ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30'
                          : 'bg-amber-500/15 text-amber-300 border border-amber-500/30'
                      }`}
                    >
                      {ok ? <CheckCircle2 className="w-3 h-3" /> : <ShieldAlert className="w-3 h-3" />}
                      {ok ? `Live · ${src.latency_ms}ms` : src.status === 'credentials_required' ? 'Optional Key' : src.status}
                    </span>
                  </div>
                  <div className="text-[11px] text-cyan-300 font-medium mb-1">
                    {src.mode} ({src.count} symbols)
                  </div>
                  <p className="text-[11px] text-slate-400 leading-relaxed">{src.note}</p>
                </div>
              );
            })}
          </div>

          <form onSubmit={handleSave} className="space-y-4 rounded-xl bg-slate-900/60 border border-slate-800 p-4">
            <div className="flex items-center gap-2 text-sm font-semibold text-slate-200">
              <KeyRound className="w-4 h-4 text-amber-400" />
              Optional: Connect Your Zerodha Kite &amp; Official Groww API Keys
            </div>
            <div className="grid sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs text-slate-400 mb-1">Zerodha Kite API Key</label>
                <input
                  type="text"
                  value={zerodhaKey}
                  onChange={(e) => setZerodhaKey(e.target.value)}
                  placeholder="e.g. kite_api_key..."
                  className="w-full rounded-lg bg-slate-950 border border-slate-700 px-3 py-2 text-xs text-white focus:outline-none focus:border-cyan-500"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-400 mb-1">Zerodha Kite Access Token</label>
                <input
                  type="password"
                  value={zerodhaToken}
                  onChange={(e) => setZerodhaToken(e.target.value)}
                  placeholder="Daily Kite access token"
                  className="w-full rounded-lg bg-slate-950 border border-slate-700 px-3 py-2 text-xs text-white focus:outline-none focus:border-cyan-500"
                />
              </div>
            </div>
            <div>
              <label className="block text-xs text-slate-400 mb-1">
                Official Groww Trading API Bearer Token (leave blank to use Groww public feed)
              </label>
              <input
                type="password"
                value={growwToken}
                onChange={(e) => setGrowwToken(e.target.value)}
                placeholder="Optional Groww Bearer token"
                className="w-full rounded-lg bg-slate-950 border border-slate-700 px-3 py-2 text-xs text-white focus:outline-none focus:border-cyan-500"
              />
            </div>

            {message && (
              <p className="text-xs text-emerald-300 bg-emerald-500/10 border border-emerald-500/25 rounded-lg px-3 py-2">
                {message}
              </p>
            )}

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 rounded-lg text-xs font-medium text-slate-300 hover:bg-slate-800 cursor-pointer"
              >
                Close
              </button>
              <button
                type="submit"
                disabled={saving}
                className="px-4 py-2 rounded-lg text-xs font-semibold bg-cyan-500 hover:bg-cyan-400 text-slate-950 transition cursor-pointer disabled:opacity-50"
              >
                {saving ? 'Applying...' : 'Apply & Refresh Feeds'}
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}
