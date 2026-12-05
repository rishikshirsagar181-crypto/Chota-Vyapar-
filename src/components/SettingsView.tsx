import React, { useEffect, useState } from 'react';
import { Check, ShieldCheck, Store, Upload, Trash2, AlertCircle } from 'lucide-react';
import { useERP } from '../context/ERPContext';
import { BusinessProfile, ShopCategory } from '../types/erp';
import {
  compressImageToDataUrl,
  extractStateFromGSTIN,
  INDIAN_STATES,
  validateGSTIN,
} from '../utils/gst';

const SHOP_CATEGORIES: ShopCategory[] = [
  'Kirana & Grocery',
  'Pharmacy & Medical',
  'Electronics & Electricals',
  'Hardware & Paints',
  'Garments & Footwear',
  'General Wholesale & Retail',
];

export const SettingsView: React.FC = () => {
  const { state, updateBusiness } = useERP();
  const [form, setForm] = useState<BusinessProfile>(state.business);
  const [savedBanner, setSavedBanner] = useState(false);
  const [saving, setSaving] = useState(false);
  const [gstError, setGstError] = useState('');
  const [saveError, setSaveError] = useState('');

  useEffect(() => {
    if (state.business.id) {
      setForm(state.business);
    }
  }, [state.business]);

  const handleGstinChange = (val: string) => {
    const upper = val.toUpperCase();
    const extracted = extractStateFromGSTIN(upper);
    setForm((prev) => ({
      ...prev,
      gstin: upper,
      stateCode: extracted ? extracted.stateCode : prev.stateCode,
      stateName: extracted ? extracted.stateName : prev.stateName,
    }));
    if (upper && upper.length >= 15 && !validateGSTIN(upper)) {
      setGstError('Invalid GSTIN checksum/format');
    } else {
      setGstError('');
    }
  };

  const handleLogoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setSaveError('');
    try {
      const dataUrl = await compressImageToDataUrl(file, 200, 0.8);
      setForm((prev) => ({ ...prev, logoUrl: dataUrl }));
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : 'Failed to process shop logo.');
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaveError('');
    if (form.gstin.trim() && !validateGSTIN(form.gstin)) {
      setGstError('Please enter a valid 15-character GSTIN or leave blank for Unregistered');
      return;
    }
    setSaving(true);
    try {
      await updateBusiness({
        companyName: form.companyName.trim().slice(0, 160),
        shopCategory: form.shopCategory,
        tagline: (form.tagline || '').trim().slice(0, 160),
        logoUrl: form.logoUrl || '',
        gstin: form.gstin.trim().toUpperCase().slice(0, 15),
        stateCode: form.stateCode,
        stateName: form.stateName,
        address: form.address.trim().slice(0, 300),
        phone: form.phone.trim().slice(0, 30),
        email: form.email.trim().slice(0, 200),
        upiId: form.upiId.trim().slice(0, 120),
        bankName: form.bankName.trim().slice(0, 120),
        accountNo: form.accountNo.trim().slice(0, 40),
        ifsc: form.ifsc.trim().toUpperCase().slice(0, 20),
        salePrefix: form.salePrefix.trim().slice(0, 24) || 'INV-',
        purchasePrefix: form.purchasePrefix.trim().slice(0, 24) || 'PUR-',
        terms: form.terms.slice(0, 1000),
      });
      setSavedBanner(true);
      setTimeout(() => setSavedBanner(false), 3000);
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : 'Failed to save business settings.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6 max-w-4xl">
      <div>
        <h1 className="font-display text-2xl font-bold text-slate-900 tracking-tight">
          Business &amp; GST Profile Settings
        </h1>
        <p className="text-sm text-slate-500 mt-1">
          Used on A4 Tax Invoices, Thermal Receipts, UPI QR codes, and CGST/SGST vs IGST detection
        </p>
      </div>

      {saveError && (
        <div className="flex items-center gap-2 text-xs font-medium text-red-700 bg-red-50 border border-red-200 rounded-xl px-4 py-3">
          <AlertCircle className="w-4 h-4 shrink-0" />
          {saveError}
        </div>
      )}

      <form onSubmit={handleSubmit} className="erp-card p-6 space-y-6">
        {/* Shop Logo & Identity */}
        <div className="flex flex-wrap items-center gap-4 pb-5 border-b border-slate-100">
          {form.logoUrl ? (
            <img
              src={form.logoUrl}
              alt="Shop logo"
              className="w-16 h-16 rounded-2xl object-cover border border-slate-200 bg-white shadow-sm shrink-0"
            />
          ) : (
            <div className="w-16 h-16 rounded-2xl bg-slate-50 border border-dashed border-slate-300 flex items-center justify-center shrink-0">
              <Store className="w-6 h-6 text-slate-400" />
            </div>
          )}
          <div className="space-y-1.5">
            <div className="text-xs font-semibold text-slate-800">
              Shop Logo (Shown on Sidebar, A4 Invoices &amp; Thermal Receipts)
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <label className="erp-btn-secondary py-1.5 px-3 text-xs cursor-pointer">
                <Upload className="w-3.5 h-3.5" />
                {form.logoUrl ? 'Change Logo' : 'Upload Logo'}
                <input
                  type="file"
                  accept="image/*"
                  onChange={handleLogoUpload}
                  className="hidden"
                />
              </label>
              {form.logoUrl && (
                <button
                  type="button"
                  onClick={() => setForm((prev) => ({ ...prev, logoUrl: '' }))}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-red-600 hover:bg-red-50 rounded-lg transition-colors"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  Remove
                </button>
              )}
            </div>
          </div>
        </div>

        {/* GST & Business Details */}
        <div className="space-y-4">
          <div className="text-xs font-bold uppercase tracking-wider text-slate-400">
            Shop Identity &amp; GST Registration
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Business / Legal Name *
              </label>
              <input
                type="text"
                required
                maxLength={160}
                value={form.companyName}
                onChange={(e) => setForm({ ...form, companyName: e.target.value })}
                className="erp-input"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Shop Category
              </label>
              <select
                value={form.shopCategory}
                onChange={(e) => setForm({ ...form, shopCategory: e.target.value })}
                className="erp-input bg-white"
              >
                {SHOP_CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Company GSTIN (Optional if Unregistered)
              </label>
              <input
                type="text"
                maxLength={15}
                value={form.gstin}
                onChange={(e) => handleGstinChange(e.target.value)}
                placeholder="27AABCU9603R1ZM"
                className="erp-input font-mono uppercase"
              />
              {gstError && <p className="text-xs text-red-600 mt-1">{gstError}</p>}
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Home State (Determines Intra-State Tax)
              </label>
              <select
                value={form.stateCode}
                onChange={(e) =>
                  setForm({
                    ...form,
                    stateCode: e.target.value,
                    stateName: INDIAN_STATES[e.target.value] || form.stateName,
                  })
                }
                className="erp-input bg-white"
              >
                {Object.entries(INDIAN_STATES).map(([code, name]) => (
                  <option key={code} value={code}>
                    {code} - {name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">Phone</label>
              <input
                type="text"
                maxLength={30}
                value={form.phone}
                onChange={(e) => setForm({ ...form, phone: e.target.value })}
                className="erp-input font-mono"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">Email</label>
              <input
                type="email"
                maxLength={200}
                value={form.email}
                onChange={(e) => setForm({ ...form, email: e.target.value })}
                className="erp-input"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Registered Address
              </label>
              <input
                type="text"
                maxLength={300}
                value={form.address}
                onChange={(e) => setForm({ ...form, address: e.target.value })}
                className="erp-input"
              />
            </div>
          </div>
        </div>

        {/* Invoice Prefixes, UPI & Bank Settlement */}
        <div className="space-y-4 pt-5 border-t border-slate-100">
          <div className="text-xs font-bold uppercase tracking-wider text-slate-400">
            Invoice Numbering, UPI &amp; Settlement Bank
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                UPI ID (For Dynamic Invoice QR Code)
              </label>
              <input
                type="text"
                maxLength={120}
                value={form.upiId}
                onChange={(e) => setForm({ ...form, upiId: e.target.value })}
                placeholder="merchant@okicici"
                className="erp-input font-mono"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Sale Prefix
                </label>
                <input
                  type="text"
                  maxLength={24}
                  value={form.salePrefix}
                  onChange={(e) => setForm({ ...form, salePrefix: e.target.value })}
                  className="erp-input font-mono"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Purchase Prefix
                </label>
                <input
                  type="text"
                  maxLength={24}
                  value={form.purchasePrefix}
                  onChange={(e) => setForm({ ...form, purchasePrefix: e.target.value })}
                  className="erp-input font-mono"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Bank Name
              </label>
              <input
                type="text"
                maxLength={120}
                value={form.bankName}
                onChange={(e) => setForm({ ...form, bankName: e.target.value })}
                className="erp-input"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Account No
                </label>
                <input
                  type="text"
                  maxLength={40}
                  value={form.accountNo}
                  onChange={(e) => setForm({ ...form, accountNo: e.target.value })}
                  className="erp-input font-mono"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  IFSC Code
                </label>
                <input
                  type="text"
                  maxLength={20}
                  value={form.ifsc}
                  onChange={(e) => setForm({ ...form, ifsc: e.target.value.toUpperCase() })}
                  className="erp-input font-mono uppercase"
                />
              </div>
            </div>

            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Invoice Terms &amp; Conditions
              </label>
              <textarea
                rows={3}
                maxLength={1000}
                value={form.terms}
                onChange={(e) => setForm({ ...form, terms: e.target.value })}
                className="erp-input"
              />
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-4 border-t border-slate-100">
          <div className="flex items-center gap-2 text-xs text-slate-500">
            <ShieldCheck className="w-4 h-4 text-[#1E3A8A] shrink-0" />
            <span>
              All changes are recorded in Audit Logs. Use Cloud Backups for snapshots &amp; restore.
            </span>
          </div>

          <div className="flex items-center gap-3">
            {savedBanner && (
              <span className="flex items-center gap-1 text-xs font-semibold text-emerald-700">
                <Check className="w-4 h-4" />
                Settings saved
              </span>
            )}
            <button
              type="submit"
              disabled={saving}
              className="erp-btn-primary px-6"
            >
              {saving ? 'Saving...' : 'Save Profile'}
            </button>
          </div>
        </div>
      </form>
    </div>
  );
};
