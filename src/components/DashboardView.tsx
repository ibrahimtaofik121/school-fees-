import React, { useEffect, useMemo, useState } from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  ArrowDownRight,
  ArrowUpRight,
  Building2,
  CheckCircle2,
  Plus,
  Search,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import { useFinance } from '@/src/context/FinanceContext';
import {
  buildHostelLedgers,
  buildStudentLedgers,
  compareStudentsMaleFirst,
  formatCurrency,
  formatMonthLabel,
  formatSavedClassLabel,
  formatStudentDisplayName,
  getExpenseBucketDisplayName,
  isActivePayment,
  isJss1Or2ClassName,
  MONTH_NAMES,
  normalizeClassMatchKey,
  STANDARD_HOSTEL_SCHOOL_FEE,
  summarizeExpensesByBucket,
  summarizeLedgersByCategory,
  summarizeMonthlySeries,
  summarizePaymentsByCategory,
} from '@/src/lib/calculations';
import { FeeBucketBreakdown } from './FeeBucketBreakdown';
import { bi } from '@/src/lib/i18n';
import {
  AppSection,
  ExpenseFeeBucket,
  PaymentMethod,
  PaymentStatus,
  StudentFeeStatus,
  StudentLedgerSummary,
  TermName,
} from '@/src/types/finance';

type SummaryMode = 'monthly' | 'termly' | 'yearly';

