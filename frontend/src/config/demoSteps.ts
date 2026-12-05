/**
 * Single configuration source for the 10-step Demo / Presenter mode.
 * Edit questions, captions, or expected hints here without touching component code.
 */

export interface DemoStepConfig {
  id: number;
  title: string;
  featureName: string;
  kind: "chat" | "navigate";
  question?: string;
  contextOverride?: Record<string, string>;
  route?: string;
  requiredRoleHint?: "hr" | "admin";
  caption: string;
  expectedHint: string;
}

export const DEMO_STEPS: DemoStepConfig[] = [
  {
    id: 1,
    title: "Answerable Policy Question",
    featureName: "Evidence Passport & Live Trace",
    kind: "chat",
    question: "How many days of annual paid leave do full-time employees get?",
    contextOverride: { employment_type: "full_time", location: "Pune" },
    caption:
      "Point out the VERIFIED stamp, inline citation pill, and the Evidence Passport drawer highlighting the exact supporting sentence.",
    expectedHint:
      "Should answer 22 working days citing Leave and Attendance Policy (v2, Section 2.1, eff. 2026-01-01).",
  },
  {
    id: 2,
    title: "Missing Employee Context",
    featureName: "Smart Clarification",
    kind: "chat",
    question: "How many leave days am I eligible for?",
    contextOverride: { employment_type: "unspecified", location: "Pune" },
    caption:
      "Switches context to 'unspecified' so Query Agent detects missing employment_type and renders inline quick-reply chips instead of guessing.",
    expectedHint:
      "Should stamp NEEDS CLARIFICATION and show quick-reply chips (Full-Time Pune, Bengaluru, Intern Delhi).",
  },
  {
    id: 3,
    title: "Outdated Policy Comparison",
    featureName: "Version Freshness (v1 vs v2)",
    kind: "chat",
    question: "What was the annual leave entitlement in the old v1 policy compared to current v2?",
    contextOverride: { employment_type: "full_time", location: "Pune" },
    caption:
      "Shows that Retrieval Agent prioritizes active v2 while referencing superseded v1 when historical context is requested.",
    expectedHint:
      "Should cite v2 (22 days) as current and note superseded v1.",
  },
  {
    id: 4,
    title: "Conflicting Clauses Across Policies",
    featureName: "Conflict Detection & Escalation",
    kind: "chat",
    question: "Can full-time employees work from home 3 days a week from Delhi without manager approval?",
    contextOverride: { employment_type: "full_time", location: "Delhi" },
    caption:
      "Demonstrates cross-policy conflict detection: Leave Policy v2 (2 days/wk, Pune/Bengaluru, approval) vs Company Procedures v1 (3 days/wk, all offices).",
    expectedHint:
      "Should flag the conflict, stamp ESCALATED TO HR, and create an HR ticket.",
  },
  {
    id: 5,
    title: "Statutory Web-Search Fallback",
    featureName: "Allowlisted External Sources",
    kind: "chat",
    question: "What is the current statutory EPF wage ceiling and employer contribution under EPFO rules?",
    contextOverride: { employment_type: "full_time", location: "Pune" },
    caption:
      "Internal policy defers to Indian statutory law, triggering WEB_SEARCH restricted strictly to allowlisted .gov.in domains.",
    expectedHint:
      "Should show EXTERNAL SOURCE badge (or escalate safely if offline) and state company policy takes priority.",
  },
  {
    id: 6,
    title: "Scanned PDF Question (OCR)",
    featureName: "Per-Page OCR & Confidence",
    kind: "chat",
    question: "What is the airport cab reimbursement cap?",
    contextOverride: { employment_type: "full_time", location: "Pune" },
    caption:
      "Retrieves text extracted via OCR from Travel_Reimbursement_Addendum_SCANNED.pdf and displays the SCANNED · OCR confidence stamp.",
    expectedHint:
      "Should answer Rs. 1,800 per one-way trip with a SCANNED · OCR badge in the Evidence Passport.",
  },
  {
    id: 7,
    title: "Leave Request Draft (Hold-to-Sign)",
    featureName: "HR Action Autopilot",
    kind: "chat",
    question: "Apply for 2 days of annual leave starting 2026-04-20",
    contextOverride: { employment_type: "full_time", location: "Pune" },
    caption:
      "Pre-fills an editable Leave Request draft; nothing submits to MockHRISProvider until the employee completes Hold-to-Sign.",
    expectedHint:
      "Should stamp ACTION DRAFT and render the editable form with Hold-to-Sign & Cancel Draft.",
  },
  {
    id: 8,
    title: "Unanswerable Question Escalation",
    featureName: "Autonomous Investigation & Abstain",
    kind: "chat",
    question: "Does Kestrel Systems reimburse cryptocurrency hardware wallets?",
    contextOverride: { employment_type: "full_time", location: "Pune" },
    caption:
      "Click Show Trace to watch Autonomous Investigation run across domains before safely abstaining and creating an HR ticket.",
    expectedHint:
      "Should run INVESTIGATE rounds, abstain without guessing, stamp ESCALATED TO HR, and open a ticket.",
  },
  {
    id: 9,
    title: "Policy Upload & Redline Diff",
    featureName: "Policy Change Intelligence",
    kind: "navigate",
    route: "/hr/upload",
    requiredRoleHint: "hr",
    caption:
      "Requires HR or Admin role. Click 'Change Diff' on Leave and Attendance Policy v2 to show section-by-section redlines and conflict alerts.",
    expectedHint:
      "Opens Policy Upload & OCR (or Policies page if signed in as Employee); inspect v2 vs v1 redline diff.",
  },
  {
    id: 10,
    title: "HR FAQ Insights Dashboard",
    featureName: "HR FAQ Insights & Policy Gaps",
    kind: "navigate",
    route: "/hr/insights",
    requiredRoleHint: "hr",
    caption:
      "Requires HR or Admin role. Shows anonymized query clusters, topic bars, escalation rate, and suggested policy gaps.",
    expectedHint:
      "Opens FAQ Insights populated from real anonymized QueryLog entries and flagged tickets.",
  },
];
