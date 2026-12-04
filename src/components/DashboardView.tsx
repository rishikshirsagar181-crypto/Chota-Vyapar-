import React, { useMemo, useState } from 'react';
import {
  Plus,
  Printer,
  ArrowUpRight,
  AlertTriangle,
  Package,
  IndianRupee,
  Wallet,
  TrendingUp,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useERP } from '../context/ERPContext';
import { Invoice, NavTab } from '../types/erp';
import { addDaysISO, formatDateIN, formatINR, getExpiryStatus, getTodayISO } from '../utils/gst';

interface DashboardViewProps {
  onNavigate: (tab: NavTab) => void;
  onQuickNewBill: (type: 'SALE' | 'PURCHASE') => void;
  onQuickAddItem: () => void;
  onPrintInvoice: (invoice: Invoice) => void;
}

export const DashboardView: React.FC<DashboardViewProps> = ({
  onNavigate,
  onQuickNewBill,
  onQuickAddItem,
  onPrintInvoice,
}) => {
  const { isAdmin, member } = useAuth();
  const { state, stockAlerts, totalReceivables, totalPayables } = useERP();
  const [chartDays, setChartDays] = useState<7 | 14>(7);
  const [hoveredBarIdx, setHoveredBarIdx] = useState<number | null>(null);

  const today = getTodayISO();

  const metrics = useMemo(() => {
    const todaySales = state.invoices.filter((i) => i.type === 'SALE' && i.date === today);
    const todaySaleTotal = todaySales.reduce((s, i) => s + i.grandTotal, 0);
    const todayCashUpi = todaySales.reduce((s, i) => s + i.paidAmount, 0);

    const allSales = state.invoices.filter((i) => i.type === 'SALE');
    const monthSalesTotal = allSales.reduce((s, i) => s + i.grandTotal, 0);
    const outputTaxTotal = allSales.reduce(
      (s, i) => s + i.cgstTotal + i.sgstTotal + i.igstTotal,
      0
    );

    const lowStockCount = stockAlerts.filter((a) => a.isLowStock).length;
    const expiryAlertCount = stockAlerts.filter(
      (a) => a.expiredBatches > 0 || a.expiringSoonBatches > 0
    ).length;

    return {
      todaySaleTotal,
      todaySaleCount: todaySales.length,
      todayCashUpi,
      monthSalesTotal,
      outputTaxTotal,
      lowStockCount,
      expiryAlertCount,
    };
  }, [state.invoices, stockAlerts, today]);

  const chartSeries = useMemo(() => {
    const days: { date: string; label: string; sales: number; purchases: number }[] = [];
    for (let offset = chartDays - 1; offset >= 0; offset--) {
      const d = addDaysISO(today, -offset);
      const dt = new Date(d + 'T00:00:00');
      const label = dt.toLocaleDateString('en-IN', { day: '2-digit', month: 'short' });
      const sales = state.invoices
        .filter((i) => i.type === 'SALE' && i.date === d)
        .reduce((s, i) => s + i.grandTotal, 0);
      const purchases = state.invoices
        .filter((i) => i.type === 'PURCHASE' && i.date === d)
        .reduce((s, i) => s + i.grandTotal, 0);
      days.push({ date: d, label, sales, purchases });
    }
    return days;
  }, [state.invoices, chartDays, today]);

  const maxChartVal = useMemo(() => {
    const m = Math.max(
      1000,
      ...chartSeries.map((d) => Math.max(d.sales, d.purchases))
    );
    return Math.ceil(m / 1000) * 1000;
  }, [chartSeries]);

  const recentInvoices = state.invoices.slice(0, 6);

  return (
    <div className="space-y-6">
      {/* Page Header & Quick Actions */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900 tracking-tight">
            Business Overview
          </h1>
          <p className="text-sm text-slate-500 mt-0.5">
            {state.business.companyName}
            {state.business.gstin ? ` · GSTIN ${state.business.gstin}` : ' · Unregistered'} ·{' '}
            {member?.role === 'admin' ? 'Admin' : 'Cashier'} · {formatDateIN(today)}
          </p>
        </div>

        <div className="flex items-center gap-2.5 flex-wrap">
          {isAdmin && (
            <button
              type="button"
              onClick={onQuickAddItem}
              className="flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 hover:border-slate-300 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              <Plus className="w-4 h-4 text-slate-500" />
              Add Item
            </button>
          )}
          <button
            type="button"
            onClick={() => onQuickNewBill('SALE')}
            className="flex items-center gap-1.5 px-4 py-2 text-sm font-semibold text-white bg-[#1E3A8A] hover:bg-[#172554] rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            <Plus className="w-4 h-4" />
            New Bill (F2 Save)
          </button>
        </div>
      </div>

      {/* 4-Column KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="flex items-center justify-between text-slate-500 text-xs font-medium">
            <span>Today&apos;s Sales</span>
            <IndianRupee className="w-4 h-4 text-[#1E3A8A]" />
          </div>
          <div className="mt-2 font-mono text-2xl font-bold text-slate-900 tabular-nums">
            {formatINR(metrics.todaySaleTotal, false)}
          </div>
          <div className="mt-2 text-xs text-slate-500 flex items-center gap-1.5">
            <span className="font-medium text-slate-700 tabular-nums">
              {metrics.todaySaleCount} bills
            </span>
            <span aria-hidden="true">·</span>
            <span className="tabular-nums">
              Collected {formatINR(metrics.todayCashUpi, false)}
            </span>
          </div>
        </div>

        <button
          type="button"
          onClick={() => onNavigate('khata')}
          className="text-left bg-white border border-slate-200 hover:border-slate-300 rounded-xl p-5 transition-colors"
        >
          <div className="flex items-center justify-between text-slate-500 text-xs font-medium">
            <span>Receivables (Udhaar)</span>
            <Wallet className="w-4 h-4 text-amber-600" />
          </div>
          <div className="mt-2 font-mono text-2xl font-bold text-slate-900 tabular-nums">
            {formatINR(totalReceivables, false)}
          </div>
          <div className="mt-2 text-xs text-slate-500 flex items-center gap-1.5">
            <span className="text-amber-700 font-medium">Dr Receivable</span>
            <span aria-hidden="true">·</span>
            <span className="tabular-nums">Payables {formatINR(totalPayables, false)}</span>
          </div>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('inventory')}
          className="text-left bg-white border border-slate-200 hover:border-slate-300 rounded-xl p-5 transition-colors"
        >
          <div className="flex items-center justify-between text-slate-500 text-xs font-medium">
            <span>Stock &amp; Expiry Alerts</span>
            <AlertTriangle
              className={`w-4 h-4 ${
                stockAlerts.length > 0 ? 'text-red-600' : 'text-emerald-600'
              }`}
            />
          </div>
          <div className="mt-2 font-mono text-2xl font-bold text-slate-900 tabular-nums">
            {stockAlerts.length} Items
          </div>
          <div className="mt-2 text-xs text-slate-500 flex items-center gap-1.5">
            <span className="text-red-700 font-medium tabular-nums">
              {metrics.lowStockCount} low stock
            </span>
            <span aria-hidden="true">·</span>
            <span className="text-amber-700 font-medium tabular-nums">
              {metrics.expiryAlertCount} near expiry
            </span>
          </div>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('gst_reports')}
          className="text-left bg-white border border-slate-200 hover:border-slate-300 rounded-xl p-5 transition-colors"
        >
          <div className="flex items-center justify-between text-slate-500 text-xs font-medium">
            <span>Total Sales &amp; GST Output</span>
            <TrendingUp className="w-4 h-4 text-emerald-600" />
          </div>
          <div className="mt-2 font-mono text-2xl font-bold text-slate-900 tabular-nums">
            {formatINR(metrics.monthSalesTotal, false)}
          </div>
          <div className="mt-2 text-xs text-slate-500 flex items-center gap-1.5">
            <span className="text-emerald-700 font-medium tabular-nums">
              Output GST {formatINR(metrics.outputTaxTotal, false)}
            </span>
            <span aria-hidden="true">·</span>
            <span>View GSTR-1</span>
          </div>
        </button>
      </div>

      {/* Main Middle Grid: Sales Chart + Alerts Panel */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
        {/* Interactive Sales vs Purchases Bar Chart */}
        <div className="lg:col-span-8 bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between">
          <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
            <div>
              <h2 className="font-display text-base font-semibold text-slate-900">
                Sales &amp; Purchase Trend
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Daily billed invoice volume in INR (including GST)
              </p>
            </div>
            <div className="flex items-center gap-4">
              <div className="hidden sm:flex items-center gap-3 text-xs text-slate-600">
                <span className="flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-sm bg-[#1E3A8A] inline-block" />
                  Sales
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-sm bg-slate-300 inline-block" />
                  Purchases
                </span>
              </div>
              <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
                <button
                  type="button"
                  onClick={() => setChartDays(7)}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                    chartDays === 7
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  7 Days
                </button>
                <button
                  type="button"
                  onClick={() => setChartDays(14)}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                    chartDays === 14
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  14 Days
                </button>
              </div>
            </div>
          </div>

          <div className="relative w-full h-64 pt-2">
            <svg viewBox="0 0 680 220" className="w-full h-full overflow-visible">
              {/* Horizontal Gridlines */}
              {[0, 0.25, 0.5, 0.75, 1].map((ratio) => {
                const y = 185 - ratio * 160;
                const val = Math.round(maxChartVal * ratio);
                return (
                  <g key={ratio}>
                    <line
                      x1="56"
                      y1={y}
                      x2="665"
                      y2={y}
                      stroke="#E2E8F0"
                      strokeDasharray={ratio === 0 ? undefined : '3 3'}
                      strokeWidth="1"
                    />
                    <text
                      x="48"
                      y={y + 4}
                      textAnchor="end"
                      className="fill-slate-400 text-[10px] font-mono tabular-nums"
                    >
                      {val >= 1000 ? `${(val / 1000).toFixed(0)}k` : val}
                    </text>
                  </g>
                );
              })}

              {/* Bars */}
              {chartSeries.map((d, idx) => {
                const plotWidth = 600;
                const slotW = plotWidth / chartSeries.length;
                const barW = Math.min(20, Math.max(8, slotW * 0.32));
                const centerX = 62 + idx * slotW + slotW / 2;
                const saleH = Math.max(2, (d.sales / maxChartVal) * 160);
                const purH = Math.max(d.purchases > 0 ? 2 : 0, (d.purchases / maxChartVal) * 160);
                const isHovered = hoveredBarIdx === idx;

                return (
                  <g
                    key={d.date}
                    onMouseEnter={() => setHoveredBarIdx(idx)}
                    onMouseLeave={() => setHoveredBarIdx(null)}
                    className="cursor-pointer"
                  >
                    {isHovered && (
                      <rect
                        x={centerX - slotW / 2 + 2}
                        y={20}
                        width={slotW - 4}
                        height={165}
                        rx="4"
                        fill="#F1F5F9"
                      />
                    )}
                    <rect
                      x={centerX - barW - 1}
                      y={185 - (d.sales > 0 ? saleH : 0)}
                      width={barW}
                      height={d.sales > 0 ? saleH : 0}
                      rx="3"
                      fill={isHovered ? '#172554' : '#1E3A8A'}
                    />
                    <rect
                      x={centerX + 1}
                      y={185 - purH}
                      width={barW}
                      height={purH}
                      rx="3"
                      fill="#CBD5E1"
                    />
                    {(chartDays === 7 || idx % 2 === 0 || idx === chartSeries.length - 1) && (
                      <text
                        x={centerX}
                        y="204"
                        textAnchor="middle"
                        className="fill-slate-500 text-[10px]"
                      >
                        {d.label}
                      </text>
                    )}
                  </g>
                );
              })}
            </svg>

            {hoveredBarIdx !== null && chartSeries[hoveredBarIdx] && (
              <div className="absolute top-2 right-3 bg-slate-900 text-white text-xs rounded-lg px-3 py-2 pointer-events-none shadow-md">
                <div className="font-medium text-slate-300">
                  {chartSeries[hoveredBarIdx].label}
                </div>
                <div className="font-mono tabular-nums mt-0.5">
                  Sales: {formatINR(chartSeries[hoveredBarIdx].sales, false)}
                </div>
                <div className="font-mono tabular-nums text-slate-300">
                  Purchase: {formatINR(chartSeries[hoveredBarIdx].purchases, false)}
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Low Stock & Expiry Alerts List */}
        <div className="lg:col-span-4 bg-white border border-slate-200 rounded-xl p-5 flex flex-col">
          <div className="flex items-center justify-between mb-3">
            <h2 className="font-display text-base font-semibold text-slate-900">
              Attention Required
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('inventory')}
              className="text-xs font-medium text-[#1E3A8A] hover:underline flex items-center gap-0.5 whitespace-nowrap shrink-0"
            >
              Inventory
              <ArrowUpRight className="w-3.5 h-3.5" />
            </button>
          </div>

          {stockAlerts.length === 0 ? (
            <div className="flex-1 flex flex-col items-center justify-center text-center py-8 text-slate-500 text-sm">
              <Package className="w-8 h-8 text-emerald-600 mb-2" />
              All stock levels and batch expiries are healthy.
            </div>
          ) : (
            <div className="divide-y divide-slate-100 flex-1 overflow-y-auto max-h-64 pr-1">
              {stockAlerts.slice(0, 6).map((alert) => {
                const expInfo = alert.nearestExpiry
                  ? getExpiryStatus(alert.nearestExpiry, today)
                  : null;
                return (
                  <div key={alert.item.id} className="py-2.5 flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-sm font-medium text-slate-900 truncate">
                        {alert.item.name}
                      </div>
                      <div className="text-xs text-slate-500 mt-0.5 flex flex-wrap items-center gap-1.5">
                        {alert.isLowStock && (
                          <span className="text-red-700 font-medium tabular-nums">
                            Low: {alert.totalStock} {alert.item.unit} (Min {alert.item.minStock})
                          </span>
                        )}
                        {alert.isLowStock && (alert.expiredBatches > 0 || alert.expiringSoonBatches > 0) && (
                          <span aria-hidden="true">·</span>
                        )}
                        {(alert.expiredBatches > 0 || alert.expiringSoonBatches > 0) && expInfo && (
                          <span className="text-amber-700 font-medium tabular-nums">
                            {expInfo.daysLeft < 0
                              ? 'Batch Expired'
                              : `Exp in ${expInfo.daysLeft}d`}
                          </span>
                        )}
                      </div>
                    </div>
                    {isAdmin && (
                      <button
                        type="button"
                        onClick={() => onQuickNewBill('PURCHASE')}
                        className="text-xs font-medium text-[#1E3A8A] hover:bg-slate-100 px-2 py-1 rounded whitespace-nowrap shrink-0"
                      >
                        Restock
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Recent Invoices Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
          <div>
            <h2 className="font-display text-base font-semibold text-slate-900">
              Recent Transactions
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Latest Sales &amp; Purchase GST bills
            </p>
          </div>
          {isAdmin && (
            <button
              type="button"
              onClick={() => onNavigate('gst_reports')}
              className="text-xs font-medium text-[#1E3A8A] hover:underline whitespace-nowrap shrink-0"
            >
              View GST Reports
            </button>
          )}
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
                <th className="py-2.5 px-4">Voucher No</th>
                <th className="py-2.5 px-4">Date</th>
                <th className="py-2.5 px-4">Party</th>
                <th className="py-2.5 px-4">Tax Type</th>
                <th className="py-2.5 px-4">Mode</th>
                <th className="py-2.5 px-4 text-right">Amount</th>
                <th className="py-2.5 px-4 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {recentInvoices.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-10 text-center text-slate-400 text-sm">
                    No bills yet. Click &quot;New Bill&quot; to create your first invoice.
                  </td>
                </tr>
              ) : (
                recentInvoices.map((inv) => (
                  <tr key={inv.id} className="hover:bg-slate-50/80 transition-colors">
                    <td className="py-2.5 px-4 font-mono text-xs font-semibold text-slate-900 whitespace-nowrap">
                      {inv.invoiceNo}
                      <span className="ml-2 font-sans font-normal text-slate-500">
                        · {inv.type === 'SALE' ? 'Sale' : 'Purchase'}
                      </span>
                    </td>
                    <td className="py-2.5 px-4 text-xs text-slate-600 font-mono tabular-nums whitespace-nowrap">
                      {formatDateIN(inv.date)}
                    </td>
                    <td className="py-2.5 px-4 font-medium text-slate-800 max-w-[240px] truncate">
                      {inv.partyName}
                    </td>
                    <td className="py-2.5 px-4 text-xs text-slate-600 whitespace-nowrap">
                      {inv.taxMode === 'CGST_SGST' ? 'CGST + SGST' : 'IGST'}
                    </td>
                    <td className="py-2.5 px-4 text-xs whitespace-nowrap">
                      <span
                        className={
                          inv.balanceAmount > 0
                            ? 'text-amber-700 font-medium'
                            : 'text-emerald-700 font-medium'
                        }
                      >
                        {inv.paymentMode}
                        {inv.balanceAmount > 0
                          ? ` (Due ${formatINR(inv.balanceAmount, false)})`
                          : ''}
                      </span>
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono font-semibold text-slate-900 tabular-nums whitespace-nowrap">
                      {formatINR(inv.grandTotal)}
                    </td>
                    <td className="py-2.5 px-4 text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => onPrintInvoice(inv)}
                        className="inline-flex items-center gap-1 text-xs font-medium text-[#1E3A8A] hover:bg-slate-100 px-2.5 py-1 rounded transition-colors"
                      >
                        <Printer className="w-3.5 h-3.5" />
                        Print
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
