import React, { useEffect, useState } from "react";
import { RefreshCw, SlidersHorizontal } from "lucide-react";
import { motion, useReducedMotion } from "motion/react";
import { toast } from "sonner";
import { apiFetch, SystemSettingsPayload } from "../api/client";
import { InkButton } from "../components/InkButton";
import { PaperSkeleton } from "../components/PaperSkeleton";
import { StampBadge } from "../components/StampBadge";
import { SPRING_SOFT } from "../styles/motion";

function SettingsDialPreview({ threshold }: { threshold: number }) {
  const reduced = useReducedMotion();
  const clamped = Math.max(0.1, Math.min(0.95, threshold));
  const radius = 34;
  const circum = Math.PI * radius;
  const fillLen = clamped * circum;

  const stance =
    clamped >= 0.8
      ? "Strict — triggers investigation loops readily"
      : clamped >= 0.55
      ? "Balanced — answers strong citations, loops weak ones"
      : "Permissive — accepts partial context with fewer retries";

  return (
    <div
      style={{
        display: "flex",
        alignItems: "center",
        gap: "1rem",
        padding: "0.75rem 0.9rem",
        background: "var(--bg-inset)",
        border: "1px solid var(--border-hairline)",
        borderRadius: "4px",
      }}
    >
      <svg width="84" height="52" viewBox="0 0 84 52" aria-label={`Threshold dial preview ${Math.round(clamped * 100)}%`}>
        <path
          d="M 8 44 A 34 34 0 0 1 76 44"
          fill="none"
          stroke="var(--border-hairline)"
          strokeWidth="6"
          strokeLinecap="round"
        />
        <motion.path
          d="M 8 44 A 34 34 0 0 1 76 44"
          fill="none"
          stroke={clamped >= 0.75 ? "var(--accent-primary)" : clamped >= 0.5 ? "var(--accent-gold)" : "var(--accent-terracotta)"}
          strokeWidth="6"
          strokeLinecap="round"
          strokeDasharray={`${circum} ${circum}`}
          initial={false}
          animate={{ strokeDashoffset: circum - fillLen }}
          transition={reduced ? { duration: 0.1 } : SPRING_SOFT}
        />
        <text
          x="42"
          y="41"
          textAnchor="middle"
          fontSize="12"
          fontWeight="700"
          className="font-mono"
          fill="var(--ink-primary)"
        >
          {clamped.toFixed(2)}
        </text>
      </svg>
      <div style={{ flex: 1 }}>
        <div className="font-mono" style={{ fontSize: "0.72rem", color: "var(--ink-muted)", textTransform: "uppercase" }}>
          Live Verification Gate Preview
        </div>
        <div style={{ fontSize: "0.84rem", marginTop: "0.18rem" }}>{stance}</div>
      </div>
    </div>
  );
}

