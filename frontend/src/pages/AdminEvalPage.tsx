import { useState } from "react";
import { apiFetch, getStoredToken } from "../api/client";
import { StampBadge } from "../components/StampBadge";

interface EvalCaseResult {
  id: string;
  category: string;
  question: string;
  expected_decision: string;
  actual_decision: string;
  citation_ok: boolean;
  content_ok: boolean;
  hallucinated: boolean;
  passed: boolean;
  latency_ms: number;
  cited_sources: string[];
}

interface EvalReport {
  total_cases: number;
  passed_cases: number;
  pass_rate: number;
  metrics: {
    citation_accuracy: number;
    correct_abstain_rate: number;
    hallucination_rate: number;
    clarification_rate: number;
    avg_latency_ms: number;
  };
  results: EvalCaseResult[];
}

export function AdminEvalPage() {
  const [report, setReport] = useState<EvalReport | null>(null);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleRunEval() {
    setRunning(true);
    setError(null);
    try {
      const res = await apiFetch<EvalReport>("/api/admin/eval/run", { method: "POST" });
      setReport(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Evaluation failed");
    } finally {
      setRunning(false);
    }
  }

  async function handleExportCsv() {
    const apiBase = import.meta.env.VITE_API_BASE_URL ?? "http://localhost:8000";
    const token = getStoredToken();
    const res = await fetch(`${apiBase}/api/admin/eval/export.csv`, {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    });
    const text = await res.text();
    const blob = new Blob([text], { type: "text/csv" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "hr-sage-eval-results.csv";
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", flexWrap: "wrap", gap: "0.75rem" }}>
        <div>
          <h1 style={{ fontSize: "1.75rem" }}>Evaluation Suite</h1>
          <p style={{ color: "var(--ink-muted)", marginTop: "0.2rem" }}>
            Runs <code>eval/test_cases.json</code> across Answerable, Unanswerable, Outdated,
            Conflicting, and Clarification cases.
          </p>
        </div>
        <div style={{ display: "flex", gap: "0.5rem" }}>
          <button type="button" className="btn btn-primary" disabled={running} onClick={handleRunEval}>
            {running ? "Running 26 cases..." : "Run Evaluation Suite"}
          </button>
          <button type="button" className="btn" disabled={running} onClick={handleExportCsv}>
            Export CSV
          </button>
        </div>
      </div>

      <hr className="ledger-rule" />
      {error && <p style={{ color: "var(--accent-terracotta)" }}>{error}</p>}

      {!report && !running && (
        <div className="paper-panel">
          <p style={{ margin: 0, color: "var(--ink-muted)" }}>
            Click <strong>Run Evaluation Suite</strong> to measure citation accuracy, correct-abstain
            rate, hallucination rate, clarification rate, and average latency.
          </p>
        </div>
      )}

      {report && (
        <>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(165px, 1fr))", gap: "0.85rem", marginBottom: "1.25rem" }}>
            <div className="paper-panel">
              <div className="font-mono" style={{ fontSize: "0.72rem", color: "var(--ink-muted)" }}>PASS RATE</div>
              <div style={{ fontSize: "1.8rem", fontFamily: "var(--font-serif)", fontWeight: 600 }}>
                {report.passed_cases}/{report.total_cases} ({Math.round(report.pass_rate * 100)}%)
              </div>
            </div>
            <div className="paper-panel">
              <div className="font-mono" style={{ fontSize: "0.72rem", color: "var(--ink-muted)" }}>CITATION ACCURACY</div>
              <div style={{ fontSize: "1.8rem", fontFamily: "var(--font-serif)", fontWeight: 600, color: "var(--accent-primary)" }}>
                {Math.round(report.metrics.citation_accuracy * 100)}%
              </div>
            </div>
            <div className="paper-panel">
              <div className="font-mono" style={{ fontSize: "0.72rem", color: "var(--ink-muted)" }}>CORRECT ABSTAIN</div>
              <div style={{ fontSize: "1.8rem", fontFamily: "var(--font-serif)", fontWeight: 600 }}>
                {Math.round(report.metrics.correct_abstain_rate * 100)}%
              </div>
            </div>
            <div className="paper-panel">
              <div className="font-mono" style={{ fontSize: "0.72rem", color: "var(--ink-muted)" }}>HALLUCINATION RATE</div>
              <div style={{ fontSize: "1.8rem", fontFamily: "var(--font-serif)", fontWeight: 600, color: report.metrics.hallucination_rate > 0 ? "var(--accent-terracotta)" : "var(--accent-primary)" }}>
                {Math.round(report.metrics.hallucination_rate * 100)}%
              </div>
            </div>
            <div className="paper-panel">
              <div className="font-mono" style={{ fontSize: "0.72rem", color: "var(--ink-muted)" }}>CLARIFICATION RATE</div>
              <div style={{ fontSize: "1.8rem", fontFamily: "var(--font-serif)", fontWeight: 600 }}>
                {Math.round(report.metrics.clarification_rate * 100)}%
              </div>
            </div>
            <div className="paper-panel">
              <div className="font-mono" style={{ fontSize: "0.72rem", color: "var(--ink-muted)" }}>AVG LATENCY</div>
              <div style={{ fontSize: "1.8rem", fontFamily: "var(--font-serif)", fontWeight: 600 }}>
                {report.metrics.avg_latency_ms} ms
              </div>
            </div>
          </div>

          <div className="paper-panel" style={{ overflowX: "auto" }}>
            <table style={{ width: "100%", borderCollapse: "collapse", textAlign: "left", fontSize: "0.86rem" }}>
              <thead>
                <tr style={{ borderBottom: "1px solid var(--border-hairline)" }}>
                  <th style={{ padding: "0.45rem" }}>ID</th>
                  <th style={{ padding: "0.45rem" }}>Category</th>
                  <th style={{ padding: "0.45rem" }}>Question</th>
                  <th style={{ padding: "0.45rem" }}>Expected</th>
                  <th style={{ padding: "0.45rem" }}>Actual</th>
                  <th style={{ padding: "0.45rem" }}>Latency</th>
                  <th style={{ padding: "0.45rem" }}>Result</th>
                </tr>
              </thead>
              <tbody>
                {report.results.map((r) => (
                  <tr key={r.id} style={{ borderBottom: "1px dashed var(--border-hairline)" }}>
                    <td className="font-mono" style={{ padding: "0.45rem", fontWeight: 600 }}>{r.id}</td>
                    <td className="font-mono" style={{ padding: "0.45rem" }}>{r.category}</td>
                    <td style={{ padding: "0.45rem" }}>{r.question}</td>
                    <td className="font-mono" style={{ padding: "0.45rem" }}>{r.expected_decision}</td>
                    <td className="font-mono" style={{ padding: "0.45rem" }}>{r.actual_decision}</td>
                    <td className="font-mono" style={{ padding: "0.45rem" }}>{r.latency_ms} ms</td>
                    <td style={{ padding: "0.45rem" }}>
                      <StampBadge
                        label={r.passed ? "PASS" : "FAIL"}
                        variant={r.passed ? "verified" : "escalated"}
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}
