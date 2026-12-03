import { useState } from "react";
import { CheckCircle2, X } from "lucide-react";
import { saveCredentials } from "../api";
import type { DashboardResponse } from "../types";

interface Props {
  open: boolean;
  onClose: () => void;
  sources: DashboardResponse["sources"];
  onSaved: () => void;
}

export function SourcesModal({ open, onClose, sources, onSaved }: Props) {
  const [kiteKey, setKiteKey] = useState("");
  const [kiteToken, setKiteToken] = useState("");
  const [growwToken, setGrowwToken] = useState("");
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");

  if (!open) return null;

  async function handleSave() {
    setSaving(true);
    setMessage("");
    try {
      const res = await saveCredentials({
        groww_access_token: growwToken,
        zerodha_api_key: kiteKey,
        zerodha_access_token: kiteToken,
      });
      setMessage(
        `Saved for session · Groww API: ${res.groww_official_configured ? "Connected" : "Public"} · Zerodha: ${
          res.zerodha_configured ? "Connected" : "Off"
        }`
      );
      onSaved();
    } catch (e: any) {
      setMessage(e?.message || "Failed to update credentials");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs">
      <div className="tp-card w-full max-w-xl p-6">
        <div className="mb-4 flex items-center justify-between">
          <div>
            <h3 className="font-display text-lg font-bold">Python Data Feeds &amp; Broker Keys</h3>
            <p className="text-xs text-[var(--text-secondary)]">
              Public TradingView, Groww, NSE India, and Google News RSS work automatically. Optionally add API tokens below.
            </p>
          </div>
          <button
            onClick={onClose}
            className="cursor-pointer rounded-lg p-1.5 text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)]"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="mb-5 space-y-2">
          {sources.map((src) => (
            <div
              key={src.platform}
              className="tp-subtle flex items-center justify-between rounded-xl px-3.5 py-2.5 text-xs"
            >
              <div>
                <div className="font-semibold text-[var(--text-primary)]">{src.platform}</div>
                <div className="text-[var(--text-muted)]">{src.note}</div>
              </div>
              <div className="text-right">
                <span
                  className={`inline-block rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${
                    src.status === "connected"
                      ? "tp-pill-bull"
                      : src.status === "credentials_required"
                        ? "tp-pill-accent"
                        : "tp-pill-bear"
                  }`}
                >
                  {src.status.replace("_", " ")}
                </span>
                <div className="mono mt-0.5 text-[10px] text-[var(--text-muted)]">{src.latency_ms} ms</div>
              </div>
            </div>
          ))}
        </div>

        <div className="space-y-3 border-t border-[var(--border-hairline)] pt-4">
          <div className="text-xs font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
            Optional Zerodha Kite / Groww Official Session Tokens
          </div>
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            <input
              type="text"
              placeholder="Zerodha Kite API Key"
              value={kiteKey}
              onChange={(e) => setKiteKey(e.target.value)}
              className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-2 text-xs outline-none focus:border-[var(--accent)]"
            />
            <input
              type="password"
              placeholder="Zerodha Kite Access Token"
              value={kiteToken}
              onChange={(e) => setKiteToken(e.target.value)}
              className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-2 text-xs outline-none focus:border-[var(--accent)]"
            />
          </div>
          <input
            type="password"
            placeholder="Groww Official Bearer Token (Optional)"
            value={growwToken}
            onChange={(e) => setGrowwToken(e.target.value)}
            className="w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-2 text-xs outline-none focus:border-[var(--accent)]"
          />

          {message && (
            <div className="flex items-center gap-1.5 text-xs font-medium text-[var(--bull)]">
              <CheckCircle2 className="h-4 w-4" />
              {message}
            </div>
          )}

          <div className="flex justify-end gap-2 pt-2">
            <button
              onClick={onClose}
              className="cursor-pointer rounded-lg border border-[var(--border-hairline)] px-4 py-2 text-xs font-semibold text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)]"
            >
              Close
            </button>
            <button
              onClick={handleSave}
              disabled={saving}
              className="cursor-pointer rounded-lg px-4 py-2 text-xs font-semibold text-white transition hover:opacity-90 disabled:opacity-60"
              style={{ backgroundColor: "var(--accent)" }}
            >
              {saving ? "Saving..." : "Apply Session Tokens"}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
