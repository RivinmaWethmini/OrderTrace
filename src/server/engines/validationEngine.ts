import type {
  DeliveryDetails,
  DuplicateCandidate,
  OrderConflict,
  OrderLineItem,
  OrderRecord,
  OrderRevisionEvent,
  PaymentSlipExtraction,
  Product,
  ProductCandidateMatch,
  RawAiExtraction,
} from '../../shared/types.ts';

function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length > 1);
}

function scoreProductCandidate(rawName: string, product: Product): number {
  const normRaw = rawName.toLowerCase().trim();
  const normProd = product.name.toLowerCase();
  if (!normRaw) return 0;
  if (normRaw === normProd || normRaw === product.sku.toLowerCase()) return 1.0;

  for (const alias of product.aliases) {
    const a = alias.toLowerCase();
    if (normRaw === a) return 0.96;
    if (normRaw.includes(a) || a.includes(normRaw)) return 0.85;
  }

  if (normProd.includes(normRaw) || normRaw.includes(normProd)) return 0.82;

  const rawTokens = new Set(tokenize(normRaw));
  const prodTokens = new Set([
    ...tokenize(normProd),
    ...product.aliases.flatMap((a) => tokenize(a)),
  ]);
  if (rawTokens.size === 0) return 0;

  let overlap = 0;
  for (const t of rawTokens) {
    if (prodTokens.has(t)) overlap++;
  }
  return overlap / Math.max(rawTokens.size, 2);
}

export function matchItemsAgainstCatalogue(
  items: OrderLineItem[],
  catalogue: Product[],
  visualSuggestions: RawAiExtraction['visualCatalogueSuggestions'] = []
): OrderLineItem[] {
  return items.map((item) => {
    // If user already manually confirmed a catalogue product, keep it and recalculate deterministic price
    if (item.matchConfirmed && item.matchedProductId) {
      const confirmedProd = catalogue.find((p) => p.id === item.matchedProductId);
      if (confirmedProd) {
        const qty = item.quantity && item.quantity > 0 ? item.quantity : null;
        return {
          ...item,
          matchedProductName: confirmedProd.name,
          sku: confirmedProd.sku,
          unitPriceLkr: confirmedProd.priceLkr,
          lineTotalLkr: qty !== null ? confirmedProd.priceLkr * qty : null,
        };
      }
    }

    // Score text/alias matches
    const scored = catalogue
      .map((product) => ({
        product,
        score: scoreProductCandidate(item.rawProductName, product),
      }))
      .filter((entry) => entry.score >= 0.35)
      .sort((a, b) => b.score - a.score);

    // Incorporate visual match candidates suggested by Gemini (never auto-confirm uncertain visual matches)
    const visualMatches: ProductCandidateMatch[] = [];
    for (const vs of visualSuggestions) {
      for (const sku of vs.candidateSkus || []) {
        const found = catalogue.find(
          (p) => p.sku.toLowerCase() === sku.toLowerCase()
        );
        if (found) {
          visualMatches.push({
            productId: found.id,
            name: found.name,
            sku: found.sku,
            priceLkr: found.priceLkr,
            reason: vs.reason || 'Suggested from uploaded product image (requires visual confirmation).',
            confidenceLabel: vs.uncertain ? 'Needs confirmation' : 'Possible match',
          });
        }
      }
    }

    const candidates: ProductCandidateMatch[] = scored.slice(0, 3).map((s) => ({
      productId: s.product.id,
      name: s.product.name,
      sku: s.product.sku,
      priceLkr: s.product.priceLkr,
      reason:
        s.score >= 0.85
          ? 'Strong name or catalogue alias match.'
          : 'Partial keyword match; please confirm product identity.',
      confidenceLabel:
        s.score >= 0.85
          ? 'Strong match'
          : s.score >= 0.6
            ? 'Possible match'
            : 'Needs confirmation',
    }));

    for (const vm of visualMatches) {
      if (!candidates.some((c) => c.productId === vm.productId)) {
        candidates.push(vm);
      }
    }

    const top = scored[0];
    const second = scored[1];
    const isClearAutoMatch =
      top &&
      top.score >= 0.8 &&
      (!second || top.score - second.score >= 0.18);

    if (isClearAutoMatch) {
      const qty = item.quantity && item.quantity > 0 ? item.quantity : null;
      return {
        ...item,
        matchedProductId: top.product.id,
        matchedProductName: top.product.name,
        sku: top.product.sku,
        candidateMatches: candidates,
        matchConfirmed: true,
        // Pricing ALWAYS comes deterministically from the verified catalogue record
        unitPriceLkr: top.product.priceLkr,
        lineTotalLkr: qty !== null ? top.product.priceLkr * qty : null,
      };
    }

    // Uncertain or unavailable product: do NOT invent price or silently pick ambiguous product
    return {
      ...item,
      matchedProductId: candidates[0]?.productId ?? null,
      matchedProductName: candidates[0]?.name ?? null,
      sku: candidates[0]?.sku ?? null,
      candidateMatches: candidates,
      matchConfirmed: false,
      unitPriceLkr: null,
      lineTotalLkr: null,
    };
  });
}

