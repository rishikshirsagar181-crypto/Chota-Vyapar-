import React, { useMemo, useRef, useState } from 'react';
import { Plus, Search, Pencil, Trash2, X, Layers } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useERP } from '../context/ERPContext';
import { makeSafeId } from '../lib/firebase';
import { GSTRate, Item, ItemBatch } from '../types/erp';
import {
  addDaysISO,
  formatExpiryMY,
  formatINR,
  getExpiryStatus,
  getTodayISO,
} from '../utils/gst';
import { focusNextOnEnter } from '../utils/keyboard';

interface ItemsMasterViewProps {
  openAddSignal?: number;
}

const GST_RATES: GSTRate[] = [0, 5, 12, 18, 28];
const UNITS = ['STRIP', 'PCS', 'BOX', 'BTL', 'PKT', 'BAG', 'CAN', 'KG', 'LTR'];

function createEmptyBatch(today: string): ItemBatch {
  return {
    id: makeSafeId('b'),
    batchNo: '',
    expiryDate: addDaysISO(today, 365),
    stockQty: 0,
    mrp: 0,
    saleRate: 0,
    purchaseRate: 0,
  };
}

export const ItemsMasterView: React.FC<ItemsMasterViewProps> = ({ openAddSignal }) => {
  const { isAdmin } = useAuth();
  const { state, saveItem, deleteItem } = useERP();
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<'all' | 'low' | 'expiring'>('all');
  const [editingItem, setEditingItem] = useState<Item | null>(null);
  const [isModalOpen, setIsModalOpen] = useState(false);

  const formRef = useRef<HTMLFormElement>(null);
  const today = getTodayISO();

  const [name, setName] = useState('');
  const [barcode, setBarcode] = useState('');
  const [hsn, setHsn] = useState('');
  const [category, setCategory] = useState('');
  const [unit, setUnit] = useState('PCS');
  const [gstRate, setGstRate] = useState<GSTRate>(12);
  const [minStock, setMinStock] = useState(10);
  const [defaultScheme, setDefaultScheme] = useState('');
  const [batches, setBatches] = useState<ItemBatch[]>([createEmptyBatch(today)]);

  const openNewModal = () => {
    if (!isAdmin) return;
    setEditingItem(null);
    setName('');
    setBarcode(String(8901000000000 + Math.floor(Math.random() * 900000000)));
    setHsn('');
    setCategory('General');
    setUnit('PCS');
    setGstRate(12);
    setMinStock(10);
    setDefaultScheme('');
    setBatches([
      {
        ...createEmptyBatch(today),
        batchNo: `B${new Date().getFullYear().toString().slice(-2)}A01`,
      },
    ]);
    setIsModalOpen(true);
  };

  React.useEffect(() => {
    if (openAddSignal && openAddSignal > 0 && isAdmin) {
      openNewModal();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [openAddSignal]);

  const openEditModal = (item: Item) => {
    if (!isAdmin) return;
    setEditingItem(item);
    setName(item.name);
    setBarcode(item.barcode);
    setHsn(item.hsn);
    setCategory(item.category);
    setUnit(item.unit);
    setGstRate(item.gstRate);
    setMinStock(item.minStock);
    setDefaultScheme(item.defaultScheme || '');
    setBatches(
      item.batches.length > 0 ? item.batches.map((b) => ({ ...b })) : [createEmptyBatch(today)]
    );
    setIsModalOpen(true);
  };

  const handleBatchChange = <K extends keyof ItemBatch>(
    idx: number,
    key: K,
    value: ItemBatch[K]
  ) => {
    setBatches((prev) => prev.map((b, i) => (i === idx ? { ...b, [key]: value } : b)));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !isAdmin) return;

    const cleanBatches = batches
      .filter((b) => b.batchNo.trim() !== '')
      .map((b) => ({
        ...b,
        batchNo: b.batchNo.trim().toUpperCase(),
        stockQty: Math.max(0, Number(b.stockQty) || 0),
        mrp: Math.max(0, Number(b.mrp) || 0),
        saleRate: Math.max(0, Number(b.saleRate) || 0),
        purchaseRate: Math.max(0, Number(b.purchaseRate) || 0),
      }));

    if (cleanBatches.length === 0) {
      cleanBatches.push({
        ...createEmptyBatch(today),
        batchNo: 'MAIN-01',
      });
    }

    const item: Omit<Item, 'shopId'> = {
      id: editingItem ? editingItem.id : makeSafeId('item'),
      name: name.trim(),
      barcode: barcode.trim(),
      hsn: hsn.trim(),
      category: category.trim() || 'General',
      unit,
      gstRate,
      minStock: Math.max(0, Number(minStock) || 0),
      defaultScheme: defaultScheme.trim() || undefined,
      batches: cleanBatches,
      updatedAt: today,
    };

    await saveItem(item);
    setIsModalOpen(false);
  };

  const filteredItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    return state.items.filter((item) => {
      const matchesSearch =
        !q ||
        item.name.toLowerCase().includes(q) ||
        item.barcode.toLowerCase().includes(q) ||
        item.hsn.toLowerCase().includes(q) ||
        item.batches.some((b) => b.batchNo.toLowerCase().includes(q));

      if (!matchesSearch) return false;

      const totalStock = item.batches.reduce((s, b) => s + b.stockQty, 0);
      if (filter === 'low') return totalStock <= item.minStock;
      if (filter === 'expiring') {
        return item.batches.some((b) => {
          if (b.stockQty <= 0) return false;
          const st = getExpiryStatus(b.expiryDate, today);
          return st.status === 'expired' || st.status === 'expiring_soon';
        });
      }
      return true;
    });
  }, [state.items, search, filter, today]);

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900 tracking-tight">
            Item Master
          </h1>
          <p className="text-sm text-slate-500 mt-0.5">
            {state.items.length} SKU catalog · Batch, HSN, MRP, GST slabs &amp; Expiry tracking
          </p>
        </div>

        {isAdmin && (
          <button
            type="button"
            onClick={openNewModal}
            className="flex items-center gap-1.5 px-4 py-2 text-sm font-semibold text-white bg-[#1E3A8A] hover:bg-[#172554] rounded-lg transition-colors whitespace-nowrap shrink-0 self-start sm:self-auto"
          >
            <Plus className="w-4 h-4" />
            Add Item
          </button>
        )}
      </div>

      {/* Filter & Search Bar */}
      <div className="bg-white border border-slate-200 rounded-xl p-3.5 flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by item name, barcode, HSN, or batch no..."
            className="w-full pl-9 pr-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-[#1E3A8A]"
          />
        </div>

        <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg self-start">
          {[
            { id: 'all', label: 'All Items' },
            { id: 'low', label: 'Low Stock' },
            { id: 'expiring', label: 'Expiring / Expired' },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setFilter(tab.id as 'all' | 'low' | 'expiring')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                filter === tab.id
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* Items Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        {filteredItems.length === 0 ? (
          <div className="p-10 text-center text-slate-500 text-sm">
            {isAdmin
              ? 'No items yet. Click "Add Item" to add your shop products.'
              : 'No items found. Contact your Shop Admin to add catalog items.'}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
                  <th className="py-2.5 px-4">Item Name &amp; Category</th>
                  <th className="py-2.5 px-4">Barcode / HSN</th>
                  <th className="py-2.5 px-4 text-right">GST</th>
                  <th className="py-2.5 px-4 text-right">MRP</th>
                  <th className="py-2.5 px-4 text-right">Sale Rate</th>
                  <th className="py-2.5 px-4 text-right">Purch Rate</th>
                  <th className="py-2.5 px-4 text-right">Stock</th>
                  <th className="py-2.5 px-4">Primary Batch / Exp</th>
                  {isAdmin && <th className="py-2.5 px-4 text-right">Actions</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {filteredItems.map((item) => {
                  const totalStock = item.batches.reduce((s, b) => s + b.stockQty, 0);
                  const primaryBatch = item.batches[0];
                  const isLow = totalStock <= item.minStock;
                  const expInfo = primaryBatch
                    ? getExpiryStatus(primaryBatch.expiryDate, today)
                    : null;

                  return (
                    <tr key={item.id} className="hover:bg-slate-50/80 transition-colors">
                      <td className="py-2.5 px-4 max-w-[260px]">
                        <div className="font-medium text-slate-900 truncate">{item.name}</div>
                        <div className="text-xs text-slate-500">
                          {item.category}
                          {item.defaultScheme ? ` · Scheme ${item.defaultScheme}` : ''}
                        </div>
                      </td>
                      <td className="py-2.5 px-4 font-mono text-xs text-slate-700 whitespace-nowrap">
                        <div>{item.barcode || '-'}</div>
                        <div className="text-slate-500">HSN: {item.hsn || '-'}</div>
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono text-xs font-medium text-slate-700 tabular-nums">
                        {item.gstRate}%
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono text-xs text-slate-700 tabular-nums whitespace-nowrap">
                        {primaryBatch ? formatINR(primaryBatch.mrp) : '-'}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono text-xs font-semibold text-slate-900 tabular-nums whitespace-nowrap">
                        {primaryBatch ? formatINR(primaryBatch.saleRate) : '-'}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono text-xs text-slate-600 tabular-nums whitespace-nowrap">
                        {primaryBatch ? formatINR(primaryBatch.purchaseRate) : '-'}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono text-xs tabular-nums whitespace-nowrap">
                        <span
                          className={
                            isLow ? 'font-bold text-red-700' : 'font-semibold text-slate-900'
                          }
                        >
                          {totalStock} {item.unit}
                        </span>
                        {item.batches.length > 1 && (
                          <div className="text-[11px] text-slate-500 font-sans">
                            {item.batches.length} batches
                          </div>
                        )}
                      </td>
                      <td className="py-2.5 px-4 font-mono text-xs whitespace-nowrap">
                        {primaryBatch ? (
                          <div>
                            <span className="text-slate-800">{primaryBatch.batchNo}</span>
                            <div
                              className={
                                expInfo?.status === 'expired'
                                  ? 'text-red-700 font-semibold'
                                  : expInfo?.status === 'expiring_soon'
                                  ? 'text-amber-700 font-semibold'
                                  : 'text-slate-500'
                              }
                            >
                              Exp: {formatExpiryMY(primaryBatch.expiryDate)}
                            </div>
                          </div>
                        ) : (
                          '-'
                        )}
                      </td>
                      {isAdmin && (
                        <td className="py-2.5 px-4 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => openEditModal(item)}
                              className="p-1.5 text-slate-500 hover:text-[#1E3A8A] hover:bg-slate-100 rounded transition-colors"
                              title="Edit item"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => deleteItem(item.id)}
                              className="p-1.5 text-slate-500 hover:text-red-600 hover:bg-red-50 rounded transition-colors"
                              title="Delete item"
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
        )}
      </div>

      {/* Add / Edit Item Modal */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-3 sm:p-6 overflow-y-auto">
          <div className="bg-white border border-slate-200 rounded-xl shadow-xl w-full max-w-3xl max-h-[92vh] flex flex-col">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <div>
                <h2 className="font-display text-lg font-semibold text-slate-900">
                  {editingItem ? 'Edit Item Master' : 'Add New Item'}
                </h2>
                <p className="text-xs text-slate-500">
                  Press Enter to move smoothly to the next field
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsModalOpen(false)}
                className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form
              ref={formRef}
              onSubmit={handleSubmit}
              onKeyDown={(e) => focusNextOnEnter(e, formRef.current)}
              className="flex-1 overflow-y-auto p-5 space-y-5"
            >
              <div className="grid grid-cols-1 sm:grid-cols-12 gap-4">
                <div className="sm:col-span-6">
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Item Name *
                  </label>
                  <input
                    type="text"
                    required
                    autoFocus
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="e.g. Dolo 650mg Tablet (15s)"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-[#1E3A8A]"
                  />
                </div>

                <div className="sm:col-span-3">
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Barcode
                  </label>
                  <input
                    type="text"
                    value={barcode}
                    onChange={(e) => setBarcode(e.target.value)}
                    placeholder="8901..."
                    className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:border-[#1E3A8A]"
                  />
                </div>

                <div className="sm:col-span-3">
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    HSN Code *
                  </label>
                  <input
                    type="text"
                    required
                    value={hsn}
                    onChange={(e) => setHsn(e.target.value)}
                    placeholder="30049099"
                    className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:border-[#1E3A8A]"
                  />
                </div>

                <div className="sm:col-span-3">
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Category
                  </label>
                  <input
                    type="text"
                    value={category}
                    onChange={(e) => setCategory(e.target.value)}
                    placeholder="Pharma / FMCG"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-[#1E3A8A]"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Unit
                  </label>
                  <select
                    value={unit}
                    onChange={(e) => setUnit(e.target.value)}
                    className="w-full px-2.5 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:border-[#1E3A8A]"
                  >
                    {UNITS.map((u) => (
                      <option key={u} value={u}>
                        {u}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    GST % *
                  </label>
                  <select
                    value={gstRate}
                    onChange={(e) => setGstRate(Number(e.target.value) as GSTRate)}
                    className="w-full px-2.5 py-2 text-sm font-mono border border-slate-300 rounded-lg bg-white focus:outline-none focus:border-[#1E3A8A]"
                  >
                    {GST_RATES.map((r) => (
                      <option key={r} value={r}>
                        {r}%
                      </option>
                    ))}
                  </select>
                </div>

                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Min Stock Alert
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={minStock}
                    onChange={(e) => setMinStock(Number(e.target.value))}
                    className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg focus:outline-none focus:border-[#1E3A8A]"
                  />
                </div>

                <div className="sm:col-span-3">
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Default Scheme (Opt.)
                  </label>
                  <input
                    type="text"
                    value={defaultScheme}
                    onChange={(e) => setDefaultScheme(e.target.value)}
                    placeholder="e.g. 10+1"
                    className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:border-[#1E3A8A]"
                  />
                </div>
              </div>

              {/* Batches & Pricing Table */}
              <div className="border-t border-slate-200 pt-4">
                <div className="flex items-center justify-between mb-2.5">
                  <div className="flex items-center gap-2">
                    <Layers className="w-4 h-4 text-[#1E3A8A]" />
                    <span className="text-sm font-semibold text-slate-900">
                      Batch, Expiry, Stock &amp; Rates
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setBatches((prev) => [...prev, createEmptyBatch(today)])}
                    className="text-xs font-medium text-[#1E3A8A] hover:bg-slate-100 px-2.5 py-1 rounded-md transition-colors"
                  >
                    + Add Another Batch
                  </button>
                </div>

                <div className="overflow-x-auto border border-slate-200 rounded-lg">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                        <th className="py-2 px-2.5">Batch No *</th>
                        <th className="py-2 px-2.5">Expiry Date *</th>
                        <th className="py-2 px-2.5">Stock Qty</th>
                        <th className="py-2 px-2.5">MRP (₹)</th>
                        <th className="py-2 px-2.5">Sale Rate (₹)</th>
                        <th className="py-2 px-2.5">Purch Rate (₹)</th>
                        <th className="py-2 px-2 w-8"></th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {batches.map((b, idx) => (
                        <tr key={b.id}>
                          <td className="p-1.5">
                            <input
                              type="text"
                              required
                              value={b.batchNo}
                              onChange={(e) => handleBatchChange(idx, 'batchNo', e.target.value)}
                              placeholder="DL26A01"
                              className="w-28 px-2 py-1.5 font-mono border border-slate-200 rounded focus:outline-none focus:border-[#1E3A8A]"
                            />
                          </td>
                          <td className="p-1.5">
                            <input
                              type="date"
                              required
                              value={b.expiryDate}
                              onChange={(e) =>
                                handleBatchChange(idx, 'expiryDate', e.target.value)
                              }
                              className="px-2 py-1.5 font-mono border border-slate-200 rounded focus:outline-none focus:border-[#1E3A8A]"
                            />
                          </td>
                          <td className="p-1.5">
                            <input
                              type="number"
                              min={0}
                              value={b.stockQty}
                              onChange={(e) =>
                                handleBatchChange(idx, 'stockQty', Number(e.target.value))
                              }
                              className="w-20 px-2 py-1.5 font-mono tabular-nums border border-slate-200 rounded focus:outline-none focus:border-[#1E3A8A]"
                            />
                          </td>
                          <td className="p-1.5">
                            <input
                              type="number"
                              min={0}
                              step="0.01"
                              value={b.mrp}
                              onChange={(e) =>
                                handleBatchChange(idx, 'mrp', Number(e.target.value))
                              }
                              className="w-22 px-2 py-1.5 font-mono tabular-nums border border-slate-200 rounded focus:outline-none focus:border-[#1E3A8A]"
                            />
                          </td>
                          <td className="p-1.5">
                            <input
                              type="number"
                              min={0}
                              step="0.01"
                              value={b.saleRate}
                              onChange={(e) =>
                                handleBatchChange(idx, 'saleRate', Number(e.target.value))
                              }
                              className="w-22 px-2 py-1.5 font-mono tabular-nums border border-slate-200 rounded focus:outline-none focus:border-[#1E3A8A]"
                            />
                          </td>
                          <td className="p-1.5">
                            <input
                              type="number"
                              min={0}
                              step="0.01"
                              value={b.purchaseRate}
                              onChange={(e) =>
                                handleBatchChange(idx, 'purchaseRate', Number(e.target.value))
                              }
                              className="w-22 px-2 py-1.5 font-mono tabular-nums border border-slate-200 rounded focus:outline-none focus:border-[#1E3A8A]"
                            />
                          </td>
                          <td className="p-1.5 text-center">
                            {batches.length > 1 && (
                              <button
                                type="button"
                                onClick={() =>
                                  setBatches((prev) => prev.filter((_, i) => i !== idx))
                                }
                                className="p-1 text-slate-400 hover:text-red-600"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 text-sm font-semibold text-white bg-[#1E3A8A] hover:bg-[#172554] rounded-lg"
                >
                  {editingItem ? 'Update Item' : 'Save Item'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
