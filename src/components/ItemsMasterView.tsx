import React, { useMemo, useRef, useState } from 'react';
import {
  Plus,
  Search,
  Pencil,
  Trash2,
  X,
  Layers,
  ImagePlus,
  Package,
  Upload,
  Download,
  AlertCircle,
  ScanBarcode,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useERP } from '../context/ERPContext';
import { makeSafeId } from '../lib/firebase';
import { GSTRate, Item, ItemBatch } from '../types/erp';
import {
  addDaysISO,
  compressImageToDataUrl,
  exportToCSV,
  formatExpiryMY,
  formatINR,
  getExpiryStatus,
  getTodayISO,
  isDecimalUnit,
  parseCSVRows,
} from '../utils/gst';
import { focusNextOnEnter } from '../utils/keyboard';
import { BarcodeScannerModal } from './BarcodeScannerModal';
import { ConfirmDialog } from './ConfirmDialog';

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
  const [importOpen, setImportOpen] = useState(false);
  const [scannerOpen, setScannerOpen] = useState(false);
  const [confirmDeleteItem, setConfirmDeleteItem] = useState<Item | null>(null);
  const [deletingItem, setDeletingItem] = useState(false);
  const [actionError, setActionError] = useState('');
  const [importStatus, setImportStatus] = useState('');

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
  const [imageUrl, setImageUrl] = useState('');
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
    setImageUrl('');
    setActionError('');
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
    setImageUrl(item.imageUrl || '');
    setActionError('');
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

  const handleImagePick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setActionError('');
    try {
      const dataUrl = await compressImageToDataUrl(file, 200, 0.78);
      setImageUrl(dataUrl);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Unable to process image');
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !isAdmin) return;
    setActionError('');

    const cleanBatches = batches
      .filter((b) => b.batchNo.trim() !== '')
      .slice(0, 50)
      .map((b) => ({
        ...b,
        batchNo: b.batchNo.trim().toUpperCase().slice(0, 64),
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
      name: name.trim().slice(0, 200),
      barcode: barcode.trim().slice(0, 64),
      hsn: hsn.trim().slice(0, 20),
      category: (category.trim() || 'General').slice(0, 80),
      unit,
      gstRate,
      minStock: Math.max(0, Number(minStock) || 0),
      defaultScheme: defaultScheme.trim().slice(0, 32) || undefined,
      imageUrl: imageUrl || undefined,
      batches: cleanBatches,
      updatedAt: today,
    };

    try {
      await saveItem(item);
      setIsModalOpen(false);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Failed to save item.');
    }
  };

  const handleDownloadCSVTemplate = () => {
    exportToCSV(
      'chota-vyapar-items-template.csv',
      [
        'ItemName',
        'Barcode',
        'HSN',
        'Category',
        'Unit',
        'GSTRate',
        'MinStock',
        'BatchNo',
        'ExpiryYYYYMMDD',
        'StockQty',
        'MRP',
        'SaleRate',
        'PurchaseRate',
      ],
      [
        [
          'Tata Salt 1kg',
          '8901030895121',
          '25010010',
          'Kirana',
          'PKT',
          5,
          10,
          'B26A01',
          addDaysISO(today, 365),
          50,
          28,
          26,
          22,
        ],
      ]
    );
  };

  const handleImportCSV = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !isAdmin) return;
    setImportStatus('');
    setActionError('');

    try {
      const text = await file.text();
      const rows = parseCSVRows(text);
      if (rows.length < 2) {
        setActionError('CSV file has no data rows.');
        return;
      }

      const dataRows = rows.slice(1);
      let imported = 0;
      for (const r of dataRows) {
        const itemName = (r[0] || '').trim();
        if (!itemName) continue;
        const gstNum = Number(r[5]);
        const validGst: GSTRate = ([0, 5, 12, 18, 28] as GSTRate[]).includes(gstNum as GSTRate)
          ? (gstNum as GSTRate)
          : 12;

        const batch: ItemBatch = {
          id: makeSafeId('b'),
          batchNo: (r[7] || 'MAIN-01').trim().toUpperCase().slice(0, 64),
          expiryDate: /^\d{4}-\d{2}-\d{2}$/.test((r[8] || '').trim())
            ? r[8].trim()
            : addDaysISO(today, 365),
          stockQty: Math.max(0, Number(r[9]) || 0),
          mrp: Math.max(0, Number(r[10]) || 0),
          saleRate: Math.max(0, Number(r[11]) || 0),
          purchaseRate: Math.max(0, Number(r[12]) || 0),
        };

        await saveItem({
          id: makeSafeId('item'),
          name: itemName.slice(0, 200),
          barcode: (r[1] || '').trim().slice(0, 64),
          hsn: (r[2] || '0000').trim().slice(0, 20),
          category: (r[3] || 'General').trim().slice(0, 80),
          unit: (r[4] || 'PCS').trim().toUpperCase().slice(0, 20),
          gstRate: validGst,
          minStock: Math.max(0, Number(r[6]) || 5),
          batches: [batch],
          updatedAt: today,
        });
        imported++;
      }

      setImportStatus(`Imported ${imported} items successfully.`);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Failed to import CSV.');
    }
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

  const decUnit = isDecimalUnit(unit);

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl sm:text-[26px] font-bold text-slate-900 tracking-tight">
            Item Master
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 mt-1">
            {state.items.length} SKU catalog · Product photos, batches, HSN, MRP &amp; GST slabs
          </p>
        </div>

        {isAdmin && (
          <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto">
            <button
              type="button"
              onClick={() => {
                setImportStatus('');
                setActionError('');
                setImportOpen(true);
              }}
              className="flex items-center gap-1.5 px-3.5 py-2 text-xs erp-btn-secondary whitespace-nowrap"
            >
              <Upload className="w-3.5 h-3.5 text-slate-500" />
              Import CSV
            </button>
            <button
              type="button"
              onClick={openNewModal}
              className="flex items-center gap-1.5 px-4 py-2 text-sm erp-btn-primary whitespace-nowrap"
            >
              <Plus className="w-4 h-4" />
              Add Item
            </button>
          </div>
        )}
      </div>

      {actionError && !isModalOpen && !importOpen && (
        <div className="flex items-center gap-2 text-xs font-medium text-red-800 bg-red-50 border border-red-200 rounded-xl px-4 py-3">
          <AlertCircle className="w-4 h-4 shrink-0 text-red-600" />
          <span>{actionError}</span>
        </div>
      )}

      {/* Filter & Search Bar */}
      <div className="erp-card p-3.5 flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by item name, barcode, HSN, or batch no..."
            className="w-full pl-9 pr-3 py-2 text-sm erp-input"
          />
        </div>

        <div className="erp-segmented flex items-center gap-1 self-start">
          {[
            { id: 'all', label: 'All Items' },
            { id: 'low', label: 'Low Stock' },
            { id: 'expiring', label: 'Expiring / Expired' },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setFilter(tab.id as 'all' | 'low' | 'expiring')}
              className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-all whitespace-nowrap shrink-0 ${
                filter === tab.id
                  ? 'bg-white text-slate-900 shadow-xs font-semibold'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* Items Table */}
      <div className="erp-card overflow-hidden">
        {filteredItems.length === 0 ? (
          <div className="py-12 px-6 text-center">
            <div className="w-11 h-11 rounded-2xl bg-slate-100 flex items-center justify-center mx-auto mb-3 text-slate-400">
              <Package className="w-5 h-5" />
            </div>
            <div className="text-sm font-semibold text-slate-800">No catalog items found</div>
            <p className="text-xs text-slate-500 mt-1 max-w-sm mx-auto">
              {isAdmin
                ? 'Click "Add Item" or "Import CSV" to build your shop product catalog.'
                : 'Contact your Shop Admin to add catalog items.'}
            </p>
          </div>
        ) : (
          <>
            {/* Mobile Item Cards */}
            <div className="md:hidden divide-y divide-slate-100">
              {filteredItems.map((item) => {
                const totalStock = item.batches.reduce((s, b) => s + b.stockQty, 0);
                const activeBatch =
                  item.batches.find((b) => b.stockQty > 0 && b.expiryDate >= today) ||
                  item.batches.find((b) => b.stockQty > 0) ||
                  item.batches[0];
                const isLow = totalStock <= item.minStock;
                const expInfo = activeBatch
                  ? getExpiryStatus(activeBatch.expiryDate, today)
                  : null;

                return (
                  <div key={item.id} className="p-4 space-y-3">
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-center gap-3 min-w-0">
                        {item.imageUrl ? (
                          <img
                            src={item.imageUrl}
                            alt={item.name}
                            className="w-11 h-11 rounded-xl object-cover border border-slate-200 shrink-0"
                          />
                        ) : (
                          <div className="w-11 h-11 rounded-xl bg-slate-100 border border-slate-200/80 flex items-center justify-center text-slate-400 shrink-0">
                            <Package className="w-5 h-5" />
                          </div>
                        )}
                        <div className="min-w-0">
                          <div className="font-semibold text-sm text-slate-900 truncate">
                            {item.name}
                          </div>
                          <div className="text-xs text-slate-500 font-mono truncate">
                            HSN {item.hsn || '-'} · GST {item.gstRate}% · {item.category}
                          </div>
                        </div>
                      </div>
                      <div className="text-right shrink-0">
                        <div className="font-mono text-sm font-bold text-slate-900 tabular-nums">
                          {activeBatch ? formatINR(activeBatch.saleRate) : '-'}
                        </div>
                        <div
                          className={`text-xs font-mono font-semibold tabular-nums ${
                            isLow ? 'text-red-700' : 'text-emerald-700'
                          }`}
                        >
                          {totalStock} {item.unit}
                        </div>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 font-mono">
                      <span>
                        MRP {activeBatch ? formatINR(activeBatch.mrp) : '-'} · Purch{' '}
                        {activeBatch ? formatINR(activeBatch.purchaseRate) : '-'}
                      </span>
                      {activeBatch && (
                        <span
                          className={
                            expInfo?.status === 'expired'
                              ? 'text-red-700 font-semibold'
                              : expInfo?.status === 'expiring_soon'
                                ? 'text-amber-700 font-semibold'
                                : ''
                          }
                        >
                          {activeBatch.batchNo} · Exp {formatExpiryMY(activeBatch.expiryDate)}
                        </span>
                      )}
                    </div>

                    {isAdmin && (
                      <div className="flex items-center justify-end gap-2 pt-1">
                        <button
                          type="button"
                          onClick={() => openEditModal(item)}
                          className="erp-action-btn min-h-[38px] text-[#1E3A8A] bg-blue-50/70 hover:bg-blue-100"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                          Edit
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteItem(item)}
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

            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left border-collapse">
              <thead>
                <tr>
                  <th className="erp-table-th">Item Name &amp; Category</th>
                  <th className="erp-table-th">Barcode / HSN</th>
                  <th className="erp-table-th text-right">GST</th>
                  <th className="erp-table-th text-right">MRP</th>
                  <th className="erp-table-th text-right">Sale Rate</th>
                  <th className="erp-table-th text-right">Purch Rate</th>
                  <th className="erp-table-th text-right">Stock</th>
                  <th className="erp-table-th">Active Batch / Exp</th>
                  {isAdmin && <th className="erp-table-th text-right">Actions</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {filteredItems.map((item) => {
                  const totalStock = item.batches.reduce((s, b) => s + b.stockQty, 0);
                  const activeBatch =
                    item.batches.find((b) => b.stockQty > 0 && b.expiryDate >= today) ||
                    item.batches.find((b) => b.stockQty > 0) ||
                    item.batches[0];
                  const isLow = totalStock <= item.minStock;
                  const expInfo = activeBatch
                    ? getExpiryStatus(activeBatch.expiryDate, today)
                    : null;

                  return (
                    <tr key={item.id} className="hover:bg-slate-50/90 transition-colors">
                      <td className="py-3 px-4 max-w-[280px]">
                        <div className="flex items-center gap-3">
                          {item.imageUrl ? (
                            <img
                              src={item.imageUrl}
                              alt={item.name}
                              className="w-9 h-9 rounded-xl object-cover border border-slate-200 shrink-0"
                            />
                          ) : (
                            <div className="w-9 h-9 rounded-xl bg-slate-100 border border-slate-200/80 flex items-center justify-center text-slate-400 shrink-0">
                              <Package className="w-4 h-4" />
                            </div>
                          )}
                          <div className="min-w-0">
                            <div className="font-medium text-slate-900 truncate">{item.name}</div>
                            <div className="text-xs text-slate-500">
                              {item.category}
                              {item.defaultScheme ? ` · Scheme ${item.defaultScheme}` : ''}
                            </div>
                          </div>
                        </div>
                      </td>
                      <td className="py-3 px-4 font-mono text-xs text-slate-700 whitespace-nowrap">
                        <div>{item.barcode || '-'}</div>
                        <div className="text-slate-500">HSN: {item.hsn || '-'}</div>
                      </td>
                      <td className="py-3 px-4 text-right font-mono text-xs font-medium text-slate-700 tabular-nums">
                        {item.gstRate}%
                      </td>
                      <td className="py-3 px-4 text-right font-mono text-xs text-slate-700 tabular-nums whitespace-nowrap">
                        {activeBatch ? formatINR(activeBatch.mrp) : '-'}
                      </td>
                      <td className="py-3 px-4 text-right font-mono text-xs font-semibold text-slate-900 tabular-nums whitespace-nowrap">
                        {activeBatch ? formatINR(activeBatch.saleRate) : '-'}
                      </td>
                      <td className="py-3 px-4 text-right font-mono text-xs text-slate-600 tabular-nums whitespace-nowrap">
                        {activeBatch ? formatINR(activeBatch.purchaseRate) : '-'}
                      </td>
                      <td className="py-3 px-4 text-right font-mono text-xs tabular-nums whitespace-nowrap">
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
                      <td className="py-3 px-4 font-mono text-xs whitespace-nowrap">
                        {activeBatch ? (
                          <div>
                            <span className="text-slate-800">{activeBatch.batchNo}</span>
                            <div
                              className={
                                expInfo?.status === 'expired'
                                  ? 'text-red-700 font-semibold'
                                  : expInfo?.status === 'expiring_soon'
                                    ? 'text-amber-700 font-semibold'
                                    : 'text-slate-500'
                              }
                            >
                              Exp: {formatExpiryMY(activeBatch.expiryDate)}
                            </div>
                          </div>
                        ) : (
                          '-'
                        )}
                      </td>
                      {isAdmin && (
                        <td className="py-3 px-4 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => openEditModal(item)}
                              className="p-1.5 text-slate-500 hover:text-[#1E3A8A] hover:bg-blue-50 rounded-lg transition-colors"
                              title="Edit item"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteItem(item)}
                              className="p-1.5 text-slate-500 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors"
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
          </>
        )}
      </div>

      {/* Add / Edit Item Modal */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/55 backdrop-blur-xs p-3 sm:p-6 overflow-y-auto">
          <div className="bg-white border border-slate-200 rounded-2xl shadow-2xl w-full max-w-3xl max-h-[92vh] flex flex-col overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200/80 bg-slate-50/70 flex items-center justify-between">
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
                className="p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-200/60 rounded-lg transition-colors"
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
              {actionError && (
                <div className="flex items-center gap-2 text-xs text-red-800 bg-red-50 border border-red-200 rounded-xl px-3.5 py-2.5">
                  <AlertCircle className="w-4 h-4 shrink-0 text-red-600" />
                  <span>{actionError}</span>
                </div>
              )}

              {/* Product Photo Upload Row */}
              <div className="flex items-center gap-4 bg-slate-50/80 border border-slate-200/80 rounded-xl p-3.5">
                {imageUrl ? (
                  <img
                    src={imageUrl}
                    alt={name || 'Product'}
                    className="w-16 h-16 rounded-xl object-cover border border-slate-300 shrink-0"
                  />
                ) : (
                  <div className="w-16 h-16 rounded-xl bg-white border border-dashed border-slate-300 flex items-center justify-center text-slate-400 shrink-0">
                    <ImagePlus className="w-6 h-6" />
                  </div>
                )}
                <div className="flex-1 min-w-0 space-y-1">
                  <div className="text-xs font-semibold text-slate-800">
                    Product Photo (Optional)
                  </div>
                  <p className="text-[11px] text-slate-500">
                    Auto-compressed thumbnail displayed in Billing search &amp; Inventory.
                  </p>
                  <div className="flex items-center gap-2 pt-1">
                    <label className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs erp-btn-secondary cursor-pointer">
                      <ImagePlus className="w-3.5 h-3.5 text-[#1E3A8A]" />
                      {imageUrl ? 'Change Image' : 'Upload Image'}
                      <input
                        type="file"
                        accept="image/*"
                        onChange={handleImagePick}
                        className="hidden"
                      />
                    </label>
                    {imageUrl && (
                      <button
                        type="button"
                        onClick={() => setImageUrl('')}
                        className="px-2.5 py-1.5 text-xs font-medium text-red-700 hover:bg-red-50 rounded-lg"
                      >
                        Remove
                      </button>
                    )}
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-12 gap-4">
                <div className="sm:col-span-6">
                  <label className="block text-xs font-medium text-slate-700 mb-1.5">
                    Item Name *
                  </label>
                  <input
                    type="text"
                    required
                    autoFocus
                    maxLength={200}
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="e.g. Dolo 650mg Tablet (15s)"
                    className="w-full px-3.5 py-2 text-sm erp-input"
                  />
                </div>

                <div className="sm:col-span-3">
                  <label className="block text-xs font-medium text-slate-700 mb-1.5">
                    Barcode
                  </label>
                  <div className="flex gap-1.5">
                    <input
                      type="text"
                      maxLength={64}
                      value={barcode}
                      onChange={(e) => setBarcode(e.target.value)}
                      placeholder="8901..."
                      className="w-full px-2.5 py-2 text-sm font-mono erp-input"
                    />
                    <button
                      type="button"
                      onClick={() => setScannerOpen(true)}
                      title="Scan barcode"
                      className="px-2.5 erp-btn-secondary text-[#1E3A8A]"
                    >
                      <ScanBarcode className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                <div className="sm:col-span-3">
                  <label className="block text-xs font-medium text-slate-700 mb-1.5">
                    HSN Code *
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={20}
                    value={hsn}
                    onChange={(e) => setHsn(e.target.value)}
                    placeholder="30049099"
                    className="w-full px-3 py-2 text-sm font-mono erp-input"
                  />
                </div>

                <div className="sm:col-span-3">
                  <label className="block text-xs font-medium text-slate-700 mb-1.5">
                    Category
                  </label>
                  <input
                    type="text"
                    maxLength={80}
                    value={category}
                    onChange={(e) => setCategory(e.target.value)}
                    placeholder="Pharma / FMCG"
                    className="w-full px-3 py-2 text-sm erp-input"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-slate-700 mb-1.5">
                    Unit
                  </label>
                  <select
                    value={unit}
                    onChange={(e) => setUnit(e.target.value)}
                    className="w-full px-2.5 py-2 text-sm erp-input"
                  >
                    {UNITS.map((u) => (
                      <option key={u} value={u}>
                        {u}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-slate-700 mb-1.5">
                    GST % *
                  </label>
                  <select
                    value={gstRate}
                    onChange={(e) => setGstRate(Number(e.target.value) as GSTRate)}
                    className="w-full px-2.5 py-2 text-sm font-mono erp-input"
                  >
                    {GST_RATES.map((r) => (
                      <option key={r} value={r}>
                        {r}%
                      </option>
                    ))}
                  </select>
                </div>

                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-slate-700 mb-1.5">
                    Min Stock Alert
                  </label>
                  <input
                    type="number"
                    min={0}
                    step={decUnit ? 'any' : '1'}
                    value={minStock}
                    onChange={(e) => setMinStock(Number(e.target.value))}
                    className="w-full px-3 py-2 text-sm font-mono tabular-nums erp-input"
                  />
                </div>

                <div className="sm:col-span-3">
                  <label className="block text-xs font-medium text-slate-700 mb-1.5">
                    Default Scheme (Opt.)
                  </label>
                  <input
                    type="text"
                    maxLength={32}
                    value={defaultScheme}
                    onChange={(e) => setDefaultScheme(e.target.value)}
                    placeholder="e.g. 10+1"
                    className="w-full px-3 py-2 text-sm font-mono erp-input"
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
                    disabled={batches.length >= 50}
                    onClick={() => setBatches((prev) => [...prev, createEmptyBatch(today)])}
                    className="text-xs font-semibold text-[#1E3A8A] hover:bg-blue-50 px-2.5 py-1 rounded-lg transition-colors disabled:opacity-50"
                  >
                    + Add Another Batch
                  </button>
                </div>

                <div className="overflow-x-auto border border-slate-200 rounded-xl">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr>
                        <th className="erp-table-th py-2 px-2.5">Batch No *</th>
                        <th className="erp-table-th py-2 px-2.5">Expiry Date *</th>
                        <th className="erp-table-th py-2 px-2.5">Stock Qty</th>
                        <th className="erp-table-th py-2 px-2.5">MRP (₹)</th>
                        <th className="erp-table-th py-2 px-2.5">Sale Rate (₹)</th>
                        <th className="erp-table-th py-2 px-2.5">Purch Rate (₹)</th>
                        <th className="erp-table-th py-2 px-2 w-8"></th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {batches.map((b, idx) => (
                        <tr key={b.id}>
                          <td className="p-1.5">
                            <input
                              type="text"
                              required
                              maxLength={64}
                              value={b.batchNo}
                              onChange={(e) => handleBatchChange(idx, 'batchNo', e.target.value)}
                              placeholder="DL26A01"
                              className="w-28 px-2 py-1.5 font-mono erp-input"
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
                              className="px-2 py-1.5 font-mono erp-input"
                            />
                          </td>
                          <td className="p-1.5">
                            <input
                              type="number"
                              min={0}
                              step={decUnit ? 'any' : '1'}
                              value={b.stockQty}
                              onChange={(e) =>
                                handleBatchChange(idx, 'stockQty', Number(e.target.value))
                              }
                              className="w-20 px-2 py-1.5 font-mono tabular-nums erp-input"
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
                              className="w-22 px-2 py-1.5 font-mono tabular-nums erp-input"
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
                              className="w-22 px-2 py-1.5 font-mono tabular-nums erp-input"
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
                              className="w-22 px-2 py-1.5 font-mono tabular-nums erp-input"
                            />
                          </td>
                          <td className="p-1.5 text-center">
                            {batches.length > 1 && (
                              <button
                                type="button"
                                onClick={() =>
                                  setBatches((prev) => prev.filter((_, i) => i !== idx))
                                }
                                className="p-1 text-slate-400 hover:text-red-600 rounded"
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

              <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="px-4 py-2 text-sm erp-btn-secondary"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 text-sm erp-btn-primary"
                >
                  {editingItem ? 'Update Item' : 'Save Item'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Bulk CSV Import Modal */}
      {importOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/55 backdrop-blur-xs p-4">
          <div className="bg-white border border-slate-200 rounded-2xl shadow-2xl w-full max-w-md overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200/80 bg-slate-50/70 flex items-center justify-between">
              <h3 className="font-display font-semibold text-slate-900">Bulk Import Items (CSV)</h3>
              <button
                type="button"
                onClick={() => setImportOpen(false)}
                className="p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-200/60 rounded-lg"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-4">
              <p className="text-xs text-slate-600 leading-relaxed">
                Upload a CSV matching our template columns: ItemName, Barcode, HSN, Category, Unit,
                GSTRate, MinStock, BatchNo, ExpiryYYYYMMDD, StockQty, MRP, SaleRate, PurchaseRate.
              </p>
              <div className="flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  onClick={handleDownloadCSVTemplate}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs erp-btn-secondary"
                >
                  <Download className="w-3.5 h-3.5" />
                  Download Sample CSV
                </button>
                <label className="inline-flex items-center gap-1.5 px-4 py-2 text-xs erp-btn-primary cursor-pointer">
                  <Upload className="w-3.5 h-3.5" />
                  Choose CSV File
                  <input
                    type="file"
                    accept=".csv,text/csv"
                    onChange={(e) => void handleImportCSV(e)}
                    className="hidden"
                  />
                </label>
              </div>
              {importStatus && (
                <div className="text-xs text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-xl px-3.5 py-2.5">
                  {importStatus}
                </div>
              )}
              {actionError && (
                <div className="text-xs text-red-800 bg-red-50 border border-red-200 rounded-xl px-3.5 py-2.5">
                  {actionError}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Barcode Scanner for Item Master */}
      <BarcodeScannerModal
        open={scannerOpen}
        onClose={() => setScannerOpen(false)}
        onDetected={(code) => setBarcode(code)}
        title="Scan Item Barcode"
      />

      <ConfirmDialog
        open={Boolean(confirmDeleteItem)}
        title={`Delete "${confirmDeleteItem?.name || 'Item'}"?`}
        message="This will permanently remove this product and all of its stock batches from Item Master. Past invoices will retain their snapshot item names."
        confirmLabel="Delete Item"
        busy={deletingItem}
        onConfirm={async () => {
          if (!confirmDeleteItem) return;
          setDeletingItem(true);
          setActionError('');
          try {
            await deleteItem(confirmDeleteItem.id);
            setConfirmDeleteItem(null);
          } catch (err) {
            setActionError(err instanceof Error ? err.message : 'Unable to delete item.');
            setConfirmDeleteItem(null);
          } finally {
            setDeletingItem(false);
          }
        }}
        onCancel={() => setConfirmDeleteItem(null)}
      />
    </div>
  );
};
