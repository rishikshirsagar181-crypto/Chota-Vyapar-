import React, { useMemo, useState } from 'react';
import {
  LayoutDashboard,
  ReceiptText,
  Package,
  Users,
  Boxes,
  BookOpen,
  FileSpreadsheet,
  Settings,
  PanelLeftClose,
  PanelLeftOpen,
  Menu,
  X,
  Plus,
  Shield,
  History,
  DatabaseBackup,
  Clock,
  LogOut,
  AlertCircle,
  MoreHorizontal,
  Building2,
} from 'lucide-react';
import { AuthProvider, useAuth } from './context/AuthContext';
import { ERPProvider, useERP } from './context/ERPContext';
import { Invoice, InvoiceType, NavTab } from './types/erp';
import { ErrorBoundary } from './components/ErrorBoundary';
import { AuthPortal } from './components/AuthPortal';
import { DashboardView } from './components/DashboardView';
import { BillingView } from './components/BillingView';
import { ItemsMasterView } from './components/ItemsMasterView';
import { PartiesMasterView } from './components/PartiesMasterView';
import { InventoryView } from './components/InventoryView';
import { KhataView } from './components/KhataView';
import { GSTReportsView } from './components/GSTReportsView';
import { StaffRBACView } from './components/StaffRBACView';
import { AuditLogsView } from './components/AuditLogsView';
import { BackupsView } from './components/BackupsView';
import { SettingsView } from './components/SettingsView';
import { InvoicePrintModal } from './components/InvoicePrintModal';
import { PWAInstallButton } from './components/PWAInstallButton';
import { OfflineIndicator } from './components/OfflineIndicator';

interface NavItem {
  id: NavTab;
  label: string;
  shortLabel?: string;
  icon: React.ComponentType<{ className?: string }>;
  group: 'operations' | 'control';
  adminOnly?: boolean;
}

const NAV_ITEMS: NavItem[] = [
  { id: 'dashboard', label: 'Dashboard', shortLabel: 'Home', icon: LayoutDashboard, group: 'operations' },
  { id: 'billing', label: 'GST Billing', shortLabel: 'Billing', icon: ReceiptText, group: 'operations' },
  { id: 'items', label: 'Item Master', shortLabel: 'Items', icon: Package, group: 'operations' },
  { id: 'parties', label: 'Party Master', shortLabel: 'Parties', icon: Users, group: 'operations' },
  { id: 'inventory', label: 'Inventory', shortLabel: 'Stock', icon: Boxes, group: 'operations' },
  { id: 'khata', label: 'Khata Ledger', shortLabel: 'Khata', icon: BookOpen, group: 'operations' },
  { id: 'gst_reports', label: 'GST Reports', shortLabel: 'GSTR', icon: FileSpreadsheet, group: 'control', adminOnly: true },
  { id: 'staff_rbac', label: 'Staff & RBAC', icon: Shield, group: 'control', adminOnly: true },
  { id: 'audit_logs', label: 'Audit Logs', icon: History, group: 'control', adminOnly: true },
  { id: 'backups', label: 'Cloud Backups', icon: DatabaseBackup, group: 'control', adminOnly: true },
  { id: 'settings', label: 'Settings', icon: Settings, group: 'control', adminOnly: true },
];

