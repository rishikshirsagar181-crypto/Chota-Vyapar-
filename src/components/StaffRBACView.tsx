import React, { useState } from 'react';
import { UserPlus, Shield, Trash2, CheckCircle2, Ban } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useERP } from '../context/ERPContext';
import { UserRole } from '../types/erp';

export const StaffRBACView: React.FC = () => {
  const { user } = useAuth();
  const {
    state,
    inviteStaff,
    revokeInvite,
    updateMemberRole,
    toggleMemberStatus,
  } = useERP();

  const [email, setEmail] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [role, setRole] = useState<UserRole>('cashier');
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState('');

  const handleInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.trim()) return;
    setBusy(true);
    setFeedback('');
    try {
      await inviteStaff(email, displayName, role);
      setEmail('');
      setDisplayName('');
      setFeedback('Staff invite saved. They can sign in on the Login tab with Google.');
      setTimeout(() => setFeedback(''), 4000);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold text-slate-900 tracking-tight">
          Staff &amp; Role-Based Access Control (RBAC)
        </h1>
        <p className="text-sm text-slate-500 mt-0.5">
          Manage Shop Admins and Cashiers with database-enforced permissions
        </p>
      </div>

      {/* Role Permission Matrix */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="flex items-center gap-2 font-display font-semibold text-slate-900">
            <Shield className="w-4 h-4 text-[#1E3A8A]" />
            Admin Role Permissions
          </div>
          <ul className="mt-3 space-y-1.5 text-xs text-slate-600 list-disc list-inside">
            <li>Full Sales &amp; Purchase Billing + Delete/Reverse Vouchers</li>
            <li>Create, Edit &amp; Delete Item Master, Rates, and Party Master</li>
            <li>Manual Stock Adjustments, GSTR-1 / GSTR-3B Reports &amp; CSV Exports</li>
            <li>Manage Staff Roles, View Immutable Audit Logs &amp; Cloud Backups</li>
          </ul>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="flex items-center gap-2 font-display font-semibold text-slate-900">
            <Shield className="w-4 h-4 text-emerald-700" />
            Cashier Role Permissions
          </div>
          <ul className="mt-3 space-y-1.5 text-xs text-slate-600 list-disc list-inside">
            <li>Fast POS Sales Billing + Multi-Tab Hold/Park Bills (10+ Customers)</li>
            <li>Print A4 / Thermal Invoices &amp; Add Quick Walk-in Customers</li>
            <li>Record Customer Cash/UPI Receipts in Khata Ledger</li>
            <li>Blocked from Purchase Entry, Master Edits, Deletions, Audit Logs &amp; Backups</li>
          </ul>
        </div>
      </div>

      {/* Invite Staff Form */}
      <form
        onSubmit={handleInvite}
        className="bg-white border border-slate-200 rounded-xl p-5 space-y-4"
      >
        <div className="flex items-center gap-2 font-display font-semibold text-slate-900 text-base">
          <UserPlus className="w-4 h-4 text-[#1E3A8A]" />
          Invite Cashier or Co-Admin
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-end">
          <div className="sm:col-span-4">
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Staff Google Email *
            </label>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="cashier@gmail.com"
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-[#1E3A8A]"
            />
          </div>
          <div className="sm:col-span-3">
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Staff Name
            </label>
            <input
              type="text"
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              placeholder="e.g. Suresh Patil"
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-[#1E3A8A]"
            />
          </div>
          <div className="sm:col-span-3">
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Assigned Role
            </label>
            <select
              value={role}
              onChange={(e) => setRole(e.target.value as UserRole)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:border-[#1E3A8A]"
            >
              <option value="cashier">Cashier (POS &amp; Receipts)</option>
              <option value="admin">Admin (Full Control)</option>
            </select>
          </div>
          <div className="sm:col-span-2">
            <button
              type="submit"
              disabled={busy}
              className="w-full py-2 px-4 text-sm font-semibold text-white bg-[#1E3A8A] hover:bg-[#172554] rounded-lg transition-colors whitespace-nowrap"
            >
              {busy ? 'Sending...' : 'Add Invite'}
            </button>
          </div>
        </div>

        {feedback && (
          <div className="flex items-center gap-1.5 text-xs text-emerald-700 font-medium">
            <CheckCircle2 className="w-4 h-4" />
            {feedback}
          </div>
        )}
      </form>

      {/* Active Members Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200">
          <h2 className="font-display text-base font-semibold text-slate-900">
            Active Shop Staff ({state.members.length})
          </h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
                <th className="py-2.5 px-4">Staff Name</th>
                <th className="py-2.5 px-4">Email</th>
                <th className="py-2.5 px-4">Role</th>
                <th className="py-2.5 px-4">Status</th>
                <th className="py-2.5 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {state.members.map((m) => {
                const isSelf = m.uid === user?.uid;
                const isOwner = m.uid === state.business.ownerUid;
                return (
                  <tr key={m.uid} className="hover:bg-slate-50/80">
                    <td className="py-2.5 px-4 font-medium text-slate-900">
                      {m.displayName}
                      {isOwner && (
                        <span className="ml-2 text-xs text-[#1E3A8A] font-semibold">
                          · Owner
                        </span>
                      )}
                    </td>
                    <td className="py-2.5 px-4 font-mono text-xs text-slate-600">{m.email}</td>
                    <td className="py-2.5 px-4">
                      {isOwner || isSelf ? (
                        <span className="text-xs font-semibold uppercase text-slate-800">
                          {m.role}
                        </span>
                      ) : (
                        <select
                          value={m.role}
                          onChange={(e) =>
                            updateMemberRole(m.uid, e.target.value as UserRole)
                          }
                          className="px-2 py-1 text-xs border border-slate-200 rounded bg-white"
                        >
                          <option value="cashier">cashier</option>
                          <option value="admin">admin</option>
                        </select>
                      )}
                    </td>
                    <td className="py-2.5 px-4 text-xs">
                      <span
                        className={
                          m.status === 'active'
                            ? 'text-emerald-700 font-medium'
                            : 'text-red-700 font-medium'
                        }
                      >
                        {m.status === 'active' ? 'Active' : 'Disabled'}
                      </span>
                    </td>
                    <td className="py-2.5 px-4 text-right">
                      {!isOwner && !isSelf && (
                        <button
                          type="button"
                          onClick={() =>
                            toggleMemberStatus(
                              m.uid,
                              m.status === 'active' ? 'disabled' : 'active'
                            )
                          }
                          className="inline-flex items-center gap-1 text-xs font-medium text-slate-600 hover:text-red-700 px-2.5 py-1 rounded hover:bg-red-50"
                        >
                          <Ban className="w-3.5 h-3.5" />
                          {m.status === 'active' ? 'Disable' : 'Enable'}
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Pending Invites */}
      {state.invites.length > 0 && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200">
            <h2 className="font-display text-base font-semibold text-slate-900">
              Pending Staff Invites ({state.invites.length})
            </h2>
          </div>
          <div className="divide-y divide-slate-100">
            {state.invites.map((inv) => (
              <div
                key={inv.id}
                className="px-5 py-3 flex items-center justify-between gap-4 text-sm"
              >
                <div>
                  <div className="font-medium text-slate-900">
                    {inv.displayName} · <span className="font-mono text-xs">{inv.email}</span>
                  </div>
                  <div className="text-xs text-slate-500">
                    Pending login · Role: <span className="font-semibold">{inv.role}</span>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => revokeInvite(inv.id)}
                  className="p-1.5 text-slate-400 hover:text-red-600 rounded"
                  title="Revoke invite"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
