import React, { useEffect, useRef, useState } from 'react';
import {
  Store,
  LogIn,
  Clock,
  CheckCircle2,
  AlertCircle,
  LogOut,
  ArrowRight,
  ArrowLeft,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { ShopCategory } from '../types/erp';
import { extractStateFromGSTIN, INDIAN_STATES, validateGSTIN } from '../utils/gst';
import { focusNextOnEnter } from '../utils/keyboard';
import { PWAInstallButton } from './PWAInstallButton';
import heroLedgerImg from '../assets/images/vyapar_ledger_visual_1796492687550.jpg';

const SHOP_CATEGORIES: ShopCategory[] = [
  'Kirana & Grocery',
  'Pharmacy & Medical',
  'Electronics & Electricals',
  'Hardware & Paints',
  'Garments & Footwear',
  'General Wholesale & Retail',
];

type PortalScreen = 'welcome' | 'register' | 'login';

export const AuthPortal: React.FC = () => {
  const {
    user,
    needsRegistration,
    existingShopCount,
    sessionTimedOut,
    authBusy,
    authError,
    clearAuthError,
    loginWithGoogle,
    registerShop,
    openExistingShop,
    logout,
  } = useAuth();

  const [screen, setScreen] = useState<PortalScreen>(() => {
    if (sessionTimedOut) return 'login';
    if (needsRegistration && user) return 'register';
    return 'welcome';
  });

  useEffect(() => {
    if (sessionTimedOut) {
      setScreen('login');
    } else if (needsRegistration && user && existingShopCount === 0) {
      setScreen('register');
    }
  }, [sessionTimedOut, needsRegistration, user, existingShopCount]);

  const formRef = useRef<HTMLFormElement>(null);

  const [companyName, setCompanyName] = useState('');
  const [shopCategory, setShopCategory] = useState<ShopCategory>('Kirana & Grocery');
  const [ownerName, setOwnerName] = useState(user?.displayName || '');
  const [gstin, setGstin] = useState('');
  const [stateCode, setStateCode] = useState('27');
  const [phone, setPhone] = useState('');
  const [address, setAddress] = useState('');
  const [upiId, setUpiId] = useState('');
  const [confirmAdditionalShop, setConfirmAdditionalShop] = useState(false);
  const [formError, setFormError] = useState('');

  useEffect(() => {
    if (user?.displayName && !ownerName) {
      setOwnerName(user.displayName);
    }
  }, [user, ownerName]);

  const goToScreen = (next: PortalScreen) => {
    clearAuthError();
    setFormError('');
    setScreen(next);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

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

    if (user && existingShopCount > 0 && !confirmAdditionalShop) {
      setFormError(
        'Your Google account already has a registered shop. Tick "Create an additional shop branch" below or open your existing shop.'
      );
      return;
    }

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

    await registerShop(
      {
        companyName,
        shopCategory,
        ownerName,
        gstin,
        stateCode,
        phone,
        address,
        upiId,
      },
      confirmAdditionalShop
    );
  };

  /* ------------------------------------------------------------------ */
  /* 1. WELCOME PAGE (Shown First)                                      */
  /* ------------------------------------------------------------------ */
  if (screen === 'welcome') {
    return (
      <div className="min-h-screen bg-[#F4F6F9] flex flex-col">
        {/* Clean 3-Zone Top Header */}
        <header className="w-full bg-white/90 backdrop-blur-md border-b border-slate-200/80 sticky top-0 z-20">
          <div className="max-w-6xl mx-auto h-14 px-4 sm:px-6 flex items-center justify-between gap-4">
            <div className="flex items-center gap-2.5 min-w-0">
              <img
                src="/icon.svg"
                alt="Chota Vyapar"
                className="w-8 h-8 rounded-xl object-cover border border-slate-200 shrink-0"
              />
              <span className="font-display font-bold text-lg tracking-tight text-slate-900 whitespace-nowrap shrink-0">
                Chota Vyapar
              </span>
            </div>

            <div className="flex items-center gap-2.5 shrink-0">
              <div className="hidden sm:block">
                <PWAInstallButton compact />
              </div>
              <button
                type="button"
                onClick={() => goToScreen('login')}
                className="min-h-[40px] px-3.5 py-2 text-xs sm:text-sm font-semibold text-slate-700 hover:text-[#1E3A8A] rounded-xl hover:bg-slate-100 transition-colors whitespace-nowrap shrink-0"
              >
                Login
              </button>
              <button
                type="button"
                onClick={() => goToScreen('register')}
                className="min-h-[40px] px-4 py-2 text-xs sm:text-sm erp-btn-primary whitespace-nowrap shrink-0"
              >
                Register Shop
              </button>
            </div>
          </div>
        </header>

        {/* Main Welcome Hero */}
        <main className="flex-1 flex flex-col justify-center max-w-6xl w-full mx-auto px-4 sm:px-6 py-8 sm:py-12 space-y-10">
          {user && existingShopCount > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-3 text-xs sm:text-sm text-emerald-950 bg-emerald-50 border border-emerald-200 rounded-2xl px-4 py-3.5">
              <div className="flex items-center gap-2.5 min-w-0">
                <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
                <span className="truncate">
                  Welcome back, <span className="font-semibold">{user.email || user.displayName}</span> — linked to {existingShopCount}{' '}
                  {existingShopCount === 1 ? 'shop' : 'shops'}.
                </span>
              </div>
              <button
                type="button"
                disabled={authBusy}
                onClick={() => void openExistingShop()}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-emerald-700 text-white text-xs font-semibold rounded-xl hover:bg-emerald-800 transition-colors shrink-0"
              >
                Open My Shop
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-center">
            {/* Hero Copy & Primary Actions */}
            <div className="lg:col-span-7 space-y-6">
              <div className="text-xs font-semibold text-[#1E3A8A] tracking-wide">
                Chota Vyapar ERP · GST Billing · Inventory · Khata
              </div>

              <h1 className="font-display text-3xl sm:text-4xl lg:text-[44px] font-bold tracking-tight leading-[1.12] text-slate-900 text-balance">
                Simple GST billing &amp; khata for Indian shops.
              </h1>

              <p className="text-slate-600 text-sm sm:text-base leading-relaxed max-w-xl">
                Create A4 tax invoices and 80mm thermal receipts, track batch expiry stock,
                collect payments via UPI QR, and prepare GSTR-1 / 3B returns in minutes.
              </p>

              {/* Primary Choice Buttons */}
              <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 pt-1">
                <button
                  type="button"
                  onClick={() => goToScreen('register')}
                  className="min-h-[48px] px-6 py-3 text-sm erp-btn-primary justify-center whitespace-nowrap"
                >
                  <Store className="w-4 h-4" />
                  Register New Shop
                  <ArrowRight className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => goToScreen('login')}
                  className="min-h-[48px] px-6 py-3 text-sm erp-btn-secondary justify-center whitespace-nowrap"
                >
                  <LogIn className="w-4 h-4 text-[#1E3A8A]" />
                  Login to Existing Shop
                </button>
              </div>

              <div className="sm:hidden pt-1">
                <PWAInstallButton />
              </div>
            </div>

            {/* Clean Visual Frame */}
            <div className="lg:col-span-5">
              <div className="relative rounded-3xl overflow-hidden bg-[#0B1536] border border-slate-200/80 shadow-[0_20px_50px_-15px_rgba(15,23,42,0.16)] aspect-[16/10] lg:aspect-[4/3]">
                <img
                  src={heroLedgerImg}
                  alt="Chota Vyapar ERP GST billing and ledger workspace illustration"
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
                <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-[#09102A]/90 via-[#09102A]/50 to-transparent p-5">
                  <div className="text-xs font-medium text-blue-100/90">
                    Kirana · Medical · Electronics · Hardware · Garments · Wholesale
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Minimal 3-Column Editorial Capability Strip */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6 pt-8 border-t border-slate-200/90">
            <div>
              <div className="font-display font-bold text-sm text-slate-900">
                01. Fast Counter POS &amp; Hold Bills
              </div>
              <p className="text-xs text-slate-500 mt-1.5 leading-relaxed">
                Park multiple customer carts at once and print A4 GST invoices or 80mm thermal bills with UPI QR.
              </p>
            </div>
            <div>
              <div className="font-display font-bold text-sm text-slate-900">
                02. Batch, Expiry &amp; Low-Stock Control
              </div>
              <p className="text-xs text-slate-500 mt-1.5 leading-relaxed">
                Import products via CSV, scan barcodes, monitor batch expiry dates, and track stock valuations.
              </p>
            </div>
            <div>
              <div className="font-display font-bold text-sm text-slate-900">
                03. Party Khata &amp; GSTR-1 / 3B Ready
              </div>
              <p className="text-xs text-slate-500 mt-1.5 leading-relaxed">
                Record customer udhaar and supplier payments with instant GST summary and staff role security.
              </p>
            </div>
          </div>
        </main>
      </div>
    );
  }

  /* ------------------------------------------------------------------ */
  /* 2. REGISTRATION & LOGIN WORKFLOW (After Welcome Screen)            */
  /* ------------------------------------------------------------------ */
  return (
    <div className="min-h-screen bg-[#F4F6F9] flex flex-col">
      {/* Focused Header with Back to Welcome */}
      <header className="w-full bg-white/90 backdrop-blur-md border-b border-slate-200/80 sticky top-0 z-20">
        <div className="max-w-4xl mx-auto h-14 px-4 sm:px-6 flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => goToScreen('welcome')}
            className="min-h-[44px] inline-flex items-center gap-2 text-xs sm:text-sm font-semibold text-slate-600 hover:text-slate-900 transition-colors whitespace-nowrap shrink-0"
          >
            <ArrowLeft className="w-4 h-4" />
            Welcome
          </button>

          <div className="flex items-center gap-2 min-w-0">
            <img
              src="/icon.svg"
              alt="Chota Vyapar"
              className="w-7 h-7 rounded-lg object-cover border border-slate-200 shrink-0"
            />
            <span className="font-display font-bold text-sm sm:text-base text-slate-900 whitespace-nowrap truncate">
              Chota Vyapar
            </span>
          </div>
        </div>
      </header>

      <main className="flex-1 flex flex-col items-center justify-center px-4 sm:px-6 py-6 sm:py-10">
        <div className={`w-full ${screen === 'register' ? 'max-w-2xl' : 'max-w-md'} space-y-5`}>
          {/* Mode Switcher: Registration & Login */}
          <div className="erp-segmented grid grid-cols-2 gap-1">
            <button
              type="button"
              onClick={() => goToScreen('register')}
              className={`min-h-[42px] flex items-center justify-center gap-2 py-2 px-3 text-xs font-semibold rounded-lg transition-all whitespace-nowrap ${
                screen === 'register'
                  ? 'bg-white text-[#1E3A8A] shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Store className="w-3.5 h-3.5" />
              Register New Shop
            </button>
            <button
              type="button"
              onClick={() => goToScreen('login')}
              className={`min-h-[42px] flex items-center justify-center gap-2 py-2 px-3 text-xs font-semibold rounded-lg transition-all whitespace-nowrap ${
                screen === 'login'
                  ? 'bg-white text-[#1E3A8A] shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <LogIn className="w-3.5 h-3.5" />
              Login to Shop
            </button>
          </div>

          <div className="erp-card p-6 sm:p-8 space-y-5">
            {sessionTimedOut && (
              <div className="flex items-start gap-2.5 text-xs text-amber-900 bg-amber-50 border border-amber-200 rounded-xl p-3.5">
                <Clock className="w-4 h-4 shrink-0 mt-0.5 text-amber-600" />
                <div>
                  <span className="font-semibold">Session Timed Out (5 Min Inactivity):</span>{' '}
                  Please sign in again to resume counter operations.
                </div>
              </div>
            )}

            {user && existingShopCount > 0 && (
              <div className="flex flex-wrap items-center justify-between gap-3 text-xs text-emerald-950 bg-emerald-50/80 border border-emerald-200 rounded-xl px-4 py-3">
                <div className="flex items-center gap-2.5 min-w-0">
                  <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
                  <span className="truncate">
                    Signed in as{' '}
                    <span className="font-semibold">{user.email || user.displayName}</span> —
                    linked to {existingShopCount} {existingShopCount === 1 ? 'shop' : 'shops'}.
                  </span>
                </div>
                <button
                  type="button"
                  disabled={authBusy}
                  onClick={() => void openExistingShop()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-emerald-700 text-white font-semibold rounded-lg hover:bg-emerald-800 transition-colors shrink-0"
                >
                  Open Existing Shop
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            )}

            {user && needsRegistration && existingShopCount === 0 && (
              <div className="flex items-center justify-between gap-2 text-xs text-blue-950 bg-blue-50/80 border border-blue-200 rounded-xl px-4 py-3">
                <div className="flex items-center gap-2 min-w-0">
                  <CheckCircle2 className="w-4 h-4 text-[#1E3A8A] shrink-0" />
                  <span className="truncate">
                    Signed in as{' '}
                    <span className="font-semibold">
                      {user.email || user.displayName || 'Google Account'}
                    </span>{' '}
                    — finish shop setup below.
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
              <div className="flex items-start gap-2.5 text-xs text-red-800 bg-red-50 border border-red-200 rounded-xl p-3.5">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-red-600" />
                <span>{formError || authError}</span>
              </div>
            )}

            {screen === 'register' ? (
              <form
                ref={formRef}
                onSubmit={handleRegisterSubmit}
                onKeyDown={(e) => focusNextOnEnter(e, formRef.current)}
                className="space-y-4"
              >
                <div className="pb-1">
                  <h1 className="font-display text-xl font-bold text-slate-900 tracking-tight">
                    Create Your Shop Workspace
                  </h1>
                  <p className="text-xs text-slate-500 mt-1">
                    Enter your business profile once — GST invoices and UPI QR codes auto-configure.
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div className="sm:col-span-2">
                    <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                      Shop / Business Legal Name *
                    </label>
                    <input
                      type="text"
                      required
                      autoFocus
                      maxLength={160}
                      value={companyName}
                      onChange={(e) => setCompanyName(e.target.value)}
                      placeholder="e.g. Shree Ganesh Kirana & General"
                      className="erp-input"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                      Shop Category *
                    </label>
                    <select
                      value={shopCategory}
                      onChange={(e) => setShopCategory(e.target.value as ShopCategory)}
                      className="erp-input bg-white"
                    >
                      {SHOP_CATEGORIES.map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                      Owner Full Name *
                    </label>
                    <input
                      type="text"
                      required
                      maxLength={120}
                      value={ownerName}
                      onChange={(e) => setOwnerName(e.target.value)}
                      placeholder="Full Name (Admin)"
                      className="erp-input"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                      Mobile Number *
                    </label>
                    <input
                      type="tel"
                      required
                      maxLength={30}
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      placeholder="9820012345"
                      className="erp-input font-mono"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                      GSTIN <span className="text-slate-400 font-normal">(Optional)</span>
                    </label>
                    <input
                      type="text"
                      maxLength={15}
                      value={gstin}
                      onChange={(e) => handleGstinChange(e.target.value)}
                      placeholder="27AABCS1429B1Z5"
                      className="erp-input font-mono uppercase"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                      Home State *
                    </label>
                    <select
                      value={stateCode}
                      onChange={(e) => setStateCode(e.target.value)}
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
                    <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                      UPI ID <span className="text-slate-400 font-normal">(For Bill QR)</span>
                    </label>
                    <input
                      type="text"
                      maxLength={120}
                      value={upiId}
                      onChange={(e) => setUpiId(e.target.value)}
                      placeholder="shopname@okicici"
                      className="erp-input font-mono"
                    />
                  </div>

                  <div className="sm:col-span-2">
                    <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                      Shop Address
                    </label>
                    <input
                      type="text"
                      maxLength={300}
                      value={address}
                      onChange={(e) => setAddress(e.target.value)}
                      placeholder="Shop No, Market / Road, City, PIN"
                      className="erp-input"
                    />
                  </div>
                </div>

                {user && existingShopCount > 0 && (
                  <label className="flex items-center gap-2.5 text-xs text-slate-700 bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={confirmAdditionalShop}
                      onChange={(e) => setConfirmAdditionalShop(e.target.checked)}
                      className="rounded border-slate-300 text-[#1E3A8A]"
                    />
                    <span>Create an additional shop branch under this Google account</span>
                  </label>
                )}

                <button
                  type="submit"
                  disabled={authBusy}
                  className="w-full min-h-[46px] py-3 px-4 text-sm erp-btn-primary justify-center"
                >
                  {authBusy
                    ? 'Creating Shop Workspace...'
                    : user
                      ? 'Complete Shop Registration'
                      : 'Register Shop & Verify with Google'}
                  <ArrowRight className="w-4 h-4" />
                </button>
              </form>
            ) : (
              <div className="space-y-6">
                <div>
                  <h1 className="font-display text-xl font-bold text-slate-900 tracking-tight">
                    Sign In to Existing Shop
                  </h1>
                  <p className="text-xs text-slate-500 mt-1.5 leading-relaxed">
                    Use your Shop Owner or invited Cashier Google account to open your counter.
                    Inactive sessions lock automatically after 5 minutes.
                  </p>
                </div>

                <div className="p-5 rounded-2xl bg-slate-50/90 border border-slate-200/80 space-y-4">
                  <button
                    type="button"
                    disabled={authBusy}
                    onClick={loginWithGoogle}
                    className="w-full min-h-[48px] flex items-center justify-center gap-3 py-3.5 px-4 text-sm erp-btn-primary"
                  >
                    <LogIn className="w-4 h-4" />
                    {authBusy ? 'Signing In...' : 'Continue with Google Account'}
                  </button>

                  <div className="text-xs text-slate-500 flex items-center justify-between pt-1">
                    <span>Protected via Shop RBAC &amp; Audit Trail</span>
                    <span className="font-mono text-slate-400">Admin / Cashier</span>
                  </div>
                </div>

                <div className="border-t border-slate-200 pt-4 text-xs text-slate-600">
                  <span className="font-semibold text-slate-800">New business? </span>
                  <button
                    type="button"
                    onClick={() => goToScreen('register')}
                    className="text-[#1E3A8A] font-semibold hover:underline"
                  >
                    Register a new shop
                  </button>{' '}
                  to configure your GST &amp; billing profile first.
                </div>
              </div>
            )}
          </div>
        </div>
      </main>
    </div>
  );
};
