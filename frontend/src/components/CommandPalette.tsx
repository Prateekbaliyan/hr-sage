import { useEffect, useState } from "react";
import { Command } from "cmdk";
import { useNavigate } from "react-router-dom";
import {
  BookOpen,
  Camera,
  FileSearch,
  FileText,
  Keyboard,
  MessageSquare,
  Moon,
  Presentation,
  Search,
  Sun,
} from "lucide-react";
import { apiFetch, PolicyDocument } from "../api/client";
import { useAuth } from "../context/AuthContext";
import { useUi } from "../context/UiContext";

interface PaletteRoute {
  to: string;
  label: string;
  group: string;
  roles: Array<"employee" | "hr" | "admin">;
}

const ROUTES: PaletteRoute[] = [
  { to: "/home", label: "Home Overview", group: "Desk", roles: ["employee", "hr", "admin"] },
  { to: "/desk", label: "Chat Desk", group: "Desk", roles: ["employee", "hr", "admin"] },
  { to: "/requests", label: "My Requests", group: "Desk", roles: ["employee", "hr", "admin"] },
  { to: "/policies", label: "Policy Library", group: "Desk", roles: ["employee", "hr", "admin"] },
  { to: "/debug", label: "Retrieval Debug", group: "Desk", roles: ["employee", "hr", "admin"] },
  { to: "/hr/inbox", label: "HR Escalation Inbox", group: "HR Workflows", roles: ["hr", "admin"] },
  { to: "/hr/insights", label: "FAQ Insights", group: "HR Workflows", roles: ["hr", "admin"] },
  { to: "/hr/upload", label: "Policy Upload & Diff", group: "HR Workflows", roles: ["hr", "admin"] },
  { to: "/admin/documents", label: "Documents & OCR", group: "Administration", roles: ["admin"] },
  { to: "/admin/users", label: "Users & Roles", group: "Administration", roles: ["admin"] },
  { to: "/admin/audit", label: "Audit Log", group: "Administration", roles: ["admin"] },
  { to: "/admin/settings", label: "Settings", group: "Administration", roles: ["admin"] },
  { to: "/admin/eval", label: "Evaluation Suite", group: "Administration", roles: ["admin"] },
  { to: "/about", label: "About & Limits", group: "Reference", roles: ["employee", "hr", "admin"] },
];

/** Global Cmd/Ctrl+K command palette to navigate, search policies, ask a question, or switch theme. */
export function CommandPalette() {
  const { user } = useAuth();
  const { commandOpen, setCommandOpen, theme, toggleTheme, setShortcutsOpen, demoMode, toggleDemoMode, screenshotMode, toggleScreenshotMode } = useUi();
  const navigate = useNavigate();

  const [search, setSearch] = useState("");
  const [docs, setDocs] = useState<PolicyDocument[]>([]);

  useEffect(() => {
    if (!commandOpen || !user) return;
    apiFetch<PolicyDocument[]>("/api/documents")
      .then(setDocs)
      .catch(() => setDocs([]));
  }, [commandOpen, user]);

  if (!commandOpen) return null;

  const allowedRoutes = ROUTES.filter((r) => (user ? r.roles.includes(user.role) : false));

  function go(path: string) {
    setCommandOpen(false);
    setSearch("");
    navigate(path);
  }

  function askInDesk() {
    const q = search.trim();
    if (!q) return;
    setCommandOpen(false);
    setSearch("");
    navigate("/desk");
    setTimeout(() => {
      window.dispatchEvent(new CustomEvent("hr-sage:ask-question", { detail: { question: q } }));
    }, 80);
  }

  return (
    <div
      className="cmdk-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Command Palette"
      onClick={() => setCommandOpen(false)}
    >
      <div className="cmdk-surface" onClick={(e) => e.stopPropagation()}>
        <Command label="HR SAGE Command Palette">
          <div className="cmdk-input-row">
            <Search size={16} aria-hidden="true" style={{ color: "var(--ink-muted)" }} />
            <Command.Input
              autoFocus
              value={search}
              onValueChange={setSearch}
              placeholder="Jump to a page, search policies, or type an HR question..."
            />
            <kbd className="kbd-hint">ESC</kbd>
          </div>

          <Command.List className="cmdk-list">
            <Command.Empty className="cmdk-empty">
              No matching pages or policies. Press Enter on &ldquo;Ask in Chat Desk&rdquo; below.
            </Command.Empty>

            {search.trim().length > 2 && user && (
              <Command.Group heading="Ask Assistant">
                <Command.Item value={`ask ${search}`} onSelect={askInDesk}>
                  <MessageSquare size={15} />
                  <span>Ask HR SAGE: &ldquo;{search.trim()}&rdquo;</span>
                </Command.Item>
              </Command.Group>
            )}

            {user && (
              <Command.Group heading="Pages">
                {allowedRoutes.map((r) => (
                  <Command.Item key={r.to} value={`${r.label} ${r.group}`} onSelect={() => go(r.to)}>
                    <FileText size={15} />
                    <span>{r.label}</span>
                    <span className="cmdk-meta">{r.group}</span>
                  </Command.Item>
                ))}
              </Command.Group>
            )}

            {docs.length > 0 && (
              <Command.Group heading="Accessible Policies">
                {docs.map((doc) => (
                  <Command.Item
                    key={doc.id}
                    value={`${doc.title} ${doc.domain}`}
                    onSelect={() => go("/policies")}
                  >
                    <BookOpen size={15} />
                    <span>{doc.title}</span>
                    <span className="cmdk-meta">{doc.domain.replace(/_/g, " ")}</span>
                  </Command.Item>
                ))}
              </Command.Group>
            )}

            <Command.Group heading="Actions">
              <Command.Item
                value="toggle demo presenter mode scripted viva"
                onSelect={() => {
                  setCommandOpen(false);
                  toggleDemoMode();
                }}
              >
                <Presentation size={15} />
                <span>{demoMode ? "Turn off Demo / Presenter mode" : "Turn on Demo / Presenter mode (10 steps)"}</span>
              </Command.Item>
              <Command.Item
                value="toggle screenshot mode report clean"
                onSelect={() => {
                  setCommandOpen(false);
                  toggleScreenshotMode();
                }}
              >
                <Camera size={15} />
                <span>{screenshotMode ? "Exit Screenshot mode" : "Enter clean Screenshot mode"}</span>
              </Command.Item>
              <Command.Item
                value="toggle theme paper night desk"
                onSelect={() => {
                  setCommandOpen(false);
                  toggleTheme();
                }}
              >
                {theme === "paper" ? <Moon size={15} /> : <Sun size={15} />}
                <span>Switch to {theme === "paper" ? "Night Desk" : "Paper Desk"} theme</span>
              </Command.Item>
              <Command.Item
                value="open last trace timeline"
                onSelect={() => {
                  setCommandOpen(false);
                  navigate("/desk");
                  setTimeout(() => {
                    window.dispatchEvent(new CustomEvent("hr-sage:toggle-trace"));
                  }, 80);
                }}
              >
                <FileSearch size={15} />
                <span>Toggle latest Execution Trace</span>
                <kbd className="kbd-hint">T</kbd>
              </Command.Item>
              <Command.Item
                value="keyboard shortcuts help"
                onSelect={() => {
                  setCommandOpen(false);
                  setShortcutsOpen(true);
                }}
              >
                <Keyboard size={15} />
                <span>Show keyboard shortcuts</span>
                <kbd className="kbd-hint">?</kbd>
              </Command.Item>
            </Command.Group>
          </Command.List>
        </Command>
      </div>
    </div>
  );
}
