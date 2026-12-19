import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  CalendarDays,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Download,
  Edit2,
  Paperclip,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { useFinance } from '@/src/context/FinanceContext';
import {
  buildStudentLedgers,
  formatCurrency,
  formatMonthLabel,
  formatWeekRangeLabel,
  getExpenseBucketDisplayName,
  getExpenseFeeBucket,
  getWeekEndSunday,
  getWeekStartMonday,
  isActivePayment,
  isJss1Or2ClassName,
  shiftWeekMonday,
  summarizeExpensesByBucket,
  summarizeExpensesByItem,
  summarizePaymentsByCategory,
} from '@/src/lib/calculations';
import { FeeBucketBreakdown } from './FeeBucketBreakdown';
import { exportTableToExcel, exportTableToPdf } from '@/src/lib/exports';
import { bi } from '@/src/lib/i18n';
import {
  ExpenseFeeBucket,
  ExpenseRecord,
  PaymentMethod,
  StudentFeeStatus,
  TermName,
} from '@/src/types/finance';

type ViewTab = 'entries' | 'weekly' | 'monthly' | 'termly';
type PeriodScope = 'all' | 'week' | 'month' | 'term';

const BUCKET_OPTIONS: { value: ExpenseFeeBucket; labelEn: string; labelAr: string }[] = [
  { value: 'General', labelEn: 'School Fees', labelAr: 'الرسوم المدرسية' },
  { value: 'Examination Fees', labelEn: 'Examination Fees', labelAr: 'رسوم الامتحان' },
  { value: 'Computer Fee', labelEn: 'Computer Fee', labelAr: 'رسوم الحاسوب' },
];

