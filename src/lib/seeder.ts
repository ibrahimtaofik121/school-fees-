import { doc, writeBatch } from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from './firebase';
import { normalizeRefKey } from './validation';

const SAMPLE_STUDENT_IDS = [
  'stu_st001',
  'stu_st002',
  'stu_st003',
  'stu_st004',
  'stu_st005',
  'stu_st006',
];

const SAMPLE_FEE_STRUCTURE_IDS = [
  'fs_p5_2026_t1',
  'fs_jss1_2026_t1',
  'fs_jss2_2026_t1',
  'fs_sss1_2026_t1',
];

const SAMPLE_PAYMENT_IDS = [
  'pay_seed_01',
  'pay_seed_02',
  'pay_seed_03',
  'pay_seed_04',
  'pay_seed_05',
  'pay_seed_06',
  'pay_seed_07',
  'pay_seed_08',
  'pay_seed_09',
];

const SAMPLE_PAYMENT_REFS = [
  'GTB-20261014-001',
  'POS-20261203-002',
  'CSH-20261203-003',
  'ZNB-20261108-004',
  'ZNB-20261205-005',
  'ZNB-20261205-006',
  'PAY-20261208-007',
  'POS-20261210-008',
  'CSH-20261211-009',
];

const SAMPLE_EXPENSE_IDS = [
  'exp_seed_01',
  'exp_seed_02',
  'exp_seed_03',
  'exp_seed_04',
];

const SAMPLE_NOTIFICATION_IDS = ['notif_seed_1', 'notif_seed_2'];
const SAMPLE_AUDIT_LOG_IDS = ['log_seed_init'];

export function hasSeededSampleData(data: {
  payments: { id: string }[];
  students: { id: string }[];
  feeStructures: { id: string }[];
  expenses: { id: string }[];
  notifications: { id: string }[];
  auditLogs: { id: string }[];
}): boolean {
  return (
    data.payments.some((p) => SAMPLE_PAYMENT_IDS.includes(p.id)) ||
    data.students.some((s) => SAMPLE_STUDENT_IDS.includes(s.id)) ||
    data.feeStructures.some((f) => SAMPLE_FEE_STRUCTURE_IDS.includes(f.id)) ||
    data.expenses.some((e) => SAMPLE_EXPENSE_IDS.includes(e.id)) ||
    data.notifications.some((n) => SAMPLE_NOTIFICATION_IDS.includes(n.id)) ||
    data.auditLogs.some((l) => SAMPLE_AUDIT_LOG_IDS.includes(l.id))
  );
}

export async function removeSampleSchoolData() {
  // Batch 1: Child subcollection docs, payments, paymentRefs, expenses, notifications, auditLogs
  const batch1 = writeBatch(db);

  for (const id of SAMPLE_PAYMENT_IDS) {
    batch1.delete(doc(db, 'payments', id));
  }
  for (const ref of SAMPLE_PAYMENT_REFS) {
    batch1.delete(doc(db, 'paymentRefs', normalizeRefKey(ref)));
  }
  for (const id of SAMPLE_EXPENSE_IDS) {
    batch1.delete(doc(db, 'expenses', id));
  }
  for (const id of SAMPLE_FEE_STRUCTURE_IDS) {
    batch1.delete(doc(db, 'feeStructures', id));
  }
  for (const id of SAMPLE_NOTIFICATION_IDS) {
    batch1.delete(doc(db, 'notifications', id));
  }
  for (const id of SAMPLE_AUDIT_LOG_IDS) {
    batch1.delete(doc(db, 'auditLogs', id));
  }
  for (const id of SAMPLE_STUDENT_IDS) {
    batch1.delete(doc(db, 'students', id, 'private', 'contact'));
  }

  try {
    await batch1.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, 'sampleData/batch1');
  }

  // Batch 2: Parent sample student documents
  const batch2 = writeBatch(db);
  for (const id of SAMPLE_STUDENT_IDS) {
    batch2.delete(doc(db, 'students', id));
  }

  try {
    await batch2.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, 'sampleData/students');
  }
}
