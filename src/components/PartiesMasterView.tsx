import React, { useMemo, useRef, useState } from 'react';
import {
  Plus,
  Search,
  Pencil,
  Trash2,
  X,
  BookOpen,
  Upload,
  Download,
  AlertCircle,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useERP } from '../context/ERPContext';
import { makeSafeId } from '../lib/firebase';
import { BalanceType, Party, PartyType } from '../types/erp';
import {
  determineTaxMode,
  exportToCSV,
  extractStateFromGSTIN,
  formatINR,
  getTodayISO,
  INDIAN_STATES,
  parseCSVRows,
  validateGSTIN,
} from '../utils/gst';
import { focusNextOnEnter } from '../utils/keyboard';
import { ConfirmDialog } from './ConfirmDialog';

interface PartiesMasterViewProps {
  onViewKhata: (partyId: string) => void;
}

export const PartiesMasterView: React.FC<PartiesMasterViewProps> = ({ onViewKhata }) => {
  const { isAdmin } = useAuth();
  const { state, partyBalances, saveParty, deleteParty } = useERP();
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<'all' | 'Customer' | 'Supplier' | 'balance'>('all');
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingParty, setEditingParty] = useState<Party | null>(null);
  const [importOpen, setImportOpen] = useState(false);
  const [confirmDeleteParty, setConfirmDeleteParty] = useState<Party | null>(null);
  const [deletingParty, setDeletingParty] = useState(false);
  const [actionError, setActionError] = useState('');
  const [importStatus, setImportStatus] = useState('');

  const formRef = useRef<HTMLFormElement>(null);

  const [name, setName] = useState('');
  const [type, setType] = useState<PartyType>('Customer');
  const [mobile, setMobile] = useState('');
  const [gstin, setGstin] = useState('');
  const [stateCode, setStateCode] = useState(state.business.stateCode);
  const [address, setAddress] = useState('');
  const [openingBalance, setOpeningBalance] = useState(0);
  const [openingBalanceType, setOpeningBalanceType] = useState<BalanceType>('Dr');
  const [gstinError, setGstinError] = useState('');

  const openNewModal = () => {
    setEditingParty(null);
    setName('');
    setType('Customer');
    setMobile('');
    setGstin('');
    setStateCode(state.business.stateCode);
    setAddress('');
    setOpeningBalance(0);
    setOpeningBalanceType('Dr');
    setGstinError('');
    setActionError('');
    setIsModalOpen(true);
  };

  const openEditModal = (party: Party) => {
    if (!isAdmin) return;
    setEditingParty(party);
    setName(party.name);
    setType(party.type);
    setMobile(party.mobile);
    setGstin(party.gstin);
    setStateCode(party.stateCode);
    setAddress(party.address);
    setOpeningBalance(party.openingBalance);
    setOpeningBalanceType(party.openingBalanceType);
    setGstinError('');
    setActionError('');
    setIsModalOpen(true);
  };

  const handleGstinChange = (val: string) => {
    const upper = val.toUpperCase();
    setGstin(upper);
    const extracted = extractStateFromGSTIN(upper);
    if (extracted) {
      setStateCode(extracted.stateCode);
    }
    if (upper && upper.length >= 15 && !validateGSTIN(upper)) {
      setGstinError('Invalid 15-character GSTIN format');
    } else {
      setGstinError('');
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    if (gstin.trim() && !validateGSTIN(gstin)) {
      setGstinError('Please enter a valid 15-character GSTIN or leave blank for B2C');
      return;
    }
    setActionError('');

    const party: Omit<Party, 'shopId'> = {
      id: editingParty ? editingParty.id : makeSafeId('party'),
      name: name.trim().slice(0, 200),
      type: isAdmin ? type : 'Customer',
      mobile: mobile.trim().slice(0, 24),
      gstin: gstin.trim().toUpperCase().slice(0, 15),
      stateCode,
      stateName: INDIAN_STATES[stateCode] || state.business.stateName,
      address: address.trim().slice(0, 300),
      openingBalance: Math.max(0, Number(openingBalance) || 0),
      openingBalanceType,
      createdAt: editingParty ? editingParty.createdAt : getTodayISO(),
    };

    try {
      await saveParty(party);
      setIsModalOpen(false);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Unable to save party.');
    }
  };

  const handleRequestDeleteParty = (party: Party) => {
    setConfirmDeleteParty(party);
  };

  const handleConfirmDeleteParty = async () => {
    if (!confirmDeleteParty) return;
    setDeletingParty(true);
    try {
      await deleteParty(confirmDeleteParty.id);
      setConfirmDeleteParty(null);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Failed to delete party.');
      setConfirmDeleteParty(null);
    } finally {
      setDeletingParty(false);
    }
  };

  const handleDownloadCSVTemplate = () => {
    exportToCSV(
      'chota-vyapar-parties-template.csv',
      ['PartyName', 'Type', 'Mobile', 'GSTIN', 'StateCode', 'Address', 'OpeningBalance', 'DrCr'],
      [
        [
          'Anand Medical Agencies',
          'Supplier',
          '9820012345',
          '27AABCS1429B1Z5',
          '27',
          'Main Market Road, Pune',
          0,
          'Cr',
        ],
      ]
    );
  };

  const handleImportCSV = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setImportStatus('');
    setActionError('');

    try {
      const text = await file.text();
      const rows = parseCSVRows(text);
      if (rows.length < 2) {
        setActionError('CSV file has no data rows.');
        return;
      }

      let imported = 0;
      for (const r of rows.slice(1)) {
        const partyName = (r[0] || '').trim();
        if (!partyName) continue;
        const rawType = (r[1] || 'Customer').trim();
        const pType: PartyType =
          isAdmin && (rawType === 'Supplier' || rawType === 'Both') ? rawType : 'Customer';
        const rawGstin = (r[3] || '').trim().toUpperCase().slice(0, 15);
        const gstExtracted = extractStateFromGSTIN(rawGstin);
        const sc = gstExtracted?.stateCode || (r[4] || state.business.stateCode).trim() || '27';
        const balType: BalanceType = (r[7] || '').trim().toUpperCase() === 'CR' ? 'Cr' : 'Dr';

        await saveParty({
          id: makeSafeId('party'),
          name: partyName.slice(0, 200),
          type: pType,
          mobile: (r[2] || '').trim().slice(0, 24),
          gstin: validateGSTIN(rawGstin) ? rawGstin : '',
          stateCode: INDIAN_STATES[sc] ? sc : state.business.stateCode,
          stateName: INDIAN_STATES[sc] || state.business.stateName,
          address: (r[5] || '').trim().slice(0, 300),
          openingBalance: Math.max(0, Number(r[6]) || 0),
          openingBalanceType: balType,
          createdAt: getTodayISO(),
        });
        imported++;
      }
      setImportStatus(`Imported ${imported} parties successfully.`);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Failed to import parties CSV.');
    }
  };

  const filteredParties = useMemo(() => {
    const q = search.trim().toLowerCase();
    return state.parties.filter((p) => {
      const matches =
        !q ||
        p.name.toLowerCase().includes(q) ||
        p.mobile.includes(q) ||
        p.gstin.toLowerCase().includes(q) ||
        p.stateName.toLowerCase().includes(q);
      if (!matches) return false;

      if (filter === 'Customer') return p.type === 'Customer' || p.type === 'Both';
      if (filter === 'Supplier') return p.type === 'Supplier' || p.type === 'Both';
      if (filter === 'balance') {
        const bal = partyBalances[p.id];
        return bal && bal.amount > 0.01;
      }
      return true;
    });
  }, [state.parties, partyBalances, search, filter]);

  const detectedTaxMode = determineTaxMode(state.business.stateCode, stateCode);

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl sm:text-[26px] font-bold text-slate-900 tracking-tight">
            Party Master (Customers &amp; Suppliers)
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 mt-1">
            {state.parties.length} accounts · GSTIN auto-detects Intra-State (CGST+SGST) vs
            Inter-State (IGST)
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto">
          <button
            type="button"
            onClick={() => {
              setImportStatus('');
              setActionError('');
              setImportOpen(true);
            }}
            className="flex items-center gap-1.5 px-3.5 py-2 text-xs erp-btn-secondary whitespace-nowrap"
          >
            <Upload className="w-3.5 h-3.5 text-slate-500" />
            Import CSV
          </button>
          <button
            type="button"
            onClick={openNewModal}
            className="flex items-center gap-1.5 px-4 py-2 text-sm erp-btn-primary whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            {isAdmin ? 'Add Party' : 'Add Customer'}
          </button>
        </div>
      </div>

      {actionError && !isModalOpen && !importOpen && (
        <div className="flex items-center gap-2 text-xs font-medium text-red-800 bg-red-50 border border-red-200 rounded-xl px-4 py-3">
          <AlertCircle className="w-4 h-4 shrink-0 text-red-600" />
          <span>{actionError}</span>
        </div>
      )}

      {/* Filter & Search Bar */}
      <div className="erp-card p-3.5 flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by party name, mobile, GSTIN, or state..."
            className="w-full pl-9 pr-3 py-2 text-sm erp-input"
          />
        </div>

        <div className="erp-segmented flex items-center gap-1 self-start overflow-x-auto max-w-full">
          {[
            { id: 'all', label: 'All Parties' },
            { id: 'Customer', label: 'Customers' },
            { id: 'Supplier', label: 'Suppliers' },
            { id: 'balance', label: 'With Balance' },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setFilter(tab.id as 'all' | 'Customer' | 'Supplier' | 'balance')}
              className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-all whitespace-nowrap shrink-0 ${
                filter === tab.id
                  ? 'bg-white text-slate-900 shadow-xs font-semibold'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* Parties Table */}
      <div className="erp-card overflow-hidden">
        {filteredParties.length === 0 ? (
          <div className="py-12 px-6 text-center text-slate-500 text-sm">
            No parties added yet. Click &quot;{isAdmin ? 'Add Party' : 'Add Customer'}&quot; to add
            your customers or suppliers.
          </div>
        ) : (
          <>
            {/* Mobile Party Cards */}
            <div className="md:hidden divide-y divide-slate-100">
              {filteredParties.map((p) => {
                const bal = partyBalances[p.id] || { amount: 0, type: 'Dr' };
                const taxMode = determineTaxMode(state.business.stateCode, p.stateCode);
                return (
                  <div key={p.id} className="p-4 space-y-2.5">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="font-semibold text-sm text-slate-900 truncate">
                          {p.name}
                        </div>
                        <div className="text-xs text-slate-500 mt-0.5">
                          {p.type} · {p.mobile || 'No mobile'}
                        </div>
                        <div className="text-[11px] font-mono text-slate-500 mt-0.5">
                          {p.gstin || 'Unregistered (B2C)'} · {p.stateName} (
                          {taxMode === 'CGST_SGST' ? 'CGST+SGST' : 'IGST'})
                        </div>
                      </div>
                      <div className="text-right font-mono text-sm font-bold tabular-nums shrink-0">
                        {bal.amount < 0.01 ? (
                          <span className="text-slate-400 font-normal text-xs">Settled</span>
                        ) : (
                          <span className={bal.type === 'Dr' ? 'text-amber-700' : 'text-emerald-700'}>
                            {formatINR(bal.amount)} {bal.type}
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center justify-end gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => onViewKhata(p.id)}
                        className="erp-action-btn min-h-[38px] text-[#1E3A8A] bg-blue-50/70 hover:bg-blue-100"
                      >
                        <BookOpen className="w-3.5 h-3.5" />
                        Khata
                      </button>
                      {isAdmin && (
                        <>
                          <button
                            type="button"
                            onClick={() => openEditModal(p)}
                            className="erp-action-btn min-h-[38px] text-slate-700 bg-slate-100 hover:bg-slate-200"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                            Edit
                          </button>
                          <button
                            type="button"
                            onClick={() => handleRequestDeleteParty(p)}
                            className="erp-action-btn min-h-[38px] text-red-700 bg-red-50 hover:bg-red-100"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            Delete
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left border-collapse">
              <thead>
                <tr>
                  <th className="erp-table-th">Party Name</th>
                  <th className="erp-table-th">Mobile</th>
                  <th className="erp-table-th">GSTIN &amp; Place of Supply</th>
                  <th className="erp-table-th">Auto Tax Regime</th>
                  <th className="erp-table-th text-right">Closing Balance</th>
                  <th className="erp-table-th text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {filteredParties.map((p) => {
                  const bal = partyBalances[p.id] || { amount: 0, type: 'Dr' };
                  const taxMode = determineTaxMode(state.business.stateCode, p.stateCode);
                  return (
                    <tr key={p.id} className="hover:bg-slate-50/90 transition-colors">
                      <td className="py-3 px-4 max-w-[260px]">
                        <div className="font-medium text-slate-900 truncate">{p.name}</div>
                        <div className="text-xs text-slate-500 truncate">
                          {p.type} · {p.address || 'No address'}
                        </div>
                      </td>
                      <td className="py-3 px-4 font-mono text-xs text-slate-700 whitespace-nowrap">
                        {p.mobile || '-'}
                      </td>
                      <td className="py-3 px-4 text-xs whitespace-nowrap">
                        <div className="font-mono text-slate-800">
                          {p.gstin || 'Unregistered (B2C)'}
                        </div>
                        <div className="text-slate-500">
                          {p.stateName} ({p.stateCode})
                        </div>
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-700 whitespace-nowrap">
                        {taxMode === 'CGST_SGST' ? 'CGST + SGST (Intra)' : 'IGST (Inter-State)'}
                      </td>
                      <td className="py-3 px-4 text-right font-mono text-xs font-semibold tabular-nums whitespace-nowrap">
                        {bal.amount < 0.01 ? (
                          <span className="text-slate-400 font-normal">Settled</span>
                        ) : (
                          <span
                            className={bal.type === 'Dr' ? 'text-amber-700' : 'text-emerald-700'}
                          >
                            {formatINR(bal.amount)} {bal.type}
                          </span>
                        )}
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => onViewKhata(p.id)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-[#1E3A8A] hover:bg-blue-50 rounded-lg transition-colors"
                            title="Open Khata Statement"
                          >
                            <BookOpen className="w-3.5 h-3.5" />
                            Khata
                          </button>
                          {isAdmin && (
                            <>
                              <button
                                type="button"
                                onClick={() => openEditModal(p)}
                                className="p-1.5 text-slate-500 hover:text-[#1E3A8A] hover:bg-blue-50 rounded-lg transition-colors"
                                title="Edit party"
                              >
                                <Pencil className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleRequestDeleteParty(p)}
                                className="p-1.5 text-slate-500 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors"
                                title="Delete party"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          </>
        )}
      </div>

      {/* Add / Edit Party Modal */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/55 backdrop-blur-xs p-3 sm:p-6 overflow-y-auto">
          <div className="bg-white border border-slate-200 rounded-2xl shadow-2xl w-full max-w-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200/80 bg-slate-50/70 flex items-center justify-between">
              <div>
                <h2 className="font-display text-lg font-semibold text-slate-900">
                  {editingParty ? 'Edit Party Account' : 'Add Customer / Supplier'}
                </h2>
                <p className="text-xs text-slate-500">
                  Enter GSTIN to auto-detect state &amp; CGST/SGST vs IGST
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsModalOpen(false)}
                className="p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-200/60 rounded-lg transition-colors"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form
              ref={formRef}
              onSubmit={handleSubmit}
              onKeyDown={(e) => focusNextOnEnter(e, formRef.current)}
              className="p-5 space-y-4"
            >
              {actionError && (
                <div className="flex items-center gap-2 text-xs text-red-800 bg-red-50 border border-red-200 rounded-xl px-3.5 py-2.5">
                  <AlertCircle className="w-4 h-4 shrink-0 text-red-600" />
                  <span>{actionError}</span>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-slate-700 mb-1.5">
                    Party / Firm Name *
                  </label>
                  <input
                    type="text"
                    required
                    autoFocus
                    maxLength={200}
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="e.g. Anand Medical Agencies"
                    className="w-full px-3.5 py-2 text-sm erp-input"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1.5">
                    Party Type
                  </label>
                  <select
                    value={isAdmin ? type : 'Customer'}
                    disabled={!isAdmin}
                    onChange={(e) => {
                      const next = e.target.value as PartyType;
                      setType(next);
                      if (!editingParty) {
                        setOpeningBalanceType(next === 'Supplier' ? 'Cr' : 'Dr');
                      }
                    }}
                    className="w-full px-3 py-2 text-sm erp-input disabled:bg-slate-100 disabled:text-slate-600"
                  >
                    <option value="Customer">Customer</option>
                    {isAdmin && (
                      <>
                        <option value="Supplier">Supplier</option>
                        <option value="Both">Both (Customer &amp; Supplier)</option>
                      </>
                    )}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1.5">
                    Mobile Number
                  </label>
                  <input
                    type="tel"
                    maxLength={24}
                    value={mobile}
                    onChange={(e) => setMobile(e.target.value)}
                    placeholder="9820012345"
                    className="w-full px-3 py-2 text-sm font-mono erp-input"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1.5">
                    GSTIN (15-digit, optional for B2C)
                  </label>
                  <input
                    type="text"
                    maxLength={15}
                    value={gstin}
                    onChange={(e) => handleGstinChange(e.target.value)}
                    placeholder="27AABCS1429B1Z5"
                    className="w-full px-3 py-2 text-sm font-mono uppercase erp-input"
                  />
                  {gstinError && <p className="text-xs text-red-600 mt-1">{gstinError}</p>}
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1.5">
                    State (Auto-filled from GSTIN)
                  </label>
                  <select
                    value={stateCode}
                    onChange={(e) => setStateCode(e.target.value)}
                    className="w-full px-3 py-2 text-sm erp-input"
                  >
                    {Object.entries(INDIAN_STATES).map(([code, stName]) => (
                      <option key={code} value={code}>
                        {code} - {stName}
                      </option>
                    ))}
                  </select>
                  <p className="text-[11px] text-[#1E3A8A] mt-1 font-medium">
                    Tax Applied:{' '}
                    {detectedTaxMode === 'CGST_SGST'
                      ? 'Intra-State (CGST + SGST)'
                      : 'Inter-State (IGST)'}
                  </p>
                </div>

                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-slate-700 mb-1.5">
                    Billing Address
                  </label>
                  <input
                    type="text"
                    maxLength={300}
                    value={address}
                    onChange={(e) => setAddress(e.target.value)}
                    placeholder="Shop / Gala No, Street, City, PIN"
                    className="w-full px-3.5 py-2 text-sm erp-input"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1.5">
                    Opening Balance (₹)
                  </label>
                  <input
                    type="number"
                    min={0}
                    step="0.01"
                    value={openingBalance}
                    onChange={(e) => setOpeningBalance(Number(e.target.value))}
                    className="w-full px-3 py-2 text-sm font-mono tabular-nums erp-input"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1.5">
                    Balance Type
                  </label>
                  <select
                    value={openingBalanceType}
                    onChange={(e) => setOpeningBalanceType(e.target.value as BalanceType)}
                    className="w-full px-3 py-2 text-sm erp-input"
                  >
                    <option value="Dr">Dr (Receivable / Udhaar)</option>
                    <option value="Cr">Cr (Payable / Advance)</option>
                  </select>
                </div>
              </div>

              <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="px-4 py-2 text-sm erp-btn-secondary"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 text-sm erp-btn-primary"
                >
                  {editingParty ? 'Update Party' : 'Save Party'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete Party Confirmation Modal */}
      <ConfirmDialog
        open={Boolean(confirmDeleteParty)}
        title={`Delete "${confirmDeleteParty?.name || 'Party'}"?`}
        message={
          confirmDeleteParty &&
          (state.invoices.some((inv) => inv.partyId === confirmDeleteParty.id) ||
            (partyBalances[confirmDeleteParty.id]?.amount || 0) > 0.01)
            ? `${confirmDeleteParty.name} has existing bills or an unsettled Khata balance. Past invoices keep their snapshot name, while this account is removed from Party Master & Khata.`
            : `Permanently remove ${confirmDeleteParty?.name || 'this party'} from Party Master & Khata?`
        }
        confirmLabel="Delete Party"
        busy={deletingParty}
        onConfirm={handleConfirmDeleteParty}
        onCancel={() => setConfirmDeleteParty(null)}
      />

      {/* Bulk CSV Import Modal */}
      {importOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/55 backdrop-blur-xs p-4">
          <div className="bg-white border border-slate-200 rounded-2xl shadow-2xl w-full max-w-md overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200/80 bg-slate-50/70 flex items-center justify-between">
              <h3 className="font-display font-semibold text-slate-900">
                Bulk Import Parties (CSV)
              </h3>
              <button
                type="button"
                onClick={() => setImportOpen(false)}
                className="p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-200/60 rounded-lg"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-4">
              <p className="text-xs text-slate-600 leading-relaxed">
                Upload a CSV matching columns: PartyName, Type (Customer/Supplier/Both), Mobile,
                GSTIN, StateCode, Address, OpeningBalance, DrCr.
              </p>
              <div className="flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  onClick={handleDownloadCSVTemplate}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs erp-btn-secondary"
                >
                  <Download className="w-3.5 h-3.5" />
                  Download Sample CSV
                </button>
                <label className="inline-flex items-center gap-1.5 px-4 py-2 text-xs erp-btn-primary cursor-pointer">
                  <Upload className="w-3.5 h-3.5" />
                  Choose CSV File
                  <input
                    type="file"
                    accept=".csv,text/csv"
                    onChange={(e) => void handleImportCSV(e)}
                    className="hidden"
                  />
                </label>
              </div>
              {importStatus && (
                <div className="text-xs text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-xl px-3.5 py-2.5">
                  {importStatus}
                </div>
              )}
              {actionError && (
                <div className="text-xs text-red-800 bg-red-50 border border-red-200 rounded-xl px-3.5 py-2.5">
                  {actionError}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
