export enum UserRole {
  SUPER_ADMIN = 'super_admin',
  ACCOUNTANT = 'accountant',
  ADMINISTRATOR = 'administrator',
  VIEWER = 'viewer',
}

export enum TermName {
  FIRST = 'First Term',
  SECOND = 'Second Term',
  THIRD = 'Third Term',
}

export enum FeeCategory {
  SCHOOL_FEES = 'School Fees',
  COMPUTER_FEES = 'Computer Fee',
  EXAM_FEES = 'Examination Fees',
  PTA_LEVY = 'PTA Levy',
}

export enum PaymentMethod {
  CASH = 'Cash',
  BANK_TRANSFER = 'Bank Transfer',
  POS = 'POS',
  MONIEPOINT = 'Moniepoint',
  CHEQUE = 'Cheque',
  ONLINE = 'Online',
}

export enum PaymentStatus {
  RECORDED = 'Recorded',
  CORRECTED = 'Corrected',
  VOIDED = 'Voided',
}

export enum StudentFeeStatus {
  PAID = 'Fully Paid',
  PARTIAL = 'Partially Paid',
  UNPAID = 'Unpaid',
  SCHOLARSHIP = 'Scholarship',
}

export type StudentStatus = 'Active' | 'Inactive';
export type StudentGender = 'Male' | 'Female';

export type NotificationType =
  | 'outstanding_fees'
  | 'payment_completed'
  | 'new_payment'
  | 'new_expense'
  | 'monthly_summary';

export interface SchoolSettings {
  id: string;
  schoolName: string;
  schoolNameArabic?: string;
  motto: string;
  address: string;
  phone: string;
  email: string;
  currencySymbol: string;
  activeSessionId: string;
  activeTerm: TermName;
  updatedBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface UserProfile {
  uid: string;
  email: string;
  displayName: string;
  role: UserRole;
  status: 'active' | 'disabled';
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface AcademicSession {
  id: string;
  name: string;
  startYear: number;
  endYear: number;
  isActive: boolean;
  terms: TermName[];
  createdBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface SchoolClass {
  id: string;
  name: string;
  nameArabic?: string;
  displayOrder: number;
  createdBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface Student {
  id: string;
  fullName: string;
  fullNameArabic?: string;
  gender?: StudentGender | '';
  admissionNumber: string;
  className: string;
  guardianName: string;
  guardianPhone?: string;
  academicSessionId: string;
  academicSessionName: string;
  status: StudentStatus;
  isScholarship?: boolean;
  scholarshipNote?: string;
  createdBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface FeeStructure {
  id: string;
  className: string;
  term: TermName;
  academicSessionId: string;
  academicSessionName: string;
  schoolFeesAmount: number;
  computerFeesAmount?: number;
  examFeesAmount: number;
  ptaLevyAmount: number;
  totalExpected: number;
  updatedBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface PaymentRecord {
  id: string;
  studentId: string;
  studentName: string;
  admissionNumber: string;
  className: string;
  academicSessionId: string;
  academicSessionName: string;
  term: TermName;
  feeCategory: FeeCategory;
  amountPaid: number;
  paymentDate: string;
  paymentMonth: string;
  paymentYear: number;
  paymentMethod: PaymentMethod;
  referenceNumber: string;
  refKey: string;
  receiptNumber: string;
  notes: string;
  status: PaymentStatus;
  correctionReason: string;
  recordedByUid: string;
  recordedByName: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface ExpenseCategory {
  id: string;
  name: string;
  description: string;
  isDefault: boolean;
  createdBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type ExpenseFeeBucket = 'General' | 'Examination Fees' | 'Computer Fee';

export interface ExpenseRecord {
  id: string;
  title: string;
  categoryId: string;
  categoryName: string;
  description: string;
  amount: number;
  expenseDate: string;
  expenseMonth: string;
  expenseYear: number;
  academicSessionId: string;
  term: TermName;
  paymentMethod: PaymentMethod;
  feeBucket?: ExpenseFeeBucket;
  vendorName: string;
  attachmentName: string;
  attachmentReference: string;
  recordedByUid: string;
  recordedByName: string;
  editReason: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface AuditLogRecord {
  id: string;
  action: string;
  entityType: string;
  entityId: string;
  summary: string;
  performedByUid: string;
  performedByName: string;
  performedByRole: string;
  createdAt?: unknown;
}

export interface NotificationRecord {
  id: string;
  type: NotificationType;
  title: string;
  message: string;
  relatedEntityId: string;
  isRead: boolean;
  createdByUid: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface StudentLedgerSummary {
  student: Student;
  expectedSchoolFees: number;
  expectedComputerFees: number;
  expectedExamFees: number;
  expectedPtaLevy: number;
  totalExpected: number;
  paidSchoolFees: number;
  paidComputerFees: number;
  paidExamFees: number;
  paidPtaLevy: number;
  totalPaid: number;
  balance: number;
  status: StudentFeeStatus;
  payments: PaymentRecord[];
  isHostelStudent?: boolean;
}

export interface HostelStudent {
  id: string;
  fullName: string;
  fullNameArabic?: string;
  gender?: StudentGender | '';
  admissionNumber: string;
  className?: string;
  hostelWing?: string;
  guardianName: string;
  guardianPhone?: string;
  academicSessionId: string;
  academicSessionName: string;
  hostelFeeAmount: number;
  status: StudentStatus;
  createdBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface HostelPaymentRecord {
  id: string;
  hostelStudentId: string;
  studentName: string;
  admissionNumber: string;
  hostelWing: string;
  academicSessionId: string;
  academicSessionName: string;
  term: TermName;
  amountPaid: number;
  paymentDate: string;
  paymentMonth: string;
  paymentYear: number;
  paymentMethod: PaymentMethod;
  referenceNumber: string;
  receiptNumber: string;
  notes: string;
  status: PaymentStatus;
  correctionReason: string;
  recordedByUid: string;
  recordedByName: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface HostelLedgerSummary {
  student: HostelStudent;
  expectedFee: number;
  usesStructure?: boolean;
  totalPaid: number;
  balance: number;
  status: StudentFeeStatus;
  payments: HostelPaymentRecord[];
}

export interface HostelFeeStructure {
  id: string;
  hostelWing: string;
  term: TermName;
  academicSessionId: string;
  academicSessionName: string;
  hostelSchoolFeesAmount: number;
  examFeesAmount: number;
  ptaLevyAmount: number;
  totalExpected: number;
  updatedBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type AppSection =
  | 'dashboard'
  | 'overview'
  | 'students'
  | 'fee-structures'
  | 'tracking'
  | 'hostel-fees'
  | 'payments'
  | 'monthly-payment-register'
  | 'expenses'
  | 'weekly-expense-register'
  | 'monthly-expense-register'
  | 'reports'
  | 'notifications'
  | 'audit-log'
  | 'settings';
