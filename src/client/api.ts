import type {
  AppSettings,
  ConflictCategory,
  ConflictSeverity,
  ConversationInput,
  MessageModality,
  OrderRecord,
  PaymentReconciliationStatus,
  Product,
  WorkspaceMode,
} from '../shared/types.ts';

async function handleResponse<T>(res: Response): Promise<T> {
  const text = await res.text();
  let data: Record<string, unknown> = {};
  if (text) {
    try {
      data = JSON.parse(text) as Record<string, unknown>;
    } catch {
      if (!res.ok) {
        throw new Error('Something went wrong. Please try again.');
      }
      throw new Error('Unexpected response from server. Please refresh and try again.');
    }
  }
  if (!res.ok) {
    const errMsg = typeof data?.error === 'string' ? data.error : undefined;
    throw new Error(errMsg || 'Something went wrong. Please try again.');
  }
  return data as T;
}

function assertOrderPayload(data: { order?: OrderRecord }): { order: OrderRecord } {
  if (!data?.order || !data.order.id) {
    throw new Error('Could not read the order response. Please try again.');
  }
  return { order: data.order };
}

export const api = {
  getProducts: (workspace: WorkspaceMode) =>
    fetch(`/api/products?workspace=${workspace}`)
      .then((r) => handleResponse<{ products?: Product[] }>(r))
      .then((d) => ({
        products: Array.isArray(d.products)
          ? d.products.filter((p): p is Product => Boolean(p && p.id))
          : [],
      })),

  createProduct: (product: Omit<Product, 'id' | 'updatedAt'>) =>
    fetch('/api/products', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(product),
    }).then((r) => handleResponse<{ product: Product }>(r)),

  updateProduct: (id: string, product: Omit<Product, 'id' | 'updatedAt'>) =>
    fetch(`/api/products/${encodeURIComponent(id)}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(product),
    }).then((r) => handleResponse<{ product: Product }>(r)),

  deleteProduct: (id: string) =>
    fetch(`/api/products/${encodeURIComponent(id)}`, { method: 'DELETE' }).then((r) =>
      handleResponse<{ ok: boolean }>(r)
    ),

  getOrders: (workspace: WorkspaceMode) =>
    fetch(`/api/orders?workspace=${workspace}`)
      .then((r) => handleResponse<{ orders?: OrderRecord[] }>(r))
      .then((d) => ({
        orders: Array.isArray(d.orders)
          ? d.orders.filter((o): o is OrderRecord => Boolean(o && o.id))
          : [],
      })),

  analyzeOrder: (payload: {
    workspace: WorkspaceMode;
    businessType: string;
    inputs: ConversationInput[];
  }) =>
    fetch('/api/analyze', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    })
      .then((r) => handleResponse<{ order?: OrderRecord }>(r))
      .then(assertOrderPayload),

  updateOrder: (id: string, patch: Partial<OrderRecord>) =>
    fetch(`/api/orders/${encodeURIComponent(id)}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(patch),
    })
      .then((r) => handleResponse<{ order?: OrderRecord }>(r))
      .then(assertOrderPayload),

  approveOrder: (
    id: string,
    payload: { approvedBy: string; reviewDurationSec: number }
  ) =>
    fetch(`/api/orders/${encodeURIComponent(id)}/approve`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    })
      .then((r) => handleResponse<{ order?: OrderRecord }>(r))
      .then(assertOrderPayload),

  deleteOrder: (id: string) =>
    fetch(`/api/orders/${encodeURIComponent(id)}`, { method: 'DELETE' }).then((r) =>
      handleResponse<{ ok: boolean }>(r)
    ),

  getSettings: () =>
    fetch('/api/settings').then((r) => handleResponse<{ settings: AppSettings }>(r)),

  updateSettings: (patch: Partial<AppSettings>) =>
    fetch('/api/settings', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(patch),
    }).then((r) => handleResponse<{ settings: AppSettings }>(r)),

  resetWorkspace: (workspace: WorkspaceMode) =>
    fetch(`/api/workspace?workspace=${workspace}`, { method: 'DELETE' }).then((r) =>
      handleResponse<{ ok: boolean; workspace: WorkspaceMode }>(r)
    ),
};

