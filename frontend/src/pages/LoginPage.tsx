import React, { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { apiFetch, DemoAccount } from "../api/client";
import { useAuth } from "../context/AuthContext";
import { StampBadge } from "../components/StampBadge";

export function LoginPage() {
  const { login, user } = useAuth();
  const navigate = useNavigate();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [demoAccounts, setDemoAccounts] = useState<DemoAccount[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (user) {
      navigate("/desk", { replace: true });
    }
  }, [user, navigate]);

  useEffect(() => {
    apiFetch<DemoAccount[]>("/api/auth/demo-accounts")
      .then(setDemoAccounts)
      .catch(() => setDemoAccounts([]));
  }, []);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      await login(email, password);
      navigate("/desk", { replace: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Sign-in failed");
    } finally {
      setSubmitting(false);
    }
  }

  function applyDemoAccount(acc: DemoAccount) {
    setEmail(acc.email);
    setPassword(acc.password);
    setError(null);
  }

  return (
    <div
      style={{
        minHeight: "100vh",
        display: "flex",
        flexDirection: "column",
        justifyContent: "space-between",
        padding: "2rem 1.5rem 1rem",
      }}
    >
      <div
        style={{
          maxWidth: "880px",
          width: "100%",
          margin: "2.5rem auto",
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(300px, 1fr))",
          gap: "2.25rem",
          alignItems: "start",
        }}
      >
        {/* Left column: Editorial intro */}
        <div>
          <StampBadge label="SYNTHETIC DATA · KESTREL SYSTEMS" variant="verified" />
          <h1 style={{ fontSize: "2.4rem", marginTop: "0.9rem", lineHeight: 1.15 }}>
            HR SAGE
          </h1>
          <p style={{ color: "var(--ink-muted)", fontSize: "1.05rem", marginTop: "0.6rem" }}>
            Enterprise HR Copilot for <strong>Kestrel Systems Pvt. Ltd.</strong> — policy-aware
            retrieval that verifies effective dates, OCR confidence, and conflicts before answering.
          </p>

          <hr className="ledger-rule" />

          <div style={{ fontSize: "0.88rem", color: "var(--ink-muted)" }}>
            <div style={{ fontWeight: 600, color: "var(--ink-primary)", marginBottom: "0.45rem" }}>
              Demo accounts (click a chip to fill credentials)
            </div>
            <div style={{ display: "flex", flexDirection: "column", gap: "0.5rem" }}>
              {demoAccounts.map((acc) => (
                <button
                  key={acc.email}
                  type="button"
                  onClick={() => applyDemoAccount(acc)}
                  className="btn"
                  style={{
                    justifyContent: "space-between",
                    textAlign: "left",
                    padding: "0.6rem 0.8rem",
                  }}
                >
                  <div>
                    <div style={{ fontWeight: 600, fontSize: "0.88rem" }}>{acc.label}</div>
                    <div className="font-mono" style={{ fontSize: "0.74rem", color: "var(--ink-muted)" }}>
                      {acc.email} · {acc.password}
                    </div>
                  </div>
                  <span className="font-mono" style={{ fontSize: "0.72rem", color: "var(--accent-primary)" }}>
                    {acc.role.toUpperCase()}
                  </span>
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Right column: Sign-in ledger card */}
        <div className="paper-panel" style={{ padding: "1.6rem" }}>
          <h2 style={{ fontSize: "1.35rem", marginBottom: "0.25rem" }}>Sign in to your desk</h2>
          <p style={{ fontSize: "0.86rem", color: "var(--ink-muted)", marginTop: 0 }}>
            Access is enforced server-side by role and employment type.
          </p>

          <form onSubmit={handleSubmit} style={{ display: "flex", flexDirection: "column", gap: "0.9rem", marginTop: "1rem" }}>
            <div>
              <label htmlFor="login-email" style={{ display: "block", fontSize: "0.85rem", fontWeight: 500, marginBottom: "0.3rem" }}>
                Work Email
              </label>
              <input
                id="login-email"
                type="email"
                required
                className="input-field"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="name@kestrel.demo"
              />
            </div>

            <div>
              <label htmlFor="login-password" style={{ display: "block", fontSize: "0.85rem", fontWeight: 500, marginBottom: "0.3rem" }}>
                Password
              </label>
              <input
                id="login-password"
                type="password"
                required
                className="input-field"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Enter password"
              />
            </div>

            {error && (
              <div
                role="alert"
                style={{
                  padding: "0.6rem 0.75rem",
                  border: "1px solid var(--accent-terracotta)",
                  color: "var(--accent-terracotta)",
                  fontSize: "0.86rem",
                  borderRadius: "var(--radius-sm)",
                }}
              >
                {error}
              </div>
            )}

            <button type="submit" className="btn btn-primary" disabled={submitting} style={{ justifyContent: "center" }}>
              {submitting ? "Signing in..." : "Open HR Desk"}
            </button>
          </form>

          <div style={{ marginTop: "1rem", fontSize: "0.82rem", color: "var(--ink-muted)" }}>
            <Link to="/about">Read system scope &amp; limitations</Link>
          </div>
        </div>
      </div>

      <footer className="desk-footer" style={{ gridColumn: "auto", maxWidth: "880px", width: "100%", margin: "0 auto" }}>
        <span>
          <strong>Limitation:</strong> The assistant supports HR decisions. It does not replace HR
          approval or legal interpretation.
        </span>
        <span className="font-mono">Demo uses synthetic data and mock HR actions.</span>
      </footer>
    </div>
  );
}
