export type AppLanguage = 'en' | 'ar' | 'both';

export function bi(lang: AppLanguage, en: string, ar: string): string {
  if (lang === 'ar') return ar;
  if (lang === 'both') return `${en} · ${ar}`;
  return en;
}

export const TRANSLATIONS = {
  // Navigation
  navDashboard: { en: 'Dashboard', ar: 'لوحة التحكم' },
  navOverview: { en: 'Financial Overview', ar: 'الملخص المالي' },
  navStudents: { en: 'Students & Classes', ar: 'الطلاب والفصول' },
  navFeeStructures: { en: 'Fee Structures', ar: 'هيكل الرسوم' },
  navTracking: { en: 'Payment Tracking', ar: 'متابعة المدفوعات' },
  navHostelFees: { en: 'Hostel Students & Fees', ar: 'طلاب ورسوم السكن' },
  navPayments: { en: 'Payments & Receipts', ar: 'المدفوعات والإيصالات' },
  navMonthlyPaymentReg: { en: 'Monthly Payment Register', ar: 'سجل المدفوعات الشهري' },
  navExpenses: { en: 'Weekly & School Expenses', ar: 'المصروفات الأسبوعية والمدرسية' },
  navWeeklyExpenseReg: { en: 'Weekly Expenses', ar: 'المصروفات الأسبوعية' },
  navMonthlyExpenseReg: { en: 'Monthly Expense Register', ar: 'سجل المصروفات الشهري' },
  navReports: { en: 'Financial Reports', ar: 'التقارير المالية' },
  navNotifications: { en: 'Notifications', ar: 'الإشعارات' },
  navAuditLog: { en: 'Audit Log', ar: 'سجل التدقيق' },
  navSettings: { en: 'Sessions & Settings', ar: 'الإعدادات والسنوات الدراسية' },

  // Top Header & Common
  recordFeePayment: { en: 'Record Fee Payment', ar: 'تسجيل دفعة رسوم' },
  bursaryAndFinance: { en: 'Bursary & Finance', ar: 'الشؤون المالية والمحاسبة' },
  signOut: { en: 'Sign Out', ar: 'تسجيل الخروج' },
  searchPlaceholder: {
    en: 'Search by name, admission no., or class...',
    ar: 'ابحث بالاسم أو رقم القيد أو الفصل...',
  },
  allClasses: { en: 'All Classes', ar: 'كل الفصول' },
  allSessions: { en: 'All Sessions', ar: 'كل السنوات الدراسية' },
  all: { en: 'All', ar: 'الكل' },
  active: { en: 'Active', ar: 'نشط' },
  inactive: { en: 'Inactive', ar: 'غير نشط' },
  save: { en: 'Save', ar: 'حفظ' },
  cancel: { en: 'Cancel', ar: 'إلغاء' },

  // Unified Students & Classes Form
  unifiedFormTitle: {
    en: 'Unified Student & Class Document Form',
    ar: 'نموذج تسجيل الطلاب والفصول والمستندات الموحد',
  },
  unifiedFormSubtitle: {
    en: 'Add classes in English and/or Arabic, paste or attach your student document, and save all records in one place.',
    ar: 'أضف الفصول بالعربية أو الإنجليزية، وألصق أو أرفق مستند أسماء الطلاب واحفظهم في نموذج واحد.',
  },
  selectOrAddClass: { en: 'Class / Grade', ar: 'الفصل / الصف الدراسي' },
  addNewClassBtn: { en: '+ Add Class (EN / عربي)', ar: '+ إضافة فصل جديد' },
  classNameEnLabel: { en: 'Class Name (English - optional)', ar: 'اسم الفصل (بالإنجليزية - اختياري)' },
  classNameArLabel: { en: 'Class Name (Arabic - optional)', ar: 'اسم الفصل (بالعربية - اختياري)' },
  addClassAction: { en: 'Save Class', ar: 'حفظ الفصل' },
  academicSessionLabel: { en: 'Academic Session', ar: 'العام الدراسي' },
  attachDocumentBtn: {
    en: 'Attach Document (.docx, .txt, .csv, .xlsx)',
    ar: 'إرفاق مستند (.docx, .txt, .csv, .xlsx)',
  },
  studentDocLabel: {
    en: 'Student Names Document (one student per line — English or Arabic)',
    ar: 'قائمة أسماء الطلاب (اسم واحد في كل سطر — عربي أو إنجليزي)',
  },
  saveStudentsBtn: { en: 'Save & Register Students', ar: 'حفظ وتسجيل الطلاب' },
  registeredStudentsTitle: { en: 'Registered Student Records', ar: 'سجل الطلاب المسجلين' },

  // Payment Marking & Gender & Scholarship
  markPaid: { en: 'Mark Paid', ar: 'تحديد كمدفوع' },
  fullyPaid: { en: 'Fully Paid', ar: 'مدفوع بالكامل' },
  partiallyPaid: { en: 'Partially Paid', ar: 'مدفوع جزئياً' },
  unpaid: { en: 'Unpaid', ar: 'غير مدفوع' },
  scholarshipLabel: { en: 'Scholarship', ar: 'منحة دراسية' },
  scholarshipExemptLabel: { en: 'Scholarship · Exempt', ar: 'منحة دراسية · معفى' },
  feePayingLabel: { en: 'Fee Paying', ar: 'يدفع الرسوم' },
  amountPaidInput: { en: 'Amount paid', ar: 'المبلغ المدفوع' },
  payBtn: { en: 'Save Pay', ar: 'حفظ الدفعة' },
  expectedFee: { en: 'Expected Fee', ar: 'الرسوم المطلوبة' },
  paidLabel: { en: 'Paid', ar: 'المدفوع' },
  balanceLabel: { en: 'Balance', ar: 'المتبقي' },
  genderLabel: { en: 'Gender', ar: 'الجنس' },
  maleLabel: { en: 'Male', ar: 'ذكر' },
  femaleLabel: { en: 'Female', ar: 'أنثى' },
  hostelWingLabel: { en: 'Hostel Wing / Room', ar: 'الجناح / الغرفة' },
  hostelFeeLabel: { en: 'Hostel Fee', ar: 'رسوم السكن' },
} as const;

export type TranslationKey = keyof typeof TRANSLATIONS;

export function t(lang: AppLanguage, key: TranslationKey): string {
  const entry = TRANSLATIONS[key];
  return bi(lang, entry.en, entry.ar);
}
