import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  Building2,
  Check,
  CheckCircle2,
  Download,
  Edit2,
  History,
  Plus,
  Printer,
  Receipt,
  Search,
  Trash2,
  Upload,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import * as XLSX from 'xlsx';
import mammoth from 'mammoth';
import { useFinance } from '@/src/context/FinanceContext';
import {
  buildHostelLedgers,
  compareStudentsMaleFirst,
  formatCurrency,
  formatSavedClassLabel,
  formatStudentDisplayName,
  getHostelFeeStructureForStudent,
} from '@/src/lib/calculations';
import { exportTableToExcel, exportTableToPdf } from '@/src/lib/exports';
import { bi, t } from '@/src/lib/i18n';
import {
  ensureBilingualStudentNames,
  transliterateArabicToEnglish,
  transliterateEnglishToArabic,
} from '@/src/lib/transliterate';
import {
  HostelLedgerSummary,
  HostelPaymentRecord,
  HostelStudent,
  PaymentMethod,
  PaymentStatus,
  StudentFeeStatus,
  StudentGender,
  StudentStatus,
  TermName,
} from '@/src/types/finance';

type AddMode = 'single' | 'bulk' | 'import';

interface BulkDraftRow {
  draftId: string;
  fullName: string;
  fullNameArabic: string;
  gender: StudentGender | '';
  hostelWing: string;
  hostelFeeAmount: number;
  admissionNumber: string;
}

function parseGenderCell(val: string): StudentGender | '' {
  const s = val.trim().toLowerCase();
  if (!s) return '';
  if (s === 'm' || s === 'male' || s === 'boy' || s === 'ذكر') return 'Male';
  if (s === 'f' || s === 'female' || s === 'girl' || s === 'أنثى') return 'Female';
  return '';
}

function parseHostelLines(
  rawText: string,
  defaultGender: StudentGender | '',
  defaultWing: string,
  defaultFee: number
): BulkDraftRow[] {
  const lines = rawText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  const out: BulkDraftRow[] = [];
  lines.forEach((line, idx) => {
    const cleanLine = line.replace(/^\d+[\.)\-\s]+/, '').trim();
    if (!cleanLine) return;

    const parts = cleanLine.includes('\t')
      ? cleanLine.split('\t')
      : cleanLine.includes(',')
        ? cleanLine.split(',')
        : cleanLine.includes('|')
          ? cleanLine.split('|')
          : [cleanLine];

    let namePart = '';
    let arPart = '';
    let gender: StudentGender | '' = defaultGender;
    let wing = defaultWing;
    let fee = defaultFee;
    let adm = '';

    for (const raw of parts) {
      const cell = raw.trim();
      if (!cell) continue;
      const g = parseGenderCell(cell);
      if (g) {
        gender = g;
        continue;
      }
      const numVal = Number(cell.replace(/[₦$,\s]/g, ''));
      if (Number.isFinite(numVal) && numVal > 0 && /^[\d,.\s₦$]+$/.test(cell)) {
        fee = numVal;
        continue;
      }
      if (/^(HST|ADM|STD|ID)[A-Z0-9-]+$/i.test(cell)) {
        adm = cell.toUpperCase();
        continue;
      }
      if (/^(block|wing|room|hostel|dorm)/i.test(cell)) {
        wing = cell;
        continue;
      }
      if (/[\u0600-\u06FF]/.test(cell) && !/[A-Za-z]/.test(cell) && !arPart) {
        arPart = cell;
      } else if (!namePart) {
        namePart = cell;
      } else if (!wing) {
        wing = cell;
      }
    }

    const bilingual = ensureBilingualStudentNames(namePart, arPart);
    if (!bilingual.fullName) return;

    out.push({
      draftId: `hst-draft-${Date.now()}-${idx}`,
      fullName: bilingual.fullName,
      fullNameArabic: bilingual.fullNameArabic,
      gender,
      hostelWing: wing,
      hostelFeeAmount: fee,
      admissionNumber: adm,
    });
  });

  return out;
}

