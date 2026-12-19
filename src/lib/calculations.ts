import {
  ExpenseFeeBucket,
  ExpenseRecord,
  FeeCategory,
  FeeStructure,
  HostelFeeStructure,
  HostelLedgerSummary,
  HostelPaymentRecord,
  HostelStudent,
  PaymentRecord,
  PaymentStatus,
  Student,
  StudentFeeStatus,
  StudentLedgerSummary,
  TermName,
} from '@/src/types/finance';

export function isSavedSchoolClass(
  className: string,
  customClasses: { name: string; nameArabic?: string }[]
): boolean {
  const needle = (className || '').trim().toLowerCase();
  if (!needle) return false;
  return customClasses.some(
    (c) =>
      c.name.trim().toLowerCase() === needle ||
      (c.nameArabic && c.nameArabic.trim().toLowerCase() === needle)
  );
}

export function compareStudentsMaleFirst(
  a: { fullName?: string; gender?: string },
  b: { fullName?: string; gender?: string }
): number {
  const rank = (g?: string) => (g === 'Male' ? 0 : g === 'Female' ? 1 : 2);
  const diff = rank(a.gender) - rank(b.gender);
  if (diff !== 0) return diff;
  return (a.fullName || '').localeCompare(b.fullName || '', undefined, { sensitivity: 'base' });
}

export function formatClassLabel(
  className: string,
  customClasses: { name: string; nameArabic?: string }[],
  lang: 'en' | 'ar' | 'both' = 'both'
): string {
  const needle = (className || '').trim().toLowerCase();
  const match = customClasses.find(
    (c) =>
      c.name.trim().toLowerCase() === needle ||
      (c.nameArabic && c.nameArabic.trim().toLowerCase() === needle)
  );
  if (!match) return className;
  if (match.nameArabic && match.nameArabic !== match.name) {
    return lang === 'ar'
      ? `${match.nameArabic} · ${match.name}`
      : `${match.name} · ${match.nameArabic}`;
  }
  return match.name;
}

export function formatSavedClassLabel(
  className: string,
  customClasses: { name: string; nameArabic?: string }[],
  lang: 'en' | 'ar' | 'both' = 'both',
  fallback = '—'
): string {
  if (!isSavedSchoolClass(className, customClasses)) {
    return fallback;
  }
  return formatClassLabel(className, customClasses, lang);
}

