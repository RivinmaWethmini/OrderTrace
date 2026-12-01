import { CheckCircle2, Download, Search, Trash2 } from 'lucide-react';
import { useState } from 'react';
import type { OrderRecord } from '../../shared/types.ts';
import {
  api,
  formatLkr,
  formatOrderStatus,
  formatPaymentStatus,
  ordersToCsv,
  triggerFileDownload,
} from '../api.ts';

interface VerifiedOrdersPageProps {
  orders: OrderRecord[];
  onSelectOrder: (orderId: string) => void;
  onRefresh: () => Promise<void>;
}

export function VerifiedOrdersPage({
  orders,
  onSelectOrder,
  onRefresh,
}: VerifiedOrdersPageProps) {
  const [statusFilter, setStatusFilter] = useState<'all' | 'approved_draft' | 'draft_review'>('all');
  const [search, setSearch] = useState('');

  const filtered = orders.filter((o) => {
    const matchStatus = statusFilter === 'all' || o.status === statusFilter;
    const q = search.trim().toLowerCase();
    const matchSearch =
      !q ||
      o.orderCode.toLowerCase().includes(q) ||
      o.customerLabel.toLowerCase().includes(q) ||
      (o.delivery.city || '').toLowerCase().includes(q);
    return matchStatus && matchSearch;
  });

  const handleDelete = async (id: string) => {
    await api.deleteOrder(id);
    await onRefresh();
  };

  const handleDownloadJson = () => {
    const exportList = filtered.map((order) => ({
      orderCode: order.orderCode,
      status: formatOrderStatus(order.status),
      customer: order.delivery.recipientName || order.customerLabel,
      phone: order.delivery.phone,
      city: order.delivery.city,
      address: order.delivery.fullAddress,
      deliveryDate: order.delivery.requestedDate,
      items: order.items
        .filter((i) => i.status === 'active')
        .map((i) => ({
          name: i.matchedProductName || i.rawProductName,
          size: i.size,
          colour: i.colour,
          quantity: i.quantity,
          unitPriceLkr: i.unitPriceLkr,
          lineTotalLkr: i.lineTotalLkr,
        })),
      subtotalLkr: order.calculatedSubtotalLkr,
      deliveryFeeLkr: order.deliveryFeeLkr,
      totalLkr: order.calculatedTotalLkr,
      paymentStatus: formatPaymentStatus(order.payment.status),
      paymentReference: order.payment.referenceNumber,
    }));
    triggerFileDownload(
      JSON.stringify(exportList, null, 2),
      'kora-orders.json',
      'application/json'
    );
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-5 border-b border-[#E7E2D8]">
        <div>
          <h1 className="font-editorial text-3xl sm:text-4xl font-semibold text-[#1E2421]">
            Orders
          </h1>
          <p className="text-sm text-[#1E2421]/65 mt-1">
            Search, check, or download your orders.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            disabled={filtered.length === 0}
            onClick={() =>
              triggerFileDownload(
                ordersToCsv(filtered),
                'kora-orders.csv',
                'text/csv;charset=utf-8'
              )
            }
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-[#1E2421] bg-white border border-[#E7E2D8] hover:border-[#1B6B63] rounded-lg disabled:opacity-40 whitespace-nowrap transition-colors cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            Download CSV
          </button>
          <button
            type="button"
            disabled={filtered.length === 0}
            onClick={handleDownloadJson}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#1B6B63] hover:bg-[#14534D] rounded-lg disabled:opacity-40 whitespace-nowrap transition-colors cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            Download JSON
          </button>
        </div>
      </div>

      {/* Filters */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 text-[#1E2421]/40 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by customer, order code, or city..."
            className="w-full pl-10 pr-3 py-2 text-sm bg-white border border-[#E7E2D8] focus:border-[#1B6B63] focus:outline-none rounded-lg text-[#1E2421]"
          />
        </div>

        <div className="inline-flex items-center gap-1 p-1 bg-[#F2EFE9] border border-[#E7E2D8] rounded-lg self-start sm:self-auto">
          {(
            [
              ['all', `All (${orders.length})`],
              [
                'draft_review',
                `Needs check (${orders.filter((o) => o.status === 'draft_review').length})`,
              ],
              [
                'approved_draft',
                `Confirmed (${orders.filter((o) => o.status === 'approved_draft').length})`,
              ],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setStatusFilter(key)}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md whitespace-nowrap transition-colors cursor-pointer ${
                statusFilter === key
                  ? 'bg-white text-[#1E2421] shadow-xs'
                  : 'text-[#1E2421]/65 hover:text-[#1E2421]'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="bg-white border border-[#E7E2D8] rounded-2xl p-12 text-center">
          <CheckCircle2 className="w-8 h-8 text-[#1E2421]/25 mx-auto mb-3" />
          <p className="text-sm font-semibold text-[#1E2421]">No matching orders</p>
        </div>
      ) : (
        <div className="bg-white border border-[#E7E2D8] rounded-2xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[#E7E2D8] text-xs text-[#1E2421]/55 bg-[#FAF8F4]">
                  <th className="py-3.5 px-5 font-medium">Order</th>
                  <th className="py-3.5 px-4 font-medium">Customer</th>
                  <th className="py-3.5 px-4 font-medium">Status</th>
                  <th className="py-3.5 px-4 font-medium">Payment</th>
                  <th className="py-3.5 px-4 font-medium text-right">Total</th>
                  <th className="py-3.5 px-5 font-medium text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E7E2D8] text-sm">
                {filtered.map((order) => {
                  const activeItemCount = order.items.filter((i) => i.status === 'active').length;
                  return (
                    <tr key={order.id} className="hover:bg-[#FAF8F4] transition-colors">
                      <td className="py-4 px-5">
                        <button
                          type="button"
                          onClick={() => onSelectOrder(order.id)}
                          className="font-mono text-xs font-semibold text-[#1B6B63] hover:underline cursor-pointer tabular-nums"
                        >
                          {order.orderCode}
                        </button>
                        <p className="text-xs text-[#1E2421]/50 mt-0.5">
                          {order.events.length} update(s)
                        </p>
                      </td>
                      <td className="py-4 px-4">
                        <p className="font-medium text-[#1E2421]">{order.customerLabel}</p>
                        <p className="text-xs text-[#1E2421]/55 mt-0.5">
                          {order.delivery.city || 'No city yet'} · {activeItemCount} item(s)
                        </p>
                      </td>
                      <td className="py-4 px-4">
                        <span
                          className={`text-xs font-semibold ${
                            order.status === 'approved_draft'
                              ? 'text-[#1B6B63]'
                              : order.status === 'cancelled'
                                ? 'text-[#1E2421]/45'
                                : 'text-[#B45309]'
                          }`}
                        >
                          {formatOrderStatus(order.status)}
                        </span>
                      </td>
                      <td className="py-4 px-4 text-xs text-[#1E2421]/70">
                        {formatPaymentStatus(order.payment.status)}
                      </td>
                      <td className="py-4 px-4 text-right font-mono text-xs font-semibold text-[#1E2421] tabular-nums">
                        {formatLkr(order.calculatedTotalLkr)}
                      </td>
                      <td className="py-4 px-5 text-right">
                        <div className="inline-flex items-center gap-3">
                          <button
                            type="button"
                            onClick={() => onSelectOrder(order.id)}
                            className="text-xs font-semibold text-[#1B6B63] hover:text-[#14534D] cursor-pointer"
                          >
                            Open
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDelete(order.id)}
                            aria-label={`Delete ${order.orderCode}`}
                            className="text-[#1E2421]/35 hover:text-[#B91C1C] transition-colors cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