export function ExpensesView({ onOpenWeekly }: { onOpenWeekly?: () => void }) {
  const {
    language,
    expenses,
    payments,
    students,
    hostelStudents,
    feeStructures,
    hostelFeeStructures,
    expenseCategories,
    sessions,
    settings,
    setActiveTerm,
    canManageExpenses,
    canManageSettings,
    ensureDefaultExpenseCategories,
    createExpenseCategory,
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
  const currency = settings.currencySymbol || '₦';

  // Quick 2-Input Weekly Expense Entry State
  const itemInputRef = useRef<HTMLInputElement | null>(null);
  const [quickTitle, setQuickTitle] = useState('');
  const [quickAmount, setQuickAmount] = useState('');
  const [selectedWeekStart, setSelectedWeekStart] = useState<string>(() =>
    getWeekStartMonday(todayIso)
  );
  const [quickDate, setQuickDate] = useState(todayIso);
  const [quickFeeBucket, setQuickFeeBucket] = useState<ExpenseFeeBucket>('General');
  const [quickCategoryId, setQuickCategoryId] = useState('');
  const [quickMethod, setQuickMethod] = useState<PaymentMethod>(PaymentMethod.CASH);
  const [quickVendor, setQuickVendor] = useState('');
  const [quickNotes, setQuickNotes] = useState('');
  const [showOptionalQuick, setShowOptionalQuick] = useState(false);
  const [quickSaving, setQuickSaving] = useState(false);
  const [banner, setBanner] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  // Tabs & Filters
  const [activeTab, setActiveTab] = useState<ViewTab>('weekly');
  const [periodScope, setPeriodScope] = useState<PeriodScope>('all');
  const [bucketFilter, setBucketFilter] = useState<'ALL' | ExpenseFeeBucket>('ALL');
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('');
  const [methodFilter, setMethodFilter] = useState<PaymentMethod | ''>('');

  // Modal State (Edit or Full Voucher)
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

  const [showCatModal, setShowCatModal] = useState(false);
  const [newCatName, setNewCatName] = useState('');
  const [newCatDesc, setNewCatDesc] = useState('');

  useEffect(() => {
    if (!editingExpense) {
      setTerm(activeTerm);
    }
  }, [activeTerm, editingExpense]);

  useEffect(() => {
    if (!quickCategoryId && expenseCategories.length > 0) {
      const misc =
        expenseCategories.find((c) => c.name.toLowerCase().includes('misc')) ||
        expenseCategories[0];
      setQuickCategoryId(misc.id);
    }
  }, [expenseCategories, quickCategoryId]);

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (e.key !== 'Escape') return;
      if (showCatModal) setShowCatModal(false);
      else if (showExpenseModal) setShowExpenseModal(false);
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [showCatModal, showExpenseModal]);

  const selectedWeekEnd = useMemo(
    () => getWeekEndSunday(selectedWeekStart),
    [selectedWeekStart]
  );
  const selectedMonthCode = selectedWeekStart.slice(0, 7);
  const effectiveSessionId = activeSession?.id || sessions[0]?.id || '';

  function selectWeek(weekMonday: string) {
    setSelectedWeekStart(weekMonday);
    const weekSun = getWeekEndSunday(weekMonday);
    if (todayIso >= weekMonday && todayIso <= weekSun) {
      setQuickDate(todayIso);
    } else {
      setQuickDate(weekMonday);
    }
  }

  // Automatic Live Sums: Weekly, Monthly, Termly & Bucket Totals
  const periodTotals = useMemo(() => {
    let weekTotal = 0;
    let weekCount = 0;
    let monthTotal = 0;
    let monthCount = 0;
    let termTotal = 0;
    let termCount = 0;
    const termExpenses: ExpenseRecord[] = [];

    expenses.forEach((e) => {
      if (e.expenseDate >= selectedWeekStart && e.expenseDate <= selectedWeekEnd) {
        weekTotal += e.amount;
        weekCount += 1;
      }
      if (e.expenseMonth === selectedMonthCode) {
        monthTotal += e.amount;
        monthCount += 1;
      }
      if (
        e.term === activeTerm &&
        (!effectiveSessionId || e.academicSessionId === effectiveSessionId)
      ) {
        termTotal += e.amount;
        termCount += 1;
        termExpenses.push(e);
      }
    });

    const termBuckets = summarizeExpensesByBucket(termExpenses);

    const termPayments = payments.filter(
      (p) =>
        isActivePayment(p) &&
        p.term === activeTerm &&
        (!effectiveSessionId || p.academicSessionId === effectiveSessionId)
    );
    const termRevenue = summarizePaymentsByCategory(termPayments);

    return {
      weekTotal,
      weekCount,
      monthTotal,
      monthCount,
      termTotal,
      termCount,
      termExpenses,
      termSchoolExpenses: termBuckets.general,
      termExamExpenses: termBuckets.examFees,
      termComputerExpenses: termBuckets.computerFees,
      termSchoolCollected: termRevenue.schoolFees,
      termExamCollected: termRevenue.examFees,
      termComputerCollected: termRevenue.computerFees,
    };
  }, [
    expenses,
    payments,
    selectedWeekStart,
    selectedWeekEnd,
    selectedMonthCode,
    activeTerm,
    effectiveSessionId,
  ]);

  const jssComputerHeadcount = useMemo(() => {
    const activeLedgers = buildStudentLedgers({
      students: students.filter((s) => s.status === 'Active'),
      feeStructures,
      payments,
      sessionId: effectiveSessionId,
      term: activeTerm,
      hostelStudents,
      hostelFeeStructures,
    }).filter(
      (l) =>
        l.status !== StudentFeeStatus.SCHOLARSHIP &&
        isJss1Or2ClassName(l.student.className)
    );
    const paidCount = activeLedgers.filter((l) => {
      const target = l.expectedComputerFees > 0 ? l.expectedComputerFees : 2000;
      return l.paidComputerFees >= target;
    }).length;
    return { paidCount, totalCount: activeLedgers.length };
  }, [students, hostelStudents, feeStructures, hostelFeeStructures, payments, effectiveSessionId, activeTerm]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return expenses
      .filter((e) => {
        if (
          periodScope === 'week' &&
          (e.expenseDate < selectedWeekStart || e.expenseDate > selectedWeekEnd)
        ) {
          return false;
        }
        if (periodScope === 'month' && e.expenseMonth !== selectedMonthCode) return false;
        if (
          periodScope === 'term' &&
          (e.term !== activeTerm ||
            (effectiveSessionId && e.academicSessionId !== effectiveSessionId))
        ) {
          return false;
        }
        if (bucketFilter !== 'ALL' && getExpenseFeeBucket(e) !== bucketFilter) return false;
        if (categoryFilter && e.categoryId !== categoryFilter) return false;
        if (methodFilter && e.paymentMethod !== methodFilter) return false;
        if (!q) return true;
        return (
          e.title.toLowerCase().includes(q) ||
          e.vendorName.toLowerCase().includes(q) ||
          e.categoryName.toLowerCase().includes(q) ||
          e.description.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => b.expenseDate.localeCompare(a.expenseDate));
  }, [
    expenses,
    periodScope,
    selectedWeekStart,
    selectedWeekEnd,
    selectedMonthCode,
    activeTerm,
    effectiveSessionId,
    bucketFilter,
    categoryFilter,
    methodFilter,
    search,
  ]);

  const totalFiltered = useMemo(
    () => filtered.reduce((s, e) => s + e.amount, 0),
    [filtered]
  );

  // Weekly Groups with Per-Item Summation inside each separate week
  const weeklyGroups = useMemo(() => {
    const map = new Map<
      string,
      { weekStart: string; label: string; rows: ExpenseRecord[]; total: number }
    >();
    filtered.forEach((e) => {
      const ws = getWeekStartMonday(e.expenseDate);
      const curr = map.get(ws) || {
        weekStart: ws,
        label: formatWeekRangeLabel(ws),
        rows: [],
        total: 0,
      };
      curr.rows.push(e);
      curr.total += e.amount;
      map.set(ws, curr);
    });
    return Array.from(map.values())
      .map((g) => ({
        ...g,
        count: g.rows.length,
        itemBreakdown: summarizeExpensesByItem(g.rows),
        bucketTotals: summarizeExpensesByBucket(g.rows),
      }))
      .sort((a, b) => b.weekStart.localeCompare(a.weekStart));
  }, [filtered]);

  const monthlyGroups = useMemo(() => {
    const map = new Map<
      string,
      { monthCode: string; label: string; count: number; items: string[]; total: number }
    >();
    filtered.forEach((e) => {
      const curr = map.get(e.expenseMonth) || {
        monthCode: e.expenseMonth,
        label: formatMonthLabel(e.expenseMonth),
        count: 0,
        items: [],
        total: 0,
      };
      curr.count += 1;
      curr.items.push(e.title);
      curr.total += e.amount;
      map.set(e.expenseMonth, curr);
    });
    return Array.from(map.values()).sort((a, b) => b.monthCode.localeCompare(a.monthCode));
  }, [filtered]);

  const termlyGroups = useMemo(() => {
    const map = new Map<
      string,
      { key: string; sessionName: string; term: TermName; count: number; items: string[]; total: number }
    >();
    filtered.forEach((e) => {
      const sessName =
        sessions.find((s) => s.id === e.academicSessionId)?.name || 'Active Session';
      const key = `${e.academicSessionId}__${e.term}`;
      const curr = map.get(key) || {
        key,
        sessionName: sessName,
        term: e.term,
        count: 0,
        items: [],
        total: 0,
      };
      curr.count += 1;
      curr.items.push(e.title);
      curr.total += e.amount;
      map.set(key, curr);
    });
    return Array.from(map.values());
  }, [filtered, sessions]);

  // End-of-Term Per-Item True Summation across all weeks in the filtered set
  const endOfTermItemTotals = useMemo(() => summarizeExpensesByItem(filtered), [filtered]);
  const endOfTermWeeksOrder = useMemo(() => {
    const weeks = new Set<string>();
    filtered.forEach((e) => weeks.add(getWeekStartMonday(e.expenseDate)));
    return Array.from(weeks).sort((a, b) => a.localeCompare(b));
  }, [filtered]);

  async function handleQuickAddExpense(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg('');
    setBanner('');

    const itemTitle = quickTitle.trim();
    const numAmount = Number(quickAmount);
    if (!itemTitle) {
      setErrorMsg(
        bi(
          language,
          'Enter what you bought (for example: Petrol, Book, Chalk, Water).',
          'أدخل ما تم شراؤه (مثل: بنزين، كتاب، طباشير، مياه).'
        )
      );
      return;
    }
    if (!Number.isFinite(numAmount) || numAmount <= 0) {
      setErrorMsg(
        bi(language, 'Enter a valid amount greater than zero.', 'أدخل مبلغاً صحيحاً أكبر من الصفر.')
      );
      return;
    }
    const sessId = effectiveSessionId;
    if (!sessId) {
      setErrorMsg(
        bi(language, 'Please create an Academic Session first in Settings.', 'يرجى إنشاء عام دراسي أولاً.')
      );
      return;
    }

    const effectiveDate =
      quickDate >= selectedWeekStart && quickDate <= selectedWeekEnd
        ? quickDate
        : todayIso >= selectedWeekStart && todayIso <= selectedWeekEnd
          ? todayIso
          : selectedWeekStart;

    setQuickSaving(true);
    try {
      if (expenseCategories.length === 0) {
        await ensureDefaultExpenseCategories();
      }
      const chosenCat =
        expenseCategories.find((c) => c.id === quickCategoryId) ||
        expenseCategories[0] || {
          id: 'expcat_general',
          name: 'General Purchase',
        };

      await recordExpense({
        title: itemTitle,
        categoryId: chosenCat.id,
        categoryName: chosenCat.name,
        description: quickNotes.trim(),
        amount: numAmount,
        expenseDate: effectiveDate,
        academicSessionId: sessId,
        term: activeTerm,
        paymentMethod: quickMethod,
        feeBucket: quickFeeBucket,
        vendorName: quickVendor.trim() || 'Direct Purchase',
        attachmentName: '',
        attachmentReference: '',
      });

      setQuickTitle('');
      setQuickAmount('');
      setQuickVendor('');
      setQuickNotes('');
      const bucketNote = ` · Deducted from ${getExpenseBucketDisplayName(quickFeeBucket)}`;
      setBanner(
        bi(
          language,
          `Added "${itemTitle}" (${formatCurrency(numAmount, currency)}) to Week ${formatWeekRangeLabel(selectedWeekStart)}${bucketNote}.`,
          `تم تسجيل "${itemTitle}" (${formatCurrency(numAmount, currency)}) في أسبوع ${formatWeekRangeLabel(selectedWeekStart)}.`
        )
      );
      itemInputRef.current?.focus();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to save expense.');
    } finally {
      setQuickSaving(false);
    }
  }

  async function openNewExpense() {
    if (expenseCategories.length === 0) {
      await ensureDefaultExpenseCategories();
    }
    const defaultDate =
      todayIso >= selectedWeekStart && todayIso <= selectedWeekEnd
        ? todayIso
        : selectedWeekStart;
    setEditingExpense(null);
    setTitle('');
    setCategoryId(expenseCategories[0]?.id || 'expcat_1');
    setFeeBucket(quickFeeBucket);
    setDescription('');
    setAmount('');
    setExpenseDate(defaultDate);
    setSessionId(effectiveSessionId);
    setTerm(activeTerm);
    setPaymentMethod(PaymentMethod.CASH);
    setVendorName('');
    setAttachmentName('');
    setAttachmentReference('');
    setEditReason('');
    setShowExpenseModal(true);
  }

  function openEditExpense(exp: ExpenseRecord) {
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
    const cat =
      expenseCategories.find((c) => c.id === categoryId) ||
      expenseCategories[0] || {
        id: categoryId || 'expcat_general',
        name: 'General Purchase',
      };
    const effectiveSessId = sessionId || effectiveSessionId;
    if (!effectiveSessId) return;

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
          editReason: editReason.trim() || 'Expense adjustment',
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
      setShowExpenseModal(false);
    } finally {
      setSaving(false);
    }
  }

  async function handleCreateCategory(e: React.FormEvent) {
    e.preventDefault();
    if (!newCatName.trim()) return;
    const createdId = await createExpenseCategory(newCatName.trim(), newCatDesc.trim());
    setQuickCategoryId(createdId);
    setNewCatName('');
    setNewCatDesc('');
    setShowCatModal(false);
  }

  function handleExport(type: 'excel' | 'pdf') {
    if (activeTab === 'weekly') {
      const cols = ['Week (Mon–Sun)', 'Items Bought (Summed Per Item)', 'Entries', 'Weekly Total'];
      const rowsRaw = weeklyGroups.map((g) => [
        g.label,
        g.itemBreakdown.map((ib) => `${ib.itemName}: ${formatCurrency(ib.total, currency)}`).join(', '),
        g.count,
        g.total,
      ]);
      const rowsDisp = weeklyGroups.map((g) => [
        g.label,
        g.itemBreakdown.map((ib) => `${ib.itemName}: ${formatCurrency(ib.total, currency)}`).join(', '),
        g.count,
        formatCurrency(g.total, currency),
      ]);
      if (type === 'excel') {
        exportTableToExcel({
          sheetName: 'Weekly Expenses',
          columns: cols,
          rows: rowsRaw,
          filename: 'weekly-expense-summary.xlsx',
        });
      } else {
        exportTableToPdf({
          title: 'Weekly Expense Summary (Per-Item Breakdown)',
          subtitle: `${weeklyGroups.length} weeks · Total: ${formatCurrency(totalFiltered, currency)}`,
          schoolName: settings.schoolName,
          columns: cols,
          rows: rowsDisp,
          summaryLines: [`Grand Total: ${formatCurrency(totalFiltered, currency)}`],
          filename: 'weekly-expense-summary.pdf',
        });
      }
      return;
    }

    if (activeTab === 'monthly') {
      const cols = ['Month', 'Items Count', 'Expenses Bought', 'Monthly Total'];
      if (type === 'excel') {
        exportTableToExcel({
          sheetName: 'Monthly Expenses',
          columns: cols,
          rows: monthlyGroups.map((g) => [g.label, g.count, g.items.join(', '), g.total]),
          filename: 'monthly-expense-summary.xlsx',
        });
      } else {
        exportTableToPdf({
          title: 'Monthly Expense Summary',
          subtitle: `${monthlyGroups.length} months · Total: ${formatCurrency(totalFiltered, currency)}`,
          schoolName: settings.schoolName,
          columns: cols,
          rows: monthlyGroups.map((g) => [
            g.label,
            g.count,
            g.items.join(', '),
            formatCurrency(g.total, currency),
          ]),
          summaryLines: [`Grand Total: ${formatCurrency(totalFiltered, currency)}`],
          filename: 'monthly-expense-summary.pdf',
        });
      }
      return;
    }

    if (activeTab === 'termly') {
      const cols = ['Item Bought', 'Times Bought', 'Weekly Breakdown', 'End-of-Term Total'];
      if (type === 'excel') {
        exportTableToExcel({
          sheetName: 'End of Term Items',
          columns: cols,
          rows: endOfTermItemTotals.map((it) => [
            it.itemName,
            it.count,
            endOfTermWeeksOrder
              .filter((wk) => it.weekTotals[wk])
              .map((wk) => `${formatWeekRangeLabel(wk)}: ${formatCurrency(it.weekTotals[wk], currency)}`)
              .join(' | '),
            it.total,
          ]),
          filename: 'termly-itemized-expenses.xlsx',
        });
      } else {
        exportTableToPdf({
          title: 'End-of-Term Itemized Expense Summary',
          subtitle: `${endOfTermItemTotals.length} items · Total: ${formatCurrency(totalFiltered, currency)}`,
          schoolName: settings.schoolName,
          columns: cols,
          rows: endOfTermItemTotals.map((it) => [
            it.itemName,
            it.count,
            endOfTermWeeksOrder
              .filter((wk) => it.weekTotals[wk])
              .map((wk) => `${formatWeekRangeLabel(wk)}: ${formatCurrency(it.weekTotals[wk], currency)}`)
              .join(' | '),
            formatCurrency(it.total, currency),
          ]),
          summaryLines: [`Grand Total: ${formatCurrency(totalFiltered, currency)}`],
          filename: 'termly-itemized-expenses.pdf',
        });
      }
      return;
    }

    // All Entries export
    const cols = ['Date', 'Item / Expense', 'Fee Account', 'Category', 'Method', 'Term', 'Amount'];
    if (type === 'excel') {
      exportTableToExcel({
        sheetName: 'Expense Entries',
        columns: cols,
        rows: filtered.map((e) => [
          e.expenseDate,
          e.title,
          getExpenseBucketDisplayName(getExpenseFeeBucket(e)),
          e.categoryName,
          e.paymentMethod,
          e.term,
          e.amount,
        ]),
        filename: 'expense-entries.xlsx',
      });
    } else {
      exportTableToPdf({
        title: 'Expense Entries Register',
        subtitle: `${filtered.length} entries · Total: ${formatCurrency(totalFiltered, currency)}`,
        schoolName: settings.schoolName,
        columns: cols,
        rows: filtered.map((e) => [
          e.expenseDate,
          e.title,
          getExpenseBucketDisplayName(getExpenseFeeBucket(e)),
          e.categoryName,
          e.paymentMethod,
          e.term,
          formatCurrency(e.amount, currency),
        ]),
        summaryLines: [`Total Spent: ${formatCurrency(totalFiltered, currency)}`],
        filename: 'expense-entries.pdf',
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

      {/* Quick 2-Input Weekly Expense Entry */}
      {canManageExpenses && (
        <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                {bi(language, 'Add Weekly Expense (2 Quick Inputs)', 'إضافة مصروف أسبوعي')}
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                {bi(
                  language,
                  'Just enter what you bought and the amount for the week — each item is summed up weekly and across the full term.',
                  'أدخل فقط ما اشتريته والمبلغ للأسبوع — يتم جمع كل بند أسبوعياً وبنهاية الفصل تلقائياً.'
                )}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setShowCatModal(true)}
                className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-slate-700 border border-slate-300 rounded-lg hover:bg-slate-50 whitespace-nowrap cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                {bi(language, 'Add Category', 'إضافة فئة')}
              </button>
              <button
                type="button"
                onClick={openNewExpense}
                className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-slate-700 border border-slate-300 rounded-lg hover:bg-slate-50 whitespace-nowrap cursor-pointer"
              >
                {bi(language, 'Full Voucher Form', 'نموذج مفصل')}
              </button>
            </div>
          </div>

          {/* Week Switcher & Fee Account Selector */}
          <div className="flex flex-wrap items-center justify-between gap-3 p-3 bg-slate-50 border border-slate-200 rounded-xl">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => selectWeek(shiftWeekMonday(selectedWeekStart, -1))}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-100 cursor-pointer"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
                {bi(language, 'Prev Week', 'السابق')}
              </button>
              <span className="px-3 py-1.5 text-xs font-semibold text-[#0F294A] bg-white border border-slate-200 rounded-lg">
                {bi(language, 'Week', 'الأسبوع')}: {formatWeekRangeLabel(selectedWeekStart)}
              </span>
              <button
                type="button"
                onClick={() => selectWeek(shiftWeekMonday(selectedWeekStart, 1))}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-100 cursor-pointer"
              >
                {bi(language, 'Next Week', 'التالي')}
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => selectWeek(getWeekStartMonday(todayIso))}
                className="px-2.5 py-1.5 text-xs font-semibold text-[#0F294A] hover:underline cursor-pointer"
              >
                {bi(language, 'This Week', 'هذا الأسبوع')}
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-1 p-1 bg-white border border-slate-200 rounded-lg">
              {BUCKET_OPTIONS.map((opt) => {
                const active = quickFeeBucket === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => setQuickFeeBucket(opt.value)}
                    className={`px-2.5 py-1 text-[11px] font-semibold rounded-md whitespace-nowrap cursor-pointer transition-colors ${
                      active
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
                );
              })}
            </div>
          </div>

          <form onSubmit={handleQuickAddExpense} className="space-y-3">
            {/* Clean 2 Inputs + Submit */}
            <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
              <div className="md:col-span-6">
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  {bi(language, '1. What Did You Buy', '1. ما الذي اشتريته')}
                </label>
                <input
                  ref={itemInputRef}
                  type="text"
                  dir="auto"
                  maxLength={120}
                  value={quickTitle}
                  onChange={(e) => setQuickTitle(e.target.value)}
                  placeholder={bi(
                    language,
                    'e.g. Petrol, Book, Chalk, Water, Exam Papers, Keyboard...',
                    'مثال: بنزين، كتاب، طباشير، مياه، أوراق امتحان...'
                  )}
                  className="w-full px-3 py-2.5 text-sm border border-slate-300 rounded-lg bg-white"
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
                  className="w-full px-3 py-2.5 text-sm font-mono tabular-nums border border-slate-300 rounded-lg bg-white"
                />
              </div>

              <div className="md:col-span-3">
                <button
                  type="submit"
                  disabled={quickSaving}
                  className="w-full inline-flex items-center justify-center gap-1.5 px-4 py-2.5 text-xs font-semibold text-white bg-[#0F294A] rounded-lg hover:bg-[#163864] disabled:opacity-60 whitespace-nowrap cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  {quickSaving
                    ? bi(language, 'Adding...', 'جاري الإضافة...')
                    : bi(language, 'Add Weekly Expense', 'إضافة مصروف الأسبوع')}
                </button>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-xs">
              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={() => setShowOptionalQuick((v) => !v)}
                  className="text-xs font-medium text-[#0F294A] hover:underline cursor-pointer"
                >
                  {showOptionalQuick
                    ? bi(language, 'Hide Extra Options', 'إخفاء الخيارات الإضافية')
                    : bi(
                        language,
                        '+ Method / Category / Specific Date / Note (Optional)',
                        '+ طريقة الدفع / الفئة / التاريخ / ملاحظة (اختياري)'
                      )}
                </button>
                <span className="text-slate-400">·</span>
                <span className="text-slate-500">
                  {bi(language, 'Recording under', 'التسجيل في')}:{' '}
                  <strong className="text-slate-800">{activeTerm}</strong>
                </span>
              </div>
            </div>

            {showOptionalQuick && (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 pt-2 border-t border-slate-100">
                <div>
                  <label className="block text-[11px] font-medium text-slate-600 mb-1">
                    {bi(language, 'Specific Date', 'التاريخ')}
                  </label>
                  <input
                    type="date"
                    value={quickDate}
                    onChange={(e) => {
                      const val = e.target.value;
                      setQuickDate(val);
                      if (val) setSelectedWeekStart(getWeekStartMonday(val));
                    }}
                    className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-lg bg-white"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-slate-600 mb-1">
                    {bi(language, 'Payment Method', 'طريقة الدفع')}
                  </label>
                  <select
                    value={quickMethod}
                    onChange={(e) => setQuickMethod(e.target.value as PaymentMethod)}
                    className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                  >
                    {Object.values(PaymentMethod).map((m) => (
                      <option key={m} value={m}>
                        {m}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-slate-600 mb-1">
                    {bi(language, 'Category (Optional)', 'الفئة (اختياري)')}
                  </label>
                  <select
                    value={quickCategoryId}
                    onChange={(e) => setQuickCategoryId(e.target.value)}
                    className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                  >
                    {expenseCategories.length === 0 ? (
                      <option value="">General Purchase</option>
                    ) : (
                      expenseCategories.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name}
                        </option>
                      ))
                    )}
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-slate-600 mb-1">
                    {bi(language, 'Paid To / Vendor', 'المستلم / البائع')}
                  </label>
                  <input
                    type="text"
                    maxLength={120}
                    value={quickVendor}
                    onChange={(e) => setQuickVendor(e.target.value)}
                    placeholder="Direct Purchase"
                    className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-slate-600 mb-1">
                    {bi(language, 'Note (Optional)', 'ملاحظة (اختياري)')}
                  </label>
                  <input
                    type="text"
                    maxLength={300}
                    value={quickNotes}
                    onChange={(e) => setQuickNotes(e.target.value)}
                    placeholder="Quantity or detail..."
                    className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                  />
                </div>
              </div>
            )}
          </form>
        </div>
      )}

      {/* Dedicated Spaces: School Fees, Examination Fees & Computer Fee with Weekly Itemized Breakdown */}
      <FeeBucketBreakdown
        expenses={periodTotals.termExpenses}
        totalAllExpensesCount={expenses.length}
        schoolFeesCollected={periodTotals.termSchoolCollected}
        examFeesCollected={periodTotals.termExamCollected}
        computerFeesCollected={periodTotals.termComputerCollected}
        currency={currency}
        language={language}
        periodLabel={activeTerm}
        canManageExpenses={canManageExpenses}
        onAddExpense={(bucket) => {
          setQuickFeeBucket(bucket);
          setBucketFilter(bucket);
          setTimeout(() => itemInputRef.current?.focus(), 50);
        }}
        onShowAllPeriod={() => {
          setPeriodScope('all');
          setActiveTab('entries');
        }}
      />

      {/* 4-Card Summary Strip: Weekly, Exam Fee Expenses, Computer Fee Expenses, Termly Total */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <button
          type="button"
          onClick={() => {
            setPeriodScope((prev) => (prev === 'week' ? 'all' : 'week'));
            setActiveTab('weekly');
          }}
          className={`text-left bg-white rounded-xl p-5 border transition-colors cursor-pointer ${
            periodScope === 'week'
              ? 'border-[#0F294A] ring-1 ring-[#0F294A]'
              : 'border-slate-200 hover:border-slate-300'
          }`}
        >
          <p className="text-xs font-medium text-slate-500">
            {bi(language, 'Selected Week Total', 'إجمالي الأسبوع')} ·{' '}
            {formatWeekRangeLabel(selectedWeekStart)}
          </p>
          <p className="text-2xl font-bold font-mono tabular-nums text-red-600 mt-1.5">
            {formatCurrency(periodTotals.weekTotal, currency)}
          </p>
          <p className="text-xs text-slate-500 mt-1">
            {periodTotals.weekCount} {bi(language, 'item(s) in this week', 'بند في هذا الأسبوع')}
          </p>
        </button>

        <button
          type="button"
          onClick={() => {
            setBucketFilter((prev) =>
              prev === 'Examination Fees' ? 'ALL' : 'Examination Fees'
            );
            setActiveTab('entries');
          }}
          className={`text-left bg-white rounded-xl p-5 border transition-colors cursor-pointer ${
            bucketFilter === 'Examination Fees'
              ? 'border-blue-700 ring-1 ring-blue-700'
              : 'border-slate-200 hover:border-slate-300'
          }`}
        >
          <p className="text-xs font-medium text-blue-700">
            {bi(language, 'Exam Fee Expenses', 'مصروفات الامتحان')} · {activeTerm}
          </p>
          <p className="text-2xl font-bold font-mono tabular-nums text-blue-800 mt-1.5">
            {formatCurrency(periodTotals.termExamExpenses, currency)}
          </p>
          <p className="text-xs text-slate-500 mt-1">
            {bi(language, 'Net Exam Balance:', 'الصافي:')}{' '}
            <strong className="font-mono text-blue-800">
              {formatCurrency(periodTotals.termExamCollected - periodTotals.termExamExpenses, currency)}
            </strong>
          </p>
        </button>

        <button
          type="button"
          onClick={() => {
            setBucketFilter((prev) => (prev === 'Computer Fee' ? 'ALL' : 'Computer Fee'));
            setActiveTab('entries');
          }}
          className={`text-left bg-white rounded-xl p-5 border transition-colors cursor-pointer ${
            bucketFilter === 'Computer Fee'
              ? 'border-teal-700 ring-1 ring-teal-700'
              : 'border-slate-200 hover:border-slate-300'
          }`}
        >
          <p className="text-xs font-medium text-teal-700">
            {bi(language, 'Computer Fee Expenses', 'مصروفات الحاسوب')} · {activeTerm}
          </p>
          <p className="text-2xl font-bold font-mono tabular-nums text-teal-800 mt-1.5">
            {formatCurrency(periodTotals.termComputerExpenses, currency)}
          </p>
          <p className="text-xs text-slate-500 mt-1">
            {bi(language, 'Net Computer Balance:', 'الصافي:')}{' '}
            <strong className="font-mono text-teal-800">
              {formatCurrency(
                periodTotals.termComputerCollected - periodTotals.termComputerExpenses,
                currency
              )}
            </strong>
            {jssComputerHeadcount.totalCount > 0 && (
              <span className="ml-1.5 font-mono text-[11px] text-teal-700">
                ({jssComputerHeadcount.paidCount}/{jssComputerHeadcount.totalCount})
              </span>
            )}
          </p>
        </button>

        <button
          type="button"
          onClick={() => {
            setPeriodScope((prev) => (prev === 'term' ? 'all' : 'term'));
            setActiveTab('termly');
          }}
          className={`text-left bg-white rounded-xl p-5 border transition-colors cursor-pointer ${
            periodScope === 'term'
              ? 'border-[#0F294A] ring-1 ring-[#0F294A]'
              : 'border-slate-200 hover:border-slate-300'
          }`}
        >
          <p className="text-xs font-medium text-slate-500">
            {bi(language, 'Termly Total', 'إجمالي الفصل')} · {activeTerm}
          </p>
          <p className="text-2xl font-bold font-mono tabular-nums text-red-600 mt-1.5">
            {formatCurrency(periodTotals.termTotal, currency)}
          </p>
          <p className="text-xs text-slate-500 mt-1">
            {periodTotals.termCount} {bi(language, 'item(s) in', 'بند في')} {activeTerm}
          </p>
        </button>
      </div>

      {/* Filters, Summary Mode Tabs & Export Toolbar */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg w-fit">
            {(
              [
                { id: 'weekly', label: bi(language, 'Weekly Totals (Per Item)', 'المجموع الأسبوعي (لكل بند)') },
                { id: 'entries', label: bi(language, 'All Entries', 'كل المصروفات') },
                { id: 'monthly', label: bi(language, 'Monthly Totals', 'المجموع الشهري') },
                { id: 'termly', label: bi(language, 'End-of-Term Item Totals', 'إجمالي الفصل لكل بند') },
              ] as const
            ).map((tb) => (
              <button
                key={tb.id}
                type="button"
                onClick={() => setActiveTab(tb.id)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap cursor-pointer ${
                  activeTab === tb.id
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {tb.label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {onOpenWeekly && (
              <button
                type="button"
                onClick={onOpenWeekly}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#0F294A] bg-slate-100 border border-slate-300 rounded-lg hover:bg-slate-200 whitespace-nowrap cursor-pointer"
              >
                <CalendarDays className="w-3.5 h-3.5" />
                {bi(language, 'Weekly Register', 'السجل الأسبوعي')}
              </button>
            )}
            <button
              type="button"
              onClick={() => handleExport('excel')}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 border border-slate-300 rounded-lg hover:bg-slate-50 whitespace-nowrap cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              Excel
            </button>
            <button
              type="button"
              onClick={() => handleExport('pdf')}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-[#0F294A] rounded-lg hover:bg-[#163864] whitespace-nowrap cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              PDF
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3 pt-2 border-t border-slate-100">
          <div className="relative flex-1 min-w-[200px] max-w-sm">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              dir="auto"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={bi(
                language,
                'Search item bought (e.g. Petrol, Book), category...',
                'ابحث باسم المصروف أو الفئة...'
              )}
              className="w-full pl-9 pr-3 py-2 text-xs border border-slate-300 rounded-lg"
            />
          </div>

          <select
            value={bucketFilter}
            onChange={(e) => setBucketFilter(e.target.value as 'ALL' | ExpenseFeeBucket)}
            className="px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
          >
            <option value="ALL">{bi(language, 'All Fee Accounts', 'كل حسابات الرسوم')}</option>
            <option value="General">{bi(language, 'School Fees', 'الرسوم المدرسية')}</option>
            <option value="Examination Fees">{bi(language, 'Examination Fees', 'رسوم الامتحان')}</option>
            <option value="Computer Fee">{bi(language, 'Computer Fee', 'رسوم الحاسوب')}</option>
          </select>

          <select
            value={periodScope}
            onChange={(e) => setPeriodScope(e.target.value as PeriodScope)}
            className="px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
          >
            <option value="all">{bi(language, 'All Weeks & Dates', 'كل الأسابيع')}</option>
            <option value="week">{bi(language, 'Selected Week Only', 'الأسبوع المختار')}</option>
            <option value="month">
              {bi(language, `Month (${formatMonthLabel(selectedMonthCode)})`, `شهر (${selectedMonthCode})`)}
            </option>
            <option value="term">{activeTerm}</option>
          </select>

          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            className="px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
          >
            <option value="">{bi(language, 'All Categories', 'كل الفئات')}</option>
            {expenseCategories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>

          <select
            value={methodFilter}
            onChange={(e) => setMethodFilter(e.target.value as PaymentMethod | '')}
            className="px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
          >
            <option value="">{bi(language, 'All Methods', 'كل الطرق')}</option>
            {Object.values(PaymentMethod).map((m) => (
              <option key={m} value={m}>
                {m}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Active Ledger / Rollup Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-2">
          <h3 className="text-sm font-semibold text-slate-900">
            {activeTab === 'entries'
              ? `${bi(language, 'Expense Entries', 'سجل المصروفات')} (${filtered.length})`
              : activeTab === 'weekly'
                ? `${bi(language, 'Weekly Expense Totals (Summed Per Item)', 'إجمالي المصروفات الأسبوعي (لكل بند)')} (${weeklyGroups.length})`
                : activeTab === 'monthly'
                  ? `${bi(language, 'Monthly Expense Totals', 'إجمالي المصروفات الشهري')} (${monthlyGroups.length})`
                  : `${bi(language, 'End-of-Term Per-Item Totals', 'الإجمالي الفصلي لكل بند')} (${endOfTermItemTotals.length})`}
          </h3>
          <span className="text-sm font-bold font-mono tabular-nums text-red-600">
            {bi(language, 'Total Spent', 'الإجمالي')}: {formatCurrency(totalFiltered, currency)}
          </span>
        </div>

        <div className="overflow-x-auto">
          {activeTab === 'entries' && (
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                <tr>
                  <th className="py-3 px-4 font-medium">{bi(language, 'Week / Date', 'الأسبوع / التاريخ')}</th>
                  <th className="py-3 px-4 font-medium">{bi(language, 'Item Bought', 'المشتريات')}</th>
                  <th className="py-3 px-4 font-medium">{bi(language, 'Fee Account', 'حساب الرسوم')}</th>
                  <th className="py-3 px-4 font-medium">{bi(language, 'Category', 'الفئة')}</th>
                  <th className="py-3 px-4 font-medium">{bi(language, 'Method', 'الطريقة')}</th>
                  <th className="py-3 px-4 font-medium">{bi(language, 'Term', 'الفصل')}</th>
                  <th className="py-3 px-4 font-medium text-right">{bi(language, 'Amount', 'المبلغ')}</th>
                  {(canManageExpenses || canManageSettings) && (
                    <th className="py-3 px-4 font-medium text-right">{bi(language, 'Actions', 'إجراءات')}</th>
                  )}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {filtered.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="py-10 text-center text-slate-500">
                      {bi(
                        language,
                        'No expenses recorded for this selection. Enter what you bought and the amount above.',
                        'لا توجد مصروفات مسجلة بعد. أدخل ما اشتريته والمبلغ أعلاه.'
                      )}
                    </td>
                  </tr>
                ) : (
                  filtered.map((exp) => {
                    const bucket = getExpenseFeeBucket(exp);
                    return (
                      <tr key={exp.id} className="hover:bg-slate-50">
                        <td className="py-3 px-4 whitespace-nowrap">
                          <div className="text-[11px] font-medium text-slate-800">
                            {formatWeekRangeLabel(getWeekStartMonday(exp.expenseDate))}
                          </div>
                          <div className="font-mono tabular-nums text-[11px] text-slate-500">
                            {exp.expenseDate}
                          </div>
                        </td>
                        <td className="py-3 px-4 max-w-xs">
                          <div dir="auto" className="font-semibold text-slate-900">
                            {exp.title}
                          </div>
                          {exp.description && (
                            <div dir="auto" className="text-[11px] text-slate-500 truncate">
                              {exp.description}
                            </div>
                          )}
                          {exp.attachmentName && (
                            <div className="inline-flex items-center gap-1 text-[10px] font-mono text-slate-500 mt-0.5">
                              <Paperclip className="w-3 h-3" />
                              {exp.attachmentName}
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
                        <td className="py-3 px-4 text-slate-700">{exp.categoryName}</td>
                        <td className="py-3 px-4 text-slate-600">{exp.paymentMethod}</td>
                        <td className="py-3 px-4 text-slate-600 whitespace-nowrap">{exp.term}</td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold text-red-600 whitespace-nowrap">
                          {formatCurrency(exp.amount, currency)}
                        </td>
                        {(canManageExpenses || canManageSettings) && (
                          <td className="py-3 px-4 text-right whitespace-nowrap">
                            <div className="inline-flex items-center gap-2">
                              {canManageExpenses && (
                                <button
                                  type="button"
                                  onClick={() => openEditExpense(exp)}
                                  className="p-1.5 text-slate-500 hover:text-slate-900 cursor-pointer"
                                  title="Edit Expense"
                                >
                                  <Edit2 className="w-3.5 h-3.5" />
                                </button>
                              )}
                              {canManageSettings && (
                                <button
                                  type="button"
                                  onClick={() => void deleteExpense(exp)}
                                  className="p-1.5 text-slate-400 hover:text-red-600 cursor-pointer"
                                  title="Delete Instantly"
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
            </table>
          )}

          {activeTab === 'weekly' && (
            <div className="divide-y divide-slate-200">
              {weeklyGroups.length === 0 ? (
                <div className="py-10 text-center text-xs text-slate-500">
                  {bi(
                    language,
                    'No weekly expenses recorded yet. Enter what you bought and the amount above.',
                    'لا توجد مصروفات أسبوعية بعد.'
                  )}
                </div>
              ) : (
                weeklyGroups.map((g) => (
                  <div key={g.weekStart} className="p-5 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-3">
                        <span className="text-sm font-bold text-[#0F294A]">{g.label}</span>
                        <span className="text-xs text-slate-500">
                          ({g.count} {bi(language, 'entries', 'بنود')})
                        </span>
                      </div>
                      <div className="flex items-center gap-3">
                        <button
                          type="button"
                          onClick={() => {
                            selectWeek(g.weekStart);
                            setPeriodScope('week');
                            setActiveTab('entries');
                          }}
                          className="text-xs font-medium text-[#0F294A] hover:underline cursor-pointer"
                        >
                          {bi(language, 'View Line Items', 'عرض التفاصيل')}
                        </button>
                        <span className="text-sm font-bold font-mono tabular-nums text-red-600">
                          {bi(language, 'Week Total', 'إجمالي الأسبوع')}:{' '}
                          {formatCurrency(g.total, currency)}
                        </span>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono tabular-nums">
                      {g.bucketTotals.general > 0 && (
                        <span className="px-2 py-0.5 bg-slate-100 text-slate-800 border border-slate-200 rounded">
                          School Fees: -{formatCurrency(g.bucketTotals.general, currency)}
                        </span>
                      )}
                      {g.bucketTotals.examFees > 0 && (
                        <span className="px-2 py-0.5 bg-blue-50 text-blue-800 border border-blue-200 rounded">
                          Exam Fee: -{formatCurrency(g.bucketTotals.examFees, currency)}
                        </span>
                      )}
                      {g.bucketTotals.computerFees > 0 && (
                        <span className="px-2 py-0.5 bg-teal-50 text-teal-800 border border-teal-200 rounded">
                          Computer Fee: -{formatCurrency(g.bucketTotals.computerFees, currency)}
                        </span>
                      )}
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                      {g.itemBreakdown.map((ib) => (
                        <div
                          key={ib.itemKey}
                          className="flex items-center justify-between px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-lg text-xs"
                        >
                          <div className="min-w-0 pr-2">
                            <p dir="auto" className="font-semibold text-slate-900 truncate">
                              {ib.itemName}
                            </p>
                            <p className="text-[11px] text-slate-500">
                              {ib.count} {ib.count === 1 ? 'entry' : 'entries'}
                            </p>
                          </div>
                          <span className="font-mono tabular-nums font-bold text-red-600 shrink-0">
                            {formatCurrency(ib.total, currency)}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                ))
              )}
            </div>
          )}

          {activeTab === 'monthly' && (
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                <tr>
                  <th className="py-3 px-4 font-medium">{bi(language, 'Month', 'الشهر')}</th>
                  <th className="py-3 px-4 font-medium text-right">{bi(language, 'Items', 'العدد')}</th>
                  <th className="py-3 px-4 font-medium">{bi(language, 'Items Bought', 'المشتريات')}</th>
                  <th className="py-3 px-4 font-medium text-right">{bi(language, 'Monthly Total', 'إجمالي الشهر')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {monthlyGroups.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="py-10 text-center text-slate-500">
                      {bi(language, 'No monthly expenses recorded yet.', 'لا توجد مصروفات شهرية بعد.')}
                    </td>
                  </tr>
                ) : (
                  monthlyGroups.map((g) => (
                    <tr
                      key={g.monthCode}
                      onClick={() => {
                        setQuickDate(`${g.monthCode}-01`);
                        setSelectedWeekStart(getWeekStartMonday(`${g.monthCode}-01`));
                        setPeriodScope('month');
                        setActiveTab('entries');
                      }}
                      className="hover:bg-slate-50 cursor-pointer"
                    >
                      <td className="py-3 px-4 font-semibold text-[#0F294A]">{g.label}</td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums">{g.count}</td>
                      <td className="py-3 px-4 text-slate-700" dir="auto">
                        {g.items.join(' · ')}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums font-bold text-red-600">
                        {formatCurrency(g.total, currency)}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          )}

          {activeTab === 'termly' && (
            <div className="divide-y divide-slate-200">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                  <tr>
                    <th className="py-3 px-4 font-medium">{bi(language, 'Academic Session', 'العام الدراسي')}</th>
                    <th className="py-3 px-4 font-medium">{bi(language, 'Term', 'الفصل الدراسي')}</th>
                    <th className="py-3 px-4 font-medium text-right">{bi(language, 'Entries', 'العدد')}</th>
                    <th className="py-3 px-4 font-medium text-right">{bi(language, 'Termly Total', 'إجمالي الفصل')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {termlyGroups.length === 0 ? (
                    <tr>
                      <td colSpan={4} className="py-8 text-center text-slate-500">
                        {bi(language, 'No termly expenses recorded yet.', 'لا توجد مصروفات فصلية بعد.')}
                      </td>
                    </tr>
                  ) : (
                    termlyGroups.map((g) => (
                      <tr
                        key={g.key}
                        onClick={() => {
                          void setActiveTerm(g.term);
                          setPeriodScope('term');
                          setActiveTab('entries');
                        }}
                        className="hover:bg-slate-50 cursor-pointer"
                      >
                        <td className="py-3 px-4 font-medium text-slate-800">{g.sessionName}</td>
                        <td className="py-3 px-4 font-semibold text-[#0F294A]">{g.term}</td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums">{g.count}</td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums font-bold text-red-600">
                          {formatCurrency(g.total, currency)}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>

              {/* End-of-Term True Total Per Item Across Separate Weeks */}
              <div className="p-5 space-y-3 bg-slate-50/50">
                <div>
                  <h4 className="text-xs font-semibold text-slate-900">
                    {bi(
                      language,
                      'End-of-Term Per-Item True Totals (Across All Weeks)',
                      'الإجمالي الحقيقي لكل بند حتى نهاية الفصل'
                    )}
                  </h4>
                  <p className="text-[11px] text-slate-500">
                    {bi(
                      language,
                      'Each item you bought (such as Petrol, Book, Water) summed separately across weeks for its true end-of-term cost.',
                      'يُحسب كل بند (مثل البنزين والكتب والمياه) عبر الأسابيع لمعرفة إجماليه النهائي.'
                    )}
                  </p>
                </div>

                <div className="overflow-x-auto bg-white border border-slate-200 rounded-lg">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                      <tr>
                        <th className="py-2.5 px-4 font-medium">{bi(language, 'Item Bought', 'البند')}</th>
                        <th className="py-2.5 px-4 font-medium text-right">{bi(language, 'Times Bought', 'عدد المرات')}</th>
                        <th className="py-2.5 px-4 font-medium">{bi(language, 'Weekly Subtotals', 'تفصيل الأسابيع')}</th>
                        <th className="py-2.5 px-4 font-medium text-right">{bi(language, 'End-of-Term Total', 'إجمالي نهاية الفصل')}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200">
                      {endOfTermItemTotals.length === 0 ? (
                        <tr>
                          <td colSpan={4} className="py-6 text-center text-slate-500">
                            {bi(language, 'No items recorded yet.', 'لا توجد بنود مسجلة بعد.')}
                          </td>
                        </tr>
                      ) : (
                        endOfTermItemTotals.map((it) => (
                          <tr key={it.itemKey} className="hover:bg-slate-50">
                            <td dir="auto" className="py-2.5 px-4 font-semibold text-slate-900">
                              {it.itemName}
                            </td>
                            <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-600">
                              {it.count}
                            </td>
                            <td className="py-2.5 px-4 text-[11px] text-slate-600 font-mono tabular-nums">
                              {endOfTermWeeksOrder
                                .filter((wk) => it.weekTotals[wk])
                                .map(
                                  (wk) =>
                                    `${formatWeekRangeLabel(wk)}: ${formatCurrency(it.weekTotals[wk], currency)}`
                                )
                                .join(' · ')}
                            </td>
                            <td className="py-2.5 px-4 text-right font-mono tabular-nums font-bold text-red-600">
                              {formatCurrency(it.total, currency)}
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Record / Edit Full Expense Modal */}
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
                  Back
                </button>
                <h3 className="text-base font-semibold text-slate-900 truncate">
                  {editingExpense ? 'Edit Expense Record' : 'Record Detailed School Expense'}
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
                    placeholder="e.g. Petrol, Book, Exam Question Printing, Computer Maintenance"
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
                    Date of Expense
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
                      Edit Reason (Optional)
                    </label>
                    <input
                      type="text"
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

      {/* Add Category Modal */}
      {showCatModal && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4"
          onClick={() => setShowCatModal(false)}
        >
          <div
            className="bg-white border border-slate-200 rounded-xl w-full max-w-md overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-2 px-6 py-4 border-b border-slate-200">
              <div className="flex items-center gap-2.5 min-w-0">
                <button
                  type="button"
                  onClick={() => setShowCatModal(false)}
                  className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-[#0F294A] bg-slate-100 border border-slate-300 rounded-lg hover:bg-slate-200 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  Back
                </button>
                <h3 className="text-base font-semibold text-slate-900 truncate">
                  Add Expense Category
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowCatModal(false)}
                className="p-1.5 text-slate-400 hover:text-slate-700 cursor-pointer shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleCreateCategory} className="p-6 space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Category Name
                </label>
                <input
                  type="text"
                  required
                  maxLength={80}
                  value={newCatName}
                  onChange={(e) => setNewCatName(e.target.value)}
                  placeholder="e.g. Fuel & Transport"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Description
                </label>
                <textarea
                  rows={2}
                  maxLength={200}
                  value={newCatDesc}
                  onChange={(e) => setNewCatDesc(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <div className="flex justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setShowCatModal(false)}
                  className="px-4 py-2 text-xs font-medium text-slate-700 border border-slate-300 rounded-lg cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 text-xs font-semibold text-white bg-[#0F294A] rounded-lg hover:bg-[#163864] cursor-pointer"
                >
                  Create Category
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
