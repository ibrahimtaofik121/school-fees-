/**
 * Security Rules Verification Spec for School Fees & Financial Management System
 * Validates the "Dirty Dozen" adversarial payloads against firestore.rules.
 * Run with @firebase/rules-unit-testing in an emulator environment when available.
 */

export interface DirtyDozenCase {
  id: string;
  collectionPath: string;
  operation: 'create' | 'update' | 'delete' | 'get' | 'list';
  actorRole: 'super_admin' | 'accountant' | 'administrator' | 'viewer' | 'unverified';
  payload?: Record<string, unknown>;
  expectedResult: 'PERMISSION_DENIED';
}

export const dirtyDozenCases: DirtyDozenCase[] = [
  {
    id: 'DD-01-privilege-escalation',
    collectionPath: 'users/attackerUid',
    operation: 'create',
    actorRole: 'viewer',
    payload: {
      uid: 'attackerUid',
      email: 'attacker@example.com',
      displayName: 'Attacker',
      role: 'super_admin',
      status: 'active',
    },
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-02-shadow-field-injection',
    collectionPath: 'students/stu_01',
    operation: 'create',
    actorRole: 'administrator',
    payload: {
      fullName: 'John Doe',
      admissionNumber: 'ST001',
      className: 'JSS 1',
      guardianName: 'Jane Doe',
      academicSessionId: 'sess_2026',
      academicSessionName: '2026/2027',
      status: 'Active',
      isExempted: true,
    },
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-03-unverified-email-spoof',
    collectionPath: 'schoolSettings/profile',
    operation: 'update',
    actorRole: 'unverified',
    payload: { schoolName: 'Hijacked School' },
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-04-viewer-pii-read',
    collectionPath: 'students/stu_01/private/contact',
    operation: 'get',
    actorRole: 'viewer',
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-05-non-superadmin-list-users',
    collectionPath: 'users',
    operation: 'list',
    actorRole: 'accountant',
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-06-administrator-record-payment',
    collectionPath: 'payments/pay_01',
    operation: 'create',
    actorRole: 'administrator',
    payload: { amountPaid: 20000, feeCategory: 'School Fees' },
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-07-accountant-delete-student',
    collectionPath: 'students/stu_01',
    operation: 'delete',
    actorRole: 'accountant',
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-08-orphan-payment',
    collectionPath: 'payments/pay_orphan',
    operation: 'create',
    actorRole: 'accountant',
    payload: { studentId: 'non_existent_student', amountPaid: 5000 },
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-09-duplicate-payment-ref',
    collectionPath: 'paymentRefs/REF_EXISTING',
    operation: 'create',
    actorRole: 'accountant',
    payload: { paymentId: 'pay_dup', referenceNumber: 'EXISTING' },
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-10-negative-payment',
    collectionPath: 'payments/pay_neg',
    operation: 'create',
    actorRole: 'accountant',
    payload: { amountPaid: -5000 },
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-11-id-poisoning',
    collectionPath: `students/${'A'.repeat(256)}`,
    operation: 'create',
    actorRole: 'administrator',
    payload: { fullName: 'Poison' },
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-12-audit-log-tamper',
    collectionPath: 'auditLogs/log_01',
    operation: 'delete',
    actorRole: 'super_admin',
    expectedResult: 'PERMISSION_DENIED',
  },
];
