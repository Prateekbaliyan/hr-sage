import React, { useEffect, useState } from "react";
import { apiFetch, AuditRecord, UserProfile } from "../api/client";

export function AdminUsersPage() {
  const [users, setUsers] = useState<UserProfile[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("DemoUser@2026");
  const [role, setRole] = useState("employee");
  const [empType, setEmpType] = useState("full_time");
  const [location, setLocation] = useState("Pune");

  async function loadUsers() {
    try {
      setUsers(await apiFetch<UserProfile[]>("/api/admin/users"));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Access denied");
    }
  }

  useEffect(() => {
    loadUsers();
  }, []);

  async function handleCreateUser(e: React.FormEvent) {
    e.preventDefault();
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
      setFullName("");
      setEmail("");
      await loadUsers();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to create user");
    }
  }

  async function handleToggleActive(u: UserProfile) {
    await apiFetch(`/api/admin/users/${u.id}`, {
      method: "PATCH",
      body: JSON.stringify({ is_active: !u.is_active }),
    });
    await loadUsers();
  }

  return (
    <div>
      <h1 style={{ fontSize: "1.75rem" }}>Users &amp; Roles</h1>
      <p style={{ color: "var(--ink-muted)" }}>
        Manage synthetic demo accounts, roles, and active status (Admin only).
      </p>
      <hr className="ledger-rule" />
      {error && <p style={{ color: "var(--accent-terracotta)" }}>{error}</p>}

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
        <button type="submit" className="btn btn-primary" style={{ marginTop: "0.75rem" }}>
          Create User
        </button>
      </form>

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
                <td className="font-mono" style={{ padding: "0.5rem" }}>{u.role}</td>
                <td style={{ padding: "0.5rem" }}>{u.employment_type}</td>
                <td style={{ padding: "0.5rem" }}>{u.location}</td>
                <td style={{ padding: "0.5rem" }}>
                  <button
                    type="button"
                    className="btn"
                    style={{ padding: "0.2rem 0.55rem", fontSize: "0.76rem" }}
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
    </div>
  );
}

export function AdminAuditPage() {
  const [logs, setLogs] = useState<AuditRecord[]>([]);
  const [actionFilter, setActionFilter] = useState("");
  const [actorFilter, setActorFilter] = useState("");
  const [dateFrom, setDateFrom] = useState("");
  const [error, setError] = useState<string | null>(null);

  async function loadLogs() {
    const params = new URLSearchParams();
    if (actionFilter.trim()) params.set("action", actionFilter.trim());
    if (actorFilter.trim()) params.set("actor_user_id", actorFilter.trim());
    if (dateFrom) params.set("date_from", dateFrom);
    try {
      const rows = await apiFetch<AuditRecord[]>(`/api/admin/audit?${params.toString()}`);
      setLogs(rows);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Access denied");
    }
  }

  useEffect(() => {
    loadLogs();
  }, []);

  return (
    <div>
      <h1 style={{ fontSize: "1.75rem" }}>Audit Log</h1>
      <p style={{ color: "var(--ink-muted)" }}>
        Filterable operational events recorded without PII (Admin only).
      </p>
      <hr className="ledger-rule" />

      <form
        onSubmit={(e) => {
          e.preventDefault();
          loadLogs();
        }}
        className="paper-panel"
        style={{ marginBottom: "1rem", display: "flex", flexWrap: "wrap", gap: "0.65rem", alignItems: "end" }}
      >
        <label style={{ fontSize: "0.82rem" }}>
          Action
          <select className="input-field" value={actionFilter} onChange={(e) => setActionFilter(e.target.value)}>
            <option value="">All Actions</option>
            <option value="login">login</option>
            <option value="doc_upload">doc_upload</option>
            <option value="ocr_rerun">ocr_rerun</option>
            <option value="action_confirmed">action_confirmed</option>
            <option value="ticket_escalated">ticket_escalated</option>
            <option value="ticket_replied">ticket_replied</option>
            <option value="settings_updated">settings_updated</option>
          </select>
        </label>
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
        <button type="submit" className="btn btn-primary">Filter</button>
      </form>

      {error && <p style={{ color: "var(--accent-terracotta)" }}>{error}</p>}
      <div className="paper-panel" style={{ overflowX: "auto" }}>
        <table style={{ width: "100%", borderCollapse: "collapse", textAlign: "left", fontSize: "0.86rem" }}>
          <thead>
            <tr style={{ borderBottom: "1px solid var(--border-hairline)" }}>
              <th style={{ padding: "0.45rem" }}>ID</th>
              <th style={{ padding: "0.45rem" }}>Actor</th>
              <th style={{ padding: "0.45rem" }}>Action</th>
              <th style={{ padding: "0.45rem" }}>Target</th>
              <th style={{ padding: "0.45rem" }}>Details</th>
              <th style={{ padding: "0.45rem" }}>Timestamp</th>
            </tr>
          </thead>
          <tbody>
            {logs.map((row) => (
              <tr key={row.id} style={{ borderBottom: "1px dashed var(--border-hairline)" }}>
                <td className="font-mono" style={{ padding: "0.45rem" }}>#{row.id}</td>
                <td className="font-mono" style={{ padding: "0.45rem" }}>{row.actor_user_id ?? "-"}</td>
                <td className="font-mono" style={{ padding: "0.45rem" }}>{row.action}</td>
                <td className="font-mono" style={{ padding: "0.45rem" }}>{row.target_type}:{row.target_id}</td>
                <td className="font-mono" style={{ padding: "0.45rem", fontSize: "0.75rem" }}>
                  {row.details_json ? JSON.stringify(row.details_json) : "-"}
                </td>
                <td className="font-mono" style={{ padding: "0.45rem" }}>{new Date(row.created_at).toLocaleString()}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
