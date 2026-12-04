import React, { useState } from 'react';
import {
  DatabaseBackup,
  Download,
  RotateCcw,
  Trash2,
  CheckCircle2,
  Clock,
} from 'lucide-react';
import { useERP } from '../context/ERPContext';
import { ShopBackup } from '../types/erp';
import { getTodayISO } from '../utils/gst';

export const BackupsView: React.FC = () => {
  const { state, createBackup, restoreBackup, deleteBackup, updateBusiness } = useERP();
  const [busy, setBusy] = useState(false);
  const [confirmRestoreId, setConfirmRestoreId] = useState<string | null>(null);
  const [message, setMessage] = useState('');

  const handleManualBackup = async () => {
    setBusy(true);
    setMessage('');
    try {
      await createBackup('MANUAL');
      setMessage('Cloud backup snapshot created successfully.');
      setTimeout(() => setMessage(''), 4000);
    } finally {
      setBusy(false);
    }
  };

  const handleDownloadJSON = (bk?: ShopBackup) => {
    const payload = bk
      ? bk.snapshot
      : {
          exportedAt: new Date().toISOString(),
          business: state.business,
          items: state.items,
          parties: state.parties,
          invoices: state.invoices,
          payments: state.payments,
          stockMovements: state.stockMovements,
        };
    const blob = new Blob([JSON.stringify(payload, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `vyaparmarg-backup-${getTodayISO()}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const handleRestore = async (bk: ShopBackup) => {
    setBusy(true);
    setMessage('');
    try {
      await restoreBackup(bk);
      setConfirmRestoreId(null);
      setMessage('Shop data restored cleanly from cloud backup snapshot.');
      setTimeout(() => setMessage(''), 5000);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900 tracking-tight">
            Database Rules &amp; Automated Backups
          </h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Scheduled cloud snapshots, point-in-time recovery, and local JSON archive download
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => handleDownloadJSON()}
            className="flex items-center gap-1.5 px-3.5 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg whitespace-nowrap"
          >
            <Download className="w-4 h-4 text-slate-500" />
            Export JSON
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={handleManualBackup}
            className="flex items-center gap-1.5 px-4 py-2 text-sm font-semibold text-white bg-[#1E3A8A] hover:bg-[#172554] disabled:opacity-60 rounded-lg whitespace-nowrap"
          >
            <DatabaseBackup className="w-4 h-4" />
            {busy ? 'Backing Up...' : 'Backup Now'}
          </button>
        </div>
      </div>

      {message && (
        <div className="flex items-center gap-2 text-xs font-medium text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-lg px-4 py-2.5">
          <CheckCircle2 className="w-4 h-4" />
          {message}
        </div>
      )}

      {/* Automated Backup Schedule Card */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <Clock className="w-5 h-5 text-[#1E3A8A] shrink-0 mt-0.5" />
          <div>
            <div className="font-display font-semibold text-slate-900 text-sm">
              Automated Cloud Backup Schedule
            </div>
            <div className="text-xs text-slate-500 mt-0.5">
              Last backup:{' '}
              <span className="font-mono text-slate-700">
                {state.business.lastBackupAt
                  ? new Date(state.business.lastBackupAt).toLocaleString('en-IN')
                  : 'No snapshot yet'}
              </span>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <label className="text-xs font-medium text-slate-600">Auto-Backup Interval:</label>
          <select
            value={state.business.backupScheduleHours || 24}
            onChange={(e) =>
              updateBusiness({ backupScheduleHours: Number(e.target.value) })
            }
            className="px-3 py-1.5 text-xs font-medium border border-slate-300 rounded-lg bg-white focus:outline-none focus:border-[#1E3A8A]"
          >
            <option value={6}>Every 6 Hours</option>
            <option value={12}>Every 12 Hours</option>
            <option value={24}>Daily (24 Hours)</option>
            <option value={72}>Every 3 Days</option>
            <option value={0}>Manual Only</option>
          </select>
        </div>
      </div>

      {/* Backups List */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200">
          <h2 className="font-display text-base font-semibold text-slate-900">
            Saved Cloud Snapshots ({state.backups.length})
          </h2>
        </div>

        {state.backups.length === 0 ? (
          <div className="p-10 text-center text-slate-500 text-sm">
            No cloud backups created yet. Click &quot;Backup Now&quot; to save a snapshot.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
                  <th className="py-2.5 px-4">Snapshot Time</th>
                  <th className="py-2.5 px-4">Trigger</th>
                  <th className="py-2.5 px-4">Created By</th>
                  <th className="py-2.5 px-4">Contents</th>
                  <th className="py-2.5 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {state.backups.map((bk) => (
                  <tr key={bk.id} className="hover:bg-slate-50/80">
                    <td className="py-2.5 px-4 font-mono text-xs text-slate-800 whitespace-nowrap">
                      {bk.createdAtMs
                        ? new Date(bk.createdAtMs).toLocaleString('en-IN')
                        : '-'}
                    </td>
                    <td className="py-2.5 px-4 text-xs font-mono font-semibold text-[#1E3A8A]">
                      {bk.trigger}
                    </td>
                    <td className="py-2.5 px-4 text-xs text-slate-700">{bk.createdByName}</td>
                    <td className="py-2.5 px-4 text-xs font-mono text-slate-600 tabular-nums">
                      {bk.itemCount} items · {bk.partyCount} parties · {bk.invoiceCount} bills
                    </td>
                    <td className="py-2.5 px-4 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => handleDownloadJSON(bk)}
                          className="p-1.5 text-slate-500 hover:text-[#1E3A8A] rounded"
                          title="Download JSON snapshot"
                        >
                          <Download className="w-3.5 h-3.5" />
                        </button>
                        {confirmRestoreId === bk.id ? (
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => handleRestore(bk)}
                              className="px-2 py-1 text-xs font-semibold text-white bg-amber-600 rounded"
                            >
                              Confirm Restore
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmRestoreId(null)}
                              className="px-2 py-1 text-xs text-slate-600 hover:bg-slate-100 rounded"
                            >
                              Cancel
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmRestoreId(bk.id)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-[#1E3A8A] hover:bg-slate-100 rounded"
                          >
                            <RotateCcw className="w-3.5 h-3.5" />
                            Restore
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => deleteBackup(bk.id)}
                          className="p-1.5 text-slate-400 hover:text-red-600 rounded"
                          title="Delete snapshot"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
