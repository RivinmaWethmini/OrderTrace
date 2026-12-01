import type {
  ConflictCategory,
  ConflictSeverity,
  ConversationInput,
  MessageModality,
  OrderRecord,
  PaymentReconciliationStatus,
  RevisionEventType,
} from '../shared/types';

export function formatLkr(amount: number | null | undefined): string {
  if (amount === null || amount === undefined || Number.isNaN(amount)) {
    return 'Not priced';
  }
  return `LKR ${Math.round(amount).toLocaleString('en-LK')}`;
}

export function formatShortDate(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

export function formatDuration(seconds: number): string {
  if (!seconds || seconds <= 0) return 'Under 1m';
  const mins = Math.floor(seconds / 60);
  const secs = Math.round(seconds % 60);
  if (mins === 0) return `${secs}s`;
  return `${mins}m ${secs}s`;
}

export function labelOrderStatus(status: OrderRecord['status']): string {
  switch (status) {
    case 'approved_draft':
      return 'Verified internal draft';
    case 'cancelled':
      return 'Cancelled';
    case 'draft_review':
    default:
      return 'Needs review';
  }
}

export function labelSeverity(severity: ConflictSeverity): string {
  switch (severity) {
    case 'critical':
      return 'Critical unresolved conflict';
    case 'requires_confirmation':
      return 'Requires confirmation';
    case 'resolved':
      return 'Resolved change';
  }
}

export function labelConflictCategory(cat: ConflictCategory): string {
  const map: Record<ConflictCategory, string> = {
    conflicting_size: 'Conflicting or missing size',
    conflicting_quantity: 'Unclear quantity',
    unclear_colour: 'Unclear colour choice',
    incorrect_product_reference: 'Product reference issue',
    incomplete_delivery_address: 'Incomplete delivery address',
    price_inconsistency: 'Price inconsistency',
    missing_payment_info: 'Payment review required',
    duplicate_order_candidate: 'Duplicate order candidate',
    unavailable_product: 'Unavailable catalogue product',
    insufficient_stock: 'Insufficient stock',
    ambiguous_modification: 'Ambiguous order change',
    unconfirmed_substitution: 'Unconfirmed product match',
  };
  return map[cat] || 'Order review item';
}

export function labelPaymentStatus(status: PaymentReconciliationStatus): string {
  switch (status) {
    case 'amount_matches':
      return 'Amount matches (verify bank settlement)';
    case 'amount_mismatch':
      return 'Amount mismatch';
    case 'slip_received':
      return 'Slip received';
    case 'verification_required':
      return 'Payment verification required';
    case 'not_provided':
    default:
      return 'Not provided';
  }
}

export function labelEventType(type: RevisionEventType): string {
  const map: Record<RevisionEventType, string> = {
    add_product: 'Product added',
    remove_product: 'Product removed',
    change_size: 'Size revised',
    change_colour: 'Colour revised',
    change_quantity: 'Quantity revised',
    change_delivery_address: 'Delivery location revised',
    change_delivery_date: 'Delivery date revised',
    change_payment_method: 'Payment method updated',
    cancel_item: 'Item cancelled',
    cancel_order: 'Order cancelled',
    payment_slip_submitted: 'Payment slip submitted',
    customer_note: 'Customer instruction',
  };
  return map[type] || 'Order update';
}

export function labelModality(mod: MessageModality): string {
  const map: Record<MessageModality, string> = {
    text: 'Customer message',
    whatsapp_paste: 'WhatsApp transcript',
    screenshot: 'Chat screenshot',
    voice_note: 'Uploaded voice note',
    recorded_audio: 'Recorded voice note',
    product_photo: 'Product photograph',
    payment_slip: 'Payment slip image',
    pdf: 'PDF document',
  };
  return map[mod] || 'Input';
}

/**
 * Parses pasted WhatsApp export lines into timestamped ConversationInput items.
 * Handles common formats like "[10:15 AM] Kavindi: ..." or "10:15 AM - Customer: ..."
 */
export function parseWhatsAppTranscript(
  rawText: string
): Omit<ConversationInput, 'id' | 'orderIndex'>[] {
  const lines = rawText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  if (lines.length === 0) return [];

  const parsed: Omit<ConversationInput, 'id' | 'orderIndex'>[] = [];
  const waLineRegex =
    /^(?:\[?\d{1,2}\/\d{1,2}\/\d{2,4},?\s*)?(\d{1,2}:\d{2}(?:\s*[APap][Mm])?)\]?\s*[-–:]?\s*(?:([^:]{1,40}):\s*)?(.+)$/;

  for (let i = 0; i < lines.length; i++) {
    const match = waLineRegex.exec(lines[i]);
    if (match) {
      const timestamp = match[1].trim();
      const speaker = (match[2] || '').trim().toLowerCase();
      const body = match[3].trim();
      const isSeller = /^(me|you|shop|seller|admin|store|owner)$/.test(speaker);
      parsed.push({
        timestamp,
        sender: isSeller ? 'seller' : 'customer',
        modality: 'whatsapp_paste',
        text: body,
      });
    } else if (parsed.length > 0) {
      parsed[parsed.length - 1].text = `${parsed[parsed.length - 1].text}\n${lines[i]}`;
    } else {
      parsed.push({
        timestamp: `Message ${i + 1}`,
        sender: 'customer',
        modality: 'whatsapp_paste',
        text: lines[i],
      });
    }
  }

  return parsed;
}

/**
 * Resizes uploaded images on the client via Canvas to reduce AI token cost and upload size.
 */
export async function resizeImageToDataUrl(
  file: File,
  maxDimension = 1400,
  quality = 0.84
): Promise<{ dataUrl: string; mimeType: string; sizeBytes: number }> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read image file.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Invalid or corrupted image file.'));
      img.onload = () => {
        const scale = Math.min(1, maxDimension / Math.max(img.width, img.height));
        const width = Math.max(1, Math.round(img.width * scale));
        const height = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve({
            dataUrl: String(reader.result),
            mimeType: file.type || 'image/jpeg',
            sizeBytes: file.size,
          });
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);
        const outMime = file.type === 'image/png' ? 'image/png' : 'image/jpeg';
        const dataUrl = canvas.toDataURL(outMime, quality);
        const sizeBytes = Math.round((dataUrl.length * 3) / 4);
        resolve({ dataUrl, mimeType: outMime, sizeBytes });
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}

