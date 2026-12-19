import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Calendar,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Download,
  Edit2,
  Paperclip,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import { useFinance } from '@/src/context/FinanceContext';
import {
  formatCurrency,
  formatWeekRangeLabel,
  getExpenseBucketDisplayName,
  getExpenseFeeBucket,
  getWeekEndSunday,
  getWeekStartMonday,
  isActivePayment,
  shiftWeekMonday,
  summarizeExpensesByBucket,
  summarizeExpensesByItem,
  summarizePaymentsByCategory,
} from '@/src/lib/calculations';
import { exportTableToExcel, exportTableToPdf } from '@/src/lib/exports';
import { bi } from '@/src/lib/i18n';
import { ExpenseFeeBucket, ExpenseRecord, PaymentMethod, TermName } from '@/src/types/finance';
import { FeeBucketBreakdown } from './FeeBucketBreakdown';

const BUCKET_OPTIONS: { value: ExpenseFeeBucket; labelEn: string; labelAr: string }[] = [
  { value: 'General', labelEn: 'School Fees', labelAr: 'الرسوم المدرسية' },
  { value: 'Examination Fees', labelEn: 'Examination Fees', labelAr: 'رسوم الامتحان' },
  { value: 'Computer Fee', labelEn: 'Computer Fee', labelAr: 'رسوم الحاسوب' },
];

