import crypto from 'node:crypto';
import type {
  DeliveryDetails,
  OrderConflict,
  OrderLineItem,
  OrderRevisionEvent,
  RawAiExtraction,
} from '../../shared/types.ts';

function slugify(value: string | null | undefined): string {
  return (value || 'item')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
}

function normalizeSize(size: string | null | undefined): string | null {
  if (!size) return null;
  const trimmed = size.trim();
  const map: Record<string, string> = {
    'extra small': 'XS',
    small: 'S',
    medium: 'M',
    med: 'M',
    large: 'L',
    'extra large': 'XL',
    'double xl': 'XXL',
    'free size': 'Free Size',
  };
  return map[trimmed.toLowerCase()] || trimmed.toUpperCase().replace(/^(\d+(?:\.\d+)?)KG$/, '$1kg');
}

function parseSortableMinutes(timestamp: string, fallbackIndex: number): number {
  const m = /(\d{1,2}):(\d{2})\s*(AM|PM)?/i.exec(timestamp || '');
  if (!m) return fallbackIndex * 10;
  let hours = parseInt(m[1], 10);
  const mins = parseInt(m[2], 10);
  const period = m[3]?.toUpperCase();
  if (period === 'PM' && hours < 12) hours += 12;
  if (period === 'AM' && hours === 12) hours = 0;
  return hours * 60 + mins;
}

function findMatchingActiveItems(
  items: OrderLineItem[],
  event: OrderRevisionEvent
): OrderLineItem[] {
  const active = items.filter((item) => item.status === 'active');
  if (active.length === 0) return [];

  // 1. Direct itemKey match
  if (event.targetItemKey) {
    const exact = active.filter(
      (i) => i.itemKey.toLowerCase() === event.targetItemKey!.toLowerCase()
    );
    if (exact.length > 0) return exact;
  }

  // 2. Product name fuzzy substring match
  if (event.productName) {
    const target = event.productName.toLowerCase();
    const byName = active.filter(
      (i) =>
        i.rawProductName.toLowerCase().includes(target) ||
        target.includes(i.rawProductName.toLowerCase()) ||
        (i.matchedProductName &&
          (i.matchedProductName.toLowerCase().includes(target) ||
            target.includes(i.matchedProductName.toLowerCase())))
    );
    if (byName.length > 0) return byName;
  }

  // 3. Previous value match (e.g. previous size or colour)
  if (event.previousValue) {
    const prev = event.previousValue.toLowerCase();
    const byPrev = active.filter(
      (i) =>
        (i.size && i.size.toLowerCase() === prev) ||
        (i.colour && i.colour.toLowerCase().includes(prev))
    );
    if (byPrev.length > 0) return byPrev;
  }

  // 4. Only if there is a SINGLE unambiguous active line item AND scopeConfidence is clear
  if (active.length === 1 && event.scopeConfidence === 'clear') {
    return active;
  }

  return [];
}

export interface RevisionEngineOutput {
  events: OrderRevisionEvent[];
  items: OrderLineItem[];
  delivery: DeliveryDetails;
  revisionConflicts: OrderConflict[];
  orderCancelled: boolean;
}

/**
 * Temporal Order Revision Engine
 *
 * Processes chronological customer instructions in sequence.
 * A newer instruction only replaces an older instruction when it clearly refers
 * to the same item or field; ambiguous references preserve prior state and raise
 * an explainable conflict for human review.
 */
