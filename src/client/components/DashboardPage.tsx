import { AlertCircle, ArrowRight, Package, Plus } from 'lucide-react';
import type { OrderRecord, Product, WorkspaceMode } from '../../shared/types.ts';
import { formatLkr, formatOrderStatus } from '../api.ts';

interface DashboardPageProps {
  workspace: WorkspaceMode;
  orders: OrderRecord[];
  products: Product[];
  onNavigate: (page: string) => void;
  onSelectOrder: (orderId: string) => void;
}

export function DashboardPage({
  workspace,
  orders,
  products,
  onNavigate,
  onSelectOrder,
}: DashboardPageProps) {
  const confirmedCount = orders.filter((o) => o.status === 'approved_draft').length;
  const openIssuesCount = orders.reduce(
    (sum, o) => sum + o.conflicts.filter((c) => !c.resolved && c.severity === 'critical').length,
    0
  );
  const pendingOrders = orders.filter((o) => o.status === 'draft_review');

  return (
    <div className="space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <p className="text-xs font-medium text-[#B68D58] mb-1">
            {workspace === 'sample' ? 'Demo Store' : 'My Store'}
          </p>
          <h1 className="font-editorial text-3xl sm:text-4xl font-semibold text-[#1E2421]">
            Overview
          </h1>
        </div>
        <button
          type="button"
          onClick={() => onNavigate('analyze')}
          className="inline-flex items-center justify-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-[#1B6B63] hover:bg-[#14534D] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          New Order
        </button>
      </div>

      {/* Simple 4-Number Summary */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-[#E7E2D8] rounded-2xl p-5">
          <p className="text-xs text-[#1E2421]/60">Total Orders</p>
          <p className="font-mono text-2xl font-semibold text-[#1E2421] tabular-nums mt-2">
            {orders.length}
          </p>
        </div>

        <div className="bg-white border border-[#E7E2D8] rounded-2xl p-5">
          <p className="text-xs text-[#1E2421]/60">Confirmed</p>
          <p className="font-mono text-2xl font-semibold text-[#1B6B63] tabular-nums mt-2">
            {confirmedCount}
          </p>
        </div>

        <button
          type="button"
          onClick={() => onNavigate('conflicts')}
          className="bg-white border border-[#E7E2D8] hover:border-[#B68D58] rounded-2xl p-5 text-left transition-colors cursor-pointer"
        >
          <p className="text-xs text-[#1E2421]/60">Needs Fix</p>
          <p
            className={`font-mono text-2xl font-semibold tabular-nums mt-2 ${
              openIssuesCount > 0 ? 'text-[#B91C1C]' : 'text-[#1E2421]'
            }`}
          >
            {openIssuesCount}
          </p>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('catalogue')}
          className="bg-white border border-[#E7E2D8] hover:border-[#1B6B63] rounded-2xl p-5 text-left transition-colors cursor-pointer"
        >
          <p className="text-xs text-[#1E2421]/60">Products</p>
          <p className="font-mono text-2xl font-semibold text-[#1E2421] tabular-nums mt-2">
            {products.length}
          </p>
        </button>
      </div>

      {/* Orders & Quick Attention Split */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-8 bg-white border border-[#E7E2D8] rounded-2xl overflow-hidden">
          <div className="px-6 py-4 border-b border-[#E7E2D8] flex items-center justify-between">
            <h2 className="font-editorial text-xl font-semibold text-[#1E2421]">
              Recent Orders
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('verified-orders')}
              className="text-xs font-semibold text-[#1B6B63] hover:text-[#14534D] cursor-pointer"
            >
              View all
            </button>
          </div>

          {orders.length === 0 ? (
            <div className="p-12 text-center space-y-3">
              <Package className="w-8 h-8 text-[#1E2421]/25 mx-auto" />
              <p className="text-sm font-semibold text-[#1E2421]">No orders yet</p>
              <p className="text-xs text-[#1E2421]/60 max-w-xs mx-auto">
                Paste a customer chat or add a screenshot to check your first order.
              </p>
              <button
                type="button"
                onClick={() => onNavigate('analyze')}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#1B6B63] hover:bg-[#14534D] rounded-lg cursor-pointer"
              >
                Check First Order
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          ) : (
            <div className="divide-y divide-[#E7E2D8]">
              {orders.slice(0, 8).map((order) => {
                const openCount = order.conflicts.filter((c) => !c.resolved).length;
                return (
                  <button
                    key={order.id}
                    type="button"
                    onClick={() => onSelectOrder(order.id)}
                    className="w-full px-6 py-4 flex items-center justify-between gap-4 hover:bg-[#FAF8F4] transition-colors text-left cursor-pointer"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2.5">
                        <span className="font-semibold text-sm text-[#1E2421] truncate">
                          {order.customerLabel}
                        </span>
                        <span className="font-mono text-xs text-[#1E2421]/50 tabular-nums shrink-0">
                          {order.orderCode}
                        </span>
                      </div>
                      <p className="text-xs text-[#1E2421]/60 mt-0.5 truncate">
                        {order.items.filter((i) => i.status === 'active').length} item(s)
                        {order.delivery.city ? ` · ${order.delivery.city}` : ''}
                        {openCount > 0 ? ` · ${openCount} to check` : ''}
                      </p>
                    </div>

                    <div className="text-right shrink-0">
                      <p className="font-mono text-sm font-semibold text-[#1E2421] tabular-nums">
                        {formatLkr(order.calculatedTotalLkr)}
                      </p>
                      <p
                        className={`text-xs font-medium mt-0.5 ${
                          order.status === 'approved_draft'
                            ? 'text-[#1B6B63]'
                            : order.status === 'cancelled'
                              ? 'text-[#1E2421]/45'
                              : 'text-[#B45309]'
                        }`}
                      >
                        {formatOrderStatus(order.status)}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Waiting for Action Card */}
        <div className="lg:col-span-4 bg-white border border-[#E7E2D8] rounded-2xl p-6 space-y-4">
          <h2 className="font-editorial text-xl font-semibold text-[#1E2421]">
            Needs Your Attention
          </h2>

          {pendingOrders.length === 0 ? (
            <p className="text-sm text-[#1E2421]/60">
              All orders are confirmed and clear.
            </p>
          ) : (
            <div className="divide-y divide-[#E7E2D8]">
              {pendingOrders.slice(0, 4).map((o) => {
                const topIssue = o.conflicts.find((c) => !c.resolved);
                return (
                  <button
                    key={o.id}
                    type="button"
                    onClick={() => onSelectOrder(o.id)}
                    className="w-full py-3.5 first:pt-0 last:pb-0 text-left hover:opacity-80 transition-opacity cursor-pointer"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-semibold text-[#1E2421]">
                        {o.customerLabel}
                      </span>
                      <span className="text-xs font-semibold text-[#1B6B63]">Open →</span>
                    </div>
                    {topIssue ? (
                      <p className="text-xs text-[#B91C1C] mt-1 flex items-center gap-1.5">
                        <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                        <span className="truncate">{topIssue.title}</span>
                      </p>
                    ) : (
                      <p className="text-xs text-[#1E2421]/60 mt-1">Ready to confirm</p>
                    )}
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
