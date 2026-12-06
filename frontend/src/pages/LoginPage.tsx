import React, { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  DndContext,
  DragEndEvent,
  DragOverlay,
  DragStartEvent,
  PointerSensor,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
} from "@dnd-kit/core";
import { motion, useMotionValue, useReducedMotion, useSpring } from "motion/react";
import { CreditCard, Moon, Sun } from "lucide-react";
import { apiFetch, DemoAccount } from "../api/client";
import { useAuth } from "../context/AuthContext";
import { showStampToast, useUi } from "../context/UiContext";
import { InkButton } from "../components/InkButton";
import { StampBadge } from "../components/StampBadge";
import { SPRING_SNAPPY, SPRING_SOFT } from "../styles/motion";

function LanyardCard({
  account,
  index,
  onClickSignIn,
}: {
  account: DemoAccount;
  index: number;
  onClickSignIn: (acc: DemoAccount) => void;
}) {
  const reduced = useReducedMotion();
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({
    id: account.email,
    data: { account },
  });

  const [name, subtitle] = account.label.split(" · ");

  return (
    <motion.div
      ref={setNodeRef}
      {...listeners}
      {...attributes}
      initial={reduced ? { opacity: 0 } : { opacity: 0, y: 14, rotate: index % 2 === 0 ? -1.4 : 1.4 }}
      animate={{ opacity: isDragging ? 0.45 : 1, y: 0, rotate: index % 2 === 0 ? -1 : 1 }}
      whileHover={
        reduced
          ? undefined
          : {
              y: -4,
              rotate: [index % 2 === 0 ? -1 : 1, -3.2, 2.4, -0.8, 0],
              transition: { duration: 0.45 },
            }
      }
      transition={{ ...SPRING_SOFT, delay: index * 0.06 }}
      onClick={() => onClickSignIn(account)}
      className="lanyard-card"
      role="button"
      tabIndex={0}
      aria-label={`Demo account ${account.label}. Drag to badge reader or click to sign in.`}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          onClickSignIn(account);
        }
      }}
    >
      {/* Lanyard strap visual */}
      <div
        aria-hidden="true"
        style={{
          position: "absolute",
          top: "-18px",
          left: "50%",
          width: "2px",
          height: "18px",
          background: "var(--border-hairline)",
          transform: "translateX(-50%)",
        }}
      />
      <div className="lanyard-slot-hole" aria-hidden="true" />
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "0.4rem" }}>
        <StampBadge
          label={account.role.toUpperCase()}
          variant={account.role === "admin" ? "external" : account.role === "hr" ? "clarify" : "verified"}
          slam={false}
        />
        <span className="font-mono" style={{ fontSize: "0.66rem", color: "var(--ink-muted)" }}>
          {account.location}
        </span>
      </div>
      <div style={{ fontWeight: 600, fontSize: "0.95rem", marginTop: "0.55rem" }}>{name}</div>
      <div style={{ fontSize: "0.78rem", color: "var(--ink-muted)" }}>{subtitle || account.job_title}</div>
      <div className="font-mono" style={{ fontSize: "0.68rem", color: "var(--ink-muted)", marginTop: "0.45rem" }}>
        {account.employment_type} · drag or click
      </div>
    </motion.div>
  );
}

