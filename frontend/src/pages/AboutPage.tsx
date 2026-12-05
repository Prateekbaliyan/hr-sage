import { useEffect, useState } from "react";
import { motion, useReducedMotion } from "motion/react";
import { Pause, Play, RotateCcw, ShieldCheck, StepBack, StepForward } from "lucide-react";
import { StampBadge } from "../components/StampBadge";
import { SPRING_SNAPPY } from "../styles/motion";

interface ArchNode {
  id: string;
  label: string;
  layer: "flow" | "agent" | "knowledge" | "security";
  tech: string;
  files: string[];
  explanation: string;
}

const ARCH_NODES: ArchNode[] = [
  // Primary Request Flow
  {
    id: "employee",
    label: "Employee",
    layer: "flow",
    tech: "Authenticated User (Employee / HR / Admin)",
    files: ["frontend/src/pages/LoginPage.tsx", "data/employees.json"],
    explanation:
      "Asks natural-language HR questions, sets editable context chips (role, location, employment type), and confirms prepared HR actions.",
  },
  {
    id: "web_chat",
    label: "Web Chat",
    layer: "flow",
    tech: "React 19 + TypeScript + Vite + SSE",
    files: ["frontend/src/pages/ChatDeskPage.tsx", "frontend/src/components/EvidenceDrawer.tsx"],
    explanation:
      "3-zone ledger interface displaying streamed execution trace steps, Evidence Passport citations, clarification chips, and action draft forms.",
  },
  {
    id: "backend",
    label: "Backend (API + login)",
    layer: "flow",
    tech: "FastAPI + Pydantic v2 + SQLite + PyJWT",
    files: ["backend/app/main.py", "backend/app/auth.py", "backend/app/routers/chat.py"],
    explanation:
      "Validates JWT tokens, enforces role-based access control (RBAC) server-side, persists conversations/tickets, and streams SSE events.",
  },
  {
    id: "agent_manager",
    label: "Agent Manager",
    layer: "flow",
    tech: "LangGraph StateGraph + Conditional Edges",
    files: ["backend/app/agents/graph.py", "backend/app/agents/state.py"],
    explanation:
      "Orchestrates the specialized agents and routes after verification across ANSWER, CLARIFY, INVESTIGATE (max 2 loops), WEB_SEARCH, ESCALATE, or PREPARE_ACTION.",
  },
  {
    id: "response",
    label: "Response",
    layer: "flow",
    tech: "SSE Complete Payload + Evidence Passport",
    files: ["backend/app/routers/chat.py", "frontend/src/components/TraceTimeline.tsx"],
    explanation:
      "Delivers the grounded cited answer, clarification options, escalation ticket, or confirmation-gated HR action draft back to the desk.",
  },

  // 4 Specialized Agents
  {
    id: "query_agent",
    label: "Query Agent",
    layer: "agent",
    tech: "LLM JSON Mode (Groq / Gemini) + Heuristic Guard",
    files: ["backend/app/agents/query_agent.py", "backend/app/llm/client.py"],
    explanation:
      "Detects intent and HR domain, extracts entities (leave type, dates, days), and catches missing context like unspecified employment type.",
  },
  {
    id: "retrieval_agent",
    label: "Retrieval Agent",
    layer: "agent",
    tech: "Hybrid RRF (Chroma + BM25) + RBAC Filter",
    files: ["backend/app/agents/retrieval_agent.py", "backend/app/retrieval/hybrid.py"],
    explanation:
      "Searches internal HR policy chunks using semantic + keyword RRF fusion, strictly filtered by user access level and preferring active versions.",
  },
  {
    id: "verification_agent",
    label: "Verification Agent",
    layer: "agent",
    tech: "Sufficiency, OCR Confidence & Conflict Checker",
    files: ["backend/app/agents/verification_agent.py"],
    explanation:
      "Evaluates evidence sufficiency, lowers trust on low-confidence OCR scans (<70%), and flags cross-document policy conflicts before answering.",
  },
  {
    id: "action_response_agent",
    label: "Action / Response Agent",
    layer: "agent",
    tech: "Grounded Synthesis + Draft & Ticket Builder",
    files: ["backend/app/agents/action_response_agent.py"],
    explanation:
      "Writes the cited answer, asks clarifying follow-ups, escalates unclear or conflicting cases to HR tickets, or prepares HR action drafts.",
  },

  // Knowledge, Tools & Supporting Services
  {
    id: "hr_documents",
    label: "HR Documents",
    layer: "knowledge",
    tech: "PyMuPDF + python-docx + Tesseract / RapidOCR",
    files: ["backend/app/ingestion/parser.py", "backend/app/ingestion/ocr.py", "backend/app/ingestion/diff.py"],
    explanation:
      "Ingests text PDFs, scanned PDFs, mixed PDFs, DOCX, and images with per-page OCR confidence tracking and section-by-section version diffing.",
  },
  {
    id: "search_index",
    label: "Search Index",
    layer: "knowledge",
    tech: "Chroma Vector Store + rank_bm25 + all-MiniLM-L6-v2",
    files: ["backend/app/retrieval/vector_store.py", "backend/app/retrieval/bm25_store.py", "backend/app/retrieval/embeddings.py"],
    explanation:
      "Stores section-aware policy chunks with local embeddings and BM25 keyword tokens, preserving version, effective date, and OCR metadata.",
  },
  {
    id: "hr_tools",
    label: "HR Tools",
    layer: "knowledge",
    tech: "HRISProvider Interface + MockHRISProvider",
    files: ["backend/app/tools/hr_actions.py", "backend/app/routers/actions.py"],
    explanation:
      "Provides mock APIs behind an abstract HRIS interface for leave requests, HR tickets, and onboarding checklists—swappable for real HRIS later.",
  },
  {
    id: "external_sources",
    label: "External Sources",
    layer: "knowledge",
    tech: "DuckDuckGo (ddgs) / Tavily + Domain Allowlist",
    files: ["backend/app/tools/web_search.py"],
    explanation:
      "Searches official Indian labour, EPFO, and tax portals only when internal policy is inadequate. Always labelled External; company policy takes priority.",
  },

  // Security Cross-Cutting Bar
  {
    id: "sec_rbac",
    label: "Login & Role-Based Access",
    layer: "security",
    tech: "JWT + Backend RBAC Dependencies",
    files: ["backend/app/auth.py", "backend/app/routers/documents.py"],
    explanation:
      "Enforces employee/intern/HR/admin permissions on every API route, file download, and vector/BM25 query.",
  },
  {
    id: "sec_pii",
    label: "Protect Employee Data",
    layer: "security",
    tech: "Minimum Context Prompting + Anonymized QueryLog",
    files: ["backend/app/agents/query_agent.py", "backend/app/routers/chat.py"],
    explanation:
      "Withholds email, full name, and employee ID from LLM prompts, and stores FAQ analytics without user IDs.",
  },
  {
    id: "sec_audit",
    label: "Audit Log",
    layer: "security",
    tech: "SQLite AuditLog + PII Key Redaction",
    files: ["backend/app/audit.py", "backend/app/routers/admin.py"],
    explanation:
      "Records logins, uploads, OCR re-runs, escalations, confirmed actions, and settings changes with sensitive fields redacted.",
  },
  {
    id: "sec_confirm",
    label: "Confirm Before Submitting",
    layer: "security",
    tech: "Draft State + Hold-to-Sign Gate",
    files: ["backend/app/routers/actions.py", "frontend/src/components/ActionDraftCard.tsx"],
    explanation:
      "Actions stay as editable drafts until the employee explicitly completes Hold-to-Sign confirmation.",
  },
];

