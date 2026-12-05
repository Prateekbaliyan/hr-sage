import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { StampBadge, StampVariant } from "../components/StampBadge";
import { prefersReducedMotion } from "../styles/motion";

interface UiContextValue {
  theme: "paper" | "night";
  toggleTheme: (e?: React.MouseEvent) => void;
  commandOpen: boolean;
  setCommandOpen: (open: boolean) => void;
  shortcutsOpen: boolean;
  setShortcutsOpen: (open: boolean) => void;
  railCollapsed: boolean;
  setRailCollapsed: (v: boolean) => void;
  demoMode: boolean;
  setDemoMode: (v: boolean) => void;
  toggleDemoMode: () => void;
  demoStepIndex: number;
  setDemoStepIndex: (idx: number) => void;
  screenshotMode: boolean;
  setScreenshotMode: (v: boolean) => void;
  toggleScreenshotMode: () => void;
  navigateTo: (path: string) => void;
  registerNavigate: (fn: (path: string) => void) => void;
}

const UiContext = createContext<UiContextValue | null>(null);

export function showStampToast(
  title: string,
  variant: StampVariant = "verified",
  description?: string
) {
  toast.custom(
    () => (
      <div className="stamp-toast">
        <StampBadge label={title} variant={variant} />
        {description && <div className="stamp-toast-desc">{description}</div>}
      </div>
    ),
    { duration: 3200 }
  );
}

export function UiProvider({ children }: { children: React.ReactNode }) {
  const [theme, setTheme] = useState<"paper" | "night">(() => {
    const saved = localStorage.getItem("hr_sage_theme");
    if (saved === "night") {
      document.documentElement.setAttribute("data-theme", "night");
      return "night";
    }
    return "paper";
  });
  const [commandOpen, setCommandOpen] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [railCollapsed, setRailCollapsed] = useState(false);
  const [demoMode, setDemoMode] = useState(false);
  const [demoStepIndex, setDemoStepIndex] = useState(0);
  const [screenshotMode, setScreenshotMode] = useState(false);
  const navRef = useRef<(path: string) => void>(() => {});
  const gPressedAtRef = useRef<number>(0);

  const toggleDemoMode = useCallback(() => {
    setDemoMode((prev) => !prev);
  }, []);

  const toggleScreenshotMode = useCallback(() => {
    setScreenshotMode((prev) => !prev);
  }, []);

  useEffect(() => {
    if (screenshotMode) {
      document.documentElement.setAttribute("data-screenshot", "true");
    } else {
      document.documentElement.removeAttribute("data-screenshot");
    }
  }, [screenshotMode]);

  const registerNavigate = useCallback((fn: (path: string) => void) => {
    navRef.current = fn;
  }, []);

  const navigateTo = useCallback((path: string) => {
    navRef.current(path);
  }, []);

  const toggleTheme = useCallback(
    (e?: React.MouseEvent) => {
      const next: "paper" | "night" = theme === "paper" ? "night" : "paper";
      const applyTheme = () => {
        setTheme(next);
        localStorage.setItem("hr_sage_theme", next);
        if (next === "night") {
          document.documentElement.setAttribute("data-theme", "night");
        } else {
          document.documentElement.removeAttribute("data-theme");
        }
      };

      const doc = document as Document & {
        startViewTransition?: (cb: () => void) => { ready: Promise<void> };
      };

      if (!doc.startViewTransition || prefersReducedMotion()) {
        applyTheme();
        return;
      }

      const x = e?.clientX ?? window.innerWidth / 2;
      const y = e?.clientY ?? 36;
      const endRadius = Math.hypot(
        Math.max(x, window.innerWidth - x),
        Math.max(y, window.innerHeight - y)
      );

      const transition = doc.startViewTransition(applyTheme);
      transition.ready
        .then(() => {
          document.documentElement.animate(
            {
              clipPath: [
                `circle(0px at ${x}px ${y}px)`,
                `circle(${endRadius}px at ${x}px ${y}px)`,
              ],
            },
            {
              duration: 420,
              easing: "cubic-bezier(0.22, 1, 0.36, 1)",
              pseudoElement: "::view-transition-new(root)",
            }
          );
        })
        .catch(() => {});
    },
    [theme]
  );

  // Global keyboard shortcuts (Ctrl/Cmd+K, /, G+D, T, E, ?)
  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setCommandOpen((prev) => !prev);
        return;
      }

      const target = e.target as HTMLElement | null;
      const isTyping =
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          target.isContentEditable);

      if (isTyping) return;

      if (e.key === "?") {
        e.preventDefault();
        setShortcutsOpen((prev) => !prev);
        return;
      }

      if (e.key === "/") {
        e.preventDefault();
        window.dispatchEvent(new CustomEvent("hr-sage:focus-chat"));
        return;
      }

      const key = e.key.toLowerCase();
      if (key === "g") {
        gPressedAtRef.current = Date.now();
        return;
      }
      if (key === "d" && Date.now() - gPressedAtRef.current < 900) {
        e.preventDefault();
        gPressedAtRef.current = 0;
        navRef.current("/policies");
        return;
      }

      if (key === "t") {
        window.dispatchEvent(new CustomEvent("hr-sage:toggle-trace"));
      } else if (key === "e") {
        window.dispatchEvent(new CustomEvent("hr-sage:toggle-evidence"));
      }
    }

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  return (
    <UiContext.Provider
      value={{
        theme,
        toggleTheme,
        commandOpen,
        setCommandOpen,
        shortcutsOpen,
        setShortcutsOpen,
        railCollapsed,
        setRailCollapsed,
        demoMode,
        setDemoMode,
        toggleDemoMode,
        demoStepIndex,
        setDemoStepIndex,
        screenshotMode,
        setScreenshotMode,
        toggleScreenshotMode,
        navigateTo,
        registerNavigate,
      }}
    >
      {children}
    </UiContext.Provider>
  );
}

export function useUi(): UiContextValue {
  const ctx = useContext(UiContext);
  if (!ctx) throw new Error("useUi must be used inside UiProvider");
  return ctx;
}