export function normalizeNarrationText(text: string): string {
  return text
    .toLowerCase()
    .replace(/[\u064B-\u065F\u0670]/g, '') // strip Arabic diacritics
    .replace(/[أإآ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/[^a-z0-9\u0600-\u06FF\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function formatStudentDisplayName(
  student: Pick<Student, 'fullName' | 'fullNameArabic'>,
  lang: 'en' | 'ar' | 'both' = 'both'
): { primary: string; secondary?: string } {
  const en = student.fullName?.trim() || '';
  const ar = student.fullNameArabic?.trim() || '';
  if (!ar || ar === en) {
    return { primary: en || ar };
  }
  if (lang === 'ar') {
    return { primary: ar, secondary: en };
  }
  if (lang === 'en') {
    return { primary: en, secondary: ar };
  }
  return { primary: en, secondary: ar };
}

export function matchStudentFromNarration(
  narration: string,
  students: Student[]
): { student: Student | null; confidence: 'exact' | 'partial' | 'none' } {
  const normNarration = normalizeNarrationText(narration);
  if (!normNarration) return { student: null, confidence: 'none' };

  // 1. Check admission number exact token
  for (const s of students) {
    const adm = s.admissionNumber.trim().toLowerCase();
    if (adm.length >= 3 && normNarration.includes(adm)) {
      return { student: s, confidence: 'exact' };
    }
  }

  // 2. Check full student name substring (English or Arabic)
  for (const s of students) {
    const candidates = [s.fullName, s.fullNameArabic].filter(Boolean) as string[];
    for (const candidate of candidates) {
      const normName = normalizeNarrationText(candidate);
      if (normName.length >= 3 && normNarration.includes(normName)) {
        return { student: s, confidence: 'exact' };
      }
    }
  }

  // 3. Score multi-word token overlap (Arabic or English names)
  const narrationTokens = new Set(normNarration.split(' ').filter((w) => w.length >= 2));
  let bestStudent: Student | null = null;
  let bestScore = 0;

  for (const s of students) {
    const candidates = [s.fullName, s.fullNameArabic].filter(Boolean) as string[];
    for (const candidate of candidates) {
      const nameTokens = normalizeNarrationText(candidate)
        .split(' ')
        .filter((w) => w.length >= 2);
      if (nameTokens.length === 0) continue;
      let hits = 0;
      for (const tok of nameTokens) {
        if (narrationTokens.has(tok)) hits += 1;
      }
      const ratio = hits / nameTokens.length;
      if (hits >= 2 && ratio >= 0.6 && ratio > bestScore) {
        bestScore = ratio;
        bestStudent = s;
      } else if (nameTokens.length === 1 && hits === 1 && bestScore < 0.5) {
        bestScore = 0.5;
        bestStudent = s;
      }
    }
  }

  if (bestStudent) {
    return { student: bestStudent, confidence: bestScore >= 0.8 ? 'exact' : 'partial' };
  }
  return { student: null, confidence: 'none' };
}

export const DEFAULT_EXPENSE_CATEGORIES = [
  { name: 'Staff salaries', description: 'Monthly teaching and non-teaching staff payroll' },
  { name: 'Electricity bills', description: 'Grid power tariffs and generator fuel' },
  { name: 'Water bills', description: 'Municipal water supply and borehole maintenance' },
  { name: 'School maintenance', description: 'Routine campus upkeep and grounds care' },
  { name: 'Teaching materials', description: 'Textbooks, lab reagents, chalk, and markers' },
  { name: 'Office supplies', description: 'Stationery, printing paper, and administrative forms' },
  { name: 'Transportation', description: 'School bus fuel, servicing, and official travel' },
  { name: 'Cleaning and sanitation', description: 'Disinfectants, janitorial supplies, and waste disposal' },
  { name: 'Repairs', description: 'Furniture, electrical, plumbing, and building repairs' },
  { name: 'Other miscellaneous expenses', description: 'Approved school sundry and event disbursements' },
];

export const MONTH_NAMES = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

export function formatCurrency(amount: number, symbol = '₦'): string {
  const safeAmount = Number.isFinite(amount) ? amount : 0;
  return `${symbol}${safeAmount.toLocaleString('en-NG', {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  })}`;
}

export function formatMonthLabel(monthStr: string): string {
  if (!/^\d{4}-\d{2}$/.test(monthStr)) return monthStr;
  const [y, m] = monthStr.split('-');
  const idx = Number(m) - 1;
  return `${MONTH_NAMES[idx] || m} ${y}`;
}

export function getWeekStartMonday(dateStr: string): string {
  const parsed = new Date(`${dateStr}T00:00:00Z`);
  if (Number.isNaN(parsed.getTime())) {
    const today = new Date();
    const day = today.getUTCDay() || 7;
    today.setUTCDate(today.getUTCDate() - (day - 1));
    return today.toISOString().slice(0, 10);
  }
  const day = parsed.getUTCDay() || 7; // Mon=1 ... Sun=7
  parsed.setUTCDate(parsed.getUTCDate() - (day - 1));
  return parsed.toISOString().slice(0, 10);
}

export function getWeekEndSunday(weekStartMonday: string): string {
  const parsed = new Date(`${weekStartMonday}T00:00:00Z`);
  if (Number.isNaN(parsed.getTime())) return weekStartMonday;
  parsed.setUTCDate(parsed.getUTCDate() + 6);
  return parsed.toISOString().slice(0, 10);
}

export function shiftWeekMonday(weekStartMonday: string, deltaWeeks: number): string {
  const parsed = new Date(`${weekStartMonday}T00:00:00Z`);
  if (Number.isNaN(parsed.getTime())) return weekStartMonday;
  parsed.setUTCDate(parsed.getUTCDate() + deltaWeeks * 7);
  return parsed.toISOString().slice(0, 10);
}

export function formatWeekRangeLabel(weekStartMonday: string): string {
  const start = new Date(`${weekStartMonday}T00:00:00Z`);
  if (Number.isNaN(start.getTime())) return weekStartMonday;
  const end = new Date(start);
  end.setUTCDate(end.getUTCDate() + 6);
  const fmt = (d: Date) =>
    `${MONTH_NAMES[d.getUTCMonth()]?.slice(0, 3) || ''} ${String(d.getUTCDate()).padStart(2, '0')}`;
  return `${fmt(start)} – ${fmt(end)}, ${end.getUTCFullYear()}`;
}

export function isActivePayment(payment: PaymentRecord): boolean {
  return payment.status !== PaymentStatus.VOIDED;
}

export interface ClassFeePreset {
  canonicalName: string;
  nameArabic: string;
  aliases: string[];
  schoolFeesAmount: number;
  computerFeesAmount: number;
  examFeesAmount: number;
  ptaLevyAmount: number;
}

const WEEKDAY_NAMES_MON_SUN = [
  { full: 'Monday', short: 'Mon', ar: 'الإثنين' },
  { full: 'Tuesday', short: 'Tue', ar: 'الثلاثاء' },
  { full: 'Wednesday', short: 'Wed', ar: 'الأربعاء' },
  { full: 'Thursday', short: 'Thu', ar: 'الخميس' },
  { full: 'Friday', short: 'Fri', ar: 'الجمعة' },
  { full: 'Saturday', short: 'Sat', ar: 'السبت' },
  { full: 'Sunday', short: 'Sun', ar: 'الأحد' },
];

export function getWeekDaysMondayToSunday(weekStartMonday: string): {
  dayIndex: number;
  dayName: string;
  shortName: string;
  dayNameAr: string;
  date: string;
}[] {
  const start = new Date(`${weekStartMonday}T00:00:00Z`);
  if (Number.isNaN(start.getTime())) return [];
  return WEEKDAY_NAMES_MON_SUN.map((d, idx) => {
    const curr = new Date(start);
    curr.setUTCDate(start.getUTCDate() + idx);
    return {
      dayIndex: idx,
      dayName: d.full,
      shortName: d.short,
      dayNameAr: d.ar,
      date: curr.toISOString().slice(0, 10),
    };
  });
}

export function getExpenseFeeBucket(expense: Pick<ExpenseRecord, 'feeBucket'>): ExpenseFeeBucket {
  if (expense.feeBucket === 'Examination Fees' || expense.feeBucket === 'Computer Fee') {
    return expense.feeBucket;
  }
  return 'General';
}

export function getExpenseBucketDisplayName(bucket: ExpenseFeeBucket): string {
  if (bucket === 'Examination Fees') return 'Examination Fees';
  if (bucket === 'Computer Fee') return 'Computer Fee';
  return 'School Fees';
}

export function summarizeExpensesByBucket(expenses: ExpenseRecord[]) {
  let general = 0;
  let examFees = 0;
  let computerFees = 0;
  expenses.forEach((e) => {
    const bucket = getExpenseFeeBucket(e);
    if (bucket === 'Examination Fees') examFees += e.amount;
    else if (bucket === 'Computer Fee') computerFees += e.amount;
    else general += e.amount;
  });
  return {
    general,
    examFees,
    computerFees,
    total: general + examFees + computerFees,
  };
}

export interface BucketWeeklyBreakdown {
  bucket: ExpenseFeeBucket;
  total: number;
  count: number;
  weeks: {
    weekStart: string;
    weekLabel: string;
    total: number;
    entries: ExpenseRecord[];
    itemTotals: ItemizedExpenseSummary[];
  }[];
  itemTotals: ItemizedExpenseSummary[];
}

export function summarizeBucketExpensesWeekly(
  expenses: ExpenseRecord[],
  bucket: ExpenseFeeBucket
): BucketWeeklyBreakdown {
  const scoped = expenses.filter((e) => getExpenseFeeBucket(e) === bucket);
  const byWeek = new Map<string, ExpenseRecord[]>();
  let total = 0;

  scoped.forEach((e) => {
    total += e.amount;
    const ws = getWeekStartMonday(e.expenseDate);
    const list = byWeek.get(ws) || [];
    list.push(e);
    byWeek.set(ws, list);
  });

  const weeks = Array.from(byWeek.entries())
    .sort((a, b) => b[0].localeCompare(a[0]))
    .map(([weekStart, entries]) => ({
      weekStart,
      weekLabel: formatWeekRangeLabel(weekStart),
      total: entries.reduce((s, r) => s + r.amount, 0),
      entries: [...entries].sort((a, b) => b.expenseDate.localeCompare(a.expenseDate)),
      itemTotals: summarizeExpensesByItem(entries),
    }));

  return {
    bucket,
    total,
    count: scoped.length,
    weeks,
    itemTotals: summarizeExpensesByItem(scoped),
  };
}

export function normalizeExpenseItemKey(title: string): string {
  return (title || '').trim().replace(/\s+/g, ' ').toLowerCase();
}

export interface ItemizedExpenseSummary {
  itemKey: string;
  itemName: string;
  count: number;
  total: number;
  weekTotals: Record<string, number>;
}

export function summarizeExpensesByItem(expenses: ExpenseRecord[]): ItemizedExpenseSummary[] {
  const map = new Map<string, ItemizedExpenseSummary>();
  expenses.forEach((e) => {
    const key = normalizeExpenseItemKey(e.title) || 'unnamed';
    const weekStart = getWeekStartMonday(e.expenseDate);
    const existing = map.get(key);
    if (!existing) {
      map.set(key, {
        itemKey: key,
        itemName: e.title.trim() || 'Unnamed Item',
        count: 1,
        total: e.amount,
        weekTotals: { [weekStart]: e.amount },
      });
    } else {
      existing.count += 1;
      existing.total += e.amount;
      existing.weekTotals[weekStart] = (existing.weekTotals[weekStart] || 0) + e.amount;
    }
  });
  return Array.from(map.values()).sort((a, b) => b.total - a.total);
}

export const STANDARD_CLASS_FEE_PRESETS: ClassFeePreset[] = [
  {
    canonicalName: 'KG 1',
    nameArabic: 'الحضانة الأولى',
    aliases: ['kg 1', 'kg1', 'kindergarten 1'],
    schoolFeesAmount: 2700,
    computerFeesAmount: 0,
    examFeesAmount: 1000,
    ptaLevyAmount: 700,
  },
  {
    canonicalName: 'KG 2',
    nameArabic: 'الحضانة الثانية',
    aliases: ['kg 2', 'kg2', 'kindergarten 2'],
    schoolFeesAmount: 2700,
    computerFeesAmount: 0,
    examFeesAmount: 1000,
    ptaLevyAmount: 700,
  },
  {
    canonicalName: 'Stage 1',
    nameArabic: 'المستوى الأول',
    aliases: ['stage 1', 'stage1', 'stg 1', 'stg1'],
    schoolFeesAmount: 2700,
    computerFeesAmount: 0,
    examFeesAmount: 1000,
    ptaLevyAmount: 700,
  },
  {
    canonicalName: 'Stage 2',
    nameArabic: 'المستوى الثاني',
    aliases: ['stage 2', 'stage2', 'stg 2', 'stg2'],
    schoolFeesAmount: 2700,
    computerFeesAmount: 0,
    examFeesAmount: 1000,
    ptaLevyAmount: 700,
  },
  {
    canonicalName: 'Stage 3',
    nameArabic: 'المستوى الثالث',
    aliases: ['stage 3', 'stage3', 'stg 3', 'stg3'],
    schoolFeesAmount: 2700,
    computerFeesAmount: 0,
    examFeesAmount: 1000,
    ptaLevyAmount: 700,
  },
  {
    canonicalName: 'JSS 1',
    nameArabic: 'الصف الأول الإعدادي',
    aliases: [
      'jss 1',
      'jss1',
      'js 1',
      'js1',
      'gs 1',
      'gs1',
      'gss 1',
      'gss1',
      'j s s 1',
      'j s 1',
      'g s 1',
      'g s s 1',
      'jss 1a',
      'jss 1b',
      'js 1a',
      'gs 1a',
      'الصف الاول الاعدادي',
      'أولى إعدادي',
      'اولى اعدادي',
      'الصف الأول المتوسط',
      'الصف الاول المتوسط',
    ],
    schoolFeesAmount: 3700,
    computerFeesAmount: 2000,
    examFeesAmount: 1200,
    ptaLevyAmount: 700,
  },
  {
    canonicalName: 'JSS 2',
    nameArabic: 'الصف الثاني الإعدادي',
    aliases: [
      'jss 2',
      'jss2',
      'js 2',
      'js2',
      'gs 2',
      'gs2',
      'gss 2',
      'gss2',
      'j s s 2',
      'j s 2',
      'g s 2',
      'g s s 2',
      'jss 2a',
      'jss 2b',
      'js 2a',
      'gs 2a',
      'الصف الثاني الاعدادي',
      'ثانية إعدادي',
      'ثانية اعدادي',
      'الصف الثاني المتوسط',
    ],
    schoolFeesAmount: 3700,
    computerFeesAmount: 2000,
    examFeesAmount: 1200,
    ptaLevyAmount: 700,
  },
  {
    canonicalName: 'SS 1',
    nameArabic: 'الصف الأول الثانوي',
    aliases: ['ss 1', 'ss1', 'sss 1', 'sss1'],
    schoolFeesAmount: 4700,
    computerFeesAmount: 0,
    examFeesAmount: 1500,
    ptaLevyAmount: 700,
  },
  {
    canonicalName: 'SS 2',
    nameArabic: 'الصف الثاني الثانوي',
    aliases: ['ss 2', 'ss2', 'sss 2', 'sss2'],
    schoolFeesAmount: 4700,
    computerFeesAmount: 0,
    examFeesAmount: 1500,
    ptaLevyAmount: 700,
  },
];

export const STANDARD_HOSTEL_SCHOOL_FEE = 25000;

export function normalizeClassMatchKey(className: string): string {
  const raw = (className || '')
    .trim()
    .toLowerCase()
    .replace(/[أإآ]/g, 'ا')
    .replace(/[.\-_]+/g, ' ')
    .replace(/\s+/g, ' ');
  if (!raw) return '';
  for (const preset of STANDARD_CLASS_FEE_PRESETS) {
    const canon = preset.canonicalName.toLowerCase();
    const ar = preset.nameArabic.trim().toLowerCase().replace(/[أإآ]/g, 'ا');
    if (
      raw === canon ||
      raw === ar ||
      preset.aliases.some((al) => al.replace(/[أإآ]/g, 'ا') === raw)
    ) {
      return canon;
    }
  }
  return raw;
}

export function isJss1Or2ClassName(className: string): boolean {
  const key = normalizeClassMatchKey(className);
  return key === 'jss 1' || key === 'jss 2';
}

export function getFeeStructureForStudent(
  feeStructures: FeeStructure[],
  className: string,
  sessionId: string,
  term: TermName | 'ALL'
): { school: number; computer: number; exam: number; pta: number; total: number } {
  const targetKey = normalizeClassMatchKey(className);
  const rawNeedle = (className || '').trim().toLowerCase();
  if (!targetKey) return { school: 0, computer: 0, exam: 0, pta: 0, total: 0 };

  const candidates = feeStructures.filter(
    (fs) =>
      normalizeClassMatchKey(fs.className) === targetKey &&
      (!sessionId || fs.academicSessionId === sessionId) &&
      (term === 'ALL' || fs.term === term)
  );

  // Deduplicate by (sessionId, term) preferring exact className match, so duplicate fee docs never double totalExpected
  const byTermSession = new Map<string, FeeStructure>();
  for (const fs of candidates) {
    const bucketKey = `${fs.academicSessionId}__${fs.term}`;
    const existing = byTermSession.get(bucketKey);
    if (!existing) {
      byTermSession.set(bucketKey, fs);
    } else if (
      fs.className.trim().toLowerCase() === rawNeedle &&
      existing.className.trim().toLowerCase() !== rawNeedle
    ) {
      byTermSession.set(bucketKey, fs);
    }
  }

  return Array.from(byTermSession.values()).reduce(
    (acc, fs) => {
      const school = Number(fs.schoolFeesAmount) || 0;
      const computer = Number(fs.computerFeesAmount) || 0;
      const exam = Number(fs.examFeesAmount) || 0;
      const pta = Number(fs.ptaLevyAmount) || 0;
      return {
        school: acc.school + school,
        computer: acc.computer + computer,
        exam: acc.exam + exam,
        pta: acc.pta + pta,
        total: acc.total + school + computer + exam + pta,
      };
    },
    { school: 0, computer: 0, exam: 0, pta: 0, total: 0 }
  );
}

export function findMatchingHostelStudent(
  student: Pick<Student, 'admissionNumber' | 'fullName'>,
  hostelStudents: HostelStudent[]
): HostelStudent | undefined {
  const adm = (student.admissionNumber || '').trim().toLowerCase();
  const name = (student.fullName || '').trim().toLowerCase();
  if (adm) {
    const byAdm = hostelStudents.find((hs) => hs.admissionNumber.trim().toLowerCase() === adm);
    if (byAdm) return byAdm;
  }
  if (name) {
    return hostelStudents.find((hs) => hs.fullName.trim().toLowerCase() === name);
  }
  return undefined;
}

function resolveSingleTermHostelStructure(
  hostelFeeStructures: HostelFeeStructure[],
  hostelWing: string | undefined,
  sessionId: string,
  term: TermName
): HostelFeeStructure | undefined {
  const scoped = hostelFeeStructures.filter(
    (hfs) => (!sessionId || hfs.academicSessionId === sessionId) && hfs.term === term
  );
  if (scoped.length === 0) return undefined;
  const wingNeedle = (hostelWing || '').trim().toLowerCase();
  if (wingNeedle) {
    const exactWing = scoped.find(
      (hfs) => hfs.hostelWing.trim().toLowerCase() === wingNeedle
    );
    if (exactWing) return exactWing;
  }
  const defaultSchedule = scoped.find((hfs) => {
    const w = hfs.hostelWing.trim().toLowerCase();
    return w === 'all hostel students' || w === 'all' || w === 'default' || w === '';
  });
  return defaultSchedule || scoped[0];
}

export function getHostelFeeStructureForStudent(
  hostelFeeStructures: HostelFeeStructure[],
  hostelWing: string | undefined,
  sessionId: string,
  term: TermName | 'ALL'
): { hostelSchoolFees: number; exam: number; pta: number; total: number } {
  if (hostelFeeStructures.length === 0) {
    return { hostelSchoolFees: 0, exam: 0, pta: 0, total: 0 };
  }
  const terms =
    term === 'ALL' ? [TermName.FIRST, TermName.SECOND, TermName.THIRD] : [term];
  return terms.reduce(
    (acc, tm) => {
      const match = resolveSingleTermHostelStructure(
        hostelFeeStructures,
        hostelWing,
        sessionId,
        tm
      );
      if (!match) return acc;
      return {
        hostelSchoolFees: acc.hostelSchoolFees + (Number(match.hostelSchoolFeesAmount) || 0),
        exam: acc.exam + (Number(match.examFeesAmount) || 0),
        pta: acc.pta + (Number(match.ptaLevyAmount) || 0),
        total:
          acc.total +
          (Number(match.hostelSchoolFeesAmount) || 0) +
          (Number(match.examFeesAmount) || 0) +
          (Number(match.ptaLevyAmount) || 0),
      };
    },
    { hostelSchoolFees: 0, exam: 0, pta: 0, total: 0 }
  );
}

/**
 * Computes each student's cumulative fee ledger for a selected session and term (or all terms).
 * Hostel students are excluded from General School Fees (which are calculated separately in Hostel Fees),
 * while keeping Computer Fee (for JSS 1 & JSS 2), Exam Fee, and PTA Levy added to the general totals.
 */
export function buildStudentLedgers(params: {
  students: Student[];
  feeStructures: FeeStructure[];
  payments: PaymentRecord[];
  sessionId: string;
  term: TermName | 'ALL';
  monthFilter?: string; // optional YYYY-MM
  hostelStudents?: HostelStudent[];
  hostelFeeStructures?: HostelFeeStructure[];
}): StudentLedgerSummary[] {
  const {
    students,
    feeStructures,
    payments,
    sessionId,
    term,
    monthFilter,
    hostelStudents,
    hostelFeeStructures,
  } = params;

  const activePayments = payments.filter(isActivePayment);

  return students.map((student) => {
    const effectiveSessionId = sessionId || student.academicSessionId;
    const expected = getFeeStructureForStudent(
      feeStructures,
      student.className,
      effectiveSessionId,
      term
    );

    const hostelMatch = hostelStudents
      ? findMatchingHostelStudent(student, hostelStudents)
      : undefined;
    const isHostel = Boolean(hostelMatch);
    const hostelSchedule =
      isHostel && hostelFeeStructures
        ? getHostelFeeStructureForStudent(
            hostelFeeStructures,
            hostelMatch?.hostelWing,
            effectiveSessionId,
            term
          )
        : { hostelSchoolFees: 0, exam: 0, pta: 0, total: 0 };

    const studentCumulativePayments = activePayments.filter(
      (p) =>
        p.studentId === student.id &&
        (!effectiveSessionId || p.academicSessionId === effectiveSessionId) &&
        (term === 'ALL' || p.term === term)
    );

    const periodPayments = monthFilter
      ? studentCumulativePayments.filter((p) => p.paymentMonth === monthFilter)
      : studentCumulativePayments;

    const sumByCat = (list: PaymentRecord[], cat: FeeCategory) =>
      list.filter((p) => p.feeCategory === cat).reduce((s, p) => s + p.amountPaid, 0);

    const paidSchoolFees = sumByCat(periodPayments, FeeCategory.SCHOOL_FEES);
    const paidComputerFees = sumByCat(periodPayments, FeeCategory.COMPUTER_FEES);
    const paidExamFees = sumByCat(periodPayments, FeeCategory.EXAM_FEES);
    const paidPtaLevy = sumByCat(periodPayments, FeeCategory.PTA_LEVY);
    const totalPaidInView = isHostel
      ? paidComputerFees + paidExamFees + paidPtaLevy
      : paidSchoolFees + paidComputerFees + paidExamFees + paidPtaLevy;

    const isScholarship = Boolean(student.isScholarship);
    const effectiveSchool = isScholarship || isHostel ? 0 : expected.school;
    const effectiveComputer = isScholarship ? 0 : expected.computer;
    const rawExam = expected.exam > 0 ? expected.exam : hostelSchedule.exam;
    const rawPta = expected.pta > 0 ? expected.pta : hostelSchedule.pta;
    const effectiveExam = isScholarship ? 0 : rawExam;
    const effectivePta = isScholarship ? 0 : rawPta;
    const effectiveTotal = effectiveSchool + effectiveComputer + effectiveExam + effectivePta;

    const cumulativePaid = isHostel
      ? sumByCat(studentCumulativePayments, FeeCategory.COMPUTER_FEES) +
        sumByCat(studentCumulativePayments, FeeCategory.EXAM_FEES) +
        sumByCat(studentCumulativePayments, FeeCategory.PTA_LEVY)
      : studentCumulativePayments.reduce((s, p) => s + p.amountPaid, 0);
    const balance = isScholarship
      ? 0
      : Math.max(0, Math.round((effectiveTotal - cumulativePaid) * 100) / 100);

    let status = StudentFeeStatus.UNPAID;
    if (isScholarship) {
      status = StudentFeeStatus.SCHOLARSHIP;
    } else if (effectiveTotal > 0 && cumulativePaid + 0.01 >= effectiveTotal) {
      status = StudentFeeStatus.PAID;
    } else if (cumulativePaid > 0) {
      status = StudentFeeStatus.PARTIAL;
    } else if (effectiveTotal === 0 && cumulativePaid === 0) {
      status = StudentFeeStatus.UNPAID;
    }

    return {
      student,
      expectedSchoolFees: effectiveSchool,
      expectedComputerFees: effectiveComputer,
      expectedExamFees: effectiveExam,
      expectedPtaLevy: effectivePta,
      totalExpected: effectiveTotal,
      paidSchoolFees,
      paidComputerFees,
      paidExamFees,
      paidPtaLevy,
      totalPaid: totalPaidInView,
      balance,
      status,
      payments: studentCumulativePayments,
      isHostelStudent: isHostel,
    };
  });
}

export function summarizeLedgersByCategory(ledgers: StudentLedgerSummary[]) {
  const sumCatPayments = (payments: PaymentRecord[], cat: FeeCategory) =>
    payments.filter((p) => p.feeCategory === cat).reduce((s, p) => s + p.amountPaid, 0);

  return ledgers.reduce(
    (acc, l) => {
      const cumSchool = sumCatPayments(l.payments, FeeCategory.SCHOOL_FEES);
      const cumComputer = sumCatPayments(l.payments, FeeCategory.COMPUTER_FEES);
      const cumExam = sumCatPayments(l.payments, FeeCategory.EXAM_FEES);
      const cumPta = sumCatPayments(l.payments, FeeCategory.PTA_LEVY);

      const isSch = l.status === StudentFeeStatus.SCHOLARSHIP;

      acc.schoolFees.expected += l.expectedSchoolFees;
      acc.schoolFees.paidInView += l.isHostelStudent ? 0 : l.paidSchoolFees;
      acc.schoolFees.paidCumulative += l.isHostelStudent ? 0 : cumSchool;
      acc.schoolFees.balance += isSch || l.isHostelStudent ? 0 : Math.max(0, l.expectedSchoolFees - cumSchool);

      acc.computerFees.expected += l.expectedComputerFees;
      acc.computerFees.paidInView += l.paidComputerFees;
      acc.computerFees.paidCumulative += cumComputer;
      acc.computerFees.balance += isSch ? 0 : Math.max(0, l.expectedComputerFees - cumComputer);

      acc.examFees.expected += l.expectedExamFees;
      acc.examFees.paidInView += l.paidExamFees;
      acc.examFees.paidCumulative += cumExam;
      acc.examFees.balance += isSch ? 0 : Math.max(0, l.expectedExamFees - cumExam);

      acc.ptaLevy.expected += l.expectedPtaLevy;
      acc.ptaLevy.paidInView += l.paidPtaLevy;
      acc.ptaLevy.paidCumulative += cumPta;
      acc.ptaLevy.balance += isSch ? 0 : Math.max(0, l.expectedPtaLevy - cumPta);

      return acc;
    },
    {
      schoolFees: { expected: 0, paidInView: 0, paidCumulative: 0, balance: 0 },
      computerFees: { expected: 0, paidInView: 0, paidCumulative: 0, balance: 0 },
      examFees: { expected: 0, paidInView: 0, paidCumulative: 0, balance: 0 },
      ptaLevy: { expected: 0, paidInView: 0, paidCumulative: 0, balance: 0 },
    }
  );
}

export function buildHostelLedgers(params: {
  hostelStudents: HostelStudent[];
  hostelPayments: HostelPaymentRecord[];
  hostelFeeStructures?: HostelFeeStructure[];
  sessionId: string;
  term: TermName | 'ALL';
}): HostelLedgerSummary[] {
  const { hostelStudents, hostelPayments, hostelFeeStructures = [], sessionId, term } = params;
  const activePayments = hostelPayments.filter((p) => p.status !== PaymentStatus.VOIDED);

  return [...hostelStudents].sort(compareStudentsMaleFirst).map((student) => {
    const effectiveSessionId = sessionId || student.academicSessionId;
    const customFee = Math.max(0, Number(student.hostelFeeAmount) || 0);
    const structureExpected = getHostelFeeStructureForStudent(
      hostelFeeStructures,
      student.hostelWing,
      effectiveSessionId,
      term
    ).hostelSchoolFees;

    const usesStructure = customFee === 0 && structureExpected > 0;
    const expectedFee = customFee > 0 ? customFee : structureExpected;

    const matchingPayments = activePayments.filter(
      (p) =>
        p.hostelStudentId === student.id &&
        (!effectiveSessionId || p.academicSessionId === effectiveSessionId) &&
        (term === 'ALL' || p.term === term)
    );
    const totalPaid = matchingPayments.reduce((s, p) => s + p.amountPaid, 0);
    const balance = Math.max(0, expectedFee - totalPaid);

    let status = StudentFeeStatus.UNPAID;
    if (expectedFee > 0 && totalPaid >= expectedFee) {
      status = StudentFeeStatus.PAID;
    } else if (totalPaid > 0) {
      status = StudentFeeStatus.PARTIAL;
    }

    return {
      student,
      expectedFee,
      usesStructure,
      totalPaid,
      balance,
      status,
      payments: matchingPayments,
    };
  });
}

export function summarizePaymentsByCategory(payments: PaymentRecord[]) {
  const valid = payments.filter(isActivePayment);
  const schoolFees = valid
    .filter((p) => p.feeCategory === FeeCategory.SCHOOL_FEES)
    .reduce((s, p) => s + p.amountPaid, 0);
  const computerFees = valid
    .filter((p) => p.feeCategory === FeeCategory.COMPUTER_FEES)
    .reduce((s, p) => s + p.amountPaid, 0);
  const examFees = valid
    .filter((p) => p.feeCategory === FeeCategory.EXAM_FEES)
    .reduce((s, p) => s + p.amountPaid, 0);
  const ptaLevy = valid
    .filter((p) => p.feeCategory === FeeCategory.PTA_LEVY)
    .reduce((s, p) => s + p.amountPaid, 0);
  const totalRevenue = schoolFees + computerFees + examFees + ptaLevy;
  return { schoolFees, computerFees, examFees, ptaLevy, totalRevenue };
}

export function summarizeMonthlySeries(
  payments: PaymentRecord[],
  expenses: ExpenseRecord[],
  year: number
) {
  const validPayments = payments.filter((p) => isActivePayment(p) && p.paymentYear === year);
  const yearExpenses = expenses.filter((e) => e.expenseYear === year);

  return MONTH_NAMES.map((name, idx) => {
    const monthCode = `${year}-${String(idx + 1).padStart(2, '0')}`;
    const monthPayments = validPayments.filter((p) => p.paymentMonth === monthCode);
    const monthExpenses = yearExpenses.filter((e) => e.expenseMonth === monthCode);
    const { schoolFees, computerFees, examFees, ptaLevy, totalRevenue } =
      summarizePaymentsByCategory(monthPayments);
    const totalExpense = monthExpenses.reduce((s, e) => s + e.amount, 0);
    return {
      month: name.slice(0, 3),
      fullMonth: `${name} ${year}`,
      monthCode,
      schoolFees,
      computerFees,
      examFees,
      ptaLevy,
      income: totalRevenue,
      expenses: totalExpense,
      net: totalRevenue - totalExpense,
    };
  });
}
