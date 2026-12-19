import { useMemo, useState } from 'react';
import { Download } from 'lucide-react';
import { useFinance } from '@/src/context/FinanceContext';
import { formatCurrency, formatMonthLabel, MONTH_NAMES } from '@/src/lib/calculations';
import { exportTableToExcel, exportTableToPdf } from '@/src/lib/exports';

export function MonthlyExpenseRegisterView() {
  const { expenses, settings } = useFinance();
  const [selectedMonth, setSelectedMonth] = useState('12');
  const [selectedYear, setSelectedYear] = useState(2026);

  const monthCode = `${selectedYear}-${selectedMonth}`;
  const currency = settings.currencySymbol || '₦';

  const registerRows = useMemo(
    () =>
      expenses
        .filter((e) => e.expenseMonth === monthCode)
        .sort((a, b) => a.expenseDate.localeCompare(b.expenseDate)),
    [expenses, monthCode]
  );

  const totalMonthExpenses = useMemo(
    () => registerRows.reduce((s, e) => s + e.amount, 0),
    [registerRows]
  );

  function handleExport(type: 'excel' | 'pdf') {
    const columns = [
      'Expense Description',
      'Expense Category',
      'Amount Spent',
      'Date',
      'Payment Method',
      'Recipient / Vendor',
      'Recorded By',
    ];
    if (type === 'excel') {
      exportTableToExcel({
        sheetName: `Expenses ${monthCode}`,
        columns,
        rows: registerRows.map((e) => [
          `${e.title}${e.description ? ` — ${e.description}` : ''}`,
          e.categoryName,
          e.amount,
          e.expenseDate,
          e.paymentMethod,
          e.vendorName,
          e.recordedByName,
        ]),
        filename: `monthly-expense-register-${monthCode}.xlsx`,
      });
    } else {
      exportTableToPdf({
        title: `Monthly Expense Register — ${formatMonthLabel(monthCode)}`,
        subtitle: `${registerRows.length} disbursements recorded in ${formatMonthLabel(monthCode)}`,
        schoolName: settings.schoolName,
        columns,
        rows: registerRows.map((e) => [
          `${e.title}${e.description ? ` — ${e.description}` : ''}`,
          e.categoryName,
          formatCurrency(e.amount, currency),
          e.expenseDate,
          e.paymentMethod,
          e.vendorName,
          e.recordedByName,
        ]),
        summaryLines: [
          `Total Expenses (${formatMonthLabel(monthCode)}): ${formatCurrency(totalMonthExpenses, currency)}`,
        ],
        filename: `monthly-expense-register-${monthCode}.pdf`,
      });
    }
  }

  return (
    <div className="space-y-6">
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-base font-semibold text-slate-900">
            Monthly Expense Register · {formatMonthLabel(monthCode)}
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Tracks all money disbursed by the school during the selected month and year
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
            Showing {registerRows.length} expenses in {formatMonthLabel(monthCode)}
          </span>
          <span className="text-sm font-bold font-mono tabular-nums text-red-600">
            Month Total: {formatCurrency(totalMonthExpenses, currency)}
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
              <tr>
                <th className="py-3 px-4 font-medium">Expense Description</th>
                <th className="py-3 px-4 font-medium">Expense Category</th>
                <th className="py-3 px-4 font-medium text-right">Amount Spent</th>
                <th className="py-3 px-4 font-medium">Date</th>
                <th className="py-3 px-4 font-medium">Payment Method</th>
                <th className="py-3 px-4 font-medium">Recipient</th>
                <th className="py-3 px-4 font-medium">Recorded By</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {registerRows.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-10 text-center text-slate-500">
                    No expenses were recorded in {formatMonthLabel(monthCode)}.
                  </td>
                </tr>
              ) : (
                registerRows.map((e) => (
                  <tr key={e.id} className="hover:bg-slate-50">
                    <td className="py-3 px-4">
                      <div className="font-semibold text-slate-900">{e.title}</div>
                      <div className="text-[11px] text-slate-500">{e.description}</div>
                    </td>
                    <td className="py-3 px-4 text-slate-700">{e.categoryName}</td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold text-red-600">
                      {formatCurrency(e.amount, currency)}
                    </td>
                    <td className="py-3 px-4 font-mono tabular-nums text-slate-700">
                      {e.expenseDate}
                    </td>
                    <td className="py-3 px-4 text-slate-600">{e.paymentMethod}</td>
                    <td className="py-3 px-4 text-slate-700">{e.vendorName}</td>
                    <td className="py-3 px-4 text-slate-600">{e.recordedByName}</td>
                  </tr>
                ))
              )}
            </tbody>
            {registerRows.length > 0 && (
              <tfoot className="bg-slate-50 border-t border-slate-200 font-semibold">
                <tr>
                  <td colSpan={2} className="py-3 px-4 text-slate-900">
                    Total Expenses ({formatMonthLabel(monthCode)})
                  </td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums text-red-600">
                    {formatCurrency(totalMonthExpenses, currency)}
                  </td>
                  <td colSpan={4} />
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      </div>
    </div>
  );
}