export async function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read file.'));
    reader.onload = () => resolve(String(reader.result));
    reader.readAsDataURL(file);
  });
}

export async function computeBrowserSha256(text: string): Promise<string> {
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    const encoded = new TextEncoder().encode(text);
    const buf = await crypto.subtle.digest('SHA-256', encoded);
    return Array.from(new Uint8Array(buf))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('')
      .slice(0, 24);
  }
  return `hash-${text.length}`;
}

export function buildVelnoraErpExport(order: OrderRecord) {
  const settlementMap: Record<OrderRecord['payment']['status'], string> = {
    not_provided: 'unverified',
    verification_required:
      order.payment.method?.toLowerCase().includes('cash') ? 'cod_pending' : 'unverified',
    slip_received: 'unverified',
    amount_matches: 'slip_matched_unsettled',
    amount_mismatch: 'mismatch_flagged',
  };

  return {
    schemaVersion: 'ordertrace.erp.v1',
    targetConnector: 'velnora-erp-import',
    draftStatus:
      order.status === 'approved_draft' ? 'approved_internal_draft' : 'pending_review_draft',
    fulfillmentState: 'not_fulfilled',
    paymentSettlementState: settlementMap[order.payment.status],
    orderCode: order.orderCode,
    approvedAt: order.approvedAt,
    approvedBy: order.approvedBy,
    currency: 'LKR',
    lineItems: order.items
      .filter((i) => i.status === 'active')
      .map((item) => ({
        sku: item.sku || 'UNMAPPED',
        productName: item.matchedProductName || item.rawProductName,
        size: item.size,
        colour: item.colour,
        quantity: item.quantity,
        unitPriceLkr: item.unitPriceLkr,
        lineTotalLkr: item.lineTotalLkr,
        pricingSource: 'verified_catalogue_deterministic',
      })),
    totals: {
      subtotalLkr: order.calculatedSubtotalLkr,
      deliveryFeeLkr: order.deliveryFeeLkr,
      grandTotalLkr: order.calculatedTotalLkr,
    },
    delivery: {
      recipientName: order.delivery.recipientName,
      phone: order.delivery.phone,
      city: order.delivery.city,
      fullAddress: order.delivery.fullAddress,
      requestedDate: order.delivery.requestedDate,
      instructions: order.delivery.instructions,
    },
    auditTrail: {
      languagesDetected: order.languagesDetected,
      revisionEventCount: order.events.length,
      resolvedConflictCount: order.conflicts.filter((c) => c.resolved).length,
      sourceMessageCount: order.inputs.length,
    },
  };
}

