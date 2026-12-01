export type WorkspaceMode = 'sample' | 'live';

export type MessageModality =
  | 'text'
  | 'whatsapp_paste'
  | 'screenshot'
  | 'voice_note'
  | 'recorded_audio'
  | 'product_photo'
  | 'payment_slip'
  | 'pdf';

export type InterpretationStatus =
  | 'explicit'
  | 'inferred'
  | 'revised'
  | 'ambiguous'
  | 'missing'
  | 'unknown';

export interface Product {
  id: string;
  workspace: WorkspaceMode;
  sku: string;
  name: string;
  category: string;
  sizes: string[];
  colours: string[];
  priceLkr: number;
  stock: number;
  imageUrl?: string | null;
  aliases: string[];
  description: string;
  updatedAt: string;
}

export interface ConversationInput {
  id: string;
  orderIndex: number;
  timestamp: string;
  sender: 'customer' | 'seller' | 'system';
  modality: MessageModality;
  text?: string;
  fileName?: string;
  mimeType?: string;
  dataUrl?: string;
  contentHash?: string;
  durationSec?: number;
  sizeBytes?: number;
  transcriptExcerpt?: string;
}

export interface EvidenceRef {
  sourceMessageId: string;
  excerpt: string;
  audioTimestamp?: string | null;
  interpretationStatus: InterpretationStatus;
  previousValue?: string | null;
  requiresHumanReview: boolean;
}

export type RevisionEventType =
  | 'add_product'
  | 'remove_product'
  | 'change_size'
  | 'change_colour'
  | 'change_quantity'
  | 'change_delivery_address'
  | 'change_delivery_date'
  | 'change_payment_method'
  | 'cancel_item'
  | 'cancel_order'
  | 'payment_slip_submitted'
  | 'customer_note';

export interface OrderRevisionEvent {
  id: string;
  sequence: number;
  timestamp: string;
  sourceMessageId: string;
  eventType: RevisionEventType;
  targetItemKey?: string | null;
  productName?: string | null;
  size?: string | null;
  colour?: string | null;
  quantity?: number | null;
  splitQuantity?: number | null;
  previousValue?: string | null;
  newValue?: string | null;
  quotedPriceLkr?: number | null;
  scopeConfidence: 'clear' | 'ambiguous';
  applied: boolean;
  skipReason?: string | null;
  excerpt: string;
  audioTimestamp?: string | null;
}

export interface ProductCandidateMatch {
  productId: string;
  name: string;
  sku: string;
  priceLkr: number;
  reason: string;
  confidenceLabel: 'Strong match' | 'Possible match' | 'Needs confirmation';
}

export interface OrderLineItem {
  id: string;
  itemKey: string;
  rawProductName: string;
  matchedProductId: string | null;
  matchedProductName: string | null;
  sku: string | null;
  candidateMatches: ProductCandidateMatch[];
  matchConfirmed: boolean;
  size: string | null;
  colour: string | null;
  quantity: number | null;
  unitPriceLkr: number | null;
  quotedPriceLkr: number | null;
  lineTotalLkr: number | null;
  status: 'active' | 'cancelled';
  evidence: {
    product?: EvidenceRef;
    size?: EvidenceRef;
    colour?: EvidenceRef;
    quantity?: EvidenceRef;
  };
}

export interface DeliveryDetails {
  recipientName: string | null;
  phone: string | null;
  city: string | null;
  fullAddress: string | null;
  requestedDate: string | null;
  instructions: string | null;
  evidence: {
    recipientName?: EvidenceRef;
    phone?: EvidenceRef;
    city?: EvidenceRef;
    fullAddress?: EvidenceRef;
    requestedDate?: EvidenceRef;
    instructions?: EvidenceRef;
  };
}

export type PaymentReconciliationStatus =
  | 'not_provided'
  | 'slip_received'
  | 'amount_matches'
  | 'amount_mismatch'
  | 'verification_required';

export interface PaymentSlipExtraction {
  sourceMessageId: string | null;
  referenceNumber: string | null;
  amountLkr: number | null;
  date: string | null;
  bankName: string | null;
  method: string | null;
  status: PaymentReconciliationStatus;
  notes: string;
  evidence?: EvidenceRef;
}

export type ConflictSeverity = 'resolved' | 'requires_confirmation' | 'critical';

export type ConflictCategory =
  | 'conflicting_size'
  | 'conflicting_quantity'
  | 'unclear_colour'
  | 'incorrect_product_reference'
  | 'incomplete_delivery_address'
  | 'price_inconsistency'
  | 'missing_payment_info'
  | 'duplicate_order_candidate'
  | 'unavailable_product'
  | 'insufficient_stock'
  | 'ambiguous_modification'
  | 'unconfirmed_substitution';

export interface OrderConflict {
  id: string;
  category: ConflictCategory;
  title: string;
  description: string;
  severity: ConflictSeverity;
  ruleCode: string;
  evidence: EvidenceRef[];
  resolved: boolean;
  resolutionNote?: string;
  relatedItemId?: string;
}

export interface ClarificationQuestion {
  id: string;
  priority: 'product' | 'quantity' | 'delivery' | 'payment' | 'fulfillment';
  field: string;
  reason: string;
  questionEn: string;
  questionSi: string;
  questionSinglish: string;
  questionTa: string;
}

