import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Search,
  Plus,
  Download,
  Trash2,
  X,
  IndianRupee,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useERP } from '../context/ERPContext';
import { PaymentMode } from '../types/erp';
import { exportToCSV, formatDateIN, formatINR, getTodayISO } from '../utils/gst';
import { focusNextOnEnter } from '../utils/keyboard';

interface KhataViewProps {
  initialPartyId?: string;
}

interface LedgerRow {
  id: string;
  date: string;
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
    deletePayment,
  } = useERP();

  const [search, setSearch] = useState('');
  const [selectedPartyId, setSelectedPartyId] = useState<string>(initialPartyId || '');

  const [isPayModalOpen, setIsPayModalOpen] = useState(false);
  const [direction, setDirection] = useState<'RECEIPT' | 'PAYMENT'>('RECEIPT');
  const [payDate, setPayDate] = useState(getTodayISO());
  const [payMode, setPayMode] = useState<Exclude<PaymentMode, 'Credit'>>('UPI');
  const [payAmount, setPayAmount] = useState<number>(0);
  const [payRef, setPayRef] = useState('');
  const [payNotes, setPayNotes] = useState('');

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
        voucherNo: 'OP-BAL',
        particulars: 'Opening Balance',
        debit: selectedParty.openingBalanceType === 'Dr' ? selectedParty.openingBalance : 0,
        credit: selectedParty.openingBalanceType === 'Cr' ? selectedParty.openingBalance : 0,
      });
    }

    // Invoices for this party
    for (const inv of state.invoices) {
      if (inv.partyId !== selectedParty.id) continue;
      if (inv.type === 'SALE') {
        events.push({
          id: `${inv.id}-bill`,
          date: inv.date,
          voucherNo: inv.invoiceNo,
          particulars: `Sales Tax Invoice (${inv.items.length} items)`,
          debit: inv.grandTotal,
          credit: 0,
        });
        if (inv.paidAmount > 0) {
          events.push({
            id: `${inv.id}-paid`,
            date: inv.date,
            voucherNo: inv.invoiceNo,
            particulars: `Paid on bill (${inv.paymentMode})`,
            debit: 0,
            credit: inv.paidAmount,
          });
        }
      } else {
        events.push({
          id: `${inv.id}-bill`,
          date: inv.date,
          voucherNo: inv.invoiceNo,
          particulars: `Purchase Bill (${inv.items.length} items)`,
          debit: 0,
          credit: inv.grandTotal,
        });
        if (inv.paidAmount > 0) {
          events.push({
            id: `${inv.id}-paid`,
            date: inv.date,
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

    events.sort((a, b) => a.date.localeCompare(b.date));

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
    setDirection(defaultDir);
    setPayDate(getTodayISO());
    setPayMode('UPI');
    setPayAmount(bal ? Math.round(bal.amount) : 0);
    setPayRef('');
    setPayNotes('');
    setIsPayModalOpen(true);
  };

  const handleSavePayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedParty || payAmount <= 0) return;
    await addPayment({
      date: payDate,
      partyId: selectedParty.id,
      partyName: selectedParty.name,
      direction: isAdmin ? direction : 'RECEIPT',
      mode: payMode,
      amount: Number(payAmount),
      referenceNo: payRef.trim() || undefined,
      notes: payNotes.trim() || undefined,
    });
    setIsPayModalOpen(false);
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

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900 tracking-tight">
            Khata &amp; Party Ledger
          </h1>
          <p className="text-sm text-slate-500 mt-0.5">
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

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleExportStatement}
            disabled={!selectedParty}
            className="flex items-center gap-1.5 px-3.5 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            <Download className="w-4 h-4 text-slate-500" />
            Export Statement
          </button>
          <button
            type="button"
            onClick={openPaymentModal}
            disabled={!selectedParty}
            className="flex items-center gap-1.5 px-4 py-2 text-sm font-semibold text-white bg-[#1E3A8A] hover:bg-[#172554] disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            <Plus className="w-4 h-4" />
            {isAdmin ? 'Record Receipt / Payment' : 'Record Customer Receipt'}
          </button>
        </div>
      </div>

      {/* Split Layout: Party List + Statement */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Left: Parties Sidebar */}
        <div className="lg:col-span-4 bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="p-3 border-b border-slate-200">
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search party..."
                className="w-full pl-9 pr-3 py-1.5 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-[#1E3A8A]"
              />
            </div>
          </div>

          <div className="divide-y divide-slate-100 max-h-[540px] overflow-y-auto">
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
                    className={`w-full text-left px-4 py-3 flex items-center justify-between gap-2 transition-colors ${
                      isSelected ? 'bg-[#1E3A8A]/8' : 'hover:bg-slate-50'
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
        <div className="lg:col-span-8 bg-white border border-slate-200 rounded-xl overflow-hidden">
          {selectedParty ? (
            <>
              <div className="p-5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-4 bg-slate-50/50">
                <div>
                  <h2 className="font-display text-lg font-bold text-slate-900">
                    {selectedParty.name}
                  </h2>
                  <div className="text-xs text-slate-500 mt-0.5 font-mono">
                    {selectedParty.gstin ? `GSTIN: ${selectedParty.gstin}` : 'Unregistered'} ·{' '}
                    {selectedParty.stateName} · Ph: {selectedParty.mobile || '-'}
                  </div>
                </div>
                <div className="text-right">
                  <div className="text-xs text-slate-500">Net Closing Balance</div>
                  <div
                    className={`font-mono text-xl font-bold tabular-nums ${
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

              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
                      <th className="py-2.5 px-4">Date</th>
                      <th className="py-2.5 px-4">Voucher</th>
                      <th className="py-2.5 px-4">Particulars</th>
                      <th className="py-2.5 px-4 text-right">Debit (₹)</th>
                      <th className="py-2.5 px-4 text-right">Credit (₹)</th>
                      <th className="py-2.5 px-4 text-right">Balance</th>
                      <th className="py-2.5 px-2 w-8"></th>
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
                        <tr key={row.id} className="hover:bg-slate-50/80">
                          <td className="py-2.5 px-4 font-mono text-xs text-slate-600 tabular-nums whitespace-nowrap">
                            {formatDateIN(row.date)}
                          </td>
                          <td className="py-2.5 px-4 font-mono text-xs font-medium text-slate-800 whitespace-nowrap">
                            {row.voucherNo}
                          </td>
                          <td className="py-2.5 px-4 text-xs text-slate-700">{row.particulars}</td>
                          <td className="py-2.5 px-4 text-right font-mono text-xs tabular-nums text-slate-900 whitespace-nowrap">
                            {row.debit > 0 ? formatINR(row.debit) : '-'}
                          </td>
                          <td className="py-2.5 px-4 text-right font-mono text-xs tabular-nums text-emerald-700 whitespace-nowrap">
                            {row.credit > 0 ? formatINR(row.credit) : '-'}
                          </td>
                          <td className="py-2.5 px-4 text-right font-mono text-xs font-semibold tabular-nums whitespace-nowrap">
                            <span
                              className={
                                row.runningSigned >= 0 ? 'text-amber-700' : 'text-emerald-700'
                              }
                            >
                              {formatINR(Math.abs(row.runningSigned))}{' '}
                              {row.runningSigned >= 0 ? 'Dr' : 'Cr'}
                            </span>
                          </td>
                          <td className="py-2.5 px-2 text-center">
                            {row.paymentId && isAdmin && (
                              <button
                                type="button"
                                onClick={() => deletePayment(row.paymentId!)}
                                className="p-1 text-slate-400 hover:text-red-600"
                                title="Delete receipt/payment entry"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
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
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="bg-white border border-slate-200 rounded-xl shadow-xl w-full max-w-md">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <IndianRupee className="w-4 h-4 text-[#1E3A8A]" />
                <h3 className="font-display font-semibold text-slate-900">
                  Record Receipt / Payment
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setIsPayModalOpen(false)}
                className="p-1 text-slate-400 hover:text-slate-700"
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

              <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
                <button
                  type="button"
                  onClick={() => setDirection('RECEIPT')}
                  className={`flex-1 py-1.5 text-xs font-semibold rounded-md transition-colors ${
                    direction === 'RECEIPT'
                      ? 'bg-white text-emerald-700 shadow-sm'
                      : 'text-slate-600'
                  }`}
                >
                  Receipt In (From Customer)
                </button>
                {isAdmin && (
                  <button
                    type="button"
                    onClick={() => setDirection('PAYMENT')}
                    className={`flex-1 py-1.5 text-xs font-semibold rounded-md transition-colors ${
                      direction === 'PAYMENT'
                        ? 'bg-white text-[#1E3A8A] shadow-sm'
                        : 'text-slate-600'
                    }`}
                  >
                    Payment Out (To Supplier)
                  </button>
                )}
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Date</label>
                  <input
                    type="date"
                    required
                    value={payDate}
                    onChange={(e) => setPayDate(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:border-[#1E3A8A]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Mode</label>
                  <select
                    value={payMode}
                    onChange={(e) =>
                      setPayMode(e.target.value as Exclude<PaymentMode, 'Credit'>)
                    }
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:border-[#1E3A8A]"
                  >
                    <option value="UPI">UPI</option>
                    <option value="Cash">Cash</option>
                    <option value="Bank">Bank / NEFT / RTGS</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Amount (₹) *
                </label>
                <input
                  type="number"
                  min={1}
                  step="0.01"
                  required
                  autoFocus
                  value={payAmount}
                  onChange={(e) => setPayAmount(Number(e.target.value))}
                  className="w-full px-3 py-2 text-base font-mono font-bold tabular-nums border border-slate-300 rounded-lg focus:outline-none focus:border-[#1E3A8A]"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  UTR / Cheque / Reference No
                </label>
                <input
                  type="text"
                  value={payRef}
                  onChange={(e) => setPayRef(e.target.value)}
                  placeholder="e.g. UPI/634011298"
                  className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:border-[#1E3A8A]"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Notes</label>
                <input
                  type="text"
                  value={payNotes}
                  onChange={(e) => setPayNotes(e.target.value)}
                  placeholder="Optional remark"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-[#1E3A8A]"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => setIsPayModalOpen(false)}
                  className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-200 rounded-lg"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 text-sm font-semibold text-white bg-[#1E3A8A] hover:bg-[#172554] rounded-lg"
                >
                  Save Voucher
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
