import React, { useEffect, useMemo, useState } from 'react';
import { ArrowLeft, CheckCircle2, Edit2, Landmark, Plus, Receipt, RotateCcw, Search, Trash2, Upload, X } from 'lucide-react';
import * as XLSX from 'xlsx';
import { useFinance } from '@/src/context/FinanceContext';
import {
  buildStudentLedgers,
  formatClassLabel,
  formatCurrency,
  formatSavedClassLabel,
  isActivePayment,
  isSavedSchoolClass,
  matchStudentFromNarration,
} from '@/src/lib/calculations';
import { bi } from '@/src/lib/i18n';
import {
  FeeCategory,
  PaymentMethod,
  PaymentRecord,
  PaymentStatus,
  TermName,
  UserRole,
} from '@/src/types/finance';

interface MoniepointMatchRow {
  rowId: string;
  paymentDate: string;
  amount: number;
  narration: string;
  referenceNumber: string;
  matchedStudentId: string;
  confidence: 'exact' | 'partial' | 'none';
  postStatus?: 'pending' | 'posted' | 'skipped' | 'error';
  postMessage?: string;
}

function normalizeDateString(raw: unknown, fallback: string): string {
  const s = String(raw || '').trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  const parsed = Date.parse(s);
  if (!Number.isNaN(parsed)) {
    return new Date(parsed).toISOString().slice(0, 10);
  }
  return fallback;
}

function parseAmountNumber(raw: unknown): number {
  if (typeof raw === 'number') return Number.isFinite(raw) ? raw : 0;
  const cleaned = String(raw || '')
    .replace(/[₦$,\s]/g, '')
    .replace(/NGN/gi, '')
    .trim();
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : 0;
}

