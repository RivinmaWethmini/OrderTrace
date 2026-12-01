# OrderTrace — Intelligent Multimodal Order Verification Platform

**Every message. Every change. One correct order.**

OrderTrace is a full-stack AI-assisted multimodal order reconciliation web application designed for Sri Lankan clothing shops, Instagram sellers, home bakeries, handloom ateliers, and wholesale suppliers. It converts fragmented customer conversations across Sinhala, Singlish, Tamil, and English — alongside screenshots, voice notes, product photos, payment slips, and PDFs — into audited, human-approved internal order drafts.

> **Research & Prototype Disclosure:** OrderTrace implements an evidence-grounded multimodal order reconciliation prototype and a synthetic comparative evaluation harness. Proposed research approaches are under active evaluation and are not presented as already peer-reviewed scientific fact. Approved drafts represent verified internal order records and remain distinct from courier fulfillment or settled bank receipts.

---

## Core Capabilities

- **Multimodal Input Workspace:** Typed messages, copied WhatsApp conversation parser, chat screenshots, product photographs, payment slip uploads, uploaded voice notes, live browser audio recording, and PDFs with reordering and timestamps.
- **Server-Side Gemini Multimodal Extraction (`gemini-4-hydrogen`):** Strict JSON schema + Zod validation, XML data fencing against prompt injection, SHA-256 attachment caching, bounded timeouts, and rate limiting.
- **Temporal Order Revision Engine:** Chronological replay of additions, partial size splits (e.g., 2 Medium → 1 Medium + 1 Large), colour/quantity updates, cancellations, and location transitions while preserving prior values and refusing to blindly overwrite ambiguous references.
- **Catalogue-Locked Pricing & 12-Rule Conflict Detection:** Line totals are computed exclusively from verified catalogue records; detects conflicting sizes, unclear colours, incomplete street addresses, price mismatches, insufficient stock, unavailable SKUs, ambiguous modifications, unconfirmed visual matches, duplicate candidates, and payment slip discrepancies.
- **Minimum Clarification Engine:** Generates the smallest practical set of unresolved customer questions with editable, copyable replies in English, Sinhala (සිංහල), Singlish, and Tamil (தமிழ்). Never auto-sends messages.
- **Human-in-the-Loop Approval & ERP Export:** Blocks approval until required fields and critical conflicts are resolved. Exports CSV, JSON, and a documented Velnora-compatible ERP JSON schema (`ordertrace.erp.v1`).
- **Research Evaluation Module:** Programmatically compares a single-pass Gemini baseline against the full OrderTrace pipeline across 20 synthetic annotated multilingual conversations (Precision, Recall, F1, Exact Match Accuracy, Conflict Precision/Recall, Unsupported Field Rate, Unnecessary Clarification Count, Latency, and AI Requests).

---

## Local Setup & Commands

1. **Install dependencies:**
   ```bash
   npm install
   ```
2. **Configure environment variable:**
   Copy `.env.example` to `.env` and set `GEMINI_API_KEY` on the server (never expose it in client code).
3. **Run development server (Express + Vite on port 3000):**
   ```bash
   npm run dev
   ```
4. **Run automated regression tests:**
   ```bash
   npm test
   ```
5. **Type-check and production build:**
   ```bash
   npm run lint
   npm run build
   ```

---

## Known Limitations (Initial Prototype)

- **Local Persistence:** Data is stored locally in `.data/ordertrace-store.json` (git-ignored) with separate `sample` and `live` workspaces. Multi-tenant authentication and cloud database storage are intentionally deferred for low-cost prototype operation.
- **No Live Social or Banking Integrations:** WhatsApp conversations and payment slips are pasted/uploaded manually. A payment slip image alone never proves bank settlement; owners must verify transfers in their bank portal.
- **Synthetic Benchmark Dataset:** The bundled 20-case evaluation suite uses fictional conversations and should not be conflated with real-world production validation.
- **ERP Integration Readiness:** Velnora ERP export uses a documented JSON schema contract without modifying or connecting to external repositories.
