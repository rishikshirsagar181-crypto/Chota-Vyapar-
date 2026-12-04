import React, { useMemo, useState } from 'react';
import { Search, Download, SlidersHorizontal, X } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useERP } from '../context/ERPContext';
import {
  exportToCSV,
  formatDateIN,
  formatExpiryMY,
  formatINR,
  getExpiryStatus,
  getTodayISO,
} from '../utils/gst';

export const InventoryView: React.FC = () => {
  const { isAdmin } = useAuth();
  const { state, adjustBatchStock } = useERP();
  const [tab, setTab] = useState<'batches' | 'movements'>('batches');
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<'all' | 'low' | 'expiring'>('all');

  const [adjustTarget, setAdjustTarget] = useState<{
    itemId: string;
    itemName: string;
    batchId: string;
    batchNo: string;
    currentQty: number;
    unit: string;
  } | null>(null);
  const [adjustDelta, setAdjustDelta] = useState<number>(0);
  const [adjustNotes, setAdjustNotes] = useState<string>('');

  const today = getTodayISO();

  const summary = useMemo(() => {
    let totalUnits = 0;
    let purchaseValuation = 0;
    let saleValuation = 0;
    let lowCount = 0;
    let expiringCount = 0;

    for (const item of state.items) {
      let itemQty = 0;
      for (const b of item.batches) {
        itemQty += b.stockQty;
        totalUnits += b.stockQty;
        purchaseValuation += b.stockQty * b.purchaseRate;
        saleValuation += b.stockQty * b.saleRate;
        if (b.stockQty > 0) {
          const st = getExpiryStatus(b.expiryDate, today);
          if (st.status === 'expired' || st.status === 'expiring_soon') {
            expiringCount++;
          }
        }
      }
      if (itemQty <= item.minStock) lowCount++;
    }
    return { totalUnits, purchaseValuation, saleValuation, lowCount, expiringCount };
  }, [state.items, today]);

  const flatBatches = useMemo(() => {
    const q = search.trim().toLowerCase();
    const rows: {
      itemId: string;
      itemName: string;
      hsn: string;
      unit: string;
      minStock: number;
      totalItemStock: number;
      batchId: string;
      batchNo: string;
      expiryDate: string;
      stockQty: number;
      mrp: number;
      purchaseRate: number;
      saleRate: number;
      expiryStatus: ReturnType<typeof getExpiryStatus>;
    }[] = [];

    for (const item of state.items) {
      const totalItemStock = item.batches.reduce((s, b) => s + b.stockQty, 0);
      for (const b of item.batches) {
        const exp = getExpiryStatus(b.expiryDate, today);
        const matchesSearch =
          !q ||
          item.name.toLowerCase().includes(q) ||
          b.batchNo.toLowerCase().includes(q) ||
          item.hsn.toLowerCase().includes(q);
        if (!matchesSearch) continue;

        if (filter === 'low' && totalItemStock > item.minStock) continue;
        if (filter === 'expiring' && exp.status === 'ok') continue;

        rows.push({
          itemId: item.id,
          itemName: item.name,
          hsn: item.hsn,
          unit: item.unit,
          minStock: item.minStock,
          totalItemStock,
          batchId: b.id,
          batchNo: b.batchNo,
          expiryDate: b.expiryDate,
          stockQty: b.stockQty,
          mrp: b.mrp,
          purchaseRate: b.purchaseRate,
          saleRate: b.saleRate,
          expiryStatus: exp,
        });
      }
    }
    return rows;
  }, [state.items, search, filter, today]);

  const filteredMovements = useMemo(() => {
    const q = search.trim().toLowerCase();
    return state.stockMovements.filter(
      (m) =>
        !q ||
        m.itemName.toLowerCase().includes(q) ||
        m.batchNo.toLowerCase().includes(q) ||
        m.refNo.toLowerCase().includes(q)
    );
  }, [state.stockMovements, search]);

  const handleExportInventory = () => {
    exportToCSV(
      `inventory-register-${today}.csv`,
      [
        'Item Name',
        'HSN',
        'Batch No',
        'Expiry',
        'Stock Qty',
        'Unit',
        'MRP',
        'Purchase Rate',
        'Sale Rate',
        'Stock Value (Cost)',
      ],
      flatBatches.map((r) => [
        r.itemName,
        r.hsn,
        r.batchNo,
        r.expiryDate,
        r.stockQty,
        r.unit,
        r.mrp,
        r.purchaseRate,
        r.saleRate,
        (r.stockQty * r.purchaseRate).toFixed(2),
      ])
    );
  };

  const handleConfirmAdjust = (e: React.FormEvent) => {
    e.preventDefault();
    if (!adjustTarget || adjustDelta === 0) return;
    adjustBatchStock(
      adjustTarget.itemId,
      adjustTarget.batchId,
      adjustDelta,
      adjustNotes.trim() || 'Manual stock adjustment'
    );
    setAdjustTarget(null);
    setAdjustDelta(0);
    setAdjustNotes('');
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900 tracking-tight">
            Inventory &amp; Batch Stock Register
          </h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Real-time batch quantities, stock valuation, expiry monitoring &amp; movement logs
          </p>
        </div>
        <button
          type="button"
          onClick={handleExportInventory}
          className="flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap shrink-0 self-start sm:self-auto"
        >
          <Download className="w-4 h-4 text-slate-500" />
          Export Stock CSV
        </button>
      </div>

      {/* Valuation Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs text-slate-500 font-medium">Stock Value (Cost)</div>
          <div className="mt-1 font-mono text-xl font-bold text-slate-900 tabular-nums">
            {formatINR(summary.purchaseValuation, false)}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs text-slate-500 font-medium">Stock Value (Sale Rate)</div>
          <div className="mt-1 font-mono text-xl font-bold text-[#1E3A8A] tabular-nums">
            {formatINR(summary.saleValuation, false)}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs text-slate-500 font-medium">Low Stock SKUs</div>
          <div className="mt-1 font-mono text-xl font-bold text-red-700 tabular-nums">
            {summary.lowCount} Items
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs text-slate-500 font-medium">Expired / Expiring (&le;60d)</div>
          <div className="mt-1 font-mono text-xl font-bold text-amber-700 tabular-nums">
            {summary.expiringCount} Batches
          </div>
        </div>
      </div>

      {/* Toolbar */}
      <div className="bg-white border border-slate-200 rounded-xl p-3.5 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3 flex-1">
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
            <button
              type="button"
              onClick={() => setTab('batches')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                tab === 'batches'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Batch Stock Register
            </button>
            <button
              type="button"
              onClick={() => setTab('movements')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                tab === 'movements'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Stock Movement Log ({state.stockMovements.length})
            </button>
          </div>

          <div className="relative flex-1 min-w-[220px] max-w-sm">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search item, batch, HSN, or voucher..."
              className="w-full pl-9 pr-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-[#1E3A8A]"
            />
          </div>
        </div>

        {tab === 'batches' && (
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg self-start">
            {[
              { id: 'all', label: 'All Batches' },
              { id: 'low', label: 'Low Stock' },
              { id: 'expiring', label: 'Near Expiry' },
            ].map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setFilter(f.id as 'all' | 'low' | 'expiring')}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  filter === f.id
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Content Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        {tab === 'batches' ? (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
                  <th className="py-2.5 px-4">Item Name</th>
                  <th className="py-2.5 px-4">Batch No</th>
                  <th className="py-2.5 px-4">Expiry</th>
                  <th className="py-2.5 px-4 text-right">Stock Qty</th>
                  <th className="py-2.5 px-4 text-right">Purch Rate</th>
                  <th className="py-2.5 px-4 text-right">Stock Value</th>
                  {isAdmin && <th className="py-2.5 px-4 text-right">Adjust</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {flatBatches.length === 0 ? (
                  <tr>
                    <td
                      colSpan={isAdmin ? 7 : 6}
                      className="py-12 text-center text-slate-500 text-sm"
                    >
                      No stock batches found. Add items in Item Master to track batch stock.
                    </td>
                  </tr>
                ) : (
                  flatBatches.map((r) => {
                    const isLow = r.totalItemStock <= r.minStock;
                    return (
                      <tr key={`${r.itemId}-${r.batchId}`} className="hover:bg-slate-50/80">
                        <td className="py-2.5 px-4 max-w-[260px]">
                          <div className="font-medium text-slate-900 truncate">{r.itemName}</div>
                          <div className="text-xs text-slate-500 font-mono">
                            HSN {r.hsn} · Min {r.minStock} {r.unit}
                          </div>
                        </td>
                        <td className="py-2.5 px-4 font-mono text-xs text-slate-800 whitespace-nowrap">
                          {r.batchNo}
                        </td>
                        <td className="py-2.5 px-4 font-mono text-xs whitespace-nowrap">
                          <span
                            className={
                              r.expiryStatus.status === 'expired'
                                ? 'text-red-700 font-semibold'
                                : r.expiryStatus.status === 'expiring_soon'
                                ? 'text-amber-700 font-semibold'
                                : 'text-slate-600'
                            }
                          >
                            {formatExpiryMY(r.expiryDate)}
                            {r.expiryStatus.status === 'expired'
                              ? ' (Expired)'
                              : r.expiryStatus.status === 'expiring_soon'
                              ? ` (${r.expiryStatus.daysLeft}d left)`
                              : ''}
                          </span>
                        </td>
                        <td className="py-2.5 px-4 text-right font-mono text-xs font-semibold tabular-nums whitespace-nowrap">
                          <span className={isLow ? 'text-red-700' : 'text-slate-900'}>
                            {r.stockQty} {r.unit}
                          </span>
                        </td>
                        <td className="py-2.5 px-4 text-right font-mono text-xs tabular-nums text-slate-600">
                          {formatINR(r.purchaseRate)}
                        </td>
                        <td className="py-2.5 px-4 text-right font-mono text-xs font-medium tabular-nums text-slate-900">
                          {formatINR(r.stockQty * r.purchaseRate)}
                        </td>
                        {isAdmin && (
                          <td className="py-2.5 px-4 text-right whitespace-nowrap">
                            <button
                              type="button"
                              onClick={() => {
                                setAdjustTarget({
                                  itemId: r.itemId,
                                  itemName: r.itemName,
                                  batchId: r.batchId,
                                  batchNo: r.batchNo,
                                  currentQty: r.stockQty,
                                  unit: r.unit,
                                });
                                setAdjustDelta(0);
                                setAdjustNotes('');
                              }}
                              className="inline-flex items-center gap-1 text-xs font-medium text-[#1E3A8A] hover:bg-slate-100 px-2.5 py-1 rounded"
                            >
                              <SlidersHorizontal className="w-3.5 h-3.5" />
                              Adjust
                            </button>
                          </td>
                        )}
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
                  <th className="py-2.5 px-4">Date</th>
                  <th className="py-2.5 px-4">Ref / Voucher</th>
                  <th className="py-2.5 px-4">Item &amp; Batch</th>
                  <th className="py-2.5 px-4">Type</th>
                  <th className="py-2.5 px-4 text-right">Qty Change</th>
                  <th className="py-2.5 px-4">Notes</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {filteredMovements.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-12 text-center text-slate-500 text-sm">
                      No stock movement records yet.
                    </td>
                  </tr>
                ) : (
                  filteredMovements.map((m) => (
                    <tr key={m.id} className="hover:bg-slate-50/80">
                      <td className="py-2.5 px-4 font-mono text-xs text-slate-600 tabular-nums whitespace-nowrap">
                        {formatDateIN(m.date)}
                      </td>
                      <td className="py-2.5 px-4 font-mono text-xs font-medium text-slate-800 whitespace-nowrap">
                        {m.refNo}
                      </td>
                      <td className="py-2.5 px-4 max-w-[260px]">
                        <div className="font-medium text-slate-900 truncate">{m.itemName}</div>
                        <div className="text-xs font-mono text-slate-500">Batch: {m.batchNo}</div>
                      </td>
                      <td className="py-2.5 px-4 text-xs text-slate-600">{m.type}</td>
                      <td
                        className={`py-2.5 px-4 text-right font-mono text-xs font-semibold tabular-nums whitespace-nowrap ${
                          m.qtyDelta >= 0 ? 'text-emerald-700' : 'text-red-700'
                        }`}
                      >
                        {m.qtyDelta >= 0 ? `+${m.qtyDelta}` : m.qtyDelta}
                      </td>
                      <td className="py-2.5 px-4 text-xs text-slate-500">{m.notes || '-'}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Stock Adjustment Modal */}
      {adjustTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="bg-white border border-slate-200 rounded-xl shadow-xl w-full max-w-md">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <h3 className="font-display font-semibold text-slate-900">
                Adjust Batch Stock
              </h3>
              <button
                type="button"
                onClick={() => setAdjustTarget(null)}
                className="p-1 text-slate-400 hover:text-slate-700"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleConfirmAdjust} className="p-5 space-y-4">
              <div className="text-sm">
                <div className="font-semibold text-slate-900">{adjustTarget.itemName}</div>
                <div className="text-xs text-slate-500 font-mono mt-0.5">
                  Batch: {adjustTarget.batchNo} · Current Stock: {adjustTarget.currentQty}{' '}
                  {adjustTarget.unit}
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Quantity Change (+ to Add, - to Deduct)
                </label>
                <input
                  type="number"
                  required
                  autoFocus
                  value={adjustDelta}
                  onChange={(e) => setAdjustDelta(Number(e.target.value))}
                  className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg focus:outline-none focus:border-[#1E3A8A]"
                />
                <div className="text-xs text-slate-500 mt-1">
                  New Stock:{' '}
                  <span className="font-mono font-semibold text-slate-900">
                    {Math.max(0, adjustTarget.currentQty + adjustDelta)} {adjustTarget.unit}
                  </span>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Reason / Remarks
                </label>
                <input
                  type="text"
                  value={adjustNotes}
                  onChange={(e) => setAdjustNotes(e.target.value)}
                  placeholder="e.g. Physical audit / Damage / Expiry return"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-[#1E3A8A]"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setAdjustTarget(null)}
                  className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-200 rounded-lg"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 text-sm font-semibold text-white bg-[#1E3A8A] hover:bg-[#172554] rounded-lg"
                >
                  Apply Adjustment
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
