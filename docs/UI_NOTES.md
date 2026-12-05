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

---

## Task 2: Interactive Architecture Page

### What Was Added
- **Interactive Architecture Explorer (`frontend/src/pages/AboutPage.tsx`):** Replaced static About prose with clickable architecture blocks matching `docs/ARCHITECTURE.md`:
  - **Primary Request Flow:** `Employee`, `Web Chat`, `Backend (API + login)`, `Agent Manager`, `Response`
  - **Specialized Agents:** `Query Agent`, `Retrieval Agent`, `Verification Agent`, `Action / Response Agent`
  - **Knowledge & Tools:** `HR Documents`, `Search Index`, `HR Tools`, `External Sources`
  - **Security Bar:** `Login & Role-Based Access`, `Protect Employee Data`, `Audit Log`, `Confirm Before Submitting`
- **Side Inspector Panel:** Clicking any block reveals its plain-language role, technology stack, and exact repository file paths alongside the required limitation statement.
- **6-Step Flow Animator:** `Play flow`, `Pause`, `Previous/Next Step`, and `Reset` highlight active nodes step by step across `Ask → Understand → Retrieve → Verify → Decide → Act`.

### How to Modify
- **Add or edit an architecture block:** Update `ARCH_NODES` or `WORKFLOW_FLOW` at the top of `frontend/src/pages/AboutPage.tsx`.


---

## Phase B & Task 3: Chat Desk Upgrades, Case File Export & Screenshot Mode

### What Was Added
- **Streaming Letter/Ledger Chat (`frontend/src/pages/ChatDeskPage.tsx`):**
  - Smooth word-by-word typewriter reveal with inline numbered citation tags `[1]`, `[2]` rendered dynamically inside assistant prose.
  - **Cursor-following Evidence Peek Tooltip:** Hovering any citation renders a floating passport summary (document title, section, effective date, snippet). Clicking opens the slide-in Evidence Drawer (`frontend/src/components/EvidenceDrawer.tsx`) with a page-flip transition, `Reenie Beanie` margin annotation, and animated highlight sweep.
  - **Sticky-Note Empty Desk:** Clickable and HTML5-draggable starter questions pinned like paper sticky notes.
  - **Smart Clarification Margin Note:** Staggered clarification chips paired with a `Reenie Beanie` margin note explaining what context was missing.
  - **Thread Search & Pinning:** Filter sidebar threads by keyword and pin conversations (persisted in `localStorage` without altering backend tables).
- **SVG Agent Pipeline Map (`frontend/src/components/TraceTimeline.tsx`):**
  - Interactive SVG track across `Query → Retrieval → Verify → Action` with an animated `INVESTIGATE LOOP` arc, an `EXTERNAL` branch for allowlisted web fallback, a travelling dot, clickable step nodes, and a toggleable `List View`.
  - Spring-animated SVG Sufficiency Dial with a threshold tick marker calibrated against the verification score.
- **Report-Friendly Case File Export (`frontend/src/components/CaseFileExportModal.tsx`):**
  - Accessible from every assistant message via **Export Case File**. Renders question, timestamp, decision badge, verification score, answer, Evidence Passport citations, and execution trace steps in a printable light-theme sheet (`@media print` in `frontend/src/styles/tokens.css`), plus **Copy as JSON**.
- **Clean Screenshot Mode (`frontend/src/context/UiContext.tsx`, `LayoutShell.tsx`, `CommandPalette.tsx`):**
  - `Shot` topbar toggle and `Ctrl+K` action set `data-screenshot="true"` on `<html>`, hiding dev/debug status pills, `.kbd-hint` tags, presenter overlay, and toasts (`[data-sonner-toaster]`).

### How to Modify
- **Customize starter sticky-note questions:** Edit the starter prompts list in `frontend/src/pages/ChatDeskPage.tsx`.
- **Adjust print styles or screenshot hide selectors:** Edit `@media print` and `[data-screenshot="true"]` rules in `frontend/src/styles/tokens.css`.

---

## Phase C: Policy Shelf, Ingestion Stepper, 3-Pane OCR & Redline Diff

### What Was Added
- **Policy Library Sheaves (`frontend/src/pages/PolicyLibraryPage.tsx`):** Animated collapsible document shelves grouped by policy domain with version timelines and quick actions for **Diff**, **OCR Preview**, and **Download**.
- **Document Upload Dropzone & Stepper (`frontend/src/pages/DocumentsManagePage.tsx`):** Full-page drag-and-drop overlay, animated 6-stage ingestion tracker (`Upload → Extract → OCR → Chunk → Embed → Index`), and a per-page confidence strip after upload.
- **3-Pane OCR Inspector (`frontend/src/components/OcrPreviewModal.tsx`):** Thumbnails on the left, live PDF/image blob viewer in the center (`/api/documents/versions/{id}/download?inline=true`), and synchronized extracted text on the right, with a low-confidence alert banner and Re-run OCR parameters (`DPI`, language).
- **Synchronized Redline Diff (`frontend/src/components/DiffViewer.tsx`):** Two-pane / section comparison with change-type filter chips (`all`, `added`, `modified`, `removed`, `unchanged`), clickable change mini-map bar, and summary margin note.

