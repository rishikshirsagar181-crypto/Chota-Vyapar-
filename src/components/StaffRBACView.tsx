import React, { useState } from 'react';
import {
  UserPlus,
  Shield,
  Trash2,
  CheckCircle2,
  Ban,
  AlertCircle,
  Pencil,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useERP } from '../context/ERPContext';
import { ShopInvite, ShopMember, UserRole } from '../types/erp';
import { ConfirmDialog } from './ConfirmDialog';

export const StaffRBACView: React.FC = () => {
  const { user } = useAuth();
  const {
    state,
    inviteStaff,
    updateInvite,
    revokeInvite,
    updateMemberRole,
    updateMemberProfile,
    toggleMemberStatus,
    deleteMember,
  } = useERP();

  const [email, setEmail] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [role, setRole] = useState<UserRole>('cashier');
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  // Edit Member Modal State
  const [editingMember, setEditingMember] = useState<ShopMember | null>(null);
  const [memberName, setMemberName] = useState('');
  const [memberRole, setMemberRole] = useState<UserRole>('cashier');
  const [memberStatus, setMemberStatus] = useState<'active' | 'disabled'>('active');
  const [savingMember, setSavingMember] = useState(false);

  // Edit Invite Modal State
  const [editingInvite, setEditingInvite] = useState<ShopInvite | null>(null);
  const [inviteName, setInviteName] = useState('');
  const [inviteRole, setInviteRole] = useState<UserRole>('cashier');
  const [savingInvite, setSavingInvite] = useState(false);

  // Delete Confirmations
  const [confirmDeleteMember, setConfirmDeleteMember] = useState<ShopMember | null>(null);
  const [confirmDeleteInvite, setConfirmDeleteInvite] = useState<ShopInvite | null>(null);
  const [deletingTarget, setDeletingTarget] = useState(false);

  const handleInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.trim()) return;
    setBusy(true);
    setFeedback('');
    setErrorMsg('');
    try {
      await inviteStaff(email.trim().slice(0, 200), displayName.trim().slice(0, 120), role);
      setEmail('');
      setDisplayName('');
      setFeedback('Staff invite saved. They can sign in on the Login tab with Google.');
      setTimeout(() => setFeedback(''), 4000);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to save staff invite.');
    } finally {
      setBusy(false);
    }
  };

  const handleRoleChange = async (uid: string, nextRole: UserRole) => {
    setErrorMsg('');
    try {
      await updateMemberRole(uid, nextRole);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to update staff role.');
    }
  };

  const handleToggleStatus = async (uid: string, status: 'active' | 'disabled') => {
    setErrorMsg('');
    try {
      await toggleMemberStatus(uid, status);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to update staff status.');
    }
  };

  const openEditMemberModal = (m: ShopMember) => {
    setEditingMember(m);
    setMemberName(m.displayName);
    setMemberRole(m.role);
    setMemberStatus(m.status);
    setErrorMsg('');
  };

  const handleSaveMemberEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingMember || !memberName.trim() || savingMember) return;
    setSavingMember(true);
    setErrorMsg('');
    try {
      await updateMemberProfile(editingMember.uid, {
        displayName: memberName.trim(),
        role: memberRole,
        status: memberStatus,
      });
      setEditingMember(null);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to update staff profile.');
    } finally {
      setSavingMember(false);
    }
  };

  const openEditInviteModal = (inv: ShopInvite) => {
    setEditingInvite(inv);
    setInviteName(inv.displayName);
    setInviteRole(inv.role);
    setErrorMsg('');
  };

  const handleSaveInviteEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingInvite || savingInvite) return;
    setSavingInvite(true);
    setErrorMsg('');
    try {
      await updateInvite(editingInvite.id, inviteName.trim(), inviteRole);
      setEditingInvite(null);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to update staff invite.');
    } finally {
      setSavingInvite(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold text-slate-900 tracking-tight">
          Staff &amp; Role-Based Access Control
        </h1>
        <p className="text-sm text-slate-500 mt-1">
          Manage Shop Admins and Cashiers with database-enforced permissions
        </p>
      </div>

      {errorMsg && (
        <div className="flex items-center gap-2 text-xs font-medium text-red-700 bg-red-50 border border-red-200 rounded-xl px-4 py-3">
          <AlertCircle className="w-4 h-4 shrink-0" />
          {errorMsg}
        </div>
      )}

      {/* Role Permission Matrix */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="erp-card p-5">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-[#1E3A8A]/10 text-[#1E3A8A] flex items-center justify-center shrink-0">
              <Shield className="w-4 h-4" />
            </div>
            <div>
              <div className="font-display font-semibold text-slate-900 text-sm">
                Admin Role Permissions
              </div>
              <div className="text-[11px] text-slate-500">Unrestricted Shop &amp; Compliance Access</div>
            </div>
          </div>
          <ul className="mt-4 space-y-2 text-xs text-slate-600">
            <li className="flex items-start gap-2">
              <span className="w-1.5 h-1.5 rounded-full bg-[#1E3A8A] mt-1.5 shrink-0" />
              <span>Full Sales &amp; Purchase Billing + Delete/Reverse Vouchers</span>
            </li>
            <li className="flex items-start gap-2">
              <span className="w-1.5 h-1.5 rounded-full bg-[#1E3A8A] mt-1.5 shrink-0" />
              <span>Create, Edit &amp; Delete Item Master, Rates, and Party Master</span>
            </li>
            <li className="flex items-start gap-2">
              <span className="w-1.5 h-1.5 rounded-full bg-[#1E3A8A] mt-1.5 shrink-0" />
              <span>Manual Stock Adjustments, GSTR-1 / GSTR-3B Reports &amp; CSV Exports</span>
            </li>
            <li className="flex items-start gap-2">
              <span className="w-1.5 h-1.5 rounded-full bg-[#1E3A8A] mt-1.5 shrink-0" />
              <span>Manage Staff Roles, View Immutable Audit Logs &amp; Cloud Backups</span>
            </li>
          </ul>
        </div>

        <div className="erp-card p-5">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-emerald-50 text-emerald-700 flex items-center justify-center shrink-0">
              <Shield className="w-4 h-4" />
            </div>
            <div>
              <div className="font-display font-semibold text-slate-900 text-sm">
                Cashier Role Permissions
              </div>
              <div className="text-[11px] text-slate-500">Focused Counter Billing &amp; Collection</div>
            </div>
          </div>
          <ul className="mt-4 space-y-2 text-xs text-slate-600">
            <li className="flex items-start gap-2">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-600 mt-1.5 shrink-0" />
              <span>Fast POS Sales Billing + Multi-Tab Hold/Park Bills (10+ Customers)</span>
            </li>
            <li className="flex items-start gap-2">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-600 mt-1.5 shrink-0" />
              <span>Print A4 / Thermal Invoices &amp; Add Quick Walk-in Customers</span>
            </li>
            <li className="flex items-start gap-2">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-600 mt-1.5 shrink-0" />
              <span>Record Customer Cash/UPI Receipts in Khata Ledger</span>
            </li>
            <li className="flex items-start gap-2">
              <span className="w-1.5 h-1.5 rounded-full bg-slate-300 mt-1.5 shrink-0" />
              <span className="text-slate-500">Restricted from Purchase Entry, Master Edits, Deletions, Logs &amp; Backups</span>
            </li>
          </ul>
        </div>
      </div>

      {/* Invite Staff Form */}
      <form onSubmit={handleInvite} className="erp-card p-5 space-y-4">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-lg bg-[#1E3A8A]/10 text-[#1E3A8A] flex items-center justify-center shrink-0">
            <UserPlus className="w-4 h-4" />
          </div>
          <div>
            <div className="font-display font-semibold text-slate-900 text-sm">
              Invite Cashier or Co-Admin
            </div>
            <div className="text-[11px] text-slate-500">
              Invited staff sign in via Google on the Login tab to join this shop
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-end">
          <div className="sm:col-span-4">
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">
              Staff Google Email *
            </label>
            <input
              type="email"
              required
              maxLength={200}
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="cashier@gmail.com"
              className="erp-input"
            />
          </div>
          <div className="sm:col-span-3">
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">
              Staff Name
            </label>
            <input
              type="text"
              maxLength={120}
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              placeholder="e.g. Suresh Patil"
              className="erp-input"
            />
          </div>
          <div className="sm:col-span-3">
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">
              Assigned Role
            </label>
            <select
              value={role}
              onChange={(e) => setRole(e.target.value as UserRole)}
              className="erp-input bg-white"
            >
              <option value="cashier">Cashier (POS &amp; Receipts)</option>
              <option value="admin">Admin (Full Control)</option>
            </select>
          </div>
          <div className="sm:col-span-2">
            <button
              type="submit"
              disabled={busy}
              className="erp-btn-primary w-full justify-center whitespace-nowrap"
            >
              {busy ? 'Sending...' : 'Add Invite'}
            </button>
          </div>
        </div>

        {feedback && (
          <div className="flex items-center gap-2 text-xs text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-xl px-3.5 py-2.5 font-medium">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            {feedback}
          </div>
        )}
      </form>

      {/* Active Members Table */}
      <div className="erp-card overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
          <h2 className="font-display text-base font-bold text-slate-900">
            Active Shop Staff ({state.members.length})
          </h2>
        </div>
        {/* Mobile Staff Cards */}
        <div className="md:hidden divide-y divide-slate-100">
          {state.members.map((m) => {
            const isSelf = m.uid === user?.uid;
            const isOwner = m.uid === state.business.ownerUid;
            return (
              <div key={m.uid} className="p-4 space-y-2.5">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="font-semibold text-sm text-slate-900 truncate">
                      {m.displayName}
                      {isOwner && (
                        <span className="ml-1.5 text-xs text-[#1E3A8A] font-semibold">
                          · Owner
                        </span>
                      )}
                    </div>
                    <div className="font-mono text-xs text-slate-500 truncate mt-0.5">
                      {m.email}
                    </div>
                  </div>
                  <div className="text-right text-xs shrink-0">
                    <div className="font-semibold uppercase text-slate-700">{m.role}</div>
                    <div
                      className={
                        m.status === 'active'
                          ? 'text-emerald-700 font-semibold'
                          : 'text-red-700 font-semibold'
                      }
                    >
                      {m.status === 'active' ? 'Active' : 'Disabled'}
                    </div>
                  </div>
                </div>
                {!isOwner && !isSelf && (
                  <div className="flex flex-wrap items-center justify-end gap-1.5 pt-1">
                    <button
                      type="button"
                      onClick={() => openEditMemberModal(m)}
                      className="erp-action-btn min-h-[38px] text-[#1E3A8A] bg-blue-50/70 hover:bg-blue-100"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                      Edit
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        handleToggleStatus(
                          m.uid,
                          m.status === 'active' ? 'disabled' : 'active'
                        )
                      }
                      className="erp-action-btn min-h-[38px] text-amber-800 bg-amber-50 hover:bg-amber-100"
                    >
                      <Ban className="w-3.5 h-3.5" />
                      {m.status === 'active' ? 'Disable' : 'Enable'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteMember(m)}
                      className="erp-action-btn min-h-[38px] text-red-700 bg-red-50 hover:bg-red-100"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      Remove
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>

        <div className="hidden md:block overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200">
                <th className="erp-table-th">Staff Name</th>
                <th className="erp-table-th">Email</th>
                <th className="erp-table-th">Role</th>
                <th className="erp-table-th">Status</th>
                <th className="erp-table-th text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {state.members.map((m) => {
                const isSelf = m.uid === user?.uid;
                const isOwner = m.uid === state.business.ownerUid;
                return (
                  <tr key={m.uid} className="hover:bg-slate-50/80 transition-colors">
                    <td className="py-3 px-4 font-semibold text-slate-900">
                      {m.displayName}
                      {isOwner && (
                        <span className="ml-2 text-xs text-[#1E3A8A] font-semibold">
                          · Owner
                        </span>
                      )}
                    </td>
                    <td className="py-3 px-4 font-mono text-xs text-slate-600">{m.email}</td>
                    <td className="py-3 px-4">
                      {isOwner || isSelf ? (
                        <span className="text-xs font-semibold uppercase tracking-wide text-slate-800">
                          {m.role}
                        </span>
                      ) : (
                        <select
                          value={m.role}
                          onChange={(e) => handleRoleChange(m.uid, e.target.value as UserRole)}
                          className="px-2.5 py-1.5 text-xs font-medium border border-slate-200 rounded-lg bg-white focus:outline-none focus:border-[#1E3A8A]"
                        >
                          <option value="cashier">cashier</option>
                          <option value="admin">admin</option>
                        </select>
                      )}
                    </td>
                    <td className="py-3 px-4 text-xs">
                      <span
                        className={
                          m.status === 'active'
                            ? 'text-emerald-700 font-semibold'
                            : 'text-red-700 font-semibold'
                        }
                      >
                        {m.status === 'active' ? 'Active' : 'Disabled'}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      {!isOwner && !isSelf && (
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => openEditMemberModal(m)}
                            className="p-1.5 text-slate-500 hover:text-[#1E3A8A] hover:bg-blue-50 rounded-lg transition-colors"
                            title="Edit staff profile"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              handleToggleStatus(
                                m.uid,
                                m.status === 'active' ? 'disabled' : 'active'
                              )
                            }
                            className="inline-flex items-center gap-1 text-xs font-medium text-slate-600 hover:text-amber-700 px-2.5 py-1.5 rounded-lg hover:bg-amber-50 transition-colors"
                          >
                            <Ban className="w-3.5 h-3.5" />
                            {m.status === 'active' ? 'Disable' : 'Enable'}
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteMember(m)}
                            className="p-1.5 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors"
                            title="Remove staff member"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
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
        <div className="erp-card overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-100">
            <h2 className="font-display text-base font-bold text-slate-900">
              Pending Staff Invites ({state.invites.length})
            </h2>
          </div>
          <div className="divide-y divide-slate-100">
            {state.invites.map((inv) => (
              <div
                key={inv.id}
                className="px-4 sm:px-5 py-3.5 flex flex-wrap items-center justify-between gap-3 text-sm hover:bg-slate-50/70 transition-colors"
              >
                <div className="min-w-0">
                  <div className="font-semibold text-slate-900 truncate">
                    {inv.displayName} ·{' '}
                    <span className="font-mono text-xs font-normal text-slate-600">{inv.email}</span>
                  </div>
                  <div className="text-xs text-slate-500 mt-0.5">
                    Pending login · Role:{' '}
                    <span className="font-semibold text-slate-700 uppercase">{inv.role}</span>
                  </div>
                </div>
                <div className="inline-flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => openEditInviteModal(inv)}
                    className="p-2 text-slate-500 hover:text-[#1E3A8A] hover:bg-blue-50 rounded-lg transition-colors"
                    title="Edit invite"
                  >
                    <Pencil className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmDeleteInvite(inv)}
                    className="p-2 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors"
                    title="Revoke invite"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Edit Staff Member Modal */}
      {editingMember && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/55 backdrop-blur-xs p-4">
          <div className="bg-white border border-slate-200 rounded-2xl shadow-2xl w-full max-w-md overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200/80 bg-slate-50/70 flex items-center justify-between">
              <h3 className="font-display font-semibold text-slate-900">Edit Staff Profile</h3>
              <button
                type="button"
                onClick={() => setEditingMember(null)}
                className="p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-200/60 rounded-lg"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSaveMemberEdit} className="p-5 space-y-4">
              <div className="text-xs font-mono text-slate-500">{editingMember.email}</div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Display Name *
                </label>
                <input
                  type="text"
                  required
                  maxLength={120}
                  value={memberName}
                  onChange={(e) => setMemberName(e.target.value)}
                  className="erp-input"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">Role</label>
                  <select
                    value={memberRole}
                    onChange={(e) => setMemberRole(e.target.value as UserRole)}
                    className="erp-input bg-white"
                  >
                    <option value="cashier">Cashier</option>
                    <option value="admin">Admin</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">Status</label>
                  <select
                    value={memberStatus}
                    onChange={(e) => setMemberStatus(e.target.value as 'active' | 'disabled')}
                    className="erp-input bg-white"
                  >
                    <option value="active">Active</option>
                    <option value="disabled">Disabled</option>
                  </select>
                </div>
              </div>
              <div className="flex justify-end gap-2.5 pt-2 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => setEditingMember(null)}
                  className="erp-btn-secondary"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingMember}
                  className="erp-btn-primary disabled:opacity-60"
                >
                  {savingMember ? 'Saving...' : 'Update Staff'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Edit Pending Invite Modal */}
      {editingInvite && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/55 backdrop-blur-xs p-4">
          <div className="bg-white border border-slate-200 rounded-2xl shadow-2xl w-full max-w-md overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200/80 bg-slate-50/70 flex items-center justify-between">
              <h3 className="font-display font-semibold text-slate-900">Edit Staff Invite</h3>
              <button
                type="button"
                onClick={() => setEditingInvite(null)}
                className="p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-200/60 rounded-lg"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSaveInviteEdit} className="p-5 space-y-4">
              <div className="text-xs font-mono text-slate-500">{editingInvite.email}</div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Staff Name *
                </label>
                <input
                  type="text"
                  required
                  maxLength={120}
                  value={inviteName}
                  onChange={(e) => setInviteName(e.target.value)}
                  className="erp-input"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Assigned Role
                </label>
                <select
                  value={inviteRole}
                  onChange={(e) => setInviteRole(e.target.value as UserRole)}
                  className="erp-input bg-white"
                >
                  <option value="cashier">Cashier (POS &amp; Receipts)</option>
                  <option value="admin">Admin (Full Control)</option>
                </select>
              </div>
              <div className="flex justify-end gap-2.5 pt-2 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => setEditingInvite(null)}
                  className="erp-btn-secondary"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingInvite}
                  className="erp-btn-primary disabled:opacity-60"
                >
                  {savingInvite ? 'Saving...' : 'Update Invite'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(confirmDeleteMember)}
        title={`Remove "${confirmDeleteMember?.displayName || 'Staff'}"?`}
        message={`Remove ${confirmDeleteMember?.email || ''} from this shop? They will immediately lose access to billing and shop records.`}
        confirmLabel="Remove Staff"
        busy={deletingTarget}
        onConfirm={async () => {
          if (!confirmDeleteMember) return;
          setDeletingTarget(true);
          setErrorMsg('');
          try {
            await deleteMember(confirmDeleteMember.uid);
            setConfirmDeleteMember(null);
          } catch (err) {
            setErrorMsg(err instanceof Error ? err.message : 'Failed to remove staff.');
            setConfirmDeleteMember(null);
          } finally {
            setDeletingTarget(false);
          }
        }}
        onCancel={() => setConfirmDeleteMember(null)}
      />

      <ConfirmDialog
        open={Boolean(confirmDeleteInvite)}
        title="Revoke Staff Invite?"
        message={`Revoke pending invitation for ${confirmDeleteInvite?.email || ''}?`}
        confirmLabel="Revoke Invite"
        busy={deletingTarget}
        onConfirm={async () => {
          if (!confirmDeleteInvite) return;
          setDeletingTarget(true);
          setErrorMsg('');
          try {
            await revokeInvite(confirmDeleteInvite.id);
            setConfirmDeleteInvite(null);
          } catch (err) {
            setErrorMsg(err instanceof Error ? err.message : 'Failed to revoke invite.');
            setConfirmDeleteInvite(null);
          } finally {
            setDeletingTarget(false);
          }
        }}
        onCancel={() => setConfirmDeleteInvite(null)}
      />
    </div>
  );
};