function formatCountdown(totalSec: number): string {
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

const WorkspaceShell: React.FC = () => {
  const {
    member,
    isAdmin,
    activeShopId,
    userShops,
    switchShop,
    secondsRemaining,
    extendSession,
    logout,
  } = useAuth();
  const { state, loadingShop, stockAlerts } = useERP();

  const [activeTab, setActiveTab] = useState<NavTab>('dashboard');
  const [sidebarCollapsed, setSidebarCollapsed] = useState<boolean>(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState<boolean>(false);

  const [billingInitType, setBillingInitType] = useState<InvoiceType>('SALE');
  const [addItemSignal, setAddItemSignal] = useState<number>(0);
  const [selectedKhataPartyId, setSelectedKhataPartyId] = useState<string | undefined>(
    undefined
  );
  const [editingInvoice, setEditingInvoice] = useState<Invoice | null>(null);
  const [printInvoice, setPrintInvoice] = useState<Invoice | null>(null);

  const visibleNavItems = useMemo(
    () => NAV_ITEMS.filter((item) => !item.adminOnly || isAdmin),
    [isAdmin]
  );

  const operationItems = useMemo(
    () => visibleNavItems.filter((i) => i.group === 'operations'),
    [visibleNavItems]
  );
  const controlItems = useMemo(
    () => visibleNavItems.filter((i) => i.group === 'control'),
    [visibleNavItems]
  );

  const resolvedTab: NavTab = useMemo(() => {
    const matched = visibleNavItems.find((i) => i.id === activeTab);
    return matched ? matched.id : 'dashboard';
  }, [visibleNavItems, activeTab]);

  const navigateTo = (tab: NavTab) => {
    const target = visibleNavItems.find((i) => i.id === tab);
    setActiveTab(target ? target.id : 'dashboard');
    setMobileMenuOpen(false);
  };

  const handleQuickNewBill = (type: InvoiceType) => {
    setEditingInvoice(null);
    setBillingInitType(type !== 'SALE' && !isAdmin ? 'SALE' : type);
    setActiveTab('billing');
    setMobileMenuOpen(false);
  };

  const handleEditInvoice = (inv: Invoice) => {
    if (!isAdmin) return;
    setEditingInvoice(inv);
    setBillingInitType(inv.type);
    setActiveTab('billing');
    setMobileMenuOpen(false);
  };

  const handleQuickAddItem = () => {
    if (!isAdmin) return;
    setActiveTab('items');
    setAddItemSignal((s) => s + 1);
    setMobileMenuOpen(false);
  };

  const handleViewKhata = (partyId: string) => {
    setSelectedKhataPartyId(partyId);
    setActiveTab('khata');
  };

  const activeNavLabel =
    visibleNavItems.find((n) => n.id === resolvedTab)?.label || 'Dashboard';

  const isExpiringSoon = secondsRemaining <= 60;
  const shopLogo = state.business.logoUrl || '/icon.svg';

  const mobileBottomItems: NavItem[] = [
    NAV_ITEMS[0], // dashboard
    NAV_ITEMS[1], // billing
    NAV_ITEMS[2], // items
    NAV_ITEMS[5], // khata
  ];

  const renderNavButton = (item: NavItem, collapsed: boolean, onClickOverride?: () => void) => {
    const Icon = item.icon;
    const isActive = resolvedTab === item.id;
    return (
      <button
        key={item.id}
        type="button"
        onClick={onClickOverride || (() => navigateTo(item.id))}
        title={collapsed ? item.label : undefined}
        className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-[13px] transition-all duration-150 whitespace-nowrap ${
          isActive
            ? 'bg-[#1E3A8A] text-white font-semibold shadow-[0_2px_8px_-2px_rgba(30,58,138,0.4)]'
            : 'text-slate-600 font-medium hover:text-slate-900 hover:bg-slate-100/80'
        } ${collapsed ? 'justify-center px-2' : ''}`}
      >
        <Icon className={`w-4 h-4 shrink-0 ${isActive ? 'text-white' : 'text-slate-500'}`} />
        {!collapsed && <span className="truncate">{item.label}</span>}
        {!collapsed && item.id === 'inventory' && stockAlerts.length > 0 && (
          <span
            className={`ml-auto text-[11px] font-mono tabular-nums ${
              isActive ? 'text-blue-100' : 'text-red-600 font-semibold'
            }`}
          >
            {stockAlerts.length}
          </span>
        )}
      </button>
    );
  };

  return (
    <div className="min-h-screen bg-[#F4F6F9] text-slate-900 flex">
      {/* Desktop Collapsible Sidebar */}
      <aside
        className={`hidden md:flex flex-col bg-white border-r border-slate-200/85 transition-all duration-150 shrink-0 sticky top-0 h-screen no-print ${
          sidebarCollapsed ? 'w-[72px]' : 'w-[252px]'
        }`}
      >
        {/* Brand Header */}
        <div className="h-14 px-3.5 border-b border-slate-200/80 flex items-center justify-between gap-2">
          {!sidebarCollapsed && (
            <button
              type="button"
              onClick={() => navigateTo('dashboard')}
              className="flex items-center gap-2.5 min-w-0 group"
            >
              <img
                src={shopLogo}
                alt={state.business.companyName || 'Chota Vyapar'}
                className="w-8 h-8 rounded-xl object-cover border border-slate-200 shadow-2xs shrink-0"
              />
              <div className="text-left min-w-0">
                <div className="font-display font-bold text-[15px] tracking-tight text-slate-900 whitespace-nowrap truncate leading-none">
                  Chota Vyapar
                </div>
                <div className="text-[10px] font-medium text-slate-400 tracking-wide uppercase mt-0.5">
                  GST Ledger ERP
                </div>
              </div>
            </button>
          )}
          <button
            type="button"
            onClick={() => setSidebarCollapsed((c) => !c)}
            className="p-2 text-slate-400 hover:text-slate-900 hover:bg-slate-100 rounded-xl transition-colors mx-auto md:mx-0"
            title={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            aria-label={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          >
            {sidebarCollapsed ? (
              <PanelLeftOpen className="w-4 h-4" />
            ) : (
              <PanelLeftClose className="w-4 h-4" />
            )}
          </button>
        </div>

        {/* Grouped Navigation Links */}
        <nav className="flex-1 py-4 px-3 space-y-5 overflow-y-auto">
          <div>
            {!sidebarCollapsed && (
              <div className="px-3 mb-1.5 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                Operations
              </div>
            )}
            <div className="space-y-1">
              {operationItems.map((item) => renderNavButton(item, sidebarCollapsed))}
            </div>
          </div>

          {controlItems.length > 0 && (
            <div className={sidebarCollapsed ? 'pt-3 border-t border-slate-100' : ''}>
              {!sidebarCollapsed && (
                <div className="px-3 mb-1.5 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                  Compliance &amp; Admin
                </div>
              )}
              <div className="space-y-1">
                {controlItems.map((item) => renderNavButton(item, sidebarCollapsed))}
              </div>
            </div>
          )}
        </nav>

        {/* Bottom Shop Identity Card + Switcher */}
        {!sidebarCollapsed && (
          <div className="p-3 border-t border-slate-200/80 space-y-2.5">
            {userShops.length > 1 && (
              <div>
                <label className="block text-[10px] font-semibold uppercase tracking-wider text-slate-400 mb-1 px-0.5">
                  Active Branch
                </label>
                <div className="relative">
                  <Building2 className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <select
                    value={activeShopId || ''}
                    onChange={(e) => void switchShop(e.target.value)}
                    className="w-full pl-8 pr-2.5 py-2 text-xs erp-input font-medium"
                  >
                    {userShops.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.companyName}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            )}

            <div className="rounded-xl bg-slate-50/90 border border-slate-200/75 p-3 text-xs space-y-1">
              <div className="font-semibold text-slate-900 truncate">
                {state.business.companyName || 'Loading shop...'}
              </div>
              <div className="text-[11px] text-slate-500 truncate">
                {state.business.shopCategory || 'General'}
                {state.business.gstin ? ` · ${state.business.gstin}` : ' · Unregistered'}
              </div>
              <div className="pt-1.5 mt-1.5 border-t border-slate-200/70 flex items-center justify-between text-[11px] text-slate-600">
                <span className="truncate">{member?.displayName}</span>
                <span className={`font-semibold ${isAdmin ? 'text-[#1E3A8A]' : 'text-slate-700'}`}>
                  {isAdmin ? 'Admin' : 'Cashier'}
                </span>
              </div>
            </div>

            <PWAInstallButton />
          </div>
        )}
      </aside>

      {/* Mobile Drawer Sidebar */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 md:hidden flex no-print">
          <div
            className="fixed inset-0 bg-slate-900/50 backdrop-blur-xs"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside className="relative w-76 max-w-[85vw] bg-white h-full border-r border-slate-200 flex flex-col z-10 shadow-2xl">
            <div className="h-14 px-4 border-b border-slate-200/80 flex items-center justify-between">
              <div className="flex items-center gap-2.5 min-w-0">
                <img
                  src={shopLogo}
                  alt={state.business.companyName || 'Chota Vyapar'}
                  className="w-8 h-8 rounded-xl object-cover border border-slate-200 shrink-0"
                />
                <span className="font-display font-bold text-base text-slate-900 truncate">
                  Chota Vyapar
                </span>
              </div>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                className="min-h-[44px] min-w-[44px] flex items-center justify-center text-slate-500 hover:text-slate-900 rounded-xl"
                aria-label="Close menu"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <nav className="flex-1 py-4 px-3 space-y-5 overflow-y-auto">
              <div>
                <div className="px-3 mb-1.5 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                  Operations
                </div>
                <div className="space-y-1">
                  {operationItems.map((item) => renderNavButton(item, false))}
                </div>
              </div>
              {controlItems.length > 0 && (
                <div>
                  <div className="px-3 mb-1.5 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                    Compliance &amp; Admin
                  </div>
                  <div className="space-y-1">
                    {controlItems.map((item) => renderNavButton(item, false))}
                  </div>
                </div>
              )}
            </nav>
            <div className="p-3.5 border-t border-slate-200 text-xs space-y-2.5 bg-slate-50/70">
              {userShops.length > 1 && (
                <select
                  value={activeShopId || ''}
                  onChange={(e) => {
                    void switchShop(e.target.value);
                    setMobileMenuOpen(false);
                  }}
                  className="w-full px-3 py-2 text-xs erp-input font-medium"
                >
                  {userShops.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.companyName}
                    </option>
                  ))}
                </select>
              )}
              <div>
                <div className="font-semibold text-slate-900 truncate">
                  {state.business.companyName}
                </div>
                <div className="text-slate-500 truncate">
                  {member?.displayName} · {isAdmin ? 'Admin' : 'Cashier'}
                </div>
              </div>
              <PWAInstallButton />
              <button
                type="button"
                onClick={() => logout(false)}
                className="w-full flex items-center justify-center gap-1.5 px-3 py-2.5 text-xs font-semibold text-red-700 bg-red-50 hover:bg-red-100 rounded-xl transition-colors"
              >
                <LogOut className="w-3.5 h-3.5" />
                Sign Out
              </button>
            </div>
          </aside>
        </div>
      )}

      {/* Main Content Viewport */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Top Bar */}
        <header className="h-14 bg-white/90 backdrop-blur-md border-b border-slate-200/80 px-3 sm:px-6 flex items-center justify-between gap-2 sm:gap-4 sticky top-0 z-20 no-print">
          <div className="flex items-center gap-2 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="md:hidden min-h-[44px] min-w-[44px] -ml-1.5 flex items-center justify-center text-slate-600 hover:text-slate-900 rounded-xl"
              aria-label="Open menu"
            >
              <Menu className="w-5 h-5" />
            </button>
            <img
              src={shopLogo}
              alt={state.business.companyName || 'Shop'}
              className="w-7 h-7 rounded-lg object-cover border border-slate-200 md:hidden shrink-0"
            />
            <div className="flex items-center gap-2 text-sm truncate">
              <span className="text-slate-400 hidden sm:inline truncate max-w-[200px]">
                {state.business.companyName || 'Chota Vyapar'}
              </span>
              <span className="text-slate-300 hidden sm:inline">/</span>
              <span className="font-display font-semibold text-slate-900 truncate">
                {activeNavLabel}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2.5 shrink-0">
            <div className="hidden lg:block">
              <PWAInstallButton compact />
            </div>

            <button
              type="button"
              onClick={extendSession}
              title="Auto-logout after 5 minutes of inactivity. Click to reset timer."
              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-[11px] sm:text-xs font-mono tabular-nums rounded-xl border transition-colors whitespace-nowrap shrink-0 ${
                isExpiringSoon
                  ? 'border-amber-300 bg-amber-50 text-amber-800 font-semibold'
                  : 'border-slate-200 bg-slate-50/80 text-slate-600 hover:text-slate-900 hover:bg-slate-100'
              }`}
            >
              <Clock className="w-3.5 h-3.5" />
              {formatCountdown(secondsRemaining)}
            </button>

            {resolvedTab !== 'billing' && (
              <button
                type="button"
                onClick={() => handleQuickNewBill('SALE')}
                className="flex items-center gap-1.5 px-3 sm:px-3.5 py-1.5 text-xs erp-btn-primary whitespace-nowrap shrink-0"
              >
                <Plus className="w-3.5 h-3.5" />
                <span className="hidden xs:inline">New Bill</span>
                <span className="xs:hidden">Bill</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => logout(false)}
              title="Sign Out"
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs erp-btn-secondary hover:text-red-700 hover:border-red-200 hover:bg-red-50/60 whitespace-nowrap shrink-0"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Logout</span>
            </button>
          </div>
        </header>

        {/* 5-Minute Session Inactivity Warning Banner */}
        {isExpiringSoon && (
          <div className="bg-amber-50 border-b border-amber-200 px-4 sm:px-6 py-2 flex flex-wrap items-center justify-between gap-2 text-xs text-amber-950 no-print">
            <div className="flex items-center gap-2">
              <AlertCircle className="w-4 h-4 text-amber-700 shrink-0" />
              <span>
                Session expires in{' '}
                <strong className="font-mono tabular-nums">{secondsRemaining}s</strong> due to
                inactivity (5-minute security policy).
              </span>
            </div>
            <button
              type="button"
              onClick={extendSession}
              className="px-3 py-1 text-xs erp-btn-primary whitespace-nowrap"
            >
              Stay Signed In
            </button>
          </div>
        )}

        {/* Active Module Content */}
        <main className="flex-1 p-3.5 sm:p-6 lg:p-7 pb-22 md:pb-8 max-w-[1440px] w-full mx-auto">
          {loadingShop && !state.business.id ? (
            <div className="space-y-5 animate-pulse">
              <div className="h-8 w-56 bg-slate-200/80 rounded-xl" />
              <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
                {[1, 2, 3, 4].map((n) => (
                  <div key={n} className="h-28 erp-card bg-white/80" />
                ))}
              </div>
              <div className="h-72 erp-card bg-white/80" />
            </div>
          ) : (
            <>
              {resolvedTab === 'dashboard' && (
                <DashboardView
                  onNavigate={navigateTo}
                  onQuickNewBill={handleQuickNewBill}
                  onQuickAddItem={handleQuickAddItem}
                  onEditInvoice={handleEditInvoice}
                  onPrintInvoice={setPrintInvoice}
                />
              )}
              {resolvedTab === 'billing' && (
                <BillingView
                  initialType={billingInitType}
                  editingInvoice={editingInvoice}
                  onClearEditingInvoice={() => setEditingInvoice(null)}
                  onPrintInvoice={setPrintInvoice}
                />
              )}
              {resolvedTab === 'items' && <ItemsMasterView openAddSignal={addItemSignal} />}
              {resolvedTab === 'parties' && <PartiesMasterView onViewKhata={handleViewKhata} />}
              {resolvedTab === 'inventory' && <InventoryView />}
              {resolvedTab === 'khata' && <KhataView initialPartyId={selectedKhataPartyId} />}
              {resolvedTab === 'gst_reports' && isAdmin && (
                <GSTReportsView
                  onEditInvoice={handleEditInvoice}
                  onPrintInvoice={setPrintInvoice}
                />
              )}
              {resolvedTab === 'staff_rbac' && isAdmin && <StaffRBACView />}
              {resolvedTab === 'audit_logs' && isAdmin && <AuditLogsView />}
              {resolvedTab === 'backups' && isAdmin && <BackupsView />}
              {resolvedTab === 'settings' && isAdmin && <SettingsView />}
            </>
          )}
        </main>
      </div>

      {/* Mobile Bottom Navigation Bar */}
      <nav
        aria-label="Mobile quick navigation"
        className="md:hidden fixed bottom-0 left-0 right-0 z-30 h-16 bg-white/95 backdrop-blur-md border-t border-slate-200/90 grid grid-cols-5 no-print"
      >
        {mobileBottomItems.map((item) => {
          const Icon = item.icon;
          const isActive = resolvedTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => navigateTo(item.id)}
              className={`relative flex flex-col items-center justify-center gap-0.5 min-h-[44px] text-[10px] font-semibold transition-colors ${
                isActive ? 'text-[#1E3A8A]' : 'text-slate-500 hover:text-slate-900'
              }`}
            >
              {isActive && (
                <span className="absolute top-0 left-1/2 -translate-x-1/2 w-6 h-0.5 rounded-full bg-[#1E3A8A]" />
              )}
              <Icon className={`w-5 h-5 ${isActive ? 'stroke-[2.25]' : ''}`} />
              <span>{item.shortLabel || item.label}</span>
            </button>
          );
        })}
        <button
          type="button"
          onClick={() => setMobileMenuOpen(true)}
          className={`flex flex-col items-center justify-center gap-0.5 min-h-[44px] text-[10px] font-semibold relative transition-colors ${
            mobileMenuOpen ? 'text-[#1E3A8A]' : 'text-slate-500 hover:text-slate-900'
          }`}
        >
          <MoreHorizontal className="w-5 h-5" />
          <span>More</span>
          {stockAlerts.length > 0 && (
            <span className="absolute top-2.5 right-4 w-2 h-2 rounded-full bg-red-600" />
          )}
        </button>
      </nav>

      {/* Offline Status Banner */}
      <OfflineIndicator />

      {/* Print Preview Modal */}
      {printInvoice && (
        <InvoicePrintModal
          invoice={printInvoice}
          business={state.business}
          onClose={() => setPrintInvoice(null)}
        />
      )}
    </div>
  );
};

const RootRouter: React.FC = () => {
  const { user, authReady, activeShopId, member, needsRegistration } = useAuth();

  if (!authReady) {
    return (
      <div className="min-h-screen bg-[#F4F6F9] flex items-center justify-center p-6">
        <div className="erp-card px-6 py-5 flex items-center gap-3 text-sm text-slate-600">
          <div className="w-4 h-4 rounded-full border-2 border-[#1E3A8A] border-t-transparent animate-spin" />
          <span>Initializing secure shop session...</span>
        </div>
      </div>
    );
  }

  if (!user || !activeShopId || !member || needsRegistration) {
    return <AuthPortal />;
  }

  return (
    <ERPProvider>
      <WorkspaceShell />
    </ERPProvider>
  );
};

export default function App() {
  return (
    <ErrorBoundary>
      <AuthProvider>
        <RootRouter />
      </AuthProvider>
    </ErrorBoundary>
  );
}
