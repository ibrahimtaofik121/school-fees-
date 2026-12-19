export const VALIDATION_LIMITS = {
  idPattern: /^[a-zA-Z0-9_-]+$/,
  admissionNumberPattern: /^[a-zA-Z0-9_/-]+$/,
  datePattern: /^\d{4}-\d{2}-\d{2}$/,
  monthPattern: /^\d{4}-\d{2}$/,
  schoolNameMax: 120,
  schoolNameArabicMax: 160,
  mottoMax: 160,
  addressMax: 200,
  phoneMax: 40,
  emailMax: 120,
  currencySymbolMax: 8,
  displayNameMax: 100,
  sessionNameMax: 40,
  fullNameMax: 120,
  admissionNumberMax: 40,
  classNameMax: 80,
  classArabicMax: 80,
  hostelWingMax: 80,
  guardianNameMax: 120,
  guardianPhoneMax: 32,
  scholarshipNoteMax: 160,
  referenceNumberMax: 64,
  refKeyMax: 80,
  receiptNumberMax: 64,
  notesMax: 300,
  reasonMax: 200,
  categoryNameMax: 80,
  categoryDescMax: 200,
  expenseTitleMax: 120,
  expenseDescMax: 400,
  vendorNameMax: 120,
  attachmentNameMax: 160,
  attachmentRefMax: 200,
  auditSummaryMax: 300,
  notificationTitleMax: 120,
  notificationMsgMax: 300,
} as const;

export function sanitizeId(input: string): string {
  return input
    .trim()
    .replace(/[^a-zA-Z0-9_-]/g, '_')
    .slice(0, 120);
}

export function normalizeRefKey(referenceNumber: string): string {
  const cleaned = referenceNumber
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9_-]/g, '_');
  return `REF_${cleaned}`.slice(0, VALIDATION_LIMITS.refKeyMax);
}

export function clampString(value: string, maxLen: number): string {
  return value.trim().slice(0, maxLen);
}

export function generateReceiptNumber(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  const rand = Math.random().toString(36).slice(2, 7).toUpperCase();
  return `RCP-${y}${m}${d}-${rand}`;
}

export function generateReferenceNumber(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const rand = Math.random().toString(36).slice(2, 8).toUpperCase();
  return `TXN-${y}${m}-${rand}`;
}

export function generateEntityId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 9);
  const ts = Date.now().toString(36);
  return `${prefix}_${ts}_${rand}`.replace(/[^a-zA-Z0-9_-]/g, '_');
}
