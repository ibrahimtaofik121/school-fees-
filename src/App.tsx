import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  BarChart3,
  Bell,
  BookOpen,
  Building2,
  CalendarDays,
  ClipboardList,
  CreditCard,
  FileSpreadsheet,
  LayoutDashboard,
  LogOut,
  Menu,
  PieChart,
  Receipt,
  Settings,
  ShieldCheck,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import { FinanceProvider, useFinance } from '@/src/context/FinanceContext';
import { AppLanguage, t, TranslationKey } from '@/src/lib/i18n';
import { ErrorBoundary } from '@/src/components/ErrorBoundary';
import { AuthGate } from '@/src/components/AuthGate';
import { SchoolCrest } from '@/src/components/SchoolCrest';
import { DashboardView } from '@/src/components/DashboardView';
import { FinancialOverviewView } from '@/src/components/FinancialOverviewView';
import { StudentsView } from '@/src/components/StudentsView';
import { FeeStructuresView } from '@/src/components/FeeStructuresView';
import { StudentPaymentTrackingView } from '@/src/components/StudentPaymentTrackingView';
import { HostelFeesView } from '@/src/components/HostelFeesView';
import { PaymentsAndReceiptsView } from '@/src/components/PaymentsAndReceiptsView';
import { MonthlyPaymentRegisterView } from '@/src/components/MonthlyPaymentRegisterView';
import { ExpensesView } from '@/src/components/ExpensesView';
import { WeeklyExpenseRegisterView } from '@/src/components/WeeklyExpenseRegisterView';
import { MonthlyExpenseRegisterView } from '@/src/components/MonthlyExpenseRegisterView';
import { ReportsView } from '@/src/components/ReportsView';
import { NotificationsView } from '@/src/components/NotificationsView';
import { AuditLogView } from '@/src/components/AuditLogView';
import { SettingsAndAccessView } from '@/src/components/SettingsAndAccessView';
import { RecordPaymentModal } from '@/src/components/RecordPaymentModal';
import { ReceiptModal } from '@/src/components/ReceiptModal';
import { StudentHistoryModal } from '@/src/components/StudentHistoryModal';
import { AppSection, PaymentRecord, Student, TermName } from '@/src/types/finance';

interface NavItem {
  id: AppSection;
  labelKey: TranslationKey;
  group: string;
  icon: React.ComponentType<{ className?: string }>;
}

const NAV_ITEMS: NavItem[] = [
  { id: 'dashboard', labelKey: 'navDashboard', group: 'Overview', icon: LayoutDashboard },
  { id: 'overview', labelKey: 'navOverview', group: 'Overview', icon: PieChart },
  { id: 'students', labelKey: 'navStudents', group: 'Students & Fees', icon: Users },
  { id: 'fee-structures', labelKey: 'navFeeStructures', group: 'Students & Fees', icon: BookOpen },
  { id: 'tracking', labelKey: 'navTracking', group: 'Students & Fees', icon: ClipboardList },
  { id: 'hostel-fees', labelKey: 'navHostelFees', group: 'Students & Fees', icon: Building2 },
  { id: 'payments', labelKey: 'navPayments', group: 'Transactions', icon: Receipt },
  {
    id: 'monthly-payment-register',
    labelKey: 'navMonthlyPaymentReg',
    group: 'Transactions',
    icon: CalendarDays,
  },
  { id: 'expenses', labelKey: 'navExpenses', group: 'Expenditure', icon: Wallet },
  {
    id: 'weekly-expense-register',
    labelKey: 'navWeeklyExpenseReg',
    group: 'Expenditure',
    icon: CalendarDays,
  },
  {
    id: 'monthly-expense-register',
    labelKey: 'navMonthlyExpenseReg',
    group: 'Expenditure',
    icon: FileSpreadsheet,
  },
  { id: 'reports', labelKey: 'navReports', group: 'Governance', icon: BarChart3 },
  { id: 'notifications', labelKey: 'navNotifications', group: 'Governance', icon: Bell },
  { id: 'audit-log', labelKey: 'navAuditLog', group: 'Governance', icon: ShieldCheck },
  { id: 'settings', labelKey: 'navSettings', group: 'Governance', icon: Settings },
];

const NAV_GROUPS = ['Overview', 'Students & Fees', 'Transactions', 'Expenditure', 'Governance'];

const LANGUAGE_OPTIONS: { value: AppLanguage; label: string }[] = [
  { value: 'en', label: 'EN' },
  { value: 'ar', label: 'العربية' },
  { value: 'both', label: 'EN+AR' },
];

