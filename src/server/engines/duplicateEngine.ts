import type {
  ConversationInput,
  DeliveryDetails,
  DuplicateCandidate,
  OrderLineItem,
  OrderRecord,
  PaymentSlipExtraction,
} from '../../shared/types.ts';

function tokenizeConversation(inputs: ConversationInput[]): Set<string> {
  const combined = inputs.map((i) => i.text || '').join(' ').toLowerCase();
  return new Set(
    combined
      .replace(/[^a-z0-9\s]/g, ' ')
      .split(/\s+/)
      .filter((w) => w.length > 2)
  );
}

function jaccardSimilarity(a: Set<string>, b: Set<string>): number {
  if (a.size === 0 || b.size === 0) return 0;
  let intersection = 0;
  for (const token of a) {
    if (b.has(token)) intersection++;
  }
  const union = a.size + b.size - intersection;
  return union === 0 ? 0 : intersection / union;
}

function productSignature(items: OrderLineItem[]): string[] {
  return items
    .filter((i) => i.status === 'active')
    .map(
      (i) =>
        `${(i.sku || i.rawProductName).toLowerCase()}|${(i.size || '').toLowerCase()}|${i.quantity || 0}`
    )
    .sort();
}

export function detectDuplicateOrders(params: {
  inputs: ConversationInput[];
  items: OrderLineItem[];
  delivery: DeliveryDetails;
  payment: PaymentSlipExtraction;
  existingOrders: OrderRecord[];
  currentOrderId?: string;
}): DuplicateCandidate[] {
  const { inputs, items, delivery, payment, existingOrders, currentOrderId } = params;
  const newTokens = tokenizeConversation(inputs);
  const newSig = productSignature(items);
  const newHashes = new Set(inputs.map((i) => i.contentHash).filter(Boolean) as string[]);
  const nowMs = Date.now();

  const candidates: DuplicateCandidate[] = [];

  for (const existing of existingOrders) {
    if (existing.id === currentOrderId || existing.status === 'cancelled') continue;

    let score = 0;
    const reasons: string[] = [];

    // 1. Exact payment reference match (strong signal)
    if (
      payment.referenceNumber &&
      existing.payment.referenceNumber &&
      payment.referenceNumber.trim().toLowerCase() ===
        existing.payment.referenceNumber.trim().toLowerCase()
    ) {
      score += 0.55;
      reasons.push(`Matching payment reference (${payment.referenceNumber})`);
    }

    // 2. Attachment SHA-256 hash overlap
    const existingHashes = new Set(
      existing.inputs.map((i) => i.contentHash).filter(Boolean) as string[]
    );
    let sharedHashes = 0;
    for (const h of newHashes) {
      if (existingHashes.has(h)) sharedHashes++;
    }
    if (sharedHashes > 0) {
      score += 0.45;
      reasons.push(`Identical uploaded attachment (${sharedHashes} file match)`);
    }

    // 3. Conversation text similarity
    const existingTokens = tokenizeConversation(existing.inputs);
    const textSim = jaccardSimilarity(newTokens, existingTokens);
    if (textSim >= 0.45) {
      score += textSim * 0.35;
      reasons.push(`Conversation text overlap (${Math.round(textSim * 100)}%)`);
    }

    // 4. Product + size + quantity signature match
    const existingSig = productSignature(existing.items);
    if (newSig.length > 0 && existingSig.length > 0) {
      const commonItems = newSig.filter((s) => existingSig.includes(s)).length;
      const itemRatio = commonItems / Math.max(newSig.length, existingSig.length);
      if (itemRatio >= 0.5) {
        score += itemRatio * 0.25;
        reasons.push(`Same product & quantity combination`);
      }
    }

    // 5. Same customer phone or name + within 48h window
    const samePhone =
      delivery.phone &&
      existing.delivery.phone &&
      delivery.phone.replace(/\D/g, '') === existing.delivery.phone.replace(/\D/g, '');
    const sameName =
      delivery.recipientName &&
      existing.delivery.recipientName &&
      delivery.recipientName.trim().toLowerCase() ===
        existing.delivery.recipientName.trim().toLowerCase();

    if (samePhone) {
      score += 0.2;
      reasons.push(`Same customer phone (${delivery.phone})`);
    } else if (sameName) {
      score += 0.12;
      reasons.push(`Same recipient name (${delivery.recipientName})`);
    }

    const existingMs = Date.parse(existing.createdAt);
    const hoursApart = Number.isFinite(existingMs)
      ? Math.abs(nowMs - existingMs) / (1000 * 60 * 60)
      : 999;
    if (hoursApart <= 48 && reasons.length > 0) {
      score += 0.08;
      reasons.push(`Placed within 48 hours`);
    }

    if (score >= 0.42 && reasons.length >= 2) {
      candidates.push({
        existingOrderId: existing.id,
        existingOrderCode: existing.orderCode,
        customerLabel: existing.customerLabel,
        similarityScore: Math.min(1, Number(score.toFixed(2))),
        reasons,
        createdAt: existing.createdAt,
      });
    }
  }

  return candidates.sort((a, b) => b.similarityScore - a.similarityScore);
}
