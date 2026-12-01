import {
  AlertTriangle,
  ArrowLeft,
  Check,
  CheckCircle2,
  Copy,
  Download,
  FileText,
  Package,
  Plus,
  Trash2,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type {
  AppSettings,
  OrderConflict,
  OrderLineItem,
  OrderRecord,
  Product,
} from '../../shared/types.ts';
import {
  api,
  formatConflictCategory,
  formatConflictSeverity,
  formatEventLabel,
  formatLkr,
  formatModalityLabel,
  formatOrderStatus,
  formatPaymentStatus,
  ordersToCsv,
  triggerFileDownload,
} from '../api.ts';

interface OrderVerificationPageProps {
  order: OrderRecord;
  products: Product[];
  settings: AppSettings;
  onOrderUpdated: (order: OrderRecord) => void;
  onBack: () => void;
}

type MobileStep = 'chat' | 'order' | 'issues' | 'reply';

export function OrderVerificationPage({
  order,
  products,
  settings,
  onOrderUpdated,
  onBack,
}: OrderVerificationPageProps) {
  const [saving, setSaving] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const [mobileStep, setMobileStep] = useState<MobileStep>('order');

  const [items, setItems] = useState<OrderLineItem[]>(order.items);
  const [delivery, setDelivery] = useState(order.delivery);
  const [payment, setPayment] = useState(order.payment);
  const [conflicts, setConflicts] = useState<OrderConflict[]>(order.conflicts);
  const [deliveryFeeLkr, setDeliveryFeeLkr] = useState(order.deliveryFeeLkr);

  const [clarLang, setClarLang] = useState<'en' | 'si' | 'singlish' | 'ta'>(
    settings.preferredClarificationLanguage || 'singlish'
  );
  const [editableReplies, setEditableReplies] = useState(order.clarificationReplies);
  const [copiedReply, setCopiedReply] = useState(false);

  const reviewStartRef = useRef<number>(Date.now());
  const [highlightedMessageId, setHighlightedMessageId] = useState<string | null>(null);
  const [lightboxSrc, setLightboxSrc] = useState<string | null>(null);

  useEffect(() => {
    setItems(order.items);
    setDelivery(order.delivery);
    setPayment(order.payment);
    setConflicts(order.conflicts);
    setDeliveryFeeLkr(order.deliveryFeeLkr);
    setEditableReplies(order.clarificationReplies);
    setErrorMsg(null);
    reviewStartRef.current = Date.now();
  }, [order.id, order.updatedAt]);

  const showToast = (msg: string) => {
    setToastMsg(msg);
    window.setTimeout(() => setToastMsg(null), 2800);
  };

  const persistChanges = async (
    nextItems = items,
    nextDelivery = delivery,
    nextPayment = payment,
    nextConflicts = conflicts,
    nextDeliveryFee = deliveryFeeLkr
  ) => {
    setSaving(true);
    setErrorMsg(null);
    try {
      const elapsedSec = Math.round((Date.now() - reviewStartRef.current) / 1000);
      const { order: updated } = await api.updateOrder(order.id, {
        items: nextItems,
        delivery: nextDelivery,
        payment: nextPayment,
        conflicts: nextConflicts,
        deliveryFeeLkr: nextDeliveryFee,
        reviewDurationSec: Math.max(order.reviewDurationSec, elapsedSec),
      });
      onOrderUpdated(updated);
      showToast('Order updated.');
    } catch (err: any) {
      setErrorMsg(err?.message || 'Could not save changes.');
    } finally {
      setSaving(false);
    }
  };

  const handleSelectCatalogueProduct = (itemId: string, productId: string) => {
    const product = products.find((p) => p.id === productId);
    const nextItems = items.map((item) => {
      if (item.id !== itemId) return item;
      if (!product) {
        return {
          ...item,
          matchedProductId: null,
          matchedProductName: null,
          sku: null,
          matchConfirmed: false,
          unitPriceLkr: null,
          lineTotalLkr: null,
        };
      }
      const qty = item.quantity && item.quantity > 0 ? item.quantity : 1;
      return {
        ...item,
        matchedProductId: product.id,
        matchedProductName: product.name,
        sku: product.sku,
        matchConfirmed: true,
        size:
          item.size && product.sizes.includes(item.size)
            ? item.size
            : product.sizes[0] || item.size,
        colour:
          item.colour && product.colours.includes(item.colour)
            ? item.colour
            : product.colours[0] || item.colour,
        quantity: qty,
        unitPriceLkr: product.priceLkr,
        lineTotalLkr: product.priceLkr * qty,
      };
    });
    setItems(nextItems);
    void persistChanges(nextItems);
  };

  const handleUpdateLineItem = (itemId: string, patch: Partial<OrderLineItem>) => {
    setItems((prev) =>
      prev.map((item) => {
        if (item.id !== itemId) return item;
        const merged = { ...item, ...patch };
        if (merged.matchConfirmed && merged.unitPriceLkr !== null && merged.quantity) {
          merged.lineTotalLkr = merged.unitPriceLkr * merged.quantity;
        }
        return merged;
      })
    );
  };

  const handleAddBlankItem = () => {
    const firstProd = products[0];
    const newItem: OrderLineItem = {
      id: `manual-${Date.now().toString(36)}`,
      itemKey: `manual-${Date.now().toString(36)}`,
      rawProductName: firstProd ? firstProd.name : 'Item',
      matchedProductId: firstProd?.id ?? null,
      matchedProductName: firstProd?.name ?? null,
      sku: firstProd?.sku ?? null,
      candidateMatches: [],
      matchConfirmed: Boolean(firstProd),
      size: firstProd?.sizes[0] ?? null,
      colour: firstProd?.colours[0] ?? null,
      quantity: 1,
      unitPriceLkr: firstProd?.priceLkr ?? null,
      quotedPriceLkr: null,
      lineTotalLkr: firstProd?.priceLkr ?? null,
      status: 'active',
      evidence: {},
    };
    const next = [...items, newItem];
    setItems(next);
    void persistChanges(next);
  };

  const handleToggleConflictResolved = (conflictId: string) => {
    const nextConflicts = conflicts.map((c) =>
      c.id === conflictId
        ? {
            ...c,
            resolved: !c.resolved,
            severity: !c.resolved ? ('resolved' as const) : ('requires_confirmation' as const),
            resolutionNote: !c.resolved ? 'Checked by owner' : undefined,
          }
        : c
    );
    setConflicts(nextConflicts);
    void persistChanges(items, delivery, payment, nextConflicts);
  };

  const handleConfirmOrder = async () => {
    setConfirming(true);
    setErrorMsg(null);
    try {
      const elapsedSec = Math.round((Date.now() - reviewStartRef.current) / 1000);
      await api.updateOrder(order.id, {
        items,
        delivery,
        payment,
        conflicts,
        deliveryFeeLkr,
        reviewDurationSec: Math.max(order.reviewDurationSec, elapsedSec),
      });
      const { order: approved } = await api.approveOrder(order.id, {
        approvedBy: 'Shop Owner',
        reviewDurationSec: Math.max(order.reviewDurationSec, elapsedSec),
      });
      onOrderUpdated(approved);
      showToast('Order confirmed.');
    } catch (err: any) {
      setErrorMsg(err?.message || 'Fix required details before confirming this order.');
    } finally {
      setConfirming(false);
    }
  };

  const handleCopyClarification = async () => {
    try {
      await navigator.clipboard.writeText(editableReplies[clarLang] || '');
      setCopiedReply(true);
      window.setTimeout(() => setCopiedReply(false), 2000);
    } catch {
      showToast('Select the reply box to copy.');
    }
  };

  const unresolvedCritical = conflicts.filter((c) => !c.resolved && c.severity === 'critical');
  const openCount = conflicts.filter((c) => !c.resolved).length;
  const activeItems = items.filter((i) => i.status === 'active');

  const computedSubtotal = activeItems.reduce(
    (sum, i) =>
      sum +
      (i.matchConfirmed && i.unitPriceLkr !== null && i.quantity
        ? i.unitPriceLkr * i.quantity
        : 0),
    0
  );
  const computedTotal = computedSubtotal + (activeItems.length > 0 ? deliveryFeeLkr : 0);

  const canConfirm =
    order.status !== 'cancelled' &&
    activeItems.length > 0 &&
    activeItems.every(
      (i) => i.matchConfirmed && i.unitPriceLkr !== null && (i.quantity || 0) > 0
    ) &&
    Boolean(delivery.fullAddress && delivery.fullAddress.trim().length >= 10) &&
    unresolvedCritical.length === 0;

  return (
    <div className="space-y-6 pb-24 lg:pb-8">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-[#E7E2D8]">
        <div>
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#1B6B63] hover:text-[#14534D] cursor-pointer mb-1.5"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            All Orders
          </button>
          <div className="flex flex-wrap items-baseline gap-3">
            <h1 className="font-editorial text-3xl font-semibold text-[#1E2421]">
              {order.customerLabel}
            </h1>
            <span className="font-mono text-xs text-[#1E2421]/55 tabular-nums">
              {order.orderCode}
            </span>
          </div>
          <p className="text-xs text-[#1E2421]/60 mt-1">
            <span
              className={`font-semibold ${
                order.status === 'approved_draft'
                  ? 'text-[#1B6B63]'
                  : order.status === 'cancelled'
                    ? 'text-[#1E2421]/50'
                    : 'text-[#B45309]'
              }`}
            >
              {formatOrderStatus(order.status)}
            </span>
            <span className="mx-1.5" aria-hidden="true">·</span>
            <span>{order.languagesDetected.join(', ')}</span>
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() =>
              triggerFileDownload(
                ordersToCsv([order]),
                `${order.orderCode.toLowerCase()}.csv`,
                'text/csv;charset=utf-8'
              )
            }
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-[#1E2421] bg-white border border-[#E7E2D8] hover:border-[#1B6B63] rounded-lg cursor-pointer whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            CSV
          </button>
          <button
            type="button"
            onClick={() =>
              triggerFileDownload(
                JSON.stringify(order, null, 2),
                `${order.orderCode.toLowerCase()}.json`,
                'application/json'
              )
            }
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-[#1E2421] bg-white border border-[#E7E2D8] hover:border-[#1B6B63] rounded-lg cursor-pointer whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            JSON
          </button>
        </div>
      </div>

      {order.status === 'approved_draft' && (
        <div className="bg-[#EEF5F3] border border-[#1B6B63]/20 rounded-xl px-4 py-3 text-xs text-[#1E2421] flex items-center gap-2.5">
          <CheckCircle2 className="w-4 h-4 text-[#1B6B63] shrink-0" />
          <span>
            Order confirmed and ready to pack. Dispatch and payment collection remain separate.
          </span>
        </div>
      )}

      {errorMsg && (
        <div className="bg-red-50 border border-red-200 rounded-xl px-4 py-3 text-sm text-red-900">
          {errorMsg}
        </div>
      )}

      {toastMsg && (
        <div className="bg-[#1E2421] text-white rounded-xl px-4 py-3 text-xs font-medium flex items-center gap-2">
          <Check className="w-4 h-4 text-[#E7D3B4]" />
          <span>{toastMsg}</span>
        </div>
      )}

      {order.duplicates.length > 0 && (
        <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 text-xs text-amber-950 space-y-1">
          <p className="font-semibold flex items-center gap-1.5">
            <AlertTriangle className="w-4 h-4 text-amber-700" />
            Looks similar to {order.duplicates[0].existingOrderCode} ({order.duplicates[0].customerLabel})
          </p>
          <p className="text-amber-900/80">{order.duplicates[0].reasons.join(' · ')}</p>
        </div>
      )}

      {/* Mobile View Tabs */}
      <div className="lg:hidden flex items-center gap-1 p-1 bg-white border border-[#E7E2D8] rounded-xl">
        {(
          [
            ['chat', 'Chat'],
            ['order', 'Order'],
            ['issues', `Issues (${openCount})`],
            ['reply', 'Reply'],
          ] as Array<[MobileStep, string]>
        ).map(([key, label]) => (
          <button
            key={key}
            type="button"
            onClick={() => setMobileStep(key)}
            className={`flex-1 py-2 text-xs font-semibold rounded-lg whitespace-nowrap transition-colors cursor-pointer ${
              mobileStep === key ? 'bg-[#1B6B63] text-white' : 'text-[#1E2421]/65'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {/* Main Split Workspace */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* LEFT: Customer Chat + Timeline */}
        <div
          className={`lg:col-span-5 space-y-6 ${
            mobileStep === 'chat' ? 'block' : 'hidden lg:block'
          }`}
        >
          <div className="bg-white border border-[#E7E2D8] rounded-2xl overflow-hidden">
            <div className="px-5 py-4 border-b border-[#E7E2D8]">
              <h2 className="font-editorial text-xl font-semibold text-[#1E2421]">
                Customer Chat
              </h2>
            </div>

            <div className="divide-y divide-[#E7E2D8] max-h-[420px] overflow-y-auto">
              {order.inputs.map((inp) => (
                <div
                  key={inp.id}
                  className={`p-4 transition-colors ${
                    highlightedMessageId === inp.id ? 'bg-[#EEF5F3]' : 'bg-white'
                  }`}
                >
                  <div className="flex items-center justify-between text-xs text-[#1E2421]/55 mb-1">
                    <span>
                      <strong className="text-[#1E2421]">
                        {inp.sender === 'seller' ? 'You' : 'Customer'}
                      </strong>
                      <span className="mx-1.5" aria-hidden="true">·</span>
                      <span>{formatModalityLabel(inp.modality)}</span>
                    </span>
                    <span className="font-mono tabular-nums">{inp.timestamp}</span>
                  </div>

                  {inp.text && (
                    <p className="text-sm text-[#1E2421] leading-relaxed whitespace-pre-wrap">
                      {inp.text}
                    </p>
                  )}

                  {inp.dataUrl && inp.mimeType?.startsWith('image/') && (
                    <button
                      type="button"
                      onClick={() => setLightboxSrc(inp.dataUrl || null)}
                      className="mt-2 block cursor-pointer"
                    >
                      <img
                        src={inp.dataUrl}
                        alt={inp.fileName || 'Attachment'}
                        className="max-h-36 rounded-lg border border-[#E7E2D8] object-cover"
                      />
                    </button>
                  )}

                  {inp.dataUrl && inp.mimeType?.startsWith('audio/') && (
                    <audio controls src={inp.dataUrl} className="w-full h-9 mt-2" />
                  )}

                  {inp.mimeType === 'application/pdf' && (
                    <div className="mt-2 flex items-center gap-2 text-xs text-[#1E2421] bg-[#FAF8F4] px-3 py-2 rounded-lg">
                      <FileText className="w-4 h-4 text-[#1B6B63]" />
                      <span className="truncate">{inp.fileName || 'PDF attachment'}</span>
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>

          {/* Compact Change Timeline */}
          {order.events.length > 0 && (
            <div className="bg-white border border-[#E7E2D8] rounded-2xl p-5 space-y-4">
              <h2 className="font-editorial text-xl font-semibold text-[#1E2421]">
                Changes Timeline
              </h2>
              <ol className="relative space-y-4 pl-5 before:content-[''] before:absolute before:left-[6px] before:top-2 before:bottom-2 before:w-px before:bg-[#E7E2D8]">
                {order.events.map((ev) => (
                  <li key={ev.id} className="relative space-y-0.5">
                    <span
                      className={`absolute -left-5 top-1.5 w-3 h-3 rounded-full border-2 border-white ${
                        !ev.applied
                          ? 'bg-[#B91C1C]'
                          : ev.eventType.startsWith('change_')
                            ? 'bg-[#B68D58]'
                            : 'bg-[#1B6B63]'
                      }`}
                    />
                    <div className="flex items-center gap-2 text-xs">
                      <span className="font-mono text-[#1E2421]/60 tabular-nums">
                        {ev.timestamp}
                      </span>
                      <span className="font-semibold text-[#1E2421]">
                        {formatEventLabel(ev.eventType)}
                      </span>
                      {!ev.applied && (
                        <span className="text-[#B91C1C] font-semibold">· Unclear</span>
                      )}
                    </div>
                    {(ev.previousValue || ev.newValue || ev.productName) && (
                      <p className="text-xs text-[#1E2421]/75">
                        {ev.productName || ''}
                        {ev.previousValue && (
                          <span className="text-[#1E2421]/45">
                            {' '}
                            (<span className="line-through">{ev.previousValue}</span>)
                          </span>
                        )}
                        {ev.newValue && (
                          <span className="font-medium text-[#1E2421]"> → {ev.newValue}</span>
                        )}
                      </p>
                    )}
                    {ev.excerpt && (
                      <button
                        type="button"
                        onClick={() => setHighlightedMessageId(ev.sourceMessageId)}
                        className="text-left text-[11px] text-[#1B6B63] hover:underline cursor-pointer block"
                      >
                        &ldquo;{ev.excerpt}&rdquo;
                      </button>
                    )}
                  </li>
                ))}
              </ol>
            </div>
          )}
        </div>

        {/* RIGHT: Clean Editable Order Summary */}
        <div className="lg:col-span-7 space-y-6">
          {/* Items Card */}
          <div
            className={`bg-white border border-[#E7E2D8] rounded-2xl p-5 sm:p-6 space-y-5 ${
              mobileStep === 'order' ? 'block' : 'hidden lg:block'
            }`}
          >
            <div className="flex items-center justify-between">
              <h2 className="font-editorial text-xl font-semibold text-[#1E2421]">Items</h2>
              <button
                type="button"
                onClick={handleAddBlankItem}
                className="inline-flex items-center gap-1 text-xs font-semibold text-[#1B6B63] hover:text-[#14534D] cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                Add Item
              </button>
            </div>

            {items.length === 0 ? (
              <p className="text-sm text-[#1E2421]/55 py-6 text-center">No items added yet.</p>
            ) : (
              <div className="divide-y divide-[#E7E2D8]">
                {items.map((item) => {
                  const prod = products.find((p) => p.id === item.matchedProductId);
                  return (
                    <div
                      key={item.id}
                      className={`py-4 first:pt-0 last:pb-0 space-y-3 ${
                        item.status === 'cancelled' ? 'opacity-50' : ''
                      }`}
                    >
                      <div className="flex items-start gap-4">
                        <div className="w-14 h-14 rounded-xl overflow-hidden border border-[#E7E2D8] bg-[#FAF8F4] shrink-0 flex items-center justify-center">
                          {prod?.imageUrl ? (
                            <img
                              src={prod.imageUrl}
                              alt={prod.name}
                              referrerPolicy="no-referrer"
                              className="w-full h-full object-cover"
                            />
                          ) : (
                            <Package className="w-5 h-5 text-[#1E2421]/30" />
                          )}
                        </div>

                        <div className="flex-1 min-w-0 space-y-2">
                          <div className="flex items-start justify-between gap-2">
                            <div>
                              <p className="text-sm font-semibold text-[#1E2421]">
                                {item.matchedProductName || item.rawProductName}
                                {item.status === 'cancelled' && ' (Cancelled)'}
                              </p>
                              <p className="text-xs text-[#1E2421]/55">
                                {prod ? `${prod.stock} in stock` : 'Pick a catalogue item'}
                              </p>
                            </div>
                            <div className="text-right">
                              <p className="font-mono text-sm font-semibold text-[#1E2421] tabular-nums">
                                {formatLkr(item.lineTotalLkr)}
                              </p>
                              <p className="font-mono text-[11px] text-[#1E2421]/55 tabular-nums">
                                {item.unitPriceLkr !== null ? formatLkr(item.unitPriceLkr) : '—'}
                              </p>
                            </div>
                          </div>

                          {!item.matchConfirmed && item.candidateMatches.length > 0 && (
                            <div className="flex flex-wrap gap-2 pt-0.5">
                              {item.candidateMatches.map((cand) => (
                                <button
                                  key={cand.productId}
                                  type="button"
                                  onClick={() =>
                                    handleSelectCatalogueProduct(item.id, cand.productId)
                                  }
                                  className="px-2.5 py-1 text-xs font-medium bg-[#FAF8F4] border border-[#B68D58]/50 hover:border-[#1B6B63] text-[#1E2421] rounded-lg cursor-pointer"
                                >
                                  Use {cand.name}
                                </button>
                              ))}
                            </div>
                          )}

                          {item.quotedPriceLkr !== null &&
                            item.unitPriceLkr !== null &&
                            Math.abs(item.quotedPriceLkr - item.unitPriceLkr) > 1 && (
                              <p className="text-xs font-medium text-[#B91C1C]">
                                Customer mentioned {formatLkr(item.quotedPriceLkr)} (catalogue price is{' '}
                                {formatLkr(item.unitPriceLkr)})
                              </p>
                            )}

                          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                            <select
                              aria-label="Product"
                              value={item.matchedProductId || ''}
                              onChange={(e) =>
                                handleSelectCatalogueProduct(item.id, e.target.value)
                              }
                              className="w-full text-xs bg-[#FAF8F4] border border-[#E7E2D8] rounded-lg px-2 py-1.5 text-[#1E2421]"
                            >
                              <option value="">Select product...</option>
                              {products.map((p) => (
                                <option key={p.id} value={p.id}>
                                  {p.name}
                                </option>
                              ))}
                            </select>

                            {prod && prod.sizes.length > 0 ? (
                              <select
                                aria-label="Size"
                                value={item.size || ''}
                                onChange={(e) =>
                                  handleUpdateLineItem(item.id, {
                                    size: e.target.value || null,
                                  })
                                }
                                className="w-full text-xs bg-[#FAF8F4] border border-[#E7E2D8] rounded-lg px-2 py-1.5 text-[#1E2421]"
                              >
                                <option value="">Size...</option>
                                {prod.sizes.map((s) => (
                                  <option key={s} value={s}>
                                    {s}
                                  </option>
                                ))}
                              </select>
                            ) : (
                              <input
                                type="text"
                                aria-label="Size"
                                value={item.size || ''}
                                onChange={(e) =>
                                  handleUpdateLineItem(item.id, {
                                    size: e.target.value || null,
                                  })
                                }
                                placeholder="Size"
                                className="w-full text-xs bg-[#FAF8F4] border border-[#E7E2D8] rounded-lg px-2 py-1.5 text-[#1E2421]"
                              />
                            )}

                            {prod && prod.colours.length > 0 ? (
                              <select
                                aria-label="Colour"
                                value={item.colour || ''}
                                onChange={(e) =>
                                  handleUpdateLineItem(item.id, {
                                    colour: e.target.value || null,
                                  })
                                }
                                className="w-full text-xs bg-[#FAF8F4] border border-[#E7E2D8] rounded-lg px-2 py-1.5 text-[#1E2421]"
                              >
                                <option value="">Colour...</option>
                                {prod.colours.map((c) => (
                                  <option key={c} value={c}>
                                    {c}
                                  </option>
                                ))}
                              </select>
                            ) : (
                              <input
                                type="text"
                                aria-label="Colour"
                                value={item.colour || ''}
                                onChange={(e) =>
                                  handleUpdateLineItem(item.id, {
                                    colour: e.target.value || null,
                                  })
                                }
                                placeholder="Colour"
                                className="w-full text-xs bg-[#FAF8F4] border border-[#E7E2D8] rounded-lg px-2 py-1.5 text-[#1E2421]"
                              />
                            )}

                            <div className="flex items-center gap-1">
                              <input
                                type="number"
                                min={1}
                                aria-label="Quantity"
                                value={item.quantity ?? ''}
                                onChange={(e) =>
                                  handleUpdateLineItem(item.id, {
                                    quantity: e.target.value ? Number(e.target.value) : null,
                                  })
                                }
                                className="w-full font-mono text-xs bg-[#FAF8F4] border border-[#E7E2D8] rounded-lg px-2 py-1.5 text-[#1E2421] tabular-nums"
                              />
                              <button
                                type="button"
                                onClick={() => {
                                  const next = items.filter((x) => x.id !== item.id);
                                  setItems(next);
                                  void persistChanges(next);
                                }}
                                aria-label="Remove item"
                                className="p-1.5 text-[#1E2421]/40 hover:text-red-700 cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            <div className="pt-4 border-t border-[#E7E2D8] space-y-2 text-sm">
              <div className="flex justify-between text-[#1E2421]/70">
                <span>Subtotal</span>
                <span className="font-mono tabular-nums">{formatLkr(computedSubtotal)}</span>
              </div>
              <div className="flex items-center justify-between text-[#1E2421]/70">
                <label htmlFor="delivery-fee">Delivery</label>
                <input
                  id="delivery-fee"
                  type="number"
                  min={0}
                  value={deliveryFeeLkr}
                  onChange={(e) => setDeliveryFeeLkr(Math.max(0, Number(e.target.value) || 0))}
                  className="w-24 text-right font-mono text-xs bg-[#FAF8F4] border border-[#E7E2D8] rounded-lg px-2 py-1 tabular-nums text-[#1E2421]"
                />
              </div>
              <div className="flex justify-between pt-2 border-t border-[#E7E2D8] font-semibold text-[#1E2421]">
                <span>Total</span>
                <span className="font-mono text-base tabular-nums">{formatLkr(computedTotal)}</span>
              </div>
            </div>
          </div>

          {/* Delivery & Payment Split */}
          <div
            className={`grid grid-cols-1 md:grid-cols-2 gap-5 ${
              mobileStep === 'order' ? 'grid' : 'hidden lg:grid'
            }`}
          >
            <div className="bg-white border border-[#E7E2D8] rounded-2xl p-5 space-y-3 text-xs">
              <h3 className="font-editorial text-lg font-semibold text-[#1E2421]">Delivery</h3>

              <div>
                <label className="block text-[#1E2421]/60 mb-1">Name</label>
                <input
                  type="text"
                  value={delivery.recipientName || ''}
                  onChange={(e) =>
                    setDelivery({ ...delivery, recipientName: e.target.value || null })
                  }
                  placeholder="Customer name"
                  className="w-full rounded-lg border border-[#E7E2D8] bg-[#FAF8F4]/70 px-3 py-2 text-sm text-[#1E2421]"
                />
              </div>

              <div>
                <label className="block text-[#1E2421]/60 mb-1">Phone</label>
                <input
                  type="text"
                  value={delivery.phone || ''}
                  onChange={(e) => setDelivery({ ...delivery, phone: e.target.value || null })}
                  placeholder="07X-XXXXXXX"
                  className="w-full rounded-lg border border-[#E7E2D8] bg-[#FAF8F4]/70 px-3 py-2 text-sm font-mono text-[#1E2421]"
                />
              </div>

              <div>
                <div className="flex justify-between mb-1">
                  <label className="text-[#1E2421]/60">City</label>
                  {delivery.evidence.city?.previousValue && (
                    <span className="text-[11px] text-[#B68D58]">
                      Was {delivery.evidence.city.previousValue}
                    </span>
                  )}
                </div>
                <input
                  type="text"
                  value={delivery.city || ''}
                  onChange={(e) => setDelivery({ ...delivery, city: e.target.value || null })}
                  placeholder="Town or city"
                  className="w-full rounded-lg border border-[#E7E2D8] bg-[#FAF8F4]/70 px-3 py-2 text-sm text-[#1E2421]"
                />
              </div>

              <div>
                <label className="block text-[#1E2421]/60 mb-1">
                  Street Address <span className="text-[#B91C1C]">*</span>
                </label>
                <textarea
                  rows={2}
                  value={delivery.fullAddress || ''}
                  onChange={(e) =>
                    setDelivery({ ...delivery, fullAddress: e.target.value || null })
                  }
                  placeholder="House number, lane, road..."
                  className="w-full rounded-lg border border-[#E7E2D8] bg-[#FAF8F4]/70 px-3 py-2 text-sm text-[#1E2421]"
                />
              </div>
            </div>

            <div className="bg-white border border-[#E7E2D8] rounded-2xl p-5 space-y-3 text-xs">
              <div className="flex items-center justify-between">
                <h3 className="font-editorial text-lg font-semibold text-[#1E2421]">Payment</h3>
                <span
                  className={`font-semibold ${
                    payment.status === 'amount_matches'
                      ? 'text-[#1B6B63]'
                      : payment.status === 'amount_mismatch'
                        ? 'text-[#B91C1C]'
                        : 'text-[#B45309]'
                  }`}
                >
                  {formatPaymentStatus(payment.status)}
                </span>
              </div>

              <div>
                <label className="block text-[#1E2421]/60 mb-1">Method</label>
                <select
                  value={payment.method || ''}
                  onChange={(e) =>
                    setPayment({
                      ...payment,
                      method: e.target.value || null,
                      status:
                        e.target.value === 'Cash on Delivery'
                          ? 'verification_required'
                          : payment.status,
                    })
                  }
                  className="w-full rounded-lg border border-[#E7E2D8] bg-[#FAF8F4]/70 px-3 py-2 text-sm text-[#1E2421]"
                >
                  <option value="">Not chosen</option>
                  <option value="Cash on Delivery">Cash on Delivery</option>
                  <option value="Bank Transfer">Bank Transfer</option>
                </select>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-[#1E2421]/60 mb-1">Slip Amount</label>
                  <input
                    type="number"
                    value={payment.amountLkr ?? ''}
                    onChange={(e) =>
                      setPayment({
                        ...payment,
                        amountLkr: e.target.value ? Number(e.target.value) : null,
                      })
                    }
                    placeholder="—"
                    className="w-full font-mono rounded-lg border border-[#E7E2D8] bg-[#FAF8F4]/70 px-2.5 py-2 text-xs text-[#1E2421] tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-[#1E2421]/60 mb-1">Reference</label>
                  <input
                    type="text"
                    value={payment.referenceNumber || ''}
                    onChange={(e) =>
                      setPayment({ ...payment, referenceNumber: e.target.value || null })
                    }
                    placeholder="—"
                    className="w-full font-mono rounded-lg border border-[#E7E2D8] bg-[#FAF8F4]/70 px-2.5 py-2 text-xs text-[#1E2421]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-[#1E2421]/60 mb-1">Bank</label>
                  <input
                    type="text"
                    value={payment.bankName || ''}
                    onChange={(e) =>
                      setPayment({ ...payment, bankName: e.target.value || null })
                    }
                    placeholder="—"
                    className="w-full rounded-lg border border-[#E7E2D8] bg-[#FAF8F4]/70 px-2.5 py-2 text-xs text-[#1E2421]"
                  />
                </div>
                <div>
                  <label className="block text-[#1E2421]/60 mb-1">Date</label>
                  <input
                    type="text"
                    value={payment.date || ''}
                    onChange={(e) => setPayment({ ...payment, date: e.target.value || null })}
                    placeholder="—"
                    className="w-full font-mono rounded-lg border border-[#E7E2D8] bg-[#FAF8F4]/70 px-2.5 py-2 text-xs text-[#1E2421]"
                  />
                </div>
              </div>

              <p className="text-[11px] text-[#1E2421]/50 pt-1">
                Always verify bank transfers inside your bank app before dispatching.
              </p>
            </div>
          </div>

          <div
            className={`flex justify-end ${mobileStep === 'order' ? 'flex' : 'hidden lg:flex'}`}
          >
            <button
              type="button"
              onClick={() => persistChanges()}
              disabled={saving}
              className="px-4 py-2 text-xs font-semibold text-[#1E2421] bg-[#F2EFE9] hover:bg-[#E7E2D8] rounded-lg transition-colors cursor-pointer"
            >
              {saving ? 'Saving...' : 'Save Changes'}
            </button>
          </div>

          {/* Issues Card */}
          <div
            className={`bg-white border border-[#E7E2D8] rounded-2xl p-5 sm:p-6 space-y-4 ${
              mobileStep === 'issues' ? 'block' : 'hidden lg:block'
            }`}
          >
            <h2 className="font-editorial text-xl font-semibold text-[#1E2421]">
              Checks ({openCount} open)
            </h2>

            {conflicts.length === 0 ? (
              <p className="text-xs text-[#1B6B63] font-medium flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4" />
                Everything looks clear.
              </p>
            ) : (
              <div className="divide-y divide-[#E7E2D8]">
                {conflicts.map((c) => (
                  <div
                    key={c.id}
                    className="py-3 first:pt-0 last:pb-0 flex items-start justify-between gap-4"
                  >
                    <div className="space-y-1">
                      <div className="flex items-center gap-2 text-xs">
                        <span
                          className={`font-semibold ${
                            c.resolved
                              ? 'text-[#1B6B63]'
                              : c.severity === 'critical'
                                ? 'text-[#B91C1C]'
                                : 'text-[#B45309]'
                          }`}
                        >
                          {c.resolved ? 'Fixed' : formatConflictSeverity(c.severity)}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="text-[#1E2421]/55">
                          {formatConflictCategory(c.category)}
                        </span>
                      </div>
                      <p className="text-sm font-medium text-[#1E2421]">{c.title}</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleToggleConflictResolved(c.id)}
                      className={`px-3 py-1.5 text-xs font-semibold rounded-lg border whitespace-nowrap shrink-0 cursor-pointer ${
                        c.resolved
                          ? 'bg-[#EEF5F3] border-[#1B6B63]/20 text-[#1B6B63]'
                          : 'bg-white border-[#E7E2D8] text-[#1E2421] hover:border-[#1B6B63]'
                      }`}
                    >
                      {c.resolved ? 'Undo' : 'Mark fixed'}
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Customer Reply Card */}
          <div
            className={`bg-white border border-[#E7E2D8] rounded-2xl p-5 sm:p-6 space-y-4 ${
              mobileStep === 'reply' ? 'block' : 'hidden lg:block'
            }`}
          >
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="font-editorial text-xl font-semibold text-[#1E2421]">
                Quick Reply to Customer
              </h2>

              <div className="flex items-center gap-0.5 p-0.5 bg-[#F2EFE9] rounded-lg">
                {(
                  [
                    ['singlish', 'Singlish'],
                    ['si', 'සිංහල'],
                    ['en', 'English'],
                    ['ta', 'தமிழ்'],
                  ] as const
                ).map(([code, label]) => (
                  <button
                    key={code}
                    type="button"
                    onClick={() => setClarLang(code)}
                    className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                      clarLang === code
                        ? 'bg-white text-[#1E2421] shadow-2xs'
                        : 'text-[#1E2421]/60'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            <textarea
              rows={3}
              value={editableReplies[clarLang] || ''}
              onChange={(e) =>
                setEditableReplies({ ...editableReplies, [clarLang]: e.target.value })
              }
              className="w-full rounded-xl border border-[#E7E2D8] bg-[#FAF8F4]/60 p-3 text-sm text-[#1E2421] leading-relaxed"
            />

            <div className="flex justify-end">
              <button
                type="button"
                onClick={handleCopyClarification}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-[#1E2421] bg-[#F2EFE9] hover:bg-[#E7E2D8] rounded-lg cursor-pointer"
              >
                {copiedReply ? <Check className="w-3.5 h-3.5 text-[#1B6B63]" /> : <Copy className="w-3.5 h-3.5" />}
                {copiedReply ? 'Copied' : 'Copy Message'}
              </button>
            </div>
          </div>

          {/* Clean Confirm Bar */}
          <div className="fixed lg:static inset-x-0 bottom-0 z-20 bg-white border-t lg:border border-[#E7E2D8] lg:rounded-2xl px-4 py-3 lg:p-5">
            <div className="max-w-6xl mx-auto flex items-center justify-between gap-4">
              <div className="text-xs">
                <p className="font-semibold text-[#1E2421]">
                  {order.status === 'approved_draft'
                    ? 'Order Confirmed'
                    : canConfirm
                      ? 'Ready to Confirm'
                      : 'Complete address & open fixes to confirm'}
                </p>
                <p className="font-mono text-[#1E2421]/60 tabular-nums hidden sm:block mt-0.5">
                  Total {formatLkr(computedTotal)}
                </p>
              </div>

              <button
                type="button"
                onClick={handleConfirmOrder}
                disabled={!canConfirm || confirming}
                className="px-5 py-2.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap cursor-pointer disabled:opacity-40 bg-[#1B6B63] hover:bg-[#14534D] text-white"
              >
                {confirming
                  ? 'Confirming...'
                  : order.status === 'approved_draft'
                    ? 'Update Confirmation'
                    : 'Confirm Order'}
              </button>
            </div>
          </div>
        </div>
      </div>

      {lightboxSrc && (
        <div
          className="fixed inset-0 z-50 bg-[#1E2421]/75 flex items-center justify-center p-4"
          onClick={() => setLightboxSrc(null)}
        >
          <div className="max-w-3xl max-h-[88vh] bg-white rounded-2xl p-3 overflow-auto">
            <img
              src={lightboxSrc}
              alt="Customer attachment"
              className="max-w-full max-h-[80vh] object-contain rounded-xl"
            />
          </div>
        </div>
      )}
    </div>
  );
}
