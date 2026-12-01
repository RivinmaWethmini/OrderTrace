import fs from 'node:fs';
import path from 'node:path';
import type {
  AppSettings,
  EvaluationRunReport,
  OrderRecord,
  Product,
  WorkspaceMode,
} from '../shared/types.ts';
import {
  DEFAULT_SETTINGS,
  SAMPLE_ORDERS,
  SAMPLE_PRODUCTS,
} from '../shared/seedData.ts';

interface PersistedStore {
  products: Product[];
  orders: OrderRecord[];
  settings: AppSettings;
  evaluationReports: EvaluationRunReport[];
}

const DATA_DIR = path.resolve(process.cwd(), '.data');
const STORE_PATH = path.join(DATA_DIR, 'ordertrace-store.json');

function createInitialStore(): PersistedStore {
  return {
    products: structuredClone(SAMPLE_PRODUCTS),
    orders: structuredClone(SAMPLE_ORDERS),
    settings: structuredClone(DEFAULT_SETTINGS),
    evaluationReports: [],
  };
}

let memoryStore: PersistedStore | null = null;

function ensureLoaded(): PersistedStore {
  if (memoryStore) return memoryStore;
  try {
    if (fs.existsSync(STORE_PATH)) {
      const raw = fs.readFileSync(STORE_PATH, 'utf-8');
      const parsed = JSON.parse(raw) as Partial<PersistedStore>;
      memoryStore = {
        products: Array.isArray(parsed.products)
          ? parsed.products.filter((p): p is Product => Boolean(p && typeof p === 'object' && p.id))
          : structuredClone(SAMPLE_PRODUCTS),
        orders: Array.isArray(parsed.orders)
          ? parsed.orders.filter((o): o is OrderRecord => Boolean(o && typeof o === 'object' && o.id))
          : structuredClone(SAMPLE_ORDERS),
        settings: parsed.settings
          ? { ...DEFAULT_SETTINGS, ...parsed.settings }
          : structuredClone(DEFAULT_SETTINGS),
        evaluationReports: Array.isArray(parsed.evaluationReports)
          ? parsed.evaluationReports
          : [],
      };
      return memoryStore;
    }
  } catch (err) {
    console.warn('[OrderTrace] Could not read persisted store, re-initializing:', err);
  }
  memoryStore = createInitialStore();
  persistStore();
  return memoryStore;
}

function persistStore(): void {
  if (!memoryStore) return;
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    fs.writeFileSync(STORE_PATH, JSON.stringify(memoryStore, null, 2), 'utf-8');
  } catch (err) {
    console.warn('[OrderTrace] Could not write persisted store:', err);
  }
}

export function getProducts(workspace: WorkspaceMode): Product[] {
  return ensureLoaded().products.filter((p) => p.workspace === workspace);
}

export function upsertProduct(product: Product): Product {
  const store = ensureLoaded();
  const idx = store.products.findIndex((p) => p.id === product.id);
  if (idx >= 0) {
    store.products[idx] = product;
  } else {
    store.products.unshift(product);
  }
  persistStore();
  return product;
}

export function deleteProduct(id: string): boolean {
  const store = ensureLoaded();
  const before = store.products.length;
  store.products = store.products.filter((p) => p.id !== id);
  if (store.products.length !== before) {
    persistStore();
    return true;
  }
  return false;
}

export function getOrders(workspace: WorkspaceMode): OrderRecord[] {
  return ensureLoaded()
    .orders.filter((o) => o.workspace === workspace)
    .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
}

export function getOrderById(id: string): OrderRecord | undefined {
  return ensureLoaded().orders.find((o) => o.id === id);
}

export function saveOrder(order: OrderRecord): OrderRecord {
  const store = ensureLoaded();
  const idx = store.orders.findIndex((o) => o.id === order.id);
  if (idx >= 0) {
    store.orders[idx] = order;
  } else {
    store.orders.unshift(order);
  }
  persistStore();
  return order;
}

export function deleteOrder(id: string): boolean {
  const store = ensureLoaded();
  const before = store.orders.length;
  store.orders = store.orders.filter((o) => o.id !== id);
  if (store.orders.length !== before) {
    persistStore();
    return true;
  }
  return false;
}

export function getSettings(): AppSettings {
  return ensureLoaded().settings;
}

export function updateSettings(partial: Partial<AppSettings>): AppSettings {
  const store = ensureLoaded();
  store.settings = { ...store.settings, ...partial };
  persistStore();
  return store.settings;
}

export function getEvaluationReports(): EvaluationRunReport[] {
  return ensureLoaded().evaluationReports;
}

export function saveEvaluationReport(report: EvaluationRunReport): EvaluationRunReport {
  const store = ensureLoaded();
  store.evaluationReports.unshift(report);
  store.evaluationReports = store.evaluationReports.slice(0, 15);
  persistStore();
  return report;
}

export function resetWorkspaceData(workspace: WorkspaceMode): void {
  const store = ensureLoaded();
  if (workspace === 'sample') {
    store.products = [
      ...store.products.filter((p) => p.workspace !== 'sample'),
      ...structuredClone(SAMPLE_PRODUCTS),
    ];
    store.orders = [
      ...store.orders.filter((o) => o.workspace !== 'sample'),
      ...structuredClone(SAMPLE_ORDERS),
    ];
  } else {
    // Strictly clear live user data for privacy control without touching sample workspace
    store.products = store.products.filter((p) => p.workspace !== 'live');
    store.orders = store.orders.filter((o) => o.workspace !== 'live');
  }
  persistStore();
}
