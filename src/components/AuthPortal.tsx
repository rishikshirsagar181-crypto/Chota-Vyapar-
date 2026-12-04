import React, { useEffect, useRef, useState } from 'react';
import {
  Store,
  LogIn,
  ShieldCheck,
  Clock,
  CheckCircle2,
  AlertCircle,
  LogOut,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { ShopCategory } from '../types/erp';
import { extractStateFromGSTIN, INDIAN_STATES, validateGSTIN } from '../utils/gst';
import { focusNextOnEnter } from '../utils/keyboard';

const SHOP_CATEGORIES: ShopCategory[] = [
  'Kirana & Grocery',
  'Pharmacy & Medical',
  'Electronics & Electricals',
  'Hardware & Paints',
  'Garments & Footwear',
  'General Wholesale & Retail',
];

export const AuthPortal: React.FC = () => {
  const {
    user,
    needsRegistration,
    sessionTimedOut,
    authBusy,
    authError,
    clearAuthError,
    loginWithGoogle,
    registerShop,
    logout,
  } = useAuth();

  // Registration system comes FIRST by default; switches to Login on timeout
  const [mode, setMode] = useState<'register' | 'login'>(
    sessionTimedOut ? 'login' : 'register'
  );

  useEffect(() => {
    if (sessionTimedOut) {
      setMode('login');
    } else if (needsRegistration && user) {
      setMode('register');
    }
  }, [sessionTimedOut, needsRegistration, user]);

  const formRef = useRef<HTMLFormElement>(null);

  const [companyName, setCompanyName] = useState('');
  const [shopCategory, setShopCategory] = useState<ShopCategory>('Kirana & Grocery');
  const [ownerName, setOwnerName] = useState(user?.displayName || '');
  const [gstin, setGstin] = useState('');
  const [stateCode, setStateCode] = useState('27');
  const [phone, setPhone] = useState('');
  const [address, setAddress] = useState('');
  const [upiId, setUpiId] = useState('');
  const [formError, setFormError] = useState('');

  useEffect(() => {
    if (user?.displayName && !ownerName) {
      setOwnerName(user.displayName);
    }
  }, [user, ownerName]);

  const handleGstinChange = (val: string) => {
    const upper = val.toUpperCase();
    setGstin(upper);
    const extracted = extractStateFromGSTIN(upper);
    if (extracted) {
      setStateCode(extracted.stateCode);
    }
  };

  const handleRegisterSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');
    clearAuthError();

    if (!companyName.trim()) {
      setFormError('Please enter your Shop / Business Name.');
      return;
    }
    if (!ownerName.trim()) {
      setFormError('Please enter Owner Full Name.');
      return;
    }
    if (!phone.trim()) {
      setFormError('Please enter Shop Mobile Number.');
      return;
    }
    if (gstin.trim() && !validateGSTIN(gstin)) {
      setFormError('Invalid 15-character GSTIN format. Leave blank if unregistered.');
      return;
    }

    await registerShop({
      companyName,
      shopCategory,
      ownerName,
      gstin,
      stateCode,
      phone,
      address,
      upiId,
    });
  };

  return (
    <div className="min-h-screen bg-[#F8FAFC] flex flex-col justify-center items-center p-4 sm:p-6">
      <div className="w-full max-w-4xl grid grid-cols-1 lg:grid-cols-12 bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-sm">
        {/* Left Brand & Security Overview */}
        <div className="lg:col-span-5 bg-[#1E3A8A] text-white p-7 flex flex-col justify-between gap-6">
          <div>
            <div className="font-display font-bold text-2xl tracking-tight">
              VyaparMarg ERP
            </div>
            <p className="text-blue-100 text-sm mt-2 leading-relaxed">
              Universal GST Billing, Multi-Counter Hold/Park POS, Inventory &amp; Khata
              platform built for every Indian retail &amp; wholesale shop.
            </p>
          </div>

          <div className="space-y-4 text-sm text-blue-50">
            <div className="flex items-start gap-3">
              <Store className="w-4 h-4 text-blue-200 shrink-0 mt-0.5" />
              <div>
                <div className="font-semibold text-white">Clean Start for Every Shop</div>
                <div className="text-xs text-blue-200 mt-0.5">
                  Zero sample clutter. Register your own shop catalog, parties &amp; GSTIN.
                </div>
              </div>
            </div>
            <div className="flex items-start gap-3">
              <ShieldCheck className="w-4 h-4 text-blue-200 shrink-0 mt-0.5" />
              <div>
                <div className="font-semibold text-white">Admin &amp; Cashier RBAC</div>
                <div className="text-xs text-blue-200 mt-0.5">
                  Strict role permissions, immutable audit trail &amp; automated cloud backups.
                </div>
              </div>
            </div>
            <div className="flex items-start gap-3">
              <Clock className="w-4 h-4 text-blue-200 shrink-0 mt-0.5" />
              <div>
                <div className="font-semibold text-white">5-Minute Auto Session Lock</div>
                <div className="text-xs text-blue-200 mt-0.5">
                  Automatic inactivity sign-out protects counter billing &amp; accounts.
                </div>
              </div>
            </div>
          </div>

          <div className="pt-4 border-t border-blue-800 text-xs text-blue-200">
            Kirana · Pharmacy · Electronics · Hardware · Garments · Wholesale
          </div>
        </div>

        {/* Right Registration & Login Tabs */}
        <div className="lg:col-span-7 p-6 sm:p-8 flex flex-col justify-between">
          <div>
            {/* Mode Switcher: 1. Registration first, 2. Login second */}
            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg mb-5">
              <button
                type="button"
                onClick={() => {
                  setMode('register');
                  clearAuthError();
                  setFormError('');
                }}
                className={`flex-1 flex items-center justify-center gap-2 py-2 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                  mode === 'register'
                    ? 'bg-white text-[#1E3A8A] shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Store className="w-3.5 h-3.5" />
                1. Register New Shop
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode('login');
                  clearAuthError();
                  setFormError('');
                }}
                className={`flex-1 flex items-center justify-center gap-2 py-2 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                  mode === 'login'
                    ? 'bg-white text-[#1E3A8A] shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <LogIn className="w-3.5 h-3.5" />
                2. Login to Shop
              </button>
            </div>

            {sessionTimedOut && (
              <div className="mb-4 flex items-start gap-2.5 text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-lg p-3">
                <Clock className="w-4 h-4 shrink-0 mt-0.5 text-amber-600" />
                <div>
                  <span className="font-semibold">Session Timed Out (5 Min Inactivity):</span>{' '}
                  Please log in again to resume billing.
                </div>
              </div>
            )}

            {user && needsRegistration && (
              <div className="mb-4 flex items-center justify-between gap-2 text-xs text-blue-900 bg-blue-50 border border-blue-200 rounded-lg px-3 py-2.5">
                <div className="flex items-center gap-2 min-w-0">
                  <CheckCircle2 className="w-4 h-4 text-[#1E3A8A] shrink-0" />
                  <span className="truncate">
                    Signed in as{' '}
                    <span className="font-semibold">
                      {user.email || user.displayName || 'Google Account'}
                    </span>{' '}
                    — complete shop registration below.
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => logout(false)}
                  className="text-slate-600 hover:text-slate-900 font-medium flex items-center gap-1 shrink-0"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  Switch
                </button>
              </div>
            )}

            {(authError || formError) && (
              <div className="mb-4 flex items-start gap-2 text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg p-3">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{formError || authError}</span>
              </div>
            )}

            {mode === 'register' ? (
              <form
                ref={formRef}
                onSubmit={handleRegisterSubmit}
                onKeyDown={(e) => focusNextOnEnter(e, formRef.current)}
                className="space-y-3.5"
              >
                <div>
                  <h2 className="font-display text-lg font-bold text-slate-900">
                    Shop Registration
                  </h2>
                  <p className="text-xs text-slate-500">
                    Step 1: Enter your business details to create an empty, secure shop workspace
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="sm:col-span-2">
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Shop / Business Name *
                    </label>
                    <input
                      type="text"
                      required
                      autoFocus
                      value={companyName}
                      onChange={(e) => setCompanyName(e.target.value)}
                      placeholder="e.g. Shree Ganesh Kirana & General"
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-[#1E3A8A]"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Shop Category *
                    </label>
                    <select
                      value={shopCategory}
                      onChange={(e) => setShopCategory(e.target.value as ShopCategory)}
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:border-[#1E3A8A]"
                    >
                      {SHOP_CATEGORIES.map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Owner Full Name *
                    </label>
                    <input
                      type="text"
                      required
                      value={ownerName}
                      onChange={(e) => setOwnerName(e.target.value)}
                      placeholder="Full Name (Admin)"
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-[#1E3A8A]"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Mobile Number *
                    </label>
                    <input
                      type="tel"
                      required
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      placeholder="9820012345"
                      className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:border-[#1E3A8A]"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      GSTIN (Optional for Unregistered)
                    </label>
                    <input
                      type="text"
                      maxLength={15}
                      value={gstin}
                      onChange={(e) => handleGstinChange(e.target.value)}
                      placeholder="27AABCS1429B1Z5"
                      className="w-full px-3 py-2 text-sm font-mono uppercase border border-slate-300 rounded-lg focus:outline-none focus:border-[#1E3A8A]"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      State *
                    </label>
                    <select
                      value={stateCode}
                      onChange={(e) => setStateCode(e.target.value)}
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
                      UPI ID (For Bill QR)
                    </label>
                    <input
                      type="text"
                      value={upiId}
                      onChange={(e) => setUpiId(e.target.value)}
                      placeholder="shopname@okicici"
                      className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:border-[#1E3A8A]"
                    />
                  </div>

                  <div className="sm:col-span-2">
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Shop Address
                    </label>
                    <input
                      type="text"
                      value={address}
                      onChange={(e) => setAddress(e.target.value)}
                      placeholder="Shop No, Market / Road, City, PIN"
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-[#1E3A8A]"
                    />
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={authBusy}
                  className="w-full py-2.5 px-4 text-sm font-semibold text-white bg-[#1E3A8A] hover:bg-[#172554] disabled:opacity-60 rounded-lg transition-colors"
                >
                  {authBusy
                    ? 'Creating Shop Workspace...'
                    : user
                    ? 'Complete Shop Registration'
                    : 'Register Shop & Verify with Google'}
                </button>
              </form>
            ) : (
              <div className="space-y-5 py-4">
                <div>
                  <h2 className="font-display text-lg font-bold text-slate-900">
                    Shop Login (Admin &amp; Cashier)
                  </h2>
                  <p className="text-xs text-slate-500 mt-1">
                    Sign in with your registered Shop Owner or invited Cashier Google account.
                    Sessions automatically lock after 5 minutes of inactivity.
                  </p>
                </div>

                <button
                  type="button"
                  disabled={authBusy}
                  onClick={loginWithGoogle}
                  className="w-full flex items-center justify-center gap-3 py-3 px-4 text-sm font-semibold text-white bg-[#1E3A8A] hover:bg-[#172554] disabled:opacity-60 rounded-lg transition-colors"
                >
                  <LogIn className="w-4 h-4" />
                  {authBusy ? 'Signing In...' : 'Sign In with Google'}
                </button>

                <div className="border-t border-slate-200 pt-4 text-xs text-slate-500 space-y-1.5">
                  <div className="font-semibold text-slate-700">New Shop Owner?</div>
                  <div>
                    Switch to{' '}
                    <button
                      type="button"
                      onClick={() => setMode('register')}
                      className="text-[#1E3A8A] font-semibold hover:underline"
                    >
                      1. Register New Shop
                    </button>{' '}
                    to set up your business profile first. Cashiers invited by an Admin can
                    sign in directly here.
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