export function runTemporalRevisionEngine(
  extraction: RawAiExtraction
): RevisionEngineOutput {
  const indexedEvents = (extraction.events || []).map((ev, idx) => ({
    ...ev,
    originalIndex: idx,
    sortKey: parseSortableMinutes(ev.timestamp, idx),
  }));

  indexedEvents.sort((a, b) =>
    a.sortKey !== b.sortKey ? a.sortKey - b.sortKey : a.originalIndex - b.originalIndex
  );

  const items: OrderLineItem[] = [];
  const processedEvents: OrderRevisionEvent[] = [];
  const revisionConflicts: OrderConflict[] = [];
  let orderCancelled = false;

  const delivery: DeliveryDetails = {
    recipientName: extraction.delivery?.recipientName || extraction.customerName || null,
    phone: extraction.delivery?.phone || extraction.customerPhone || null,
    city: extraction.delivery?.city || null,
    fullAddress: extraction.delivery?.fullAddress || null,
    requestedDate: extraction.delivery?.requestedDate || null,
    instructions: extraction.delivery?.instructions || null,
    evidence: {},
  };

  if (delivery.recipientName) {
    delivery.evidence.recipientName = {
      sourceMessageId: extraction.delivery?.sourceMessageId || 'msg-1',
      excerpt: delivery.recipientName,
      interpretationStatus: 'explicit',
      requiresHumanReview: false,
    };
  }
  if (delivery.phone) {
    delivery.evidence.phone = {
      sourceMessageId: extraction.delivery?.sourceMessageId || 'msg-1',
      excerpt: delivery.phone,
      interpretationStatus: 'explicit',
      requiresHumanReview: false,
    };
  }
  if (delivery.city) {
    delivery.evidence.city = {
      sourceMessageId: extraction.delivery?.sourceMessageId || 'msg-1',
      excerpt: extraction.delivery?.excerpt || delivery.city,
      interpretationStatus: 'explicit',
      requiresHumanReview: false,
    };
  }
  if (delivery.fullAddress) {
    delivery.evidence.fullAddress = {
      sourceMessageId: extraction.delivery?.sourceMessageId || 'msg-1',
      excerpt: extraction.delivery?.excerpt || delivery.fullAddress,
      interpretationStatus: 'explicit',
      requiresHumanReview: false,
    };
  }
  if (delivery.requestedDate) {
    delivery.evidence.requestedDate = {
      sourceMessageId: extraction.delivery?.sourceMessageId || 'msg-1',
      excerpt: delivery.requestedDate,
      interpretationStatus: 'explicit',
      requiresHumanReview: false,
    };
  }

  for (let i = 0; i < indexedEvents.length; i++) {
    const raw = indexedEvents[i];
    const event: OrderRevisionEvent = {
      id: `ev-${i + 1}-${crypto.randomBytes(2).toString('hex')}`,
      sequence: i + 1,
      timestamp: raw.timestamp || `Step ${i + 1}`,
      sourceMessageId: raw.sourceMessageId || `msg-${i + 1}`,
      eventType: raw.eventType,
      targetItemKey: raw.targetItemKey ?? null,
      productName: raw.productName ?? null,
      size: normalizeSize(raw.size),
      colour: raw.colour?.trim() || null,
      quantity: typeof raw.quantity === 'number' ? raw.quantity : null,
      splitQuantity: typeof raw.splitQuantity === 'number' ? raw.splitQuantity : null,
      previousValue: raw.previousValue ?? null,
      newValue: raw.newValue ?? null,
      quotedPriceLkr: typeof raw.quotedPriceLkr === 'number' ? raw.quotedPriceLkr : null,
      scopeConfidence: raw.scopeConfidence === 'ambiguous' ? 'ambiguous' : 'clear',
      applied: false,
      skipReason: null,
      excerpt: raw.excerpt || '',
      audioTimestamp: raw.audioTimestamp ?? null,
    };

    switch (event.eventType) {
      case 'add_product': {
        const prodName = event.productName || 'Unspecified item';
        const normSize = event.size;
        const itemKey = `${slugify(prodName)}::${slugify(normSize || 'nosize')}::${slugify(event.colour || 'nocolour')}`;
        const existing = items.find(
          (it) => it.status === 'active' && it.itemKey === itemKey
        );
        if (existing && event.quantity && existing.quantity !== null) {
          const prevQty = existing.quantity;
          existing.quantity = prevQty + event.quantity;
          existing.evidence.quantity = {
            sourceMessageId: event.sourceMessageId,
            excerpt: event.excerpt,
            audioTimestamp: event.audioTimestamp,
            interpretationStatus: 'revised',
            previousValue: String(prevQty),
            requiresHumanReview: false,
          };
        } else {
          items.push({
            id: `line-${items.length + 1}-${crypto.randomBytes(2).toString('hex')}`,
            itemKey,
            rawProductName: prodName,
            matchedProductId: null,
            matchedProductName: null,
            sku: null,
            candidateMatches: [],
            matchConfirmed: false,
            size: normSize ?? null,
            colour: event.colour ?? null,
            quantity: event.quantity ?? null,
            unitPriceLkr: null,
            quotedPriceLkr: event.quotedPriceLkr ?? null,
            lineTotalLkr: null,
            status: 'active',
            evidence: {
              product: {
                sourceMessageId: event.sourceMessageId,
                excerpt: event.excerpt,
                audioTimestamp: event.audioTimestamp,
                interpretationStatus: 'explicit',
                requiresHumanReview: false,
              },
              size: normSize
                ? {
                    sourceMessageId: event.sourceMessageId,
                    excerpt: event.excerpt,
                    audioTimestamp: event.audioTimestamp,
                    interpretationStatus: 'explicit',
                    requiresHumanReview: false,
                  }
                : undefined,
              colour: event.colour
                ? {
                    sourceMessageId: event.sourceMessageId,
                    excerpt: event.excerpt,
                    audioTimestamp: event.audioTimestamp,
                    interpretationStatus: 'explicit',
                    requiresHumanReview: false,
                  }
                : undefined,
              quantity:
                event.quantity !== null
                  ? {
                      sourceMessageId: event.sourceMessageId,
                      excerpt: event.excerpt,
                      audioTimestamp: event.audioTimestamp,
                      interpretationStatus: 'explicit',
                      requiresHumanReview: false,
                    }
                  : undefined,
            },
          });
        }
        event.applied = true;
        break;
      }

      case 'change_size': {
        const newSize = normalizeSize(event.size || event.newValue);
        const matches = findMatchingActiveItems(items, event);

        if (event.scopeConfidence === 'ambiguous' || matches.length !== 1 || !newSize) {
          event.applied = false;
          event.skipReason =
            matches.length > 1
              ? 'Multiple active items could match this size change; previous sizes were preserved.'
              : !newSize
                ? 'Target size was not clearly stated.'
                : 'Ambiguous item reference; previous size was preserved for human review.';
          revisionConflicts.push({
            id: `conf-amb-size-${event.id}`,
            category: 'ambiguous_modification',
            title: 'Ambiguous size modification preserved for review',
            description: `${event.skipReason} Instruction: "${event.excerpt}"`,
            severity: 'critical',
            ruleCode: 'RULE_AMBIGUOUS_SIZE_SCOPE',
            evidence: [
              {
                sourceMessageId: event.sourceMessageId,
                excerpt: event.excerpt,
                audioTimestamp: event.audioTimestamp,
                interpretationStatus: 'ambiguous',
                previousValue: matches.map((m) => `${m.rawProductName} (${m.size || '?'})`).join(', ') || null,
                requiresHumanReview: true,
              },
            ],
            resolved: false,
          });
          break;
        }

        const target = matches[0];
        const currentQty = target.quantity ?? 1;
        const splitQty = event.splitQuantity && event.splitQuantity > 0 ? event.splitQuantity : null;

        if (splitQty && splitQty < currentQty) {
          // Partial unit split (e.g., 2 units M -> 1 unit M + 1 unit L)
          const remainingQty = currentQty - splitQty;
          target.quantity = remainingQty;
          target.evidence.quantity = {
            sourceMessageId: event.sourceMessageId,
            excerpt: event.excerpt,
            audioTimestamp: event.audioTimestamp,
            interpretationStatus: 'revised',
            previousValue: String(currentQty),
            requiresHumanReview: false,
          };

          const splitKey = `${slugify(target.rawProductName)}::${slugify(newSize)}::${slugify(target.colour || 'nocolour')}`;
          const existingSplit = items.find(
            (it) => it.status === 'active' && it.itemKey === splitKey
          );
          if (existingSplit) {
            existingSplit.quantity = (existingSplit.quantity ?? 0) + splitQty;
          } else {
            items.push({
              ...target,
              id: `line-${items.length + 1}-${crypto.randomBytes(2).toString('hex')}`,
              itemKey: splitKey,
              size: newSize,
              quantity: splitQty,
              evidence: {
                ...target.evidence,
                size: {
                  sourceMessageId: event.sourceMessageId,
                  excerpt: event.excerpt,
                  audioTimestamp: event.audioTimestamp,
                  interpretationStatus: 'revised',
                  previousValue: target.size,
                  requiresHumanReview: false,
                },
                quantity: {
                  sourceMessageId: event.sourceMessageId,
                  excerpt: event.excerpt,
                  audioTimestamp: event.audioTimestamp,
                  interpretationStatus: 'revised',
                  previousValue: '0',
                  requiresHumanReview: false,
                },
              },
            });
          }
          event.previousValue = `${target.size || 'Unspecified'} (${currentQty} units)`;
          event.newValue = `Split: ${remainingQty} × ${target.size || '?'}, ${splitQty} × ${newSize}`;
          event.applied = true;
        } else {
          // Full item size replacement
          const prevSize = target.size;
          target.size = newSize;
          target.itemKey = `${slugify(target.rawProductName)}::${slugify(newSize)}::${slugify(target.colour || 'nocolour')}`;
          target.evidence.size = {
            sourceMessageId: event.sourceMessageId,
            excerpt: event.excerpt,
            audioTimestamp: event.audioTimestamp,
            interpretationStatus: 'revised',
            previousValue: prevSize,
            requiresHumanReview: false,
          };
          event.previousValue = prevSize;
          event.newValue = newSize;
          event.applied = true;
        }
        break;
      }

      case 'change_colour': {
        const newColour = event.colour || event.newValue;
        const matches = findMatchingActiveItems(items, event);
        if (event.scopeConfidence === 'ambiguous' || matches.length !== 1 || !newColour) {
          event.applied = false;
          event.skipReason =
            'Colour change did not unambiguously match a single item; previous colour preserved.';
          revisionConflicts.push({
            id: `conf-amb-col-${event.id}`,
            category: 'ambiguous_modification',
            title: 'Ambiguous colour change requires confirmation',
            description: `${event.skipReason} Instruction: "${event.excerpt}"`,
            severity: 'requires_confirmation',
            ruleCode: 'RULE_AMBIGUOUS_COLOUR_SCOPE',
            evidence: [
              {
                sourceMessageId: event.sourceMessageId,
                excerpt: event.excerpt,
                audioTimestamp: event.audioTimestamp,
                interpretationStatus: 'ambiguous',
                requiresHumanReview: true,
              },
            ],
            resolved: false,
          });
          break;
        }
        const target = matches[0];
        const prevColour = target.colour;
        target.colour = newColour.trim();
        target.evidence.colour = {
          sourceMessageId: event.sourceMessageId,
          excerpt: event.excerpt,
          audioTimestamp: event.audioTimestamp,
          interpretationStatus: 'revised',
          previousValue: prevColour,
          requiresHumanReview: false,
        };
        event.previousValue = prevColour;
        event.newValue = target.colour;
        event.applied = true;
        break;
      }

      case 'change_quantity': {
        const newQty =
          typeof event.quantity === 'number'
            ? event.quantity
            : event.newValue && /^\d+$/.test(event.newValue.trim())
              ? parseInt(event.newValue.trim(), 10)
              : null;
        const matches = findMatchingActiveItems(items, event);
        if (event.scopeConfidence === 'ambiguous' || matches.length !== 1 || newQty === null) {
          event.applied = false;
          event.skipReason =
            'Quantity change could not be unambiguously bound to a single item; previous quantity preserved.';
          revisionConflicts.push({
            id: `conf-amb-qty-${event.id}`,
            category: 'ambiguous_modification',
            title: 'Ambiguous quantity revision needs review',
            description: `${event.skipReason} Instruction: "${event.excerpt}"`,
            severity: 'critical',
            ruleCode: 'RULE_AMBIGUOUS_QTY_SCOPE',
            evidence: [
              {
                sourceMessageId: event.sourceMessageId,
                excerpt: event.excerpt,
                audioTimestamp: event.audioTimestamp,
                interpretationStatus: 'ambiguous',
                requiresHumanReview: true,
              },
            ],
            resolved: false,
          });
          break;
        }
        const target = matches[0];
        const prevQty = target.quantity;
        if (newQty <= 0) {
          target.status = 'cancelled';
        } else {
          target.quantity = newQty;
        }
        target.evidence.quantity = {
          sourceMessageId: event.sourceMessageId,
          excerpt: event.excerpt,
          audioTimestamp: event.audioTimestamp,
          interpretationStatus: 'revised',
          previousValue: prevQty !== null ? String(prevQty) : null,
          requiresHumanReview: false,
        };
        event.previousValue = prevQty !== null ? String(prevQty) : null;
        event.newValue = String(newQty);
        event.applied = true;
        break;
      }

      case 'remove_product':
      case 'cancel_item': {
        const matches = findMatchingActiveItems(items, event);
        if (event.scopeConfidence === 'ambiguous' || matches.length === 0) {
          event.applied = false;
          event.skipReason =
            'Cancellation reference was unclear; items were kept active pending confirmation.';
          revisionConflicts.push({
            id: `conf-amb-cancel-${event.id}`,
            category: 'ambiguous_modification',
            title: 'Unclear item cancellation instruction',
            description: `${event.skipReason} Instruction: "${event.excerpt}"`,
            severity: 'critical',
            ruleCode: 'RULE_AMBIGUOUS_CANCEL',
            evidence: [
              {
                sourceMessageId: event.sourceMessageId,
                excerpt: event.excerpt,
                audioTimestamp: event.audioTimestamp,
                interpretationStatus: 'ambiguous',
                requiresHumanReview: true,
              },
            ],
            resolved: false,
          });
          break;
        }
        for (const m of matches) {
          m.status = 'cancelled';
          m.evidence.product = {
            sourceMessageId: event.sourceMessageId,
            excerpt: event.excerpt,
            audioTimestamp: event.audioTimestamp,
            interpretationStatus: 'revised',
            previousValue: 'active',
            requiresHumanReview: false,
          };
        }
        event.previousValue = matches.map((m) => m.rawProductName).join(', ');
        event.newValue = 'Cancelled';
        event.applied = true;
        break;
      }

      case 'cancel_order': {
        orderCancelled = true;
        for (const item of items) {
          item.status = 'cancelled';
        }
        event.previousValue = 'Active order';
        event.newValue = 'Order cancelled by customer';
        event.applied = true;
        break;
      }

      case 'change_delivery_address': {
        const newLoc = (event.newValue || '').trim();
        if (!newLoc) {
          event.applied = false;
          event.skipReason = 'No replacement delivery location found.';
          break;
        }
        const looksLikeFullAddress =
          /\d/.test(newLoc) &&
          /(road|rd|lane|ln|street|st|mawatha|place|avenue|ave|no\.?|පාර|வீதி)/i.test(newLoc);
        const prevAddr = delivery.fullAddress || delivery.city;

        if (looksLikeFullAddress) {
          delivery.fullAddress = newLoc;
          // Extract city as the last comma-separated segment if available
          const parts = newLoc.split(',').map((s) => s.trim()).filter(Boolean);
          if (parts.length > 1) {
            delivery.city = parts[parts.length - 1];
          }
          delivery.evidence.fullAddress = {
            sourceMessageId: event.sourceMessageId,
            excerpt: event.excerpt,
            audioTimestamp: event.audioTimestamp,
            interpretationStatus: prevAddr ? 'revised' : 'explicit',
            previousValue: prevAddr,
            requiresHumanReview: false,
          };
        } else {
          // City-only update clears stale fullAddress from old city!
          const prevCity = delivery.city;
          if (prevCity && prevCity.toLowerCase() !== newLoc.toLowerCase()) {
            delivery.fullAddress = null;
          }
          delivery.city = newLoc;
          delivery.evidence.city = {
            sourceMessageId: event.sourceMessageId,
            excerpt: event.excerpt,
            audioTimestamp: event.audioTimestamp,
            interpretationStatus: prevCity ? 'revised' : 'explicit',
            previousValue: prevCity,
            requiresHumanReview: false,
          };
        }
        event.previousValue = prevAddr;
        event.newValue = newLoc;
        event.applied = true;
        break;
      }

      case 'change_delivery_date': {
        const prevDate = delivery.requestedDate;
        delivery.requestedDate = event.newValue || delivery.requestedDate;
        delivery.evidence.requestedDate = {
          sourceMessageId: event.sourceMessageId,
          excerpt: event.excerpt,
          audioTimestamp: event.audioTimestamp,
          interpretationStatus: prevDate ? 'revised' : 'explicit',
          previousValue: prevDate,
          requiresHumanReview: false,
        };
        event.previousValue = prevDate;
        event.applied = true;
        break;
      }

      case 'change_payment_method':
      case 'payment_slip_submitted':
      case 'customer_note': {
        if (event.eventType === 'customer_note' && event.newValue) {
          delivery.instructions = delivery.instructions
            ? `${delivery.instructions}; ${event.newValue}`
            : event.newValue;
        }
        event.applied = true;
        break;
      }
    }

    processedEvents.push(event);
  }

  return {
    events: processedEvents,
    items,
    delivery,
    revisionConflicts,
    orderCancelled,
  };
}
