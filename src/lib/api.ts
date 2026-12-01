import type {
  AppSettings,
  ConversationInput,
  EvaluationRunReport,
  EvaluationTestCase,
  OrderRecord,
  Product,
  WorkspaceMode,
} from '../shared/types';

async function requestJson<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    headers: { 'Content-Type': 'application/json', ...(init?.headers || {}) },
    ...init,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || `Request failed (${res.status})`);
  }
  return data as T;
}

export const api = {
  health: () =>
    requestJson<{ ok: boolean; model: string; aiConfigured: boolean; timestamp: string }>(
      '/api/health'
    ),

  getProducts: (workspace: WorkspaceMode) =>
    requestJson<{ products: Product[] }>(`/api/products?workspace=${workspace}`),

  createProduct: (product: Omit<Product, 'id' | 'updatedAt'>) =>
    requestJson<{ product: Product }>('/api/products', {
      method: 'POST',
      body: JSON.stringify(product),
    }),

  updateProduct: (id: string, product: Omit<Product, 'id' | 'updatedAt'>) =>
    requestJson<{ product: Product }>(`/api/products/${encodeURIComponent(id)}`, {
      method: 'PUT',
      body: JSON.stringify(product),
    }),

  deleteProduct: (id: string) =>
    requestJson<{ ok: boolean }>(`/api/products/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    }),

  getOrders: (workspace: WorkspaceMode) =>
    requestJson<{ orders: OrderRecord[] }>(`/api/orders?workspace=${workspace}`),

  getOrder: (id: string) =>
    requestJson<{ order: OrderRecord }>(`/api/orders/${encodeURIComponent(id)}`),

  analyzeOrder: (payload: {
    workspace: WorkspaceMode;
    businessType: string;
    inputs: ConversationInput[];
  }) =>
    requestJson<{ order: OrderRecord }>('/api/analyze', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  updateOrder: (id: string, patch: Partial<OrderRecord>) =>
    requestJson<{ order: OrderRecord }>(`/api/orders/${encodeURIComponent(id)}`, {
      method: 'PUT',
      body: JSON.stringify(patch),
    }),

  approveOrder: (id: string, approvedBy: string, reviewDurationSec: number) =>
    requestJson<{ order: OrderRecord }>(`/api/orders/${encodeURIComponent(id)}/approve`, {
      method: 'POST',
      body: JSON.stringify({ approvedBy, reviewDurationSec }),
    }),

  deleteOrder: (id: string) =>
    requestJson<{ ok: boolean }>(`/api/orders/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    }),

  getSettings: () => requestJson<{ settings: AppSettings }>('/api/settings'),

  updateSettings: (partial: Partial<AppSettings>) =>
    requestJson<{ settings: AppSettings }>('/api/settings', {
      method: 'PUT',
      body: JSON.stringify(partial),
    }),

  resetWorkspace: (workspace: WorkspaceMode) =>
    requestJson<{ ok: boolean; workspace: WorkspaceMode }>(
      `/api/workspace?workspace=${workspace}`,
      { method: 'DELETE' }
    ),

  getErpSchema: () => requestJson<{ schema: Record<string, unknown> }>('/api/export/schema'),

  getEvaluationDataset: () =>
    requestJson<{ dataset: EvaluationTestCase[]; reports: EvaluationRunReport[] }>(
      '/api/evaluation/dataset'
    ),

  runEvaluation: (payload: { caseIds?: string[]; customCases?: EvaluationTestCase[] }) =>
    requestJson<{ report: EvaluationRunReport }>('/api/evaluation/run', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
};