// Friendly, everyday shop-owner labels
export function formatOrderStatus(status: OrderRecord['status']): string {
  switch (status) {
    case 'approved_draft':
      return 'Confirmed';
    case 'cancelled':
      return 'Cancelled';
    default:
      return 'Needs check';
  }
}

export function formatPaymentStatus(status: PaymentReconciliationStatus): string {
  switch (status) {
    case 'amount_matches':
      return 'Slip matches total';
    case 'amount_mismatch':
      return 'Amount mismatch';
    case 'slip_received':
      return 'Slip received';
    case 'verification_required':
      return 'Check payment';
    default:
      return 'Not paid yet';
  }
}

export function formatConflictSeverity(severity: ConflictSeverity): string {
  switch (severity) {
    case 'critical':
      return 'Needs fix';
    case 'requires_confirmation':
      return 'Double-check';
    default:
      return 'Fixed';
  }
}

export function formatConflictCategory(category: ConflictCategory): string {
  const labels: Record<ConflictCategory, string> = {
    conflicting_size: 'Size',
    conflicting_quantity: 'Quantity',
    unclear_colour: 'Colour',
    incorrect_product_reference: 'Product',
    incomplete_delivery_address: 'Address',
    price_inconsistency: 'Price',
    missing_payment_info: 'Payment',
    duplicate_order_candidate: 'Possible duplicate',
    unavailable_product: 'Not in catalogue',
    insufficient_stock: 'Low stock',
    ambiguous_modification: 'Unclear change',
    unconfirmed_substitution: 'Confirm item',
  };
  return labels[category] || 'Check';
}

export function formatModalityLabel(modality: MessageModality): string {
  const map: Record<MessageModality, string> = {
    text: 'Message',
    whatsapp_paste: 'WhatsApp',
    screenshot: 'Screenshot',
    voice_note: 'Voice note',
    recorded_audio: 'Audio',
    product_photo: 'Photo',
    payment_slip: 'Bank slip',
    pdf: 'PDF',
  };
  return map[modality] || 'Message';
}

export function formatLkr(amount: number | null | undefined): string {
  if (amount === null || amount === undefined || Number.isNaN(amount)) return 'Pending';
  return `LKR ${amount.toLocaleString('en-LK')}`;
}

export function formatEventLabel(eventType: string): string {
  const map: Record<string, string> = {
    add_product: 'Added item',
    remove_product: 'Removed item',
    change_size: 'Changed size',
    change_colour: 'Changed colour',
    change_quantity: 'Changed quantity',
    change_delivery_address: 'Updated location',
    change_delivery_date: 'Updated date',
    change_payment_method: 'Payment update',
    cancel_item: 'Cancelled item',
    cancel_order: 'Cancelled order',
    payment_slip_submitted: 'Sent bank slip',
    customer_note: 'Note',
  };
  return map[eventType] || 'Update';
}

export async function sha256Short(text: string): Promise<string> {
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    const data = new TextEncoder().encode(text);
    const hash = await crypto.subtle.digest('SHA-256', data);
    return Array.from(new Uint8Array(hash))
      .slice(0, 12)
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  }
  return `h-${text.length}-${Date.now().toString(36)}`;
}

export async function resizeImageFile(
  file: File,
  maxDimension = 1400
): Promise<{ dataUrl: string; mimeType: string; sizeBytes: number }> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read image.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Invalid image file.'));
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
        const dataUrl = canvas.toDataURL(outMime, 0.84);
        const approxBytes = Math.round((dataUrl.length * 3) / 4);
        resolve({ dataUrl, mimeType: outMime, sizeBytes: approxBytes });
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}

export function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Failed to read file.'));
    reader.onload = () => resolve(String(reader.result));
    reader.readAsDataURL(file);
  });
}