export function calculateOrderTotals(
  items: OrderLineItem[],
  deliveryFeeLkr: number
): { subtotalLkr: number; deliveryFeeLkr: number; totalLkr: number } {
  const activeItems = items.filter((i) => i.status === 'active');
  const subtotalLkr = activeItems.reduce((sum, item) => {
    if (item.matchConfirmed && item.unitPriceLkr !== null && item.quantity && item.quantity > 0) {
      return sum + item.unitPriceLkr * item.quantity;
    }
    return sum;
  }, 0);
  const effectiveDelivery = activeItems.length > 0 ? deliveryFeeLkr : 0;
  return {
    subtotalLkr,
    deliveryFeeLkr: effectiveDelivery,
    totalLkr: subtotalLkr + effectiveDelivery,
  };
}

export function reconcilePaymentSlip(
  extraction: RawAiExtraction,
  calculatedTotalLkr: number,
  existingOrders: OrderRecord[],
  currentOrderId?: string
): { payment: PaymentSlipExtraction; paymentConflicts: OrderConflict[] } {
  const slip = extraction.paymentSlip;
  const conflicts: OrderConflict[] = [];

  if (!slip || (!slip.present && !slip.amountLkr && !slip.referenceNumber && !slip.method)) {
    return {
      payment: {
        sourceMessageId: null,
        referenceNumber: null,
        amountLkr: null,
        date: null,
        bankName: null,
        method: null,
        status: 'not_provided',
        notes: 'No payment method or transfer slip has been provided yet.',
      },
      paymentConflicts: conflicts,
    };
  }

  const isCod = slip.method && /cash\s*on\s*delivery|\bcod\b/i.test(slip.method);
  if (isCod && !slip.present && slip.amountLkr === null) {
    return {
      payment: {
        sourceMessageId: slip.sourceMessageId || null,
        referenceNumber: null,
        amountLkr: null,
        date: null,
        bankName: null,
        method: 'Cash on Delivery',
        status: 'verification_required',
        notes: 'Customer selected Cash on Delivery. Payment will be collected upon courier handoff.',
        evidence: slip.sourceMessageId
          ? {
              sourceMessageId: slip.sourceMessageId,
              excerpt: slip.excerpt || 'Cash on Delivery',
              interpretationStatus: 'explicit',
              requiresHumanReview: false,
            }
          : undefined,
      },
      paymentConflicts: conflicts,
    };
  }

  // Check duplicate transaction reference across existing orders
  if (slip.referenceNumber) {
    const refNorm = slip.referenceNumber.trim().toLowerCase();
    const dupOrder = existingOrders.find(
      (o) =>
        o.id !== currentOrderId &&
        o.payment.referenceNumber &&
        o.payment.referenceNumber.trim().toLowerCase() === refNorm
    );
    if (dupOrder) {
      conflicts.push({
        id: `conf-dup-payref-${refNorm}`,
        category: 'duplicate_order_candidate',
        title: `Duplicate payment reference (${slip.referenceNumber})`,
        description: `Transaction reference ${slip.referenceNumber} was already recorded on order ${dupOrder.orderCode}. Verify directly in your bank portal before approving.`,
        severity: 'critical',
        ruleCode: 'RULE_DUPLICATE_PAYMENT_REF',
        evidence: [
          {
            sourceMessageId: slip.sourceMessageId || 'payment-slip',
            excerpt: `Ref ${slip.referenceNumber} matches ${dupOrder.orderCode}`,
            interpretationStatus: 'explicit',
            requiresHumanReview: true,
          },
        ],
        resolved: false,
      });
    }
  }

  // Compare extracted amount vs deterministic calculated total
  if (slip.amountLkr !== null && calculatedTotalLkr > 0) {
    const diff = slip.amountLkr - calculatedTotalLkr;
    if (Math.abs(diff) <= 1) {
      return {
        payment: {
          sourceMessageId: slip.sourceMessageId || null,
          referenceNumber: slip.referenceNumber,
          amountLkr: slip.amountLkr,
          date: slip.date,
          bankName: slip.bankName,
          method: slip.method || 'Bank Transfer',
          status: 'amount_matches',
          notes:
            'Extracted slip amount matches the calculated order total. A slip image alone does not confirm bank settlement — verify receipt directly in your bank account.',
          evidence: {
            sourceMessageId: slip.sourceMessageId || 'payment-slip',
            excerpt: slip.excerpt || `LKR ${slip.amountLkr.toLocaleString()}`,
            interpretationStatus: 'explicit',
            requiresHumanReview: true,
          },
        },
        paymentConflicts: conflicts,
      };
    }

    const direction = diff < 0 ? 'short' : 'overpaid';
    const absDiff = Math.abs(diff);
    conflicts.push({
      id: `conf-pay-mismatch-${slip.sourceMessageId || 'slip'}`,
      category: 'missing_payment_info',
      title: `Payment slip amount mismatch (${direction} by LKR ${absDiff.toLocaleString()})`,
      description: `Extracted transfer amount is LKR ${slip.amountLkr.toLocaleString()} compared to verified catalogue total LKR ${calculatedTotalLkr.toLocaleString()}. Do not treat slip image as settled funds without bank verification.`,
      severity: 'critical',
      ruleCode: 'RULE_SLIP_AMOUNT_MISMATCH',
      evidence: [
        {
          sourceMessageId: slip.sourceMessageId || 'payment-slip',
          excerpt: slip.excerpt || `Slip amount LKR ${slip.amountLkr.toLocaleString()}`,
          interpretationStatus: 'explicit',
          requiresHumanReview: true,
        },
      ],
      resolved: false,
    });

    return {
      payment: {
        sourceMessageId: slip.sourceMessageId || null,
        referenceNumber: slip.referenceNumber,
        amountLkr: slip.amountLkr,
        date: slip.date,
        bankName: slip.bankName,
        method: slip.method || 'Bank Transfer',
        status: 'amount_mismatch',
        notes: `Extracted amount (LKR ${slip.amountLkr.toLocaleString()}) is ${direction} by LKR ${absDiff.toLocaleString()} against the calculated total (LKR ${calculatedTotalLkr.toLocaleString()}).`,
        evidence: {
          sourceMessageId: slip.sourceMessageId || 'payment-slip',
          excerpt: slip.excerpt || `LKR ${slip.amountLkr.toLocaleString()}`,
          interpretationStatus: 'explicit',
          requiresHumanReview: true,
        },
      },
      paymentConflicts: conflicts,
    };
  }

  return {
    payment: {
      sourceMessageId: slip.sourceMessageId || null,
      referenceNumber: slip.referenceNumber,
      amountLkr: slip.amountLkr,
      date: slip.date,
      bankName: slip.bankName,
      method: slip.method || 'Bank Transfer',
      status: slip.present ? 'slip_received' : 'verification_required',
      notes:
        'Payment details or slip received, but amount could not be fully reconciled. Manual bank verification is required.',
      evidence: slip.sourceMessageId
        ? {
            sourceMessageId: slip.sourceMessageId,
            excerpt: slip.excerpt || 'Payment slip attached',
            interpretationStatus: 'inferred',
            requiresHumanReview: true,
          }
        : undefined,
    },
    paymentConflicts: conflicts,
  };
}

