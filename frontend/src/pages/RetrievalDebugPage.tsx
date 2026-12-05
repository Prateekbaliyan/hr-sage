import React, { useState } from "react";
import { Compass, RefreshCw } from "lucide-react";
import { apiFetch, RetrievalDebugResponse } from "../api/client";
import { InkButton } from "../components/InkButton";
import { PaperSkeleton } from "../components/PaperSkeleton";
import { StampBadge } from "../components/StampBadge";

const SAMPLE_QUERIES = [
  "What is the airport cab reimbursement cap?",
  "How does annual shutdown impact accrued PTO?",
  "Ergonomic chair stipend reimbursement rules",
];

export function RetrievalDebugPage() {
  const [query, setQuery] = useState("What is the airport cab reimbursement cap?");
  const [domain, setDomain] = useState("");
  const [includeSuperseded, setIncludeSuperseded] = useState(false);
  const [topK, setTopK] = useState(6);
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<RetrievalDebugResponse | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function runSearch(overrideIncludeSuperseded?: boolean) {
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch<RetrievalDebugResponse>("/api/debug/retrieve", {
        method: "POST",
        body: JSON.stringify({
          query,
          domain: domain || null,
          include_superseded: overrideIncludeSuperseded ?? includeSuperseded,
          top_k: topK,
        }),
      });
      setResult(res);
    } catch {
      setError("Retrieval search could not complete right now. Please try again.");
    } finally {
      setLoading(false);
    }
  }

  async function handleSearch(e: React.FormEvent) {
    e.preventDefault();
    await runSearch();
  }

  return (
    <div>
      <h1 style={{ fontSize: "1.75rem", display: "flex", alignItems: "center", gap: "0.5rem" }}>
        <Compass size={21} aria-hidden="true" style={{ color: "var(--accent-primary)" }} />
        <span>Retrieval Debug</span>
      </h1>
      <p style={{ color: "var(--ink-muted)", marginTop: "0.2rem" }}>
        Inspect hybrid BM25 + Chroma semantic passages merged with Reciprocal Rank Fusion (RRF),
        filtered by your account&apos;s RBAC access level.
      </p>

      <hr className="ledger-rule" />

      <form onSubmit={handleSearch} className="paper-panel" style={{ marginBottom: "1.35rem" }}>
        <div style={{ display: "flex", flexWrap: "wrap", gap: "0.75rem", alignItems: "end" }}>
          <div style={{ flex: "1 1 320px" }}>
            <label style={{ display: "block", fontSize: "0.82rem", fontWeight: 500, marginBottom: "0.25rem" }}>
              Query
            </label>
            <input
              type="text"
              required
              className="input-field"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Ask about leave, airport cab cap, chair stipend, shutdown..."
            />
          </div>
          <div>
            <label style={{ display: "block", fontSize: "0.82rem", fontWeight: 500, marginBottom: "0.25rem" }}>
              Domain
            </label>
            <select className="input-field" value={domain} onChange={(e) => setDomain(e.target.value)}>
              <option value="">All Domains</option>
              <option value="leave_attendance">Leave &amp; Attendance</option>
              <option value="benefits_reimbursement">Benefits &amp; Reimbursement</option>
              <option value="onboarding">Onboarding</option>
              <option value="company_procedures">Company Procedures</option>
            </select>
          </div>
          <div>
            <label style={{ display: "block", fontSize: "0.82rem", fontWeight: 500, marginBottom: "0.25rem" }}>
              Top K
            </label>
            <input
              type="number"
              min={1}
              max={15}
              className="input-field"
              style={{ width: "80px" }}
              value={topK}
              onChange={(e) => setTopK(Number(e.target.value))}
            />
          </div>
          <InkButton variant="primary" type="submit" disabled={loading}>
            {loading ? "Searching..." : "Run Hybrid Search"}
          </InkButton>
        </div>

        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "0.65rem", marginTop: "0.75rem" }}>
          <label style={{ display: "inline-flex", alignItems: "center", gap: "0.4rem", fontSize: "0.84rem" }}>
            <input
              type="checkbox"
              checked={includeSuperseded}
              onChange={(e) => setIncludeSuperseded(e.target.checked)}
            />
            Include superseded versions (active versions still receive RRF preference)
          </label>
          <div style={{ display: "flex", gap: "0.35rem", flexWrap: "wrap" }}>
            {SAMPLE_QUERIES.map((sq) => (
              <button
                key={sq}
                type="button"
                className="btn"
                style={{ fontSize: "0.73rem", padding: "0.18rem 0.5rem" }}
                onClick={() => setQuery(sq)}
              >
                {sq}
              </button>
            ))}
          </div>
        </div>
      </form>

      {error && (
        <div
          className="paper-panel"
          role="alert"
          style={{
            borderColor: "var(--accent-terracotta)",
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            gap: "0.75rem",
            marginBottom: "1rem",
          }}
        >
          <span style={{ color: "var(--accent-terracotta)" }}>{error}</span>
          <InkButton type="button" onClick={() => runSearch()}>
            <RefreshCw size={14} aria-hidden="true" />
            Retry
          </InkButton>
        </div>
      )}

      {loading && <PaperSkeleton lines={5} />}

      {!loading && !result && !error && (
        <div className="paper-panel" style={{ padding: "1.4rem", textAlign: "center" }}>
          <p style={{ color: "var(--ink-muted)", marginBottom: "0.75rem" }}>
            Enter a question or pick one of the preset queries above to inspect raw BM25, vector, and RRF scores.
          </p>
          <InkButton variant="primary" type="button" onClick={() => runSearch()}>
            Run Sample Query
          </InkButton>
        </div>
      )}

      {!loading && result && result.hits.length === 0 && (
        <div className="paper-panel" style={{ padding: "1.4rem", textAlign: "center" }}>
          <p style={{ color: "var(--ink-muted)", marginBottom: "0.75rem" }}>
            No policy chunks matched &ldquo;{result.query}&rdquo; in {domain || "all domains"}.
          </p>
          <button
            type="button"
            className="btn"
            onClick={() => {
              setDomain("");
              setIncludeSuperseded(true);
              runSearch(true);
            }}
          >
            Search All Domains + Superseded
          </button>
        </div>
      )}

      {!loading && result && result.hits.length > 0 && (
        <div style={{ display: "flex", flexDirection: "column", gap: "0.85rem" }}>
          <div className="font-mono" style={{ fontSize: "0.8rem", color: "var(--ink-muted)" }}>
            Returned {result.total_hits} passages for &ldquo;{result.query}&rdquo;
          </div>
          {result.hits.map((hit, idx) => (
            <article key={hit.chunk_id} className="paper-panel">
              <div style={{ display: "flex", justifyContent: "space-between", flexWrap: "wrap", gap: "0.5rem" }}>
                <div>
                  <span className="font-mono" style={{ fontWeight: 600, color: "var(--accent-primary)" }}>
                    #{idx + 1}
                  </span>{" "}
                  <strong>{hit.metadata.document_title}</strong> ({hit.metadata.version})
                  <div className="font-mono" style={{ fontSize: "0.75rem", color: "var(--ink-muted)", marginTop: "0.15rem" }}>
                    {hit.metadata.section} · p.{hit.metadata.page} · eff. {hit.metadata.effective_date} · access: {hit.metadata.access_level}
                  </div>
                </div>
                <div style={{ display: "flex", gap: "0.4rem", alignItems: "center", flexWrap: "wrap" }}>
                  {hit.metadata.ocr && (
                    <StampBadge
                      label={`SCANNED · OCR ${hit.metadata.ocr_confidence >= 0 ? `${hit.metadata.ocr_confidence}%` : ""}`}
                      variant={hit.metadata.ocr_confidence >= 0 && hit.metadata.ocr_confidence < 70 ? "escalated" : "ocr"}
                    />
                  )}
                  <StampBadge
                    label={hit.metadata.status.toUpperCase()}
                    variant={hit.metadata.status === "active" ? "verified" : "superseded"}
                  />
                </div>
              </div>

              <p style={{ marginTop: "0.65rem", marginBottom: "0.65rem", whiteSpace: "pre-wrap" }}>
                {hit.text}
              </p>

              <div className="font-mono" style={{ fontSize: "0.75rem", color: "var(--ink-muted)", borderTop: "1px dashed var(--border-hairline)", paddingTop: "0.4rem" }}>
                RRF: {hit.rrf_score} · Vector: {hit.vector_score} · BM25: {hit.bm25_score} · Engine: {hit.metadata.ocr_engine}
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