export interface ClarificationReplies {
  en: string;
  si: string;
  singlish: string;
  ta: string;
}

export interface DuplicateCandidate {
  existingOrderId: string;
  existingOrderCode: string;
  customerLabel: string;
  similarityScore: number;
  reasons: string[];
  createdAt: string;
}

export interface OrderRecord {
  id: string;
  orderCode: string;
  workspace: WorkspaceMode;
  customerLabel: string;
  businessType: string;
  languagesDetected: string[];
  status: 'draft_review' | 'approved_draft' | 'cancelled';
  createdAt: string;
  updatedAt: string;
  reviewDurationSec: number;
  inputs: ConversationInput[];
  events: OrderRevisionEvent[];
  items: OrderLineItem[];
  delivery: DeliveryDetails;
  payment: PaymentSlipExtraction;
  conflicts: OrderConflict[];
  clarifications: ClarificationQuestion[];
  clarificationReplies: ClarificationReplies;
  duplicates: DuplicateCandidate[];
  calculatedSubtotalLkr: number;
  deliveryFeeLkr: number;
  calculatedTotalLkr: number;
  aiMeta: {
    model: string;
    latencyMs: number;
    requestCount: number;
    cachedAttachments: number;
    injectionAttemptDetected: boolean;
  };
  approvedAt: string | null;
  approvedBy: string | null;
}

export interface AppSettings {
  businessName: string;
  defaultDeliveryFeeLkr: number;
  maxImageDimensionPx: number;
  maxAudioDurationSec: number;
  maxAttachmentSizeMb: number;
  preferredClarificationLanguage: 'en' | 'si' | 'singlish' | 'ta';
  minimizePiiRetention: boolean;
}

export interface RawAiExtraction {
  customerName: string | null;
  customerPhone: string | null;
  languagesDetected: string[];
  events: Array<{
    timestamp: string;
    sourceMessageId: string;
    eventType: RevisionEventType;
    targetItemKey?: string | null;
    productName?: string | null;
    size?: string | null;
    colour?: string | null;
    quantity?: number | null;
    splitQuantity?: number | null;
    previousValue?: string | null;
    newValue?: string | null;
    quotedPriceLkr?: number | null;
    scopeConfidence: 'clear' | 'ambiguous';
    excerpt: string;
    audioTimestamp?: string | null;
  }>;
  delivery: {
    recipientName: string | null;
    phone: string | null;
    city: string | null;
    fullAddress: string | null;
    requestedDate: string | null;
    instructions: string | null;
    sourceMessageId?: string | null;
    excerpt?: string | null;
  };
  paymentSlip: {
    present: boolean;
    sourceMessageId?: string | null;
    referenceNumber: string | null;
    amountLkr: number | null;
    date: string | null;
    bankName: string | null;
    method: string | null;
    excerpt?: string | null;
  };
  visualCatalogueSuggestions: Array<{
    sourceMessageId: string;
    describedProduct: string;
    candidateSkus: string[];
    uncertain: boolean;
    reason: string;
  }>;
  missingInformation: Array<{
    field: string;
    reason: string;
    sourceMessageId?: string | null;
  }>;
  ambiguousInstructions: Array<{
    sourceMessageId: string;
    excerpt: string;
    reason: string;
    audioTimestamp?: string | null;
  }>;
}

export interface EvaluationTestCase {
  id: string;
  title: string;
  languages: string[];
  scenarioTags: string[];
  businessType: string;
  messages: Array<{
    id: string;
    timestamp: string;
    sender: 'customer' | 'seller';
    text: string;
  }>;
  expectedItems: Array<{
    sku: string | null;
    productName: string;
    size: string | null;
    colour: string | null;
    quantity: number;
    status: 'active' | 'cancelled';
  }>;
  expectedCity: string | null;
  expectedFullAddressPresent: boolean;
  expectedPaymentMismatch: boolean;
  expectedConflictCategories: ConflictCategory[];
  expectedClarificationFields: string[];
}

export interface EvaluationApproachMetrics {
  approach: 'baseline' | 'proposed';
  casesEvaluated: number;
  fieldPrecision: number;
  fieldRecall: number;
  fieldF1: number;
  exactOrderMatchAccuracy: number;
  conflictPrecision: number;
  conflictRecall: number;
  unsupportedFieldRate: number;
  unnecessaryClarificationCount: number;
  avgLatencyMs: number;
  totalAiRequests: number;
  estimatedHumanReviewSec: number;
}

export interface EvaluationCaseOutcome {
  caseId: string;
  title: string;
  languages: string[];
  baselineExactMatch: boolean;
  proposedExactMatch: boolean;
  baselineF1: number;
  proposedF1: number;
  baselineConflictsDetected: string[];
  proposedConflictsDetected: string[];
  expectedConflicts: string[];
  baselineLatencyMs: number;
  proposedLatencyMs: number;
}

export interface EvaluationRunReport {
  runId: string;
  executedAt: string;
  datasetNotice: string;
  modelUsed: string;
  baseline: EvaluationApproachMetrics;
  proposed: EvaluationApproachMetrics;
  caseOutcomes: EvaluationCaseOutcome[];
}
