import { useEffect, useMemo, useState } from 'react';
import { ArrowLeft, Award, Receipt, X } from 'lucide-react';
import { useFinance } from '@/src/context/FinanceContext';
import { PaymentRecord, Student, StudentFeeStatus, TermName } from '@/src/types/finance';
import {
  buildStudentLedgers,
  formatCurrency,
  formatSavedClassLabel,
  formatStudentDisplayName,
} from '@/src/lib/calculations';
import { bi, t } from '@/src/lib/i18n';

export function StudentHistoryModal({
  student,
  sessionId,
  term,
  onClose,
  onOpenReceipt,
  onRecordPayment,
}: {
  student: Student;
  sessionId: string;
  term: TermName | 'ALL';
  onClose: () => void;
  onOpenReceipt: (payment: PaymentRecord) => void;
  onRecordPayment?: (studentId: string) => void;
}) {
  const {
    language,
    schoolClasses,
    feeStructures,
    hostelStudents,
    hostelFeeStructures,
    payments,
    settings,
    canViewGuardianPhone,
    canRecordPayments,
    fetchStudentGuardianPhone,
  } = useFinance();

  const [guardianPhone, setGuardianPhone] = useState<string>('Loading...');

  useEffect(() => {
    let active = true;
    if (!canViewGuardianPhone) {
      setGuardianPhone('Restricted to administrative/bursary roles');
      return;
    }
    fetchStudentGuardianPhone(student.id)
      .then((phone) => {
        if (active) setGuardianPhone(phone);
      })
      .catch(() => {
        if (active) setGuardianPhone('Unavailable');
      });
    return () => {
      active = false;
    };
  }, [student.id, canViewGuardianPhone, fetchStudentGuardianPhone]);

  const ledger = useMemo(() => {
    const res = buildStudentLedgers({
      students: [student],
      feeStructures,
      payments,
      sessionId,
      term,
      hostelStudents,
      hostelFeeStructures,
    });
    return res[0];
  }, [student, feeStructures, payments, sessionId, term, hostelStudents, hostelFeeStructures]);

  const allStudentPayments = useMemo(
    () => payments.filter((p) => p.studentId === student.id),
    [payments, student.id]
  );

  const nameDisplay = formatStudentDisplayName(student, language);

  return (
    <div
      className="fixed inset-0 z-40 bg-slate-900/40 flex items-center justify-center p-4 overflow-y-auto"
      onClick={onClose}
    >
      <div
        className="bg-white border border-slate-200 rounded-xl w-full max-w-4xl overflow-hidden my-8"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-3 px-6 py-4 border-b border-slate-200">
          <div className="flex items-start gap-3 min-w-0">
            <button
              type="button"
              onClick={onClose}
              className="mt-0.5 inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-[#0F294A] bg-slate-100 border border-slate-300 rounded-lg hover:bg-slate-200 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              {bi(language, 'Back', 'رجوع')}
            </button>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-base font-semibold text-slate-900" dir="auto">
                  {nameDisplay.primary}
                  {nameDisplay.secondary ? ` (${nameDisplay.secondary})` : ''} ·{' '}
                  {bi(language, 'Payment History', 'سجل المدفوعات')}
                </h2>
                {student.isScholarship && (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-indigo-50 border border-indigo-200 text-[11px] font-semibold text-indigo-800">
                    <Award className="w-3 h-3" />
                    {t(language, 'scholarshipExemptLabel')}
                    {student.scholarshipNote ? ` · ${student.scholarshipNote}` : ''}
                  </span>
                )}
              </div>
              <p className="text-xs text-slate-500 mt-0.5">
                {bi(language, 'Admission No', 'رقم القيد')}:{' '}
                <span className="font-mono">{student.admissionNumber}</span> ·{' '}
                {bi(language, 'Class', 'الفصل')}:{' '}
                <span dir="auto">
                  {formatSavedClassLabel(
                    student.className,
                    schoolClasses,
                    language,
                    bi(language, 'Unassigned', 'غير محدد')
                  )}
                </span>
                {student.gender && (
                  <>
                    {' · '}
                    {t(language, 'genderLabel')}:{' '}
                    {student.gender === 'Male' ? t(language, 'maleLabel') : t(language, 'femaleLabel')}
                  </>
                )}{' '}
                · {bi(language, 'Guardian', 'ولي الأمر')}: {student.guardianName} ({guardianPhone})
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {canRecordPayments && onRecordPayment && (
              <button
                type="button"
                onClick={() => onRecordPayment(student.id)}
                className="px-3 py-1.5 text-xs font-semibold text-white bg-[#0F294A] rounded-lg hover:bg-[#163864] cursor-pointer"
              >
                Record Payment
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="p-2 text-slate-400 hover:text-slate-700 rounded-lg cursor-pointer"
              aria-label="Close history"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="p-6 space-y-6">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
            <div className="p-4 border border-slate-200 rounded-lg bg-slate-50">
              <p className="text-xs text-slate-500">Expected Fees</p>
              <p className="text-lg font-bold font-mono tabular-nums text-slate-900 mt-1">
                {formatCurrency(ledger.totalExpected, settings.currencySymbol)}
              </p>
            </div>
            <div className="p-4 border border-slate-200 rounded-lg bg-slate-50">
              <p className="text-xs text-slate-500">Total Paid</p>
              <p className="text-lg font-bold font-mono tabular-nums text-emerald-700 mt-1">
                {formatCurrency(ledger.totalPaid, settings.currencySymbol)}
              </p>
            </div>
            <div className="p-4 border border-slate-200 rounded-lg bg-slate-50">
              <p className="text-xs text-slate-500">Outstanding Balance</p>
              <p className="text-lg font-bold font-mono tabular-nums text-amber-700 mt-1">
                {formatCurrency(ledger.balance, settings.currencySymbol)}
              </p>
            </div>
            <div className="p-4 border border-slate-200 rounded-lg bg-slate-50">
              <p className="text-xs text-slate-500">Status</p>
              <p
                className={`text-sm font-semibold mt-2 ${
                  ledger.status === StudentFeeStatus.SCHOLARSHIP
                    ? 'text-indigo-700'
                    : ledger.status === StudentFeeStatus.PAID
                      ? 'text-emerald-700'
                      : ledger.status === StudentFeeStatus.PARTIAL
                        ? 'text-amber-700'
                        : 'text-red-600'
                }`}
              >
                {ledger.status === StudentFeeStatus.SCHOLARSHIP
                  ? t(language, 'scholarshipExemptLabel')
                  : ledger.status}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 text-xs border border-slate-200 rounded-lg p-4">
            <div>
              <p className="text-slate-500">School Fees</p>
              {ledger.isHostelStudent ? (
                <p className="text-xs font-medium text-teal-800 mt-1">
                  {bi(
                    language,
                    'Hostel School Fees tracked separately in Hostel Fees',
                    'رسوم السكن تُحسب منفصلة في قسم رسوم السكن'
                  )}
                </p>
              ) : (
                <p className="font-mono tabular-nums text-slate-900 font-semibold mt-1">
                  Paid {formatCurrency(ledger.paidSchoolFees, settings.currencySymbol)} /{' '}
                  {formatCurrency(ledger.expectedSchoolFees, settings.currencySymbol)}
                </p>
              )}
            </div>
            <div>
              <p className="text-slate-500">Computer Fee</p>
              <p className="font-mono tabular-nums text-slate-900 font-semibold mt-1">
                Paid {formatCurrency(ledger.paidComputerFees, settings.currencySymbol)} /{' '}
                {formatCurrency(ledger.expectedComputerFees, settings.currencySymbol)}
              </p>
            </div>
            <div>
              <p className="text-slate-500">Examination Fees</p>
              <p className="font-mono tabular-nums text-slate-900 font-semibold mt-1">
                Paid {formatCurrency(ledger.paidExamFees, settings.currencySymbol)} /{' '}
                {formatCurrency(ledger.expectedExamFees, settings.currencySymbol)}
              </p>
            </div>
            <div>
              <p className="text-slate-500">PTA Levy</p>
              <p className="font-mono tabular-nums text-slate-900 font-semibold mt-1">
                Paid {formatCurrency(ledger.paidPtaLevy, settings.currencySymbol)} /{' '}
                {formatCurrency(ledger.expectedPtaLevy, settings.currencySymbol)}
              </p>
            </div>
          </div>

          <div>
            <h3 className="text-sm font-semibold text-slate-900 mb-3">
              Installment Transaction History ({allStudentPayments.length})
            </h3>
            <div className="border border-slate-200 rounded-lg overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                  <tr>
                    <th className="py-2.5 px-3 font-medium">Date</th>
                    <th className="py-2.5 px-3 font-medium">Receipt No.</th>
                    <th className="py-2.5 px-3 font-medium">Session / Term</th>
                    <th className="py-2.5 px-3 font-medium">Category</th>
                    <th className="py-2.5 px-3 font-medium">Method</th>
                    <th className="py-2.5 px-3 font-medium text-right">Amount</th>
                    <th className="py-2.5 px-3 font-medium">Status</th>
                    <th className="py-2.5 px-3 font-medium text-right">Receipt</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {allStudentPayments.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="py-8 text-center text-slate-500">
                        No payment installments recorded for this student yet.
                      </td>
                    </tr>
                  ) : (
                    allStudentPayments.map((p) => (
                      <tr key={p.id} className="hover:bg-slate-50">
                        <td className="py-2.5 px-3 font-mono tabular-nums text-slate-700">
                          {p.paymentDate}
                        </td>
                        <td className="py-2.5 px-3 font-mono text-slate-900">{p.receiptNumber}</td>
                        <td className="py-2.5 px-3 text-slate-600">
                          {p.academicSessionName} · {p.term}
                        </td>
                        <td className="py-2.5 px-3 text-slate-800">{p.feeCategory}</td>
                        <td className="py-2.5 px-3 text-slate-600">{p.paymentMethod}</td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums font-semibold text-slate-900">
                          {formatCurrency(p.amountPaid, settings.currencySymbol)}
                        </td>
                        <td className="py-2.5 px-3 text-slate-700">{p.status}</td>
                        <td className="py-2.5 px-3 text-right">
                          <button
                            type="button"
                            onClick={() => onOpenReceipt(p)}
                            className="inline-flex items-center gap-1 text-xs font-medium text-[#0F294A] hover:underline cursor-pointer"
                          >
                            <Receipt className="w-3.5 h-3.5" />
                            View
                          </button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
