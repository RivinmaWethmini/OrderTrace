import { Menu, MessageSquareText, Settings, X } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { DEFAULT_SETTINGS } from './shared/seedData.ts';
import type {
  AppSettings,
  OrderRecord,
  Product,
  WorkspaceMode,
} from './shared/types.ts';
import { api } from './client/api.ts';
import { AnalyticsPage } from './client/components/AnalyticsPage.tsx';
import { CataloguePage } from './client/components/CataloguePage.tsx';
import { ConflictQueuePage } from './client/components/ConflictQueuePage.tsx';
import { DashboardPage } from './client/components/DashboardPage.tsx';
import { LandingPage } from './client/components/LandingPage.tsx';
import { NewAnalysisPage } from './client/components/NewAnalysisPage.tsx';
import { OrderVerificationPage } from './client/components/OrderVerificationPage.tsx';
import { SettingsPage } from './client/components/SettingsPage.tsx';
import { VerifiedOrdersPage } from './client/components/VerifiedOrdersPage.tsx';

type PageKey =
  | 'landing'
  | 'dashboard'
  | 'analyze'
  | 'order-detail'
  | 'conflicts'
  | 'catalogue'
  | 'verified-orders'
  | 'analytics'
  | 'settings';

const TOP_NAV_ITEMS: Array<{ key: PageKey; label: string }> = [
  { key: 'dashboard', label: 'Overview' },
  { key: 'analyze', label: 'New Order' },
  { key: 'verified-orders', label: 'Orders' },
  { key: 'conflicts', label: 'Needs Fix' },
  { key: 'catalogue', label: 'Products' },
  { key: 'analytics', label: 'Insights' },
];