interface FlowStep {
  stepNumber: number;
  workflowName: string;
  activeNodeIds: string[];
  summary: string;
}

const WORKFLOW_FLOW: FlowStep[] = [
  {
    stepNumber: 1,
    workflowName: "Ask",
    activeNodeIds: ["employee", "web_chat", "backend", "sec_rbac"],
    summary:
      "Employee submits a question in Web Chat. Backend authenticates the JWT and starts an SSE trace stream.",
  },
  {
    stepNumber: 2,
    workflowName: "Understand",
    activeNodeIds: ["agent_manager", "query_agent", "sec_pii"],
    summary:
      "Query Agent identifies intent, HR domain, and entities using non-PII context—routing to CLARIFY if details are missing.",
  },
  {
    stepNumber: 3,
    workflowName: "Retrieve",
    activeNodeIds: ["retrieval_agent", "search_index", "hr_documents"],
    summary:
      "Retrieval Agent queries Chroma + BM25 via Reciprocal Rank Fusion over OCR'd and native policy chunks allowed for this user.",
  },
  {
    stepNumber: 4,
    workflowName: "Verify",
    activeNodeIds: ["verification_agent", "external_sources"],
    summary:
      "Verification Agent checks effective date, active version, OCR confidence, conflicts, and sufficiency (triggering External Sources if statutory).",
  },
  {
    stepNumber: 5,
    workflowName: "Decide",
    activeNodeIds: ["agent_manager", "verification_agent"],
    summary:
      "Agent Manager selects one path: ANSWER, CLARIFY, INVESTIGATE (up to 2 loops), WEB_SEARCH, ESCALATE, or PREPARE_ACTION.",
  },
  {
    stepNumber: 6,
    workflowName: "Act",
    activeNodeIds: ["action_response_agent", "hr_tools", "response", "web_chat", "sec_audit", "sec_confirm"],
    summary:
      "Action / Response Agent returns citations for the Evidence Passport or prepares an HR action draft gated by Hold-to-Sign and logged to AuditLog.",
  },
];

