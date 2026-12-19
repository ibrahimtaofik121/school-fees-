import React, { createContext, useContext, useEffect, useMemo, useRef, useState } from 'react';
import {
  EmailAuthProvider,
  User,
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  reauthenticateWithCredential,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updatePassword,
  updateProfile,
} from 'firebase/auth';
import {
  DocumentReference,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  auth,
  db,
  googleProvider,
  handleFirestoreError,
  OperationType,
} from '@/src/lib/firebase';
import {
  AcademicSession,
  AuditLogRecord,
  ExpenseCategory,
  ExpenseFeeBucket,
  ExpenseRecord,
  FeeCategory,
  FeeStructure,
  HostelFeeStructure,
  HostelPaymentRecord,
  HostelStudent,
  NotificationRecord,
  NotificationType,
  PaymentMethod,
  PaymentRecord,
  PaymentStatus,
  SchoolClass,
  SchoolSettings,
  Student,
  StudentFeeStatus,
  StudentGender,
  StudentLedgerSummary,
  StudentStatus,
  TermName,
  UserProfile,
  UserRole,
} from '@/src/types/finance';
import {
  clampString,
  generateEntityId,
  generateReceiptNumber,
  generateReferenceNumber,
  normalizeRefKey,
  VALIDATION_LIMITS,
} from '@/src/lib/validation';
import {
  compareStudentsMaleFirst,
  DEFAULT_EXPENSE_CATEGORIES,
  findMatchingHostelStudent,
  formatClassLabel,
  getFeeStructureForStudent,
  isActivePayment,
  isJss1Or2ClassName,
  isSavedSchoolClass,
  normalizeClassMatchKey,
  STANDARD_CLASS_FEE_PRESETS,
  STANDARD_HOSTEL_SCHOOL_FEE,
} from '@/src/lib/calculations';
import { AppLanguage } from '@/src/lib/i18n';
import { hasSeededSampleData, removeSampleSchoolData } from '@/src/lib/seeder';
import { ensureBilingualStudentNames } from '@/src/lib/transliterate';

const BOOTSTRAP_SUPER_ADMIN_EMAIL = 'ibrahimtaofik121@gmail.com';

const DEFAULT_SETTINGS: SchoolSettings = {
  id: 'profile',
  schoolName: 'Harmony Academy',
  schoolNameArabic: 'أكاديمية هارموني',
  motto: 'Scientia · Virtus · Integritas',
  address: '14 Heritage Boulevard, Victoria Island',
  phone: '+234 800 427 6669',
  email: 'bursary@harmonyacademy.edu.ng',
  currencySymbol: '₦',
  activeSessionId: '',
  activeTerm: TermName.FIRST,
  updatedBy: '',
};

interface FinanceContextValue {
  authReady: boolean;
  firebaseUser: User | null;
  userProfile: UserProfile | null;
  loadingData: boolean;
  signInWithGoogle: () => Promise<void>;
  signInWithEmail: (email: string, password: string) => Promise<void>;
  registerWithEmail: (displayName: string, email: string, password: string) => Promise<void>;
  sendResetEmail: (email: string) => Promise<void>;
  resendVerificationEmail: () => Promise<void>;
  refreshAuthUser: () => Promise<boolean>;
  changeUserPassword: (currentPassword: string, newPassword: string) => Promise<void>;
  logout: () => Promise<void>;

  language: AppLanguage;
  setLanguage: (lang: AppLanguage) => void;
  setActiveTerm: (term: TermName) => Promise<void>;

  settings: SchoolSettings;
  sessions: AcademicSession[];
  schoolClasses: SchoolClass[];
  classOptions: { value: string; label: string; nameArabic?: string; id?: string }[];
  students: Student[];
  hostelStudents: HostelStudent[];
  hostelPayments: HostelPaymentRecord[];
  hostelFeeStructures: HostelFeeStructure[];
  feeStructures: FeeStructure[];
  payments: PaymentRecord[];
  expenseCategories: ExpenseCategory[];
  expenses: ExpenseRecord[];
  auditLogs: AuditLogRecord[];
  notifications: NotificationRecord[];
  staffUsers: UserProfile[];

  // Role permission helpers
  canManageStudents: boolean;
  canManageHostelStudents: boolean;
  canManageFeeStructures: boolean;
  canRecordPayments: boolean;
  canManageExpenses: boolean;
  canManageSettings: boolean;
  canViewAuditLogs: boolean;
  canViewGuardianPhone: boolean;

  // Actions
  saveSettings: (data: Omit<SchoolSettings, 'id' | 'updatedBy' | 'createdAt' | 'updatedAt'>) => Promise<void>;
  createAcademicSession: (data: { name: string; startYear: number; endYear: number; isActive: boolean }) => Promise<string>;
  activateAcademicSession: (sessionId: string) => Promise<void>;
  createSchoolClass: (data: {
    nameEnglish?: string;
    nameArabic?: string;
    schoolFeesAmount?: number;
    computerFeesAmount?: number;
    examFeesAmount?: number;
    ptaLevyAmount?: number;
    academicSessionId?: string;
    academicSessionName?: string;
    term?: TermName;
  }) => Promise<string>;
  deleteSchoolClass: (classId: string, className?: string) => Promise<void>;
  deleteUnlistedFeeStructures: () => Promise<number>;
  reassignStudentsClass: (fromClassName: string, toClassName: string) => Promise<number>;
  deleteUnlistedStudents: () => Promise<number>;
  registerStudent: (data: {
    fullName: string;
    fullNameArabic?: string;
    gender?: StudentGender | '';
    admissionNumber: string;
    className: string;
    guardianName: string;
    guardianPhone: string;
    academicSessionId: string;
    academicSessionName: string;
    status: StudentStatus;
    isScholarship?: boolean;
    scholarshipNote?: string;
  }) => Promise<string>;
  updateStudent: (
    studentId: string,
    data: {
      fullName: string;
      fullNameArabic?: string;
      gender?: StudentGender | '';
      admissionNumber: string;
      className: string;
      guardianName: string;
      guardianPhone: string;
      academicSessionId: string;
      academicSessionName: string;
      status: StudentStatus;
      isScholarship?: boolean;
      scholarshipNote?: string;
    }
  ) => Promise<void>;
  toggleStudentScholarship: (
    studentId: string,
    isScholarship: boolean,
    scholarshipNote?: string
  ) => Promise<void>;
  deleteStudent: (studentId: string) => Promise<void>;
  bulkRegisterStudents: (params: {
    entries: {
      fullName: string;
      fullNameArabic?: string;
      gender?: StudentGender | '';
      admissionNumber?: string;
      guardianName?: string;
      guardianPhone?: string;
      isScholarship?: boolean;
      scholarshipNote?: string;
      isHostel?: boolean;
    }[];
    className: string;
    academicSessionId: string;
    academicSessionName: string;
    status?: StudentStatus;
  }) => Promise<{ importedCount: number; skippedDuplicates: string[] }>;
  fetchStudentGuardianPhone: (studentId: string) => Promise<string>;

  saveFeeStructure: (data: {
    id?: string;
    className: string;
    term: TermName;
    academicSessionId: string;
    academicSessionName: string;
    schoolFeesAmount: number;
    computerFeesAmount?: number;
    examFeesAmount: number;
    ptaLevyAmount: number;
  }) => Promise<void>;
  applyStandardFeeSchedule: (params: {
    academicSessionId: string;
    academicSessionName: string;
    term: TermName;
    includeHostel?: boolean;
  }) => Promise<{ updatedClasses: number }>;
  deleteFeeStructure: (id: string) => Promise<void>;
  saveHostelFeeStructure: (data: {
    id?: string;
    hostelWing: string;
    term: TermName;
    academicSessionId: string;
    academicSessionName: string;
    hostelSchoolFeesAmount: number;
    examFeesAmount: number;
    ptaLevyAmount: number;
    applyToExistingStudents?: boolean;
  }) => Promise<void>;
  deleteHostelFeeStructure: (id: string) => Promise<void>;

  recordPayment: (data: {
    student: Student;
    academicSessionId: string;
    academicSessionName: string;
    term: TermName;
    feeCategory: FeeCategory;
    amountPaid: number;
    paymentDate: string;
    paymentMethod: PaymentMethod;
    referenceNumber: string;
    notes: string;
    resultingBalanceAfter: number;
  }) => Promise<PaymentRecord>;
  markStudentFullyPaid: (params: {
    ledger: StudentLedgerSummary;
    sessionId: string;
    sessionName: string;
    term: TermName;
    paymentMethod?: PaymentMethod;
    customTotalFee?: number;
  }) => Promise<PaymentRecord>;
  markStudentComputerFeePaid: (params: {
    ledger: StudentLedgerSummary;
    sessionId: string;
    sessionName: string;
    term: TermName;
    paymentMethod?: PaymentMethod;
  }) => Promise<PaymentRecord>;
  settleJssComputerFees: (params: {
    ledgers: StudentLedgerSummary[];
    sessionId: string;
    sessionName: string;
    term: TermName;
    mode: 'COMP_ONLY' | 'ALL_FEES_WITH_COMP';
    paymentMethod?: PaymentMethod;
  }) => Promise<{ updatedCount: number; totalAdded: number }>;
  recordQuickStudentPayment: (params: {
    ledger: StudentLedgerSummary;
    sessionId: string;
    sessionName: string;
    term: TermName;
    amountPaid: number;
    paymentMethod?: PaymentMethod;
    referenceNumber?: string;
    paymentDate?: string;
    notes?: string;
  }) => Promise<{ primaryPayment: PaymentRecord; remainingBalance: number }>;
  correctPayment: (
    payment: PaymentRecord,
    updates: {
      feeCategory: FeeCategory;
      amountPaid: number;
      paymentDate: string;
      paymentMethod: PaymentMethod;
      notes: string;
      status: PaymentStatus;
      correctionReason: string;
    }
  ) => Promise<void>;
  deletePayment: (paymentId: string) => Promise<void>;

  registerHostelStudent: (data: {
    fullName: string;
    fullNameArabic?: string;
    gender?: StudentGender | '';
    admissionNumber?: string;
    className?: string;
    hostelWing?: string;
    guardianName?: string;
    guardianPhone?: string;
    academicSessionId: string;
    academicSessionName: string;
    hostelFeeAmount: number;
    status?: StudentStatus;
  }) => Promise<string>;
  bulkRegisterHostelStudents: (params: {
    entries: {
      fullName: string;
      fullNameArabic?: string;
      gender?: StudentGender | '';
      admissionNumber?: string;
      className?: string;
      hostelWing?: string;
      guardianName?: string;
      guardianPhone?: string;
      hostelFeeAmount?: number;
    }[];
    defaultHostelFeeAmount: number;
    defaultWing?: string;
    academicSessionId: string;
    academicSessionName: string;
  }) => Promise<{ importedCount: number; skippedDuplicates: string[] }>;
  updateHostelStudent: (
    hostelStudentId: string,
    data: {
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
    }
  ) => Promise<void>;
  deleteHostelStudent: (hostelStudentId: string) => Promise<void>;
  recordHostelPayment: (data: {
    student: HostelStudent;
    academicSessionId: string;
    academicSessionName: string;
    term: TermName;
    amountPaid: number;
    paymentDate?: string;
    paymentMethod: PaymentMethod;
    referenceNumber?: string;
    notes?: string;
  }) => Promise<HostelPaymentRecord>;
  correctHostelPayment: (
    payment: HostelPaymentRecord,
    updates: {
      amountPaid: number;
      paymentDate: string;
      paymentMethod: PaymentMethod;
      notes: string;
      status: PaymentStatus;
      correctionReason: string;
    }
  ) => Promise<void>;
  deleteHostelPayment: (paymentId: string) => Promise<void>;

  ensureDefaultExpenseCategories: () => Promise<void>;
  createExpenseCategory: (name: string, description: string) => Promise<string>;
  recordExpense: (data: {
    title: string;
    categoryId: string;
    categoryName: string;
    description: string;
    amount: number;
    expenseDate: string;
    academicSessionId: string;
    term: TermName;
    paymentMethod: PaymentMethod;
    feeBucket?: ExpenseFeeBucket;
    vendorName: string;
    attachmentName: string;
    attachmentReference: string;
  }) => Promise<void>;
  updateExpense: (
    expense: ExpenseRecord,
    updates: {
      title: string;
      categoryId: string;
      categoryName: string;
      description: string;
      amount: number;
      expenseDate: string;
      academicSessionId: string;
      term: TermName;
      paymentMethod: PaymentMethod;
      feeBucket?: ExpenseFeeBucket;
      vendorName: string;
      attachmentName: string;
      attachmentReference: string;
      editReason: string;
    }
  ) => Promise<void>;
  deleteExpense: (expense: ExpenseRecord) => Promise<void>;

  markNotificationRead: (notificationId: string) => Promise<void>;
  createNotification: (data: {
    type: NotificationType;
    title: string;
    message: string;
    relatedEntityId?: string;
  }) => Promise<void>;

  updateUserRole: (uid: string, role: UserRole, status: 'active' | 'disabled') => Promise<void>;
  logAuditAction: (action: string, entityType: string, entityId: string, summary: string) => Promise<void>;
  restoreFromBackup: (payload: Record<string, unknown>) => Promise<void>;
}

const FinanceContext = createContext<FinanceContextValue | null>(null);

