import { useEffect, useMemo, useState } from 'react';
import { Download } from 'lucide-react';
import { useFinance } from '@/src/context/FinanceContext';
import {
  buildHostelLedgers,
  buildStudentLedgers,
  formatCurrency,
  formatSavedClassLabel,
  formatWeekRangeLabel,
  getExpenseFeeBucket,
  getWeekStartMonday,
  isActivePayment,
  summarizeExpensesByBucket,
  summarizeExpensesByItem,
  summarizeLedgersByCategory,
  summarizeMonthlySeries,
  summarizePaymentsByCategory,
} from '@/src/lib/calculations';
import { exportTableToExcel, exportTableToPdf } from '@/src/lib/exports';
import { FeeCategory, TermName } from '@/src/types/finance';

type ReportKind =
  | 'daily_income'
  | 'weekly_income'
  | 'monthly_income'
  | 'termly_income'
  | 'yearly_income'
  | 'school_fees'
  | 'computer_fees'
  | 'hostel_school_fees'
  | 'exam_fees'
  | 'pta_levy'
  | 'outstanding_fees'
  | 'scholarship_students'
  | 'expense_report'
  | 'itemized_expenses'
  | 'income_vs_expenditure'
  | 'overall_balance';

const REPORT_TYPES: { id: ReportKind; label: string }[] = [
  { id: 'daily_income', label: 'Daily Income Report' },
  { id: 'weekly_income', label: 'Weekly Income Report' },
  { id: 'monthly_income', label: 'Monthly Income Report' },
  { id: 'termly_income', label: 'Termly Income Report' },
  { id: 'yearly_income', label: 'Yearly Income Report' },
  { id: 'school_fees', label: 'School Fees Collection Report (Day Students)' },
  { id: 'computer_fees', label: 'Computer Fee Collection Report (JSS 1 & JSS 2)' },
  { id: 'hostel_school_fees', label: 'Hostel School Fees Report (Separate Box)' },
  { id: 'exam_fees', label: 'Examination Fees Collection Report (Day + Hostel)' },
  { id: 'pta_levy', label: 'PTA Levy Collection Report (Day + Hostel)' },
  { id: 'outstanding_fees', label: 'Outstanding Fees Report' },
  { id: 'scholarship_students', label: 'Scholarship (Fee-Exempt) Students Report' },
  { id: 'expense_report', label: 'Expense Report' },
  { id: 'itemized_expenses', label: 'Itemized Expenses (Weekly & End-of-Term)' },
  { id: 'income_vs_expenditure', label: 'Income vs Expenditure Report' },
  { id: 'overall_balance', label: 'Overall Financial Balance Report' },
];