function BadgeReaderSlot({
  rejected,
  verifying,
}: {
  rejected: boolean;
  verifying: boolean;
}) {
  const { isOver, setNodeRef } = useDroppable({ id: "badge-reader-slot" });
  const reduced = useReducedMotion();

  return (
    <motion.div
      ref={setNodeRef}
      animate={
        rejected && !reduced
          ? { x: [0, -10, 10, -6, 6, 0] }
          : { x: 0 }
      }
      transition={{ duration: 0.36 }}
      className={`badge-reader-slot${isOver ? " over" : ""}${rejected ? " error" : ""}`}
    >
      <div style={{ display: "flex", alignItems: "center", gap: "0.7rem" }}>
        <CreditCard size={20} style={{ color: rejected ? "var(--accent-terracotta)" : "var(--accent-primary)" }} />
        <div>
          <div style={{ fontWeight: 600, fontSize: "0.88rem" }}>
            {verifying
              ? "Reading staff badge..."
              : isOver
              ? "Release badge to sign in"
              : "Staff Badge Reader Slot"}
          </div>
          <div className="font-mono" style={{ fontSize: "0.72rem", color: "var(--ink-muted)" }}>
            Drop any lanyard ID card here — or click a card above
          </div>
        </div>
      </div>
      {rejected && <StampBadge label="REJECTED" variant="escalated" />}
      {!rejected && isOver && <StampBadge label="READY" variant="verified" />}
    </motion.div>
  );
}

