import React, { useState } from 'react';
import { ShieldCheck, LogIn, Lock, MailCheck, KeyRound, UserPlus, RefreshCw } from 'lucide-react';
import { useFinance } from '@/src/context/FinanceContext';
import { AppLanguage, bi } from '@/src/lib/i18n';
import { SchoolCrest } from './SchoolCrest';

type AuthMode = 'signin' | 'signup' | 'reset';

function mapAuthError(err: unknown): string {
  const code = (err as { code?: string })?.code || '';
  if (code === 'auth/operation-not-allowed' || code === 'auth/admin-restricted-operation') {
    return 'Email & Password sign-in is not enabled yet in Firebase Console (Authentication -> Sign-in method -> Email/Password). Use Google Sign-In or enable Email/Password in Firebase Console.';
  }
  if (
    code === 'auth/invalid-credential' ||
    code === 'auth/wrong-password' ||
    code === 'auth/user-not-found'
  ) {
    return 'Incorrect email address or password. Please check your credentials and try again.';
  }
  if (code === 'auth/email-already-in-use') {
    return 'An account already exists with this email address. Please sign in instead.';
  }
  if (code === 'auth/weak-password') {
    return 'Password must be at least 6 characters long.';
  }
  if (code === 'auth/too-many-requests') {
    return 'Too many attempts. Please wait a moment and try again.';
  }
  return err instanceof Error ? err.message : 'Unable to complete authentication.';
}

