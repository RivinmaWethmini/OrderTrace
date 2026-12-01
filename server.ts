import 'dotenv/config';
import crypto from 'node:crypto';
import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer as createViteServer } from 'vite';
import { z } from 'zod';
import { SYNTHETIC_EVALUATION_DATASET } from './src/shared/evaluationDataset.ts';
import { VELNORA_ERP_EXPORT_SCHEMA } from './src/shared/seedData.ts';
import type {
  ConversationInput,
  OrderLineItem,
  OrderRecord,
  Product,
  WorkspaceMode,
} from './src/shared/types.ts';
import { generateMinimumClarifications } from './src/server/engines/clarificationEngine.ts';
import { detectDuplicateOrders } from './src/server/engines/duplicateEngine.ts';
import { runComparativeEvaluation } from './src/server/engines/evaluationEngine.ts';
import { runTemporalRevisionEngine } from './src/server/engines/revisionEngine.ts';
import {
  acquireInFlightLock,
  checkRateLimit,
  computeContentHash,
  releaseInFlightLock,
  validateConversationInputs,
} from './src/server/engines/securityUtils.ts';
import {
  calculateOrderTotals,
  detectOrderConflicts,
  matchItemsAgainstCatalogue,
  reconcilePaymentSlip,
} from './src/server/engines/validationEngine.ts';
import {
  formatFriendlyGeminiError,
  GEMINI_MODEL,
  isGeminiConfigured,
  runMultimodalExtraction,
} from './src/server/geminiService.ts';
import {
  deleteOrder,
  deleteProduct,
  getEvaluationReports,
  getOrderById,
  getOrders,
  getProducts,
  getSettings,
  resetWorkspaceData,
  saveEvaluationReport,
  saveOrder,
  updateSettings,
  upsertProduct,
} from './src/server/store.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

function parseWorkspace(value: unknown): WorkspaceMode {
  return value === 'live' ? 'live' : 'sample';
}

function getClientKey(req: express.Request): string {
  return String(req.ip || req.socket.remoteAddress || 'local');
}

const ProductInputZod = z.object({
  id: z.string().optional(),
  workspace: z.enum(['sample', 'live']).default('live'),
  sku: z.string().min(1).max(40),
  name: z.string().min(1).max(160),
  category: z.string().min(1).max(80),
  sizes: z.array(z.string().max(40)).default([]),
  colours: z.array(z.string().max(40)).default([]),
  priceLkr: z.number().nonnegative(),
  stock: z.number().int().nonnegative(),
  imageUrl: z.string().nullable().optional(),
  aliases: z.array(z.string().max(80)).default([]),
  description: z.string().max(500).default(''),
});

const SettingsPatchZod = z.object({
  businessName: z.string().min(1).max(120).optional(),
  defaultDeliveryFeeLkr: z.number().nonnegative().max(100000).optional(),
  maxImageDimensionPx: z.number().int().min(400).max(2400).optional(),
  maxAudioDurationSec: z.number().int().min(15).max(300).optional(),
  maxAttachmentSizeMb: z.number().min(1).max(10).optional(),
  preferredClarificationLanguage: z.enum(['en', 'si', 'singlish', 'ta']).optional(),
  minimizePiiRetention: z.boolean().optional(),
});

