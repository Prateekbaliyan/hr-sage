import { useState } from "react";
import { NavLink, Outlet } from "react-router-dom";
import { useAuth } from "../context/AuthContext";

interface NavItem {
  to: string;
  label: string;
  roles: Array<"employee" | "hr" | "admin">;
}

const NAV_ITEMS: NavItem[] = [
  { to: "/desk", label: "Chat Desk", roles: ["employee", "hr", "admin"] },
  { to: "/requests", label: "My Requests", roles: ["employee", "hr", "admin"] },
  { to: "/policies", label: "Policy Library", roles: ["employee", "hr", "admin"] },
  { to: "/debug", label: "Retrieval Debug", roles: ["employee", "hr", "admin"] },
  { to: "/hr/inbox", label: "Escalation Inbox", roles: ["hr", "admin"] },
  { to: "/hr/insights", label: "FAQ Insights", roles: ["hr", "admin"] },
  { to: "/hr/upload", label: "Policy Upload & Diff", roles: ["hr", "admin"] },
  { to: "/admin/documents", label: "Documents & OCR", roles: ["admin"] },
  { to: "/admin/users", label: "Users & Roles", roles: ["admin"] },
  { to: "/admin/audit", label: "Audit Log", roles: ["admin"] },
  { to: "/admin/settings", label: "Settings", roles: ["admin"] },
  { to: "/admin/eval", label: "Evaluation", roles: ["admin"] },
  { to: "/about", label: "About & Limits", roles: ["employee", "hr", "admin"] },
];

export function LayoutShell() {
  const { user, logout } = useAuth();
  const [nightMode, setNightMode] = useState<boolean>(() => {
    return document.documentElement.getAttribute("data-theme") === "night";
  });

  function toggleTheme() {
    const next = !nightMode;
    setNightMode(next);
    if (next) {
      document.documentElement.setAttribute("data-theme", "night");
    } else {
      document.documentElement.removeAttribute("data-theme");
    }
  }

  const visibleNav = NAV_ITEMS.filter((item) =>
    user ? item.roles.includes(user.role) : false
  );

  return (
    <div className="desk-shell">
      <aside className="desk-rail" aria-label="Primary Navigation">
        <div>
          <div style={{ display: "flex", alignItems: "baseline", justifyContent: "space-between" }}>
            <span className="desk-wordmark">HR SAGE</span>
            <span className="font-mono" style={{ fontSize: "0.7rem", color: "var(--ink-muted)" }}>
              KESTREL
            </span>
          </div>
          <div style={{ fontSize: "0.78rem", color: "var(--ink-muted)", marginTop: "0.2rem" }}>
            Policy Handbook &amp; Case Desk
          </div>

          <nav className="desk-nav">
            {visibleNav.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                className={({ isActive }) => `desk-nav-link${isActive ? " active" : ""}`}
              >
                <span>{item.label}</span>
              </NavLink>
            ))}
          </nav>
        </div>

        <div style={{ borderTop: "1px solid var(--border-hairline)", paddingTop: "0.9rem" }}>
          {user && (
            <div style={{ marginBottom: "0.75rem" }}>
              <div style={{ fontWeight: 600, fontSize: "0.88rem" }}>{user.full_name}</div>
              <div className="font-mono" style={{ fontSize: "0.72rem", color: "var(--ink-muted)" }}>
                {user.role.toUpperCase()} · {user.employment_type} · {user.location}
              </div>
            </div>
          )}
          <div style={{ display: "flex", gap: "0.45rem", flexWrap: "wrap" }}>
            <button type="button" className="btn" onClick={toggleTheme} style={{ fontSize: "0.8rem" }}>
              {nightMode ? "Paper Desk" : "Night Desk"}
            </button>
            <button type="button" className="btn" onClick={logout} style={{ fontSize: "0.8rem" }}>
              Sign out
            </button>
          </div>
        </div>
      </aside>

      <main className="desk-main">
        <Outlet />
      </main>

      <footer className="desk-footer">
        <span>
          <strong>Limitation:</strong> The assistant supports HR decisions. It does not replace HR
          approval or legal interpretation.
        </span>
        <span className="font-mono">Demo uses synthetic data and mock HR actions.</span>
      </footer>
    </div>
  );
}