function getIsoWeekKey(dateStr: string): string {
  const d = new Date(`${dateStr}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return dateStr;
  const day = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - day);
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil(((d.getTime() - yearStart.getTime()) / 86400000 + 1) / 7);
  return `${d.getUTCFullYear()}-W${String(weekNo).padStart(2, '0')}`;
}

export function ReportsView() {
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
    settings,
    setActiveTerm,
  } = useFinance();

  const [reportKind, setReportKind] = useState<ReportKind>('income_vs_expenditure');
  const [dateFrom, setDateFrom] = useState('2026-01-01');
  const [dateTo, setDateTo] = useState('2026-12-31');
  const [sessionId, setSessionId] = useState('');
  const [term, setTerm] = useState<TermName | 'ALL'>(settings.activeTerm || TermName.FIRST);
  const [classFilter, setClassFilter] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<FeeCategory | ''>('');

  useEffect(() => {
    setTerm(settings.activeTerm || TermName.FIRST);
  }, [settings.activeTerm]);

  const currency = settings.currencySymbol || '₦';

  const scopedPayments = useMemo(() => {
    return payments.filter((p) => {
      if (!isActivePayment(p)) return false;
      if (dateFrom && p.paymentDate < dateFrom) return false;
      if (dateTo && p.paymentDate > dateTo) return false;
      if (sessionId && p.academicSessionId !== sessionId) return false;
      if (term !== 'ALL' && p.term !== term) return false;
      if (classFilter && p.className !== classFilter) return false;
      if (categoryFilter && p.feeCategory !== categoryFilter) return false;
      return true;
    });
  }, [payments, dateFrom, dateTo, sessionId, term, classFilter, categoryFilter]);

  const scopedExpenses = useMemo(() => {
    return expenses.filter((e) => {
      if (dateFrom && e.expenseDate < dateFrom) return false;
      if (dateTo && e.expenseDate > dateTo) return false;
      if (sessionId && e.academicSessionId !== sessionId) return false;
      if (term !== 'ALL' && e.term !== term) return false;
      return true;
    });
  }, [expenses, dateFrom, dateTo, sessionId, term]);

  const reportData = useMemo(() => {
    const activeReportLabel =
      REPORT_TYPES.find((r) => r.id === reportKind)?.label || 'Financial Report';

    if (
      reportKind === 'daily_income' ||
      reportKind === 'weekly_income' ||
      reportKind === 'monthly_income' ||
      reportKind === 'termly_income' ||
      reportKind === 'yearly_income'
    ) {
      const grouped = new Map<
        string,
        {
          period: string;
          count: number;
          school: number;
          computer: number;
          exam: number;
          pta: number;
          total: number;
        }
      >();

      scopedPayments.forEach((p) => {
        const key =
          reportKind === 'daily_income'
            ? p.paymentDate
            : reportKind === 'weekly_income'
              ? getIsoWeekKey(p.paymentDate)
              : reportKind === 'monthly_income'
                ? p.paymentMonth
                : reportKind === 'termly_income'
                  ? `${p.academicSessionName} · ${p.term}`
                  : String(p.paymentYear);

        const row = grouped.get(key) || {
          period: key,
          count: 0,
          school: 0,
          computer: 0,
          exam: 0,
          pta: 0,
          total: 0,
        };
        row.count += 1;
        if (p.feeCategory === FeeCategory.SCHOOL_FEES) row.school += p.amountPaid;
        if (p.feeCategory === FeeCategory.COMPUTER_FEES) row.computer += p.amountPaid;
        if (p.feeCategory === FeeCategory.EXAM_FEES) row.exam += p.amountPaid;
        if (p.feeCategory === FeeCategory.PTA_LEVY) row.pta += p.amountPaid;
        row.total += p.amountPaid;
        grouped.set(key, row);
      });

      const list = Array.from(grouped.values()).sort((a, b) => a.period.localeCompare(b.period));
      const grandTotal = list.reduce((s, r) => s + r.total, 0);

      return {
        title: activeReportLabel,
        columns: ['Period', 'Transactions', 'School Fees', 'Computer Fee', 'Exam Fees', 'PTA Levy', 'Total Income'],
        rawRows: list.map((r) => [r.period, r.count, r.school, r.computer, r.exam, r.pta, r.total]),
        displayRows: list.map((r) => [
          r.period,
          r.count,
          formatCurrency(r.school, currency),
          formatCurrency(r.computer, currency),
          formatCurrency(r.exam, currency),
          formatCurrency(r.pta, currency),
          formatCurrency(r.total, currency),
        ]),
        summaryLines: [`Total Income (${activeReportLabel}): ${formatCurrency(grandTotal, currency)}`],
      };
    }

    if (
      reportKind === 'school_fees' ||
      reportKind === 'computer_fees' ||
      reportKind === 'exam_fees' ||
      reportKind === 'pta_levy'
    ) {
      const targetCat =
        reportKind === 'school_fees'
          ? FeeCategory.SCHOOL_FEES
          : reportKind === 'computer_fees'
            ? FeeCategory.COMPUTER_FEES
            : reportKind === 'exam_fees'
              ? FeeCategory.EXAM_FEES
              : FeeCategory.PTA_LEVY;
      const rows = scopedPayments.filter((p) => p.feeCategory === targetCat);
      const total = rows.reduce((s, p) => s + p.amountPaid, 0);

      return {
        title: activeReportLabel,
        columns: ['Date', 'Receipt No.', 'Student Name', 'Admission No.', 'Class', 'Method', 'Amount Paid'],
        rawRows: rows.map((p) => [
          p.paymentDate,
          p.receiptNumber,
          p.studentName,
          p.admissionNumber,
          formatSavedClassLabel(p.className, schoolClasses, language, '—'),
          p.paymentMethod,
          p.amountPaid,
        ]),
        displayRows: rows.map((p) => [
          p.paymentDate,
          p.receiptNumber,
          p.studentName,
          p.admissionNumber,
          formatSavedClassLabel(p.className, schoolClasses, language, '—'),
          p.paymentMethod,
          formatCurrency(p.amountPaid, currency),
        ]),
        summaryLines: [`Total ${targetCat} Collected: ${formatCurrency(total, currency)}`],
      };
    }

    if (reportKind === 'hostel_school_fees') {
      const hLedgers = buildHostelLedgers({
        hostelStudents: hostelStudents.filter((s) => s.status === 'Active'),
        hostelPayments,
        hostelFeeStructures,
        sessionId,
        term,
      });
      const totalExpHostel = hLedgers.reduce((s, l) => s + l.expectedFee, 0);
      const totalPaidHostel = hLedgers.reduce((s, l) => s + l.totalPaid, 0);
      const totalBalHostel = hLedgers.reduce((s, l) => s + l.balance, 0);

      return {
        title: activeReportLabel,
        columns: ['Student Name', 'Hostel ID', 'Wing / Room', 'Hostel Fee', 'Paid', 'Balance', 'Status'],
        rawRows: hLedgers.map((l) => [
          l.student.fullName,
          l.student.admissionNumber,
          l.student.hostelWing || '—',
          l.expectedFee,
          l.totalPaid,
          l.balance,
          l.status,
        ]),
        displayRows: hLedgers.map((l) => [
          l.student.fullName,
          l.student.admissionNumber,
          l.student.hostelWing || '—',
          formatCurrency(l.expectedFee, currency),
          formatCurrency(l.totalPaid, currency),
          formatCurrency(l.balance, currency),
          l.status,
        ]),
        summaryLines: [
          `Hostel School Fees (Separate Box) · Expected: ${formatCurrency(totalExpHostel, currency)} | Collected: ${formatCurrency(totalPaidHostel, currency)} | Balance: ${formatCurrency(totalBalHostel, currency)}`,
        ],
      };
    }

    if (reportKind === 'outstanding_fees') {
      const ledgers = buildStudentLedgers({
        students: students.filter(
          (s) => s.status === 'Active' && (!classFilter || s.className === classFilter)
        ),
        feeStructures,
        payments,
        sessionId,
        term,
        hostelStudents,
        hostelFeeStructures,
      }).filter((l) => l.balance > 0);
      const totalBalance = ledgers.reduce((s, l) => s + l.balance, 0);

      return {
        title: activeReportLabel,
        columns: ['Student Name', 'Admission No.', 'Class', 'Expected', 'Paid', 'Outstanding Balance', 'Status'],
        rawRows: ledgers.map((l) => [
          l.student.fullName,
          l.student.admissionNumber,
          formatSavedClassLabel(l.student.className, schoolClasses, language, '—'),
          l.totalExpected,
          l.totalPaid,
          l.balance,
          l.status,
        ]),
        displayRows: ledgers.map((l) => [
          l.student.fullName,
          l.student.admissionNumber,
          formatSavedClassLabel(l.student.className, schoolClasses, language, '—'),
          formatCurrency(l.totalExpected, currency),
          formatCurrency(l.totalPaid, currency),
          formatCurrency(l.balance, currency),
          l.status,
        ]),
        summaryLines: [
          `Students with Outstanding Fees: ${ledgers.length} | Total Unpaid Balance: ${formatCurrency(totalBalance, currency)}`,
        ],
      };
    }

    if (reportKind === 'scholarship_students') {
      const scholars = students.filter(
        (s) =>
          s.status === 'Active' &&
          Boolean(s.isScholarship) &&
          (!classFilter || s.className === classFilter)
      );
      return {
        title: activeReportLabel,
        columns: [
          'Student Name',
          'Arabic Name',
          'Gender',
          'Admission No.',
          'Class',
          'Scholarship Note',
          'Fee Status',
        ],
        rawRows: scholars.map((s) => [
          s.fullName,
          s.fullNameArabic || '',
          s.gender || '',
          s.admissionNumber,
          formatSavedClassLabel(s.className, schoolClasses, language, '—'),
          s.scholarshipNote || '',
          'Scholarship (Exempt)',
        ]),
        displayRows: scholars.map((s) => [
          s.fullName,
          s.fullNameArabic || '—',
          s.gender || '—',
          s.admissionNumber,
          formatSavedClassLabel(s.className, schoolClasses, language, '—'),
          s.scholarshipNote || '—',
          'Scholarship (Exempt)',
        ]),
        summaryLines: [`Total Fee-Exempt Scholarship Students: ${scholars.length}`],
      };
    }

    if (reportKind === 'expense_report') {
      const totalExp = scopedExpenses.reduce((s, e) => s + e.amount, 0);
      return {
        title: activeReportLabel,
        columns: ['Date', 'Item / Title', 'Fee Account', 'Category', 'Method', 'Recorded By', 'Amount'],
        rawRows: scopedExpenses.map((e) => [
          e.expenseDate,
          e.title,
          getExpenseFeeBucket(e),
          e.categoryName,
          e.paymentMethod,
          e.recordedByName,
          e.amount,
        ]),
        displayRows: scopedExpenses.map((e) => [
          e.expenseDate,
          e.title,
          getExpenseFeeBucket(e),
          e.categoryName,
          e.paymentMethod,
          e.recordedByName,
          formatCurrency(e.amount, currency),
        ]),
        summaryLines: [`Total School Expenses: ${formatCurrency(totalExp, currency)}`],
      };
    }

    if (reportKind === 'itemized_expenses') {
      const itemized = summarizeExpensesByItem(scopedExpenses);
      const weeksSet = new Set<string>();
      scopedExpenses.forEach((e) => weeksSet.add(getWeekStartMonday(e.expenseDate)));
      const weeksOrdered = Array.from(weeksSet).sort((a, b) => a.localeCompare(b));
      const grandTotal = itemized.reduce((s, it) => s + it.total, 0);

      return {
        title: activeReportLabel,
        columns: ['Item Bought', 'Times Bought', 'Weekly Totals', 'End-of-Term Total'],
        rawRows: itemized.map((it) => [
          it.itemName,
          it.count,
          weeksOrdered
            .filter((wk) => it.weekTotals[wk])
            .map((wk) => `${formatWeekRangeLabel(wk)}: ${formatCurrency(it.weekTotals[wk], currency)}`)
            .join(' | '),
          it.total,
        ]),
        displayRows: itemized.map((it) => [
          it.itemName,
          it.count,
          weeksOrdered
            .filter((wk) => it.weekTotals[wk])
            .map((wk) => `${formatWeekRangeLabel(wk)}: ${formatCurrency(it.weekTotals[wk], currency)}`)
            .join(' · '),
          formatCurrency(it.total, currency),
        ]),
        summaryLines: [`Total Across All Items: ${formatCurrency(grandTotal, currency)}`],
      };
    }

    if (reportKind === 'income_vs_expenditure') {
      const targetYear = Number(dateFrom.slice(0, 4)) || 2026;
      const monthly = summarizeMonthlySeries(scopedPayments, scopedExpenses, targetYear);
      const totalInc = monthly.reduce((s, m) => s + m.income, 0);
      const totalExp = monthly.reduce((s, m) => s + m.expenses, 0);
      return {
        title: `${activeReportLabel} (${targetYear})`,
        columns: ['Month', 'School Fees', 'Computer Fee', 'Exam Fees', 'PTA Levy', 'Total Income', 'Total Expenses', 'Net Balance'],
        rawRows: monthly.map((m) => [
          m.fullMonth,
          m.schoolFees,
          m.computerFees,
          m.examFees,
          m.ptaLevy,
          m.income,
          m.expenses,
          m.net,
        ]),
        displayRows: monthly.map((m) => [
          m.fullMonth,
          formatCurrency(m.schoolFees, currency),
          formatCurrency(m.computerFees, currency),
          formatCurrency(m.examFees, currency),
          formatCurrency(m.ptaLevy, currency),
          formatCurrency(m.income, currency),
          formatCurrency(m.expenses, currency),
          formatCurrency(m.net, currency),
        ]),
        summaryLines: [
          `Total Income: ${formatCurrency(totalInc, currency)} | Total Expenses: ${formatCurrency(totalExp, currency)} | Net Position: ${formatCurrency(totalInc - totalExp, currency)}`,
        ],
      };
    }

    // Overall Financial Balance Report
    const catSummary = summarizePaymentsByCategory(scopedPayments);
    const expBuckets = summarizeExpensesByBucket(scopedExpenses);
    const totalExp = expBuckets.total;
    const ledgers = buildStudentLedgers({
      students: students.filter((s) => s.status === 'Active'),
      feeStructures,
      payments,
      sessionId,
      term,
      hostelStudents,
      hostelFeeStructures,
    });
    const catBreakdown = summarizeLedgersByCategory(ledgers);
    const hLedgers = buildHostelLedgers({
      hostelStudents: hostelStudents.filter((s) => s.status === 'Active'),
      hostelPayments,
      hostelFeeStructures,
      sessionId,
      term,
    });
    const totalExpected = ledgers.reduce((s, l) => s + l.totalExpected, 0);
    const totalOutstanding = ledgers.reduce((s, l) => s + l.balance, 0);
    const hostelExpected = hLedgers.reduce((s, l) => s + l.expectedFee, 0);
    const hostelCollected = hLedgers.reduce((s, l) => s + l.totalPaid, 0);
    const hostelOutstanding = hLedgers.reduce((s, l) => s + l.balance, 0);
    const netPosition = catSummary.totalRevenue - totalExp;

    const metrics: [string, number][] = [
      ['School Fees Expected (Day Students Only)', catBreakdown.schoolFees.expected],
      ['School Fees Collected (Day Students Only)', catSummary.schoolFees],
      ['School Fees Outstanding Balance (Day Students Only)', catBreakdown.schoolFees.balance],
      ['Computer Fee Expected (JSS 1 & JSS 2)', catBreakdown.computerFees.expected],
      ['Computer Fee Collected (JSS 1 & JSS 2)', catSummary.computerFees],
      ['Computer Fee Expenses', expBuckets.computerFees],
      ['Net Computer Fee (Collected - Expenses)', catSummary.computerFees - expBuckets.computerFees],
      ['Computer Fee Outstanding Balance (JSS 1 & JSS 2)', catBreakdown.computerFees.balance],
      ['Examination Fees Expected (Day + Hostel)', catBreakdown.examFees.expected],
      ['Examination Fees Collected (Day + Hostel)', catSummary.examFees],
      ['Examination Fee Expenses', expBuckets.examFees],
      ['Net Examination Fees (Collected - Expenses)', catSummary.examFees - expBuckets.examFees],
      ['Examination Fees Outstanding Balance (Day + Hostel)', catBreakdown.examFees.balance],
      ['PTA Levy Expected (Day + Hostel)', catBreakdown.ptaLevy.expected],
      ['PTA Levies Collected (Day + Hostel)', catSummary.ptaLevy],
      ['PTA Levy Outstanding Balance (Day + Hostel)', catBreakdown.ptaLevy.balance],
      ['Total Expected General Fees', totalExpected],
      ['Total General Cash Income Received', catSummary.totalRevenue],
      ['Total Outstanding General Fees (Unpaid)', totalOutstanding],
      ['Hostel School Fees Expected (Separate Box)', hostelExpected],
      ['Hostel School Fees Collected (Separate Box)', hostelCollected],
      ['Hostel School Fees Outstanding (Separate Box)', hostelOutstanding],
      ['Total School Expenses', totalExp],
      ['Net Cash Position (General Income - Expenses)', netPosition],
    ];

    return {
      title: activeReportLabel,
      columns: ['Financial Metric', 'Amount'],
      rawRows: metrics,
      displayRows: metrics.map(([label, val]) => [label, formatCurrency(val, currency)]),
      summaryLines: [`Net Cash Position: ${formatCurrency(netPosition, currency)}`],
    };
  }, [reportKind, scopedPayments, scopedExpenses, students, hostelStudents, schoolClasses, language, feeStructures, hostelFeeStructures, payments, hostelPayments, sessionId, term, classFilter, dateFrom, currency]);

  function handleExport(type: 'excel' | 'pdf') {
    const slug = reportKind.replace(/_/g, '-');
    if (type === 'excel') {
      exportTableToExcel({
        sheetName: reportData.title,
        columns: reportData.columns,
        rows: reportData.rawRows,
        filename: `${slug}-${dateFrom}-to-${dateTo}.xlsx`,
      });
    } else {
      exportTableToPdf({
        title: reportData.title,
        subtitle: `Period: ${dateFrom} to ${dateTo} · Term: ${term}`,
        schoolName: settings.schoolName,
        columns: reportData.columns,
        rows: reportData.displayRows,
        summaryLines: reportData.summaryLines,
        filename: `${slug}-${dateFrom}-to-${dateTo}.pdf`,
      });
    }
  }

  return (
    <div className="space-y-6">
      <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Income & Expenditure Financial Reports
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Generate audit-ready daily, weekly, monthly, termly, yearly, and balance reports in PDF or Excel
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => handleExport('excel')}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              Download Excel
            </button>
            <button
              type="button"
              onClick={() => handleExport('pdf')}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#0F294A] rounded-lg hover:bg-[#163864] cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              Download PDF
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-6 gap-3 pt-3 border-t border-slate-100">
          <div className="lg:col-span-2">
            <label className="block text-[11px] font-medium text-slate-500 mb-1">Report Type</label>
            <select
              value={reportKind}
              onChange={(e) => setReportKind(e.target.value as ReportKind)}
              className="w-full px-3 py-2 text-xs font-medium border border-slate-300 rounded-lg bg-white"
            >
              {REPORT_TYPES.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-medium text-slate-500 mb-1">From Date</label>
            <input
              type="date"
              value={dateFrom}
              onChange={(e) => setDateFrom(e.target.value)}
              className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
            />
          </div>

          <div>
            <label className="block text-[11px] font-medium text-slate-500 mb-1">To Date</label>
            <input
              type="date"
              value={dateTo}
              onChange={(e) => setDateTo(e.target.value)}
              className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
            />
          </div>

          <div>
            <label className="block text-[11px] font-medium text-slate-500 mb-1">Session</label>
            <select
              value={sessionId}
              onChange={(e) => setSessionId(e.target.value)}
              className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
            >
              <option value="">All Sessions</option>
              {sessions.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-medium text-slate-500 mb-1">Term</label>
            <select
              value={term}
              onChange={(e) => {
                const next = e.target.value as TermName | 'ALL';
                setTerm(next);
                if (next !== 'ALL') void setActiveTerm(next);
              }}
              className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
            >
              <option value="ALL">All Terms</option>
              {Object.values(TermName).map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-medium text-slate-500 mb-1">Class</label>
            <select
              value={classFilter}
              onChange={(e) => setClassFilter(e.target.value)}
              className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
            >
              <option value="">All Classes</option>
              {classOptions.map((c) => (
                <option key={c.value} value={c.value}>
                  {c.label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-medium text-slate-500 mb-1">
              Payment Category
            </label>
            <select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value as FeeCategory | '')}
              className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
            >
              <option value="">All Categories</option>
              {Object.values(FeeCategory).map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>

      {/* Rendered Report Preview Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-semibold text-slate-900">{reportData.title}</h3>
          <div className="text-xs font-mono font-semibold text-[#0F294A]">
            {reportData.summaryLines[0]}
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
              <tr>
                {reportData.columns.map((col, idx) => (
                  <th
                    key={col}
                    className={`py-3 px-4 font-medium ${
                      idx === reportData.columns.length - 1 ||
                      col.includes('Fees') ||
                      col.includes('Levy') ||
                      col.includes('Income') ||
                      col.includes('Expenses') ||
                      col.includes('Balance') ||
                      col.includes('Amount') ||
                      col.includes('Expected') ||
                      col.includes('Paid')
                        ? 'text-right'
                        : ''
                    }`}
                  >
                    {col}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {reportData.displayRows.length === 0 ? (
                <tr>
                  <td colSpan={reportData.columns.length} className="py-10 text-center text-slate-500">
                    No financial records match the selected report filters.
                  </td>
                </tr>
              ) : (
                reportData.displayRows.map((row, rIdx) => (
                  <tr key={rIdx} className="hover:bg-slate-50">
                    {row.map((cell, cIdx) => (
                      <td
                        key={cIdx}
                        className={`py-3 px-4 ${
                          typeof cell === 'string' && cell.includes(currency)
                            ? 'text-right font-mono tabular-nums font-medium text-slate-900'
                            : cIdx === 0
                              ? 'font-semibold text-slate-900'
                              : 'text-slate-700'
                        }`}
                      >
                        {cell}
                      </td>
                    ))}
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