export function PaymentsAndReceiptsView({
  onOpenRecordPayment,
  onOpenReceipt,
}: {
  onOpenRecordPayment: () => void;
  onOpenReceipt: (payment: PaymentRecord) => void;
}) {
  const {
    payments,
    sessions,
    students,
    hostelStudents,
    feeStructures,
    hostelFeeStructures,
    schoolClasses,
    classOptions,
    settings,
    setActiveTerm,
    language,
    userProfile,
    canRecordPayments,
    correctPayment,
    deletePayment,
    recordQuickStudentPayment,
  } = useFinance();

  const [search, setSearch] = useState('');
  const [classFilter, setClassFilter] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<FeeCategory | ''>('');
  const [sessionFilter, setSessionFilter] = useState('');
  const [termFilter, setTermFilter] = useState<TermName | ''>('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');

  const [restoringId, setRestoringId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [editingPayment, setEditingPayment] = useState<PaymentRecord | null>(null);
  const [editCategory, setEditCategory] = useState<FeeCategory>(FeeCategory.SCHOOL_FEES);
  const [editAmount, setEditAmount] = useState('');
  const [editDate, setEditDate] = useState('');
  const [editMethod, setEditMethod] = useState<PaymentMethod>(PaymentMethod.CASH);
  const [editNotes, setEditNotes] = useState('');
  const [editStatus, setEditStatus] = useState<PaymentStatus>(PaymentStatus.CORRECTED);
  const [correctionReason, setCorrectionReason] = useState('');
  const [savingEdit, setSavingEdit] = useState(false);

  // Moniepoint Statement & Narration Auto-Matcher Modal State
  const [showMoniepointModal, setShowMoniepointModal] = useState(false);
  const [mpText, setMpText] = useState('');
  const [mpRows, setMpRows] = useState<MoniepointMatchRow[]>([]);
  const [mpSessionId, setMpSessionId] = useState('');
  const [mpTerm, setMpTerm] = useState<TermName>(settings.activeTerm || TermName.FIRST);
  const [mpPosting, setMpPosting] = useState(false);
  const [mpFeedback, setMpFeedback] = useState('');
  const [mpAttachedFileName, setMpAttachedFileName] = useState('');

  useEffect(() => {
    setMpTerm(settings.activeTerm || TermName.FIRST);
  }, [settings.activeTerm]);

  const currency = settings.currencySymbol || '₦';
  const isSuperAdmin = userProfile?.role === UserRole.SUPER_ADMIN;

  const activeSession =
    sessions.find((s) => s.id === settings.activeSessionId) ||
    sessions.find((s) => s.isActive) ||
    sessions[0];

  const effectiveMpSessionId = mpSessionId || activeSession?.id || '';
  const effectiveMpSessionName =
    sessions.find((s) => s.id === effectiveMpSessionId)?.name || activeSession?.name || '';

  const mpLedgers = useMemo(
    () =>
      buildStudentLedgers({
        students,
        feeStructures,
        payments,
        sessionId: effectiveMpSessionId,
        term: mpTerm,
        hostelStudents,
        hostelFeeStructures,
      }),
    [students, feeStructures, payments, effectiveMpSessionId, mpTerm, hostelStudents, hostelFeeStructures]
  );

  const mpLedgerMap = useMemo(() => {
    const map = new Map<string, (typeof mpLedgers)[number]>();
    for (const l of mpLedgers) map.set(l.student.id, l);
    return map;
  }, [mpLedgers]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return payments.filter((p) => {
      if (classFilter && p.className !== classFilter) return false;
      if (categoryFilter && p.feeCategory !== categoryFilter) return false;
      if (sessionFilter && p.academicSessionId !== sessionFilter) return false;
      if (termFilter && p.term !== termFilter) return false;
      if (dateFrom && p.paymentDate < dateFrom) return false;
      if (dateTo && p.paymentDate > dateTo) return false;
      if (!q) return true;
      return (
        p.studentName.toLowerCase().includes(q) ||
        p.admissionNumber.toLowerCase().includes(q) ||
        p.receiptNumber.toLowerCase().includes(q) ||
        p.referenceNumber.toLowerCase().includes(q) ||
        (p.notes || '').toLowerCase().includes(q)
      );
    });
  }, [payments, search, classFilter, categoryFilter, sessionFilter, termFilter, dateFrom, dateTo]);

  const activeTotal = useMemo(
    () => filtered.filter(isActivePayment).reduce((s, p) => s + p.amountPaid, 0),
    [filtered]
  );

  function openEdit(p: PaymentRecord) {
    setEditingPayment(p);
    setEditCategory(p.feeCategory);
    setEditAmount(String(p.amountPaid));
    setEditDate(p.paymentDate);
    setEditMethod(p.paymentMethod);
    setEditNotes(p.notes);
    setEditStatus(PaymentStatus.CORRECTED);
    setCorrectionReason('');
  }

  async function handleSaveCorrection(e: React.FormEvent) {
    e.preventDefault();
    if (!editingPayment) return;
    setSavingEdit(true);
    try {
      await correctPayment(editingPayment, {
        feeCategory: editCategory,
        amountPaid: Number(editAmount),
        paymentDate: editDate,
        paymentMethod: editMethod,
        notes: editNotes,
        status: editStatus,
        correctionReason,
      });
      setEditingPayment(null);
    } finally {
      setSavingEdit(false);
    }
  }

  async function handleRestorePayment(p: PaymentRecord) {
    setRestoringId(p.id);
    try {
      await correctPayment(p, {
        feeCategory: p.feeCategory,
        amountPaid: p.amountPaid,
        paymentDate: p.paymentDate,
        paymentMethod: p.paymentMethod,
        notes: p.notes,
        status: PaymentStatus.RECORDED,
        correctionReason: 'Restored payment record',
      });
    } finally {
      setRestoringId(null);
    }
  }

  async function handleDeletePaymentConfirmed(paymentId: string) {
    setDeletingId(paymentId);
    try {
      await deletePayment(paymentId);
      setConfirmDeleteId(null);
    } finally {
      setDeletingId(null);
    }
  }

  function buildRowsFromMatrix(matrix: unknown[][]): MoniepointMatchRow[] {
    const today = new Date().toISOString().slice(0, 10);
    if (matrix.length === 0) return [];

    // Check if row 0 looks like headers
    const headerRow = matrix[0].map((c) => String(c || '').toLowerCase().trim());
    const dateIdx = headerRow.findIndex((h) => /date|time|created/.test(h));
    const creditIdx = headerRow.findIndex((h) => /credit|inflow|deposit|amount|paid/.test(h));
    const narrIdx = headerRow.findIndex((h) => /narration|remark|desc|detail|note|sender|name/.test(h));
    const refIdx = headerRow.findIndex((h) => /ref|session|trans|id/.test(h));
    const hasHeader = creditIdx !== -1 || narrIdx !== -1;

    const dataRows = hasHeader ? matrix.slice(1) : matrix;
    const out: MoniepointMatchRow[] = [];

    dataRows.forEach((rawCells, idx) => {
      const cells = rawCells.map((c) => String(c ?? '').trim()).filter((c, i, arr) => i < arr.length);
      if (cells.every((c) => !c)) return;

      let paymentDate = today;
      let amount = 0;
      let narration = '';
      let referenceNumber = '';

      if (hasHeader) {
        paymentDate = dateIdx >= 0 ? normalizeDateString(cells[dateIdx], today) : today;
        amount = creditIdx >= 0 ? parseAmountNumber(cells[creditIdx]) : 0;
        narration = narrIdx >= 0 ? cells[narrIdx] || '' : cells.join(' ');
        referenceNumber = refIdx >= 0 ? cells[refIdx] || '' : '';
      } else {
        // Heuristic parsing for pasted lines or headerless CSV
        for (const c of cells) {
          if (!c) continue;
          if (/^\d{4}-\d{2}-\d{2}$/.test(c)) {
            paymentDate = c;
          } else {
            const maybeNum = parseAmountNumber(c);
            if (maybeNum > 0 && amount === 0 && /^[\d,.\s₦NGN]+$/i.test(c)) {
              amount = maybeNum;
            } else if (/^(MP|TRF|NIP|REF|TXN)[A-Z0-9-]+$/i.test(c) && !referenceNumber) {
              referenceNumber = c;
            } else {
              narration = narration ? `${narration} ${c}` : c;
            }
          }
        }
      }

      if (amount <= 0 && !narration) return;
      if (amount <= 0) return;

      const match = matchStudentFromNarration(narration, students);
      const fallbackRef = `MP-${paymentDate.replace(/-/g, '')}-${String(idx + 1).padStart(3, '0')}`;

      out.push({
        rowId: `mp-${Date.now()}-${idx}`,
        paymentDate,
        amount,
        narration,
        referenceNumber: referenceNumber || fallbackRef,
        matchedStudentId: match.student?.id || '',
        confidence: match.confidence,
        postStatus: 'pending',
      });
    });

    return out;
  }

  function handleParseMoniepointText(rawText: string) {
    setMpFeedback('');
    const lines = rawText
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
    const matrix = lines.map((line) => {
      if (line.includes('\t')) return line.split('\t');
      if (line.includes(',')) return line.split(',');
      if (line.includes('|')) return line.split('|');
      if (line.includes(' - ')) return line.split(' - ');
      // Try extracting embedded numeric amount from freeform line e.g. "Ahmad Musa 30000"
      const amtMatch = line.match(/([₦]?\d[\d,]*(?:\.\d{1,2})?)/);
      if (amtMatch) {
        const rest = line.replace(amtMatch[0], '').trim();
        return [amtMatch[0], rest];
      }
      return [line];
    });
    const parsed = buildRowsFromMatrix(matrix);
    setMpRows(parsed);
    if (parsed.length === 0) {
      setMpFeedback(
        bi(
          language,
          'No valid credit rows found. Include an amount and student name narration on each line.',
          'لم يتم العثور على عمليات إيداع صالحة. تأكد من وجود المبلغ واسم الطالب في كل سطر.'
        )
      );
    }
  }

  async function handleMoniepointFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setMpFeedback('');
    try {
      const ext = file.name.split('.').pop()?.toLowerCase() || '';
      setMpAttachedFileName(file.name);
      if (ext === 'txt' || ext === 'csv') {
        const txt = await file.text();
        setMpText(txt);
        handleParseMoniepointText(txt);
      } else {
        const buf = await file.arrayBuffer();
        const wb = XLSX.read(buf, { type: 'array' });
        const sheet = wb.Sheets[wb.SheetNames[0]];
        const matrix = XLSX.utils.sheet_to_json<unknown[]>(sheet, { header: 1 });
        const parsed = buildRowsFromMatrix(matrix);
        setMpRows(parsed);
        if (parsed.length === 0) {
          setMpFeedback(
            bi(
              language,
              'No positive transfer rows detected in the uploaded file.',
              'لم يتم العثور على تحويلات موجبة في الملف المرفق.'
            )
          );
        }
      }
    } catch (err) {
      setMpFeedback(err instanceof Error ? err.message : 'Unable to read statement file.');
    } finally {
      e.target.value = '';
    }
  }

  function handleRemoveMoniepointFile() {
    setMpAttachedFileName('');
    setMpText('');
    setMpRows([]);
    setMpFeedback('');
  }

  async function handlePostMoniepointMatches() {
    if (!effectiveMpSessionId) {
      setMpFeedback(
        bi(language, 'Please select an Academic Session first.', 'يرجى اختيار العام الدراسي أولاً.')
      );
      return;
    }

    const readyRows = mpRows.filter(
      (r) => r.matchedStudentId && r.amount > 0 && r.postStatus !== 'posted'
    );
    if (readyRows.length === 0) {
      setMpFeedback(
        bi(
          language,
          'Match at least one transfer to a student before posting.',
          'يرجى مطابقة تحويل واحد على الأقل بطالب قبل التسجيل.'
        )
      );
      return;
    }

    setMpPosting(true);
    setMpFeedback('');
    let postedCount = 0;
    let skippedCount = 0;
    let errorCount = 0;

    const updatedRows = [...mpRows];

    for (let i = 0; i < updatedRows.length; i++) {
      const row = updatedRows[i];
      if (!row.matchedStudentId || row.amount <= 0 || row.postStatus === 'posted') continue;

      const ledger = mpLedgerMap.get(row.matchedStudentId);
      if (!ledger) {
        updatedRows[i] = { ...row, postStatus: 'error', postMessage: 'Student ledger not found' };
        errorCount += 1;
        continue;
      }

      try {
        await recordQuickStudentPayment({
          ledger,
          sessionId: effectiveMpSessionId,
          sessionName: effectiveMpSessionName,
          term: mpTerm,
          amountPaid: row.amount,
          paymentMethod: PaymentMethod.MONIEPOINT,
          referenceNumber: row.referenceNumber,
          paymentDate: row.paymentDate,
          notes: `Moniepoint narration: ${row.narration}`,
        });
        updatedRows[i] = { ...row, postStatus: 'posted', postMessage: 'Posted' };
        postedCount += 1;
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Failed';
        if (msg.toLowerCase().includes('duplicate')) {
          updatedRows[i] = {
            ...row,
            postStatus: 'skipped',
            postMessage: bi(language, 'Already posted (Duplicate Ref)', 'مسجل مسبقاً'),
          };
          skippedCount += 1;
        } else {
          updatedRows[i] = { ...row, postStatus: 'error', postMessage: msg };
          errorCount += 1;
        }
      }
    }

    setMpRows(updatedRows);
    setMpPosting(false);
    setMpFeedback(
      bi(
        language,
        `Moniepoint sync complete: ${postedCount} payment(s) recorded, ${skippedCount} duplicate(s) skipped${errorCount > 0 ? `, ${errorCount} error(s)` : ''}.`,
        `اكتملت المطابقة: تم تسجيل ${postedCount} دفعة، وتم تخطي ${skippedCount} مكررة.`
      )
    );
  }

  return (
    <div className="space-y-6">
      <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="relative flex-1 max-w-md">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={bi(
                language,
                'Search student, admission no., receipt no., or reference...',
                'ابحث بالطالب أو رقم القيد أو الإيصال أو المرجع...'
              )}
              className="w-full pl-9 pr-3 py-2 text-xs border border-slate-300 rounded-lg"
            />
          </div>

          {canRecordPayments && (
            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={() => {
                  setShowMoniepointModal(true);
                  setMpFeedback('');
                }}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-[#0F294A] bg-slate-100 border border-slate-300 rounded-lg hover:bg-slate-200 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Landmark className="w-3.5 h-3.5" />
                {bi(language, 'Moniepoint Narration Match', 'مطابقة تحويلات Moniepoint')}
              </button>
              <button
                type="button"
                onClick={onOpenRecordPayment}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#0F294A] rounded-lg hover:bg-[#163864] whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                {bi(language, 'Record New Payment', 'تسجيل دفعة جديدة')}
              </button>
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <select
            value={classFilter}
            onChange={(e) => setClassFilter(e.target.value)}
            className="px-3 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
          >
            <option value="">{bi(language, 'All Classes', 'كل الفصول')}</option>
            {classOptions.map((c) => (
              <option key={c.value} value={c.value}>
                {formatClassLabel(c.value, schoolClasses, language)}
              </option>
            ))}
          </select>

          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value as FeeCategory | '')}
            className="px-3 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
          >
            <option value="">{bi(language, 'All Fee Categories', 'كل فئات الرسوم')}</option>
            {Object.values(FeeCategory).map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>

          <select
            value={sessionFilter}
            onChange={(e) => setSessionFilter(e.target.value)}
            className="px-3 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
          >
            <option value="">{bi(language, 'All Sessions', 'كل السنوات الدراسية')}</option>
            {sessions.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>

          <select
            value={termFilter}
            onChange={(e) => {
              const next = e.target.value as TermName | '';
              setTermFilter(next);
              if (next) void setActiveTerm(next);
            }}
            className="px-3 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
          >
            <option value="">{bi(language, 'All Terms', 'كل الفصول الدراسية')}</option>
            {Object.values(TermName).map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>

          <div className="flex items-center gap-2 text-xs text-slate-600">
            <span>{bi(language, 'From', 'من')}</span>
            <input
              type="date"
              value={dateFrom}
              onChange={(e) => setDateFrom(e.target.value)}
              className="px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white"
            />
            <span>{bi(language, 'To', 'إلى')}</span>
            <input
              type="date"
              value={dateTo}
              onChange={(e) => setDateTo(e.target.value)}
              className="px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white"
            />
          </div>
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
          <h3 className="text-sm font-semibold text-slate-900">
            {bi(language, 'Payment History & Receipts', 'سجل المدفوعات والإيصالات')} ({filtered.length})
          </h3>
          <span className="text-xs font-mono tabular-nums font-semibold text-emerald-700">
            {bi(language, 'Active Total', 'إجمالي المدفوعات')}: {formatCurrency(activeTotal, currency)}
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
              <tr>
                <th className="py-3 px-4 font-medium">{bi(language, 'Date', 'التاريخ')}</th>
                <th className="py-3 px-4 font-medium">{bi(language, 'Receipt No.', 'رقم الإيصال')}</th>
                <th className="py-3 px-4 font-medium">{bi(language, 'Student', 'الطالب')}</th>
                <th className="py-3 px-4 font-medium">{bi(language, 'Class', 'الفصل')}</th>
                <th className="py-3 px-4 font-medium">{bi(language, 'Category', 'الفئة')}</th>
                <th className="py-3 px-4 font-medium">{bi(language, 'Method · Ref', 'الطريقة والمرجع')}</th>
                <th className="py-3 px-4 font-medium text-right">{bi(language, 'Amount', 'المبلغ')}</th>
                <th className="py-3 px-4 font-medium">{bi(language, 'Status', 'الحالة')}</th>
                <th className="py-3 px-4 font-medium text-right">{bi(language, 'Actions', 'إجراءات')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={9} className="py-10 text-center text-slate-500">
                    {bi(language, 'No payment records found.', 'لا توجد سجلات مدفوعات.')}
                  </td>
                </tr>
              ) : (
                filtered.map((p) => (
                  <tr key={p.id} className="hover:bg-slate-50">
                    <td className="py-3 px-4 font-mono tabular-nums text-slate-700">
                      {p.paymentDate}
                    </td>
                    <td className="py-3 px-4 font-mono font-medium text-slate-900">
                      {p.receiptNumber}
                    </td>
                    <td className="py-3 px-4">
                      <div dir="auto" className="font-semibold text-slate-900">
                        {p.studentName}
                      </div>
                      <div className="text-[11px] font-mono text-slate-500">{p.admissionNumber}</div>
                    </td>
                    <td className="py-3 px-4 text-slate-700" dir="auto">
                      {formatSavedClassLabel(p.className, schoolClasses, language, '—')}
                    </td>
                    <td className="py-3 px-4 text-slate-700">{p.feeCategory}</td>
                    <td className="py-3 px-4 text-slate-600">
                      <div>{p.paymentMethod}</div>
                      <div className="text-[11px] font-mono text-slate-400">{p.referenceNumber}</div>
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold text-slate-900">
                      {formatCurrency(p.amountPaid, currency)}
                    </td>
                    <td className="py-3 px-4">
                      <span
                        className={`font-medium ${
                          p.status === PaymentStatus.VOIDED
                            ? 'text-red-600'
                            : p.status === PaymentStatus.CORRECTED
                              ? 'text-amber-700'
                              : 'text-emerald-700'
                        }`}
                      >
                        {p.status}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => onOpenReceipt(p)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-[#0F294A] border border-slate-300 rounded hover:bg-slate-100 whitespace-nowrap shrink-0 cursor-pointer"
                        >
                          <Receipt className="w-3 h-3" />
                          {bi(language, 'Receipt', 'إيصال')}
                        </button>
                        {canRecordPayments && p.status === PaymentStatus.VOIDED && (
                          <button
                            type="button"
                            disabled={restoringId === p.id}
                            onClick={() => void handleRestorePayment(p)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 rounded hover:bg-emerald-100 disabled:opacity-50 whitespace-nowrap cursor-pointer"
                            title={bi(language, 'Restore payment to active records', 'استعادة الدفعة')}
                          >
                            <RotateCcw className="w-3 h-3" />
                            {restoringId === p.id ? '...' : bi(language, 'Restore', 'استعادة')}
                          </button>
                        )}
                        {canRecordPayments && (
                          <button
                            type="button"
                            onClick={() => openEdit(p)}
                            className="p-1.5 text-slate-500 hover:text-slate-900 cursor-pointer"
                            title={bi(language, 'Correct or Void Payment', 'تعديل أو إلغاء الدفعة')}
                          >
                            <Edit2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                        {isSuperAdmin &&
                          (confirmDeleteId === p.id ? (
                            <span className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                disabled={deletingId === p.id}
                                onClick={() => void handleDeletePaymentConfirmed(p.id)}
                                className="px-2 py-1 text-[11px] font-semibold text-white bg-red-600 rounded hover:bg-red-700 disabled:opacity-50 cursor-pointer"
                              >
                                {deletingId === p.id ? '...' : bi(language, 'Confirm', 'تأكيد')}
                              </button>
                              <button
                                type="button"
                                disabled={deletingId === p.id}
                                onClick={() => setConfirmDeleteId(null)}
                                className="px-2 py-1 text-[11px] font-medium text-slate-600 border border-slate-300 rounded hover:bg-slate-100 cursor-pointer"
                              >
                                {bi(language, 'No', 'لا')}
                              </button>
                            </span>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(p.id)}
                              className="p-1.5 text-slate-400 hover:text-red-600 cursor-pointer"
                              title={bi(language, 'Delete payment record', 'حذف سجل الدفعة')}
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          ))}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Moniepoint Statement & Narration Matcher Modal */}
      {showMoniepointModal && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/45 flex items-center justify-center p-4 overflow-y-auto"
          onClick={() => setShowMoniepointModal(false)}
        >
          <div
            className="bg-white border border-slate-200 rounded-xl w-full max-w-4xl my-8 overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-3 px-6 py-4 border-b border-slate-200 bg-[#0F294A] text-white">
              <div className="flex items-start gap-3 min-w-0">
                <button
                  type="button"
                  onClick={() => setShowMoniepointModal(false)}
                  className="mt-0.5 inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-[#0F294A] bg-white rounded-lg hover:bg-slate-100 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  {bi(language, 'Back', 'رجوع')}
                </button>
                <div className="min-w-0">
                  <h3 className="text-base font-semibold">
                    {bi(
                      language,
                      'Moniepoint Transfer & Narration Matcher',
                      'مطابقة تحويلات Moniepoint مع أسماء الطلاب'
                    )}
                  </h3>
                  <p className="text-xs text-slate-200 mt-0.5">
                    {bi(
                      language,
                      'Upload your Moniepoint statement (.csv / .xlsx) or paste transfer lines. English & Arabic student names in narrations are matched automatically.',
                      'ارفع كشف حساب Moniepoint أو ألصق التحويلات؛ يتم التعرف تلقائياً على اسم الطالب بالعربية أو الإنجليزية في الوصف.'
                    )}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowMoniepointModal(false)}
                className="p-1.5 text-slate-200 hover:text-white cursor-pointer shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-6 space-y-5 max-h-[82vh] overflow-y-auto">
              <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200 text-xs text-slate-700 leading-relaxed">
                <strong className="text-slate-900">
                  {bi(language, 'How Moniepoint Linking Works:', 'حول ربط حساب Moniepoint:')}
                </strong>{' '}
                {bi(
                  language,
                  'Real-time automatic bank push from Moniepoint requires official Moniepoint Business/Merchant API & Webhook credentials configured on a backend server. In the meantime, export your Moniepoint transactions or paste transfer alerts below to automatically match student names (English or Arabic), prevent duplicate references, and post payments in one click.',
                  'يتطلب الإشعار التلقائي الفوري من البنك ربط واجهة برمجة Moniepoint الرسمية على الخادم. في هذه الأثناء، يمكنك رفع كشف تحويلات Moniepoint أو لصقها أدناه لمطابقة أسماء الطلاب تلقائياً وتسجيل الدفعات بضغطة واحدة.'
                )}
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-4 items-end">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    {bi(language, 'Target Session', 'العام الدراسي')}
                  </label>
                  <select
                    value={effectiveMpSessionId}
                    onChange={(e) => setMpSessionId(e.target.value)}
                    className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                  >
                    {sessions.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    {bi(language, 'Target Term', 'الفصل الدراسي')}
                  </label>
                  <select
                    value={mpTerm}
                    onChange={(e) => {
                      const next = e.target.value as TermName;
                      setMpTerm(next);
                      void setActiveTerm(next);
                    }}
                    className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                  >
                    {Object.values(TermName).map((t) => (
                      <option key={t} value={t}>
                        {t}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="flex items-center gap-1.5">
                  <label className="inline-flex flex-1 min-w-0 items-center justify-center gap-2 px-3 py-2 text-xs font-semibold text-[#0F294A] bg-slate-100 border border-slate-300 rounded-lg hover:bg-slate-200 cursor-pointer">
                    <Upload className="w-3.5 h-3.5 shrink-0" />
                    <span className="truncate">
                      {mpAttachedFileName ||
                        bi(
                          language,
                          'Upload Moniepoint Statement (.csv / .xlsx)',
                          'رفع كشف حساب Moniepoint'
                        )}
                    </span>
                    <input
                      type="file"
                      accept=".csv,.xlsx,.xls,.txt"
                      onChange={handleMoniepointFile}
                      className="hidden"
                    />
                  </label>
                  {mpAttachedFileName && (
                    <button
                      type="button"
                      onClick={handleRemoveMoniepointFile}
                      title={bi(language, 'Remove attached statement file', 'إزالة الملف المرفق')}
                      className="inline-flex items-center gap-1 px-2.5 py-2 text-xs font-semibold text-red-700 bg-red-50 border border-red-200 rounded-lg hover:bg-red-100 whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                      {bi(language, 'Remove', 'إزالة')}
                    </button>
                  )}
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="text-xs font-medium text-slate-700">
                    {bi(
                      language,
                      'Or Paste Transfer Lines (Date, Amount, Narration, Reference)',
                      'أو ألصق سطور التحويلات (التاريخ، المبلغ، الوصف، المرجع)'
                    )}
                  </label>
                  <button
                    type="button"
                    onClick={() => handleParseMoniepointText(mpText)}
                    className="px-3 py-1 text-xs font-semibold text-white bg-[#0F294A] rounded-md hover:bg-[#163864] cursor-pointer"
                  >
                    {bi(language, 'Match Narrations', 'مطابقة الأسماء')}
                  </button>
                </div>
                <textarea
                  rows={3}
                  dir="auto"
                  value={mpText}
                  onChange={(e) => setMpText(e.target.value)}
                  placeholder={`2026-12-13, 30000, School fees Ahmad Musa, MP-908123\n2026-12-13, 15000, رسوم أحمد إبراهيم, MP-908124`}
                  className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-lg"
                />
              </div>

              {mpFeedback && (
                <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 text-xs font-medium text-slate-800">
                  {mpFeedback}
                </div>
              )}

              {mpRows.length > 0 && (
                <div className="border border-slate-200 rounded-lg overflow-hidden">
                  <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between text-xs font-semibold text-slate-800">
                    <span>
                      {bi(language, 'Matched Transfers Preview', 'معاينة التحويلات المطابقة')} ({mpRows.length})
                    </span>
                    <span className="font-mono tabular-nums text-emerald-700">
                      {mpRows.filter((r) => r.matchedStudentId).length}/{mpRows.length}{' '}
                      {bi(language, 'matched', 'تمت مطابقته')}
                    </span>
                  </div>
                  <div className="overflow-x-auto max-h-72 overflow-y-auto">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 sticky top-0">
                        <tr>
                          <th className="py-2 px-3 font-medium">{bi(language, 'Date', 'التاريخ')}</th>
                          <th className="py-2 px-3 font-medium">{bi(language, 'Narration & Ref', 'الوصف والمرجع')}</th>
                          <th className="py-2 px-3 font-medium text-right">{bi(language, 'Amount', 'المبلغ')}</th>
                          <th className="py-2 px-3 font-medium">{bi(language, 'Matched Student', 'الطالب المطابق')}</th>
                          <th className="py-2 px-3 font-medium text-right">{bi(language, 'Balance After', 'المتبقي بعد الدفع')}</th>
                          <th className="py-2 px-3 font-medium text-right">{bi(language, 'Status', 'الحالة')}</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200">
                        {mpRows.map((row) => {
                          const ledger = row.matchedStudentId ? mpLedgerMap.get(row.matchedStudentId) : undefined;
                          const afterBal = ledger ? Math.max(0, ledger.balance - row.amount) : 0;
                          return (
                            <tr key={row.rowId}>
                              <td className="py-2 px-3 font-mono tabular-nums text-slate-600 whitespace-nowrap">
                                {row.paymentDate}
                              </td>
                              <td className="py-2 px-3 max-w-[220px]">
                                <div dir="auto" className="text-slate-900 font-medium truncate" title={row.narration}>
                                  {row.narration}
                                </div>
                                <div className="text-[11px] font-mono text-slate-400">
                                  {row.referenceNumber}
                                </div>
                              </td>
                              <td className="py-2 px-3 text-right font-mono tabular-nums font-semibold text-slate-900 whitespace-nowrap">
                                {formatCurrency(row.amount, currency)}
                              </td>
                              <td className="py-2 px-3 min-w-[200px]">
                                <select
                                  value={row.matchedStudentId}
                                  disabled={row.postStatus === 'posted'}
                                  onChange={(e) => {
                                    const val = e.target.value;
                                    setMpRows((prev) =>
                                      prev.map((item) =>
                                        item.rowId === row.rowId
                                          ? { ...item, matchedStudentId: val, confidence: val ? 'exact' : 'none' }
                                          : item
                                      )
                                    );
                                  }}
                                  className={`w-full px-2 py-1 text-xs border rounded bg-white ${
                                    row.matchedStudentId ? 'border-emerald-400' : 'border-amber-400'
                                  }`}
                                >
                                  <option value="">
                                    {bi(language, '-- Select Student --', '-- اختر الطالب --')}
                                  </option>
                                  {students.map((s) => {
                                    const clsPart = isSavedSchoolClass(s.className, schoolClasses)
                                      ? ` · ${formatClassLabel(s.className, schoolClasses, language)}`
                                      : '';
                                    return (
                                      <option key={s.id} value={s.id}>
                                        {s.fullName}
                                        {s.fullNameArabic ? ` / ${s.fullNameArabic}` : ''}
                                        {s.gender ? ` [${s.gender}]` : ''} ({s.admissionNumber}
                                        {clsPart})
                                      </option>
                                    );
                                  })}
                                </select>
                              </td>
                              <td className="py-2 px-3 text-right font-mono tabular-nums text-slate-700 whitespace-nowrap">
                                {ledger ? formatCurrency(afterBal, currency) : '—'}
                              </td>
                              <td className="py-2 px-3 text-right whitespace-nowrap">
                                {row.postStatus === 'posted' ? (
                                  <span className="inline-flex items-center gap-1 text-emerald-700 font-medium">
                                    <CheckCircle2 className="w-3.5 h-3.5" />
                                    {bi(language, 'Posted', 'تم التسجيل')}
                                  </span>
                                ) : row.postStatus === 'skipped' ? (
                                  <span className="text-amber-700 font-medium">{row.postMessage}</span>
                                ) : row.postStatus === 'error' ? (
                                  <span className="text-red-600 font-medium">{row.postMessage}</span>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setMpRows((prev) => prev.filter((item) => item.rowId !== row.rowId))
                                    }
                                    className="p-1 text-slate-400 hover:text-red-600 cursor-pointer"
                                    title="Remove line"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                )}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              <div className="flex justify-end gap-3 pt-4 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => setShowMoniepointModal(false)}
                  className="px-4 py-2 text-xs font-medium text-slate-700 border border-slate-300 rounded-lg cursor-pointer"
                >
                  {bi(language, 'Close', 'إغلاق')}
                </button>
                <button
                  type="button"
                  disabled={mpPosting || mpRows.filter((r) => r.matchedStudentId && r.postStatus !== 'posted').length === 0}
                  onClick={handlePostMoniepointMatches}
                  className="px-4 py-2 text-xs font-semibold text-white bg-emerald-700 rounded-lg hover:bg-emerald-800 disabled:opacity-50 cursor-pointer"
                >
                  {mpPosting
                    ? bi(language, 'Posting...', 'جاري التسجيل...')
                    : bi(
                        language,
                        `Post ${mpRows.filter((r) => r.matchedStudentId && r.postStatus !== 'posted').length} Matched Payment(s)`,
                        `تسجيل ${mpRows.filter((r) => r.matchedStudentId && r.postStatus !== 'posted').length} دفعة مطابقة`
                      )}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Correction Modal */}
      {editingPayment && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4 overflow-y-auto"
          onClick={() => setEditingPayment(null)}
        >
          <div
            className="bg-white border border-slate-200 rounded-xl w-full max-w-lg overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-3 px-6 py-4 border-b border-slate-200">
              <div className="flex items-center gap-3 min-w-0">
                <button
                  type="button"
                  onClick={() => setEditingPayment(null)}
                  className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-[#0F294A] bg-slate-100 border border-slate-300 rounded-lg hover:bg-slate-200 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  {bi(language, 'Back', 'رجوع')}
                </button>
                <div className="min-w-0">
                  <h3 className="text-base font-semibold text-slate-900">
                    Correct Payment Record
                  </h3>
                  <p className="text-xs text-slate-500 mt-0.5 font-mono truncate">
                    {editingPayment.receiptNumber} · {editingPayment.studentName}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setEditingPayment(null)}
                className="p-1.5 text-slate-400 hover:text-slate-700 cursor-pointer shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSaveCorrection} className="p-6 space-y-4">
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Amount ({currency})
                  </label>
                  <input
                    type="number"
                    min="1"
                    required
                    value={editAmount}
                    onChange={(e) => setEditAmount(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Payment Date
                  </label>
                  <input
                    type="date"
                    required
                    value={editDate}
                    onChange={(e) => setEditDate(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Payment Method
                  </label>
                  <select
                    value={editMethod}
                    onChange={(e) => setEditMethod(e.target.value as PaymentMethod)}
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
                  <label className="block text-xs font-medium text-slate-700 mb-1">Status</label>
                  <select
                    value={editStatus}
                    onChange={(e) => setEditStatus(e.target.value as PaymentStatus)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                  >
                    <option value={PaymentStatus.CORRECTED}>Corrected</option>
                    <option value={PaymentStatus.VOIDED}>Voided (Exclude from Totals)</option>
                    {isSuperAdmin && <option value={PaymentStatus.RECORDED}>Recorded</option>}
                  </select>
                </div>
              </div>

              {isSuperAdmin && (
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Fee Category (Super Admin)
                  </label>
                  <select
                    value={editCategory}
                    onChange={(e) => setEditCategory(e.target.value as FeeCategory)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                  >
                    {Object.values(FeeCategory).map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Authorization / Correction Reason (Required for Audit Log)
                </label>
                <input
                  type="text"
                  required
                  minLength={3}
                  maxLength={200}
                  value={correctionReason}
                  onChange={(e) => setCorrectionReason(e.target.value)}
                  placeholder="e.g. Corrected bank deposit amount per teller slip"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Notes</label>
                <textarea
                  rows={2}
                  maxLength={300}
                  value={editNotes}
                  onChange={(e) => setEditNotes(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>

              <div className="flex justify-end gap-3 pt-4 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => setEditingPayment(null)}
                  className="px-4 py-2 text-xs font-medium text-slate-700 border border-slate-300 rounded-lg cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingEdit}
                  className="px-4 py-2 text-xs font-semibold text-white bg-[#0F294A] rounded-lg hover:bg-[#163864] cursor-pointer"
                >
                  {savingEdit ? 'Updating...' : 'Save Correction'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