function recomputeDeterministicOrder(
  order: OrderRecord,
  catalogue: Product[],
  existingOrders: OrderRecord[]
): OrderRecord {
  const matchedItems = matchItemsAgainstCatalogue(order.items, catalogue);
  const totals = calculateOrderTotals(matchedItems, order.deliveryFeeLkr);

  // Recalculate payment mismatch status deterministically if slip amount exists
  const updatedPayment = { ...order.payment };
  if (updatedPayment.amountLkr !== null && totals.totalLkr > 0) {
    const diff = updatedPayment.amountLkr - totals.totalLkr;
    if (Math.abs(diff) <= 1) {
      updatedPayment.status = 'amount_matches';
      updatedPayment.notes =
        'Extracted slip amount matches the calculated order total. Verify receipt directly in your bank account before dispatching.';
    } else {
      updatedPayment.status = 'amount_mismatch';
      const dir = diff < 0 ? 'short' : 'overpaid';
      updatedPayment.notes = `Extracted amount (LKR ${updatedPayment.amountLkr.toLocaleString()}) is ${dir} by LKR ${Math.abs(diff).toLocaleString()} against the calculated total (LKR ${totals.totalLkr.toLocaleString()}).`;
    }
  }

  const duplicates = detectDuplicateOrders({
    inputs: order.inputs,
    items: matchedItems,
    delivery: order.delivery,
    payment: updatedPayment,
    existingOrders,
    currentOrderId: order.id,
  });

  // Preserve manual conflict resolutions by ruleCode+relatedItemId
  const prevResolvedMap = new Map<string, { resolved: boolean; note?: string }>();
  for (const c of order.conflicts) {
    prevResolvedMap.set(`${c.ruleCode}::${c.relatedItemId || ''}`, {
      resolved: c.resolved,
      note: c.resolutionNote,
    });
  }

  const freshConflicts = detectOrderConflicts({
    items: matchedItems,
    catalogue,
    delivery: order.delivery,
    payment: updatedPayment,
    events: order.events,
    revisionConflicts: order.conflicts.filter((c) => c.ruleCode.startsWith('RULE_AMBIGUOUS')),
    paymentConflicts:
      updatedPayment.status === 'amount_mismatch'
        ? [
            {
              id: 'conf-pay-mismatch-recalc',
              category: 'missing_payment_info',
              title: 'Payment slip amount mismatch',
              description: updatedPayment.notes,
              severity: 'critical',
              ruleCode: 'RULE_SLIP_AMOUNT_MISMATCH',
              evidence: updatedPayment.evidence ? [updatedPayment.evidence] : [],
              resolved: false,
            },
          ]
        : [],
    duplicates,
    ambiguousInstructions: [],
    orderCancelled: order.status === 'cancelled',
  }).map((c) => {
    const prev = prevResolvedMap.get(`${c.ruleCode}::${c.relatedItemId || ''}`);
    if (prev?.resolved) {
      return {
        ...c,
        resolved: true,
        severity: 'resolved' as const,
        resolutionNote: prev.note || 'Confirmed by reviewer',
      };
    }
    return c;
  });

  const clar = generateMinimumClarifications({
    items: matchedItems,
    delivery: order.delivery,
    payment: updatedPayment,
    conflicts: freshConflicts,
    calculatedTotalLkr: totals.totalLkr,
    orderCancelled: order.status === 'cancelled',
  });

  return {
    ...order,
    items: matchedItems,
    payment: updatedPayment,
    duplicates,
    conflicts: freshConflicts,
    clarifications: clar.questions,
    clarificationReplies: clar.replies,
    calculatedSubtotalLkr: totals.subtotalLkr,
    deliveryFeeLkr: totals.deliveryFeeLkr,
    calculatedTotalLkr: totals.totalLkr,
    updatedAt: new Date().toISOString(),
  };
}

function resolvePort(): number {
  const portFlagIdx = process.argv.indexOf('--port');
  if (portFlagIdx !== -1 && process.argv[portFlagIdx + 1]) {
    const cliPort = Number(process.argv[portFlagIdx + 1]);
    if (Number.isInteger(cliPort) && cliPort > 0) return cliPort;
  }
  if (process.env.NODE_ENV === 'production' && process.env.PORT) {
    const envPort = Number(process.env.PORT);
    if (Number.isInteger(envPort) && envPort > 0) return envPort;
  }
  return 3000;
}