export function AdminSettingsPage() {
  const [form, setForm] = useState<SystemSettingsPayload | null>(null);
  const [domainsText, setDomainsText] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [appliedAt, setAppliedAt] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function loadSettings() {
    setLoading(true);
    setError(null);
    try {
      const s = await apiFetch<SystemSettingsPayload>("/api/admin/settings");
      setForm(s);
      setDomainsText(s.trusted_domains.join(", "));
    } catch {
      setError("Could not load system settings right now.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadSettings();
  }, []);

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    if (!form) return;
    setSaving(true);
    setAppliedAt(null);
    setError(null);
    try {
      const payload: SystemSettingsPayload = {
        ...form,
        trusted_domains: domainsText
          .split(",")
          .map((d) => d.trim().toLowerCase())
          .filter(Boolean),
      };
      const updated = await apiFetch<SystemSettingsPayload>("/api/admin/settings", {
        method: "PUT",
        body: JSON.stringify(payload),
      });
      setForm(updated);
      setDomainsText(updated.trusted_domains.join(", "));
      setAppliedAt(new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }));
      toast.success("System settings saved and audited");
    } catch {
      setError("Unable to apply changes right now. Please verify values and retry.");
      toast.error("Failed to save system settings");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div style={{ maxWidth: "780px" }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "0.75rem", flexWrap: "wrap" }}>
        <div>
          <h1 style={{ fontSize: "1.75rem", display: "flex", alignItems: "center", gap: "0.5rem" }}>
            <SlidersHorizontal size={21} aria-hidden="true" style={{ color: "var(--accent-primary)" }} />
            <span>System Settings</span>
          </h1>
          <p style={{ color: "var(--ink-muted)", marginTop: "0.2rem" }}>
            Configure Agent Manager verification thresholds, trusted-domain web allowlist, LLM
            provider, and OCR ingestion defaults.
          </p>
        </div>
        {appliedAt && <StampBadge label={`APPLIED · ${appliedAt}`} variant="verified" />}
      </div>

      <hr className="ledger-rule" />

      {loading && <PaperSkeleton lines={6} />}

      {!loading && error && (
        <div
          className="paper-panel"
          role="alert"
          style={{
            borderColor: "var(--accent-terracotta)",
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            gap: "0.75rem",
            flexWrap: "wrap",
            marginBottom: "1rem",
          }}
        >
          <span style={{ color: "var(--accent-terracotta)" }}>{error}</span>
          <InkButton type="button" onClick={loadSettings}>
            <RefreshCw size={14} aria-hidden="true" />
            Retry
          </InkButton>
        </div>
      )}

      {!loading && form && (
        <form onSubmit={handleSave} className="paper-panel" style={{ display: "grid", gap: "1rem" }}>
          <SettingsDialPreview threshold={form.sufficiency_threshold} />

          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(230px, 1fr))", gap: "0.9rem" }}>
            <label>
              <span style={{ display: "flex", justifyContent: "space-between", fontSize: "0.84rem", fontWeight: 500, marginBottom: "0.3rem" }}>
                <span>Sufficiency Threshold (0.1 – 0.95)</span>
                <span className="font-mono" style={{ color: "var(--accent-primary)" }}>
                  {form.sufficiency_threshold.toFixed(2)}
                </span>
              </span>
              <input
                type="range"
                step="0.05"
                min={0.1}
                max={0.95}
                value={form.sufficiency_threshold}
                onChange={(e) => setForm({ ...form, sufficiency_threshold: Number(e.target.value) })}
                style={{ width: "100%", accentColor: "var(--accent-primary)", marginBottom: "0.35rem" }}
              />
              <input
                type="number"
                step="0.05"
                min={0.1}
                max={0.95}
                className="input-field"
                value={form.sufficiency_threshold}
                onChange={(e) => setForm({ ...form, sufficiency_threshold: Number(e.target.value) })}
              />
            </label>

            <label>
              <span style={{ display: "block", fontSize: "0.84rem", fontWeight: 500, marginBottom: "0.3rem" }}>
                Max Investigation Rounds (0 – 5)
              </span>
              <input
                type="number"
                min={0}
                max={5}
                className="input-field"
                value={form.max_investigation_rounds}
                onChange={(e) => setForm({ ...form, max_investigation_rounds: Number(e.target.value) })}
              />
              <span className="font-mono" style={{ display: "block", marginTop: "0.3rem", fontSize: "0.72rem", color: "var(--ink-muted)" }}>
                Re-queries the policy shelf when verification stays below {form.sufficiency_threshold.toFixed(2)}
              </span>
            </label>

            <label>
              <span style={{ display: "block", fontSize: "0.84rem", fontWeight: 500, marginBottom: "0.3rem" }}>
                LLM Provider
              </span>
              <select
                className="input-field"
                value={form.llm_provider}
                onChange={(e) => setForm({ ...form, llm_provider: e.target.value })}
              >
                <option value="groq">Groq (llama-3.3-70b-versatile)</option>
                <option value="gemini">Google Gemini</option>
              </select>
            </label>

            <label>
              <span style={{ display: "block", fontSize: "0.84rem", fontWeight: 500, marginBottom: "0.3rem" }}>
                OCR Minimum Chars / Page
              </span>
              <input
                type="number"
                min={0}
                max={500}
                className="input-field"
                value={form.ocr_min_chars_per_page}
                onChange={(e) => setForm({ ...form, ocr_min_chars_per_page: Number(e.target.value) })}
              />
            </label>

            <label>
              <span style={{ display: "block", fontSize: "0.84rem", fontWeight: 500, marginBottom: "0.3rem" }}>
                OCR Render DPI
              </span>
              <input
                type="number"
                min={72}
                max={600}
                className="input-field"
                value={form.ocr_dpi}
                onChange={(e) => setForm({ ...form, ocr_dpi: Number(e.target.value) })}
              />
            </label>

            <label>
              <span style={{ display: "block", fontSize: "0.84rem", fontWeight: 500, marginBottom: "0.3rem" }}>
                OCR Language
              </span>
              <input
                type="text"
                className="input-field"
                value={form.ocr_language}
                onChange={(e) => setForm({ ...form, ocr_language: e.target.value })}
              />
            </label>

            <label>
              <span style={{ display: "block", fontSize: "0.84rem", fontWeight: 500, marginBottom: "0.3rem" }}>
                OCR Low-Confidence Warning (%)
              </span>
              <input
                type="number"
                min={10}
                max={99}
                className="input-field"
                value={form.ocr_low_confidence_threshold}
                onChange={(e) =>
                  setForm({ ...form, ocr_low_confidence_threshold: Number(e.target.value) })
                }
              />
            </label>
          </div>

          <label>
            <span style={{ display: "block", fontSize: "0.84rem", fontWeight: 500, marginBottom: "0.3rem" }}>
              Trusted Web Allowlist (comma-separated domains)
            </span>
            <input
              type="text"
              className="input-field"
              value={domainsText}
              onChange={(e) => setDomainsText(e.target.value)}
            />
          </label>

          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "0.75rem", flexWrap: "wrap" }}>
            <span className="font-mono" style={{ fontSize: "0.76rem", color: "var(--ink-muted)" }}>
              Changes apply immediately and are logged in the Audit Log.
            </span>
            <InkButton variant="primary" type="submit" disabled={saving}>
              {saving ? "Applying..." : "Save Settings"}
            </InkButton>
          </div>
        </form>
      )}
    </div>
  );
}
