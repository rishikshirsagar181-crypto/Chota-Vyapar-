import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Search,
  Plus,
  Download,
  Trash2,
  Pencil,
  X,
  IndianRupee,
  MessageCircle,
  AlertCircle,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useERP } from '../context/ERPContext';
import { PaymentMode } from '../types/erp';
import {
  buildWhatsAppReminderUrl,
  exportToCSV,
  formatDateIN,
  formatINR,
  getTodayISO,
} from '../utils/gst';
import { focusNextOnEnter } from '../utils/keyboard';
import { ConfirmDialog } from './ConfirmDialog';

interface KhataViewProps {
  initialPartyId?: string;
}

interface LedgerRow {
  id: string;
  date: string;
  sortTime: string;
  voucherNo: string;
  particulars: string;
  debit: number;
  credit: number;
  runningSigned: number;
  paymentId?: string;
}

export const KhataView: React.FC<KhataViewProps> = ({ initialPartyId }) => {
  const { isAdmin } = useAuth();
  const {
    state,
    partyBalances,
    totalReceivables,
    totalPayables,
    addPayment,
    updatePayment,
    deletePayment,
  } = useERP();

  const [search, setSearch] = useState('');
  const [selectedPartyId, setSelectedPartyId] = useState<string>(initialPartyId || '');

  const [isPayModalOpen, setIsPayModalOpen] = useState(false);
  const [editingPaymentId, setEditingPaymentId] = useState<string | null>(null);
  const [direction, setDirection] = useState<'RECEIPT' | 'PAYMENT'>('RECEIPT');
  const [payDate, setPayDate] = useState(getTodayISO());
  const [payMode, setPayMode] = useState<Exclude<PaymentMode, 'Credit'>>('UPI');
  const [payAmount, setPayAmount] = useState<number>(0);
  const [payRef, setPayRef] = useState('');
  const [payNotes, setPayNotes] = useState('');
  const [savingPayment, setSavingPayment] = useState(false);
  const [confirmDeletePaymentId, setConfirmDeletePaymentId] = useState<string | null>(null);
  const [deletingPayment, setDeletingPayment] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  const payFormRef = useRef<HTMLFormElement>(null);

  useEffect(() => {
    if (initialPartyId) {
      setSelectedPartyId(initialPartyId);
    } else if (!selectedPartyId && state.parties.length > 0) {
      setSelectedPartyId(state.parties[0].id);
    }
  }, [initialPartyId, state.parties, selectedPartyId]);

  const filteredParties = useMemo(() => {
    const q = search.trim().toLowerCase();
    return state.parties.filter(
      (p) =>
        !q ||
        p.name.toLowerCase().includes(q) ||
        p.mobile.includes(q) ||
        p.gstin.toLowerCase().includes(q)
    );
  }, [state.parties, search]);

  const selectedParty = useMemo(
    () => state.parties.find((p) => p.id === selectedPartyId) || state.parties[0],
    [state.parties, selectedPartyId]
  );

  const ledgerRows = useMemo<LedgerRow[]>(() => {
    if (!selectedParty) return [];
    const events: Omit<LedgerRow, 'runningSigned'>[] = [];

    // Opening balance
    if (selectedParty.openingBalance > 0) {
      events.push({
        id: 'opening',
        date: selectedParty.createdAt,
        sortTime: '0',
        voucherNo: 'OP-BAL',
        particulars: 'Opening Balance',
        debit: selectedParty.openingBalanceType === 'Dr' ? selectedParty.openingBalance : 0,
        credit: selectedParty.openingBalanceType === 'Cr' ? selectedParty.openingBalance : 0,
      });
    }

    // Invoices for this party
    for (const inv of state.invoices) {
      if (inv.partyId !== selectedParty.id) continue;
      const baseSort = inv.createdAt || inv.date;
      if (inv.type === 'SALE') {
        events.push({
          id: `${inv.id}-bill`,
          date: inv.date,
          sortTime: `${baseSort}-1`,
          voucherNo: inv.invoiceNo,
          particulars: `Sales Tax Invoice (${inv.items.length} items)`,
          debit: inv.grandTotal,
          credit: 0,
        });
        if (inv.paidAmount > 0) {
          events.push({
            id: `${inv.id}-paid`,
            date: inv.date,
            sortTime: `${baseSort}-2`,
            voucherNo: inv.invoiceNo,
            particulars: `Paid on bill (${inv.paymentMode})`,
            debit: 0,
            credit: inv.paidAmount,
          });
        }
      } else if (inv.type === 'RETURN') {
        events.push({
          id: `${inv.id}-bill`,
          date: inv.date,
          sortTime: `${baseSort}-1`,
          voucherNo: inv.invoiceNo,
          particulars: `Sales Return / Credit Note (${inv.items.length} items)`,
          debit: 0,
          credit: inv.grandTotal,
        });
        if (inv.paidAmount > 0) {
          events.push({
            id: `${inv.id}-paid`,
            date: inv.date,
            sortTime: `${baseSort}-2`,
            voucherNo: inv.invoiceNo,
            particulars: `Refund paid (${inv.paymentMode})`,
            debit: inv.paidAmount,
            credit: 0,
          });
        }
      } else {
        events.push({
          id: `${inv.id}-bill`,
          date: inv.date,
          sortTime: `${baseSort}-1`,
          voucherNo: inv.invoiceNo,
          particulars: `Purchase Bill (${inv.items.length} items)`,
          debit: 0,
          credit: inv.grandTotal,
        });
        if (inv.paidAmount > 0) {
          events.push({
            id: `${inv.id}-paid`,
            date: inv.date,
            sortTime: `${baseSort}-2`,
            voucherNo: inv.invoiceNo,
            particulars: `Paid to supplier (${inv.paymentMode})`,
            debit: inv.paidAmount,
            credit: 0,
          });
        }
      }
    }

    // Manual Receipts / Payments
    for (const pmt of state.payments) {
      if (pmt.partyId !== selectedParty.id) continue;
      events.push({
        id: pmt.id,
        date: pmt.date,
        sortTime: pmt.createdAt || pmt.date,
        voucherNo: pmt.voucherNo,
        particulars: `${
          pmt.direction === 'RECEIPT' ? 'Payment Received' : 'Payment Made'
        } (${pmt.mode})${pmt.referenceNo ? ` · Ref: ${pmt.referenceNo}` : ''}${
          pmt.notes ? ` · ${pmt.notes}` : ''
        }`,
        debit: pmt.direction === 'PAYMENT' ? pmt.amount : 0,
        credit: pmt.direction === 'RECEIPT' ? pmt.amount : 0,
        paymentId: pmt.id,
      });
    }

    events.sort((a, b) => a.date.localeCompare(b.date) || a.sortTime.localeCompare(b.sortTime));

    let running = 0;
    return events.map((ev) => {
      running = Math.round((running + ev.debit - ev.credit) * 100) / 100;
      return { ...ev, runningSigned: running };
    });
  }, [selectedParty, state.invoices, state.payments]);

  const openPaymentModal = () => {
    if (!selectedParty) return;
    const bal = partyBalances[selectedParty.id];
    const defaultDir =
      isAdmin && (selectedParty.type === 'Supplier' || (bal && bal.netSigned < 0))
        ? 'PAYMENT'
        : 'RECEIPT';
    setErrorMsg('');
    setEditingPaymentId(null);
    setDirection(defaultDir);
    setPayDate(getTodayISO());
    setPayMode('UPI');
    setPayAmount(bal ? Math.round(bal.amount * 100) / 100 : 0);
    setPayRef('');
    setPayNotes('');
    setIsPayModalOpen(true);
  };

  const openEditPaymentModal = (paymentId: string) => {
    const pmt = state.payments.find((p) => p.id === paymentId);
    if (!pmt || !isAdmin) return;
    setErrorMsg('');
    setEditingPaymentId(pmt.id);
    setDirection(pmt.direction);
    setPayDate(pmt.date);
    setPayMode(pmt.mode);
    setPayAmount(pmt.amount);
    setPayRef(pmt.referenceNo || '');
    setPayNotes(pmt.notes || '');
    setIsPayModalOpen(true);
  };

  const handleSavePayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedParty || payAmount <= 0 || savingPayment) return;
    setSavingPayment(true);
    setErrorMsg('');
    try {
      const payload = {
        date: payDate,
        partyId: selectedParty.id,
        partyName: selectedParty.name,
        direction: isAdmin ? direction : 'RECEIPT',
        mode: payMode,
        amount: Math.round(Number(payAmount) * 100) / 100,
        referenceNo: payRef.trim().slice(0, 120) || undefined,
        notes: payNotes.trim().slice(0, 300) || undefined,
      };
      if (editingPaymentId) {
        await updatePayment(editingPaymentId, payload);
      } else {
        await addPayment(payload);
      }
      setIsPayModalOpen(false);
      setEditingPaymentId(null);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to save payment voucher.');
    } finally {
      setSavingPayment(false);
    }
  };

  const handleConfirmDeletePayment = async () => {
    if (!confirmDeletePaymentId) return;
    setDeletingPayment(true);
    setErrorMsg('');
    try {
      await deletePayment(confirmDeletePaymentId);
      setConfirmDeletePaymentId(null);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to delete payment voucher.');
      setConfirmDeletePaymentId(null);
    } finally {
      setDeletingPayment(false);
    }
  };

  const handleExportStatement = () => {
    if (!selectedParty) return;
    exportToCSV(
      `khata-${selectedParty.name.replace(/\s+/g, '-').toLowerCase()}.csv`,
      ['Date', 'Voucher No', 'Particulars', 'Debit (Dr)', 'Credit (Cr)', 'Running Balance'],
      ledgerRows.map((r) => [
        r.date,
        r.voucherNo,
        r.particulars,
        r.debit.toFixed(2),
        r.credit.toFixed(2),
        `${Math.abs(r.runningSigned).toFixed(2)} ${r.runningSigned >= 0 ? 'Dr' : 'Cr'}`,
      ])
    );
  };

  const selectedBal = selectedParty ? partyBalances[selectedParty.id] : undefined;

  const reminderUrl =
    selectedParty && selectedBal && selectedBal.type === 'Dr' && selectedBal.amount > 0.01
      ? buildWhatsAppReminderUrl({
          phone: selectedParty.mobile,
          shopName: state.business.companyName,
          partyName: selectedParty.name,
          amount: selectedBal.amount,
          type: 'Dr',
          upiId: state.business.upiId,
        })
      : '';

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl sm:text-[26px] font-bold text-slate-900 tracking-tight">
            Khata &amp; Party Ledger
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 mt-1">
            Receivable (Udhaar):{' '}
            <span className="font-mono font-semibold text-amber-700">
              {formatINR(totalReceivables)}
            </span>{' '}
            · Payable:{' '}
            <span className="font-mono font-semibold text-emerald-700">
              {formatINR(totalPayables)}
            </span>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleExportStatement}
            disabled={!selectedParty}
            className="flex items-center gap-1.5 px-3.5 py-2 text-sm erp-btn-secondary whitespace-nowrap shrink-0"
          >
            <Download className="w-4 h-4 text-slate-500" />
            Export Statement
          </button>
          <button
            type="button"
            onClick={openPaymentModal}
            disabled={!selectedParty}
            className="flex items-center gap-1.5 px-4 py-2 text-sm erp-btn-primary disabled:opacity-50 whitespace-nowrap shrink-0"
          >
            <Plus className="w-4 h-4" />
            {isAdmin ? 'Record Receipt / Payment' : 'Record Customer Receipt'}
          </button>
        </div>
      </div>

      {errorMsg && !isPayModalOpen && (
        <div className="flex items-center gap-2 text-xs font-medium text-red-800 bg-red-50 border border-red-200 rounded-xl px-4 py-3">
          <AlertCircle className="w-4 h-4 shrink-0 text-red-600" />
          {errorMsg}
        </div>
      )}

      {/* Split Layout: Party List + Statement */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Left: Parties Sidebar */}
        <div className="lg:col-span-4 erp-card overflow-hidden">
          <div className="p-3.5 border-b border-slate-200/80 bg-slate-50/50">
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search party..."
                className="w-full pl-9 pr-3 py-2 text-sm erp-input"
              />
            </div>
          </div>

          <div className="divide-y divide-slate-100 max-h-[560px] overflow-y-auto">
            {filteredParties.length === 0 ? (
              <div className="p-8 text-center text-xs text-slate-400">
                No parties added yet. Add customers or suppliers in Party Master.
              </div>
            ) : (
              filteredParties.map((p) => {
                const bal = partyBalances[p.id];
                const isSelected = selectedParty?.id === p.id;
                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => setSelectedPartyId(p.id)}
                    className={`w-full text-left px-4 py-3.5 flex items-center justify-between gap-2 transition-colors ${
                      isSelected ? 'bg-blue-50/90' : 'hover:bg-slate-50/90'
                    }`}
                  >
                    <div className="min-w-0">
                      <div
                        className={`text-sm font-medium truncate ${
                          isSelected ? 'text-[#1E3A8A] font-semibold' : 'text-slate-900'
                        }`}
                      >
                        {p.name}
                      </div>
                      <div className="text-xs text-slate-500">
                        {p.type} · {p.mobile || 'No mobile'}
                      </div>
                    </div>
                    <div className="text-right font-mono text-xs font-semibold tabular-nums shrink-0">
                      {!bal || bal.amount < 0.01 ? (
                        <span className="text-slate-400 font-normal">₹0</span>
                      ) : (
                        <span className={bal.type === 'Dr' ? 'text-amber-700' : 'text-emerald-700'}>
                          {formatINR(bal.amount, false)} {bal.type}
                        </span>
                      )}
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </div>

        {/* Right: Ledger Statement */}
        <div className="lg:col-span-8 erp-card overflow-hidden">
          {selectedParty ? (
            <>
              <div className="p-5 border-b border-slate-200/80 flex flex-wrap items-center justify-between gap-4 bg-slate-50/60">
                <div>
                  <h2 className="font-display text-lg font-bold text-slate-900">
                    {selectedParty.name}
                  </h2>
                  <div className="text-xs text-slate-500 mt-0.5 font-mono">
                    {selectedParty.gstin ? `GSTIN: ${selectedParty.gstin}` : 'Unregistered'} ·{' '}
                    {selectedParty.stateName} · Ph: {selectedParty.mobile || '-'}
                  </div>
                </div>
                <div className="flex items-center gap-3.5">
                  {reminderUrl && (
                    <a
                      href={reminderUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-emerald-800 bg-emerald-50 border border-emerald-200 hover:bg-emerald-100 rounded-xl transition-colors whitespace-nowrap"
                    >
                      <MessageCircle className="w-3.5 h-3.5" />
                      WhatsApp Reminder
                    </a>
                  )}
                  <div className="text-right">
                    <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                      Net Closing Balance
                    </div>
                    <div
                      className={`font-mono text-xl font-bold tabular-nums mt-0.5 ${
                        !selectedBal || selectedBal.amount < 0.01
                          ? 'text-slate-600'
                          : selectedBal.type === 'Dr'
                            ? 'text-amber-700'
                            : 'text-emerald-700'
                      }`}
                    >
                      {selectedBal ? `${formatINR(selectedBal.amount)} ${selectedBal.type}` : '₹0.00'}
                    </div>
                  </div>
                </div>
              </div>

              {/* Mobile Ledger Cards */}
              <div className="md:hidden divide-y divide-slate-100">
                {ledgerRows.length === 0 ? (
                  <div className="py-10 px-4 text-center text-slate-400 text-sm">
                    No transactions recorded for this party yet.
                  </div>
                ) : (
                  ledgerRows.map((row) => (
                    <div key={row.id} className="p-4 space-y-2">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex items-center gap-2 text-xs font-mono">
                            <span className="font-bold text-slate-900">{row.voucherNo}</span>
                            <span className="text-slate-500">· {formatDateIN(row.date)}</span>
                          </div>
                          <div className="text-xs text-slate-700 mt-1">{row.particulars}</div>
                        </div>
                        <div className="text-right font-mono shrink-0">
                          {row.debit > 0 && (
                            <div className="text-xs font-semibold text-slate-900 tabular-nums">
                              Dr {formatINR(row.debit)}
                            </div>
                          )}
                          {row.credit > 0 && (
                            <div className="text-xs font-semibold text-emerald-700 tabular-nums">
                              Cr {formatINR(row.credit)}
                            </div>
                          )}
                          <div
                            className={`text-[11px] font-bold tabular-nums mt-0.5 ${
                              row.runningSigned >= 0 ? 'text-amber-700' : 'text-emerald-700'
                            }`}
                          >
                            Bal {formatINR(Math.abs(row.runningSigned))}{' '}
                            {row.runningSigned >= 0 ? 'Dr' : 'Cr'}
                          </div>
                        </div>
                      </div>
                      {row.paymentId && isAdmin && (
                        <div className="flex items-center justify-end gap-2 pt-1">
                          <button
                            type="button"
                            onClick={() => openEditPaymentModal(row.paymentId!)}
                            className="erp-action-btn min-h-[38px] text-slate-700 bg-slate-100 hover:bg-slate-200"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                            Edit
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeletePaymentId(row.paymentId!)}
                            className="erp-action-btn min-h-[38px] text-red-700 bg-red-50 hover:bg-red-100"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            Delete
                          </button>
                        </div>
                      )}
                    </div>
                  ))
                )}
              </div>

              <div className="hidden md:block overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr>
                      <th className="erp-table-th">Date</th>
                      <th className="erp-table-th">Voucher</th>
                      <th className="erp-table-th">Particulars</th>
                      <th className="erp-table-th text-right">Debit (₹)</th>
                      <th className="erp-table-th text-right">Credit (₹)</th>
                      <th className="erp-table-th text-right">Balance</th>
                      <th className="erp-table-th text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-sm">
                    {ledgerRows.length === 0 ? (
                      <tr>
                        <td colSpan={7} className="py-12 text-center text-slate-400 text-sm">
                          No transactions recorded for this party yet.
                        </td>
                      </tr>
                    ) : (
                      ledgerRows.map((row) => (
                        <tr key={row.id} className="hover:bg-slate-50/90 transition-colors">
                          <td className="py-3 px-4 font-mono text-xs text-slate-600 tabular-nums whitespace-nowrap">
                            {formatDateIN(row.date)}
                          </td>
                          <td className="py-3 px-4 font-mono text-xs font-medium text-slate-800 whitespace-nowrap">
                            {row.voucherNo}
                          </td>
                          <td className="py-3 px-4 text-xs text-slate-700">{row.particulars}</td>
                          <td className="py-3 px-4 text-right font-mono text-xs tabular-nums text-slate-900 whitespace-nowrap">
                            {row.debit > 0 ? formatINR(row.debit) : '-'}
                          </td>
                          <td className="py-3 px-4 text-right font-mono text-xs tabular-nums text-emerald-700 whitespace-nowrap">
                            {row.credit > 0 ? formatINR(row.credit) : '-'}
                          </td>
                          <td className="py-3 px-4 text-right font-mono text-xs font-semibold tabular-nums whitespace-nowrap">
                            <span
                              className={
                                row.runningSigned >= 0 ? 'text-amber-700' : 'text-emerald-700'
                              }
                            >
                              {formatINR(Math.abs(row.runningSigned))}{' '}
                              {row.runningSigned >= 0 ? 'Dr' : 'Cr'}
                            </span>
                          </td>
                          <td className="py-3 px-3 text-right whitespace-nowrap">
                            {row.paymentId && isAdmin && (
                              <div className="inline-flex items-center gap-1">
                                <button
                                  type="button"
                                  onClick={() => openEditPaymentModal(row.paymentId!)}
                                  className="p-1.5 text-slate-500 hover:text-[#1E3A8A] hover:bg-blue-50 rounded-lg transition-colors"
                                  title="Edit receipt/payment entry"
                                >
                                  <Pencil className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeletePaymentId(row.paymentId!)}
                                  className="p-1.5 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors"
                                  title="Delete receipt/payment entry"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            )}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </>
          ) : (
            <div className="p-12 text-center text-slate-400 text-sm">
              Select a party on the left to inspect their Khata ledger.
            </div>
          )}
        </div>
      </div>

      {/* Record Receipt / Payment Modal */}
      {isPayModalOpen && selectedParty && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/55 backdrop-blur-xs p-4">
          <div className="bg-white border border-slate-200 rounded-2xl shadow-2xl w-full max-w-md overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200/80 bg-slate-50/70 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <IndianRupee className="w-4 h-4 text-[#1E3A8A]" />
                <h3 className="font-display font-semibold text-slate-900">
                  {editingPaymentId ? 'Edit Receipt / Payment' : 'Record Receipt / Payment'}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setIsPayModalOpen(false)}
                className="p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-200/60 rounded-lg"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form
              ref={payFormRef}
              onSubmit={handleSavePayment}
              onKeyDown={(e) => focusNextOnEnter(e, payFormRef.current)}
              className="p-5 space-y-4"
            >
              <div className="text-sm font-semibold text-slate-900">{selectedParty.name}</div>

              {errorMsg && (
                <div className="flex items-center gap-2 text-xs text-red-800 bg-red-50 border border-red-200 rounded-xl px-3.5 py-2.5">
                  <AlertCircle className="w-3.5 h-3.5 shrink-0 text-red-600" />
                  {errorMsg}
                </div>
              )}

              <div className="erp-segmented flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => setDirection('RECEIPT')}
                  className={`flex-1 py-1.5 text-xs font-semibold rounded-lg transition-all ${
                    direction === 'RECEIPT'
                      ? 'bg-white text-emerald-700 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Receipt In (From Customer)
                </button>
                {isAdmin && (
                  <button
                    type="button"
                    onClick={() => setDirection('PAYMENT')}
                    className={`flex-1 py-1.5 text-xs font-semibold rounded-lg transition-all ${
                      direction === 'PAYMENT'
                        ? 'bg-white text-[#1E3A8A] shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Payment Out (To Supplier)
                  </button>
                )}
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1.5">Date</label>
                  <input
                    type="date"
                    required
                    value={payDate}
                    onChange={(e) => setPayDate(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono erp-input"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1.5">Mode</label>
                  <select
                    value={payMode}
                    onChange={(e) =>
                      setPayMode(e.target.value as Exclude<PaymentMode, 'Credit'>)
                    }
                    className="w-full px-3 py-2 text-sm erp-input"
                  >
                    <option value="UPI">UPI</option>
                    <option value="Cash">Cash</option>
                    <option value="Bank">Bank / NEFT / RTGS</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  Amount (₹) *
                </label>
                <input
                  type="number"
                  min={0.01}
                  step="0.01"
                  required
                  autoFocus
                  value={payAmount}
                  onChange={(e) => setPayAmount(Number(e.target.value))}
                  className="w-full px-3.5 py-2.5 text-base font-mono font-bold tabular-nums erp-input"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  UTR / Cheque / Reference No
                </label>
                <input
                  type="text"
                  maxLength={120}
                  value={payRef}
                  onChange={(e) => setPayRef(e.target.value)}
                  placeholder="e.g. UPI/634011298"
                  className="w-full px-3.5 py-2 text-sm font-mono erp-input"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">Notes</label>
                <input
                  type="text"
                  maxLength={300}
                  value={payNotes}
                  onChange={(e) => setPayNotes(e.target.value)}
                  placeholder="Optional remark"
                  className="w-full px-3.5 py-2 text-sm erp-input"
                />
              </div>

              <div className="flex justify-end gap-2.5 pt-3 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => setIsPayModalOpen(false)}
                  className="px-4 py-2 text-sm erp-btn-secondary"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingPayment}
                  className="px-5 py-2 text-sm erp-btn-primary disabled:opacity-60"
                >
                  {savingPayment
                    ? 'Saving...'
                    : editingPaymentId
                      ? 'Update Voucher'
                      : 'Save Voucher'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(confirmDeletePaymentId)}
        title="Delete Payment Voucher?"
        message="This will permanently remove this receipt/payment voucher and update the party's Khata balance."
        confirmLabel="Delete Voucher"
        busy={deletingPayment}
        onConfirm={handleConfirmDeletePayment}
        onCancel={() => setConfirmDeletePaymentId(null)}
      />
    </div>
  );
};
