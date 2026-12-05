import { useState } from "react";
import { motion, useReducedMotion } from "motion/react";
import { Download, Play, X } from "lucide-react";
import { apiFetch, getStoredToken } from "../api/client";
import { showStampToast } from "../context/UiContext";
import { InkButton } from "../components/InkButton";
import { NumberTicker } from "../components/NumberTicker";
import { PaperSkeleton } from "../components/PaperSkeleton";
import { StampBadge } from "../components/StampBadge";
import { SPRING_SNAPPY } from "../styles/motion";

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
  const [categoryFilter, setCategoryFilter] = useState<string>("all");
  const [selectedCase, setSelectedCase] = useState<EvalCaseResult | null>(null);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const reduced = useReducedMotion();

  async function handleRunEval() {
    setRunning(true);
    setError(null);
    setSelectedCase(null);
    try {
      const res = await apiFetch<EvalReport>("/api/admin/eval/run", { method: "POST" });
      setReport(res);
      showStampToast(
        "EVAL COMPLETE",
        res.pass_rate >= 0.85 ? "verified" : "clarify",
        `${res.passed_cases}/${res.total_cases} passed (${Math.round(res.pass_rate * 100)}%)`
      );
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

  const categories = ["all", "answerable", "unanswerable", "outdated", "conflicting", "clarification"];
  const visibleRows = (report?.results ?? []).filter(
    (r) => categoryFilter === "all" || r.category === categoryFilter
  );

  const ringCirc = 2 * Math.PI * 26;
  const ringOffset = report ? ringCirc * (1 - report.pass_rate) : ringCirc;

  return (
    <div>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", flexWrap: "wrap", gap: "0.75rem" }}>
        <div>
          <h1 style={{ fontSize: "1.75rem" }}>Evaluation Departure Board</h1>
          <p style={{ color: "var(--ink-muted)", marginTop: "0.2rem" }}>
            Executes <code>eval/test_cases.json</code> across Answerable, Unanswerable, Outdated, Conflicting, and Clarification suites.
          </p>
        </div>
        <div style={{ display: "flex", gap: "0.5rem", flexWrap: "wrap" }}>
          <InkButton type="button" variant="primary" magnetic disabled={running} onClick={handleRunEval}>
            <Play size={14} />
            <span>{running ? "Running 26 cases..." : "Run Evaluation Suite"}</span>
          </InkButton>
          <button type="button" className="btn" disabled={running} onClick={handleExportCsv}>
            <Download size={14} />
            <span>Export CSV</span>
          </button>
        </div>
      </div>

      <hr className="ledger-rule" />

      {error && (
        <div role="alert" className="paper-panel" style={{ borderLeft: "3px solid var(--accent-terracotta)", marginBottom: "1rem" }}>
          <p style={{ color: "var(--accent-terracotta)", margin: 0 }}>{error}</p>
          <button type="button" className="btn" style={{ marginTop: "0.5rem" }} onClick={handleRunEval}>
            Retry
          </button>
        </div>
      )}

      {running && <PaperSkeleton lines={6} />}

      {!report && !running && !error && (
        <div className="paper-panel">
          <p style={{ margin: 0, color: "var(--ink-muted)" }}>
            Click <strong>Run Evaluation Suite</strong> to watch departure-board results flip in with citation accuracy, abstain rate, hallucination rate, and latency.
          </p>
        </div>
      )}

      {report && !running && (
        <>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(170px, 1fr))", gap: "0.85rem", marginBottom: "1.2rem" }}>
            <div className="paper-panel" style={{ display: "flex", alignItems: "center", gap: "0.75rem" }}>
              <svg width="64" height="64" viewBox="0 0 64 64" aria-label="Pass rate progress ring">
                <circle cx="32" cy="32" r="26" fill="none" stroke="var(--border-hairline)" strokeWidth="6" />
                <motion.circle
                  cx="32"
                  cy="32"
                  r="26"
                  fill="none"
                  stroke="var(--accent-primary)"
                  strokeWidth="6"
                  strokeLinecap="round"
                  strokeDasharray={ringCirc}
                  initial={{ strokeDashoffset: ringCirc }}
                  animate={{ strokeDashoffset: ringOffset }}
                  transition={{ duration: 0.7 }}
                  transform="rotate(-90 32 32)"
                />
              </svg>
              <div>
                <div className="font-mono" style={{ fontSize: "0.7rem", color: "var(--ink-muted)" }}>PASS RATE</div>
                <div style={{ fontSize: "1.55rem", fontFamily: "var(--font-serif)", fontWeight: 600 }}>
                  <NumberTicker value={Math.round(report.pass_rate * 100)} suffix="%" />
                </div>
                <div className="font-mono" style={{ fontSize: "0.7rem", color: "var(--ink-muted)" }}>
                  {report.passed_cases}/{report.total_cases} cases
                </div>
              </div>
            </div>

            <div className="paper-panel">
              <div className="font-mono" style={{ fontSize: "0.72rem", color: "var(--ink-muted)" }}>CITATION ACCURACY</div>
              <div style={{ fontSize: "1.8rem", fontFamily: "var(--font-serif)", fontWeight: 600, color: "var(--accent-primary)" }}>
                <NumberTicker value={Math.round(report.metrics.citation_accuracy * 100)} suffix="%" />
              </div>
            </div>
            <div className="paper-panel">
              <div className="font-mono" style={{ fontSize: "0.72rem", color: "var(--ink-muted)" }}>CORRECT ABSTAIN</div>
              <div style={{ fontSize: "1.8rem", fontFamily: "var(--font-serif)", fontWeight: 600 }}>
                <NumberTicker value={Math.round(report.metrics.correct_abstain_rate * 100)} suffix="%" />
              </div>
            </div>
            <div className="paper-panel">
              <div className="font-mono" style={{ fontSize: "0.72rem", color: "var(--ink-muted)" }}>HALLUCINATION RATE</div>
              <div style={{ fontSize: "1.8rem", fontFamily: "var(--font-serif)", fontWeight: 600, color: report.metrics.hallucination_rate > 0 ? "var(--accent-terracotta)" : "var(--accent-primary)" }}>
                <NumberTicker value={Math.round(report.metrics.hallucination_rate * 100)} suffix="%" />
              </div>
            </div>
            <div className="paper-panel">
              <div className="font-mono" style={{ fontSize: "0.72rem", color: "var(--ink-muted)" }}>AVG LATENCY</div>
              <div style={{ fontSize: "1.8rem", fontFamily: "var(--font-serif)", fontWeight: 600 }}>
                <NumberTicker value={report.metrics.avg_latency_ms} suffix=" ms" decimals={1} />
              </div>
            </div>
          </div>

          {/* Category filter chips */}
          <div style={{ display: "flex", gap: "0.4rem", flexWrap: "wrap", marginBottom: "0.85rem" }}>
            {categories.map((cat) => (
              <button
                key={cat}
                type="button"
                className={`btn${categoryFilter === cat ? " btn-primary" : ""}`}
                style={{ padding: "0.24rem 0.6rem", fontSize: "0.76rem" }}
                onClick={() => setCategoryFilter(cat)}
              >
                {cat}
              </button>
            ))}
          </div>

          {/* Split-flap departure-board table */}
          <div className="paper-panel" style={{ overflowX: "auto" }}>
            <table style={{ width: "100%", borderCollapse: "collapse", textAlign: "left", fontSize: "0.85rem" }}>
              <thead>
                <tr style={{ borderBottom: "1px solid var(--border-hairline)" }}>
                  <th style={{ padding: "0.45rem" }}>ID</th>
                  <th style={{ padding: "0.45rem" }}>Category</th>
                  <th style={{ padding: "0.45rem" }}>Question</th>
                  <th style={{ padding: "0.45rem" }}>Expected</th>
                  <th style={{ padding: "0.45rem" }}>Actual</th>
                  <th style={{ padding: "0.45rem" }}>Latency</th>
                  <th style={{ padding: "0.45rem" }}>Status</th>
                </tr>
              </thead>
              <tbody>
                {visibleRows.map((r, idx) => (
                  <motion.tr
                    key={r.id}
                    initial={reduced ? { opacity: 0 } : { opacity: 0, rotateX: -75 }}
                    animate={{ opacity: 1, rotateX: 0 }}
                    transition={{ ...SPRING_SNAPPY, delay: Math.min(idx * 0.025, 0.35) }}
                    onClick={() => setSelectedCase(r)}
                    style={{
                      borderBottom: "1px dashed var(--border-hairline)",
                      cursor: "pointer",
                      transformOrigin: "top center",
                    }}
                  >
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
                        slam={false}
                      />
                    </td>
                  </motion.tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}

      {selectedCase && (
        <div
          className="cmdk-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label={`Case ${selectedCase.id} Details`}
          style={{ alignItems: "center" }}
          onClick={() => setSelectedCase(null)}
        >
          <div className="paper-panel" style={{ maxWidth: "560px", width: "100%", padding: "1.35rem" }} onClick={(e) => e.stopPropagation()}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <h2 style={{ fontSize: "1.2rem" }}>Case {selectedCase.id}</h2>
              <button type="button" className="btn" onClick={() => setSelectedCase(null)}>
                <X size={14} />
              </button>
            </div>
            <p style={{ fontWeight: 600, marginTop: "0.65rem" }}>{selectedCase.question}</p>
            <div className="font-mono" style={{ fontSize: "0.8rem", color: "var(--ink-muted)" }}>
              Category: {selectedCase.category} · Expected: {selectedCase.expected_decision} · Actual: {selectedCase.actual_decision} · {selectedCase.latency_ms} ms
            </div>
            <div style={{ marginTop: "0.75rem" }}>
              <div className="font-mono" style={{ fontSize: "0.72rem", color: "var(--ink-muted)" }}>CITED SOURCES</div>
              <ul style={{ margin: "0.35rem 0 0", paddingLeft: "1.2rem", fontSize: "0.86rem" }}>
                {selectedCase.cited_sources.length === 0 ? (
                  <li>None (abstained/clarified)</li>
                ) : (
                  selectedCase.cited_sources.map((src, i) => <li key={i}>{src}</li>)
                )}
              </ul>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
