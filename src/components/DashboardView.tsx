import React, { useMemo, useState } from 'react';
import {
  Plus,
  Printer,
  Pencil,
  Trash2,
  ArrowUpRight,
  AlertTriangle,
  Package,
  IndianRupee,
  Wallet,
  TrendingUp,
  ReceiptText,
  AlertCircle,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useERP } from '../context/ERPContext';
import { Invoice, InvoiceType, NavTab } from '../types/erp';
import { addDaysISO, formatDateIN, formatINR, getExpiryStatus, getTodayISO } from '../utils/gst';
import { ConfirmDialog } from './ConfirmDialog';

interface DashboardViewProps {
  onNavigate: (tab: NavTab) => void;
  onQuickNewBill: (type: InvoiceType) => void;
  onQuickAddItem: () => void;
  onEditInvoice: (invoice: Invoice) => void;
  onPrintInvoice: (invoice: Invoice) => void;
}

export const DashboardView: React.FC<DashboardViewProps> = ({
  onNavigate,
  onQuickNewBill,
  onQuickAddItem,
  onEditInvoice,
  onPrintInvoice,
}) => {
  const { isAdmin, member } = useAuth();
  const { state, stockAlerts, totalReceivables, totalPayables, deleteInvoice } = useERP();
  const [chartDays, setChartDays] = useState<7 | 14>(7);
  const [hoveredBarIdx, setHoveredBarIdx] = useState<number | null>(null);
  const [confirmDeleteInv, setConfirmDeleteInv] = useState<Invoice | null>(null);
  const [deletingInv, setDeletingInv] = useState(false);
  const [actionError, setActionError] = useState('');

  const today = getTodayISO();

  const metrics = useMemo(() => {
    const todaySales = state.invoices.filter((i) => i.type === 'SALE' && i.date === today);
    const todayReturns = state.invoices.filter((i) => i.type === 'RETURN' && i.date === today);
    const todaySaleTotal =
      todaySales.reduce((s, i) => s + i.grandTotal, 0) -
      todayReturns.reduce((s, i) => s + i.grandTotal, 0);
    const todayCashUpi = todaySales.reduce((s, i) => s + i.paidAmount, 0);

    const allSales = state.invoices.filter((i) => i.type === 'SALE');
    const allReturns = state.invoices.filter((i) => i.type === 'RETURN');
    const netSalesTotal =
      allSales.reduce((s, i) => s + i.grandTotal, 0) -
      allReturns.reduce((s, i) => s + i.grandTotal, 0);
    const outputTaxTotal =
      allSales.reduce((s, i) => s + i.cgstTotal + i.sgstTotal + i.igstTotal, 0) -
      allReturns.reduce((s, i) => s + i.cgstTotal + i.sgstTotal + i.igstTotal, 0);

    const costMap = new Map<string, number>();
    for (const it of state.items) {
      for (const b of it.batches) {
        costMap.set(`${it.id}_${b.id}`, b.purchaseRate || 0);
      }
    }

    let estProfit = 0;
    let cashPaidToday = 0;
    let upiBankToday = 0;
    let creditDueToday = 0;

    for (const inv of todaySales) {
      if (inv.paymentMode === 'Cash') cashPaidToday += inv.paidAmount;
      else if (inv.paymentMode === 'UPI' || inv.paymentMode === 'Bank')
        upiBankToday += inv.paidAmount;
      creditDueToday += inv.balanceAmount;

      for (const li of inv.items) {
        const unitCost = costMap.get(`${li.itemId}_${li.batchId}`) || 0;
        if (unitCost > 0) {
          estProfit += li.taxableAmount - unitCost * (li.qty + li.freeQty);
        }
      }
    }
    for (const ret of todayReturns) {
      for (const li of ret.items) {
        const unitCost = costMap.get(`${li.itemId}_${li.batchId}`) || 0;
        if (unitCost > 0) {
          estProfit -= li.taxableAmount - unitCost * (li.qty + li.freeQty);
        }
      }
    }

    const lowStockCount = stockAlerts.filter((a) => a.isLowStock).length;
    const expiryAlertCount = stockAlerts.filter(
      (a) => a.expiredBatches > 0 || a.expiringSoonBatches > 0
    ).length;

    return {
      todaySaleTotal,
      todaySaleCount: todaySales.length,
      todayCashUpi,
      netSalesTotal,
      outputTaxTotal,
      estProfit: Math.round(estProfit * 100) / 100,
      cashPaidToday,
      upiBankToday,
      creditDueToday,
      lowStockCount,
      expiryAlertCount,
    };
  }, [state.invoices, state.items, stockAlerts, today]);

  const chartSeries = useMemo(() => {
    const days: { date: string; label: string; sales: number; purchases: number }[] = [];
    for (let offset = chartDays - 1; offset >= 0; offset--) {
      const d = addDaysISO(today, -offset);
      const dt = new Date(d + 'T00:00:00');
      const label = dt.toLocaleDateString('en-IN', { day: '2-digit', month: 'short' });
      const sales =
        state.invoices
          .filter((i) => i.type === 'SALE' && i.date === d)
          .reduce((s, i) => s + i.grandTotal, 0) -
        state.invoices
          .filter((i) => i.type === 'RETURN' && i.date === d)
          .reduce((s, i) => s + i.grandTotal, 0);
      const purchases = state.invoices
        .filter((i) => i.type === 'PURCHASE' && i.date === d)
        .reduce((s, i) => s + i.grandTotal, 0);
      days.push({ date: d, label, sales: Math.max(0, sales), purchases });
    }
    return days;
  }, [state.invoices, chartDays, today]);

  const maxChartVal = useMemo(() => {
    const m = Math.max(1000, ...chartSeries.map((d) => Math.max(d.sales, d.purchases)));
    return Math.ceil(m / 1000) * 1000;
  }, [chartSeries]);

  const recentInvoices = state.invoices.slice(0, 6);

  const handleConfirmDeleteInvoice = async () => {
    if (!confirmDeleteInv) return;
    setDeletingInv(true);
    setActionError('');
    try {
      await deleteInvoice(confirmDeleteInv.id);
      setConfirmDeleteInv(null);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Unable to delete voucher.');
      setConfirmDeleteInv(null);
    } finally {
      setDeletingInv(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Page Header & Quick Actions */}
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl sm:text-[26px] font-bold text-slate-900 tracking-tight">
            Business Overview
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 mt-1">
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
              className="erp-btn-secondary text-xs sm:text-sm px-4 py-2.5 whitespace-nowrap shrink-0"
            >
              <Plus className="w-4 h-4 text-slate-500" />
              Add Item
            </button>
          )}
          <button
            type="button"
            onClick={() => onQuickNewBill('SALE')}
            className="erp-btn-primary text-xs sm:text-sm px-4 py-2.5 whitespace-nowrap shrink-0"
          >
            <Plus className="w-4 h-4" />
            New Bill (F2 Save)
          </button>
        </div>
      </div>

      {actionError && (
        <div className="flex items-center gap-2 text-xs font-medium text-red-800 bg-red-50 border border-red-200 rounded-xl px-4 py-3">
          <AlertCircle className="w-4 h-4 shrink-0 text-red-600" />
          <span>{actionError}</span>
        </div>
      )}

      {/* Executive KPI Bento Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        {/* Primary Featured Card */}
        <div className="bg-gradient-to-br from-[#0F1B44] via-[#172A6E] to-[#1E3A8A] text-white rounded-2xl p-5 shadow-[0_12px_28px_-10px_rgba(30,58,138,0.45)] flex flex-col justify-between">
          <div className="flex items-center justify-between text-xs font-medium text-blue-100/90">
            <span>Today&apos;s Net Sales</span>
            <span className="w-8 h-8 rounded-xl bg-white/12 flex items-center justify-center">
              <IndianRupee className="w-4 h-4 text-white" />
            </span>
          </div>
          <div className="mt-3 font-mono text-2xl sm:text-[26px] font-bold text-white tabular-nums tracking-tight">
            {formatINR(metrics.todaySaleTotal, false)}
          </div>
          <div className="mt-3 pt-3 border-t border-white/15 text-xs text-blue-100/85 flex items-center gap-2">
            <span className="font-semibold text-white tabular-nums">
              {metrics.todaySaleCount} bills
            </span>
            <span aria-hidden="true">·</span>
            <span className="tabular-nums">
              Collected {formatINR(metrics.todayCashUpi, false)}
            </span>
          </div>
        </div>

        {/* Receivables */}
        <button
          type="button"
          onClick={() => onNavigate('khata')}
          className="text-left erp-card-interactive p-5 flex flex-col justify-between"
        >
          <div className="flex items-center justify-between text-slate-500 text-xs font-medium">
            <span>Receivables (Udhaar)</span>
            <span className="w-8 h-8 rounded-xl bg-amber-50 border border-amber-200/70 flex items-center justify-center">
              <Wallet className="w-4 h-4 text-amber-700" />
            </span>
          </div>
          <div className="mt-3 font-mono text-2xl font-bold text-slate-900 tabular-nums tracking-tight">
            {formatINR(totalReceivables, false)}
          </div>
          <div className="mt-3 pt-3 border-t border-slate-100 text-xs text-slate-500 flex items-center gap-1.5">
            <span className="text-amber-700 font-semibold">Dr Receivable</span>
            <span aria-hidden="true">·</span>
            <span className="tabular-nums">Payables {formatINR(totalPayables, false)}</span>
          </div>
        </button>

        {/* Stock & Expiry */}
        <button
          type="button"
          onClick={() => onNavigate('inventory')}
          className="text-left erp-card-interactive p-5 flex flex-col justify-between"
        >
          <div className="flex items-center justify-between text-slate-500 text-xs font-medium">
            <span>Stock &amp; Expiry Alerts</span>
            <span
              className={`w-8 h-8 rounded-xl border flex items-center justify-center ${
                stockAlerts.length > 0
                  ? 'bg-red-50 border-red-200/70'
                  : 'bg-emerald-50 border-emerald-200/70'
              }`}
            >
              <AlertTriangle
                className={`w-4 h-4 ${
                  stockAlerts.length > 0 ? 'text-red-600' : 'text-emerald-600'
                }`}
              />
            </span>
          </div>
          <div className="mt-3 font-mono text-2xl font-bold text-slate-900 tabular-nums tracking-tight">
            {stockAlerts.length} Items
          </div>
          <div className="mt-3 pt-3 border-t border-slate-100 text-xs text-slate-500 flex items-center gap-1.5">
            <span className="text-red-700 font-semibold tabular-nums">
              {metrics.lowStockCount} low stock
            </span>
            <span aria-hidden="true">·</span>
            <span className="text-amber-700 font-semibold tabular-nums">
              {metrics.expiryAlertCount} near expiry
            </span>
          </div>
        </button>

        {/* All-Time Sales */}
        <button
          type="button"
          onClick={() => (isAdmin ? onNavigate('gst_reports') : onQuickNewBill('SALE'))}
          className="text-left erp-card-interactive p-5 flex flex-col justify-between"
        >
          <div className="flex items-center justify-between text-slate-500 text-xs font-medium">
            <span>All-Time Net Sales</span>
            <span className="w-8 h-8 rounded-xl bg-emerald-50 border border-emerald-200/70 flex items-center justify-center">
              <TrendingUp className="w-4 h-4 text-emerald-700" />
            </span>
          </div>
          <div className="mt-3 font-mono text-2xl font-bold text-slate-900 tabular-nums tracking-tight">
            {formatINR(metrics.netSalesTotal, false)}
          </div>
          <div className="mt-3 pt-3 border-t border-slate-100 text-xs text-slate-500 flex items-center gap-1.5">
            <span className="text-emerald-700 font-semibold tabular-nums">
              Output GST {formatINR(metrics.outputTaxTotal, false)}
            </span>
            <span aria-hidden="true">·</span>
            <span>{isAdmin ? 'GSTR-1 Ready' : 'Counter Open'}</span>
          </div>
        </button>
      </div>

      {/* Today's Collection & Gross Margin Bar */}
      <div className="erp-card grid grid-cols-2 sm:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-slate-200/80 overflow-hidden">
        <div className="px-5 py-3.5">
          <div className="text-[11px] font-medium uppercase tracking-wider text-slate-400">
            Today Cash
          </div>
          <div className="font-mono text-sm sm:text-base font-bold text-slate-900 mt-1 tabular-nums">
            {formatINR(metrics.cashPaidToday)}
          </div>
        </div>
        <div className="px-5 py-3.5">
          <div className="text-[11px] font-medium uppercase tracking-wider text-slate-400">
            Today UPI / Bank
          </div>
          <div className="font-mono text-sm sm:text-base font-bold text-[#1E3A8A] mt-1 tabular-nums">
            {formatINR(metrics.upiBankToday)}
          </div>
        </div>
        <div className="px-5 py-3.5">
          <div className="text-[11px] font-medium uppercase tracking-wider text-slate-400">
            Today Credit (Udhaar)
          </div>
          <div className="font-mono text-sm sm:text-base font-bold text-amber-700 mt-1 tabular-nums">
            {formatINR(metrics.creditDueToday)}
          </div>
        </div>
        <div className="px-5 py-3.5">
          <div className="text-[11px] font-medium uppercase tracking-wider text-slate-400">
            Today Est. Gross Profit
          </div>
          <div
            className={`font-mono text-sm sm:text-base font-bold mt-1 tabular-nums ${
              metrics.estProfit >= 0 ? 'text-emerald-700' : 'text-red-700'
            }`}
          >
            {formatINR(metrics.estProfit)}
          </div>
        </div>
      </div>

      {/* Main Middle Grid: Chart + Attention List */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
        {/* Interactive Sales vs Purchases Bar Chart */}
        <div className="lg:col-span-8 erp-card p-5 sm:p-6 flex flex-col justify-between">
          <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
            <div>
              <h2 className="font-display text-base font-semibold text-slate-900">
                Sales &amp; Purchase Trend
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Daily billed volume in INR (hover or tap bars to inspect)
              </p>
            </div>
            <div className="flex items-center gap-4">
              <div className="hidden sm:flex items-center gap-3.5 text-xs text-slate-600">
                <span className="flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-xs bg-[#1E3A8A] inline-block" />
                  Sales
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-xs bg-slate-300 inline-block" />
                  Purchases
                </span>
              </div>
              <div className="erp-segmented">
                <button
                  type="button"
                  onClick={() => setChartDays(7)}
                  className={`px-3 py-1 text-xs font-medium rounded-lg transition-all whitespace-nowrap shrink-0 ${
                    chartDays === 7
                      ? 'bg-white text-slate-900 shadow-xs font-semibold'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  7 Days
                </button>
                <button
                  type="button"
                  onClick={() => setChartDays(14)}
                  className={`px-3 py-1 text-xs font-medium rounded-lg transition-all whitespace-nowrap shrink-0 ${
                    chartDays === 14
                      ? 'bg-white text-slate-900 shadow-xs font-semibold'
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
              <defs>
                <linearGradient id="vmSaleBar" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#1E3A8A" />
                  <stop offset="100%" stopColor="#3B82F6" />
                </linearGradient>
                <linearGradient id="vmSaleBarActive" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#0F172A" />
                  <stop offset="100%" stopColor="#1E3A8A" />
                </linearGradient>
                <linearGradient id="vmPurBar" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#CBD5E1" />
                  <stop offset="100%" stopColor="#E2E8F0" />
                </linearGradient>
              </defs>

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
                      stroke={ratio === 0 ? '#CBD5E1' : '#E2E8F0'}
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
                    onClick={() => setHoveredBarIdx((prev) => (prev === idx ? null : idx))}
                    className="cursor-pointer"
                  >
                    <rect
                      x={centerX - slotW / 2 + 2}
                      y={18}
                      width={slotW - 4}
                      height={167}
                      rx="6"
                      fill={isHovered ? '#EFF6FF' : 'transparent'}
                    />
                    <rect
                      x={centerX - barW - 1.5}
                      y={185 - (d.sales > 0 ? saleH : 0)}
                      width={barW}
                      height={d.sales > 0 ? saleH : 0}
                      rx="4"
                      fill={isHovered ? 'url(#vmSaleBarActive)' : 'url(#vmSaleBar)'}
                    />
                    <rect
                      x={centerX + 1.5}
                      y={185 - purH}
                      width={barW}
                      height={purH}
                      rx="4"
                      fill="url(#vmPurBar)"
                    />
                    {(chartDays === 7 || idx % 2 === 0 || idx === chartSeries.length - 1) && (
                      <text
                        x={centerX}
                        y="204"
                        textAnchor="middle"
                        className={`text-[10px] ${
                          isHovered ? 'fill-[#1E3A8A] font-semibold' : 'fill-slate-500'
                        }`}
                      >
                        {d.label}
                      </text>
                    )}
                  </g>
                );
              })}
            </svg>

            {hoveredBarIdx !== null && chartSeries[hoveredBarIdx] && (
              <div className="absolute top-2 right-3 bg-slate-900 text-white text-xs rounded-xl px-3.5 py-2.5 pointer-events-none shadow-lg border border-slate-800">
                <div className="font-semibold text-blue-200 text-[11px]">
                  {chartSeries[hoveredBarIdx].label}
                </div>
                <div className="font-mono tabular-nums mt-1">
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
        <div className="lg:col-span-4 erp-card p-5 sm:p-6 flex flex-col">
          <div className="flex items-center justify-between pb-3 border-b border-slate-100">
            <div>
              <h2 className="font-display text-base font-semibold text-slate-900">
                Attention Required
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">Low stock &amp; batch expiry watchlist</p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('inventory')}
              className="text-xs font-semibold text-[#1E3A8A] hover:underline flex items-center gap-0.5 whitespace-nowrap shrink-0"
            >
              Inventory
              <ArrowUpRight className="w-3.5 h-3.5" />
            </button>
          </div>

          {stockAlerts.length === 0 ? (
            <div className="flex-1 flex flex-col items-center justify-center text-center py-10 px-4">
              <div className="w-11 h-11 rounded-2xl bg-emerald-50 border border-emerald-200/80 flex items-center justify-center mb-3">
                <Package className="w-5 h-5 text-emerald-700" />
              </div>
              <div className="text-sm font-semibold text-slate-800">Stock Levels Healthy</div>
              <p className="text-xs text-slate-500 mt-1">
                No low-stock SKUs or near-expiry batches detected right now.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-slate-100 flex-1 overflow-y-auto max-h-64 pr-1 mt-1">
              {stockAlerts.slice(0, 6).map((alert) => {
                const expInfo = alert.nearestExpiry
                  ? getExpiryStatus(alert.nearestExpiry, today)
                  : null;
                return (
                  <div key={alert.item.id} className="py-3 flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-sm font-medium text-slate-900 truncate">
                        {alert.item.name}
                      </div>
                      <div className="text-xs text-slate-500 mt-0.5 flex flex-wrap items-center gap-1.5">
                        {alert.isLowStock && (
                          <span className="text-red-700 font-semibold tabular-nums">
                            Low: {alert.totalStock} {alert.item.unit} (Min {alert.item.minStock})
                          </span>
                        )}
                        {alert.isLowStock &&
                          (alert.expiredBatches > 0 || alert.expiringSoonBatches > 0) && (
                            <span aria-hidden="true">·</span>
                          )}
                        {(alert.expiredBatches > 0 || alert.expiringSoonBatches > 0) && expInfo && (
                          <span className="text-amber-700 font-semibold tabular-nums">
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
                        className="text-xs font-semibold text-[#1E3A8A] hover:bg-blue-50 px-2.5 py-1 rounded-lg transition-colors whitespace-nowrap shrink-0"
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

      {/* Recent Invoices Table & Mobile Cards */}
      <div className="erp-card overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200/80 flex items-center justify-between gap-4">
          <div>
            <h2 className="font-display text-base font-semibold text-slate-900">
              Recent Transactions
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Latest Sales, Credit Notes &amp; Purchase GST bills
            </p>
          </div>
          {isAdmin && (
            <button
              type="button"
              onClick={() => onNavigate('gst_reports')}
              className="text-xs font-semibold text-[#1E3A8A] hover:underline whitespace-nowrap shrink-0"
            >
              View GST Reports
            </button>
          )}
        </div>

        {recentInvoices.length === 0 ? (
          <div className="py-12 px-4 text-center">
            <div className="inline-flex flex-col items-center max-w-xs">
              <div className="w-11 h-11 rounded-2xl bg-slate-100 flex items-center justify-center mb-3 text-slate-400">
                <ReceiptText className="w-5 h-5" />
              </div>
              <div className="text-sm font-semibold text-slate-800">No invoices yet</div>
              <p className="text-xs text-slate-500 mt-1 mb-3">
                Create your first GST sales invoice or purchase voucher to track live cashflow.
              </p>
              <button
                type="button"
                onClick={() => onQuickNewBill('SALE')}
                className="erp-btn-primary text-xs px-4 py-2"
              >
                <Plus className="w-3.5 h-3.5" />
                Create First Bill
              </button>
            </div>
          </div>
        ) : (
          <>
            {/* Mobile Card Rows */}
            <div className="md:hidden divide-y divide-slate-100">
              {recentInvoices.map((inv) => (
                <div key={inv.id} className="p-4 space-y-2.5">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="font-mono text-xs font-bold text-[#1E3A8A]">
                        {inv.invoiceNo}{' '}
                        <span className="font-sans font-normal text-slate-500">
                          · {inv.type === 'SALE' ? 'Sale' : inv.type === 'RETURN' ? 'Credit Note' : 'Purchase'}
                        </span>
                      </div>
                      <div className="font-semibold text-slate-900 text-sm truncate mt-0.5">
                        {inv.partyName}
                      </div>
                      <div className="text-[11px] text-slate-500 mt-0.5 font-mono">
                        {formatDateIN(inv.date)} · {inv.paymentMode}
                        {inv.balanceAmount > 0 ? ` · Due ${formatINR(inv.balanceAmount, false)}` : ''}
                      </div>
                    </div>
                    <div className="font-mono font-bold text-slate-900 text-sm tabular-nums shrink-0">
                      {formatINR(inv.grandTotal)}
                    </div>
                  </div>
                  <div className="flex items-center justify-end gap-1.5 pt-1">
                    <button
                      type="button"
                      onClick={() => onPrintInvoice(inv)}
                      className="erp-action-btn text-[#1E3A8A] bg-blue-50/70 hover:bg-blue-100"
                    >
                      <Printer className="w-3.5 h-3.5" />
                      Print
                    </button>
                    {isAdmin && (
                      <>
                        <button
                          type="button"
                          onClick={() => onEditInvoice(inv)}
                          className="erp-action-btn text-slate-700 bg-slate-100 hover:bg-slate-200/70"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                          Edit
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteInv(inv)}
                          className="erp-action-btn text-red-700 bg-red-50 hover:bg-red-100"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          Delete
                        </button>
                      </>
                    )}
                  </div>
                </div>
              ))}
            </div>

            {/* Desktop Table */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr>
                    <th className="erp-table-th">Voucher No</th>
                    <th className="erp-table-th">Date</th>
                    <th className="erp-table-th">Party</th>
                    <th className="erp-table-th">Tax Type</th>
                    <th className="erp-table-th">Settlement</th>
                    <th className="erp-table-th text-right">Amount</th>
                    <th className="erp-table-th text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-sm">
                  {recentInvoices.map((inv) => (
                    <tr key={inv.id} className="hover:bg-slate-50/90 transition-colors">
                      <td className="py-3 px-4 font-mono text-xs font-semibold text-slate-900 whitespace-nowrap">
                        {inv.invoiceNo}
                        <span className="ml-2 font-sans font-normal text-slate-500">
                          ·{' '}
                          {inv.type === 'SALE'
                            ? 'Sale'
                            : inv.type === 'RETURN'
                              ? 'Credit Note'
                              : 'Purchase'}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-600 font-mono tabular-nums whitespace-nowrap">
                        {formatDateIN(inv.date)}
                      </td>
                      <td className="py-3 px-4 font-medium text-slate-800 max-w-[240px] truncate">
                        {inv.partyName}
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-600 whitespace-nowrap">
                        {inv.taxMode === 'CGST_SGST' ? 'CGST + SGST' : 'IGST'}
                      </td>
                      <td className="py-3 px-4 text-xs whitespace-nowrap">
                        <span
                          className={
                            inv.balanceAmount > 0
                              ? 'text-amber-700 font-semibold'
                              : 'text-emerald-700 font-semibold'
                          }
                        >
                          {inv.paymentMode}
                          {inv.balanceAmount > 0
                            ? ` · Due ${formatINR(inv.balanceAmount, false)}`
                            : ''}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-right font-mono font-semibold text-slate-900 tabular-nums whitespace-nowrap">
                        {formatINR(inv.grandTotal)}
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => onPrintInvoice(inv)}
                            className="erp-action-btn text-[#1E3A8A] hover:bg-blue-50"
                            title="Print or view invoice"
                          >
                            <Printer className="w-3.5 h-3.5" />
                            Print
                          </button>
                          {isAdmin && (
                            <>
                              <button
                                type="button"
                                onClick={() => onEditInvoice(inv)}
                                className="p-1.5 text-slate-500 hover:text-[#1E3A8A] hover:bg-blue-50 rounded-lg transition-colors"
                                title="Edit voucher"
                              >
                                <Pencil className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteInv(inv)}
                                className="p-1.5 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors"
                                title="Delete voucher & reverse stock"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>

      <ConfirmDialog
        open={Boolean(confirmDeleteInv)}
        title={`Delete ${confirmDeleteInv?.invoiceNo || 'Voucher'}?`}
        message={
          confirmDeleteInv
            ? `This will permanently delete ${confirmDeleteInv.invoiceNo} (${confirmDeleteInv.partyName} · ${formatINR(confirmDeleteInv.grandTotal)}), reverse its batch stock quantities, and update the party Khata ledger.`
            : ''
        }
        confirmLabel="Delete Voucher"
        busy={deletingInv}
        onConfirm={handleConfirmDeleteInvoice}
        onCancel={() => setConfirmDeleteInv(null)}
      />
    </div>
  );
};
