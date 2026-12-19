import React, { useEffect, useMemo, useState } from 'react';
import { AlertCircle, ArrowLeft, Award, Building2, X } from 'lucide-react';
import { useFinance } from '@/src/context/FinanceContext';
import {
  FeeCategory,
  PaymentMethod,
  PaymentRecord,
  TermName,
} from '@/src/types/finance';
import {
  buildStudentLedgers,
  formatClassLabel,
  formatCurrency,
  isSavedSchoolClass,
} from '@/src/lib/calculations';
import { bi } from '@/src/lib/i18n';
import { generateReferenceNumber } from '@/src/lib/validation';

interface RecordPaymentModalProps {
  initialStudentId?: string;
  onClose: () => void;
  onSuccess?: (payment: PaymentRecord) => void;
}

export function RecordPaymentModal({
  initialStudentId = '',
  onClose,
  onSuccess,
}: RecordPaymentModalProps) {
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
    settings,
    setActiveTerm,
    recordPayment,
    recordQuickStudentPayment,
  } = useFinance();

  const activeSession =
    sessions.find((s) => s.id === settings.activeSessionId) ||
    sessions.find((s) => s.isActive) ||
    sessions[0];

  const [studentId, setStudentId] = useState(initialStudentId);
  const [classFilter, setClassFilter] = useState('');
  const [sessionId, setSessionId] = useState(activeSession?.id || '');
  const [term, setTerm] = useState<TermName>(settings.activeTerm || TermName.FIRST);

  useEffect(() => {
    setTerm(settings.activeTerm || TermName.FIRST);
  }, [settings.activeTerm]);
  const [feeCategory, setFeeCategory] = useState<FeeCategory | 'AUTO_SPLIT'>('AUTO_SPLIT');
  const [amountPaid, setAmountPaid] = useState('');
  const [paymentDate, setPaymentDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>(PaymentMethod.BANK_TRANSFER);
  const [referenceNumber, setReferenceNumber] = useState(generateReferenceNumber());
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const selectedStudent = students.find((s) => s.id === studentId);
  const selectedSession = sessions.find((s) => s.id === sessionId) || activeSession;

  const currentLedger = useMemo(() => {
    if (!selectedStudent || !selectedSession) return null;
    const ledgers = buildStudentLedgers({
      students: [selectedStudent],
      feeStructures,
      payments,
      sessionId: selectedSession.id,
      term,
      hostelStudents,
      hostelFeeStructures,
    });
    return ledgers[0] || null;
  }, [selectedStudent, selectedSession, feeStructures, payments, term, hostelStudents, hostelFeeStructures]);

  useEffect(() => {
    if (currentLedger?.isHostelStudent && feeCategory === FeeCategory.SCHOOL_FEES) {
      setFeeCategory(FeeCategory.EXAM_FEES);
    }
  }, [currentLedger?.isHostelStudent, feeCategory]);

  const parsedAmount = Number(amountPaid) || 0;
  const projectedBalance = currentLedger
    ? Math.max(0, currentLedger.balance - parsedAmount)
    : 0;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    if (!selectedStudent) {
      setError('Please select a student.');
      return;
    }
    if (!selectedSession) {
      setError('Please create or select an academic session first.');
      return;
    }
    if (parsedAmount <= 0) {
      setError('Amount paid must be greater than zero.');
      return;
    }
    if (!referenceNumber.trim()) {
      setError('Transaction/reference number is required to prevent duplicates.');
      return;
    }

    setSubmitting(true);
    try {
      if (feeCategory === 'AUTO_SPLIT' && currentLedger) {
        const { primaryPayment } = await recordQuickStudentPayment({
          ledger: currentLedger,
          sessionId: selectedSession.id,
          sessionName: selectedSession.name,
          term,
          amountPaid: parsedAmount,
          paymentMethod,
          referenceNumber: referenceNumber.trim(),
          paymentDate,
          notes: notes.trim(),
        });
        onSuccess?.(primaryPayment);
        onClose();
        return;
      }

      const targetCategory =
        feeCategory === 'AUTO_SPLIT'
          ? currentLedger?.isHostelStudent
            ? FeeCategory.EXAM_FEES
            : FeeCategory.SCHOOL_FEES
          : feeCategory;

      const created = await recordPayment({
        student: selectedStudent,
        academicSessionId: selectedSession.id,
        academicSessionName: selectedSession.name,
        term,
        feeCategory: targetCategory,
        amountPaid: parsedAmount,
        paymentDate,
        paymentMethod,
        referenceNumber: referenceNumber.trim(),
        notes,
        resultingBalanceAfter: projectedBalance,
      });
      onSuccess?.(created);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to record payment.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4 overflow-y-auto"
      onClick={onClose}
    >
      <div
        className="bg-white border border-slate-200 rounded-xl w-full max-w-2xl overflow-hidden my-8"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-3 px-6 py-4 border-b border-slate-200">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={onClose}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-[#0F294A] bg-slate-100 border border-slate-300 rounded-lg hover:bg-slate-200 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              {bi(language, 'Back', 'رجوع')}
            </button>
            <div className="min-w-0">
              <h2 className="text-base font-semibold text-slate-900">Record Student Fee Payment</h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Supports full settlement or partial installments with instant receipt issuance
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 text-slate-400 hover:text-slate-700 rounded-lg cursor-pointer shrink-0"
            aria-label="Close modal"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-5">
          {error && (
            <div className="flex items-start gap-2.5 p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {classOptions.length > 0 && (
              <div className="md:col-span-2">
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  Filter by Class
                </label>
                <select
                  value={classFilter}
                  onChange={(e) => setClassFilter(e.target.value)}
                  className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F294A]"
                >
                  <option value="">All My Classes</option>
                  {classOptions.map((c) => (
                    <option key={c.value} value={c.value}>
                      {c.label}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div className="md:col-span-2">
              <label className="block text-xs font-medium text-slate-700 mb-1.5">Student</label>
              <select
                value={studentId}
                onChange={(e) => setStudentId(e.target.value)}
                required
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F294A]"
              >
                <option value="">Select a student...</option>
                {students
                  .filter(
                    (s) =>
                      s.status === 'Active' &&
                      (!classFilter || s.className === classFilter)
                  )
                  .map((s) => {
                    const clsLabel = isSavedSchoolClass(s.className, schoolClasses)
                      ? ` · ${formatClassLabel(s.className, schoolClasses, language)}`
                      : '';
                    return (
                      <option key={s.id} value={s.id}>
                        {s.fullName}
                        {s.fullNameArabic ? ` / ${s.fullNameArabic}` : ''} ({s.admissionNumber}
                        {clsLabel}){s.isScholarship ? ' — Scholarship (Fee Exempt)' : ''}
                      </option>
                    );
                  })}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Academic Session
              </label>
              <select
                value={sessionId}
                onChange={(e) => setSessionId(e.target.value)}
                required
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F294A]"
              >
                {sessions.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">Term</label>
              <select
                value={term}
                onChange={(e) => {
                  const next = e.target.value as TermName;
                  setTerm(next);
                  void setActiveTerm(next);
                }}
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F294A]"
              >
                {Object.values(TermName).map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {selectedStudent?.isScholarship && (
            <div className="flex items-start gap-2.5 p-3.5 rounded-lg bg-indigo-50 border border-indigo-200 text-xs text-indigo-900">
              <Award className="w-4 h-4 text-indigo-700 shrink-0 mt-0.5" />
              <div>
                <p className="font-semibold">
                  {bi(
                    language,
                    'On Scholarship (Exempt from School Fees)',
                    'طالب منحة دراسية (معفى من الرسوم)'
                  )}
                </p>
                <p className="text-indigo-700 mt-0.5">
                  {selectedStudent.scholarshipNote
                    ? `${selectedStudent.scholarshipNote} · `
                    : ''}
                  {bi(
                    language,
                    'This student has 0 expected fees. You may still record an optional/voluntary payment if needed.',
                    'هذا الطالب معفى من الرسوم المطلوبة، ويمكن تسجيل دفعة اختيارية إذا لزم الأمر.'
                  )}
                </p>
              </div>
            </div>
          )}

          {currentLedger?.isHostelStudent && (
            <div className="flex items-start gap-2.5 p-3.5 rounded-lg bg-teal-50 border border-teal-200 text-xs text-teal-950">
              <Building2 className="w-4 h-4 text-teal-700 shrink-0 mt-0.5" />
              <div>
                <p className="font-semibold">
                  {bi(
                    language,
                    'Hostel Student · Computer Fee, Exam Fee & PTA Levy Added to General Totals',
                    'طالب سكن · رسوم الحاسوب والامتحان والآباء تُضاف للإجمالي العام'
                  )}
                </p>
                <p className="text-teal-800 mt-0.5">
                  {bi(
                    language,
                    'Record Computer Fee, Exam Fees, and PTA Levies here (same amounts as class). Hostel School Fees (₦25,000) are calculated and recorded separately in Hostel Students & Fees.',
                    'سجّل رسوم الحاسوب والامتحان ورسوم الآباء هنا. أما رسوم السكن الدراسية فتُحسب وتُسجل بشكل منفصل في قسم طلاب السكن.'
                  )}
                </p>
              </div>
            </div>
          )}

          {currentLedger && (
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 p-4 bg-slate-50 border border-slate-200 rounded-lg text-xs">
              <div>
                <p className="text-slate-500">Expected ({term})</p>
                <p className="font-mono font-semibold text-slate-900 mt-1 tabular-nums">
                  {formatCurrency(currentLedger.totalExpected, settings.currencySymbol)}
                </p>
              </div>
              <div>
                <p className="text-slate-500">Already Paid</p>
                <p className="font-mono font-semibold text-emerald-700 mt-1 tabular-nums">
                  {formatCurrency(currentLedger.totalPaid, settings.currencySymbol)}
                </p>
              </div>
              <div>
                <p className="text-slate-500">Current Balance</p>
                <p className="font-mono font-semibold text-amber-700 mt-1 tabular-nums">
                  {formatCurrency(currentLedger.balance, settings.currencySymbol)}
                </p>
              </div>
              <div>
                <p className="text-slate-500">After Payment</p>
                <p className="font-mono font-semibold text-[#0F294A] mt-1 tabular-nums">
                  {formatCurrency(projectedBalance, settings.currencySymbol)}
                </p>
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">Fee Category</label>
              <select
                value={feeCategory}
                onChange={(e) => setFeeCategory(e.target.value as FeeCategory | 'AUTO_SPLIT')}
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F294A]"
              >
                <option value="AUTO_SPLIT">
                  {bi(
                    language,
                    'All Unpaid Fees (Auto-Split: School, Computer, Exam & PTA)',
                    'جميع الرسوم المستحقة (تقسيم تلقائي: الدراسة، الحاسوب، الامتحان، الآباء)'
                  )}
                </option>
                {Object.values(FeeCategory)
                  .filter((c) => !currentLedger?.isHostelStudent || c !== FeeCategory.SCHOOL_FEES)
                  .map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
              </select>
            </div>

            <div>
              <div className="flex items-center justify-between gap-2 mb-1.5">
                <label className="block text-xs font-medium text-slate-700">
                  Amount Paid ({settings.currencySymbol})
                </label>
                {currentLedger && currentLedger.balance > 0 && (
                  <button
                    type="button"
                    onClick={() => setAmountPaid(String(currentLedger.balance))}
                    className="text-[11px] font-semibold text-[#0F294A] hover:underline cursor-pointer"
                  >
                    {bi(language, 'Fill Due:', 'ملء المتبقي:')}{' '}
                    {formatCurrency(currentLedger.balance, settings.currencySymbol)}
                  </button>
                )}
              </div>
              <input
                type="number"
                min="1"
                step="0.01"
                value={amountPaid}
                onChange={(e) => setAmountPaid(e.target.value)}
                placeholder="e.g. 7600"
                required
                className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F294A]"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">Payment Date</label>
              <input
                type="date"
                value={paymentDate}
                onChange={(e) => setPaymentDate(e.target.value)}
                required
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F294A]"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Payment Method
              </label>
              <select
                value={paymentMethod}
                onChange={(e) => setPaymentMethod(e.target.value as PaymentMethod)}
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F294A]"
              >
                {Object.values(PaymentMethod).map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </select>
            </div>

            <div className="md:col-span-2">
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Transaction / Reference Number
              </label>
              <input
                type="text"
                maxLength={64}
                value={referenceNumber}
                onChange={(e) => setReferenceNumber(e.target.value)}
                required
                className="w-full px-3 py-2 text-sm font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F294A]"
              />
            </div>

            <div className="md:col-span-2">
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Notes (Optional)
              </label>
              <textarea
                rows={2}
                maxLength={300}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Installment remarks or bank teller details..."
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F294A]"
              />
            </div>
          </div>

          <div className="flex items-center justify-end gap-3 pt-4 border-t border-slate-200">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="px-4 py-2 text-sm font-semibold text-white bg-[#0F294A] rounded-lg hover:bg-[#163864] disabled:opacity-60 cursor-pointer"
            >
              {submitting ? 'Recording...' : 'Record Payment & Generate Receipt'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