export function AuthGate({ children }: { children: React.ReactNode }) {
  const {
    authReady,
    firebaseUser,
    userProfile,
    settings,
    language,
    setLanguage,
    signInWithGoogle,
    signInWithEmail,
    registerWithEmail,
    sendResetEmail,
    resendVerificationEmail,
    refreshAuthUser,
    logout,
  } = useFinance();

  const [mode, setMode] = useState<AuthMode>('signin');
  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [authError, setAuthError] = useState('');
  const [authNotice, setAuthNotice] = useState('');

  const schoolName = settings.schoolName || 'Harmony Academy';
  const schoolNameArabic = settings.schoolNameArabic || 'أكاديمية هارموني';

  if (!authReady) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
        <div className="w-full max-w-sm bg-white border border-slate-200 rounded-xl p-8 text-center">
          <div className="w-10 h-10 rounded-lg bg-slate-100 mx-auto mb-4 animate-pulse" />
          <div className="h-4 bg-slate-100 rounded w-3/4 mx-auto mb-2 animate-pulse" />
          <div className="h-3 bg-slate-100 rounded w-1/2 mx-auto animate-pulse" />
        </div>
      </div>
    );
  }

  // Email verification gate for Email/Password sign-ups
  if (firebaseUser && !firebaseUser.emailVerified) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
        <div className="max-w-md w-full bg-white border border-slate-200 rounded-xl p-8 text-center">
          <MailCheck className="w-10 h-10 text-[#0F294A] mx-auto mb-3" />
          <h2 className="text-lg font-semibold text-slate-900 mb-2">Verify Your Email Address</h2>
          <p className="text-sm text-slate-600 mb-4">
            A verification link has been sent to{' '}
            <span className="font-mono font-semibold text-slate-900">{firebaseUser.email}</span>.
            Open the link in your inbox, then click Continue below.
          </p>

          {authError && (
            <div className="mb-4 p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700 text-left">
              {authError}
            </div>
          )}
          {authNotice && (
            <div className="mb-4 p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-700 text-left">
              {authNotice}
            </div>
          )}

          <div className="space-y-2.5">
            <button
              type="button"
              disabled={submitting}
              onClick={async () => {
                setAuthError('');
                setAuthNotice('');
                setSubmitting(true);
                try {
                  const verified = await refreshAuthUser();
                  if (!verified) {
                    setAuthError('Email is not verified yet. Please click the link sent to your inbox first.');
                  }
                } catch (err) {
                  setAuthError(mapAuthError(err));
                } finally {
                  setSubmitting(false);
                }
              }}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-[#0F294A] rounded-lg hover:bg-[#163864] disabled:opacity-60 cursor-pointer"
            >
              <RefreshCw className="w-4 h-4" />
              {submitting ? 'Checking...' : 'I Have Verified — Continue'}
            </button>

            <button
              type="button"
              disabled={submitting}
              onClick={async () => {
                setAuthError('');
                setAuthNotice('');
                setSubmitting(true);
                try {
                  await resendVerificationEmail();
                  setAuthNotice('Verification email resent. Please check your inbox and spam folder.');
                } catch (err) {
                  setAuthError(mapAuthError(err));
                } finally {
                  setSubmitting(false);
                }
              }}
              className="w-full px-4 py-2 text-xs font-medium text-slate-700 border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer"
            >
              Resend Verification Email
            </button>

            <button
              type="button"
              onClick={() => logout()}
              className="w-full px-4 py-2 text-xs font-medium text-slate-500 hover:text-slate-800 cursor-pointer"
            >
              Sign Out & Use Another Account
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (!firebaseUser) {
    async function handlePasswordForm(e: React.FormEvent) {
      e.preventDefault();
      setAuthError('');
      setAuthNotice('');

      if (mode === 'signup') {
        if (password.length < 6) {
          setAuthError('Password must be at least 6 characters long.');
          return;
        }
        if (password !== confirmPassword) {
          setAuthError('Passwords do not match.');
          return;
        }
      }

      setSubmitting(true);
      try {
        if (mode === 'signin') {
          await signInWithEmail(email, password);
        } else if (mode === 'signup') {
          await registerWithEmail(displayName, email, password);
        } else {
          await sendResetEmail(email);
          setAuthNotice('Password reset instructions have been sent to your email address.');
          setMode('signin');
        }
      } catch (err) {
        setAuthError(mapAuthError(err));
      } finally {
        setSubmitting(false);
      }
    }

    return (
      <div
        dir={language === 'ar' ? 'rtl' : 'ltr'}
        className={`min-h-screen bg-slate-50 flex items-center justify-center p-6 ${language === 'ar' ? 'font-arabic' : ''}`}
      >
        <div className="w-full max-w-4xl bg-white border border-slate-200 rounded-xl overflow-hidden grid grid-cols-1 md:grid-cols-12">
          <div className="md:col-span-5 bg-[#0F294A] text-white p-8 flex flex-col justify-between">
            <div>
              <div className="flex items-center gap-3 mb-8">
                <SchoolCrest size={48} className="border-white/20" />
                <div className="min-w-0">
                  <p className="text-sm font-semibold tracking-tight truncate">{schoolName}</p>
                  {schoolNameArabic && (
                    <p
                      dir="rtl"
                      className="font-arabic text-sm font-semibold text-amber-200 leading-snug mt-0.5"
                    >
                      {schoolNameArabic}
                    </p>
                  )}
                  <p className="text-xs text-slate-300 mt-0.5">
                    {bi(language, 'Bursary & Financial Office', 'الشؤون المالية والمحاسبة')}
                  </p>
                </div>
              </div>
              <h1 className="text-2xl font-bold tracking-tight leading-snug mb-3">
                {bi(
                  language,
                  'School Fees and Financial Management System',
                  'نظام إدارة الرسوم المدرسية والمالية'
                )}
              </h1>
              <p className="text-sm text-slate-300 leading-relaxed">
                {bi(
                  language,
                  'Centralized ledger for student fee collections, installment tracking, receipt issuance, organizational expenses, and audit-ready financial reporting.',
                  'منصة موحدة لإدارة تحصيل رسوم الطلاب ومتابعة الأقساط وإصدار الإيصالات والمصروفات والتقارير المالية.'
                )}
              </p>
            </div>
            <div className="pt-8 border-t border-white/15 space-y-2 text-xs text-slate-300">
              <p>Role-Based Access Control</p>
              <p className="text-slate-400">
                Super Admin · Accountant · Administrator · Viewer
              </p>
            </div>
          </div>

          <div className="md:col-span-7 p-8 md:p-10 flex flex-col justify-center">
            <div className="flex items-start justify-between gap-3 mb-5">
              <div>
                <p className="text-xs font-medium text-slate-500 mb-1">
                  {bi(language, 'Authorized Staff Sign In', 'تسجيل دخول الموظفين المصرح لهم')}
                </p>
                <h2 className="text-xl font-semibold text-slate-900">
                  {bi(language, 'Access Financial Workspace', 'الدخول إلى لوحة الإدارة المالية')}
                </h2>
              </div>
              <div className="inline-flex items-center p-0.5 bg-slate-100 border border-slate-200 rounded-lg shrink-0">
                {(['en', 'ar', 'both'] as AppLanguage[]).map((val) => (
                  <button
                    key={val}
                    type="button"
                    onClick={() => setLanguage(val)}
                    className={`px-2 py-1 text-[11px] font-semibold rounded-md cursor-pointer ${
                      language === val ? 'bg-white text-[#0F294A] shadow-sm' : 'text-slate-600'
                    }`}
                  >
                    {val === 'en' ? 'EN' : val === 'ar' ? 'العربية' : 'EN+AR'}
                  </button>
                ))}
              </div>
            </div>

            {/* Mode Switcher */}
            <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 rounded-lg mb-5">
              <button
                type="button"
                onClick={() => {
                  setMode('signin');
                  setAuthError('');
                  setAuthNotice('');
                }}
                className={`py-2 text-xs font-semibold rounded-md cursor-pointer ${
                  mode === 'signin' || mode === 'reset'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600'
                }`}
              >
                Sign In with Password
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode('signup');
                  setAuthError('');
                  setAuthNotice('');
                }}
                className={`py-2 text-xs font-semibold rounded-md cursor-pointer ${
                  mode === 'signup' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
                }`}
              >
                Create Staff Account
              </button>
            </div>

            {authError && (
              <div className="mb-4 p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">
                {authError}
              </div>
            )}
            {authNotice && (
              <div className="mb-4 p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-700">
                {authNotice}
              </div>
            )}

            <form onSubmit={handlePasswordForm} className="space-y-3.5">
              {mode === 'signup' && (
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Full Name</label>
                  <input
                    type="text"
                    required
                    maxLength={100}
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    placeholder="e.g. Ibrahim Taofik"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F294A]"
                  />
                </div>
              )}

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Staff Email Address
                </label>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="name@school.edu"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F294A]"
                />
              </div>

              {mode !== 'reset' && (
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="block text-xs font-medium text-slate-700">Password</label>
                    {mode === 'signin' && (
                      <button
                        type="button"
                        onClick={() => {
                          setMode('reset');
                          setAuthError('');
                          setAuthNotice('');
                        }}
                        className="text-xs font-medium text-[#0F294A] hover:underline cursor-pointer"
                      >
                        Forgot password?
                      </button>
                    )}
                  </div>
                  <input
                    type="password"
                    required
                    minLength={6}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Enter password"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F294A]"
                  />
                </div>
              )}

              {mode === 'signup' && (
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Confirm Password
                  </label>
                  <input
                    type="password"
                    required
                    minLength={6}
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="Re-enter password"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F294A]"
                  />
                </div>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="w-full flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-[#0F294A] rounded-lg hover:bg-[#163864] transition-colors disabled:opacity-60 cursor-pointer"
              >
                {mode === 'signup' ? (
                  <>
                    <UserPlus className="w-4 h-4" />
                    {submitting ? 'Creating Account...' : 'Create Account with Password'}
                  </>
                ) : mode === 'reset' ? (
                  <>
                    <KeyRound className="w-4 h-4" />
                    {submitting ? 'Sending Reset Link...' : 'Send Password Reset Email'}
                  </>
                ) : (
                  <>
                    <KeyRound className="w-4 h-4" />
                    {submitting ? 'Signing In...' : 'Sign In with Email & Password'}
                  </>
                )}
              </button>

              {mode === 'reset' && (
                <button
                  type="button"
                  onClick={() => setMode('signin')}
                  className="w-full text-xs font-medium text-slate-600 hover:text-slate-900 py-1 cursor-pointer"
                >
                  Back to Password Sign In
                </button>
              )}
            </form>

            <div className="my-5 flex items-center gap-3 text-xs text-slate-400">
              <div className="flex-1 h-px bg-slate-200" />
              <span>or</span>
              <div className="flex-1 h-px bg-slate-200" />
            </div>

            <button
              type="button"
              disabled={submitting}
              onClick={async () => {
                setAuthError('');
                setAuthNotice('');
                setSubmitting(true);
                try {
                  await signInWithGoogle();
                } catch (err) {
                  setAuthError(mapAuthError(err));
                } finally {
                  setSubmitting(false);
                }
              }}
              className="w-full flex items-center justify-center gap-2.5 px-4 py-2.5 text-sm font-semibold text-slate-800 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors disabled:opacity-60 cursor-pointer"
            >
              <LogIn className="w-4 h-4 text-[#0F294A]" />
              {submitting ? 'Signing in...' : 'Continue with Google'}
            </button>

            <div className="mt-5 pt-5 border-t border-slate-100 flex items-start gap-3 text-xs text-slate-500">
              <ShieldCheck className="w-4 h-4 text-slate-400 shrink-0 mt-0.5" />
              <span>
                All financial entries, edits, and receipt records are timestamped and recorded in an immutable audit trail.
              </span>
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (userProfile && userProfile.status === 'disabled') {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
        <div className="max-w-md w-full bg-white border border-slate-200 rounded-xl p-8 text-center">
          <Lock className="w-8 h-8 text-red-600 mx-auto mb-3" />
          <h2 className="text-lg font-semibold text-slate-900 mb-2">Account Disabled</h2>
          <p className="text-sm text-slate-600 mb-6">
            Your staff access has been suspended by the Super Admin. Contact school administration to restore access.
          </p>
          <button
            type="button"
            onClick={() => logout()}
            className="px-4 py-2 text-sm font-medium text-slate-700 bg-slate-100 rounded-lg hover:bg-slate-200 transition-colors cursor-pointer"
          >
            Sign Out
          </button>
        </div>
      </div>
    );
  }

  return <>{children}</>;
}
