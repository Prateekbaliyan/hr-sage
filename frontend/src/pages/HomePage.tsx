import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { motion, useReducedMotion } from "motion/react";
import { ArrowRight, BookOpen, Inbox, MessageSquare, ShieldCheck } from "lucide-react";
import {
  ActionRequestRecord,
  apiFetch,
  AuditRecord,
  ConversationHeader,
  FaqInsightsSummary,
  InboxTicketRecord,
  PolicyDocument,
  TicketRecord,
  UserProfile,
} from "../api/client";
import { useAuth } from "../context/AuthContext";
import { NumberTicker } from "../components/NumberTicker";
import { PaperSkeleton } from "../components/PaperSkeleton";
import { StampBadge } from "../components/StampBadge";
import { SPRING_SOFT } from "../styles/motion";

interface HomeStats {
  docsCount: number;
  conversationsCount: number;
  draftsCount: number;
  myTicketsCount: number;
  recentConvs: ConversationHeader[];
  inboxTickets?: InboxTicketRecord[];
  insights?: FaqInsightsSummary;
  usersCount?: number;
  recentAudit?: AuditRecord[];
}

/** Role-aware desk overview built strictly from existing backend APIs (zero fake numbers). */
export function HomePage() {
  const { user } = useAuth();
  const reduced = useReducedMotion();
  const [stats, setStats] = useState<HomeStats | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  async function loadDashboard() {
    if (!user) return;
    setLoading(true);
    setError(null);
    try {
      const [docs, convs, actions, myTickets] = await Promise.all([
        apiFetch<PolicyDocument[]>("/api/documents"),
        apiFetch<ConversationHeader[]>("/api/chat/conversations"),
        apiFetch<ActionRequestRecord[]>("/api/actions/my"),
        apiFetch<TicketRecord[]>("/api/tickets/my"),
      ]);

      const next: HomeStats = {
        docsCount: docs.length,
        conversationsCount: convs.length,
        draftsCount: actions.filter((a) => a.status === "draft").length,
        myTicketsCount: myTickets.length,
        recentConvs: convs.slice(0, 4),
      };

      if (user.role === "hr" || user.role === "admin") {
        const [inbox, insights] = await Promise.all([
          apiFetch<InboxTicketRecord[]>("/api/tickets/inbox"),
          apiFetch<FaqInsightsSummary>("/api/insights/summary"),
        ]);
        next.inboxTickets = inbox;
        next.insights = insights;
      }

      if (user.role === "admin") {
        const [users, audit] = await Promise.all([
          apiFetch<UserProfile[]>("/api/admin/users"),
          apiFetch<AuditRecord[]>("/api/admin/audit?limit=6"),
        ]);
        next.usersCount = users.length;
        next.recentAudit = audit;
      }

      setStats(next);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load your desk overview");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadDashboard();
  }, [user?.id]);

  return (
    <div>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", flexWrap: "wrap", gap: "0.75rem" }}>
        <div>
          <div style={{ display: "flex", alignItems: "center", gap: "0.6rem", flexWrap: "wrap" }}>
            <StampBadge label={`${user?.role.toUpperCase() ?? "STAFF"} DESK`} variant="verified" />
            <span className="handwritten-note">live workspace summary</span>
          </div>
          <h1 style={{ fontSize: "1.9rem", marginTop: "0.45rem" }}>
            Good day, {user?.full_name}
          </h1>
          <p style={{ color: "var(--ink-muted)", marginTop: "0.2rem" }}>
            {user?.job_title} · {user?.employment_type} · {user?.location}
          </p>
        </div>

        <Link to="/desk" className="btn btn-primary" style={{ textDecoration: "none" }}>
          <MessageSquare size={15} />
          <span>Open Chat Desk</span>
          <ArrowRight size={14} />
        </Link>
      </div>

      <hr className="ledger-rule" />

      {loading && <PaperSkeleton lines={5} />}
      {error && (
        <div role="alert" className="paper-panel" style={{ borderLeft: "3px solid var(--accent-terracotta)" }}>
          <p style={{ color: "var(--accent-terracotta)", margin: 0 }}>{error}</p>
          <button type="button" className="btn" style={{ marginTop: "0.5rem" }} onClick={loadDashboard}>
            Retry
          </button>
        </div>
      )}

      {stats && (
        <>
          {/* Asymmetric Metric Strip */}
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(175px, 1fr))", gap: "0.9rem", marginBottom: "1.35rem" }}>
            <motion.div initial={reduced ? undefined : { opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={SPRING_SOFT} className="paper-panel">
              <div className="font-mono" style={{ fontSize: "0.72rem", color: "var(--ink-muted)" }}>ACCESSIBLE POLICIES</div>
              <div style={{ fontSize: "2rem", fontFamily: "var(--font-serif)", fontWeight: 600 }}>
                <NumberTicker value={stats.docsCount} />
              </div>
            </motion.div>

            <motion.div initial={reduced ? undefined : { opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ ...SPRING_SOFT, delay: 0.05 }} className="paper-panel">
              <div className="font-mono" style={{ fontSize: "0.72rem", color: "var(--ink-muted)" }}>MY CONVERSATIONS</div>
              <div style={{ fontSize: "2rem", fontFamily: "var(--font-serif)", fontWeight: 600 }}>
                <NumberTicker value={stats.conversationsCount} />
              </div>
            </motion.div>

            <motion.div initial={reduced ? undefined : { opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ ...SPRING_SOFT, delay: 0.1 }} className="paper-panel">
              <div className="font-mono" style={{ fontSize: "0.72rem", color: "var(--ink-muted)" }}>PENDING DRAFTS</div>
              <div style={{ fontSize: "2rem", fontFamily: "var(--font-serif)", fontWeight: 600, color: "var(--accent-primary)" }}>
                <NumberTicker value={stats.draftsCount} />
              </div>
            </motion.div>

            {stats.inboxTickets && (
              <motion.div initial={reduced ? undefined : { opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ ...SPRING_SOFT, delay: 0.15 }} className="paper-panel">
                <div className="font-mono" style={{ fontSize: "0.72rem", color: "var(--ink-muted)" }}>OPEN ESCALATIONS</div>
                <div style={{ fontSize: "2rem", fontFamily: "var(--font-serif)", fontWeight: 600, color: "var(--accent-terracotta)" }}>
                  <NumberTicker value={stats.inboxTickets.filter((t) => t.status !== "answered").length} />
                </div>
              </motion.div>
            )}

            {stats.insights && (
              <motion.div initial={reduced ? undefined : { opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ ...SPRING_SOFT, delay: 0.2 }} className="paper-panel">
                <div className="font-mono" style={{ fontSize: "0.72rem", color: "var(--ink-muted)" }}>AVG SUFFICIENCY</div>
                <div style={{ fontSize: "2rem", fontFamily: "var(--font-serif)", fontWeight: 600, color: "var(--accent-primary)" }}>
                  <NumberTicker value={Math.round(stats.insights.avg_sufficiency * 100)} suffix="%" />
                </div>
              </motion.div>
            )}

            {typeof stats.usersCount === "number" && (
              <motion.div initial={reduced ? undefined : { opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ ...SPRING_SOFT, delay: 0.25 }} className="paper-panel">
                <div className="font-mono" style={{ fontSize: "0.72rem", color: "var(--ink-muted)" }}>REGISTERED USERS</div>
                <div style={{ fontSize: "2rem", fontFamily: "var(--font-serif)", fontWeight: 600 }}>
                  <NumberTicker value={stats.usersCount} />
                </div>
              </motion.div>
            )}
          </div>

          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(300px, 1fr))", gap: "1.1rem", alignItems: "start" }}>
            {/* Recent Activity Timeline */}
            <section className="paper-panel">
              <h2 style={{ fontSize: "1.15rem", marginBottom: "0.65rem" }}>Recent Desk Activity</h2>
              {stats.recentConvs.length === 0 ? (
                <p style={{ color: "var(--ink-muted)", fontSize: "0.88rem" }}>
                  No conversations yet. Start an inquiry in Chat Desk.
                </p>
              ) : (
                <ul style={{ listStyle: "none", padding: 0, margin: 0, display: "flex", flexDirection: "column", gap: "0.55rem" }}>
                  {stats.recentConvs.map((c) => (
                    <li key={c.id} style={{ borderBottom: "1px dashed var(--border-hairline)", paddingBottom: "0.45rem" }}>
                      <Link to="/desk" style={{ fontWeight: 500, fontSize: "0.9rem" }}>
                        {c.title}
                      </Link>
                      <div className="font-mono" style={{ fontSize: "0.72rem", color: "var(--ink-muted)" }}>
                        Updated {new Date(c.updated_at).toLocaleString()}
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            {/* Role-Specific Shortcuts & Live Queue */}
            <section className="paper-panel">
              <h2 style={{ fontSize: "1.15rem", marginBottom: "0.65rem" }}>Quick Desk Shortcuts</h2>
              <div style={{ display: "flex", flexDirection: "column", gap: "0.5rem" }}>
                <Link to="/policies" className="btn" style={{ textDecoration: "none", justifyContent: "space-between" }}>
                  <span style={{ display: "inline-flex", alignItems: "center", gap: "0.45rem" }}>
                    <BookOpen size={15} /> Browse Policy Shelf &amp; Downloads
                  </span>
                  <ArrowRight size={14} />
                </Link>
                <Link to="/requests" className="btn" style={{ textDecoration: "none", justifyContent: "space-between" }}>
                  <span>My Requests &amp; Drafts ({stats.draftsCount} draft, {stats.myTicketsCount} tickets)</span>
                  <ArrowRight size={14} />
                </Link>
                {(user?.role === "hr" || user?.role === "admin") && (
                  <Link to="/hr/inbox" className="btn" style={{ textDecoration: "none", justifyContent: "space-between" }}>
                    <span style={{ display: "inline-flex", alignItems: "center", gap: "0.45rem" }}>
                      <Inbox size={15} /> Open HR Escalation Board
                    </span>
                    <ArrowRight size={14} />
                  </Link>
                )}
                {user?.role === "admin" && (
                  <Link to="/admin/eval" className="btn" style={{ textDecoration: "none", justifyContent: "space-between" }}>
                    <span style={{ display: "inline-flex", alignItems: "center", gap: "0.45rem" }}>
                      <ShieldCheck size={15} /> Run Evaluation Suite &amp; Audit
                    </span>
                    <ArrowRight size={14} />
                  </Link>
                )}
              </div>

              {stats.recentAudit && stats.recentAudit.length > 0 && (
                <div style={{ marginTop: "1rem" }}>
                  <div className="font-mono" style={{ fontSize: "0.72rem", color: "var(--ink-muted)", marginBottom: "0.35rem" }}>
                    LATEST AUDIT EVENTS
                  </div>
                  {stats.recentAudit.slice(0, 4).map((a) => (
                    <div key={a.id} className="font-mono" style={{ fontSize: "0.74rem", padding: "0.2rem 0", borderBottom: "1px dashed var(--border-hairline)" }}>
                      #{a.id} · {a.action} → {a.target_type}:{a.target_id}
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>
        </>
      )}
    </div>
  );
}
