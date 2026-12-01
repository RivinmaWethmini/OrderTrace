import { BarChart3 } from 'lucide-react';
import { useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { OrderRecord, WorkspaceMode } from '../../shared/types.ts';
import { formatConflictCategory, formatEventLabel } from '../api.ts';

interface AnalyticsPageProps {
  workspace: WorkspaceMode;
  orders: OrderRecord[];
  onSwitchWorkspace: (mode: WorkspaceMode) => void;
}

const CHART_COLORS = ['#1B6B63', '#B68D58', '#1E2421', '#5B8A84', '#CBB088', '#3F6F69'];

export function AnalyticsPage({
  workspace,
  orders,
  onSwitchWorkspace,
}: AnalyticsPageProps) {
  const [dateRange, setDateRange] = useState<'7d' | '30d' | 'all'>('all');

  const filteredOrders = useMemo(() => {
    if (dateRange === 'all') return orders;
    const days = dateRange === '7d' ? 7 : 30;
    const cutoff = Date.now() - days * 24 * 60 * 60 * 1000;
    return orders.filter((o) => {
      const t = Date.parse(o.createdAt);
      return Number.isNaN(t) || t >= cutoff;
    });
  }, [orders, dateRange]);

  const metrics = useMemo(() => {
    const total = filteredOrders.length;
    const confirmed = filteredOrders.filter((o) => o.status === 'approved_draft').length;
    const needsCheck = filteredOrders.filter((o) => o.status === 'draft_review').length;
    const totalIssues = filteredOrders.reduce((s, o) => s + o.conflicts.length, 0);
    const totalEdits = filteredOrders.reduce(
      (s, o) =>
        s +
        o.events.filter(
          (e) => e.eventType.startsWith('change_') || e.eventType.includes('cancel')
        ).length,
      0
    );

    const issueCounts = new Map<string, number>();
    for (const o of filteredOrders) {
      for (const c of o.conflicts) {
        const label = formatConflictCategory(c.category);
        issueCounts.set(label, (issueCounts.get(label) || 0) + 1);
      }
    }
    const issueCategoryData = Array.from(issueCounts.entries())
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 7);

    const langCounts = new Map<string, number>();
    for (const o of filteredOrders) {
      for (const lang of o.languagesDetected) {
        langCounts.set(lang, (langCounts.get(lang) || 0) + 1);
      }
    }
    const languageData = Array.from(langCounts.entries())
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => b.count - a.count);

    const changeCounts = new Map<string, number>();
    for (const o of filteredOrders) {
      for (const ev of o.events) {
        if (ev.eventType.startsWith('change_') || ev.eventType.includes('cancel')) {
          const label = formatEventLabel(ev.eventType);
          changeCounts.set(label, (changeCounts.get(label) || 0) + 1);
        }
      }
    }
    const changeAttributeData = Array.from(changeCounts.entries())
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => b.count - a.count);

    return {
      total,
      confirmed,
      needsCheck,
      totalIssues,
      avgEdits: total > 0 ? Number((totalEdits / total).toFixed(1)) : 0,
      issueCategoryData,
      languageData,
      changeAttributeData,
    };
  }, [filteredOrders]);

  return (
    <div className="space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-5 border-b border-[#E7E2D8]">
        <div>
          <p className="text-xs font-medium text-[#B68D58] mb-1">
            {workspace === 'sample' ? 'Demo Store' : 'My Store'}
          </p>
          <h1 className="font-editorial text-3xl sm:text-4xl font-semibold text-[#1E2421]">
            Insights
          </h1>
        </div>

        <div className="inline-flex items-center gap-1 p-1 bg-[#F2EFE9] border border-[#E7E2D8] rounded-lg self-start sm:self-auto">
          {(
            [
              ['7d', '7 days'],
              ['30d', '30 days'],
              ['all', 'All time'],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setDateRange(key)}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md whitespace-nowrap transition-colors cursor-pointer ${
                dateRange === key
                  ? 'bg-white text-[#1E2421] shadow-xs'
                  : 'text-[#1E2421]/65 hover:text-[#1E2421]'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {filteredOrders.length === 0 ? (
        <div className="bg-white border border-[#E7E2D8] rounded-2xl p-12 text-center space-y-3">
          <BarChart3 className="w-8 h-8 text-[#1E2421]/25 mx-auto" />
          <p className="text-sm font-semibold text-[#1E2421]">
            No orders in this period yet
          </p>
          <p className="text-xs text-[#1E2421]/60 max-w-sm mx-auto">
            Charts update automatically as soon as you check orders in your store.
          </p>
          {workspace === 'live' && (
            <button
              type="button"
              onClick={() => onSwitchWorkspace('sample')}
              className="px-4 py-2 text-xs font-semibold text-white bg-[#1B6B63] hover:bg-[#14534D] rounded-lg cursor-pointer"
            >
              View Demo Store
            </button>
          )}
        </div>
      ) : (
        <>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-white border border-[#E7E2D8] rounded-2xl p-5">
              <p className="text-xs text-[#1E2421]/60">Orders</p>
              <p className="font-mono text-2xl font-semibold text-[#1E2421] tabular-nums mt-2">
                {metrics.total}
              </p>
              <p className="text-xs text-[#1E2421]/50 mt-1">
                {metrics.needsCheck} waiting to check
              </p>
            </div>

            <div className="bg-white border border-[#E7E2D8] rounded-2xl p-5">
              <p className="text-xs text-[#1E2421]/60">Confirmed</p>
              <p className="font-mono text-2xl font-semibold text-[#1B6B63] tabular-nums mt-2">
                {metrics.confirmed}
              </p>
              <p className="text-xs text-[#1E2421]/50 mt-1">Ready to pack</p>
            </div>

            <div className="bg-white border border-[#E7E2D8] rounded-2xl p-5">
              <p className="text-xs text-[#1E2421]/60">Issues Caught</p>
              <p className="font-mono text-2xl font-semibold text-[#B91C1C] tabular-nums mt-2">
                {metrics.totalIssues}
              </p>
              <p className="text-xs text-[#1E2421]/50 mt-1">Flagged before packing</p>
            </div>

            <div className="bg-white border border-[#E7E2D8] rounded-2xl p-5">
              <p className="text-xs text-[#1E2421]/60">Avg Edits / Order</p>
              <p className="font-mono text-2xl font-semibold text-[#1E2421] tabular-nums mt-2">
                {metrics.avgEdits}
              </p>
              <p className="text-xs text-[#1E2421]/50 mt-1">Changes per chat</p>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="bg-white border border-[#E7E2D8] rounded-2xl p-6">
              <h2 className="font-editorial text-xl font-semibold text-[#1E2421] mb-4">
                Top Issues
              </h2>
              {metrics.issueCategoryData.length === 0 ? (
                <p className="text-xs text-[#1E2421]/55 py-10 text-center">
                  No issues flagged yet.
                </p>
              ) : (
                <div className="h-64 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart
                      data={metrics.issueCategoryData}
                      layout="vertical"
                      margin={{ top: 4, right: 20, left: 10, bottom: 4 }}
                    >
                      <CartesianGrid strokeDasharray="3 3" stroke="#E7E2D8" horizontal={false} />
                      <XAxis
                        type="number"
                        allowDecimals={false}
                        tick={{ fontSize: 11, fill: '#1E2421' }}
                      />
                      <YAxis
                        type="category"
                        dataKey="name"
                        width={118}
                        tick={{ fontSize: 11, fill: '#1E2421' }}
                      />
                      <Tooltip
                        contentStyle={{
                          borderRadius: '10px',
                          border: '1px solid #E7E2D8',
                          fontSize: '12px',
                        }}
                      />
                      <Bar dataKey="count" radius={[0, 4, 4, 0]}>
                        {metrics.issueCategoryData.map((_, idx) => (
                          <Cell key={idx} fill={CHART_COLORS[idx % CHART_COLORS.length]} />
                        ))}
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              )}
            </div>

            <div className="bg-white border border-[#E7E2D8] rounded-2xl p-6">
              <h2 className="font-editorial text-xl font-semibold text-[#1E2421] mb-4">
                Customer Languages
              </h2>
              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={metrics.languageData}
                    margin={{ top: 4, right: 20, left: 0, bottom: 4 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke="#E7E2D8" vertical={false} />
                    <XAxis dataKey="name" tick={{ fontSize: 11, fill: '#1E2421' }} />
                    <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#1E2421' }} />
                    <Tooltip
                      contentStyle={{
                        borderRadius: '10px',
                        border: '1px solid #E7E2D8',
                        fontSize: '12px',
                      }}
                    />
                    <Bar dataKey="count" fill="#1B6B63" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="lg:col-span-2 bg-white border border-[#E7E2D8] rounded-2xl p-6">
              <h2 className="font-editorial text-xl font-semibold text-[#1E2421] mb-4">
                Most Common Changes
              </h2>
              {metrics.changeAttributeData.length === 0 ? (
                <p className="text-xs text-[#1E2421]/55 py-8 text-center">
                  No mid-chat order changes recorded yet.
                </p>
              ) : (
                <div className="h-56 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart
                      data={metrics.changeAttributeData}
                      margin={{ top: 4, right: 20, left: 0, bottom: 4 }}
                    >
                      <CartesianGrid strokeDasharray="3 3" stroke="#E7E2D8" vertical={false} />
                      <XAxis dataKey="name" tick={{ fontSize: 11, fill: '#1E2421' }} />
                      <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#1E2421' }} />
                      <Tooltip
                        contentStyle={{
                          borderRadius: '10px',
                          border: '1px solid #E7E2D8',
                          fontSize: '12px',
                        }}
                      />
                      <Bar dataKey="count" fill="#B68D58" radius={[4, 4, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              )}
            </div>
          </div>
        </>
      )}
    </div>
  );
}
