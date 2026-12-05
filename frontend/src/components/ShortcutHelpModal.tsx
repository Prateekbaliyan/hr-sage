import { useEffect } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { useUi } from "../context/UiContext";
import { SPRING_SNAPPY } from "../styles/motion";

const SHORTCUTS = [
  { keys: ["Ctrl / ⌘", "K"], description: "Open Command Palette" },
  { keys: ["/"], description: "Focus Chat Desk inquiry box" },
  { keys: ["G", "then", "D"], description: "Jump to Policy Library (Documents)" },
  { keys: ["T"], description: "Toggle Execution Trace on latest reply" },
  { keys: ["E"], description: "Toggle Evidence Passport drawer" },
  { keys: ["?"], description: "Show or hide this shortcut sheet" },
];

export function ShortcutHelpModal() {
  const { shortcutsOpen, setShortcutsOpen } = useUi();
  const reduced = useReducedMotion();

  useEffect(() => {
    if (!shortcutsOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setShortcutsOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [shortcutsOpen, setShortcutsOpen]);

  return (
    <AnimatePresence>
      {shortcutsOpen && (
        <motion.div
          className="cmdk-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label="Keyboard Shortcuts"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={() => setShortcutsOpen(false)}
        >
          <motion.div
            className="paper-panel"
            style={{ maxWidth: "460px", width: "100%", padding: "1.35rem" }}
            initial={reduced ? { opacity: 0 } : { opacity: 0, scale: 0.96, y: 8 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={reduced ? { opacity: 0 } : { opacity: 0, scale: 0.97, y: 4 }}
            transition={SPRING_SNAPPY}
            onClick={(e) => e.stopPropagation()}
          >
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <h2 style={{ fontSize: "1.25rem" }}>Keyboard Shortcuts</h2>
              <button type="button" className="btn" onClick={() => setShortcutsOpen(false)}>
                Close
              </button>
            </div>
            <hr className="ledger-rule" style={{ margin: "0.85rem 0" }} />
            <div style={{ display: "flex", flexDirection: "column", gap: "0.6rem" }}>
              {SHORTCUTS.map((s, idx) => (
                <div
                  key={idx}
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    gap: "0.75rem",
                    fontSize: "0.88rem",
                  }}
                >
                  <span>{s.description}</span>
                  <span style={{ display: "inline-flex", gap: "0.25rem", alignItems: "center" }}>
                    {s.keys.map((k, i) =>
                      k === "then" ? (
                        <span key={i} className="font-mono" style={{ fontSize: "0.72rem", color: "var(--ink-muted)" }}>
                          then
                        </span>
                      ) : (
                        <kbd key={i} className="kbd-hint">
                          {k}
                        </kbd>
                      )
                    )}
                  </span>
                </div>
              ))}
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