### How to Modify
- **Adjust low-confidence alert threshold in UI display:** Uses `low_ocr_warning` returned from `/api/documents/versions/{id}/ocr-preview` (configured server-side via System Settings).

---

## Phase D & Tasks 4–6: Operations Views, Responsive Polish, Async States & Bundle Splitting

### What Was Added
- **Role-Aware Home Overview (`frontend/src/pages/HomePage.tsx`):** Dynamic overview at `/home` wired into `LayoutShell.tsx` and `CommandPalette.tsx` displaying `NumberTicker` counters and recent threads, open HR inbox items (HR/Admin), and recent audit entries (Admin) strictly from live API endpoints.
- **HR Escalation Kanban (`frontend/src/pages/EscalationInboxPage.tsx`):** Three-column `@dnd-kit/core` board (`Open`, `Flagged Gap`, `Answered`) supporting drag-and-drop `/flag-gap` and opening the reply drawer when moved to `Answered`, paired with a slide-in Case-File Drawer.
- **D3 FAQ Cluster Map (`frontend/src/pages/FaqInsightsPage.tsx`):** `d3-force` + `d3-scale` bubble map clustering real FAQ topics by frequency and linked escalation count; hover reveals details and click filters the ledger below.
- **Split-Flap Evaluation & Settings Dial (`frontend/src/pages/AdminEvalPage.tsx`, `AdminSettingsPage.tsx`):** Split-flap case rows, SVG pass-rate gauge, and a synced Sufficiency Threshold range slider + live dial preview with an `APPLIED` stamp on save.
- **Audit Log & Requests Polish (`frontend/src/pages/RolePages.tsx`, `MyRequestsPage.tsx`, `RetrievalDebugPage.tsx`):** Quick action filter chips, optional 5s Live Tail toggle, expandable `details_json` inspector, relative timestamps, `PaperSkeleton` loading states across every async view, friendly retryable error panels, and actionable empty states.
- **Performance, Responsive & Accessibility Pass (`frontend/src/App.tsx`, `vite.config.ts`, `tokens.css`, modals):**
  - Converted route pages in `App.tsx` to `React.lazy` + `Suspense` (`PaperSkeleton` fallback) and configured `manualChunks` (`vendor-react`, `vendor-motion`, `vendor-d3`, `vendor-dnd`, `vendor-ui`) in `vite.config.ts`.
  - Added `Escape` key dismissal to `DiffViewer.tsx`, `OcrPreviewModal.tsx`, `CaseFileExportModal.tsx`, and `ShortcutHelpModal.tsx`.
  - Fixed responsive media queries in `tokens.css` (`@media (max-width: 1020px)`, `768px`, `480px`) with horizontal nav scrolling, 40px+ mobile tap targets, and `overflow-x: clip` to prevent narrow-screen overflow.

---

## Task 7: Style Guide & Visual Contract

- **Themes & Palette (`frontend/src/styles/tokens.css`):**
  - **Paper (default light):** `#F5F1E8` (`--bg-paper`), `#FCF9F2` (`--bg-surface`), `#EAE3D5` (`--bg-inset`), `#1E242B` ink, `#1B5E4A` forest green primary, `#C67D2E` ochre mustard, `#B84A39` terracotta alert.
  - **Night Desk (`[data-theme="night"]`):** `#1B1D1F` (`--bg-paper`), `#232629` (`--bg-surface`), `#2C3034` (`--bg-inset`), `#EAE4D7` ink.
- **Typography:**
  - `Newsreader` (`.desk-wordmark`, headings `h1–h4`) for editorial serif warmth.
  - `IBM Plex Sans` for UI copy and tables.
  - `IBM Plex Mono` (`.font-mono`, badges, metrics, timestamps, code/paths).
  - `Reenie Beanie` (`.handwritten-note`) for human margin annotations.
- **Motion System (`frontend/src/styles/motion.ts`):**
  - `SPRING_SNAPPY`, `SPRING_SOFT`, `SPRING_HEAVY`, `SPRING_STAMP`, and `EASE_PAPER`, paired with `useReducedMotion()` checks across components and `@media (prefers-reduced-motion: reduce)` CSS fallbacks.
- **Anti-Patterns Avoided:** Zero purple/blue gradients, zero glassmorphism blurs on cards, zero neon glows, zero generic shimmer grey blocks (`PaperSkeleton` replaces them), zero emoji/sparkle/robot UI icons (`lucide-react` strokes only).