export function parseWhatsAppPaste(raw: string): Array<{
  timestamp: string;
  sender: 'customer' | 'seller';
  text: string;
}> {
  const lines = raw
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  const parsed: Array<{ timestamp: string; sender: 'customer' | 'seller'; text: string }> = [];
  const waRegex =
    /^\[?(\d{1,2}:\d{2}\s*(?:AM|PM)?)(?:,\s*[\d/.-]+)?\]?\s*[-–]?\s*([^:]{1,40}):\s*(.+)$/i;

  for (const line of lines) {
    const m = waRegex.exec(line);
    if (m) {
      const ts = m[1].trim();
      const author = m[2].trim().toLowerCase();
      const body = m[3].trim();
      const isSeller =
        author.includes('shop') ||
        author.includes('store') ||
        author === 'me' ||
        author === 'you' ||
        author === 'seller';
      parsed.push({
        timestamp: ts,
        sender: isSeller ? 'seller' : 'customer',
        text: body,
      });
    } else if (parsed.length > 0) {
      parsed[parsed.length - 1].text += ` ${line}`;
    } else {
      parsed.push({
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        sender: 'customer',
        text: line,
      });
    }
  }
  return parsed;
}

export function buildVelnoraErpPayload(order: OrderRecord) {
  const settlementState =
    order.payment.method?.toLowerCase().includes('cash')
      ? 'cod_pending'
      : order.payment.status === 'amount_matches'
        ? 'slip_matched_unsettled'
        : order.payment.status === 'amount_mismatch'
          ? 'mismatch_flagged'
          : 'unverified';

  return {
    schemaVersion: 'ordertrace.erp.v1',
    targetConnector: 'velnora-erp-import',
    draftStatus: order.status === 'approved_draft' ? 'approved_internal_draft' : 'draft_in_review',
    fulfillmentState: 'not_fulfilled',
    paymentSettlementState: settlementState,
    orderCode: order.orderCode,
    approvedAt: order.approvedAt,
    approvedBy: order.approvedBy,
    currency: 'LKR',
    lineItems: order.items
      .filter((i) => i.status === 'active')
      .map((i) => ({
        sku: i.sku || 'UNMAPPED',
        productName: i.matchedProductName || i.rawProductName,
        size: i.size,
        colour: i.colour,
        quantity: i.quantity || 0,
        unitPriceLkr: i.unitPriceLkr || 0,
        lineTotalLkr: i.lineTotalLkr || 0,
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
    },
    auditTrail: {
      languagesDetected: order.languagesDetected,
      revisionEventCount: order.events.length,
      resolvedConflictCount: order.conflicts.filter((c) => c.resolved).length,
      sourceMessageCount: order.inputs.length,
    },
  };
}

function escapeCsvCell(val: string | number | null | undefined): string {
  const s = val === null || val === undefined ? '' : String(val);
  if (/[",\n]/.test(s)) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

export function ordersToCsv(orders: OrderRecord[]): string {
  const headers = [
    'Order Code',
    'Status',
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
    'Payment Reference',
    'Confirmed At',
  ];

  const rows: string[] = [headers.map(escapeCsvCell).join(',')];

  for (const order of orders) {
    const activeItems = order.items.filter((i) => i.status === 'active');
    const itemsToEmit = activeItems.length > 0 ? activeItems : order.items;
    for (const item of itemsToEmit) {
      rows.push(
        [
          order.orderCode,
          formatOrderStatus(order.status),
          'Not Yet Fulfilled',
          order.delivery.recipientName || order.customerLabel,
          order.delivery.phone,
          order.delivery.city,
          order.delivery.fullAddress,
          item.sku,
          item.matchedProductName || item.rawProductName,
          item.size,
          item.colour,
          item.quantity,
          item.unitPriceLkr,
          item.lineTotalLkr,
          order.calculatedTotalLkr,
          formatPaymentStatus(order.payment.status),
          order.payment.referenceNumber,
          order.approvedAt,
        ]
          .map(escapeCsvCell)
          .join(',')
      );
    }
  }
  return rows.join('\n');
}

export function triggerFileDownload(
  content: string,
  filename: string,
  mimeType: string
): void {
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
