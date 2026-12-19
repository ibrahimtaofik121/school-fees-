import { useEffect, useMemo, useState } from 'react';
import { ArrowLeft, Award, Building2, Check, CheckCircle2, Download, Receipt, Search, X } from 'lucide-react';
import { useFinance } from '@/src/context/FinanceContext';
import {
  buildStudentLedgers,
  formatCurrency,
  formatSavedClassLabel,
  formatStudentDisplayName,
  isJss1Or2ClassName,
  MONTH_NAMES,
  STANDARD_HOSTEL_SCHOOL_FEE,
  summarizeExpensesByBucket,
  summarizeLedgersByCategory,
} from '@/src/lib/calculations';
import { exportTableToExcel, exportTableToPdf } from '@/src/lib/exports';
import { bi, t } from '@/src/lib/i18n';
import {
  HostelStudent,
  PaymentMethod,
  PaymentRecord,
  Student,
  StudentFeeStatus,
  StudentGender,
  StudentLedgerSummary,
  TermName,
} from '@/src/types/finance';

export function StudentPaymentTrackingView({
  onSelectStudentHistory,
  onRecordPayment,
  onOpenReceipt,
  onOpenHostel,
}: {
  onSelectStudentHistory: (student: Student) => void;
  onRecordPayment: (studentId: string) => void;
  onOpenReceipt?: (payment: PaymentRecord) => void;
  onOpenHostel?: () => void;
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
    expenses,
    settings,
    setActiveTerm,
    canManageHostelStudents,
    canRecordPayments,
    registerHostelStudent,
    deleteHostelStudent,
    markStudentFullyPaid,
    markStudentComputerFeePaid,
    settleJssComputerFees,
    recordQuickStudentPayment,
  } = useFinance();

  const activeSession =
    sessions.find((s) => s.id === settings.activeSessionId) ||
    sessions.find((s) => s.isActive) ||
    sessions[0];

  const [search, setSearch] = useState('');
  const [classFilter, setClassFilter] = useState('');
  const [sessionId, setSessionId] = useState(activeSession?.id || '');
  const [term, setTerm] = useState<TermName | 'ALL'>(settings.activeTerm || TermName.FIRST);

  useEffect(() => {
    setTerm(settings.activeTerm || TermName.FIRST);
  }, [settings.activeTerm]);
  const [monthFilterEnabled, setMonthFilterEnabled] = useState(false);
  const [selectedMonth, setSelectedMonth] = useState('12');
  const [selectedYear, setSelectedYear] = useState(2026);
  const [statusFilter, setStatusFilter] = useState<'ALL' | StudentFeeStatus>('ALL');
  const [genderFilter, setGenderFilter] = useState<'ALL' | StudentGender>('ALL');

  const [rowAmounts, setRowAmounts] = useState<Record<string, string>>({});
  const [quickMethod, setQuickMethod] = useState<PaymentMethod>(PaymentMethod.CASH);
  const [processingId, setProcessingId] = useState<string | null>(null);
  const [hostelBusyId, setHostelBusyId] = useState<string | null>(null);
  const [settlingJssComp, setSettlingJssComp] = useState(false);
  const [confirmSettleAllJss, setConfirmSettleAllJss] = useState(false);
  const [banner, setBanner] = useState('');
  const [lastPaidReceipt, setLastPaidReceipt] = useState<PaymentRecord | null>(null);
  const [errorMsg, setErrorMsg] = useState('');
  const [feePromptLedger, setFeePromptLedger] = useState<StudentLedgerSummary | null>(null);
  const [feePromptAmount, setFeePromptAmount] = useState('30000');

  const effectiveSessionId = sessionId || activeSession?.id || '';
  const effectiveSession = sessions.find((s) => s.id === effectiveSessionId) || activeSession;
  const effectiveTerm: TermName = term === 'ALL' ? settings.activeTerm || TermName.FIRST : term;
  const monthCode = monthFilterEnabled ? `${selectedYear}-${selectedMonth}` : undefined;
  const currency = settings.currencySymbol || '₦';

  const hostelMatchMaps = useMemo(() => {
    const byAdm = new Map<string, HostelStudent>();
    const byName = new Map<string, HostelStudent>();
    for (const hs of hostelStudents) {
      const adm = hs.admissionNumber.trim().toLowerCase();
      const name = hs.fullName.trim().toLowerCase();
      if (adm) byAdm.set(adm, hs);
      if (name) byName.set(name, hs);
    }
    return { byAdm, byName };
  }, [hostelStudents]);

  function findHostelMatch(student: Student): HostelStudent | undefined {
    const adm = student.admissionNumber.trim().toLowerCase();
    const name = student.fullName.trim().toLowerCase();
    return (
      (adm ? hostelMatchMaps.byAdm.get(adm) : undefined) ||
      (name ? hostelMatchMaps.byName.get(name) : undefined)
    );
  }

  async function handleAddStudentToHostel(student: Student) {
    if (findHostelMatch(student)) return;
    const targetSession =
      sessions.find((s) => s.id === student.academicSessionId) || effectiveSession || activeSession;
    if (!targetSession) return;
    setErrorMsg('');
    setHostelBusyId(student.id);
    try {
      const admLower = student.admissionNumber.trim().toLowerCase();
      const admTaken = admLower ? hostelMatchMaps.byAdm.has(admLower) : false;
      await registerHostelStudent({
        fullName: student.fullName,
        fullNameArabic: student.fullNameArabic || '',
        gender: student.gender || '',
        admissionNumber: admTaken ? '' : student.admissionNumber,
        className: student.className || '',
        hostelWing: '',
        guardianName: student.guardianName || 'Parent / Guardian',
        guardianPhone: '',
        academicSessionId: targetSession.id,
        academicSessionName: targetSession.name,
        hostelFeeAmount: STANDARD_HOSTEL_SCHOOL_FEE,
        status: student.status,
      });
      setBanner(
        bi(
          language,
          `"${student.fullName}" added to Hostel Students & Fees (kept in Students too).`,
          `تمت إضافة "${student.fullName}" إلى طلاب السكن مع بقائه في قائمة الطلاب.`
        )
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to add student to hostel.');
    } finally {
      setHostelBusyId(null);
    }
  }

  async function handleRemoveStudentFromHostel(student: Student, hostelStudent: HostelStudent) {
    setErrorMsg('');
    setHostelBusyId(student.id);
    try {
      await deleteHostelStudent(hostelStudent.id);
      setBanner(
        bi(
          language,
          `"${student.fullName}" removed from Hostel Students (kept in regular Students).`,
          `تمت إزالة "${student.fullName}" من طلاب السكن (مع بقائه في قائمة الطلاب).`
        )
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to remove student from hostel.');
    } finally {
      setHostelBusyId(null);
    }
  }

  const allActiveLedgers = useMemo(
    () =>
      buildStudentLedgers({
        students: students.filter((s) => s.status === 'Active'),
        feeStructures,
        payments,
        sessionId: effectiveSessionId,
        term,
        monthFilter: monthCode,
        hostelStudents,
        hostelFeeStructures,
      }),
    [students, hostelStudents, feeStructures, hostelFeeStructures, payments, effectiveSessionId, term, monthCode]
  );

  const ledgers = useMemo(() => {
    const q = search.trim().toLowerCase();
    return allActiveLedgers.filter((row) => {
      if (classFilter && row.student.className !== classFilter) return false;
      if (statusFilter !== 'ALL' && row.status !== statusFilter) return false;
      if (genderFilter !== 'ALL' && row.student.gender !== genderFilter) return false;
      if (!q) return true;
      return (
        row.student.fullName.toLowerCase().includes(q) ||
        (row.student.fullNameArabic || '').toLowerCase().includes(q) ||
        row.student.admissionNumber.toLowerCase().includes(q) ||
        row.student.className.toLowerCase().includes(q)
      );
    });
  }, [allActiveLedgers, classFilter, statusFilter, genderFilter, search]);

  const jssCompStats = useMemo(() => {
    const jssRows = allActiveLedgers.filter(
      (l) =>
        l.status !== StudentFeeStatus.SCHOLARSHIP &&
        isJss1Or2ClassName(l.student.className)
    );
    let paidCount = 0;
    let unpaidCompCount = 0;
    let unpaidAnyCount = 0;
    let collected = 0;
    let expected = 0;

    jssRows.forEach((l) => {
      const targetComp = l.expectedComputerFees > 0 ? l.expectedComputerFees : 2000;
      const due = Math.max(0, targetComp - l.paidComputerFees);
      expected += targetComp;
      collected += l.paidComputerFees;
      if (due <= 0) paidCount += 1;
      else unpaidCompCount += 1;
      if (l.status !== StudentFeeStatus.PAID) unpaidAnyCount += 1;
    });

    return {
      rows: jssRows,
      totalCount: jssRows.length,
      paidCount,
      unpaidCompCount,
      unpaidAnyCount,
      collected,
      expected,
    };
  }, [allActiveLedgers]);

  const categoryBreakdown = useMemo(
    () => summarizeLedgersByCategory(ledgers),
    [ledgers]
  );

  const totals = useMemo(
    () =>
      ledgers.reduce(
        (acc, l) => ({
          school: acc.school + l.paidSchoolFees,
          computer: acc.computer + l.paidComputerFees,
          exam: acc.exam + l.paidExamFees,
          pta: acc.pta + l.paidPtaLevy,
          paid: acc.paid + l.totalPaid,
          balance: acc.balance + l.balance,
        }),
        { school: 0, computer: 0, exam: 0, pta: 0, paid: 0, balance: 0 }
      ),
    [ledgers]
  );

  async function handleMarkPaid(ledger: StudentLedgerSummary, customFee?: number) {
    setErrorMsg('');
    if (!effectiveSession) {
      setErrorMsg('Please create or select an Academic Session first.');
      return;
    }
    if (ledger.totalExpected <= 0 && !customFee) {
      setFeePromptLedger(ledger);
      setFeePromptAmount('30000');
      return;
    }

    setProcessingId(ledger.student.id);
    try {
      const receipt = await markStudentFullyPaid({
        ledger,
        sessionId: effectiveSession.id,
        sessionName: effectiveSession.name,
        term: effectiveTerm,
        paymentMethod: quickMethod,
        customTotalFee: customFee,
      });
      setFeePromptLedger(null);
      setLastPaidReceipt(receipt || null);
      setBanner(
        bi(
          language,
          `${ledger.student.fullName} marked Fully Paid.`,
          `تم تحديد ${ledger.student.fullName} كمدفوع بالكامل.`
        )
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to mark paid.');
    } finally {
      setProcessingId(null);
    }
  }

  async function handleMarkComputerPaid(ledger: StudentLedgerSummary) {
    setErrorMsg('');
    if (!effectiveSession) {
      setErrorMsg('Please create or select an Academic Session first.');
      return;
    }
    setProcessingId(ledger.student.id);
    try {
      const receipt = await markStudentComputerFeePaid({
        ledger,
        sessionId: effectiveSession.id,
        sessionName: effectiveSession.name,
        term: effectiveTerm,
        paymentMethod: quickMethod,
      });
      setLastPaidReceipt(receipt || null);
      setBanner(
        bi(
          language,
          `Computer Fee (${formatCurrency(receipt.amountPaid, currency)}) marked paid for ${ledger.student.fullName}.`,
          `تم تسجيل رسوم الحاسوب (${formatCurrency(receipt.amountPaid, currency)}) للطالب ${ledger.student.fullName}.`
        )
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to mark Computer Fee paid.');
    } finally {
      setProcessingId(null);
    }
  }

  async function handleSettleAllJss(mode: 'COMP_ONLY' | 'ALL_FEES_WITH_COMP') {
    setErrorMsg('');
    if (!effectiveSession) {
      setErrorMsg('Please create or select an Academic Session first.');
      return;
    }
    setSettlingJssComp(true);
    try {
      const res = await settleJssComputerFees({
        ledgers: jssCompStats.rows,
        sessionId: effectiveSession.id,
        sessionName: effectiveSession.name,
        term: effectiveTerm,
        mode,
        paymentMethod: quickMethod,
      });
      setConfirmSettleAllJss(false);
      setBanner(
        res.updatedCount === 0
          ? bi(
              language,
              'All active JSS 1 & JSS 2 students already have their Computer Fees settled.',
              'جميع طلاب الصف الأول والثاني الإعدادي مسددو رسوم الحاسوب بالفعل.'
            )
          : bi(
              language,
              `Marked paid for ${res.updatedCount} JSS 1 & JSS 2 student(s) (${formatCurrency(res.totalAdded, currency)} added).`,
              `تم تحديد الدفع لـ ${res.updatedCount} طالب (${formatCurrency(res.totalAdded, currency)}).`
            )
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to settle JSS Computer Fees.');
    } finally {
      setSettlingJssComp(false);
    }
  }

  async function handleInlineAmountPay(ledger: StudentLedgerSummary) {
    setErrorMsg('');
    const amt = Number(rowAmounts[ledger.student.id] || '');
    if (!Number.isFinite(amt) || amt <= 0) {
      setErrorMsg('Enter a valid amount paid greater than zero.');
      return;
    }
    if (!effectiveSession) return;

    setProcessingId(ledger.student.id);
    try {
      const { primaryPayment, remainingBalance } = await recordQuickStudentPayment({
        ledger,
        sessionId: effectiveSession.id,
        sessionName: effectiveSession.name,
        term: effectiveTerm,
        amountPaid: amt,
        paymentMethod: quickMethod,
      });
      setRowAmounts((prev) => ({ ...prev, [ledger.student.id]: '' }));
      setLastPaidReceipt(primaryPayment || null);
      setBanner(
        bi(
          language,
          `Saved ${formatCurrency(amt, currency)} for ${ledger.student.fullName}. Balance: ${formatCurrency(remainingBalance, currency)}.`,
          `تم حفظ ${formatCurrency(amt, currency)} للطالب ${ledger.student.fullName}. المتبقي: ${formatCurrency(remainingBalance, currency)}.`
        )
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to record payment.');
    } finally {
      setProcessingId(null);
    }
  }

  function exportTracking(type: 'pdf' | 'excel') {
    const columns = [
      'Student Name',
      'Arabic Name',
      'Gender',
      'Admission No.',
      'Class',
      'School Fees',
      'Computer Fee',
      'Exam Fee',
      'PTA Levy',
      'Total Paid',
      'Balance',
      'Status',
    ];
    const rows = ledgers.map((l) => [
      l.student.fullName,
      l.student.fullNameArabic || '',
      l.student.gender || '',
      l.student.admissionNumber,
      formatSavedClassLabel(l.student.className, schoolClasses, language, '—'),
      l.paidSchoolFees,
      l.paidComputerFees,
      l.paidExamFees,
      l.paidPtaLevy,
      l.totalPaid,
      l.balance,
      l.status,
    ]);
    if (type === 'excel') {
      exportTableToExcel({
        sheetName: 'Student Payment Tracking',
        columns,
        rows,
        filename: 'student-payment-tracking.xlsx',
      });
    } else {
      exportTableToPdf({
        title: 'Student Payment Tracking Register',
        subtitle: `Term: ${term}${monthCode ? ` · Month Filter: ${monthCode}` : ''}`,
        schoolName: settings.schoolName,
        columns,
        rows: ledgers.map((l) => [
          l.student.fullName,
          l.student.fullNameArabic || '—',
          l.student.gender || '—',
          l.student.admissionNumber,
          formatSavedClassLabel(l.student.className, schoolClasses, language, '—'),
          formatCurrency(l.paidSchoolFees, currency),
          formatCurrency(l.paidComputerFees, currency),
          formatCurrency(l.paidExamFees, currency),
          formatCurrency(l.paidPtaLevy, currency),
          formatCurrency(l.totalPaid, currency),
          l.status === StudentFeeStatus.SCHOLARSHIP
            ? 'Exempt'
            : l.balance === 0 && l.totalExpected > 0
              ? 'Paid'
              : formatCurrency(l.balance, currency),
          l.status,
        ]),
        summaryLines: [
          `Total Collected (Displayed View): ${formatCurrency(totals.paid, currency)} | Total Outstanding Balance: ${formatCurrency(totals.balance, currency)}`,
        ],
        filename: 'student-payment-tracking.pdf',
      });
    }
  }

  return (
    <div className="space-y-6">
      {banner && (
        <div className="p-3.5 bg-emerald-50 border border-emerald-200 rounded-xl text-xs text-emerald-800 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{banner}</span>
          </div>
          <div className="flex items-center gap-2">
            {lastPaidReceipt && onOpenReceipt && (
              <button
                type="button"
                onClick={() => onOpenReceipt(lastPaidReceipt)}
                className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-[#0F294A] bg-white border border-emerald-300 rounded-md hover:bg-emerald-100 cursor-pointer"
              >
                <Receipt className="w-3 h-3" />
                {bi(language, 'View Receipt', 'عرض الإيصال')}
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                setBanner('');
                setLastPaidReceipt(null);
              }}
              className="cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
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

      <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3 flex-1">
            <div className="relative flex-1 min-w-[220px] max-w-xs">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                dir="auto"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={t(language, 'searchPlaceholder')}
                className="w-full pl-9 pr-3 py-2 text-xs bg-white border border-slate-300 rounded-lg"
              />
            </div>

            <select
              value={classFilter}
              onChange={(e) => setClassFilter(e.target.value)}
              className="px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg"
            >
              <option value="">{t(language, 'allClasses')}</option>
              {classOptions.map((c) => (
                <option key={c.value} value={c.value}>
                  {c.label}
                </option>
              ))}
            </select>

            <select
              value={effectiveSessionId}
              onChange={(e) => setSessionId(e.target.value)}
              className="px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg"
            >
              <option value="">{t(language, 'allSessions')}</option>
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
              className="px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg"
            >
              <option value="ALL">{bi(language, 'All Terms', 'كل الفصول الدراسية')}</option>
              {Object.values(TermName).map((tm) => (
                <option key={tm} value={tm}>
                  {tm}
                </option>
              ))}
            </select>

            {canRecordPayments && (
              <select
                value={quickMethod}
                onChange={(e) => setQuickMethod(e.target.value as PaymentMethod)}
                className="px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg"
                title="Default quick payment method"
              >
                {Object.values(PaymentMethod).map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </select>
            )}
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => exportTracking('excel')}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              Excel
            </button>
            <button
              type="button"
              onClick={() => exportTracking('pdf')}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              PDF
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-slate-100">
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg">
              {(
                [
                  'ALL',
                  StudentFeeStatus.PAID,
                  StudentFeeStatus.PARTIAL,
                  StudentFeeStatus.UNPAID,
                  StudentFeeStatus.SCHOLARSHIP,
                ] as const
              ).map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setStatusFilter(st)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md cursor-pointer ${
                    statusFilter === st ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
                  }`}
                >
                  {st === 'ALL'
                    ? t(language, 'all')
                    : st === StudentFeeStatus.PAID
                      ? t(language, 'fullyPaid')
                      : st === StudentFeeStatus.PARTIAL
                        ? t(language, 'partiallyPaid')
                        : st === StudentFeeStatus.SCHOLARSHIP
                          ? t(language, 'scholarshipLabel')
                          : t(language, 'unpaid')}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
              {(['ALL', 'Male', 'Female'] as const).map((g) => (
                <button
                  key={g}
                  type="button"
                  onClick={() => setGenderFilter(g)}
                  className={`px-2.5 py-1.5 text-xs font-medium rounded-md cursor-pointer ${
                    genderFilter === g ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
                  }`}
                >
                  {g === 'ALL'
                    ? bi(language, 'All Genders', 'الكل')
                    : g === 'Male'
                      ? t(language, 'maleLabel')
                      : t(language, 'femaleLabel')}
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs">
            <label className="inline-flex items-center gap-2 text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={monthFilterEnabled}
                onChange={(e) => setMonthFilterEnabled(e.target.checked)}
                className="rounded border-slate-300"
              />
              {bi(language, 'Filter payments by month', 'تصفية المدفوعات بالشهر')}
            </label>
            {monthFilterEnabled && (
              <>
                <select
                  value={selectedMonth}
                  onChange={(e) => setSelectedMonth(e.target.value)}
                  className="px-2.5 py-1 border border-slate-300 rounded-lg bg-white"
                >
                  {MONTH_NAMES.map((name, idx) => (
                    <option key={name} value={String(idx + 1).padStart(2, '0')}>
                      {name}
                    </option>
                  ))}
                </select>
                <select
                  value={selectedYear}
                  onChange={(e) => setSelectedYear(Number(e.target.value))}
                  className="px-2.5 py-1 border border-slate-300 rounded-lg bg-white"
                >
                  {[2025, 2026, 2027, 2028].map((y) => (
                    <option key={y} value={y}>
                      {y}
                    </option>
                  ))}
                </select>
              </>
            )}
          </div>
        </div>
      </div>

      {/* Separate Fee Category Calculations */}
      {(() => {
        const scopedExpenses = expenses.filter(
          (e) =>
            (!effectiveSessionId || e.academicSessionId === effectiveSessionId) &&
            (term === 'ALL' || e.term === term) &&
            (!monthCode || e.expenseMonth === monthCode)
        );
        const expBuckets = summarizeExpensesByBucket(scopedExpenses);
        return (
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
            {[
              {
                title: bi(language, 'School Fees (Day Students)', 'الرسوم الدراسية (النهاري)'),
                paid: categoryBreakdown.schoolFees.paidInView,
                expected: categoryBreakdown.schoolFees.expected,
                balance: categoryBreakdown.schoolFees.balance,
                color: 'text-slate-900',
                expenseTotal: null as number | null,
              },
              {
                title: bi(language, 'Computer Fee (JSS 1 & JSS 2)', 'رسوم الحاسوب'),
                paid: categoryBreakdown.computerFees.paidInView,
                expected: categoryBreakdown.computerFees.expected,
                balance: categoryBreakdown.computerFees.balance,
                color: 'text-teal-800',
                expenseTotal: expBuckets.computerFees,
              },
              {
                title: bi(language, 'Examination Fees (All Students)', 'رسوم الامتحان'),
                paid: categoryBreakdown.examFees.paidInView,
                expected: categoryBreakdown.examFees.expected,
                balance: categoryBreakdown.examFees.balance,
                color: 'text-blue-800',
                expenseTotal: expBuckets.examFees,
              },
              {
                title: bi(language, 'PTA Levy (All Students)', 'رسوم الآباء'),
                paid: categoryBreakdown.ptaLevy.paidInView,
                expected: categoryBreakdown.ptaLevy.expected,
                balance: categoryBreakdown.ptaLevy.balance,
                color: 'text-amber-800',
                expenseTotal: null as number | null,
              },
            ].map((box) => {
              const netVal = box.expenseTotal !== null ? box.paid - box.expenseTotal : null;
              return (
                <div key={box.title} className="bg-white border border-slate-200 rounded-xl p-4 space-y-1.5">
                  <p className="text-xs font-semibold text-slate-600">{box.title}</p>
                  <p className={`text-lg font-bold font-mono tabular-nums ${box.color}`}>
                    {formatCurrency(box.paid, currency)}
                  </p>
                  {box.expenseTotal !== null && netVal !== null && (
                    <div className="flex items-center justify-between text-[11px] font-mono tabular-nums pt-1 border-t border-slate-100">
                      <span className="text-red-600">
                        Exp: -{formatCurrency(box.expenseTotal, currency)}
                      </span>
                      <span className={`font-bold ${netVal >= 0 ? box.color : 'text-red-600'}`}>
                        Net: {formatCurrency(netVal, currency)}
                      </span>
                    </div>
                  )}
                  <div className="flex items-center justify-between text-[11px] font-mono tabular-nums text-slate-500 pt-1 border-t border-slate-100">
                    <span>Exp: {formatCurrency(box.expected, currency)}</span>
                    <span className="text-amber-700 font-semibold">
                      Bal: {formatCurrency(box.balance, currency)}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        );
      })()}

      {jssCompStats.totalCount > 0 && (
        <div className="bg-teal-50/70 border border-teal-200 rounded-xl px-5 py-3.5 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-x-5 gap-y-1 text-xs">
            <div>
              <span className="font-semibold text-teal-950">
                {bi(
                  language,
                  'JSS 1 & JSS 2 Computer Fee:',
                  'رسوم الحاسوب (JSS 1 & JSS 2):'
                )}
              </span>{' '}
              <span className="font-mono font-bold text-teal-800">
                {jssCompStats.paidCount} / {jssCompStats.totalCount}{' '}
                {bi(language, 'paid', 'مدفوع')}
              </span>
            </div>
            <div className="font-mono tabular-nums text-slate-700">
              {formatCurrency(jssCompStats.collected, currency)}{' '}
              <span className="text-slate-400">
                / {formatCurrency(jssCompStats.expected, currency)}
              </span>
            </div>
          </div>

          {canRecordPayments && (jssCompStats.unpaidCompCount > 0 || jssCompStats.unpaidAnyCount > 0) && (
            <div className="flex flex-wrap items-center gap-2">
              {jssCompStats.unpaidCompCount > 0 && (
                <button
                  type="button"
                  disabled={settlingJssComp}
                  onClick={() => void handleSettleAllJss('COMP_ONLY')}
                  className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-white bg-teal-700 rounded-lg hover:bg-teal-800 disabled:opacity-50 whitespace-nowrap cursor-pointer"
                >
                  <Check className="w-3.5 h-3.5" />
                  {settlingJssComp
                    ? bi(language, 'Saving...', 'جاري الحفظ...')
                    : bi(
                        language,
                        `Mark Computer Fee Paid (${jssCompStats.unpaidCompCount})`,
                        `تحديد الحاسوب مدفوع (${jssCompStats.unpaidCompCount})`
                      )}
                </button>
              )}

              {jssCompStats.unpaidAnyCount > 0 &&
                (confirmSettleAllJss ? (
                  <div className="inline-flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={settlingJssComp}
                      onClick={() => void handleSettleAllJss('ALL_FEES_WITH_COMP')}
                      className="px-3 py-1.5 text-xs font-semibold text-white bg-emerald-700 rounded-lg hover:bg-emerald-800 disabled:opacity-50 whitespace-nowrap cursor-pointer"
                    >
                      {settlingJssComp
                        ? '...'
                        : bi(
                            language,
                            `Confirm Mark JSS 1 & 2 Paid (${jssCompStats.unpaidAnyCount})`,
                            `تأكيد دفع JSS 1 & 2 (${jssCompStats.unpaidAnyCount})`
                          )}
                    </button>
                    <button
                      type="button"
                      disabled={settlingJssComp}
                      onClick={() => setConfirmSettleAllJss(false)}
                      className="px-2.5 py-1.5 text-xs font-medium text-slate-600 bg-white border border-slate-300 rounded-lg hover:bg-slate-100 cursor-pointer"
                    >
                      {t(language, 'cancel')}
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    disabled={settlingJssComp}
                    onClick={() => setConfirmSettleAllJss(true)}
                    className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-emerald-800 bg-white border border-emerald-300 rounded-lg hover:bg-emerald-50 disabled:opacity-50 whitespace-nowrap cursor-pointer"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    {bi(
                      language,
                      `Mark JSS 1 & 2 Fully Paid (${jssCompStats.unpaidAnyCount})`,
                      `تحديد JSS 1 & 2 مدفوع بالكامل (${jssCompStats.unpaidAnyCount})`
                    )}
                  </button>
                ))}
            </div>
          )}
        </div>
      )}

      {/* Tracking Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
              <tr>
                <th className="py-3 px-4 font-medium">{bi(language, 'Student Name', 'اسم الطالب')}</th>
                <th className="py-3 px-4 font-medium">{t(language, 'genderLabel')}</th>
                <th className="py-3 px-4 font-medium">{bi(language, 'Hostel Space', 'قسم السكن')}</th>
                {canRecordPayments && (
                  <th className="py-3 px-4 font-medium">
                    {bi(language, 'Mark Paid / Enter Amount', 'تحديد الدفع / إدخال المبلغ')}
                  </th>
                )}
                <th className="py-3 px-4 font-medium">{bi(language, 'Status', 'الحالة')}</th>
                <th className="py-3 px-4 font-medium">{bi(language, 'Adm No.', 'رقم القيد')}</th>
                <th className="py-3 px-4 font-medium">{bi(language, 'Class', 'الفصل')}</th>
                <th className="py-3 px-4 font-medium text-right">School Fees</th>
                <th className="py-3 px-4 font-medium text-right">Computer Fee</th>
                <th className="py-3 px-4 font-medium text-right">Exam Fee</th>
                <th className="py-3 px-4 font-medium text-right">PTA Levy</th>
                <th className="py-3 px-4 font-medium text-right">{t(language, 'paidLabel')}</th>
                <th className="py-3 px-4 font-medium text-right">{t(language, 'balanceLabel')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {ledgers.length === 0 ? (
                <tr>
                  <td colSpan={canRecordPayments ? 13 : 12} className="py-10 text-center text-slate-500">
                    No student payment records match your filter criteria.
                  </td>
                </tr>
              ) : (
                ledgers.map((l) => {
                  const isPaid = l.status === StudentFeeStatus.PAID;
                  const isScholarship = l.status === StudentFeeStatus.SCHOLARSHIP;
                  const isBusy = processingId === l.student.id;
                  const isHostelBusy = hostelBusyId === l.student.id;
                  const hostelMatch = findHostelMatch(l.student);
                  const display = formatStudentDisplayName(l.student, language);
                  return (
                    <tr key={l.student.id} className="hover:bg-slate-50">
                      <td className="py-3 px-4">
                        <button
                          type="button"
                          dir="auto"
                          onClick={() => onSelectStudentHistory(l.student)}
                          className="font-semibold text-[#0F294A] hover:underline text-left cursor-pointer"
                        >
                          <div>{display.primary}</div>
                          {display.secondary && (
                            <div dir="auto" className="text-[11px] font-normal text-slate-500">
                              {display.secondary}
                            </div>
                          )}
                        </button>
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        {l.student.gender === 'Male' ? (
                          <span className="text-xs font-medium text-sky-800">{t(language, 'maleLabel')}</span>
                        ) : l.student.gender === 'Female' ? (
                          <span className="text-xs font-medium text-rose-700">{t(language, 'femaleLabel')}</span>
                        ) : (
                          <span className="text-xs text-slate-400">—</span>
                        )}
                      </td>
                      <td className="py-2.5 px-4 whitespace-nowrap">
                        {hostelMatch ? (
                          <div className="inline-flex items-center gap-1">
                            {onOpenHostel ? (
                              <button
                                type="button"
                                onClick={onOpenHostel}
                                className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold rounded-md bg-teal-700 text-white hover:bg-teal-800 whitespace-nowrap cursor-pointer"
                                title={bi(
                                  language,
                                  'Open Hostel Students & Fees',
                                  'فتح صفحة طلاب السكن ورسومه'
                                )}
                              >
                                <Building2 className="w-3 h-3" />
                                ✓ {bi(language, 'In Hostel', 'في السكن')}
                              </button>
                            ) : (
                              <span
                                className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold rounded-md bg-teal-700 text-white whitespace-nowrap"
                                title={bi(
                                  language,
                                  'Also listed in Hostel Students & Fees',
                                  'مسجل أيضاً في طلاب السكن ورسومه'
                                )}
                              >
                                <Building2 className="w-3 h-3" />
                                ✓ {bi(language, 'In Hostel', 'في السكن')}
                              </span>
                            )}
                            {canManageHostelStudents && (
                              <button
                                type="button"
                                disabled={isHostelBusy}
                                onClick={() => void handleRemoveStudentFromHostel(l.student, hostelMatch)}
                                title={bi(
                                  language,
                                  'Remove from Hostel Students (keeps student in school list)',
                                  'إزالة من طلاب السكن (يبقى في قائمة المدرسة)'
                                )}
                                className="p-1 text-slate-400 hover:text-red-600 rounded hover:bg-red-50 disabled:opacity-50 cursor-pointer"
                              >
                                <X className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        ) : canManageHostelStudents ? (
                          <button
                            type="button"
                            disabled={isHostelBusy}
                            onClick={() => void handleAddStudentToHostel(l.student)}
                            title={bi(
                              language,
                              'Copy student directly to Hostel Students & Fees (keeps student here too)',
                              'نسخ الطالب مباشرة إلى طلاب السكن ورسومه (مع بقائه هنا أيضاً)'
                            )}
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold rounded-md border bg-white text-slate-700 border-slate-300 hover:border-teal-600 hover:text-teal-700 hover:bg-teal-50/60 disabled:opacity-50 whitespace-nowrap cursor-pointer"
                          >
                            <Building2 className="w-3 h-3" />
                            {isHostelBusy
                              ? bi(language, 'Adding...', 'جاري الإضافة...')
                              : bi(language, '+ Hostel', '+ سكن')}
                          </button>
                        ) : (
                          <span className="text-slate-400">—</span>
                        )}
                      </td>
                      {canRecordPayments && (
                        <td className="py-2.5 px-4 whitespace-nowrap">
                          {isScholarship ? (
                            <div
                              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded bg-indigo-50 border border-indigo-200 text-indigo-800 text-[11px] font-semibold"
                              title={l.student.scholarshipNote || undefined}
                            >
                              <Award className="w-3 h-3 shrink-0" />
                              <span>{t(language, 'scholarshipExemptLabel')}</span>
                            </div>
                          ) : isPaid ? (
                            <div className="inline-flex items-center gap-2 whitespace-nowrap">
                              <button
                                type="button"
                                onClick={() => onRecordPayment(l.student.id)}
                                className="px-2.5 py-1 text-[11px] font-medium text-emerald-700 border border-emerald-200 rounded hover:bg-emerald-50 whitespace-nowrap cursor-pointer"
                              >
                                ✓ {t(language, 'fullyPaid')}
                              </button>
                              {onOpenReceipt && l.payments[0] && (
                                <button
                                  type="button"
                                  onClick={() => onOpenReceipt(l.payments[0])}
                                  className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-[#0F294A] border border-slate-300 rounded hover:bg-slate-100 cursor-pointer"
                                >
                                  <Receipt className="w-3 h-3" />
                                  {bi(language, 'Receipt', 'إيصال')}
                                </button>
                              )}
                            </div>
                          ) : (
                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => handleMarkPaid(l)}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-semibold text-white bg-emerald-700 rounded hover:bg-emerald-800 disabled:opacity-50 whitespace-nowrap cursor-pointer"
                              >
                                <Check className="w-3 h-3" />
                                {t(language, 'markPaid')}
                              </button>
                              <input
                                type="number"
                                min="1"
                                step="any"
                                value={rowAmounts[l.student.id] || ''}
                                onChange={(e) =>
                                  setRowAmounts((prev) => ({
                                    ...prev,
                                    [l.student.id]: e.target.value,
                                  }))
                                }
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter') {
                                    e.preventDefault();
                                    handleInlineAmountPay(l);
                                  }
                                }}
                                placeholder={t(language, 'amountPaidInput')}
                                className="w-24 px-2 py-1 text-xs font-mono border border-slate-300 rounded bg-white"
                              />
                              <button
                                type="button"
                                disabled={isBusy || !rowAmounts[l.student.id]}
                                onClick={() => handleInlineAmountPay(l)}
                                className="px-2 py-1.5 text-[11px] font-semibold text-[#0F294A] border border-slate-300 rounded hover:bg-slate-100 disabled:opacity-50 whitespace-nowrap cursor-pointer"
                              >
                                {t(language, 'payBtn')}
                              </button>
                            </div>
                          )}
                        </td>
                      )}
                      <td className="py-3 px-4 whitespace-nowrap">
                        <span
                          className={`font-semibold ${
                            isScholarship
                              ? 'text-indigo-700'
                              : isPaid
                                ? 'text-emerald-700'
                                : l.status === StudentFeeStatus.PARTIAL
                                  ? 'text-amber-700'
                                  : 'text-red-600'
                          }`}
                        >
                          {isScholarship
                            ? t(language, 'scholarshipLabel')
                            : isPaid
                              ? t(language, 'fullyPaid')
                              : l.status === StudentFeeStatus.PARTIAL
                                ? t(language, 'partiallyPaid')
                                : t(language, 'unpaid')}
                        </span>
                      </td>
                      <td className="py-3 px-4 font-mono text-slate-700">{l.student.admissionNumber}</td>
                      <td className="py-3 px-4 text-slate-700" dir="auto">
                        {formatSavedClassLabel(
                          l.student.className,
                          schoolClasses,
                          language,
                          bi(language, 'Unassigned', 'غير محدد')
                        )}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums">
                        {l.isHostelStudent ? (
                          <span className="text-[11px] font-sans font-medium text-teal-700">
                            {bi(language, 'Hostel (Separate)', 'السكن (منفصل)')}
                          </span>
                        ) : (
                          formatCurrency(l.paidSchoolFees, currency)
                        )}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums whitespace-nowrap">
                        {!isScholarship && (l.expectedComputerFees > 0 || isJss1Or2ClassName(l.student.className)) ? (
                          (() => {
                            const targetComp =
                              l.expectedComputerFees > 0 ? l.expectedComputerFees : 2000;
                            if (l.paidComputerFees >= targetComp) {
                              return (
                                <span className="text-teal-800 font-semibold">
                                  ✓ {formatCurrency(l.paidComputerFees, currency)}
                                </span>
                              );
                            }
                            return (
                              <div className="inline-flex items-center gap-1.5">
                                <span className="text-amber-700 font-semibold">
                                  {formatCurrency(l.paidComputerFees, currency)} /{' '}
                                  {formatCurrency(targetComp, currency)}
                                </span>
                                {canRecordPayments && (
                                  <button
                                    type="button"
                                    disabled={isBusy}
                                    onClick={() => void handleMarkComputerPaid(l)}
                                    className="px-1.5 py-0.5 text-[10px] font-semibold text-white bg-teal-700 rounded hover:bg-teal-800 disabled:opacity-50 cursor-pointer"
                                    title={bi(
                                      language,
                                      'Mark Computer Fee paid',
                                      'تحديد رسوم الحاسوب كمدفوعة'
                                    )}
                                  >
                                    + Comp
                                  </button>
                                )}
                              </div>
                            );
                          })()
                        ) : (
                          formatCurrency(l.paidComputerFees, currency)
                        )}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums">
                        {formatCurrency(l.paidExamFees, currency)}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums">
                        {formatCurrency(l.paidPtaLevy, currency)}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold text-slate-900">
                        {formatCurrency(l.totalPaid, currency)}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold">
                        {isScholarship ? (
                          <span className="text-indigo-700">
                            {bi(language, 'Exempt', 'معفى')}
                          </span>
                        ) : l.balance === 0 && l.totalExpected > 0 ? (
                          <span className="text-emerald-700">0</span>
                        ) : (
                          <span className="text-amber-700">{formatCurrency(l.balance, currency)}</span>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
            {ledgers.length > 0 && (
              <tfoot className="bg-slate-50 border-t border-slate-200 font-semibold text-slate-900">
                <tr>
                  <td colSpan={canRecordPayments ? 7 : 6} className="py-3 px-4">
                    Totals ({ledgers.length} students)
                  </td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums">
                    {formatCurrency(totals.school, currency)}
                  </td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums">
                    {formatCurrency(totals.computer, currency)}
                  </td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums">
                    {formatCurrency(totals.exam, currency)}
                  </td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums">
                    {formatCurrency(totals.pta, currency)}
                  </td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums text-emerald-700">
                    {formatCurrency(totals.paid, currency)}
                  </td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums text-amber-700">
                    {formatCurrency(totals.balance, currency)}
                  </td>
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      </div>

      {/* Prompt Fee Structure when Mark Paid is clicked on a class with 0 configured fees */}
      {feePromptLedger && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4"
          onClick={() => setFeePromptLedger(null)}
        >
          <div
            className="bg-white border border-slate-200 rounded-xl w-full max-w-md p-6 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5 min-w-0">
                <button
                  type="button"
                  onClick={() => setFeePromptLedger(null)}
                  className="inline-flex items-center gap-1 px-2 py-1 text-xs font-semibold text-[#0F294A] bg-slate-100 border border-slate-300 rounded-lg hover:bg-slate-200 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  {bi(language, 'Back', 'رجوع')}
                </button>
                <h3 className="text-base font-semibold text-slate-900 truncate">
                  {bi(language, 'Set Class Fee & Mark Paid', 'تحديد رسوم الفصل وإتمام الدفع')}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setFeePromptLedger(null)}
                className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs text-slate-600">
              {bi(
                language,
                `Enter the full term fee for "${formatSavedClassLabel(feePromptLedger.student.className, schoolClasses, language, 'this class')}" once to save it and mark ${feePromptLedger.student.fullName} as Fully Paid.`,
                `أدخل إجمالي رسوم الفصل "${formatSavedClassLabel(feePromptLedger.student.className, schoolClasses, language, 'هذا الفصل')}" لحفظها وتحديد ${feePromptLedger.student.fullName} كمدفوع بالكامل.`
              )}
            </p>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                {bi(language, 'Total Term Fee', 'إجمالي رسوم الفصل')} ({currency})
              </label>
              <input
                type="number"
                min="1"
                value={feePromptAmount}
                onChange={(e) => setFeePromptAmount(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setFeePromptLedger(null)}
                className="px-4 py-2 text-xs font-medium text-slate-700 border border-slate-300 rounded-lg cursor-pointer"
              >
                {t(language, 'cancel')}
              </button>
              <button
                type="button"
                onClick={() => handleMarkPaid(feePromptLedger, Number(feePromptAmount))}
                className="px-4 py-2 text-xs font-semibold text-white bg-emerald-700 rounded-lg hover:bg-emerald-800 cursor-pointer"
              >
                {t(language, 'markPaid')}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
