import React, { useMemo, useState } from 'react';
import {
  Search,
  Download,
  SlidersHorizontal,
  X,
  Package,
  AlertCircle,
  Plus,
  Pencil,
  Trash2,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useERP } from '../context/ERPContext';
import { makeSafeId } from '../lib/firebase';
import { StockMovement, StockMovementType } from '../types/erp';
import {
  addDaysISO,
  exportToCSV,
  formatDateIN,
  formatExpiryMY,
  formatINR,
  getExpiryStatus,
  getTodayISO,
} from '../utils/gst';
import { ConfirmDialog } from './ConfirmDialog';

export const InventoryView: React.FC = () => {
  const { isAdmin } = useAuth();
  const {
    state,
    adjustBatchStock,
    saveOrUpdateBatch,
    deleteBatch,
    deleteItem,
    addStockMovement,
    updateStockMovement,
    deleteStockMovement,
  } = useERP();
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
  const [adjustError, setAdjustError] = useState<string>('');
  const [adjustBusy, setAdjustBusy] = useState<boolean>(false);

  // Batch Add / Edit Modal State
  const [batchModalOpen, setBatchModalOpen] = useState(false);
  const [editingBatchId, setEditingBatchId] = useState<string | null>(null);
  const [batchItemId, setBatchItemId] = useState<string>('');
  const [batchNo, setBatchNo] = useState<string>('');
  const [batchExpiry, setBatchExpiry] = useState<string>(() => addDaysISO(getTodayISO(), 365));
  const [batchQty, setBatchQty] = useState<number>(0);
  const [batchMrp, setBatchMrp] = useState<number>(0);
  const [batchSaleRate, setBatchSaleRate] = useState<number>(0);
  const [batchPurchaseRate, setBatchPurchaseRate] = useState<number>(0);
  const [batchNotes, setBatchNotes] = useState<string>('');
  const [batchBusy, setBatchBusy] = useState(false);
  const [batchError, setBatchError] = useState('');

  // Batch Delete Confirmation (Multi-batch vs Last-batch safeguard)
  const [confirmDeleteBatchTarget, setConfirmDeleteBatchTarget] = useState<{
    itemId: string;
    itemName: string;
    batchId: string;
    batchNo: string;
    batchCount: number;
  } | null>(null);
  const [deletingBatch, setDeletingBatch] = useState(false);

  // Stock Movement Add / Edit / Delete Modal State
  const [moveModalOpen, setMoveModalOpen] = useState(false);
  const [editingMovementId, setEditingMovementId] = useState<string | null>(null);
  const [moveItemId, setMoveItemId] = useState<string>('');
  const [moveBatchId, setMoveBatchId] = useState<string>('');
  const [moveDate, setMoveDate] = useState<string>(getTodayISO());
  const [moveType, setMoveType] = useState<StockMovementType>('ADJUSTMENT');
  const [moveQtyDelta, setMoveQtyDelta] = useState<number>(0);
  const [moveRefNo, setMoveRefNo] = useState<string>('MANUAL');
  const [moveNotes, setMoveNotes] = useState<string>('');
  const [moveApplyToBatch, setMoveApplyToBatch] = useState<boolean>(true);
  const [moveBusy, setMoveBusy] = useState(false);
  const [moveError, setMoveError] = useState('');
  const [confirmDeleteMove, setConfirmDeleteMove] = useState<StockMovement | null>(null);
  const [deletingMove, setDeletingMove] = useState(false);

  const [actionError, setActionError] = useState('');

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
      imageUrl?: string;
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
          imageUrl: item.imageUrl,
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

  const handleConfirmAdjust = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adjustTarget || adjustDelta === 0) return;
    setAdjustBusy(true);
    setAdjustError('');
    try {
      await adjustBatchStock(
        adjustTarget.itemId,
        adjustTarget.batchId,
        adjustDelta,
        adjustNotes.trim().slice(0, 200) || 'Manual stock adjustment'
      );
      setAdjustTarget(null);
      setAdjustDelta(0);
      setAdjustNotes('');
    } catch (err) {
      setAdjustError(err instanceof Error ? err.message : 'Unable to adjust stock.');
    } finally {
      setAdjustBusy(false);
    }
  };

  const openAddBatchModal = () => {
    const firstItem = state.items[0];
    setEditingBatchId(null);
    setBatchItemId(firstItem?.id || '');
    setBatchNo(`B${new Date().getFullYear().toString().slice(-2)}A${(firstItem?.batches.length || 0) + 1}`);
    setBatchExpiry(addDaysISO(today, 365));
    setBatchQty(0);
    setBatchMrp(firstItem?.batches[0]?.mrp || 0);
    setBatchSaleRate(firstItem?.batches[0]?.saleRate || 0);
    setBatchPurchaseRate(firstItem?.batches[0]?.purchaseRate || 0);
    setBatchNotes('');
    setBatchError('');
    setBatchModalOpen(true);
  };

  const openEditBatchModal = (r: (typeof flatBatches)[number]) => {
    setEditingBatchId(r.batchId);
    setBatchItemId(r.itemId);
    setBatchNo(r.batchNo);
    setBatchExpiry(r.expiryDate);
    setBatchQty(r.stockQty);
    setBatchMrp(r.mrp);
    setBatchSaleRate(r.saleRate);
    setBatchPurchaseRate(r.purchaseRate);
    setBatchNotes('');
    setBatchError('');
    setBatchModalOpen(true);
  };

  const handleSaveBatch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!batchItemId || !batchNo.trim() || batchBusy) return;
    setBatchBusy(true);
    setBatchError('');
    try {
      await saveOrUpdateBatch(
        batchItemId,
        {
          id: editingBatchId || makeSafeId('b'),
          batchNo: batchNo.trim().toUpperCase(),
          expiryDate: batchExpiry,
          stockQty: batchQty,
          mrp: batchMrp,
          saleRate: batchSaleRate,
          purchaseRate: batchPurchaseRate,
        },
        batchNotes.trim() || undefined
      );
      setBatchModalOpen(false);
    } catch (err) {
      setBatchError(err instanceof Error ? err.message : 'Unable to save batch.');
    } finally {
      setBatchBusy(false);
    }
  };

  const openAddMovementModal = () => {
    const firstItem = state.items[0];
    const firstBatch = firstItem?.batches[0];
    setEditingMovementId(null);
    setMoveItemId(firstItem?.id || '');
    setMoveBatchId(firstBatch?.id || '');
    setMoveDate(today);
    setMoveType('ADJUSTMENT');
    setMoveQtyDelta(0);
    setMoveRefNo('MANUAL');
    setMoveNotes('');
    setMoveApplyToBatch(true);
    setMoveError('');
    setMoveModalOpen(true);
  };

  const openEditMovementModal = (m: StockMovement) => {
    setEditingMovementId(m.id);
    setMoveItemId(m.itemId);
    setMoveBatchId(m.batchId);
    setMoveDate(m.date);
    setMoveType(m.type);
    setMoveQtyDelta(m.qtyDelta);
    setMoveRefNo(m.refNo);
    setMoveNotes(m.notes || '');
    setMoveApplyToBatch(false);
    setMoveError('');
    setMoveModalOpen(true);
  };

  const handleSaveMovement = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!moveItemId || moveBusy) return;
    const item = state.items.find((i) => i.id === moveItemId);
    const batch = item?.batches.find((b) => b.id === moveBatchId) || item?.batches[0];
    if (!item || !batch) {
      setMoveError('Please select a valid catalog item and batch.');
      return;
    }
    setMoveBusy(true);
    setMoveError('');
    try {
      const payload: Omit<StockMovement, 'id' | 'shopId'> = {
        date: moveDate,
        itemId: item.id,
        itemName: item.name,
        batchId: batch.id,
        batchNo: batch.batchNo,
        type: moveType,
        qtyDelta: Number(moveQtyDelta) || 0,
        refNo: moveRefNo.trim() || 'MANUAL',
        notes: moveNotes.trim() || undefined,
      };
      if (editingMovementId) {
        await updateStockMovement(editingMovementId, payload);
      } else {
        await addStockMovement(payload, moveApplyToBatch);
      }
      setMoveModalOpen(false);
    } catch (err) {
      setMoveError(err instanceof Error ? err.message : 'Unable to save stock movement.');
    } finally {
      setMoveBusy(false);
    }
  };

  const moveSelectedItem = state.items.find((i) => i.id === moveItemId);

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl sm:text-[26px] font-bold text-slate-900 tracking-tight">
            Inventory &amp; Batch Stock Register
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 mt-1">
            Real-time batch quantities, stock valuation, expiry monitoring &amp; movement logs
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto">
          <button
            type="button"
            onClick={handleExportInventory}
            className="flex items-center gap-1.5 px-3.5 py-2 text-xs sm:text-sm erp-btn-secondary whitespace-nowrap shrink-0"
          >
            <Download className="w-4 h-4 text-slate-500" />
            Export Stock CSV
          </button>
          {isAdmin && state.items.length > 0 && (
            <button
              type="button"
              onClick={tab === 'batches' ? openAddBatchModal : openAddMovementModal}
              className="flex items-center gap-1.5 px-4 py-2 text-xs sm:text-sm erp-btn-primary whitespace-nowrap shrink-0"
            >
              <Plus className="w-4 h-4" />
              {tab === 'batches' ? 'Add Batch' : 'Add Movement'}
            </button>
          )}
        </div>
      </div>

      {actionError && (
        <div className="flex items-center gap-2 text-xs font-medium text-red-800 bg-red-50 border border-red-200 rounded-xl px-4 py-3">
          <AlertCircle className="w-4 h-4 shrink-0 text-red-600" />
          <span>{actionError}</span>
        </div>
      )}

      {/* Valuation Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="erp-card p-4 sm:p-5">
          <div className="text-xs text-slate-500 font-medium">Stock Value (Cost)</div>
          <div className="mt-1.5 font-mono text-xl font-bold text-slate-900 tabular-nums">
            {formatINR(summary.purchaseValuation, false)}
          </div>
        </div>
        <div className="erp-card p-4 sm:p-5">
          <div className="text-xs text-slate-500 font-medium">Stock Value (Sale Rate)</div>
          <div className="mt-1.5 font-mono text-xl font-bold text-[#1E3A8A] tabular-nums">
            {formatINR(summary.saleValuation, false)}
          </div>
        </div>
        <div className="erp-card p-4 sm:p-5">
          <div className="text-xs text-slate-500 font-medium">Low Stock SKUs</div>
          <div className="mt-1.5 font-mono text-xl font-bold text-red-700 tabular-nums">
            {summary.lowCount} Items
          </div>
        </div>
        <div className="erp-card p-4 sm:p-5">
          <div className="text-xs text-slate-500 font-medium">Expired / Expiring (&le;60d)</div>
          <div className="mt-1.5 font-mono text-xl font-bold text-amber-700 tabular-nums">
            {summary.expiringCount} Batches
          </div>
        </div>
      </div>

      {/* Toolbar */}
      <div className="erp-card p-3.5 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3 flex-1">
          <div className="erp-segmented flex items-center gap-1">
            <button
              type="button"
              onClick={() => setTab('batches')}
              className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-all whitespace-nowrap shrink-0 ${
                tab === 'batches'
                  ? 'bg-white text-slate-900 shadow-xs font-semibold'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Batch Stock Register
            </button>
            <button
              type="button"
              onClick={() => setTab('movements')}
              className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-all whitespace-nowrap shrink-0 ${
                tab === 'movements'
                  ? 'bg-white text-slate-900 shadow-xs font-semibold'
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
              className="w-full pl-9 pr-3 py-2 text-sm erp-input"
            />
          </div>
        </div>

        {tab === 'batches' && (
          <div className="erp-segmented flex items-center gap-1 self-start">
            {[
              { id: 'all', label: 'All Batches' },
              { id: 'low', label: 'Low Stock' },
              { id: 'expiring', label: 'Near Expiry' },
            ].map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setFilter(f.id as 'all' | 'low' | 'expiring')}
                className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-all whitespace-nowrap shrink-0 ${
                  filter === f.id
                    ? 'bg-white text-slate-900 shadow-xs font-semibold'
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
      <div className="erp-card overflow-hidden">
        {tab === 'batches' ? (
          flatBatches.length === 0 ? (
            <div className="py-12 px-6 text-center text-slate-500 text-sm">
              No stock batches found. Add items in Item Master to track batch stock.
            </div>
          ) : (
            <>
              {/* Mobile Batch Cards */}
              <div className="md:hidden divide-y divide-slate-100">
                {flatBatches.map((r) => {
                  const isLow = r.totalItemStock <= r.minStock;
                  const batchCount =
                    state.items.find((i) => i.id === r.itemId)?.batches.length || 1;
                  return (
                    <div key={`${r.itemId}-${r.batchId}`} className="p-4 space-y-2.5">
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex items-center gap-3 min-w-0">
                          {r.imageUrl ? (
                            <img
                              src={r.imageUrl}
                              alt={r.itemName}
                              className="w-10 h-10 rounded-xl object-cover border border-slate-200 shrink-0"
                            />
                          ) : (
                            <div className="w-10 h-10 rounded-xl bg-slate-100 border border-slate-200/80 flex items-center justify-center text-slate-400 shrink-0">
                              <Package className="w-4 h-4" />
                            </div>
                          )}
                          <div className="min-w-0">
                            <div className="font-semibold text-sm text-slate-900 truncate">
                              {r.itemName}
                            </div>
                            <div className="text-xs font-mono text-slate-500">
                              Batch {r.batchNo} · Exp {formatExpiryMY(r.expiryDate)}
                            </div>
                          </div>
                        </div>
                        <div className="text-right font-mono shrink-0">
                          <div
                            className={`text-sm font-bold tabular-nums ${
                              isLow ? 'text-red-700' : 'text-slate-900'
                            }`}
                          >
                            {r.stockQty} {r.unit}
                          </div>
                          <div className="text-[11px] text-slate-500 tabular-nums">
                            Val {formatINR(r.stockQty * r.purchaseRate)}
                          </div>
                        </div>
                      </div>

                      {isAdmin && (
                        <div className="flex flex-wrap items-center justify-end gap-1.5 pt-1">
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
                              setAdjustError('');
                            }}
                            className="erp-action-btn min-h-[38px] text-[#1E3A8A] bg-blue-50/70 hover:bg-blue-100"
                          >
                            <SlidersHorizontal className="w-3.5 h-3.5" />
                            Adjust
                          </button>
                          <button
                            type="button"
                            onClick={() => openEditBatchModal(r)}
                            className="erp-action-btn min-h-[38px] text-slate-700 bg-slate-100 hover:bg-slate-200"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                            Edit
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setConfirmDeleteBatchTarget({
                                itemId: r.itemId,
                                itemName: r.itemName,
                                batchId: r.batchId,
                                batchNo: r.batchNo,
                                batchCount,
                              })
                            }
                            className="erp-action-btn min-h-[38px] text-red-700 bg-red-50 hover:bg-red-100"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            Delete
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>

              {/* Desktop Batch Table */}
              <div className="hidden md:block overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr>
                      <th className="erp-table-th">Item Name</th>
                      <th className="erp-table-th">Batch No</th>
                      <th className="erp-table-th">Expiry</th>
                      <th className="erp-table-th text-right">Stock Qty</th>
                      <th className="erp-table-th text-right">Purch Rate</th>
                      <th className="erp-table-th text-right">Stock Value</th>
                      {isAdmin && <th className="erp-table-th text-right">Actions</th>}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-sm">
                    {flatBatches.map((r) => {
                      const isLow = r.totalItemStock <= r.minStock;
                      const batchCount =
                        state.items.find((i) => i.id === r.itemId)?.batches.length || 1;
                      return (
                        <tr
                          key={`${r.itemId}-${r.batchId}`}
                          className="hover:bg-slate-50/90 transition-colors"
                        >
                          <td className="py-3 px-4 max-w-[280px]">
                            <div className="flex items-center gap-3">
                              {r.imageUrl ? (
                                <img
                                  src={r.imageUrl}
                                  alt={r.itemName}
                                  className="w-9 h-9 rounded-xl object-cover border border-slate-200 shrink-0"
                                />
                              ) : (
                                <div className="w-9 h-9 rounded-xl bg-slate-100 border border-slate-200/80 flex items-center justify-center text-slate-400 shrink-0">
                                  <Package className="w-4 h-4" />
                                </div>
                              )}
                              <div className="min-w-0">
                                <div className="font-medium text-slate-900 truncate">
                                  {r.itemName}
                                </div>
                                <div className="text-xs text-slate-500 font-mono">
                                  HSN {r.hsn} · Min {r.minStock} {r.unit}
                                </div>
                              </div>
                            </div>
                          </td>
                          <td className="py-3 px-4 font-mono text-xs text-slate-800 whitespace-nowrap">
                            {r.batchNo}
                          </td>
                          <td className="py-3 px-4 font-mono text-xs whitespace-nowrap">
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
                          <td className="py-3 px-4 text-right font-mono text-xs font-semibold tabular-nums whitespace-nowrap">
                            <span className={isLow ? 'text-red-700' : 'text-slate-900'}>
                              {r.stockQty} {r.unit}
                            </span>
                          </td>
                          <td className="py-3 px-4 text-right font-mono text-xs tabular-nums text-slate-600">
                            {formatINR(r.purchaseRate)}
                          </td>
                          <td className="py-3 px-4 text-right font-mono text-xs font-medium tabular-nums text-slate-900">
                            {formatINR(r.stockQty * r.purchaseRate)}
                          </td>
                          {isAdmin && (
                            <td className="py-3 px-4 text-right whitespace-nowrap">
                              <div className="inline-flex items-center gap-1">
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
                                    setAdjustError('');
                                  }}
                                  className="inline-flex items-center gap-1 text-xs font-semibold text-[#1E3A8A] hover:bg-blue-50 px-2.5 py-1.5 rounded-lg transition-colors"
                                  title="Adjust stock quantity"
                                >
                                  <SlidersHorizontal className="w-3.5 h-3.5" />
                                  Adjust
                                </button>
                                <button
                                  type="button"
                                  onClick={() => openEditBatchModal(r)}
                                  className="p-1.5 text-slate-500 hover:text-[#1E3A8A] hover:bg-blue-50 rounded-lg transition-colors"
                                  title="Edit batch details & rates"
                                >
                                  <Pencil className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    setConfirmDeleteBatchTarget({
                                      itemId: r.itemId,
                                      itemName: r.itemName,
                                      batchId: r.batchId,
                                      batchNo: r.batchNo,
                                      batchCount,
                                    })
                                  }
                                  className="p-1.5 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors"
                                  title="Delete batch"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            </td>
                          )}
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </>
          )
        ) : filteredMovements.length === 0 ? (
          <div className="py-12 text-center text-slate-500 text-sm">
            No stock movement records yet.
          </div>
        ) : (
          <>
            {/* Mobile Movement Cards */}
            <div className="md:hidden divide-y divide-slate-100">
              {filteredMovements.map((m) => (
                <div key={m.id} className="p-4 space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 text-xs font-mono">
                        <span className="font-bold text-slate-900">{m.refNo}</span>
                        <span className="text-slate-500">· {formatDateIN(m.date)}</span>
                      </div>
                      <div className="font-semibold text-sm text-slate-900 truncate mt-0.5">
                        {m.itemName}
                      </div>
                      <div className="text-xs text-slate-500 font-mono">
                        Batch {m.batchNo} · {m.type}
                      </div>
                      {m.notes && <div className="text-xs text-slate-500 mt-0.5">{m.notes}</div>}
                    </div>
                    <div
                      className={`font-mono text-sm font-bold tabular-nums shrink-0 ${
                        m.qtyDelta >= 0 ? 'text-emerald-700' : 'text-red-700'
                      }`}
                    >
                      {m.qtyDelta >= 0 ? `+${m.qtyDelta}` : m.qtyDelta}
                    </div>
                  </div>
                  {isAdmin && (
                    <div className="flex items-center justify-end gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => openEditMovementModal(m)}
                        className="erp-action-btn min-h-[38px] text-slate-700 bg-slate-100 hover:bg-slate-200"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                        Edit
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteMove(m)}
                        className="erp-action-btn min-h-[38px] text-red-700 bg-red-50 hover:bg-red-100"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        Delete
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>

            {/* Desktop Movement Table */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr>
                    <th className="erp-table-th">Date</th>
                    <th className="erp-table-th">Ref / Voucher</th>
                    <th className="erp-table-th">Item &amp; Batch</th>
                    <th className="erp-table-th">Type</th>
                    <th className="erp-table-th text-right">Qty Change</th>
                    <th className="erp-table-th">Notes</th>
                    {isAdmin && <th className="erp-table-th text-right">Actions</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-sm">
                  {filteredMovements.map((m) => (
                    <tr key={m.id} className="hover:bg-slate-50/90 transition-colors">
                      <td className="py-3 px-4 font-mono text-xs text-slate-600 tabular-nums whitespace-nowrap">
                        {formatDateIN(m.date)}
                      </td>
                      <td className="py-3 px-4 font-mono text-xs font-medium text-slate-800 whitespace-nowrap">
                        {m.refNo}
                      </td>
                      <td className="py-3 px-4 max-w-[260px]">
                        <div className="font-medium text-slate-900 truncate">{m.itemName}</div>
                        <div className="text-xs font-mono text-slate-500">Batch: {m.batchNo}</div>
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-600">{m.type}</td>
                      <td
                        className={`py-3 px-4 text-right font-mono text-xs font-semibold tabular-nums whitespace-nowrap ${
                          m.qtyDelta >= 0 ? 'text-emerald-700' : 'text-red-700'
                        }`}
                      >
                        {m.qtyDelta >= 0 ? `+${m.qtyDelta}` : m.qtyDelta}
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-500">{m.notes || '-'}</td>
                      {isAdmin && (
                        <td className="py-3 px-4 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => openEditMovementModal(m)}
                              className="p-1.5 text-slate-500 hover:text-[#1E3A8A] hover:bg-blue-50 rounded-lg transition-colors"
                              title="Edit movement log"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteMove(m)}
                              className="p-1.5 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors"
                              title="Delete movement log"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>

      {/* Stock Adjustment Modal */}
      {adjustTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/55 backdrop-blur-xs p-4">
          <div className="bg-white border border-slate-200 rounded-2xl shadow-2xl w-full max-w-md overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200/80 bg-slate-50/70 flex items-center justify-between">
              <h3 className="font-display font-semibold text-slate-900">
                Adjust Batch Stock
              </h3>
              <button
                type="button"
                onClick={() => setAdjustTarget(null)}
                className="p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-200/60 rounded-lg"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleConfirmAdjust} className="p-5 space-y-4">
              {adjustError && (
                <div className="flex items-center gap-2 text-xs text-red-800 bg-red-50 border border-red-200 rounded-xl px-3.5 py-2.5">
                  <AlertCircle className="w-4 h-4 shrink-0 text-red-600" />
                  <span>{adjustError}</span>
                </div>
              )}

              <div className="bg-slate-50 border border-slate-200/80 rounded-xl p-3 text-sm">
                <div className="font-semibold text-slate-900">{adjustTarget.itemName}</div>
                <div className="text-xs text-slate-500 font-mono mt-0.5">
                  Batch: {adjustTarget.batchNo} · Current Stock: {adjustTarget.currentQty}{' '}
                  {adjustTarget.unit}
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  Quantity Change (+ to Add, - to Deduct)
                </label>
                <input
                  type="number"
                  required
                  autoFocus
                  step="any"
                  value={adjustDelta}
                  onChange={(e) => setAdjustDelta(Number(e.target.value))}
                  className="w-full px-3.5 py-2.5 text-sm font-mono tabular-nums erp-input"
                />
                <div className="text-xs text-slate-500 mt-1.5">
                  New Stock:{' '}
                  <span className="font-mono font-semibold text-slate-900">
                    {Math.max(0, Math.round((adjustTarget.currentQty + adjustDelta) * 1000) / 1000)}{' '}
                    {adjustTarget.unit}
                  </span>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  Reason / Remarks
                </label>
                <input
                  type="text"
                  maxLength={200}
                  value={adjustNotes}
                  onChange={(e) => setAdjustNotes(e.target.value)}
                  placeholder="e.g. Physical audit / Damage / Expiry return"
                  className="w-full px-3.5 py-2.5 text-sm erp-input"
                />
              </div>

              <div className="flex justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setAdjustTarget(null)}
                  className="px-4 py-2 text-sm erp-btn-secondary"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={adjustBusy}
                  className="px-4 py-2 text-sm erp-btn-primary disabled:opacity-60"
                >
                  {adjustBusy ? 'Applying...' : 'Apply Adjustment'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
      {/* Add / Edit Batch Modal */}
      {batchModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/55 backdrop-blur-xs p-4 overflow-y-auto">
          <div className="bg-white border border-slate-200 rounded-2xl shadow-2xl w-full max-w-lg overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200/80 bg-slate-50/70 flex items-center justify-between">
              <h3 className="font-display font-semibold text-slate-900">
                {editingBatchId ? 'Edit Batch & Rates' : 'Add New Batch'}
              </h3>
              <button
                type="button"
                onClick={() => setBatchModalOpen(false)}
                className="p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-200/60 rounded-lg"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSaveBatch} className="p-5 space-y-4">
              {batchError && (
                <div className="flex items-center gap-2 text-xs text-red-800 bg-red-50 border border-red-200 rounded-xl px-3.5 py-2.5">
                  <AlertCircle className="w-4 h-4 shrink-0 text-red-600" />
                  <span>{batchError}</span>
                </div>
              )}

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  Catalog Item *
                </label>
                <select
                  required
                  disabled={Boolean(editingBatchId)}
                  value={batchItemId}
                  onChange={(e) => setBatchItemId(e.target.value)}
                  className="erp-input disabled:bg-slate-100"
                >
                  {state.items.map((it) => (
                    <option key={it.id} value={it.id}>
                      {it.name} ({it.unit})
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1.5">
                    Batch No *
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={64}
                    value={batchNo}
                    onChange={(e) => setBatchNo(e.target.value)}
                    className="erp-input font-mono uppercase"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1.5">
                    Expiry Date *
                  </label>
                  <input
                    type="date"
                    required
                    value={batchExpiry}
                    onChange={(e) => setBatchExpiry(e.target.value)}
                    className="erp-input font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1.5">
                    Stock Qty
                  </label>
                  <input
                    type="number"
                    min={0}
                    step="any"
                    value={batchQty}
                    onChange={(e) => setBatchQty(Number(e.target.value))}
                    className="erp-input font-mono tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1.5">
                    MRP (₹)
                  </label>
                  <input
                    type="number"
                    min={0}
                    step="0.01"
                    value={batchMrp}
                    onChange={(e) => setBatchMrp(Number(e.target.value))}
                    className="erp-input font-mono tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1.5">
                    Sale Rate (₹)
                  </label>
                  <input
                    type="number"
                    min={0}
                    step="0.01"
                    value={batchSaleRate}
                    onChange={(e) => setBatchSaleRate(Number(e.target.value))}
                    className="erp-input font-mono tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1.5">
                    Purchase Rate (₹)
                  </label>
                  <input
                    type="number"
                    min={0}
                    step="0.01"
                    value={batchPurchaseRate}
                    onChange={(e) => setBatchPurchaseRate(Number(e.target.value))}
                    className="erp-input font-mono tabular-nums"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  Notes (Optional)
                </label>
                <input
                  type="text"
                  maxLength={200}
                  value={batchNotes}
                  onChange={(e) => setBatchNotes(e.target.value)}
                  placeholder="e.g. New supplier lot / Rate revision"
                  className="erp-input"
                />
              </div>

              <div className="flex justify-end gap-2.5 pt-2 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => setBatchModalOpen(false)}
                  className="erp-btn-secondary"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={batchBusy}
                  className="erp-btn-primary disabled:opacity-60"
                >
                  {batchBusy ? 'Saving...' : editingBatchId ? 'Update Batch' : 'Save Batch'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Last Batch Safeguard / Multi-Batch Delete Dialog */}
      {confirmDeleteBatchTarget && confirmDeleteBatchTarget.batchCount <= 1 ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/55 backdrop-blur-xs p-4">
          <div className="bg-white border border-slate-200 rounded-2xl shadow-2xl w-full max-w-md p-5 space-y-4">
            <h3 className="font-display text-base font-bold text-slate-900">
              Last Batch on &ldquo;{confirmDeleteBatchTarget.itemName}&rdquo;
            </h3>
            <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
              Every catalog item keeps at least one active batch. You can clear{' '}
              <span className="font-mono font-semibold">{confirmDeleteBatchTarget.batchNo}</span>{' '}
              stock to 0 or delete the entire catalog item.
            </p>
            <div className="flex flex-wrap justify-end gap-2 pt-2">
              <button
                type="button"
                disabled={deletingBatch}
                onClick={() => setConfirmDeleteBatchTarget(null)}
                className="erp-btn-secondary"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deletingBatch}
                onClick={async () => {
                  setDeletingBatch(true);
                  setActionError('');
                  try {
                    const item = state.items.find((i) => i.id === confirmDeleteBatchTarget.itemId);
                    const batch = item?.batches.find(
                      (b) => b.id === confirmDeleteBatchTarget.batchId
                    );
                    if (item && batch) {
                      await saveOrUpdateBatch(
                        item.id,
                        { ...batch, stockQty: 0 },
                        'Cleared stock to zero'
                      );
                    }
                    setConfirmDeleteBatchTarget(null);
                  } catch (err) {
                    setActionError(err instanceof Error ? err.message : 'Unable to clear stock.');
                    setConfirmDeleteBatchTarget(null);
                  } finally {
                    setDeletingBatch(false);
                  }
                }}
                className="px-4 py-2 text-xs sm:text-sm font-semibold text-amber-800 bg-amber-50 border border-amber-200 hover:bg-amber-100 rounded-xl transition-colors"
              >
                Reset Stock to 0
              </button>
              <button
                type="button"
                disabled={deletingBatch}
                onClick={async () => {
                  setDeletingBatch(true);
                  setActionError('');
                  try {
                    await deleteItem(confirmDeleteBatchTarget.itemId);
                    setConfirmDeleteBatchTarget(null);
                  } catch (err) {
                    setActionError(err instanceof Error ? err.message : 'Unable to delete item.');
                    setConfirmDeleteBatchTarget(null);
                  } finally {
                    setDeletingBatch(false);
                  }
                }}
                className="erp-btn-danger"
              >
                Delete Entire Item
              </button>
            </div>
          </div>
        </div>
      ) : (
        <ConfirmDialog
          open={Boolean(confirmDeleteBatchTarget)}
          title={`Delete Batch ${confirmDeleteBatchTarget?.batchNo || ''}?`}
          message={`Remove batch ${confirmDeleteBatchTarget?.batchNo || ''} from "${confirmDeleteBatchTarget?.itemName || ''}"?`}
          confirmLabel="Delete Batch"
          busy={deletingBatch}
          onConfirm={async () => {
            if (!confirmDeleteBatchTarget) return;
            setDeletingBatch(true);
            setActionError('');
            try {
              await deleteBatch(confirmDeleteBatchTarget.itemId, confirmDeleteBatchTarget.batchId);
              setConfirmDeleteBatchTarget(null);
            } catch (err) {
              setActionError(err instanceof Error ? err.message : 'Unable to delete batch.');
              setConfirmDeleteBatchTarget(null);
            } finally {
              setDeletingBatch(false);
            }
          }}
          onCancel={() => setConfirmDeleteBatchTarget(null)}
        />
      )}

      {/* Add / Edit Stock Movement Modal */}
      {moveModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/55 backdrop-blur-xs p-4 overflow-y-auto">
          <div className="bg-white border border-slate-200 rounded-2xl shadow-2xl w-full max-w-md overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200/80 bg-slate-50/70 flex items-center justify-between">
              <h3 className="font-display font-semibold text-slate-900">
                {editingMovementId ? 'Edit Stock Movement' : 'Add Stock Movement'}
              </h3>
              <button
                type="button"
                onClick={() => setMoveModalOpen(false)}
                className="p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-200/60 rounded-lg"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSaveMovement} className="p-5 space-y-4">
              {moveError && (
                <div className="flex items-center gap-2 text-xs text-red-800 bg-red-50 border border-red-200 rounded-xl px-3.5 py-2.5">
                  <AlertCircle className="w-4 h-4 shrink-0 text-red-600" />
                  <span>{moveError}</span>
                </div>
              )}

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  Item *
                </label>
                <select
                  required
                  value={moveItemId}
                  onChange={(e) => {
                    const nextId = e.target.value;
                    setMoveItemId(nextId);
                    const nextItem = state.items.find((i) => i.id === nextId);
                    setMoveBatchId(nextItem?.batches[0]?.id || '');
                  }}
                  className="erp-input"
                >
                  {state.items.map((it) => (
                    <option key={it.id} value={it.id}>
                      {it.name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1.5">
                    Batch *
                  </label>
                  <select
                    required
                    value={moveBatchId}
                    onChange={(e) => setMoveBatchId(e.target.value)}
                    className="erp-input font-mono text-xs"
                  >
                    {(moveSelectedItem?.batches || []).map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.batchNo} ({b.stockQty})
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1.5">
                    Date *
                  </label>
                  <input
                    type="date"
                    required
                    value={moveDate}
                    onChange={(e) => setMoveDate(e.target.value)}
                    className="erp-input font-mono text-xs"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1.5">
                    Movement Type
                  </label>
                  <select
                    value={moveType}
                    onChange={(e) => setMoveType(e.target.value as StockMovementType)}
                    className="erp-input text-xs"
                  >
                    <option value="OPENING">OPENING</option>
                    <option value="ADJUSTMENT">ADJUSTMENT</option>
                    <option value="PURCHASE">PURCHASE</option>
                    <option value="SALE">SALE</option>
                    <option value="RETURN">RETURN</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1.5">
                    Qty Change *
                  </label>
                  <input
                    type="number"
                    required
                    step="any"
                    value={moveQtyDelta}
                    onChange={(e) => setMoveQtyDelta(Number(e.target.value))}
                    className="erp-input font-mono tabular-nums"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  Ref / Voucher No
                </label>
                <input
                  type="text"
                  maxLength={64}
                  value={moveRefNo}
                  onChange={(e) => setMoveRefNo(e.target.value)}
                  className="erp-input font-mono"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  Notes
                </label>
                <input
                  type="text"
                  maxLength={200}
                  value={moveNotes}
                  onChange={(e) => setMoveNotes(e.target.value)}
                  placeholder="Optional remark"
                  className="erp-input"
                />
              </div>

              {!editingMovementId && (
                <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={moveApplyToBatch}
                    onChange={(e) => setMoveApplyToBatch(e.target.checked)}
                    className="rounded border-slate-300 text-[#1E3A8A]"
                  />
                  <span>Also adjust batch stock quantity by Qty Change</span>
                </label>
              )}

              <div className="flex justify-end gap-2.5 pt-2 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => setMoveModalOpen(false)}
                  className="erp-btn-secondary"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={moveBusy}
                  className="erp-btn-primary disabled:opacity-60"
                >
                  {moveBusy
                    ? 'Saving...'
                    : editingMovementId
                      ? 'Update Movement'
                      : 'Add Movement'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(confirmDeleteMove)}
        title={`Delete Movement ${confirmDeleteMove?.refNo || ''}?`}
        message={
          confirmDeleteMove
            ? `Delete movement log entry for "${confirmDeleteMove.itemName}" (${confirmDeleteMove.qtyDelta >= 0 ? `+${confirmDeleteMove.qtyDelta}` : confirmDeleteMove.qtyDelta})? This deletes the log entry only and leaves current batch stock untouched.`
            : ''
        }
        confirmLabel="Delete Log"
        busy={deletingMove}
        onConfirm={async () => {
          if (!confirmDeleteMove) return;
          setDeletingMove(true);
          setActionError('');
          try {
            await deleteStockMovement(confirmDeleteMove.id);
            setConfirmDeleteMove(null);
          } catch (err) {
            setActionError(err instanceof Error ? err.message : 'Unable to delete movement.');
            setConfirmDeleteMove(null);
          } finally {
            setDeletingMove(false);
          }
        }}
        onCancel={() => setConfirmDeleteMove(null)}
      />
    </div>
  );
};
