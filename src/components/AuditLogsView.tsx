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
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900 tracking-tight">
            Immutable Audit Logs
          </h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Tamper-proof trail of every Create, Edit, Delete, Stock Adjustment, and Backup
          </p>
        </div>
        <button
          type="button"
          onClick={handleExportLogs}
          className="flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap shrink-0 self-start sm:self-auto"
        >
          <Download className="w-4 h-4 text-slate-500" />
          Export Audit CSV
        </button>
      </div>

      {/* Filters */}
      <div className="bg-white border border-slate-200 rounded-xl p-3.5 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by user, entity, invoice no, or description..."
            className="w-full pl-9 pr-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-[#1E3A8A]"
          />
        </div>

        <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg self-start">
          {(['ALL', 'CREATE', 'UPDATE', 'DELETE', 'BACKUP', 'RESTORE', 'AUTH'] as const).map(
            (act) => (
              <button
                key={act}
                type="button"
                onClick={() => setActionFilter(act)}
                className={`px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  actionFilter === act
                    ? 'bg-white text-slate-900 shadow-sm'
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
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        {filteredLogs.length === 0 ? (
          <div className="p-12 text-center text-slate-500 text-sm flex flex-col items-center gap-2">
            <ShieldAlert className="w-7 h-7 text-slate-300" />
            No audit events recorded matching your filter.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
                  <th className="py-2.5 px-4">Time</th>
                  <th className="py-2.5 px-4">User &amp; Role</th>
                  <th className="py-2.5 px-4">Action</th>
                  <th className="py-2.5 px-4">Module</th>
                  <th className="py-2.5 px-4">Details</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {filteredLogs.map((log) => (
                  <tr key={log.id} className="hover:bg-slate-50/80">
                    <td className="py-2.5 px-4 font-mono text-xs text-slate-500 tabular-nums whitespace-nowrap">
                      {log.createdAtMs
                        ? new Date(log.createdAtMs).toLocaleString('en-IN', {
                            day: '2-digit',
                            month: 'short',
                            hour: '2-digit',
                            minute: '2-digit',
                          })
                        : '-'}
                    </td>
                    <td className="py-2.5 px-4 text-xs whitespace-nowrap">
                      <div className="font-medium text-slate-900">{log.actorName}</div>
                      <div className="text-slate-500 font-mono">
                        {log.actorRole} · {log.actorEmail}
                      </div>
                    </td>
                    <td className="py-2.5 px-4 text-xs font-mono font-semibold whitespace-nowrap">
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
                    <td className="py-2.5 px-4 font-mono text-xs text-slate-700 whitespace-nowrap">
                      {log.entityType}
                    </td>
                    <td className="py-2.5 px-4 text-xs text-slate-700">{log.summary}</td>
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