export function FinanceProvider({ children }: { children: React.ReactNode }) {
  const [authReady, setAuthReady] = useState(false);
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [userProfile, setUserProfile] = useState<UserProfile | null>(null);
  const [loadingData, setLoadingData] = useState(true);

  const [language, setLanguageState] = useState<AppLanguage>(() => {
    try {
      const saved = localStorage.getItem('school_finance_lang');
      if (saved === 'en' || saved === 'ar' || saved === 'both') return saved;
    } catch {
      // Ignore storage failures
    }
    return 'both';
  });

  function setLanguage(lang: AppLanguage) {
    setLanguageState(lang);
    try {
      localStorage.setItem('school_finance_lang', lang);
    } catch {
      // Ignore storage failures
    }
  }

  const [settings, setSettings] = useState<SchoolSettings>(() => {
    try {
      const savedTerm = localStorage.getItem('school_finance_active_term');
      if (
        savedTerm === TermName.FIRST ||
        savedTerm === TermName.SECOND ||
        savedTerm === TermName.THIRD
      ) {
        return { ...DEFAULT_SETTINGS, activeTerm: savedTerm };
      }
    } catch {
      // Ignore storage failures
    }
    return DEFAULT_SETTINGS;
  });
  const [sessions, setSessions] = useState<AcademicSession[]>([]);
  const [schoolClasses, setSchoolClasses] = useState<SchoolClass[]>([]);
  const [students, setStudents] = useState<Student[]>([]);
  const [hostelStudents, setHostelStudents] = useState<HostelStudent[]>([]);
  const [hostelPayments, setHostelPayments] = useState<HostelPaymentRecord[]>([]);
  const [hostelFeeStructures, setHostelFeeStructures] = useState<HostelFeeStructure[]>([]);
  const [feeStructures, setFeeStructures] = useState<FeeStructure[]>([]);
  const [payments, setPayments] = useState<PaymentRecord[]>([]);
  const [expenseCategories, setExpenseCategories] = useState<ExpenseCategory[]>([]);
  const [expenses, setExpenses] = useState<ExpenseRecord[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLogRecord[]>([]);
  const [notifications, setNotifications] = useState<NotificationRecord[]>([]);
  const [staffUsers, setStaffUsers] = useState<UserProfile[]>([]);
  const [coreReady, setCoreReady] = useState({
    sessions: false,
    classes: false,
    students: false,
    fees: false,
    payments: false,
  });
  const collectionsReady =
    coreReady.sessions &&
    coreReady.classes &&
    coreReady.students &&
    coreReady.fees &&
    coreReady.payments;

  async function syncUserProfile(user: User) {
    const userRef = doc(db, 'users', user.uid);
    try {
      const snap = await getDoc(userRef);
      const isBootstrapped = user.email === BOOTSTRAP_SUPER_ADMIN_EMAIL && user.emailVerified;
      if (!snap.exists()) {
        const initialProfile = {
          uid: user.uid,
          email: clampString(user.email || 'staff@school.edu', VALIDATION_LIMITS.emailMax),
          displayName: clampString(
            user.displayName || user.email?.split('@')[0] || 'Staff Member',
            VALIDATION_LIMITS.displayNameMax
          ),
          role: isBootstrapped ? UserRole.SUPER_ADMIN : UserRole.VIEWER,
          status: 'active' as const,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        };
        await setDoc(userRef, initialProfile);
        setUserProfile({
          ...initialProfile,
          role: initialProfile.role,
        });
      } else {
        const data = snap.data() as UserProfile;
        if (isBootstrapped && data.role !== UserRole.SUPER_ADMIN) {
          await updateDoc(userRef, {
            role: UserRole.SUPER_ADMIN,
            status: 'active',
            updatedAt: serverTimestamp(),
          });
          setUserProfile({ ...data, role: UserRole.SUPER_ADMIN, status: 'active' });
        } else {
          setUserProfile(data);
        }
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.GET, `users/${user.uid}`);
    }
  }

  // 1. Auth & User Profile Readiness Gate
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (user) => {
      setFirebaseUser(user);
      if (!user || !user.emailVerified) {
        setUserProfile(null);
        setAuthReady(true);
        setLoadingData(false);
        return;
      }

      try {
        await syncUserProfile(user);
      } finally {
        setAuthReady(true);
      }
    });
    return unsub;
  }, []);

  // 2. Real-time Firestore Subscriptions (gated on authReady + verified email + active userProfile)
  useEffect(() => {
    if (
      !authReady ||
      !firebaseUser ||
      !firebaseUser.emailVerified ||
      !userProfile ||
      userProfile.status !== 'active'
    ) {
      setCoreReady({
        sessions: false,
        classes: false,
        students: false,
        fees: false,
        payments: false,
      });
      setLoadingData(false);
      return;
    }

    setCoreReady({
      sessions: false,
      classes: false,
      students: false,
      fees: false,
      payments: false,
    });
    setLoadingData(true);
    const unsubscribers: (() => void)[] = [];

    unsubscribers.push(
      onSnapshot(
        query(collection(db, 'schoolSettings'), limit(10)),
        (snap) => {
          let localTermFallback: TermName | null = null;
          try {
            const saved = localStorage.getItem('school_finance_active_term');
            if (
              saved === TermName.FIRST ||
              saved === TermName.SECOND ||
              saved === TermName.THIRD
            ) {
              localTermFallback = saved;
            }
          } catch {
            // Ignore storage errors
          }

          if (!snap.empty) {
            const first = snap.docs[0];
            const remote = first.data() as Omit<SchoolSettings, 'id'>;
            const resolvedTerm = remote.activeTerm || localTermFallback || TermName.FIRST;
            try {
              localStorage.setItem('school_finance_active_term', resolvedTerm);
            } catch {
              // Ignore storage errors
            }
            setSettings({
              id: first.id,
              ...remote,
              activeTerm: resolvedTerm,
            });
          } else {
            setSettings((prev) => ({
              ...DEFAULT_SETTINGS,
              activeTerm: localTermFallback || prev.activeTerm || TermName.FIRST,
            }));
          }
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'schoolSettings')
      )
    );

    unsubscribers.push(
      onSnapshot(
        query(collection(db, 'academicSessions'), orderBy('startYear', 'desc'), limit(20)),
        (snap) => {
          setSessions(
            snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<AcademicSession, 'id'>) }))
          );
          setCoreReady((prev) => (prev.sessions ? prev : { ...prev, sessions: true }));
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'academicSessions')
      )
    );

    unsubscribers.push(
      onSnapshot(
        query(collection(db, 'schoolClasses'), orderBy('displayOrder', 'asc'), limit(100)),
        (snap) => {
          setSchoolClasses(
            snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<SchoolClass, 'id'>) }))
          );
          setCoreReady((prev) => (prev.classes ? prev : { ...prev, classes: true }));
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'schoolClasses')
      )
    );

    unsubscribers.push(
      onSnapshot(
        query(collection(db, 'students'), orderBy('fullName', 'asc'), limit(1500)),
        (snap) => {
          setStudents(
            snap.docs
              .map((d) => ({ id: d.id, ...(d.data() as Omit<Student, 'id'>) }))
              .sort(compareStudentsMaleFirst)
          );
          setCoreReady((prev) => (prev.students ? prev : { ...prev, students: true }));
          setLoadingData(false);
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'students')
      )
    );

    unsubscribers.push(
      onSnapshot(
        query(collection(db, 'feeStructures'), limit(300)),
        (snap) => {
          setFeeStructures(
            snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<FeeStructure, 'id'>) }))
          );
          setCoreReady((prev) => (prev.fees ? prev : { ...prev, fees: true }));
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'feeStructures')
      )
    );

    unsubscribers.push(
      onSnapshot(
        query(collection(db, 'payments'), orderBy('paymentDate', 'desc'), limit(1500)),
        (snap) => {
          setPayments(
            snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<PaymentRecord, 'id'>) }))
          );
          setCoreReady((prev) => (prev.payments ? prev : { ...prev, payments: true }));
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'payments')
      )
    );

    unsubscribers.push(
      onSnapshot(
        query(collection(db, 'hostelStudents'), orderBy('fullName', 'asc'), limit(1500)),
        (snap) => {
          setHostelStudents(
            snap.docs
              .map((d) => ({ id: d.id, ...(d.data() as Omit<HostelStudent, 'id'>) }))
              .sort(compareStudentsMaleFirst)
          );
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'hostelStudents')
      )
    );

    unsubscribers.push(
      onSnapshot(
        query(collection(db, 'hostelPayments'), orderBy('paymentDate', 'desc'), limit(1500)),
        (snap) => {
          setHostelPayments(
            snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<HostelPaymentRecord, 'id'>) }))
          );
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'hostelPayments')
      )
    );

    unsubscribers.push(
      onSnapshot(
        query(collection(db, 'hostelFeeStructures'), limit(100)),
        (snap) => {
          setHostelFeeStructures(
            snap.docs.map((d) => ({
              id: d.id,
              ...(d.data() as Omit<HostelFeeStructure, 'id'>),
            }))
          );
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'hostelFeeStructures')
      )
    );

    unsubscribers.push(
      onSnapshot(
        query(collection(db, 'expenseCategories'), orderBy('name', 'asc'), limit(100)),
        (snap) => {
          setExpenseCategories(
            snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<ExpenseCategory, 'id'>) }))
          );
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'expenseCategories')
      )
    );

    unsubscribers.push(
      onSnapshot(
        query(collection(db, 'expenses'), orderBy('expenseDate', 'desc'), limit(500)),
        (snap) => {
          setExpenses(
            snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<ExpenseRecord, 'id'>) }))
          );
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'expenses')
      )
    );

    unsubscribers.push(
      onSnapshot(
        query(collection(db, 'notifications'), orderBy('createdAt', 'desc'), limit(100)),
        (snap) => {
          setNotifications(
            snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<NotificationRecord, 'id'>) }))
          );
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'notifications')
      )
    );

    if (
      userProfile.role === UserRole.SUPER_ADMIN ||
      userProfile.role === UserRole.ACCOUNTANT ||
      userProfile.role === UserRole.ADMINISTRATOR
    ) {
      unsubscribers.push(
        onSnapshot(
          query(collection(db, 'auditLogs'), orderBy('createdAt', 'desc'), limit(200)),
          (snap) => {
            setAuditLogs(
              snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<AuditLogRecord, 'id'>) }))
            );
          },
          (err) => handleFirestoreError(err, OperationType.LIST, 'auditLogs')
        )
      );
    } else {
      setAuditLogs([]);
    }

    if (userProfile.role === UserRole.SUPER_ADMIN) {
      unsubscribers.push(
        onSnapshot(
          query(collection(db, 'users'), limit(100)),
          (snap) => {
            setStaffUsers(snap.docs.map((d) => d.data() as UserProfile));
          },
          (err) => handleFirestoreError(err, OperationType.LIST, 'users')
        )
      );
    } else {
      setStaffUsers([]);
    }

    return () => {
      unsubscribers.forEach((u) => u());
    };
  }, [authReady, firebaseUser?.uid, userProfile?.role, userProfile?.status]);

  const cleanedSampleRef = useRef(false);
  useEffect(() => {
    if (cleanedSampleRef.current) return;
    if (loadingData || userProfile?.role !== UserRole.SUPER_ADMIN) return;
    if (
      hasSeededSampleData({
        payments,
        students,
        feeStructures,
        expenses,
        notifications,
        auditLogs,
      })
    ) {
      cleanedSampleRef.current = true;
      removeSampleSchoolData().catch((err) => {
        console.error('Unable to clean up sample records:', err);
      });
    }
  }, [
    loadingData,
    userProfile?.role,
    payments,
    students,
    feeStructures,
    expenses,
    notifications,
    auditLogs,
  ]);

  const role = userProfile?.role || UserRole.VIEWER;
  const canManageStudents = role === UserRole.SUPER_ADMIN || role === UserRole.ADMINISTRATOR;
  const canManageHostelStudents =
    role === UserRole.SUPER_ADMIN || role === UserRole.ADMINISTRATOR || role === UserRole.ACCOUNTANT;
  const canManageFeeStructures = role === UserRole.SUPER_ADMIN || role === UserRole.ADMINISTRATOR;
  const canRecordPayments = role === UserRole.SUPER_ADMIN || role === UserRole.ACCOUNTANT;
  const canManageExpenses = role === UserRole.SUPER_ADMIN || role === UserRole.ACCOUNTANT;
  const canManageSettings = role === UserRole.SUPER_ADMIN;
  const canViewAuditLogs =
    role === UserRole.SUPER_ADMIN || role === UserRole.ACCOUNTANT || role === UserRole.ADMINISTRATOR;
  const canViewGuardianPhone =
    role === UserRole.SUPER_ADMIN || role === UserRole.ADMINISTRATOR || role === UserRole.ACCOUNTANT;

  const migratedJssComputerFeeRef = useRef(false);
  useEffect(() => {
    if (migratedJssComputerFeeRef.current) return;
    if (!collectionsReady || loadingData || !firebaseUser || !canManageFeeStructures) return;

    const activeSess =
      sessions.find((s) => s.id === settings.activeSessionId) ||
      sessions.find((s) => s.isActive) ||
      sessions[0];
    const targetTerm = settings.activeTerm || TermName.FIRST;

    const batch = writeBatch(db);
    let ops = 0;

    feeStructures.forEach((fs) => {
      if (!isJss1Or2ClassName(fs.className)) return;

      const rawSchool = Number(fs.schoolFeesAmount) || 0;
      const rawComp = Number(fs.computerFeesAmount) || 0;
      const rawExam = Number(fs.examFeesAmount) || 0;
      const rawPta = Number(fs.ptaLevyAmount) || 0;

      const nextSchool = rawSchool === 5600 || rawSchool === 0 ? 3700 : rawSchool;
      const nextComp = rawComp > 0 ? rawComp : 2000;
      const nextExam = rawExam > 0 ? rawExam : 1200;
      const nextPta = rawPta > 0 ? rawPta : 700;
      const nextTotal = nextSchool + nextComp + nextExam + nextPta;

      if (
        rawSchool !== nextSchool ||
        rawComp !== nextComp ||
        rawExam !== nextExam ||
        rawPta !== nextPta ||
        Number(fs.totalExpected) !== nextTotal
      ) {
        batch.update(doc(db, 'feeStructures', fs.id), {
          schoolFeesAmount: nextSchool,
          computerFeesAmount: nextComp,
          examFeesAmount: nextExam,
          ptaLevyAmount: nextPta,
          totalExpected: nextTotal,
          updatedBy: firebaseUser.uid,
          updatedAt: serverTimestamp(),
        });
        ops += 1;
      }
    });

    if (activeSess) {
      schoolClasses
        .filter((c) => isJss1Or2ClassName(c.name))
        .forEach((cls) => {
          const clsKey = normalizeClassMatchKey(cls.name);
          const exists = feeStructures.some(
            (fs) =>
              fs.academicSessionId === activeSess.id &&
              fs.term === targetTerm &&
              normalizeClassMatchKey(fs.className) === clsKey
          );
          if (!exists) {
            const fsId = generateEntityId('fs');
            batch.set(doc(db, 'feeStructures', fsId), {
              className: clampString(cls.name, VALIDATION_LIMITS.classNameMax),
              term: targetTerm,
              academicSessionId: activeSess.id,
              academicSessionName: clampString(activeSess.name, VALIDATION_LIMITS.sessionNameMax),
              schoolFeesAmount: 3700,
              computerFeesAmount: 2000,
              examFeesAmount: 1200,
              ptaLevyAmount: 700,
              totalExpected: 7600,
              updatedBy: firebaseUser.uid,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
            ops += 1;
          }
        });
    }

    migratedJssComputerFeeRef.current = true;
    if (ops > 0) {
      batch
        .commit()
        .then(() => {
          try {
            localStorage.setItem('school_finance_jss_comp_7600_v2', 'done');
          } catch {
            // Ignore storage errors
          }
        })
        .catch((err) => {
          migratedJssComputerFeeRef.current = false;
          console.error('Unable to migrate JSS 1 / JSS 2 computer fee schedule:', err);
        });
    }
  }, [
    collectionsReady,
    loadingData,
    firebaseUser,
    canManageFeeStructures,
    feeStructures,
    schoolClasses,
    sessions,
    settings.activeSessionId,
    settings.activeTerm,
  ]);

  // One-time reconciliation of existing JSS 1 & JSS 2 payments:
  // 1) Split lump-sum School Fees (> ₦3,700) into School (₦3,700), Computer (₦2,000), Exam (₦1,200), PTA (₦700).
  // 2) For JSS 1 & JSS 2 students who already paid pre-computer fees (>= ₦5,600 day or >= ₦1,900 hostel) with 0 Computer Fee paid, mark Computer Fee (₦2,000) paid.
  const reconciledJssPaymentsRef = useRef(false);
  useEffect(() => {
    if (reconciledJssPaymentsRef.current) return;
    if (!collectionsReady || loadingData || !firebaseUser || !userProfile || !canRecordPayments) return;

    try {
      if (localStorage.getItem('school_finance_jss_comp_reconciled_v3') === 'done') {
        reconciledJssPaymentsRef.current = true;
        return;
      }
    } catch {
      // Ignore storage errors
    }

    const sessionIdSet = new Set(sessions.map((s) => s.id));
    const studentMap = new Map(students.map((s) => [s.id, s]));
    const activeByGroup = new Map<string, PaymentRecord[]>();

    payments.forEach((p) => {
      if (!isActivePayment(p)) return;
      if (!sessionIdSet.has(p.academicSessionId)) return;
      const stu = studentMap.get(p.studentId);
      if (!stu || stu.status !== 'Active' || stu.isScholarship) return;
      if (!isJss1Or2ClassName(stu.className)) return;
      const key = `${p.studentId}__${p.academicSessionId}__${p.term}`;
      const list = activeByGroup.get(key) || [];
      list.push(p);
      activeByGroup.set(key, list);
    });

    if (activeByGroup.size === 0) {
      reconciledJssPaymentsRef.current = true;
      return;
    }

    const batch = writeBatch(db);
    let ops = 0;

    for (const [, groupPayments] of activeByGroup.entries()) {
      if (ops >= 360) break;
      const sample = groupPayments[0];
      const stu = studentMap.get(sample.studentId);
      if (!stu) continue;
      const isHostel = Boolean(findMatchingHostelStudent(stu, hostelStudents));
      const fs = getFeeStructureForStudent(
        feeStructures,
        stu.className,
        sample.academicSessionId,
        sample.term
      );
      const expectedComp = fs.computer > 0 ? fs.computer : 2000;
      const expectedExam = fs.exam > 0 ? fs.exam : 1200;
      const expectedPta = fs.pta > 0 ? fs.pta : 700;

      let compPaid = groupPayments
        .filter((p) => p.feeCategory === FeeCategory.COMPUTER_FEES)
        .reduce((s, p) => s + p.amountPaid, 0);
      let examPaid = groupPayments
        .filter((p) => p.feeCategory === FeeCategory.EXAM_FEES)
        .reduce((s, p) => s + p.amountPaid, 0);
      let ptaPaid = groupPayments
        .filter((p) => p.feeCategory === FeeCategory.PTA_LEVY)
        .reduce((s, p) => s + p.amountPaid, 0);
      let totalPaid = groupPayments.reduce((s, p) => s + p.amountPaid, 0);

      // Step 1: Split lump-sum SCHOOL_FEES payments (> ₦3,700) into separate categories
      for (const p of groupPayments) {
        if (ops >= 360) break;
        if (p.feeCategory !== FeeCategory.SCHOOL_FEES || p.amountPaid <= 3700) continue;

        let surplus = p.amountPaid - 3700;
        const examTake = examPaid === 0 && surplus >= expectedExam ? expectedExam : 0;
        surplus -= examTake;
        const ptaTake = ptaPaid === 0 && surplus >= expectedPta ? expectedPta : 0;
        surplus -= ptaTake;
        const compTake = compPaid === 0 && surplus >= expectedComp ? expectedComp : 0;
        surplus -= compTake;

        const splits: { cat: FeeCategory; amt: number }[] = [];
        if (compTake > 0) splits.push({ cat: FeeCategory.COMPUTER_FEES, amt: compTake });
        if (examTake > 0) splits.push({ cat: FeeCategory.EXAM_FEES, amt: examTake });
        if (ptaTake > 0) splits.push({ cat: FeeCategory.PTA_LEVY, amt: ptaTake });

        if (splits.length === 0) continue;
        const newSchoolAmt = 3700 + surplus;

        batch.update(doc(db, 'payments', p.id), {
          amountPaid: newSchoolAmt,
          paymentDate: p.paymentDate,
          paymentMonth: p.paymentMonth,
          paymentYear: p.paymentYear,
          paymentMethod: p.paymentMethod,
          notes: clampString(
            p.notes || 'Split lump-sum payment across fee categories',
            VALIDATION_LIMITS.notesMax
          ),
          status: PaymentStatus.CORRECTED,
          correctionReason: 'Split JSS lump-sum payment into School, Computer, Exam & PTA',
          updatedAt: serverTimestamp(),
        });
        ops += 1;

        splits.forEach((sp, idx) => {
          const splitId = generateEntityId('pay');
          const refNum = generateReferenceNumber() + `_SP${idx + 1}`;
          const refKey = normalizeRefKey(refNum);
          batch.set(doc(db, 'payments', splitId), {
            studentId: stu.id,
            studentName: clampString(stu.fullName, VALIDATION_LIMITS.fullNameMax),
            admissionNumber: clampString(stu.admissionNumber, VALIDATION_LIMITS.admissionNumberMax),
            className: clampString(stu.className, VALIDATION_LIMITS.classNameMax),
            academicSessionId: sample.academicSessionId,
            academicSessionName: clampString(
              sample.academicSessionName,
              VALIDATION_LIMITS.sessionNameMax
            ),
            term: sample.term,
            feeCategory: sp.cat,
            amountPaid: sp.amt,
            paymentDate: p.paymentDate,
            paymentMonth: p.paymentMonth,
            paymentYear: p.paymentYear,
            paymentMethod: p.paymentMethod,
            referenceNumber: clampString(refNum, VALIDATION_LIMITS.referenceNumberMax),
            refKey,
            receiptNumber: generateReceiptNumber(),
            notes: clampString(
              `Allocated from lump-sum payment (${p.receiptNumber})`,
              VALIDATION_LIMITS.notesMax
            ),
            status: PaymentStatus.RECORDED,
            correctionReason: '',
            recordedByUid: firebaseUser.uid,
            recordedByName: clampString(userProfile.displayName, VALIDATION_LIMITS.displayNameMax),
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
          batch.set(doc(db, 'paymentRefs', refKey), {
            paymentId: splitId,
            referenceNumber: clampString(refNum, VALIDATION_LIMITS.referenceNumberMax),
            recordedByUid: firebaseUser.uid,
            createdAt: serverTimestamp(),
          });
          ops += 2;
        });

        compPaid += compTake;
        examPaid += examTake;
        ptaPaid += ptaTake;
      }

      // Step 2: For paid JSS 1 & JSS 2 students whose pre-computer fees were already settled (>= ₦5,600 day or >= ₦1,900 hostel)
      // and who still have 0 Computer Fee recorded, mark Computer Fee (₦2,000) paid so total shows ₦7,600 Fully Paid.
      const preCompThreshold = isHostel ? 1900 : 5600;
      if (compPaid === 0 && totalPaid + 0.01 >= preCompThreshold && ops < 360) {
        const compId = generateEntityId('pay');
        const refNum = generateReferenceNumber();
        const refKey = normalizeRefKey(refNum);
        const paymentDate = sample.paymentDate || new Date().toISOString().slice(0, 10);
        batch.set(doc(db, 'payments', compId), {
          studentId: stu.id,
          studentName: clampString(stu.fullName, VALIDATION_LIMITS.fullNameMax),
          admissionNumber: clampString(stu.admissionNumber, VALIDATION_LIMITS.admissionNumberMax),
          className: clampString(stu.className, VALIDATION_LIMITS.classNameMax),
          academicSessionId: sample.academicSessionId,
          academicSessionName: clampString(
            sample.academicSessionName,
            VALIDATION_LIMITS.sessionNameMax
          ),
          term: sample.term,
          feeCategory: FeeCategory.COMPUTER_FEES,
          amountPaid: expectedComp,
          paymentDate,
          paymentMonth: paymentDate.slice(0, 7),
          paymentYear: Number(paymentDate.slice(0, 4)),
          paymentMethod: sample.paymentMethod || PaymentMethod.CASH,
          referenceNumber: clampString(refNum, VALIDATION_LIMITS.referenceNumberMax),
          refKey,
          receiptNumber: generateReceiptNumber(),
          notes: 'Computer Fee marked paid (JSS 1 & JSS 2)',
          status: PaymentStatus.RECORDED,
          correctionReason: '',
          recordedByUid: firebaseUser.uid,
          recordedByName: clampString(userProfile.displayName, VALIDATION_LIMITS.displayNameMax),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        batch.set(doc(db, 'paymentRefs', refKey), {
          paymentId: compId,
          referenceNumber: clampString(refNum, VALIDATION_LIMITS.referenceNumberMax),
          recordedByUid: firebaseUser.uid,
          createdAt: serverTimestamp(),
        });
        ops += 2;
        totalPaid += expectedComp;
      }
    }

    reconciledJssPaymentsRef.current = true;
    if (ops > 0) {
      batch
        .commit()
        .then(() => {
          try {
            localStorage.setItem('school_finance_jss_comp_reconciled_v3', 'done');
          } catch {
            // Ignore storage errors
          }
        })
        .catch((err) => {
          reconciledJssPaymentsRef.current = false;
          console.error('Unable to reconcile JSS 1 & JSS 2 computer fee payments:', err);
        });
    } else {
      try {
        localStorage.setItem('school_finance_jss_comp_reconciled_v3', 'done');
      } catch {
        // Ignore storage errors
      }
    }
  }, [
    collectionsReady,
    loadingData,
    firebaseUser,
    userProfile,
    canRecordPayments,
    sessions,
    students,
    hostelStudents,
    feeStructures,
    payments,
  ]);

  const seededKgStageRef = useRef(false);
  useEffect(() => {
    if (seededKgStageRef.current) return;
    if (!collectionsReady || loadingData || !firebaseUser || !canManageFeeStructures) return;
    const activeSess =
      sessions.find((s) => s.id === settings.activeSessionId) ||
      sessions.find((s) => s.isActive) ||
      sessions[0];
    if (!activeSess) return;

    try {
      if (localStorage.getItem('school_finance_kg_stage_v1') === 'done') {
        seededKgStageRef.current = true;
        return;
      }
    } catch {
      // Ignore storage errors
    }

    const targetTerm = settings.activeTerm || TermName.FIRST;
    const targetNames = new Set(['kg 1', 'kg 2', 'stage 1', 'stage 2', 'stage 3']);
    const targetPresets = STANDARD_CLASS_FEE_PRESETS.filter((p) =>
      targetNames.has(p.canonicalName.toLowerCase())
    );

    const batch = writeBatch(db);
    let orderCursor = schoolClasses.length;
    let ops = 0;

    targetPresets.forEach((preset) => {
      const matchedClass = schoolClasses.find((c) => {
        const lower = c.name.trim().toLowerCase();
        const arLower = (c.nameArabic || '').trim().toLowerCase();
        return (
          preset.aliases.includes(lower) ||
          lower === preset.canonicalName.toLowerCase() ||
          arLower === preset.nameArabic.toLowerCase()
        );
      });

      const targetClassName = matchedClass ? matchedClass.name : preset.canonicalName;
      if (!matchedClass) {
        orderCursor += 1;
        const clsId = generateEntityId('cls');
        batch.set(doc(db, 'schoolClasses', clsId), {
          name: preset.canonicalName,
          nameArabic: preset.nameArabic,
          displayOrder: orderCursor,
          createdBy: firebaseUser.uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        ops += 1;
      }

      const existingFs = feeStructures.find(
        (fs) =>
          fs.className.trim().toLowerCase() === targetClassName.trim().toLowerCase() &&
          fs.term === targetTerm &&
          fs.academicSessionId === activeSess.id
      );

      if (!existingFs) {
        const fsId = generateEntityId('fs');
        const totalExpected =
          preset.schoolFeesAmount +
          preset.computerFeesAmount +
          preset.examFeesAmount +
          preset.ptaLevyAmount;
        batch.set(doc(db, 'feeStructures', fsId), {
          className: clampString(targetClassName, VALIDATION_LIMITS.classNameMax),
          term: targetTerm,
          academicSessionId: activeSess.id,
          academicSessionName: clampString(activeSess.name, VALIDATION_LIMITS.sessionNameMax),
          schoolFeesAmount: preset.schoolFeesAmount,
          computerFeesAmount: preset.computerFeesAmount,
          examFeesAmount: preset.examFeesAmount,
          ptaLevyAmount: preset.ptaLevyAmount,
          totalExpected,
          updatedBy: firebaseUser.uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        ops += 1;
      }
    });

    seededKgStageRef.current = true;
    try {
      localStorage.setItem('school_finance_kg_stage_v1', 'done');
    } catch {
      // Ignore storage errors
    }

    if (ops > 0) {
      batch.commit().catch((err) => {
        console.error('Unable to add KG 1-2 & Stage 1-3 classes/fee structures:', err);
      });
    }
  }, [collectionsReady, loadingData, firebaseUser, canManageFeeStructures, sessions, settings.activeSessionId, settings.activeTerm, schoolClasses, feeStructures]);

  const migratedKgStageArabicRef = useRef(false);
  useEffect(() => {
    if (migratedKgStageArabicRef.current) return;
    if (!collectionsReady || loadingData || !firebaseUser || !canManageFeeStructures || schoolClasses.length === 0) return;

    const targetArabicMap: { aliases: string[]; targetArabic: string }[] = [
      { aliases: ['kg 1', 'kg1', 'kindergarten 1'], targetArabic: 'الحضانة الأولى' },
      { aliases: ['kg 2', 'kg2', 'kindergarten 2'], targetArabic: 'الحضانة الثانية' },
      { aliases: ['kg 3', 'kg3', 'kindergarten 3'], targetArabic: 'الحضانة الثالثة' },
      { aliases: ['stage 1', 'stage1'], targetArabic: 'المستوى الأول' },
      { aliases: ['stage 2', 'stage2'], targetArabic: 'المستوى الثاني' },
      { aliases: ['stage 3', 'stage3'], targetArabic: 'المستوى الثالث' },
    ];

    const batch = writeBatch(db);
    let ops = 0;

    schoolClasses.forEach((cls) => {
      const enLower = cls.name.trim().toLowerCase();
      const arTrim = (cls.nameArabic || '').trim();
      const rule = targetArabicMap.find((r) => r.aliases.includes(enLower));
      if (rule && arTrim !== rule.targetArabic) {
        batch.update(doc(db, 'schoolClasses', cls.id), {
          nameArabic: rule.targetArabic,
          updatedAt: serverTimestamp(),
        });
        ops += 1;
      } else if (!rule) {
        // Handle classes saved directly with old Arabic names as their primary name
        if (arTrim === 'الروضة الأولى') {
          batch.update(doc(db, 'schoolClasses', cls.id), {
            nameArabic: 'الحضانة الأولى',
            updatedAt: serverTimestamp(),
          });
          ops += 1;
        } else if (arTrim === 'الروضة الثانية') {
          batch.update(doc(db, 'schoolClasses', cls.id), {
            nameArabic: 'الحضانة الثانية',
            updatedAt: serverTimestamp(),
          });
          ops += 1;
        } else if (arTrim === 'الروضة الثالثة') {
          batch.update(doc(db, 'schoolClasses', cls.id), {
            nameArabic: 'الحضانة الثالثة',
            updatedAt: serverTimestamp(),
          });
          ops += 1;
        } else if (arTrim === 'المرحلة الأولى') {
          batch.update(doc(db, 'schoolClasses', cls.id), {
            nameArabic: 'المستوى الأول',
            updatedAt: serverTimestamp(),
          });
          ops += 1;
        } else if (arTrim === 'المرحلة الثانية') {
          batch.update(doc(db, 'schoolClasses', cls.id), {
            nameArabic: 'المستوى الثاني',
            updatedAt: serverTimestamp(),
          });
          ops += 1;
        } else if (arTrim === 'المرحلة الثالثة') {
          batch.update(doc(db, 'schoolClasses', cls.id), {
            nameArabic: 'المستوى الثالث',
            updatedAt: serverTimestamp(),
          });
          ops += 1;
        }
      }
    });

    migratedKgStageArabicRef.current = true;
    if (ops > 0) {
      batch.commit().catch((err) => {
        console.error('Unable to migrate KG/Stage Arabic names:', err);
      });
    }
  }, [collectionsReady, loadingData, firebaseUser, canManageFeeStructures, schoolClasses]);

  async function commitDeleteRefs(refs: DocumentReference[]) {
    const unique = Array.from(new Map(refs.map((r) => [r.path, r])).values());
    const chunkSize = 400;
    for (let i = 0; i < unique.length; i += chunkSize) {
      const batch = writeBatch(db);
      unique.slice(i, i + chunkSize).forEach((ref) => batch.delete(ref));
      await batch.commit();
    }
  }

  async function signInWithGoogle() {
    await signInWithPopup(auth, googleProvider);
  }

  async function signInWithEmail(email: string, password: string) {
    await signInWithEmailAndPassword(auth, email.trim(), password);
  }

  async function registerWithEmail(displayName: string, email: string, password: string) {
    const cred = await createUserWithEmailAndPassword(auth, email.trim(), password);
    const cleanedName = clampString(displayName, VALIDATION_LIMITS.displayNameMax);
    if (cleanedName) {
      await updateProfile(cred.user, { displayName: cleanedName });
    }
    await sendEmailVerification(cred.user);
  }

  async function sendResetEmail(email: string) {
    await sendPasswordResetEmail(auth, email.trim());
  }

  async function resendVerificationEmail() {
    if (!auth.currentUser) throw new Error('No active session.');
    await sendEmailVerification(auth.currentUser);
  }

  async function refreshAuthUser(): Promise<boolean> {
    if (!auth.currentUser) return false;
    await auth.currentUser.reload();
    await auth.currentUser.getIdToken(true);
    const current = auth.currentUser;
    setFirebaseUser(current);
    if (current.emailVerified) {
      await syncUserProfile(current);
      return true;
    }
    return false;
  }

  async function changeUserPassword(currentPassword: string, newPassword: string) {
    const user = auth.currentUser;
    if (!user || !user.email) {
      throw new Error('Password changes require an active email & password account.');
    }
    const credential = EmailAuthProvider.credential(user.email, currentPassword);
    await reauthenticateWithCredential(user, credential);
    await updatePassword(user, newPassword);
  }

  async function logout() {
    await signOut(auth);
  }

  async function logAuditAction(action: string, entityType: string, entityId: string, summary: string) {
    if (!firebaseUser || !userProfile) return;
    const logId = generateEntityId('log');
    try {
      await setDoc(doc(db, 'auditLogs', logId), {
        action: clampString(action, 80),
        entityType: clampString(entityType, 40),
        entityId: clampString(entityId, 64),
        summary: clampString(summary, VALIDATION_LIMITS.auditSummaryMax),
        performedByUid: firebaseUser.uid,
        performedByName: clampString(userProfile.displayName, VALIDATION_LIMITS.displayNameMax),
        performedByRole: userProfile.role,
        createdAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `auditLogs/${logId}`);
    }
  }

  async function createNotification(data: {
    type: NotificationType;
    title: string;
    message: string;
    relatedEntityId?: string;
  }) {
    if (!firebaseUser) return;
    const notifId = generateEntityId('notif');
    try {
      await setDoc(doc(db, 'notifications', notifId), {
        type: data.type,
        title: clampString(data.title, VALIDATION_LIMITS.notificationTitleMax),
        message: clampString(data.message, VALIDATION_LIMITS.notificationMsgMax),
        relatedEntityId: clampString(data.relatedEntityId || '', 64),
        isRead: false,
        createdByUid: firebaseUser.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `notifications/${notifId}`);
    }
  }

  async function setActiveTerm(nextTerm: TermName) {
    setSettings((prev) => ({ ...prev, activeTerm: nextTerm }));
    try {
      localStorage.setItem('school_finance_active_term', nextTerm);
    } catch {
      // Ignore storage failures
    }
    if (!firebaseUser || role !== UserRole.SUPER_ADMIN) return;
    const ref = doc(db, 'schoolSettings', 'profile');
    try {
      const existing = await getDoc(ref);
      if (existing.exists()) {
        await updateDoc(ref, {
          activeTerm: nextTerm,
          updatedBy: firebaseUser.uid,
          updatedAt: serverTimestamp(),
        });
      } else {
        const fallbackSessionId =
          settings.activeSessionId || sessions.find((s) => s.isActive)?.id || sessions[0]?.id || 'sess_default';
        await setDoc(ref, {
          schoolName: clampString(settings.schoolName, VALIDATION_LIMITS.schoolNameMax),
          schoolNameArabic: clampString(
            settings.schoolNameArabic || '',
            VALIDATION_LIMITS.schoolNameArabicMax
          ),
          motto: clampString(settings.motto, VALIDATION_LIMITS.mottoMax),
          address: clampString(settings.address, VALIDATION_LIMITS.addressMax),
          phone: clampString(settings.phone, VALIDATION_LIMITS.phoneMax),
          email: clampString(settings.email, VALIDATION_LIMITS.emailMax),
          currencySymbol: clampString(settings.currencySymbol || '₦', VALIDATION_LIMITS.currencySymbolMax),
          activeSessionId: fallbackSessionId,
          activeTerm: nextTerm,
          updatedBy: firebaseUser.uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
    } catch (err) {
      console.error('Unable to persist activeTerm to schoolSettings:', err);
    }
  }

  async function saveSettings(
    data: Omit<SchoolSettings, 'id' | 'updatedBy' | 'createdAt' | 'updatedAt'>
  ) {
    if (!firebaseUser) return;
    try {
      localStorage.setItem('school_finance_active_term', data.activeTerm);
    } catch {
      // Ignore storage failures
    }
    setSettings((prev) => ({ ...prev, ...data }));
    const ref = doc(db, 'schoolSettings', 'profile');
    try {
      const existing = await getDoc(ref);
      const payload = {
        schoolName: clampString(data.schoolName, VALIDATION_LIMITS.schoolNameMax),
        schoolNameArabic: clampString(
          data.schoolNameArabic || '',
          VALIDATION_LIMITS.schoolNameArabicMax
        ),
        motto: clampString(data.motto, VALIDATION_LIMITS.mottoMax),
        address: clampString(data.address, VALIDATION_LIMITS.addressMax),
        phone: clampString(data.phone, VALIDATION_LIMITS.phoneMax),
        email: clampString(data.email, VALIDATION_LIMITS.emailMax),
        currencySymbol: clampString(data.currencySymbol || '₦', VALIDATION_LIMITS.currencySymbolMax),
        activeSessionId: data.activeSessionId,
        activeTerm: data.activeTerm,
        updatedBy: firebaseUser.uid,
        updatedAt: serverTimestamp(),
      };
      if (existing.exists()) {
        await updateDoc(ref, payload);
      } else {
        await setDoc(ref, { ...payload, createdAt: serverTimestamp() });
      }
      await logAuditAction(
        'UPDATE_SETTINGS',
        'SchoolSettings',
        'profile',
        `Updated school settings (${payload.schoolName}, ${payload.activeTerm})`
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'schoolSettings/profile');
    }
  }

  async function createSchoolClass(data: {
    nameEnglish?: string;
    nameArabic?: string;
    schoolFeesAmount?: number;
    computerFeesAmount?: number;
    examFeesAmount?: number;
    ptaLevyAmount?: number;
    academicSessionId?: string;
    academicSessionName?: string;
    term?: TermName;
  }): Promise<string> {
    if (!firebaseUser) throw new Error('Not signed in');
    const en = clampString(data.nameEnglish || '', VALIDATION_LIMITS.classNameMax);
    const ar = clampString(data.nameArabic || '', VALIDATION_LIMITS.classArabicMax);
    const primaryName = en || ar;
    if (!primaryName) {
      throw new Error('Please enter a class name in English or Arabic.');
    }

    const existingDup = schoolClasses.find(
      (c) =>
        c.name.toLowerCase() === primaryName.toLowerCase() ||
        (ar && c.nameArabic && c.nameArabic.toLowerCase() === ar.toLowerCase())
    );
    if (existingDup) {
      return existingDup.name;
    }

    const id = generateEntityId('cls');
    try {
      const batch = writeBatch(db);
      batch.set(doc(db, 'schoolClasses', id), {
        name: primaryName,
        nameArabic: ar,
        displayOrder: schoolClasses.length + 1,
        createdBy: firebaseUser.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      const schoolAmt = Number(data.schoolFeesAmount) || 0;
      const computerAmt = Number(data.computerFeesAmount) || 0;
      const examAmt = Number(data.examFeesAmount) || 0;
      const ptaAmt = Number(data.ptaLevyAmount) || 0;
      const totalAmt = schoolAmt + computerAmt + examAmt + ptaAmt;

      if (totalAmt > 0 && data.academicSessionId && data.academicSessionName) {
        const fsId = generateEntityId('fs');
        batch.set(doc(db, 'feeStructures', fsId), {
          className: primaryName,
          term: data.term || settings.activeTerm || TermName.FIRST,
          academicSessionId: data.academicSessionId,
          academicSessionName: clampString(data.academicSessionName, VALIDATION_LIMITS.sessionNameMax),
          schoolFeesAmount: schoolAmt,
          computerFeesAmount: computerAmt,
          examFeesAmount: examAmt,
          ptaLevyAmount: ptaAmt,
          totalExpected: totalAmt,
          updatedBy: firebaseUser.uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }

      await batch.commit();
      await logAuditAction(
        'CREATE_CLASS',
        'SchoolClass',
        id,
        `Added class ${primaryName}${ar && ar !== primaryName ? ` (${ar})` : ''}`
      );
      return primaryName;
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `schoolClasses/${id}`);
    }
  }

  async function deleteSchoolClass(classId: string, className?: string) {
    const prevClasses = schoolClasses;
    const prevFees = feeStructures;
    try {
      const norm = (v?: string) => (v || '').trim().toLowerCase();
      const targetClass =
        schoolClasses.find((c) => c.id === classId) ||
        schoolClasses.find(
          (c) =>
            norm(c.name) === norm(className) ||
            norm(c.name) === norm(classId) ||
            (c.nameArabic && norm(c.nameArabic) === norm(className))
        );
      const targetName = targetClass?.name || className || classId;
      const targetArabic = targetClass?.nameArabic || '';

      const matchingClasses = schoolClasses.filter(
        (c) =>
          c.id === classId ||
          norm(c.name) === norm(targetName) ||
          (targetArabic && norm(c.nameArabic) === norm(targetArabic))
      );
      const matchingClassIdSet = new Set(matchingClasses.map((c) => c.id));
      if (classId && classId.startsWith('cls_')) matchingClassIdSet.add(classId);

      const canDeleteFees =
        (userProfile?.role === UserRole.SUPER_ADMIN ||
          userProfile?.role === UserRole.ADMINISTRATOR) &&
        Boolean(targetName);

      const matchingFees = canDeleteFees
        ? feeStructures.filter(
            (fs) =>
              norm(fs.className) === norm(targetName) ||
              (targetArabic && norm(fs.className) === norm(targetArabic))
          )
        : [];
      const matchingFeeIdSet = new Set(matchingFees.map((fs) => fs.id));

      // Instant optimistic removal from UI
      if (matchingClassIdSet.size > 0) {
        setSchoolClasses((prev) => prev.filter((c) => !matchingClassIdSet.has(c.id)));
      }
      if (matchingFeeIdSet.size > 0) {
        setFeeStructures((prev) => prev.filter((fs) => !matchingFeeIdSet.has(fs.id)));
      }

      const batch = writeBatch(db);
      let opCount = 0;

      for (const id of matchingClassIdSet) {
        batch.delete(doc(db, 'schoolClasses', id));
        opCount += 1;
      }
      for (const id of matchingFeeIdSet) {
        batch.delete(doc(db, 'feeStructures', id));
        opCount += 1;
      }

      if (opCount > 0) {
        await batch.commit();
        void logAuditAction(
          'DELETE_CLASS',
          'SchoolClass',
          targetClass?.id || classId || targetName,
          `Removed class ${targetName}`
        );
      }
    } catch (err) {
      setSchoolClasses(prevClasses);
      setFeeStructures(prevFees);
      handleFirestoreError(err, OperationType.DELETE, `schoolClasses/${classId}`);
    }
  }

  async function deleteUnlistedFeeStructures(): Promise<number> {
    const prevFees = feeStructures;
    const unlisted = feeStructures.filter((fs) => !isSavedSchoolClass(fs.className, schoolClasses));
    if (unlisted.length === 0) return 0;

    const unlistedIds = new Set(unlisted.map((fs) => fs.id));
    // Instant optimistic removal
    setFeeStructures((prev) => prev.filter((fs) => !unlistedIds.has(fs.id)));

    try {
      const chunkSize = 400;
      for (let i = 0; i < unlisted.length; i += chunkSize) {
        const batch = writeBatch(db);
        unlisted.slice(i, i + chunkSize).forEach((fs) => {
          batch.delete(doc(db, 'feeStructures', fs.id));
        });
        await batch.commit();
      }
      void logAuditAction(
        'CLEANUP_UNLISTED_FEES',
        'FeeStructure',
        'cleanup',
        `Removed ${unlisted.length} fee schedule(s) belonging to unlisted/deleted classes`
      );
      return unlisted.length;
    } catch (err) {
      setFeeStructures(prevFees);
      handleFirestoreError(err, OperationType.DELETE, 'feeStructures/cleanup');
    }
  }

  async function reassignStudentsClass(fromClassName: string, toClassName: string): Promise<number> {
    if (!firebaseUser) return 0;
    const prevStudents = students;
    const norm = (v: string) => v.trim().toLowerCase();
    const targets = students.filter((s) => norm(s.className) === norm(fromClassName));
    if (targets.length === 0) return 0;

    const safeClassName = clampString(toClassName, VALIDATION_LIMITS.classNameMax);
    const targetIds = new Set(targets.map((s) => s.id));
    setStudents((prev) =>
      prev.map((s) => (targetIds.has(s.id) ? { ...s, className: safeClassName } : s))
    );

    try {
      const chunkSize = 400;
      for (let i = 0; i < targets.length; i += chunkSize) {
        const batch = writeBatch(db);
        targets.slice(i, i + chunkSize).forEach((s) => {
          batch.update(doc(db, 'students', s.id), {
            className: safeClassName,
            updatedAt: serverTimestamp(),
          });
        });
        await batch.commit();
      }
      void logAuditAction(
        'REASSIGN_STUDENTS_CLASS',
        'Student',
        toClassName,
        `Reassigned ${targets.length} student(s) from "${fromClassName}" to "${toClassName}"`
      );
      return targets.length;
    } catch (err) {
      setStudents(prevStudents);
      handleFirestoreError(err, OperationType.UPDATE, 'students/reassignClass');
    }
  }

  async function deleteUnlistedStudents(): Promise<number> {
    const prevStudents = students;
    const prevPayments = payments;
    const prevHostelStudents = hostelStudents;
    const prevHostelPayments = hostelPayments;
    const unlisted = students.filter((s) => !isSavedSchoolClass(s.className, schoolClasses));
    if (unlisted.length === 0) return 0;

    const unlistedIds = new Set(unlisted.map((s) => s.id));
    const linkedHostelIds = new Set<string>();
    unlisted.forEach((stu) => {
      const match = findMatchingHostelStudent(stu, hostelStudents);
      if (match) linkedHostelIds.add(match.id);
    });

    // Instant optimistic removal
    setStudents((prev) => prev.filter((s) => !unlistedIds.has(s.id)));
    setPayments((prev) => prev.filter((p) => !unlistedIds.has(p.studentId)));
    if (linkedHostelIds.size > 0) {
      setHostelStudents((prev) => prev.filter((hs) => !linkedHostelIds.has(hs.id)));
      setHostelPayments((prev) => prev.filter((hp) => !linkedHostelIds.has(hp.hostelStudentId)));
    }

    try {
      const refs: DocumentReference[] = [];
      unlisted.forEach((s) => {
        refs.push(doc(db, 'students', s.id, 'private', 'contact'));
        refs.push(doc(db, 'students', s.id));
      });
      payments.forEach((p) => {
        if (!unlistedIds.has(p.studentId)) return;
        refs.push(doc(db, 'payments', p.id));
        const refKey = p.refKey || (p.referenceNumber ? normalizeRefKey(p.referenceNumber) : '');
        if (refKey) refs.push(doc(db, 'paymentRefs', refKey));
      });
      linkedHostelIds.forEach((hsId) => {
        refs.push(doc(db, 'hostelStudents', hsId, 'private', 'contact'));
        refs.push(doc(db, 'hostelStudents', hsId));
      });
      hostelPayments.forEach((hp) => {
        if (linkedHostelIds.has(hp.hostelStudentId)) {
          refs.push(doc(db, 'hostelPayments', hp.id));
        }
      });

      await commitDeleteRefs(refs);
      void logAuditAction(
        'CLEANUP_UNLISTED_STUDENTS',
        'Student',
        'cleanup',
        `Removed ${unlisted.length} student(s) and all associated payments/hostel records from unlisted classes`
      );
      return unlisted.length;
    } catch (err) {
      setStudents(prevStudents);
      setPayments(prevPayments);
      setHostelStudents(prevHostelStudents);
      setHostelPayments(prevHostelPayments);
      handleFirestoreError(err, OperationType.DELETE, 'students/cleanup');
    }
  }

  async function createAcademicSession(data: {
    name: string;
    startYear: number;
    endYear: number;
    isActive: boolean;
  }): Promise<string> {
    if (!firebaseUser) throw new Error('Not signed in');
    const id = generateEntityId('sess');
    try {
      const batch = writeBatch(db);
      if (data.isActive) {
        sessions.forEach((s) => {
          if (s.isActive) {
            batch.update(doc(db, 'academicSessions', s.id), {
              isActive: false,
              updatedAt: serverTimestamp(),
            });
          }
        });
      }
      batch.set(doc(db, 'academicSessions', id), {
        name: clampString(data.name, VALIDATION_LIMITS.sessionNameMax),
        startYear: Number(data.startYear),
        endYear: Number(data.endYear),
        isActive: data.isActive,
        terms: [TermName.FIRST, TermName.SECOND, TermName.THIRD],
        createdBy: firebaseUser.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      await batch.commit();
      await logAuditAction('CREATE_SESSION', 'AcademicSession', id, `Created academic session ${data.name}`);
      return id;
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `academicSessions/${id}`);
    }
  }

  async function activateAcademicSession(sessionId: string) {
    if (!firebaseUser) return;
    try {
      const batch = writeBatch(db);
      sessions.forEach((s) => {
        batch.update(doc(db, 'academicSessions', s.id), {
          isActive: s.id === sessionId,
          updatedAt: serverTimestamp(),
        });
      });
      await batch.commit();
      await logAuditAction('ACTIVATE_SESSION', 'AcademicSession', sessionId, `Set active academic session ${sessionId}`);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `academicSessions/${sessionId}`);
    }
  }

  async function registerStudent(data: {
    fullName: string;
    fullNameArabic?: string;
    gender?: StudentGender | '';
    admissionNumber: string;
    className: string;
    guardianName: string;
    guardianPhone: string;
    academicSessionId: string;
    academicSessionName: string;
    status: StudentStatus;
    isScholarship?: boolean;
    scholarshipNote?: string;
  }): Promise<string> {
    if (!firebaseUser) throw new Error('Not signed in');
    const dup = students.find(
      (s) => s.admissionNumber.toLowerCase() === data.admissionNumber.trim().toLowerCase()
    );
    if (dup) {
      throw new Error(`Admission number "${data.admissionNumber}" is already assigned to ${dup.fullName}.`);
    }

    const bilingual = ensureBilingualStudentNames(data.fullName, data.fullNameArabic || '');
    const safeFullName = clampString(bilingual.fullName, VALIDATION_LIMITS.fullNameMax);
    const safeFullNameArabic = clampString(bilingual.fullNameArabic, VALIDATION_LIMITS.fullNameMax);

    const studentId = generateEntityId('stu');
    try {
      const batch = writeBatch(db);
      batch.set(doc(db, 'students', studentId), {
        fullName: safeFullName,
        fullNameArabic: safeFullNameArabic,
        gender: data.gender === 'Male' || data.gender === 'Female' ? data.gender : '',
        admissionNumber: clampString(data.admissionNumber, VALIDATION_LIMITS.admissionNumberMax),
        className: clampString(data.className, VALIDATION_LIMITS.classNameMax),
        guardianName: clampString(data.guardianName, VALIDATION_LIMITS.guardianNameMax),
        academicSessionId: data.academicSessionId,
        academicSessionName: clampString(data.academicSessionName, VALIDATION_LIMITS.sessionNameMax),
        status: data.status,
        isScholarship: Boolean(data.isScholarship),
        scholarshipNote: data.isScholarship
          ? clampString(data.scholarshipNote || '', VALIDATION_LIMITS.scholarshipNoteMax)
          : '',
        createdBy: firebaseUser.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      batch.set(doc(db, 'students', studentId, 'private', 'contact'), {
        studentId,
        guardianPhone: clampString(data.guardianPhone || 'Not provided', VALIDATION_LIMITS.guardianPhoneMax),
        updatedBy: firebaseUser.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      await batch.commit();
      await logAuditAction(
        'REGISTER_STUDENT',
        'Student',
        studentId,
        `Registered ${safeFullName} (${data.admissionNumber} · ${data.className})`
      );
      return studentId;
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `students/${studentId}`);
    }
  }

  async function bulkRegisterStudents(params: {
    entries: {
      fullName: string;
      fullNameArabic?: string;
      gender?: StudentGender | '';
      admissionNumber?: string;
      guardianName?: string;
      guardianPhone?: string;
      isScholarship?: boolean;
      scholarshipNote?: string;
      isHostel?: boolean;
    }[];
    className: string;
    academicSessionId: string;
    academicSessionName: string;
    status?: StudentStatus;
  }): Promise<{ importedCount: number; skippedDuplicates: string[] }> {
    if (!firebaseUser) throw new Error('Not signed in');
    const cleanedEntries = params.entries
      .map((entry) => {
        const bilingual = ensureBilingualStudentNames(
          entry.fullName || '',
          entry.fullNameArabic || ''
        );
        return {
          ...entry,
          fullName: clampString(bilingual.fullName, VALIDATION_LIMITS.fullNameMax),
          fullNameArabic: clampString(bilingual.fullNameArabic, VALIDATION_LIMITS.fullNameMax),
          gender: entry.gender === 'Male' || entry.gender === 'Female' ? entry.gender : ('' as const),
          isScholarship: Boolean(entry.isScholarship),
          scholarshipNote: clampString(
            entry.scholarshipNote || '',
            VALIDATION_LIMITS.scholarshipNoteMax
          ),
          isHostel: Boolean(entry.isHostel),
        };
      })
      .filter((entry) => entry.fullName.length > 0)
      .sort(compareStudentsMaleFirst);

    if (cleanedEntries.length === 0) {
      throw new Error('No valid student names were found to import.');
    }

    const existingAdmSet = new Set(students.map((s) => s.admissionNumber.trim().toLowerCase()));
    let maxSeq = 0;
    students.forEach((s) => {
      const m = /^ST(\d+)$/i.exec(s.admissionNumber.trim());
      if (m) {
        const num = Number(m[1]);
        if (num > maxSeq) maxSeq = num;
      }
    });

    const nextAdmissionNumber = () => {
      do {
        maxSeq += 1;
      } while (existingAdmSet.has(`st${String(maxSeq).padStart(3, '0')}`));
      const code = `ST${String(maxSeq).padStart(3, '0')}`;
      existingAdmSet.add(code.toLowerCase());
      return code;
    };

    const skippedDuplicates: string[] = [];
    const recordsToCreate: {
      studentId: string;
      fullName: string;
      fullNameArabic: string;
      gender: StudentGender | '';
      admissionNumber: string;
      guardianName: string;
      guardianPhone: string;
      isScholarship: boolean;
      scholarshipNote: string;
      isHostel: boolean;
    }[] = [];

    for (const entry of cleanedEntries) {
      let adm = clampString(entry.admissionNumber || '', VALIDATION_LIMITS.admissionNumberMax);
      if (adm) {
        adm = adm.replace(/[^a-zA-Z0-9_/-]/g, '');
      }
      if (adm && existingAdmSet.has(adm.toLowerCase())) {
        skippedDuplicates.push(`${entry.fullName} (${adm})`);
        continue;
      }
      if (!adm) {
        adm = nextAdmissionNumber();
      } else {
        existingAdmSet.add(adm.toLowerCase());
      }

      recordsToCreate.push({
        studentId: generateEntityId('stu'),
        fullName: entry.fullName,
        fullNameArabic: entry.fullNameArabic,
        gender: entry.gender,
        admissionNumber: adm,
        guardianName: clampString(
          entry.guardianName || 'Parent / Guardian',
          VALIDATION_LIMITS.guardianNameMax
        ),
        guardianPhone: clampString(
          entry.guardianPhone || 'Not provided',
          VALIDATION_LIMITS.guardianPhoneMax
        ),
        isScholarship: entry.isScholarship,
        scholarshipNote: entry.isScholarship ? entry.scholarshipNote : '',
        isHostel: entry.isHostel,
      });
    }

    if (recordsToCreate.length === 0) {
      return { importedCount: 0, skippedDuplicates };
    }

    const existingHostelAdms = new Set(
      hostelStudents.map((hs) => hs.admissionNumber.trim().toLowerCase())
    );
    let nextHostelSeq = hostelStudents.length + 1;
    const chunkSize = 110; // up to 440 writes per batch (well below Firestore 500-write limit)
    const targetStatus: StudentStatus = params.status === 'Inactive' ? 'Inactive' : 'Active';

    try {
      for (let i = 0; i < recordsToCreate.length; i += chunkSize) {
        const chunk = recordsToCreate.slice(i, i + chunkSize);
        const batch = writeBatch(db);
        for (const rec of chunk) {
          batch.set(doc(db, 'students', rec.studentId), {
            fullName: rec.fullName,
            fullNameArabic: rec.fullNameArabic,
            gender: rec.gender,
            admissionNumber: rec.admissionNumber,
            className: clampString(params.className, VALIDATION_LIMITS.classNameMax),
            guardianName: rec.guardianName,
            academicSessionId: params.academicSessionId,
            academicSessionName: clampString(
              params.academicSessionName,
              VALIDATION_LIMITS.sessionNameMax
            ),
            status: targetStatus,
            isScholarship: rec.isScholarship,
            scholarshipNote: rec.scholarshipNote,
            createdBy: firebaseUser.uid,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
          batch.set(doc(db, 'students', rec.studentId, 'private', 'contact'), {
            studentId: rec.studentId,
            guardianPhone: rec.guardianPhone,
            updatedBy: firebaseUser.uid,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });

          if (rec.isHostel) {
            const hostelId = generateEntityId('hstu');
            let hostelAdm = rec.admissionNumber;
            if (!hostelAdm || existingHostelAdms.has(hostelAdm.toLowerCase())) {
              while (existingHostelAdms.has(`hst${String(nextHostelSeq).padStart(3, '0')}`)) {
                nextHostelSeq += 1;
              }
              hostelAdm = `HST${String(nextHostelSeq).padStart(3, '0')}`;
              nextHostelSeq += 1;
            }
            existingHostelAdms.add(hostelAdm.toLowerCase());
            batch.set(doc(db, 'hostelStudents', hostelId), {
              fullName: rec.fullName,
              fullNameArabic: rec.fullNameArabic,
              gender: rec.gender,
              admissionNumber: hostelAdm,
              className: clampString(params.className, VALIDATION_LIMITS.classNameMax),
              hostelWing: '',
              guardianName: rec.guardianName,
              academicSessionId: params.academicSessionId,
              academicSessionName: clampString(
                params.academicSessionName,
                VALIDATION_LIMITS.sessionNameMax
              ),
              hostelFeeAmount: STANDARD_HOSTEL_SCHOOL_FEE,
              status: targetStatus,
              createdBy: firebaseUser.uid,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
            batch.set(doc(db, 'hostelStudents', hostelId, 'private', 'contact'), {
              hostelStudentId: hostelId,
              guardianPhone: rec.guardianPhone,
              updatedBy: firebaseUser.uid,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
          }
        }
        await batch.commit();
      }

      await logAuditAction(
        'BULK_IMPORT_STUDENTS',
        'Student',
        params.className,
        `Bulk imported ${recordsToCreate.length} students into ${params.className} (${params.academicSessionName})`
      );

      return {
        importedCount: recordsToCreate.length,
        skippedDuplicates,
      };
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, 'students/bulkImport');
    }
  }

  async function updateStudent(
    studentId: string,
    data: {
      fullName: string;
      fullNameArabic?: string;
      gender?: StudentGender | '';
      admissionNumber: string;
      className: string;
      guardianName: string;
      guardianPhone: string;
      academicSessionId: string;
      academicSessionName: string;
      status: StudentStatus;
      isScholarship?: boolean;
      scholarshipNote?: string;
    }
  ) {
    if (!firebaseUser) return;
    try {
      const bilingual = ensureBilingualStudentNames(data.fullName, data.fullNameArabic || '');
      const batch = writeBatch(db);
      const nextIsScholarship = Boolean(data.isScholarship);
      const nextScholarshipNote = nextIsScholarship
        ? clampString(data.scholarshipNote || '', VALIDATION_LIMITS.scholarshipNoteMax)
        : '';
      batch.update(doc(db, 'students', studentId), {
        fullName: clampString(bilingual.fullName, VALIDATION_LIMITS.fullNameMax),
        fullNameArabic: clampString(bilingual.fullNameArabic, VALIDATION_LIMITS.fullNameMax),
        gender: data.gender === 'Male' || data.gender === 'Female' ? data.gender : '',
        admissionNumber: clampString(data.admissionNumber, VALIDATION_LIMITS.admissionNumberMax),
        className: clampString(data.className, VALIDATION_LIMITS.classNameMax),
        guardianName: clampString(data.guardianName, VALIDATION_LIMITS.guardianNameMax),
        academicSessionId: data.academicSessionId,
        academicSessionName: clampString(data.academicSessionName, VALIDATION_LIMITS.sessionNameMax),
        status: data.status,
        isScholarship: nextIsScholarship,
        scholarshipNote: nextScholarshipNote,
        updatedAt: serverTimestamp(),
      });
      const contactRef = doc(db, 'students', studentId, 'private', 'contact');
      const contactSnap = await getDoc(contactRef);
      if (contactSnap.exists()) {
        batch.update(contactRef, {
          guardianPhone: clampString(data.guardianPhone || 'Not provided', VALIDATION_LIMITS.guardianPhoneMax),
          updatedBy: firebaseUser.uid,
          updatedAt: serverTimestamp(),
        });
      } else {
        batch.set(contactRef, {
          studentId,
          guardianPhone: clampString(data.guardianPhone || 'Not provided', VALIDATION_LIMITS.guardianPhoneMax),
          updatedBy: firebaseUser.uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      await batch.commit();
      void logAuditAction(
        'UPDATE_STUDENT',
        'Student',
        studentId,
        `Updated profile for ${data.fullName} (${data.admissionNumber})`
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `students/${studentId}`);
    }
  }

  async function toggleStudentScholarship(
    studentId: string,
    isScholarship: boolean,
    scholarshipNote = ''
  ) {
    if (!firebaseUser) return;
    const prevStudents = students;
    const safeNote = isScholarship
      ? clampString(scholarshipNote, VALIDATION_LIMITS.scholarshipNoteMax)
      : '';
    // Instant optimistic update
    setStudents((prev) =>
      prev.map((s) =>
        s.id === studentId ? { ...s, isScholarship, scholarshipNote: safeNote } : s
      )
    );
    try {
      await updateDoc(doc(db, 'students', studentId), {
        isScholarship,
        scholarshipNote: safeNote,
        updatedAt: serverTimestamp(),
      });
      const target = prevStudents.find((s) => s.id === studentId);
      void logAuditAction(
        isScholarship ? 'ASSIGN_SCHOLARSHIP' : 'REMOVE_SCHOLARSHIP',
        'Student',
        studentId,
        `${isScholarship ? 'Marked as Scholarship (Fee Exempt)' : 'Set as Fee Paying'}: ${target?.fullName || studentId}`
      );
    } catch (err) {
      setStudents(prevStudents);
      handleFirestoreError(err, OperationType.UPDATE, `students/${studentId}`);
    }
  }

  async function deleteStudent(studentId: string) {
    const prevStudents = students;
    const prevPayments = payments;
    const prevHostelStudents = hostelStudents;
    const prevHostelPayments = hostelPayments;

    const targetStudent = students.find((s) => s.id === studentId);
    const matchingHostelIds = new Set<string>();
    if (targetStudent) {
      const admLower = (targetStudent.admissionNumber || '').trim().toLowerCase();
      const nameLower = (targetStudent.fullName || '').trim().toLowerCase();
      hostelStudents.forEach((hs) => {
        const hsAdm = (hs.admissionNumber || '').trim().toLowerCase();
        const hsName = (hs.fullName || '').trim().toLowerCase();
        if ((admLower && hsAdm === admLower) || (nameLower && hsName === nameLower)) {
          matchingHostelIds.add(hs.id);
        }
      });
    }

    setStudents((prev) => prev.filter((s) => s.id !== studentId));
    setPayments((prev) => prev.filter((p) => p.studentId !== studentId));
    if (matchingHostelIds.size > 0) {
      setHostelStudents((prev) => prev.filter((hs) => !matchingHostelIds.has(hs.id)));
      setHostelPayments((prev) => prev.filter((hp) => !matchingHostelIds.has(hp.hostelStudentId)));
    }

    try {
      const refsToDelete: DocumentReference[] = [
        doc(db, 'students', studentId, 'private', 'contact'),
        doc(db, 'students', studentId),
      ];

      // Delete all payments in local state AND query Firestore directly in case of >500 records
      const paymentMap = new Map<string, { refKey?: string; referenceNumber?: string }>();
      payments
        .filter((p) => p.studentId === studentId)
        .forEach((p) =>
          paymentMap.set(p.id, { refKey: p.refKey, referenceNumber: p.referenceNumber })
        );
      const paySnap = await getDocs(
        query(collection(db, 'payments'), where('studentId', '==', studentId))
      );
      paySnap.forEach((d) => {
        const data = d.data() as Partial<PaymentRecord>;
        paymentMap.set(d.id, { refKey: data.refKey, referenceNumber: data.referenceNumber });
      });

      paymentMap.forEach((meta, payId) => {
        refsToDelete.push(doc(db, 'payments', payId));
        const refKey =
          meta.refKey || (meta.referenceNumber ? normalizeRefKey(meta.referenceNumber) : '');
        if (refKey) {
          refsToDelete.push(doc(db, 'paymentRefs', refKey));
        }
      });

      // Cascade delete linked hostel student & hostel payments
      for (const hsId of matchingHostelIds) {
        refsToDelete.push(doc(db, 'hostelStudents', hsId, 'private', 'contact'));
        refsToDelete.push(doc(db, 'hostelStudents', hsId));

        hostelPayments
          .filter((hp) => hp.hostelStudentId === hsId)
          .forEach((hp) => refsToDelete.push(doc(db, 'hostelPayments', hp.id)));

        const hpSnap = await getDocs(
          query(collection(db, 'hostelPayments'), where('hostelStudentId', '==', hsId))
        );
        hpSnap.forEach((d) => refsToDelete.push(doc(db, 'hostelPayments', d.id)));
      }

      await commitDeleteRefs(refsToDelete);
      void logAuditAction(
        'DELETE_STUDENT',
        'Student',
        studentId,
        `Permanently deleted ${targetStudent?.fullName || studentId}, ${paymentMap.size} payment(s), and ${matchingHostelIds.size} linked hostel record(s)`
      );
    } catch (err) {
      setStudents(prevStudents);
      setPayments(prevPayments);
      setHostelStudents(prevHostelStudents);
      setHostelPayments(prevHostelPayments);
      handleFirestoreError(err, OperationType.DELETE, `students/${studentId}`);
    }
  }

  async function fetchStudentGuardianPhone(studentId: string): Promise<string> {
    if (!canViewGuardianPhone) return 'Restricted';
    try {
      const snap = await getDoc(doc(db, 'students', studentId, 'private', 'contact'));
      return snap.exists() ? (snap.data().guardianPhone as string) : 'Not provided';
    } catch (err) {
      handleFirestoreError(err, OperationType.GET, `students/${studentId}/private/contact`);
    }
  }

  async function saveFeeStructure(data: {
    id?: string;
    className: string;
    term: TermName;
    academicSessionId: string;
    academicSessionName: string;
    schoolFeesAmount: number;
    computerFeesAmount?: number;
    examFeesAmount: number;
    ptaLevyAmount: number;
  }) {
    if (!firebaseUser) return;
    const existing = feeStructures.find(
      (fs) =>
        fs.id === data.id ||
        (fs.className === data.className &&
          fs.term === data.term &&
          fs.academicSessionId === data.academicSessionId)
    );
    const id = existing?.id || generateEntityId('fs');
    const schoolAmt = Math.max(0, Number(data.schoolFeesAmount) || 0);
    const computerAmt = Math.max(0, Number(data.computerFeesAmount) || 0);
    const examAmt = Math.max(0, Number(data.examFeesAmount) || 0);
    const ptaAmt = Math.max(0, Number(data.ptaLevyAmount) || 0);
    const totalExpected = schoolAmt + computerAmt + examAmt + ptaAmt;

    try {
      if (existing) {
        await updateDoc(doc(db, 'feeStructures', id), {
          className: clampString(data.className, VALIDATION_LIMITS.classNameMax),
          term: data.term,
          academicSessionId: data.academicSessionId,
          academicSessionName: clampString(data.academicSessionName, VALIDATION_LIMITS.sessionNameMax),
          schoolFeesAmount: schoolAmt,
          computerFeesAmount: computerAmt,
          examFeesAmount: examAmt,
          ptaLevyAmount: ptaAmt,
          totalExpected,
          updatedBy: firebaseUser.uid,
          updatedAt: serverTimestamp(),
        });
      } else {
        await setDoc(doc(db, 'feeStructures', id), {
          className: clampString(data.className, VALIDATION_LIMITS.classNameMax),
          term: data.term,
          academicSessionId: data.academicSessionId,
          academicSessionName: clampString(data.academicSessionName, VALIDATION_LIMITS.sessionNameMax),
          schoolFeesAmount: schoolAmt,
          computerFeesAmount: computerAmt,
          examFeesAmount: examAmt,
          ptaLevyAmount: ptaAmt,
          totalExpected,
          updatedBy: firebaseUser.uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      await logAuditAction(
        'UPDATE_FEE_STRUCTURE',
        'FeeStructure',
        id,
        `Configured ${data.className} · ${data.term} (${data.academicSessionName}) total ${settings.currencySymbol}${totalExpected.toLocaleString()}`
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `feeStructures/${id}`);
    }
  }

  async function applyStandardFeeSchedule(params: {
    academicSessionId: string;
    academicSessionName: string;
    term: TermName;
    includeHostel?: boolean;
  }): Promise<{ updatedClasses: number }> {
    if (!firebaseUser) throw new Error('Not signed in');
    const { academicSessionId, academicSessionName, term, includeHostel = true } = params;
    const batch = writeBatch(db);
    let orderCursor = schoolClasses.length;
    let updatedClasses = 0;

    for (const preset of STANDARD_CLASS_FEE_PRESETS) {
      const matchedClass = schoolClasses.find((c) => {
        const lower = c.name.trim().toLowerCase();
        const arLower = (c.nameArabic || '').trim().toLowerCase();
        return (
          preset.aliases.includes(lower) ||
          lower === preset.canonicalName.toLowerCase() ||
          arLower === preset.nameArabic.toLowerCase()
        );
      });

      const targetClassName = matchedClass ? matchedClass.name : preset.canonicalName;
      if (!matchedClass) {
        orderCursor += 1;
        const clsId = generateEntityId('cls');
        batch.set(doc(db, 'schoolClasses', clsId), {
          name: preset.canonicalName,
          nameArabic: preset.nameArabic,
          displayOrder: orderCursor,
          createdBy: firebaseUser.uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }

      const existingFs = feeStructures.find(
        (fs) =>
          fs.className.trim().toLowerCase() === targetClassName.trim().toLowerCase() &&
          fs.term === term &&
          fs.academicSessionId === academicSessionId
      );
      const fsId = existingFs?.id || generateEntityId('fs');
      const totalExpected =
        preset.schoolFeesAmount +
        preset.computerFeesAmount +
        preset.examFeesAmount +
        preset.ptaLevyAmount;

      if (existingFs) {
        batch.update(doc(db, 'feeStructures', fsId), {
          className: clampString(targetClassName, VALIDATION_LIMITS.classNameMax),
          term,
          academicSessionId,
          academicSessionName: clampString(academicSessionName, VALIDATION_LIMITS.sessionNameMax),
          schoolFeesAmount: preset.schoolFeesAmount,
          computerFeesAmount: preset.computerFeesAmount,
          examFeesAmount: preset.examFeesAmount,
          ptaLevyAmount: preset.ptaLevyAmount,
          totalExpected,
          updatedBy: firebaseUser.uid,
          updatedAt: serverTimestamp(),
        });
      } else {
        batch.set(doc(db, 'feeStructures', fsId), {
          className: clampString(targetClassName, VALIDATION_LIMITS.classNameMax),
          term,
          academicSessionId,
          academicSessionName: clampString(academicSessionName, VALIDATION_LIMITS.sessionNameMax),
          schoolFeesAmount: preset.schoolFeesAmount,
          computerFeesAmount: preset.computerFeesAmount,
          examFeesAmount: preset.examFeesAmount,
          ptaLevyAmount: preset.ptaLevyAmount,
          totalExpected,
          updatedBy: firebaseUser.uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      updatedClasses += 1;
    }

    if (includeHostel) {
      const safeWing = 'All Hostel Students';
      const existingHostelFs = hostelFeeStructures.find(
        (hfs) =>
          hfs.hostelWing.trim().toLowerCase() === safeWing.toLowerCase() &&
          hfs.term === term &&
          hfs.academicSessionId === academicSessionId
      );
      const hfsId = existingHostelFs?.id || generateEntityId('hfs');
      const hostelTotal = STANDARD_HOSTEL_SCHOOL_FEE + 1200 + 700;
      if (existingHostelFs) {
        batch.update(doc(db, 'hostelFeeStructures', hfsId), {
          hostelWing: safeWing,
          term,
          academicSessionId,
          academicSessionName: clampString(academicSessionName, VALIDATION_LIMITS.sessionNameMax),
          hostelSchoolFeesAmount: STANDARD_HOSTEL_SCHOOL_FEE,
          examFeesAmount: 1200,
          ptaLevyAmount: 700,
          totalExpected: hostelTotal,
          updatedBy: firebaseUser.uid,
          updatedAt: serverTimestamp(),
        });
      } else {
        batch.set(doc(db, 'hostelFeeStructures', hfsId), {
          hostelWing: safeWing,
          term,
          academicSessionId,
          academicSessionName: clampString(academicSessionName, VALIDATION_LIMITS.sessionNameMax),
          hostelSchoolFeesAmount: STANDARD_HOSTEL_SCHOOL_FEE,
          examFeesAmount: 1200,
          ptaLevyAmount: 700,
          totalExpected: hostelTotal,
          updatedBy: firebaseUser.uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
    }

    try {
      await batch.commit();
      await logAuditAction(
        'APPLY_STANDARD_FEE_SCHEDULE',
        'FeeStructure',
        academicSessionId,
        `Applied standard KG 1-2, Stage 1-3, JSS 1-2, SS 1-2${includeHostel ? ' & Hostel (₦25,000)' : ''} fee schedule for ${term} (${academicSessionName})`
      );
      return { updatedClasses };
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'feeStructures/standardPreset');
    }
  }

  async function deleteFeeStructure(id: string) {
    const prevFees = feeStructures;
    setFeeStructures((prev) => prev.filter((fs) => fs.id !== id));
    try {
      await deleteDoc(doc(db, 'feeStructures', id));
      void logAuditAction('DELETE_FEE_STRUCTURE', 'FeeStructure', id, `Removed fee structure ${id}`);
    } catch (err) {
      setFeeStructures(prevFees);
      handleFirestoreError(err, OperationType.DELETE, `feeStructures/${id}`);
    }
  }

  async function saveHostelFeeStructure(data: {
    id?: string;
    hostelWing: string;
    term: TermName;
    academicSessionId: string;
    academicSessionName: string;
    hostelSchoolFeesAmount: number;
    examFeesAmount: number;
    ptaLevyAmount: number;
    applyToExistingStudents?: boolean;
  }) {
    if (!firebaseUser) return;
    const safeWing = clampString(
      data.hostelWing.trim() || 'All Hostel Students',
      VALIDATION_LIMITS.hostelWingMax
    );
    const existing = hostelFeeStructures.find(
      (fs) =>
        fs.id === data.id ||
        (fs.hostelWing.trim().toLowerCase() === safeWing.toLowerCase() &&
          fs.term === data.term &&
          fs.academicSessionId === data.academicSessionId)
    );
    const id = existing?.id || generateEntityId('hfs');
    const hostelSchoolAmt = Math.max(0, Number(data.hostelSchoolFeesAmount) || 0);
    const examAmt = Math.max(0, Number(data.examFeesAmount) || 0);
    const ptaAmt = Math.max(0, Number(data.ptaLevyAmount) || 0);
    const totalExpected = hostelSchoolAmt + examAmt + ptaAmt;

    try {
      const batch = writeBatch(db);
      if (existing) {
        batch.update(doc(db, 'hostelFeeStructures', id), {
          hostelWing: safeWing,
          term: data.term,
          academicSessionId: data.academicSessionId,
          academicSessionName: clampString(data.academicSessionName, VALIDATION_LIMITS.sessionNameMax),
          hostelSchoolFeesAmount: hostelSchoolAmt,
          examFeesAmount: examAmt,
          ptaLevyAmount: ptaAmt,
          totalExpected,
          updatedBy: firebaseUser.uid,
          updatedAt: serverTimestamp(),
        });
      } else {
        batch.set(doc(db, 'hostelFeeStructures', id), {
          hostelWing: safeWing,
          term: data.term,
          academicSessionId: data.academicSessionId,
          academicSessionName: clampString(data.academicSessionName, VALIDATION_LIMITS.sessionNameMax),
          hostelSchoolFeesAmount: hostelSchoolAmt,
          examFeesAmount: examAmt,
          ptaLevyAmount: ptaAmt,
          totalExpected,
          updatedBy: firebaseUser.uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }

      if (data.applyToExistingStudents) {
        const wingLower = safeWing.toLowerCase();
        const isAllWing =
          wingLower === 'all hostel students' || wingLower === 'all' || wingLower === 'default';
        const matchingStudents = hostelStudents.filter(
          (hs) =>
            hs.hostelFeeAmount !== 0 &&
            (isAllWing || (hs.hostelWing || '').trim().toLowerCase() === wingLower)
        );
        matchingStudents.slice(0, 150).forEach((hs) => {
          batch.update(doc(db, 'hostelStudents', hs.id), {
            hostelFeeAmount: 0,
            updatedAt: serverTimestamp(),
          });
        });
      }

      await batch.commit();
      await logAuditAction(
        'UPDATE_HOSTEL_FEE_STRUCTURE',
        'FeeStructure',
        id,
        `Configured Hostel Fee Structure (${safeWing} · ${data.term}): Hostel School Fee ${settings.currencySymbol}${hostelSchoolAmt.toLocaleString()}, Exam ${settings.currencySymbol}${examAmt.toLocaleString()}, PTA ${settings.currencySymbol}${ptaAmt.toLocaleString()}`
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `hostelFeeStructures/${id}`);
    }
  }

  async function deleteHostelFeeStructure(id: string) {
    const prev = hostelFeeStructures;
    setHostelFeeStructures((list) => list.filter((fs) => fs.id !== id));
    try {
      await deleteDoc(doc(db, 'hostelFeeStructures', id));
      void logAuditAction(
        'DELETE_HOSTEL_FEE_STRUCTURE',
        'FeeStructure',
        id,
        `Removed hostel fee structure ${id}`
      );
    } catch (err) {
      setHostelFeeStructures(prev);
      handleFirestoreError(err, OperationType.DELETE, `hostelFeeStructures/${id}`);
    }
  }

  async function recordPayment(data: {
    student: Student;
    academicSessionId: string;
    academicSessionName: string;
    term: TermName;
    feeCategory: FeeCategory;
    amountPaid: number;
    paymentDate: string;
    paymentMethod: PaymentMethod;
    referenceNumber: string;
    notes: string;
    resultingBalanceAfter: number;
  }): Promise<PaymentRecord> {
    if (!firebaseUser || !userProfile) throw new Error('Not authenticated');
    const refKey = normalizeRefKey(data.referenceNumber);

    // Check duplicate reference proactively before atomic batch commit
    try {
      const refSnap = await getDoc(doc(db, 'paymentRefs', refKey));
      if (refSnap.exists()) {
        throw new Error(
          `Duplicate transaction blocked: Reference "${data.referenceNumber}" has already been recorded.`
        );
      }
    } catch (err) {
      if (err instanceof Error && err.message.includes('Duplicate transaction')) {
        throw err;
      }
      handleFirestoreError(err, OperationType.GET, `paymentRefs/${refKey}`);
    }

    const paymentId = generateEntityId('pay');
    const receiptNumber = generateReceiptNumber();
    const paymentMonth = data.paymentDate.slice(0, 7);
    const paymentYear = Number(data.paymentDate.slice(0, 4));

    const payload = {
      studentId: data.student.id,
      studentName: clampString(data.student.fullName, VALIDATION_LIMITS.fullNameMax),
      admissionNumber: clampString(data.student.admissionNumber, VALIDATION_LIMITS.admissionNumberMax),
      className: clampString(data.student.className, VALIDATION_LIMITS.classNameMax),
      academicSessionId: data.academicSessionId,
      academicSessionName: clampString(data.academicSessionName, VALIDATION_LIMITS.sessionNameMax),
      term: data.term,
      feeCategory: data.feeCategory,
      amountPaid: Number(data.amountPaid),
      paymentDate: data.paymentDate,
      paymentMonth,
      paymentYear,
      paymentMethod: data.paymentMethod,
      referenceNumber: clampString(data.referenceNumber, VALIDATION_LIMITS.referenceNumberMax),
      refKey,
      receiptNumber,
      notes: clampString(data.notes || '', VALIDATION_LIMITS.notesMax),
      status: PaymentStatus.RECORDED,
      correctionReason: '',
      recordedByUid: firebaseUser.uid,
      recordedByName: clampString(userProfile.displayName, VALIDATION_LIMITS.displayNameMax),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };

    try {
      const batch = writeBatch(db);
      batch.set(doc(db, 'payments', paymentId), payload);
      batch.set(doc(db, 'paymentRefs', refKey), {
        paymentId,
        referenceNumber: payload.referenceNumber,
        recordedByUid: firebaseUser.uid,
        createdAt: serverTimestamp(),
      });
      await batch.commit();

      void logAuditAction(
        'RECORD_PAYMENT',
        'Payment',
        paymentId,
        `Recorded ${settings.currencySymbol}${payload.amountPaid.toLocaleString()} (${payload.feeCategory}) for ${payload.studentName} [${receiptNumber}]`
      );

      void createNotification({
        type: data.resultingBalanceAfter <= 0 ? 'payment_completed' : 'new_payment',
        title:
          data.resultingBalanceAfter <= 0
            ? `Full Payment Completed: ${data.student.fullName}`
            : `New Fee Payment Recorded: ${data.student.fullName}`,
        message: `${settings.currencySymbol}${payload.amountPaid.toLocaleString()} received under ${payload.feeCategory} (${receiptNumber}).`,
        relatedEntityId: paymentId,
      });

      return { id: paymentId, ...payload };
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `payments/${paymentId}`);
    }
  }

  async function recordQuickStudentPayment(params: {
    ledger: StudentLedgerSummary;
    sessionId: string;
    sessionName: string;
    term: TermName;
    amountPaid: number;
    paymentMethod?: PaymentMethod;
    referenceNumber?: string;
    paymentDate?: string;
    notes?: string;
  }): Promise<{ primaryPayment: PaymentRecord; remainingBalance: number }> {
    if (!firebaseUser || !userProfile) throw new Error('Not authenticated');
    const amount = Number(params.amountPaid);
    if (!Number.isFinite(amount) || amount <= 0) {
      throw new Error('Please enter a valid payment amount greater than zero.');
    }

    const baseRef = clampString(
      params.referenceNumber?.trim() || generateReferenceNumber(),
      VALIDATION_LIMITS.referenceNumberMax
    );
    const baseRefKey = normalizeRefKey(baseRef);

    // Check duplicate reference if caller supplied a specific bank/Moniepoint reference
    if (params.referenceNumber?.trim()) {
      const refSnap = await getDoc(doc(db, 'paymentRefs', baseRefKey));
      if (refSnap.exists()) {
        throw new Error(
          `Duplicate transaction blocked: Reference "${params.referenceNumber}" was already recorded.`
        );
      }
    }

    // Compute exact cumulative paid per category for this session/term
    const sumCat = (cat: FeeCategory) =>
      params.ledger.payments
        .filter((p) => p.feeCategory === cat)
        .reduce((s, p) => s + p.amountPaid, 0);

    const remSchool = Math.max(0, params.ledger.expectedSchoolFees - sumCat(FeeCategory.SCHOOL_FEES));
    const remComp = Math.max(0, params.ledger.expectedComputerFees - sumCat(FeeCategory.COMPUTER_FEES));
    const remExam = Math.max(0, params.ledger.expectedExamFees - sumCat(FeeCategory.EXAM_FEES));
    const remPta = Math.max(0, params.ledger.expectedPtaLevy - sumCat(FeeCategory.PTA_LEVY));

    const allocations: { category: FeeCategory; amount: number }[] = [];
    let left = amount;

    if (remSchool > 0 && left > 0) {
      const take = Math.min(left, remSchool);
      allocations.push({ category: FeeCategory.SCHOOL_FEES, amount: take });
      left -= take;
    }
    if (remComp > 0 && left > 0) {
      const take = Math.min(left, remComp);
      allocations.push({ category: FeeCategory.COMPUTER_FEES, amount: take });
      left -= take;
    }
    if (remExam > 0 && left > 0) {
      const take = Math.min(left, remExam);
      allocations.push({ category: FeeCategory.EXAM_FEES, amount: take });
      left -= take;
    }
    if (remPta > 0 && left > 0) {
      const take = Math.min(left, remPta);
      allocations.push({ category: FeeCategory.PTA_LEVY, amount: take });
      left -= take;
    }
    if (left > 0) {
      if (params.ledger.isHostelStudent) {
        if (allocations.length > 0) {
          allocations[allocations.length - 1].amount += left;
        } else {
          allocations.push({
            category:
              params.ledger.expectedComputerFees > 0
                ? FeeCategory.COMPUTER_FEES
                : FeeCategory.EXAM_FEES,
            amount: left,
          });
        }
      } else if (allocations.length > 0 && allocations[0].category === FeeCategory.SCHOOL_FEES) {
        allocations[0].amount += left;
      } else {
        allocations.push({ category: FeeCategory.SCHOOL_FEES, amount: left });
      }
    }

    const paymentDate = params.paymentDate || new Date().toISOString().slice(0, 10);
    const paymentMonth = paymentDate.slice(0, 7);
    const paymentYear = Number(paymentDate.slice(0, 4));
    const method = params.paymentMethod || PaymentMethod.CASH;
    const totalPaidPreviously = params.ledger.payments.reduce((s, p) => s + p.amountPaid, 0);
    const remainingBalance = Math.max(0, params.ledger.totalExpected - (totalPaidPreviously + amount));

    const batch = writeBatch(db);
    let primaryPayment: PaymentRecord | null = null;

    allocations.forEach((alloc, idx) => {
      const paymentId = generateEntityId('pay');
      const receiptNumber = generateReceiptNumber();
      const refNum = allocations.length === 1 ? baseRef : `${baseRef}_${idx + 1}`;
      const refKey = normalizeRefKey(refNum);

      const payload = {
        studentId: params.ledger.student.id,
        studentName: clampString(params.ledger.student.fullName, VALIDATION_LIMITS.fullNameMax),
        admissionNumber: clampString(
          params.ledger.student.admissionNumber,
          VALIDATION_LIMITS.admissionNumberMax
        ),
        className: clampString(params.ledger.student.className, VALIDATION_LIMITS.classNameMax),
        academicSessionId: params.sessionId,
        academicSessionName: clampString(params.sessionName, VALIDATION_LIMITS.sessionNameMax),
        term: params.term,
        feeCategory: alloc.category,
        amountPaid: Number(alloc.amount),
        paymentDate,
        paymentMonth,
        paymentYear,
        paymentMethod: method,
        referenceNumber: clampString(refNum, VALIDATION_LIMITS.referenceNumberMax),
        refKey,
        receiptNumber,
        notes: clampString(
          params.notes || (remainingBalance === 0 ? 'Full fee settlement' : 'Installment payment'),
          VALIDATION_LIMITS.notesMax
        ),
        status: PaymentStatus.RECORDED,
        correctionReason: '',
        recordedByUid: firebaseUser.uid,
        recordedByName: clampString(userProfile.displayName, VALIDATION_LIMITS.displayNameMax),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };

      batch.set(doc(db, 'payments', paymentId), payload);
      batch.set(doc(db, 'paymentRefs', refKey), {
        paymentId,
        referenceNumber: payload.referenceNumber,
        recordedByUid: firebaseUser.uid,
        createdAt: serverTimestamp(),
      });

      if (!primaryPayment) {
        primaryPayment = { id: paymentId, ...payload };
      }
    });

    try {
      await batch.commit();
      void logAuditAction(
        'RECORD_PAYMENT',
        'Payment',
        primaryPayment!.id,
        `Recorded ${settings.currencySymbol}${amount.toLocaleString()} for ${params.ledger.student.fullName} (Balance: ${settings.currencySymbol}${remainingBalance.toLocaleString()})`
      );
      void createNotification({
        type: remainingBalance <= 0 ? 'payment_completed' : 'new_payment',
        title:
          remainingBalance <= 0
            ? `Full Payment Completed: ${params.ledger.student.fullName}`
            : `Fee Payment Recorded: ${params.ledger.student.fullName}`,
        message: `${settings.currencySymbol}${amount.toLocaleString()} via ${method}. Remaining balance: ${settings.currencySymbol}${remainingBalance.toLocaleString()}.`,
        relatedEntityId: primaryPayment!.id,
      });

      return { primaryPayment: primaryPayment!, remainingBalance };
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, 'payments/quickPayment');
    }
  }

  async function markStudentFullyPaid(params: {
    ledger: StudentLedgerSummary;
    sessionId: string;
    sessionName: string;
    term: TermName;
    paymentMethod?: PaymentMethod;
    customTotalFee?: number;
  }): Promise<PaymentRecord> {
    let effectiveLedger = params.ledger;

    if (effectiveLedger.totalExpected <= 0) {
      const feeToSet = Number(params.customTotalFee) || 0;
      if (feeToSet <= 0) {
        throw new Error('NO_FEE_STRUCTURE');
      }
      await saveFeeStructure({
        className: effectiveLedger.student.className,
        term: params.term,
        academicSessionId: params.sessionId,
        academicSessionName: params.sessionName,
        schoolFeesAmount: feeToSet,
        computerFeesAmount: 0,
        examFeesAmount: 0,
        ptaLevyAmount: 0,
      });
      const paidSoFar = effectiveLedger.payments.reduce((s, p) => s + p.amountPaid, 0);
      effectiveLedger = {
        ...effectiveLedger,
        expectedSchoolFees: feeToSet,
        expectedComputerFees: 0,
        expectedExamFees: 0,
        expectedPtaLevy: 0,
        totalExpected: feeToSet,
        balance: Math.max(0, feeToSet - paidSoFar),
      };
    }

    const totalPaidSoFar = effectiveLedger.payments.reduce((s, p) => s + p.amountPaid, 0);
    const amountRemaining = Math.max(0, effectiveLedger.totalExpected - totalPaidSoFar);
    if (amountRemaining <= 0) {
      throw new Error(`${effectiveLedger.student.fullName} is already marked Fully Paid.`);
    }

    const { primaryPayment } = await recordQuickStudentPayment({
      ledger: effectiveLedger,
      sessionId: params.sessionId,
      sessionName: params.sessionName,
      term: params.term,
      amountPaid: amountRemaining,
      paymentMethod: params.paymentMethod || PaymentMethod.CASH,
      notes: 'Marked Fully Paid',
    });
    return primaryPayment;
  }

  async function markStudentComputerFeePaid(params: {
    ledger: StudentLedgerSummary;
    sessionId: string;
    sessionName: string;
    term: TermName;
    paymentMethod?: PaymentMethod;
  }): Promise<PaymentRecord> {
    if (!firebaseUser || !userProfile) throw new Error('Not authenticated');
    if (params.ledger.status === StudentFeeStatus.SCHOLARSHIP) {
      throw new Error(`${params.ledger.student.fullName} is on Scholarship (Exempt).`);
    }

    const cumCompPaid = params.ledger.payments
      .filter((p) => p.feeCategory === FeeCategory.COMPUTER_FEES)
      .reduce((s, p) => s + p.amountPaid, 0);
    const targetComp =
      params.ledger.expectedComputerFees > 0
        ? params.ledger.expectedComputerFees
        : isJss1Or2ClassName(params.ledger.student.className)
          ? 2000
          : 0;
    const compDue = Math.max(0, targetComp - cumCompPaid);
    if (compDue <= 0) {
      throw new Error(`${params.ledger.student.fullName}'s Computer Fee is already paid.`);
    }

    const todayIso = new Date().toISOString().slice(0, 10);
    const refNumber = generateReferenceNumber();
    const balanceAfter = Math.max(0, params.ledger.balance - compDue);

    return recordPayment({
      student: params.ledger.student,
      academicSessionId: params.sessionId,
      academicSessionName: params.sessionName,
      term: params.term,
      feeCategory: FeeCategory.COMPUTER_FEES,
      amountPaid: compDue,
      paymentDate: todayIso,
      paymentMethod: params.paymentMethod || PaymentMethod.CASH,
      referenceNumber: refNumber,
      notes: 'Computer Fee marked paid (JSS 1 & JSS 2)',
      resultingBalanceAfter: balanceAfter,
    });
  }

  async function settleJssComputerFees(params: {
    ledgers: StudentLedgerSummary[];
    sessionId: string;
    sessionName: string;
    term: TermName;
    mode: 'COMP_ONLY' | 'ALL_FEES_WITH_COMP';
    paymentMethod?: PaymentMethod;
  }): Promise<{ updatedCount: number; totalAdded: number }> {
    if (!firebaseUser || !userProfile) throw new Error('Not authenticated');

    const method = params.paymentMethod || PaymentMethod.CASH;
    const todayIso = new Date().toISOString().slice(0, 10);
    const paymentMonth = todayIso.slice(0, 7);
    const paymentYear = Number(todayIso.slice(0, 4));

    const jssTargets = params.ledgers.filter(
      (l) =>
        l.student.status === 'Active' &&
        l.status !== StudentFeeStatus.SCHOLARSHIP &&
        isJss1Or2ClassName(l.student.className)
    );

    const stagedItems: { ledger: StudentLedgerSummary; category: FeeCategory; amount: number }[] = [];

    jssTargets.forEach((l) => {
      const sumCat = (cat: FeeCategory) =>
        l.payments.filter((p) => p.feeCategory === cat).reduce((s, p) => s + p.amountPaid, 0);

      const targetComp = l.expectedComputerFees > 0 ? l.expectedComputerFees : 2000;
      const compDue = Math.max(0, targetComp - sumCat(FeeCategory.COMPUTER_FEES));

      if (params.mode === 'COMP_ONLY') {
        if (compDue > 0) {
          stagedItems.push({ ledger: l, category: FeeCategory.COMPUTER_FEES, amount: compDue });
        }
        return;
      }

      const targetSchool = l.isHostelStudent
        ? 0
        : l.expectedSchoolFees > 0
          ? l.expectedSchoolFees
          : 3700;
      const targetExam = l.expectedExamFees > 0 ? l.expectedExamFees : 1200;
      const targetPta = l.expectedPtaLevy > 0 ? l.expectedPtaLevy : 700;

      const schoolDue = Math.max(0, targetSchool - sumCat(FeeCategory.SCHOOL_FEES));
      const examDue = Math.max(0, targetExam - sumCat(FeeCategory.EXAM_FEES));
      const ptaDue = Math.max(0, targetPta - sumCat(FeeCategory.PTA_LEVY));

      if (schoolDue > 0) {
        stagedItems.push({ ledger: l, category: FeeCategory.SCHOOL_FEES, amount: schoolDue });
      }
      if (compDue > 0) {
        stagedItems.push({ ledger: l, category: FeeCategory.COMPUTER_FEES, amount: compDue });
      }
      if (examDue > 0) {
        stagedItems.push({ ledger: l, category: FeeCategory.EXAM_FEES, amount: examDue });
      }
      if (ptaDue > 0) {
        stagedItems.push({ ledger: l, category: FeeCategory.PTA_LEVY, amount: ptaDue });
      }
    });

    if (stagedItems.length === 0) {
      return { updatedCount: 0, totalAdded: 0 };
    }

    const updatedStudents = new Set(stagedItems.map((it) => it.ledger.student.id));
    let totalAdded = 0;
    const chunkSize = 150; // 150 items * 2 docs = 300 ops per batch

    for (let i = 0; i < stagedItems.length; i += chunkSize) {
      const slice = stagedItems.slice(i, i + chunkSize);
      const batch = writeBatch(db);
      slice.forEach((item, idx) => {
        const paymentId = generateEntityId('pay');
        const refNum = `${generateReferenceNumber()}_J${i + idx + 1}`;
        const refKey = normalizeRefKey(refNum);
        const stu = item.ledger.student;

        batch.set(doc(db, 'payments', paymentId), {
          studentId: stu.id,
          studentName: clampString(stu.fullName, VALIDATION_LIMITS.fullNameMax),
          admissionNumber: clampString(stu.admissionNumber, VALIDATION_LIMITS.admissionNumberMax),
          className: clampString(stu.className, VALIDATION_LIMITS.classNameMax),
          academicSessionId: params.sessionId,
          academicSessionName: clampString(params.sessionName, VALIDATION_LIMITS.sessionNameMax),
          term: params.term,
          feeCategory: item.category,
          amountPaid: item.amount,
          paymentDate: todayIso,
          paymentMonth,
          paymentYear,
          paymentMethod: method,
          referenceNumber: clampString(refNum, VALIDATION_LIMITS.referenceNumberMax),
          refKey,
          receiptNumber: generateReceiptNumber(),
          notes:
            item.category === FeeCategory.COMPUTER_FEES
              ? 'Computer Fee marked paid (JSS 1 & JSS 2)'
              : 'Settled JSS 1 & JSS 2 fees with Computer Fee',
          status: PaymentStatus.RECORDED,
          correctionReason: '',
          recordedByUid: firebaseUser.uid,
          recordedByName: clampString(userProfile.displayName, VALIDATION_LIMITS.displayNameMax),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        batch.set(doc(db, 'paymentRefs', refKey), {
          paymentId,
          referenceNumber: clampString(refNum, VALIDATION_LIMITS.referenceNumberMax),
          recordedByUid: firebaseUser.uid,
          createdAt: serverTimestamp(),
        });
        totalAdded += item.amount;
      });
      await batch.commit();
    }

    void logAuditAction(
      'SETTLE_JSS_COMPUTER_FEE',
      'Payment',
      params.sessionId,
      `Marked Computer Fee / JSS 1 & 2 fees paid for ${updatedStudents.size} student(s) (${settings.currencySymbol}${totalAdded.toLocaleString()})`
    );

    return { updatedCount: updatedStudents.size, totalAdded };
  }

  async function correctPayment(
    payment: PaymentRecord,
    updates: {
      feeCategory: FeeCategory;
      amountPaid: number;
      paymentDate: string;
      paymentMethod: PaymentMethod;
      notes: string;
      status: PaymentStatus;
      correctionReason: string;
    }
  ) {
    try {
      await updateDoc(doc(db, 'payments', payment.id), {
        feeCategory: updates.feeCategory,
        amountPaid: Number(updates.amountPaid),
        paymentDate: updates.paymentDate,
        paymentMonth: updates.paymentDate.slice(0, 7),
        paymentYear: Number(updates.paymentDate.slice(0, 4)),
        paymentMethod: updates.paymentMethod,
        notes: clampString(updates.notes, VALIDATION_LIMITS.notesMax),
        status: updates.status,
        correctionReason: clampString(updates.correctionReason, VALIDATION_LIMITS.reasonMax),
        updatedAt: serverTimestamp(),
      });
      await logAuditAction(
        'EDIT_PAYMENT',
        'Payment',
        payment.id,
        `${updates.status} payment ${payment.receiptNumber} (${payment.studentName}): ${updates.correctionReason}`
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `payments/${payment.id}`);
    }
  }

  async function deletePayment(paymentId: string) {
    const prev = payments;
    const target = payments.find((p) => p.id === paymentId);
    setPayments((list) => list.filter((p) => p.id !== paymentId));
    try {
      const refs: DocumentReference[] = [doc(db, 'payments', paymentId)];
      const refKey =
        target?.refKey || (target?.referenceNumber ? normalizeRefKey(target.referenceNumber) : '');
      if (refKey) {
        refs.push(doc(db, 'paymentRefs', refKey));
      }
      await commitDeleteRefs(refs);
      void logAuditAction(
        'DELETE_PAYMENT',
        'Payment',
        paymentId,
        `Deleted payment ${target?.receiptNumber || paymentId} (${target?.studentName || 'Student'})`
      );
    } catch (err) {
      setPayments(prev);
      handleFirestoreError(err, OperationType.DELETE, `payments/${paymentId}`);
    }
  }

  async function registerHostelStudent(data: {
    fullName: string;
    fullNameArabic?: string;
    gender?: StudentGender | '';
    admissionNumber?: string;
    className?: string;
    hostelWing?: string;
    guardianName?: string;
    guardianPhone?: string;
    academicSessionId: string;
    academicSessionName: string;
    hostelFeeAmount: number;
    status?: StudentStatus;
  }): Promise<string> {
    if (!firebaseUser) throw new Error('Not signed in');
    const bilingual = ensureBilingualStudentNames(data.fullName, data.fullNameArabic || '');
    const safeFullName = clampString(bilingual.fullName, VALIDATION_LIMITS.fullNameMax);
    const safeFullNameArabic = clampString(bilingual.fullNameArabic, VALIDATION_LIMITS.fullNameMax);
    if (!safeFullName) {
      throw new Error('Please enter a student name.');
    }

    const existingAdmSet = new Set(
      hostelStudents.map((s) => s.admissionNumber.trim().toLowerCase())
    );
    let adm = clampString(data.admissionNumber || '', VALIDATION_LIMITS.admissionNumberMax)
      .replace(/[^a-zA-Z0-9_/-]/g, '');
    if (adm && existingAdmSet.has(adm.toLowerCase())) {
      throw new Error(`Hostel ID "${adm}" is already assigned to another hostel student.`);
    }
    if (!adm) {
      let seq = hostelStudents.length + 1;
      while (existingAdmSet.has(`hst${String(seq).padStart(3, '0')}`)) {
        seq += 1;
      }
      adm = `HST${String(seq).padStart(3, '0')}`;
    }

    const hostelStudentId = generateEntityId('hstu');
    try {
      const batch = writeBatch(db);
      batch.set(doc(db, 'hostelStudents', hostelStudentId), {
        fullName: safeFullName,
        fullNameArabic: safeFullNameArabic,
        gender: data.gender === 'Male' || data.gender === 'Female' ? data.gender : '',
        admissionNumber: adm,
        className: clampString(data.className || '', VALIDATION_LIMITS.classNameMax),
        hostelWing: clampString(data.hostelWing || '', VALIDATION_LIMITS.hostelWingMax),
        guardianName: clampString(
          data.guardianName || 'Parent / Guardian',
          VALIDATION_LIMITS.guardianNameMax
        ),
        academicSessionId: data.academicSessionId,
        academicSessionName: clampString(
          data.academicSessionName,
          VALIDATION_LIMITS.sessionNameMax
        ),
        hostelFeeAmount: Math.max(0, Number(data.hostelFeeAmount) || 0),
        status: data.status === 'Inactive' ? 'Inactive' : 'Active',
        createdBy: firebaseUser.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      batch.set(doc(db, 'hostelStudents', hostelStudentId, 'private', 'contact'), {
        hostelStudentId,
        guardianPhone: clampString(
          data.guardianPhone || 'Not provided',
          VALIDATION_LIMITS.guardianPhoneMax
        ),
        updatedBy: firebaseUser.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      await batch.commit();
      void logAuditAction(
        'REGISTER_HOSTEL_STUDENT',
        'HostelStudent',
        hostelStudentId,
        `Added hostel student ${safeFullName} (${adm})`
      );
      return hostelStudentId;
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `hostelStudents/${hostelStudentId}`);
    }
  }

  async function bulkRegisterHostelStudents(params: {
    entries: {
      fullName: string;
      fullNameArabic?: string;
      gender?: StudentGender | '';
      admissionNumber?: string;
      className?: string;
      hostelWing?: string;
      guardianName?: string;
      guardianPhone?: string;
      hostelFeeAmount?: number;
    }[];
    defaultHostelFeeAmount: number;
    defaultWing?: string;
    academicSessionId: string;
    academicSessionName: string;
  }): Promise<{ importedCount: number; skippedDuplicates: string[] }> {
    if (!firebaseUser) throw new Error('Not signed in');
    const cleanedEntries = params.entries
      .map((entry) => {
        const bilingual = ensureBilingualStudentNames(
          entry.fullName || '',
          entry.fullNameArabic || ''
        );
        return {
          ...entry,
          fullName: clampString(bilingual.fullName, VALIDATION_LIMITS.fullNameMax),
          fullNameArabic: clampString(bilingual.fullNameArabic, VALIDATION_LIMITS.fullNameMax),
          gender: entry.gender === 'Male' || entry.gender === 'Female' ? entry.gender : ('' as const),
        };
      })
      .filter((entry) => entry.fullName.length > 0)
      .sort(compareStudentsMaleFirst);

    if (cleanedEntries.length === 0) {
      throw new Error('No valid hostel student names were found.');
    }

    const existingAdmSet = new Set(
      hostelStudents.map((s) => s.admissionNumber.trim().toLowerCase())
    );
    let maxSeq = 0;
    hostelStudents.forEach((s) => {
      const m = /^HST(\d+)$/i.exec(s.admissionNumber.trim());
      if (m) {
        const num = Number(m[1]);
        if (num > maxSeq) maxSeq = num;
      }
    });

    const nextHostelAdm = () => {
      do {
        maxSeq += 1;
      } while (existingAdmSet.has(`hst${String(maxSeq).padStart(3, '0')}`));
      const code = `HST${String(maxSeq).padStart(3, '0')}`;
      existingAdmSet.add(code.toLowerCase());
      return code;
    };

    const skippedDuplicates: string[] = [];
    const recordsToCreate: {
      hostelStudentId: string;
      fullName: string;
      fullNameArabic: string;
      gender: StudentGender | '';
      admissionNumber: string;
      className: string;
      hostelWing: string;
      guardianName: string;
      guardianPhone: string;
      hostelFeeAmount: number;
    }[] = [];

    for (const entry of cleanedEntries) {
      let adm = clampString(entry.admissionNumber || '', VALIDATION_LIMITS.admissionNumberMax)
        .replace(/[^a-zA-Z0-9_/-]/g, '');
      if (adm && existingAdmSet.has(adm.toLowerCase())) {
        skippedDuplicates.push(`${entry.fullName} (${adm})`);
        continue;
      }
      if (!adm) {
        adm = nextHostelAdm();
      } else {
        existingAdmSet.add(adm.toLowerCase());
      }

      recordsToCreate.push({
        hostelStudentId: generateEntityId('hstu'),
        fullName: entry.fullName,
        fullNameArabic: entry.fullNameArabic,
        gender: entry.gender,
        admissionNumber: adm,
        className: clampString(entry.className || '', VALIDATION_LIMITS.classNameMax),
        hostelWing: clampString(
          entry.hostelWing ?? params.defaultWing ?? '',
          VALIDATION_LIMITS.hostelWingMax
        ),
        guardianName: clampString(
          entry.guardianName || 'Parent / Guardian',
          VALIDATION_LIMITS.guardianNameMax
        ),
        guardianPhone: clampString(
          entry.guardianPhone || 'Not provided',
          VALIDATION_LIMITS.guardianPhoneMax
        ),
        hostelFeeAmount: Math.max(
          0,
          Number(entry.hostelFeeAmount ?? params.defaultHostelFeeAmount) || 0
        ),
      });
    }

    if (recordsToCreate.length === 0) {
      return { importedCount: 0, skippedDuplicates };
    }

    const chunkSize = 180;
    try {
      for (let i = 0; i < recordsToCreate.length; i += chunkSize) {
        const chunk = recordsToCreate.slice(i, i + chunkSize);
        const batch = writeBatch(db);
        for (const rec of chunk) {
          batch.set(doc(db, 'hostelStudents', rec.hostelStudentId), {
            fullName: rec.fullName,
            fullNameArabic: rec.fullNameArabic,
            gender: rec.gender,
            admissionNumber: rec.admissionNumber,
            className: rec.className,
            hostelWing: rec.hostelWing,
            guardianName: rec.guardianName,
            academicSessionId: params.academicSessionId,
            academicSessionName: clampString(
              params.academicSessionName,
              VALIDATION_LIMITS.sessionNameMax
            ),
            hostelFeeAmount: rec.hostelFeeAmount,
            status: 'Active',
            createdBy: firebaseUser.uid,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
          batch.set(doc(db, 'hostelStudents', rec.hostelStudentId, 'private', 'contact'), {
            hostelStudentId: rec.hostelStudentId,
            guardianPhone: rec.guardianPhone,
            updatedBy: firebaseUser.uid,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
        await batch.commit();
      }
      void logAuditAction(
        'BULK_IMPORT_HOSTEL_STUDENTS',
        'HostelStudent',
        'hostel',
        `Added ${recordsToCreate.length} hostel student(s)`
      );
      return { importedCount: recordsToCreate.length, skippedDuplicates };
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, 'hostelStudents/bulk');
    }
  }

  async function updateHostelStudent(
    hostelStudentId: string,
    data: {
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
    }
  ) {
    if (!firebaseUser) return;
    try {
      const bilingual = ensureBilingualStudentNames(data.fullName, data.fullNameArabic || '');
      const batch = writeBatch(db);
      batch.update(doc(db, 'hostelStudents', hostelStudentId), {
        fullName: clampString(bilingual.fullName, VALIDATION_LIMITS.fullNameMax),
        fullNameArabic: clampString(bilingual.fullNameArabic, VALIDATION_LIMITS.fullNameMax),
        gender: data.gender === 'Male' || data.gender === 'Female' ? data.gender : '',
        admissionNumber: clampString(data.admissionNumber, VALIDATION_LIMITS.admissionNumberMax),
        className: clampString(data.className || '', VALIDATION_LIMITS.classNameMax),
        hostelWing: clampString(data.hostelWing || '', VALIDATION_LIMITS.hostelWingMax),
        guardianName: clampString(
          data.guardianName || 'Parent / Guardian',
          VALIDATION_LIMITS.guardianNameMax
        ),
        academicSessionId: data.academicSessionId,
        academicSessionName: clampString(
          data.academicSessionName,
          VALIDATION_LIMITS.sessionNameMax
        ),
        hostelFeeAmount: Math.max(0, Number(data.hostelFeeAmount) || 0),
        status: data.status === 'Inactive' ? 'Inactive' : 'Active',
        updatedAt: serverTimestamp(),
      });
      if (data.guardianPhone !== undefined) {
        const contactRef = doc(db, 'hostelStudents', hostelStudentId, 'private', 'contact');
        const contactSnap = await getDoc(contactRef);
        const safePhone = clampString(
          data.guardianPhone || 'Not provided',
          VALIDATION_LIMITS.guardianPhoneMax
        );
        if (contactSnap.exists()) {
          batch.update(contactRef, {
            guardianPhone: safePhone,
            updatedBy: firebaseUser.uid,
            updatedAt: serverTimestamp(),
          });
        } else {
          batch.set(contactRef, {
            hostelStudentId,
            guardianPhone: safePhone,
            updatedBy: firebaseUser.uid,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
      }
      await batch.commit();
      void logAuditAction(
        'UPDATE_HOSTEL_STUDENT',
        'HostelStudent',
        hostelStudentId,
        `Updated hostel student ${data.fullName}`
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `hostelStudents/${hostelStudentId}`);
    }
  }

  async function deleteHostelStudent(hostelStudentId: string) {
    const prev = hostelStudents;
    const prevHp = hostelPayments;
    setHostelStudents((list) => list.filter((s) => s.id !== hostelStudentId));
    setHostelPayments((list) => list.filter((hp) => hp.hostelStudentId !== hostelStudentId));
    try {
      const refsToDelete: DocumentReference[] = [
        doc(db, 'hostelStudents', hostelStudentId, 'private', 'contact'),
        doc(db, 'hostelStudents', hostelStudentId),
      ];
      hostelPayments
        .filter((hp) => hp.hostelStudentId === hostelStudentId)
        .forEach((hp) => refsToDelete.push(doc(db, 'hostelPayments', hp.id)));
      const hpSnap = await getDocs(
        query(collection(db, 'hostelPayments'), where('hostelStudentId', '==', hostelStudentId))
      );
      hpSnap.forEach((d) => refsToDelete.push(doc(db, 'hostelPayments', d.id)));

      await commitDeleteRefs(refsToDelete);
      void logAuditAction(
        'DELETE_HOSTEL_STUDENT',
        'HostelStudent',
        hostelStudentId,
        `Removed hostel student ${hostelStudentId} and their hostel payments`
      );
    } catch (err) {
      setHostelStudents(prev);
      setHostelPayments(prevHp);
      handleFirestoreError(err, OperationType.DELETE, `hostelStudents/${hostelStudentId}`);
    }
  }

  async function recordHostelPayment(data: {
    student: HostelStudent;
    academicSessionId: string;
    academicSessionName: string;
    term: TermName;
    amountPaid: number;
    paymentDate?: string;
    paymentMethod: PaymentMethod;
    referenceNumber?: string;
    notes?: string;
  }): Promise<HostelPaymentRecord> {
    if (!firebaseUser || !userProfile) throw new Error('Not authenticated');
    const amountPaid = Number(data.amountPaid);
    if (!Number.isFinite(amountPaid) || amountPaid <= 0) {
      throw new Error('Please enter a valid hostel fee amount greater than zero.');
    }
    const paymentDate = data.paymentDate || new Date().toISOString().slice(0, 10);
    const paymentMonth = paymentDate.slice(0, 7);
    const paymentYear = Number(paymentDate.slice(0, 4));
    const hostelPaymentId = generateEntityId('hpay');
    const receiptNumber = `HST-${generateReceiptNumber().replace('RCP-', '')}`;
    const referenceNumber = clampString(
      data.referenceNumber?.trim() || generateReferenceNumber(),
      VALIDATION_LIMITS.referenceNumberMax
    );

    const payload = {
      hostelStudentId: data.student.id,
      studentName: clampString(data.student.fullName, VALIDATION_LIMITS.fullNameMax),
      admissionNumber: clampString(
        data.student.admissionNumber,
        VALIDATION_LIMITS.admissionNumberMax
      ),
      hostelWing: clampString(data.student.hostelWing || '', VALIDATION_LIMITS.hostelWingMax),
      academicSessionId: data.academicSessionId,
      academicSessionName: clampString(data.academicSessionName, VALIDATION_LIMITS.sessionNameMax),
      term: data.term,
      amountPaid,
      paymentDate,
      paymentMonth,
      paymentYear,
      paymentMethod: data.paymentMethod,
      referenceNumber,
      receiptNumber,
      notes: clampString(data.notes || 'Hostel fee payment', VALIDATION_LIMITS.notesMax),
      status: PaymentStatus.RECORDED,
      correctionReason: '',
      recordedByUid: firebaseUser.uid,
      recordedByName: clampString(userProfile.displayName, VALIDATION_LIMITS.displayNameMax),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };

    try {
      await setDoc(doc(db, 'hostelPayments', hostelPaymentId), payload);
      void logAuditAction(
        'RECORD_HOSTEL_PAYMENT',
        'HostelPayment',
        hostelPaymentId,
        `Recorded ${settings.currencySymbol}${amountPaid.toLocaleString()} hostel fee for ${payload.studentName} (${data.term})`
      );
      return { id: hostelPaymentId, ...payload };
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `hostelPayments/${hostelPaymentId}`);
    }
  }

  async function correctHostelPayment(
    payment: HostelPaymentRecord,
    updates: {
      amountPaid: number;
      paymentDate: string;
      paymentMethod: PaymentMethod;
      notes: string;
      status: PaymentStatus;
      correctionReason: string;
    }
  ) {
    try {
      await updateDoc(doc(db, 'hostelPayments', payment.id), {
        amountPaid: Number(updates.amountPaid),
        paymentDate: updates.paymentDate,
        paymentMonth: updates.paymentDate.slice(0, 7),
        paymentYear: Number(updates.paymentDate.slice(0, 4)),
        paymentMethod: updates.paymentMethod,
        notes: clampString(updates.notes, VALIDATION_LIMITS.notesMax),
        status: updates.status,
        correctionReason: clampString(updates.correctionReason, VALIDATION_LIMITS.reasonMax),
        updatedAt: serverTimestamp(),
      });
      void logAuditAction(
        'EDIT_HOSTEL_PAYMENT',
        'HostelPayment',
        payment.id,
        `${updates.status} hostel payment ${payment.receiptNumber}: ${updates.correctionReason}`
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `hostelPayments/${payment.id}`);
    }
  }

  async function deleteHostelPayment(paymentId: string) {
    const prev = hostelPayments;
    setHostelPayments((list) => list.filter((p) => p.id !== paymentId));
    try {
      await deleteDoc(doc(db, 'hostelPayments', paymentId));
      void logAuditAction(
        'DELETE_HOSTEL_PAYMENT',
        'HostelPayment',
        paymentId,
        `Deleted hostel payment ${paymentId}`
      );
    } catch (err) {
      setHostelPayments(prev);
      handleFirestoreError(err, OperationType.DELETE, `hostelPayments/${paymentId}`);
    }
  }

  async function ensureDefaultExpenseCategories() {
    if (!firebaseUser || expenseCategories.length > 0) return;
    try {
      const batch = writeBatch(db);
      DEFAULT_EXPENSE_CATEGORIES.forEach((cat, idx) => {
        const id = `expcat_${idx + 1}`;
        batch.set(doc(db, 'expenseCategories', id), {
          name: cat.name,
          description: cat.description,
          isDefault: true,
          createdBy: firebaseUser.uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      });
      await batch.commit();
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'expenseCategories');
    }
  }

  async function createExpenseCategory(name: string, description: string): Promise<string> {
    if (!firebaseUser) throw new Error('Not authenticated');
    const id = generateEntityId('expcat');
    try {
      await setDoc(doc(db, 'expenseCategories', id), {
        name: clampString(name, VALIDATION_LIMITS.categoryNameMax),
        description: clampString(description, VALIDATION_LIMITS.categoryDescMax),
        isDefault: false,
        createdBy: firebaseUser.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      await logAuditAction('CREATE_EXPENSE_CATEGORY', 'ExpenseCategory', id, `Added expense category "${name}"`);
      return id;
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `expenseCategories/${id}`);
    }
  }

  async function recordExpense(data: {
    title: string;
    categoryId: string;
    categoryName: string;
    description: string;
    amount: number;
    expenseDate: string;
    academicSessionId: string;
    term: TermName;
    paymentMethod: PaymentMethod;
    feeBucket?: ExpenseFeeBucket;
    vendorName: string;
    attachmentName: string;
    attachmentReference: string;
  }) {
    if (!firebaseUser || !userProfile) return;
    const id = generateEntityId('exp');
    const safeBucket: ExpenseFeeBucket =
      data.feeBucket === 'Examination Fees' || data.feeBucket === 'Computer Fee'
        ? data.feeBucket
        : 'General';
    try {
      await setDoc(doc(db, 'expenses', id), {
        title: clampString(data.title, VALIDATION_LIMITS.expenseTitleMax),
        categoryId: data.categoryId,
        categoryName: clampString(data.categoryName, VALIDATION_LIMITS.categoryNameMax),
        description: clampString(data.description, VALIDATION_LIMITS.expenseDescMax),
        amount: Number(data.amount),
        expenseDate: data.expenseDate,
        expenseMonth: data.expenseDate.slice(0, 7),
        expenseYear: Number(data.expenseDate.slice(0, 4)),
        academicSessionId: data.academicSessionId,
        term: data.term,
        paymentMethod: data.paymentMethod,
        feeBucket: safeBucket,
        vendorName: clampString(data.vendorName.trim() || 'Direct Purchase', VALIDATION_LIMITS.vendorNameMax),
        attachmentName: clampString(data.attachmentName || '', VALIDATION_LIMITS.attachmentNameMax),
        attachmentReference: clampString(data.attachmentReference || '', VALIDATION_LIMITS.attachmentRefMax),
        recordedByUid: firebaseUser.uid,
        recordedByName: clampString(userProfile.displayName, VALIDATION_LIMITS.displayNameMax),
        editReason: '',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      await logAuditAction(
        'RECORD_EXPENSE',
        'Expense',
        id,
        `Recorded ${safeBucket} expense "${data.title}" (${settings.currencySymbol}${Number(data.amount).toLocaleString()} · ${data.categoryName})`
      );
      await createNotification({
        type: 'new_expense',
        title: `New ${safeBucket === 'General' ? '' : `${safeBucket} `}Expense: ${data.title}`,
        message: `${settings.currencySymbol}${Number(data.amount).toLocaleString()} paid to ${data.vendorName} under ${data.categoryName}.`,
        relatedEntityId: id,
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `expenses/${id}`);
    }
  }

  async function updateExpense(
    expense: ExpenseRecord,
    updates: {
      title: string;
      categoryId: string;
      categoryName: string;
      description: string;
      amount: number;
      expenseDate: string;
      academicSessionId: string;
      term: TermName;
      paymentMethod: PaymentMethod;
      feeBucket?: ExpenseFeeBucket;
      vendorName: string;
      attachmentName: string;
      attachmentReference: string;
      editReason: string;
    }
  ) {
    const safeBucket: ExpenseFeeBucket =
      updates.feeBucket === 'Examination Fees' || updates.feeBucket === 'Computer Fee'
        ? updates.feeBucket
        : 'General';
    try {
      await updateDoc(doc(db, 'expenses', expense.id), {
        title: clampString(updates.title, VALIDATION_LIMITS.expenseTitleMax),
        categoryId: updates.categoryId,
        categoryName: clampString(updates.categoryName, VALIDATION_LIMITS.categoryNameMax),
        description: clampString(updates.description, VALIDATION_LIMITS.expenseDescMax),
        amount: Number(updates.amount),
        expenseDate: updates.expenseDate,
        expenseMonth: updates.expenseDate.slice(0, 7),
        expenseYear: Number(updates.expenseDate.slice(0, 4)),
        academicSessionId: updates.academicSessionId,
        term: updates.term,
        paymentMethod: updates.paymentMethod,
        feeBucket: safeBucket,
        vendorName: clampString(updates.vendorName.trim() || 'Direct Purchase', VALIDATION_LIMITS.vendorNameMax),
        attachmentName: clampString(updates.attachmentName || '', VALIDATION_LIMITS.attachmentNameMax),
        attachmentReference: clampString(updates.attachmentReference || '', VALIDATION_LIMITS.attachmentRefMax),
        editReason: clampString(updates.editReason, VALIDATION_LIMITS.reasonMax),
        updatedAt: serverTimestamp(),
      });
      await logAuditAction(
        'EDIT_EXPENSE',
        'Expense',
        expense.id,
        `Edited expense "${updates.title}": ${updates.editReason}`
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `expenses/${expense.id}`);
    }
  }

  async function deleteExpense(expense: ExpenseRecord) {
    const prevExpenses = expenses;
    setExpenses((prev) => prev.filter((e) => e.id !== expense.id));
    try {
      await deleteDoc(doc(db, 'expenses', expense.id));
      void logAuditAction('DELETE_EXPENSE', 'Expense', expense.id, `Deleted expense "${expense.title}"`);
    } catch (err) {
      setExpenses(prevExpenses);
      handleFirestoreError(err, OperationType.DELETE, `expenses/${expense.id}`);
    }
  }

  async function markNotificationRead(notificationId: string) {
    try {
      await updateDoc(doc(db, 'notifications', notificationId), {
        isRead: true,
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `notifications/${notificationId}`);
    }
  }

  async function updateUserRole(uid: string, nextRole: UserRole, status: 'active' | 'disabled') {
    try {
      await updateDoc(doc(db, 'users', uid), {
        role: nextRole,
        status,
        updatedAt: serverTimestamp(),
      });
      await logAuditAction('UPDATE_USER_ROLE', 'User', uid, `Updated staff access role to ${nextRole} (${status})`);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `users/${uid}`);
    }
  }

  async function restoreFromBackup(payload: Record<string, unknown>) {
    if (!firebaseUser || !userProfile) return;
    // Restore in ordered batches respecting foreign-key existence checks in firestore.rules
    const rawSessions = Array.isArray(payload.sessions) ? (payload.sessions as AcademicSession[]) : [];
    const rawStudents = Array.isArray(payload.students) ? (payload.students as Student[]) : [];
    const rawFees = Array.isArray(payload.feeStructures) ? (payload.feeStructures as FeeStructure[]) : [];
    const rawCategories = Array.isArray(payload.expenseCategories) ? (payload.expenseCategories as ExpenseCategory[]) : [];
    const rawPayments = Array.isArray(payload.payments) ? (payload.payments as PaymentRecord[]) : [];
    const rawExpenses = Array.isArray(payload.expenses) ? (payload.expenses as ExpenseRecord[]) : [];

    try {
      if (rawSessions.length > 0) {
        const b1 = writeBatch(db);
        rawSessions.slice(0, 50).forEach((s) => {
          b1.set(doc(db, 'academicSessions', s.id), {
            name: clampString(s.name, 40),
            startYear: Number(s.startYear),
            endYear: Number(s.endYear),
            isActive: Boolean(s.isActive),
            terms: s.terms?.length ? s.terms : [TermName.FIRST, TermName.SECOND, TermName.THIRD],
            createdBy: firebaseUser.uid,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        });
        await b1.commit();
      }

      if (rawStudents.length > 0 || rawFees.length > 0 || rawCategories.length > 0) {
        const b2 = writeBatch(db);
        rawStudents.slice(0, 150).forEach((st) => {
          b2.set(doc(db, 'students', st.id), {
            fullName: clampString(st.fullName, 120),
            fullNameArabic: clampString(st.fullNameArabic || '', 120),
            gender: st.gender === 'Male' || st.gender === 'Female' ? st.gender : '',
            admissionNumber: clampString(st.admissionNumber, 40),
            className: clampString(st.className, 80),
            guardianName: clampString(st.guardianName, 120),
            academicSessionId: st.academicSessionId,
            academicSessionName: clampString(st.academicSessionName, 40),
            status: st.status === 'Inactive' ? 'Inactive' : 'Active',
            isScholarship: Boolean(st.isScholarship),
            scholarshipNote: clampString(st.scholarshipNote || '', 160),
            createdBy: firebaseUser.uid,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        });
        rawFees.slice(0, 100).forEach((fs) => {
          b2.set(doc(db, 'feeStructures', fs.id), {
            className: clampString(fs.className, 80),
            term: fs.term,
            academicSessionId: fs.academicSessionId,
            academicSessionName: clampString(fs.academicSessionName, 40),
            schoolFeesAmount: Number(fs.schoolFeesAmount),
            computerFeesAmount: Number(fs.computerFeesAmount) || 0,
            examFeesAmount: Number(fs.examFeesAmount),
            ptaLevyAmount: Number(fs.ptaLevyAmount),
            totalExpected: Number(fs.totalExpected),
            updatedBy: firebaseUser.uid,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        });
        rawCategories.slice(0, 50).forEach((cat) => {
          b2.set(doc(db, 'expenseCategories', cat.id), {
            name: clampString(cat.name, 80),
            description: clampString(cat.description || '', 200),
            isDefault: Boolean(cat.isDefault),
            createdBy: firebaseUser.uid,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        });
        await b2.commit();
      }

      if (rawPayments.length > 0 || rawExpenses.length > 0) {
        const b3 = writeBatch(db);
        rawPayments.slice(0, 150).forEach((p) => {
          const refKey = normalizeRefKey(p.referenceNumber);
          b3.set(doc(db, 'payments', p.id), {
            studentId: p.studentId,
            studentName: clampString(p.studentName, 120),
            admissionNumber: clampString(p.admissionNumber, 40),
            className: clampString(p.className, 40),
            academicSessionId: p.academicSessionId,
            academicSessionName: clampString(p.academicSessionName, 40),
            term: p.term,
            feeCategory: p.feeCategory,
            amountPaid: Number(p.amountPaid),
            paymentDate: p.paymentDate,
            paymentMonth: p.paymentDate.slice(0, 7),
            paymentYear: Number(p.paymentDate.slice(0, 4)),
            paymentMethod: p.paymentMethod,
            referenceNumber: clampString(p.referenceNumber, 64),
            refKey,
            receiptNumber: clampString(p.receiptNumber, 64),
            notes: clampString(p.notes || '', 300),
            status: PaymentStatus.RECORDED,
            correctionReason: '',
            recordedByUid: firebaseUser.uid,
            recordedByName: clampString(userProfile.displayName, 100),
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
          b3.set(doc(db, 'paymentRefs', refKey), {
            paymentId: p.id,
            referenceNumber: clampString(p.referenceNumber, 64),
            recordedByUid: firebaseUser.uid,
            createdAt: serverTimestamp(),
          });
        });
        rawExpenses.slice(0, 150).forEach((e) => {
          b3.set(doc(db, 'expenses', e.id), {
            title: clampString(e.title, 120),
            categoryId: e.categoryId,
            categoryName: clampString(e.categoryName, 80),
            description: clampString(e.description || '', 400),
            amount: Number(e.amount),
            expenseDate: e.expenseDate,
            expenseMonth: e.expenseDate.slice(0, 7),
            expenseYear: Number(e.expenseDate.slice(0, 4)),
            academicSessionId: e.academicSessionId,
            term: e.term,
            paymentMethod: e.paymentMethod,
            feeBucket:
              e.feeBucket === 'Examination Fees' || e.feeBucket === 'Computer Fee'
                ? e.feeBucket
                : 'General',
            vendorName: clampString(e.vendorName, 120),
            attachmentName: clampString(e.attachmentName || '', 160),
            attachmentReference: clampString(e.attachmentReference || '', 200),
            recordedByUid: firebaseUser.uid,
            recordedByName: clampString(userProfile.displayName, 100),
            editReason: '',
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        });
        await b3.commit();
      }

      await logAuditAction(
        'RESTORE_BACKUP',
        'System',
        'backup',
        `Restored backup (${rawStudents.length} students, ${rawPayments.length} payments, ${rawExpenses.length} expenses)`
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'restoreBackup');
    }
  }

  const classOptions = useMemo(() => {
    return schoolClasses.map((cls) => ({
      value: cls.name,
      label: formatClassLabel(cls.name, schoolClasses, language),
      nameArabic: cls.nameArabic,
      id: cls.id,
    }));
  }, [schoolClasses, language]);

  const value = useMemo<FinanceContextValue>(
    () => ({
      authReady,
      firebaseUser,
      userProfile,
      loadingData,
      language,
      setLanguage,
      setActiveTerm,
      signInWithGoogle,
      signInWithEmail,
      registerWithEmail,
      sendResetEmail,
      resendVerificationEmail,
      refreshAuthUser,
      changeUserPassword,
      logout,
      settings,
      sessions,
      schoolClasses,
      classOptions,
      students,
      hostelStudents,
      hostelPayments,
      hostelFeeStructures,
      feeStructures,
      payments,
      expenseCategories,
      expenses,
      auditLogs,
      notifications,
      staffUsers,
      canManageStudents,
      canManageHostelStudents,
      canManageFeeStructures,
      canRecordPayments,
      canManageExpenses,
      canManageSettings,
      canViewAuditLogs,
      canViewGuardianPhone,
      saveSettings,
      createAcademicSession,
      activateAcademicSession,
      createSchoolClass,
      deleteSchoolClass,
      deleteUnlistedFeeStructures,
      reassignStudentsClass,
      deleteUnlistedStudents,
      registerStudent,
      bulkRegisterStudents,
      updateStudent,
      toggleStudentScholarship,
      deleteStudent,
      fetchStudentGuardianPhone,
      saveFeeStructure,
      applyStandardFeeSchedule,
      deleteFeeStructure,
      saveHostelFeeStructure,
      deleteHostelFeeStructure,
      recordPayment,
      markStudentFullyPaid,
      markStudentComputerFeePaid,
      settleJssComputerFees,
      recordQuickStudentPayment,
      correctPayment,
      deletePayment,
      registerHostelStudent,
      bulkRegisterHostelStudents,
      updateHostelStudent,
      deleteHostelStudent,
      recordHostelPayment,
      correctHostelPayment,
      deleteHostelPayment,
      ensureDefaultExpenseCategories,
      createExpenseCategory,
      recordExpense,
      updateExpense,
      deleteExpense,
      markNotificationRead,
      createNotification,
      updateUserRole,
      logAuditAction,
      restoreFromBackup,
    }),
    [
      authReady,
      firebaseUser,
      firebaseUser?.emailVerified,
      userProfile,
      loadingData,
      language,
      settings,
      sessions,
      schoolClasses,
      classOptions,
      students,
      hostelStudents,
      hostelPayments,
      hostelFeeStructures,
      feeStructures,
      payments,
      expenseCategories,
      expenses,
      auditLogs,
      notifications,
      staffUsers,
      canManageStudents,
      canManageHostelStudents,
      canManageFeeStructures,
      canRecordPayments,
      canManageExpenses,
      canManageSettings,
      canViewAuditLogs,
      canViewGuardianPhone,
    ]
  );

  return <FinanceContext.Provider value={value}>{children}</FinanceContext.Provider>;
}

export function useFinance() {
  const ctx = useContext(FinanceContext);
  if (!ctx) throw new Error('useFinance must be used within FinanceProvider');
  return ctx;
}
