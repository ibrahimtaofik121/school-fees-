import React, { useEffect, useMemo, useState } from 'react';
import { Building2, CheckCircle2, Plus, X } from 'lucide-react';
import { useFinance } from '@/src/context/FinanceContext';
import {
  buildHostelLedgers,
  buildStudentLedgers,
  formatCurrency,
  formatSavedClassLabel,
  getExpenseBucketDisplayName,
  isActivePayment,
  summarizeExpensesByBucket,
  summarizeLedgersByCategory,
  summarizePaymentsByCategory,
} from '@/src/lib/calculations';
import { ExpenseFeeBucket, PaymentMethod, TermName } from '@/src/types/finance';
import { FeeBucketBreakdown } from './FeeBucketBreakdown';

export function FinancialOverviewView() {
  const {
    language,
    students,
    hostelStudents,
    sessions,
    schoolClasses,
    feeStructures,
    hostelFeeStructures,
    payments,
    hostelPayments,
    expenses,
    expenseCategories,
    settings,
    setActiveTerm,
    canManageExpenses,
    ensureDefaultExpenseCategories,
    recordExpense,
  } = useFinance();
  const activeSession =
    sessions.find((s) => s.id === settings.activeSessionId) ||
    sessions.find((s) => s.isActive) ||
    sessions[0];

  const [sessionId, setSessionId] = useState<string>(activeSession?.id || '');
  const [term, setTerm] = useState<TermName | 'ALL'>(settings.activeTerm || TermName.FIRST);
  const [quickBucketModal, setQuickBucketModal] = useState<ExpenseFeeBucket | null>(null);
  const [quickExpTitle, setQuickExpTitle] = useState('');
  const [quickExpAmount, setQuickExpAmount] = useState('');
  const [quickExpSaving, setQuickExpSaving] = useState(false);
  const [banner, setBanner] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    setTerm(settings.activeTerm || TermName.FIRST);
  }, [settings.activeTerm]);

  const effectiveSessionId = sessionId || activeSession?.id || '';
  const currency = settings.currencySymbol || '₦';

  const scopedPayments = useMemo(
    () =>
      payments.filter(
        (p) =>
          isActivePayment(p) &&
          (!effectiveSessionId || p.academicSessionId === effectiveSessionId) &&
          (term === 'ALL' || p.term === term)
      ),
    [payments, effectiveSessionId, term]
  );

  const scopedExpenses = useMemo(
    () =>
      expenses.filter(
        (e) =>
          (!effectiveSessionId || e.academicSessionId === effectiveSessionId) &&
          (term === 'ALL' || e.term === term)
      ),
    [expenses, effectiveSessionId, term]
  );

  const ledgers = useMemo(
    () =>
      buildStudentLedgers({
        students: students.filter((s) => s.status === 'Active'),
        feeStructures,
        payments,
        sessionId: effectiveSessionId,
        term,
        hostelStudents,
        hostelFeeStructures,
      }),
    [students, hostelStudents, feeStructures, hostelFeeStructures, payments, effectiveSessionId, term]
  );

  const hostelLedgers = useMemo(
    () =>
      buildHostelLedgers({
        hostelStudents: hostelStudents.filter((s) => s.status === 'Active'),
        hostelPayments,
        hostelFeeStructures,
        sessionId: effectiveSessionId,
        term,
      }),
    [hostelStudents, hostelPayments, hostelFeeStructures, effectiveSessionId, term]
  );

  const hostelExpected = hostelLedgers.reduce((s, l) => s + l.expectedFee, 0);
  const hostelCollected = hostelLedgers.reduce((s, l) => s + l.totalPaid, 0);
  const hostelOutstanding = hostelLedgers.reduce((s, l) => s + l.balance, 0);
  const hostelRate = hostelExpected > 0 ? Math.min(100, (hostelCollected / hostelExpected) * 100) : 0;

  const totalExpected = ledgers.reduce((s, l) => s + l.totalExpected, 0);
  const totalCollected = summarizePaymentsByCategory(scopedPayments);
  const expenseBuckets = useMemo(
    () => summarizeExpensesByBucket(scopedExpenses),
    [scopedExpenses]
  );
  const totalOutstanding = ledgers.reduce((s, l) => s + l.balance, 0);
  const totalExpenses = expenseBuckets.total;
  const netCashPosition = totalCollected.totalRevenue - totalExpenses;
  const collectionRate = totalExpected > 0 ? (totalCollected.totalRevenue / totalExpected) * 100 : 0;

  const catBreakdown = useMemo(() => summarizeLedgersByCategory(ledgers), [ledgers]);

  async function handleQuickBucketExpenseSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!quickBucketModal) return;
    setErrorMsg('');
    const itemTitle = quickExpTitle.trim();
    const numAmount = Number(quickExpAmount);
    if (!itemTitle || !Number.isFinite(numAmount) || numAmount <= 0) {
      setErrorMsg('Enter what you bought and a valid amount.');
      return;
    }
    const targetSessId = effectiveSessionId || sessions[0]?.id || '';
    if (!targetSessId) {
      setErrorMsg('Please create an Academic Session first in Settings.');
      return;
    }
    setQuickExpSaving(true);
    try {
      if (expenseCategories.length === 0) {
        await ensureDefaultExpenseCategories();
      }
      const chosenCat =
        expenseCategories.find((c) => c.name.toLowerCase().includes('misc')) ||
        expenseCategories[0] || { id: 'expcat_general', name: 'General Purchase' };
      const targetTerm = term === 'ALL' ? settings.activeTerm || TermName.FIRST : term;
      await recordExpense({
        title: itemTitle,
        categoryId: chosenCat.id,
        categoryName: chosenCat.name,
        description: '',
        amount: numAmount,
        expenseDate: new Date().toISOString().slice(0, 10),
        academicSessionId: targetSessId,
        term: targetTerm,
        paymentMethod: PaymentMethod.CASH,
        feeBucket: quickBucketModal,
        vendorName: 'Direct Purchase',
        attachmentName: '',
        attachmentReference: '',
      });
      setBanner(
        `Added ${quickBucketModal} expense "${itemTitle}" (${formatCurrency(numAmount, currency)}) and updated net total.`
      );
      setQuickExpTitle('');
      setQuickExpAmount('');
      setQuickBucketModal(null);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to save expense.');
    } finally {
      setQuickExpSaving(false);
    }
  }

  const classSummary = useMemo(() => {
    const map = new Map<
      string,
      {
        className: string;
        students: number;
        expected: number;
        schoolPaid: number;
        compPaid: number;
        examPaid: number;
        ptaPaid: number;
        totalPaid: number;
        outstanding: number;
      }
    >();
    ledgers.forEach((l) => {
      const label = formatSavedClassLabel(l.student.className, schoolClasses, language, 'Unassigned');
      const row = map.get(label) || {
        className: label,
        students: 0,
        expected: 0,
        schoolPaid: 0,
        compPaid: 0,
        examPaid: 0,
        ptaPaid: 0,
        totalPaid: 0,
        outstanding: 0,
      };
      row.students += 1;
      row.expected += l.totalExpected;
      row.schoolPaid += l.paidSchoolFees;
      row.compPaid += l.paidComputerFees;
      row.examPaid += l.paidExamFees;
      row.ptaPaid += l.paidPtaLevy;
      row.totalPaid += l.totalPaid;
      row.outstanding += l.balance;
      map.set(label, row);
    });
    return Array.from(map.values());
  }, [ledgers, schoolClasses, language]);

  return (
    <div className="space-y-6">
      {banner && (
        <div className="p-3.5 bg-emerald-50 border border-emerald-200 rounded-xl text-xs text-emerald-800 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{banner}</span>
          </div>
          <button type="button" onClick={() => setBanner('')} className="cursor-pointer">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}
      {errorMsg && (
        <div className="p-3.5 bg-red-50 border border-red-200 rounded-xl text-xs text-red-700 flex items-center justify-between gap-2">
          <span>{errorMsg}</span>
          <button type="button" onClick={() => setErrorMsg('')} className="cursor-pointer">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-base font-semibold text-slate-900">School Financial Position</h2>
          <p className="text-xs text-slate-500">
            Strictly separates actual cash collected from expected fees and unpaid student balances
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <select
            value={effectiveSessionId}
            onChange={(e) => setSessionId(e.target.value)}
            className="px-3 py-1.5 text-xs font-medium bg-white border border-slate-300 rounded-lg"
          >
            <option value="">All Sessions</option>
            {sessions.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
          <select
            value={term}
            onChange={(e) => {
              const next = e.target.value as TermName | 'ALL';
              setTerm(next);
              if (next !== 'ALL') void setActiveTerm(next);
            }}
            className="px-3 py-1.5 text-xs font-medium bg-white border border-slate-300 rounded-lg"
          >
            <option value="ALL">All Terms</option>
            {Object.values(TermName).map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Core Position Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-5 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs text-slate-500">Total Expected Fees</p>
          <p className="text-xl font-bold font-mono tabular-nums text-slate-900 mt-1.5">
            {formatCurrency(totalExpected, currency)}
          </p>
          <p className="text-xs text-slate-500 mt-1">Assessed across {ledgers.length} active students</p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs text-slate-500">Total Income Received</p>
          <p className="text-xl font-bold font-mono tabular-nums text-emerald-700 mt-1.5">
            {formatCurrency(totalCollected.totalRevenue, currency)}
          </p>
          <p className="text-xs text-slate-500 mt-1">{collectionRate.toFixed(1)}% collection rate</p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs text-slate-500">Outstanding Fees Owed</p>
          <p className="text-xl font-bold font-mono tabular-nums text-amber-700 mt-1.5">
            {formatCurrency(totalOutstanding, currency)}
          </p>
          <p className="text-xs text-slate-500 mt-1">Not counted as cash received</p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs text-slate-500">Total Expenses Spent</p>
          <p className="text-xl font-bold font-mono tabular-nums text-red-600 mt-1.5">
            {formatCurrency(totalExpenses, currency)}
          </p>
          <p className="text-xs text-slate-500 mt-1">{scopedExpenses.length} expense vouchers</p>
        </div>

        <div className="bg-[#0F294A] text-white rounded-xl p-5">
          <p className="text-xs text-slate-300">Net Cash Position</p>
          <p className="text-xl font-bold font-mono tabular-nums mt-1.5">
            {formatCurrency(netCashPosition, currency)}
          </p>
          <p className="text-xs text-slate-300 mt-1">Actual Income minus Expenses</p>
        </div>
      </div>

      {/* Category Collection Breakdown */}
      <div className="bg-white border border-slate-200 rounded-xl p-6">
        <h3 className="text-sm font-semibold text-slate-900 mb-4">
          Separate Fee Calculations by Category
        </h3>
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-5">
          {[
            {
              label: 'School Fees (Day Students)',
              value: totalCollected.schoolFees,
              expected: catBreakdown.schoolFees.expected,
              balance: catBreakdown.schoolFees.balance,
              bucket: 'General' as ExpenseFeeBucket,
              expenseTotal: expenseBuckets.general,
            },
            {
              label: 'Computer Fee (JSS 1 & JSS 2)',
              value: totalCollected.computerFees,
              expected: catBreakdown.computerFees.expected,
              balance: catBreakdown.computerFees.balance,
              bucket: 'Computer Fee' as ExpenseFeeBucket,
              expenseTotal: expenseBuckets.computerFees,
            },
            {
              label: 'Examination Fees (Day + Hostel)',
              value: totalCollected.examFees,
              expected: catBreakdown.examFees.expected,
              balance: catBreakdown.examFees.balance,
              bucket: 'Examination Fees' as ExpenseFeeBucket,
              expenseTotal: expenseBuckets.examFees,
            },
            {
              label: 'PTA Levies (Day + Hostel)',
              value: totalCollected.ptaLevy,
              expected: catBreakdown.ptaLevy.expected,
              balance: catBreakdown.ptaLevy.balance,
              bucket: null as ExpenseFeeBucket | null,
              expenseTotal: 0,
            },
          ].map((cat) => {
            const pct = cat.expected > 0 ? Math.min(100, (cat.value / cat.expected) * 100) : 0;
            const netAfterExp = cat.value - cat.expenseTotal;
            return (
              <div key={cat.label} className="p-4 border border-slate-200 rounded-lg space-y-1.5">
                <div className="flex items-center justify-between gap-2 text-xs text-slate-500">
                  <span>{cat.label}</span>
                  <div className="flex items-center gap-1.5">
                    {cat.bucket && canManageExpenses && (
                      <button
                        type="button"
                        onClick={() => {
                          setQuickBucketModal(cat.bucket);
                          setQuickExpTitle('');
                          setQuickExpAmount('');
                        }}
                        className="inline-flex items-center gap-0.5 px-1.5 py-0.5 text-[10px] font-semibold text-[#0F294A] bg-slate-100 border border-slate-200 rounded hover:bg-slate-200 cursor-pointer"
                      >
                        <Plus className="w-2.5 h-2.5" />
                        Expense
                      </button>
                    )}
                    <span className="font-mono">{pct.toFixed(0)}%</span>
                  </div>
                </div>
                <p className="text-lg font-bold font-mono tabular-nums text-slate-900">
                  {formatCurrency(cat.value, currency)}
                </p>
                {cat.bucket && (
                  <div className="flex items-center justify-between text-[11px] font-mono tabular-nums pt-1 border-t border-slate-100">
                    <span className="text-red-600">
                      Expenses: -{formatCurrency(cat.expenseTotal, currency)}
                    </span>
                    <span
                      className={`font-bold ${
                        netAfterExp >= 0 ? 'text-emerald-700' : 'text-red-600'
                      }`}
                    >
                      Net: {formatCurrency(netAfterExp, currency)}
                    </span>
                  </div>
                )}
                <div className="flex items-center justify-between text-[11px] text-slate-500 font-mono tabular-nums">
                  <span>Target: {formatCurrency(cat.expected, currency)}</span>
                  <span className="text-amber-700 font-semibold">
                    Bal: {formatCurrency(cat.balance, currency)}
                  </span>
                </div>
                <div className="w-full h-1.5 bg-slate-100 rounded-full mt-2 overflow-hidden">
                  <div
                    className="h-full bg-[#0F294A]"
                    style={{ width: `${pct}%` }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Itemized Weekly Expenses & Calculation Inside School Fees, Exam Fee & Computer Fee */}
      <FeeBucketBreakdown
        expenses={scopedExpenses}
        totalAllExpensesCount={expenses.length}
        schoolFeesCollected={totalCollected.schoolFees}
        examFeesCollected={totalCollected.examFees}
        computerFeesCollected={totalCollected.computerFees}
        currency={currency}
        language={language}
        periodLabel={term === 'ALL' ? 'All Terms' : term}
        canManageExpenses={canManageExpenses}
        onAddExpense={(bucket) => {
          setQuickBucketModal(bucket);
          setQuickExpTitle('');
          setQuickExpAmount('');
        }}
        onShowAllPeriod={() => {
          setSessionId('');
          setTerm('ALL');
        }}
      />

      {quickBucketModal && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4"
          onClick={() => setQuickBucketModal(null)}
        >
          <div
            className="bg-white border border-slate-200 rounded-xl w-full max-w-md overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <h3 className="text-sm font-semibold text-slate-900">
                Add {getExpenseBucketDisplayName(quickBucketModal)} Expense
              </h3>
              <button
                type="button"
                onClick={() => setQuickBucketModal(null)}
                className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleQuickBucketExpenseSubmit} className="p-5 space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  1. What Did You Buy / Expense Item
                </label>
                <input
                  type="text"
                  required
                  maxLength={120}
                  value={quickExpTitle}
                  onChange={(e) => setQuickExpTitle(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  2. Amount ({currency})
                </label>
                <input
                  type="number"
                  min="1"
                  step="any"
                  required
                  value={quickExpAmount}
                  onChange={(e) => setQuickExpAmount(e.target.value)}
                  className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setQuickBucketModal(null)}
                  className="px-4 py-2 text-xs font-medium text-slate-700 border border-slate-300 rounded-lg cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={quickExpSaving}
                  className="px-4 py-2 text-xs font-semibold text-white bg-[#0F294A] rounded-lg hover:bg-[#163864] cursor-pointer"
                >
                  {quickExpSaving
                    ? 'Saving...'
                    : `Subtract from ${getExpenseBucketDisplayName(quickBucketModal)}`}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Dedicated Separate Hostel School Fees Box */}
      <div className="bg-teal-50/60 border border-teal-200 rounded-xl p-6 space-y-4">
        <div className="flex items-start gap-2.5">
          <div className="p-2 rounded-lg bg-teal-700 text-white shrink-0">
            <Building2 className="w-4 h-4" />
          </div>
          <div>
            <h3 className="text-sm font-semibold text-teal-950">
              Hostel School Fees (Calculated Separately in Own Box)
            </h3>
            <p className="text-xs text-teal-800">
              Tracked separately from General Day-Student School Fees ({hostelLedgers.length} active hostel students). Hostel Exam Fees & PTA Levies are included in the general totals above.
            </p>
          </div>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="bg-white border border-teal-200/80 rounded-lg p-4">
            <p className="text-xs text-slate-500">Expected Hostel School Fees</p>
            <p className="text-lg font-bold font-mono tabular-nums text-slate-900 mt-1">
              {formatCurrency(hostelExpected, currency)}
            </p>
          </div>
          <div className="bg-white border border-teal-200/80 rounded-lg p-4">
            <div className="flex items-center justify-between text-xs text-slate-500">
              <span>Hostel School Fees Collected</span>
              <span className="font-mono">{hostelRate.toFixed(0)}%</span>
            </div>
            <p className="text-lg font-bold font-mono tabular-nums text-emerald-700 mt-1">
              {formatCurrency(hostelCollected, currency)}
            </p>
          </div>
          <div className="bg-white border border-teal-200/80 rounded-lg p-4">
            <p className="text-xs text-slate-500">Hostel School Fees Outstanding</p>
            <p className="text-lg font-bold font-mono tabular-nums text-amber-700 mt-1">
              {formatCurrency(hostelOutstanding, currency)}
            </p>
          </div>
        </div>
      </div>

      {/* Class Financial Summary Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200">
          <h3 className="text-sm font-semibold text-slate-900">Class-by-Class Fee Summary</h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
              <tr>
                <th className="py-3 px-4 font-medium">Class</th>
                <th className="py-3 px-4 font-medium text-right">Students</th>
                <th className="py-3 px-4 font-medium text-right">Expected</th>
                <th className="py-3 px-4 font-medium text-right">School Fees</th>
                <th className="py-3 px-4 font-medium text-right">Computer Fee</th>
                <th className="py-3 px-4 font-medium text-right">Exam Fees</th>
                <th className="py-3 px-4 font-medium text-right">PTA Levy</th>
                <th className="py-3 px-4 font-medium text-right">Total Collected</th>
                <th className="py-3 px-4 font-medium text-right">Outstanding</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {classSummary.length === 0 ? (
                <tr>
                  <td colSpan={9} className="py-8 text-center text-slate-500">
                    No active student fee records for this period.
                  </td>
                </tr>
              ) : (
                classSummary.map((row) => (
                  <tr key={row.className} className="hover:bg-slate-50">
                    <td className="py-3 px-4 font-semibold text-slate-900">{row.className}</td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums">{row.students}</td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums">
                      {formatCurrency(row.expected, currency)}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums">
                      {formatCurrency(row.schoolPaid, currency)}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums">
                      {formatCurrency(row.compPaid, currency)}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums">
                      {formatCurrency(row.examPaid, currency)}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums">
                      {formatCurrency(row.ptaPaid, currency)}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold text-emerald-700">
                      {formatCurrency(row.totalPaid, currency)}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold text-amber-700">
                      {formatCurrency(row.outstanding, currency)}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
