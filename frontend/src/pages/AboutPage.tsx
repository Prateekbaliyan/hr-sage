export function AboutPage() {
  return (
    <div style={{ maxWidth: "68ch" }}>
      <h1 style={{ fontSize: "1.85rem" }}>About HR SAGE</h1>
      <p style={{ color: "var(--ink-muted)", marginTop: "0.35rem" }}>
        Enterprise HR Copilot — Policy-Aware Agentic RAG Assistant for{" "}
        <strong>Kestrel Systems Pvt. Ltd.</strong> (synthetic demonstration environment).
      </p>

      <hr className="ledger-rule" />

      <section style={{ marginBottom: "1.4rem" }}>
        <h2 style={{ fontSize: "1.2rem", marginBottom: "0.4rem" }}>Core Limitation</h2>
        <div
          className="paper-panel"
          style={{ borderLeft: "3px solid var(--accent-terracotta)" }}
        >
          <p style={{ margin: 0 }}>
            <strong>
              The assistant supports HR decisions. It does not replace HR approval or legal
              interpretation.
            </strong>
          </p>
        </div>
      </section>

      <section style={{ marginBottom: "1.4rem" }}>
        <h2 style={{ fontSize: "1.2rem", marginBottom: "0.4rem" }}>How Answers Are Checked</h2>
        <p>
          Every inquiry passes through a 6-step pipeline (Ask, Understand, Retrieve, Verify, Decide,
          Act). When internal policy evidence is incomplete, outdated, low-confidence OCR, or
          conflicting, HR SAGE asks clarifying questions, runs targeted autonomous investigation,
          searches allowlisted official Indian labour portals when appropriate, or escalates to HR
          instead of guessing.
        </p>
      </section>

      <section>
        <h2 style={{ fontSize: "1.2rem", marginBottom: "0.4rem" }}>Synthetic Data Notice</h2>
        <p>
          All employees, leave balances, policies, scanned circulars, and HRIS action submissions in
          this workspace are synthetic demonstration data.
        </p>
      </section>
    </div>
  );
}