export default function App() {
  const [page, setPage] = useState<PageKey>('landing');
  const [workspace, setWorkspace] = useState<WorkspaceMode>('sample');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [orders, setOrders] = useState<OrderRecord[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS);
  const [selectedOrderId, setSelectedOrderId] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const loadWorkspaceData = useCallback(async (mode: WorkspaceMode) => {
    setLoading(true);
    try {
      const [ordersRes, productsRes, settingsRes] = await Promise.all([
        api.getOrders(mode),
        api.getProducts(mode),
        api.getSettings(),
      ]);
      const safeOrders = Array.isArray(ordersRes?.orders)
        ? ordersRes.orders.filter((o): o is OrderRecord => Boolean(o && o.id))
        : [];
      const safeProducts = Array.isArray(productsRes?.products)
        ? productsRes.products.filter((p): p is Product => Boolean(p && p.id))
        : [];
      setOrders(safeOrders);
      setProducts(safeProducts);
      if (settingsRes?.settings) {
        setSettings(settingsRes.settings);
      }
      setSelectedOrderId((prev) =>
        prev && safeOrders.some((o) => o.id === prev)
          ? prev
          : safeOrders[0]?.id ?? null
      );
    } catch (err) {
      console.error('[Kora] Failed loading workspace data:', err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (page !== 'landing') {
      void loadWorkspaceData(workspace);
    }
  }, [workspace, page, loadWorkspaceData]);

  const handleEnterApp = (mode: WorkspaceMode, initialPage = 'dashboard') => {
    setWorkspace(mode);
    setPage(initialPage as PageKey);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleNavigate = (next: PageKey) => {
    setPage(next);
    setMobileMenuOpen(false);
    window.scrollTo({ top: 0 });
  };

  const handleSelectOrder = (orderId: string) => {
    setSelectedOrderId(orderId);
    setPage('order-detail');
    setMobileMenuOpen(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleOrderUpdated = (updated: OrderRecord | null | undefined) => {
    if (!updated || !updated.id) return;
    setOrders((prev) => {
      const safePrev = prev.filter((o): o is OrderRecord => Boolean(o && o.id));
      const exists = safePrev.some((o) => o.id === updated.id);
      if (exists) {
        return safePrev.map((o) => (o.id === updated.id ? updated : o));
      }
      return [updated, ...safePrev];
    });
    setSelectedOrderId(updated.id);
  };

  const handleAnalysisComplete = (order: OrderRecord | null | undefined) => {
    if (!order || !order.id) return;
    handleOrderUpdated(order);
    setPage('order-detail');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  if (page === 'landing') {
    return <LandingPage onEnterApp={handleEnterApp} />;
  }

  const validOrders = orders.filter((o): o is OrderRecord => Boolean(o && o.id));

  const selectedOrder =
    validOrders.find((o) => o.id === selectedOrderId) || validOrders[0] || null;

  const openConflictsCount = validOrders.reduce(
    (sum, o) => sum + (Array.isArray(o.conflicts) ? o.conflicts.filter((c) => !c.resolved).length : 0),
    0
  );

  return (
    <div className="min-h-screen bg-[#FAF8F4] text-[#1E2421] flex flex-col">
      {/* Warm Minimal Boutique Top Studio Bar */}
      <header className="sticky top-0 z-30 bg-[#FAF8F4]/95 backdrop-blur-sm border-b border-[#E7E2D8]">
        <div className="max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-4">
          {/* Left: Mobile Trigger + Brand */}
          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open menu"
              className="lg:hidden p-2 -ml-2 text-[#1E2421] hover:text-[#1B6B63] cursor-pointer"
            >
              <Menu className="w-5 h-5" />
            </button>

            <button
              type="button"
              onClick={() => handleNavigate('landing')}
              className="font-editorial text-2xl font-semibold tracking-tight text-[#1E2421] hover:text-[#1B6B63] transition-colors whitespace-nowrap cursor-pointer"
            >
              Kora
            </button>
          </div>

          {/* Center: Single-Row Text Navigation */}
          <nav
            aria-label="Main navigation"
            className="hidden lg:flex items-center gap-7 text-sm"
          >
            {TOP_NAV_ITEMS.map((item) => {
              const active =
                page === item.key ||
                (item.key === 'verified-orders' && page === 'order-detail');
              return (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => handleNavigate(item.key)}
                  className={`relative h-16 inline-flex items-center gap-1.5 whitespace-nowrap transition-colors cursor-pointer ${
                    active
                      ? 'text-[#1B6B63] font-semibold'
                      : 'text-[#1E2421]/65 hover:text-[#1E2421] font-medium'
                  }`}
                >
                  <span>{item.label}</span>
                  {item.key === 'conflicts' && openConflictsCount > 0 && (
                    <span className="font-mono text-xs text-[#B91C1C] font-semibold tabular-nums">
                      {openConflictsCount}
                    </span>
                  )}
                  {active && (
                    <span className="absolute inset-x-0 bottom-0 h-0.5 bg-[#1B6B63]" />
                  )}
                </button>
              );
            })}
          </nav>

          {/* Right: Demo / My Store Switch + Settings */}
          <div className="flex items-center gap-2.5 shrink-0">
            <div className="inline-flex items-center p-0.5 bg-[#F2EFE9] border border-[#E7E2D8] rounded-lg">
              <button
                type="button"
                onClick={() => setWorkspace('sample')}
                className={`px-2.5 py-1 text-xs font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                  workspace === 'sample'
                    ? 'bg-white text-[#1E2421] shadow-xs'
                    : 'text-[#1E2421]/60 hover:text-[#1E2421]'
                }`}
              >
                Demo
              </button>
              <button
                type="button"
                onClick={() => setWorkspace('live')}
                className={`px-2.5 py-1 text-xs font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                  workspace === 'live'
                    ? 'bg-white text-[#1E2421] shadow-xs'
                    : 'text-[#1E2421]/60 hover:text-[#1E2421]'
                }`}
              >
                My Store
              </button>
            </div>

            <button
              type="button"
              onClick={() => handleNavigate('settings')}
              aria-label="Settings"
              title="Settings"
              className={`p-2 rounded-lg border transition-colors cursor-pointer ${
                page === 'settings'
                  ? 'bg-white border-[#1B6B63] text-[#1B6B63]'
                  : 'border-transparent text-[#1E2421]/65 hover:text-[#1E2421] hover:bg-[#F2EFE9]'
              }`}
            >
              <Settings className="w-4 h-4" />
            </button>
          </div>
        </div>
      </header>

      {/* Mobile Slide-Over Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-[#1E2421]/35 backdrop-blur-[1px]"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside className="relative w-72 max-w-[82vw] bg-[#FAF8F4] border-r border-[#E7E2D8] flex flex-col h-full z-10">
            <div className="h-16 px-5 flex items-center justify-between border-b border-[#E7E2D8]">
              <span className="font-editorial text-2xl font-semibold text-[#1E2421]">
                Kora
              </span>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                aria-label="Close menu"
                className="p-1.5 text-[#1E2421]/65 hover:text-[#1E2421] cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-4 border-b border-[#E7E2D8]">
              <div className="grid grid-cols-2 gap-1 p-1 bg-[#F2EFE9] border border-[#E7E2D8] rounded-lg">
                <button
                  type="button"
                  onClick={() => setWorkspace('sample')}
                  className={`px-2.5 py-1.5 text-xs font-semibold rounded-md cursor-pointer ${
                    workspace === 'sample'
                      ? 'bg-white text-[#1E2421] shadow-xs'
                      : 'text-[#1E2421]/60'
                  }`}
                >
                  Demo Store
                </button>
                <button
                  type="button"
                  onClick={() => setWorkspace('live')}
                  className={`px-2.5 py-1.5 text-xs font-semibold rounded-md cursor-pointer ${
                    workspace === 'live'
                      ? 'bg-white text-[#1E2421] shadow-xs'
                      : 'text-[#1E2421]/60'
                  }`}
                >
                  My Store
                </button>
              </div>
            </div>

            <nav className="flex-1 p-3 space-y-1 overflow-y-auto">
              {[...TOP_NAV_ITEMS, { key: 'settings' as PageKey, label: 'Settings' }].map(
                (item) => {
                  const active =
                    page === item.key ||
                    (item.key === 'verified-orders' && page === 'order-detail');
                  return (
                    <button
                      key={item.key}
                      type="button"
                      onClick={() => handleNavigate(item.key)}
                      className={`w-full flex items-center justify-between px-3.5 py-2.5 rounded-lg text-sm transition-colors cursor-pointer ${
                        active
                          ? 'bg-white text-[#1B6B63] font-semibold border border-[#E7E2D8]'
                          : 'text-[#1E2421]/75 hover:bg-[#F2EFE9] font-medium'
                      }`}
                    >
                      <span>{item.label}</span>
                      {item.key === 'conflicts' && openConflictsCount > 0 && (
                        <span className="font-mono text-xs text-[#B91C1C] font-semibold tabular-nums">
                          {openConflictsCount}
                        </span>
                      )}
                    </button>
                  );
                }
              )}
            </nav>

            <div className="p-4 border-t border-[#E7E2D8]">
              <button
                type="button"
                onClick={() => handleNavigate('landing')}
                className="w-full text-left px-3.5 py-2 text-xs font-medium text-[#1E2421]/60 hover:text-[#1E2421] cursor-pointer"
              >
                ← Back to Home
              </button>
            </div>
          </aside>
        </div>
      )}

      {/* Main Content Container */}
      <main className="flex-1 w-full max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-10">
        {loading && validOrders.length === 0 && products.length === 0 ? (
          <div className="space-y-5">
            <div className="h-9 w-48 bg-[#F2EFE9] rounded-lg animate-pulse" />
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
              {[1, 2, 3, 4].map((i) => (
                <div
                  key={i}
                  className="h-24 bg-white border border-[#E7E2D8] rounded-2xl animate-pulse"
                />
              ))}
            </div>
          </div>
        ) : (
          <>
            {page === 'dashboard' && (
              <DashboardPage
                workspace={workspace}
                orders={validOrders}
                products={products}
                onNavigate={(p) => handleNavigate(p as PageKey)}
                onSelectOrder={handleSelectOrder}
              />
            )}

            {page === 'analyze' && (
              <NewAnalysisPage
                workspace={workspace}
                settings={settings}
                onAnalysisComplete={handleAnalysisComplete}
              />
            )}

            {page === 'order-detail' &&
              (selectedOrder ? (
                <OrderVerificationPage
                  order={selectedOrder}
                  products={products}
                  settings={settings}
                  onOrderUpdated={handleOrderUpdated}
                  onBack={() => handleNavigate('verified-orders')}
                />
              ) : (
                <div className="bg-white border border-[#E7E2D8] rounded-2xl p-12 text-center space-y-3">
                  <MessageSquareText className="w-8 h-8 text-[#1E2421]/25 mx-auto" />
                  <p className="text-sm font-semibold text-[#1E2421]">
                    No orders to check yet
                  </p>
                  <p className="text-xs text-[#1E2421]/60 max-w-sm mx-auto">
                    Paste a WhatsApp chat or add a screenshot to create your first order.
                  </p>
                  <button
                    type="button"
                    onClick={() => handleNavigate('analyze')}
                    className="px-4 py-2 text-xs font-semibold text-white bg-[#1B6B63] hover:bg-[#14534D] rounded-lg cursor-pointer"
                  >
                    New Order
                  </button>
                </div>
              ))}

            {page === 'conflicts' && (
              <ConflictQueuePage
                orders={validOrders}
                onOrderUpdated={handleOrderUpdated}
                onSelectOrder={handleSelectOrder}
              />
            )}

            {page === 'catalogue' && (
              <CataloguePage
                workspace={workspace}
                products={products}
                onRefresh={() => loadWorkspaceData(workspace)}
              />
            )}

            {page === 'verified-orders' && (
              <VerifiedOrdersPage
                orders={validOrders}
                onSelectOrder={handleSelectOrder}
                onRefresh={() => loadWorkspaceData(workspace)}
              />
            )}

            {page === 'analytics' && (
              <AnalyticsPage
                workspace={workspace}
                orders={validOrders}
                onSwitchWorkspace={(mode) => setWorkspace(mode)}
              />
            )}

            {page === 'settings' && (
              <SettingsPage
                workspace={workspace}
                settings={settings}
                onSettingsUpdated={setSettings}
                onWorkspaceReset={() => loadWorkspaceData(workspace)}
              />
            )}
          </>
        )}
      </main>
    </div>
  );
}
