# Security Specification & Payload-First TDD

## 1. Data Invariants
1. **User Identity & Privilege Invariant**: Only verified Firebase Auth users (`email_verified == true`) can access active staff data; non-bootstrapped users self-register strictly with `role: 'viewer'` and `status: 'active'`, and only `super_admin` can modify any user's `role` or `status`.
2. **Student & PII Isolation Invariant**: Student guardian phone numbers (`StudentPrivateContact`) are stored in `/students/{studentId}/private/contact` and can only be read or modified by `super_admin`, `administrator`, or `accountant`, never by `viewer` or unauthenticated users.
3. **Payment Atomicity & Anti-Duplication Invariant**: Every payment creation must reference an existing `/students/{studentId}` and `/academicSessions/{academicSessionId}` and atomically create a unique `/paymentRefs/{refKey}` sentinel in the same batch (`existsAfter`), preventing duplicate transaction reference numbers.
4. **Payment Amount & Category Invariant**: Payment `amountPaid` must be a positive number (`> 0`), `feeCategory` must be one of `'School Fees' | 'Examination Fees' | 'PTA Levy'`, and `createdAt`/`updatedAt` must equal `request.time`.
5. **Expense & Category Integrity Invariant**: Every expense must reference an existing `/expenseCategories/{categoryId}` and `/academicSessions/{academicSessionId}`, have `amount > 0`, and bind `recordedByUid == request.auth.uid` on creation.
6. **Immutable Audit Trail Invariant**: Records in `/auditLogs/{logId}` are append-only by authenticated staff (`performedByUid == request.auth.uid`) and can never be updated or deleted.
7. **Strict Schema & No-Shadow-Field Invariant**: Every `create` enforces exact `keys().hasAll(...)` and `keys().hasOnly(...)` allowlists, and every `update` enforces `affectedKeys().hasOnly(...)` per action branch alongside `isValid[Entity](incoming())`.

## 2. The "Dirty Dozen" Adversarial Payloads
1. **Self-Privilege Escalation (`users/{uid}` create)**: Non-bootstrapped user sends `{ uid, email, displayName, role: 'super_admin', status: 'active', createdAt, updatedAt }` -> MUST fail (`PERMISSION_DENIED`).
2. **Shadow Field Injection (`students/{id}` create)**: Admin sends valid student payload plus `{ isExempted: true }` -> MUST fail (`PERMISSION_DENIED`).
3. **Unverified Email Spoof (`schoolSettings/profile` write)**: Attacker with matching email claim but `email_verified: false` attempts write -> MUST fail (`PERMISSION_DENIED`).
4. **Viewer Reading Guardian Phone PII (`students/{id}/private/contact` get)**: User with `role: 'viewer'` reads `/students/s1/private/contact` -> MUST fail (`PERMISSION_DENIED`).
5. **Viewer Listing Staff Emails (`users` list)**: User with `role: 'viewer'` or `'accountant'` lists `/users` -> MUST fail (`PERMISSION_DENIED`).
6. **Administrator Recording Payment (`payments/{id}` create)**: User with `role: 'administrator'` attempts to record a payment (only `super_admin` or `accountant` allowed) -> MUST fail (`PERMISSION_DENIED`).
7. **Accountant Deleting Student (`students/{id}` delete)**: User with `role: 'accountant'` attempts to delete a student -> MUST fail (`PERMISSION_DENIED`).
8. **Orphan Payment Without Student (`payments/{id}` create)**: Accountant submits payment with non-existent `studentId` -> MUST fail (`PERMISSION_DENIED`).
9. **Duplicate Payment Reference (`paymentRefs/{refKey}` create)**: Accountant attempts to overwrite an existing `/paymentRefs/{refKey}` -> MUST fail (`PERMISSION_DENIED`).
10. **Negative Payment Amount (`payments/{id}` create)**: Accountant submits `amountPaid: -5000` -> MUST fail (`PERMISSION_DENIED`).
11. **ID Poisoning (`students/{1500_char_id}` create)**: Admin creates student with 1500-character document ID -> MUST fail (`PERMISSION_DENIED`).
12. **Audit Log Tampering (`auditLogs/{id}` update/delete)**: Even `super_admin` attempts to update or delete an existing audit log -> MUST fail (`PERMISSION_DENIED`).
