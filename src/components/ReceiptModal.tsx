import { useMemo } from 'react';
import { ArrowLeft, Download, Printer, X } from 'lucide-react';
import { useFinance } from '@/src/context/FinanceContext';
import { PaymentRecord } from '@/src/types/finance';
import { buildStudentLedgers, formatCurrency, formatSavedClassLabel } from '@/src/lib/calculations';
import { exportPaymentReceiptPdf } from '@/src/lib/exports';
import { bi } from '@/src/lib/i18n';
import { SCHOOL_CREST_URL, SchoolCrest } from './SchoolCrest';

async function loadLogoAsDataUrl(url: string): Promise<string | undefined> {
  try {
    const res = await fetch(url);
    const blob = await res.blob();
    return await new Promise((resolve) => {
      const reader = new FileReader();
      reader.onloadend = () => resolve(typeof reader.result === 'string' ? reader.result : undefined);
      reader.readAsDataURL(blob);
    });
  } catch {
    return undefined;
  }
}

export function ReceiptModal({
  payment,
  onClose,
}: {
  payment: PaymentRecord;
  onClose: () => void;
}) {
  const {
    students,
    hostelStudents,
    schoolClasses,
    feeStructures,
    hostelFeeStructures,
    payments,
    settings,
    language,
  } = useFinance();

  const remainingBalance = useMemo(() => {
    const student = students.find((s) => s.id === payment.studentId);
    if (!student) return 0;
    const ledgers = buildStudentLedgers({
      students: [student],
      feeStructures,
      payments,
      sessionId: payment.academicSessionId,
      term: payment.term,
      hostelStudents,
      hostelFeeStructures,
    });
    return ledgers[0]?.balance ?? 0;
  }, [students, hostelStudents, feeStructures, hostelFeeStructures, payments, payment]);

  async function handleDownloadPdf() {
    const logoDataUrl = await loadLogoAsDataUrl(SCHOOL_CREST_URL);
    exportPaymentReceiptPdf({
      payment,
      settings,
      remainingBalance,
      logoDataUrl,
    });
  }

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4 overflow-y-auto"
      onClick={onClose}
    >
      <div
        className="bg-white border border-slate-200 rounded-xl w-full max-w-2xl overflow-hidden my-8 print-only-area"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="no-print flex items-center justify-between gap-2 px-6 py-4 border-b border-slate-200 bg-slate-50">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={onClose}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-[#0F294A] bg-white border border-slate-300 rounded-lg hover:bg-slate-100 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              {bi(language, 'Back', 'رجوع')}
            </button>
            <span className="text-sm font-semibold text-slate-900 truncate">
              Official Receipt · {payment.receiptNumber}
            </span>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5" />
              Print Receipt
            </button>
            <button
              type="button"
              onClick={handleDownloadPdf}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-[#0F294A] rounded-lg hover:bg-[#163864] cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              Download PDF
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg cursor-pointer"
              aria-label="Close receipt"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="p-8 space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-6 border-b border-slate-200">
            <div className="flex items-center gap-4">
              <SchoolCrest size={56} schoolName={settings.schoolName} />
              <div>
                <h2 className="text-xl font-bold text-slate-900">{settings.schoolName}</h2>
                {settings.schoolNameArabic && (
                  <p
                    dir="rtl"
                    className="font-arabic text-base font-semibold text-[#0F294A] leading-snug mt-0.5 text-left"
                  >
                    {settings.schoolNameArabic}
                  </p>
                )}
                <p className="text-xs text-slate-500">{settings.motto}</p>
                <p className="text-xs text-slate-500 mt-0.5">
                  {settings.address} · {settings.phone}
                </p>
              </div>
            </div>
            <div className="sm:text-right">
              <p className="text-xs font-semibold tracking-wide text-[#0F294A]">OFFICIAL FEE RECEIPT</p>
              <p className="font-mono text-sm font-semibold text-slate-900 mt-1">
                {payment.receiptNumber}
              </p>
              <p className="text-xs text-slate-500 mt-0.5">
                Date: <span className="font-mono">{payment.paymentDate}</span> · Status: {payment.status}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-4 text-sm">
            <div className="p-3 bg-slate-50 rounded-lg border border-slate-200">
              <p className="text-xs text-slate-500">Student Name</p>
              <p className="font-semibold text-slate-900 mt-0.5">{payment.studentName}</p>
            </div>
            <div className="p-3 bg-slate-50 rounded-lg border border-slate-200">
              <p className="text-xs text-slate-500">Admission Number</p>
              <p className="font-mono font-semibold text-slate-900 mt-0.5">{payment.admissionNumber}</p>
            </div>
            <div className="p-3 bg-slate-50 rounded-lg border border-slate-200">
              <p className="text-xs text-slate-500">Class / Grade</p>
              <p className="font-medium text-slate-900 mt-0.5" dir="auto">
                {formatSavedClassLabel(payment.className, schoolClasses, language, '—')}
              </p>
            </div>
            <div className="p-3 bg-slate-50 rounded-lg border border-slate-200">
              <p className="text-xs text-slate-500">Academic Period</p>
              <p className="font-medium text-slate-900 mt-0.5">
                {payment.academicSessionName} · {payment.term}
              </p>
            </div>
            <div className="p-3 bg-slate-50 rounded-lg border border-slate-200">
              <p className="text-xs text-slate-500">Fee Category</p>
              <p className="font-medium text-slate-900 mt-0.5">{payment.feeCategory}</p>
            </div>
            <div className="p-3 bg-slate-50 rounded-lg border border-slate-200">
              <p className="text-xs text-slate-500">Payment Method & Reference</p>
              <p className="font-medium text-slate-900 mt-0.5">
                {payment.paymentMethod} · <span className="font-mono text-xs">{payment.referenceNumber}</span>
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 p-5 bg-[#0F294A] text-white rounded-xl">
            <div>
              <p className="text-xs text-slate-300">Amount Paid</p>
              <p className="text-2xl font-bold font-mono tabular-nums mt-1">
                {formatCurrency(payment.amountPaid, settings.currencySymbol)}
              </p>
            </div>
            <div className="sm:text-right">
              <p className="text-xs text-slate-300">Remaining Term Balance</p>
              <p className="text-2xl font-bold font-mono tabular-nums mt-1 text-amber-300">
                {remainingBalance > 0
                  ? formatCurrency(remainingBalance, settings.currencySymbol)
                  : `${settings.currencySymbol}0 (Cleared)`}
              </p>
            </div>
          </div>

          {payment.notes && (
            <div className="text-xs text-slate-600 bg-slate-50 border border-slate-200 rounded-lg p-3">
              <span className="font-semibold text-slate-700">Notes:</span> {payment.notes}
            </div>
          )}

          <div className="flex items-center justify-between pt-4 border-t border-slate-200 text-xs text-slate-500">
            <span>Recorded by {payment.recordedByName}</span>
            <span>Verified Bursary Receipt</span>
          </div>
        </div>
      </div>
    </div>
  );
}
