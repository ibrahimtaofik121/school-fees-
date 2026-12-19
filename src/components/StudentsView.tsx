import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  Award,
  Building2,
  Check,
  CheckCircle2,
  Edit2,
  FileText,
  History,
  Plus,
  Receipt,
  Search,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import * as XLSX from 'xlsx';
import mammoth from 'mammoth';
import { useFinance } from '@/src/context/FinanceContext';
import {
  buildStudentLedgers,
  compareStudentsMaleFirst,
  formatClassLabel,
  formatCurrency,
  formatSavedClassLabel,
  isJss1Or2ClassName,
  isSavedSchoolClass,
  STANDARD_HOSTEL_SCHOOL_FEE,
} from '@/src/lib/calculations';
import { bi, t } from '@/src/lib/i18n';
import {
  ensureBilingualStudentNames,
  suggestArabicClassName,
  suggestEnglishClassName,
  transliterateArabicToEnglish,
  transliterateEnglishToArabic,
} from '@/src/lib/transliterate';
import {
  HostelStudent,
  PaymentMethod,
  PaymentRecord,
  Student,
  StudentFeeStatus,
  StudentGender,
  StudentLedgerSummary,
  StudentStatus,
  TermName,
} from '@/src/types/finance';

interface DraftStudentEntry {
  draftId: string;
  fullName: string;
  fullNameArabic: string;
  gender: StudentGender | '';
  isScholarship: boolean;
  isHostel?: boolean;
  scholarshipNote?: string;
  manualArabic?: boolean;
  manualEnglish?: boolean;
  admissionNumber?: string;
  guardianName?: string;
  guardianPhone?: string;
}

const HEADER_KEYWORDS = new Set([
  's/n',
  'sn',
  's.n',
  'no',
  'no.',
  '#',
  'name',
  'full name',
  'fullname',
  'student',
  'student name',
  'students',
  'english',
  'arabic',
  'english name',
  'arabic name',
  'name (english)',
  'name (arabic)',
  'name in english',
  'name in arabic',
  'admission',
  'admission no',
  'admission number',
  'reg no',
  'gender',
  'sex',
  'الرقم',
  'م',
  'الاسم',
  'اسم الطالب',
  'الاسم بالعربي',
  'الاسم بالعربية',
  'الاسم بالانجليزي',
  'الاسم بالإنجليزية',
  'الطلاب',
  'الجنس',
  'النوع',
]);

const ARABIC_CHAR_RE = /[\u0600-\u06FF]/;
const LATIN_CHAR_RE = /[A-Za-z]/;

function normalizeArabicToken(val: string): string {
  return val
    .trim()
    .toLowerCase()
    .replace(/[\u064B-\u065F\u0670]/g, '')
    .replace(/[أإآ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي');
}

function detectGenderToken(raw: string): StudentGender | '' {
  const cleaned = normalizeArabicToken(raw).replace(/[():.\-_]/g, ' ').trim();
  if (
    cleaned === 'male' ||
    cleaned === 'm' ||
    cleaned === 'boy' ||
    cleaned === 'boys' ||
    cleaned === 'male students' ||
    cleaned === 'ذكر' ||
    cleaned === 'ذكور' ||
    cleaned === 'الذكور' ||
    cleaned === 'بنين' ||
    cleaned === 'البنين' ||
    cleaned === 'ولد' ||
    cleaned === 'اولاد' ||
    cleaned === 'طالب'
  ) {
    return 'Male';
  }
  if (
    cleaned === 'female' ||
    cleaned === 'f' ||
    cleaned === 'girl' ||
    cleaned === 'girls' ||
    cleaned === 'female students' ||
    cleaned === 'انثي' ||
    cleaned === 'انثه' ||
    cleaned === 'اناث' ||
    cleaned === 'الاناث' ||
    cleaned === 'بنات' ||
    cleaned === 'البنات' ||
    cleaned === 'بنت' ||
    cleaned === 'مؤنث' ||
    cleaned === 'طالبه'
  ) {
    return 'Female';
  }
  return '';
}

function detectScholarshipToken(raw: string): boolean {
  const cleaned = normalizeArabicToken(raw).replace(/[():.\-_]/g, ' ').trim();
  return (
    cleaned === 'scholarship' ||
    cleaned === 'scholar' ||
    cleaned === 'exempt' ||
    cleaned === 'fee exempt' ||
    cleaned === 'not paying' ||
    cleaned === 'free' ||
    cleaned === 'منحه' ||
    cleaned === 'منحة' ||
    cleaned === 'معفي' ||
    cleaned === 'معفى' ||
    cleaned === 'مجاني'
  );
}

function stripTrailingGenderTag(text: string): {
  clean: string;
  gender: StudentGender | '';
  isScholarship: boolean;
} {
  let working = text.trim();
  let gender: StudentGender | '' = '';
  let isScholarship = false;

  for (let i = 0; i < 2; i++) {
    const parenMatch = working.match(/\(([^)]+)\)\s*$/);
    if (!parenMatch) break;
    const g = detectGenderToken(parenMatch[1]);
    if (g) {
      gender = g;
      working = working.slice(0, parenMatch.index).trim();
      continue;
    }
    if (detectScholarshipToken(parenMatch[1])) {
      isScholarship = true;
      working = working.slice(0, parenMatch.index).trim();
      continue;
    }
    break;
  }
  return { clean: working, gender, isScholarship };
}

function isLikelyAdmissionNumber(token: string): boolean {
  const trimmed = token.trim();
  if (!trimmed) return false;
  if (/^(ST|ADM|REG|STD)[-_\/]?\d+$/i.test(trimmed)) return true;
  return false;
}

function isRowSerialNumber(token: string): boolean {
  const trimmed = token.trim().replace(/[.)]$/, '');
  return /^\d{1,3}$/.test(trimmed) || /^[٠-٩]{1,3}$/.test(trimmed);
}

/**
 * Extracts lines from a .docx file while preserving Word tables!
 * Each table row <tr> becomes a single tab-separated line so English Name, Arabic Name,
 * and Gender stay together as ONE student rather than splitting every cell onto its own line.
 */
async function extractDocxLines(buffer: ArrayBuffer): Promise<string[]> {
  try {
    const htmlRes = await mammoth.convertToHtml({ arrayBuffer: buffer });
    if (htmlRes.value && typeof DOMParser !== 'undefined') {
      const doc = new DOMParser().parseFromString(htmlRes.value, 'text/html');
      const lines: string[] = [];

      const walk = (node: Element) => {
        const tag = node.tagName.toLowerCase();
        if (tag === 'table') {
          const rows = Array.from(node.querySelectorAll('tr'));
          for (const tr of rows) {
            const cells = Array.from(tr.querySelectorAll('th, td'))
              .map((td) => (td.textContent || '').replace(/\s+/g, ' ').trim())
              .filter(Boolean);
            if (cells.length > 0) lines.push(cells.join('\t'));
          }
          return;
        }
        if (tag === 'p' || tag === 'li' || /^h[1-6]$/.test(tag)) {
          const txt = (node.textContent || '').replace(/\s+/g, ' ').trim();
          if (txt) lines.push(txt);
          return;
        }
        for (const child of Array.from(node.children)) {
          walk(child);
        }
      };

      walk(doc.body);
      if (lines.length > 0) return lines;
    }
  } catch {
    // Fallback to raw text extraction if HTML conversion fails
  }

  const rawRes = await mammoth.extractRawText({ arrayBuffer: buffer });
  return (rawRes.value || '').split(/\r?\n/);
}

/**
 * Parses raw text or spreadsheet/Word rows into unified DraftStudentEntry rows.
 * - Keeps English Name + Arabic Name + Gender on ONE row for the same student.
 * - Groups consecutive cell-per-line pasted tables (e.g. "1" -> "Farida Shittu" -> "فريدة شتو" -> "Female")
 *   into ONE student rather than duplicating/separating them.
 * - Automatically fills missing Arabic or English equivalent for the same name.
 */
