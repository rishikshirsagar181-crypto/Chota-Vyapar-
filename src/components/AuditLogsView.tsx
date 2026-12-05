import React, { useMemo, useState } from 'react';
import { Search, Download, ShieldAlert } from 'lucide-react';
import { useERP } from '../context/ERPContext';
import { AuditAction } from '../types/erp';
import { exportToCSV, getTodayISO } from '../utils/gst';

export const AuditLogsView: React.FC = () => {
  const { state } = useERP();
  const [search, setSearch] = useState('');
  const [actionFilter, setActionFilter] = useState<'ALL' | AuditAction>('ALL');

  const filteredLogs = useMemo(() => {
    const q = search.trim().toLowerCase();
    return state.auditLogs.filter((log) => {
      if (actionFilter !== 'ALL' && log.action !== actionFilter) return false;
      if (!q) return true;
      return (
        log.summary.toLowerCase().includes(q) ||
        log.actorName.toLowerCase().includes(q) ||
        log.actorEmail.toLowerCase().includes(q) ||
        log.entityName.toLowerCase().includes(q) ||
        log.entityType.toLowerCase().includes(q)
      );
    });
  }, [state.auditLogs, search, actionFilter]);

  const handleExportLogs = () => {
    exportToCSV(
      `audit-logs-${getTodayISO()}.csv`,
      ['Timestamp', 'Actor', 'Email', 'Role', 'Action', 'Entity Type', 'Entity Name', 'Summary'],
      filteredLogs.map((l) => [
        l.createdAtMs ? new Date(l.createdAtMs).toISOString() : '',
        l.actorName,
        l.actorEmail,
        l.actorRole,
        l.action,
        l.entityType,
        l.entityName,
        l.summary,
      ])
    );
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900 tracking-tight">
            Immutable Audit Logs
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            Tamper-proof trail of every Create, Edit, Delete, Stock Adjustment, and Backup
          </p>
        </div>
        <button
          type="button"
          onClick={handleExportLogs}
          className="erp-btn-secondary whitespace-nowrap shrink-0 self-start sm:self-auto"
        >
          <Download className="w-4 h-4 text-slate-500" />
          Export Audit CSV
        </button>
      </div>

      {/* Filters */}
      <div className="erp-card p-3.5 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by user, entity, invoice no, or description..."
            className="erp-input pl-9"
          />
        </div>

        <div className="erp-segmented flex-wrap self-start">
          {(['ALL', 'CREATE', 'UPDATE', 'DELETE', 'BACKUP', 'RESTORE', 'AUTH'] as const).map(
            (act) => (
              <button
                key={act}
                type="button"
                onClick={() => setActionFilter(act)}
                className={`px-2.5 py-1.5 text-xs font-semibold rounded-lg transition-all whitespace-nowrap shrink-0 ${
                  actionFilter === act
                    ? 'bg-white text-[#1E3A8A] shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {act === 'ALL' ? 'All Events' : act}
              </button>
            )
          )}
        </div>
      </div>

      {/* Audit Table */}
      <div className="erp-card overflow-hidden">
        {filteredLogs.length === 0 ? (
          <div className="p-12 text-center flex flex-col items-center gap-2.5">
            <div className="w-11 h-11 rounded-2xl bg-slate-100 flex items-center justify-center text-slate-400">
              <ShieldAlert className="w-5 h-5" />
            </div>
            <p className="font-semibold text-slate-700 text-sm">No audit events recorded</p>
            <p className="text-xs text-slate-500">
              Try adjusting your event type filter or search term.
            </p>
          </div>
        ) : (
          <>
            <div className="md:hidden divide-y divide-slate-100">
              {filteredLogs.map((log) => (
                <div key={log.id} className="p-4 space-y-1.5">
                  <div className="flex items-center justify-between gap-2 text-xs font-mono">
                    <span
                      className={`font-bold ${
                        log.action === 'DELETE'
                          ? 'text-red-700'
                          : log.action === 'UPDATE'
                            ? 'text-amber-700'
                            : log.action === 'CREATE'
                              ? 'text-emerald-700'
                              : 'text-[#1E3A8A]'
                      }`}
                    >
                      {log.action} · {log.entityType}
                    </span>
                    <span className="text-slate-500 tabular-nums">
                      {log.createdAtMs
                        ? new Date(log.createdAtMs).toLocaleString('en-IN', {
                            day: '2-digit',
                            month: 'short',
                            hour: '2-digit',
                            minute: '2-digit',
                          })
                        : '-'}
                    </span>
                  </div>
                  <div className="text-xs font-semibold text-slate-900">
                    {log.actorName}{' '}
                    <span className="font-mono font-normal text-slate-500">
                      ({log.actorRole})
                    </span>
                  </div>
                  <div className="text-xs text-slate-700 leading-relaxed">{log.summary}</div>
                </div>
              ))}
            </div>

            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200">
                    <th className="erp-table-th">Time</th>
                    <th className="erp-table-th">User &amp; Role</th>
                    <th className="erp-table-th">Action</th>
                    <th className="erp-table-th">Module</th>
                    <th className="erp-table-th">Details</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-sm">
                  {filteredLogs.map((log) => (
                    <tr key={log.id} className="hover:bg-slate-50/80 transition-colors">
                      <td className="py-3 px-4 font-mono text-xs text-slate-500 tabular-nums whitespace-nowrap">
                        {log.createdAtMs
                          ? new Date(log.createdAtMs).toLocaleString('en-IN', {
                              day: '2-digit',
                              month: 'short',
                              hour: '2-digit',
                              minute: '2-digit',
                            })
                          : '-'}
                      </td>
                      <td className="py-3 px-4 text-xs whitespace-nowrap">
                        <div className="font-semibold text-slate-900">{log.actorName}</div>
                        <div className="text-slate-500 font-mono">
                          {log.actorRole} · {log.actorEmail}
                        </div>
                      </td>
                      <td className="py-3 px-4 text-xs font-mono font-semibold whitespace-nowrap">
                        <span
                          className={
                            log.action === 'DELETE'
                              ? 'text-red-700'
                              : log.action === 'UPDATE'
                              ? 'text-amber-700'
                              : log.action === 'CREATE'
                              ? 'text-emerald-700'
                              : 'text-[#1E3A8A]'
                          }
                        >
                          {log.action}
                        </span>
                      </td>
                      <td className="py-3 px-4 font-mono text-xs text-slate-700 whitespace-nowrap">
                        {log.entityType}
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-700">{log.summary}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>
    </div>
  );
};
