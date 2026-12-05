import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Search,
  Plus,
  Trash2,
  Printer,
  Check,
  History,
  AlertCircle,
  PauseCircle,
  X,
  UserPlus,
  ScanBarcode,
  MessageCircle,
  RotateCcw,
  Package,
  Pencil,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useERP } from '../context/ERPContext';
import { makeSafeId } from '../lib/firebase';
import {
  Invoice,
  InvoiceLineItem,
  InvoiceType,
  Item,
  ItemBatch,
  ParkedBill,
  PaymentMode,
} from '../types/erp';
import {
  addDaysISO,
  buildUPIUri,
  buildWhatsAppBillUrl,
  determineTaxMode,
  extractStateFromGSTIN,
  formatDateIN,
  formatExpiryMY,
  formatINR,
  formatNumberIN,
  getTodayISO,
  isDecimalUnit,
  validateGSTIN,
} from '../utils/gst';
import { UPIQRCode } from './UPIQRCode';
import { BarcodeScannerModal } from './BarcodeScannerModal';
import { ConfirmDialog } from './ConfirmDialog';

interface BillingViewProps {
  initialType?: InvoiceType;
  editingInvoice?: Invoice | null;
  onClearEditingInvoice?: () => void;
  onPrintInvoice: (invoice: Invoice) => void;
}

interface BillTabDraft {
  id: string;
  label: string;
  billType: InvoiceType;
  partyId: string;
  billDate: string;
  paymentMode: PaymentMode;
  paidAmountInput: string;
  paidManuallyEdited: boolean;
  isTaxInclusive: boolean;
  refInvoiceNo: string;
  notes: string;
  items: InvoiceLineItem[];
  isParkedInCloud?: boolean;
  editingInvoiceId?: string;
  editingInvoiceNo?: string;
}

const WALKIN_ID = '__walkin__';
const MAX_TABS = 15;

function makeFreshTab(index: number, billType: InvoiceType): BillTabDraft {
  return {
    id: makeSafeId('park'),
    label: `Customer ${index}`,
    billType,
    partyId: billType === 'SALE' ? WALKIN_ID : '',
    billDate: getTodayISO(),
    paymentMode: billType === 'PURCHASE' ? 'Credit' : 'Cash',
    paidAmountInput: '0',
    paidManuallyEdited: false,
    isTaxInclusive: false,
    refInvoiceNo: '',
    notes: '',
    items: [],
    isParkedInCloud: false,
  };
}

function computeLineAmounts(params: {
  qty: number;
  rate: number;
  discountPct: number;
  gstRate: number;
  taxMode: 'CGST_SGST' | 'IGST';
  isTaxInclusive: boolean;
}) {
  const { qty, rate, discountPct, gstRate, taxMode, isTaxInclusive } = params;
  const gross = qty * rate;
  const afterDisc = gross - (gross * discountPct) / 100;

  let taxable: number;
  let gstAmt: number;

  if (isTaxInclusive && gstRate > 0) {
    taxable = Math.round((afterDisc / (1 + gstRate / 100)) * 100) / 100;
    gstAmt = Math.round((afterDisc - taxable) * 100) / 100;
  } else {
    taxable = Math.round(afterDisc * 100) / 100;
    gstAmt = Math.round(((taxable * gstRate) / 100) * 100) / 100;
  }

  const cgst = taxMode === 'CGST_SGST' ? Math.round((gstAmt / 2) * 100) / 100 : 0;
  const sgst = taxMode === 'CGST_SGST' ? Math.round((gstAmt - cgst) * 100) / 100 : 0;
  const igst = taxMode === 'IGST' ? gstAmt : 0;
  const total = Math.round((taxable + cgst + sgst + igst) * 100) / 100;

  return { taxable, cgst, sgst, igst, total };
}

