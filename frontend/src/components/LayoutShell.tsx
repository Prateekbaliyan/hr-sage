import { Suspense, useEffect, useState } from "react";
import { NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import { motion, useReducedMotion } from "motion/react";
import {
  BarChart3,
  BookOpen,
  Camera,
  ClipboardList,
  Compass,
  Files,
  FlaskConical,
  Home,
  Inbox,
  Info,
  LogOut,
  MessageSquare,
  Moon,
  PanelLeftClose,
  PanelLeftOpen,
  Presentation,
  ScrollText,
  Search,
  SlidersHorizontal,
  Sun,
  Upload,
  Users,
} from "lucide-react";
import { apiFetch } from "../api/client";
import { useAuth } from "../context/AuthContext";
import { useUi } from "../context/UiContext";
import { SPRING_SNAPPY, SPRING_SOFT } from "../styles/motion";
import { CommandPalette } from "./CommandPalette";
import { DemoPresenterPanel } from "./DemoPresenterPanel";
import { PaperSkeleton } from "./PaperSkeleton";
import { ShortcutHelpModal } from "./ShortcutHelpModal";
import { StampBadge } from "./StampBadge";

interface NavItem {
  to: string;
  label: string;
  group: "Desk" | "HR Workflows" | "Administration" | "Reference";
  roles: Array<"employee" | "hr" | "admin">;
  icon: React.ComponentType<{ size?: number }>;
}

const NAV_ITEMS: NavItem[] = [
  { to: "/home", label: "Home Overview", group: "Desk", roles: ["employee", "hr", "admin"], icon: Home },
  { to: "/desk", label: "Chat Desk", group: "Desk", roles: ["employee", "hr", "admin"], icon: MessageSquare },
  { to: "/requests", label: "My Requests", group: "Desk", roles: ["employee", "hr", "admin"], icon: ClipboardList },
  { to: "/policies", label: "Policy Library", group: "Desk", roles: ["employee", "hr", "admin"], icon: BookOpen },
  { to: "/debug", label: "Retrieval Debug", group: "Desk", roles: ["employee", "hr", "admin"], icon: Compass },
  { to: "/hr/inbox", label: "Escalation Inbox", group: "HR Workflows", roles: ["hr", "admin"], icon: Inbox },
  { to: "/hr/insights", label: "FAQ Insights", group: "HR Workflows", roles: ["hr", "admin"], icon: BarChart3 },
  { to: "/hr/upload", label: "Policy Upload & Diff", group: "HR Workflows", roles: ["hr", "admin"], icon: Upload },
  { to: "/admin/documents", label: "Documents & OCR", group: "Administration", roles: ["admin"], icon: Files },
  { to: "/admin/users", label: "Users & Roles", group: "Administration", roles: ["admin"], icon: Users },
  { to: "/admin/audit", label: "Audit Log", group: "Administration", roles: ["admin"], icon: ScrollText },
  { to: "/admin/settings", label: "Settings", group: "Administration", roles: ["admin"], icon: SlidersHorizontal },
  { to: "/admin/eval", label: "Evaluation", group: "Administration", roles: ["admin"], icon: FlaskConical },
  { to: "/about", label: "About & Limits", group: "Reference", roles: ["employee", "hr", "admin"], icon: Info },
];

const GROUPS: Array<NavItem["group"]> = ["Desk", "HR Workflows", "Administration", "Reference"];

export function LayoutShell() {
  const { user, logout } = useAuth();
  const {
    theme,
    toggleTheme,
    setCommandOpen,
    setShortcutsOpen,
    railCollapsed,
    setRailCollapsed,
    demoMode,
    toggleDemoMode,
    screenshotMode,
    toggleScreenshotMode,
    registerNavigate,
  } = useUi();
  const location = useLocation();
  const navigate = useNavigate();
  const reduced = useReducedMotion();

  const [apiOnline, setApiOnline] = useState<boolean | null>(null);

  useEffect(() => {
    registerNavigate((path) => navigate(path));
  }, [navigate, registerNavigate]);

  useEffect(() => {
    const checkHealth = () => {
      apiFetch<{ status: string }>("/api/health")
        .then((res) => setApiOnline(res.status === "ok"))
        .catch(() => setApiOnline(false));
    };
    checkHealth();
    const id = window.setInterval(checkHealth, 60000);
    return () => window.clearInterval(id);
  }, []);

  // Warm lazy route chunks in the background so sidebar navigation is instant
  useEffect(() => {
    const timer = window.setTimeout(() => {
      void import("../pages/HomePage");
      void import("../pages/MyRequestsPage");
      void import("../pages/PolicyLibraryPage");
      void import("../pages/RetrievalDebugPage");
      void import("../pages/AboutPage");
      if (user?.role === "hr" || user?.role === "admin") {
        void import("../pages/EscalationInboxPage");
        void import("../pages/FaqInsightsPage");
        void import("../pages/DocumentsManagePage");
      }
      if (user?.role === "admin") {
        void import("../pages/RolePages");
        void import("../pages/AdminSettingsPage");
        void import("../pages/AdminEvalPage");
      }
    }, 350);
    return () => window.clearTimeout(timer);
  }, [user?.role]);

  const visibleNav = NAV_ITEMS.filter((item) =>
    user ? item.roles.includes(user.role) : false
  );
  const currentItem = visibleNav.find((n) => location.pathname.startsWith(n.to));

  return (
    <div className={`desk-shell${railCollapsed ? " rail-collapsed" : ""}`}>
      <aside className="desk-rail" aria-label="Primary Navigation">
        <div>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "0.4rem" }}>
            {!railCollapsed ? (
              <div>
                <div style={{ display: "flex", alignItems: "baseline", gap: "0.45rem" }}>
                  <span className="desk-wordmark">HR SAGE</span>
                  <span className="font-mono" style={{ fontSize: "0.66rem", color: "var(--ink-muted)" }}>
                    KESTREL
                  </span>
                </div>
                <div style={{ fontSize: "0.74rem", color: "var(--ink-muted)" }}>
                  Policy Handbook &amp; Case Desk
                </div>
              </div>
            ) : (
              <span className="desk-wordmark" style={{ fontSize: "1.1rem" }}>HS</span>
            )}
            <button
              type="button"
              className="btn"
              aria-label={railCollapsed ? "Expand navigation rail" : "Collapse navigation rail"}
              style={{ padding: "0.3rem 0.4rem" }}
              onClick={() => setRailCollapsed(!railCollapsed)}
            >
              {railCollapsed ? <PanelLeftOpen size={15} /> : <PanelLeftClose size={15} />}
            </button>
          </div>

          <nav className="desk-nav">
            {GROUPS.map((groupName) => {
              const items = visibleNav.filter((i) => i.group === groupName);
              if (items.length === 0) return null;
              return (
                <div key={groupName}>
                  {!railCollapsed && <div className="desk-rail-group-label">{groupName}</div>}
                  {items.map((item) => {
                    const Icon = item.icon;
                    const active = location.pathname === item.to;
                    return (
                      <NavLink
                        key={item.to}
                        to={item.to}
                        title={railCollapsed ? item.label : undefined}
                        className={`desk-nav-link${active ? " active" : ""}`}
                      >
                        {active && (
                          <motion.span
                            layoutId="nav-active-bar"
                            className="nav-active-bar"
                            transition={SPRING_SNAPPY}
                          />
                        )}
                        <Icon size={16} />
                        {!railCollapsed && <span>{item.label}</span>}
                      </NavLink>
                    );
                  })}
                </div>
              );
            })}
          </nav>
        </div>

        <div style={{ borderTop: "1px solid var(--border-hairline)", paddingTop: "0.8rem" }}>
          {user && !railCollapsed && (
            <div style={{ marginBottom: "0.65rem" }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "0.35rem" }}>
                <span style={{ fontWeight: 600, fontSize: "0.86rem" }}>{user.full_name}</span>
                <StampBadge label={user.role.toUpperCase()} variant="verified" slam={false} />
              </div>
              <div className="font-mono" style={{ fontSize: "0.7rem", color: "var(--ink-muted)", marginTop: "0.18rem" }}>
                {user.employment_type} · {user.location}
              </div>
            </div>
          )}
          <button
            type="button"
            className="btn"
            onClick={logout}
            title="Sign out"
            style={{ width: "100%", justifyContent: "center", fontSize: "0.8rem", padding: "0.42rem 0.6rem" }}
          >
            <LogOut size={14} />
            {!railCollapsed && <span>Sign out</span>}
          </button>
        </div>
      </aside>

      <header className="desk-topbar">
        <div style={{ display: "flex", alignItems: "center", gap: "0.5rem", fontSize: "0.84rem" }}>
          <span className="font-mono" style={{ color: "var(--ink-muted)", fontSize: "0.74rem" }}>
            {currentItem?.group ?? "HR SAGE"}
          </span>
          <span style={{ color: "var(--ink-muted)" }}>/</span>
          <strong>{currentItem?.label ?? "Workspace"}</strong>
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: "0.55rem", flexWrap: "wrap" }}>
          <span
            className="font-mono screenshot-hide"
            title="Backend API live status"
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: "0.35rem",
              fontSize: "0.72rem",
              color: apiOnline === false ? "var(--accent-terracotta)" : "var(--ink-muted)",
              padding: "0.2rem 0.45rem",
            }}
          >
            <span
              aria-hidden="true"
              style={{
                width: "7px",
                height: "7px",
                borderRadius: "50%",
                background:
                  apiOnline === null
                    ? "var(--accent-mustard)"
                    : apiOnline
                    ? "var(--accent-primary)"
                    : "var(--accent-terracotta)",
              }}
            />
            {apiOnline === false ? "API offline" : "API ready"}
          </span>

          <button
            type="button"
            className={`btn screenshot-hide${demoMode ? " btn-primary" : ""}`}
            style={{ padding: "0.32rem 0.65rem", fontSize: "0.8rem" }}
            onClick={toggleDemoMode}
            title="Toggle 10-step Viva / Presenter mode"
          >
            <Presentation size={14} />
            <span>{demoMode ? "Demo On" : "Demo"}</span>
          </button>

          <button
            type="button"
            className={`btn${screenshotMode ? " btn-primary" : ""}`}
            style={{ padding: "0.32rem 0.65rem", fontSize: "0.8rem" }}
            onClick={toggleScreenshotMode}
            title="Toggle clean Screenshot mode for report captures"
          >
            <Camera size={14} />
            <span>{screenshotMode ? "Exit Shot" : "Shot"}</span>
          </button>

          <button
            type="button"
            className="btn screenshot-hide"
            style={{ padding: "0.32rem 0.65rem", fontSize: "0.8rem" }}
            onClick={() => setCommandOpen(true)}
          >
            <Search size={14} />
            <span>Search</span>
            <kbd className="kbd-hint">Ctrl+K</kbd>
          </button>

          <button
            type="button"
            className="btn screenshot-hide"
            aria-label="Keyboard shortcuts"
            style={{ padding: "0.32rem 0.55rem", fontSize: "0.8rem" }}
            onClick={() => setShortcutsOpen(true)}
          >
            <kbd className="kbd-hint">?</kbd>
          </button>

          <button
            type="button"
            className="btn"
            aria-label="Toggle Paper or Night Desk theme"
            style={{ padding: "0.32rem 0.65rem", fontSize: "0.8rem" }}
            onClick={(e) => toggleTheme(e)}
          >
            {theme === "night" ? <Sun size={14} /> : <Moon size={14} />}
            <span>{theme === "night" ? "Paper" : "Night"}</span>
          </button>
        </div>
      </header>

      <main className="desk-main">
        <Suspense fallback={<PaperSkeleton lines={6} />}>
          <motion.div
            key={location.pathname}
            initial={reduced ? { opacity: 0 } : { opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            transition={SPRING_SOFT}
          >
            <Outlet />
          </motion.div>
        </Suspense>
      </main>

      <footer className="desk-footer">
        <span>
          <strong>Limitation:</strong> The assistant supports HR decisions. It does not replace HR
          approval or legal interpretation.
        </span>
        <span className="font-mono">Demo uses synthetic data and mock HR actions.</span>
      </footer>

      <CommandPalette />
      <ShortcutHelpModal />
      <DemoPresenterPanel />
    </div>
  );
}
