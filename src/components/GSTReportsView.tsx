import React, { useMemo, useState } from 'react';
import { Download, Printer, Pencil, Trash2, AlertCircle } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useERP } from '../context/ERPContext';
import { Invoice } from '../types/erp';
import { exportToCSV, formatDateIN, formatINR, getTodayISO } from '../utils/gst';
import { ConfirmDialog } from './ConfirmDialog';

interface GSTReportsViewProps {
  onEditInvoice: (inv: Invoice) => void;
  onPrintInvoice: (inv: Invoice) => void;
}

export const GSTReportsView: React.FC<GSTReportsViewProps> = ({
  onEditInvoice,
  onPrintInvoice,
}) => {
  const { isAdmin } = useAuth();
  const { state, deleteInvoice } = useERP();
  const today = getTodayISO();
  const monthStart = `${today.slice(0, 7)}-01`;

  const [reportTab, setReportTab] = useState<'GSTR1' | 'GSTR3B'>('GSTR1');
  const [gstr1Section, setGstr1Section] = useState<'B2B' | 'B2C' | 'RETURN' | 'HSN'>('B2B');
  const [fromDate, setFromDate] = useState<string>('');
  const [toDate, setToDate] = useState<string>('');
  const [confirmDeleteInv, setConfirmDeleteInv] = useState<Invoice | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [actionError, setActionError] = useState('');

  const filteredInvoices = useMemo(() => {
    return state.invoices.filter((inv) => {
      if (fromDate && inv.date < fromDate) return false;
      if (toDate && inv.date > toDate) return false;
      return true;
    });
  }, [state.invoices, fromDate, toDate]);

  const salesInvoices = useMemo(
    () => filteredInvoices.filter((i) => i.type === 'SALE'),
    [filteredInvoices]
  );

  const returnInvoices = useMemo(
    () => filteredInvoices.filter((i) => i.type === 'RETURN'),
    [filteredInvoices]
  );

  const purchaseInvoices = useMemo(
    () => filteredInvoices.filter((i) => i.type === 'PURCHASE'),
    [filteredInvoices]
  );

  const b2bInvoices = useMemo(
    () => salesInvoices.filter((i) => i.partyGstin.trim().length === 15),
    [salesInvoices]
  );

  const b2cInvoices = useMemo(
    () => salesInvoices.filter((i) => i.partyGstin.trim().length !== 15),
    [salesInvoices]
  );

  const hsnSummary = useMemo(() => {
    const map = new Map<
      string,
      {
        hsn: string;
        gstRate: number;
        totalQty: number;
        taxable: number;
        cgst: number;
        sgst: number;
        igst: number;
        totalValue: number;
      }
    >();
    for (const inv of [...salesInvoices, ...returnInvoices]) {
      const sign = inv.type === 'RETURN' ? -1 : 1;
      for (const li of inv.items) {
        const key = `${li.hsn}-${li.gstRate}`;
        const cur = map.get(key) || {
          hsn: li.hsn || 'N/A',
          gstRate: li.gstRate,
          totalQty: 0,
          taxable: 0,
          cgst: 0,
          sgst: 0,
          igst: 0,
          totalValue: 0,
        };
        cur.totalQty = Math.round((cur.totalQty + sign * li.qty) * 1000) / 1000;
        cur.taxable += sign * li.taxableAmount;
        cur.cgst += sign * li.cgstAmount;
        cur.sgst += sign * li.sgstAmount;
        cur.igst += sign * li.igstAmount;
        cur.totalValue += sign * li.totalAmount;
        map.set(key, cur);
      }
    }
    return Array.from(map.values()).sort((a, b) => b.taxable - a.taxable);
  }, [salesInvoices, returnInvoices]);

  const gstr3b = useMemo(() => {
    const grossOutward = salesInvoices.reduce(
      (acc, i) => ({
        taxable: acc.taxable + i.taxableTotal,
        igst: acc.igst + i.igstTotal,
        cgst: acc.cgst + i.cgstTotal,
        sgst: acc.sgst + i.sgstTotal,
      }),
      { taxable: 0, igst: 0, cgst: 0, sgst: 0 }
    );

    const returns = returnInvoices.reduce(
      (acc, i) => ({
        taxable: acc.taxable + i.taxableTotal,
        igst: acc.igst + i.igstTotal,
        cgst: acc.cgst + i.cgstTotal,
        sgst: acc.sgst + i.sgstTotal,
      }),
      { taxable: 0, igst: 0, cgst: 0, sgst: 0 }
    );

    const outward = {
      taxable: Math.max(0, grossOutward.taxable - returns.taxable),
      igst: Math.max(0, grossOutward.igst - returns.igst),
      cgst: Math.max(0, grossOutward.cgst - returns.cgst),
      sgst: Math.max(0, grossOutward.sgst - returns.sgst),
    };

    const itc = purchaseInvoices.reduce(
      (acc, i) => ({
        taxable: acc.taxable + i.taxableTotal,
        igst: acc.igst + i.igstTotal,
        cgst: acc.cgst + i.cgstTotal,
        sgst: acc.sgst + i.sgstTotal,
      }),
      { taxable: 0, igst: 0, cgst: 0, sgst: 0 }
    );

    // Indian GST Rule 88A / Section 49 cross-head ITC utilization order:
    // 1. IGST ITC -> IGST -> CGST -> SGST
    // 2. CGST ITC -> CGST -> IGST (cannot offset SGST)
    // 3. SGST ITC -> SGST -> IGST (cannot offset CGST)
    let remOutI = outward.igst;
    let remOutC = outward.cgst;
    let remOutS = outward.sgst;

    let remItcI = itc.igst;
    let remItcC = itc.cgst;
    let remItcS = itc.sgst;

    const iOnI = Math.min(remOutI, remItcI);
    remOutI -= iOnI;
    remItcI -= iOnI;

    const iOnC = Math.min(remOutC, remItcI);
    remOutC -= iOnC;
    remItcI -= iOnC;

    const iOnS = Math.min(remOutS, remItcI);
    remOutS -= iOnS;
    remItcI -= iOnS;

    const cOnC = Math.min(remOutC, remItcC);
    remOutC -= cOnC;
    remItcC -= cOnC;

    const cOnI = Math.min(remOutI, remItcC);
    remOutI -= cOnI;
    remItcC -= cOnI;

    const sOnS = Math.min(remOutS, remItcS);
    remOutS -= sOnS;
    remItcS -= sOnS;

    const sOnI = Math.min(remOutI, remItcS);
    remOutI -= sOnI;
    remItcS -= sOnI;

    const outTotal = outward.igst + outward.cgst + outward.sgst;
    const itcTotal = itc.igst + itc.cgst + itc.sgst;
    const netIGST = Math.round(remOutI * 100) / 100;
    const netCGST = Math.round(remOutC * 100) / 100;
    const netSGST = Math.round(remOutS * 100) / 100;
    const netPayable = Math.round((netIGST + netCGST + netSGST) * 100) / 100;
    const itcBalance = Math.round((remItcI + remItcC + remItcS) * 100) / 100;

    return {
      grossOutward,
      returns,
      outward,
      itc,
      outTotal,
      itcTotal,
      netIGST,
      netCGST,
      netSGST,
      netPayable,
      itcBalance,
    };
  }, [salesInvoices, returnInvoices, purchaseInvoices]);

  const handleExportCSV = () => {
    if (reportTab === 'GSTR1') {
      if (gstr1Section === 'HSN') {
        exportToCSV(
          `GSTR1-HSN-Summary-${today}.csv`,
          ['HSN Code', 'GST %', 'Net Qty', 'Taxable Value', 'CGST', 'SGST', 'IGST', 'Total Value'],
          hsnSummary.map((h) => [
            h.hsn,
            h.gstRate,
            h.totalQty,
            h.taxable.toFixed(2),
            h.cgst.toFixed(2),
            h.sgst.toFixed(2),
            h.igst.toFixed(2),
            h.totalValue.toFixed(2),
          ])
        );
      } else {
        const list =
          gstr1Section === 'B2B'
            ? b2bInvoices
            : gstr1Section === 'RETURN'
            ? returnInvoices
            : b2cInvoices;
        exportToCSV(
          `GSTR1-${gstr1Section}-${today}.csv`,
          [
            'Voucher No',
            'Date',
            'Party Name',
            'Party GSTIN',
            'Place of Supply',
            'Taxable Value',
            'CGST',
            'SGST',
            'IGST',
            'Invoice Value',
          ],
          list.map((i) => [
            i.invoiceNo,
            i.date,
            i.partyName,
            i.partyGstin || 'Unregistered',
            `${i.partyStateCode}-${i.partyStateName}`,
            i.taxableTotal.toFixed(2),
            i.cgstTotal.toFixed(2),
            i.sgstTotal.toFixed(2),
            i.igstTotal.toFixed(2),
            i.grandTotal.toFixed(2),
          ])
        );
      }
    } else {
      exportToCSV(
        `GSTR3B-Summary-${today}.csv`,
        ['Section', 'Taxable Value', 'IGST', 'CGST', 'SGST', 'Total Tax'],
        [
          [
            '3.1 Gross Outward Supplies (Sales)',
            gstr3b.grossOutward.taxable.toFixed(2),
            gstr3b.grossOutward.igst.toFixed(2),
            gstr3b.grossOutward.cgst.toFixed(2),
            gstr3b.grossOutward.sgst.toFixed(2),
            (
              gstr3b.grossOutward.igst +
              gstr3b.grossOutward.cgst +
              gstr3b.grossOutward.sgst
            ).toFixed(2),
          ],
          [
            'Less: Credit Notes / Sales Returns',
            (-gstr3b.returns.taxable).toFixed(2),
            (-gstr3b.returns.igst).toFixed(2),
            (-gstr3b.returns.cgst).toFixed(2),
            (-gstr3b.returns.sgst).toFixed(2),
            (-(
              gstr3b.returns.igst +
              gstr3b.returns.cgst +
              gstr3b.returns.sgst
            )).toFixed(2),
          ],
          [
            'Net Outward Taxable Supplies',
            gstr3b.outward.taxable.toFixed(2),
            gstr3b.outward.igst.toFixed(2),
            gstr3b.outward.cgst.toFixed(2),
            gstr3b.outward.sgst.toFixed(2),
            gstr3b.outTotal.toFixed(2),
          ],
          [
            '4. Eligible ITC (Purchases)',
            gstr3b.itc.taxable.toFixed(2),
            gstr3b.itc.igst.toFixed(2),
            gstr3b.itc.cgst.toFixed(2),
            gstr3b.itc.sgst.toFixed(2),
            gstr3b.itcTotal.toFixed(2),
          ],
          [
            'Net GST Cash Liability (After Rule 88A Set-off)',
            '',
            gstr3b.netIGST.toFixed(2),
            gstr3b.netCGST.toFixed(2),
            gstr3b.netSGST.toFixed(2),
            gstr3b.netPayable.toFixed(2),
          ],
        ]
      );
    }
  };

  const activeGstr1List =
    gstr1Section === 'B2B'
      ? b2bInvoices
      : gstr1Section === 'RETURN'
      ? returnInvoices
      : b2cInvoices;

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl sm:text-[26px] font-bold text-slate-900 tracking-tight">
            GST Filing Reports (GSTR-1 &amp; GSTR-3B)
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 mt-1">
            GSTIN: {state.business.gstin || 'Unregistered'} · Outward supplies, Credit Notes, HSN &amp; ITC
          </p>
        </div>

        <button
          type="button"
          onClick={handleExportCSV}
          className="erp-btn-primary text-sm px-4 py-2.5 whitespace-nowrap shrink-0 self-start sm:self-auto"
        >
          <Download className="w-4 h-4" />
          Export Excel / CSV
        </button>
      </div>

      {actionError && (
        <div className="flex items-center gap-2 text-xs font-medium text-red-800 bg-red-50 border border-red-200 rounded-xl px-4 py-3">
          <AlertCircle className="w-4 h-4 shrink-0 text-red-600" />
          <span>{actionError}</span>
        </div>
      )}

      {/* Report Switch & Date Filter */}
      <div className="erp-card p-3.5 flex flex-wrap items-center justify-between gap-3">
        <div className="erp-segmented flex items-center gap-1">
          <button
            type="button"
            onClick={() => setReportTab('GSTR1')}
            className={`px-4 py-1.5 text-xs font-semibold rounded-lg transition-all whitespace-nowrap shrink-0 ${
              reportTab === 'GSTR1'
                ? 'bg-white text-[#1E3A8A] shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            GSTR-1 (Outward Sales)
          </button>
          <button
            type="button"
            onClick={() => setReportTab('GSTR3B')}
            className={`px-4 py-1.5 text-xs font-semibold rounded-lg transition-all whitespace-nowrap shrink-0 ${
              reportTab === 'GSTR3B'
                ? 'bg-white text-[#1E3A8A] shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            GSTR-3B (Tax Liability &amp; ITC)
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <button
            type="button"
            onClick={() => {
              setFromDate('');
              setToDate('');
            }}
            className={`px-3 py-1.5 rounded-lg border transition-colors ${
              !fromDate && !toDate
                ? 'border-[#1E3A8A] text-[#1E3A8A] bg-blue-50/80 font-semibold'
                : 'border-slate-200 text-slate-600 hover:bg-slate-50'
            }`}
          >
            All Dates
          </button>
          <button
            type="button"
            onClick={() => {
              setFromDate(monthStart);
              setToDate(today);
            }}
            className={`px-3 py-1.5 rounded-lg border transition-colors ${
              fromDate === monthStart && toDate === today
                ? 'border-[#1E3A8A] text-[#1E3A8A] bg-blue-50/80 font-semibold'
                : 'border-slate-200 text-slate-600 hover:bg-slate-50'
            }`}
          >
            This Month
          </button>
          <input
            type="date"
            value={fromDate}
            onChange={(e) => setFromDate(e.target.value)}
            className="px-2.5 py-1.5 font-mono erp-input"
            aria-label="From date"
          />
          <span className="text-slate-400">to</span>
          <input
            type="date"
            value={toDate}
            onChange={(e) => setToDate(e.target.value)}
            className="px-2.5 py-1.5 font-mono erp-input"
            aria-label="To date"
          />
        </div>
      </div>

      {reportTab === 'GSTR1' ? (
        <div className="space-y-4">
          {/* GSTR-1 KPI Strip */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="erp-card p-4 sm:p-5">
              <div className="text-xs text-slate-500 font-medium">B2B Registered Invoices</div>
              <div className="mt-1.5 font-mono text-xl font-bold text-slate-900 tabular-nums">
                {b2bInvoices.length} ·{' '}
                {formatINR(
                  b2bInvoices.reduce((s, i) => s + i.grandTotal, 0),
                  false
                )}
              </div>
            </div>
            <div className="erp-card p-4 sm:p-5">
              <div className="text-xs text-slate-500 font-medium">B2C Unregistered Sales</div>
              <div className="mt-1.5 font-mono text-xl font-bold text-slate-900 tabular-nums">
                {b2cInvoices.length} ·{' '}
                {formatINR(
                  b2cInvoices.reduce((s, i) => s + i.grandTotal, 0),
                  false
                )}
              </div>
            </div>
            <div className="erp-card p-4 sm:p-5">
              <div className="text-xs text-slate-500 font-medium">
                Net Taxable Outward {returnInvoices.length > 0 ? `(-${returnInvoices.length} CN)` : ''}
              </div>
              <div className="mt-1.5 font-mono text-xl font-bold text-slate-900 tabular-nums">
                {formatINR(gstr3b.outward.taxable)}
              </div>
            </div>
            <div className="erp-card p-4 sm:p-5">
              <div className="text-xs text-slate-500 font-medium">Net Output GST</div>
              <div className="mt-1.5 font-mono text-xl font-bold text-[#1E3A8A] tabular-nums">
                {formatINR(gstr3b.outTotal)}
              </div>
            </div>
          </div>

          {/* Section Switcher */}
          <div className="erp-card overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200/80 flex items-center justify-between gap-3 overflow-x-auto bg-slate-50/40">
              <div className="erp-segmented flex items-center gap-1">
                {[
                  { id: 'B2B', label: `B2B Invoices (${b2bInvoices.length})` },
                  { id: 'B2C', label: `B2C Sales (${b2cInvoices.length})` },
                  { id: 'RETURN', label: `Credit Notes (${returnInvoices.length})` },
                  { id: 'HSN', label: `HSN Summary (${hsnSummary.length})` },
                ].map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => setGstr1Section(s.id as 'B2B' | 'B2C' | 'RETURN' | 'HSN')}
                    className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-all whitespace-nowrap shrink-0 ${
                      gstr1Section === s.id
                        ? 'bg-white text-slate-900 shadow-xs font-semibold'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {s.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="md:hidden divide-y divide-slate-100">
              {gstr1Section === 'HSN' ? (
                hsnSummary.length === 0 ? (
                  <div className="py-10 px-4 text-center text-xs text-slate-400">
                    No HSN summary data for the selected period.
                  </div>
                ) : (
                  hsnSummary.map((h) => (
                    <div key={`${h.hsn}-${h.gstRate}`} className="p-4 flex items-start justify-between gap-2">
                      <div>
                        <div className="font-mono text-xs font-bold text-slate-900">
                          HSN {h.hsn} · {h.gstRate}% GST
                        </div>
                        <div className="text-xs text-slate-500 font-mono mt-0.5">
                          Qty {h.totalQty} · Taxable {formatINR(h.taxable)}
                        </div>
                      </div>
                      <div className="text-right font-mono shrink-0">
                        <div className="text-sm font-bold text-slate-900 tabular-nums">
                          {formatINR(h.totalValue)}
                        </div>
                        <div className="text-[11px] text-slate-500 tabular-nums">
                          Tax {formatINR(h.cgst + h.sgst + h.igst)}
                        </div>
                      </div>
                    </div>
                  ))
                )
              ) : activeGstr1List.length === 0 ? (
                <div className="py-10 px-4 text-center text-xs text-slate-400">
                  No vouchers in this section for the selected period.
                </div>
              ) : (
                activeGstr1List.map((inv) => (
                  <div key={inv.id} className="p-4 space-y-2.5">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="font-mono text-xs font-bold text-[#1E3A8A]">
                          {inv.invoiceNo} · {formatDateIN(inv.date)}
                        </div>
                        <div className="font-semibold text-sm text-slate-900 truncate mt-0.5">
                          {inv.partyName}
                        </div>
                        <div className="text-[11px] font-mono text-slate-500">
                          {inv.partyGstin || 'Unregistered'} · {inv.partyStateCode}-{inv.partyStateName}
                        </div>
                      </div>
                      <div className="text-right font-mono shrink-0">
                        <div className="text-sm font-bold text-slate-900 tabular-nums">
                          {formatINR(inv.grandTotal)}
                        </div>
                        <div className="text-[11px] text-slate-500 tabular-nums">
                          Tax {formatINR(inv.cgstTotal + inv.sgstTotal + inv.igstTotal)}
                        </div>
                      </div>
                    </div>
                    <div className="flex items-center justify-end gap-1.5 pt-1">
                      <button
                        type="button"
                        onClick={() => onPrintInvoice(inv)}
                        className="erp-action-btn min-h-[38px] text-[#1E3A8A] bg-blue-50/70 hover:bg-blue-100"
                      >
                        <Printer className="w-3.5 h-3.5" />
                        Print
                      </button>
                      {isAdmin && (
                        <>
                          <button
                            type="button"
                            onClick={() => onEditInvoice(inv)}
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
                ))
              )}
            </div>

            <div className="hidden md:block overflow-x-auto">
              {gstr1Section === 'HSN' ? (
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr>
                      <th className="erp-table-th">HSN Code</th>
                      <th className="erp-table-th text-right">GST %</th>
                      <th className="erp-table-th text-right">Net Qty</th>
                      <th className="erp-table-th text-right">Taxable Value</th>
                      <th className="erp-table-th text-right">CGST</th>
                      <th className="erp-table-th text-right">SGST</th>
                      <th className="erp-table-th text-right">IGST</th>
                      <th className="erp-table-th text-right">Total Value</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-sm">
                    {hsnSummary.map((h) => (
                      <tr key={`${h.hsn}-${h.gstRate}`} className="hover:bg-slate-50/90 transition-colors">
                        <td className="py-3 px-4 font-mono text-xs font-semibold text-slate-900">
                          {h.hsn}
                        </td>
                        <td className="py-3 px-4 text-right font-mono text-xs tabular-nums">
                          {h.gstRate}%
                        </td>
                        <td className="py-3 px-4 text-right font-mono text-xs tabular-nums">
                          {h.totalQty}
                        </td>
                        <td className="py-3 px-4 text-right font-mono text-xs tabular-nums">
                          {formatINR(h.taxable)}
                        </td>
                        <td className="py-3 px-4 text-right font-mono text-xs tabular-nums">
                          {formatINR(h.cgst)}
                        </td>
                        <td className="py-3 px-4 text-right font-mono text-xs tabular-nums">
                          {formatINR(h.sgst)}
                        </td>
                        <td className="py-3 px-4 text-right font-mono text-xs tabular-nums">
                          {formatINR(h.igst)}
                        </td>
                        <td className="py-3 px-4 text-right font-mono text-xs font-semibold tabular-nums">
                          {formatINR(h.totalValue)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              ) : (
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr>
                      <th className="erp-table-th">Voucher No</th>
                      <th className="erp-table-th">Date</th>
                      <th className="erp-table-th">Receiver Name &amp; GSTIN</th>
                      <th className="erp-table-th">POS</th>
                      <th className="erp-table-th text-right">Taxable</th>
                      <th className="erp-table-th text-right">CGST</th>
                      <th className="erp-table-th text-right">SGST</th>
                      <th className="erp-table-th text-right">IGST</th>
                      <th className="erp-table-th text-right">Value</th>
                      <th className="erp-table-th text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-sm">
                    {activeGstr1List.length === 0 ? (
                      <tr>
                        <td colSpan={10} className="py-12 text-center text-xs text-slate-400">
                          No vouchers in this section for the selected period.
                        </td>
                      </tr>
                    ) : (
                      activeGstr1List.map((inv) => (
                        <tr key={inv.id} className="hover:bg-slate-50/90 transition-colors">
                          <td className="py-3 px-4 font-mono text-xs font-semibold text-slate-900 whitespace-nowrap">
                            {inv.invoiceNo}
                          </td>
                          <td className="py-3 px-4 font-mono text-xs text-slate-600 tabular-nums whitespace-nowrap">
                            {formatDateIN(inv.date)}
                          </td>
                          <td className="py-3 px-4 max-w-[230px]">
                            <div className="font-medium text-slate-900 truncate">{inv.partyName}</div>
                            <div className="font-mono text-[11px] text-slate-500">
                              {inv.partyGstin || 'Unregistered'}
                            </div>
                          </td>
                          <td className="py-3 px-4 text-xs text-slate-600 whitespace-nowrap">
                            {inv.partyStateCode}-{inv.partyStateName}
                          </td>
                          <td className="py-3 px-4 text-right font-mono text-xs tabular-nums">
                            {formatINR(inv.taxableTotal)}
                          </td>
                          <td className="py-3 px-4 text-right font-mono text-xs tabular-nums">
                            {formatINR(inv.cgstTotal)}
                          </td>
                          <td className="py-3 px-4 text-right font-mono text-xs tabular-nums">
                            {formatINR(inv.sgstTotal)}
                          </td>
                          <td className="py-3 px-4 text-right font-mono text-xs tabular-nums">
                            {formatINR(inv.igstTotal)}
                          </td>
                          <td className="py-3 px-4 text-right font-mono text-xs font-semibold tabular-nums text-slate-900">
                            {formatINR(inv.grandTotal)}
                          </td>
                          <td className="py-3 px-4 text-right whitespace-nowrap">
                            <div className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => onPrintInvoice(inv)}
                                className="p-1.5 text-slate-500 hover:text-[#1E3A8A] hover:bg-blue-50 rounded-lg transition-colors"
                                title="Print invoice"
                              >
                                <Printer className="w-3.5 h-3.5" />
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
                                    title="Delete voucher"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                </>
                              )}
                            </div>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              )}
            </div>
          </div>
        </div>
      ) : (
        /* GSTR-3B Summary */
        <div className="erp-card overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200/80">
            <h2 className="font-display text-base font-semibold text-slate-900">
              GSTR-3B Return Summary (Rule 88A Cross-Head ITC Set-Off)
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Net Outward Output Tax (Sales minus Credit Notes) vs Eligible Purchase Input Tax Credit (ITC)
            </p>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr>
                  <th className="erp-table-th px-5">GSTR-3B Table Description</th>
                  <th className="erp-table-th text-right">Taxable Value</th>
                  <th className="erp-table-th text-right">IGST</th>
                  <th className="erp-table-th text-right">CGST</th>
                  <th className="erp-table-th text-right">SGST</th>
                  <th className="erp-table-th px-5 text-right">Total Tax</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                <tr>
                  <td className="py-3.5 px-5">
                    <div className="font-semibold text-slate-900">
                      3.1 Net Outward Taxable Supplies
                    </div>
                    <div className="text-xs text-slate-500">
                      {salesInvoices.length} sales invoices
                      {returnInvoices.length > 0
                        ? ` minus ${returnInvoices.length} credit notes`
                        : ''}
                    </div>
                  </td>
                  <td className="py-3.5 px-4 text-right font-mono tabular-nums">
                    {formatINR(gstr3b.outward.taxable)}
                  </td>
                  <td className="py-3.5 px-4 text-right font-mono tabular-nums">
                    {formatINR(gstr3b.outward.igst)}
                  </td>
                  <td className="py-3.5 px-4 text-right font-mono tabular-nums">
                    {formatINR(gstr3b.outward.cgst)}
                  </td>
                  <td className="py-3.5 px-4 text-right font-mono tabular-nums">
                    {formatINR(gstr3b.outward.sgst)}
                  </td>
                  <td className="py-3.5 px-5 text-right font-mono font-semibold tabular-nums text-slate-900">
                    {formatINR(gstr3b.outTotal)}
                  </td>
                </tr>

                <tr>
                  <td className="py-3.5 px-5">
                    <div className="font-semibold text-slate-900">
                      4. Eligible ITC (Input Tax Credit from Purchases)
                    </div>
                    <div className="text-xs text-slate-500">
                      From {purchaseInvoices.length} purchase vouchers
                    </div>
                  </td>
                  <td className="py-3.5 px-4 text-right font-mono tabular-nums">
                    {formatINR(gstr3b.itc.taxable)}
                  </td>
                  <td className="py-3.5 px-4 text-right font-mono tabular-nums text-emerald-700">
                    -{formatINR(gstr3b.itc.igst)}
                  </td>
                  <td className="py-3.5 px-4 text-right font-mono tabular-nums text-emerald-700">
                    -{formatINR(gstr3b.itc.cgst)}
                  </td>
                  <td className="py-3.5 px-4 text-right font-mono tabular-nums text-emerald-700">
                    -{formatINR(gstr3b.itc.sgst)}
                  </td>
                  <td className="py-3.5 px-5 text-right font-mono font-semibold tabular-nums text-emerald-700">
                    -{formatINR(gstr3b.itcTotal)}
                  </td>
                </tr>

                <tr className="bg-[#0F1B44] text-white">
                  <td className="py-4 px-5">
                    <div className="font-display font-bold text-white">
                      Net GST Tax Payable (After Rule 88A ITC Set-off)
                    </div>
                    <div className="text-xs text-blue-200 mt-0.5">
                      {gstr3b.itcBalance > 0
                        ? `ITC Credit Carried Forward: ${formatINR(gstr3b.itcBalance)}`
                        : 'Payable via Electronic Cash Ledger'}
                    </div>
                  </td>
                  <td className="py-4 px-4 text-right font-mono text-blue-200/70">-</td>
                  <td className="py-4 px-4 text-right font-mono font-semibold tabular-nums">
                    {formatINR(gstr3b.netIGST)}
                  </td>
                  <td className="py-4 px-4 text-right font-mono font-semibold tabular-nums">
                    {formatINR(gstr3b.netCGST)}
                  </td>
                  <td className="py-4 px-4 text-right font-mono font-semibold tabular-nums">
                    {formatINR(gstr3b.netSGST)}
                  </td>
                  <td className="py-4 px-5 text-right font-mono text-lg font-bold tabular-nums text-white">
                    {formatINR(gstr3b.netPayable)}
                  </td>
                </tr>
              </tbody>
            </table>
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
        busy={deleting}
        onConfirm={async () => {
          if (!confirmDeleteInv) return;
          setDeleting(true);
          setActionError('');
          try {
            await deleteInvoice(confirmDeleteInv.id);
            setConfirmDeleteInv(null);
          } catch (err) {
            setActionError(err instanceof Error ? err.message : 'Unable to delete voucher.');
            setConfirmDeleteInv(null);
          } finally {
            setDeleting(false);
          }
        }}
        onCancel={() => setConfirmDeleteInv(null)}
      />
    </div>
  );
};