export function WeeklyExpenseRegisterView() {
  const {
    language,
    expenses,
    payments,
    expenseCategories,
    sessions,
    settings,
    setActiveTerm,
    canManageExpenses,
    canManageSettings,
    ensureDefaultExpenseCategories,
    recordExpense,
    updateExpense,
    deleteExpense,
  } = useFinance();

  const activeSession =
    sessions.find((s) => s.id === settings.activeSessionId) ||
    sessions.find((s) => s.isActive) ||
    sessions[0];

  const todayIso = useMemo(() => new Date().toISOString().slice(0, 10), []);
  const activeTerm = settings.activeTerm || TermName.FIRST;

  const [weekStart, setWeekStart] = useState<string>(() => getWeekStartMonday(todayIso));
  const [categoryFilter, setCategoryFilter] = useState<string>('');
  const [bucketFilter, setBucketFilter] = useState<'ALL' | ExpenseFeeBucket>('ALL');

  // Quick 2-input weekly entry bar state
  const quickItemRef = useRef<HTMLInputElement | null>(null);
  const [quickTitle, setQuickTitle] = useState('');
  const [quickAmount, setQuickAmount] = useState('');
  const [quickFeeBucket, setQuickFeeBucket] = useState<ExpenseFeeBucket>('General');
  const [quickSaving, setQuickSaving] = useState(false);
  const [banner, setBanner] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  // Full modal state
  const [showExpenseModal, setShowExpenseModal] = useState(false);
  const [editingExpense, setEditingExpense] = useState<ExpenseRecord | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [title, setTitle] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [feeBucket, setFeeBucket] = useState<ExpenseFeeBucket>('General');
  const [description, setDescription] = useState('');
  const [amount, setAmount] = useState('');
  const [expenseDate, setExpenseDate] = useState(todayIso);
  const [sessionId, setSessionId] = useState(activeSession?.id || '');
  const [term, setTerm] = useState<TermName>(activeTerm);
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>(PaymentMethod.CASH);
  const [vendorName, setVendorName] = useState('');
  const [attachmentName, setAttachmentName] = useState('');
  const [attachmentReference, setAttachmentReference] = useState('');
  const [editReason, setEditReason] = useState('');
  const [saving, setSaving] = useState(false);

  const weekEnd = useMemo(() => getWeekEndSunday(weekStart), [weekStart]);
  const weekLabel = useMemo(() => formatWeekRangeLabel(weekStart), [weekStart]);
  const currency = settings.currencySymbol || '₦';

  useEffect(() => {
    if (!editingExpense) {
      setTerm(activeTerm);
    }
  }, [activeTerm, editingExpense]);

  const recordedWeeks = useMemo(() => {
    const map = new Map<string, { start: string; count: number; total: number }>();
    expenses.forEach((e) => {
      const ws = getWeekStartMonday(e.expenseDate);
      const curr = map.get(ws) || { start: ws, count: 0, total: 0 };
      curr.count += 1;
      curr.total += e.amount;
      map.set(ws, curr);
    });
    return Array.from(map.values()).sort((a, b) => b.start.localeCompare(a.start));
  }, [expenses]);

  const weekExpenses = useMemo(() => {
    return expenses
      .filter(
        (e) =>
          e.expenseDate >= weekStart &&
          e.expenseDate <= weekEnd &&
          (!categoryFilter || e.categoryId === categoryFilter) &&
          (bucketFilter === 'ALL' || getExpenseFeeBucket(e) === bucketFilter)
      )
      .sort((a, b) => a.expenseDate.localeCompare(b.expenseDate));
  }, [expenses, weekStart, weekEnd, categoryFilter, bucketFilter]);

  const totalWeekExpenses = useMemo(
    () => weekExpenses.reduce((s, e) => s + e.amount, 0),
    [weekExpenses]
  );

  const weekBucketTotals = useMemo(
    () => summarizeExpensesByBucket(weekExpenses),
    [weekExpenses]
  );

  const termRevenue = useMemo(() => {
    const activeSessId = activeSession?.id || sessions[0]?.id || '';
    const scoped = payments.filter(
      (p) =>
        isActivePayment(p) &&
        p.term === activeTerm &&
        (!activeSessId || p.academicSessionId === activeSessId)
    );
    return summarizePaymentsByCategory(scoped);
  }, [payments, activeSession?.id, sessions, activeTerm]);

  const weeklyItemized = useMemo(() => summarizeExpensesByItem(weekExpenses), [weekExpenses]);
  const topItem = weeklyItemized[0] || null;

  async function handleQuickWeeklyAdd(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg('');
    setBanner('');

    const itemTitle = quickTitle.trim();
    const numAmount = Number(quickAmount);
    if (!itemTitle) {
      setErrorMsg(bi(language, 'Enter what you bought (e.g. Petrol, Book, Chalk).', 'أدخل ما اشتريته.'));
      return;
    }
    if (!Number.isFinite(numAmount) || numAmount <= 0) {
      setErrorMsg(bi(language, 'Enter a valid amount greater than zero.', 'أدخل مبلغاً صحيحاً.'));
      return;
    }
    const effectiveSessId = activeSession?.id || sessions[0]?.id || '';
    if (!effectiveSessId) {
      setErrorMsg(bi(language, 'Create an Academic Session first in Settings.', 'يرجى إنشاء عام دراسي أولاً.'));
      return;
    }

    const effectiveDate =
      todayIso >= weekStart && todayIso <= weekEnd ? todayIso : weekStart;

    setQuickSaving(true);
    try {
      if (expenseCategories.length === 0) {
        await ensureDefaultExpenseCategories();
      }
      const chosenCat =
        expenseCategories.find((c) => c.name.toLowerCase().includes('misc')) ||
        expenseCategories[0] || { id: 'expcat_general', name: 'General Purchase' };

      await recordExpense({
        title: itemTitle,
        categoryId: chosenCat.id,
        categoryName: chosenCat.name,
        description: '',
        amount: numAmount,
        expenseDate: effectiveDate,
        academicSessionId: effectiveSessId,
        term: activeTerm,
        paymentMethod: PaymentMethod.CASH,
        feeBucket: quickFeeBucket,
        vendorName: 'Direct Purchase',
        attachmentName: '',
        attachmentReference: '',
      });

      setQuickTitle('');
      setQuickAmount('');
      setBanner(
        bi(
          language,
          `Added "${itemTitle}" (${formatCurrency(numAmount, currency)}) to ${weekLabel}.`,
          `تم تسجيل "${itemTitle}" (${formatCurrency(numAmount, currency)}) في ${weekLabel}.`
        )
      );
      quickItemRef.current?.focus();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to save weekly expense.');
    } finally {
      setQuickSaving(false);
    }
  }

  async function openNewWeeklyExpense() {
    if (expenseCategories.length === 0) {
      await ensureDefaultExpenseCategories();
    }
    const defaultDate = todayIso >= weekStart && todayIso <= weekEnd ? todayIso : weekStart;
    setEditingExpense(null);
    setTitle('');
    setCategoryId(expenseCategories[0]?.id || 'expcat_1');
    setFeeBucket(quickFeeBucket);
    setDescription('');
    setAmount('');
    setExpenseDate(defaultDate);
    setSessionId(activeSession?.id || sessions[0]?.id || '');
    setTerm(activeTerm);
    setPaymentMethod(PaymentMethod.CASH);
    setVendorName('');
    setAttachmentName('');
    setAttachmentReference('');
    setEditReason('');
    setShowExpenseModal(true);
  }

  function openEditWeeklyExpense(exp: ExpenseRecord) {
    setEditingExpense(exp);
    setTitle(exp.title);
    setCategoryId(exp.categoryId);
    setFeeBucket(getExpenseFeeBucket(exp));
    setDescription(exp.description);
    setAmount(String(exp.amount));
    setExpenseDate(exp.expenseDate);
    setSessionId(exp.academicSessionId);
    setTerm(exp.term);
    setPaymentMethod(exp.paymentMethod);
    setVendorName(exp.vendorName);
    setAttachmentName(exp.attachmentName);
    setAttachmentReference(exp.attachmentReference);
    setEditReason('');
    setShowExpenseModal(true);
  }

  async function handleSaveExpense(e: React.FormEvent) {
    e.preventDefault();
    const cat = expenseCategories.find((c) => c.id === categoryId) || expenseCategories[0];
    const effectiveSessId = sessionId || activeSession?.id || sessions[0]?.id || '';
    if (!cat || !effectiveSessId) return;

    setSaving(true);
    try {
      if (editingExpense) {
        await updateExpense(editingExpense, {
          title,
          categoryId: cat.id,
          categoryName: cat.name,
          description,
          amount: Number(amount),
          expenseDate,
          academicSessionId: effectiveSessId,
          term,
          paymentMethod,
          feeBucket,
          vendorName: vendorName.trim() || 'Direct Purchase',
          attachmentName,
          attachmentReference,
          editReason: editReason.trim() || 'Weekly expense adjustment',
        });
      } else {
        await recordExpense({
          title,
          categoryId: cat.id,
          categoryName: cat.name,
          description,
          amount: Number(amount),
          expenseDate,
          academicSessionId: effectiveSessId,
          term,
          paymentMethod,
          feeBucket,
          vendorName: vendorName.trim() || 'Direct Purchase',
          attachmentName,
          attachmentReference,
        });
      }
      setWeekStart(getWeekStartMonday(expenseDate));
      setShowExpenseModal(false);
    } finally {
      setSaving(false);
    }
  }

  function handleExport(type: 'excel' | 'pdf') {
    const columns = [
      'Date',
      'Item Bought',
      'Fee Account',
      'Category',
      'Recipient / Vendor',
      'Method',
      'Amount Spent',
    ];
    if (type === 'excel') {
      exportTableToExcel({
        sheetName: `Weekly ${weekStart}`,
        columns,
        rows: weekExpenses.map((e) => [
          e.expenseDate,
          `${e.title}${e.description ? ` — ${e.description}` : ''}`,
          getExpenseBucketDisplayName(getExpenseFeeBucket(e)),
          e.categoryName,
          e.vendorName,
          e.paymentMethod,
          e.amount,
        ]),
        filename: `weekly-expenses-${weekStart}-to-${weekEnd}.xlsx`,
      });
    } else {
      exportTableToPdf({
        title: `Weekly Expenses — ${weekLabel}`,
        subtitle: `Week: ${weekStart} to ${weekEnd} · ${weekExpenses.length} entries`,
        schoolName: settings.schoolName,
        columns,
        rows: weekExpenses.map((e) => [
          e.expenseDate,
          `${e.title}${e.description ? ` — ${e.description}` : ''}`,
          getExpenseBucketDisplayName(getExpenseFeeBucket(e)),
          e.categoryName,
          e.vendorName,
          e.paymentMethod,
          formatCurrency(e.amount, currency),
        ]),
        summaryLines: [
          `Total Weekly Expenses (${weekLabel}): ${formatCurrency(totalWeekExpenses, currency)}`,
        ],
        filename: `weekly-expenses-${weekStart}-to-${weekEnd}.pdf`,
      });
    }
  }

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

      {/* Header & Week Navigator */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              {bi(language, 'Weekly Expenses', 'المصروفات الأسبوعية')} · {weekLabel}
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              {bi(
                language,
                'Enter each thing you buy weekly and its amount — summed up automatically per item and per week.',
                'أدخل كل ما تشتريه أسبوعياً والمبلغ — يتم الجمع تلقائياً لكل بند ولكل أسبوع.'
              )}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => handleExport('excel')}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              Excel
            </button>
            <button
              type="button"
              onClick={() => handleExport('pdf')}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              PDF
            </button>
            {canManageExpenses && (
              <button
                type="button"
                onClick={openNewWeeklyExpense}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#0F294A] rounded-lg hover:bg-[#163864] cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                {bi(language, 'Detailed Voucher', 'نموذج مفصل')}
              </button>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-slate-100">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setWeekStart((w) => shiftWeekMonday(w, -1))}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer"
            >
              <ChevronLeft className="w-3.5 h-3.5" />
              {bi(language, 'Prev Week', 'الأسبوع السابق')}
            </button>
            <button
              type="button"
              onClick={() => setWeekStart(getWeekStartMonday(todayIso))}
              className="px-3 py-1.5 text-xs font-semibold text-[#0F294A] bg-slate-100 border border-slate-300 rounded-lg hover:bg-slate-200 cursor-pointer"
            >
              {bi(language, 'This Week', 'هذا الأسبوع')}
            </button>
            <button
              type="button"
              onClick={() => setWeekStart((w) => shiftWeekMonday(w, 1))}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer"
            >
              {bi(language, 'Next Week', 'الأسبوع التالي')}
              <ChevronRight className="w-3.5 h-3.5" />
            </button>

            <div className="inline-flex items-center gap-1.5 px-2.5 py-1 bg-white border border-slate-300 rounded-lg">
              <Calendar className="w-3.5 h-3.5 text-slate-500" />
              <input
                type="date"
                aria-label="Jump to week containing date"
                value={weekStart}
                onChange={(e) => {
                  if (e.target.value) setWeekStart(getWeekStartMonday(e.target.value));
                }}
                className="text-xs text-slate-800 focus:outline-none"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {recordedWeeks.length > 0 && (
              <select
                aria-label="Recorded Weeks"
                value={recordedWeeks.some((w) => w.start === weekStart) ? weekStart : ''}
                onChange={(e) => {
                  if (e.target.value) setWeekStart(e.target.value);
                }}
                className="px-3 py-1.5 text-xs bg-white border border-slate-300 rounded-lg"
              >
                <option value="">
                  {bi(language, 'Jump to recorded week...', 'انتقل لأسبوع مسجل...')}
                </option>
                {recordedWeeks.map((w) => (
                  <option key={w.start} value={w.start}>
                    {formatWeekRangeLabel(w.start)} ({w.count} · {formatCurrency(w.total, currency)})
                  </option>
                ))}
              </select>
            )}

            <select
              aria-label="Filter by Fee Account"
              value={bucketFilter}
              onChange={(e) => setBucketFilter(e.target.value as 'ALL' | ExpenseFeeBucket)}
              className="px-3 py-1.5 text-xs bg-white border border-slate-300 rounded-lg"
            >
              <option value="ALL">{bi(language, 'All Fee Accounts', 'كل حسابات الرسوم')}</option>
              <option value="General">{bi(language, 'School Fees', 'الرسوم المدرسية')}</option>
              <option value="Examination Fees">{bi(language, 'Examination Fees', 'رسوم الامتحان')}</option>
              <option value="Computer Fee">{bi(language, 'Computer Fee', 'رسوم الحاسوب')}</option>
            </select>

            <select
              aria-label="Filter by Expense Category"
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              className="px-3 py-1.5 text-xs bg-white border border-slate-300 rounded-lg"
            >
              <option value="">{bi(language, 'All Categories', 'كل الفئات')}</option>
              {expenseCategories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>

      {/* Quick 2-Input Weekly Entry Form */}
      {canManageExpenses && (
        <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-semibold text-slate-800">
              {bi(language, `Quick Add to Week (${weekLabel})`, `إضافة سريعة لأسبوع ${weekLabel}`)}
            </span>
            <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg">
              {BUCKET_OPTIONS.map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => setQuickFeeBucket(opt.value)}
                  className={`px-2.5 py-1 text-[11px] font-semibold rounded-md whitespace-nowrap cursor-pointer ${
                    quickFeeBucket === opt.value
                      ? opt.value === 'Examination Fees'
                        ? 'bg-blue-700 text-white'
                        : opt.value === 'Computer Fee'
                          ? 'bg-teal-700 text-white'
                          : 'bg-[#0F294A] text-white'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {bi(language, opt.labelEn, opt.labelAr)}
                </button>
              ))}
            </div>
          </div>

          <form onSubmit={handleQuickWeeklyAdd} className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
            <div className="md:col-span-6">
              <label className="block text-xs font-medium text-slate-700 mb-1">
                {bi(language, '1. What Did You Buy', '1. ما الذي اشتريته')}
              </label>
              <input
                ref={quickItemRef}
                type="text"
                dir="auto"
                maxLength={120}
                value={quickTitle}
                onChange={(e) => setQuickTitle(e.target.value)}
                placeholder={bi(language, 'e.g. Petrol, Book, Water, Exam Printing...', 'مثال: بنزين، كتاب، مياه...')}
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
              />
            </div>
            <div className="md:col-span-3">
              <label className="block text-xs font-medium text-slate-700 mb-1">
                {bi(language, '2. Amount', '2. المبلغ')} ({currency})
              </label>
              <input
                type="number"
                min="1"
                step="any"
                value={quickAmount}
                onChange={(e) => setQuickAmount(e.target.value)}
                placeholder="0"
                className="w-full px-3 py-2 text-xs font-mono tabular-nums border border-slate-300 rounded-lg bg-white"
              />
            </div>
            <div className="md:col-span-3">
              <button
                type="submit"
                disabled={quickSaving}
                className="w-full inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#0F294A] rounded-lg hover:bg-[#163864] disabled:opacity-60 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                {quickSaving
                  ? bi(language, 'Adding...', 'جاري الإضافة...')
                  : bi(language, 'Add to Week', 'إضافة للأسبوع')}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* KPI Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs text-slate-500">
            {bi(language, 'Week Total Spent', 'إجمالي مصروفات الأسبوع')}
          </p>
          <p className="text-xl font-bold font-mono tabular-nums text-red-600 mt-1">
            {formatCurrency(totalWeekExpenses, currency)}
          </p>
          <p className="text-[11px] text-slate-500 mt-1">{weekLabel}</p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs text-slate-500">
            {bi(language, 'Items Bought This Week', 'البنود المشتراة هذا الأسبوع')}
          </p>
          <p className="text-xl font-bold font-mono tabular-nums text-slate-900 mt-1">
            {weeklyItemized.length}
          </p>
          <p className="text-[11px] text-slate-500 mt-1">
            {weekExpenses.length} {bi(language, 'total entries', 'إدخالات')}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs text-slate-500">
            {bi(language, 'Exam & Computer Expenses', 'مصروفات الامتحان والحاسوب')}
          </p>
          <p className="text-sm font-bold font-mono tabular-nums text-blue-800 mt-1">
            Exam: {formatCurrency(weekBucketTotals.examFees, currency)}
          </p>
          <p className="text-xs font-mono tabular-nums text-teal-800 mt-0.5">
            Comp: {formatCurrency(weekBucketTotals.computerFees, currency)}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs text-slate-500">
            {bi(language, 'Highest Item This Week', 'أعلى بند هذا الأسبوع')}
          </p>
          <p dir="auto" className="text-sm font-bold text-slate-900 mt-1 truncate">
            {topItem ? topItem.itemName : '—'}
          </p>
          <p className="text-[11px] font-mono text-red-600 mt-1">
            {topItem ? formatCurrency(topItem.total, currency) : formatCurrency(0, currency)}
          </p>
        </div>
      </div>

      {/* Live Per-Payment Calculation for Selected Week */}
      <FeeBucketBreakdown
        expenses={weekExpenses}
        schoolFeesCollected={termRevenue.schoolFees}
        examFeesCollected={termRevenue.examFees}
        computerFeesCollected={termRevenue.computerFees}
        currency={currency}
        language={language}
        periodLabel={weekLabel}
        canManageExpenses={canManageExpenses}
        onAddExpense={(bucket) => {
          setQuickFeeBucket(bucket);
          setTimeout(() => quickItemRef.current?.focus(), 50);
        }}
      />

      {/* Per-Item Weekly Summation */}
      {weeklyItemized.length > 0 && (
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <h3 className="text-xs font-semibold text-slate-700 mb-3">
            {bi(language, 'Weekly Spending Per Item (Summed)', 'إجمالي مصروفات الأسبوع لكل بند')}
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            {weeklyItemized.map((item) => (
              <div
                key={item.itemKey}
                className="flex items-center justify-between p-3 bg-slate-50 border border-slate-200 rounded-lg text-xs"
              >
                <div className="min-w-0 pr-2">
                  <p dir="auto" className="font-semibold text-slate-900 truncate">
                    {item.itemName}
                  </p>
                  <p className="text-[11px] text-slate-500">{item.count} entries</p>
                </div>
                <span className="font-mono font-bold text-red-600 tabular-nums shrink-0">
                  {formatCurrency(item.total, currency)}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Weekly Register Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-2">
          <span className="text-xs font-medium text-slate-600">
            {bi(
              language,
              `Showing ${weekExpenses.length} expense(s) in week ${weekLabel}`,
              `عرض ${weekExpenses.length} مصروف في أسبوع ${weekLabel}`
            )}
          </span>
          <span className="text-sm font-bold font-mono tabular-nums text-red-600">
            {bi(language, 'Week Total', 'إجمالي الأسبوع')}: {formatCurrency(totalWeekExpenses, currency)}
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
              <tr>
                <th className="py-3 px-4 font-medium">Date</th>
                <th className="py-3 px-4 font-medium">Item Bought</th>
                <th className="py-3 px-4 font-medium">Fee Account</th>
                <th className="py-3 px-4 font-medium">Category</th>
                <th className="py-3 px-4 font-medium">Method</th>
                <th className="py-3 px-4 font-medium">Recorded By</th>
                <th className="py-3 px-4 font-medium text-right">Amount Spent</th>
                {(canManageExpenses || canManageSettings) && (
                  <th className="py-3 px-4 font-medium text-right">Actions</th>
                )}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {weekExpenses.length === 0 ? (
                <tr>
                  <td
                    colSpan={canManageExpenses || canManageSettings ? 8 : 7}
                    className="py-10 text-center text-slate-500"
                  >
                    {bi(
                      language,
                      `No expenses recorded during ${weekLabel}. Enter what you bought and the amount above.`,
                      `لا توجد مصروفات مسجلة خلال ${weekLabel}.`
                    )}
                  </td>
                </tr>
              ) : (
                weekExpenses.map((e) => {
                  const bucket = getExpenseFeeBucket(e);
                  return (
                    <tr key={e.id} className="hover:bg-slate-50">
                      <td className="py-3 px-4 font-mono tabular-nums text-slate-700 whitespace-nowrap">
                        {e.expenseDate}
                      </td>
                      <td className="py-3 px-4 max-w-xs">
                        <div dir="auto" className="font-semibold text-slate-900">
                          {e.title}
                        </div>
                        {e.description && (
                          <div dir="auto" className="text-[11px] text-slate-500 truncate">
                            {e.description}
                          </div>
                        )}
                        {e.attachmentName && (
                          <div className="inline-flex items-center gap-1 text-[10px] font-mono text-slate-500 mt-0.5">
                            <Paperclip className="w-3 h-3" />
                            {e.attachmentName}
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <span
                          className={`text-[11px] font-semibold px-2 py-0.5 rounded-md ${
                            bucket === 'Examination Fees'
                              ? 'bg-blue-50 text-blue-800 border border-blue-200'
                              : bucket === 'Computer Fee'
                                ? 'bg-teal-50 text-teal-800 border border-teal-200'
                                : 'bg-slate-100 text-slate-700'
                          }`}
                        >
                          {getExpenseBucketDisplayName(bucket)}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-slate-700">{e.categoryName}</td>
                      <td className="py-3 px-4 text-slate-600">{e.paymentMethod}</td>
                      <td className="py-3 px-4 text-slate-600">{e.recordedByName}</td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold text-red-600">
                        {formatCurrency(e.amount, currency)}
                      </td>
                      {(canManageExpenses || canManageSettings) && (
                        <td className="py-3 px-4 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-2">
                            {canManageExpenses && (
                              <button
                                type="button"
                                onClick={() => openEditWeeklyExpense(e)}
                                className="p-1.5 text-slate-500 hover:text-slate-900 cursor-pointer"
                                title="Edit Expense"
                              >
                                <Edit2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                            {canManageSettings && (
                              <button
                                type="button"
                                onClick={() => void deleteExpense(e)}
                                className="p-1.5 text-slate-400 hover:text-red-600 cursor-pointer"
                                title="Delete Expense"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        </td>
                      )}
                    </tr>
                  );
                })
              )}
            </tbody>
            {weekExpenses.length > 0 && (
              <tfoot className="bg-slate-50 border-t border-slate-200 font-semibold">
                <tr>
                  <td colSpan={6} className="py-3 px-4 text-slate-900">
                    Total Weekly Expenses ({weekLabel})
                  </td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums text-red-600">
                    {formatCurrency(totalWeekExpenses, currency)}
                  </td>
                  {(canManageExpenses || canManageSettings) && <td />}
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      </div>

      {/* Record / Edit Weekly Expense Modal */}
      {showExpenseModal && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4 overflow-y-auto"
          onClick={() => setShowExpenseModal(false)}
        >
          <div
            className="bg-white border border-slate-200 rounded-xl w-full max-w-2xl overflow-hidden my-8"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-3 px-6 py-4 border-b border-slate-200">
              <div className="flex items-center gap-3 min-w-0">
                <button
                  type="button"
                  onClick={() => setShowExpenseModal(false)}
                  className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-[#0F294A] bg-slate-100 border border-slate-300 rounded-lg hover:bg-slate-200 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  {bi(language, 'Back', 'رجوع')}
                </button>
                <h3 className="text-base font-semibold text-slate-900 truncate">
                  {editingExpense
                    ? bi(language, 'Edit Weekly Expense', 'تعديل مصروف أسبوعي')
                    : bi(language, 'Record Weekly Expense', 'تسجيل مصروف أسبوعي')}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowExpenseModal(false)}
                className="p-1.5 text-slate-400 hover:text-slate-700 cursor-pointer shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveExpense} className="p-6 space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="md:col-span-2">
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Item / What Did You Buy
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={120}
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder="e.g. Petrol, Book, Exam Printing, or Computer Repair"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Deduct From Fee Account
                  </label>
                  <select
                    value={feeBucket}
                    onChange={(e) => setFeeBucket(e.target.value as ExpenseFeeBucket)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                  >
                    {BUCKET_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.labelEn}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Category</label>
                  <select
                    required
                    value={categoryId}
                    onChange={(e) => setCategoryId(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                  >
                    {expenseCategories.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Amount Spent ({currency})
                  </label>
                  <input
                    type="number"
                    min="1"
                    step="0.01"
                    required
                    value={amount}
                    onChange={(e) => setAmount(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Date in Week
                  </label>
                  <input
                    type="date"
                    required
                    value={expenseDate}
                    onChange={(e) => setExpenseDate(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Payment Method
                  </label>
                  <select
                    value={paymentMethod}
                    onChange={(e) => setPaymentMethod(e.target.value as PaymentMethod)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                  >
                    {Object.values(PaymentMethod).map((m) => (
                      <option key={m} value={m}>
                        {m}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Academic Session
                  </label>
                  <select
                    required
                    value={sessionId}
                    onChange={(e) => setSessionId(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                  >
                    {sessions.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Term</label>
                  <select
                    value={term}
                    onChange={(e) => {
                      const next = e.target.value as TermName;
                      setTerm(next);
                      void setActiveTerm(next);
                    }}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                  >
                    {Object.values(TermName).map((t) => (
                      <option key={t} value={t}>
                        {t}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Recipient / Vendor Name (Optional)
                  </label>
                  <input
                    type="text"
                    maxLength={120}
                    value={vendorName}
                    onChange={(e) => setVendorName(e.target.value)}
                    placeholder="Direct Purchase"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>

                <div className="md:col-span-2">
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Description (Optional)
                  </label>
                  <textarea
                    rows={2}
                    maxLength={400}
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Supporting Receipt / Document File
                  </label>
                  <input
                    ref={fileInputRef}
                    type="file"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (file) {
                        setAttachmentName(file.name);
                        if (!attachmentReference) {
                          setAttachmentReference(`DOC-${Date.now().toString(36).toUpperCase()}`);
                        }
                      }
                    }}
                    className="w-full text-xs text-slate-600 file:mr-3 file:py-1.5 file:px-3 file:rounded-lg file:border file:border-slate-300 file:bg-slate-50 file:text-xs file:font-medium"
                  />
                  {attachmentName && (
                    <div className="flex items-center justify-between gap-2 mt-1.5 px-2.5 py-1 bg-slate-50 border border-slate-200 rounded text-[11px] font-mono text-slate-700">
                      <span className="truncate">Attached: {attachmentName}</span>
                      <button
                        type="button"
                        onClick={() => {
                          setAttachmentName('');
                          if (fileInputRef.current) fileInputRef.current.value = '';
                        }}
                        className="inline-flex items-center gap-0.5 text-red-700 hover:text-red-900 font-sans font-semibold shrink-0 cursor-pointer"
                      >
                        <X className="w-3 h-3" />
                        Remove
                      </button>
                    </div>
                  )}
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Voucher / Invoice Reference
                  </label>
                  <input
                    type="text"
                    maxLength={200}
                    value={attachmentReference}
                    onChange={(e) => setAttachmentReference(e.target.value)}
                    placeholder="e.g. INV-2026-1204"
                    className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
                  />
                </div>

                {editingExpense && (
                  <div className="md:col-span-2">
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Edit Reason (Required for Audit Log)
                    </label>
                    <input
                      type="text"
                      required
                      minLength={3}
                      maxLength={200}
                      value={editReason}
                      onChange={(e) => setEditReason(e.target.value)}
                      placeholder="Explain why this expense is being modified..."
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                    />
                  </div>
                )}
              </div>

              <div className="flex justify-end gap-3 pt-4 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => setShowExpenseModal(false)}
                  className="px-4 py-2 text-xs font-medium text-slate-700 border border-slate-300 rounded-lg cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-4 py-2 text-xs font-semibold text-white bg-[#0F294A] rounded-lg hover:bg-[#163864] cursor-pointer"
                >
                  {saving ? 'Saving...' : editingExpense ? 'Update Expense' : 'Save Expense'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
