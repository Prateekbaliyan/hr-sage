import { useEffect, useState } from "react";
import { apiFetch, FaqInsightsSummary } from "../api/client";
import { StampBadge } from "../components/StampBadge";

export function FaqInsightsPage() {
  const [data, setData] = useState<FaqInsightsSummary | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    apiFetch<FaqInsightsSummary>("/api/insights/summary")
      .then(setData)
      .catch((err) => setError(err instanceof Error ? err.message : "Failed to load insights"));
  }, []);

  const maxTopicCount = Math.max(1, ...(data?.top_topics.map((t) => t.count) ?? [1]));

  return (
    <div>
      <h1 style={{ fontSize: "1.75rem" }}>FAQ Insights &amp; Policy Gaps</h1>
      <p style={{ color: "var(--ink-muted)", marginTop: "0.2rem" }}>
        Aggregated from anonymized query logs (user IDs are stored separately) and HR-flagged tickets.
      </p>

      <hr className="ledger-rule" />
      {error && <p style={{ color: "var(--accent-terracotta)" }}>{error}</p>}
      {!data && !error && <p style={{ color: "var(--ink-muted)" }}>Loading analytics...</p>}

      {data && (
        <>
          {/* Asymmetric KPI strip */}
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(170px, 1fr))", gap: "0.9rem", marginBottom: "1.4rem" }}>
            <div className="paper-panel">
              <div className="font-mono" style={{ fontSize: "0.73rem", color: "var(--ink-muted)" }}>TOTAL QUERIES</div>
              <div style={{ fontSize: "1.9rem", fontFamily: "var(--font-serif)", fontWeight: 600 }}>{data.total_queries}</div>
            </div>
            <div className="paper-panel">
              <div className="font-mono" style={{ fontSize: "0.73rem", color: "var(--ink-muted)" }}>ESCALATION RATE</div>
              <div style={{ fontSize: "1.9rem", fontFamily: "var(--font-serif)", fontWeight: 600, color: "var(--accent-terracotta)" }}>
                {Math.round(data.escalation_rate * 100)}%
              </div>
            </div>
            <div className="paper-panel">
              <div className="font-mono" style={{ fontSize: "0.73rem", color: "var(--ink-muted)" }}>AVG SUFFICIENCY</div>
              <div style={{ fontSize: "1.9rem", fontFamily: "var(--font-serif)", fontWeight: 600, color: "var(--accent-primary)" }}>
                {Math.round(data.avg_sufficiency * 100)}%
              </div>
            </div>
          </div>

          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(320px, 1fr))", gap: "1.25rem", alignItems: "start" }}>
            {/* Restrained SVG Horizontal Bar Chart */}
            <section className="paper-panel">
              <h2 style={{ fontSize: "1.15rem", marginBottom: "0.75rem" }}>Top Topics &amp; Escalations</h2>
              {data.top_topics.length === 0 ? (
                <p style={{ color: "var(--ink-muted)" }}>Ask a few questions in Chat Desk to populate topic trends.</p>
              ) : (
                <div style={{ display: "flex", flexDirection: "column", gap: "0.75rem" }}>
                  {data.top_topics.map((t) => {
                    const widthPct = Math.round((t.count / maxTopicCount) * 100);
                    const escPct = Math.round((t.escalations / maxTopicCount) * 100);
                    return (
                      <div key={t.domain}>
                        <div style={{ display: "flex", justifyContent: "space-between", fontSize: "0.84rem", marginBottom: "0.2rem" }}>
                          <span style={{ fontWeight: 500 }}>{t.domain.replace(/_/g, " ")}</span>
                          <span className="font-mono" style={{ fontSize: "0.75rem", color: "var(--ink-muted)" }}>
                            {t.count} total · {t.escalations} escalated
                          </span>
                        </div>
                        <svg width="100%" height="14" role="img" aria-label={`${t.domain}: ${t.count} queries`}>
                          <rect x="0" y="2" width="100%" height="10" rx="2" fill="var(--bg-inset)" />
                          <rect x="0" y="2" width={`${widthPct}%`} height="10" rx="2" fill="var(--accent-primary)" />
                          {escPct > 0 && (
                            <rect x="0" y="2" width={`${escPct}%`} height="10" rx="2" fill="var(--accent-terracotta)" />
                          )}
                        </svg>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>

            {/* Policy gaps written like margin notes */}
            <section className="paper-panel" style={{ borderLeft: "3px solid var(--accent-mustard)" }}>
              <h2 style={{ fontSize: "1.15rem", marginBottom: "0.75rem" }}>Suggested Policy Gaps</h2>
              {data.suggested_policy_gaps.length === 0 ? (
                <p style={{ color: "var(--ink-muted)" }}>No gaps detected yet.</p>
              ) : (
                <ul style={{ listStyle: "none", padding: 0, margin: 0, display: "flex", flexDirection: "column", gap: "0.65rem" }}>
                  {data.suggested_policy_gaps.map((g, idx) => (
                    <li
                      key={idx}
                      style={{
                        borderBottom: "1px dashed var(--border-hairline)",
                        paddingBottom: "0.55rem",
                      }}
                    >
                      <div style={{ display: "flex", justifyContent: "space-between", gap: "0.4rem", alignItems: "center" }}>
                        <strong style={{ fontSize: "0.9rem" }}>{g.topic}</strong>
                        <StampBadge label={g.source === "hr_inbox" ? "HR FLAGGED" : "LOW COVERAGE"} variant="clarify" />
                      </div>
                      <div className="font-mono" style={{ fontSize: "0.74rem", color: "var(--ink-muted)", marginTop: "0.2rem" }}>
                        {g.reason}
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>

          <section className="paper-panel" style={{ marginTop: "1.25rem", overflowX: "auto" }}>
            <h2 style={{ fontSize: "1.15rem", marginBottom: "0.65rem" }}>Repeated Question Clusters</h2>
            <table style={{ width: "100%", borderCollapse: "collapse", textAlign: "left", fontSize: "0.88rem" }}>
              <thead>
                <tr style={{ borderBottom: "1px solid var(--border-hairline)" }}>
                  <th style={{ padding: "0.45rem" }}>Cluster</th>
                  <th style={{ padding: "0.45rem" }}>Sample Question</th>
                  <th style={{ padding: "0.45rem" }}>Count</th>
                  <th style={{ padding: "0.45rem" }}>Avg Sufficiency</th>
                  <th style={{ padding: "0.45rem" }}>Escalations</th>
                </tr>
              </thead>
              <tbody>
                {data.question_clusters.map((c) => (
                  <tr key={c.cluster} style={{ borderBottom: "1px dashed var(--border-hairline)" }}>
                    <td className="font-mono" style={{ padding: "0.45rem", fontSize: "0.76rem" }}>{c.cluster}</td>
                    <td style={{ padding: "0.45rem" }}>{c.sample_question}</td>
                    <td className="font-mono" style={{ padding: "0.45rem" }}>{c.count}</td>
                    <td className="font-mono" style={{ padding: "0.45rem" }}>{Math.round(c.avg_sufficiency * 100)}%</td>
                    <td className="font-mono" style={{ padding: "0.45rem" }}>{c.escalations}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        </>
      )}
    </div>
  );
}