export function LoginPage() {
  const { login, user } = useAuth();
  const { theme, toggleTheme } = useUi();
  const navigate = useNavigate();
  const reduced = useReducedMotion();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [demoAccounts, setDemoAccounts] = useState<DemoAccount[]>([]);
  const [loadingAccounts, setLoadingAccounts] = useState(true);
  const [accountsError, setAccountsError] = useState(false);
  const [activeDrag, setActiveDrag] = useState<DemoAccount | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [rejectedShake, setRejectedShake] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const sensors = useSensors(
    useSensor(PointerSensor, {
      activationConstraint: { distance: 6 },
    })
  );

  // Subtle max-3-deg pointer parallax on the staff desk scene
  const rawTiltX = useMotionValue(0);
  const rawTiltY = useMotionValue(0);
  const tiltX = useSpring(rawTiltX, SPRING_SOFT);
  const tiltY = useSpring(rawTiltY, SPRING_SOFT);

  const finePointer =
    typeof window !== "undefined" &&
    window.matchMedia?.("(pointer: fine)").matches;

  useEffect(() => {
    if (user) {
      navigate("/desk", { replace: true });
    }
  }, [user, navigate]);

  function fetchDemoAccounts() {
    setLoadingAccounts(true);
    setAccountsError(false);
    apiFetch<DemoAccount[]>("/api/auth/demo-accounts")
      .then(setDemoAccounts)
      .catch(() => {
        setDemoAccounts([]);
        setAccountsError(true);
      })
      .finally(() => setLoadingAccounts(false));
  }

  useEffect(() => {
    fetchDemoAccounts();
  }, []);

  function handleSceneMouseMove(e: React.MouseEvent<HTMLDivElement>) {
    if (reduced || !finePointer) return;
    const nx = (e.clientX / window.innerWidth - 0.5) * 2; // -1..1
    const ny = (e.clientY / window.innerHeight - 0.5) * 2;
    rawTiltY.set(nx * 2.5);
    rawTiltX.set(-ny * 2.5);
  }

  async function performLogin(targetEmail: string, targetPassword: string) {
    setError(null);
    setRejectedShake(false);
    setSubmitting(true);
    try {
      await login(targetEmail, targetPassword);
      showStampToast("ACCESS GRANTED", "verified", `Signed in as ${targetEmail}`);
      navigate("/desk", { replace: true });
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Sign-in failed";
      setError(msg);
      setRejectedShake(true);
      showStampToast("REJECTED", "escalated", msg);
      setTimeout(() => setRejectedShake(false), 600);
    } finally {
      setSubmitting(false);
    }
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    performLogin(email, password);
  }

  function handleCardQuickSignIn(acc: DemoAccount) {
    setEmail(acc.email);
    setPassword(acc.password);
    performLogin(acc.email, acc.password);
  }

  function handleDragStart(event: DragStartEvent) {
    const acc = event.active.data.current?.account as DemoAccount | undefined;
    if (acc) setActiveDrag(acc);
  }

  function handleDragEnd(event: DragEndEvent) {
    const acc = event.active.data.current?.account as DemoAccount | undefined;
    setActiveDrag(null);
    if (event.over?.id === "badge-reader-slot" && acc) {
      setEmail(acc.email);
      setPassword(acc.password);
      performLogin(acc.email, acc.password);
    }
  }

  return (
    <div
      onMouseMove={handleSceneMouseMove}
      style={{
        minHeight: "100vh",
        display: "flex",
        flexDirection: "column",
        justifyContent: "space-between",
        padding: "1.5rem 1.5rem 1rem",
        perspective: "1100px",
      }}
    >
      <div style={{ maxWidth: "1040px", width: "100%", margin: "0 auto", display: "flex", justifyContent: "flex-end" }}>
        <button
          type="button"
          className="btn"
          style={{ padding: "0.35rem 0.7rem", fontSize: "0.82rem" }}
          onClick={(e) => toggleTheme(e)}
        >
          {theme === "night" ? <Sun size={14} /> : <Moon size={14} />}
          <span>{theme === "night" ? "Paper Desk" : "Night Desk"}</span>
        </button>
      </div>

      <DndContext sensors={sensors} onDragStart={handleDragStart} onDragEnd={handleDragEnd}>
        <div
          style={{
            maxWidth: "1040px",
            width: "100%",
            margin: "1.25rem auto 2rem",
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(320px, 1fr))",
            gap: "2.25rem",
            alignItems: "start",
          }}
        >
          {/* Left: Staff Desk & Lanyard ID Cards */}
          <div>
            <div style={{ display: "flex", alignItems: "center", gap: "0.75rem", flexWrap: "wrap" }}>
              <StampBadge label="SYNTHETIC DATA · KESTREL SYSTEMS" variant="verified" />
              <span className="handwritten-note">pick a staff pass to enter</span>
            </div>

            <h1 style={{ fontSize: "2.55rem", marginTop: "0.85rem", lineHeight: 1.1 }}>
              HR SAGE
            </h1>
            <p style={{ color: "var(--ink-muted)", fontSize: "1.02rem", marginTop: "0.55rem", maxWidth: "52ch" }}>
              Enterprise HR Copilot for <strong>Kestrel Systems Pvt. Ltd.</strong> — retrieves
              policies, inspects scanned OCR pages, flags conflicts, and verifies evidence before
              answering.
            </p>

            <hr className="ledger-rule" />

            <div>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline" }}>
                <span style={{ fontWeight: 600, fontSize: "0.9rem" }}>
                  Demo Accounts (Staff Lanyards)
                </span>
                <span className="font-mono" style={{ fontSize: "0.72rem", color: "var(--ink-muted)" }}>
                  Drag to reader or click
                </span>
              </div>

              <div className="lanyard-grid" style={{ paddingTop: "0.65rem" }}>
                {loadingAccounts && (
                  <div className="paper-panel" style={{ gridColumn: "1 / -1", padding: "0.9rem" }}>
                    <div className="font-mono" style={{ fontSize: "0.78rem", color: "var(--ink-muted)" }}>
                      Connecting to HR SAGE server (first wake-up on free hosting can take ~30–50s)...
                    </div>
                  </div>
                )}
                {!loadingAccounts && accountsError && demoAccounts.length === 0 && (
                  <div
                    className="paper-panel"
                    style={{
                      gridColumn: "1 / -1",
                      padding: "0.9rem",
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "center",
                      gap: "0.75rem",
                      flexWrap: "wrap",
                    }}
                  >
                    <span className="font-mono" style={{ fontSize: "0.76rem", color: "var(--ink-muted)" }}>
                      Backend server is still waking up or unreachable.
                    </span>
                    <button type="button" className="btn" onClick={fetchDemoAccounts}>
                      Retry
                    </button>
                  </div>
                )}
                {demoAccounts.map((acc, idx) => (
                  <LanyardCard
                    key={acc.email}
                    account={acc}
                    index={idx}
                    onClickSignIn={handleCardQuickSignIn}
                  />
                ))}
              </div>

              <div style={{ marginTop: "1rem" }}>
                <BadgeReaderSlot rejected={rejectedShake} verifying={submitting} />
              </div>
            </div>
          </div>

          {/* Right: Manual Sign-In Ledger Sheet with subtle pointer parallax */}
          <motion.div
            style={
              reduced || !finePointer
                ? { padding: "1.7rem" }
                : { padding: "1.7rem", rotateX: tiltX, rotateY: tiltY, transformStyle: "preserve-3d" }
            }
            animate={rejectedShake && !reduced ? { x: [0, -8, 8, -5, 5, 0] } : { x: 0 }}
            transition={SPRING_SNAPPY}
            className="paper-panel"
          >
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <h2 style={{ fontSize: "1.35rem" }}>Desk Sign-In</h2>
              {rejectedShake && <StampBadge label="INVALID" variant="escalated" />}
            </div>
            <p style={{ fontSize: "0.85rem", color: "var(--ink-muted)", marginTop: "0.25rem" }}>
              Enter credentials manually or drop a lanyard pass into the badge reader.
            </p>

            <form onSubmit={handleSubmit} style={{ display: "flex", flexDirection: "column", gap: "0.95rem", marginTop: "1.1rem" }}>
              <div>
                <label htmlFor="login-email" style={{ display: "block", fontSize: "0.84rem", fontWeight: 500, marginBottom: "0.3rem" }}>
                  Work Email
                </label>
                <input
                  id="login-email"
                  type="email"
                  required
                  className="input-field"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="name@kestrel.demo"
                />
              </div>

              <div>
                <label htmlFor="login-password" style={{ display: "block", fontSize: "0.84rem", fontWeight: 500, marginBottom: "0.3rem" }}>
                  Password
                </label>
                <input
                  id="login-password"
                  type="password"
                  required
                  className="input-field"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter password"
                />
              </div>

              {error && (
                <div
                  role="alert"
                  style={{
                    padding: "0.6rem 0.75rem",
                    border: "1px solid var(--accent-terracotta)",
                    color: "var(--accent-terracotta)",
                    fontSize: "0.85rem",
                    borderRadius: "var(--radius-sm)",
                  }}
                >
                  {error}
                </div>
              )}

              <InkButton
                type="submit"
                variant="primary"
                magnetic
                disabled={submitting}
                style={{ justifyContent: "center" }}
              >
                {submitting ? "Verifying badge..." : "Open HR Desk"}
              </InkButton>
            </form>

            <hr className="ledger-rule" />

            <div style={{ display: "flex", justifyContent: "space-between", fontSize: "0.8rem", color: "var(--ink-muted)" }}>
              <Link to="/about">Scope &amp; limitations</Link>
              <span className="font-mono">JWT + Backend RBAC</span>
            </div>
          </motion.div>
        </div>

        <DragOverlay>
          {activeDrag && (
            <div className="lanyard-card" style={{ width: "210px", boxShadow: "0 12px 24px rgba(0,0,0,0.14)", rotate: "2deg" }}>
              <div className="lanyard-slot-hole" />
              <StampBadge label={activeDrag.role.toUpperCase()} variant="verified" slam={false} />
              <div style={{ fontWeight: 600, marginTop: "0.45rem" }}>
                {activeDrag.label.split(" · ")[0]}
              </div>
              <div className="font-mono" style={{ fontSize: "0.72rem", color: "var(--ink-muted)" }}>
                {activeDrag.location}
              </div>
            </div>
          )}
        </DragOverlay>
      </DndContext>

      <footer className="desk-footer" style={{ gridColumn: "auto", maxWidth: "1040px", width: "100%", margin: "0 auto" }}>
        <span>
          <strong>Limitation:</strong> The assistant supports HR decisions. It does not replace HR
          approval or legal interpretation.
        </span>
        <span className="font-mono">Demo uses synthetic data and mock HR actions.</span>
      </footer>
    </div>
  );
}