export const BillingView: React.FC<BillingViewProps> = ({
  initialType = 'SALE',
  editingInvoice,
  onClearEditingInvoice,
  onPrintInvoice,
}) => {
  const { isAdmin } = useAuth();
  const {
    state,
    partyBalances,
    createInvoice,
    updateInvoice,
    deleteInvoice,
    saveParty,
    saveParkedBill,
    deleteParkedBill,
  } = useERP();

  const effectiveInitialType: InvoiceType = isAdmin ? initialType : 'SALE';

  const [tabs, setTabs] = useState<BillTabDraft[]>(() => [
    makeFreshTab(1, effectiveInitialType),
  ]);
  const [activeTabId, setActiveTabId] = useState<string>(() => tabs[0]?.id || '');

  // Merge cloud-parked bills into local tabs on load/updates
  useEffect(() => {
    if (state.parkedBills.length === 0) return;
    setTabs((prev) => {
      const existingIds = new Set(prev.map((t) => t.id));
      const additions: BillTabDraft[] = state.parkedBills
        .filter((pb) => !existingIds.has(pb.id))
        .map((pb) => ({
          id: pb.id,
          label: pb.label,
          billType: isAdmin ? pb.billType : 'SALE',
          partyId: pb.partyId,
          billDate: pb.billDate,
          paymentMode: pb.paymentMode,
          paidAmountInput: pb.paidAmountInput,
          paidManuallyEdited: pb.paidManuallyEdited,
          isTaxInclusive: Boolean(pb.isTaxInclusive),
          refInvoiceNo: '',
          notes: pb.notes,
          items: pb.items,
          isParkedInCloud: true,
        }));
      if (additions.length === 0) return prev;
      if (prev.length === 1 && prev[0].items.length === 0 && !prev[0].isParkedInCloud) {
        return additions;
      }
      return [...prev, ...additions].slice(0, MAX_TABS);
    });
  }, [state.parkedBills, isAdmin]);

  useEffect(() => {
    if (!tabs.some((t) => t.id === activeTabId) && tabs[0]) {
      setActiveTabId(tabs[0].id);
    }
  }, [tabs, activeTabId]);

  const activeTab = useMemo(
    () => tabs.find((t) => t.id === activeTabId) || tabs[0],
    [tabs, activeTabId]
  );

  const updateActiveTab = useCallback(
    (updater: (cur: BillTabDraft) => BillTabDraft) => {
      setTabs((prev) => prev.map((t) => (t.id === activeTab.id ? updater(t) : t)));
    },
    [activeTab?.id]
  );

  const [showHistory, setShowHistory] = useState<boolean>(false);
  const [historySearch, setHistorySearch] = useState<string>('');
  const [historyTypeFilter, setHistoryTypeFilter] = useState<'ALL' | InvoiceType>('ALL');
  const [errorMsg, setErrorMsg] = useState<string>('');
  const [toastMsg, setToastMsg] = useState<string>('');
  const [savingBill, setSavingBill] = useState<boolean>(false);
  const [scannerOpen, setScannerOpen] = useState<boolean>(false);
  const [confirmDeleteInv, setConfirmDeleteInv] = useState<Invoice | null>(null);
  const [deletingInv, setDeletingInv] = useState<boolean>(false);

  const loadInvoiceForEdit = useCallback((inv: Invoice) => {
    setTabs((prev) => {
      const existingEditTab = prev.find((t) => t.editingInvoiceId === inv.id);
      if (existingEditTab) {
        setActiveTabId(existingEditTab.id);
        return prev;
      }
      const editTab: BillTabDraft = {
        id: makeSafeId('edit'),
        label: `Edit ${inv.invoiceNo}`,
        billType: inv.type,
        partyId: inv.partyId,
        billDate: inv.date,
        paymentMode: inv.paymentMode,
        paidAmountInput: String(inv.paidAmount),
        paidManuallyEdited: true,
        isTaxInclusive: Boolean(inv.isTaxInclusive),
        refInvoiceNo: inv.refInvoiceNo || '',
        notes: inv.notes || '',
        items: inv.items.map((li) => ({ ...li })),
        isParkedInCloud: false,
        editingInvoiceId: inv.id,
        editingInvoiceNo: inv.invoiceNo,
      };
      setActiveTabId(editTab.id);
      if (
        prev.length === 1 &&
        prev[0].items.length === 0 &&
        !prev[0].isParkedInCloud &&
        !prev[0].editingInvoiceId
      ) {
        return [editTab];
      }
      return [...prev, editTab].slice(0, MAX_TABS);
    });
    setShowHistory(false);
    setErrorMsg('');
  }, []);

  useEffect(() => {
    if (editingInvoice && isAdmin) {
      loadInvoiceForEdit(editingInvoice);
      onClearEditingInvoice?.();
    }
  }, [editingInvoice, isAdmin, loadInvoiceForEdit, onClearEditingInvoice]);

  // Quick Party Add Modal inside Billing
  const [quickCustOpen, setQuickCustOpen] = useState(false);
  const [quickCustName, setQuickCustName] = useState('');
  const [quickCustMobile, setQuickCustMobile] = useState('');
  const [quickCustGstin, setQuickCustGstin] = useState('');

  // Quick Entry Bar State
  const [itemQuery, setItemQuery] = useState<string>('');
  const [dropdownOpen, setDropdownOpen] = useState<boolean>(false);
  const [highlightIdx, setHighlightIdx] = useState<number>(0);
  const [selectedItem, setSelectedItem] = useState<Item | null>(null);
  const [selectedBatchId, setSelectedBatchId] = useState<string>('');
  const [newBatchNo, setNewBatchNo] = useState<string>('');
  const [newBatchExpiry, setNewBatchExpiry] = useState<string>(() =>
    addDaysISO(getTodayISO(), 365)
  );
  const [newBatchMrp, setNewBatchMrp] = useState<number>(0);
  const [entryQty, setEntryQty] = useState<number>(1);
  const [entryFreeQty, setEntryFreeQty] = useState<number>(0);
  const [entryRate, setEntryRate] = useState<number>(0);
  const [entryDisc, setEntryDisc] = useState<number>(0);

  const searchBoxRef = useRef<HTMLDivElement>(null);
  const itemSearchRef = useRef<HTMLInputElement>(null);
  const batchSelectRef = useRef<HTMLSelectElement>(null);
  const qtyRef = useRef<HTMLInputElement>(null);
  const freeRef = useRef<HTMLInputElement>(null);
  const rateRef = useRef<HTMLInputElement>(null);
  const discRef = useRef<HTMLInputElement>(null);

  const billType = activeTab.billType;
  const billDate = activeTab.billDate;
  const partyId = activeTab.partyId;
  const paymentMode = activeTab.paymentMode;
  const paidAmountInput = activeTab.paidAmountInput;
  const paidManuallyEdited = activeTab.paidManuallyEdited;
  const isTaxInclusive = activeTab.isTaxInclusive;
  const refInvoiceNo = activeTab.refInvoiceNo;
  const notes = activeTab.notes;
  const lines = activeTab.items;

  const today = getTodayISO();

  // Close search dropdown on outside click
  useEffect(() => {
    const onDocMouseDown = (e: MouseEvent) => {
      if (searchBoxRef.current && !searchBoxRef.current.contains(e.target as Node)) {
        setDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', onDocMouseDown);
    return () => document.removeEventListener('mousedown', onDocMouseDown);
  }, []);

  const selectedParty = useMemo(() => {
    if (partyId === WALKIN_ID) {
      if (billType === 'PURCHASE') return undefined;
      return {
        id: WALKIN_ID,
        shopId: state.business.id,
        name: 'Walk-in Cash Customer',
        type: 'Customer' as const,
        mobile: '',
        gstin: '',
        stateCode: state.business.stateCode,
        stateName: state.business.stateName,
        address: '',
        openingBalance: 0,
        openingBalanceType: 'Dr' as const,
        createdAt: today,
      };
    }
    if (!partyId) {
      if (billType === 'PURCHASE') return undefined;
      return {
        id: WALKIN_ID,
        shopId: state.business.id,
        name: 'Walk-in Cash Customer',
        type: 'Customer' as const,
        mobile: '',
        gstin: '',
        stateCode: state.business.stateCode,
        stateName: state.business.stateName,
        address: '',
        openingBalance: 0,
        openingBalanceType: 'Dr' as const,
        createdAt: today,
      };
    }
    return state.parties.find((p) => p.id === partyId);
  }, [state.parties, state.business, partyId, billType, today]);

  const taxMode = useMemo(
    () =>
      determineTaxMode(
        state.business.stateCode,
        selectedParty?.stateCode || state.business.stateCode
      ),
    [state.business.stateCode, selectedParty]
  );

  // Recalculate existing lines automatically when taxMode or isTaxInclusive changes
  useEffect(() => {
    if (lines.length === 0) return;
    setTabs((prev) =>
      prev.map((tab) => {
        if (tab.id !== activeTab.id) return tab;
        let changed = false;
        const nextItems = tab.items.map((li) => {
          const calc = computeLineAmounts({
            qty: li.qty,
            rate: li.rate,
            discountPct: li.discountPct,
            gstRate: li.gstRate,
            taxMode,
            isTaxInclusive: tab.isTaxInclusive,
          });
          if (
            calc.taxable !== li.taxableAmount ||
            calc.cgst !== li.cgstAmount ||
            calc.sgst !== li.sgstAmount ||
            calc.igst !== li.igstAmount
          ) {
            changed = true;
            return {
              ...li,
              taxableAmount: calc.taxable,
              cgstAmount: calc.cgst,
              sgstAmount: calc.sgst,
              igstAmount: calc.igst,
              totalAmount: calc.total,
            };
          }
          return li;
        });
        return changed ? { ...tab, items: nextItems } : tab;
      })
    );
  }, [taxMode, isTaxInclusive, activeTab.id, lines.length]);

  const availableParties = useMemo(() => {
    return state.parties.filter((p) => {
      if (billType === 'SALE' || billType === 'RETURN') {
        return p.type === 'Customer' || p.type === 'Both';
      }
      return p.type === 'Supplier' || p.type === 'Both';
    });
  }, [state.parties, billType]);

  const searchResults = useMemo(() => {
    const q = itemQuery.trim().toLowerCase();
    if (!q) return state.items.slice(0, 8);
    return state.items
      .filter(
        (it) =>
          it.name.toLowerCase().includes(q) ||
          it.barcode.toLowerCase().includes(q) ||
          it.hsn.toLowerCase().includes(q)
      )
      .slice(0, 10);
  }, [state.items, itemQuery]);

  const pickBestBatch = useCallback(
    (item: Item): ItemBatch | undefined => {
      const sorted = [...item.batches].sort((a, b) =>
        a.expiryDate.localeCompare(b.expiryDate)
      );
      return (
        sorted.find((b) => b.stockQty > 0 && b.expiryDate >= today) ||
        sorted.find((b) => b.stockQty > 0) ||
        sorted[0]
      );
    },
    [today]
  );

  const handleSelectItem = useCallback(
    (item: Item) => {
      setSelectedItem(item);
      setItemQuery(item.name);
      setDropdownOpen(false);
      const bestBatch = pickBestBatch(item);
      if (bestBatch) {
        setSelectedBatchId(bestBatch.id);
        setEntryRate(billType === 'PURCHASE' ? bestBatch.purchaseRate : bestBatch.saleRate);
        setNewBatchMrp(bestBatch.mrp);
      }
      setNewBatchNo('');
      setNewBatchExpiry(addDaysISO(today, 365));
      setEntryQty(1);
      setEntryFreeQty(0);
      setEntryDisc(0);
      setErrorMsg('');
      setTimeout(() => {
        qtyRef.current?.focus();
        qtyRef.current?.select();
      }, 10);
    },
    [billType, pickBestBatch, today]
  );

  const handleBarcodeDetected = useCallback(
    (code: string) => {
      const clean = code.trim().toLowerCase();
      const matched = state.items.find(
        (it) => it.barcode && it.barcode.trim().toLowerCase() === clean
      );
      if (matched) {
        handleSelectItem(matched);
        setToastMsg(`Scanned: ${matched.name}`);
        setTimeout(() => setToastMsg(''), 2500);
      } else {
        setItemQuery(code.trim());
        setDropdownOpen(true);
        setErrorMsg(`No item matches barcode "${code.trim()}". Search or add it in Item Master.`);
      }
    },
    [state.items, handleSelectItem]
  );

  const handleBatchChange = (batchId: string) => {
    setSelectedBatchId(batchId);
    if (!selectedItem) return;
    if (batchId === '__NEW_BATCH__') {
      const first = selectedItem.batches[0];
      setNewBatchNo(`B${new Date().getFullYear().toString().slice(-2)}${selectedItem.batches.length + 1}`);
      setNewBatchExpiry(addDaysISO(today, 365));
      setNewBatchMrp(first?.mrp || 0);
      setEntryRate(first?.purchaseRate || 0);
      return;
    }
    const b = selectedItem.batches.find((x) => x.id === batchId);
    if (b) {
      setEntryRate(billType === 'PURCHASE' ? b.purchaseRate : b.saleRate);
    }
  };

  const applyTenPlusOneScheme = () => {
    const baseQty = entryQty >= 10 ? entryQty : 10;
    setEntryQty(baseQty);
    setEntryFreeQty(Math.floor(baseQty / 10));
  };

  const selectedBatch = useMemo(() => {
    if (!selectedItem) return undefined;
    if (selectedBatchId === '__NEW_BATCH__') return undefined;
    return selectedItem.batches.find((b) => b.id === selectedBatchId) || selectedItem.batches[0];
  }, [selectedItem, selectedBatchId]);

  const entryWarnings = useMemo(() => {
    const warns: string[] = [];
    if (!selectedItem || !selectedBatch) return warns;
    if (billType === 'SALE' && selectedBatch.expiryDate < today) {
      warns.push(`Batch ${selectedBatch.batchNo} is EXPIRED (${formatExpiryMY(selectedBatch.expiryDate)}).`);
    }
    if (billType === 'SALE' && selectedBatch.mrp > 0 && entryRate > selectedBatch.mrp) {
      warns.push(`Sale rate (₹${entryRate}) exceeds MRP (₹${selectedBatch.mrp}).`);
    }
    if (
      billType === 'SALE' &&
      !isTaxInclusive &&
      selectedBatch.purchaseRate > 0 &&
      entryRate > 0 &&
      entryRate < selectedBatch.purchaseRate
    ) {
      warns.push(`Below purchase rate (Cost ₹${selectedBatch.purchaseRate}).`);
    }
    return warns;
  }, [selectedItem, selectedBatch, billType, today, entryRate, isTaxInclusive]);

  const buildLineItem = (
    item: Item,
    batch: ItemBatch,
    qty: number,
    freeQty: number,
    rate: number,
    discountPct: number
  ): InvoiceLineItem => {
    const calc = computeLineAmounts({
      qty,
      rate,
      discountPct,
      gstRate: item.gstRate,
      taxMode,
      isTaxInclusive,
    });

    return {
      id: makeSafeId('li'),
      itemId: item.id,
      itemName: item.name,
      hsn: item.hsn,
      unit: item.unit,
      batchId: batch.id,
      batchNo: batch.batchNo,
      expiryDate: batch.expiryDate,
      mrp: batch.mrp,
      qty,
      freeQty,
      rate,
      discountPct,
      gstRate: item.gstRate,
      taxableAmount: calc.taxable,
      cgstAmount: calc.cgst,
      sgstAmount: calc.sgst,
      igstAmount: calc.igst,
      totalAmount: calc.total,
    };
  };

  const handleAddLine = () => {
    if (!selectedItem) {
      setErrorMsg('Please select an item from the search list first.');
      itemSearchRef.current?.focus();
      return;
    }

    let batch: ItemBatch | undefined;
    if (billType === 'PURCHASE' && selectedBatchId === '__NEW_BATCH__') {
      if (!newBatchNo.trim()) {
        setErrorMsg('Please enter a Batch No for the new purchase batch.');
        return;
      }
      batch = {
        id: makeSafeId('b'),
        batchNo: newBatchNo.trim().toUpperCase(),
        expiryDate: newBatchExpiry || addDaysISO(today, 365),
        mrp: Math.max(0, Number(newBatchMrp) || Number(entryRate) || 0),
        saleRate: Math.max(0, Number(newBatchMrp) || Number(entryRate) || 0),
        purchaseRate: Math.max(0, Number(entryRate) || 0),
        stockQty: 0,
      };
    } else {
      batch =
        selectedItem.batches.find((b) => b.id === selectedBatchId) ||
        selectedItem.batches[0];
    }

    if (!batch) return;

    const minQty = isDecimalUnit(selectedItem.unit) ? 0.001 : 1;
    const cleanQty = Math.max(minQty, Number(entryQty) || 0);
    const cleanFree = Math.max(0, Number(entryFreeQty) || 0);
    const cleanRate = Math.max(0, Number(entryRate) || 0);
    const cleanDisc = Math.min(100, Math.max(0, Number(entryDisc) || 0));

    if (billType === 'SALE') {
      const alreadyUsedInBill = lines
        .filter((l) => l.itemId === selectedItem.id && l.batchId === batch!.id)
        .reduce((s, l) => s + l.qty + l.freeQty, 0);
      if (cleanQty + cleanFree + alreadyUsedInBill > batch.stockQty + 0.0001) {
        setErrorMsg(
          `Insufficient stock in batch ${batch.batchNo}. Available: ${batch.stockQty} ${selectedItem.unit}.`
        );
        return;
      }
    }

    const newLine = buildLineItem(
      selectedItem,
      batch,
      cleanQty,
      cleanFree,
      cleanRate,
      cleanDisc
    );
    updateActiveTab((cur) => ({ ...cur, items: [...cur.items, newLine] }));
    setErrorMsg('');

    setSelectedItem(null);
    setSelectedBatchId('');
    setNewBatchNo('');
    setItemQuery('');
    setEntryQty(1);
    setEntryFreeQty(0);
    setEntryRate(0);
    setEntryDisc(0);
    setTimeout(() => itemSearchRef.current?.focus(), 10);
  };

  const updateExistingLine = (
    lineId: string,
    patch: Partial<Pick<InvoiceLineItem, 'qty' | 'freeQty' | 'rate' | 'discountPct'>>
  ) => {
    const targetLine = lines.find((l) => l.id === lineId);
    if (!targetLine) return;

    const minQty = isDecimalUnit(targetLine.unit) ? 0.001 : 1;
    const nextQty = Math.max(minQty, patch.qty ?? targetLine.qty);
    const nextFree = Math.max(0, patch.freeQty ?? targetLine.freeQty);

    // Validate stock ceiling when editing inline Qty on SALE bills
    if (billType === 'SALE') {
      const srcItem = state.items.find((it) => it.id === targetLine.itemId);
      const srcBatch = srcItem?.batches.find((b) => b.id === targetLine.batchId);
      if (srcBatch) {
        const otherLinesUsed = lines
          .filter(
            (l) =>
              l.id !== lineId &&
              l.itemId === targetLine.itemId &&
              l.batchId === targetLine.batchId
          )
          .reduce((s, l) => s + l.qty + l.freeQty, 0);
        if (nextQty + nextFree + otherLinesUsed > srcBatch.stockQty + 0.0001) {
          setErrorMsg(
            `Max available in batch ${srcBatch.batchNo} is ${srcBatch.stockQty} ${targetLine.unit}.`
          );
          return;
        }
      }
    }

    setErrorMsg('');
    updateActiveTab((cur) => ({
      ...cur,
      items: cur.items.map((li) => {
        if (li.id !== lineId) return li;
        const rate = Math.max(0, patch.rate ?? li.rate);
        const discountPct = Math.min(100, Math.max(0, patch.discountPct ?? li.discountPct));
        const calc = computeLineAmounts({
          qty: nextQty,
          rate,
          discountPct,
          gstRate: li.gstRate,
          taxMode,
          isTaxInclusive,
        });
        return {
          ...li,
          qty: nextQty,
          freeQty: nextFree,
          rate,
          discountPct,
          taxableAmount: calc.taxable,
          cgstAmount: calc.cgst,
          sgstAmount: calc.sgst,
          igstAmount: calc.igst,
          totalAmount: calc.total,
        };
      }),
    }));
  };

  const totals = useMemo(() => {
    const subtotal = Math.round(lines.reduce((s, l) => s + l.qty * l.rate, 0) * 100) / 100;
    const taxableTotal = Math.round(lines.reduce((s, l) => s + l.taxableAmount, 0) * 100) / 100;
    const totalDiscount = isTaxInclusive
      ? Math.round(
          lines.reduce((s, l) => s + (l.qty * l.rate * l.discountPct) / 100, 0) * 100
        ) / 100
      : Math.round((subtotal - taxableTotal) * 100) / 100;
    const cgstTotal = Math.round(lines.reduce((s, l) => s + l.cgstAmount, 0) * 100) / 100;
    const sgstTotal = Math.round(lines.reduce((s, l) => s + l.sgstAmount, 0) * 100) / 100;
    const igstTotal = Math.round(lines.reduce((s, l) => s + l.igstAmount, 0) * 100) / 100;
    const rawTotal = taxableTotal + cgstTotal + sgstTotal + igstTotal;
    const grandTotal = Math.round(rawTotal);
    const roundOff = Math.round((grandTotal - rawTotal) * 100) / 100;
    return {
      subtotal,
      totalDiscount,
      taxableTotal,
      cgstTotal,
      sgstTotal,
      igstTotal,
      roundOff,
      grandTotal,
    };
  }, [lines, isTaxInclusive]);

  useEffect(() => {
    if (!paidManuallyEdited) {
      const nextVal = paymentMode === 'Credit' ? '0' : String(totals.grandTotal);
      if (paidAmountInput !== nextVal) {
        updateActiveTab((cur) => ({ ...cur, paidAmountInput: nextVal }));
      }
    }
  }, [paymentMode, totals.grandTotal, paidManuallyEdited, paidAmountInput, updateActiveTab]);

  const paidNum = Math.min(
    totals.grandTotal,
    Math.max(0, Number(paidAmountInput) || 0)
  );
  const balanceDue = Math.max(0, Math.round((totals.grandTotal - paidNum) * 100) / 100);

  const nextInvoiceNumber = useMemo(() => {
    if (activeTab.editingInvoiceNo) return activeTab.editingInvoiceNo;
    const seq =
      billType === 'PURCHASE' ? state.business.nextPurchaseSeq : state.business.nextSaleSeq;
    const prefix =
      billType === 'PURCHASE'
        ? state.business.purchasePrefix || 'PUR-'
        : billType === 'RETURN'
          ? 'CN-'
          : state.business.salePrefix || 'INV-';
    return `${prefix}${String(seq).padStart(4, '0')}`;
  }, [activeTab.editingInvoiceNo, billType, state.business]);

  const handleParkAndNewCustomer = async () => {
    if (tabs.length >= MAX_TABS) {
      setErrorMsg(`Maximum ${MAX_TABS} simultaneous customer tabs reached.`);
      return;
    }
    try {
      if (activeTab.items.length > 0) {
        const label =
          selectedParty && selectedParty.id !== WALKIN_ID
            ? selectedParty.name.split(' ').slice(0, 2).join(' ')
            : activeTab.label;
        const parkedDoc: Omit<ParkedBill, 'shopId' | 'updatedByUid'> = {
          id: activeTab.id,
          label: label.slice(0, 120),
          billType: activeTab.billType,
          partyId: activeTab.partyId,
          billDate: activeTab.billDate,
          paymentMode: activeTab.paymentMode,
          paidAmountInput: activeTab.paidAmountInput,
          paidManuallyEdited: activeTab.paidManuallyEdited,
          isTaxInclusive: activeTab.isTaxInclusive,
          notes: activeTab.notes.slice(0, 300),
          items: activeTab.items,
        };
        await saveParkedBill(parkedDoc);
        updateActiveTab((cur) => ({ ...cur, label, isParkedInCloud: true }));
      }

      const nextTab = makeFreshTab(tabs.length + 1, 'SALE');
      setTabs((prev) => [...prev, nextTab]);
      setActiveTabId(nextTab.id);
      setSelectedItem(null);
      setItemQuery('');
      setErrorMsg('');
      setToastMsg('Customer bill parked. Ready for next customer.');
      setTimeout(() => setToastMsg(''), 3000);
      setTimeout(() => itemSearchRef.current?.focus(), 20);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to park customer bill.');
    }
  };

  const handleCloseTab = async (tabId: string) => {
    try {
      const target = tabs.find((t) => t.id === tabId);
      if (target?.isParkedInCloud) {
        await deleteParkedBill(tabId);
      }
      setTabs((prev) => {
        const remaining = prev.filter((t) => t.id !== tabId);
        if (remaining.length === 0) {
          const fresh = makeFreshTab(1, 'SALE');
          setActiveTabId(fresh.id);
          return [fresh];
        }
        if (tabId === activeTabId) {
          setActiveTabId(remaining[0].id);
        }
        return remaining;
      });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to close customer tab.');
    }
  };

  const handleSaveBill = useCallback(
    async (shouldPrint: boolean) => {
      if (savingBill) return;
      if (lines.length === 0) {
        setErrorMsg('Add at least one item to save the bill.');
        itemSearchRef.current?.focus();
        return;
      }
      if (!selectedParty) {
        setErrorMsg(
          billType === 'PURCHASE'
            ? 'Please select or quick-add a Supplier before saving Purchase Entry.'
            : 'Please select a customer party.'
        );
        return;
      }
      // Prevent unrecoverable Udhaar against anonymous Walk-in Cash Customer
      if (
        (billType === 'SALE' || billType === 'RETURN') &&
        selectedParty.id === WALKIN_ID &&
        (paymentMode === 'Credit' || balanceDue > 0.01)
      ) {
        setErrorMsg(
          'Credit (Udhaar) cannot be recorded against "Walk-in Cash Customer". Please select or Quick Add a named customer.'
        );
        return;
      }

      setSavingBill(true);
      setErrorMsg('');
      try {
        const payload = {
          type: billType,
          date: billDate,
          partyId: selectedParty.id,
          partyName: selectedParty.name,
          partyGstin: selectedParty.gstin,
          partyMobile: selectedParty.mobile,
          partyStateCode: selectedParty.stateCode,
          partyStateName: selectedParty.stateName,
          taxMode,
          isTaxInclusive,
          refInvoiceNo: billType === 'RETURN' && refInvoiceNo.trim() ? refInvoiceNo.trim() : undefined,
          items: lines,
          subtotal: totals.subtotal,
          totalDiscount: totals.totalDiscount,
          taxableTotal: totals.taxableTotal,
          cgstTotal: totals.cgstTotal,
          sgstTotal: totals.sgstTotal,
          igstTotal: totals.igstTotal,
          roundOff: totals.roundOff,
          grandTotal: totals.grandTotal,
          paymentMode,
          paidAmount: paidNum,
          balanceAmount: balanceDue,
          notes: notes.trim().slice(0, 300) || undefined,
        };

        const isEdit = Boolean(activeTab.editingInvoiceId);
        const saved = activeTab.editingInvoiceId
          ? await updateInvoice(activeTab.editingInvoiceId, payload)
          : await createInvoice(payload);

        if (activeTab.isParkedInCloud) {
          await deleteParkedBill(activeTab.id);
        }

        if (tabs.length > 1) {
          setTabs((prev) => prev.filter((t) => t.id !== activeTab.id));
        } else {
          const fresh = makeFreshTab(1, isEdit ? 'SALE' : billType);
          setTabs([fresh]);
          setActiveTabId(fresh.id);
        }

        setToastMsg(
          `${isEdit ? 'Updated' : 'Saved'} ${saved.invoiceNo} (${formatINR(saved.grandTotal)})`
        );
        setTimeout(() => setToastMsg(''), 4000);

        if (shouldPrint) {
          onPrintInvoice(saved);
        }
      } catch (err) {
        setErrorMsg(
          err instanceof Error
            ? err.message
            : 'Failed to save bill. Please check connection and item details.'
        );
      } finally {
        setSavingBill(false);
      }
    },
    [
      savingBill,
      lines,
      selectedParty,
      createInvoice,
      updateInvoice,
      billType,
      billDate,
      taxMode,
      isTaxInclusive,
      refInvoiceNo,
      totals,
      paymentMode,
      paidNum,
      balanceDue,
      notes,
      activeTab,
      deleteParkedBill,
      tabs.length,
      onPrintInvoice,
    ]
  );

  // Global F2 shortcut for Save & Print
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'F2') {
        e.preventDefault();
        void handleSaveBill(true);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleSaveBill]);

  const handleQuickCreateCustomer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!quickCustName.trim()) return;
    if (quickCustGstin.trim() && !validateGSTIN(quickCustGstin)) {
      setErrorMsg('Invalid GSTIN format on quick party.');
      return;
    }
    const gstExtracted = extractStateFromGSTIN(quickCustGstin.trim());
    const partyStateCode = gstExtracted?.stateCode || state.business.stateCode;
    const partyStateName = gstExtracted?.stateName || state.business.stateName;
    const newId = makeSafeId('party');
    const pType = billType === 'PURCHASE' ? 'Supplier' : 'Customer';
    try {
      await saveParty({
        id: newId,
        name: quickCustName.trim().slice(0, 200),
        type: pType,
        mobile: quickCustMobile.trim().slice(0, 24),
        gstin: quickCustGstin.trim().toUpperCase().slice(0, 15),
        stateCode: partyStateCode,
        stateName: partyStateName,
        address: '',
        openingBalance: 0,
        openingBalanceType: pType === 'Supplier' ? 'Cr' : 'Dr',
        createdAt: today,
      });
      updateActiveTab((cur) => ({ ...cur, partyId: newId }));
      setQuickCustName('');
      setQuickCustMobile('');
      setQuickCustGstin('');
      setQuickCustOpen(false);
      setErrorMsg('');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to save party.');
    }
  };

  const handleStartReturnFromInvoice = (inv: Invoice) => {
    if (!isAdmin) return;
    const returnLines = inv.items.map((li) => ({ ...li, id: makeSafeId('li') }));
    const nextTab: BillTabDraft = {
      id: makeSafeId('park'),
      label: `CN ${inv.partyName.split(' ')[0]}`,
      billType: 'RETURN',
      partyId: inv.partyId,
      billDate: today,
      paymentMode: 'Credit',
      paidAmountInput: '0',
      paidManuallyEdited: false,
      isTaxInclusive: Boolean(inv.isTaxInclusive),
      refInvoiceNo: inv.invoiceNo,
      notes: `Sales Return against ${inv.invoiceNo}`,
      items: returnLines,
    };
    setTabs((prev) => [...prev, nextTab].slice(0, MAX_TABS));
    setActiveTabId(nextTab.id);
    setShowHistory(false);
  };

  const handleShareWhatsApp = (inv: Invoice) => {
    const url = buildWhatsAppBillUrl({
      phone: inv.partyMobile,
      shopName: state.business.companyName,
      invoiceNo: inv.invoiceNo,
      date: inv.date,
      partyName: inv.partyName,
      grandTotal: inv.grandTotal,
      paidAmount: inv.paidAmount,
      balanceAmount: inv.balanceAmount,
      upiId: state.business.upiId,
      isReturn: inv.type === 'RETURN',
    });
    const link = document.createElement('a');
    link.href = url;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    link.click();
  };

  const filteredHistoryInvoices = useMemo(() => {
    const q = historySearch.trim().toLowerCase();
    return state.invoices.filter((inv) => {
      if (historyTypeFilter !== 'ALL' && inv.type !== historyTypeFilter) return false;
      if (!q) return true;
      return (
        inv.invoiceNo.toLowerCase().includes(q) ||
        inv.partyName.toLowerCase().includes(q) ||
        inv.partyMobile.includes(q)
      );
    });
  }, [state.invoices, historySearch, historyTypeFilter]);

  const selectedPartyBalance =
    selectedParty && selectedParty.id !== WALKIN_ID
      ? partyBalances[selectedParty.id]
      : undefined;

  const upiPreviewUri = useMemo(
    () =>
      buildUPIUri({
        pa: state.business.upiId,
        pn: state.business.companyName,
        am: totals.grandTotal,
        tn: `Bill ${nextInvoiceNumber}`,
      }),
    [state.business.upiId, state.business.companyName, totals.grandTotal, nextInvoiceNumber]
  );

  const qtyStep = selectedItem && isDecimalUnit(selectedItem.unit) ? 'any' : '1';
  const qtyMin = selectedItem && isDecimalUnit(selectedItem.unit) ? 0.001 : 1;

  return (
    <div className="space-y-4">
      {/* Top Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="font-display text-2xl sm:text-[26px] font-bold text-slate-900 tracking-tight">
            Fast GST Billing
          </h1>
          <div className="erp-segmented flex items-center gap-1">
            <button
              type="button"
              disabled={Boolean(activeTab.editingInvoiceId)}
              onClick={() => {
                updateActiveTab((cur) => ({
                  ...cur,
                  billType: 'SALE',
                  partyId: WALKIN_ID,
                  paymentMode: 'Cash',
                  paidManuallyEdited: false,
                  items: [],
                }));
              }}
              className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-all whitespace-nowrap shrink-0 disabled:opacity-60 disabled:cursor-not-allowed ${
                billType === 'SALE'
                  ? 'bg-[#1E3A8A] text-white shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Sales Invoice
            </button>
            {isAdmin && (
              <>
                <button
                  type="button"
                  disabled={Boolean(activeTab.editingInvoiceId)}
                  onClick={() => {
                    const sup = state.parties.find(
                      (p) => p.type === 'Supplier' || p.type === 'Both'
                    );
                    updateActiveTab((cur) => ({
                      ...cur,
                      billType: 'PURCHASE',
                      partyId: sup?.id || '',
                      paymentMode: 'Credit',
                      paidManuallyEdited: false,
                      items: [],
                    }));
                  }}
                  className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-all whitespace-nowrap shrink-0 disabled:opacity-60 disabled:cursor-not-allowed ${
                    billType === 'PURCHASE'
                      ? 'bg-[#1E3A8A] text-white shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Purchase Entry
                </button>
                <button
                  type="button"
                  disabled={Boolean(activeTab.editingInvoiceId)}
                  onClick={() => {
                    updateActiveTab((cur) => ({
                      ...cur,
                      billType: 'RETURN',
                      partyId: WALKIN_ID,
                      paymentMode: 'Cash',
                      paidManuallyEdited: false,
                      items: [],
                    }));
                  }}
                  className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-all whitespace-nowrap shrink-0 disabled:opacity-60 disabled:cursor-not-allowed ${
                    billType === 'RETURN'
                      ? 'bg-amber-700 text-white shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Sales Return / CN
                </button>
              </>
            )}
          </div>
        </div>

        <div className="flex items-center gap-2.5">
          {toastMsg && (
            <span className="flex items-center gap-1.5 text-xs font-semibold text-emerald-800 bg-emerald-50 border border-emerald-200 px-3 py-2 rounded-xl">
              <Check className="w-3.5 h-3.5 text-emerald-700" />
              {toastMsg}
            </span>
          )}
          <button
            type="button"
            onClick={() => setShowHistory(!showHistory)}
            className="flex items-center gap-1.5 px-3.5 py-2 text-xs erp-btn-secondary whitespace-nowrap shrink-0"
          >
            <History className="w-4 h-4 text-slate-500" />
            {showHistory ? 'Back to Billing' : `Saved Bills (${state.invoices.length})`}
          </button>
        </div>
      </div>

      {/* Multi-Tab Hold / Park Customer Strip */}
      {!showHistory && (
        <div className="erp-card p-2 flex items-center gap-1.5 overflow-x-auto">
          {tabs.map((tab, idx) => {
            const isActive = tab.id === activeTab.id;
            const tabTotal = Math.round(
              tab.items.reduce((s, l) => s + l.totalAmount, 0)
            );
            const tabParty =
              tab.partyId && tab.partyId !== WALKIN_ID
                ? state.parties.find((p) => p.id === tab.partyId)?.name
                : null;
            const displayLabel = tab.editingInvoiceNo
              ? `Edit ${tab.editingInvoiceNo}`
              : tabParty
                ? tabParty.split(' ').slice(0, 2).join(' ')
                : `Cust #${idx + 1}`;

            return (
              <div
                key={tab.id}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs border transition-all shrink-0 ${
                  isActive
                    ? 'bg-[#1E3A8A] text-white border-[#1E3A8A] shadow-xs'
                    : 'bg-slate-50/90 text-slate-700 border-slate-200/80 hover:bg-slate-100'
                }`}
              >
                <button
                  type="button"
                  onClick={() => {
                    setActiveTabId(tab.id);
                    setErrorMsg('');
                  }}
                  className="flex items-center gap-2 whitespace-nowrap"
                >
                  <span className="font-semibold">{displayLabel}</span>
                  <span
                    className={`font-mono tabular-nums ${
                      isActive ? 'text-blue-100' : 'text-slate-500'
                    }`}
                  >
                    {tab.items.length}it · ₹{tabTotal}
                  </span>
                </button>
                {tabs.length > 1 && (
                  <button
                    type="button"
                    onClick={() => void handleCloseTab(tab.id)}
                    className={`p-0.5 rounded-md ${
                      isActive
                        ? 'text-blue-200 hover:text-white hover:bg-white/15'
                        : 'text-slate-400 hover:text-red-600'
                    }`}
                    title="Discard customer tab"
                  >
                    <X className="w-3 h-3" />
                  </button>
                )}
              </div>
            );
          })}

          <button
            type="button"
            onClick={() => void handleParkAndNewCustomer()}
            className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-[#1E3A8A] bg-blue-50/90 hover:bg-blue-100 border border-blue-200/80 rounded-xl transition-colors whitespace-nowrap shrink-0 ml-auto"
          >
            <PauseCircle className="w-3.5 h-3.5" />
            Hold &amp; Next Customer ({tabs.length}/{MAX_TABS})
          </button>
        </div>
      )}

      {showHistory ? (
        <div className="erp-card overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200/80 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-base font-semibold text-slate-900">
                Saved Invoices &amp; Vouchers
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Print A4/80mm bills, share via WhatsApp, or create sales returns
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2.5">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={historySearch}
                  onChange={(e) => setHistorySearch(e.target.value)}
                  placeholder="Search bill no or party..."
                  className="pl-8 pr-3 py-2 text-xs erp-input"
                />
              </div>
              <div className="erp-segmented flex items-center gap-1 text-xs">
                {(['ALL', 'SALE', 'PURCHASE', 'RETURN'] as const).map((t) => (
                  <button
                    key={t}
                    type="button"
                    onClick={() => setHistoryTypeFilter(t)}
                    className={`px-2.5 py-1 rounded-lg font-medium transition-all ${
                      historyTypeFilter === t
                        ? 'bg-white text-slate-900 shadow-xs font-semibold'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {t === 'ALL' ? 'All' : t === 'SALE' ? 'Sales' : t === 'PURCHASE' ? 'Purchase' : 'Returns'}
                  </button>
                ))}
              </div>
            </div>
          </div>
          {filteredHistoryInvoices.length === 0 ? (
            <div className="p-12 text-center text-slate-500 text-sm">
              No matching bills found.
            </div>
          ) : (
            <>
              {/* Mobile Cards */}
              <div className="md:hidden divide-y divide-slate-100">
                {filteredHistoryInvoices.map((inv) => (
                  <div key={inv.id} className="p-4 space-y-2.5">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-xs font-bold text-[#1E3A8A]">
                            {inv.invoiceNo}
                          </span>
                          <span className="text-[11px] font-medium text-slate-500">
                            {inv.type === 'SALE'
                              ? 'Sale'
                              : inv.type === 'RETURN'
                                ? 'Credit Note'
                                : 'Purchase'}
                          </span>
                        </div>
                        <div className="font-semibold text-sm text-slate-900 truncate mt-0.5">
                          {inv.partyName}
                        </div>
                        <div className="text-[11px] font-mono text-slate-500 mt-0.5">
                          {formatDateIN(inv.date)} · GST {formatINR(inv.cgstTotal + inv.sgstTotal + inv.igstTotal)}
                        </div>
                      </div>
                      <div className="text-right shrink-0">
                        <div className="font-mono text-sm font-bold text-slate-900 tabular-nums">
                          {formatINR(inv.grandTotal)}
                        </div>
                        {inv.balanceAmount > 0.01 && (
                          <div className="text-[11px] font-mono font-medium text-amber-700 tabular-nums">
                            Due {formatINR(inv.balanceAmount)}
                          </div>
                        )}
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center justify-end gap-1.5 pt-1">
                      <button
                        type="button"
                        onClick={() => onPrintInvoice(inv)}
                        className="erp-action-btn min-h-[38px] text-[#1E3A8A] bg-blue-50/70 hover:bg-blue-100"
                      >
                        <Printer className="w-3.5 h-3.5" />
                        Print
                      </button>
                      <button
                        type="button"
                        onClick={() => handleShareWhatsApp(inv)}
                        className="erp-action-btn min-h-[38px] text-emerald-700 bg-emerald-50/70 hover:bg-emerald-100"
                      >
                        <MessageCircle className="w-3.5 h-3.5" />
                        WhatsApp
                      </button>
                      {isAdmin && inv.type === 'SALE' && (
                        <button
                          type="button"
                          onClick={() => handleStartReturnFromInvoice(inv)}
                          className="erp-action-btn min-h-[38px] text-amber-700 bg-amber-50/70 hover:bg-amber-100"
                        >
                          <RotateCcw className="w-3.5 h-3.5" />
                          Return
                        </button>
                      )}
                      {isAdmin && (
                        <>
                          <button
                            type="button"
                            onClick={() => loadInvoiceForEdit(inv)}
                            className="erp-action-btn min-h-[38px] text-slate-700 bg-slate-100 hover:bg-slate-200"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                            Edit
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteInv(inv)}
                            className="erp-action-btn min-h-[38px] text-red-700 bg-red-50 hover:bg-red-100"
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
                      <th className="erp-table-th">Supply</th>
                      <th className="erp-table-th text-right">Taxable</th>
                      <th className="erp-table-th text-right">GST</th>
                      <th className="erp-table-th text-right">Grand Total</th>
                      <th className="erp-table-th text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-sm">
                    {filteredHistoryInvoices.map((inv) => (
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
                        <td className="py-3 px-4 font-mono text-xs text-slate-600 tabular-nums whitespace-nowrap">
                          {formatDateIN(inv.date)}
                        </td>
                        <td className="py-3 px-4 font-medium text-slate-800 max-w-[220px] truncate">
                          {inv.partyName}
                        </td>
                        <td className="py-3 px-4 text-xs text-slate-600 whitespace-nowrap">
                          {inv.taxMode === 'CGST_SGST' ? 'CGST+SGST' : 'IGST'}
                        </td>
                        <td className="py-3 px-4 text-right font-mono text-xs tabular-nums">
                          {formatINR(inv.taxableTotal)}
                        </td>
                        <td className="py-3 px-4 text-right font-mono text-xs tabular-nums">
                          {formatINR(inv.cgstTotal + inv.sgstTotal + inv.igstTotal)}
                        </td>
                        <td className="py-3 px-4 text-right font-mono font-semibold text-slate-900 tabular-nums">
                          {formatINR(inv.grandTotal)}
                        </td>
                        <td className="py-3 px-4 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => onPrintInvoice(inv)}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-[#1E3A8A] hover:bg-blue-50 rounded-lg transition-colors"
                            >
                              <Printer className="w-3.5 h-3.5" />
                              Print
                            </button>
                            <button
                              type="button"
                              onClick={() => handleShareWhatsApp(inv)}
                              className="p-1.5 text-emerald-700 hover:bg-emerald-50 rounded-lg transition-colors"
                              title="Share bill on WhatsApp"
                            >
                              <MessageCircle className="w-3.5 h-3.5" />
                            </button>
                            {isAdmin && inv.type === 'SALE' && (
                              <button
                                type="button"
                                onClick={() => handleStartReturnFromInvoice(inv)}
                                className="p-1.5 text-amber-700 hover:bg-amber-50 rounded-lg transition-colors"
                                title="Create Sales Return / Credit Note"
                              >
                                <RotateCcw className="w-3.5 h-3.5" />
                              </button>
                            )}
                            {isAdmin && (
                              <>
                                <button
                                  type="button"
                                  onClick={() => loadInvoiceForEdit(inv)}
                                  className="p-1.5 text-slate-500 hover:text-[#1E3A8A] hover:bg-blue-50 rounded-lg transition-colors"
                                  title="Edit voucher"
                                >
                                  <Pencil className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteInv(inv)}
                                  className="p-1.5 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors"
                                  title="Delete voucher and reverse stock"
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
      ) : (
        <>
          {activeTab.editingInvoiceId && (
            <div className="flex flex-wrap items-center justify-between gap-3 bg-blue-50/90 border border-blue-200 text-blue-950 rounded-2xl px-4 py-3 text-xs sm:text-sm">
              <div className="flex items-center gap-2">
                <Pencil className="w-4 h-4 text-[#1E3A8A] shrink-0" />
                <span>
                  Editing voucher <strong className="font-mono">{activeTab.editingInvoiceNo}</strong> — saving updates items, reverses/reapplies stock, and adjusts party Khata.
                </span>
              </div>
              <button
                type="button"
                onClick={() => void handleCloseTab(activeTab.id)}
                className="px-3 py-1.5 text-xs font-semibold text-[#1E3A8A] bg-white border border-blue-200 hover:bg-blue-100 rounded-xl transition-colors"
              >
                Cancel Edit
              </button>
            </div>
          )}

          {/* Invoice Header Card */}
          <div className="erp-card p-4 sm:p-5 grid grid-cols-1 md:grid-cols-12 gap-4 items-end">
            <div className="md:col-span-2">
              <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-500 mb-1.5">
                {billType === 'SALE'
                  ? 'Invoice No'
                  : billType === 'RETURN'
                    ? 'Credit Note No'
                    : 'Purchase No'}
              </label>
              <div className="px-3.5 py-2.5 text-sm font-mono font-bold text-[#1E3A8A] bg-slate-50 border border-slate-200 rounded-xl">
                {nextInvoiceNumber}
              </div>
            </div>

            <div className="md:col-span-2">
              <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-500 mb-1.5">
                Bill Date
              </label>
              <input
                type="date"
                value={billDate}
                onChange={(e) =>
                  updateActiveTab((cur) => ({ ...cur, billDate: e.target.value }))
                }
                className="w-full px-3 py-2.5 text-sm font-mono erp-input"
              />
            </div>

            <div className="md:col-span-5">
              <div className="flex items-center justify-between mb-1.5">
                <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                  {billType === 'PURCHASE' ? 'Supplier Name *' : 'Customer / Party Name'}
                </label>
                <button
                  type="button"
                  onClick={() => setQuickCustOpen(true)}
                  className="text-[11px] font-semibold text-[#1E3A8A] hover:underline flex items-center gap-1"
                >
                  <UserPlus className="w-3 h-3" />
                  {billType === 'PURCHASE' ? 'Quick Add Supplier' : 'Quick Add Customer'}
                </button>
              </div>
              <select
                value={partyId}
                onChange={(e) =>
                  updateActiveTab((cur) => ({ ...cur, partyId: e.target.value }))
                }
                className="w-full px-3.5 py-2.5 text-sm erp-input"
              >
                {billType !== 'PURCHASE' ? (
                  <option value={WALKIN_ID}>Walk-in Cash Customer (Counter Retail)</option>
                ) : (
                  <option value="">-- Select Supplier --</option>
                )}
                {availableParties.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} {p.gstin ? `(${p.gstin})` : '(Unregistered)'}
                  </option>
                ))}
              </select>
            </div>

            <div className="md:col-span-3 flex flex-col justify-end text-xs space-y-1.5 bg-slate-50/80 border border-slate-200/75 rounded-xl px-3.5 py-2.5">
              <div className="flex items-center justify-between text-slate-600">
                <span>Supply</span>
                <span className="font-semibold text-[#1E3A8A] truncate ml-2">
                  {selectedParty?.stateName || state.business.stateName} ·{' '}
                  {taxMode === 'CGST_SGST' ? 'CGST+SGST' : 'IGST'}
                </span>
              </div>
              <div className="flex items-center justify-between text-slate-600">
                <span>Khata Balance</span>
                <span className="font-mono font-semibold tabular-nums text-slate-900">
                  {selectedPartyBalance && selectedPartyBalance.amount > 0.01
                    ? `${formatINR(selectedPartyBalance.amount)} ${selectedPartyBalance.type}`
                    : '₹0.00'}
                </span>
              </div>
            </div>

            {billType === 'RETURN' && (
              <div className="md:col-span-12 pt-3 border-t border-slate-100 flex flex-wrap items-center gap-3">
                <label className="text-xs font-semibold text-amber-800">
                  Original Invoice Ref (Optional):
                </label>
                <input
                  type="text"
                  maxLength={64}
                  value={refInvoiceNo}
                  onChange={(e) =>
                    updateActiveTab((cur) => ({ ...cur, refInvoiceNo: e.target.value }))
                  }
                  placeholder="e.g. INV-0012"
                  className="px-3 py-1.5 text-xs font-mono erp-input border-amber-300"
                />
                <span className="text-[11px] text-slate-500">
                  Sales Return adds units back into batch stock &amp; reduces customer Udhaar.
                </span>
              </div>
            )}
          </div>

          {/* Fast Keyboard Item Entry Bar */}
          <div className="erp-card p-4 sm:p-5 space-y-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-semibold text-slate-700">
                Quick Item Entry · Enter moves next · F2 Saves &amp; Prints
              </span>

              <div className="flex flex-wrap items-center gap-4">
                <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={isTaxInclusive}
                    onChange={(e) =>
                      updateActiveTab((cur) => ({
                        ...cur,
                        isTaxInclusive: e.target.checked,
                      }))
                    }
                    className="rounded border-slate-300 text-[#1E3A8A]"
                  />
                  Rates are Tax-Inclusive (MRP Billing)
                </label>

                {selectedItem?.defaultScheme && (
                  <button
                    type="button"
                    onClick={applyTenPlusOneScheme}
                    className="text-xs font-semibold text-[#1E3A8A] hover:underline"
                  >
                    Apply Scheme ({selectedItem.defaultScheme})
                  </button>
                )}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-end">
              <div ref={searchBoxRef} className="sm:col-span-4 relative">
                <label className="block text-[11px] font-medium text-slate-500 mb-1">
                  Search Item / Barcode / HSN
                </label>
                <div className="flex gap-1.5">
                  <div className="relative flex-1">
                    <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      ref={itemSearchRef}
                      type="text"
                      autoFocus
                      value={itemQuery}
                      onFocus={() => setDropdownOpen(true)}
                      onChange={(e) => {
                        setItemQuery(e.target.value);
                        setSelectedItem(null);
                        setDropdownOpen(true);
                        setHighlightIdx(0);
                      }}
                      onKeyDown={(e) => {
                        if (e.key === 'ArrowDown') {
                          e.preventDefault();
                          setDropdownOpen(true);
                          setHighlightIdx((i) => Math.min(searchResults.length - 1, i + 1));
                        } else if (e.key === 'ArrowUp') {
                          e.preventDefault();
                          setHighlightIdx((i) => Math.max(0, i - 1));
                        } else if (e.key === 'Enter') {
                          e.preventDefault();
                          const exactBarcode = state.items.find(
                            (it) => it.barcode && it.barcode === itemQuery.trim()
                          );
                          if (exactBarcode) {
                            handleSelectItem(exactBarcode);
                          } else if (dropdownOpen && searchResults[highlightIdx]) {
                            handleSelectItem(searchResults[highlightIdx]);
                          } else if (selectedItem) {
                            qtyRef.current?.focus();
                          }
                        } else if (e.key === 'Escape') {
                          setDropdownOpen(false);
                        }
                      }}
                      placeholder={
                        state.items.length === 0
                          ? 'No items yet — add items in Item Master first'
                          : 'Type product name or scan barcode...'
                      }
                      className="w-full pl-9 pr-3 py-2 text-sm erp-input"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() => setScannerOpen(true)}
                    title="Scan barcode with camera"
                    className="px-3 py-2 erp-btn-secondary shrink-0"
                  >
                    <ScanBarcode className="w-4 h-4 text-[#1E3A8A]" />
                  </button>
                </div>

                {dropdownOpen && searchResults.length > 0 && (
                  <div className="absolute left-0 right-0 top-full mt-1.5 z-30 bg-white border border-slate-200 rounded-xl shadow-xl max-h-68 overflow-y-auto divide-y divide-slate-100">
                    {searchResults.map((it, idx) => {
                      const totalStock = it.batches.reduce((s, b) => s + b.stockQty, 0);
                      const firstB = pickBestBatch(it);
                      return (
                        <button
                          key={it.id}
                          type="button"
                          onMouseDown={(ev) => {
                            ev.preventDefault();
                            handleSelectItem(it);
                          }}
                          className={`w-full text-left px-3.5 py-2.5 text-xs flex items-center justify-between gap-2.5 transition-colors ${
                            idx === highlightIdx ? 'bg-blue-50/90' : 'hover:bg-slate-50'
                          }`}
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            {it.imageUrl ? (
                              <img
                                src={it.imageUrl}
                                alt={it.name}
                                className="w-9 h-9 rounded-lg object-cover border border-slate-200 shrink-0"
                              />
                            ) : (
                              <div className="w-9 h-9 rounded-lg bg-slate-100 flex items-center justify-center text-slate-400 shrink-0">
                                <Package className="w-4 h-4" />
                              </div>
                            )}
                            <div className="min-w-0">
                              <div className="font-semibold text-slate-900 truncate">{it.name}</div>
                              <div className="text-slate-500 font-mono text-[11px]">
                                HSN {it.hsn} · GST {it.gstRate}% · MRP ₹{firstB?.mrp ?? 0}
                              </div>
                            </div>
                          </div>
                          <div className="text-right shrink-0 font-mono">
                            <div className="font-semibold text-slate-900">
                              ₹{billType === 'PURCHASE' ? firstB?.purchaseRate : firstB?.saleRate}
                            </div>
                            <div
                              className={`text-[11px] font-medium ${
                                totalStock <= it.minStock ? 'text-red-600' : 'text-emerald-700'
                              }`}
                            >
                              Stk: {totalStock}
                            </div>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              <div className="sm:col-span-2">
                <label className="block text-[11px] font-medium text-slate-500 mb-1">
                  Batch / Expiry
                </label>
                <select
                  ref={batchSelectRef}
                  disabled={!selectedItem}
                  value={selectedBatchId}
                  onChange={(e) => handleBatchChange(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      qtyRef.current?.focus();
                      qtyRef.current?.select();
                    }
                  }}
                  className="w-full px-2.5 py-2 text-xs font-mono erp-input disabled:bg-slate-100"
                >
                  {selectedItem ? (
                    <>
                      {selectedItem.batches.map((b) => (
                        <option key={b.id} value={b.id}>
                          {b.batchNo} · {formatExpiryMY(b.expiryDate)} (Stk {b.stockQty})
                        </option>
                      ))}
                      {billType === 'PURCHASE' && (
                        <option value="__NEW_BATCH__">+ Create New Batch</option>
                      )}
                    </>
                  ) : (
                    <option value="">Select item</option>
                  )}
                </select>
              </div>

              <div className="sm:col-span-1">
                <label className="block text-[11px] font-medium text-slate-500 mb-1">Qty</label>
                <input
                  ref={qtyRef}
                  type="number"
                  min={qtyMin}
                  step={qtyStep}
                  value={entryQty}
                  onChange={(e) => setEntryQty(Number(e.target.value))}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      freeRef.current?.focus();
                      freeRef.current?.select();
                    }
                  }}
                  className="w-full px-2.5 py-2 text-sm font-mono tabular-nums erp-input"
                />
              </div>

              <div className="sm:col-span-1">
                <label className="block text-[11px] font-medium text-slate-500 mb-1">Free</label>
                <input
                  ref={freeRef}
                  type="number"
                  min={0}
                  step={qtyStep}
                  value={entryFreeQty}
                  onChange={(e) => setEntryFreeQty(Number(e.target.value))}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      rateRef.current?.focus();
                      rateRef.current?.select();
                    }
                  }}
                  className="w-full px-2.5 py-2 text-sm font-mono tabular-nums erp-input"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="block text-[11px] font-medium text-slate-500 mb-1">
                  Rate (₹)
                </label>
                <input
                  ref={rateRef}
                  type="number"
                  min={0}
                  step="0.01"
                  value={entryRate}
                  onChange={(e) => setEntryRate(Number(e.target.value))}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      discRef.current?.focus();
                      discRef.current?.select();
                    }
                  }}
                  className="w-full px-3 py-2 text-sm font-mono tabular-nums erp-input"
                />
              </div>

              <div className="sm:col-span-1">
                <label className="block text-[11px] font-medium text-slate-500 mb-1">
                  Disc %
                </label>
                <input
                  ref={discRef}
                  type="number"
                  min={0}
                  max={100}
                  step="0.5"
                  value={entryDisc}
                  onChange={(e) => setEntryDisc(Number(e.target.value))}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleAddLine();
                    }
                  }}
                  className="w-full px-2.5 py-2 text-sm font-mono tabular-nums erp-input"
                />
              </div>

              <div className="sm:col-span-1">
                <button
                  type="button"
                  onClick={handleAddLine}
                  className="w-full flex items-center justify-center gap-1 py-2 px-3 text-sm erp-btn-primary whitespace-nowrap"
                >
                  <Plus className="w-4 h-4" />
                  Add
                </button>
              </div>
            </div>

            {billType === 'PURCHASE' && selectedItem && selectedBatchId === '__NEW_BATCH__' && (
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 bg-blue-50/70 border border-blue-200 rounded-xl p-3.5 text-xs">
                <div>
                  <label className="block font-medium text-slate-700 mb-1">New Batch No *</label>
                  <input
                    type="text"
                    maxLength={64}
                    value={newBatchNo}
                    onChange={(e) => setNewBatchNo(e.target.value)}
                    placeholder="e.g. B26A02"
                    className="w-full px-3 py-2 font-mono uppercase erp-input"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Expiry Date *</label>
                  <input
                    type="date"
                    value={newBatchExpiry}
                    onChange={(e) => setNewBatchExpiry(e.target.value)}
                    className="w-full px-3 py-2 font-mono erp-input"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Batch MRP (₹)</label>
                  <input
                    type="number"
                    min={0}
                    step="0.01"
                    value={newBatchMrp}
                    onChange={(e) => setNewBatchMrp(Number(e.target.value))}
                    className="w-full px-3 py-2 font-mono erp-input"
                  />
                </div>
              </div>
            )}

            {entryWarnings.length > 0 && (
              <div className="flex items-center gap-2 text-xs text-amber-900 bg-amber-50 border border-amber-200 rounded-xl px-3.5 py-2.5">
                <AlertCircle className="w-4 h-4 shrink-0 text-amber-600" />
                <span>{entryWarnings.join(' ')}</span>
              </div>
            )}

            {errorMsg && (
              <div className="flex items-center gap-2 text-xs text-red-800 bg-red-50 border border-red-200 rounded-xl px-3.5 py-2.5">
                <AlertCircle className="w-4 h-4 shrink-0 text-red-600" />
                {errorMsg}
              </div>
            )}
          </div>

          {/* Line Items Grid */}
          <div className="erp-card overflow-hidden">
            {/* Mobile Line Items Cards */}
            <div className="md:hidden divide-y divide-slate-100">
              {lines.length === 0 ? (
                <div className="py-10 px-4 text-center text-slate-400 text-sm">
                  No items added in this customer tab yet. Search an item above to start billing.
                </div>
              ) : (
                lines.map((li, idx) => {
                  const dec = isDecimalUnit(li.unit);
                  return (
                    <div key={li.id} className="p-3.5 space-y-2.5">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="font-semibold text-sm text-slate-900 truncate">
                            {idx + 1}. {li.itemName}
                          </div>
                          <div className="text-[11px] font-mono text-slate-500">
                            {li.batchNo} · Exp {formatExpiryMY(li.expiryDate)} · GST {li.gstRate}%
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            updateActiveTab((cur) => ({
                              ...cur,
                              items: cur.items.filter((x) => x.id !== li.id),
                            }))
                          }
                          className="p-1.5 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-lg shrink-0"
                          title="Remove item"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                      <div className="grid grid-cols-3 gap-2 text-xs">
                        <div>
                          <span className="block text-[10px] font-medium text-slate-500 mb-0.5">Qty</span>
                          <input
                            type="number"
                            min={dec ? 0.001 : 1}
                            step={dec ? 'any' : '1'}
                            value={li.qty}
                            onChange={(e) =>
                              updateExistingLine(li.id, { qty: Number(e.target.value) })
                            }
                            className="erp-input py-1.5 px-2 font-mono text-xs tabular-nums"
                          />
                        </div>
                        <div>
                          <span className="block text-[10px] font-medium text-slate-500 mb-0.5">Rate (₹)</span>
                          <input
                            type="number"
                            min={0}
                            step="0.01"
                            value={li.rate}
                            onChange={(e) =>
                              updateExistingLine(li.id, { rate: Number(e.target.value) })
                            }
                            className="erp-input py-1.5 px-2 font-mono text-xs tabular-nums"
                          />
                        </div>
                        <div>
                          <span className="block text-[10px] font-medium text-slate-500 mb-0.5">Disc %</span>
                          <input
                            type="number"
                            min={0}
                            max={100}
                            step="0.5"
                            value={li.discountPct}
                            onChange={(e) =>
                              updateExistingLine(li.id, { discountPct: Number(e.target.value) })
                            }
                            className="erp-input py-1.5 px-2 font-mono text-xs tabular-nums"
                          />
                        </div>
                      </div>
                      <div className="flex items-center justify-between text-xs pt-0.5">
                        <span className="text-slate-500 font-mono">
                          Tax: {formatINR(li.cgstAmount + li.sgstAmount + li.igstAmount)}
                        </span>
                        <span className="font-mono font-bold text-slate-900 tabular-nums">
                          {formatINR(li.totalAmount)}
                        </span>
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr>
                    <th className="erp-table-th w-8">#</th>
                    <th className="erp-table-th">Item &amp; HSN</th>
                    <th className="erp-table-th">Batch / Exp</th>
                    <th className="erp-table-th text-right">Qty</th>
                    <th className="erp-table-th text-right">Free</th>
                    <th className="erp-table-th text-right">Rate</th>
                    <th className="erp-table-th text-right">Disc%</th>
                    <th className="erp-table-th text-right">Taxable</th>
                    <th className="erp-table-th text-right">
                      {taxMode === 'CGST_SGST' ? 'CGST+SGST' : 'IGST'}
                    </th>
                    <th className="erp-table-th text-right">Total</th>
                    <th className="erp-table-th w-10"></th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-sm">
                  {lines.length === 0 ? (
                    <tr>
                      <td colSpan={11} className="py-12 px-4 text-center text-slate-400 text-sm">
                        No items added in this customer tab yet. Search an item above to start billing.
                      </td>
                    </tr>
                  ) : (
                    lines.map((li, idx) => {
                      const dec = isDecimalUnit(li.unit);
                      return (
                        <tr key={li.id} className="hover:bg-slate-50/80 transition-colors">
                          <td className="py-2.5 px-3 text-xs font-mono text-slate-400 tabular-nums">
                            {idx + 1}
                          </td>
                          <td className="py-2.5 px-3 max-w-[240px]">
                            <div className="font-medium text-slate-900 truncate">{li.itemName}</div>
                            <div className="text-[11px] font-mono text-slate-500">
                              HSN {li.hsn} · GST {li.gstRate}% · MRP ₹{li.mrp}
                            </div>
                          </td>
                          <td className="py-2.5 px-3 font-mono text-xs text-slate-700 whitespace-nowrap">
                            {li.batchNo} · {formatExpiryMY(li.expiryDate)}
                          </td>
                          <td className="py-2.5 px-3 text-right">
                            <input
                              type="number"
                              min={dec ? 0.001 : 1}
                              step={dec ? 'any' : '1'}
                              value={li.qty}
                              onChange={(e) =>
                                updateExistingLine(li.id, { qty: Number(e.target.value) })
                              }
                              className="w-16 px-2 py-1 text-right font-mono text-xs tabular-nums erp-input"
                            />
                          </td>
                          <td className="py-2.5 px-3 text-right">
                            <input
                              type="number"
                              min={0}
                              step={dec ? 'any' : '1'}
                              value={li.freeQty}
                              onChange={(e) =>
                                updateExistingLine(li.id, { freeQty: Number(e.target.value) })
                              }
                              className="w-14 px-2 py-1 text-right font-mono text-xs tabular-nums erp-input"
                            />
                          </td>
                          <td className="py-2.5 px-3 text-right">
                            <input
                              type="number"
                              min={0}
                              step="0.01"
                              value={li.rate}
                              onChange={(e) =>
                                updateExistingLine(li.id, { rate: Number(e.target.value) })
                              }
                              className="w-22 px-2 py-1 text-right font-mono text-xs tabular-nums erp-input"
                            />
                          </td>
                          <td className="py-2.5 px-3 text-right">
                            <input
                              type="number"
                              min={0}
                              max={100}
                              step="0.5"
                              value={li.discountPct}
                              onChange={(e) =>
                                updateExistingLine(li.id, { discountPct: Number(e.target.value) })
                              }
                              className="w-14 px-2 py-1 text-right font-mono text-xs tabular-nums erp-input"
                            />
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono text-xs tabular-nums text-slate-700 whitespace-nowrap">
                            {formatNumberIN(li.taxableAmount)}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono text-xs tabular-nums text-slate-600 whitespace-nowrap">
                            {formatNumberIN(li.cgstAmount + li.sgstAmount + li.igstAmount)}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono text-xs font-semibold tabular-nums text-slate-900 whitespace-nowrap">
                            {formatNumberIN(li.totalAmount)}
                          </td>
                          <td className="py-2.5 px-2 text-center">
                            <button
                              type="button"
                              onClick={() =>
                                updateActiveTab((cur) => ({
                                  ...cur,
                                  items: cur.items.filter((x) => x.id !== li.id),
                                }))
                              }
                              className="p-1.5 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* Settlement & Totals Footer */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
            <div className="lg:col-span-7 erp-card p-5 flex flex-col justify-between gap-4">
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-slate-700">Payment Mode</span>
                  <div className="erp-segmented flex flex-wrap items-center gap-1">
                    {(['Cash', 'UPI', 'Credit', 'Bank'] as PaymentMode[]).map((mode) => (
                      <button
                        key={mode}
                        type="button"
                        onClick={() =>
                          updateActiveTab((cur) => ({
                            ...cur,
                            paymentMode: mode,
                            paidManuallyEdited: false,
                          }))
                        }
                        className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-all whitespace-nowrap shrink-0 ${
                          paymentMode === mode
                            ? 'bg-white text-[#1E3A8A] shadow-xs font-semibold'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        {mode === 'Credit' ? 'Credit (Udhaar)' : mode}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 items-start">
                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1.5">
                      {billType === 'RETURN' ? 'Amount Refunded Now (₹)' : 'Amount Paid Now (₹)'}
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={totals.grandTotal}
                      step="0.01"
                      value={paidAmountInput}
                      onChange={(e) =>
                        updateActiveTab((cur) => ({
                          ...cur,
                          paidManuallyEdited: true,
                          paidAmountInput: e.target.value,
                        }))
                      }
                      className="w-full px-3.5 py-2.5 text-sm font-mono font-bold tabular-nums erp-input"
                    />
                    <div className="text-xs text-slate-500 mt-1.5">
                      Balance to Khata:{' '}
                      <span className="font-mono font-semibold text-amber-700">
                        {formatINR(balanceDue)}
                      </span>
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1.5">
                      Invoice Remarks / Transport Note
                    </label>
                    <input
                      type="text"
                      maxLength={300}
                      value={notes}
                      onChange={(e) =>
                        updateActiveTab((cur) => ({ ...cur, notes: e.target.value }))
                      }
                      placeholder="Optional note or LR number"
                      className="w-full px-3.5 py-2.5 text-sm erp-input"
                    />
                  </div>
                </div>
              </div>

              {paymentMode === 'UPI' && billType === 'SALE' && totals.grandTotal > 0 && (
                <div className="flex items-center gap-3.5 pt-3 border-t border-slate-100">
                  {upiPreviewUri ? (
                    <div className="flex items-center gap-3.5 bg-slate-50/90 border border-slate-200/80 rounded-xl px-3.5 py-2.5 w-full">
                      <UPIQRCode value={upiPreviewUri} size={64} />
                      <div className="text-xs">
                        <div className="font-semibold text-slate-900">
                          Instant UPI QR · {formatINR(totals.grandTotal)}
                        </div>
                        <div className="font-mono text-slate-500 mt-0.5">{state.business.upiId}</div>
                      </div>
                    </div>
                  ) : (
                    <div className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-xl px-3.5 py-2.5 w-full">
                      Configure your UPI ID in Settings to generate live UPI payment QR codes.
                    </div>
                  )}
                </div>
              )}
            </div>

            <div className="lg:col-span-5 erp-card p-5 flex flex-col justify-between gap-4">
              <div className="space-y-2 text-sm">
                <div className="flex justify-between text-slate-600">
                  <span>Taxable Subtotal</span>
                  <span className="font-mono tabular-nums">{formatINR(totals.taxableTotal)}</span>
                </div>
                {totals.totalDiscount > 0 && (
                  <div className="flex justify-between text-emerald-700 text-xs font-medium">
                    <span>Discount Saved</span>
                    <span className="font-mono tabular-nums">
                      -{formatINR(totals.totalDiscount)}
                    </span>
                  </div>
                )}
                {taxMode === 'CGST_SGST' ? (
                  <>
                    <div className="flex justify-between text-slate-600 text-xs">
                      <span>CGST</span>
                      <span className="font-mono tabular-nums">{formatINR(totals.cgstTotal)}</span>
                    </div>
                    <div className="flex justify-between text-slate-600 text-xs">
                      <span>SGST</span>
                      <span className="font-mono tabular-nums">{formatINR(totals.sgstTotal)}</span>
                    </div>
                  </>
                ) : (
                  <div className="flex justify-between text-slate-600 text-xs">
                    <span>IGST</span>
                    <span className="font-mono tabular-nums">{formatINR(totals.igstTotal)}</span>
                  </div>
                )}
                <div className="flex justify-between text-slate-400 text-xs">
                  <span>Round Off</span>
                  <span className="font-mono tabular-nums">
                    {totals.roundOff >= 0 ? '+' : ''}
                    {totals.roundOff.toFixed(2)}
                  </span>
                </div>

                <div className="flex justify-between items-center bg-[#0F1B44] text-white rounded-xl px-4 py-3 mt-2">
                  <span className="font-display font-semibold text-sm text-blue-100">
                    {billType === 'RETURN' ? 'Credit Note Total' : 'Grand Total'}
                  </span>
                  <span className="font-mono font-bold text-2xl text-white tabular-nums">
                    {formatINR(totals.grandTotal)}
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  disabled={savingBill}
                  onClick={() => void handleSaveBill(false)}
                  className="py-2.5 px-4 text-sm erp-btn-secondary whitespace-nowrap"
                >
                  {activeTab.editingInvoiceId ? 'Update Only' : 'Save Only'}
                </button>
                <button
                  type="button"
                  disabled={savingBill}
                  onClick={() => void handleSaveBill(true)}
                  className="flex items-center justify-center gap-2 py-2.5 px-4 text-sm erp-btn-primary whitespace-nowrap"
                >
                  <Printer className="w-4 h-4" />
                  {savingBill
                    ? 'Saving...'
                    : activeTab.editingInvoiceId
                      ? 'Update & Print (F2)'
                      : 'Save & Print (F2)'}
                </button>
              </div>
            </div>
          </div>
        </>
      )}

      {/* Camera Barcode Scanner */}
      <BarcodeScannerModal
        open={scannerOpen}
        onClose={() => setScannerOpen(false)}
        onDetected={handleBarcodeDetected}
      />

      {/* Quick Party Modal */}
      {quickCustOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/55 backdrop-blur-xs p-4">
          <div className="bg-white border border-slate-200 rounded-2xl shadow-2xl w-full max-w-md overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200/80 bg-slate-50/70 flex items-center justify-between">
              <h3 className="font-display font-semibold text-slate-900">
                {billType === 'PURCHASE' ? 'Quick Add Supplier' : 'Quick Add Customer'}
              </h3>
              <button
                type="button"
                onClick={() => setQuickCustOpen(false)}
                className="p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-200/60 rounded-lg transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleQuickCreateCustomer} className="p-5 space-y-3.5">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  {billType === 'PURCHASE' ? 'Supplier / Firm Name *' : 'Customer Name *'}
                </label>
                <input
                  type="text"
                  required
                  autoFocus
                  maxLength={200}
                  value={quickCustName}
                  onChange={(e) => setQuickCustName(e.target.value)}
                  placeholder="Party / Shop Name"
                  className="w-full px-3.5 py-2.5 text-sm erp-input"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">Mobile</label>
                <input
                  type="tel"
                  maxLength={24}
                  value={quickCustMobile}
                  onChange={(e) => setQuickCustMobile(e.target.value)}
                  placeholder="98200..."
                  className="w-full px-3.5 py-2.5 text-sm font-mono erp-input"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  GSTIN (Optional)
                </label>
                <input
                  type="text"
                  maxLength={15}
                  value={quickCustGstin}
                  onChange={(e) => setQuickCustGstin(e.target.value.toUpperCase())}
                  placeholder="15-digit GSTIN"
                  className="w-full px-3.5 py-2.5 text-sm font-mono uppercase erp-input"
                />
              </div>
              <div className="flex justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setQuickCustOpen(false)}
                  className="px-4 py-2 text-sm erp-btn-secondary"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 text-sm erp-btn-primary"
                >
                  Add &amp; Select
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(confirmDeleteInv)}
        title={`Delete ${confirmDeleteInv?.invoiceNo || 'Voucher'}?`}
        message={
          confirmDeleteInv
            ? `Delete ${confirmDeleteInv.invoiceNo} (${confirmDeleteInv.partyName} · ${formatINR(confirmDeleteInv.grandTotal)})? Stock quantities and party Khata balance will be reversed automatically.`
            : ''
        }
        confirmLabel="Delete Voucher"
        busy={deletingInv}
        onConfirm={async () => {
          if (!confirmDeleteInv) return;
          setDeletingInv(true);
          setErrorMsg('');
          try {
            await deleteInvoice(confirmDeleteInv.id);
            setConfirmDeleteInv(null);
          } catch (err) {
            setErrorMsg(err instanceof Error ? err.message : 'Delete failed.');
            setConfirmDeleteInv(null);
          } finally {
            setDeletingInv(false);
          }
        }}
        onCancel={() => setConfirmDeleteInv(null)}
      />
    </div>
  );
};
