import React, { useMemo, useState } from 'react';
import { Printer, X, FileText, Receipt } from 'lucide-react';
import { BusinessProfile, Invoice } from '../types/erp';
import {
  buildUPIUri,
  formatDateIN,
  formatExpiryMY,
  formatINR,
  formatNumberIN,
  numberToIndianWords,
} from '../utils/gst';
import { UPIQRCode } from './UPIQRCode';

interface InvoicePrintModalProps {
  invoice: Invoice;
  business: BusinessProfile;
  onClose: () => void;
}

export const InvoicePrintModal: React.FC<InvoicePrintModalProps> = ({
  invoice,
  business,
  onClose,
}) => {
  const [format, setFormat] = useState<'A4' | 'THERMAL'>('A4');

  const upiUri = useMemo(
    () =>
      buildUPIUri({
        pa: business.upiId,
        pn: business.companyName,
        am: invoice.balanceAmount > 0 ? invoice.balanceAmount : invoice.grandTotal,
        tn: `Inv ${invoice.invoiceNo}`,
      }),
    [business.upiId, business.companyName, invoice]
  );

  // Group HSN summary for A4 Tax Invoice
  const hsnSummary = useMemo(() => {
    const map = new Map<
      string,
      {
        hsn: string;
        gstRate: number;
        taxable: number;
        cgst: number;
        sgst: number;
        igst: number;
        totalTax: number;
      }
    >();
    for (const item of invoice.items) {
      const key = `${item.hsn}-${item.gstRate}`;
      const existing = map.get(key) || {
        hsn: item.hsn || '-',
        gstRate: item.gstRate,
        taxable: 0,
        cgst: 0,
        sgst: 0,
        igst: 0,
        totalTax: 0,
      };
      existing.taxable += item.taxableAmount;
      existing.cgst += item.cgstAmount;
      existing.sgst += item.sgstAmount;
      existing.igst += item.igstAmount;
      existing.totalTax += item.cgstAmount + item.sgstAmount + item.igstAmount;
      map.set(key, existing);
    }
    return Array.from(map.values());
  }, [invoice.items]);

  const isSale = invoice.type === 'SALE';

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-3 sm:p-6 overflow-y-auto">
      <div className="bg-white rounded-xl border border-slate-200 shadow-xl w-full max-w-4xl max-h-[94vh] flex flex-col">
        {/* Modal Action Toolbar (hidden when printing) */}
        <div className="no-print flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 border-b border-slate-200 bg-slate-50 rounded-t-xl">
          <div className="flex items-center gap-3">
            <h3 className="font-display font-semibold text-slate-900 text-base">
              Print Preview · {invoice.invoiceNo}
            </h3>
            <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg">
              <button
                type="button"
                onClick={() => setFormat('A4')}
                className={`flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  format === 'A4'
                    ? 'bg-white text-[#1E3A8A] shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <FileText className="w-3.5 h-3.5" />
                A4 Tax Invoice
              </button>
              <button
                type="button"
                onClick={() => setFormat('THERMAL')}
                className={`flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  format === 'THERMAL'
                    ? 'bg-white text-[#1E3A8A] shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Receipt className="w-3.5 h-3.5" />
                80mm Thermal
              </button>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => window.print()}
              className="flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-[#1E3A8A] hover:bg-[#172554] rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              <Printer className="w-4 h-4" />
              Print Now
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-2 text-slate-500 hover:text-slate-900 hover:bg-slate-200/60 rounded-lg transition-colors"
              aria-label="Close print preview"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Printable Sheet Container */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-6 bg-slate-100 flex justify-center">
          <div id="print-invoice-area" className="w-full flex justify-center">
            {format === 'A4' ? (
              <div className="bg-white w-full max-w-[790px] border border-slate-300 p-6 text-slate-900 text-[12px] leading-snug">
                {/* Header */}
                <div className="flex justify-between items-start border-b-2 border-[#1E3A8A] pb-3 mb-3">
                  <div>
                    <div className="text-[11px] font-semibold tracking-wider text-[#1E3A8A] uppercase">
                      {isSale ? 'GST Tax Invoice' : 'Purchase Voucher'}
                    </div>
                    <h1 className="font-display text-xl font-bold text-slate-900 mt-0.5">
                      {business.companyName}
                    </h1>
                    <p className="text-slate-600 text-[11px] max-w-md">{business.address}</p>
                    <p className="text-slate-700 text-[11px] mt-1 font-mono">
                      GSTIN: <span className="font-semibold">{business.gstin}</span> · State:{' '}
                      {business.stateName} ({business.stateCode})
                    </p>
                    <p className="text-slate-600 text-[11px]">
                      Ph: {business.phone} · Email: {business.email}
                    </p>
                  </div>
                  <div className="text-right">
                    <div className="text-[11px] text-slate-500">Original for Recipient</div>
                    <div className="mt-2 border border-slate-300 rounded px-3 py-2 bg-slate-50 text-left min-w-[190px]">
                      <div className="flex justify-between gap-4">
                        <span className="text-slate-500">Invoice No:</span>
                        <span className="font-mono font-bold text-slate-900">
                          {invoice.invoiceNo}
                        </span>
                      </div>
                      <div className="flex justify-between gap-4 mt-1">
                        <span className="text-slate-500">Date:</span>
                        <span className="font-mono tabular-nums">
                          {formatDateIN(invoice.date)}
                        </span>
                      </div>
                      <div className="flex justify-between gap-4 mt-1">
                        <span className="text-slate-500">Mode:</span>
                        <span className="font-medium">{invoice.paymentMode}</span>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Party & Supply Details */}
                <div className="grid grid-cols-2 gap-4 border border-slate-300 rounded p-3 mb-3 bg-slate-50/50">
                  <div>
                    <div className="text-[10px] font-semibold uppercase text-slate-500 mb-0.5">
                      {isSale ? 'Billed To (Customer)' : 'Supplier Details'}
                    </div>
                    <div className="font-semibold text-sm text-slate-900">
                      {invoice.partyName}
                    </div>
                    <div className="text-slate-600 mt-0.5">
                      Mobile: <span className="font-mono">{invoice.partyMobile || '-'}</span>
                    </div>
                    <div className="text-slate-700 font-mono">
                      GSTIN: {invoice.partyGstin || 'Unregistered / Consumer'}
                    </div>
                  </div>
                  <div className="text-right">
                    <div className="text-[10px] font-semibold uppercase text-slate-500 mb-0.5">
                      Place of Supply &amp; Tax Regime
                    </div>
                    <div className="font-semibold text-slate-900">
                      {invoice.partyStateName} (Code: {invoice.partyStateCode})
                    </div>
                    <div className="text-slate-600 mt-0.5">
                      Tax Supply Type:{' '}
                      <span className="font-semibold text-[#1E3A8A]">
                        {invoice.taxMode === 'CGST_SGST'
                          ? 'Intra-State (CGST + SGST)'
                          : 'Inter-State (IGST)'}
                      </span>
                    </div>
                  </div>
                </div>

                {/* Line Items Table */}
                <table className="w-full border-collapse border border-slate-300 mb-3">
                  <thead>
                    <tr className="bg-slate-100 text-slate-700 text-[11px]">
                      <th className="border border-slate-300 px-2 py-1.5 text-left w-7">#</th>
                      <th className="border border-slate-300 px-2 py-1.5 text-left">
                        Item Description
                      </th>
                      <th className="border border-slate-300 px-1.5 py-1.5 text-left">HSN</th>
                      <th className="border border-slate-300 px-1.5 py-1.5 text-left">
                        Batch / Exp
                      </th>
                      <th className="border border-slate-300 px-1.5 py-1.5 text-right">MRP</th>
                      <th className="border border-slate-300 px-1.5 py-1.5 text-right">Qty</th>
                      <th className="border border-slate-300 px-1.5 py-1.5 text-right">Rate</th>
                      <th className="border border-slate-300 px-1.5 py-1.5 text-right">Disc%</th>
                      <th className="border border-slate-300 px-1.5 py-1.5 text-right">Taxable</th>
                      <th className="border border-slate-300 px-1.5 py-1.5 text-right">GST%</th>
                      <th className="border border-slate-300 px-2 py-1.5 text-right">Total</th>
                    </tr>
                  </thead>
                  <tbody>
                    {invoice.items.map((li, idx) => (
                      <tr key={li.id} className="align-top">
                        <td className="border border-slate-300 px-2 py-1.5 tabular-nums text-slate-500">
                          {idx + 1}
                        </td>
                        <td className="border border-slate-300 px-2 py-1.5 font-medium text-slate-900">
                          {li.itemName}
                        </td>
                        <td className="border border-slate-300 px-1.5 py-1.5 font-mono text-[11px]">
                          {li.hsn}
                        </td>
                        <td className="border border-slate-300 px-1.5 py-1.5 font-mono text-[10px]">
                          {li.batchNo} · {formatExpiryMY(li.expiryDate)}
                        </td>
                        <td className="border border-slate-300 px-1.5 py-1.5 text-right tabular-nums font-mono">
                          {formatNumberIN(li.mrp)}
                        </td>
                        <td className="border border-slate-300 px-1.5 py-1.5 text-right tabular-nums font-mono">
                          {li.qty}
                          {li.freeQty > 0 ? `+${li.freeQty}` : ''}
                        </td>
                        <td className="border border-slate-300 px-1.5 py-1.5 text-right tabular-nums font-mono">
                          {formatNumberIN(li.rate)}
                        </td>
                        <td className="border border-slate-300 px-1.5 py-1.5 text-right tabular-nums font-mono">
                          {li.discountPct ? `${li.discountPct}%` : '-'}
                        </td>
                        <td className="border border-slate-300 px-1.5 py-1.5 text-right tabular-nums font-mono">
                          {formatNumberIN(li.taxableAmount)}
                        </td>
                        <td className="border border-slate-300 px-1.5 py-1.5 text-right tabular-nums font-mono">
                          {li.gstRate}%
                        </td>
                        <td className="border border-slate-300 px-2 py-1.5 text-right tabular-nums font-mono font-semibold">
                          {formatNumberIN(li.totalAmount)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>

                {/* HSN Tax Summary + Totals Grid */}
                <div className="grid grid-cols-12 gap-4 items-start mb-3">
                  <div className="col-span-7">
                    <div className="text-[10px] font-semibold uppercase text-slate-500 mb-1">
                      HSN-Wise Tax Summary
                    </div>
                    <table className="w-full border-collapse border border-slate-300 text-[11px]">
                      <thead>
                        <tr className="bg-slate-50">
                          <th className="border border-slate-300 px-2 py-1 text-left">HSN</th>
                          <th className="border border-slate-300 px-2 py-1 text-right">Taxable</th>
                          {invoice.taxMode === 'CGST_SGST' ? (
                            <>
                              <th className="border border-slate-300 px-2 py-1 text-right">CGST</th>
                              <th className="border border-slate-300 px-2 py-1 text-right">SGST</th>
                            </>
                          ) : (
                            <th className="border border-slate-300 px-2 py-1 text-right">IGST</th>
                          )}
                          <th className="border border-slate-300 px-2 py-1 text-right">Tax Amt</th>
                        </tr>
                      </thead>
                      <tbody>
                        {hsnSummary.map((h) => (
                          <tr key={`${h.hsn}-${h.gstRate}`}>
                            <td className="border border-slate-300 px-2 py-1 font-mono">
                              {h.hsn} ({h.gstRate}%)
                            </td>
                            <td className="border border-slate-300 px-2 py-1 text-right tabular-nums font-mono">
                              {formatNumberIN(h.taxable)}
                            </td>
                            {invoice.taxMode === 'CGST_SGST' ? (
                              <>
                                <td className="border border-slate-300 px-2 py-1 text-right tabular-nums font-mono">
                                  {formatNumberIN(h.cgst)}
                                </td>
                                <td className="border border-slate-300 px-2 py-1 text-right tabular-nums font-mono">
                                  {formatNumberIN(h.sgst)}
                                </td>
                              </>
                            ) : (
                              <td className="border border-slate-300 px-2 py-1 text-right tabular-nums font-mono">
                                {formatNumberIN(h.igst)}
                              </td>
                            )}
                            <td className="border border-slate-300 px-2 py-1 text-right tabular-nums font-mono font-medium">
                              {formatNumberIN(h.totalTax)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>

                    <div className="mt-2.5 text-[11px] bg-slate-50 border border-slate-200 rounded p-2">
                      <span className="text-slate-500">Amount in Words: </span>
                      <span className="font-semibold text-slate-900">
                        {numberToIndianWords(invoice.grandTotal)}
                      </span>
                    </div>
                  </div>

                  <div className="col-span-5 border border-slate-300 rounded p-3 bg-slate-50/40 space-y-1.5">
                    <div className="flex justify-between">
                      <span className="text-slate-600">Gross Subtotal</span>
                      <span className="font-mono tabular-nums">
                        {formatINR(invoice.subtotal)}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-600">Total Discount</span>
                      <span className="font-mono tabular-nums text-emerald-700">
                        -{formatINR(invoice.totalDiscount)}
                      </span>
                    </div>
                    <div className="flex justify-between border-t border-slate-200 pt-1">
                      <span className="text-slate-700 font-medium">Taxable Value</span>
                      <span className="font-mono tabular-nums font-medium">
                        {formatINR(invoice.taxableTotal)}
                      </span>
                    </div>
                    {invoice.taxMode === 'CGST_SGST' ? (
                      <>
                        <div className="flex justify-between">
                          <span className="text-slate-600">CGST Output</span>
                          <span className="font-mono tabular-nums">
                            {formatINR(invoice.cgstTotal)}
                          </span>
                        </div>
                        <div className="flex justify-between">
                          <span className="text-slate-600">SGST Output</span>
                          <span className="font-mono tabular-nums">
                            {formatINR(invoice.sgstTotal)}
                          </span>
                        </div>
                      </>
                    ) : (
                      <div className="flex justify-between">
                        <span className="text-slate-600">IGST Output</span>
                        <span className="font-mono tabular-nums">
                          {formatINR(invoice.igstTotal)}
                        </span>
                      </div>
                    )}
                    <div className="flex justify-between text-[11px] text-slate-500">
                      <span>Round Off</span>
                      <span className="font-mono tabular-nums">
                        {invoice.roundOff >= 0 ? '+' : ''}
                        {invoice.roundOff.toFixed(2)}
                      </span>
                    </div>
                    <div className="flex justify-between border-t-2 border-[#1E3A8A] pt-1.5 text-sm font-bold text-[#1E3A8A]">
                      <span>Grand Total</span>
                      <span className="font-mono tabular-nums">
                        {formatINR(invoice.grandTotal)}
                      </span>
                    </div>
                    <div className="flex justify-between text-[11px] pt-1 text-slate-600">
                      <span>Paid ({invoice.paymentMode})</span>
                      <span className="font-mono tabular-nums">{formatINR(invoice.paidAmount)}</span>
                    </div>
                    {invoice.balanceAmount > 0 && (
                      <div className="flex justify-between text-[11px] font-semibold text-red-700">
                        <span>Balance Due (Udhaar)</span>
                        <span className="font-mono tabular-nums">
                          {formatINR(invoice.balanceAmount)}
                        </span>
                      </div>
                    )}
                  </div>
                </div>

                {/* Footer: UPI QR + Bank + Terms + Signatory */}
                <div className="grid grid-cols-12 gap-4 border-t border-slate-300 pt-3 items-center">
                  <div className="col-span-3 flex items-center gap-2.5">
                    {isSale && (
                      <>
                        <UPIQRCode value={upiUri} size={78} />
                        <div className="text-[10px] leading-tight">
                          <div className="font-semibold text-slate-800">Scan &amp; Pay UPI</div>
                          <div className="font-mono text-slate-600 mt-0.5 break-all">
                            {business.upiId}
                          </div>
                        </div>
                      </>
                    )}
                  </div>
                  <div className="col-span-5 text-[10px] text-slate-600">
                    <div className="font-semibold text-slate-800 mb-0.5">
                      Bank Details &amp; Terms
                    </div>
                    <div>
                      {business.bankName} · A/C: <span className="font-mono">{business.accountNo}</span>{' '}
                      · IFSC: <span className="font-mono">{business.ifsc}</span>
                    </div>
                    <div className="whitespace-pre-line mt-1 text-slate-500">{business.terms}</div>
                  </div>
                  <div className="col-span-4 text-right flex flex-col justify-between h-full">
                    <div className="text-[10px] text-slate-500">For {business.companyName}</div>
                    <div className="mt-8 border-t border-slate-400 inline-block pt-1 text-[11px] font-semibold text-slate-800">
                      Authorized Signatory
                    </div>
                  </div>
                </div>
              </div>
            ) : (
              /* 80mm Thermal POS Receipt */
              <div className="bg-white w-[310px] border border-slate-300 p-4 text-slate-900 font-mono text-[11px] leading-tight">
                <div className="text-center border-b border-dashed border-slate-400 pb-2 mb-2">
                  <div className="font-display font-bold text-sm uppercase">
                    {business.companyName}
                  </div>
                  <div className="text-[10px] text-slate-600">{business.address}</div>
                  <div className="text-[10px] mt-0.5">Ph: {business.phone}</div>
                  <div className="text-[10px] font-semibold">GSTIN: {business.gstin}</div>
                </div>

                <div className="border-b border-dashed border-slate-400 pb-2 mb-2 text-[10px] space-y-0.5">
                  <div className="flex justify-between">
                    <span>Bill: {invoice.invoiceNo}</span>
                    <span>{formatDateIN(invoice.date)}</span>
                  </div>
                  <div>Party: {invoice.partyName}</div>
                  {invoice.partyGstin && <div>GSTIN: {invoice.partyGstin}</div>}
                </div>

                <div className="border-b border-dashed border-slate-400 pb-1 mb-1.5 flex justify-between font-bold text-[10px]">
                  <span className="w-28">Item</span>
                  <span className="w-10 text-right">Qty</span>
                  <span className="w-14 text-right">Rate</span>
                  <span className="w-16 text-right">Amt</span>
                </div>

                <div className="space-y-1.5 border-b border-dashed border-slate-400 pb-2 mb-2">
                  {invoice.items.map((li) => (
                    <div key={li.id}>
                      <div className="font-semibold truncate">{li.itemName}</div>
                      <div className="flex justify-between text-[10px] text-slate-700">
                        <span className="w-28">
                          HSN {li.hsn} · {li.gstRate}%
                        </span>
                        <span className="w-10 text-right tabular-nums">
                          {li.qty}
                          {li.freeQty > 0 ? `+${li.freeQty}` : ''}
                        </span>
                        <span className="w-14 text-right tabular-nums">
                          {li.rate.toFixed(2)}
                        </span>
                        <span className="w-16 text-right tabular-nums font-semibold text-slate-900">
                          {li.totalAmount.toFixed(2)}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>

                <div className="space-y-1 text-[11px] border-b border-dashed border-slate-400 pb-2 mb-2">
                  <div className="flex justify-between">
                    <span>Taxable Value</span>
                    <span className="tabular-nums">{invoice.taxableTotal.toFixed(2)}</span>
                  </div>
                  {invoice.taxMode === 'CGST_SGST' ? (
                    <>
                      <div className="flex justify-between">
                        <span>CGST</span>
                        <span className="tabular-nums">{invoice.cgstTotal.toFixed(2)}</span>
                      </div>
                      <div className="flex justify-between">
                        <span>SGST</span>
                        <span className="tabular-nums">{invoice.sgstTotal.toFixed(2)}</span>
                      </div>
                    </>
                  ) : (
                    <div className="flex justify-between">
                      <span>IGST</span>
                      <span className="tabular-nums">{invoice.igstTotal.toFixed(2)}</span>
                    </div>
                  )}
                  <div className="flex justify-between font-bold text-sm pt-1 border-t border-slate-300">
                    <span>NET PAYABLE</span>
                    <span className="tabular-nums">{formatINR(invoice.grandTotal)}</span>
                  </div>
                  <div className="flex justify-between text-[10px]">
                    <span>Paid ({invoice.paymentMode})</span>
                    <span>{formatINR(invoice.paidAmount)}</span>
                  </div>
                  {invoice.balanceAmount > 0 && (
                    <div className="flex justify-between text-[10px] font-bold">
                      <span>Balance Due</span>
                      <span>{formatINR(invoice.balanceAmount)}</span>
                    </div>
                  )}
                </div>

                {isSale && (
                  <div className="flex flex-col items-center pt-1">
                    <UPIQRCode value={upiUri} size={96} />
                    <div className="text-[10px] mt-1 font-semibold">Scan to Pay via UPI</div>
                    <div className="text-[9px] text-slate-600">{business.upiId}</div>
                  </div>
                )}

                <div className="text-center text-[10px] text-slate-600 mt-3 pt-2 border-t border-dashed border-slate-400">
                  Thank you for your business!
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