export function HostelFeesView() {
  const {
    language,
    students,
    hostelStudents,
    hostelPayments,
    hostelFeeStructures,
    sessions,
    schoolClasses,
    classOptions,
    settings,
    setActiveTerm,
    canManageHostelStudents,
    canRecordPayments,
    canManageSettings,
    registerHostelStudent,
    bulkRegisterHostelStudents,
    updateHostelStudent,
    deleteHostelStudent,
    recordHostelPayment,
    correctHostelPayment,
    deleteHostelPayment,
  } = useFinance();

  const activeSession =
    sessions.find((s) => s.id === settings.activeSessionId) ||
    sessions.find((s) => s.isActive) ||
    sessions[0];

  const currency = settings.currencySymbol || '₦';

  // Toolbar / Filters synced with global activeTerm
  const [sessionId, setSessionId] = useState(activeSession?.id || '');
  const [term, setTerm] = useState<TermName | 'ALL'>(settings.activeTerm || TermName.FIRST);
  const [search, setSearch] = useState('');
  const [genderFilter, setGenderFilter] = useState<'ALL' | StudentGender>('ALL');
  const [statusFilter, setStatusFilter] = useState<'ALL' | StudentFeeStatus>('ALL');
  const [quickMethod, setQuickMethod] = useState<PaymentMethod>(PaymentMethod.CASH);

  useEffect(() => {
    setTerm(settings.activeTerm || TermName.FIRST);
  }, [settings.activeTerm]);

  useEffect(() => {
    if (!sessionId && activeSession?.id) {
      setSessionId(activeSession.id);
    }
  }, [activeSession?.id, sessionId]);

  const effectiveSessionId = sessionId || activeSession?.id || '';
  const effectiveSession = sessions.find((s) => s.id === effectiveSessionId) || activeSession;
  const effectiveTerm: TermName = term === 'ALL' ? settings.activeTerm || TermName.FIRST : term;

  // Add Hostel Student Panel State
  const [showAddPanel, setShowAddPanel] = useState(hostelStudents.length === 0);
  const [addMode, setAddMode] = useState<AddMode>('single');

  // Tab 1: Single Quick Add
  const [fullNameEn, setFullNameEn] = useState('');
  const [fullNameAr, setFullNameAr] = useState('');
  const [arManual, setArManual] = useState(false);
  const [enManual, setEnManual] = useState(false);
  const [gender, setGender] = useState<StudentGender>('Male');
  const [hostelWing, setHostelWing] = useState('');
  const [className, setClassName] = useState('');
  const [hostelFeeAmount, setHostelFeeAmount] = useState('');
  const [admissionNumber, setAdmissionNumber] = useState('');
  const [guardianName, setGuardianName] = useState('');
  const [guardianPhone, setGuardianPhone] = useState('');
  const [savingSingle, setSavingSingle] = useState(false);

  // Tab 2: Bulk Paste / Upload
  const [bulkText, setBulkText] = useState('');
  const [bulkDefaultFee, setBulkDefaultFee] = useState('');
  const [bulkDefaultWing, setBulkDefaultWing] = useState('');
  const [bulkDefaultGender, setBulkDefaultGender] = useState<StudentGender | ''>('Male');
  const [bulkFileName, setBulkFileName] = useState('');
  const [bulkDrafts, setBulkDrafts] = useState<BulkDraftRow[]>([]);
  const [savingBulk, setSavingBulk] = useState(false);

  // Tab 3: Pick from Existing School Students
  const [schoolSearch, setSchoolSearch] = useState('');
  const [schoolClassFilter, setSchoolClassFilter] = useState('');
  const [selectedSchoolIds, setSelectedSchoolIds] = useState<Record<string, boolean>>({});
  const [importFee, setImportFee] = useState('');
  const [importWing, setImportWing] = useState('');
  const [importingExisting, setImportingExisting] = useState(false);

  // Ledger Actions / Inline Pay / Modals
  const [rowAmounts, setRowAmounts] = useState<Record<string, string>>({});
  const [processingId, setProcessingId] = useState<string | null>(null);
  const [banner, setBanner] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [lastReceipt, setLastReceipt] = useState<HostelPaymentRecord | null>(null);
  const [activeReceipt, setActiveReceipt] = useState<HostelPaymentRecord | null>(null);

  // Fee Prompt when fee == 0 and user clicks Mark Paid
  const [feePromptLedger, setFeePromptLedger] = useState<HostelLedgerSummary | null>(null);
  const [feePromptAmount, setFeePromptAmount] = useState('25000');

  // Edit Hostel Student Modal
  const [editingStudent, setEditingStudent] = useState<HostelStudent | null>(null);
  const [editEn, setEditEn] = useState('');
  const [editAr, setEditAr] = useState('');
  const [editArManual, setEditArManual] = useState(false);
  const [editGender, setEditGender] = useState<StudentGender | ''>('Male');
  const [editAdm, setEditAdm] = useState('');
  const [editClass, setEditClass] = useState('');
  const [editWing, setEditWing] = useState('');
  const [editFee, setEditFee] = useState('25000');
  const [editGuardian, setEditGuardian] = useState('');
  const [editStatus, setEditStatus] = useState<StudentStatus>('Active');
  const [savingEdit, setSavingEdit] = useState(false);

  // History / Installments Modal
  const [historyStudentId, setHistoryStudentId] = useState<string | null>(null);
  const [correctingPayment, setCorrectingPayment] = useState<HostelPaymentRecord | null>(null);
  const [corrAmount, setCorrAmount] = useState('');
  const [corrDate, setCorrDate] = useState('');
  const [corrMethod, setCorrMethod] = useState<PaymentMethod>(PaymentMethod.CASH);
  const [corrReason, setCorrReason] = useState('');

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (e.key !== 'Escape') return;
      if (activeReceipt) setActiveReceipt(null);
      else if (correctingPayment) setCorrectingPayment(null);
      else if (historyStudentId) setHistoryStudentId(null);
      else if (editingStudent) setEditingStudent(null);
      else if (feePromptLedger) setFeePromptLedger(null);
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeReceipt, correctingPayment, historyStudentId, editingStudent, feePromptLedger]);

  const activeHostelSchedule = useMemo(() => {
    return getHostelFeeStructureForStudent(
      hostelFeeStructures,
      '',
      effectiveSessionId,
      term
    );
  }, [hostelFeeStructures, effectiveSessionId, term]);

  const ledgers = useMemo(() => {
    const all = buildHostelLedgers({
      hostelStudents: hostelStudents.filter((s) => s.status === 'Active'),
      hostelPayments,
      hostelFeeStructures,
      sessionId: effectiveSessionId,
      term,
    });
    const q = search.trim().toLowerCase();
    return all.filter((row) => {
      if (genderFilter !== 'ALL' && row.student.gender !== genderFilter) return false;
      if (statusFilter !== 'ALL' && row.status !== statusFilter) return false;
      if (!q) return true;
      return (
        row.student.fullName.toLowerCase().includes(q) ||
        (row.student.fullNameArabic || '').toLowerCase().includes(q) ||
        row.student.admissionNumber.toLowerCase().includes(q) ||
        (row.student.hostelWing || '').toLowerCase().includes(q) ||
        (row.student.className || '').toLowerCase().includes(q)
      );
    });
  }, [hostelStudents, hostelPayments, hostelFeeStructures, effectiveSessionId, term, genderFilter, statusFilter, search]);

  const kpis = useMemo(() => {
    const maleCount = ledgers.filter((l) => l.student.gender === 'Male').length;
    const femaleCount = ledgers.filter((l) => l.student.gender === 'Female').length;
    const expected = ledgers.reduce((s, l) => s + l.expectedFee, 0);
    const collected = ledgers.reduce((s, l) => s + l.totalPaid, 0);
    const balance = ledgers.reduce((s, l) => s + l.balance, 0);
    return { totalStudents: ledgers.length, maleCount, femaleCount, expected, collected, balance };
  }, [ledgers]);

  const existingHostelKeys = useMemo(() => {
    const set = new Set<string>();
    hostelStudents.forEach((h) => {
      if (h.admissionNumber) set.add(h.admissionNumber.trim().toLowerCase());
      if (h.fullName) set.add(h.fullName.trim().toLowerCase());
    });
    return set;
  }, [hostelStudents]);

  const availableSchoolStudents = useMemo(() => {
    const q = schoolSearch.trim().toLowerCase();
    return [...students]
      .filter((s) => s.status === 'Active')
      .filter((s) => {
        if (schoolClassFilter && s.className !== schoolClassFilter) return false;
        if (!q) return true;
        return (
          s.fullName.toLowerCase().includes(q) ||
          (s.fullNameArabic || '').toLowerCase().includes(q) ||
          s.admissionNumber.toLowerCase().includes(q)
        );
      })
      .sort(compareStudentsMaleFirst);
  }, [students, schoolSearch, schoolClassFilter]);

  const historyLedger = useMemo(() => {
    if (!historyStudentId) return null;
    return ledgers.find((l) => l.student.id === historyStudentId) || null;
  }, [historyStudentId, ledgers]);

  async function handleAddSingle(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg('');
    if (!fullNameEn.trim() && !fullNameAr.trim()) {
      setErrorMsg(
        bi(
          language,
          'Enter the hostel student name in English or Arabic.',
          'أدخل اسم طالب السكن بالإنجليزية أو العربية.'
        )
      );
      return;
    }
    if (!effectiveSession) {
      setErrorMsg(
        bi(language, 'Please create an Academic Session first.', 'يرجى إنشاء عام دراسي أولاً.')
      );
      return;
    }
    setSavingSingle(true);
    try {
      const feeNum = Math.max(0, Number(hostelFeeAmount) || 0);
      await registerHostelStudent({
        fullName: fullNameEn.trim(),
        fullNameArabic: fullNameAr.trim(),
        gender,
        admissionNumber: admissionNumber.trim(),
        className,
        hostelWing: hostelWing.trim(),
        guardianName: guardianName.trim(),
        guardianPhone: guardianPhone.trim(),
        academicSessionId: effectiveSession.id,
        academicSessionName: effectiveSession.name,
        hostelFeeAmount: feeNum,
        status: 'Active',
      });
      setBanner(
        bi(
          language,
          `Added "${fullNameEn.trim() || fullNameAr.trim()}" to Hostel Students.`,
          `تمت إضافة "${fullNameAr.trim() || fullNameEn.trim()}" إلى طلاب السكن.`
        )
      );
      setFullNameEn('');
      setFullNameAr('');
      setArManual(false);
      setEnManual(false);
      setAdmissionNumber('');
      setGuardianName('');
      setGuardianPhone('');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to add hostel student.');
    } finally {
      setSavingSingle(false);
    }
  }

  async function handleBulkFileUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setErrorMsg('');
    try {
      const ext = file.name.split('.').pop()?.toLowerCase() || '';
      setBulkFileName(file.name);
      const feeNum = Math.max(0, Number(bulkDefaultFee) || 0);

      if (ext === 'docx') {
        const buf = await file.arrayBuffer();
        const res = await mammoth.extractRawText({ arrayBuffer: buf });
        setBulkText(res.value);
        setBulkDrafts(parseHostelLines(res.value, bulkDefaultGender, bulkDefaultWing, feeNum));
      } else if (ext === 'txt' || ext === 'csv') {
        const txt = await file.text();
        setBulkText(txt);
        setBulkDrafts(parseHostelLines(txt, bulkDefaultGender, bulkDefaultWing, feeNum));
      } else {
        const buf = await file.arrayBuffer();
        const wb = XLSX.read(buf, { type: 'array' });
        const sheet = wb.Sheets[wb.SheetNames[0]];
        const rows = XLSX.utils.sheet_to_json<unknown[]>(sheet, { header: 1 });
        const joined = rows
          .map((r) => r.map((c) => String(c ?? '').trim()).filter(Boolean).join(', '))
          .filter(Boolean)
          .join('\n');
        setBulkText(joined);
        setBulkDrafts(parseHostelLines(joined, bulkDefaultGender, bulkDefaultWing, feeNum));
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to read uploaded file.');
    } finally {
      e.target.value = '';
    }
  }

  async function handleSaveBulkHostel() {
    if (bulkDrafts.length === 0 || !effectiveSession) return;
    setSavingBulk(true);
    setErrorMsg('');
    try {
      const result = await bulkRegisterHostelStudents({
        entries: bulkDrafts.map((d) => ({
          fullName: d.fullName,
          fullNameArabic: d.fullNameArabic,
          gender: d.gender,
          hostelWing: d.hostelWing,
          hostelFeeAmount: d.hostelFeeAmount,
          admissionNumber: d.admissionNumber,
        })),
        defaultHostelFeeAmount: Math.max(0, Number(bulkDefaultFee) || 0),
        defaultWing: bulkDefaultWing.trim(),
        academicSessionId: effectiveSession.id,
        academicSessionName: effectiveSession.name,
      });
      setBanner(
        bi(
          language,
          `Added ${result.importedCount} hostel student(s)${result.skippedDuplicates.length ? ` (${result.skippedDuplicates.length} duplicate skipped)` : ''}.`,
          `تمت إضافة ${result.importedCount} طالب سكن.`
        )
      );
      setBulkText('');
      setBulkDrafts([]);
      setBulkFileName('');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to import hostel students.');
    } finally {
      setSavingBulk(false);
    }
  }

  async function handleImportSelectedSchoolStudents() {
    const chosen = availableSchoolStudents.filter((s) => selectedSchoolIds[s.id]);
    if (chosen.length === 0 || !effectiveSession) return;
    setImportingExisting(true);
    setErrorMsg('');
    try {
      const feeNum = Math.max(0, Number(importFee) || 0);
      const res = await bulkRegisterHostelStudents({
        entries: chosen.map((s) => ({
          fullName: s.fullName,
          fullNameArabic: s.fullNameArabic || '',
          gender: s.gender || '',
          admissionNumber: s.admissionNumber,
          className: s.className,
          hostelWing: importWing.trim(),
          guardianName: s.guardianName || '',
          hostelFeeAmount: feeNum,
        })),
        defaultHostelFeeAmount: feeNum,
        defaultWing: importWing.trim(),
        academicSessionId: effectiveSession.id,
        academicSessionName: effectiveSession.name,
      });
      setSelectedSchoolIds({});
      setBanner(
        bi(
          language,
          `Added ${res.importedCount} existing student(s) to Hostel Students.`,
          `تمت إضافة ${res.importedCount} طالب إلى قسم السكن.`
        )
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to import students.');
    } finally {
      setImportingExisting(false);
    }
  }

  async function handleMarkHostelPaid(ledger: HostelLedgerSummary, customFee?: number) {
    setErrorMsg('');
    if (!effectiveSession) {
      setErrorMsg(
        bi(language, 'Please create or select an Academic Session first.', 'يرجى اختيار العام الدراسي أولاً.')
      );
      return;
    }

    let expected = ledger.expectedFee;
    if (expected <= 0 && !customFee) {
      setFeePromptLedger(ledger);
      setFeePromptAmount('25000');
      return;
    }

    setProcessingId(ledger.student.id);
    try {
      if (customFee && customFee > 0 && ledger.expectedFee <= 0) {
        await updateHostelStudent(ledger.student.id, {
          fullName: ledger.student.fullName,
          fullNameArabic: ledger.student.fullNameArabic || '',
          gender: ledger.student.gender || '',
          admissionNumber: ledger.student.admissionNumber,
          className: ledger.student.className || '',
          hostelWing: ledger.student.hostelWing || '',
          guardianName: ledger.student.guardianName || 'Parent / Guardian',
          guardianPhone: ledger.student.guardianPhone || '',
          academicSessionId: ledger.student.academicSessionId || effectiveSession.id,
          academicSessionName: ledger.student.academicSessionName || effectiveSession.name,
          hostelFeeAmount: customFee,
          status: ledger.student.status,
        });
        expected = customFee;
      }

      const amountDue = Math.max(0, expected - ledger.totalPaid);
      if (amountDue <= 0) {
        setFeePromptLedger(null);
        return;
      }

      const receipt = await recordHostelPayment({
        student: ledger.student,
        academicSessionId: effectiveSession.id,
        academicSessionName: effectiveSession.name,
        term: effectiveTerm,
        amountPaid: amountDue,
        paymentMethod: quickMethod,
        notes: 'Hostel fee full settlement',
      });
      setFeePromptLedger(null);
      setLastReceipt(receipt);
      setBanner(
        bi(
          language,
          `${ledger.student.fullName} hostel fee marked Fully Paid (${formatCurrency(amountDue, currency)}).`,
          `تم تحديد رسوم سكن ${ledger.student.fullName} كمدفوعة بالكامل.`
        )
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to mark hostel payment.');
    } finally {
      setProcessingId(null);
    }
  }

  async function handleInlineHostelPay(ledger: HostelLedgerSummary) {
    setErrorMsg('');
    const amt = Number(rowAmounts[ledger.student.id] || '');
    if (!Number.isFinite(amt) || amt <= 0) {
      setErrorMsg(
        bi(language, 'Enter a valid hostel fee amount greater than zero.', 'أدخل مبلغاً صحيحاً أكبر من الصفر.')
      );
      return;
    }
    if (!effectiveSession) return;

    setProcessingId(ledger.student.id);
    try {
      const receipt = await recordHostelPayment({
        student: ledger.student,
        academicSessionId: effectiveSession.id,
        academicSessionName: effectiveSession.name,
        term: effectiveTerm,
        amountPaid: amt,
        paymentMethod: quickMethod,
        notes: 'Hostel fee installment',
      });
      setRowAmounts((prev) => ({ ...prev, [ledger.student.id]: '' }));
      setLastReceipt(receipt);
      const remaining = Math.max(0, ledger.expectedFee - (ledger.totalPaid + amt));
      setBanner(
        bi(
          language,
          `Recorded ${formatCurrency(amt, currency)} hostel fee for ${ledger.student.fullName}. Balance: ${formatCurrency(remaining, currency)}.`,
          `تم تسجيل ${formatCurrency(amt, currency)} لرسوم سكن ${ledger.student.fullName}.`
        )
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to record hostel fee.');
    } finally {
      setProcessingId(null);
    }
  }

  function openEditModal(student: HostelStudent) {
    setEditingStudent(student);
    setEditEn(student.fullName);
    setEditAr(student.fullNameArabic || '');
    setEditArManual(Boolean(student.fullNameArabic));
    setEditGender(student.gender || '');
    setEditAdm(student.admissionNumber);
    setEditClass(student.className || '');
    setEditWing(student.hostelWing || '');
    setEditFee(String(student.hostelFeeAmount || 0));
    setEditGuardian(student.guardianName || '');
    setEditStatus(student.status);
  }

  async function handleSaveEdit(e: React.FormEvent) {
    e.preventDefault();
    if (!editingStudent) return;
    setSavingEdit(true);
    setErrorMsg('');
    try {
      await updateHostelStudent(editingStudent.id, {
        fullName: editEn.trim(),
        fullNameArabic: editAr.trim(),
        gender: editGender,
        admissionNumber: editAdm.trim(),
        className: editClass,
        hostelWing: editWing.trim(),
        guardianName: editGuardian.trim() || 'Parent / Guardian',
        guardianPhone: editingStudent.guardianPhone || '',
        academicSessionId: editingStudent.academicSessionId || effectiveSessionId,
        academicSessionName: editingStudent.academicSessionName || effectiveSession?.name || '',
        hostelFeeAmount: Math.max(0, Number(editFee) || 0),
        status: editStatus,
      });
      setEditingStudent(null);
      setBanner(bi(language, 'Updated hostel student details.', 'تم تحديث بيانات طالب السكن.'));
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to update hostel student.');
    } finally {
      setSavingEdit(false);
    }
  }

  async function handleSaveCorrection(e: React.FormEvent) {
    e.preventDefault();
    if (!correctingPayment) return;
    setErrorMsg('');
    try {
      await correctHostelPayment(correctingPayment, {
        amountPaid: Math.max(0, Number(corrAmount) || 0),
        paymentDate: corrDate,
        paymentMethod: corrMethod,
        notes: correctingPayment.notes,
        status: PaymentStatus.CORRECTED,
        correctionReason: corrReason.trim() || 'Manual adjustment',
      });
      setCorrectingPayment(null);
      setBanner(bi(language, 'Hostel payment updated.', 'تم تعديل دفعة السكن.'));
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to update hostel payment.');
    }
  }

  function handleExport(type: 'excel' | 'pdf') {
    const columns = [
      'Student Name',
      'Arabic Name',
      'Gender',
      'Hostel ID',
      'Wing / Room',
      'Class',
      'Hostel Fee',
      'Paid',
      'Balance',
      'Status',
    ];
    if (type === 'excel') {
      exportTableToExcel({
        sheetName: 'Hostel Fees',
        columns,
        rows: ledgers.map((l) => [
          l.student.fullName,
          l.student.fullNameArabic || '',
          l.student.gender || '',
          l.student.admissionNumber,
          l.student.hostelWing || '',
          formatSavedClassLabel(l.student.className || '', schoolClasses, language, '—'),
          l.expectedFee,
          l.totalPaid,
          l.balance,
          l.status,
        ]),
        filename: `hostel-fees-${term === 'ALL' ? 'all-terms' : term.toLowerCase().replace(/\s+/g, '-')}.xlsx`,
      });
    } else {
      exportTableToPdf({
        title: 'Hostel Students & Fee Register',
        subtitle: `Session: ${effectiveSession?.name || 'All'} · Term: ${term}`,
        schoolName: settings.schoolName,
        columns,
        rows: ledgers.map((l) => [
          l.student.fullName,
          l.student.fullNameArabic || '—',
          l.student.gender || '—',
          l.student.admissionNumber,
          l.student.hostelWing || '—',
          formatSavedClassLabel(l.student.className || '', schoolClasses, language, '—'),
          formatCurrency(l.expectedFee, currency),
          formatCurrency(l.totalPaid, currency),
          l.balance === 0 && l.expectedFee > 0 ? 'Paid' : formatCurrency(l.balance, currency),
          l.status,
        ]),
        summaryLines: [
          `Hostel Students: ${kpis.totalStudents} | Expected: ${formatCurrency(kpis.expected, currency)} | Collected: ${formatCurrency(kpis.collected, currency)} | Balance: ${formatCurrency(kpis.balance, currency)}`,
        ],
        filename: 'hostel-fees-register.pdf',
      });
    }
  }

  const chosenSchoolCount = Object.values(selectedSchoolIds).filter(Boolean).length;

  return (
    <div className="space-y-6">
      {banner && (
        <div className="p-3.5 bg-emerald-50 border border-emerald-200 rounded-xl text-xs text-emerald-800 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{banner}</span>
          </div>
          <div className="flex items-center gap-2">
            {lastReceipt && (
              <button
                type="button"
                onClick={() => setActiveReceipt(lastReceipt)}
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
                setLastReceipt(null);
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

      {/* Header & Add Hostel Students Toggle */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <div className="p-2.5 rounded-lg bg-[#0F294A]/10 text-[#0F294A] shrink-0">
            <Building2 className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              {bi(language, 'Hostel Students & Hostel Fees', 'طلاب السكن ورسوم السكن')}
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              {bi(
                language,
                'Dedicated boarding/hostel fee register separate from school tuition. Add hostel students yourself and track payments term by term.',
                'سجل مخصص لطلاب السكن ورسوم الإقامة منفصل عن الرسوم الدراسية. أضف طلاب السكن وتابع مدفوعاتهم لكل فصل دراسي.'
              )}
            </p>
          </div>
        </div>
        {canManageHostelStudents && (
          <button
            type="button"
            onClick={() => setShowAddPanel((v) => !v)}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#0F294A] rounded-lg hover:bg-[#163864] whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            {showAddPanel
              ? bi(language, 'Hide Add Hostel Student Form', 'إخفاء نموذج الإضافة')
              : bi(language, 'Add Hostel Student(s)', 'إضافة طالب سكن')}
          </button>
        )}
      </div>

      {/* Add Hostel Students Panel */}
      {canManageHostelStudents && showAddPanel && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-3 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-1 p-1 bg-white border border-slate-200 rounded-lg">
              <button
                type="button"
                onClick={() => setAddMode('single')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md cursor-pointer ${
                  addMode === 'single' ? 'bg-[#0F294A] text-white' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <UserPlus className="w-3.5 h-3.5" />
                {bi(language, 'Add Single Student', 'إضافة طالب')}
              </button>
              <button
                type="button"
                onClick={() => setAddMode('bulk')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md cursor-pointer ${
                  addMode === 'bulk' ? 'bg-[#0F294A] text-white' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Upload className="w-3.5 h-3.5" />
                {bi(language, 'Paste or Upload List', 'لصق أو رفع قائمة')}
              </button>
              <button
                type="button"
                onClick={() => setAddMode('import')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md cursor-pointer ${
                  addMode === 'import' ? 'bg-[#0F294A] text-white' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Users className="w-3.5 h-3.5" />
                {bi(language, 'Pick from School Students', 'اختيار من طلاب المدرسة')}
              </button>
            </div>
            <span className="text-xs text-slate-500">
              {bi(language, 'Active Term:', 'الفصل النشط:')}{' '}
              <strong className="text-slate-800">{effectiveTerm}</strong>
            </span>
          </div>

          <div className="p-5">
            {addMode === 'single' && (
              <form onSubmit={handleAddSingle} className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    {bi(language, 'Student Name (English)', 'اسم الطالب (بالإنجليزية)')}
                  </label>
                  <input
                    type="text"
                    maxLength={120}
                    value={fullNameEn}
                    onChange={(e) => {
                      const val = e.target.value;
                      setFullNameEn(val);
                      setEnManual(Boolean(val.trim()));
                      if (!arManual) {
                        setFullNameAr(val.trim() ? transliterateEnglishToArabic(val) : '');
                      }
                    }}
                    placeholder="e.g. Ahmad Musa"
                    className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    {bi(language, 'Student Name (Arabic)', 'اسم الطالب (بالعربية)')}
                  </label>
                  <input
                    type="text"
                    dir="rtl"
                    maxLength={120}
                    value={fullNameAr}
                    onChange={(e) => {
                      const val = e.target.value;
                      setFullNameAr(val);
                      setArManual(Boolean(val.trim()));
                      if (!enManual) {
                        setFullNameEn(val.trim() ? transliterateArabicToEnglish(val) : '');
                      }
                    }}
                    placeholder="مثال: أحمد موسى"
                    className="w-full px-3 py-2 text-sm font-arabic border border-slate-300 rounded-lg bg-white"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    {t(language, 'genderLabel')}
                  </label>
                  <select
                    value={gender}
                    onChange={(e) => setGender(e.target.value as StudentGender)}
                    className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="Male">{t(language, 'maleLabel')}</option>
                    <option value="Female">{t(language, 'femaleLabel')}</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    {t(language, 'hostelFeeLabel')} ({currency})
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="any"
                    value={hostelFeeAmount}
                    onChange={(e) => setHostelFeeAmount(e.target.value)}
                    placeholder={bi(language, 'Auto from Hostel Fee Structure', 'تلقائي من جدول رسوم السكن')}
                    className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-lg bg-white"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    {t(language, 'hostelWingLabel')}
                  </label>
                  <input
                    type="text"
                    maxLength={80}
                    value={hostelWing}
                    onChange={(e) => setHostelWing(e.target.value)}
                    placeholder={bi(language, 'e.g. Block A - Room 4', 'مثال: مبنى أ - غرفة 4')}
                    className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    {bi(language, 'Class (Optional)', 'الفصل (اختياري)')}
                  </label>
                  <select
                    value={className}
                    onChange={(e) => setClassName(e.target.value)}
                    className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="">{bi(language, '— None / Optional —', '— اختياري —')}</option>
                    {classOptions.map((c) => (
                      <option key={c.value} value={c.value}>
                        {c.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    {bi(language, 'Hostel / Adm No. (Optional)', 'رقم السكن (اختياري)')}
                  </label>
                  <input
                    type="text"
                    maxLength={32}
                    value={admissionNumber}
                    onChange={(e) => setAdmissionNumber(e.target.value)}
                    placeholder={bi(language, 'Auto-generated if empty', 'تلقائي إذا تُرك فارغاً')}
                    className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-lg bg-white"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    {bi(language, 'Guardian Name (Optional)', 'ولي الأمر (اختياري)')}
                  </label>
                  <input
                    type="text"
                    maxLength={120}
                    value={guardianName}
                    onChange={(e) => setGuardianName(e.target.value)}
                    placeholder="e.g. Alhaji Musa"
                    className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                  />
                </div>

                <div className="md:col-span-2 lg:col-span-4 flex items-center justify-end gap-3 pt-1">
                  <button
                    type="submit"
                    disabled={savingSingle}
                    className="inline-flex items-center gap-1.5 px-5 py-2 text-xs font-semibold text-white bg-[#0F294A] rounded-lg hover:bg-[#163864] disabled:opacity-60 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    {savingSingle
                      ? bi(language, 'Adding...', 'جاري الإضافة...')
                      : bi(language, 'Add Hostel Student', 'إضافة طالب السكن')}
                  </button>
                </div>
              </form>
            )}

            {addMode === 'bulk' && (
              <div className="space-y-4">
                <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      {bi(language, 'Default Gender', 'الجنس الافتراضي')}
                    </label>
                    <select
                      value={bulkDefaultGender}
                      onChange={(e) => setBulkDefaultGender(e.target.value as StudentGender | '')}
                      className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                    >
                      <option value="Male">{t(language, 'maleLabel')}</option>
                      <option value="Female">{t(language, 'femaleLabel')}</option>
                      <option value="">{bi(language, 'Unspecified', 'غير محدد')}</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      {bi(language, 'Default Hostel Fee', 'رسوم السكن الافتراضية')} ({currency})
                    </label>
                    <input
                      type="number"
                      min="0"
                      value={bulkDefaultFee}
                      onChange={(e) => setBulkDefaultFee(e.target.value)}
                      placeholder={bi(language, 'Auto from Hostel Fee Structure', 'تلقائي من جدول السكن')}
                      className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-lg bg-white"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      {bi(language, 'Default Wing / Room', 'الجناح الافتراضي')}
                    </label>
                    <input
                      type="text"
                      value={bulkDefaultWing}
                      onChange={(e) => setBulkDefaultWing(e.target.value)}
                      placeholder="e.g. Boys Wing A"
                      className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                    />
                  </div>
                  <div className="flex items-end gap-1.5">
                    <label className="inline-flex flex-1 min-w-0 items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold text-[#0F294A] bg-slate-100 border border-slate-300 rounded-lg hover:bg-slate-200 cursor-pointer">
                      <Upload className="w-3.5 h-3.5 shrink-0" />
                      <span className="truncate">
                        {bulkFileName || bi(language, 'Upload Word / Excel / CSV', 'رفع ملف')}
                      </span>
                      <input
                        type="file"
                        accept=".docx,.xlsx,.xls,.csv,.txt"
                        onChange={handleBulkFileUpload}
                        className="hidden"
                      />
                    </label>
                    {bulkFileName && (
                      <button
                        type="button"
                        onClick={() => {
                          setBulkFileName('');
                          setBulkText('');
                          setBulkDrafts([]);
                        }}
                        className="px-2.5 py-2 text-xs font-semibold text-red-700 bg-red-50 border border-red-200 rounded-lg hover:bg-red-100 cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="text-xs font-medium text-slate-700">
                      {bi(
                        language,
                        'Paste Hostel Student Names (one per line — optional: , Fee, Gender, Wing)',
                        'ألصق أسماء طلاب السكن (طالب في كل سطر)'
                      )}
                    </label>
                    <button
                      type="button"
                      onClick={() =>
                        setBulkDrafts(
                          parseHostelLines(
                            bulkText,
                            bulkDefaultGender,
                            bulkDefaultWing,
                            Math.max(0, Number(bulkDefaultFee) || 0)
                          )
                        )
                      }
                      className="px-3 py-1 text-xs font-semibold text-[#0F294A] bg-slate-100 border border-slate-300 rounded-md hover:bg-slate-200 cursor-pointer"
                    >
                      {bi(language, 'Preview List', 'معاينة القائمة')}
                    </button>
                  </div>
                  <textarea
                    rows={3}
                    dir="auto"
                    value={bulkText}
                    onChange={(e) => {
                      const val = e.target.value;
                      setBulkText(val);
                      setBulkDrafts(
                        parseHostelLines(
                          val,
                          bulkDefaultGender,
                          bulkDefaultWing,
                          Math.max(0, Number(bulkDefaultFee) || 0)
                        )
                      );
                    }}
                    placeholder={`Ahmad Musa, Male, 25000, Block A\nAisha Ibrahim, Female, 25000, Block B`}
                    className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-lg"
                  />
                </div>

                {bulkDrafts.length > 0 && (
                  <div className="flex flex-wrap items-center justify-between gap-3 p-3 bg-slate-50 border border-slate-200 rounded-lg">
                    <span className="text-xs font-medium text-slate-700">
                      {bi(
                        language,
                        `Ready to add ${bulkDrafts.length} hostel student(s)`,
                        `جاهز لإضافة ${bulkDrafts.length} طالب سكن`
                      )}
                    </span>
                    <button
                      type="button"
                      disabled={savingBulk}
                      onClick={handleSaveBulkHostel}
                      className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-emerald-700 rounded-lg hover:bg-emerald-800 disabled:opacity-60 cursor-pointer"
                    >
                      <Check className="w-3.5 h-3.5" />
                      {savingBulk
                        ? bi(language, 'Saving...', 'جاري الحفظ...')
                        : bi(language, `Save ${bulkDrafts.length} Hostel Student(s)`, `حفظ ${bulkDrafts.length} طالب`)}
                    </button>
                  </div>
                )}
              </div>
            )}

            {addMode === 'import' && (
              <div className="space-y-4">
                <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
                  <div className="relative">
                    <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      dir="auto"
                      value={schoolSearch}
                      onChange={(e) => setSchoolSearch(e.target.value)}
                      placeholder={bi(language, 'Search school students...', 'ابحث عن طلاب المدرسة...')}
                      className="w-full pl-8 pr-3 py-2 text-xs border border-slate-300 rounded-lg"
                    />
                  </div>
                  <select
                    value={schoolClassFilter}
                    onChange={(e) => setSchoolClassFilter(e.target.value)}
                    className="px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="">{t(language, 'allClasses')}</option>
                    {classOptions.map((c) => (
                      <option key={c.value} value={c.value}>
                        {c.label}
                      </option>
                    ))}
                  </select>
                  <input
                    type="number"
                    min="0"
                    value={importFee}
                    onChange={(e) => setImportFee(e.target.value)}
                    placeholder={bi(language, `Hostel Fee (${currency}) — Auto if empty`, 'تلقائي من جدول السكن')}
                    className="px-3 py-2 text-xs font-mono border border-slate-300 rounded-lg"
                  />
                  <input
                    type="text"
                    value={importWing}
                    onChange={(e) => setImportWing(e.target.value)}
                    placeholder={bi(language, 'Wing / Room (Optional)', 'الجناح / الغرفة')}
                    className="px-3 py-2 text-xs border border-slate-300 rounded-lg"
                  />
                </div>

                <div className="border border-slate-200 rounded-lg max-h-60 overflow-y-auto divide-y divide-slate-200">
                  {availableSchoolStudents.length === 0 ? (
                    <div className="p-6 text-center text-xs text-slate-500">
                      {bi(language, 'No school students found.', 'لا يوجد طلاب في المدرسة.')}
                    </div>
                  ) : (
                    availableSchoolStudents.map((stu) => {
                      const alreadyInHostel =
                        existingHostelKeys.has(stu.admissionNumber.trim().toLowerCase()) ||
                        existingHostelKeys.has(stu.fullName.trim().toLowerCase());
                      const checked = Boolean(selectedSchoolIds[stu.id]);
                      return (
                        <label
                          key={stu.id}
                          className={`flex items-center justify-between gap-3 px-4 py-2.5 text-xs ${
                            alreadyInHostel ? 'bg-slate-50 text-slate-400' : 'hover:bg-slate-50 cursor-pointer'
                          }`}
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            <input
                              type="checkbox"
                              disabled={alreadyInHostel}
                              checked={checked}
                              onChange={(e) =>
                                setSelectedSchoolIds((prev) => ({
                                  ...prev,
                                  [stu.id]: e.target.checked,
                                }))
                              }
                              className="rounded border-slate-300"
                            />
                            <div className="min-w-0">
                              <span dir="auto" className="font-semibold text-slate-800">
                                {stu.fullName}
                                {stu.fullNameArabic ? ` / ${stu.fullNameArabic}` : ''}
                              </span>
                              <span className="ml-2 text-slate-500 font-mono">
                                ({stu.admissionNumber})
                              </span>
                            </div>
                          </div>
                          <div className="flex items-center gap-2 shrink-0">
                            <span className="text-[11px] text-slate-500">
                              {formatSavedClassLabel(stu.className, schoolClasses, language, '—')}
                            </span>
                            {alreadyInHostel && (
                              <span className="px-2 py-0.5 rounded bg-emerald-50 text-emerald-700 text-[10px] font-semibold">
                                {bi(language, 'Already in Hostel', 'في السكن بالفعل')}
                              </span>
                            )}
                          </div>
                        </label>
                      );
                    })
                  )}
                </div>

                <div className="flex justify-end">
                  <button
                    type="button"
                    disabled={importingExisting || chosenSchoolCount === 0}
                    onClick={handleImportSelectedSchoolStudents}
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#0F294A] rounded-lg hover:bg-[#163864] disabled:opacity-50 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    {importingExisting
                      ? bi(language, 'Adding...', 'جاري الإضافة...')
                      : bi(
                          language,
                          `Add ${chosenSchoolCount} Selected Student(s) to Hostel`,
                          `إضافة ${chosenSchoolCount} طالب للسكن`
                        )}
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Active Hostel Fee Structure Summary Strip */}
      <div className="bg-teal-50/70 border border-teal-200 rounded-xl p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="text-xs text-teal-950 space-y-0.5">
          <p className="font-semibold">
            {bi(
              language,
              `Hostel School Fees Box (Calculated Separately from General School Fees) · ${term === 'ALL' ? 'All Terms' : term}`,
              `صندوق رسوم السكن (محسوب بشكل منفصل تماماً عن الرسوم الدراسية العامة)`
            )}
          </p>
          <p className="text-teal-800">
            {bi(
              language,
              'Hostel School Fees stay strictly inside this Hostel register. Exam Fees and PTA Levies use the same general amounts and are added to General Exam & PTA totals.',
              'تبقى رسوم السكن في هذا السجل المنفصل، بينما تضاف رسوم الامتحان ورسوم الآباء بنفس المبالغ إلى الإجماليات العامة.'
            )}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-4 text-xs shrink-0">
          <div>
            <span className="text-teal-700 block">{bi(language, 'Schedule Hostel Fee', 'رسوم السكن المعتمدة')}</span>
            <span className="font-mono tabular-nums font-bold text-teal-950">
              {activeHostelSchedule.hostelSchoolFees > 0
                ? formatCurrency(activeHostelSchedule.hostelSchoolFees, currency)
                : bi(language, 'Not set in Fee Structures', 'غير محدد بعد')}
            </span>
          </div>
          {activeHostelSchedule.exam > 0 && (
            <div>
              <span className="text-slate-500 block">{bi(language, 'Exam Fee (General)', 'الامتحان (عام)')}</span>
              <span className="font-mono tabular-nums font-semibold text-slate-800">
                {formatCurrency(activeHostelSchedule.exam, currency)}
              </span>
            </div>
          )}
          {activeHostelSchedule.pta > 0 && (
            <div>
              <span className="text-slate-500 block">{bi(language, 'PTA Levy (General)', 'الآباء (عام)')}</span>
              <span className="font-mono tabular-nums font-semibold text-slate-800">
                {formatCurrency(activeHostelSchedule.pta, currency)}
              </span>
            </div>
          )}
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500">
            {bi(language, 'Hostel Students', 'طلاب السكن')}
          </p>
          <p className="text-2xl font-bold font-mono tabular-nums text-slate-900 mt-1.5">
            {kpis.totalStudents}
          </p>
          <p className="text-xs text-slate-500 mt-1">
            {kpis.maleCount} {t(language, 'maleLabel')} · {kpis.femaleCount} {t(language, 'femaleLabel')}
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500">
            {bi(language, 'Expected Hostel Fees', 'إجمالي رسوم السكن المتوقعة')}
          </p>
          <p className="text-2xl font-bold font-mono tabular-nums text-slate-900 mt-1.5">
            {formatCurrency(kpis.expected, currency)}
          </p>
          <p className="text-xs text-slate-500 mt-1">
            {term === 'ALL' ? bi(language, 'All Terms', 'كل الفصول') : term}
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500">
            {bi(language, 'Hostel Fees Collected', 'رسوم السكن المحصلة')}
          </p>
          <p className="text-2xl font-bold font-mono tabular-nums text-emerald-700 mt-1.5">
            {formatCurrency(kpis.collected, currency)}
          </p>
          <p className="text-xs text-slate-500 mt-1">
            {kpis.expected > 0 ? `${((kpis.collected / kpis.expected) * 100).toFixed(1)}%` : '0%'}{' '}
            {bi(language, 'collected', 'تم تحصيله')}
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500">
            {bi(language, 'Outstanding Hostel Balance', 'المتبقي من رسوم السكن')}
          </p>
          <p className="text-2xl font-bold font-mono tabular-nums text-amber-700 mt-1.5">
            {formatCurrency(kpis.balance, currency)}
          </p>
          <p className="text-xs text-slate-500 mt-1">
            {ledgers.filter((l) => l.balance > 0).length}{' '}
            {bi(language, 'students with balance', 'طالب عليه متبقي')}
          </p>
        </div>
      </div>

      {/* Filters & Export Bar */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2.5 flex-1">
            <div className="relative flex-1 min-w-[200px] max-w-xs">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                dir="auto"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={bi(
                  language,
                  'Search hostel student, ID, or wing...',
                  'ابحث عن طالب السكن أو الغرفة...'
                )}
                className="w-full pl-9 pr-3 py-2 text-xs bg-white border border-slate-300 rounded-lg"
              />
            </div>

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
              >
                {Object.values(PaymentMethod).map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </select>
            )}
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => handleExport('excel')}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              Excel
            </button>
            <button
              type="button"
              onClick={() => handleExport('pdf')}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              PDF
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-100">
          <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg">
            {(['ALL', StudentFeeStatus.PAID, StudentFeeStatus.PARTIAL, StudentFeeStatus.UNPAID] as const).map(
              (st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setStatusFilter(st)}
                  className={`px-3 py-1 text-xs font-medium rounded-md cursor-pointer ${
                    statusFilter === st ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
                  }`}
                >
                  {st === 'ALL'
                    ? t(language, 'all')
                    : st === StudentFeeStatus.PAID
                      ? t(language, 'fullyPaid')
                      : st === StudentFeeStatus.PARTIAL
                        ? t(language, 'partiallyPaid')
                        : t(language, 'unpaid')}
                </button>
              )
            )}
          </div>

          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
            {(['ALL', 'Male', 'Female'] as const).map((g) => (
              <button
                key={g}
                type="button"
                onClick={() => setGenderFilter(g)}
                className={`px-2.5 py-1 text-xs font-medium rounded-md cursor-pointer ${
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
      </div>

      {/* Hostel Student Fee Ledger Table (Male first, Mark Paid beside Name & Gender) */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
              <tr>
                <th className="py-3 px-4 font-medium">{bi(language, 'Student Name', 'اسم الطالب')}</th>
                <th className="py-3 px-4 font-medium">{t(language, 'genderLabel')}</th>
                {canRecordPayments && (
                  <th className="py-3 px-4 font-medium">
                    {bi(language, 'Mark Paid / Enter Amount', 'تحديد الدفع / إدخال المبلغ')}
                  </th>
                )}
                <th className="py-3 px-4 font-medium">{bi(language, 'Status', 'الحالة')}</th>
                <th className="py-3 px-4 font-medium">{t(language, 'hostelWingLabel')}</th>
                <th className="py-3 px-4 font-medium text-right">{t(language, 'hostelFeeLabel')}</th>
                <th className="py-3 px-4 font-medium text-right">{t(language, 'paidLabel')}</th>
                <th className="py-3 px-4 font-medium text-right">{t(language, 'balanceLabel')}</th>
                <th className="py-3 px-4 font-medium text-right">{bi(language, 'Actions', 'إجراءات')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {ledgers.length === 0 ? (
                <tr>
                  <td colSpan={canRecordPayments ? 9 : 8} className="py-10 text-center text-slate-500">
                    {bi(
                      language,
                      'No hostel students added yet. Use the form above to add your hostel students.',
                      'لا يوجد طلاب سكن بعد. استخدم النموذج أعلاه لإضافة طلاب السكن.'
                    )}
                  </td>
                </tr>
              ) : (
                ledgers.map((l) => {
                  const isPaid = l.status === StudentFeeStatus.PAID;
                  const isBusy = processingId === l.student.id;
                  const display = formatStudentDisplayName(l.student, language);
                  return (
                    <tr key={l.student.id} className="hover:bg-slate-50">
                      <td className="py-3 px-4">
                        <button
                          type="button"
                          dir="auto"
                          onClick={() => setHistoryStudentId(l.student.id)}
                          className="font-semibold text-[#0F294A] hover:underline text-left cursor-pointer"
                        >
                          <div>{display.primary}</div>
                          {display.secondary && (
                            <div dir="auto" className="text-[11px] font-normal text-slate-500">
                              {display.secondary}
                            </div>
                          )}
                          <div className="text-[10px] font-mono font-normal text-slate-400">
                            {l.student.admissionNumber}
                            {l.student.className
                              ? ` · ${formatSavedClassLabel(l.student.className, schoolClasses, language, '')}`
                              : ''}
                          </div>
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
                      {canRecordPayments && (
                        <td className="py-2.5 px-4 whitespace-nowrap">
                          {isPaid ? (
                            <div className="inline-flex items-center gap-2 whitespace-nowrap">
                              <span className="px-2.5 py-1 text-[11px] font-medium text-emerald-700 bg-emerald-50 border border-emerald-200 rounded">
                                ✓ {t(language, 'fullyPaid')}
                              </span>
                              {l.payments[0] && (
                                <button
                                  type="button"
                                  onClick={() => setActiveReceipt(l.payments[0])}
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
                                onClick={() => handleMarkHostelPaid(l)}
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
                                    handleInlineHostelPay(l);
                                  }
                                }}
                                placeholder={t(language, 'amountPaidInput')}
                                className="w-24 px-2 py-1 text-xs font-mono border border-slate-300 rounded bg-white"
                              />
                              <button
                                type="button"
                                disabled={isBusy || !rowAmounts[l.student.id]}
                                onClick={() => handleInlineHostelPay(l)}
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
                            isPaid
                              ? 'text-emerald-700'
                              : l.status === StudentFeeStatus.PARTIAL
                                ? 'text-amber-700'
                                : 'text-red-600'
                          }`}
                        >
                          {isPaid
                            ? t(language, 'fullyPaid')
                            : l.status === StudentFeeStatus.PARTIAL
                              ? t(language, 'partiallyPaid')
                              : t(language, 'unpaid')}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-slate-700" dir="auto">
                        {l.student.hostelWing || '—'}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-900">
                        <div>{formatCurrency(l.expectedFee, currency)}</div>
                        {l.usesStructure && (
                          <div className="text-[10px] font-sans text-teal-700">
                            {bi(language, 'Schedule', 'من الجدول')}
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold text-emerald-700">
                        {formatCurrency(l.totalPaid, currency)}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold">
                        {l.balance === 0 && l.expectedFee > 0 ? (
                          <span className="text-emerald-700">0</span>
                        ) : (
                          <span className="text-amber-700">{formatCurrency(l.balance, currency)}</span>
                        )}
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => setHistoryStudentId(l.student.id)}
                            className="p-1.5 text-slate-500 hover:text-[#0F294A] cursor-pointer"
                            title={bi(language, 'Payment History', 'سجل المدفوعات')}
                          >
                            <History className="w-3.5 h-3.5" />
                          </button>
                          {canManageHostelStudents && (
                            <>
                              <button
                                type="button"
                                onClick={() => openEditModal(l.student)}
                                className="p-1.5 text-slate-500 hover:text-slate-900 cursor-pointer"
                                title={bi(language, 'Edit Hostel Student', 'تعديل')}
                              >
                                <Edit2 className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  void deleteHostelStudent(l.student.id).catch((err) => {
                                    setErrorMsg(
                                      err instanceof Error ? err.message : 'Unable to delete hostel student.'
                                    );
                                  });
                                }}
                                className="p-1.5 text-slate-400 hover:text-red-600 cursor-pointer"
                                title={bi(language, 'Delete Instantly', 'حذف فوري')}
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Prompt Hostel Fee Amount if 0 */}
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
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setFeePromptLedger(null)}
                  className="inline-flex items-center gap-1 px-2 py-1 text-xs font-semibold text-[#0F294A] bg-slate-100 border border-slate-300 rounded-lg hover:bg-slate-200 cursor-pointer"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  {bi(language, 'Back', 'رجوع')}
                </button>
                <h3 className="text-base font-semibold text-slate-900">
                  {bi(language, 'Set Hostel Fee & Mark Paid', 'تحديد رسوم السكن وإتمام الدفع')}
                </h3>
              </div>
              <button type="button" onClick={() => setFeePromptLedger(null)} className="cursor-pointer">
                <X className="w-4 h-4 text-slate-400" />
              </button>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                {t(language, 'hostelFeeLabel')} ({currency})
              </label>
              <input
                type="number"
                min="1"
                value={feePromptAmount}
                onChange={(e) => setFeePromptAmount(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setFeePromptLedger(null)}
                className="px-4 py-2 text-xs border border-slate-300 rounded-lg cursor-pointer"
              >
                {t(language, 'cancel')}
              </button>
              <button
                type="button"
                onClick={() => handleMarkHostelPaid(feePromptLedger, Number(feePromptAmount))}
                className="px-4 py-2 text-xs font-semibold text-white bg-emerald-700 rounded-lg hover:bg-emerald-800 cursor-pointer"
              >
                {t(language, 'markPaid')}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Edit Hostel Student Modal */}
      {editingStudent && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4 overflow-y-auto"
          onClick={() => setEditingStudent(null)}
        >
          <div
            className="bg-white border border-slate-200 rounded-xl w-full max-w-lg overflow-hidden my-8"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-2 px-6 py-4 border-b border-slate-200">
              <div className="flex items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => setEditingStudent(null)}
                  className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-[#0F294A] bg-slate-100 border border-slate-300 rounded-lg hover:bg-slate-200 cursor-pointer"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  {bi(language, 'Back', 'رجوع')}
                </button>
                <h3 className="text-base font-semibold text-slate-900">
                  {bi(language, 'Edit Hostel Student', 'تعديل طالب السكن')}
                </h3>
              </div>
              <button type="button" onClick={() => setEditingStudent(null)} className="cursor-pointer">
                <X className="w-4 h-4 text-slate-400" />
              </button>
            </div>

            <form onSubmit={handleSaveEdit} className="p-6 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    {bi(language, 'Student Name (English)', 'اسم الطالب (بالإنجليزية)')}
                  </label>
                  <input
                    type="text"
                    required
                    value={editEn}
                    onChange={(e) => {
                      const v = e.target.value;
                      setEditEn(v);
                      if (!editArManual) {
                        setEditAr(v.trim() ? transliterateEnglishToArabic(v) : '');
                      }
                    }}
                    className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    {bi(language, 'Student Name (Arabic)', 'اسم الطالب (بالعربية)')}
                  </label>
                  <input
                    type="text"
                    dir="rtl"
                    value={editAr}
                    onChange={(e) => {
                      setEditAr(e.target.value);
                      setEditArManual(Boolean(e.target.value.trim()));
                    }}
                    className="w-full px-3 py-2 text-sm font-arabic border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    {t(language, 'genderLabel')}
                  </label>
                  <select
                    value={editGender}
                    onChange={(e) => setEditGender(e.target.value as StudentGender | '')}
                    className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="Male">{t(language, 'maleLabel')}</option>
                    <option value="Female">{t(language, 'femaleLabel')}</option>
                    <option value="">—</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    {t(language, 'hostelFeeLabel')} ({currency})
                  </label>
                  <input
                    type="number"
                    min="0"
                    required
                    value={editFee}
                    onChange={(e) => setEditFee(e.target.value)}
                    className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    {t(language, 'hostelWingLabel')}
                  </label>
                  <input
                    type="text"
                    value={editWing}
                    onChange={(e) => setEditWing(e.target.value)}
                    className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    {bi(language, 'Hostel ID', 'رقم السكن')}
                  </label>
                  <input
                    type="text"
                    required
                    value={editAdm}
                    onChange={(e) => setEditAdm(e.target.value)}
                    className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    {bi(language, 'Class (Optional)', 'الفصل')}
                  </label>
                  <select
                    value={editClass}
                    onChange={(e) => setEditClass(e.target.value)}
                    className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="">—</option>
                    {classOptions.map((c) => (
                      <option key={c.value} value={c.value}>
                        {c.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    {bi(language, 'Status', 'الحالة')}
                  </label>
                  <select
                    value={editStatus}
                    onChange={(e) => setEditStatus(e.target.value as StudentStatus)}
                    className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="Active">Active</option>
                    <option value="Inactive">Inactive</option>
                  </select>
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => setEditingStudent(null)}
                  className="px-4 py-2 text-xs border border-slate-300 rounded-lg cursor-pointer"
                >
                  {t(language, 'cancel')}
                </button>
                <button
                  type="submit"
                  disabled={savingEdit}
                  className="px-4 py-2 text-xs font-semibold text-white bg-[#0F294A] rounded-lg hover:bg-[#163864] cursor-pointer"
                >
                  {savingEdit ? bi(language, 'Saving...', 'جاري الحفظ...') : bi(language, 'Save Changes', 'حفظ')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Hostel Student History & Payments Modal */}
      {historyLedger && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4 overflow-y-auto"
          onClick={() => setHistoryStudentId(null)}
        >
          <div
            className="bg-white border border-slate-200 rounded-xl w-full max-w-3xl overflow-hidden my-8"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-3 px-6 py-4 border-b border-slate-200">
              <div className="flex items-center gap-3 min-w-0">
                <button
                  type="button"
                  onClick={() => setHistoryStudentId(null)}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-[#0F294A] bg-slate-100 border border-slate-300 rounded-lg hover:bg-slate-200 cursor-pointer shrink-0"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  {bi(language, 'Back', 'رجوع')}
                </button>
                <div className="min-w-0">
                  <h3 dir="auto" className="text-base font-semibold text-slate-900 truncate">
                    {historyLedger.student.fullName}
                    {historyLedger.student.fullNameArabic ? ` · ${historyLedger.student.fullNameArabic}` : ''}
                  </h3>
                  <p className="text-xs text-slate-500">
                    {historyLedger.student.admissionNumber}
                    {historyLedger.student.hostelWing ? ` · ${historyLedger.student.hostelWing}` : ''}
                  </p>
                </div>
              </div>
              <button type="button" onClick={() => setHistoryStudentId(null)} className="cursor-pointer">
                <X className="w-4 h-4 text-slate-400" />
              </button>
            </div>

            <div className="p-6 space-y-5 max-h-[78vh] overflow-y-auto">
              <div className="grid grid-cols-3 gap-3 p-4 bg-slate-50 border border-slate-200 rounded-lg text-xs">
                <div>
                  <span className="text-slate-500">{t(language, 'hostelFeeLabel')}</span>
                  <p className="font-mono font-bold text-slate-900 mt-1">
                    {formatCurrency(historyLedger.expectedFee, currency)}
                  </p>
                </div>
                <div>
                  <span className="text-slate-500">{t(language, 'paidLabel')}</span>
                  <p className="font-mono font-bold text-emerald-700 mt-1">
                    {formatCurrency(historyLedger.totalPaid, currency)}
                  </p>
                </div>
                <div>
                  <span className="text-slate-500">{t(language, 'balanceLabel')}</span>
                  <p className="font-mono font-bold text-amber-700 mt-1">
                    {formatCurrency(historyLedger.balance, currency)}
                  </p>
                </div>
              </div>

              <div className="border border-slate-200 rounded-lg overflow-hidden">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                    <tr>
                      <th className="py-2.5 px-3 font-medium">{bi(language, 'Date', 'التاريخ')}</th>
                      <th className="py-2.5 px-3 font-medium">{bi(language, 'Receipt No.', 'الإيصال')}</th>
                      <th className="py-2.5 px-3 font-medium">{bi(language, 'Term', 'الفصل')}</th>
                      <th className="py-2.5 px-3 font-medium">{bi(language, 'Method', 'الطريقة')}</th>
                      <th className="py-2.5 px-3 font-medium text-right">{bi(language, 'Amount', 'المبلغ')}</th>
                      <th className="py-2.5 px-3 font-medium text-right">{bi(language, 'Actions', 'إجراءات')}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {historyLedger.payments.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="py-8 text-center text-slate-500">
                          {bi(language, 'No hostel payments recorded yet.', 'لا توجد دفعات سكن مسجلة بعد.')}
                        </td>
                      </tr>
                    ) : (
                      historyLedger.payments.map((p) => (
                        <tr key={p.id}>
                          <td className="py-2.5 px-3 font-mono text-slate-700">{p.paymentDate}</td>
                          <td className="py-2.5 px-3 font-mono text-slate-900">{p.receiptNumber}</td>
                          <td className="py-2.5 px-3 text-slate-600">{p.term}</td>
                          <td className="py-2.5 px-3 text-slate-600">{p.paymentMethod}</td>
                          <td className="py-2.5 px-3 text-right font-mono font-semibold text-emerald-700">
                            {formatCurrency(p.amountPaid, currency)}
                          </td>
                          <td className="py-2.5 px-3 text-right">
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => setActiveReceipt(p)}
                                className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-[#0F294A] border border-slate-300 rounded hover:bg-slate-100 cursor-pointer"
                              >
                                <Receipt className="w-3 h-3" />
                                {bi(language, 'Receipt', 'إيصال')}
                              </button>
                              {canRecordPayments && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setCorrectingPayment(p);
                                    setCorrAmount(String(p.amountPaid));
                                    setCorrDate(p.paymentDate);
                                    setCorrMethod(p.paymentMethod);
                                    setCorrReason('');
                                  }}
                                  className="p-1 text-slate-500 hover:text-slate-900 cursor-pointer"
                                  title="Edit Payment"
                                >
                                  <Edit2 className="w-3.5 h-3.5" />
                                </button>
                              )}
                              {canManageSettings && (
                                <button
                                  type="button"
                                  onClick={() => void deleteHostelPayment(p.id)}
                                  className="p-1 text-slate-400 hover:text-red-600 cursor-pointer"
                                  title="Delete Instantly"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </div>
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
      )}

      {/* Edit / Correct Hostel Payment Modal */}
      {correctingPayment && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4"
          onClick={() => setCorrectingPayment(null)}
        >
          <div
            className="bg-white border border-slate-200 rounded-xl w-full max-w-md p-6 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setCorrectingPayment(null)}
                  className="inline-flex items-center gap-1 px-2 py-1 text-xs font-semibold text-[#0F294A] bg-slate-100 border border-slate-300 rounded-lg cursor-pointer"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  {bi(language, 'Back', 'رجوع')}
                </button>
                <h3 className="text-base font-semibold text-slate-900">
                  {bi(language, 'Edit Hostel Payment', 'تعديل دفعة السكن')}
                </h3>
              </div>
              <button type="button" onClick={() => setCorrectingPayment(null)} className="cursor-pointer">
                <X className="w-4 h-4 text-slate-400" />
              </button>
            </div>
            <form onSubmit={handleSaveCorrection} className="space-y-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  {bi(language, 'Amount Paid', 'المبلغ')} ({currency})
                </label>
                <input
                  type="number"
                  min="0"
                  required
                  value={corrAmount}
                  onChange={(e) => setCorrAmount(e.target.value)}
                  className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  {bi(language, 'Payment Date', 'التاريخ')}
                </label>
                <input
                  type="date"
                  required
                  value={corrDate}
                  onChange={(e) => setCorrDate(e.target.value)}
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  {bi(language, 'Payment Method', 'طريقة الدفع')}
                </label>
                <select
                  value={corrMethod}
                  onChange={(e) => setCorrMethod(e.target.value as PaymentMethod)}
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                >
                  {Object.values(PaymentMethod).map((m) => (
                    <option key={m} value={m}>
                      {m}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  {bi(language, 'Reason', 'سبب التعديل')}
                </label>
                <input
                  type="text"
                  required
                  value={corrReason}
                  onChange={(e) => setCorrReason(e.target.value)}
                  placeholder="e.g. Adjusted hostel fee amount"
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setCorrectingPayment(null)}
                  className="px-4 py-2 text-xs border border-slate-300 rounded-lg cursor-pointer"
                >
                  {t(language, 'cancel')}
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 text-xs font-semibold text-white bg-[#0F294A] rounded-lg cursor-pointer"
                >
                  {bi(language, 'Save', 'حفظ')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Hostel Payment Receipt Modal */}
      {activeReceipt && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4 overflow-y-auto"
          onClick={() => setActiveReceipt(null)}
        >
          <div
            className="bg-white border border-slate-200 rounded-xl w-full max-w-xl overflow-hidden my-8"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="no-print flex items-center justify-between gap-2 px-6 py-4 border-b border-slate-200 bg-slate-50">
              <div className="flex items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => setActiveReceipt(null)}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-[#0F294A] bg-white border border-slate-300 rounded-lg hover:bg-slate-100 cursor-pointer"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  {bi(language, 'Back', 'رجوع')}
                </button>
                <span className="text-sm font-semibold text-slate-900">
                  {bi(language, 'Hostel Fee Receipt', 'إيصال رسوم السكن')}
                </span>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-white bg-[#0F294A] rounded-lg hover:bg-[#163864] cursor-pointer"
                >
                  <Printer className="w-3.5 h-3.5" />
                  {bi(language, 'Print', 'طباعة')}
                </button>
                <button
                  type="button"
                  onClick={() => setActiveReceipt(null)}
                  className="p-1.5 text-slate-400 hover:text-slate-700 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="p-6 space-y-5">
              <div className="bg-[#0F294A] text-white rounded-xl p-5 flex items-start justify-between gap-4">
                <div>
                  <h4 className="text-base font-bold">{settings.schoolName}</h4>
                  {settings.schoolNameArabic && (
                    <p dir="rtl" className="font-arabic text-xs text-slate-200 mt-0.5 text-left">
                      {settings.schoolNameArabic}
                    </p>
                  )}
                  <p className="text-[11px] text-slate-300 mt-1">{settings.address}</p>
                </div>
                <div className="text-right">
                  <p className="text-xs font-semibold uppercase tracking-wider text-amber-300">
                    Hostel Receipt
                  </p>
                  <p className="text-xs font-mono mt-1">{activeReceipt.receiptNumber}</p>
                  <p className="text-[11px] text-slate-300 mt-0.5">{activeReceipt.paymentDate}</p>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3 text-xs border border-slate-200 rounded-lg p-4">
                <div>
                  <span className="text-slate-500">{bi(language, 'Student Name', 'اسم الطالب')}</span>
                  <p dir="auto" className="font-semibold text-slate-900 mt-0.5">
                    {activeReceipt.studentName}
                  </p>
                </div>
                <div>
                  <span className="text-slate-500">{bi(language, 'Hostel ID', 'رقم السكن')}</span>
                  <p className="font-mono font-semibold text-slate-900 mt-0.5">
                    {activeReceipt.admissionNumber}
                  </p>
                </div>
                <div>
                  <span className="text-slate-500">{t(language, 'hostelWingLabel')}</span>
                  <p className="font-medium text-slate-900 mt-0.5">
                    {activeReceipt.hostelWing || '—'}
                  </p>
                </div>
                <div>
                  <span className="text-slate-500">{bi(language, 'Session & Term', 'العام والفصل')}</span>
                  <p className="font-medium text-slate-900 mt-0.5">
                    {activeReceipt.academicSessionName} · {activeReceipt.term}
                  </p>
                </div>
                <div>
                  <span className="text-slate-500">{bi(language, 'Method & Ref', 'طريقة الدفع')}</span>
                  <p className="font-medium text-slate-900 mt-0.5">
                    {activeReceipt.paymentMethod} · {activeReceipt.referenceNumber}
                  </p>
                </div>
                <div>
                  <span className="text-slate-500">{bi(language, 'Recorded By', 'سُجل بواسطة')}</span>
                  <p className="font-medium text-slate-900 mt-0.5">{activeReceipt.recordedByName}</p>
                </div>
              </div>

              <div className="p-4 bg-slate-50 border border-slate-200 rounded-lg flex items-center justify-between">
                <span className="text-xs font-medium text-slate-600">
                  {bi(language, 'Amount Paid (Hostel Fee)', 'المبلغ المدفوع (رسوم السكن)')}
                </span>
                <span className="text-xl font-bold font-mono tabular-nums text-emerald-700">
                  {formatCurrency(activeReceipt.amountPaid, currency)}
                </span>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
