import React, { useEffect, useState } from "react";
import { apiFetch, SystemSettingsPayload } from "../api/client";

export function AdminSettingsPage() {
  const [form, setForm] = useState<SystemSettingsPayload | null>(null);
  const [domainsText, setDomainsText] = useState("");
  const [saving, setSaving] = useState(false);
  const [savedMsg, setSavedMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    apiFetch<SystemSettingsPayload>("/api/admin/settings")
      .then((s) => {
        setForm(s);
        setDomainsText(s.trusted_domains.join(", "));
      })
      .catch((err) => setError(err instanceof Error ? err.message : "Failed to load settings"));
  }, []);

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    if (!form) return;
    setSaving(true);
    setSavedMsg(null);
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
      setSavedMsg("Settings saved and audited.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Save failed");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div style={{ maxWidth: "760px" }}>
      <h1 style={{ fontSize: "1.75rem" }}>System Settings</h1>
      <p style={{ color: "var(--ink-muted)", marginTop: "0.2rem" }}>
        Configure Agent Manager verification thresholds, trusted-domain web allowlist, LLM
        provider, and OCR ingestion defaults.
      </p>

      <hr className="ledger-rule" />
      {error && <p style={{ color: "var(--accent-terracotta)" }}>{error}</p>}

      {form && (
        <form onSubmit={handleSave} className="paper-panel" style={{ display: "grid", gap: "0.95rem" }}>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: "0.85rem" }}>
            <label>
              <span style={{ display: "block", fontSize: "0.84rem", fontWeight: 500, marginBottom: "0.25rem" }}>
                Sufficiency Threshold (0.1 – 0.95)
              </span>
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
              <span style={{ display: "block", fontSize: "0.84rem", fontWeight: 500, marginBottom: "0.25rem" }}>
                Max Investigation Rounds
              </span>
              <input
                type="number"
                min={0}
                max={5}
                className="input-field"
                value={form.max_investigation_rounds}
                onChange={(e) => setForm({ ...form, max_investigation_rounds: Number(e.target.value) })}
              />
            </label>

            <label>
              <span style={{ display: "block", fontSize: "0.84rem", fontWeight: 500, marginBottom: "0.25rem" }}>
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
              <span style={{ display: "block", fontSize: "0.84rem", fontWeight: 500, marginBottom: "0.25rem" }}>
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
              <span style={{ display: "block", fontSize: "0.84rem", fontWeight: 500, marginBottom: "0.25rem" }}>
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
              <span style={{ display: "block", fontSize: "0.84rem", fontWeight: 500, marginBottom: "0.25rem" }}>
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
              <span style={{ display: "block", fontSize: "0.84rem", fontWeight: 500, marginBottom: "0.25rem" }}>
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
            <span style={{ display: "block", fontSize: "0.84rem", fontWeight: 500, marginBottom: "0.25rem" }}>
              Trusted Web Allowlist (comma-separated domains)
            </span>
            <input
              type="text"
              className="input-field"
              value={domainsText}
              onChange={(e) => setDomainsText(e.target.value)}
            />
          </label>

          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <span className="font-mono" style={{ fontSize: "0.78rem", color: "var(--accent-primary)" }}>
              {savedMsg ?? ""}
            </span>
            <button type="submit" className="btn btn-primary" disabled={saving}>
              {saving ? "Saving..." : "Save Settings"}
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