export function AboutPage() {
  const reduced = useReducedMotion();
  const [selectedId, setSelectedId] = useState<string>("agent_manager");
  const [playing, setPlaying] = useState(false);
  const [flowIdx, setFlowIdx] = useState<number>(0);

  useEffect(() => {
    if (!playing) return;
    const timer = window.setInterval(() => {
      setFlowIdx((prev) => {
        if (prev >= WORKFLOW_FLOW.length - 1) {
          setPlaying(false);
          return prev;
        }
        return prev + 1;
      });
    }, 1800);
    return () => window.clearInterval(timer);
  }, [playing]);

  const currentFlow = WORKFLOW_FLOW[flowIdx];
  const selectedNode = ARCH_NODES.find((n) => n.id === selectedId) ?? ARCH_NODES[0];

  function renderNodeButton(node: ArchNode) {
    const isSelected = node.id === selectedId;
    const isFlowActive = currentFlow.activeNodeIds.includes(node.id);
    return (
      <motion.button
        key={node.id}
        type="button"
        onClick={() => setSelectedId(node.id)}
        whileHover={reduced ? undefined : { y: -2 }}
        transition={SPRING_SNAPPY}
        className="paper-panel"
        style={{
          textAlign: "left",
          cursor: "pointer",
          padding: "0.7rem 0.8rem",
          border: isSelected
            ? "1.5px solid var(--accent-primary)"
            : isFlowActive
            ? "1.5px solid var(--accent-mustard)"
            : "1px solid var(--border-hairline)",
          background: isFlowActive
            ? "color-mix(in srgb, var(--accent-mustard) 14%, var(--bg-surface))"
            : "var(--bg-surface)",
          boxShadow: isFlowActive ? "0 0 0 2px color-mix(in srgb, var(--accent-mustard) 28%, transparent)" : "none",
        }}
      >
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "0.35rem" }}>
          <strong style={{ fontSize: "0.86rem" }}>{node.label}</strong>
          {isFlowActive && (
            <span
              className="font-mono"
              style={{
                fontSize: "0.64rem",
                color: "var(--accent-primary)",
                fontWeight: 600,
              }}
            >
              ACTIVE
            </span>
          )}
        </div>
        <div className="font-mono" style={{ fontSize: "0.7rem", color: "var(--ink-muted)", marginTop: "0.2rem" }}>
          {node.tech}
        </div>
      </motion.button>
    );
  }

  return (
    <div>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", flexWrap: "wrap", gap: "0.75rem" }}>
        <div>
          <h1 style={{ fontSize: "1.85rem" }}>Interactive System Architecture</h1>
          <p style={{ color: "var(--ink-muted)", marginTop: "0.2rem" }}>
            Click any block to inspect its role, technology, and repository file path, or play the
            6-step workflow.
          </p>
        </div>

        {/* Flow Playback Controls */}
        <div style={{ display: "flex", gap: "0.45rem", alignItems: "center", flexWrap: "wrap" }}>
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => {
              if (!playing && flowIdx >= WORKFLOW_FLOW.length - 1) setFlowIdx(0);
              setPlaying(!playing);
            }}
          >
            {playing ? <Pause size={14} /> : <Play size={14} />}
            <span>{playing ? "Pause" : "Play flow"}</span>
          </button>
          <button
            type="button"
            className="btn"
            aria-label="Previous workflow step"
            onClick={() => {
              setPlaying(false);
              setFlowIdx((i) => Math.max(0, i - 1));
            }}
          >
            <StepBack size={14} />
          </button>
          <button
            type="button"
            className="btn"
            aria-label="Next workflow step"
            onClick={() => {
              setPlaying(false);
              setFlowIdx((i) => Math.min(WORKFLOW_FLOW.length - 1, i + 1));
            }}
          >
            <StepForward size={14} />
          </button>
          <button
            type="button"
            className="btn"
            aria-label="Reset workflow step"
            onClick={() => {
              setPlaying(false);
              setFlowIdx(0);
            }}
          >
            <RotateCcw size={14} />
          </button>
        </div>
      </div>

      {/* 6-step workflow progress strip */}
      <div
        className="paper-panel"
        style={{
          marginTop: "0.85rem",
          padding: "0.75rem 1rem",
          borderLeft: "3px solid var(--accent-primary)",
        }}
      >
        <div style={{ display: "flex", gap: "0.4rem", flexWrap: "wrap", alignItems: "center" }}>
          {WORKFLOW_FLOW.map((step, idx) => (
            <button
              key={step.stepNumber}
              type="button"
              onClick={() => {
                setPlaying(false);
                setFlowIdx(idx);
              }}
              className={`btn${idx === flowIdx ? " btn-primary" : ""}`}
              style={{ padding: "0.22rem 0.6rem", fontSize: "0.76rem" }}
            >
              <span className="font-mono">{step.stepNumber}.</span> {step.workflowName}
            </button>
          ))}
        </div>
        <p style={{ margin: "0.55rem 0 0", fontSize: "0.88rem" }}>
          <strong>Step {currentFlow.stepNumber} ({currentFlow.workflowName}):</strong>{" "}
          {currentFlow.summary}
        </p>
      </div>

      <hr className="ledger-rule" />

      {/* Main Architecture Canvas + Side Inspector */}
      <div className="arch-layout-grid">
        <div style={{ display: "flex", flexDirection: "column", gap: "1rem", minWidth: 0 }}>
          {/* Row 1: Request Flow */}
          <section className="paper-panel">
            <div className="font-mono" style={{ fontSize: "0.72rem", color: "var(--ink-muted)", marginBottom: "0.55rem" }}>
              PRIMARY REQUEST FLOW
            </div>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))", gap: "0.65rem" }}>
              {ARCH_NODES.filter((n) => n.layer === "flow").map(renderNodeButton)}
            </div>
          </section>

          {/* Row 2: Specialized LangGraph Agents */}
          <section className="paper-panel">
            <div className="font-mono" style={{ fontSize: "0.72rem", color: "var(--ink-muted)", marginBottom: "0.55rem" }}>
              SPECIALIZED AGENTS (LANGGRAPH NODES)
            </div>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))", gap: "0.65rem" }}>
              {ARCH_NODES.filter((n) => n.layer === "agent").map(renderNodeButton)}
            </div>
          </section>

          {/* Row 3: Knowledge, Tools & External Sources */}
          <section className="paper-panel">
            <div className="font-mono" style={{ fontSize: "0.72rem", color: "var(--ink-muted)", marginBottom: "0.55rem" }}>
              KNOWLEDGE, TOOLS &amp; SUPPORTING SERVICES
            </div>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))", gap: "0.65rem" }}>
              {ARCH_NODES.filter((n) => n.layer === "knowledge").map(renderNodeButton)}
            </div>
          </section>

          {/* Row 4: Security Cross-Cutting Bar */}
          <section className="paper-panel" style={{ borderLeft: "3px solid var(--accent-slate)" }}>
            <div style={{ display: "flex", alignItems: "center", gap: "0.45rem", marginBottom: "0.55rem" }}>
              <ShieldCheck size={15} style={{ color: "var(--accent-slate)" }} />
              <span className="font-mono" style={{ fontSize: "0.72rem", color: "var(--ink-muted)" }}>
                SECURITY ACROSS ALL LAYERS
              </span>
            </div>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(170px, 1fr))", gap: "0.65rem" }}>
              {ARCH_NODES.filter((n) => n.layer === "security").map(renderNodeButton)}
            </div>
          </section>
        </div>

        {/* Right Side Inspector */}
        <aside className="paper-panel" style={{ position: "sticky", top: "4.5rem" }} aria-label="Component Inspector">
          <StampBadge label={selectedNode.layer.toUpperCase()} variant="external" slam={false} />
          <h2 style={{ fontSize: "1.35rem", marginTop: "0.6rem" }}>{selectedNode.label}</h2>
          <div className="font-mono" style={{ fontSize: "0.76rem", color: "var(--accent-primary)", marginTop: "0.25rem" }}>
            {selectedNode.tech}
          </div>

          <hr className="ledger-rule" style={{ margin: "0.9rem 0" }} />

          <p style={{ fontSize: "0.9rem", marginTop: 0 }}>{selectedNode.explanation}</p>

          <div className="font-mono" style={{ fontSize: "0.73rem", color: "var(--ink-muted)", marginBottom: "0.35rem" }}>
            SOURCE FILES IN THIS REPOSITORY
          </div>
          <ul style={{ listStyle: "none", padding: 0, margin: 0, display: "flex", flexDirection: "column", gap: "0.3rem" }}>
            {selectedNode.files.map((fp) => (
              <li
                key={fp}
                className="font-mono"
                style={{
                  fontSize: "0.75rem",
                  background: "var(--bg-inset)",
                  padding: "0.3rem 0.5rem",
                  borderRadius: "var(--radius-sm)",
                }}
              >
                {fp}
              </li>
            ))}
          </ul>

          <hr className="ledger-rule" style={{ margin: "1rem 0" }} />

          <div
            style={{
              padding: "0.7rem 0.8rem",
              borderLeft: "3px solid var(--accent-terracotta)",
              background: "var(--bg-inset)",
              fontSize: "0.84rem",
            }}
          >
            <strong>Limitation:</strong> The assistant supports HR decisions. It does not replace HR
            approval or legal interpretation.
          </div>
        </aside>
      </div>
    </div>
  );
}
