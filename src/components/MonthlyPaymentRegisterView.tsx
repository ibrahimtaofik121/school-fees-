import { useMemo, useState } from 'react';
import { Download, Receipt } from 'lucide-react';
import { useFinance } from '@/src/context/FinanceContext';
import {
  formatCurrency,
  formatMonthLabel,
  formatSavedClassLabel,
  isActivePayment,
  MONTH_NAMES,
} from '@/src/lib/calculations';
import { exportTableToExcel, exportTableToPdf } from '@/src/lib/exports';
import { PaymentRecord } from '@/src/types/finance';

export function MonthlyPaymentRegisterView({
  onOpenReceipt,
}: {
  onOpenReceipt: (payment: PaymentRecord) => void;
}) {
  const { payments, settings, schoolClasses, language } = useFinance();
  const [selectedMonth, setSelectedMonth] = useState('12');
  const [selectedYear, setSelectedYear] = useState(2026);

  const monthCode = `${selectedYear}-${selectedMonth}`;
  const currency = settings.currencySymbol || '₦';

  const registerRows = useMemo(
    () =>
      payments
        .filter((p) => isActivePayment(p) && p.paymentMonth === monthCode)
        .sort((a, b) => a.paymentDate.localeCompare(b.paymentDate)),
    [payments, monthCode]
  );

  const totalMonthCollected = useMemo(
    () => registerRows.reduce((s, p) => s + p.amountPaid, 0),
    [registerRows]
  );

  function handleExport(type: 'excel' | 'pdf') {
    const columns = [
      'Student Name',
      'Class',
      'Admission No.',
      'Date of Payment',
      'Fee Category',
      'Amount Paid',
      'Payment Method',
      'Receipt Number',
    ];
    if (type === 'excel') {
      exportTableToExcel({
        sheetName: `Payments ${monthCode}`,
        columns,
        rows: registerRows.map((p) => [
          p.studentName,
          formatSavedClassLabel(p.className, schoolClasses, language, '—'),
          p.admissionNumber,
          p.paymentDate,
          p.feeCategory,
          p.amountPaid,
          p.paymentMethod,
          p.receiptNumber,
        ]),
        filename: `monthly-payment-register-${monthCode}.xlsx`,
      });
    } else {
      exportTableToPdf({
        title: `Monthly Payment Register — ${formatMonthLabel(monthCode)}`,
        subtitle: `${registerRows.length} payments received in ${formatMonthLabel(monthCode)}`,
        schoolName: settings.schoolName,
        columns,
        rows: registerRows.map((p) => [
          p.studentName,
          formatSavedClassLabel(p.className, schoolClasses, language, '—'),
          p.admissionNumber,
          p.paymentDate,
          p.feeCategory,
          formatCurrency(p.amountPaid, currency),
          p.paymentMethod,
          p.receiptNumber,
        ]),
        summaryLines: [
          `Total Amount Collected (${formatMonthLabel(monthCode)}): ${formatCurrency(totalMonthCollected, currency)}`,
        ],
        filename: `monthly-payment-register-${monthCode}.pdf`,
      });
    }
  }

  return (
    <div className="space-y-6">
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-base font-semibold text-slate-900">
            Monthly Payment Register · {formatMonthLabel(monthCode)}
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Lists every installment actually received during the selected month without duplicating revenue
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Select Month"
            value={selectedMonth}
            onChange={(e) => setSelectedMonth(e.target.value)}
            className="px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg"
          >
            {MONTH_NAMES.map((name, idx) => (
              <option key={name} value={String(idx + 1).padStart(2, '0')}>
                {name}
              </option>
            ))}
          </select>
          <select
            aria-label="Select Year"
            value={selectedYear}
            onChange={(e) => setSelectedYear(Number(e.target.value))}
            className="px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg"
          >
            {[2025, 2026, 2027, 2028].map((y) => (
              <option key={y} value={y}>
                {y}
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={() => handleExport('excel')}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            Export Excel
          </button>
          <button
            type="button"
            onClick={() => handleExport('pdf')}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-white bg-[#0F294A] rounded-lg hover:bg-[#163864] cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            Export PDF
          </button>
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
          <span className="text-xs font-medium text-slate-600">
            Showing {registerRows.length} payments received in {formatMonthLabel(monthCode)}
          </span>
          <span className="text-sm font-bold font-mono tabular-nums text-emerald-700">
            Month Total: {formatCurrency(totalMonthCollected, currency)}
          </span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
              <tr>
                <th className="py-3 px-4 font-medium">Student Name</th>
                <th className="py-3 px-4 font-medium">Class</th>
                <th className="py-3 px-4 font-medium">Admission No.</th>
                <th className="py-3 px-4 font-medium">Date of Payment</th>
                <th className="py-3 px-4 font-medium">Fee Category</th>
                <th className="py-3 px-4 font-medium text-right">Amount Paid</th>
                <th className="py-3 px-4 font-medium">Payment Method</th>
                <th className="py-3 px-4 font-medium">Receipt Number</th>
                <th className="py-3 px-4 font-medium text-right">Receipt</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {registerRows.length === 0 ? (
                <tr>
                  <td colSpan={9} className="py-10 text-center text-slate-500">
                    No payments were recorded in {formatMonthLabel(monthCode)}.
                  </td>
                </tr>
              ) : (
                registerRows.map((p) => (
                  <tr key={p.id} className="hover:bg-slate-50">
                    <td className="py-3 px-4 font-semibold text-slate-900">{p.studentName}</td>
                    <td className="py-3 px-4 text-slate-700" dir="auto">
                      {formatSavedClassLabel(p.className, schoolClasses, language, '—')}
                    </td>
                    <td className="py-3 px-4 font-mono text-slate-700">{p.admissionNumber}</td>
                    <td className="py-3 px-4 font-mono tabular-nums text-slate-700">
                      {p.paymentDate}
                    </td>
                    <td className="py-3 px-4 text-slate-700">{p.feeCategory}</td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold text-slate-900">
                      {formatCurrency(p.amountPaid, currency)}
                    </td>
                    <td className="py-3 px-4 text-slate-600">{p.paymentMethod}</td>
                    <td className="py-3 px-4 font-mono text-slate-800">{p.receiptNumber}</td>
                    <td className="py-3 px-4 text-right">
                      <button
                        type="button"
                        onClick={() => onOpenReceipt(p)}
                        className="inline-flex items-center gap-1 text-xs font-medium text-[#0F294A] hover:underline cursor-pointer"
                      >
                        <Receipt className="w-3.5 h-3.5" />
                        Print
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
            {registerRows.length > 0 && (
              <tfoot className="bg-slate-50 border-t border-slate-200 font-semibold">
                <tr>
                  <td colSpan={5} className="py-3 px-4 text-slate-900">
                    Total Amount Collected ({formatMonthLabel(monthCode)})
                  </td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums text-emerald-700">
                    {formatCurrency(totalMonthCollected, currency)}
                  </td>
                  <td colSpan={3} />
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      </div>
    </div>
  );
}