async function startServer() {
  const app = express();
  const PORT = resolvePort();

  // Bounded JSON body limit (allows up to ~18MB total for resized base64 multimodal batches)
  app.use(express.json({ limit: '18mb' }));

  // Basic security headers (never set X-Frame-Options because AI Studio previews run inside an iframe)
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    next();
  });

  // Health check
  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      model: GEMINI_MODEL,
      aiConfigured: isGeminiConfigured(),
      timestamp: new Date().toISOString(),
    });
  });

  // Settings
  app.get('/api/settings', (_req, res) => {
    res.json({ settings: getSettings() });
  });

  app.put('/api/settings', (req, res) => {
    const parsed = SettingsPatchZod.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid settings payload.' });
      return;
    }
    const updated = updateSettings(parsed.data);
    res.json({ settings: updated });
  });

  // Export ERP / Velnora schema
  app.get('/api/export/schema', (_req, res) => {
    res.json({ schema: VELNORA_ERP_EXPORT_SCHEMA });
  });

  // Products CRUD
  app.get('/api/products', (req, res) => {
    const workspace = parseWorkspace(req.query.workspace);
    res.json({ products: getProducts(workspace) });
  });

  app.post('/api/products', (req, res) => {
    const parsed = ProductInputZod.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Please provide valid product details (name, SKU, price, stock).' });
      return;
    }
    const data = parsed.data;
    const product: Product = {
      id: data.id || `prod-${crypto.randomBytes(4).toString('hex')}`,
      workspace: data.workspace,
      sku: data.sku.trim(),
      name: data.name.trim(),
      category: data.category.trim(),
      sizes: data.sizes.map((s) => s.trim()).filter(Boolean),
      colours: data.colours.map((c) => c.trim()).filter(Boolean),
      priceLkr: data.priceLkr,
      stock: data.stock,
      imageUrl: data.imageUrl ?? null,
      aliases: data.aliases.map((a) => a.trim()).filter(Boolean),
      description: data.description.trim(),
      updatedAt: new Date().toISOString(),
    };
    res.status(201).json({ product: upsertProduct(product) });
  });

  app.put('/api/products/:id', (req, res) => {
    const parsed = ProductInputZod.safeParse({ ...req.body, id: req.params.id });
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid product update payload.' });
      return;
    }
    const data = parsed.data;
    const product: Product = {
      id: req.params.id,
      workspace: data.workspace,
      sku: data.sku.trim(),
      name: data.name.trim(),
      category: data.category.trim(),
      sizes: data.sizes.map((s) => s.trim()).filter(Boolean),
      colours: data.colours.map((c) => c.trim()).filter(Boolean),
      priceLkr: data.priceLkr,
      stock: data.stock,
      imageUrl: data.imageUrl ?? null,
      aliases: data.aliases.map((a) => a.trim()).filter(Boolean),
      description: data.description.trim(),
      updatedAt: new Date().toISOString(),
    };
    res.json({ product: upsertProduct(product) });
  });

  app.delete('/api/products/:id', (req, res) => {
    const removed = deleteProduct(req.params.id);
    if (!removed) {
      res.status(404).json({ error: 'Product not found.' });
      return;
    }
    res.json({ ok: true });
  });

  // Orders CRUD
  app.get('/api/orders', (req, res) => {
    const workspace = parseWorkspace(req.query.workspace);
    res.json({ orders: getOrders(workspace) });
  });

  app.get('/api/orders/:id', (req, res) => {
    const order = getOrderById(req.params.id);
    if (!order) {
      res.status(404).json({ error: 'Order not found.' });
      return;
    }
    res.json({ order });
  });

  // Multimodal AI Order Analysis Endpoint
  app.post('/api/analyze', async (req, res) => {
    const clientKey = getClientKey(req);
    const rate = checkRateLimit(clientKey, 15, 60_000);
    if (!rate.allowed) {
      res.status(429).json({
        error: `Rate limit reached. Please wait ${rate.retryAfterSec} seconds before running another AI analysis.`,
      });
      return;
    }

    const workspace = parseWorkspace(req.body?.workspace);
    const businessType = String(req.body?.businessType || 'Boutique Commerce').slice(0, 80);
    const rawInputs = Array.isArray(req.body?.inputs) ? (req.body.inputs as ConversationInput[]) : [];

    const validation = validateConversationInputs(rawInputs);
    if (!validation.valid) {
      res.status(400).json({ error: validation.error });
      return;
    }

    const normalizedInputs: ConversationInput[] = rawInputs.map((inp, idx) => ({
      id: inp.id || `msg-${idx + 1}`,
      orderIndex: idx,
      timestamp: inp.timestamp || `Step ${idx + 1}`,
      sender: inp.sender === 'seller' ? 'seller' : 'customer',
      modality: inp.modality || 'text',
      text: inp.text || '',
      fileName: inp.fileName,
      mimeType: inp.mimeType,
      dataUrl: inp.dataUrl,
      contentHash:
        inp.contentHash ||
        computeContentHash(inp.dataUrl || inp.text || `${idx}`),
      durationSec: inp.durationSec,
      sizeBytes: inp.sizeBytes,
    }));

    const requestSig = computeContentHash(
      `${clientKey}:${workspace}:${normalizedInputs.map((i) => i.contentHash).join(',')}`
    );
    if (!acquireInFlightLock(requestSig)) {
      res.status(409).json({
        error: 'An identical order analysis request is already running. Please wait a moment.',
      });
      return;
    }

    try {
      const catalogue = getProducts(workspace);
      const existingOrders = getOrders(workspace);
      const settings = getSettings();

      // 1. Real Gemini Multimodal Structured Extraction
      const aiResult = await runMultimodalExtraction({
        inputs: normalizedInputs,
        catalogue,
      });

      // 2. Deterministic Temporal Order Revision Engine
      const rev = runTemporalRevisionEngine(aiResult.extraction);

      // 3. Deterministic Catalogue Matching & Pricing (never trusts AI prices)
      const matchedItems: OrderLineItem[] = matchItemsAgainstCatalogue(
        rev.items,
        catalogue,
        aiResult.extraction.visualCatalogueSuggestions
      );

      // 4. Deterministic Totals
      const totals = calculateOrderTotals(matchedItems, settings.defaultDeliveryFeeLkr);

      // 5. Payment Slip Reconciliation
      const { payment, paymentConflicts } = reconcilePaymentSlip(
        aiResult.extraction,
        totals.totalLkr,
        existingOrders
      );

      // 6. Duplicate Order Detection
      const duplicates = detectDuplicateOrders({
        inputs: normalizedInputs,
        items: matchedItems,
        delivery: rev.delivery,
        payment,
        existingOrders,
      });

      // 7. Rule-Based Conflict & Ambiguity Detection
      const conflicts = detectOrderConflicts({
        items: matchedItems,
        catalogue,
        delivery: rev.delivery,
        payment,
        events: rev.events,
        revisionConflicts: rev.revisionConflicts,
        paymentConflicts,
        duplicates,
        ambiguousInstructions: aiResult.extraction.ambiguousInstructions,
        orderCancelled: rev.orderCancelled,
      });

      // 8. Minimum Clarification Engine (EN / SI / Singlish / TA)
      const clar = generateMinimumClarifications({
        items: matchedItems,
        delivery: rev.delivery,
        payment,
        conflicts,
        calculatedTotalLkr: totals.totalLkr,
        orderCancelled: rev.orderCancelled,
      });

      const orderNumber = 1042 + existingOrders.length;
      const nowIso = new Date().toISOString();

      // If minimizePiiRetention is enabled, avoid persisting raw base64 of payment slips in store beyond session metadata
      const persistedInputs = settings.minimizePiiRetention
        ? normalizedInputs.map((inp) =>
            inp.modality === 'payment_slip' && inp.dataUrl
              ? { ...inp, dataUrl: undefined, text: inp.text || `[Payment slip analysed: ${inp.fileName || 'image'}]` }
              : inp
          )
        : normalizedInputs;

      const orderRecord: OrderRecord = {
        id: `ord-${crypto.randomBytes(4).toString('hex')}`,
        orderCode: `OT-2026-${orderNumber}`,
        workspace,
        customerLabel:
          rev.delivery.recipientName ||
          aiResult.extraction.customerName ||
          'Unidentified customer',
        businessType,
        languagesDetected:
          aiResult.extraction.languagesDetected.length > 0
            ? aiResult.extraction.languagesDetected
            : ['English'],
        status: rev.orderCancelled ? 'cancelled' : 'draft_review',
        createdAt: nowIso,
        updatedAt: nowIso,
        reviewDurationSec: 0,
        inputs: persistedInputs,
        events: rev.events,
        items: matchedItems,
        delivery: rev.delivery,
        payment,
        conflicts,
        clarifications: clar.questions,
        clarificationReplies: clar.replies,
        duplicates,
        calculatedSubtotalLkr: totals.subtotalLkr,
        deliveryFeeLkr: totals.deliveryFeeLkr,
        calculatedTotalLkr: totals.totalLkr,
        aiMeta: {
          model: GEMINI_MODEL,
          latencyMs: aiResult.latencyMs,
          requestCount: aiResult.requestCount,
          cachedAttachments: aiResult.cachedAttachments,
          injectionAttemptDetected: validation.injectionDetected,
        },
        approvedAt: null,
        approvedBy: null,
      };

      saveOrder(orderRecord);
      res.status(201).json({ order: orderRecord });
    } catch (err) {
      const friendly = formatFriendlyGeminiError(err);
      res.status(friendly.status).json({ error: friendly.message });
    } finally {
      releaseInFlightLock(requestSig);
    }
  });

  // Update order draft (recalculates catalogue prices, totals, conflicts, clarifications deterministically)
  app.put('/api/orders/:id', (req, res) => {
    const existing = getOrderById(req.params.id);
    if (!existing) {
      res.status(404).json({ error: 'Order not found.' });
      return;
    }

    const patch = req.body || {};
    const merged: OrderRecord = {
      ...existing,
      customerLabel: patch.delivery?.recipientName || patch.customerLabel || existing.customerLabel,
      items: Array.isArray(patch.items) ? patch.items : existing.items,
      delivery: patch.delivery ? { ...existing.delivery, ...patch.delivery } : existing.delivery,
      payment: patch.payment ? { ...existing.payment, ...patch.payment } : existing.payment,
      conflicts: Array.isArray(patch.conflicts) ? patch.conflicts : existing.conflicts,
      deliveryFeeLkr:
        typeof patch.deliveryFeeLkr === 'number' ? patch.deliveryFeeLkr : existing.deliveryFeeLkr,
      reviewDurationSec:
        typeof patch.reviewDurationSec === 'number'
          ? patch.reviewDurationSec
          : existing.reviewDurationSec,
      status: patch.status === 'cancelled' ? 'cancelled' : existing.status,
    };

    const catalogue = getProducts(existing.workspace);
    const existingOrders = getOrders(existing.workspace);
    const recalculated = recomputeDeterministicOrder(merged, catalogue, existingOrders);
    saveOrder(recalculated);
    res.json({ order: recalculated });
  });

  // Human Approval Gate: strictly blocks approval if required fields missing or critical conflicts unresolved
  app.post('/api/orders/:id/approve', (req, res) => {
    const existing = getOrderById(req.params.id);
    if (!existing) {
      res.status(404).json({ error: 'Order not found.' });
      return;
    }

    const catalogue = getProducts(existing.workspace);
    const existingOrders = getOrders(existing.workspace);
    const checked = recomputeDeterministicOrder(existing, catalogue, existingOrders);

    const unresolvedCritical = checked.conflicts.filter(
      (c) => !c.resolved && c.severity === 'critical'
    );
    const activeItems = checked.items.filter((i) => i.status === 'active');

    if (activeItems.length === 0) {
      res.status(422).json({
        error: 'Cannot approve an order draft with no active product items.',
      });
      return;
    }
    if (activeItems.some((i) => !i.matchConfirmed || i.unitPriceLkr === null || !i.quantity)) {
      res.status(422).json({
        error: 'Confirm every product catalogue match and valid quantity before approving.',
      });
      return;
    }
    if (!checked.delivery.fullAddress || checked.delivery.fullAddress.trim().length < 10) {
      res.status(422).json({
        error: 'A complete delivery street address is required before approving the order draft.',
      });
      return;
    }
    if (unresolvedCritical.length > 0) {
      res.status(422).json({
        error: `Resolve all ${unresolvedCritical.length} critical conflict(s) before approving this order draft.`,
        unresolvedCritical,
      });
      return;
    }

    const reviewerName = String(req.body?.approvedBy || 'Business Reviewer').slice(0, 80);
    const reviewDurationSec =
      typeof req.body?.reviewDurationSec === 'number'
        ? Math.max(checked.reviewDurationSec, Math.round(req.body.reviewDurationSec))
        : checked.reviewDurationSec;

    const approved: OrderRecord = {
      ...checked,
      status: 'approved_draft',
      approvedAt: new Date().toISOString(),
      approvedBy: reviewerName,
      reviewDurationSec,
      updatedAt: new Date().toISOString(),
    };

    saveOrder(approved);
    res.json({ order: approved });
  });

  app.delete('/api/orders/:id', (req, res) => {
    const removed = deleteOrder(req.params.id);
    if (!removed) {
      res.status(404).json({ error: 'Order not found.' });
      return;
    }
    res.json({ ok: true });
  });

  // Workspace data reset / privacy deletion control
  app.delete('/api/workspace', (req, res) => {
    const workspace = parseWorkspace(req.query.workspace);
    resetWorkspaceData(workspace);
    res.json({ ok: true, workspace });
  });

  // Research Evaluation endpoints
  app.get('/api/evaluation/dataset', (_req, res) => {
    res.json({
      dataset: SYNTHETIC_EVALUATION_DATASET,
      reports: getEvaluationReports(),
    });
  });

  app.post('/api/evaluation/run', async (req, res) => {
    const rate = checkRateLimit(`eval:${getClientKey(req)}`, 4, 60_000);
    if (!rate.allowed) {
      res.status(429).json({
        error: `Evaluation rate limit reached. Wait ${rate.retryAfterSec}s before starting another benchmark run.`,
      });
      return;
    }

    const caseIds: string[] = Array.isArray(req.body?.caseIds) ? req.body.caseIds : [];
    const customCases = Array.isArray(req.body?.customCases) ? req.body.customCases : null;

    const selectedCases = customCases
      ? customCases.slice(0, 10)
      : caseIds.length > 0
        ? SYNTHETIC_EVALUATION_DATASET.filter((c) => caseIds.includes(c.id)).slice(0, 10)
        : SYNTHETIC_EVALUATION_DATASET.slice(0, 5);

    if (selectedCases.length === 0) {
      res.status(400).json({ error: 'Select at least one test conversation to evaluate.' });
      return;
    }

    try {
      const catalogue = getProducts('sample');
      const settings = getSettings();
      const report = await runComparativeEvaluation({
        cases: selectedCases,
        catalogue,
        deliveryFeeLkr: settings.defaultDeliveryFeeLkr,
      });
      saveEvaluationReport(report);
      res.json({ report });
    } catch (err) {
      const friendly = formatFriendlyGeminiError(err);
      res.status(friendly.status).json({ error: friendly.message });
    }
  });

  // Mount Vite middleware in development, or serve static dist in production
  const isProd = process.env.NODE_ENV === 'production';
  const distDir = path.resolve(__dirname, 'dist');

  if (!isProd || !fs.existsSync(distDir)) {
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    app.use(express.static(distDir));
    app.get('/{*splat}', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`[OrderTrace] Server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('[OrderTrace] Fatal startup error:', err);
  process.exit(1);
});
