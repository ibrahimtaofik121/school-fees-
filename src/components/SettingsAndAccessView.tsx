import React, { useEffect, useState } from 'react';
import { CheckCircle2, Download, KeyRound, Plus, Upload } from 'lucide-react';
import { useFinance } from '@/src/context/FinanceContext';
import { TermName, UserRole } from '@/src/types/finance';

export function SettingsAndAccessView() {
  const {
    settings,
    sessions,
    students,
    feeStructures,
    payments,
    expenses,
    expenseCategories,
    staffUsers,
    userProfile,
    firebaseUser,
    canManageSettings,
    canManageStudents,
    saveSettings,
    createAcademicSession,
    activateAcademicSession,
    updateUserRole,
    changeUserPassword,
    logAuditAction,
    restoreFromBackup,
  } = useFinance();

  const [schoolName, setSchoolName] = useState(settings.schoolName);
  const [schoolNameArabic, setSchoolNameArabic] = useState(settings.schoolNameArabic || '');
  const [motto, setMotto] = useState(settings.motto);
  const [address, setAddress] = useState(settings.address);
  const [phone, setPhone] = useState(settings.phone);
  const [email, setEmail] = useState(settings.email);
  const [currencySymbol, setCurrencySymbol] = useState(settings.currencySymbol || '₦');
  const [activeSessionId, setActiveSessionId] = useState(settings.activeSessionId);
  const [activeTerm, setActiveTerm] = useState<TermName>(settings.activeTerm);
  const [savingSettings, setSavingSettings] = useState(false);

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmNewPassword, setConfirmNewPassword] = useState('');
  const [updatingPassword, setUpdatingPassword] = useState(false);
  const [passwordError, setPasswordError] = useState('');

  useEffect(() => {
    setSchoolName(settings.schoolName);
    setSchoolNameArabic(settings.schoolNameArabic || '');
    setMotto(settings.motto);
    setAddress(settings.address);
    setPhone(settings.phone);
    setEmail(settings.email);
    setCurrencySymbol(settings.currencySymbol || '₦');
    setActiveSessionId(settings.activeSessionId);
    setActiveTerm(settings.activeTerm);
  }, [settings]);

  const [newSessionName, setNewSessionName] = useState('2027/2028');
  const [newStartYear, setNewStartYear] = useState(2027);
  const [newEndYear, setNewEndYear] = useState(2028);
  const [creatingSession, setCreatingSession] = useState(false);

  const [backupMessage, setBackupMessage] = useState('');

  const hasPasswordProvider = Boolean(
    firebaseUser?.providerData.some((p) => p.providerId === 'password')
  );

  async function handleSaveSettings(e: React.FormEvent) {
    e.preventDefault();
    const targetSessionId = activeSessionId || sessions[0]?.id || 'sess_2026_2027';
    setSavingSettings(true);
    try {
      await saveSettings({
        schoolName,
        schoolNameArabic,
        motto,
        address,
        phone,
        email,
        currencySymbol,
        activeSessionId: targetSessionId,
        activeTerm,
      });
      setBackupMessage('School profile and active period saved.');
    } finally {
      setSavingSettings(false);
    }
  }

  async function handleChangePassword(e: React.FormEvent) {
    e.preventDefault();
    setPasswordError('');
    if (newPassword.length < 6) {
      setPasswordError('New password must be at least 6 characters long.');
      return;
    }
    if (newPassword !== confirmNewPassword) {
      setPasswordError('New passwords do not match.');
      return;
    }
    setUpdatingPassword(true);
    try {
      await changeUserPassword(currentPassword, newPassword);
      setCurrentPassword('');
      setNewPassword('');
      setConfirmNewPassword('');
      setBackupMessage('Account password updated successfully.');
    } catch (err) {
      setPasswordError(err instanceof Error ? err.message : 'Unable to update password.');
    } finally {
      setUpdatingPassword(false);
    }
  }

  async function handleCreateSession(e: React.FormEvent) {
    e.preventDefault();
    setCreatingSession(true);
    try {
      await createAcademicSession({
        name: newSessionName,
        startYear: Number(newStartYear),
        endYear: Number(newEndYear),
        isActive: sessions.length === 0,
      });
      setNewSessionName('');
    } finally {
      setCreatingSession(false);
    }
  }

  async function handleExportBackup() {
    const backup = {
      exportedAt: new Date().toISOString(),
      schoolSettings: settings,
      sessions,
      students,
      feeStructures,
      expenseCategories,
      payments,
      expenses,
    };
    const blob = new Blob([JSON.stringify(backup, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `school-finance-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    await logAuditAction('EXPORT_BACKUP', 'System', 'backup', 'Exported complete JSON financial backup');
    setBackupMessage('Complete database backup exported successfully.');
  }

  async function handleRestoreFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as Record<string, unknown>;
      await restoreFromBackup(parsed);
      setBackupMessage('Backup restored successfully to Firestore.');
    } catch (err) {
      setBackupMessage(err instanceof Error ? err.message : 'Invalid backup JSON file.');
    } finally {
      e.target.value = '';
    }
  }

  return (
    <div className="space-y-6">
      {backupMessage && (
        <div className="p-3.5 bg-emerald-50 border border-emerald-200 rounded-xl text-xs text-emerald-800 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{backupMessage}</span>
        </div>
      )}

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
        {/* Academic Sessions */}
        <div className="xl:col-span-6 bg-white border border-slate-200 rounded-xl p-6 space-y-5">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Academic Sessions & Terms
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Each session automatically includes First Term, Second Term, and Third Term
            </p>
          </div>

          {canManageStudents && (
            <form onSubmit={handleCreateSession} className="grid grid-cols-1 sm:grid-cols-4 gap-3">
              <input
                type="text"
                required
                maxLength={40}
                value={newSessionName}
                onChange={(e) => setNewSessionName(e.target.value)}
                placeholder="2027/2028"
                className="sm:col-span-2 px-3 py-2 text-xs border border-slate-300 rounded-lg"
              />
              <input
                type="number"
                required
                value={newStartYear}
                onChange={(e) => setNewStartYear(Number(e.target.value))}
                placeholder="2027"
                className="px-3 py-2 text-xs font-mono border border-slate-300 rounded-lg"
              />
              <button
                type="submit"
                disabled={creatingSession}
                className="inline-flex items-center justify-center gap-1 px-3 py-2 text-xs font-semibold text-white bg-[#0F294A] rounded-lg hover:bg-[#163864] cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                Add
              </button>
            </form>
          )}

          <div className="divide-y divide-slate-200 border border-slate-200 rounded-lg">
            {sessions.length === 0 ? (
              <p className="p-4 text-xs text-slate-500 text-center">No academic sessions created yet.</p>
            ) : (
              sessions.map((s) => (
                <div key={s.id} className="px-4 py-3 flex items-center justify-between text-xs">
                  <div>
                    <p className="font-semibold text-slate-900">{s.name} Academic Session</p>
                    <p className="text-slate-500 mt-0.5">{s.terms.join(' · ')}</p>
                  </div>
                  {s.isActive ? (
                    <span className="font-semibold text-emerald-700">Active Session</span>
                  ) : (
                    canManageStudents && (
                      <button
                        type="button"
                        onClick={() => activateAcademicSession(s.id)}
                        className="px-2.5 py-1 text-[11px] font-medium text-[#0F294A] border border-slate-300 rounded hover:bg-slate-50 cursor-pointer"
                      >
                        Set Active
                      </button>
                    )
                  )}
                </div>
              ))
            )}
          </div>
        </div>

        {/* School Profile Settings */}
        <div className="xl:col-span-6 bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900">School Profile & Currency</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Appears on official payment receipts and PDF financial reports
            </p>
          </div>

          <form onSubmit={handleSaveSettings} className="space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-slate-700 mb-1">School Name</label>
                <input
                  type="text"
                  required
                  disabled={!canManageSettings}
                  value={schoolName}
                  onChange={(e) => setSchoolName(e.target.value)}
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg disabled:bg-slate-50"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Currency</label>
                <input
                  type="text"
                  required
                  disabled={!canManageSettings}
                  maxLength={8}
                  value={currencySymbol}
                  onChange={(e) => setCurrencySymbol(e.target.value)}
                  className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-lg disabled:bg-slate-50"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                School Name in Arabic (اسم المدرسة)
              </label>
              <input
                type="text"
                dir="rtl"
                maxLength={160}
                disabled={!canManageSettings}
                value={schoolNameArabic}
                onChange={(e) => setSchoolNameArabic(e.target.value)}
                placeholder="أكاديمية هارموني"
                className="w-full px-3 py-2 text-sm font-arabic border border-slate-300 rounded-lg disabled:bg-slate-50"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Motto</label>
                <input
                  type="text"
                  disabled={!canManageSettings}
                  value={motto}
                  onChange={(e) => setMotto(e.target.value)}
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg disabled:bg-slate-50"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Phone</label>
                <input
                  type="text"
                  disabled={!canManageSettings}
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg disabled:bg-slate-50"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Address</label>
                <input
                  type="text"
                  disabled={!canManageSettings}
                  value={address}
                  onChange={(e) => setAddress(e.target.value)}
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg disabled:bg-slate-50"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Bursary Email</label>
                <input
                  type="email"
                  disabled={!canManageSettings}
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg disabled:bg-slate-50"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Active Academic Session
                </label>
                <select
                  disabled={!canManageSettings}
                  value={activeSessionId || sessions[0]?.id || ''}
                  onChange={(e) => setActiveSessionId(e.target.value)}
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white disabled:bg-slate-50"
                >
                  {sessions.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Active Term</label>
                <select
                  disabled={!canManageSettings}
                  value={activeTerm}
                  onChange={(e) => setActiveTerm(e.target.value as TermName)}
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white disabled:bg-slate-50"
                >
                  {Object.values(TermName).map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {canManageSettings && (
              <div className="pt-2">
                <button
                  type="submit"
                  disabled={savingSettings}
                  className="px-4 py-2 text-xs font-semibold text-white bg-[#0F294A] rounded-lg hover:bg-[#163864] cursor-pointer"
                >
                  {savingSettings ? 'Saving...' : 'Save School Settings'}
                </button>
              </div>
            )}
          </form>
        </div>
      </div>

      {/* Role-Based Access Control (Super Admin Only) */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200">
          <h3 className="text-sm font-semibold text-slate-900">
            User Roles & Access Control
          </h3>
          <p className="text-xs text-slate-500 mt-0.5">
            Super Admin: Full access · Accountant: Payments, expenses & reports · Administrator: Students & fee schedules · Viewer: Read-only dashboards & reports
          </p>
        </div>

        {canManageSettings ? (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                <tr>
                  <th className="py-3 px-4 font-medium">Staff Name</th>
                  <th className="py-3 px-4 font-medium">Email</th>
                  <th className="py-3 px-4 font-medium">Assigned Role</th>
                  <th className="py-3 px-4 font-medium">Account Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {staffUsers.map((u) => (
                  <tr key={u.uid} className="hover:bg-slate-50">
                    <td className="py-3 px-4 font-semibold text-slate-900">{u.displayName}</td>
                    <td className="py-3 px-4 font-mono text-slate-600">{u.email}</td>
                    <td className="py-3 px-4">
                      <select
                        value={u.role}
                        onChange={(e) =>
                          updateUserRole(u.uid, e.target.value as UserRole, u.status)
                        }
                        className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                      >
                        <option value={UserRole.SUPER_ADMIN}>Super Admin</option>
                        <option value={UserRole.ACCOUNTANT}>Accountant</option>
                        <option value={UserRole.ADMINISTRATOR}>Administrator</option>
                        <option value={UserRole.VIEWER}>Viewer</option>
                      </select>
                    </td>
                    <td className="py-3 px-4">
                      <select
                        value={u.status}
                        onChange={(e) =>
                          updateUserRole(u.uid, u.role, e.target.value as 'active' | 'disabled')
                        }
                        className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                      >
                        <option value="active">Active</option>
                        <option value="disabled">Disabled</option>
                      </select>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="p-6 text-xs text-slate-600">
            Your active account role is{' '}
            <span className="font-semibold text-slate-900 capitalize">
              {userProfile?.role.replace('_', ' ')}
            </span>
            . Only Super Admin accounts can modify staff permissions.
          </div>
        )}
      </div>

      {/* Account Password Management */}
      <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
        <div className="flex items-center gap-2">
          <KeyRound className="w-4 h-4 text-[#0F294A]" />
          <div>
            <h3 className="text-sm font-semibold text-slate-900">Account Password</h3>
            <p className="text-xs text-slate-500">
              {hasPasswordProvider
                ? 'Update your sign-in password for this staff account.'
                : 'You are signed in via Google SSO. Password updates apply to Email & Password accounts.'}
            </p>
          </div>
        </div>

        {hasPasswordProvider && (
          <form onSubmit={handleChangePassword} className="space-y-3 max-w-2xl">
            {passwordError && (
              <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">
                {passwordError}
              </div>
            )}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Current Password
                </label>
                <input
                  type="password"
                  required
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  New Password
                </label>
                <input
                  type="password"
                  required
                  minLength={6}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Confirm New Password
                </label>
                <input
                  type="password"
                  required
                  minLength={6}
                  value={confirmNewPassword}
                  onChange={(e) => setConfirmNewPassword(e.target.value)}
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
                />
              </div>
            </div>
            <button
              type="submit"
              disabled={updatingPassword}
              className="px-4 py-2 text-xs font-semibold text-white bg-[#0F294A] rounded-lg hover:bg-[#163864] disabled:opacity-60 cursor-pointer"
            >
              {updatingPassword ? 'Updating...' : 'Update Password'}
            </button>
          </form>
        )}
      </div>

      {/* Data Backup & Recovery */}
      {canManageSettings && (
        <div className="bg-white border border-slate-200 rounded-xl p-6 flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <h3 className="text-sm font-semibold text-slate-900">Data Backup & Recovery</h3>
            <p className="text-xs text-slate-500 mt-1">
              Download a full JSON snapshot of students, fee schedules, payments, and expenses, or restore from an archive.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={handleExportBackup}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              Export Backup JSON
            </button>
            <label className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer">
              <Upload className="w-3.5 h-3.5" />
              Restore Backup
              <input
                type="file"
                accept="application/json"
                onChange={handleRestoreFile}
                className="hidden"
              />
            </label>
          </div>
        </div>
      )}
    </div>
  );
}
