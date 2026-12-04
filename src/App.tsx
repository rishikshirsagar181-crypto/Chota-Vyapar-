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

interface NavItem {
  id: NavTab;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  adminOnly?: boolean;
}

const NAV_ITEMS: NavItem[] = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'billing', label: 'GST Billing', icon: ReceiptText },
  { id: 'items', label: 'Item Master', icon: Package },
  { id: 'parties', label: 'Party Master', icon: Users },
  { id: 'inventory', label: 'Inventory', icon: Boxes },
  { id: 'khata', label: 'Khata Ledger', icon: BookOpen },
  { id: 'gst_reports', label: 'GST Reports', icon: FileSpreadsheet, adminOnly: true },
  { id: 'staff_rbac', label: 'Staff & RBAC', icon: Shield, adminOnly: true },
  { id: 'audit_logs', label: 'Audit Logs', icon: History, adminOnly: true },
  { id: 'backups', label: 'Cloud Backups', icon: DatabaseBackup, adminOnly: true },
  { id: 'settings', label: 'Settings', icon: Settings, adminOnly: true },
];

function formatCountdown(totalSec: number): string {
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

const WorkspaceShell: React.FC = () => {
  const { member, isAdmin, secondsRemaining, extendSession, logout } = useAuth();
  const { state, loadingShop, stockAlerts } = useERP();

  const [activeTab, setActiveTab] = useState<NavTab>('dashboard');
  const [sidebarCollapsed, setSidebarCollapsed] = useState<boolean>(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState<boolean>(false);

  const [billingInitType, setBillingInitType] = useState<InvoiceType>('SALE');
  const [addItemSignal, setAddItemSignal] = useState<number>(0);
  const [selectedKhataPartyId, setSelectedKhataPartyId] = useState<string | undefined>(
    undefined
  );
  const [printInvoice, setPrintInvoice] = useState<Invoice | null>(null);

  const visibleNavItems = useMemo(
    () => NAV_ITEMS.filter((item) => !item.adminOnly || isAdmin),
    [isAdmin]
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
    setBillingInitType(type === 'PURCHASE' && !isAdmin ? 'SALE' : type);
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

  return (
    <div className="min-h-screen bg-[#F8FAFC] text-slate-900 flex">
      {/* Desktop Collapsible Sidebar */}
      <aside
        className={`hidden md:flex flex-col bg-white border-r border-slate-200 transition-all duration-150 shrink-0 sticky top-0 h-screen ${
          sidebarCollapsed ? 'w-[68px]' : 'w-[240px]'
        }`}
      >
        {/* Brand Header */}
        <div className="h-14 px-4 border-b border-slate-200 flex items-center justify-between gap-2">
          {!sidebarCollapsed && (
            <button
              type="button"
              onClick={() => navigateTo('dashboard')}
              className="font-display font-bold text-lg tracking-tight text-[#1E3A8A] whitespace-nowrap truncate"
            >
              VyaparMarg
            </button>
          )}
          <button
            type="button"
            onClick={() => setSidebarCollapsed((c) => !c)}
            className="p-1.5 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-lg transition-colors mx-auto md:mx-0"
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

        {/* Navigation Links */}
        <nav className="flex-1 py-3 px-2.5 space-y-1 overflow-y-auto">
          {visibleNavItems.map((item) => {
            const Icon = item.icon;
            const isActive = resolvedTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => navigateTo(item.id)}
                title={sidebarCollapsed ? item.label : undefined}
                className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors whitespace-nowrap ${
                  isActive
                    ? 'bg-[#1E3A8A] text-white'
                    : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
                } ${sidebarCollapsed ? 'justify-center px-2' : ''}`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                {!sidebarCollapsed && <span className="truncate">{item.label}</span>}
                {!sidebarCollapsed && item.id === 'inventory' && stockAlerts.length > 0 && (
                  <span
                    className={`ml-auto text-[11px] font-mono tabular-nums ${
                      isActive ? 'text-white/80' : 'text-red-600 font-semibold'
                    }`}
                  >
                    {stockAlerts.length}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        {/* Bottom Firm & Staff Summary */}
        {!sidebarCollapsed && (
          <div className="p-3.5 border-t border-slate-200 text-xs space-y-1.5">
            <div>
              <div className="font-semibold text-slate-800 truncate">
                {state.business.companyName || 'Loading shop...'}
              </div>
              <div className="text-[11px] text-slate-500 truncate">
                {state.business.shopCategory || 'General'}
                {state.business.gstin ? ` · ${state.business.gstin}` : ' · Unregistered'}
              </div>
            </div>
            <div className="pt-1.5 border-t border-slate-100 flex items-center justify-between text-[11px] text-slate-600">
              <span className="truncate">
                {member?.displayName} ·{' '}
                <strong className={isAdmin ? 'text-[#1E3A8A]' : 'text-slate-700'}>
                  {isAdmin ? 'Admin' : 'Cashier'}
                </strong>
              </span>
            </div>
          </div>
        )}
      </aside>

      {/* Mobile Drawer Sidebar */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 md:hidden flex">
          <div
            className="fixed inset-0 bg-slate-900/50"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside className="relative w-64 max-w-[80vw] bg-white h-full border-r border-slate-200 flex flex-col z-10">
            <div className="h-14 px-4 border-b border-slate-200 flex items-center justify-between">
              <span className="font-display font-bold text-lg text-[#1E3A8A]">
                VyaparMarg
              </span>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                className="p-1.5 text-slate-500 hover:text-slate-900 rounded-lg"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <nav className="flex-1 py-3 px-3 space-y-1 overflow-y-auto">
              {visibleNavItems.map((item) => {
                const Icon = item.icon;
                const isActive = resolvedTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => navigateTo(item.id)}
                    className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors ${
                      isActive
                        ? 'bg-[#1E3A8A] text-white'
                        : 'text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    <Icon className="w-4 h-4 shrink-0" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </nav>
            <div className="p-3.5 border-t border-slate-200 text-xs space-y-2">
              <div className="font-semibold text-slate-800 truncate">
                {state.business.companyName}
              </div>
              <div className="text-slate-500 truncate">
                {member?.displayName} · {isAdmin ? 'Admin' : 'Cashier'}
              </div>
              <button
                type="button"
                onClick={() => logout(false)}
                className="w-full flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-medium text-red-700 bg-red-50 rounded-lg"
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
        <header className="h-14 bg-white border-b border-slate-200 px-4 sm:px-6 flex items-center justify-between gap-4 sticky top-0 z-20">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="md:hidden p-2 -ml-2 text-slate-600 hover:text-slate-900 rounded-lg"
              aria-label="Open menu"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2 text-sm truncate">
              <span className="text-slate-400 hidden sm:inline">VyaparMarg</span>
              <span className="text-slate-300 hidden sm:inline">/</span>
              <span className="font-semibold text-slate-800 truncate">{activeNavLabel}</span>
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={extendSession}
              title="Auto-logout after 5 minutes of inactivity. Click to reset timer."
              className={`hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-mono tabular-nums rounded-lg border transition-colors whitespace-nowrap shrink-0 ${
                isExpiringSoon
                  ? 'border-amber-300 bg-amber-50 text-amber-800 font-semibold'
                  : 'border-slate-200 bg-slate-50 text-slate-600 hover:text-slate-900'
              }`}
            >
              <Clock className="w-3.5 h-3.5" />
              {formatCountdown(secondsRemaining)}
            </button>

            {resolvedTab !== 'billing' && (
              <button
                type="button"
                onClick={() => handleQuickNewBill('SALE')}
                className="flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-[#1E3A8A] hover:bg-[#172554] rounded-lg transition-colors whitespace-nowrap shrink-0"
              >
                <Plus className="w-3.5 h-3.5" />
                New Bill
              </button>
            )}

            <button
              type="button"
              onClick={() => logout(false)}
              title="Sign Out"
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:text-red-700 hover:bg-red-50 border border-slate-200 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Logout</span>
            </button>
          </div>
        </header>

        {/* 5-Minute Session Inactivity Warning Banner */}
        {isExpiringSoon && (
          <div className="bg-amber-50 border-b border-amber-200 px-4 sm:px-6 py-2 flex flex-wrap items-center justify-between gap-2 text-xs text-amber-900">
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
              className="px-3 py-1 font-semibold text-white bg-[#1E3A8A] hover:bg-[#172554] rounded-md whitespace-nowrap"
            >
              Stay Signed In
            </button>
          </div>
        )}

        {/* Active Module Content */}
        <main className="flex-1 p-4 sm:p-6 max-w-[1440px] w-full mx-auto">
          {loadingShop && !state.business.id ? (
            <div className="bg-white border border-slate-200 rounded-xl p-12 text-center text-sm text-slate-500">
              Loading shop workspace...
            </div>
          ) : (
            <>
              {resolvedTab === 'dashboard' && (
                <DashboardView
                  onNavigate={navigateTo}
                  onQuickNewBill={handleQuickNewBill}
                  onQuickAddItem={handleQuickAddItem}
                  onPrintInvoice={setPrintInvoice}
                />
              )}
              {resolvedTab === 'billing' && (
                <BillingView
                  initialType={billingInitType}
                  onPrintInvoice={setPrintInvoice}
                />
              )}
              {resolvedTab === 'items' && <ItemsMasterView openAddSignal={addItemSignal} />}
              {resolvedTab === 'parties' && <PartiesMasterView onViewKhata={handleViewKhata} />}
              {resolvedTab === 'inventory' && <InventoryView />}
              {resolvedTab === 'khata' && <KhataView initialPartyId={selectedKhataPartyId} />}
              {resolvedTab === 'gst_reports' && isAdmin && (
                <GSTReportsView onPrintInvoice={setPrintInvoice} />
              )}
              {resolvedTab === 'staff_rbac' && isAdmin && <StaffRBACView />}
              {resolvedTab === 'audit_logs' && isAdmin && <AuditLogsView />}
              {resolvedTab === 'backups' && isAdmin && <BackupsView />}
              {resolvedTab === 'settings' && isAdmin && <SettingsView />}
            </>
          )}
        </main>
      </div>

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
      <div className="min-h-screen bg-[#F8FAFC] flex items-center justify-center p-6">
        <div className="bg-white border border-slate-200 rounded-xl px-6 py-5 text-sm text-slate-600">
          Initializing secure shop session...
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
