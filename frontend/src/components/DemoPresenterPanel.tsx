import { useEffect } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { ArrowLeft, ArrowRight, Play, X } from "lucide-react";
import { DEMO_STEPS, DemoStepConfig } from "../config/demoSteps";
import { useAuth } from "../context/AuthContext";
import { showStampToast, useUi } from "../context/UiContext";
import { SPRING_SNAPPY } from "../styles/motion";
import { InkButton } from "./InkButton";
import { StampBadge } from "./StampBadge";

/** Slim floating 10-step viva/presenter deck driving real API flows without mocking results. */
export function DemoPresenterPanel() {
  const { user } = useAuth();
  const { demoMode, setDemoMode, demoStepIndex, setDemoStepIndex } = useUi();
  const navigate = useNavigate();
  const location = useLocation();
  const reduced = useReducedMotion();

  const total = DEMO_STEPS.length;
  const step: DemoStepConfig = DEMO_STEPS[Math.min(demoStepIndex, total - 1)];

  useEffect(() => {
    if (!demoMode) return;
    function onKeyDown(e: KeyboardEvent) {
      const target = e.target as HTMLElement | null;
      const isTyping =
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          target.isContentEditable);
      if (isTyping) return;

      if (e.key === "ArrowRight") {
        e.preventDefault();
        setDemoStepIndex(Math.min(total - 1, demoStepIndex + 1));
      } else if (e.key === "ArrowLeft") {
        e.preventDefault();
        setDemoStepIndex(Math.max(0, demoStepIndex - 1));
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [demoMode, demoStepIndex, setDemoStepIndex, total]);

  function runCurrentStep() {
    if (step.kind === "navigate" && step.route) {
      if (
        step.requiredRoleHint &&
        user &&
        user.role !== "admin" &&
        user.role !== step.requiredRoleHint
      ) {
        if (step.route === "/hr/upload") {
          navigate("/policies");
          showStampToast(
            "ROLE NOTE",
            "clarify",
            "Opened Policy Library (Employee view). Sign in as HR/Admin for Upload & OCR."
          );
          return;
        }
        showStampToast(
          "HR / ADMIN ONLY",
          "clarify",
          `Sign in as Meera Nair (HR) or Rohan Kulkarni (Admin) to view ${step.route}.`
        );
        return;
      }
      navigate(step.route);
      return;
    }

    if (step.kind === "chat" && step.question) {
      const dispatchQuestion = () => {
        window.dispatchEvent(
          new CustomEvent("hr-sage:run-demo-step", {
            detail: {
              question: step.question,
              contextOverride: step.contextOverride ?? null,
            },
          })
        );
      };
      if (location.pathname !== "/desk") {
        navigate("/desk");
        setTimeout(dispatchQuestion, 140);
      } else {
        dispatchQuestion();
      }
    }
  }

  const roleMismatch =
    step.requiredRoleHint &&
    user &&
    user.role !== "admin" &&
    user.role !== step.requiredRoleHint;

  return (
    <AnimatePresence>
      {demoMode && (
        <motion.aside
          aria-label="Demo Presenter Panel"
          className="demo-presenter-panel"
          initial={reduced ? { opacity: 0 } : { opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          exit={reduced ? { opacity: 0 } : { opacity: 0, y: 16 }}
          transition={SPRING_SNAPPY}
        >
          {/* Thin progress bar along top edge */}
          <div
            aria-hidden="true"
            style={{
              height: "3px",
              width: "100%",
              background: "var(--bg-inset)",
              borderRadius: "2px",
              overflow: "hidden",
              marginBottom: "0.6rem",
            }}
          >
            <div
              style={{
                height: "100%",
                width: `${((demoStepIndex + 1) / total) * 100}%`,
                background: "var(--accent-primary)",
                transition: "width 240ms cubic-bezier(0.22, 1, 0.36, 1)",
              }}
            />
          </div>

          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "0.5rem", flexWrap: "wrap" }}>
            <div style={{ display: "flex", alignItems: "center", gap: "0.5rem", flexWrap: "wrap" }}>
              <span className="font-mono" style={{ fontSize: "0.72rem", fontWeight: 600, color: "var(--accent-primary)" }}>
                DEMO {demoStepIndex + 1} / {total}
              </span>
              <StampBadge label={step.featureName} variant="external" slam={false} />
            </div>
            <button
              type="button"
              className="btn"
              aria-label="Exit Demo mode"
              style={{ padding: "0.2rem 0.45rem", fontSize: "0.74rem" }}
              onClick={() => setDemoMode(false)}
            >
              <X size={13} />
              <span>Exit</span>
            </button>
          </div>

          <div style={{ marginTop: "0.45rem" }}>
            <strong style={{ fontSize: "0.95rem" }}>{step.title}</strong>
            <p style={{ margin: "0.22rem 0", fontSize: "0.82rem", color: "var(--ink-primary)" }}>
              {step.caption}
            </p>
            <div className="font-mono" style={{ fontSize: "0.73rem", color: "var(--ink-muted)" }}>
              What should happen: {step.expectedHint}
            </div>
            {roleMismatch && (
              <div className="font-mono" style={{ fontSize: "0.72rem", color: "var(--accent-terracotta)", marginTop: "0.25rem" }}>
                Note: Signed in as {user?.role}. HR or Admin account shows the full view.
              </div>
            )}
          </div>

          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "0.5rem", marginTop: "0.7rem", flexWrap: "wrap" }}>
            <div style={{ display: "flex", gap: "0.35rem" }}>
              <button
                type="button"
                className="btn"
                style={{ padding: "0.3rem 0.55rem", fontSize: "0.78rem" }}
                disabled={demoStepIndex === 0}
                onClick={() => setDemoStepIndex(Math.max(0, demoStepIndex - 1))}
              >
                <ArrowLeft size={13} />
                <span>Prev</span>
              </button>
              <button
                type="button"
                className="btn"
                style={{ padding: "0.3rem 0.55rem", fontSize: "0.78rem" }}
                disabled={demoStepIndex === total - 1}
                onClick={() => setDemoStepIndex(Math.min(total - 1, demoStepIndex + 1))}
              >
                <span>Next</span>
                <ArrowRight size={13} />
              </button>
              <span className="font-mono" style={{ fontSize: "0.68rem", color: "var(--ink-muted)", alignSelf: "center", marginLeft: "0.25rem" }}>
                ← / → keys
              </span>
            </div>

            <InkButton
              type="button"
              variant="primary"
              style={{ padding: "0.35rem 0.75rem", fontSize: "0.8rem" }}
              onClick={runCurrentStep}
            >
              <Play size={13} />
              <span>{step.kind === "chat" ? "Pre-fill & Send Question" : "Open Page"}</span>
            </InkButton>
          </div>
        </motion.aside>
      )}
    </AnimatePresence>
  );
}
