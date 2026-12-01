import { CheckCircle2 } from 'lucide-react';
import { useState } from 'react';
import type { ConflictSeverity, OrderRecord } from '../../shared/types.ts';
import {
  api,
  formatConflictCategory,
  formatConflictSeverity,
} from '../api.ts';

interface ConflictQueuePageProps {
  orders: OrderRecord[];
  onOrderUpdated: (order: OrderRecord) => void;
  onSelectOrder: (orderId: string) => void;
}

export function ConflictQueuePage({
  orders,
  onOrderUpdated,
  onSelectOrder,
}: ConflictQueuePageProps) {
  const [filter, setFilter] = useState<'all' | ConflictSeverity>('all');
  const [busyId, setBusyId] = useState<string | null>(null);

  const flatConflicts = orders.flatMap((order) =>
    order.conflicts.map((conflict) => ({ order, conflict }))
  );

  const filtered = flatConflicts.filter(({ conflict }) => {
    if (filter === 'all') return true;
    if (filter === 'resolved') return conflict.resolved;
    return !conflict.resolved && conflict.severity === filter;
  });

  const handleResolve = async (order: OrderRecord, conflictId: string) => {
    setBusyId(conflictId);
    try {
      const nextConflicts = order.conflicts.map((c) =>
        c.id === conflictId
          ? {
              ...c,
              resolved: !c.resolved,
              severity: !c.resolved
                ? ('resolved' as const)
                : ('requires_confirmation' as const),
              resolutionNote: !c.resolved ? 'Fixed by owner' : undefined,
            }
          : c
      );
      const { order: updated } = await api.updateOrder(order.id, {
        conflicts: nextConflicts,
      });
      onOrderUpdated(updated);
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-editorial text-3xl sm:text-4xl font-semibold text-[#1E2421]">
            Needs Fix
          </h1>
          <p className="text-sm text-[#1E2421]/65 mt-1">
            Quick items to double-check before packing.
          </p>
        </div>

        <div className="flex items-center gap-1 p-1 bg-white border border-[#E7E2D8] rounded-xl overflow-x-auto">
          {(
            [
              ['all', `All (${flatConflicts.length})`],
              [
                'critical',
                `Needs fix (${flatConflicts.filter((x) => !x.conflict.resolved && x.conflict.severity === 'critical').length})`,
              ],
              [
                'requires_confirmation',
                `Double-check (${flatConflicts.filter((x) => !x.conflict.resolved && x.conflict.severity === 'requires_confirmation').length})`,
              ],
              [
                'resolved',
                `Fixed (${flatConflicts.filter((x) => x.conflict.resolved).length})`,
              ],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setFilter(key)}
              className={`px-3 py-1.5 text-xs font-semibold rounded-lg whitespace-nowrap transition-colors cursor-pointer ${
                filter === key
                  ? 'bg-[#1B6B63] text-white'
                  : 'text-[#1E2421]/65 hover:text-[#1E2421]'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="bg-white border border-[#E7E2D8] rounded-2xl p-12 text-center space-y-2">
          <CheckCircle2 className="w-8 h-8 text-[#1B6B63] mx-auto" />
          <p className="text-sm font-semibold text-[#1E2421]">All clear</p>
          <p className="text-xs text-[#1E2421]/60">No open issues right now.</p>
        </div>
      ) : (
        <div className="bg-white border border-[#E7E2D8] rounded-2xl divide-y divide-[#E7E2D8]">
          {filtered.map(({ order, conflict }) => (
            <div
              key={`${order.id}-${conflict.id}`}
              className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
            >
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <span
                    className={`font-semibold ${
                      conflict.resolved
                        ? 'text-[#1B6B63]'
                        : conflict.severity === 'critical'
                          ? 'text-[#B91C1C]'
                          : 'text-[#B45309]'
                    }`}
                  >
                    {conflict.resolved
                      ? 'Fixed'
                      : formatConflictSeverity(conflict.severity)}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span className="text-[#1E2421]/55">
                    {formatConflictCategory(conflict.category)}
                  </span>
                  <span aria-hidden="true">·</span>
                  <button
                    type="button"
                    onClick={() => onSelectOrder(order.id)}
                    className="font-semibold text-[#1B6B63] hover:underline cursor-pointer"
                  >
                    {order.customerLabel} ({order.orderCode})
                  </button>
                </div>
                <p className="text-sm font-semibold text-[#1E2421]">{conflict.title}</p>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => onSelectOrder(order.id)}
                  className="px-3 py-1.5 text-xs font-semibold text-[#1E2421] bg-[#FAF8F4] hover:bg-[#F2EFE9] border border-[#E7E2D8] rounded-lg cursor-pointer"
                >
                  Open
                </button>
                <button
                  type="button"
                  disabled={busyId === conflict.id}
                  onClick={() => handleResolve(order, conflict.id)}
                  className="px-3 py-1.5 text-xs font-semibold text-white bg-[#1B6B63] hover:bg-[#14534D] rounded-lg cursor-pointer disabled:opacity-50"
                >
                  {conflict.resolved ? 'Undo' : 'Mark fixed'}
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
