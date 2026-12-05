# HR SAGE UI Notes & Modification Guide (`docs/UI_NOTES.md`)

This document tracks every UI enhancement added across the redesign tasks so you can explain and customize them during your viva and practical.

---

## Task 1: Demo / Presenter Mode & Hold-to-Sign

### What Was Added
- **Scripted 10-Step Config (`frontend/src/config/demoSteps.ts`):** Central array `DEMO_STEPS` covering all 10 viva scenarios (answerable, missing-context clarification, outdated `v1` vs `v2`, conflict detection, allowlisted web search, OCR scanned PDF, hold-to-sign leave draft, unanswerable escalation, Policy Upload & Diff, and FAQ Insights).
- **Demo Mode State (`frontend/src/context/UiContext.tsx`):** Added `demoMode`, `toggleDemoMode`, and `demoStepIndex` shared across the top bar (`LayoutShell.tsx`), `Ctrl+K` palette (`CommandPalette.tsx`), and presenter deck.
- **Floating Presenter Panel (`frontend/src/components/DemoPresenterPanel.tsx`):** Shows step progress (`1 / 10`), feature stamp, caption, "What should happen" hint, Previous/Next buttons (`ArrowLeft`/`ArrowRight` keys), Exit, and a **Pre-fill & Send Question** / **Open Page** action that triggers the real API via custom browser events (`hr-sage:run-demo-step`) caught in `ChatDeskPage.tsx`.
- **Hold-to-Sign Action Draft (`frontend/src/components/ActionDraftCard.tsx`):** Replaced single-click submission with an 850ms press-and-hold signature stroke (`requestAnimationFrame` + SVG `strokeDashoffset`, accessible via pointer hold or `Space`/`Enter` hold) before calling `POST /api/actions/{id}/confirm`.

### How to Modify
- **Edit or reorder demo questions:** Edit `DEMO_STEPS` in `frontend/src/config/demoSteps.ts` (no component edits needed).
- **Adjust Hold-to-Sign duration:** Change `HOLD_MS` (default `850`) at the top of `frontend/src/components/ActionDraftCard.tsx`.
