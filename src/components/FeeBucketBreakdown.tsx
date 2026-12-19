import React, { useMemo, useState } from 'react';
import { ChevronDown, ChevronUp, Plus } from 'lucide-react';
import {
  formatCurrency,
  summarizeBucketExpensesWeekly,
} from '@/src/lib/calculations';
import { AppLanguage, bi } from '@/src/lib/i18n';
import { ExpenseFeeBucket, ExpenseRecord } from '@/src/types/finance';

interface BucketCardConfig {
  bucket: ExpenseFeeBucket;
  titleEn: string;
  titleAr: string;
  subtitleEn: string;
  subtitleAr: string;
  collected: number;
  containerClass: string;
  headerBgClass: string;
  titleColorClass: string;
  btnClass: string;
  netPositiveClass: string;
  badgeClass: string;
}

export function FeeBucketBreakdown({
  expenses,
  totalAllExpensesCount,
  schoolFeesCollected,
  examFeesCollected,
  computerFeesCollected,
  currency,
  language,
  periodLabel,
  canManageExpenses,
  onAddExpense,
  onOpenExpenses,
  onShowAllPeriod,
  defaultExpanded = true,
}: {
  expenses: ExpenseRecord[];
  totalAllExpensesCount?: number;
  schoolFeesCollected: number;
  examFeesCollected: number;
  computerFeesCollected: number;
  currency: string;
  language: AppLanguage;
  periodLabel: string;
  canManageExpenses: boolean;
  onAddExpense?: (bucket: ExpenseFeeBucket) => void;
  onOpenExpenses?: () => void;
  onShowAllPeriod?: () => void;
  defaultExpanded?: boolean;
}) {
  const [expanded, setExpanded] = useState(defaultExpanded);

  const hiddenCount =
    typeof totalAllExpensesCount === 'number' && totalAllExpensesCount > expenses.length
      ? totalAllExpensesCount - expenses.length
      : 0;

  const schoolData = useMemo(
    () => summarizeBucketExpensesWeekly(expenses, 'General'),
    [expenses]
  );
  const examData = useMemo(
    () => summarizeBucketExpensesWeekly(expenses, 'Examination Fees'),
    [expenses]
  );
  const compData = useMemo(
    () => summarizeBucketExpensesWeekly(expenses, 'Computer Fee'),
    [expenses]
  );

  const cards: (BucketCardConfig & { data: ReturnType<typeof summarizeBucketExpensesWeekly> })[] = [
    {
      bucket: 'General',
      titleEn: 'School Fees',
      titleAr: 'الرسوم المدرسية',
      subtitleEn: 'Items paid from School Fees',
      subtitleAr: 'المصروفات المخصومة من الرسوم المدرسية',
      collected: schoolFeesCollected,
      data: schoolData,
      containerClass: 'border-slate-300 bg-slate-50/40',
      headerBgClass: 'bg-slate-100/90 border-slate-200',
      titleColorClass: 'text-[#0F294A]',
      btnClass: 'bg-[#0F294A] hover:bg-[#163864] text-white',
      netPositiveClass: 'text-emerald-700',
      badgeClass: 'bg-slate-200 text-slate-800',
    },
    {
      bucket: 'Examination Fees',
      titleEn: 'Examination Fees',
      titleAr: 'رسوم الامتحان',
      subtitleEn: 'Items paid from Exam Fees',
      subtitleAr: 'المصروفات المخصومة من رسوم الامتحان',
      collected: examFeesCollected,
      data: examData,
      containerClass: 'border-blue-200 bg-blue-50/30',
      headerBgClass: 'bg-blue-50 border-blue-200',
      titleColorClass: 'text-blue-950',
      btnClass: 'bg-blue-700 hover:bg-blue-800 text-white',
      netPositiveClass: 'text-blue-800',
      badgeClass: 'bg-blue-100 text-blue-900',
    },
    {
      bucket: 'Computer Fee',
      titleEn: 'Computer Fee',
      titleAr: 'رسوم الحاسوب',
      subtitleEn: 'Items paid from Computer Fee',
      subtitleAr: 'المصروفات المخصومة من رسوم الحاسوب',
      collected: computerFeesCollected,
      data: compData,
      containerClass: 'border-teal-200 bg-teal-50/30',
      headerBgClass: 'bg-teal-50 border-teal-200',
      titleColorClass: 'text-teal-950',
      btnClass: 'bg-teal-700 hover:bg-teal-800 text-white',
      netPositiveClass: 'text-teal-800',
      badgeClass: 'bg-teal-100 text-teal-900',
    },
  ];

  return (
    <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-sm font-semibold text-slate-900">
            {bi(
              language,
              `Weekly Expenses & Calculation Inside Each Payment (${periodLabel})`,
              `تفاصيل المصروفات الأسبوعية والحساب لكل نوع من الرسوم (${periodLabel})`
            )}
          </h3>
          <p className="text-xs text-slate-500 mt-0.5">
            {bi(
              language,
              'Every item you entered (e.g. Petrol, Photocopy) is listed below, added together, then subtracted from the total collected money.',
              'يظهر كل بند أدخلته أدناه، ثم يُجمع معاً، ثم يُخصم من إجمالي المبلغ المحصل.'
            )}
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {onOpenExpenses && (
            <button
              type="button"
              onClick={onOpenExpenses}
              className="text-xs font-semibold text-[#0F294A] hover:underline whitespace-nowrap cursor-pointer"
            >
              {bi(language, 'Open Full Expenses →', 'فتح كل المصروفات →')}
            </button>
          )}
          <button
            type="button"
            onClick={() => setExpanded((v) => !v)}
            className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-slate-700 bg-slate-100 border border-slate-200 rounded-lg hover:bg-slate-200 whitespace-nowrap cursor-pointer"
          >
            {expanded ? (
              <>
                <ChevronUp className="w-3.5 h-3.5" />
                {bi(language, 'Hide Details', 'إخفاء التفاصيل')}
              </>
            ) : (
              <>
                <ChevronDown className="w-3.5 h-3.5" />
                {bi(language, 'Show Details', 'عرض التفاصيل')}
              </>
            )}
          </button>
        </div>
      </div>

      {hiddenCount > 0 && (
        <div className="px-3.5 py-2.5 bg-amber-50 border border-amber-200 rounded-lg text-xs text-amber-900 flex flex-wrap items-center justify-between gap-2">
          <span>
            {bi(
              language,
              `Note: ${hiddenCount} other recorded expense${hiddenCount === 1 ? ' is' : 's are'} in another term, month, or session.`,
              `ملاحظة: هناك ${hiddenCount} مصروفات أخرى مسجلة في فصل أو شهر أو عام دراسي آخر.`
            )}
          </span>
          {onShowAllPeriod && (
            <button
              type="button"
              onClick={onShowAllPeriod}
              className="px-2.5 py-1 text-[11px] font-semibold text-white bg-amber-700 rounded hover:bg-amber-800 whitespace-nowrap cursor-pointer"
            >
              {bi(language, 'Show All Terms', 'عرض كل الفصول')}
            </button>
          )}
        </div>
      )}

      {expanded && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          {cards.map((card) => {
            const net = card.collected - card.data.total;
            const equationText =
              card.data.itemTotals.length > 0
                ? `${card.data.itemTotals.map((it) => `${it.itemName} (${formatCurrency(it.total, currency)})`).join(' + ')} = ${formatCurrency(card.data.total, currency)}`
                : '';
            return (
              <div
                key={card.bucket}
                className={`border rounded-xl overflow-hidden flex flex-col ${card.containerClass}`}
              >
                {/* Header */}
                <div
                  className={`px-4 py-3 border-b flex items-start justify-between gap-2 ${card.headerBgClass}`}
                >
                  <div className="min-w-0">
                    <h4 className={`text-sm font-bold ${card.titleColorClass}`}>
                      {bi(language, card.titleEn, card.titleAr)}
                    </h4>
                    <p className="text-[11px] text-slate-600">
                      {bi(language, card.subtitleEn, card.subtitleAr)}
                    </p>
                  </div>
                  {canManageExpenses && onAddExpense && (
                    <button
                      type="button"
                      onClick={() => onAddExpense(card.bucket)}
                      className={`inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold rounded-md whitespace-nowrap shrink-0 cursor-pointer ${card.btnClass}`}
                    >
                      <Plus className="w-3 h-3" />
                      {bi(language, 'Add', 'إضافة')}
                    </button>
                  )}
                </div>

                {/* Step-by-Step Calculation Box */}
                <div className="p-3.5 bg-white border-b border-slate-200 space-y-1.5 text-xs font-mono tabular-nums">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-sans text-slate-600">
                      {bi(language, 'Total Collected:', 'إجمالي المحصل:')}
                    </span>
                    <span className="font-bold text-slate-900">
                      {formatCurrency(card.collected, currency)}
                    </span>
                  </div>
                  {equationText && (
                    <div
                      dir="auto"
                      className="px-2 py-1 bg-slate-50 border border-slate-200 rounded text-[11px] text-slate-700 leading-snug"
                    >
                      {equationText}
                    </div>
                  )}
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-sans text-slate-600">
                      {bi(
                        language,
                        `Expenses (${card.data.count} item${card.data.count === 1 ? '' : 's'}):`,
                        `المصروفات (${card.data.count}):`
                      )}
                    </span>
                    <span className="font-bold text-red-600">
                      -{formatCurrency(card.data.total, currency)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2 pt-1.5 border-t border-slate-200">
                    <span className="font-sans font-semibold text-slate-900">
                      {bi(language, 'Remaining Money:', 'المتبقي الصافي:')}
                    </span>
                    <span
                      className={`text-sm font-bold ${
                        net >= 0 ? card.netPositiveClass : 'text-red-600'
                      }`}
                    >
                      {formatCurrency(net, currency)}
                    </span>
                  </div>
                </div>

                {/* Weekly Itemized List */}
                <div className="flex-1 max-h-72 overflow-y-auto bg-white divide-y divide-slate-100">
                  {card.data.weeks.length === 0 ? (
                    <div className="py-8 px-4 text-center text-xs text-slate-400">
                      {bi(
                        language,
                        `No expenses recorded under ${card.titleEn} for this period.`,
                        `لا توجد مصروفات مسجلة تحت ${card.titleAr} في هذه الفترة.`
                      )}
                    </div>
                  ) : (
                    card.data.weeks.map((wk) => (
                      <div key={wk.weekStart} className="p-3 space-y-1.5">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[11px] font-semibold text-slate-700">
                            {wk.weekLabel}
                          </span>
                          <span className={`px-1.5 py-0.5 text-[10px] font-mono font-bold rounded ${card.badgeClass}`}>
                            {bi(language, 'Week:', 'الأسبوع:')} -{formatCurrency(wk.total, currency)}
                          </span>
                        </div>

                        <div className="divide-y divide-slate-100 border border-slate-100 rounded-lg overflow-hidden">
                          {wk.entries.map((entry) => (
                            <div
                              key={entry.id}
                              className="px-2.5 py-1.5 flex items-center justify-between gap-2 bg-slate-50/50 text-xs"
                            >
                              <div className="min-w-0">
                                <p dir="auto" className="font-medium text-slate-900 truncate">
                                  {entry.title}
                                </p>
                                <p className="text-[10px] font-mono text-slate-500">
                                  {entry.expenseDate}
                                  {entry.description ? ` · ${entry.description}` : ''}
                                </p>
                              </div>
                              <span className="font-mono tabular-nums font-semibold text-red-600 shrink-0">
                                -{formatCurrency(entry.amount, currency)}
                              </span>
                            </div>
                          ))}
                        </div>
                      </div>
                    ))
                  )}
                </div>

                {/* Per-Item Summary Footer (only if > 1 entry or multiple weeks) */}
                {card.data.itemTotals.length > 0 && (
                  <div className="px-3.5 py-2.5 bg-slate-50 border-t border-slate-200">
                    <p className="text-[10px] font-semibold text-slate-500 mb-1">
                      {bi(language, 'Total Per Item:', 'إجمالي كل بند:')}
                    </p>
                    <div className="flex flex-wrap gap-1.5">
                      {card.data.itemTotals.map((it) => (
                        <span
                          key={it.itemKey}
                          className="inline-flex items-center gap-1 px-2 py-0.5 bg-white border border-slate-200 rounded text-[10px] font-medium text-slate-800"
                        >
                          <span dir="auto">{it.itemName}</span>
                          <span className="font-mono font-bold text-red-600">
                            {formatCurrency(it.total, currency)}
                          </span>
                        </span>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