function WorkspaceShell() {
  const {
    userProfile,
    settings,
    sessions,
    notifications,
    language,
    setLanguage,
    setActiveTerm,
    canRecordPayments,
    logout,
  } = useFinance();

  const [section, setSection] = useState<AppSection>('dashboard');
  const [sectionHistory, setSectionHistory] = useState<AppSection[]>([]);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [paymentModalStudentId, setPaymentModalStudentId] = useState<string | null>(null);
  const [activeReceipt, setActiveReceipt] = useState<PaymentRecord | null>(null);
  const [historyStudent, setHistoryStudent] = useState<Student | null>(null);

  const activeSession =
    sessions.find((s) => s.id === settings.activeSessionId) ||
    sessions.find((s) => s.isActive) ||
    sessions[0];

  const unreadCount = useMemo(
    () => notifications.filter((n) => !n.isRead).length,
    [notifications]
  );

  const currentNav = NAV_ITEMS.find((n) => n.id === section) || NAV_ITEMS[0];

  function selectSection(next: AppSection) {
    if (next !== section) {
      setSectionHistory((prev) => [...prev.slice(-19), section]);
      setSection(next);
    }
    setMobileMenuOpen(false);
  }

  function goBackSection() {
    setSectionHistory((prev) => {
      if (prev.length === 0) return prev;
      const previous = prev[prev.length - 1];
      setSection(previous);
      return prev.slice(0, -1);
    });
  }

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (e.key !== 'Escape') return;
      if (activeReceipt) {
        setActiveReceipt(null);
      } else if (historyStudent) {
        setHistoryStudent(null);
      } else if (paymentModalStudentId !== null) {
        setPaymentModalStudentId(null);
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeReceipt, historyStudent, paymentModalStudentId]);

  const sidebarContent = (
    <div className="flex flex-col h-full bg-white border-r border-slate-200">
      <div className="px-5 py-5 border-b border-slate-200 flex items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <SchoolCrest size={38} schoolName={settings.schoolName} />
          <div className="min-w-0">
            <p className="text-sm font-bold text-slate-900 truncate">{settings.schoolName}</p>
            {settings.schoolNameArabic && (
              <p
                dir="rtl"
                className="font-arabic text-xs font-semibold text-[#0F294A] truncate text-left"
              >
                {settings.schoolNameArabic}
              </p>
            )}
            <p className="text-[11px] text-slate-500 truncate">
              {t(language, 'bursaryAndFinance')}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => setMobileMenuOpen(false)}
          className="lg:hidden p-1.5 text-slate-500 hover:text-slate-800 cursor-pointer"
          aria-label="Close navigation"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-5">
        {NAV_GROUPS.map((group) => (
          <div key={group}>
            <p className="px-3 text-[11px] font-semibold text-slate-400 mb-1.5">{group}</p>
            <div className="space-y-0.5">
              {NAV_ITEMS.filter((item) => item.group === group).map((item) => {
                const Icon = item.icon;
                const active = section === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => selectSection(item.id)}
                    className={`w-full flex items-center justify-between gap-2 px-3 py-2 text-xs font-medium rounded-lg transition-colors cursor-pointer ${
                      active
                        ? 'bg-[#0F294A] text-white'
                        : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                    }`}
                  >
                    <span className="flex items-center gap-2.5 truncate">
                      <Icon className="w-4 h-4 shrink-0" />
                      <span className="truncate">{t(language, item.labelKey)}</span>
                    </span>
                    {item.id === 'notifications' && unreadCount > 0 && (
                      <span
                        className={`font-mono text-[11px] ${
                          active ? 'text-amber-300' : 'text-[#0F294A] font-semibold'
                        }`}
                      >
                        {unreadCount}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        ))}
      </nav>

      <div className="p-4 border-t border-slate-200 bg-slate-50/70">
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <p className="text-xs font-semibold text-slate-900 truncate">
              {userProfile?.displayName}
            </p>
            <p className="text-[11px] text-slate-500 capitalize truncate">
              {userProfile?.role.replace('_', ' ')}
            </p>
          </div>
          <button
            type="button"
            onClick={() => logout()}
            className="p-2 text-slate-500 hover:text-red-600 rounded-lg hover:bg-white border border-transparent hover:border-slate-200 cursor-pointer"
            title={t(language, 'signOut')}
          >
            <LogOut className="w-4 h-4" />
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <div
      dir={language === 'ar' ? 'rtl' : 'ltr'}
      className={`min-h-screen bg-slate-50 flex ${language === 'ar' ? 'font-arabic' : ''}`}
    >
      {/* Desktop Sidebar */}
      <aside className="hidden lg:block w-[264px] shrink-0 sticky top-0 h-screen no-print">
        {sidebarContent}
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex no-print">
          <div
            className="fixed inset-0 bg-slate-900/40"
            onClick={() => setMobileMenuOpen(false)}
          />
          <div className="relative w-72 max-w-[85vw] h-full z-10">{sidebarContent}</div>
        </div>
      )}

      {/* Main Content Viewport */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="no-print bg-white border-b border-slate-200 px-6 py-3.5 flex items-center justify-between gap-4 sticky top-0 z-30">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-2 -ml-2 text-slate-600 hover:text-slate-900 rounded-lg cursor-pointer"
              aria-label="Open menu"
            >
              <Menu className="w-5 h-5" />
            </button>
            {sectionHistory.length > 0 && (
              <button
                type="button"
                onClick={goBackSection}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-[#0F294A] bg-slate-100 border border-slate-300 rounded-lg hover:bg-slate-200 whitespace-nowrap shrink-0 cursor-pointer"
                title={language === 'ar' ? 'رجوع' : 'Go back'}
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                {language === 'ar' ? 'رجوع' : 'Back'}
              </button>
            )}
            <div className="flex items-center gap-2 text-sm min-w-0">
              <span className="text-slate-400 hidden sm:inline whitespace-nowrap">
                {currentNav.group}
              </span>
              <span className="text-slate-300 hidden sm:inline">/</span>
              <h1 className="font-semibold text-slate-900 truncate">
                {t(language, currentNav.labelKey)}
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <div
              className="inline-flex items-center p-0.5 bg-slate-100 border border-slate-200 rounded-lg"
              role="group"
              aria-label="Language mode"
            >
              {LANGUAGE_OPTIONS.map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => setLanguage(opt.value)}
                  className={`px-2 py-1 text-[11px] font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                    language === opt.value
                      ? 'bg-white text-[#0F294A] shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            <div className="hidden md:flex items-center gap-1.5">
              {activeSession && (
                <span className="text-xs text-slate-500 whitespace-nowrap">{activeSession.name} ·</span>
              )}
              <select
                aria-label="Global Active Term"
                value={settings.activeTerm || TermName.FIRST}
                onChange={(e) => void setActiveTerm(e.target.value as TermName)}
                className="px-2 py-1 text-xs font-semibold text-[#0F294A] bg-slate-100 border border-slate-200 rounded-lg cursor-pointer"
              >
                {Object.values(TermName).map((tm) => (
                  <option key={tm} value={tm}>
                    {tm}
                  </option>
                ))}
              </select>
            </div>
            {canRecordPayments && (
              <button
                type="button"
                onClick={() => setPaymentModalStudentId('')}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#0F294A] rounded-lg hover:bg-[#163864] whitespace-nowrap shrink-0 cursor-pointer"
              >
                <CreditCard className="w-3.5 h-3.5" />
                {t(language, 'recordFeePayment')}
              </button>
            )}
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 max-w-[1440px] w-full mx-auto">
          {section === 'dashboard' && (
            <DashboardView
              onNavigate={selectSection}
              onOpenRecordPayment={() => setPaymentModalStudentId('')}
              onPayStudent={(stuId) => setPaymentModalStudentId(stuId)}
            />
          )}
          {section === 'overview' && <FinancialOverviewView />}
          {section === 'students' && (
            <StudentsView
              onSelectStudentHistory={(stu) => setHistoryStudent(stu)}
              onRecordPayment={(stuId) => setPaymentModalStudentId(stuId)}
              onOpenReceipt={(p) => setActiveReceipt(p)}
              onOpenHostel={() => selectSection('hostel-fees')}
            />
          )}
          {section === 'fee-structures' && <FeeStructuresView />}
          {section === 'tracking' && (
            <StudentPaymentTrackingView
              onSelectStudentHistory={(stu) => setHistoryStudent(stu)}
              onRecordPayment={(stuId) => setPaymentModalStudentId(stuId)}
              onOpenReceipt={(p) => setActiveReceipt(p)}
              onOpenHostel={() => selectSection('hostel-fees')}
            />
          )}
          {section === 'hostel-fees' && <HostelFeesView />}
          {section === 'payments' && (
            <PaymentsAndReceiptsView
              onOpenRecordPayment={() => setPaymentModalStudentId('')}
              onOpenReceipt={(p) => setActiveReceipt(p)}
            />
          )}
          {section === 'monthly-payment-register' && (
            <MonthlyPaymentRegisterView onOpenReceipt={(p) => setActiveReceipt(p)} />
          )}
          {section === 'expenses' && (
            <ExpensesView onOpenWeekly={() => selectSection('weekly-expense-register')} />
          )}
          {section === 'weekly-expense-register' && <WeeklyExpenseRegisterView />}
          {section === 'monthly-expense-register' && <MonthlyExpenseRegisterView />}
          {section === 'reports' && <ReportsView />}
          {section === 'notifications' && <NotificationsView />}
          {section === 'audit-log' && <AuditLogView />}
          {section === 'settings' && <SettingsAndAccessView />}
        </main>
      </div>

      {/* Global Modals */}
      {paymentModalStudentId !== null && (
        <RecordPaymentModal
          initialStudentId={paymentModalStudentId}
          onClose={() => setPaymentModalStudentId(null)}
          onSuccess={(createdPayment) => setActiveReceipt(createdPayment)}
        />
      )}

      {historyStudent && (
        <StudentHistoryModal
          student={historyStudent}
          sessionId={activeSession?.id || ''}
          term={settings.activeTerm || TermName.FIRST}
          onClose={() => setHistoryStudent(null)}
          onOpenReceipt={(p) => setActiveReceipt(p)}
          onRecordPayment={(stuId) => {
            setHistoryStudent(null);
            setPaymentModalStudentId(stuId);
          }}
        />
      )}

      {activeReceipt && (
        <ReceiptModal payment={activeReceipt} onClose={() => setActiveReceipt(null)} />
      )}
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <FinanceProvider>
        <AuthGate>
          <WorkspaceShell />
        </AuthGate>
      </FinanceProvider>
    </ErrorBoundary>
  );
}
