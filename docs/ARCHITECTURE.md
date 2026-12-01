# OrderTrace Architecture Documentation

## 1. High-Level Pipeline

```
Multimodal Client Inputs (Text, WhatsApp Paste, Images, Audio, PDF)
        │  (Client-side Canvas image resizing + SHA-256 hashing)
        ▼
Express API (/api/analyze) — Rate Limit, In-Flight Dedup, MIME/Size Validation
        │  (XML Data Fencing: <untrusted_customer_data>)
        ▼
Gemini Multimodal Extractor (server-side @google/genai, gemini-4-hydrogen)
        │  (Strict responseSchema + Zod validation + SHA-256 cache)
        ▼
Deterministic Reconciliation Pipeline (src/server/engines/):
  1. Temporal Order Revision Engine (revisionEngine.ts)
  2. Catalogue Matcher & Deterministic Pricer (validationEngine.ts)
  3. Payment Slip Reconciliation (validationEngine.ts)
  4. Duplicate Order Detection (duplicateEngine.ts)
  5. 12-Rule Conflict & Ambiguity Detector (validationEngine.ts)
  6. Minimum Clarification Generator — EN/SI/Singlish/TA (clarificationEngine.ts)
        │
        ▼
Local Persistence (.data/ordertrace-store.json — Sample vs. Live isolated)
        │
        ▼
Human-in-the-Loop Approval Gate (/api/orders/:id/approve)
        │
        ▼
Exports: CSV · Full Order JSON · Velnora ERP Schema (ordertrace.erp.v1)
```

## 2. Trust & Security Boundaries

- **Credential Isolation:** `GEMINI_API_KEY` is read solely on the Express server (`src/server/geminiService.ts`) and never sent to the browser or written to `localStorage`.
- **Untrusted Input Fencing:** All customer messages and attachments are treated strictly as untrusted data wrapped in `<untrusted_customer_data>` delimiters. Embedded attempts to alter prices or force approval are flagged and neutralized because pricing and approval are enforced deterministically outside the LLM.
- **Attachment Safety:** Strict MIME allowlist (JPEG, PNG, WebP, MP3, WAV, WebM, OGG, M4A, PDF), decoded byte caps, and client-side Canvas downscaling.
- **PII Minimization:** Optional setting (`minimizePiiRetention`) strips raw base64 payment slip image bytes after extraction while preserving reconciliation fields.

## 3. Temporal Order Revision Semantics

Events are sorted chronologically and replayed sequentially:
- **Partial Unit Split:** `change_size` with `splitQuantity < currentQuantity` decrements the original variant and spawns a new variant line item with revision evidence.
- **Scope Safety:** When multiple active items exist and a modification arrives with `scopeConfidence === "ambiguous"` (or matches >1 item), the engine refuses to overwrite prior values, records `applied: false`, and raises a critical `ambiguous_modification` conflict.
- **Address Transition:** Switching cities (e.g., Kurunegala → Malabe) clears stale street details from the old city and preserves the prior city in `delivery.evidence.city.previousValue`.

## 4. Velnora ERP Export Contract (`ordertrace.erp.v1`)

Served dynamically at `GET /api/export/schema` and viewable inside **Settings**. Every exported draft explicitly sets:
- `draftStatus`: `"approved_internal_draft"`
- `fulfillmentState`: `"not_fulfilled"`
- `paymentSettlementState`: `"unverified" | "cod_pending" | "slip_matched_unsettled" | "mismatch_flagged"`
- `pricingSource`: `"verified_catalogue_deterministic"`
