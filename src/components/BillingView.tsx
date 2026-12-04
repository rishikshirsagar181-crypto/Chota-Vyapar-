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
  buildUPIUri,
  determineTaxMode,
  formatDateIN,
  formatExpiryMY,
  formatINR,
  formatNumberIN,
  getTodayISO,
} from '../utils/gst';
import { UPIQRCode } from './UPIQRCode';

interface BillingViewProps {
  initialType?: InvoiceType;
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
  notes: string;
  items: InvoiceLineItem[];
  isParkedInCloud?: boolean;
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
    paymentMode: billType === 'SALE' ? 'Cash' : 'Credit',
    paidAmountInput: '0',
    paidManuallyEdited: false,
    notes: '',
    items: [],
    isParkedInCloud: false,
  };
}

export const BillingView: React.FC<BillingViewProps> = ({
  initialType = 'SALE',
  onPrintInvoice,
}) => {
  const { isAdmin } = useAuth();
  const {
    state,
    partyBalances,
    createInvoice,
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
          notes: pb.notes,
          items: pb.items,
          isParkedInCloud: true,
        }));
      if (additions.length === 0) return prev;
      // Replace initial blank empty tab if untouched
      if (prev.length === 1 && prev[0].items.length === 0 && !prev[0].isParkedInCloud) {
        return additions;
      }
      return [...prev, ...additions].slice(0, MAX_TABS);
    });
  }, [state.parkedBills, isAdmin]);

  // Ensure activeTabId always points to an existing tab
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
  const [errorMsg, setErrorMsg] = useState<string>('');
  const [toastMsg, setToastMsg] = useState<string>('');
  const [savingBill, setSavingBill] = useState<boolean>(false);

  // Quick Customer Add Modal inside Billing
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
  const [entryQty, setEntryQty] = useState<number>(1);
  const [entryFreeQty, setEntryFreeQty] = useState<number>(0);
  const [entryRate, setEntryRate] = useState<number>(0);
  const [entryDisc, setEntryDisc] = useState<number>(0);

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
  const notes = activeTab.notes;
  const lines = activeTab.items;

  const selectedParty = useMemo(() => {
    if (partyId === WALKIN_ID || !partyId) {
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
        createdAt: getTodayISO(),
      };
    }
    return state.parties.find((p) => p.id === partyId) || state.parties[0];
  }, [state.parties, state.business, partyId]);

  const taxMode = useMemo(
    () =>
      determineTaxMode(
        state.business.stateCode,
        selectedParty?.stateCode || state.business.stateCode
      ),
    [state.business.stateCode, selectedParty]
  );

  const availableParties = useMemo(() => {
    return state.parties.filter((p) => {
      if (billType === 'SALE') return p.type === 'Customer' || p.type === 'Both';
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

  const pickBestBatch = useCallback((item: Item): ItemBatch | undefined => {
    const today = getTodayISO();
    const sorted = [...item.batches].sort((a, b) =>
      a.expiryDate.localeCompare(b.expiryDate)
    );
    return (
      sorted.find((b) => b.stockQty > 0 && b.expiryDate >= today) ||
      sorted.find((b) => b.stockQty > 0) ||
      sorted[0]
    );
  }, []);

  const handleSelectItem = (item: Item) => {
    setSelectedItem(item);
    setItemQuery(item.name);
    setDropdownOpen(false);
    const bestBatch = pickBestBatch(item);
    if (bestBatch) {
      setSelectedBatchId(bestBatch.id);
      setEntryRate(billType === 'SALE' ? bestBatch.saleRate : bestBatch.purchaseRate);
    }
    setEntryQty(1);
    setEntryFreeQty(0);
    setEntryDisc(0);
    setErrorMsg('');
    setTimeout(() => {
      qtyRef.current?.focus();
      qtyRef.current?.select();
    }, 10);
  };

  const handleBatchChange = (batchId: string) => {
    setSelectedBatchId(batchId);
    if (!selectedItem) return;
    const b = selectedItem.batches.find((x) => x.id === batchId);
    if (b) {
      setEntryRate(billType === 'SALE' ? b.saleRate : b.purchaseRate);
    }
  };

  const applyTenPlusOneScheme = () => {
    const baseQty = entryQty >= 10 ? entryQty : 10;
    setEntryQty(baseQty);
    setEntryFreeQty(Math.floor(baseQty / 10));
  };

  const buildLineItem = (
    item: Item,
    batch: ItemBatch,
    qty: number,
    freeQty: number,
    rate: number,
    discountPct: number
  ): InvoiceLineItem => {
    const gross = qty * rate;
    const taxable = Math.round((gross - (gross * discountPct) / 100) * 100) / 100;
    const gstAmt = Math.round(((taxable * item.gstRate) / 100) * 100) / 100;
    const cgst = taxMode === 'CGST_SGST' ? Math.round((gstAmt / 2) * 100) / 100 : 0;
    const sgst = taxMode === 'CGST_SGST' ? Math.round((gstAmt - cgst) * 100) / 100 : 0;
    const igst = taxMode === 'IGST' ? gstAmt : 0;
    const total = Math.round((taxable + cgst + sgst + igst) * 100) / 100;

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
      taxableAmount: taxable,
      cgstAmount: cgst,
      sgstAmount: sgst,
      igstAmount: igst,
      totalAmount: total,
    };
  };

  const handleAddLine = () => {
    if (!selectedItem) {
      setErrorMsg('Please select an item from the search list first.');
      itemSearchRef.current?.focus();
      return;
    }
    const batch =
      selectedItem.batches.find((b) => b.id === selectedBatchId) ||
      selectedItem.batches[0];
    if (!batch) return;

    const cleanQty = Math.max(1, Number(entryQty) || 0);
    const cleanFree = Math.max(0, Number(entryFreeQty) || 0);
    const cleanRate = Math.max(0, Number(entryRate) || 0);
    const cleanDisc = Math.min(100, Math.max(0, Number(entryDisc) || 0));

    if (billType === 'SALE') {
      const alreadyUsedInBill = lines
        .filter((l) => l.itemId === selectedItem.id && l.batchId === batch.id)
        .reduce((s, l) => s + l.qty + l.freeQty, 0);
      if (cleanQty + cleanFree + alreadyUsedInBill > batch.stockQty) {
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
    updateActiveTab((cur) => ({
      ...cur,
      items: cur.items.map((li) => {
        if (li.id !== lineId) return li;
        const qty = Math.max(1, patch.qty ?? li.qty);
        const freeQty = Math.max(0, patch.freeQty ?? li.freeQty);
        const rate = Math.max(0, patch.rate ?? li.rate);
        const discountPct = Math.min(100, Math.max(0, patch.discountPct ?? li.discountPct));
        const gross = qty * rate;
        const taxable = Math.round((gross - (gross * discountPct) / 100) * 100) / 100;
        const gstAmt = Math.round(((taxable * li.gstRate) / 100) * 100) / 100;
        const cgst = taxMode === 'CGST_SGST' ? Math.round((gstAmt / 2) * 100) / 100 : 0;
        const sgst = taxMode === 'CGST_SGST' ? Math.round((gstAmt - cgst) * 100) / 100 : 0;
        const igst = taxMode === 'IGST' ? gstAmt : 0;
        return {
          ...li,
          qty,
          freeQty,
          rate,
          discountPct,
          taxableAmount: taxable,
          cgstAmount: cgst,
          sgstAmount: sgst,
          igstAmount: igst,
          totalAmount: Math.round((taxable + cgst + sgst + igst) * 100) / 100,
        };
      }),
    }));
  };

  const totals = useMemo(() => {
    const subtotal = Math.round(lines.reduce((s, l) => s + l.qty * l.rate, 0) * 100) / 100;
    const taxableTotal = Math.round(lines.reduce((s, l) => s + l.taxableAmount, 0) * 100) / 100;
    const totalDiscount = Math.round((subtotal - taxableTotal) * 100) / 100;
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
  }, [lines]);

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
    const isSale = billType === 'SALE';
    const seq = isSale ? state.business.nextSaleSeq : state.business.nextPurchaseSeq;
    const prefix = isSale
      ? state.business.salePrefix || 'INV-'
      : state.business.purchasePrefix || 'PUR-';
    return `${prefix}${String(seq).padStart(4, '0')}`;
  }, [billType, state.business]);

  // Multi-Tab Hold/Park handlers
  const handleParkAndNewCustomer = async () => {
    if (tabs.length >= MAX_TABS) {
      setErrorMsg(`Maximum ${MAX_TABS} simultaneous customer tabs reached.`);
      return;
    }
    // Persist current tab to Firestore if it has items
    if (activeTab.items.length > 0) {
      const label =
        selectedParty && selectedParty.id !== WALKIN_ID
          ? selectedParty.name.split(' ').slice(0, 2).join(' ')
          : activeTab.label;
      const parkedDoc: Omit<ParkedBill, 'shopId' | 'updatedByUid'> = {
        id: activeTab.id,
        label,
        billType: activeTab.billType,
        partyId: activeTab.partyId,
        billDate: activeTab.billDate,
        paymentMode: activeTab.paymentMode,
        paidAmountInput: activeTab.paidAmountInput,
        paidManuallyEdited: activeTab.paidManuallyEdited,
        notes: activeTab.notes,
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
  };

  const handleCloseTab = async (tabId: string) => {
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
        setErrorMsg('Please select a customer or supplier party.');
        return;
      }

      setSavingBill(true);
      try {
        const saved = await createInvoice({
          type: billType,
          date: billDate,
          partyId: selectedParty.id,
          partyName: selectedParty.name,
          partyGstin: selectedParty.gstin,
          partyMobile: selectedParty.mobile,
          partyStateCode: selectedParty.stateCode,
          partyStateName: selectedParty.stateName,
          taxMode,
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
          notes: notes.trim() || undefined,
        });

        // Remove from cloud parked bills if parked
        if (activeTab.isParkedInCloud) {
          await deleteParkedBill(activeTab.id);
        }

        // Reset or close completed tab
        if (tabs.length > 1) {
          setTabs((prev) => prev.filter((t) => t.id !== activeTab.id));
        } else {
          const fresh = makeFreshTab(1, billType);
          setTabs([fresh]);
          setActiveTabId(fresh.id);
        }

        setErrorMsg('');
        setToastMsg(`Saved ${saved.invoiceNo} (${formatINR(saved.grandTotal)})`);
        setTimeout(() => setToastMsg(''), 4000);

        if (shouldPrint) {
          onPrintInvoice(saved);
        }
      } finally {
        setSavingBill(false);
      }
    },
    [
      savingBill,
      lines,
      selectedParty,
      createInvoice,
      billType,
      billDate,
      taxMode,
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
        handleSaveBill(true);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleSaveBill]);

  const handleQuickCreateCustomer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!quickCustName.trim()) return;
    const newId = makeSafeId('party');
    await saveParty({
      id: newId,
      name: quickCustName.trim(),
      type: 'Customer',
      mobile: quickCustMobile.trim(),
      gstin: quickCustGstin.trim().toUpperCase(),
      stateCode: state.business.stateCode,
      stateName: state.business.stateName,
      address: '',
      openingBalance: 0,
      openingBalanceType: 'Dr',
      createdAt: getTodayISO(),
    });
    updateActiveTab((cur) => ({ ...cur, partyId: newId }));
    setQuickCustName('');
    setQuickCustMobile('');
    setQuickCustGstin('');
    setQuickCustOpen(false);
  };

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

  return (
    <div className="space-y-4">
      {/* Top Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <h1 className="font-display text-2xl font-bold text-slate-900 tracking-tight">
            Fast GST Billing
          </h1>
          <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg">
            <button
              type="button"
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
              className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
                billType === 'SALE'
                  ? 'bg-[#1E3A8A] text-white shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Sales Invoice
            </button>
            {isAdmin && (
              <button
                type="button"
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
                className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  billType === 'PURCHASE'
                    ? 'bg-[#1E3A8A] text-white shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Purchase Entry
              </button>
            )}
          </div>
        </div>

        <div className="flex items-center gap-2">
          {toastMsg && (
            <span className="flex items-center gap-1.5 text-xs font-medium text-emerald-700 bg-emerald-50 border border-emerald-200 px-3 py-1.5 rounded-lg">
              <Check className="w-3.5 h-3.5" />
              {toastMsg}
            </span>
          )}
          <button
            type="button"
            onClick={() => setShowHistory(!showHistory)}
            className="flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            <History className="w-4 h-4 text-slate-500" />
            {showHistory ? 'Back to Billing' : `Saved Bills (${state.invoices.length})`}
          </button>
        </div>
      </div>

      {/* Multi-Tab Hold / Park Customer Strip (Handles 10+ simultaneous customers) */}
      {!showHistory && (
        <div className="bg-white border border-slate-200 rounded-xl p-2 flex items-center gap-1.5 overflow-x-auto">
          {tabs.map((tab, idx) => {
            const isActive = tab.id === activeTab.id;
            const tabTotal = Math.round(
              tab.items.reduce((s, l) => s + l.totalAmount, 0)
            );
            const tabParty =
              tab.partyId && tab.partyId !== WALKIN_ID
                ? state.parties.find((p) => p.id === tab.partyId)?.name
                : null;
            const displayLabel = tabParty
              ? tabParty.split(' ').slice(0, 2).join(' ')
              : `Cust #${idx + 1}`;

            return (
              <div
                key={tab.id}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs border transition-colors shrink-0 ${
                  isActive
                    ? 'bg-[#1E3A8A] text-white border-[#1E3A8A]'
                    : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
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
                    onClick={() => handleCloseTab(tab.id)}
                    className={`p-0.5 rounded ${
                      isActive
                        ? 'text-blue-200 hover:text-white hover:bg-blue-800'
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
            onClick={handleParkAndNewCustomer}
            className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-[#1E3A8A] bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded-lg transition-colors whitespace-nowrap shrink-0 ml-auto"
          >
            <PauseCircle className="w-3.5 h-3.5" />
            Hold &amp; Next Customer ({tabs.length}/{MAX_TABS})
          </button>
        </div>
      )}

      {showHistory ? (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
            <h2 className="font-display text-base font-semibold text-slate-900">
              Saved Invoices &amp; Vouchers
            </h2>
          </div>
          {state.invoices.length === 0 ? (
            <div className="p-10 text-center text-slate-500 text-sm">
              No bills created yet. Switch back to start billing.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
                    <th className="py-2.5 px-4">Voucher No</th>
                    <th className="py-2.5 px-4">Date</th>
                    <th className="py-2.5 px-4">Party</th>
                    <th className="py-2.5 px-4">Supply</th>
                    <th className="py-2.5 px-4 text-right">Taxable</th>
                    <th className="py-2.5 px-4 text-right">GST</th>
                    <th className="py-2.5 px-4 text-right">Grand Total</th>
                    <th className="py-2.5 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-sm">
                  {state.invoices.map((inv) => (
                    <tr key={inv.id} className="hover:bg-slate-50/80">
                      <td className="py-2.5 px-4 font-mono text-xs font-semibold text-slate-900 whitespace-nowrap">
                        {inv.invoiceNo}
                        <span className="ml-2 font-sans font-normal text-slate-500">
                          · {inv.type === 'SALE' ? 'Sale' : 'Purchase'}
                        </span>
                      </td>
                      <td className="py-2.5 px-4 font-mono text-xs text-slate-600 tabular-nums whitespace-nowrap">
                        {formatDateIN(inv.date)}
                      </td>
                      <td className="py-2.5 px-4 font-medium text-slate-800 max-w-[220px] truncate">
                        {inv.partyName}
                      </td>
                      <td className="py-2.5 px-4 text-xs text-slate-600 whitespace-nowrap">
                        {inv.taxMode === 'CGST_SGST' ? 'CGST+SGST' : 'IGST'}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono text-xs tabular-nums">
                        {formatINR(inv.taxableTotal)}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono text-xs tabular-nums">
                        {formatINR(inv.cgstTotal + inv.sgstTotal + inv.igstTotal)}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono font-semibold text-slate-900 tabular-nums">
                        {formatINR(inv.grandTotal)}
                      </td>
                      <td className="py-2.5 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => onPrintInvoice(inv)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-[#1E3A8A] hover:bg-slate-100 rounded"
                          >
                            <Printer className="w-3.5 h-3.5" />
                            Print
                          </button>
                          {isAdmin && (
                            <button
                              type="button"
                              onClick={() => deleteInvoice(inv.id)}
                              className="p-1.5 text-slate-400 hover:text-red-600 rounded"
                              title="Admin: Delete voucher and reverse stock"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      ) : (
        <>
          {/* Invoice Header Card */}
          <div className="bg-white border border-slate-200 rounded-xl p-4 grid grid-cols-1 md:grid-cols-12 gap-4 items-end">
            <div className="md:col-span-2">
              <label className="block text-xs font-medium text-slate-500 mb-1">
                {billType === 'SALE' ? 'Invoice No' : 'Purchase No'}
              </label>
              <div className="px-3 py-2 text-sm font-mono font-semibold text-slate-900 bg-slate-50 border border-slate-200 rounded-lg">
                {nextInvoiceNumber}
              </div>
            </div>

            <div className="md:col-span-2">
              <label className="block text-xs font-medium text-slate-500 mb-1">
                Bill Date
              </label>
              <input
                type="date"
                value={billDate}
                onChange={(e) =>
                  updateActiveTab((cur) => ({ ...cur, billDate: e.target.value }))
                }
                className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:border-[#1E3A8A]"
              />
            </div>

            <div className="md:col-span-5">
              <div className="flex items-center justify-between mb-1">
                <label className="block text-xs font-medium text-slate-500">
                  {billType === 'SALE' ? 'Customer / Party Name' : 'Supplier Name'}
                </label>
                {billType === 'SALE' && (
                  <button
                    type="button"
                    onClick={() => setQuickCustOpen(true)}
                    className="text-[11px] font-semibold text-[#1E3A8A] hover:underline flex items-center gap-1"
                  >
                    <UserPlus className="w-3 h-3" />
                    Quick Add Customer
                  </button>
                )}
              </div>
              <select
                value={partyId}
                onChange={(e) =>
                  updateActiveTab((cur) => ({ ...cur, partyId: e.target.value }))
                }
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:border-[#1E3A8A]"
              >
                {billType === 'SALE' && (
                  <option value={WALKIN_ID}>Walk-in Cash Customer (Counter Retail)</option>
                )}
                {availableParties.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} {p.gstin ? `(${p.gstin})` : '(Unregistered)'}
                  </option>
                ))}
              </select>
            </div>

            <div className="md:col-span-3 flex flex-col justify-end text-xs">
              <div className="flex items-center justify-between text-slate-600">
                <span>Supply:</span>
                <span className="font-semibold text-[#1E3A8A]">
                  {selectedParty?.stateName || state.business.stateName} ·{' '}
                  {taxMode === 'CGST_SGST' ? 'CGST + SGST' : 'IGST'}
                </span>
              </div>
              <div className="flex items-center justify-between text-slate-600 mt-1">
                <span>Current Khata:</span>
                <span className="font-mono font-semibold tabular-nums text-slate-900">
                  {selectedPartyBalance && selectedPartyBalance.amount > 0.01
                    ? `${formatINR(selectedPartyBalance.amount)} ${selectedPartyBalance.type}`
                    : '₹0.00'}
                </span>
              </div>
            </div>
          </div>

          {/* Fast Keyboard Item Entry Bar */}
          <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-semibold text-slate-700">
                Quick Item Entry · Enter moves next · F2 Saves &amp; Prints
              </span>
              {selectedItem?.defaultScheme && (
                <button
                  type="button"
                  onClick={applyTenPlusOneScheme}
                  className="text-xs font-medium text-[#1E3A8A] hover:underline"
                >
                  Apply Scheme ({selectedItem.defaultScheme})
                </button>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-end">
              <div className="sm:col-span-4 relative">
                <label className="block text-[11px] font-medium text-slate-500 mb-1">
                  Search Item / Barcode / HSN
                </label>
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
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
                    className="w-full pl-8 pr-2.5 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-[#1E3A8A]"
                  />
                </div>

                {dropdownOpen && searchResults.length > 0 && (
                  <div className="absolute left-0 right-0 top-full mt-1 z-30 bg-white border border-slate-200 rounded-lg shadow-lg max-h-64 overflow-y-auto divide-y divide-slate-100">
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
                          className={`w-full text-left px-3 py-2 text-xs flex items-center justify-between gap-2 ${
                            idx === highlightIdx ? 'bg-[#1E3A8A]/10' : 'hover:bg-slate-50'
                          }`}
                        >
                          <div className="min-w-0">
                            <div className="font-semibold text-slate-900 truncate">{it.name}</div>
                            <div className="text-slate-500 font-mono text-[11px]">
                              HSN {it.hsn} · GST {it.gstRate}% · MRP ₹{firstB?.mrp ?? 0}
                            </div>
                          </div>
                          <div className="text-right shrink-0 font-mono">
                            <div className="font-semibold text-slate-900">
                              ₹{billType === 'SALE' ? firstB?.saleRate : firstB?.purchaseRate}
                            </div>
                            <div
                              className={`text-[11px] ${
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
                  className="w-full px-2 py-2 text-xs font-mono border border-slate-300 rounded-lg bg-white disabled:bg-slate-100 focus:outline-none focus:border-[#1E3A8A]"
                >
                  {selectedItem ? (
                    selectedItem.batches.map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.batchNo} · {formatExpiryMY(b.expiryDate)} (Stk {b.stockQty})
                      </option>
                    ))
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
                  min={1}
                  value={entryQty}
                  onChange={(e) => setEntryQty(Number(e.target.value))}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      freeRef.current?.focus();
                      freeRef.current?.select();
                    }
                  }}
                  className="w-full px-2 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg focus:outline-none focus:border-[#1E3A8A]"
                />
              </div>

              <div className="sm:col-span-1">
                <label className="block text-[11px] font-medium text-slate-500 mb-1">Free</label>
                <input
                  ref={freeRef}
                  type="number"
                  min={0}
                  value={entryFreeQty}
                  onChange={(e) => setEntryFreeQty(Number(e.target.value))}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      rateRef.current?.focus();
                      rateRef.current?.select();
                    }
                  }}
                  className="w-full px-2 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg focus:outline-none focus:border-[#1E3A8A]"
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
                  className="w-full px-2.5 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg focus:outline-none focus:border-[#1E3A8A]"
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
                  className="w-full px-2 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg focus:outline-none focus:border-[#1E3A8A]"
                />
              </div>

              <div className="sm:col-span-1">
                <button
                  type="button"
                  onClick={handleAddLine}
                  className="w-full flex items-center justify-center gap-1 py-2 px-3 text-sm font-semibold text-white bg-[#1E3A8A] hover:bg-[#172554] rounded-lg transition-colors whitespace-nowrap"
                >
                  <Plus className="w-4 h-4" />
                  Add
                </button>
              </div>
            </div>

            {errorMsg && (
              <div className="flex items-center gap-2 text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                {errorMsg}
              </div>
            )}
          </div>

          {/* Line Items Grid */}
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
                    <th className="py-2.5 px-3 w-8">#</th>
                    <th className="py-2.5 px-3">Item &amp; HSN</th>
                    <th className="py-2.5 px-3">Batch / Exp</th>
                    <th className="py-2.5 px-3 text-right">Qty</th>
                    <th className="py-2.5 px-3 text-right">Free</th>
                    <th className="py-2.5 px-3 text-right">Rate</th>
                    <th className="py-2.5 px-3 text-right">Disc%</th>
                    <th className="py-2.5 px-3 text-right">Taxable</th>
                    <th className="py-2.5 px-3 text-right">
                      {taxMode === 'CGST_SGST' ? 'CGST+SGST' : 'IGST'}
                    </th>
                    <th className="py-2.5 px-3 text-right">Total</th>
                    <th className="py-2.5 px-2 w-10"></th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-sm">
                  {lines.length === 0 ? (
                    <tr>
                      <td colSpan={11} className="py-10 text-center text-slate-400 text-sm">
                        No items added in this customer tab yet. Search an item above to begin.
                      </td>
                    </tr>
                  ) : (
                    lines.map((li, idx) => (
                      <tr key={li.id} className="hover:bg-slate-50/60">
                        <td className="py-2 px-3 text-xs font-mono text-slate-400 tabular-nums">
                          {idx + 1}
                        </td>
                        <td className="py-2 px-3 max-w-[240px]">
                          <div className="font-medium text-slate-900 truncate">{li.itemName}</div>
                          <div className="text-[11px] font-mono text-slate-500">
                            HSN {li.hsn} · GST {li.gstRate}% · MRP ₹{li.mrp}
                          </div>
                        </td>
                        <td className="py-2 px-3 font-mono text-xs text-slate-700 whitespace-nowrap">
                          {li.batchNo} · {formatExpiryMY(li.expiryDate)}
                        </td>
                        <td className="py-2 px-3 text-right">
                          <input
                            type="number"
                            min={1}
                            value={li.qty}
                            onChange={(e) =>
                              updateExistingLine(li.id, { qty: Number(e.target.value) })
                            }
                            className="w-16 px-1.5 py-1 text-right font-mono text-xs tabular-nums border border-slate-200 rounded focus:outline-none focus:border-[#1E3A8A]"
                          />
                        </td>
                        <td className="py-2 px-3 text-right">
                          <input
                            type="number"
                            min={0}
                            value={li.freeQty}
                            onChange={(e) =>
                              updateExistingLine(li.id, { freeQty: Number(e.target.value) })
                            }
                            className="w-14 px-1.5 py-1 text-right font-mono text-xs tabular-nums border border-slate-200 rounded focus:outline-none focus:border-[#1E3A8A]"
                          />
                        </td>
                        <td className="py-2 px-3 text-right">
                          <input
                            type="number"
                            min={0}
                            step="0.01"
                            value={li.rate}
                            onChange={(e) =>
                              updateExistingLine(li.id, { rate: Number(e.target.value) })
                            }
                            className="w-20 px-1.5 py-1 text-right font-mono text-xs tabular-nums border border-slate-200 rounded focus:outline-none focus:border-[#1E3A8A]"
                          />
                        </td>
                        <td className="py-2 px-3 text-right">
                          <input
                            type="number"
                            min={0}
                            max={100}
                            step="0.5"
                            value={li.discountPct}
                            onChange={(e) =>
                              updateExistingLine(li.id, { discountPct: Number(e.target.value) })
                            }
                            className="w-14 px-1.5 py-1 text-right font-mono text-xs tabular-nums border border-slate-200 rounded focus:outline-none focus:border-[#1E3A8A]"
                          />
                        </td>
                        <td className="py-2 px-3 text-right font-mono text-xs tabular-nums text-slate-700 whitespace-nowrap">
                          {formatNumberIN(li.taxableAmount)}
                        </td>
                        <td className="py-2 px-3 text-right font-mono text-xs tabular-nums text-slate-600 whitespace-nowrap">
                          {formatNumberIN(li.cgstAmount + li.sgstAmount + li.igstAmount)}
                        </td>
                        <td className="py-2 px-3 text-right font-mono text-xs font-semibold tabular-nums text-slate-900 whitespace-nowrap">
                          {formatNumberIN(li.totalAmount)}
                        </td>
                        <td className="py-2 px-2 text-center">
                          <button
                            type="button"
                            onClick={() =>
                              updateActiveTab((cur) => ({
                                ...cur,
                                items: cur.items.filter((x) => x.id !== li.id),
                              }))
                            }
                            className="p-1 text-slate-400 hover:text-red-600 rounded"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* Settlement & Totals Footer */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
            <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-4 flex flex-col justify-between gap-4">
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-slate-700">Payment Mode</span>
                  <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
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
                        className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                          paymentMode === mode
                            ? 'bg-white text-[#1E3A8A] shadow-sm font-semibold'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        {mode === 'Credit' ? 'Credit (Udhaar)' : mode}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-start">
                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1">
                      Amount Paid Now (₹)
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={totals.grandTotal}
                      value={paidAmountInput}
                      onChange={(e) =>
                        updateActiveTab((cur) => ({
                          ...cur,
                          paidManuallyEdited: true,
                          paidAmountInput: e.target.value,
                        }))
                      }
                      className="w-full px-3 py-2 text-sm font-mono font-semibold tabular-nums border border-slate-300 rounded-lg focus:outline-none focus:border-[#1E3A8A]"
                    />
                    <div className="text-xs text-slate-500 mt-1">
                      Balance to Khata:{' '}
                      <span className="font-mono font-semibold text-amber-700">
                        {formatINR(balanceDue)}
                      </span>
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1">
                      Invoice Remarks / Transport Note
                    </label>
                    <input
                      type="text"
                      value={notes}
                      onChange={(e) =>
                        updateActiveTab((cur) => ({ ...cur, notes: e.target.value }))
                      }
                      placeholder="Optional note or LR number"
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-[#1E3A8A]"
                    />
                  </div>
                </div>
              </div>

              {paymentMode === 'UPI' && billType === 'SALE' && totals.grandTotal > 0 && (
                <div className="flex items-center gap-3 pt-3 border-t border-slate-100">
                  <UPIQRCode value={upiPreviewUri} size={64} />
                  <div className="text-xs">
                    <div className="font-semibold text-slate-900">
                      Instant UPI QR · {formatINR(totals.grandTotal)}
                    </div>
                    <div className="font-mono text-slate-500">
                      {state.business.upiId || 'Configure UPI ID in Settings'}
                    </div>
                  </div>
                </div>
              )}
            </div>

            <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-4 flex flex-col justify-between gap-4">
              <div className="space-y-1.5 text-sm">
                <div className="flex justify-between text-slate-600">
                  <span>Taxable Subtotal</span>
                  <span className="font-mono tabular-nums">{formatINR(totals.taxableTotal)}</span>
                </div>
                {totals.totalDiscount > 0 && (
                  <div className="flex justify-between text-emerald-700 text-xs">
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
                <div className="flex justify-between items-baseline border-t border-slate-200 pt-2 mt-1">
                  <span className="font-display font-bold text-base text-slate-900">
                    Grand Total
                  </span>
                  <span className="font-mono font-bold text-2xl text-[#1E3A8A] tabular-nums">
                    {formatINR(totals.grandTotal)}
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  disabled={savingBill}
                  onClick={() => handleSaveBill(false)}
                  className="py-2.5 px-4 text-sm font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap"
                >
                  Save Only
                </button>
                <button
                  type="button"
                  disabled={savingBill}
                  onClick={() => handleSaveBill(true)}
                  className="flex items-center justify-center gap-2 py-2.5 px-4 text-sm font-semibold text-white bg-[#1E3A8A] hover:bg-[#172554] rounded-lg transition-colors whitespace-nowrap"
                >
                  <Printer className="w-4 h-4" />
                  {savingBill ? 'Saving...' : 'Save & Print (F2)'}
                </button>
              </div>
            </div>
          </div>
        </>
      )}

      {/* Quick Customer Modal */}
      {quickCustOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="bg-white border border-slate-200 rounded-xl shadow-xl w-full max-w-md">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <h3 className="font-display font-semibold text-slate-900">Quick Add Customer</h3>
              <button
                type="button"
                onClick={() => setQuickCustOpen(false)}
                className="p-1 text-slate-400 hover:text-slate-700"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleQuickCreateCustomer} className="p-5 space-y-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Customer Name *
                </label>
                <input
                  type="text"
                  required
                  autoFocus
                  value={quickCustName}
                  onChange={(e) => setQuickCustName(e.target.value)}
                  placeholder="Customer / Shop Name"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-[#1E3A8A]"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Mobile</label>
                <input
                  type="tel"
                  value={quickCustMobile}
                  onChange={(e) => setQuickCustMobile(e.target.value)}
                  placeholder="98200..."
                  className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:border-[#1E3A8A]"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  GSTIN (Optional)
                </label>
                <input
                  type="text"
                  maxLength={15}
                  value={quickCustGstin}
                  onChange={(e) => setQuickCustGstin(e.target.value.toUpperCase())}
                  placeholder="15-digit GSTIN"
                  className="w-full px-3 py-2 text-sm font-mono uppercase border border-slate-300 rounded-lg focus:outline-none focus:border-[#1E3A8A]"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setQuickCustOpen(false)}
                  className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-200 rounded-lg"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 text-sm font-semibold text-white bg-[#1E3A8A] rounded-lg"
                >
                  Add &amp; Select
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