export function detectOrderConflicts(params: {
  items: OrderLineItem[];
  catalogue: Product[];
  delivery: DeliveryDetails;
  payment: PaymentSlipExtraction;
  events: OrderRevisionEvent[];
  revisionConflicts: OrderConflict[];
  paymentConflicts: OrderConflict[];
  duplicates: DuplicateCandidate[];
  ambiguousInstructions: RawAiExtraction['ambiguousInstructions'];
  orderCancelled: boolean;
}): OrderConflict[] {
  const {
    items,
    catalogue,
    delivery,
    payment,
    revisionConflicts,
    paymentConflicts,
    duplicates,
    ambiguousInstructions,
    orderCancelled,
  } = params;

  const conflicts: OrderConflict[] = [...revisionConflicts, ...paymentConflicts];

  if (orderCancelled) {
    return conflicts;
  }

  const activeItems = items.filter((i) => i.status === 'active');

  if (activeItems.length === 0) {
    conflicts.push({
      id: 'conf-no-active-items',
      category: 'incorrect_product_reference',
      title: 'No active products identified in conversation',
      description:
        'The conversation did not contain a verifiable active product line item.',
      severity: 'critical',
      ruleCode: 'RULE_NO_ACTIVE_ITEMS',
      evidence: [],
      resolved: false,
    });
  }

  // Track cumulative quantity per catalogue product for stock verification
  const skuQuantityTotals = new Map<string, number>();

  for (const item of activeItems) {
    const product = item.matchedProductId
      ? catalogue.find((p) => p.id === item.matchedProductId)
      : undefined;

    // 1. Unavailable catalogue product or unconfirmed visual/ambiguous match
    if (!product) {
      conflicts.push({
        id: `conf-unavail-${item.id}`,
        category: 'unavailable_product',
        title: `Unavailable catalogue product: "${item.rawProductName}"`,
        description:
          'No matching active product was found in your catalogue. Confirm a substitute or add the item to your catalogue.',
        severity: 'critical',
        ruleCode: 'RULE_PRODUCT_UNAVAILABLE',
        relatedItemId: item.id,
        evidence: item.evidence.product ? [item.evidence.product] : [],
        resolved: false,
      });
    } else if (!item.matchConfirmed) {
      conflicts.push({
        id: `conf-unconf-match-${item.id}`,
        category: 'unconfirmed_substitution',
        title: `Confirm product match for "${item.rawProductName}"`,
        description: `Suggested candidate: ${product.name} (${product.sku}). Visual or partial text similarity does not guarantee product identity — confirm before pricing.`,
        severity: 'critical',
        ruleCode: 'RULE_UNCONFIRMED_CATALOGUE_MATCH',
        relatedItemId: item.id,
        evidence: item.evidence.product ? [item.evidence.product] : [],
        resolved: false,
      });
    } else {
      // Stock aggregation
      const prevTotal = skuQuantityTotals.get(product.id) || 0;
      skuQuantityTotals.set(product.id, prevTotal + (item.quantity || 0));

      // 2. Size validation against catalogue variants
      if (product.sizes.length > 0 && product.sizes[0] !== 'Free Size') {
        if (!item.size) {
          conflicts.push({
            id: `conf-size-miss-${item.id}`,
            category: 'conflicting_size',
            title: `Missing size for ${product.name}`,
            description: `Available sizes: ${product.sizes.join(', ')}. Size was not clearly stated.`,
            severity: 'critical',
            ruleCode: 'RULE_SIZE_MISSING',
            relatedItemId: item.id,
            evidence: item.evidence.product ? [item.evidence.product] : [],
            resolved: false,
          });
        } else {
          const validSize = product.sizes.some(
            (s) => s.toLowerCase() === item.size!.toLowerCase()
          );
          if (!validSize) {
            conflicts.push({
              id: `conf-size-invalid-${item.id}`,
              category: 'conflicting_size',
              title: `Size "${item.size}" unavailable for ${product.name}`,
              description: `Catalogue supports sizes: ${product.sizes.join(', ')}.`,
              severity: 'critical',
              ruleCode: 'RULE_SIZE_UNAVAILABLE',
              relatedItemId: item.id,
              evidence: item.evidence.size ? [item.evidence.size] : [],
              resolved: false,
            });
          }
        }
      }

      // 3. Colour validation
      if (product.colours.length > 1 && !item.colour) {
        conflicts.push({
          id: `conf-col-miss-${item.id}`,
          category: 'unclear_colour',
          title: `Unclear colour choice for ${product.name}`,
          description: `Available colours: ${product.colours.join(', ')}. Confirm exact colour with customer.`,
          severity: 'requires_confirmation',
          ruleCode: 'RULE_COLOUR_UNCLEAR',
          relatedItemId: item.id,
          evidence: item.evidence.product ? [item.evidence.product] : [],
          resolved: false,
        });
      }

      // 4. Price inconsistency check (customer-quoted vs deterministic catalogue price)
      if (
        item.quotedPriceLkr !== null &&
        Math.abs(item.quotedPriceLkr - product.priceLkr) > 1
      ) {
        conflicts.push({
          id: `conf-price-${item.id}`,
          category: 'price_inconsistency',
          title: `Price mismatch on ${product.name}: quoted LKR ${item.quotedPriceLkr.toLocaleString()} vs catalogue LKR ${product.priceLkr.toLocaleString()}`,
          description:
            'Customer mentioned a different unit price than the current catalogue record. OrderTrace enforces verified catalogue pricing deterministically.',
          severity: 'critical',
          ruleCode: 'RULE_CATALOGUE_PRICE_MISMATCH',
          relatedItemId: item.id,
          evidence: item.evidence.product ? [item.evidence.product] : [],
          resolved: false,
        });
      }
    }

    // 5. Quantity missing or invalid
    if (item.quantity === null || item.quantity <= 0) {
      conflicts.push({
        id: `conf-qty-${item.id}`,
        category: 'conflicting_quantity',
        title: `Quantity unclear for ${item.matchedProductName || item.rawProductName}`,
        description:
          'Exact unit quantity was not clearly specified (e.g., vague phrasing like "a few").',
        severity: 'critical',
        ruleCode: 'RULE_QTY_MISSING',
        relatedItemId: item.id,
        evidence: item.evidence.quantity
          ? [item.evidence.quantity]
          : item.evidence.product
            ? [item.evidence.product]
            : [],
        resolved: false,
      });
    }
  }

  // 6. Insufficient stock check across aggregated items
  for (const [productId, requestedQty] of skuQuantityTotals.entries()) {
    const product = catalogue.find((p) => p.id === productId);
    if (product && requestedQty > product.stock) {
      conflicts.push({
        id: `conf-stock-${product.id}`,
        category: 'insufficient_stock',
        title: `Insufficient stock for ${product.name} (${requestedQty} requested, ${product.stock} in stock)`,
        description: `Available stock for SKU ${product.sku} is ${product.stock} units. Confirm partial dispatch or restock timeline before approving.`,
        severity: 'critical',
        ruleCode: 'RULE_INSUFFICIENT_STOCK',
        evidence: [],
        resolved: false,
      });
    }
  }

  // 7. Incomplete delivery address check
  if (!delivery.fullAddress || delivery.fullAddress.trim().length < 10) {
    conflicts.push({
      id: 'conf-addr-incomplete',
      category: 'incomplete_delivery_address',
      title: delivery.city
        ? `Complete street address required for ${delivery.city}`
        : 'Delivery address missing',
      description: delivery.city
        ? `Only town/city ("${delivery.city}") was found. House number, road, or lane is required before courier dispatch.`
        : 'No delivery address or city was extracted from the conversation.',
      severity: 'critical',
      ruleCode: 'RULE_DELIVERY_ADDRESS_INCOMPLETE',
      evidence: delivery.evidence.city
        ? [delivery.evidence.city]
        : [],
      resolved: false,
    });
  }

  // 8. Missing payment confirmation (when neither COD nor bank slip is present)
  if (payment.status === 'not_provided') {
    conflicts.push({
      id: 'conf-pay-missing',
      category: 'missing_payment_info',
      title: 'Payment method not yet confirmed',
      description:
        'Neither Cash on Delivery nor a bank transfer slip has been confirmed in the conversation.',
      severity: 'requires_confirmation',
      ruleCode: 'RULE_PAYMENT_UNCONFIRMED',
      evidence: [],
      resolved: false,
    });
  }

  // 9. Ambiguous instructions flagged by multimodal extraction (if not already captured)
  for (const amb of ambiguousInstructions || []) {
    const alreadyCaptured = conflicts.some(
      (c) =>
        c.category === 'ambiguous_modification' &&
        c.evidence.some((e) => e.sourceMessageId === amb.sourceMessageId)
    );
    if (!alreadyCaptured) {
      conflicts.push({
        id: `conf-amb-inst-${amb.sourceMessageId}-${conflicts.length}`,
        category: 'ambiguous_modification',
        title: 'Ambiguous customer instruction detected',
        description: `${amb.reason} Excerpt: "${amb.excerpt}"`,
        severity: 'requires_confirmation',
        ruleCode: 'RULE_AMBIGUOUS_INSTRUCTION',
        evidence: [
          {
            sourceMessageId: amb.sourceMessageId,
            excerpt: amb.excerpt,
            audioTimestamp: amb.audioTimestamp ?? null,
            interpretationStatus: 'ambiguous',
            requiresHumanReview: true,
          },
        ],
        resolved: false,
      });
    }
  }

  // 10. Duplicate order candidates
  if (duplicates.length > 0) {
    const topDup = duplicates[0];
    conflicts.push({
      id: `conf-dup-order-${topDup.existingOrderId}`,
      category: 'duplicate_order_candidate',
      title: `Potential duplicate of ${topDup.existingOrderCode}`,
      description: `Matches existing order (${Math.round(topDup.similarityScore * 100)}% overlap): ${topDup.reasons.join('; ')}. Review carefully — OrderTrace never auto-merges or deletes orders.`,
      severity: 'requires_confirmation',
      ruleCode: 'RULE_DUPLICATE_ORDER_CANDIDATE',
      evidence: [],
      resolved: false,
    });
  }

  return conflicts;
}