export function DashboardView({
  onNavigate,
  onOpenRecordPayment,
  onPayStudent,
}: {
  onNavigate: (section: AppSection) => void;
  onOpenRecordPayment: () => void;
  onPayStudent?: (studentId: string) => void;
}) {
  const {
    language,
    students,
    hostelStudents,
    sessions,
    schoolClasses,
    classOptions,
    feeStructures,
    hostelFeeStructures,
    payments,
    hostelPayments,
    expenses,
    expenseCategories,
    settings,
    setActiveTerm,
    canRecordPayments,
    canManageHostelStudents,
    canManageExpenses,
    canManageSettings,
    ensureDefaultExpenseCategories,
    recordExpense,
    registerHostelStudent,
    deleteHostelStudent,
    deleteStudent,
    markStudentComputerFeePaid,
    settleJssComputerFees,
  } = useFinance();

  const activeSession =
    sessions.find((s) => s.id === settings.activeSessionId) ||
    sessions.find((s) => s.isActive) ||
    sessions[0];

  const [mode, setMode] = useState<SummaryMode>('termly');
  const [selectedYear, setSelectedYear] = useState<number>(() => new Date().getFullYear());
  const [selectedMonth, setSelectedMonth] = useState<string>(() =>
    String(new Date().getMonth() + 1).padStart(2, '0')
  );
  const [selectedSessionId, setSelectedSessionId] = useState<string>('');
  const [selectedTerm, setSelectedTerm] = useState<TermName | 'ALL'>(
    settings.activeTerm || TermName.FIRST
  );

  // Dashboard Student List Filters & Inline Delete Confirm
  const [studentSearch, setStudentSearch] = useState('');
  const [studentClassFilter, setStudentClassFilter] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingStudentId, setDeletingStudentId] = useState<string | null>(null);
  const [hostelBusyId, setHostelBusyId] = useState<string | null>(null);
  const [compBusyId, setCompBusyId] = useState<string | null>(null);
  const [settlingJssComp, setSettlingJssComp] = useState(false);
  const [dashBanner, setDashBanner] = useState('');
  const [dashError, setDashError] = useState('');

  // Quick Exam / Computer Fee Expense Modal
  const [quickBucketModal, setQuickBucketModal] = useState<ExpenseFeeBucket | null>(null);
  const [quickExpTitle, setQuickExpTitle] = useState('');
  const [quickExpAmount, setQuickExpAmount] = useState('');
  const [quickExpSaving, setQuickExpSaving] = useState(false);

  useEffect(() => {
    setSelectedTerm(settings.activeTerm || TermName.FIRST);
  }, [settings.activeTerm]);

  function handleSelectTerm(next: TermName | 'ALL') {
    setSelectedTerm(next);
    if (next !== 'ALL') {
      void setActiveTerm(next);
    }
  }

  const effectiveSessionId = selectedSessionId || activeSession?.id || '';
  const monthCode = `${selectedYear}-${selectedMonth}`;
  const currency = settings.currencySymbol || '₦';

  const filteredPayments = useMemo(() => {
    return payments.filter((p) => {
      if (!isActivePayment(p)) return false;
      if (effectiveSessionId && p.academicSessionId !== effectiveSessionId) return false;
      if (mode === 'monthly') {
        return (selectedTerm === 'ALL' || p.term === selectedTerm) && p.paymentMonth === monthCode;
      }
      if (mode === 'termly') {
        return selectedTerm === 'ALL' || p.term === selectedTerm;
      }
      return p.paymentYear === selectedYear;
    });
  }, [payments, effectiveSessionId, mode, monthCode, selectedTerm, selectedYear]);

  const filteredExpenses = useMemo(() => {
    return expenses.filter((e) => {
      if (effectiveSessionId && e.academicSessionId !== effectiveSessionId) return false;
      if (mode === 'monthly') {
        return (selectedTerm === 'ALL' || e.term === selectedTerm) && e.expenseMonth === monthCode;
      }
      if (mode === 'termly') {
        return selectedTerm === 'ALL' || e.term === selectedTerm;
      }
      return e.expenseYear === selectedYear;
    });
  }, [expenses, effectiveSessionId, mode, monthCode, selectedTerm, selectedYear]);

  const revenueSummary = useMemo(
    () => summarizePaymentsByCategory(filteredPayments),
    [filteredPayments]
  );

  const expenseBuckets = useMemo(
    () => summarizeExpensesByBucket(filteredExpenses),
    [filteredExpenses]
  );

  const totalExpenses = expenseBuckets.total;
  const netBalance = revenueSummary.totalRevenue - totalExpenses;
  const netSchoolFees = revenueSummary.schoolFees - expenseBuckets.general;
  const netComputerFees = revenueSummary.computerFees - expenseBuckets.computerFees;
  const netExamFees = revenueSummary.examFees - expenseBuckets.examFees;

  const activeStudents = useMemo(
    () => students.filter((s) => s.status === 'Active'),
    [students]
  );

  const ledgers = useMemo(() => {
    return buildStudentLedgers({
      students: activeStudents,
      feeStructures,
      payments,
      sessionId: effectiveSessionId,
      term: mode === 'termly' ? selectedTerm : mode === 'yearly' ? 'ALL' : selectedTerm,
      monthFilter: mode === 'monthly' ? monthCode : undefined,
      hostelStudents,
      hostelFeeStructures,
    });
  }, [
    activeStudents,
    feeStructures,
    hostelStudents,
    hostelFeeStructures,
    payments,
    effectiveSessionId,
    mode,
    selectedTerm,
    monthCode,
  ]);

  // Paid & Unpaid Students Grouped Strictly by Class (Front of Dashboard)
  const { paidByClass, unpaidByClass, totalPaidStudents, totalUnpaidStudents } = useMemo(() => {
    const q = studentSearch.trim().toLowerCase();
    const classOrderMap = new Map<string, number>();
    const classCanonicalName = new Map<string, string>();
    schoolClasses.forEach((cls, idx) => {
      const norm = normalizeClassMatchKey(cls.name) || cls.name.trim().toLowerCase();
      if (!classOrderMap.has(norm)) {
        classOrderMap.set(norm, idx);
        classCanonicalName.set(norm, cls.name);
      }
    });

    const selectedClassNorm = studentClassFilter
      ? normalizeClassMatchKey(studentClassFilter) || studentClassFilter.trim().toLowerCase()
      : '';

    const filteredLedgers = ledgers.filter((l) => {
      const stuClassNorm =
        normalizeClassMatchKey(l.student.className) || l.student.className.trim().toLowerCase();
      if (selectedClassNorm && stuClassNorm !== selectedClassNorm) return false;
      if (!q) return true;
      return (
        l.student.fullName.toLowerCase().includes(q) ||
        (l.student.fullNameArabic || '').toLowerCase().includes(q) ||
        l.student.admissionNumber.toLowerCase().includes(q) ||
        l.student.className.toLowerCase().includes(q)
      );
    });

    const paidMap = new Map<
      string,
      { classKey: string; classLabel: string; order: number; rows: StudentLedgerSummary[]; collected: number }
    >();
    const unpaidMap = new Map<
      string,
      { classKey: string; classLabel: string; order: number; rows: StudentLedgerSummary[] }
    >();

    let paidCount = 0;
    let unpaidCount = 0;

    filteredLedgers.forEach((l) => {
      const rawClass = l.student.className || 'Unassigned';
      const normKey = normalizeClassMatchKey(rawClass) || rawClass.trim().toLowerCase();
      const canonicalClass = classCanonicalName.get(normKey) || rawClass;
      const classLabel = formatSavedClassLabel(canonicalClass, schoolClasses, language, 'Unassigned');
      const order = classOrderMap.has(normKey) ? classOrderMap.get(normKey)! : 9999;

      const hasPaid =
        l.payments.length > 0 ||
        l.totalPaid > 0 ||
        l.status === StudentFeeStatus.PAID ||
        l.status === StudentFeeStatus.PARTIAL;
      const isUnpaid =
        l.status === StudentFeeStatus.UNPAID && l.payments.length === 0 && l.totalPaid === 0;

      if (hasPaid) {
        paidCount += 1;
        const curr = paidMap.get(normKey) || {
          classKey: canonicalClass,
          classLabel,
          order,
          rows: [],
          collected: 0,
        };
        curr.rows.push(l);
        curr.collected += l.payments.reduce((s, p) => s + p.amountPaid, 0);
        paidMap.set(normKey, curr);
      } else if (isUnpaid) {
        unpaidCount += 1;
        const curr = unpaidMap.get(normKey) || {
          classKey: canonicalClass,
          classLabel,
          order,
          rows: [],
        };
        curr.rows.push(l);
        unpaidMap.set(normKey, curr);
      }
    });

    const sortGroup = <T extends { order: number; classLabel: string; rows: StudentLedgerSummary[] }>(
      arr: T[]
    ) =>
      arr
        .map((g) => ({
          ...g,
          rows: [...g.rows].sort((a, b) => compareStudentsMaleFirst(a.student, b.student)),
        }))
        .sort((a, b) => a.order - b.order || a.classLabel.localeCompare(b.classLabel));

    return {
      paidByClass: sortGroup(Array.from(paidMap.values())),
      unpaidByClass: sortGroup(Array.from(unpaidMap.values())),
      totalPaidStudents: paidCount,
      totalUnpaidStudents: unpaidCount,
    };
  }, [ledgers, schoolClasses, language, studentSearch, studentClassFilter]);

  // Number of Students in Each Class (Always shown on Dashboard)
  const classStudentCounts = useMemo(() => {
    const byNorm = new Map<
      string,
      {
        classKey: string;
        classLabel: string;
        order: number;
        total: number;
        paid: number;
        unpaid: number;
        male: number;
        female: number;
      }
    >();

    schoolClasses.forEach((cls, idx) => {
      const norm = normalizeClassMatchKey(cls.name) || cls.name.trim().toLowerCase();
      if (!byNorm.has(norm)) {
        byNorm.set(norm, {
          classKey: cls.name,
          classLabel: formatSavedClassLabel(cls.name, schoolClasses, language, cls.name),
          order: idx,
          total: 0,
          paid: 0,
          unpaid: 0,
          male: 0,
          female: 0,
        });
      }
    });

    ledgers.forEach((l) => {
      const rawClass = l.student.className || 'Unassigned';
      const norm = normalizeClassMatchKey(rawClass) || rawClass.trim().toLowerCase();
      const existing = byNorm.get(norm) || {
        classKey: rawClass,
        classLabel: formatSavedClassLabel(rawClass, schoolClasses, language, 'Unassigned'),
        order: 9999,
        total: 0,
        paid: 0,
        unpaid: 0,
        male: 0,
        female: 0,
      };
      existing.total += 1;
      const hasPaid =
        l.payments.length > 0 ||
        l.totalPaid > 0 ||
        l.status === StudentFeeStatus.PAID ||
        l.status === StudentFeeStatus.PARTIAL;
      if (hasPaid) existing.paid += 1;
      else if (l.status === StudentFeeStatus.UNPAID) existing.unpaid += 1;

      if (l.student.gender === 'Male') existing.male += 1;
      else if (l.student.gender === 'Female') existing.female += 1;

      byNorm.set(norm, existing);
    });

    return Array.from(byNorm.values())
      .filter((c) => c.total > 0 || schoolClasses.some((sc) => (normalizeClassMatchKey(sc.name) || sc.name.trim().toLowerCase()) === (normalizeClassMatchKey(c.classKey) || c.classKey.trim().toLowerCase())))
      .sort((a, b) => a.order - b.order || a.classLabel.localeCompare(b.classLabel));
  }, [ledgers, schoolClasses, language]);

  const activeHostelStudents = useMemo(
    () => hostelStudents.filter((s) => s.status === 'Active'),
    [hostelStudents]
  );

  const filteredHostelPayments = useMemo(() => {
    return hostelPayments.filter((p) => {
      if (p.status === PaymentStatus.VOIDED) return false;
      if (effectiveSessionId && p.academicSessionId !== effectiveSessionId) return false;
      if (mode === 'monthly') {
        return p.paymentMonth === monthCode;
      }
      if (mode === 'termly') {
        return selectedTerm === 'ALL' || p.term === selectedTerm;
      }
      return p.paymentYear === selectedYear;
    });
  }, [hostelPayments, effectiveSessionId, mode, monthCode, selectedTerm, selectedYear]);

  const hostelLedgers = useMemo(() => {
    return buildHostelLedgers({
      hostelStudents: activeHostelStudents,
      hostelPayments,
      hostelFeeStructures,
      sessionId: effectiveSessionId,
      term: mode === 'termly' ? selectedTerm : mode === 'yearly' ? 'ALL' : selectedTerm,
    });
  }, [activeHostelStudents, hostelPayments, hostelFeeStructures, effectiveSessionId, mode, selectedTerm]);

  const hostelBoxSummary = useMemo(() => {
    const collectedPeriod = filteredHostelPayments.reduce((s, p) => s + p.amountPaid, 0);
    const expected = hostelLedgers.reduce((s, l) => s + l.expectedFee, 0);
    const outstanding = hostelLedgers.reduce((s, l) => s + l.balance, 0);
    return {
      studentCount: hostelLedgers.length,
      collectedPeriod,
      expected,
      outstanding,
    };
  }, [filteredHostelPayments, hostelLedgers]);

  const outstandingTotal = useMemo(
    () => ledgers.reduce((s, l) => s + l.balance, 0),
    [ledgers]
  );

  const studentStatusCounts = useMemo(() => {
    const paid = ledgers.filter((l) => l.status === StudentFeeStatus.PAID).length;
    const partial = ledgers.filter((l) => l.status === StudentFeeStatus.PARTIAL).length;
    const unpaid = ledgers.filter((l) => l.status === StudentFeeStatus.UNPAID).length;
    const scholarship = ledgers.filter((l) => l.status === StudentFeeStatus.SCHOLARSHIP).length;
    const paidAnyThisPeriod =
      mode === 'monthly'
        ? new Set(filteredPayments.map((p) => p.studentId)).size
        : paid + partial;
    return { paid, partial, unpaid, scholarship, paidAnyThisPeriod };
  }, [ledgers, mode, filteredPayments]);

  const monthlySeries = useMemo(() => {
    const scopedPayments = effectiveSessionId
      ? payments.filter((p) => p.academicSessionId === effectiveSessionId)
      : payments;
    const scopedExpenses = effectiveSessionId
      ? expenses.filter((e) => e.academicSessionId === effectiveSessionId)
      : expenses;
    return summarizeMonthlySeries(scopedPayments, scopedExpenses, selectedYear);
  }, [payments, expenses, effectiveSessionId, selectedYear]);

  const catBreakdown = useMemo(() => summarizeLedgersByCategory(ledgers), [ledgers]);

  const jssCompStats = useMemo(() => {
    const rows = ledgers.filter(
      (l) =>
        l.status !== StudentFeeStatus.SCHOLARSHIP &&
        isJss1Or2ClassName(l.student.className)
    );
    let paidCount = 0;
    let unpaidCompCount = 0;
    rows.forEach((l) => {
      const targetComp = l.expectedComputerFees > 0 ? l.expectedComputerFees : 2000;
      if (l.paidComputerFees >= targetComp) paidCount += 1;
      else unpaidCompCount += 1;
    });
    return {
      rows,
      totalCount: rows.length,
      paidCount,
      unpaidCompCount,
    };
  }, [ledgers]);

  const categoryBreakdownData = [
    { name: 'School Fees', amount: revenueSummary.schoolFees, color: '#0F294A' },
    { name: 'Computer Fee', amount: revenueSummary.computerFees, color: '#0D9488' },
    { name: 'Exam Fees', amount: revenueSummary.examFees, color: '#2563EB' },
    { name: 'PTA Levy', amount: revenueSummary.ptaLevy, color: '#D97706' },
  ];

  const statusChartData = [
    { name: 'Fully Paid', value: studentStatusCounts.paid, color: '#16A34A' },
    { name: 'Partially Paid', value: studentStatusCounts.partial, color: '#D97706' },
    { name: 'Unpaid', value: studentStatusCounts.unpaid, color: '#DC2626' },
    ...(studentStatusCounts.scholarship > 0
      ? [{ name: 'Scholarship (Exempt)', value: studentStatusCounts.scholarship, color: '#4F46E5' }]
      : []),
  ];

  const classOutstandingData = useMemo(() => {
    const byClass = new Map<string, { className: string; collected: number; outstanding: number }>();
    ledgers.forEach((l) => {
      const label = formatSavedClassLabel(l.student.className, schoolClasses, language, 'Unassigned');
      const existing = byClass.get(label) || {
        className: label,
        collected: 0,
        outstanding: 0,
      };
      existing.collected += l.totalPaid;
      existing.outstanding += l.balance;
      byClass.set(label, existing);
    });
    return Array.from(byClass.values());
  }, [ledgers, schoolClasses, language]);

  const periodLabel =
    mode === 'monthly'
      ? formatMonthLabel(monthCode)
      : mode === 'termly'
        ? `${selectedTerm === 'ALL' ? 'All Terms' : selectedTerm}`
        : `Year ${selectedYear}`;

  async function handleQuickBucketExpenseSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!quickBucketModal) return;
    setDashError('');
    const itemTitle = quickExpTitle.trim();
    const numAmount = Number(quickExpAmount);
    if (!itemTitle || !Number.isFinite(numAmount) || numAmount <= 0) {
      setDashError('Enter the item bought and a valid amount.');
      return;
    }
    const targetSessionId = effectiveSessionId || sessions[0]?.id || '';
    if (!targetSessionId) {
      setDashError('Please configure an Academic Session first in Settings.');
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

      const targetTerm =
        selectedTerm === 'ALL' ? settings.activeTerm || TermName.FIRST : selectedTerm;
      const todayIso = new Date().toISOString().slice(0, 10);
      const expenseDate =
        mode === 'monthly' && !todayIso.startsWith(monthCode) ? `${monthCode}-01` : todayIso;

      await recordExpense({
        title: itemTitle,
        categoryId: chosenCat.id,
        categoryName: chosenCat.name,
        description: '',
        amount: numAmount,
        expenseDate,
        academicSessionId: targetSessionId,
        term: targetTerm,
        paymentMethod: PaymentMethod.CASH,
        feeBucket: quickBucketModal,
        vendorName: 'Direct Purchase',
        attachmentName: '',
        attachmentReference: '',
      });

      setDashBanner(
        `Added ${quickBucketModal} expense "${itemTitle}" (${formatCurrency(numAmount, currency)}) and subtracted it from ${quickBucketModal}.`
      );
      setQuickExpTitle('');
      setQuickExpAmount('');
      setQuickBucketModal(null);
    } catch (err) {
      setDashError(err instanceof Error ? err.message : 'Unable to save expense.');
    } finally {
      setQuickExpSaving(false);
    }
  }

  const hostelMatchMaps = useMemo(() => {
    const byAdm = new Map<string, (typeof hostelStudents)[number]>();
    const byName = new Map<string, (typeof hostelStudents)[number]>();
    for (const hs of hostelStudents) {
      const adm = hs.admissionNumber.trim().toLowerCase();
      const name = hs.fullName.trim().toLowerCase();
      if (adm) byAdm.set(adm, hs);
      if (name) byName.set(name, hs);
    }
    return { byAdm, byName };
  }, [hostelStudents]);

  function findHostelMatch(stu: (typeof students)[number]) {
    const adm = stu.admissionNumber.trim().toLowerCase();
    const name = stu.fullName.trim().toLowerCase();
    return (
      (adm ? hostelMatchMaps.byAdm.get(adm) : undefined) ||
      (name ? hostelMatchMaps.byName.get(name) : undefined)
    );
  }

  async function handleToggleHostelFromDashboard(stu: (typeof students)[number]) {
    const existing = findHostelMatch(stu);
    setDashError('');
    setHostelBusyId(stu.id);
    try {
      if (existing) {
        await deleteHostelStudent(existing.id);
        setDashBanner(
          bi(
            language,
            `"${stu.fullName}" removed from Hostel Students (kept in regular Students).`,
            `تمت إزالة "${stu.fullName}" من طلاب السكن (مع بقائه في قائمة الطلاب).`
          )
        );
      } else {
        const targetSess =
          sessions.find((s) => s.id === (stu.academicSessionId || effectiveSessionId)) ||
          activeSession;
        if (!targetSess) {
          setDashError('No active academic session found.');
          return;
        }
        const admLower = stu.admissionNumber.trim().toLowerCase();
        const admTaken = admLower ? hostelMatchMaps.byAdm.has(admLower) : false;
        await registerHostelStudent({
          fullName: stu.fullName,
          fullNameArabic: stu.fullNameArabic || '',
          gender: stu.gender || '',
          admissionNumber: admTaken ? '' : stu.admissionNumber,
          className: stu.className || '',
          hostelWing: '',
          guardianName: stu.guardianName || 'Parent / Guardian',
          guardianPhone: '',
          academicSessionId: targetSess.id,
          academicSessionName: targetSess.name,
          hostelFeeAmount: STANDARD_HOSTEL_SCHOOL_FEE,
          status: stu.status,
        });
        setDashBanner(
          bi(
            language,
            `"${stu.fullName}" copied to Hostel Students & Fees (₦25,000 hostel fee).`,
            `تم نقل "${stu.fullName}" إلى طلاب السكن ورسومه (25,000).`
          )
        );
      }
    } catch (err) {
      setDashError(err instanceof Error ? err.message : 'Unable to update hostel status.');
    } finally {
      setHostelBusyId(null);
    }
  }

  async function handleDeleteUnpaidStudent(ledger: StudentLedgerSummary) {
    if (ledger.payments.length > 0 || ledger.totalPaid > 0) return;
    setDashError('');
    setDeletingStudentId(ledger.student.id);
    try {
      await deleteStudent(ledger.student.id);
      setConfirmDeleteId(null);
      setDashBanner(
        bi(
          language,
          `Removed unpaid student "${ledger.student.fullName}" and all associated records.`,
          `تم حذف الطالب "${ledger.student.fullName}" وجميع سجلاته بالكامل.`
        )
      );
    } catch (err) {
      setDashError(err instanceof Error ? err.message : 'Unable to delete student.');
    } finally {
      setDeletingStudentId(null);
    }
  }

  async function handleQuickMarkStudentComp(ledger: StudentLedgerSummary) {
    const targetSession =
      sessions.find((s) => s.id === (effectiveSessionId || ledger.student.academicSessionId)) ||
      activeSession;
    if (!targetSession) return;
    setDashError('');
    setCompBusyId(ledger.student.id);
    try {
      const targetTerm =
        selectedTerm === 'ALL' ? settings.activeTerm || TermName.FIRST : selectedTerm;
      const receipt = await markStudentComputerFeePaid({
        ledger,
        sessionId: targetSession.id,
        sessionName: targetSession.name,
        term: targetTerm,
        paymentMethod: PaymentMethod.CASH,
      });
      setDashBanner(
        bi(
          language,
          `Marked Computer Fee (${formatCurrency(receipt.amountPaid, currency)}) paid for ${ledger.student.fullName}.`,
          `تم تسجيل رسوم الحاسوب (${formatCurrency(receipt.amountPaid, currency)}) للطالب ${ledger.student.fullName}.`
        )
      );
    } catch (err) {
      setDashError(err instanceof Error ? err.message : 'Unable to mark Computer Fee paid.');
    } finally {
      setCompBusyId(null);
    }
  }

  async function handleSettleJssCompFromDash() {
    const targetSession = sessions.find((s) => s.id === effectiveSessionId) || activeSession;
    if (!targetSession) return;
    setDashError('');
    setSettlingJssComp(true);
    try {
      const targetTerm =
        selectedTerm === 'ALL' ? settings.activeTerm || TermName.FIRST : selectedTerm;
      const res = await settleJssComputerFees({
        ledgers: jssCompStats.rows,
        sessionId: targetSession.id,
        sessionName: targetSession.name,
        term: targetTerm,
        mode: 'COMP_ONLY',
        paymentMethod: PaymentMethod.CASH,
      });
      setDashBanner(
        res.updatedCount === 0
          ? bi(language, 'All JSS 1 & JSS 2 students already paid Computer Fee.', 'تم سداد رسوم الحاسوب لجميع طلاب JSS 1 & 2.')
          : bi(
              language,
              `Marked Computer Fee paid for ${res.updatedCount} JSS 1 & JSS 2 student(s) (${formatCurrency(res.totalAdded, currency)}).`,
              `تم تحديد رسوم الحاسوب مدفوعة لـ ${res.updatedCount} طالب (${formatCurrency(res.totalAdded, currency)}).`
            )
      );
    } catch (err) {
      setDashError(err instanceof Error ? err.message : 'Unable to settle JSS Computer Fees.');
    } finally {
      setSettlingJssComp(false);
    }
  }

  return (
    <div className="space-y-6">
      {dashBanner && (
        <div className="p-3.5 bg-emerald-50 border border-emerald-200 rounded-xl text-xs text-emerald-800 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{dashBanner}</span>
          </div>
          <button type="button" onClick={() => setDashBanner('')} className="cursor-pointer">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {dashError && (
        <div className="p-3.5 bg-red-50 border border-red-200 rounded-xl text-xs text-red-700 flex items-center justify-between gap-2">
          <span>{dashError}</span>
          <button type="button" onClick={() => setDashError('')} className="cursor-pointer">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Empty Workspace Onboarding Banner */}
      {students.length === 0 && (
        <div className="bg-white border border-slate-200 rounded-xl p-6 flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Register Students &amp; Configure Class Fees
            </h2>
            <p className="text-sm text-slate-600 mt-1">
              No student records exist yet. Add your classes and students in one form to begin tracking fees, payments, and receipts.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => onNavigate('students')}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#0F294A] rounded-lg hover:bg-[#163864] whitespace-nowrap cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              Register Students
            </button>
          </div>
        </div>
      )}

      {/* Period Switcher & Filter Toolbar */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg w-fit">
          {(['monthly', 'termly', 'yearly'] as SummaryMode[]).map((m) => (
            <button
              key={m}
              type="button"
              onClick={() => setMode(m)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                mode === m
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {m === 'monthly' ? 'Monthly View' : m === 'termly' ? 'Termly View' : 'Yearly View'}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <select
            aria-label="Academic Session Filter"
            value={effectiveSessionId}
            onChange={(e) => setSelectedSessionId(e.target.value)}
            className="px-3 py-1.5 text-xs font-medium bg-white border border-slate-300 rounded-lg text-slate-700"
          >
            <option value="">All Academic Sessions</option>
            {sessions.map((s) => (
              <option key={s.id} value={s.id}>
                Session {s.name}
              </option>
            ))}
          </select>

          <div
            className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg"
            role="group"
            aria-label="Term Switcher"
          >
            {[...Object.values(TermName), 'ALL' as const].map((tm) => {
              const active = selectedTerm === tm;
              return (
                <button
                  key={tm}
                  type="button"
                  onClick={() => handleSelectTerm(tm)}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                    active
                      ? 'bg-[#0F294A] text-white shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {tm === 'ALL' ? 'All Terms' : tm}
                </button>
              );
            })}
          </div>

          {mode === 'monthly' && (
            <select
              aria-label="Month Filter"
              value={selectedMonth}
              onChange={(e) => setSelectedMonth(e.target.value)}
              className="px-3 py-1.5 text-xs font-medium bg-white border border-slate-300 rounded-lg text-slate-700"
            >
              {MONTH_NAMES.map((name, idx) => (
                <option key={name} value={String(idx + 1).padStart(2, '0')}>
                  {name}
                </option>
              ))}
            </select>
          )}

          <select
            aria-label="Year Filter"
            value={selectedYear}
            onChange={(e) => setSelectedYear(Number(e.target.value))}
            className="px-3 py-1.5 text-xs font-medium bg-white border border-slate-300 rounded-lg text-slate-700"
          >
            {[2025, 2026, 2027, 2028].map((y) => (
              <option key={y} value={y}>
                {y}
              </option>
            ))}
          </select>

          {canRecordPayments && (
            <button
              type="button"
              onClick={onOpenRecordPayment}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-[#0F294A] rounded-lg hover:bg-[#163864] whitespace-nowrap cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              Record Payment
            </button>
          )}
        </div>
      </div>

      {/* Primary KPI Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500">Total Revenue Collected · {periodLabel}</p>
          <p className="text-2xl font-bold font-mono tabular-nums text-slate-900 mt-2">
            {formatCurrency(revenueSummary.totalRevenue, currency)}
          </p>
          <p className="text-xs text-emerald-700 mt-2 flex items-center gap-1">
            <ArrowUpRight className="w-3.5 h-3.5" />
            {filteredPayments.length} verified transactions received
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between">
          <div>
            <p className="text-xs font-medium text-slate-500">Total Expenses · {periodLabel}</p>
            <p className="text-2xl font-bold font-mono tabular-nums text-slate-900 mt-2">
              {formatCurrency(totalExpenses, currency)}
            </p>
          </div>
          <div className="mt-2 flex items-center justify-between gap-2">
            <p className="text-xs text-red-600 flex items-center gap-1">
              <ArrowDownRight className="w-3.5 h-3.5" />
              {filteredExpenses.length} recorded
            </p>
            <button
              type="button"
              onClick={() => onNavigate('expenses')}
              className="text-xs font-semibold text-[#0F294A] hover:underline whitespace-nowrap cursor-pointer"
            >
              Enter Expense →
            </button>
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500">Net Cash Balance · {periodLabel}</p>
          <p
            className={`text-2xl font-bold font-mono tabular-nums mt-2 ${
              netBalance >= 0 ? 'text-emerald-700' : 'text-red-600'
            }`}
          >
            {formatCurrency(netBalance, currency)}
          </p>
          <p className="text-xs text-slate-500 mt-2">Total Revenue minus Total Expenses</p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500">Outstanding Student Balances</p>
          <p className="text-2xl font-bold font-mono tabular-nums text-amber-700 mt-2">
            {formatCurrency(outstandingTotal, currency)}
          </p>
          <p className="text-xs text-slate-500 mt-2">
            {studentStatusCounts.partial + studentStatusCounts.unpaid} students with balance due
          </p>
        </div>
      </div>

      {/* Separate Fee Category Calculations (with School Fees, Exam & Computer Fee Expense Subtraction) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-semibold text-slate-600">School Fees (Day Students)</p>
            {canManageExpenses && (
              <button
                type="button"
                onClick={() => {
                  setQuickBucketModal('General');
                  setQuickExpTitle('');
                  setQuickExpAmount('');
                }}
                className="inline-flex items-center gap-0.5 px-2 py-0.5 text-[11px] font-semibold text-[#0F294A] bg-slate-100 border border-slate-300 rounded hover:bg-slate-200 whitespace-nowrap cursor-pointer"
              >
                <Plus className="w-3 h-3" />
                Expense
              </button>
            )}
          </div>
          <p className="text-lg font-bold font-mono tabular-nums text-slate-900">
            {formatCurrency(revenueSummary.schoolFees, currency)}
          </p>
          <div className="flex items-center justify-between text-[11px] font-mono tabular-nums text-slate-500 pt-1 border-t border-slate-100">
            <span className="text-red-600">
              Fees Exp: -{formatCurrency(expenseBuckets.general, currency)}
            </span>
            <span
              className={`font-bold ${
                netSchoolFees >= 0 ? 'text-emerald-700' : 'text-red-600'
              }`}
            >
              Net: {formatCurrency(netSchoolFees, currency)}
            </span>
          </div>
          <div className="flex items-center justify-between text-[11px] font-mono tabular-nums text-slate-500">
            <span>Exp: {formatCurrency(catBreakdown.schoolFees.expected, currency)}</span>
            <span className="text-amber-700 font-semibold">
              Bal: {formatCurrency(catBreakdown.schoolFees.balance, currency)}
            </span>
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <div>
              <p className="text-xs font-semibold text-slate-600">Computer Fee (JSS 1 &amp; JSS 2)</p>
              {jssCompStats.totalCount > 0 && (
                <p className="text-[11px] font-mono text-teal-700">
                  {jssCompStats.paidCount} / {jssCompStats.totalCount} JSS 1–2 paid
                </p>
              )}
            </div>
            <div className="flex items-center gap-1">
              {canRecordPayments && jssCompStats.unpaidCompCount > 0 && (
                <button
                  type="button"
                  disabled={settlingJssComp}
                  onClick={() => void handleSettleJssCompFromDash()}
                  className="px-2 py-0.5 text-[11px] font-semibold text-white bg-teal-700 rounded hover:bg-teal-800 disabled:opacity-50 whitespace-nowrap cursor-pointer"
                  title="Mark Computer Fee (₦2,000) paid for JSS 1 & JSS 2"
                >
                  {settlingJssComp ? '...' : `Settle (${jssCompStats.unpaidCompCount})`}
                </button>
              )}
              {canManageExpenses && (
                <button
                  type="button"
                  onClick={() => {
                    setQuickBucketModal('Computer Fee');
                    setQuickExpTitle('');
                    setQuickExpAmount('');
                  }}
                  className="inline-flex items-center gap-0.5 px-2 py-0.5 text-[11px] font-semibold text-teal-800 bg-teal-50 border border-teal-200 rounded hover:bg-teal-100 whitespace-nowrap cursor-pointer"
                >
                  <Plus className="w-3 h-3" />
                  Expense
                </button>
              )}
            </div>
          </div>
          <p className="text-lg font-bold font-mono tabular-nums text-teal-800">
            {formatCurrency(revenueSummary.computerFees, currency)}
          </p>
          <div className="flex items-center justify-between text-[11px] font-mono tabular-nums text-slate-500 pt-1 border-t border-slate-100">
            <span className="text-red-600">
              Comp Exp: -{formatCurrency(expenseBuckets.computerFees, currency)}
            </span>
            <span
              className={`font-bold ${
                netComputerFees >= 0 ? 'text-teal-800' : 'text-red-600'
              }`}
            >
              Net: {formatCurrency(netComputerFees, currency)}
            </span>
          </div>
          <div className="flex items-center justify-between text-[11px] font-mono tabular-nums text-slate-500">
            <span>Exp: {formatCurrency(catBreakdown.computerFees.expected, currency)}</span>
            <span className="text-amber-700 font-semibold">
              Bal: {formatCurrency(catBreakdown.computerFees.balance, currency)}
            </span>
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-semibold text-slate-600">Examination Fees (All Students)</p>
            {canManageExpenses && (
              <button
                type="button"
                onClick={() => {
                  setQuickBucketModal('Examination Fees');
                  setQuickExpTitle('');
                  setQuickExpAmount('');
                }}
                className="inline-flex items-center gap-0.5 px-2 py-0.5 text-[11px] font-semibold text-blue-800 bg-blue-50 border border-blue-200 rounded hover:bg-blue-100 whitespace-nowrap cursor-pointer"
              >
                <Plus className="w-3 h-3" />
                Expense
              </button>
            )}
          </div>
          <p className="text-lg font-bold font-mono tabular-nums text-blue-800">
            {formatCurrency(revenueSummary.examFees, currency)}
          </p>
          <div className="flex items-center justify-between text-[11px] font-mono tabular-nums text-slate-500 pt-1 border-t border-slate-100">
            <span className="text-red-600">
              Exam Exp: -{formatCurrency(expenseBuckets.examFees, currency)}
            </span>
            <span
              className={`font-bold ${
                netExamFees >= 0 ? 'text-blue-800' : 'text-red-600'
              }`}
            >
              Net: {formatCurrency(netExamFees, currency)}
            </span>
          </div>
          <div className="flex items-center justify-between text-[11px] font-mono tabular-nums text-slate-500">
            <span>Exp: {formatCurrency(catBreakdown.examFees.expected, currency)}</span>
            <span className="text-amber-700 font-semibold">
              Bal: {formatCurrency(catBreakdown.examFees.balance, currency)}
            </span>
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-1.5">
          <p className="text-xs font-semibold text-slate-600">PTA Levy (All Students)</p>
          <p className="text-lg font-bold font-mono tabular-nums text-amber-800">
            {formatCurrency(revenueSummary.ptaLevy, currency)}
          </p>
          <div className="flex items-center justify-between text-[11px] font-mono tabular-nums text-slate-500 pt-1 border-t border-slate-100">
            <span>Exp: {formatCurrency(catBreakdown.ptaLevy.expected, currency)}</span>
            <span className="text-amber-700 font-semibold">
              Bal: {formatCurrency(catBreakdown.ptaLevy.balance, currency)}
            </span>
          </div>
        </div>
      </div>

      {/* Itemized Weekly Expenses & Calculation Inside School Fees, Exam Fee & Computer Fee */}
      <FeeBucketBreakdown
        expenses={filteredExpenses}
        totalAllExpensesCount={expenses.length}
        schoolFeesCollected={revenueSummary.schoolFees}
        examFeesCollected={revenueSummary.examFees}
        computerFeesCollected={revenueSummary.computerFees}
        currency={currency}
        language={language}
        periodLabel={periodLabel}
        canManageExpenses={canManageExpenses}
        onAddExpense={(bucket) => {
          setQuickBucketModal(bucket);
          setQuickExpTitle('');
          setQuickExpAmount('');
        }}
        onOpenExpenses={() => onNavigate('expenses')}
        onShowAllPeriod={() => {
          setSelectedSessionId('');
          setSelectedTerm('ALL');
          setMode('termly');
        }}
      />

      {/* Number of Students in Each Class */}
      {classStudentCounts.length > 0 && (
        <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <div className="p-1.5 rounded-lg bg-slate-100 text-[#0F294A]">
                <Users className="w-4 h-4" />
              </div>
              <div>
                <h3 className="text-sm font-semibold text-slate-900">
                  {bi(
                    language,
                    'Number of Students in Each Class',
                    'عدد الطلاب في كل فصل'
                  )}
                </h3>
                <p className="text-xs text-slate-500">
                  {bi(
                    language,
                    'Click any class card to filter the paid and unpaid lists below.',
                    'انقر على أي فصل لتصفية القوائم أدناه.'
                  )}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <span className="px-2.5 py-1 text-xs font-mono font-bold text-[#0F294A] bg-slate-100 border border-slate-200 rounded-lg">
                {bi(language, 'Total:', 'الإجمالي:')} {activeStudents.length}{' '}
                {bi(language, 'students', 'طالب')}
              </span>
              {studentClassFilter && (
                <button
                  type="button"
                  onClick={() => setStudentClassFilter('')}
                  className="px-2.5 py-1 text-xs font-medium text-slate-600 border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer"
                >
                  {bi(language, 'Show All Classes', 'عرض كل الفصول')}
                </button>
              )}
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-5 gap-3">
            {classStudentCounts.map((cls) => {
              const isSelected =
                studentClassFilter !== '' &&
                (normalizeClassMatchKey(studentClassFilter) || studentClassFilter.trim().toLowerCase()) ===
                  (normalizeClassMatchKey(cls.classKey) || cls.classKey.trim().toLowerCase());
              return (
                <button
                  key={cls.classKey}
                  type="button"
                  onClick={() =>
                    setStudentClassFilter((prev) =>
                      prev &&
                      (normalizeClassMatchKey(prev) || prev.trim().toLowerCase()) ===
                        (normalizeClassMatchKey(cls.classKey) || cls.classKey.trim().toLowerCase())
                        ? ''
                        : cls.classKey
                    )
                  }
                  className={`text-left rounded-xl border p-3.5 transition-colors cursor-pointer ${
                    isSelected
                      ? 'bg-[#0F294A] text-white border-[#0F294A] shadow-sm'
                      : 'bg-slate-50/60 hover:bg-slate-100/80 border-slate-200 text-slate-900'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <p
                      dir="auto"
                      className={`text-xs font-semibold leading-snug ${
                        isSelected ? 'text-white' : 'text-[#0F294A]'
                      }`}
                    >
                      {cls.classLabel}
                    </p>
                  </div>
                  <p className="text-2xl font-bold font-mono tabular-nums mt-2">
                    {cls.total}
                    <span
                      className={`text-[11px] font-sans font-medium ml-1.5 ${
                        isSelected ? 'text-slate-200' : 'text-slate-500'
                      }`}
                    >
                      {bi(language, cls.total === 1 ? 'student' : 'students', 'طالب')}
                    </span>
                  </p>
                  <div
                    className={`mt-2 pt-2 border-t flex items-center justify-between text-[11px] font-mono tabular-nums ${
                      isSelected ? 'border-white/20 text-slate-100' : 'border-slate-200 text-slate-600'
                    }`}
                  >
                    <span className={isSelected ? 'text-emerald-200' : 'text-emerald-700 font-semibold'}>
                      {cls.paid} {bi(language, 'paid', 'مدفوع')}
                    </span>
                    <span className={isSelected ? 'text-amber-200' : 'text-red-600 font-semibold'}>
                      {cls.unpaid} {bi(language, 'unpaid', 'غير مدفوع')}
                    </span>
                  </div>
                  {(cls.male > 0 || cls.female > 0) && (
                    <p
                      className={`mt-1 text-[10px] font-mono ${
                        isSelected ? 'text-slate-300' : 'text-slate-500'
                      }`}
                    >
                      {cls.male} {bi(language, 'Male', 'ذكور')} · {cls.female}{' '}
                      {bi(language, 'Female', 'إناث')}
                    </p>
                  )}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* FRONT OF DASHBOARD: Students Paid (Grouped by Class) & Unpaid Students (Deletable if Not Paid) */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-semibold text-slate-900">
              {bi(
                language,
                'Students Payment List by Class (Front View)',
                'قائمة مدفوعات الطلاب حسب الفصول'
              )}
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              {bi(
                language,
                'All students who have paid appear grouped by class on the left. Unpaid students appear on the right and can be deleted.',
                'يظهر الطلاب الدافعون حسب الفصول على اليسار، والطلاب غير الدافعين على اليمين مع إمكانية حذفهم.'
              )}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative min-w-[180px]">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                dir="auto"
                value={studentSearch}
                onChange={(e) => setStudentSearch(e.target.value)}
                placeholder={bi(language, 'Find student...', 'ابحث عن طالب...')}
                className="w-full pl-8 pr-3 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
              />
            </div>
            <select
              value={studentClassFilter}
              onChange={(e) => setStudentClassFilter(e.target.value)}
              className="px-3 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
            >
              <option value="">{bi(language, 'All Classes', 'كل الفصول')}</option>
              {classOptions.map((c) => (
                <option key={c.value} value={c.value}>
                  {c.label}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={() => onNavigate('tracking')}
              className="text-xs font-semibold text-[#0F294A] hover:underline whitespace-nowrap cursor-pointer"
            >
              {bi(language, 'Full Tracking →', 'المتابعة الكاملة →')}
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
          {/* Left 7 cols: Paid Students Grouped by Class */}
          <div className="xl:col-span-7 border border-emerald-200 rounded-xl overflow-hidden bg-emerald-50/20">
            <div className="px-4 py-3 bg-emerald-50 border-b border-emerald-200 flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-emerald-900">
                {bi(language, 'Students That Paid (By Class)', 'الطلاب الدافعون (حسب الفصل)')}
              </span>
              <span className="text-xs font-mono font-bold text-emerald-800">
                {totalPaidStudents} {bi(language, 'paid', 'مدفوع')}
              </span>
            </div>

            <div className="max-h-[420px] overflow-y-auto divide-y divide-slate-200 bg-white">
              {paidByClass.length === 0 ? (
                <div className="py-10 text-center text-xs text-slate-500">
                  {bi(
                    language,
                    'No student payments match your current class or period filter.',
                    'لا توجد مدفوعات طلاب مطابقة للتصفية الحالية.'
                  )}
                </div>
              ) : (
                paidByClass.map((grp) => (
                  <div key={grp.classKey}>
                    <div className="px-4 py-2 bg-slate-50 border-b border-slate-100 flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-[#0F294A]" dir="auto">
                        {grp.classLabel}
                      </span>
                      <span className="text-[11px] font-mono font-semibold text-emerald-700">
                        {grp.rows.length} {bi(language, 'students', 'طالب')} ·{' '}
                        {formatCurrency(grp.collected, currency)}
                      </span>
                    </div>
                    <div className="divide-y divide-slate-100">
                      {grp.rows.map((l) => {
                        const display = formatStudentDisplayName(l.student, language);
                        const cumPaid = l.payments.reduce((s, p) => s + p.amountPaid, 0);
                        const hostelMatch = findHostelMatch(l.student);
                        const isHostelBusy = hostelBusyId === l.student.id;
                        return (
                          <div
                            key={l.student.id}
                            className="px-4 py-2.5 flex items-center justify-between gap-2 hover:bg-slate-50"
                          >
                            <div className="min-w-0">
                              <p dir="auto" className="text-xs font-semibold text-slate-900 truncate">
                                {display.primary}
                              </p>
                              <p className="text-[11px] text-slate-500 truncate">
                                {l.student.admissionNumber}
                                {display.secondary ? ` · ${display.secondary}` : ''}
                              </p>
                            </div>
                            <div className="flex items-center gap-2 shrink-0">
                              {(l.expectedComputerFees > 0 || isJss1Or2ClassName(l.student.className)) &&
                                (() => {
                                  const targetComp =
                                    l.expectedComputerFees > 0 ? l.expectedComputerFees : 2000;
                                  const compDone = l.paidComputerFees >= targetComp;
                                  if (compDone) {
                                    return (
                                      <span className="px-1.5 py-0.5 text-[10px] font-mono font-semibold text-teal-800 bg-teal-50 border border-teal-200 rounded whitespace-nowrap">
                                        Comp ✓
                                      </span>
                                    );
                                  }
                                  return canRecordPayments ? (
                                    <button
                                      type="button"
                                      disabled={compBusyId === l.student.id}
                                      onClick={() => void handleQuickMarkStudentComp(l)}
                                      className="px-2 py-0.5 text-[10px] font-semibold text-white bg-teal-700 rounded hover:bg-teal-800 disabled:opacity-50 whitespace-nowrap cursor-pointer"
                                      title="Mark Computer Fee (₦2,000) paid"
                                    >
                                      {compBusyId === l.student.id ? '...' : '+ Comp ₦2k'}
                                    </button>
                                  ) : (
                                    <span className="px-1.5 py-0.5 text-[10px] font-mono font-semibold text-amber-700 bg-amber-50 border border-amber-200 rounded whitespace-nowrap">
                                      Comp {formatCurrency(l.paidComputerFees, currency)}
                                    </span>
                                  );
                                })()}
                              {canManageHostelStudents && (
                                <button
                                  type="button"
                                  disabled={isHostelBusy}
                                  onClick={() => void handleToggleHostelFromDashboard(l.student)}
                                  className={`px-2 py-0.5 text-[10px] font-semibold rounded border whitespace-nowrap cursor-pointer ${
                                    hostelMatch
                                      ? 'bg-teal-700 text-white border-teal-700 hover:bg-teal-800'
                                      : 'bg-white text-slate-600 border-slate-300 hover:border-teal-600 hover:text-teal-700'
                                  }`}
                                  title={
                                    hostelMatch
                                      ? bi(language, 'In Hostel (click to remove from Hostel)', 'في السكن')
                                      : bi(language, 'Copy to Hostel Students & Fees', 'نسخ إلى طلاب السكن')
                                  }
                                >
                                  {isHostelBusy
                                    ? '...'
                                    : hostelMatch
                                      ? bi(language, '✓ Hostel', '✓ سكن')
                                      : bi(language, '+ Hostel', '+ سكن')}
                                </button>
                              )}
                              {canRecordPayments && onPayStudent && l.status === StudentFeeStatus.PARTIAL && (
                                <button
                                  type="button"
                                  onClick={() => onPayStudent(l.student.id)}
                                  className="px-2 py-0.5 text-[10px] font-semibold text-[#0F294A] bg-slate-100 border border-slate-300 rounded hover:bg-slate-200 whitespace-nowrap cursor-pointer"
                                >
                                  {bi(language, '+ Pay', '+ دفع')}
                                </button>
                              )}
                              <span
                                className={`text-[11px] font-semibold px-2 py-0.5 rounded ${
                                  l.status === StudentFeeStatus.PAID
                                    ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                    : 'bg-amber-50 text-amber-700 border border-amber-200'
                                }`}
                              >
                                {l.status === StudentFeeStatus.PAID
                                  ? bi(language, 'Paid', 'مدفوع')
                                  : bi(language, 'Partial', 'جزئي')}
                              </span>
                              <span className="text-xs font-mono tabular-nums font-bold text-emerald-700">
                                {formatCurrency(cumPaid, currency)}
                              </span>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>

          {/* Right 5 cols: Unpaid Students Grouped by Class (Delete if Student Has Not Paid) */}
          <div className="xl:col-span-5 border border-slate-200 rounded-xl overflow-hidden bg-slate-50/40">
            <div className="px-4 py-3 bg-slate-100 border-b border-slate-200 flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-slate-900">
                {bi(language, 'Not Paid Yet (By Class)', 'غير دافعين (حسب الفصل)')}
              </span>
              <span className="text-xs font-mono font-bold text-red-700">
                {totalUnpaidStudents} {bi(language, 'unpaid', 'غير مدفوع')}
              </span>
            </div>

            <div className="max-h-[420px] overflow-y-auto divide-y divide-slate-200 bg-white">
              {unpaidByClass.length === 0 ? (
                <div className="py-10 text-center text-xs text-slate-500">
                  {bi(
                    language,
                    'No unpaid students match your current filter.',
                    'لا يوجد طلاب غير دافعين حالياً.'
                  )}
                </div>
              ) : (
                unpaidByClass.map((grp) => (
                  <div key={grp.classKey}>
                    <div className="px-4 py-2 bg-slate-50 border-b border-slate-100 flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-[#0F294A]" dir="auto">
                        {grp.classLabel}
                      </span>
                      <span className="text-[11px] font-mono text-red-600 font-semibold">
                        {grp.rows.length} {bi(language, 'unpaid', 'غير مدفوع')}
                      </span>
                    </div>
                    <div className="divide-y divide-slate-100">
                      {grp.rows.map((l) => {
                        const display = formatStudentDisplayName(l.student, language);
                        const isConfirming = confirmDeleteId === l.student.id;
                        const isDeleting = deletingStudentId === l.student.id;
                        const hostelMatch = findHostelMatch(l.student);
                        const isHostelBusy = hostelBusyId === l.student.id;
                        return (
                          <div
                            key={l.student.id}
                            className="px-4 py-2.5 flex items-center justify-between gap-2 hover:bg-slate-50"
                          >
                            <div className="min-w-0">
                              <p dir="auto" className="text-xs font-semibold text-slate-900 truncate">
                                {display.primary}
                              </p>
                              <p className="text-[11px] text-slate-500 font-mono truncate">
                                {l.student.admissionNumber} · Due:{' '}
                                {formatCurrency(l.balance, currency)}
                              </p>
                            </div>

                            <div className="flex items-center gap-1 shrink-0">
                              {canManageHostelStudents && (
                                <button
                                  type="button"
                                  disabled={isHostelBusy}
                                  onClick={() => void handleToggleHostelFromDashboard(l.student)}
                                  className={`px-2 py-1 text-[10px] font-semibold rounded border whitespace-nowrap cursor-pointer ${
                                    hostelMatch
                                      ? 'bg-teal-700 text-white border-teal-700 hover:bg-teal-800'
                                      : 'bg-white text-slate-600 border-slate-300 hover:border-teal-600 hover:text-teal-700'
                                  }`}
                                  title={
                                    hostelMatch
                                      ? bi(language, 'In Hostel (click to remove from Hostel)', 'في السكن')
                                      : bi(language, 'Copy to Hostel Students & Fees', 'نسخ إلى طلاب السكن')
                                  }
                                >
                                  {isHostelBusy
                                    ? '...'
                                    : hostelMatch
                                      ? bi(language, '✓ Hostel', '✓ سكن')
                                      : bi(language, '+ Hostel', '+ سكن')}
                                </button>
                              )}
                              {canRecordPayments && onPayStudent && (
                                <button
                                  type="button"
                                  onClick={() => onPayStudent(l.student.id)}
                                  className="px-2 py-1 text-[11px] font-semibold text-[#0F294A] bg-slate-100 border border-slate-300 rounded hover:bg-slate-200 whitespace-nowrap cursor-pointer"
                                >
                                  {bi(language, '+ Pay', '+ دفع')}
                                </button>
                              )}
                              {canManageSettings &&
                                (isConfirming ? (
                                  <>
                                    <button
                                      type="button"
                                      disabled={isDeleting}
                                      onClick={() => void handleDeleteUnpaidStudent(l)}
                                      className="px-2 py-1 text-[11px] font-semibold text-white bg-red-600 rounded hover:bg-red-700 disabled:opacity-50 cursor-pointer"
                                    >
                                      {isDeleting ? '...' : bi(language, 'Delete', 'تأكيد')}
                                    </button>
                                    <button
                                      type="button"
                                      disabled={isDeleting}
                                      onClick={() => setConfirmDeleteId(null)}
                                      className="px-2 py-1 text-[11px] font-medium text-slate-600 border border-slate-300 rounded hover:bg-slate-100 cursor-pointer"
                                    >
                                      {bi(language, 'No', 'إلغاء')}
                                    </button>
                                  </>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() => setConfirmDeleteId(l.student.id)}
                                    title={bi(
                                      language,
                                      'Delete unpaid student completely',
                                      'حذف الطالب غير الدافع بالكامل'
                                    )}
                                    className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-red-600 border border-red-200 rounded hover:bg-red-50 cursor-pointer"
                                  >
                                    <Trash2 className="w-3 h-3" />
                                    {bi(language, 'Delete', 'حذف')}
                                  </button>
                                ))}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Student Status Counts */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-4 flex items-center justify-between">
          <p className="text-xs text-slate-500">Students Fully Paid</p>
          <p className="text-lg font-bold font-mono tabular-nums text-emerald-700">
            {studentStatusCounts.paid}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4 flex items-center justify-between">
          <p className="text-xs text-slate-500">Partially Paid Students</p>
          <p className="text-lg font-bold font-mono tabular-nums text-amber-700">
            {studentStatusCounts.partial}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4 flex items-center justify-between">
          <p className="text-xs text-slate-500">Unpaid Students</p>
          <p className="text-lg font-bold font-mono tabular-nums text-red-600">
            {studentStatusCounts.unpaid}
          </p>
        </div>
      </div>

      {/* Dedicated Hostel School Fees Box (Completely Separate from General School Fees) */}
      <div className="bg-teal-50/60 border border-teal-200 rounded-xl p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div className="flex items-start gap-2.5">
            <div className="p-2 rounded-lg bg-teal-700 text-white shrink-0">
              <Building2 className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-semibold text-teal-950">
                Hostel School Fees · Separate Box ({periodLabel})
              </h3>
              <p className="text-xs text-teal-800">
                Calculated separately from general day-student school fees. Hostel Exam Fees &amp; PTA Levies are included in the general totals above.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('hostel-fees')}
            className="text-xs font-semibold text-teal-900 hover:underline whitespace-nowrap shrink-0 cursor-pointer"
          >
            Open Hostel Fees →
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="bg-white border border-teal-200/80 rounded-lg p-4">
            <p className="text-xs text-slate-500">Hostel School Fees Collected</p>
            <p className="text-lg font-bold font-mono tabular-nums text-emerald-700 mt-1">
              {formatCurrency(hostelBoxSummary.collectedPeriod, currency)}
            </p>
          </div>
          <div className="bg-white border border-teal-200/80 rounded-lg p-4">
            <p className="text-xs text-slate-500">Expected Hostel School Fees</p>
            <p className="text-lg font-bold font-mono tabular-nums text-slate-900 mt-1">
              {formatCurrency(hostelBoxSummary.expected, currency)}
            </p>
          </div>
          <div className="bg-white border border-teal-200/80 rounded-lg p-4">
            <p className="text-xs text-slate-500">Hostel Outstanding Balance</p>
            <p className="text-lg font-bold font-mono tabular-nums text-amber-700 mt-1">
              {formatCurrency(hostelBoxSummary.outstanding, currency)}
            </p>
          </div>
          <div className="bg-white border border-teal-200/80 rounded-lg p-4">
            <p className="text-xs text-slate-500">Hostel Students</p>
            <p className="text-lg font-bold font-mono tabular-nums text-[#0F294A] mt-1">
              {hostelBoxSummary.studentCount}
            </p>
          </div>
        </div>
      </div>

      {/* Interactive Charts Row 1 */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
        <div className="xl:col-span-8 bg-white border border-slate-200 rounded-xl p-5">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h3 className="text-sm font-semibold text-slate-900">
                Monthly Revenue vs Expenditure ({selectedYear})
              </h3>
              <p className="text-xs text-slate-500">
                Actual cash collected vs recorded school expenses across months
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('reports')}
              className="text-xs font-medium text-[#0F294A] hover:underline cursor-pointer"
            >
              Open Financial Reports
            </button>
          </div>
          <div className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={monthlySeries} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                <XAxis dataKey="month" tick={{ fontSize: 11, fill: '#64748B' }} />
                <YAxis
                  tick={{ fontSize: 11, fill: '#64748B' }}
                  tickFormatter={(v) => `${currency}${Number(v / 1000).toFixed(0)}k`}
                />
                <Tooltip
                  formatter={(value) => formatCurrency(Number(value), currency)}
                  contentStyle={{ fontSize: 12, borderRadius: 8, borderColor: '#E2E8F0' }}
                />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                <Bar dataKey="income" name="Monthly Income" fill="#0F294A" radius={[4, 4, 0, 0]} />
                <Bar dataKey="expenses" name="Monthly Expenses" fill="#DC2626" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="xl:col-span-4 bg-white border border-slate-200 rounded-xl p-5">
          <h3 className="text-sm font-semibold text-slate-900">Fee Collection by Category</h3>
          <p className="text-xs text-slate-500 mb-4">{periodLabel}</p>
          <div className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={categoryBreakdownData}
                layout="vertical"
                margin={{ top: 8, right: 16, left: 10, bottom: 0 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" horizontal={false} />
                <XAxis
                  type="number"
                  tick={{ fontSize: 11, fill: '#64748B' }}
                  tickFormatter={(v) => `${currency}${Number(v / 1000).toFixed(0)}k`}
                />
                <YAxis
                  type="category"
                  dataKey="name"
                  width={90}
                  tick={{ fontSize: 11, fill: '#334155' }}
                />
                <Tooltip
                  formatter={(value) => formatCurrency(Number(value), currency)}
                  contentStyle={{ fontSize: 12, borderRadius: 8, borderColor: '#E2E8F0' }}
                />
                <Bar dataKey="amount" name="Collected" radius={[0, 4, 4, 0]}>
                  {categoryBreakdownData.map((entry) => (
                    <Cell key={entry.name} fill={entry.color} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Interactive Charts Row 2 */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
        <div className="xl:col-span-5 bg-white border border-slate-200 rounded-xl p-5">
          <h3 className="text-sm font-semibold text-slate-900">Fee Collection Trend ({selectedYear})</h3>
          <p className="text-xs text-slate-500 mb-4">Cumulative monthly tuition &amp; levy trajectory</p>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={monthlySeries} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                <XAxis dataKey="month" tick={{ fontSize: 11, fill: '#64748B' }} />
                <YAxis
                  tick={{ fontSize: 11, fill: '#64748B' }}
                  tickFormatter={(v) => `${currency}${Number(v / 1000).toFixed(0)}k`}
                />
                <Tooltip
                  formatter={(value) => formatCurrency(Number(value), currency)}
                  contentStyle={{ fontSize: 12, borderRadius: 8, borderColor: '#E2E8F0' }}
                />
                <Area
                  type="monotone"
                  dataKey="income"
                  name="Total Collected"
                  stroke="#0F294A"
                  fill="#0F294A"
                  fillOpacity={0.12}
                  strokeWidth={2}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="xl:col-span-4 bg-white border border-slate-200 rounded-xl p-5">
          <div className="flex items-center justify-between mb-1">
            <h3 className="text-sm font-semibold text-slate-900">Outstanding Fees by Class</h3>
            <button
              type="button"
              onClick={() => onNavigate('tracking')}
              className="text-xs font-medium text-[#0F294A] hover:underline cursor-pointer"
            >
              View Tracking
            </button>
          </div>
          <p className="text-xs text-slate-500 mb-4">Collected vs remaining unpaid balances</p>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={classOutstandingData} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                <XAxis dataKey="className" tick={{ fontSize: 11, fill: '#64748B' }} />
                <YAxis
                  tick={{ fontSize: 11, fill: '#64748B' }}
                  tickFormatter={(v) => `${currency}${Number(v / 1000).toFixed(0)}k`}
                />
                <Tooltip
                  formatter={(value) => formatCurrency(Number(value), currency)}
                  contentStyle={{ fontSize: 12, borderRadius: 8, borderColor: '#E2E8F0' }}
                />
                <Legend wrapperStyle={{ fontSize: 11 }} />
                <Bar dataKey="collected" name="Collected" fill="#16A34A" radius={[3, 3, 0, 0]} />
                <Bar dataKey="outstanding" name="Outstanding" fill="#D97706" radius={[3, 3, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="xl:col-span-3 bg-white border border-slate-200 rounded-xl p-5">
          <h3 className="text-sm font-semibold text-slate-900">Student Fee Status</h3>
          <p className="text-xs text-slate-500 mb-2">
            Active students ({activeStudents.length})
            {studentStatusCounts.scholarship > 0
              ? ` · ${studentStatusCounts.scholarship} scholarship`
              : ''}
          </p>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={statusChartData}
                  dataKey="value"
                  nameKey="name"
                  innerRadius={45}
                  outerRadius={72}
                  paddingAngle={2}
                >
                  {statusChartData.map((item) => (
                    <Cell key={item.name} fill={item.color} />
                  ))}
                </Pie>
                <Tooltip contentStyle={{ fontSize: 12, borderRadius: 8, borderColor: '#E2E8F0' }} />
                <Legend wrapperStyle={{ fontSize: 11 }} />
              </PieChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Quick School Fees / Exam / Computer Fee Expense Modal */}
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
              <p className="text-xs text-slate-500">
                This expense will be added under{' '}
                <strong>{getExpenseBucketDisplayName(quickBucketModal)}</strong> and automatically subtracted from collected{' '}
                {getExpenseBucketDisplayName(quickBucketModal)}.
              </p>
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
                  placeholder={
                    quickBucketModal === 'Computer Fee'
                      ? 'e.g. Keyboard, Mouse, Monitor Repair, Printer Ink...'
                      : quickBucketModal === 'Examination Fees'
                        ? 'e.g. Question Paper Printing, Ink, Chalk, Invigilation...'
                        : 'e.g. Petrol, Photocopy, Book, Chalk, Water...'
                  }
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
                  placeholder="0"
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
                  className="px-4 py-2 text-xs font-semibold text-white bg-[#0F294A] rounded-lg hover:bg-[#163864] disabled:opacity-60 cursor-pointer"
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
    </div>
  );
}
