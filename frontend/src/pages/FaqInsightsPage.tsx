import { useEffect, useMemo, useState } from "react";
import { forceCollide, forceManyBody, forceSimulation, forceX, forceY, SimulationNodeDatum } from "d3-force";
import { scaleSqrt } from "d3-scale";
import { apiFetch, FaqInsightsSummary } from "../api/client";
import { NumberTicker } from "../components/NumberTicker";
import { PaperSkeleton } from "../components/PaperSkeleton";
import { StampBadge } from "../components/StampBadge";

interface ClusterBubbleNode extends SimulationNodeDatum {
  cluster: string;
  domain: string;
  sample_question: string;
  count: number;
  escalations: number;
  avg_sufficiency: number;
  r: number;
}

const DOMAIN_COLORS: Record<string, string> = {
  leave_attendance: "#1f5c4d",
  benefits_reimbursement: "#35557a",
  onboarding: "#e3b54a",
  company_procedures: "#c2553b",
  unknown: "#6b6a63",
};

export function FaqInsightsPage() {
  const [data, setData] = useState<FaqInsightsSummary | null>(null);
  const [selectedCluster, setSelectedCluster] = useState<string | null>(null);
  const [hoveredGapTopic, setHoveredGapTopic] = useState<string | null>(null);
  const [hoveredBubble, setHoveredBubble] = useState<ClusterBubbleNode | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  function loadInsights() {
    setLoading(true);
    setError(null);
    apiFetch<FaqInsightsSummary>("/api/insights/summary")
      .then(setData)
      .catch((err) => setError(err instanceof Error ? err.message : "Failed to load insights"))
      .finally(() => setLoading(false));
  }

  useEffect(() => {
    loadInsights();
  }, []);

  // Deterministic D3-force layout of real question clusters
  const bubbleNodes = useMemo<ClusterBubbleNode[]>(() => {
    if (!data || data.question_clusters.length === 0) return [];
    const maxCount = Math.max(1, ...data.question_clusters.map((c) => c.count));
    const rScale = scaleSqrt().domain([1, maxCount]).range([22, 48]);

    const nodes: ClusterBubbleNode[] = data.question_clusters.map((c, idx) => ({
      ...c,
      r: rScale(c.count),
      x: 240 + Math.cos(idx) * 40,
      y: 135 + Math.sin(idx) * 40,
    }));

    const sim = forceSimulation<ClusterBubbleNode>(nodes)
      .force("x", forceX(240).strength(0.08))
      .force("y", forceY(135).strength(0.12))
      .force("charge", forceManyBody().strength(-18))
      .force("collide", forceCollide<ClusterBubbleNode>((d) => d.r + 5))
      .stop();

    for (let i = 0; i < 120; i++) sim.tick();
    return nodes;
  }, [data]);

  const maxTopicCount = Math.max(1, ...(data?.top_topics.map((t) => t.count) ?? [1]));

  const visibleClusters = (data?.question_clusters ?? []).filter(
    (c) => !selectedCluster || c.cluster === selectedCluster
  );

  return (
    <div>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", flexWrap: "wrap", gap: "0.75rem" }}>
        <div>
          <h1 style={{ fontSize: "1.75rem" }}>FAQ Insights &amp; Policy Gaps</h1>
          <p style={{ color: "var(--ink-muted)", marginTop: "0.2rem" }}>
            Click any cluster bubble to filter the table; hover a policy-gap note to highlight its cluster.
          </p>
        </div>
        {selectedCluster && (
          <button type="button" className="btn" onClick={() => setSelectedCluster(null)}>
            Clear cluster filter
          </button>
        )}
      </div>

      <hr className="ledger-rule" />

      {loading && <PaperSkeleton lines={5} />}
      {error && (
        <div role="alert" className="paper-panel" style={{ borderLeft: "3px solid var(--accent-terracotta)" }}>
          <p style={{ color: "var(--accent-terracotta)", margin: 0 }}>{error}</p>
          <button type="button" className="btn" style={{ marginTop: "0.5rem" }} onClick={loadInsights}>
            Retry
          </button>
        </div>
      )}

      {data && (
        <>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(170px, 1fr))", gap: "0.9rem", marginBottom: "1.35rem" }}>
            <div className="paper-panel">
              <div className="font-mono" style={{ fontSize: "0.73rem", color: "var(--ink-muted)" }}>TOTAL QUERIES</div>
              <div style={{ fontSize: "1.9rem", fontFamily: "var(--font-serif)", fontWeight: 600 }}>
                <NumberTicker value={data.total_queries} />
              </div>
            </div>
            <div className="paper-panel">
              <div className="font-mono" style={{ fontSize: "0.73rem", color: "var(--ink-muted)" }}>ESCALATION RATE</div>
              <div style={{ fontSize: "1.9rem", fontFamily: "var(--font-serif)", fontWeight: 600, color: "var(--accent-terracotta)" }}>
                <NumberTicker value={Math.round(data.escalation_rate * 100)} suffix="%" />
              </div>
            </div>
            <div className="paper-panel">
              <div className="font-mono" style={{ fontSize: "0.73rem", color: "var(--ink-muted)" }}>AVG SUFFICIENCY</div>
              <div style={{ fontSize: "1.9rem", fontFamily: "var(--font-serif)", fontWeight: 600, color: "var(--accent-primary)" }}>
                <NumberTicker value={Math.round(data.avg_sufficiency * 100)} suffix="%" />
              </div>
            </div>
          </div>

          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(320px, 1fr))", gap: "1.2rem", alignItems: "start" }}>
            {/* D3-Force Interactive Question Cluster Bubble Map */}
            <section className="paper-panel">
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", marginBottom: "0.5rem" }}>
                <h2 style={{ fontSize: "1.15rem" }}>Question Cluster Bubble Map</h2>
                <span className="font-mono" style={{ fontSize: "0.7rem", color: "var(--ink-muted)" }}>
                  size = frequency · color = domain
                </span>
              </div>

              {bubbleNodes.length === 0 ? (
                <p style={{ color: "var(--ink-muted)" }}>Ask questions in Chat Desk to populate cluster bubbles.</p>
              ) : (
                <div style={{ position: "relative" }}>
                  <svg viewBox="0 0 480 270" width="100%" role="img" aria-label="Question cluster bubble map">
                    {bubbleNodes.map((b) => {
                      const fill = DOMAIN_COLORS[b.domain] ?? DOMAIN_COLORS.unknown;
                      const isSel = selectedCluster === b.cluster;
                      const isGapMatch =
                        hoveredGapTopic &&
                        b.sample_question.toLowerCase().includes(hoveredGapTopic.toLowerCase().slice(0, 18));
                      return (
                        <g
                          key={b.cluster}
                          transform={`translate(${b.x ?? 240}, ${b.y ?? 135})`}
                          style={{ cursor: "pointer" }}
                          onMouseEnter={() => setHoveredBubble(b)}
                          onMouseLeave={() => setHoveredBubble(null)}
                          onClick={() => setSelectedCluster(isSel ? null : b.cluster)}
                        >
                          <circle
                            r={b.r}
                            fill={fill}
                            fillOpacity={isSel || isGapMatch ? 0.92 : 0.72}
                            stroke={isSel || isGapMatch ? "var(--ink-primary)" : "var(--bg-surface)"}
                            strokeWidth={isSel || isGapMatch ? 2.8 : 1.5}
                          />
                          <text
                            textAnchor="middle"
                            dy="0.3em"
                            fill="#fbf8f2"
                            fontSize={Math.max(9, Math.min(13, b.r / 3))}
                            fontFamily="var(--font-mono)"
                            fontWeight="600"
                          >
                            {b.count}x
                          </text>
                        </g>
                      );
                    })}
                  </svg>

                  {hoveredBubble && (
                    <div
                      style={{
                        marginTop: "0.45rem",
                        padding: "0.55rem 0.7rem",
                        background: "var(--bg-inset)",
                        borderRadius: "var(--radius-sm)",
                        fontSize: "0.82rem",
                      }}
                    >
                      <strong>{hoveredBubble.sample_question}</strong>
                      <div className="font-mono" style={{ fontSize: "0.72rem", color: "var(--ink-muted)" }}>
                        {hoveredBubble.domain} · {hoveredBubble.count} queries · avg suff {Math.round(hoveredBubble.avg_sufficiency * 100)}%
                      </div>
                    </div>
                  )}
                </div>
              )}
            </section>

            {/* Margin-Note Policy Gaps */}
            <section className="paper-panel" style={{ borderLeft: "3px solid var(--accent-mustard)" }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", marginBottom: "0.65rem" }}>
                <h2 style={{ fontSize: "1.15rem" }}>Suggested Policy Gaps</h2>
                <span className="handwritten-note">margin notes</span>
              </div>
              {data.suggested_policy_gaps.length === 0 ? (
                <p style={{ color: "var(--ink-muted)" }}>No gaps detected yet.</p>
              ) : (
                <ul style={{ listStyle: "none", padding: 0, margin: 0, display: "flex", flexDirection: "column", gap: "0.65rem" }}>
                  {data.suggested_policy_gaps.map((g, idx) => (
                    <li
                      key={idx}
                      onMouseEnter={() => setHoveredGapTopic(g.topic)}
                      onMouseLeave={() => setHoveredGapTopic(null)}
                      style={{
                        borderBottom: "1px dashed var(--border-hairline)",
                        paddingBottom: "0.55rem",
                        cursor: "default",
                      }}
                    >
                      <div style={{ display: "flex", justifyContent: "space-between", gap: "0.4rem", alignItems: "center" }}>
                        <strong style={{ fontSize: "0.9rem" }}>{g.topic}</strong>
                        <StampBadge
                          label={g.source === "hr_inbox" ? "HR FLAGGED" : "LOW COVERAGE"}
                          variant="clarify"
                          slam={false}
                        />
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

          {/* Direct-Label Topic Distribution Bars */}
          <section className="paper-panel" style={{ marginTop: "1.2rem" }}>
            <h2 style={{ fontSize: "1.15rem", marginBottom: "0.75rem" }}>Top Topics &amp; Escalations</h2>
            <div style={{ display: "flex", flexDirection: "column", gap: "0.65rem" }}>
              {data.top_topics.map((t) => {
                const widthPct = Math.round((t.count / maxTopicCount) * 100);
                const escPct = Math.round((t.escalations / maxTopicCount) * 100);
                return (
                  <div key={t.domain}>
                    <div style={{ display: "flex", justifyContent: "space-between", fontSize: "0.84rem", marginBottom: "0.2rem" }}>
                      <span style={{ fontWeight: 500 }}>{t.domain.replace(/_/g, " ")}</span>
                      <span className="font-mono" style={{ fontSize: "0.74rem", color: "var(--ink-muted)" }}>
                        {t.count} total · {t.escalations} escalated
                      </span>
                    </div>
                    <svg width="100%" height="14" role="img" aria-label={`${t.domain}: ${t.count} queries`}>
                      <rect x="0" y="2" width="100%" height="10" rx="2" fill="var(--bg-inset)" />
                      <rect x="0" y="2" width={`${widthPct}%`} height="10" rx="2" fill={DOMAIN_COLORS[t.domain] ?? "var(--accent-primary)"} />
                      {escPct > 0 && (
                        <rect x="0" y="2" width={`${escPct}%`} height="10" rx="2" fill="var(--accent-terracotta)" />
                      )}
                    </svg>
                  </div>
                );
              })}
            </div>
          </section>

          <section className="paper-panel" style={{ marginTop: "1.2rem", overflowX: "auto" }}>
            <h2 style={{ fontSize: "1.15rem", marginBottom: "0.65rem" }}>
              Repeated Question Clusters {selectedCluster ? "(Filtered)" : ""}
            </h2>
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
                {visibleClusters.map((c) => (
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
