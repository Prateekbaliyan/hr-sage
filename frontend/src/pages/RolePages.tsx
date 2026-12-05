import React, { useEffect, useState } from "react";
import { ChevronDown, ChevronRight, Radio, RefreshCw, ScrollText, Users } from "lucide-react";
import { toast } from "sonner";
import { apiFetch, AuditRecord, UserProfile } from "../api/client";
import { InkButton } from "../components/InkButton";
import { PaperSkeleton } from "../components/PaperSkeleton";
import { StampBadge } from "../components/StampBadge";

function formatRelative(iso: string): string {
  const diffSec = Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 1000));
  if (diffSec < 60) return `${diffSec}s ago`;
  const min = Math.floor(diffSec / 60);
  if (min < 60) return `${min}m ago`;
  const hrs = Math.floor(min / 60);
  if (hrs < 24) return `${hrs}h ago`;
  return `${Math.floor(hrs / 24)}d ago`;
}

export function AdminUsersPage() {
  const [users, setUsers] = useState<UserProfile[]>([]);
  const [loading, setLoading] = useState(true);
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("DemoUser@2026");
  const [role, setRole] = useState("employee");
  const [empType, setEmpType] = useState("full_time");
  const [location, setLocation] = useState("Pune");

  async function loadUsers() {
    setLoading(true);
    setError(null);
    try {
      setUsers(await apiFetch<UserProfile[]>("/api/admin/users"));
    } catch {
      setError("Could not load user directory right now.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadUsers();
  }, []);

  async function handleCreateUser(e: React.FormEvent) {
    e.preventDefault();
    setCreating(true);
    setError(null);
    try {
      await apiFetch("/api/admin/users", {
        method: "POST",
        body: JSON.stringify({
          full_name: fullName,
          email,
          password,
          role,
          employment_type: empType,
          location,
        }),
      });
      toast.success(`Added account for ${fullName}`);
      setFullName("");
      setEmail("");
      await loadUsers();
    } catch {
      setError("Could not create that user. Check if the email is already registered.");
      toast.error("Failed to create user");
    } finally {
      setCreating(false);
    }
  }

  async function handleToggleActive(u: UserProfile) {
    try {
      await apiFetch(`/api/admin/users/${u.id}`, {
        method: "PATCH",
        body: JSON.stringify({ is_active: !u.is_active }),
      });
      toast.success(`${u.full_name} marked ${u.is_active ? "inactive" : "active"}`);
      await loadUsers();
    } catch {
      setError("Could not update account status.");
      toast.error("Status update failed");
    }
  }

  return (
    <div>
      <h1 style={{ fontSize: "1.75rem", display: "flex", alignItems: "center", gap: "0.5rem" }}>
        <Users size={21} aria-hidden="true" style={{ color: "var(--accent-primary)" }} />
        <span>Users &amp; Roles</span>
      </h1>
      <p style={{ color: "var(--ink-muted)" }}>
        Manage synthetic demo accounts, roles, and active status (Admin only).
      </p>
      <hr className="ledger-rule" />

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
            flexWrap: "wrap",
            marginBottom: "1rem",
          }}
        >
          <span style={{ color: "var(--accent-terracotta)" }}>{error}</span>
          <InkButton type="button" onClick={loadUsers}>
            <RefreshCw size={14} aria-hidden="true" />
            Retry
          </InkButton>
        </div>
      )}

      <form onSubmit={handleCreateUser} className="paper-panel" style={{ marginBottom: "1.2rem" }}>
        <h2 style={{ fontSize: "1.08rem", marginBottom: "0.65rem" }}>Add Synthetic User</h2>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(160px, 1fr))", gap: "0.65rem" }}>
          <input className="input-field" required placeholder="Full Name" value={fullName} onChange={(e) => setFullName(e.target.value)} />
          <input className="input-field" required type="email" placeholder="email@kestrel.demo" value={email} onChange={(e) => setEmail(e.target.value)} />
          <input className="input-field" required type="password" placeholder="Password" value={password} onChange={(e) => setPassword(e.target.value)} />
          <select className="input-field" value={role} onChange={(e) => setRole(e.target.value)}>
            <option value="employee">Employee</option>
            <option value="hr">HR</option>
            <option value="admin">Admin</option>
          </select>
          <select className="input-field" value={empType} onChange={(e) => setEmpType(e.target.value)}>
            <option value="full_time">Full-Time</option>
            <option value="intern">Intern</option>
          </select>
          <input className="input-field" placeholder="Location" value={location} onChange={(e) => setLocation(e.target.value)} />
        </div>
        <InkButton variant="primary" type="submit" disabled={creating} style={{ marginTop: "0.75rem" }}>
          {creating ? "Creating..." : "Create User"}
        </InkButton>
      </form>

      {loading ? (
        <PaperSkeleton lines={5} />
      ) : users.length === 0 ? (
        <div className="paper-panel" style={{ textAlign: "center", padding: "1.5rem" }}>
          <p style={{ color: "var(--ink-muted)" }}>No accounts found in the directory yet.</p>
        </div>
      ) : (
        <div className="paper-panel" style={{ overflowX: "auto" }}>
          <table style={{ width: "100%", borderCollapse: "collapse", textAlign: "left", fontSize: "0.9rem" }}>
            <thead>
              <tr style={{ borderBottom: "1px solid var(--border-hairline)" }}>
                <th style={{ padding: "0.5rem" }}>Name</th>
                <th style={{ padding: "0.5rem" }}>Email</th>
                <th style={{ padding: "0.5rem" }}>Role</th>
                <th style={{ padding: "0.5rem" }}>Type</th>
                <th style={{ padding: "0.5rem" }}>Location</th>
                <th style={{ padding: "0.5rem" }}>Status</th>
              </tr>
            </thead>
            <tbody>
              {users.map((u) => (
                <tr key={u.id} style={{ borderBottom: "1px dashed var(--border-hairline)" }}>
                  <td style={{ padding: "0.5rem", fontWeight: 500 }}>{u.full_name}</td>
                  <td className="font-mono" style={{ padding: "0.5rem", fontSize: "0.8rem" }}>{u.email}</td>
                  <td style={{ padding: "0.5rem" }}>
                    <StampBadge
                      label={u.role.toUpperCase()}
                      variant={u.role === "admin" ? "escalated" : u.role === "hr" ? "external" : "verified"}
                    />
                  </td>
                  <td className="font-mono" style={{ padding: "0.5rem", fontSize: "0.8rem" }}>{u.employment_type}</td>
                  <td style={{ padding: "0.5rem" }}>{u.location}</td>
                  <td style={{ padding: "0.5rem" }}>
                    <button
                      type="button"
                      className="btn"
                      style={{ padding: "0.24rem 0.6rem", fontSize: "0.76rem" }}
                      onClick={() => handleToggleActive(u)}
                    >
                      {u.is_active ? "Active (Disable)" : "Inactive (Enable)"}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

const QUICK_ACTIONS = [
  "",
  "login",
  "doc_upload",
  "ocr_rerun",
  "action_confirmed",
  "ticket_escalated",
  "ticket_replied",
  "settings_updated",
];

export function AdminAuditPage() {
  const [logs, setLogs] = useState<AuditRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [actionFilter, setActionFilter] = useState("");
  const [actorFilter, setActorFilter] = useState("");
  const [dateFrom, setDateFrom] = useState("");
  const [liveTail, setLiveTail] = useState(false);
  const [expandedId, setExpandedId] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function loadLogs(silent = false) {
    if (!silent) setLoading(true);
    setError(null);
    const params = new URLSearchParams();
    if (actionFilter.trim()) params.set("action", actionFilter.trim());
    if (actorFilter.trim()) params.set("actor_user_id", actorFilter.trim());
    if (dateFrom) params.set("date_from", dateFrom);
    try {
      const rows = await apiFetch<AuditRecord[]>(`/api/admin/audit?${params.toString()}`);
      setLogs(rows);
    } catch {
      setError("Could not read the audit ledger right now.");
    } finally {
      if (!silent) setLoading(false);
    }
  }

  useEffect(() => {
    loadLogs();
  }, [actionFilter]);

  useEffect(() => {
    if (!liveTail) return;
    const id = window.setInterval(() => {
      loadLogs(true);
    }, 5000);
    return () => window.clearInterval(id);
  }, [liveTail, actionFilter, actorFilter, dateFrom]);

  return (
    <div>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-end", gap: "0.75rem", flexWrap: "wrap" }}>
        <div>
          <h1 style={{ fontSize: "1.75rem", display: "flex", alignItems: "center", gap: "0.5rem" }}>
            <ScrollText size={21} aria-hidden="true" style={{ color: "var(--accent-primary)" }} />
            <span>Audit Log</span>
          </h1>
          <p style={{ color: "var(--ink-muted)" }}>
            Filterable operational events recorded without PII (Admin only).
          </p>
        </div>
        <button
          type="button"
          className={`btn ${liveTail ? "btn-primary" : ""}`}
          onClick={() => setLiveTail((v) => !v)}
          aria-pressed={liveTail}
        >
          <Radio size={14} aria-hidden="true" />
          <span>{liveTail ? "Tail: ON (5s)" : "Live Tail"}</span>
        </button>
      </div>
      <hr className="ledger-rule" />

      <div style={{ display: "flex", gap: "0.35rem", flexWrap: "wrap", marginBottom: "0.75rem" }}>
        {QUICK_ACTIONS.map((act) => (
          <button
            key={act || "all"}
            type="button"
            className={`btn ${actionFilter === act ? "btn-primary" : ""}`}
            style={{ fontSize: "0.75rem", padding: "0.22rem 0.55rem" }}
            onClick={() => setActionFilter(act)}
          >
            {act || "All Actions"}
          </button>
        ))}
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          loadLogs();
        }}
        className="paper-panel"
        style={{ marginBottom: "1rem", display: "flex", flexWrap: "wrap", gap: "0.65rem", alignItems: "end" }}
      >
        <label style={{ fontSize: "0.82rem" }}>
          Actor User ID
          <input
            type="number"
            className="input-field"
            style={{ width: "120px" }}
            value={actorFilter}
            onChange={(e) => setActorFilter(e.target.value)}
            placeholder="Any"
          />
        </label>
        <label style={{ fontSize: "0.82rem" }}>
          From Date
          <input type="date" className="input-field" value={dateFrom} onChange={(e) => setDateFrom(e.target.value)} />
        </label>
        <InkButton type="submit" variant="primary">Apply Filters</InkButton>
        {(actionFilter || actorFilter || dateFrom) && (
          <button
            type="button"
            className="btn"
            onClick={() => {
              setActionFilter("");
              setActorFilter("");
              setDateFrom("");
            }}
          >
            Reset
          </button>
        )}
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
          <InkButton type="button" onClick={() => loadLogs()}>
            <RefreshCw size={14} aria-hidden="true" />
            Retry
          </InkButton>
        </div>
      )}

      {loading ? (
        <PaperSkeleton lines={6} />
      ) : logs.length === 0 ? (
        <div className="paper-panel" style={{ textAlign: "center", padding: "1.6rem" }}>
          <p style={{ color: "var(--ink-muted)", marginBottom: "0.65rem" }}>
            No audit events match the active filters.
          </p>
          <button
            type="button"
            className="btn"
            onClick={() => {
              setActionFilter("");
              setActorFilter("");
              setDateFrom("");
            }}
          >
            Clear Filters
          </button>
        </div>
      ) : (
        <div className="paper-panel" style={{ overflowX: "auto" }}>
          <table style={{ width: "100%", borderCollapse: "collapse", textAlign: "left", fontSize: "0.86rem" }}>
            <thead>
              <tr style={{ borderBottom: "1px solid var(--border-hairline)" }}>
                <th style={{ padding: "0.45rem" }}>ID</th>
                <th style={{ padding: "0.45rem" }}>Actor</th>
                <th style={{ padding: "0.45rem" }}>Action</th>
                <th style={{ padding: "0.45rem" }}>Target</th>
                <th style={{ padding: "0.45rem" }}>Details</th>
                <th style={{ padding: "0.45rem" }}>When</th>
              </tr>
            </thead>
            <tbody>
              {logs.map((row) => {
                const isOpen = expandedId === row.id;
                const hasDetails = Boolean(row.details_json && Object.keys(row.details_json).length > 0);
                return (
                  <React.Fragment key={row.id}>
                    <tr style={{ borderBottom: "1px dashed var(--border-hairline)" }}>
                      <td className="font-mono" style={{ padding: "0.45rem" }}>#{row.id}</td>
                      <td className="font-mono" style={{ padding: "0.45rem" }}>{row.actor_user_id ?? "-"}</td>
                      <td className="font-mono" style={{ padding: "0.45rem" }}>
                        <StampBadge label={row.action} variant={row.action.includes("error") ? "escalated" : "ocr"} />
                      </td>
                      <td className="font-mono" style={{ padding: "0.45rem" }}>{row.target_type}:{row.target_id}</td>
                      <td style={{ padding: "0.45rem" }}>
                        {hasDetails ? (
                          <button
                            type="button"
                            className="btn"
                            style={{ fontSize: "0.73rem", padding: "0.18rem 0.45rem" }}
                            onClick={() => setExpandedId(isOpen ? null : row.id)}
                          >
                            {isOpen ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
                            <span>{isOpen ? "Hide JSON" : "Inspect"}</span>
                          </button>
                        ) : (
                          <span className="font-mono" style={{ color: "var(--ink-muted)" }}>—</span>
                        )}
                      </td>
                      <td className="font-mono" style={{ padding: "0.45rem", fontSize: "0.78rem" }} title={new Date(row.created_at).toLocaleString()}>
                        {formatRelative(row.created_at)}
                      </td>
                    </tr>
                    {isOpen && hasDetails && (
                      <tr style={{ background: "var(--bg-inset)", borderBottom: "1px dashed var(--border-hairline)" }}>
                        <td colSpan={6} style={{ padding: "0.6rem 0.85rem" }}>
                          <pre className="font-mono" style={{ margin: 0, fontSize: "0.75rem", whiteSpace: "pre-wrap" }}>
                            {JSON.stringify(row.details_json, null, 2)}
                          </pre>
                        </td>
                      </tr>
                    )}
                  </React.Fragment>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
