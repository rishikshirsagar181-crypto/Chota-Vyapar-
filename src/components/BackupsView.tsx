import React, { useState } from 'react';
import {
  DatabaseBackup,
  Download,
  RotateCcw,
  Trash2,
  CheckCircle2,
  Clock,
  AlertCircle,
} from 'lucide-react';
import { useERP } from '../context/ERPContext';
import { ShopBackup } from '../types/erp';
import { getTodayISO } from '../utils/gst';
import { ConfirmDialog } from './ConfirmDialog';

export const BackupsView: React.FC = () => {
  const { state, createBackup, restoreBackup, deleteBackup, updateBusiness } = useERP();
  const [busy, setBusy] = useState(false);
  const [confirmRestoreId, setConfirmRestoreId] = useState<string | null>(null);
  const [confirmDeleteBackup, setConfirmDeleteBackup] = useState<ShopBackup | null>(null);
  const [deletingBackup, setDeletingBackup] = useState(false);
  const [message, setMessage] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  const handleManualBackup = async () => {
    setBusy(true);
    setMessage('');
    setErrorMsg('');
    try {
      await createBackup('MANUAL');
      setMessage('Cloud backup snapshot created successfully.');
      setTimeout(() => setMessage(''), 4000);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to create backup snapshot.');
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
    a.download = `chota-vyapar-backup-${getTodayISO()}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const handleRestore = async (bk: ShopBackup) => {
    setBusy(true);
    setMessage('');
    setErrorMsg('');
    try {
      await restoreBackup(bk);
      setConfirmRestoreId(null);
      setMessage('Shop data restored cleanly from cloud backup snapshot.');
      setTimeout(() => setMessage(''), 5000);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to restore backup snapshot.');
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmDeleteBackup = async () => {
    if (!confirmDeleteBackup) return;
    setDeletingBackup(true);
    setErrorMsg('');
    try {
      await deleteBackup(confirmDeleteBackup.id);
      setConfirmDeleteBackup(null);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to delete backup snapshot.');
      setConfirmDeleteBackup(null);
    } finally {
      setDeletingBackup(false);
    }
  };

  const handleScheduleChange = async (hours: number) => {
    setErrorMsg('');
    try {
      await updateBusiness({ backupScheduleHours: hours });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to update backup schedule.');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900 tracking-tight">
            Cloud Snapshots &amp; Backups
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            Scheduled cloud snapshots, point-in-time recovery, and local JSON archive download
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={() => handleDownloadJSON()}
            className="erp-btn-secondary whitespace-nowrap"
          >
            <Download className="w-4 h-4 text-slate-500" />
            Export JSON
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={handleManualBackup}
            className="erp-btn-primary whitespace-nowrap"
          >
            <DatabaseBackup className="w-4 h-4" />
            {busy ? 'Backing Up...' : 'Backup Now'}
          </button>
        </div>
      </div>

      {message && (
        <div className="flex items-center gap-2 text-xs font-medium text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-xl px-4 py-3">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          {message}
        </div>
      )}

      {errorMsg && (
        <div className="flex items-center gap-2 text-xs font-medium text-red-700 bg-red-50 border border-red-200 rounded-xl px-4 py-3">
          <AlertCircle className="w-4 h-4 shrink-0" />
          {errorMsg}
        </div>
      )}

      {/* Automated Backup Schedule Card */}
      <div className="erp-card p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3.5">
          <div className="w-10 h-10 rounded-xl bg-[#1E3A8A]/10 text-[#1E3A8A] flex items-center justify-center shrink-0">
            <Clock className="w-5 h-5" />
          </div>
          <div>
            <div className="font-display font-semibold text-slate-900 text-sm">
              Automated Cloud Backup Schedule
            </div>
            <div className="text-xs text-slate-500 mt-0.5">
              Last backup:{' '}
              <span className="font-mono text-slate-700 font-medium">
                {state.business.lastBackupAt
                  ? new Date(state.business.lastBackupAt).toLocaleString('en-IN')
                  : 'No snapshot yet'}
              </span>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2.5">
          <label className="text-xs font-semibold text-slate-600 whitespace-nowrap">
            Auto-Backup Interval:
          </label>
          <select
            value={state.business.backupScheduleHours ?? 24}
            onChange={(e) => handleScheduleChange(Number(e.target.value))}
            className="erp-input py-1.5 text-xs font-semibold bg-white w-auto"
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
      <div className="erp-card overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-100">
          <h2 className="font-display text-base font-bold text-slate-900">
            Saved Cloud Snapshots ({state.backups.length})
          </h2>
        </div>

        {state.backups.length === 0 ? (
          <div className="p-12 text-center flex flex-col items-center gap-2.5">
            <div className="w-11 h-11 rounded-2xl bg-slate-100 flex items-center justify-center text-slate-400">
              <DatabaseBackup className="w-5 h-5" />
            </div>
            <p className="font-semibold text-slate-700 text-sm">No cloud backups created yet</p>
            <p className="text-xs text-slate-500">
              Click &quot;Backup Now&quot; above to save a point-in-time snapshot.
            </p>
          </div>
        ) : (
          <>
            {/* Mobile Snapshot Cards */}
            <div className="md:hidden divide-y divide-slate-100">
              {state.backups.map((bk) => (
                <div key={bk.id} className="p-4 space-y-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="font-mono text-xs font-bold text-[#1E3A8A]">
                        {bk.trigger} ·{' '}
                        {bk.createdAtMs ? new Date(bk.createdAtMs).toLocaleString('en-IN') : '-'}
                      </div>
                      <div className="text-xs text-slate-600 mt-0.5">
                        By {bk.createdByName}
                      </div>
                      <div className="text-xs font-mono text-slate-500 mt-0.5">
                        {bk.itemCount} items · {bk.partyCount} parties · {bk.invoiceCount} bills
                      </div>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center justify-end gap-1.5 pt-1">
                    <button
                      type="button"
                      onClick={() => handleDownloadJSON(bk)}
                      className="erp-action-btn min-h-[38px] text-slate-700 bg-slate-100 hover:bg-slate-200"
                    >
                      <Download className="w-3.5 h-3.5" />
                      JSON
                    </button>
                    {confirmRestoreId === bk.id ? (
                      <>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => handleRestore(bk)}
                          className="px-3 py-1.5 min-h-[38px] text-xs font-semibold text-white bg-amber-600 hover:bg-amber-700 rounded-xl"
                        >
                          Confirm Restore
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmRestoreId(null)}
                          className="erp-action-btn min-h-[38px] text-slate-600 bg-slate-100"
                        >
                          Cancel
                        </button>
                      </>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmRestoreId(bk.id)}
                        className="erp-action-btn min-h-[38px] text-[#1E3A8A] bg-blue-50/70 hover:bg-blue-100"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        Restore
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteBackup(bk)}
                      className="erp-action-btn min-h-[38px] text-red-700 bg-red-50 hover:bg-red-100"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      Delete
                    </button>
                  </div>
                </div>
              ))}
            </div>

            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200">
                    <th className="erp-table-th">Snapshot Time</th>
                    <th className="erp-table-th">Trigger</th>
                    <th className="erp-table-th">Created By</th>
                    <th className="erp-table-th">Contents</th>
                    <th className="erp-table-th text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-sm">
                  {state.backups.map((bk) => (
                    <tr key={bk.id} className="hover:bg-slate-50/80 transition-colors">
                      <td className="py-3 px-4 font-mono text-xs text-slate-800 whitespace-nowrap">
                        {bk.createdAtMs
                          ? new Date(bk.createdAtMs).toLocaleString('en-IN')
                          : '-'}
                      </td>
                      <td className="py-3 px-4 text-xs font-mono font-semibold text-[#1E3A8A]">
                        {bk.trigger}
                      </td>
                      <td className="py-3 px-4 text-xs font-medium text-slate-700">
                        {bk.createdByName}
                      </td>
                      <td className="py-3 px-4 text-xs font-mono text-slate-600 tabular-nums">
                        {bk.itemCount} items · {bk.partyCount} parties · {bk.invoiceCount} bills
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => handleDownloadJSON(bk)}
                            className="p-1.5 text-slate-500 hover:text-[#1E3A8A] hover:bg-slate-100 rounded-lg transition-colors"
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
                                className="px-2.5 py-1 text-xs font-semibold text-white bg-amber-600 hover:bg-amber-700 rounded-lg transition-colors"
                              >
                                Confirm Restore
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmRestoreId(null)}
                                className="px-2.5 py-1 text-xs font-medium text-slate-600 hover:bg-slate-100 rounded-lg transition-colors"
                              >
                                Cancel
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmRestoreId(bk.id)}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-[#1E3A8A] hover:bg-[#1E3A8A]/10 rounded-lg transition-colors"
                            >
                              <RotateCcw className="w-3.5 h-3.5" />
                              Restore
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteBackup(bk)}
                            className="p-1.5 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors"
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
          </>
        )}
      </div>

      <ConfirmDialog
        open={Boolean(confirmDeleteBackup)}
        title="Delete Cloud Snapshot?"
        message={
          confirmDeleteBackup
            ? `Permanently delete ${confirmDeleteBackup.trigger} snapshot created on ${
                confirmDeleteBackup.createdAtMs
                  ? new Date(confirmDeleteBackup.createdAtMs).toLocaleString('en-IN')
                  : '-'
              }?`
            : ''
        }
        confirmLabel="Delete Snapshot"
        busy={deletingBackup}
        onConfirm={handleConfirmDeleteBackup}
        onCancel={() => setConfirmDeleteBackup(null)}
      />
    </div>
  );
};
