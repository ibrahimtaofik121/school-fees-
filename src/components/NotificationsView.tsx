import { useMemo, useState } from 'react';
import { Bell, Check, Sparkles } from 'lucide-react';
import { useFinance } from '@/src/context/FinanceContext';
import {
  buildStudentLedgers,
  formatCurrency,
  formatMonthLabel,
  isActivePayment,
  summarizePaymentsByCategory,
} from '@/src/lib/calculations';
import { StudentFeeStatus, TermName } from '@/src/types/finance';

export function NotificationsView() {
  const {
    notifications,
    students,
    hostelStudents,
    feeStructures,
    hostelFeeStructures,
    payments,
    expenses,
    sessions,
    settings,
    canManageStudents,
    canRecordPayments,
    markNotificationRead,
    createNotification,
  } = useFinance();

  const [generating, setGenerating] = useState(false);

  const activeSession =
    sessions.find((s) => s.id === settings.activeSessionId) ||
    sessions.find((s) => s.isActive) ||
    sessions[0];

  const currency = settings.currencySymbol || '₦';

  const outstandingLedgers = useMemo(() => {
    return buildStudentLedgers({
      students: students.filter((s) => s.status === 'Active'),
      feeStructures,
      payments,
      sessionId: activeSession?.id || '',
      term: settings.activeTerm || TermName.FIRST,
      hostelStudents,
      hostelFeeStructures,
    }).filter((l) => l.status !== StudentFeeStatus.PAID && l.balance > 0);
  }, [students, feeStructures, payments, activeSession?.id, settings.activeTerm, hostelStudents, hostelFeeStructures]);

  const completedLedgers = useMemo(() => {
    return buildStudentLedgers({
      students: students.filter((s) => s.status === 'Active'),
      feeStructures,
      payments,
      sessionId: activeSession?.id || '',
      term: settings.activeTerm || TermName.FIRST,
      hostelStudents,
      hostelFeeStructures,
    }).filter((l) => l.status === StudentFeeStatus.PAID);
  }, [students, feeStructures, payments, activeSession?.id, settings.activeTerm, hostelStudents, hostelFeeStructures]);

  const canCreateAlerts = canManageStudents || canRecordPayments;

  async function publishMonthlySummaryAlert() {
    setGenerating(true);
    try {
      const targetMonth = '2026-12';
      const monthPayments = payments.filter(
        (p) => isActivePayment(p) && p.paymentMonth === targetMonth
      );
      const monthExpenses = expenses.filter((e) => e.expenseMonth === targetMonth);
      const rev = summarizePaymentsByCategory(monthPayments).totalRevenue;
      const exp = monthExpenses.reduce((s, e) => s + e.amount, 0);
      await createNotification({
        type: 'monthly_summary',
        title: `Monthly Financial Summary · ${formatMonthLabel(targetMonth)}`,
        message: `Income: ${formatCurrency(rev, currency)} | Expenses: ${formatCurrency(exp, currency)} | Net: ${formatCurrency(rev - exp, currency)} | ${outstandingLedgers.length} students have balances due.`,
        relatedEntityId: targetMonth,
      });
    } finally {
      setGenerating(false);
    }
  }

  async function publishOutstandingAlert() {
    setGenerating(true);
    try {
      const totalOwed = outstandingLedgers.reduce((s, l) => s + l.balance, 0);
      await createNotification({
        type: 'outstanding_fees',
        title: `Outstanding Fees Alert (${outstandingLedgers.length} Students)`,
        message: `Total unpaid balance across active students is ${formatCurrency(totalOwed, currency)}.`,
        relatedEntityId: activeSession?.id || '',
      });
    } finally {
      setGenerating(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-5 flex items-center justify-between">
          <div>
            <p className="text-xs text-slate-500">Students With Outstanding Fees</p>
            <p className="text-xl font-bold font-mono tabular-nums text-amber-700 mt-1">
              {outstandingLedgers.length}
            </p>
            <p className="text-xs text-slate-500 mt-0.5 font-mono tabular-nums">
              Total owed:{' '}
              {formatCurrency(
                outstandingLedgers.reduce((s, l) => s + l.balance, 0),
                currency
              )}
            </p>
          </div>
          {canCreateAlerts && (
            <button
              type="button"
              disabled={generating}
              onClick={publishOutstandingAlert}
              className="px-3 py-2 text-xs font-medium text-slate-700 border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer"
            >
              Log Fee Alert
            </button>
          )}
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5 flex items-center justify-between">
          <div>
            <p className="text-xs text-slate-500">Students Who Completed Payments</p>
            <p className="text-xl font-bold font-mono tabular-nums text-emerald-700 mt-1">
              {completedLedgers.length}
            </p>
            <p className="text-xs text-slate-500 mt-0.5">
              100% cleared for {activeSession?.name || 'current session'} · {settings.activeTerm}
            </p>
          </div>
          {canCreateAlerts && (
            <button
              type="button"
              disabled={generating}
              onClick={publishMonthlySummaryAlert}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-white bg-[#0F294A] rounded-lg hover:bg-[#163864] cursor-pointer"
            >
              <Sparkles className="w-3.5 h-3.5" />
              Post Monthly Summary
            </button>
          )}
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Bell className="w-4 h-4 text-slate-600" />
            <h3 className="text-sm font-semibold text-slate-900">
              System Notifications & Financial Alerts ({notifications.length})
            </h3>
          </div>
        </div>

        <div className="divide-y divide-slate-200">
          {notifications.length === 0 ? (
            <div className="p-10 text-center text-xs text-slate-500">
              No notifications recorded yet. Payment, expense, and summary alerts appear here automatically.
            </div>
          ) : (
            notifications.map((n) => (
              <div
                key={n.id}
                className={`px-6 py-4 flex items-start justify-between gap-4 ${
                  n.isRead ? 'bg-white' : 'bg-slate-50/80'
                }`}
              >
                <div className="space-y-1">
                  <div className="flex items-center gap-2 text-xs">
                    <span className="font-semibold text-slate-900">{n.title}</span>
                    <span className="text-slate-400">·</span>
                    <span className="text-slate-500 capitalize">{n.type.replace(/_/g, ' ')}</span>
                    {!n.isRead && (
                      <>
                        <span className="text-slate-400">·</span>
                        <span className="font-semibold text-[#0F294A]">Unread</span>
                      </>
                    )}
                  </div>
                  <p className="text-xs text-slate-600">{n.message}</p>
                </div>

                {!n.isRead && (
                  <button
                    type="button"
                    onClick={() => markNotificationRead(n.id)}
                    className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-slate-700 border border-slate-300 rounded-lg hover:bg-slate-100 shrink-0 cursor-pointer"
                  >
                    <Check className="w-3 h-3" />
                    Mark Read
                  </button>
                )}
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