function triggerDownload(filename: string, content: string, mimeType: string) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function downloadOrderJson(order: OrderRecord) {
  const payload = buildVelnoraErpExport(order);
  triggerDownload(
    `${order.orderCode}-verified-draft.json`,
    JSON.stringify(payload, null, 2),
    'application/json'
  );
}

function escapeCsvCell(val: unknown): string {
  const str = String(val ?? '');
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function downloadOrdersCsv(orders: OrderRecord[], filename = 'ordertrace-orders.csv') {
  const headers = [
    'Order Code',
    'Draft Status',
    'Fulfillment State',
    'Customer',
    'Phone',
    'City',
    'Full Address',
    'SKU',
    'Product Name',
    'Size',
    'Colour',
    'Quantity',
    'Unit Price (LKR)',
    'Line Total (LKR)',
    'Order Total (LKR)',
    'Payment Status',
    'Payment Ref',
    'Approved At',
  ];

  const rows: string[][] = [];
  for (const order of orders) {
    const activeItems = order.items.filter((i) => i.status === 'active');
    if (activeItems.length === 0) {
      rows.push([
        order.orderCode,
        labelOrderStatus(order.status),
        'Not fulfilled',
        order.delivery.recipientName || order.customerLabel,
        order.delivery.phone || '',
        order.delivery.city || '',
        order.delivery.fullAddress || '',
        '',
        '',
        '',
        '',
        '0',
        '0',
        '0',
        String(order.calculatedTotalLkr),
        labelPaymentStatus(order.payment.status),
        order.payment.referenceNumber || '',
        order.approvedAt || '',
      ]);
      continue;
    }
    for (const item of activeItems) {
      rows.push([
        order.orderCode,
        labelOrderStatus(order.status),
        'Not fulfilled',
        order.delivery.recipientName || order.customerLabel,
        order.delivery.phone || '',
        order.delivery.city || '',
        order.delivery.fullAddress || '',
        item.sku || '',
        item.matchedProductName || item.rawProductName,
        item.size || '',
        item.colour || '',
        String(item.quantity ?? ''),
        String(item.unitPriceLkr ?? ''),
        String(item.lineTotalLkr ?? ''),
        String(order.calculatedTotalLkr),
        labelPaymentStatus(order.payment.status),
        order.payment.referenceNumber || '',
        order.approvedAt || '',
      ]);
    }
  }

  const csv = [
    headers.map(escapeCsvCell).join(','),
    ...rows.map((r) => r.map(escapeCsvCell).join(',')),
  ].join('\n');

  triggerDownload(filename, csv, 'text/csv;charset=utf-8;');
}

export function downloadJsonFile(filename: string, data: unknown) {
  triggerDownload(filename, JSON.stringify(data, null, 2), 'application/json');
}