function parseLinesToDraftEntries(
  lines: string[],
  defaultGender: StudentGender | '',
  defaultScholarship = false
): DraftStudentEntry[] {
  const results: DraftStudentEntry[] = [];
  let sectionGender: StudentGender | '' = '';
  let seq = 0;

  interface PendingRow {
    enName: string;
    arName: string;
    gender: StudentGender | '';
    isScholarship: boolean;
    admissionNumber?: string;
    guardianPhone?: string;
    hadExplicitRowBoundary: boolean;
  }

  let pending: PendingRow | null = null;
  let consecutiveUngenderedFlushes = 0;

  const flushPending = () => {
    if (!pending) return;
    if (!pending.enName && !pending.arName) {
      pending = null;
      return;
    }
    const bilingual = ensureBilingualStudentNames(pending.enName, pending.arName);
    seq += 1;
    results.push({
      draftId: `draft-${Date.now()}-${seq}-${Math.random().toString(36).slice(2, 6)}`,
      fullName: bilingual.fullName,
      fullNameArabic: bilingual.fullNameArabic,
      gender: pending.gender || sectionGender || defaultGender,
      isScholarship: pending.isScholarship || defaultScholarship,
      manualArabic: Boolean(pending.arName),
      manualEnglish: Boolean(pending.enName),
      admissionNumber: pending.admissionNumber,
      guardianPhone: pending.guardianPhone,
    });
    if (!pending.gender) {
      consecutiveUngenderedFlushes += 1;
    } else {
      consecutiveUngenderedFlushes = 0;
    }
    pending = null;
  };

  for (let idx = 0; idx < lines.length; idx++) {
    const trimmed = lines[idx].trim();
    if (!trimmed) {
      flushPending();
      continue;
    }

    // Standalone serial number from a vertical/pasted table starts a fresh student row
    if (isRowSerialNumber(trimmed)) {
      flushPending();
      pending = {
        enName: '',
        arName: '',
        gender: '',
        isScholarship: false,
        hadExplicitRowBoundary: true,
      };
      continue;
    }

    // Standalone gender token: could be a section heading ("Male" above a list)
    // OR the Gender cell of the immediately preceding student ("Farida Shittu" -> "فريدة شتو" -> "Female")
    const directGender = detectGenderToken(trimmed);
    if (directGender) {
      if (pending && !pending.gender && (pending.enName || pending.arName) && consecutiveUngenderedFlushes === 0) {
        pending.gender = directGender;
        flushPending();
      } else {
        flushPending();
        sectionGender = directGender;
      }
      continue;
    }

    const rawParts = trimmed
      .split(/[,;\t|]+|\s+-\s+|\s+\/\s+/)
      .map((p) => p.replace(/^[\d٠-٩]+[.)\-]\s*/, '').trim())
      .filter(Boolean);

    if (rawParts.length === 0) continue;

    // Skip table header rows
    if (rawParts.every((p) => HEADER_KEYWORDS.has(p.toLowerCase()))) continue;

    let rowGender: StudentGender | '' = '';
    let rowScholarship = false;
    let admissionNumber: string | undefined;
    let guardianPhone: string | undefined;
    const arabicParts: string[] = [];
    const latinParts: string[] = [];

    for (const part of rawParts) {
      if (HEADER_KEYWORDS.has(part.toLowerCase()) || isRowSerialNumber(part)) continue;

      if (detectScholarshipToken(part)) {
        rowScholarship = true;
        continue;
      }

      const gTok = detectGenderToken(part);
      if (gTok) {
        rowGender = gTok;
        continue;
      }

      if (!admissionNumber && isLikelyAdmissionNumber(part)) {
        admissionNumber = part;
        continue;
      }

      if (!guardianPhone && /^\+?\d[\d\s\-]{7,18}$/.test(part)) {
        guardianPhone = part;
        continue;
      }

      const { clean, gender: parenGender, isScholarship: parenScholarship } =
        stripTrailingGenderTag(part);
      if (parenGender && !rowGender) rowGender = parenGender;
      if (parenScholarship) rowScholarship = true;
      if (!clean) continue;

      const hasAr = ARABIC_CHAR_RE.test(clean);
      const hasEn = LATIN_CHAR_RE.test(clean);

      if (hasAr && hasEn) {
        const arMatches = clean.match(/[\u0600-\u06FF\s]+/g)?.map((s) => s.trim()).filter(Boolean) || [];
        const enMatches = clean.match(/[A-Za-z][A-Za-z\s.'-]*/g)?.map((s) => s.trim()).filter(Boolean) || [];
        arabicParts.push(...arMatches);
        latinParts.push(...enMatches);
      } else if (hasAr) {
        arabicParts.push(clean);
      } else if (hasEn) {
        latinParts.push(clean);
      }
    }

    const arName = arabicParts.join(' ').trim();
    const enName = latinParts.join(' ').trim();
    if (!arName && !enName) continue;

    // If single-line already contains both or has delimiters/gender, check if it merges with pending
    if (pending) {
      const canMergeArIntoEn = Boolean(pending.enName && !pending.arName && arName && !enName);
      const canMergeEnIntoAr = Boolean(pending.arName && !pending.enName && enName && !arName);

      if ((canMergeArIntoEn || canMergeEnIntoAr) && !pending.gender) {
        if (canMergeArIntoEn) pending.arName = arName;
        if (canMergeEnIntoAr) pending.enName = enName;
        if (rowGender) pending.gender = rowGender;
        if (rowScholarship) pending.isScholarship = true;
        if (admissionNumber && !pending.admissionNumber) pending.admissionNumber = admissionNumber;
        if (guardianPhone && !pending.guardianPhone) pending.guardianPhone = guardianPhone;

        // If gender was explicitly present on this merged cell, flush completed student
        if (pending.gender) {
          flushPending();
        }
        continue;
      }

      // If pending was just an empty placeholder created by a serial number ("1"), fill it
      if (!pending.enName && !pending.arName && pending.hadExplicitRowBoundary) {
        pending.enName = enName;
        pending.arName = arName;
        pending.gender = rowGender;
        pending.isScholarship = rowScholarship;
        pending.admissionNumber = admissionNumber;
        pending.guardianPhone = guardianPhone;
        if (pending.enName && pending.arName && pending.gender) {
          flushPending();
        }
        continue;
      }

      flushPending();
    }

    // Start new pending row
    pending = {
      enName,
      arName,
      gender: rowGender,
      isScholarship: rowScholarship,
      admissionNumber,
      guardianPhone,
      hadExplicitRowBoundary: false,
    };

    // If this single line already contained BOTH English & Arabic (or a gender tag),
    // wait only if neither script is missing AND gender is missing? Actually, if it has BOTH scripts AND gender, flush right away.
    if (enName && arName && rowGender) {
      flushPending();
    }
  }

  flushPending();
  return results.sort(compareStudentsMaleFirst);
}

export function StudentsView({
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
    settings,
    canManageStudents,
    canManageHostelStudents,
    canRecordPayments,
    canManageSettings,
    createAcademicSession,
    createSchoolClass,
    deleteSchoolClass,
    deleteUnlistedStudents,
    reassignStudentsClass,
    bulkRegisterStudents,
    registerHostelStudent,
    deleteHostelStudent,
    updateStudent,
    toggleStudentScholarship,
    deleteStudent,
    markStudentFullyPaid,
    markStudentComputerFeePaid,
    settleJssComputerFees,
    recordQuickStudentPayment,
    fetchStudentGuardianPhone,
    setActiveTerm,
  } = useFinance();

  const activeSession =
    sessions.find((s) => s.id === settings.activeSessionId) ||
    sessions.find((s) => s.isActive) ||
    sessions[0];

  const currency = settings.currencySymbol || '₦';
  const activeTerm = settings.activeTerm || TermName.FIRST;

  // Unified Form State (Classes + Student Entry/Document + Gender + Scholarship)
  const [selectedClassName, setSelectedClassName] = useState(classOptions[0]?.value || '');
  const [selectedSessionId, setSelectedSessionId] = useState(activeSession?.id || '');
  const [defaultGender, setDefaultGender] = useState<StudentGender | ''>('');
  const [defaultScholarship, setDefaultScholarship] = useState(false);
  const [documentText, setDocumentText] = useState('');
  const [draftEntries, setDraftEntries] = useState<DraftStudentEntry[]>([]);
  const [attachedFiles, setAttachedFiles] = useState<
    { id: string; name: string; draftIds: string[] }[]
  >([]);
  const [savingBatch, setSavingBatch] = useState(false);
  const [formError, setFormError] = useState('');
  const [bannerMessage, setBannerMessage] = useState('');
  const [lastPaidReceipt, setLastPaidReceipt] = useState<PaymentRecord | null>(null);

  // Quick single-student bilingual entry inside the same unified form
  const [quickEn, setQuickEn] = useState('');
  const [quickAr, setQuickAr] = useState('');
  const [quickArManual, setQuickArManual] = useState(false);
  const [quickEnManual, setQuickEnManual] = useState(false);
  const [quickGender, setQuickGender] = useState<StudentGender | ''>('Male');
  const [quickScholarship, setQuickScholarship] = useState(false);
  const [quickHostel, setQuickHostel] = useState(false);
  const [quickScholarshipNote, setQuickScholarshipNote] = useState('');

  // Inline Class Creator inside Unified Form
  const [showAddClassBox, setShowAddClassBox] = useState(schoolClasses.length === 0);
  const [newClassEn, setNewClassEn] = useState('');
  const [newClassAr, setNewClassAr] = useState('');
  const [newClassEnManual, setNewClassEnManual] = useState(false);
  const [newClassArManual, setNewClassArManual] = useState(false);
  const [newClassSchoolFee, setNewClassSchoolFee] = useState('');
  const [newClassComputerFee, setNewClassComputerFee] = useState('');
  const [newClassExamFee, setNewClassExamFee] = useState('');
  const [newClassPtaFee, setNewClassPtaFee] = useState('');
  const [creatingClass, setCreatingClass] = useState(false);

  // Quick class fee setup prompt
  const [feePromptLedger, setFeePromptLedger] = useState<StudentLedgerSummary | null>(null);
  const [feePromptAmount, setFeePromptAmount] = useState('30000');

  // Inline partial payment amounts per student row
  const [rowAmounts, setRowAmounts] = useState<Record<string, string>>({});
  const [rowMethod, setRowMethod] = useState<PaymentMethod>(PaymentMethod.CASH);
  const [processingStudentId, setProcessingStudentId] = useState<string | null>(null);
  const [hostelBusyId, setHostelBusyId] = useState<string | null>(null);
  const [settlingJssComp, setSettlingJssComp] = useState(false);
  const [confirmSettleAllJss, setConfirmSettleAllJss] = useState(false);

  // Filters for Student Records list
  const [search, setSearch] = useState('');
  const [classFilter, setClassFilter] = useState('');
  const [genderFilter, setGenderFilter] = useState<'ALL' | StudentGender>('ALL');
  const [statusFilter, setStatusFilter] = useState<'ALL' | StudentStatus>('ALL');
  const [feeSpaceFilter, setFeeSpaceFilter] = useState<'ALL' | 'FEE_PAYING' | 'SCHOLARSHIP' | 'HOSTEL'>('ALL');
  const [selectedTerm, setSelectedTerm] = useState<TermName>(activeTerm);

  // Edit single student modal
  const [editingStudent, setEditingStudent] = useState<Student | null>(null);
  const [editFullName, setEditFullName] = useState('');
  const [editFullNameArabic, setEditFullNameArabic] = useState('');
  const [editArManual, setEditArManual] = useState(false);
  const [editGender, setEditGender] = useState<StudentGender | ''>('');
  const [editAdmissionNumber, setEditAdmissionNumber] = useState('');
  const [editClassName, setEditClassName] = useState('');
  const [editGuardianName, setEditGuardianName] = useState('');
  const [editGuardianPhone, setEditGuardianPhone] = useState('');
  const [editSessionId, setEditSessionId] = useState('');
  const [editStatus, setEditStatus] = useState<StudentStatus>('Active');
  const [editIsScholarship, setEditIsScholarship] = useState(false);
  const [editScholarshipNote, setEditScholarshipNote] = useState('');
  const [editSubmitting, setEditSubmitting] = useState(false);
  const [editError, setEditError] = useState('');

  useEffect(() => {
    setSelectedTerm(activeTerm);
  }, [activeTerm]);

  useEffect(() => {
    if (!selectedSessionId && activeSession?.id) {
      setSelectedSessionId(activeSession.id);
    }
  }, [activeSession?.id, selectedSessionId]);

  useEffect(() => {
    if (classOptions.length === 0) {
      if (selectedClassName) setSelectedClassName('');
      setShowAddClassBox(true);
      return;
    }
    if (!selectedClassName || !classOptions.some((c) => c.value === selectedClassName)) {
      setSelectedClassName(classOptions[0].value);
    }
  }, [classOptions, selectedClassName]);

  const effectiveSessionId = selectedSessionId || activeSession?.id || '';
  const effectiveSession = sessions.find((s) => s.id === effectiveSessionId) || activeSession;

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

  const allLedgers = useMemo(
    () =>
      buildStudentLedgers({
        students,
        feeStructures,
        payments,
        sessionId: effectiveSessionId,
        term: selectedTerm,
        hostelStudents,
        hostelFeeStructures,
      }),
    [
      students,
      feeStructures,
      hostelStudents,
      hostelFeeStructures,
      payments,
      effectiveSessionId,
      selectedTerm,
    ]
  );

  const ledgers = useMemo(() => {
    const q = search.trim().toLowerCase();
    return allLedgers.filter((row) => {
      if (classFilter && row.student.className !== classFilter) return false;
      if (genderFilter !== 'ALL' && row.student.gender !== genderFilter) return false;
      if (statusFilter !== 'ALL' && row.student.status !== statusFilter) return false;
      if (feeSpaceFilter === 'SCHOLARSHIP' && !row.student.isScholarship) return false;
      if (feeSpaceFilter === 'FEE_PAYING' && row.student.isScholarship) return false;
      if (feeSpaceFilter === 'HOSTEL' && !findHostelMatch(row.student)) return false;
      if (!q) return true;
      const clsLabel = formatClassLabel(row.student.className, schoolClasses, 'both').toLowerCase();
      return (
        row.student.fullName.toLowerCase().includes(q) ||
        (row.student.fullNameArabic || '').toLowerCase().includes(q) ||
        row.student.admissionNumber.toLowerCase().includes(q) ||
        row.student.className.toLowerCase().includes(q) ||
        clsLabel.includes(q)
      );
    });
  }, [
    allLedgers,
    search,
    classFilter,
    genderFilter,
    statusFilter,
    feeSpaceFilter,
    schoolClasses,
    hostelMatchMaps,
  ]);

  const jssCompStats = useMemo(() => {
    const jssRows = allLedgers.filter(
      (l) =>
        l.student.status === 'Active' &&
        l.status !== StudentFeeStatus.SCHOLARSHIP &&
        isJss1Or2ClassName(l.student.className)
    );
    let paidCount = 0;
    let unpaidCompCount = 0;
    let unpaidAnyCount = 0;
    let collected = 0;
    let expected = 0;
    let pendingComp = 0;

    jssRows.forEach((l) => {
      const targetComp = l.expectedComputerFees > 0 ? l.expectedComputerFees : 2000;
      const due = Math.max(0, targetComp - l.paidComputerFees);
      expected += targetComp;
      collected += l.paidComputerFees;
      pendingComp += due;
      if (due <= 0) {
        paidCount += 1;
      } else {
        unpaidCompCount += 1;
      }
      if (l.status !== StudentFeeStatus.PAID) {
        unpaidAnyCount += 1;
      }
    });

    return {
      rows: jssRows,
      totalCount: jssRows.length,
      paidCount,
      unpaidCompCount,
      unpaidAnyCount,
      collected,
      expected,
      pendingComp,
    };
  }, [allLedgers]);

  const unlistedStudents = useMemo(
    () => students.filter((s) => !isSavedSchoolClass(s.className, schoolClasses)),
    [students, schoolClasses]
  );

  const totalScholarshipCount = useMemo(
    () => students.filter((s) => Boolean(s.isScholarship)).length,
    [students]
  );

  const totalHostelCount = useMemo(
    () => students.filter((s) => Boolean(findHostelMatch(s))).length,
    [students, hostelMatchMaps]
  );

  const genderCounts = useMemo(() => {
    let male = 0;
    let female = 0;
    let scholarship = 0;
    let hostel = 0;
    for (const l of ledgers) {
      if (l.student.gender === 'Male') male += 1;
      else if (l.student.gender === 'Female') female += 1;
      if (l.student.isScholarship) scholarship += 1;
      if (findHostelMatch(l.student)) hostel += 1;
    }
    return { male, female, scholarship, hostel };
  }, [ledgers, hostelMatchMaps]);

  async function handleAddStudentToHostel(student: Student) {
    if (findHostelMatch(student)) return;
    const targetSession =
      sessions.find((s) => s.id === student.academicSessionId) || effectiveSession || activeSession;
    if (!targetSession) {
      setFormError('No active academic session found.');
      return;
    }
    setFormError('');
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
      setBannerMessage(
        bi(
          language,
          `"${student.fullName}" copied to Hostel Students & Fees (₦25,000 hostel fee; school & exam totals updated).`,
          `تمت إضافة "${student.fullName}" إلى طلاب السكن ورسومه (مع بقائه في قائمة الطلاب للرسوم الدراسية).`
        )
      );
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to add student to hostel.');
    } finally {
      setHostelBusyId(null);
    }
  }

  async function handleRemoveStudentFromHostel(student: Student, hostelStudent: HostelStudent) {
    setFormError('');
    setHostelBusyId(student.id);
    try {
      await deleteHostelStudent(hostelStudent.id);
      setBannerMessage(
        bi(
          language,
          `"${student.fullName}" removed from Hostel Students (kept in regular Students).`,
          `تمت إزالة "${student.fullName}" من طلاب السكن (مع بقائه في قائمة الطلاب).`
        )
      );
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to remove student from hostel.');
    } finally {
      setHostelBusyId(null);
    }
  }

  function handleQuickEnChange(val: string) {
    setQuickEn(val);
    setQuickEnManual(Boolean(val.trim()));
    if (!quickArManual) {
      setQuickAr(transliterateEnglishToArabic(val));
    }
  }

  function handleQuickArChange(val: string) {
    setQuickAr(val);
    setQuickArManual(Boolean(val.trim()));
    if (!quickEnManual) {
      setQuickEn(transliterateArabicToEnglish(val));
    }
  }

  function handleAddQuickStudentRow() {
    setFormError('');
    if (!quickEn.trim() && !quickAr.trim()) {
      setFormError(
        bi(
          language,
          'Enter the student name in English or Arabic.',
          'أدخل اسم الطالب بالإنجليزية أو العربية.'
        )
      );
      return;
    }
    const bilingual = ensureBilingualStudentNames(quickEn, quickAr);
    const entry: DraftStudentEntry = {
      draftId: `draft-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      fullName: bilingual.fullName,
      fullNameArabic: bilingual.fullNameArabic,
      gender: quickGender || defaultGender,
      isScholarship: quickScholarship,
      isHostel: quickHostel,
      scholarshipNote: quickScholarship ? quickScholarshipNote.trim() : '',
      manualArabic: quickArManual,
      manualEnglish: quickEnManual,
    };
    setDraftEntries((prev) => [...prev, entry].sort(compareStudentsMaleFirst));
    setQuickEn('');
    setQuickAr('');
    setQuickArManual(false);
    setQuickEnManual(false);
    setQuickHostel(false);
    setQuickScholarshipNote('');
  }

  function handleDocumentTextChange(val: string) {
    setDocumentText(val);
    setDraftEntries(
      parseLinesToDraftEntries(val.split(/\r?\n/), defaultGender, defaultScholarship)
    );
  }

  function handleDefaultGenderChange(nextGender: StudentGender | '') {
    setDefaultGender(nextGender);
    if (nextGender) {
      setDraftEntries((prev) =>
        prev
          .map((row) => (row.gender ? row : { ...row, gender: nextGender }))
          .sort(compareStudentsMaleFirst)
      );
    }
  }

  async function handleAttachDocument(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setFormError('');
    try {
      const lower = file.name.toLowerCase();
      let extractedLines: string[] = [];

      if (lower.endsWith('.docx')) {
        const buffer = await file.arrayBuffer();
        extractedLines = await extractDocxLines(buffer);
      } else if (lower.endsWith('.xlsx') || lower.endsWith('.xls') || lower.endsWith('.csv')) {
        const buffer = await file.arrayBuffer();
        const workbook = XLSX.read(buffer, { type: 'array' });
        const firstSheet = workbook.SheetNames[0];
        if (!firstSheet) throw new Error('Spreadsheet has no sheets.');
        const rows = XLSX.utils.sheet_to_json<(string | number | null | undefined)[]>(
          workbook.Sheets[firstSheet],
          { header: 1 }
        );
        extractedLines = rows
          .filter((r) => Array.isArray(r) && r.some((cell) => String(cell ?? '').trim() !== ''))
          .map((r) =>
            r
              .slice(0, 6)
              .map((cell) => String(cell ?? '').trim())
              .filter(Boolean)
              .join('\t')
          );
      } else {
        extractedLines = (await file.text()).split(/\r?\n/);
      }

      const newEntries = parseLinesToDraftEntries(
        extractedLines,
        defaultGender,
        defaultScholarship
      );
      if (newEntries.length === 0) {
        setFormError(
          bi(
            language,
            'No student names were found inside the attached document.',
            'لم يتم العثور على أسماء طلاب داخل المستند المرفق.'
          )
        );
        return;
      }

      const fileEntryId = `file-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      setAttachedFiles((prev) => [
        ...prev,
        { id: fileEntryId, name: file.name, draftIds: newEntries.map((r) => r.draftId) },
      ]);
      setDraftEntries((prev) => [...prev, ...newEntries].sort(compareStudentsMaleFirst));
      setDocumentText((prev) => {
        const formatted = newEntries
          .map((p) =>
            [
              p.fullName,
              p.fullNameArabic,
              p.gender,
              p.isScholarship ? 'Scholarship' : '',
              p.admissionNumber,
            ]
              .filter(Boolean)
              .join(' | ')
          )
          .join('\n');
        return prev.trim() ? `${prev.trim()}\n${formatted}` : formatted;
      });
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to read attached document.');
    } finally {
      e.target.value = '';
    }
  }

  function formatDraftEntriesToText(entries: DraftStudentEntry[]): string {
    return entries
      .map((p) =>
        [
          p.fullName,
          p.fullNameArabic,
          p.gender,
          p.isScholarship ? 'Scholarship' : '',
          p.admissionNumber,
        ]
          .filter(Boolean)
          .join(' | ')
      )
      .join('\n');
  }

  function handleRemoveAttachedFile(fileId: string) {
    const target = attachedFiles.find((f) => f.id === fileId);
    if (!target) return;
    const removeSet = new Set(target.draftIds);
    const remainingEntries = draftEntries.filter((d) => !removeSet.has(d.draftId));
    setAttachedFiles((prev) => prev.filter((f) => f.id !== fileId));
    setDraftEntries(remainingEntries);
    setDocumentText(formatDraftEntriesToText(remainingEntries));
  }

  function handleRemoveAllAttachedFiles() {
    const removeSet = new Set(attachedFiles.flatMap((f) => f.draftIds));
    const remainingEntries = draftEntries.filter((d) => !removeSet.has(d.draftId));
    setAttachedFiles([]);
    setDraftEntries(remainingEntries);
    setDocumentText(formatDraftEntriesToText(remainingEntries));
  }

  async function handleCreateClass() {
    setFormError('');
    if (!newClassEn.trim() && !newClassAr.trim()) {
      setFormError(
        bi(
          language,
          'Enter a class name in English or Arabic.',
          'أدخل اسم الفصل باللغة الإنجليزية أو العربية.'
        )
      );
      return;
    }

    setCreatingClass(true);
    try {
      let sessionObj = effectiveSession;
      if (!sessionObj) {
        const year = new Date().getFullYear();
        const sessId = await createAcademicSession({
          name: `${year}/${year + 1}`,
          startYear: year,
          endYear: year + 1,
          isActive: true,
        });
        setSelectedSessionId(sessId);
        sessionObj = {
          id: sessId,
          name: `${year}/${year + 1}`,
          startYear: year,
          endYear: year + 1,
          isActive: true,
          terms: [TermName.FIRST, TermName.SECOND, TermName.THIRD],
          createdBy: '',
        };
      }

      const createdName = await createSchoolClass({
        nameEnglish: newClassEn,
        nameArabic: newClassAr,
        schoolFeesAmount: Number(newClassSchoolFee) || 0,
        computerFeesAmount: Number(newClassComputerFee) || 0,
        examFeesAmount: Number(newClassExamFee) || 0,
        ptaLevyAmount: Number(newClassPtaFee) || 0,
        academicSessionId: sessionObj.id,
        academicSessionName: sessionObj.name,
        term: selectedTerm,
      });

      setSelectedClassName(createdName);
      setNewClassEn('');
      setNewClassAr('');
      setNewClassEnManual(false);
      setNewClassArManual(false);
      setNewClassSchoolFee('');
      setNewClassComputerFee('');
      setNewClassExamFee('');
      setNewClassPtaFee('');
      setShowAddClassBox(false);
      setBannerMessage(
        bi(
          language,
          `Class "${formatClassLabel(createdName, schoolClasses, language)}" saved and selected.`,
          `تم حفظ الفصل "${createdName}" واختياره.`
        )
      );
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to save class.');
    } finally {
      setCreatingClass(false);
    }
  }

  async function handleUnifiedSaveStudents(e: React.FormEvent) {
    e.preventDefault();
    setFormError('');

    if (!selectedClassName.trim()) {
      setFormError(
        bi(
          language,
          'Please select or add a Class first.',
          'يرجى اختيار فصل دراسي أو إضافته أولاً.'
        )
      );
      return;
    }
    if (draftEntries.length === 0) {
      setFormError(
        bi(
          language,
          'Add at least one student above or attach/paste a student document.',
          'أضف طالباً واحداً على الأقل أو أرفق مستند أسماء الطلاب.'
        )
      );
      return;
    }

    setSavingBatch(true);
    try {
      let targetSession = effectiveSession;
      if (!targetSession) {
        const year = new Date().getFullYear();
        const sessId = await createAcademicSession({
          name: `${year}/${year + 1}`,
          startYear: year,
          endYear: year + 1,
          isActive: true,
        });
        setSelectedSessionId(sessId);
        targetSession = {
          id: sessId,
          name: `${year}/${year + 1}`,
          startYear: year,
          endYear: year + 1,
          isActive: true,
          terms: [TermName.FIRST, TermName.SECOND, TermName.THIRD],
          createdBy: '',
        };
      }

      const result = await bulkRegisterStudents({
        entries: draftEntries.map((d) => {
          const bilingual = ensureBilingualStudentNames(d.fullName, d.fullNameArabic);
          return {
            fullName: bilingual.fullName,
            fullNameArabic: bilingual.fullNameArabic,
            gender: d.gender || defaultGender,
            admissionNumber: d.admissionNumber,
            guardianName: d.guardianName,
            guardianPhone: d.guardianPhone,
            isScholarship: Boolean(d.isScholarship),
            scholarshipNote: d.scholarshipNote || '',
            isHostel: Boolean(d.isHostel),
          };
        }),
        className: selectedClassName,
        academicSessionId: targetSession.id,
        academicSessionName: targetSession.name,
        status: 'Active',
      });

      setDocumentText('');
      setDraftEntries([]);
      setAttachedFiles([]);
      setClassFilter('');
      setBannerMessage(
        bi(
          language,
          `Saved ${result.importedCount} student(s) in ${formatClassLabel(selectedClassName, schoolClasses, language)}.`,
          `تم تسجيل ${result.importedCount} طالب في ${formatClassLabel(selectedClassName, schoolClasses, language)}.`
        )
      );
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to register students.');
    } finally {
      setSavingBatch(false);
    }
  }

  async function handleMarkPaidClick(ledger: StudentLedgerSummary, customFee?: number) {
    if (!effectiveSession) {
      setFormError('Create or select an Academic Session first.');
      return;
    }
    if (ledger.totalExpected <= 0 && !customFee) {
      setFeePromptLedger(ledger);
      setFeePromptAmount('30000');
      return;
    }

    setProcessingStudentId(ledger.student.id);
    try {
      const receipt = await markStudentFullyPaid({
        ledger,
        sessionId: effectiveSession.id,
        sessionName: effectiveSession.name,
        term: selectedTerm,
        paymentMethod: rowMethod,
        customTotalFee: customFee,
      });
      setFeePromptLedger(null);
      setLastPaidReceipt(receipt || null);
      setBannerMessage(
        bi(
          language,
          `${ledger.student.fullName} marked Fully Paid.`,
          `تم تحديد ${ledger.student.fullName} كمدفوع بالكامل.`
        )
      );
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to mark student paid.');
    } finally {
      setProcessingStudentId(null);
    }
  }

  async function handleMarkComputerPaid(ledger: StudentLedgerSummary) {
    if (!effectiveSession) {
      setFormError('Create or select an Academic Session first.');
      return;
    }
    setFormError('');
    setProcessingStudentId(ledger.student.id);
    try {
      const receipt = await markStudentComputerFeePaid({
        ledger,
        sessionId: effectiveSession.id,
        sessionName: effectiveSession.name,
        term: selectedTerm,
        paymentMethod: rowMethod,
      });
      setLastPaidReceipt(receipt || null);
      setBannerMessage(
        bi(
          language,
          `Marked Computer Fee (${formatCurrency(receipt.amountPaid, currency)}) as paid for ${ledger.student.fullName}.`,
          `تم تسجيل رسوم الحاسوب (${formatCurrency(receipt.amountPaid, currency)}) للطالب ${ledger.student.fullName}.`
        )
      );
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to mark Computer Fee paid.');
    } finally {
      setProcessingStudentId(null);
    }
  }

  async function handleSettleAllJss(mode: 'COMP_ONLY' | 'ALL_FEES_WITH_COMP') {
    if (!effectiveSession) {
      setFormError('Create or select an Academic Session first.');
      return;
    }
    setFormError('');
    setSettlingJssComp(true);
    try {
      const res = await settleJssComputerFees({
        ledgers: jssCompStats.rows,
        sessionId: effectiveSession.id,
        sessionName: effectiveSession.name,
        term: selectedTerm,
        mode,
        paymentMethod: rowMethod,
      });
      setConfirmSettleAllJss(false);
      setBannerMessage(
        res.updatedCount === 0
          ? bi(
              language,
              'All active JSS 1 & JSS 2 students already have their Computer Fees settled.',
              'جميع طلاب الجي إس 1 و 2 لديهم رسوم الحاسوب مسددة بالفعل.'
            )
          : bi(
              language,
              `Marked paid for ${res.updatedCount} JSS 1 & JSS 2 student(s) (${formatCurrency(res.totalAdded, currency)} added).`,
              `تم تحديد الدفع لـ ${res.updatedCount} طالب في الصف الأول والثاني الإعدادي (${formatCurrency(res.totalAdded, currency)}).`
            )
      );
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to settle JSS 1 & JSS 2 fees.');
    } finally {
      setSettlingJssComp(false);
    }
  }

  async function handleInlinePartialPay(ledger: StudentLedgerSummary) {
    const raw = rowAmounts[ledger.student.id] || '';
    const amount = Number(raw);
    if (!Number.isFinite(amount) || amount <= 0) {
      setFormError(
        bi(
          language,
          `Enter a valid amount paid for ${ledger.student.fullName}.`,
          `أدخل مبلغاً صحيحاً للطالب ${ledger.student.fullName}.`
        )
      );
      return;
    }
    if (!effectiveSession) return;

    setProcessingStudentId(ledger.student.id);
    try {
      const { primaryPayment, remainingBalance } = await recordQuickStudentPayment({
        ledger,
        sessionId: effectiveSession.id,
        sessionName: effectiveSession.name,
        term: selectedTerm,
        amountPaid: amount,
        paymentMethod: rowMethod,
      });
      setRowAmounts((prev) => ({ ...prev, [ledger.student.id]: '' }));
      setLastPaidReceipt(primaryPayment || null);
      setBannerMessage(
        bi(
          language,
          `Recorded ${formatCurrency(amount, currency)} for ${ledger.student.fullName}. Remaining balance: ${formatCurrency(remainingBalance, currency)}.`,
          `تم تسجيل ${formatCurrency(amount, currency)} للطالب ${ledger.student.fullName}. المتبقي: ${formatCurrency(remainingBalance, currency)}.`
        )
      );
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to record payment.');
    } finally {
      setProcessingStudentId(null);
    }
  }

  async function openEditModal(student: Student) {
    const bilingual = ensureBilingualStudentNames(student.fullName, student.fullNameArabic || '');
    setEditingStudent(student);
    setEditFullName(bilingual.fullName);
    setEditFullNameArabic(bilingual.fullNameArabic);
    setEditArManual(Boolean(student.fullNameArabic && student.fullNameArabic.trim()));
    setEditGender(student.gender || '');
    setEditAdmissionNumber(student.admissionNumber);
    setEditClassName(student.className);
    setEditGuardianName(student.guardianName);
    setEditGuardianPhone('...');
    setEditSessionId(student.academicSessionId);
    setEditStatus(student.status);
    setEditIsScholarship(Boolean(student.isScholarship));
    setEditScholarshipNote(student.scholarshipNote || '');
    setEditError('');
    const phone = await fetchStudentGuardianPhone(student.id);
    setEditGuardianPhone(phone === 'Not provided' ? '' : phone);
  }

  async function handleSaveEdit(e: React.FormEvent) {
    e.preventDefault();
    if (!editingStudent) return;
    const sess = sessions.find((s) => s.id === editSessionId) || activeSession;
    if (!sess) return;
    setEditSubmitting(true);
    setEditError('');
    try {
      const bilingual = ensureBilingualStudentNames(editFullName, editFullNameArabic);
      await updateStudent(editingStudent.id, {
        fullName: bilingual.fullName,
        fullNameArabic: bilingual.fullNameArabic,
        gender: editGender,
        admissionNumber: editAdmissionNumber,
        className: editClassName,
        guardianName: editGuardianName,
        guardianPhone: editGuardianPhone,
        academicSessionId: sess.id,
        academicSessionName: sess.name,
        status: editStatus,
        isScholarship: editIsScholarship,
        scholarshipNote: editIsScholarship ? editScholarshipNote : '',
      });
      setEditingStudent(null);
    } catch (err) {
      setEditError(err instanceof Error ? err.message : 'Unable to update student.');
    } finally {
      setEditSubmitting(false);
    }
  }

  return (
    <div className="space-y-6">
      {bannerMessage && (
        <div className="p-3.5 bg-emerald-50 border border-emerald-200 rounded-xl text-xs text-emerald-800 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{bannerMessage}</span>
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
                setBannerMessage('');
                setLastPaidReceipt(null);
              }}
              className="text-emerald-700 hover:text-emerald-950 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      {formError && (
        <div className="p-3.5 bg-red-50 border border-red-200 rounded-xl text-xs text-red-700 flex items-center justify-between gap-3">
          <span>{formError}</span>
          <button
            type="button"
            onClick={() => setFormError('')}
            className="text-red-700 hover:text-red-950 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* ONE UNIFIED FORM: Class + Single/Bulk Bilingual Student Entry + Gender */}
      {canManageStudents && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                {t(language, 'unifiedFormTitle')}
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                {bi(
                  language,
                  'Each student is saved once with their English Name, matching Arabic Name, and Gender.',
                  'يتم تسجيل كل طالب مرة واحدة باسمه بالإنجليزية وما يطابقه بالعربية مع تحديد الجنس.'
                )}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowAddClassBox((v) => !v)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-[#0F294A] bg-slate-50 border border-slate-300 rounded-lg hover:bg-slate-100 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              {t(language, 'addNewClassBtn')}
            </button>
          </div>

          <form onSubmit={handleUnifiedSaveStudents} className="p-6 space-y-5">
            {/* Inline Custom Class Builder (English + Arabic + Optional Fees) */}
            {showAddClassBox && (
              <div className="p-4 bg-slate-50 border border-slate-200 rounded-xl space-y-3">
                <div className="flex items-center justify-between">
                  <p className="text-xs font-semibold text-slate-900">
                    {bi(
                      language,
                      'Create Your Own Class (English & Arabic)',
                      'إضافة فصل دراسي خاص بك (بالعربية والإنجليزية)'
                    )}
                  </p>
                  <button
                    type="button"
                    onClick={() => setShowAddClassBox(false)}
                    className="text-slate-400 hover:text-slate-700 cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      {t(language, 'classNameEnLabel')}
                    </label>
                    <input
                      type="text"
                      maxLength={80}
                      value={newClassEn}
                      onChange={(e) => {
                        const val = e.target.value;
                        setNewClassEn(val);
                        setNewClassEnManual(Boolean(val.trim()));
                        if (!newClassArManual) {
                          const suggested = suggestArabicClassName(val);
                          if (suggested) setNewClassAr(suggested);
                          else if (!val.trim()) setNewClassAr('');
                        }
                      }}
                      placeholder={bi(language, 'Enter class name in English', 'أدخل اسم الفصل بالإنجليزية')}
                      className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      {t(language, 'classNameArLabel')}
                    </label>
                    <input
                      type="text"
                      dir="rtl"
                      maxLength={80}
                      value={newClassAr}
                      onChange={(e) => {
                        const val = e.target.value;
                        setNewClassAr(val);
                        setNewClassArManual(Boolean(val.trim()));
                        if (!newClassEnManual) {
                          const suggested = suggestEnglishClassName(val);
                          if (suggested) setNewClassEn(suggested);
                          else if (!val.trim()) setNewClassEn('');
                        }
                      }}
                      placeholder="أدخل اسم الفصل بالعربية"
                      className="w-full px-3 py-2 text-sm font-arabic bg-white border border-slate-300 rounded-lg"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-5 gap-3 items-end">
                  <div>
                    <label className="block text-[11px] font-medium text-slate-600 mb-1">
                      {bi(language, 'School Fees (optional)', 'الرسوم الدراسية')} ({currency})
                    </label>
                    <input
                      type="number"
                      min="0"
                      value={newClassSchoolFee}
                      onChange={(e) => setNewClassSchoolFee(e.target.value)}
                      placeholder="3700"
                      className="w-full px-3 py-1.5 text-xs font-mono bg-white border border-slate-300 rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-slate-600 mb-1">
                      {bi(language, 'Computer Fee (optional)', 'رسوم الحاسوب')} ({currency})
                    </label>
                    <input
                      type="number"
                      min="0"
                      value={newClassComputerFee}
                      onChange={(e) => setNewClassComputerFee(e.target.value)}
                      placeholder="2000"
                      className="w-full px-3 py-1.5 text-xs font-mono bg-white border border-slate-300 rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-slate-600 mb-1">
                      {bi(language, 'Exam Fees (optional)', 'رسوم الامتحان')} ({currency})
                    </label>
                    <input
                      type="number"
                      min="0"
                      value={newClassExamFee}
                      onChange={(e) => setNewClassExamFee(e.target.value)}
                      placeholder="1200"
                      className="w-full px-3 py-1.5 text-xs font-mono bg-white border border-slate-300 rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-slate-600 mb-1">
                      {bi(language, 'PTA Levy (optional)', 'رسوم الآباء')} ({currency})
                    </label>
                    <input
                      type="number"
                      min="0"
                      value={newClassPtaFee}
                      onChange={(e) => setNewClassPtaFee(e.target.value)}
                      placeholder="700"
                      className="w-full px-3 py-1.5 text-xs font-mono bg-white border border-slate-300 rounded-lg"
                    />
                  </div>
                  <button
                    type="button"
                    disabled={creatingClass}
                    onClick={handleCreateClass}
                    className="px-4 py-2 text-xs font-semibold text-white bg-[#0F294A] rounded-lg hover:bg-[#163864] disabled:opacity-60 cursor-pointer whitespace-nowrap"
                  >
                    {creatingClass ? '...' : t(language, 'addClassAction')}
                  </button>
                </div>

              </div>
            )}

            {schoolClasses.length > 0 && (
              <div className="px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl flex flex-wrap items-center gap-2 text-xs">
                <span className="text-slate-500 font-medium">
                  {bi(language, 'Your saved classes:', 'فصولك المحفوظة:')}
                </span>
                {schoolClasses.map((cls) => (
                  <span
                    key={cls.id}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 bg-white border border-slate-200 rounded-md text-slate-800"
                  >
                    <span>{formatClassLabel(cls.name, schoolClasses, language)}</span>
                    <button
                      type="button"
                      onClick={async () => {
                        const label = formatClassLabel(cls.name, schoolClasses, language);
                        try {
                          setBannerMessage(
                            bi(
                              language,
                              `Removed class "${label}".`,
                              `تم حذف الفصل "${cls.name}".`
                            )
                          );
                          await deleteSchoolClass(cls.id, cls.name);
                        } catch (err) {
                          setBannerMessage('');
                          setFormError(
                            err instanceof Error ? err.message : 'Unable to remove class.'
                          );
                        }
                      }}
                      className="text-slate-400 hover:text-red-600 cursor-pointer"
                      title={bi(language, 'Remove class', 'إزالة الفصل')}
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </span>
                ))}
              </div>
            )}

            {/* Class + Session + Default Gender + Attach Document */}
            <div className="grid grid-cols-1 md:grid-cols-12 gap-4">
              <div className="md:col-span-4">
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  {t(language, 'selectOrAddClass')}
                </label>
                <div className="flex items-center gap-1.5">
                  <select
                    value={selectedClassName}
                    onChange={(e) => setSelectedClassName(e.target.value)}
                    className="flex-1 min-w-0 px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg"
                  >
                    {classOptions.length === 0 ? (
                      <option value="">
                        {bi(
                          language,
                          '-- Add your class above first --',
                          '-- أضف فصلك أولاً أعلاه --'
                        )}
                      </option>
                    ) : (
                      classOptions.map((c) => (
                        <option key={c.value} value={c.value}>
                          {c.label}
                        </option>
                      ))
                    )}
                  </select>
                  {selectedClassName && classOptions.length > 0 && (
                    <button
                      type="button"
                      onClick={async () => {
                        const opt = classOptions.find((c) => c.value === selectedClassName);
                        const label = opt?.label || selectedClassName;
                        try {
                          setBannerMessage(
                            bi(
                              language,
                              `Removed class "${label}".`,
                              `تم حذف الفصل "${label}".`
                            )
                          );
                          await deleteSchoolClass(opt?.id || selectedClassName, selectedClassName);
                        } catch (err) {
                          setBannerMessage('');
                          setFormError(err instanceof Error ? err.message : 'Unable to remove class.');
                        }
                      }}
                      title={bi(language, 'Remove selected class', 'حذف الفصل المختار')}
                      className="inline-flex items-center gap-1 px-2.5 py-2 text-xs font-semibold text-red-700 bg-red-50 border border-red-200 rounded-lg hover:bg-red-100 whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>

              <div className="md:col-span-2">
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  {t(language, 'academicSessionLabel')}
                </label>
                <select
                  value={effectiveSessionId}
                  onChange={(e) => setSelectedSessionId(e.target.value)}
                  className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg"
                >
                  {sessions.length === 0 ? (
                    <option value="">2026/2027</option>
                  ) : (
                    sessions.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))
                  )}
                </select>
              </div>

              <div className="md:col-span-3">
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  {bi(language, 'Default Gender (Optional)', 'الجنس الافتراضي')}
                </label>
                <div className="grid grid-cols-3 gap-1 p-0.5 bg-slate-100 border border-slate-200 rounded-lg">
                  {[
                    { value: '' as const, label: bi(language, 'Auto', 'تلقائي') },
                    { value: 'Male' as const, label: t(language, 'maleLabel') },
                    { value: 'Female' as const, label: t(language, 'femaleLabel') },
                  ].map((opt) => (
                    <button
                      key={opt.value || 'auto'}
                      type="button"
                      onClick={() => handleDefaultGenderChange(opt.value)}
                      className={`py-1.5 text-[11px] font-semibold rounded-md cursor-pointer ${
                        defaultGender === opt.value
                          ? 'bg-white text-[#0F294A] shadow-sm'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="md:col-span-3 flex items-end gap-1.5">
                <label className="flex-1 min-w-0 inline-flex items-center justify-center gap-2 px-3 py-2 text-xs font-semibold text-[#0F294A] bg-slate-50 border border-dashed border-slate-400 rounded-lg hover:bg-slate-100 cursor-pointer">
                  <Upload className="w-3.5 h-3.5 shrink-0" />
                  <span className="truncate">
                    {attachedFiles.length > 0
                      ? `${attachedFiles.length} ${bi(language, 'file(s)', 'ملف')}`
                      : t(language, 'attachDocumentBtn')}
                  </span>
                  <input
                    type="file"
                    accept=".docx,.txt,.csv,.xlsx,.xls"
                    onChange={handleAttachDocument}
                    className="hidden"
                  />
                </label>
                {attachedFiles.length > 0 && (
                  <button
                    type="button"
                    onClick={handleRemoveAllAttachedFiles}
                    title={bi(language, 'Remove all attached files', 'إزالة جميع الملفات المرفقة')}
                    className="inline-flex items-center gap-1 px-2.5 py-2 text-xs font-semibold text-red-700 bg-red-50 border border-red-200 rounded-lg hover:bg-red-100 whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    {bi(language, 'Remove', 'إزالة')}
                  </button>
                )}
              </div>
            </div>

            {attachedFiles.length > 0 && (
              <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-xs">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-slate-500 font-medium">
                    {bi(language, 'Attached files:', 'الملفات المرفقة:')}
                  </span>
                  {attachedFiles.map((f) => (
                    <span
                      key={f.id}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 bg-white border border-slate-300 rounded-md text-slate-800"
                    >
                      <FileText className="w-3 h-3 text-slate-500" />
                      <span className="max-w-[180px] truncate">{f.name}</span>
                      <span className="text-[11px] text-slate-400 font-mono">({f.draftIds.length})</span>
                      <button
                        type="button"
                        onClick={() => handleRemoveAttachedFile(f.id)}
                        className="text-slate-400 hover:text-red-600 cursor-pointer"
                        title={bi(language, 'Remove this file', 'إزالة هذا الملف')}
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </span>
                  ))}
                </div>
                <button
                  type="button"
                  onClick={handleRemoveAllAttachedFiles}
                  className="text-[11px] font-semibold text-red-700 hover:underline cursor-pointer"
                >
                  {bi(language, 'Remove All Files', 'إزالة كل الملفات')}
                </button>
              </div>
            )}

            {/* Quick Single Student Entry (English + Arabic + Gender + Fee Paying / Scholarship) */}
            <div className="p-4 bg-slate-50 border border-slate-200 rounded-xl space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-semibold text-slate-800">
                  {bi(
                    language,
                    'Quick Add One Student (English + Matching Arabic + Gender + Scholarship Space)',
                    'إضافة طالب واحد (الاسم بالإنجليزية والعربية + الجنس + المنحة الدراسية)'
                  )}
                </span>
                <span className="text-[11px] text-slate-500">
                  {bi(
                    language,
                    'Type in English or Arabic — the matching translation fills automatically',
                    'اكتب بالإنجليزية أو العربية وسيتم توليد الاسم المطابق تلقائياً'
                  )}
                </span>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-12 gap-2.5 items-center">
                <div className="md:col-span-3">
                  <input
                    type="text"
                    maxLength={120}
                    value={quickEn}
                    onChange={(e) => handleQuickEnChange(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        handleAddQuickStudentRow();
                      }
                    }}
                    placeholder={bi(language, 'English Name (e.g. Farida Shittu)', 'الاسم بالإنجليزية')}
                    className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg"
                  />
                </div>
                <div className="md:col-span-3">
                  <input
                    type="text"
                    dir="rtl"
                    maxLength={120}
                    value={quickAr}
                    onChange={(e) => handleQuickArChange(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        handleAddQuickStudentRow();
                      }
                    }}
                    placeholder="الاسم بالعربي (مثال: فريدة شتو)"
                    className="w-full px-3 py-2 text-xs font-arabic bg-white border border-slate-300 rounded-lg"
                  />
                </div>
                <div className="md:col-span-2">
                  <div className="grid grid-cols-2 gap-1 p-0.5 bg-white border border-slate-300 rounded-lg">
                    <button
                      type="button"
                      onClick={() => setQuickGender('Male')}
                      className={`py-1.5 text-[11px] font-semibold rounded cursor-pointer ${
                        quickGender === 'Male'
                          ? 'bg-sky-700 text-white'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {t(language, 'maleLabel')}
                    </button>
                    <button
                      type="button"
                      onClick={() => setQuickGender('Female')}
                      className={`py-1.5 text-[11px] font-semibold rounded cursor-pointer ${
                        quickGender === 'Female'
                          ? 'bg-rose-700 text-white'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {t(language, 'femaleLabel')}
                    </button>
                  </div>
                </div>
                <div className="md:col-span-2 flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setQuickScholarship((v) => !v)}
                    className={`flex-1 inline-flex items-center justify-center gap-1 px-2 py-2 text-[11px] font-semibold rounded-lg border cursor-pointer whitespace-nowrap ${
                      quickScholarship
                        ? 'bg-indigo-700 text-white border-indigo-700'
                        : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-100'
                    }`}
                    title={bi(
                      language,
                      'Mark student as Scholarship (not paying school fees)',
                      'تحديد الطالب في قسم المنحة الدراسية (معفى من الرسوم)'
                    )}
                  >
                    <Award className="w-3.5 h-3.5 shrink-0" />
                    {quickScholarship
                      ? t(language, 'scholarshipLabel')
                      : t(language, 'feePayingLabel')}
                  </button>
                  <button
                    type="button"
                    onClick={() => setQuickHostel((v) => !v)}
                    className={`inline-flex items-center justify-center gap-1 px-2 py-2 text-[11px] font-semibold rounded-lg border cursor-pointer whitespace-nowrap ${
                      quickHostel
                        ? 'bg-teal-700 text-white border-teal-700'
                        : 'bg-white text-slate-700 border-slate-300 hover:border-teal-600 hover:text-teal-700'
                    }`}
                    title={bi(
                      language,
                      'Also register student in Hostel Students & Fees (₦25,000)',
                      'إضافة الطالب أيضاً إلى طلاب السكن'
                    )}
                  >
                    <Building2 className="w-3.5 h-3.5 shrink-0" />
                    {bi(language, 'Hostel', 'السكن')}
                  </button>
                </div>
                <div className="md:col-span-2">
                  <button
                    type="button"
                    onClick={handleAddQuickStudentRow}
                    className="w-full inline-flex items-center justify-center gap-1 px-3 py-2 text-xs font-semibold text-[#0F294A] bg-white border border-slate-300 rounded-lg hover:bg-slate-100 cursor-pointer whitespace-nowrap"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    {bi(language, 'Add Row', 'إضافة')}
                  </button>
                </div>
              </div>
              {quickScholarship && (
                <div className="pt-1">
                  <input
                    type="text"
                    maxLength={160}
                    value={quickScholarshipNote}
                    onChange={(e) => setQuickScholarshipNote(e.target.value)}
                    placeholder={bi(
                      language,
                      'Scholarship sponsor / reason (optional, e.g. Full Scholarship, Orphan Support)',
                      'ملاحظة / جهة المنحة الدراسية (اختياري)'
                    )}
                    className="w-full px-3 py-1.5 text-xs bg-indigo-50/70 border border-indigo-200 rounded-lg text-indigo-950 placeholder:text-indigo-400"
                  />
                </div>
              )}
            </div>

            {/* Or Paste / Attach Full Class Table Document */}
            <div>
              <div className="flex flex-wrap items-center justify-between gap-2 mb-1">
                <label className="text-xs font-medium text-slate-700 flex items-center gap-1.5">
                  <FileText className="w-3.5 h-3.5 text-slate-500" />
                  {bi(
                    language,
                    'Or Paste / Attach Class Table Document (English Name, Arabic Name, Gender)',
                    'أو ألصق / أرفق جدول طلاب الفصل (الاسم بالإنجليزية، الاسم بالعربية، الجنس)'
                  )}
                </label>
                <div className="flex items-center gap-3">
                  {draftEntries.length > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        setDocumentText('');
                        setDraftEntries([]);
                        setAttachedFiles([]);
                      }}
                      className="text-[11px] font-medium text-slate-500 hover:text-red-600 cursor-pointer"
                    >
                      {bi(language, 'Clear List', 'مسح القائمة')}
                    </button>
                  )}
                  <span className="text-[11px] text-slate-500 font-mono tabular-nums">
                    {draftEntries.length} {bi(language, 'students ready', 'طالب جاهز للحفظ')}
                  </span>
                </div>
              </div>
              <textarea
                rows={4}
                dir="auto"
                value={documentText}
                onChange={(e) => handleDocumentTextChange(e.target.value)}
                placeholder={`Farida Shittu | فريدة شتو | Female\nAhmad Musa | أحمد موسى | Male\n(Or type just English or Arabic names — matching English & Arabic are generated automatically)`}
                className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F294A] leading-relaxed"
              />
            </div>

            {/* Live Editable Unified Table Preview (1 Row = 1 Student: English + Arabic + Gender) */}
            {draftEntries.length > 0 && (
              <div className="border border-slate-200 rounded-xl overflow-hidden">
                <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-slate-800">
                    {bi(
                      language,
                      `Class Table Preview — 1 Row Per Student (${draftEntries.length})`,
                      `معاينة جدول الفصل — صف واحد لكل طالب (${draftEntries.length})`
                    )}
                  </span>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        setDraftEntries((prev) =>
                          prev
                            .map((r) => ({ ...r, gender: 'Male' as const }))
                            .sort(compareStudentsMaleFirst)
                        )
                      }
                      className="px-2.5 py-1 text-[11px] font-medium text-sky-800 bg-sky-50 border border-sky-200 rounded hover:bg-sky-100 cursor-pointer"
                    >
                      {bi(language, 'Set All Male', 'تحديد الكل ذكر')}
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setDraftEntries((prev) =>
                          prev
                            .map((r) => ({ ...r, gender: 'Female' as const }))
                            .sort(compareStudentsMaleFirst)
                        )
                      }
                      className="px-2.5 py-1 text-[11px] font-medium text-rose-800 bg-rose-50 border border-rose-200 rounded hover:bg-rose-100 cursor-pointer"
                    >
                      {bi(language, 'Set All Female', 'تحديد الكل أنثى')}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setDefaultScholarship(true);
                        setDraftEntries((prev) =>
                          prev.map((r) => ({ ...r, isScholarship: true }))
                        );
                      }}
                      className="px-2.5 py-1 text-[11px] font-medium text-indigo-800 bg-indigo-50 border border-indigo-200 rounded hover:bg-indigo-100 cursor-pointer"
                    >
                      {bi(language, 'Set All Scholarship', 'تحديد الكل منحة')}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setDefaultScholarship(false);
                        setDraftEntries((prev) =>
                          prev.map((r) => ({ ...r, isScholarship: false }))
                        );
                      }}
                      className="px-2.5 py-1 text-[11px] font-medium text-slate-700 bg-white border border-slate-300 rounded hover:bg-slate-100 cursor-pointer"
                    >
                      {bi(language, 'Set All Fee Paying', 'تحديد الكل يدفع')}
                    </button>
                  </div>
                </div>

                <div className="max-h-72 overflow-y-auto overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 sticky top-0">
                      <tr>
                        <th className="py-2 px-3 w-10">#</th>
                        <th className="py-2 px-3">
                          {bi(language, 'Student Name (English)', 'الاسم بالإنجليزية')}
                        </th>
                        <th className="py-2 px-3">
                          {bi(language, 'Arabic Name (الاسم بالعربي)', 'الاسم بالعربي')}
                        </th>
                        <th className="py-2 px-3">{t(language, 'genderLabel')}</th>
                        <th className="py-2 px-3">
                          {bi(language, 'Fee Space / Scholarship', 'الرسوم / المنحة')}
                        </th>
                        <th className="py-2 px-3 text-right w-10"></th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200">
                      {draftEntries.map((row, idx) => (
                        <tr key={row.draftId} className="hover:bg-slate-50/70">
                          <td className="py-2 px-3 font-mono text-slate-400">{idx + 1}</td>
                          <td className="py-1.5 px-3">
                            <input
                              type="text"
                              maxLength={120}
                              value={row.fullName}
                              onChange={(e) => {
                                const val = e.target.value;
                                setDraftEntries((prev) =>
                                  prev.map((item) => {
                                    if (item.draftId !== row.draftId) return item;
                                    const nextAr = item.manualArabic
                                      ? item.fullNameArabic
                                      : transliterateEnglishToArabic(val);
                                    return {
                                      ...item,
                                      fullName: val,
                                      fullNameArabic: nextAr,
                                      manualEnglish: Boolean(val.trim()),
                                    };
                                  })
                                );
                              }}
                              placeholder="English Name"
                              className="w-full px-2.5 py-1 text-xs border border-slate-200 rounded bg-white"
                            />
                          </td>
                          <td className="py-1.5 px-3">
                            <input
                              type="text"
                              dir="rtl"
                              maxLength={120}
                              value={row.fullNameArabic}
                              onChange={(e) => {
                                const val = e.target.value;
                                setDraftEntries((prev) =>
                                  prev.map((item) => {
                                    if (item.draftId !== row.draftId) return item;
                                    const nextEn = item.manualEnglish
                                      ? item.fullName
                                      : transliterateArabicToEnglish(val);
                                    return {
                                      ...item,
                                      fullNameArabic: val,
                                      fullName: nextEn,
                                      manualArabic: Boolean(val.trim()),
                                    };
                                  })
                                );
                              }}
                              placeholder="الاسم بالعربي"
                              className="w-full px-2.5 py-1 text-xs font-arabic border border-slate-200 rounded bg-white"
                            />
                          </td>
                          <td className="py-1.5 px-3 whitespace-nowrap">
                            <div className="inline-flex items-center p-0.5 bg-slate-100 rounded-md border border-slate-200">
                              <button
                                type="button"
                                onClick={() =>
                                  setDraftEntries((prev) =>
                                    prev
                                      .map((item) =>
                                        item.draftId === row.draftId
                                          ? {
                                              ...item,
                                              gender: (item.gender === 'Male' ? '' : 'Male') as
                                                | StudentGender
                                                | '',
                                            }
                                          : item
                                      )
                                      .sort(compareStudentsMaleFirst)
                                  )
                                }
                                className={`px-2 py-0.5 text-[11px] font-semibold rounded cursor-pointer ${
                                  row.gender === 'Male'
                                    ? 'bg-sky-700 text-white'
                                    : 'text-slate-600 hover:text-slate-900'
                                }`}
                              >
                                {t(language, 'maleLabel')}
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  setDraftEntries((prev) =>
                                    prev
                                      .map((item) =>
                                        item.draftId === row.draftId
                                          ? {
                                              ...item,
                                              gender: (item.gender === 'Female' ? '' : 'Female') as
                                                | StudentGender
                                                | '',
                                            }
                                          : item
                                      )
                                      .sort(compareStudentsMaleFirst)
                                  )
                                }
                                className={`px-2 py-0.5 text-[11px] font-semibold rounded cursor-pointer ${
                                  row.gender === 'Female'
                                    ? 'bg-rose-700 text-white'
                                    : 'text-slate-600 hover:text-slate-900'
                                }`}
                              >
                                {t(language, 'femaleLabel')}
                              </button>
                            </div>
                          </td>
                          <td className="py-1.5 px-3 whitespace-nowrap">
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() =>
                                  setDraftEntries((prev) =>
                                    prev.map((item) =>
                                      item.draftId === row.draftId
                                        ? { ...item, isScholarship: !item.isScholarship }
                                        : item
                                    )
                                  )
                                }
                                className={`inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold rounded border cursor-pointer ${
                                  row.isScholarship
                                    ? 'bg-indigo-700 text-white border-indigo-700'
                                    : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-100'
                                }`}
                              >
                                <Award className="w-3 h-3" />
                                {row.isScholarship
                                  ? t(language, 'scholarshipLabel')
                                  : t(language, 'feePayingLabel')}
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  setDraftEntries((prev) =>
                                    prev.map((item) =>
                                      item.draftId === row.draftId
                                        ? { ...item, isHostel: !item.isHostel }
                                        : item
                                    )
                                  )
                                }
                                className={`inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold rounded border cursor-pointer ${
                                  row.isHostel
                                    ? 'bg-teal-700 text-white border-teal-700'
                                    : 'bg-white text-slate-700 border-slate-300 hover:border-teal-600 hover:text-teal-700'
                                }`}
                                title={bi(language, 'Add to Hostel Students & Fees', 'إضافة لطلاب السكن')}
                              >
                                <Building2 className="w-3 h-3" />
                                {bi(language, 'Hostel', 'السكن')}
                              </button>
                            </div>
                          </td>
                          <td className="py-1.5 px-3 text-right">
                            <button
                              type="button"
                              onClick={() =>
                                setDraftEntries((prev) =>
                                  prev.filter((item) => item.draftId !== row.draftId)
                                )
                              }
                              className="p-1 text-slate-400 hover:text-red-600 cursor-pointer"
                              title="Remove row"
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="text-xs text-slate-500">
                {bi(
                  language,
                  'Admission numbers (ST001, ST002...) are generated automatically when omitted.',
                  'يتم إنشاء أرقام القيد تلقائياً عند إدخال الأسماء فقط.'
                )}
              </p>
              <button
                type="submit"
                disabled={savingBatch || draftEntries.length === 0}
                className="inline-flex items-center gap-2 px-5 py-2.5 text-xs font-semibold text-white bg-[#0F294A] rounded-lg hover:bg-[#163864] disabled:opacity-50 whitespace-nowrap cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                {savingBatch
                  ? bi(language, 'Saving Students...', 'جاري الحفظ...')
                  : `${t(language, 'saveStudentsBtn')} (${draftEntries.length})`}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* REGISTERED STUDENTS & QUICK MARK PAID / BALANCE CALCULATOR */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 space-y-3">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">
                {t(language, 'registeredStudentsTitle')} ({ledgers.length})
                <span className="ml-2 text-xs font-normal text-slate-500 font-mono tabular-nums">
                  · {t(language, 'maleLabel')}: {genderCounts.male} · {t(language, 'femaleLabel')}:{' '}
                  {genderCounts.female} · {t(language, 'scholarshipLabel')}:{' '}
                  {genderCounts.scholarship} · {bi(language, 'Hostel', 'السكن')}:{' '}
                  {genderCounts.hostel}
                </span>
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                {bi(
                  language,
                  'Click "+ Hostel" beside any name to copy them directly to Hostel Students & Fees while keeping them here, or toggle Scholarship.',
                  'اضغط "+ سكن" بجانب أي اسم لإضافته مباشرة إلى طلاب السكن مع بقائه هنا، أو حوّله إلى قسم المنحة.'
                )}
              </p>
            </div>

            {canRecordPayments && (
              <div className="flex items-center gap-2 text-xs">
                <span className="text-slate-500 whitespace-nowrap">
                  {bi(language, 'Quick Method:', 'طريقة الدفع:')}
                </span>
                <select
                  value={rowMethod}
                  onChange={(e) => setRowMethod(e.target.value as PaymentMethod)}
                  className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                >
                  {Object.values(PaymentMethod).map((m) => (
                    <option key={m} value={m}>
                      {m}
                    </option>
                  ))}
                </select>
                <select
                  value={selectedTerm}
                  onChange={(e) => {
                    const next = e.target.value as TermName;
                    setSelectedTerm(next);
                    void setActiveTerm(next);
                  }}
                  className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                >
                  {Object.values(TermName).map((tm) => (
                    <option key={tm} value={tm}>
                      {tm}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <div className="relative flex-1 min-w-[220px] max-w-sm">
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
              className="px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg text-slate-700"
            >
              <option value="">{t(language, 'allClasses')}</option>
              {classOptions.map((c) => (
                <option key={c.value} value={c.value}>
                  {c.label}
                </option>
              ))}
            </select>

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
                    ? t(language, 'all')
                    : g === 'Male'
                      ? t(language, 'maleLabel')
                      : t(language, 'femaleLabel')}
                </button>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-1 p-1 bg-indigo-50 border border-indigo-200 rounded-lg">
              {(['ALL', 'FEE_PAYING', 'SCHOLARSHIP', 'HOSTEL'] as const).map((space) => (
                <button
                  key={space}
                  type="button"
                  onClick={() => setFeeSpaceFilter(space)}
                  className={`px-2.5 py-1 text-xs font-semibold rounded-md cursor-pointer whitespace-nowrap ${
                    feeSpaceFilter === space
                      ? space === 'SCHOLARSHIP'
                        ? 'bg-indigo-700 text-white shadow-sm'
                        : space === 'HOSTEL'
                          ? 'bg-teal-700 text-white shadow-sm'
                          : 'bg-white text-slate-900 shadow-sm'
                      : 'text-indigo-900/75 hover:text-indigo-950'
                  }`}
                >
                  {space === 'ALL'
                    ? t(language, 'all')
                    : space === 'FEE_PAYING'
                      ? t(language, 'feePayingLabel')
                      : space === 'SCHOLARSHIP'
                        ? `${t(language, 'scholarshipLabel')} (${totalScholarshipCount})`
                        : `${bi(language, 'Hostel', 'السكن')} (${totalHostelCount})`}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
              {(['ALL', 'Active', 'Inactive'] as const).map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setStatusFilter(st)}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md cursor-pointer ${
                    statusFilter === st ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
                  }`}
                >
                  {st === 'ALL'
                    ? t(language, 'all')
                    : st === 'Active'
                      ? t(language, 'active')
                      : t(language, 'inactive')}
                </button>
              ))}
            </div>
          </div>
        </div>

        {canManageStudents && unlistedStudents.length > 0 && (
          <div className="px-6 py-3 bg-amber-50 border-b border-amber-200 flex flex-wrap items-center justify-between gap-3 text-xs text-amber-900">
            <span>
              {bi(
                language,
                `${unlistedStudents.length} student(s) currently have a removed or unlisted class.`,
                `يوجد ${unlistedStudents.length} طالب مسجلين في فصل محذوف أو غير مضاف حالياً.`
              )}
            </span>
            <div className="flex flex-wrap items-center gap-2">
              {selectedClassName && (
                <button
                  type="button"
                  onClick={async () => {
                    try {
                      const uniqueOldClasses = Array.from(
                        new Set(unlistedStudents.map((s) => s.className))
                      );
                      let moved = 0;
                      for (const oldCls of uniqueOldClasses) {
                        moved += await reassignStudentsClass(oldCls, selectedClassName);
                      }
                      setBannerMessage(
                        bi(
                          language,
                          `Moved ${moved} student(s) to ${formatClassLabel(selectedClassName, schoolClasses, language)}.`,
                          `تم نقل ${moved} طالب إلى ${formatClassLabel(selectedClassName, schoolClasses, language)}.`
                        )
                      );
                    } catch (err) {
                      setFormError(
                        err instanceof Error ? err.message : 'Unable to move students.'
                      );
                    }
                  }}
                  className="px-3 py-1.5 text-xs font-semibold text-[#0F294A] bg-white border border-amber-300 rounded-lg hover:bg-amber-100 whitespace-nowrap cursor-pointer"
                >
                  {bi(
                    language,
                    `Move to ${formatClassLabel(selectedClassName, schoolClasses, language)}`,
                    `نقل إلى ${formatClassLabel(selectedClassName, schoolClasses, language)}`
                  )}
                </button>
              )}
              {canManageSettings && (
                <button
                  type="button"
                  onClick={async () => {
                    try {
                      const count = await deleteUnlistedStudents();
                      setBannerMessage(
                        bi(
                          language,
                          `Permanently deleted ${count} student(s) from unlisted/removed classes.`,
                          `تم حذف ${count} طالب من الفصول المحذوفة نهائياً.`
                        )
                      );
                    } catch (err) {
                      setFormError(
                        err instanceof Error ? err.message : 'Unable to delete students.'
                      );
                    }
                  }}
                  className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-white bg-red-700 rounded-lg hover:bg-red-800 whitespace-nowrap cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  {bi(language, 'Delete Permanently', 'حذف نهائي')}
                </button>
              )}
            </div>
          </div>
        )}

        {jssCompStats.totalCount > 0 && (
          <div className="px-6 py-3.5 bg-teal-50/70 border-b border-teal-200 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5 text-xs">
              <div>
                <span className="font-semibold text-teal-950">
                  {bi(
                    language,
                    'JSS 1 & JSS 2 Computer Fee (₦2,000 / student):',
                    'حساب رسوم الحاسوب (JSS 1 & JSS 2):'
                  )}
                </span>{' '}
                <span className="font-mono font-bold text-teal-800">
                  {jssCompStats.paidCount} / {jssCompStats.totalCount}{' '}
                  {bi(language, 'paid', 'مدفوع')}
                </span>
              </div>
              <div className="font-mono tabular-nums text-slate-700">
                {bi(language, 'Collected:', 'المحصل:')}{' '}
                <strong className="text-emerald-700">
                  {formatCurrency(jssCompStats.collected, currency)}
                </strong>{' '}
                <span className="text-slate-400">
                  / {formatCurrency(jssCompStats.expected, currency)}
                </span>
              </div>
              <div className="font-mono tabular-nums text-slate-700">
                {bi(language, 'Pending:', 'المتبقي:')}{' '}
                <strong className="text-amber-700">
                  {formatCurrency(jssCompStats.pendingComp, currency)}
                </strong>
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
                          `تحديد رسوم الحاسوب مدفوعة (${jssCompStats.unpaidCompCount})`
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
                              `Confirm Mark All JSS 1 & 2 Paid (${jssCompStats.unpaidAnyCount})`,
                              `تأكيد دفع كل طلاب JSS 1 & 2 (${jssCompStats.unpaidAnyCount})`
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

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
              <tr>
                <th className="py-3 px-4 font-medium">
                  {bi(language, 'Student Name (English)', 'اسم الطالب (إنجليزي)')}
                </th>
                <th className="py-3 px-4 font-medium">
                  {bi(language, 'Arabic Name (الاسم بالعربي)', 'الاسم بالعربي')}
                </th>
                <th className="py-3 px-4 font-medium">
                  {bi(language, 'Hostel Space', 'قسم السكن')}
                </th>
                <th className="py-3 px-4 font-medium">{t(language, 'genderLabel')}</th>
                <th className="py-3 px-4 font-medium">
                  {bi(language, 'Scholarship Space', 'قسم المنحة')}
                </th>
                {canRecordPayments && (
                  <th className="py-3 px-4 font-medium">
                    {bi(language, 'Mark / Enter Amount Paid', 'تحديد الدفع / إدخال المبلغ')}
                  </th>
                )}
                <th className="py-3 px-4 font-medium">{bi(language, 'Status', 'الحالة')}</th>
                <th className="py-3 px-4 font-medium text-right">{t(language, 'expectedFee')}</th>
                <th className="py-3 px-4 font-medium text-right">
                  {bi(language, 'Computer Fee', 'رسوم الحاسوب')}
                </th>
                <th className="py-3 px-4 font-medium text-right">{t(language, 'paidLabel')}</th>
                <th className="py-3 px-4 font-medium text-right">{t(language, 'balanceLabel')}</th>
                <th className="py-3 px-4 font-medium">{bi(language, 'Adm No.', 'رقم القيد')}</th>
                <th className="py-3 px-4 font-medium">{bi(language, 'Class', 'الفصل')}</th>
                <th className="py-3 px-4 font-medium text-right">
                  {bi(language, 'Actions', 'إجراءات')}
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {ledgers.length === 0 ? (
                <tr>
                  <td colSpan={canRecordPayments ? 14 : 13} className="py-10 text-center text-slate-500">
                    {bi(
                      language,
                      'No students match your current filter. Add students above or switch filter tabs.',
                      'لا يوجد طلاب مطابقون للبحث الحالي.'
                    )}
                  </td>
                </tr>
              ) : (
                ledgers.map((l) => {
                  const isBusy = processingStudentId === l.student.id;
                  const isHostelBusy = hostelBusyId === l.student.id;
                  const hostelMatch = findHostelMatch(l.student);
                  const isScholarship = l.status === StudentFeeStatus.SCHOLARSHIP;
                  const isPaidFull = l.status === StudentFeeStatus.PAID;
                  const bilingual = ensureBilingualStudentNames(
                    l.student.fullName,
                    l.student.fullNameArabic || ''
                  );
                  return (
                    <tr
                      key={l.student.id}
                      className={isScholarship ? 'bg-indigo-50/30 hover:bg-indigo-50/60' : 'hover:bg-slate-50'}
                    >
                      <td className="py-3 px-4">
                        <button
                          type="button"
                          onClick={() => onSelectStudentHistory(l.student)}
                          className="font-semibold text-[#0F294A] hover:underline text-left cursor-pointer"
                        >
                          {bilingual.fullName}
                        </button>
                      </td>
                      <td className="py-3 px-4 font-arabic text-slate-800" dir="rtl">
                        {bilingual.fullNameArabic || '—'}
                      </td>

                      {/* Per-Student Hostel Space Column (Column 3 — Always visible without scrolling) */}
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
                                ✓ {bi(language, 'In Hostel · Open', 'في السكن')}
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
                              'Move/copy student to Hostel Students & Fees (₦25,000 hostel fee)',
                              'إضافة الطالب إلى طلاب السكن ورسومه (25,000)'
                            )}
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold rounded-md border bg-white text-teal-800 border-teal-300 hover:border-teal-700 hover:bg-teal-50 disabled:opacity-50 whitespace-nowrap cursor-pointer"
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

                      <td className="py-3 px-4 whitespace-nowrap">
                        {l.student.gender === 'Male' ? (
                          <span className="font-medium text-sky-700">
                            {t(language, 'maleLabel')}
                          </span>
                        ) : l.student.gender === 'Female' ? (
                          <span className="font-medium text-rose-700">
                            {t(language, 'femaleLabel')}
                          </span>
                        ) : (
                          <span className="text-slate-400">—</span>
                        )}
                      </td>

                      {/* Per-Student Scholarship Space Column */}
                      <td className="py-2.5 px-4 whitespace-nowrap">
                        {canManageStudents ? (
                          <button
                            type="button"
                            onClick={async () => {
                              try {
                                await toggleStudentScholarship(
                                  l.student.id,
                                  !isScholarship,
                                  l.student.scholarshipNote || ''
                                );
                              } catch (err) {
                                setFormError(
                                  err instanceof Error
                                    ? err.message
                                    : 'Unable to update scholarship status.'
                                );
                              }
                            }}
                            title={
                              isScholarship
                                ? bi(language, 'Click to switch back to Fee Paying', 'انقر للتحويل إلى طالب يدفع الرسوم')
                                : bi(language, 'Click to place on Scholarship (Not Paying)', 'انقر لإضافة الطالب للمنحة الدراسية')
                            }
                            className={`inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold rounded-md border cursor-pointer whitespace-nowrap ${
                              isScholarship
                                ? 'bg-indigo-700 text-white border-indigo-700 hover:bg-indigo-800'
                                : 'bg-white text-slate-600 border-slate-300 hover:border-indigo-400 hover:text-indigo-700'
                            }`}
                          >
                            <Award className="w-3 h-3" />
                            {isScholarship
                              ? t(language, 'scholarshipLabel')
                              : bi(language, 'Fee Paying', 'يدفع الرسوم')}
                          </button>
                        ) : (
                          <span
                            className={`inline-flex items-center gap-1 text-[11px] font-semibold ${
                              isScholarship ? 'text-indigo-700' : 'text-slate-600'
                            }`}
                          >
                            {isScholarship && <Award className="w-3 h-3" />}
                            {isScholarship ? t(language, 'scholarshipLabel') : t(language, 'feePayingLabel')}
                          </span>
                        )}
                      </td>

                      {canRecordPayments && (
                        <td className="py-2.5 px-4 whitespace-nowrap">
                          {isScholarship ? (
                            <div className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-indigo-700">
                              <Award className="w-3.5 h-3.5 shrink-0" />
                              <span>{t(language, 'scholarshipExemptLabel')}</span>
                              {l.student.scholarshipNote && (
                                <span className="font-normal text-indigo-600/80">
                                  ({l.student.scholarshipNote})
                                </span>
                              )}
                            </div>
                          ) : isPaidFull ? (
                            <div className="inline-flex items-center gap-2 whitespace-nowrap">
                              <span className="inline-flex items-center gap-1 text-emerald-700 font-semibold">
                                <Check className="w-3.5 h-3.5" />
                                {t(language, 'fullyPaid')}
                              </span>
                              {onOpenReceipt && l.payments[0] && (
                                <button
                                  type="button"
                                  onClick={() => onOpenReceipt(l.payments[0])}
                                  className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-medium text-[#0F294A] border border-slate-300 rounded hover:bg-slate-100 cursor-pointer"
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
                                disabled={isBusy || l.student.status !== 'Active'}
                                onClick={() => handleMarkPaidClick(l)}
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
                                    handleInlinePartialPay(l);
                                  }
                                }}
                                placeholder={t(language, 'amountPaidInput')}
                                className="w-24 px-2 py-1 text-xs font-mono border border-slate-300 rounded bg-white"
                              />
                              <button
                                type="button"
                                disabled={isBusy || !rowAmounts[l.student.id]}
                                onClick={() => handleInlinePartialPay(l)}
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
                              : isPaidFull
                                ? 'text-emerald-700'
                                : l.status === StudentFeeStatus.PARTIAL
                                  ? 'text-amber-700'
                                  : 'text-red-600'
                          }`}
                        >
                          {isScholarship
                            ? t(language, 'scholarshipLabel')
                            : isPaidFull
                              ? t(language, 'fullyPaid')
                              : l.status === StudentFeeStatus.PARTIAL
                                ? t(language, 'partiallyPaid')
                                : t(language, 'unpaid')}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-700">
                        {isScholarship ? (
                          <span className="text-indigo-700 font-sans text-[11px] font-medium">
                            {bi(language, 'Exempt', 'معفى')}
                          </span>
                        ) : (
                          <div>
                            <div>{formatCurrency(l.totalExpected, currency)}</div>
                            {l.isHostelStudent ? (
                              <div className="text-[10px] font-sans text-teal-700">
                                {l.expectedComputerFees > 0
                                  ? bi(
                                      language,
                                      'Comp, Exam & PTA · Hostel fee separate',
                                      'الحاسوب والامتحان والآباء · السكن منفصل'
                                    )
                                  : bi(
                                      language,
                                      'Exam & PTA only · Hostel fee separate',
                                      'الامتحان والآباء فقط · رسوم السكن منفصلة'
                                    )}
                              </div>
                            ) : l.expectedComputerFees > 0 ? (
                              <div className="text-[10px] font-sans text-teal-700">
                                {bi(
                                  language,
                                  `Incl. Comp ${formatCurrency(l.expectedComputerFees, currency)}`,
                                  `شامل الحاسوب ${formatCurrency(l.expectedComputerFees, currency)}`
                                )}
                              </div>
                            ) : null}
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums whitespace-nowrap">
                        {isScholarship ? (
                          <span className="text-slate-400">—</span>
                        ) : l.expectedComputerFees > 0 || isJss1Or2ClassName(l.student.className) ? (
                          (() => {
                            const targetComp =
                              l.expectedComputerFees > 0 ? l.expectedComputerFees : 2000;
                            const compDone = l.paidComputerFees >= targetComp;
                            return compDone ? (
                              <span className="inline-flex items-center gap-1 text-teal-800 font-semibold">
                                ✓ {formatCurrency(l.paidComputerFees, currency)}
                              </span>
                            ) : (
                              <div className="inline-flex items-center gap-1.5">
                                <span className="text-amber-700 font-semibold">
                                  {formatCurrency(l.paidComputerFees, currency)} /{' '}
                                  {formatCurrency(targetComp, currency)}
                                </span>
                                {canRecordPayments && l.student.status === 'Active' && (
                                  <button
                                    type="button"
                                    disabled={isBusy}
                                    onClick={() => void handleMarkComputerPaid(l)}
                                    className="px-2 py-0.5 text-[10px] font-semibold text-white bg-teal-700 rounded hover:bg-teal-800 disabled:opacity-50 cursor-pointer"
                                    title={bi(
                                      language,
                                      'Mark Computer Fee (₦2,000) paid',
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
                          <span className="text-slate-400">—</span>
                        )}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold text-emerald-700">
                        {formatCurrency(l.totalPaid, currency)}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold">
                        {isScholarship ? (
                          <span className="text-indigo-700">0</span>
                        ) : isPaidFull ? (
                          <span className="text-emerald-700">0</span>
                        ) : (
                          <span className="text-amber-700">
                            {formatCurrency(l.balance, currency)}
                          </span>
                        )}
                      </td>
                      <td className="py-3 px-4 font-mono text-slate-600">
                        {l.student.admissionNumber}
                      </td>
                      <td className="py-3 px-4 text-slate-700" dir="auto">
                        {formatSavedClassLabel(
                          l.student.className,
                          schoolClasses,
                          language,
                          bi(language, 'Unassigned', 'غير محدد')
                        )}
                      </td>

                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => onSelectStudentHistory(l.student)}
                            className="p-1.5 text-slate-500 hover:text-[#0F294A] rounded cursor-pointer"
                            title="History"
                          >
                            <History className="w-3.5 h-3.5" />
                          </button>
                          {canRecordPayments && (
                            <button
                              type="button"
                              onClick={() => onRecordPayment(l.student.id)}
                              className="px-2 py-1 text-[11px] font-medium text-slate-700 border border-slate-300 rounded hover:bg-slate-100 cursor-pointer"
                            >
                              +
                            </button>
                          )}
                          {canManageStudents && (
                            <button
                              type="button"
                              onClick={() => openEditModal(l.student)}
                              className="p-1.5 text-slate-500 hover:text-slate-900 rounded cursor-pointer"
                              title="Edit"
                            >
                              <Edit2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                          {canManageSettings && (
                            <button
                              type="button"
                              onClick={async () => {
                                try {
                                  await deleteStudent(l.student.id);
                                  setBannerMessage(
                                    bi(
                                      language,
                                      `Removed ${l.student.fullName} along with all their payments and hostel records.`,
                                      `تم حذف ${l.student.fullName} مع جميع مدفوعاته وسجلات السكن بالكامل.`
                                    )
                                  );
                                } catch (err) {
                                  setFormError(
                                    err instanceof Error
                                      ? err.message
                                      : 'Unable to remove student and payments.'
                                  );
                                }
                              }}
                              className="p-1.5 text-slate-400 hover:text-red-600 rounded cursor-pointer"
                              title={bi(
                                language,
                                'Delete student, all payments & hostel records',
                                'حذف الطالب وجميع مدفوعاته وسجلات السكن'
                              )}
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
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
                `No fee schedule is set yet for "${formatSavedClassLabel(feePromptLedger.student.className, schoolClasses, language, 'this class')}". Enter the full term fee once to save it and mark ${feePromptLedger.student.fullName} as Fully Paid.`,
                `لم يتم تحديد رسوم للفصل "${formatSavedClassLabel(feePromptLedger.student.className, schoolClasses, language, 'هذا الفصل')}" بعد. أدخل إجمالي رسوم الفصل لحفظها وتحديد ${feePromptLedger.student.fullName} كمدفوع بالكامل.`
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
                onClick={() => handleMarkPaidClick(feePromptLedger, Number(feePromptAmount))}
                className="px-4 py-2 text-xs font-semibold text-white bg-emerald-700 rounded-lg hover:bg-emerald-800 cursor-pointer"
              >
                {t(language, 'markPaid')}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Edit Single Student Modal */}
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
              <div className="flex items-center gap-2.5 min-w-0">
                <button
                  type="button"
                  onClick={() => setEditingStudent(null)}
                  className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-[#0F294A] bg-slate-100 border border-slate-300 rounded-lg hover:bg-slate-200 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  {bi(language, 'Back', 'رجوع')}
                </button>
                <h3 className="text-base font-semibold text-slate-900 truncate">
                  {bi(language, 'Edit Student Profile', 'تعديل بيانات الطالب')}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setEditingStudent(null)}
                className="p-1.5 text-slate-400 hover:text-slate-700 rounded cursor-pointer shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveEdit} className="p-6 space-y-4">
              {editError && (
                <div className="p-3 text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg">
                  {editError}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    {bi(language, 'Student Name (English)', 'اسم الطالب (إنجليزي)')}
                  </label>
                  <input
                    type="text"
                    dir="auto"
                    maxLength={120}
                    required
                    value={editFullName}
                    onChange={(e) => {
                      const val = e.target.value;
                      setEditFullName(val);
                      if (!editArManual) {
                        setEditFullNameArabic(transliterateEnglishToArabic(val));
                      }
                    }}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    {bi(language, 'Arabic Name (الاسم بالعربي)', 'الاسم بالعربي')}
                  </label>
                  <input
                    type="text"
                    dir="rtl"
                    maxLength={120}
                    value={editFullNameArabic}
                    onChange={(e) => {
                      setEditFullNameArabic(e.target.value);
                      setEditArManual(Boolean(e.target.value.trim()));
                    }}
                    placeholder="الاسم بالعربي"
                    className="w-full px-3 py-2 text-sm font-arabic border border-slate-300 rounded-lg"
                  />
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    {t(language, 'genderLabel')}
                  </label>
                  <select
                    value={editGender}
                    onChange={(e) => setEditGender(e.target.value as StudentGender | '')}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="">{bi(language, 'Not set', 'غير محدد')}</option>
                    <option value="Male">{t(language, 'maleLabel')}</option>
                    <option value="Female">{t(language, 'femaleLabel')}</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    {bi(language, 'Admission Number', 'رقم القيد')}
                  </label>
                  <input
                    type="text"
                    maxLength={40}
                    required
                    value={editAdmissionNumber}
                    onChange={(e) => setEditAdmissionNumber(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    {t(language, 'selectOrAddClass')}
                  </label>
                  <select
                    value={editClassName}
                    onChange={(e) => setEditClassName(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                  >
                    {classOptions.map((c) => (
                      <option key={c.value} value={c.value}>
                        {c.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    {bi(language, 'Guardian Name', 'اسم ولي الأمر')}
                  </label>
                  <input
                    type="text"
                    dir="auto"
                    maxLength={120}
                    required
                    value={editGuardianName}
                    onChange={(e) => setEditGuardianName(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    {bi(language, 'Guardian Phone', 'هاتف ولي الأمر')}
                  </label>
                  <input
                    type="tel"
                    maxLength={32}
                    value={editGuardianPhone}
                    onChange={(e) => setEditGuardianPhone(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    {t(language, 'academicSessionLabel')}
                  </label>
                  <select
                    required
                    value={editSessionId}
                    onChange={(e) => setEditSessionId(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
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
                    {bi(language, 'Status', 'الحالة')}
                  </label>
                  <select
                    value={editStatus}
                    onChange={(e) => setEditStatus(e.target.value as StudentStatus)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="Active">{t(language, 'active')}</option>
                    <option value="Inactive">{t(language, 'inactive')}</option>
                  </select>
                </div>
              </div>

              <div className="p-3.5 bg-indigo-50/70 border border-indigo-200 rounded-xl space-y-2.5">
                <label className="flex items-center gap-2.5 text-xs font-semibold text-indigo-950 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={editIsScholarship}
                    onChange={(e) => setEditIsScholarship(e.target.checked)}
                    className="rounded border-indigo-300 text-indigo-700"
                  />
                  <Award className="w-4 h-4 text-indigo-700 shrink-0" />
                  <span>
                    {bi(
                      language,
                      'On Scholarship (Not paying school fees / Fee Exempt)',
                      'في قسم المنحة الدراسية (لا يدفع الرسوم المدرسية)'
                    )}
                  </span>
                </label>
                {editIsScholarship && (
                  <div>
                    <label className="block text-[11px] font-medium text-indigo-900 mb-1">
                      {bi(language, 'Scholarship Sponsor / Reason (Optional)', 'ملاحظة أو جهة المنحة (اختياري)')}
                    </label>
                    <input
                      type="text"
                      maxLength={160}
                      value={editScholarshipNote}
                      onChange={(e) => setEditScholarshipNote(e.target.value)}
                      placeholder={bi(language, 'e.g. Full Merit Scholarship, Orphan Grant', 'مثال: منحة كاملة / كفالة')}
                      className="w-full px-3 py-1.5 text-xs bg-white border border-indigo-200 rounded-lg"
                    />
                  </div>
                )}
              </div>

              <div className="flex justify-end gap-3 pt-4 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => setEditingStudent(null)}
                  className="px-4 py-2 text-xs font-medium text-slate-700 border border-slate-300 rounded-lg cursor-pointer"
                >
                  {t(language, 'cancel')}
                </button>
                <button
                  type="submit"
                  disabled={editSubmitting}
                  className="px-4 py-2 text-xs font-semibold text-white bg-[#0F294A] rounded-lg hover:bg-[#163864] cursor-pointer"
                >
                  {editSubmitting ? '...' : t(language, 'save')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
