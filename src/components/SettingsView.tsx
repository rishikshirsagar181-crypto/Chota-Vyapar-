import React, { useEffect, useState } from 'react';
import { Check, ShieldCheck } from 'lucide-react';
import { useERP } from '../context/ERPContext';
import { BusinessProfile, ShopCategory } from '../types/erp';
import { extractStateFromGSTIN, INDIAN_STATES, validateGSTIN } from '../utils/gst';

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

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (form.gstin.trim() && !validateGSTIN(form.gstin)) {
      setGstError('Please enter a valid 15-character GSTIN or leave blank for Unregistered');
      return;
    }
    setSaving(true);
    try {
      await updateBusiness({
        companyName: form.companyName.trim(),
        shopCategory: form.shopCategory,
        tagline: form.tagline.trim(),
        gstin: form.gstin.trim().toUpperCase(),
        stateCode: form.stateCode,
        stateName: form.stateName,
        address: form.address.trim(),
        phone: form.phone.trim(),
        email: form.email.trim(),
        upiId: form.upiId.trim(),
        bankName: form.bankName.trim(),
        accountNo: form.accountNo.trim(),
        ifsc: form.ifsc.trim().toUpperCase(),
        salePrefix: form.salePrefix.trim() || 'INV-',
        purchasePrefix: form.purchasePrefix.trim() || 'PUR-',
        terms: form.terms,
      });
      setSavedBanner(true);
      setTimeout(() => setSavedBanner(false), 3000);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-5 max-w-4xl">
      <div>
        <h1 className="font-display text-2xl font-bold text-slate-900 tracking-tight">
          Business &amp; GST Profile Settings
        </h1>
        <p className="text-sm text-slate-500 mt-0.5">
          Used on A4 Tax Invoices, Thermal Receipts, UPI QR codes, and CGST/SGST vs IGST detection
        </p>
      </div>

      <form
        onSubmit={handleSubmit}
        className="bg-white border border-slate-200 rounded-xl p-6 space-y-5"
      >
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Business / Legal Name *
            </label>
            <input
              type="text"
              required
              value={form.companyName}
              onChange={(e) => setForm({ ...form, companyName: e.target.value })}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-[#1E3A8A]"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Shop Category
            </label>
            <select
              value={form.shopCategory}
              onChange={(e) => setForm({ ...form, shopCategory: e.target.value })}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:border-[#1E3A8A]"
            >
              {SHOP_CATEGORIES.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Company GSTIN (Optional if Unregistered)
            </label>
            <input
              type="text"
              maxLength={15}
              value={form.gstin}
              onChange={(e) => handleGstinChange(e.target.value)}
              placeholder="27AABCU9603R1ZM"
              className="w-full px-3 py-2 text-sm font-mono uppercase border border-slate-300 rounded-lg focus:outline-none focus:border-[#1E3A8A]"
            />
            {gstError && <p className="text-xs text-red-600 mt-1">{gstError}</p>}
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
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
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:border-[#1E3A8A]"
            >
              {Object.entries(INDIAN_STATES).map(([code, name]) => (
                <option key={code} value={code}>
                  {code} - {name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              UPI ID (For Dynamic Invoice QR Code)
            </label>
            <input
              type="text"
              value={form.upiId}
              onChange={(e) => setForm({ ...form, upiId: e.target.value })}
              placeholder="merchant@okicici"
              className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:border-[#1E3A8A]"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Phone</label>
            <input
              type="text"
              value={form.phone}
              onChange={(e) => setForm({ ...form, phone: e.target.value })}
              className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:border-[#1E3A8A]"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Email</label>
            <input
              type="email"
              value={form.email}
              onChange={(e) => setForm({ ...form, email: e.target.value })}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-[#1E3A8A]"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Sale Prefix
              </label>
              <input
                type="text"
                maxLength={20}
                value={form.salePrefix}
                onChange={(e) => setForm({ ...form, salePrefix: e.target.value })}
                className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:border-[#1E3A8A]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Purchase Prefix
              </label>
              <input
                type="text"
                maxLength={20}
                value={form.purchasePrefix}
                onChange={(e) => setForm({ ...form, purchasePrefix: e.target.value })}
                className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:border-[#1E3A8A]"
              />
            </div>
          </div>

          <div className="sm:col-span-2">
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Registered Address
            </label>
            <input
              type="text"
              value={form.address}
              onChange={(e) => setForm({ ...form, address: e.target.value })}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-[#1E3A8A]"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Bank Name</label>
            <input
              type="text"
              value={form.bankName}
              onChange={(e) => setForm({ ...form, bankName: e.target.value })}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-[#1E3A8A]"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Account No
              </label>
              <input
                type="text"
                value={form.accountNo}
                onChange={(e) => setForm({ ...form, accountNo: e.target.value })}
                className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:border-[#1E3A8A]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">IFSC Code</label>
              <input
                type="text"
                value={form.ifsc}
                onChange={(e) => setForm({ ...form, ifsc: e.target.value.toUpperCase() })}
                className="w-full px-3 py-2 text-sm font-mono uppercase border border-slate-300 rounded-lg focus:outline-none focus:border-[#1E3A8A]"
              />
            </div>
          </div>

          <div className="sm:col-span-2">
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Invoice Terms &amp; Conditions
            </label>
            <textarea
              rows={3}
              value={form.terms}
              onChange={(e) => setForm({ ...form, terms: e.target.value })}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-[#1E3A8A]"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-4 border-t border-slate-200">
          <div className="flex items-center gap-2 text-xs text-slate-500">
            <ShieldCheck className="w-4 h-4 text-[#1E3A8A] shrink-0" />
            <span>
              All changes are recorded in Audit Logs. Use Cloud Backups for snapshots &amp; restore.
            </span>
          </div>

          <div className="flex items-center gap-3">
            {savedBanner && (
              <span className="flex items-center gap-1 text-xs font-medium text-emerald-700">
                <Check className="w-4 h-4" />
                Settings saved
              </span>
            )}
            <button
              type="submit"
              disabled={saving}
              className="px-5 py-2 text-sm font-semibold text-white bg-[#1E3A8A] hover:bg-[#172554] disabled:opacity-60 rounded-lg transition-colors"
            >
              {saving ? 'Saving...' : 'Save Profile'}
            </button>
          </div>
        </div>
      </form>
    </div>
  );
};
