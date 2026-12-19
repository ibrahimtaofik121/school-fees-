import React, { useEffect, useMemo, useState } from 'react';
import { Building2, CheckCircle2, Edit2, Plus, Sparkles, Trash2, X } from 'lucide-react';
import { useFinance } from '@/src/context/FinanceContext';
import {
  formatClassLabel,
  formatCurrency,
  isSavedSchoolClass,
  STANDARD_CLASS_FEE_PRESETS,
  STANDARD_HOSTEL_SCHOOL_FEE,
} from '@/src/lib/calculations';
import { bi, t } from '@/src/lib/i18n';
import { suggestArabicClassName, suggestEnglishClassName } from '@/src/lib/transliterate';
import { FeeStructure, HostelFeeStructure, TermName } from '@/src/types/finance';

export function FeeStructuresView() {
  const {
    language,
    sessions,
    schoolClasses,
    classOptions,
    feeStructures,
    hostelFeeStructures,
    hostelStudents,
    settings,
    setActiveTerm,
    canManageFeeStructures,
    canManageHostelStudents,
    createAcademicSession,
    createSchoolClass,
    deleteSchoolClass,
    deleteUnlistedFeeStructures,
    saveFeeStructure,
    applyStandardFeeSchedule,
    deleteFeeStructure,
    saveHostelFeeStructure,
    deleteHostelFeeStructure,
  } = useFinance();

  const activeSession =
    sessions.find((s) => s.id === settings.activeSessionId) ||
    sessions.find((s) => s.isActive) ||
    sessions[0];

  const [activeTab, setActiveTab] = useState<'class' | 'hostel'>('class');

  const [sessionFilter, setSessionFilter] = useState(activeSession?.id || '');
  const [termFilter, setTermFilter] = useState<TermName | 'ALL'>(
    settings.activeTerm || TermName.FIRST
  );

  const [editingId, setEditingId] = useState<string | undefined>(undefined);
  const [classMode, setClassMode] = useState<'new' | 'existing'>(
    classOptions.length === 0 ? 'new' : 'existing'
  );
  const [className, setClassName] = useState(classOptions[0]?.value || '');
  const [newClassEn, setNewClassEn] = useState('');
  const [newClassAr, setNewClassAr] = useState('');
  const [newClassEnManual, setNewClassEnManual] = useState(false);
  const [newClassArManual, setNewClassArManual] = useState(false);

  const [term, setTerm] = useState<TermName>(settings.activeTerm || TermName.FIRST);
  const [sessionId, setSessionId] = useState(activeSession?.id || '');
  const [schoolFees, setSchoolFees] = useState('3700');
  const [computerFees, setComputerFees] = useState('2000');
  const [examFees, setExamFees] = useState('1200');
  const [ptaLevy, setPtaLevy] = useState('700');
  const [saving, setSaving] = useState(false);
  const [applyingPreset, setApplyingPreset] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  // Hostel Fee Structure form state
  const [hostelEditingId, setHostelEditingId] = useState<string | undefined>(undefined);
  const [hostelWing, setHostelWing] = useState('All Hostel Students');
  const [hostelTerm, setHostelTerm] = useState<TermName>(settings.activeTerm || TermName.FIRST);
  const [hostelSessionId, setHostelSessionId] = useState(activeSession?.id || '');
  const [hostelSchoolFee, setHostelSchoolFee] = useState(String(STANDARD_HOSTEL_SCHOOL_FEE));
  const [hostelExamFee, setHostelExamFee] = useState('1200');
  const [hostelPtaLevy, setHostelPtaLevy] = useState('700');
  const [applyHostelToExisting, setApplyHostelToExisting] = useState(true);
  const [savingHostel, setSavingHostel] = useState(false);

  useEffect(() => {
    const next = settings.activeTerm || TermName.FIRST;
    setTermFilter(next);
    if (!editingId) {
      setTerm(next);
    }
    if (!hostelEditingId) {
      setHostelTerm(next);
    }
  }, [settings.activeTerm, editingId, hostelEditingId]);

  useEffect(() => {
    if (hostelEditingId) return;
    const effSess = hostelSessionId || activeSession?.id || '';
    const refClassFee = feeStructures.find(
      (fs) => (!effSess || fs.academicSessionId === effSess) && fs.term === hostelTerm
    );
    if (refClassFee) {
      setHostelExamFee(String(refClassFee.examFeesAmount));
      setHostelPtaLevy(String(refClassFee.ptaLevyAmount));
    }
  }, [feeStructures, hostelSessionId, hostelTerm, activeSession?.id, hostelEditingId]);

  useEffect(() => {
    if (classOptions.length === 0) {
      setClassMode('new');
      setClassName('');
    } else if (!className || !classOptions.some((c) => c.value === className)) {
      setClassName(classOptions[0].value);
    }
  }, [className, classOptions]);

  const unlistedSchedules = useMemo(
    () => feeStructures.filter((fs) => !isSavedSchoolClass(fs.className, schoolClasses)),
    [feeStructures, schoolClasses]
  );

  const filtered = useMemo(() => {
    return feeStructures.filter((fs) => {
      if (!isSavedSchoolClass(fs.className, schoolClasses)) return false;
      if (sessionFilter && fs.academicSessionId !== sessionFilter) return false;
      if (termFilter !== 'ALL' && fs.term !== termFilter) return false;
      return true;
    });
  }, [feeStructures, schoolClasses, sessionFilter, termFilter]);

  const filteredHostelStructures = useMemo(() => {
    return hostelFeeStructures.filter((hfs) => {
      if (sessionFilter && hfs.academicSessionId !== sessionFilter) return false;
      if (termFilter !== 'ALL' && hfs.term !== termFilter) return false;
      return true;
    });
  }, [hostelFeeStructures, sessionFilter, termFilter]);

  function loadHostelForEdit(hfs: HostelFeeStructure) {
    setErrorMsg('');
    setSuccessMsg('');
    setActiveTab('hostel');
    setHostelEditingId(hfs.id);
    setHostelWing(hfs.hostelWing);
    setHostelTerm(hfs.term);
    setHostelSessionId(hfs.academicSessionId);
    setHostelSchoolFee(String(hfs.hostelSchoolFeesAmount));
    setHostelExamFee(String(hfs.examFeesAmount));
    setHostelPtaLevy(String(hfs.ptaLevyAmount));
  }

  async function handleSaveHostel(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg('');
    setSuccessMsg('');
    setSavingHostel(true);
    try {
      let sess = sessions.find((s) => s.id === (hostelSessionId || activeSession?.id));
      if (!sess) {
        const year = new Date().getFullYear();
        const createdSessId = await createAcademicSession({
          name: `${year}/${year + 1}`,
          startYear: year,
          endYear: year + 1,
          isActive: true,
        });
        setHostelSessionId(createdSessId);
        sess = {
          id: createdSessId,
          name: `${year}/${year + 1}`,
          startYear: year,
          endYear: year + 1,
          isActive: true,
          terms: [TermName.FIRST, TermName.SECOND, TermName.THIRD],
          createdBy: '',
        };
      }

      const schoolAmt = Math.max(0, Number(hostelSchoolFee) || 0);
      const examAmt = Math.max(0, Number(hostelExamFee) || 0);
      const ptaAmt = Math.max(0, Number(hostelPtaLevy) || 0);

      await saveHostelFeeStructure({
        id: hostelEditingId,
        hostelWing: hostelWing.trim() || 'All Hostel Students',
        term: hostelTerm,
        academicSessionId: sess.id,
        academicSessionName: sess.name,
        hostelSchoolFeesAmount: schoolAmt,
        examFeesAmount: examAmt,
        ptaLevyAmount: ptaAmt,
        applyToExistingStudents: applyHostelToExisting,
      });

      setHostelEditingId(undefined);
      setSuccessMsg(
        bi(
          language,
          `Saved Hostel Fee Structure for "${hostelWing.trim() || 'All Hostel Students'}" (${hostelTerm}). Hostel School Fee is tracked separately; Exam Fee & PTA Levy apply to general totals.`,
          `تم حفظ هيكل رسوم السكن (${hostelTerm}). تُحسب رسوم السكن الدراسية بشكل منفصل وتُضاف رسوم الامتحان والآباء للإجمالي العام.`
        )
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to save hostel fee structure.');
    } finally {
      setSavingHostel(false);
    }
  }

  function loadForEdit(fs: FeeStructure) {
    setErrorMsg('');
    setSuccessMsg('');
    setEditingId(fs.id);
    setClassMode('existing');
    setClassName(fs.className);
    setTerm(fs.term);
    setSessionId(fs.academicSessionId);
    setSchoolFees(String(fs.schoolFeesAmount));
    setComputerFees(String(fs.computerFeesAmount || 0));
    setExamFees(String(fs.examFeesAmount));
    setPtaLevy(String(fs.ptaLevyAmount));
  }

  async function handleApplyStandardPreset() {
    setErrorMsg('');
    setSuccessMsg('');
    setApplyingPreset(true);
    try {
      let sess = sessions.find((s) => s.id === (sessionId || sessionFilter || activeSession?.id));
      if (!sess) {
        const year = new Date().getFullYear();
        const createdSessId = await createAcademicSession({
          name: `${year}/${year + 1}`,
          startYear: year,
          endYear: year + 1,
          isActive: true,
        });
        setSessionId(createdSessId);
        setSessionFilter(createdSessId);
        sess = {
          id: createdSessId,
          name: `${year}/${year + 1}`,
          startYear: year,
          endYear: year + 1,
          isActive: true,
          terms: [TermName.FIRST, TermName.SECOND, TermName.THIRD],
          createdBy: '',
        };
      }

      const targetTerm = termFilter !== 'ALL' ? termFilter : term;
      const { updatedClasses } = await applyStandardFeeSchedule({
        academicSessionId: sess.id,
        academicSessionName: sess.name,
        term: targetTerm,
        includeHostel: true,
      });

      setSuccessMsg(
        bi(
          language,
          `Applied standard fee schedule for ${updatedClasses} classes (KG 1–2, Stage 1–3, JSS 1–2, SS 1–2) and Hostel (₦25,000) for ${targetTerm} · ${sess.name}.`,
          `تم تطبيق جدول الرسوم المعتمد لـ ${updatedClasses} فصول (KG 1-2, Stage 1-3, JSS 1-2, SS 1-2) والسكن (25,000) للفصل ${targetTerm}.`
        )
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to apply standard fee schedule.');
    } finally {
      setApplyingPreset(false);
    }
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg('');
    setSuccessMsg('');

    setSaving(true);
    try {
      let sess = sessions.find((s) => s.id === (sessionId || activeSession?.id));
      if (!sess) {
        const year = new Date().getFullYear();
        const createdSessId = await createAcademicSession({
          name: `${year}/${year + 1}`,
          startYear: year,
          endYear: year + 1,
          isActive: true,
        });
        setSessionId(createdSessId);
        sess = {
          id: createdSessId,
          name: `${year}/${year + 1}`,
          startYear: year,
          endYear: year + 1,
          isActive: true,
          terms: [TermName.FIRST, TermName.SECOND, TermName.THIRD],
          createdBy: '',
        };
      }

      const schoolAmt = Number(schoolFees) || 0;
      const computerAmt = Number(computerFees) || 0;
      const examAmt = Number(examFees) || 0;
      const ptaAmt = Number(ptaLevy) || 0;

      if (!editingId && classMode === 'new') {
        if (!newClassEn.trim() && !newClassAr.trim()) {
          setErrorMsg(
            bi(
              language,
              'Enter the Class Name in English and/or Arabic first.',
              'أدخل اسم الفصل بالإنجليزية والعربية أولاً.'
            )
          );
          return;
        }
        const createdName = await createSchoolClass({
          nameEnglish: newClassEn,
          nameArabic: newClassAr,
          schoolFeesAmount: schoolAmt,
          computerFeesAmount: computerAmt,
          examFeesAmount: examAmt,
          ptaLevyAmount: ptaAmt,
          academicSessionId: sess.id,
          academicSessionName: sess.name,
          term,
        });

        // If totalAmt was 0, still save the zero fee structure explicitly
        if (schoolAmt + computerAmt + examAmt + ptaAmt === 0) {
          await saveFeeStructure({
            className: createdName,
            term,
            academicSessionId: sess.id,
            academicSessionName: sess.name,
            schoolFeesAmount: 0,
            computerFeesAmount: 0,
            examFeesAmount: 0,
            ptaLevyAmount: 0,
          });
        }

        setClassName(createdName);
        setNewClassEn('');
        setNewClassAr('');
        setNewClassEnManual(false);
        setNewClassArManual(false);
        setSuccessMsg(
          bi(
            language,
            `Saved class "${createdName}${newClassAr.trim() && newClassAr.trim() !== createdName ? ` · ${newClassAr.trim()}` : ''}" and its fee structure.`,
            `تم حفظ الفصل "${createdName}" وهيكل الرسوم الخاص به.`
          )
        );
      } else {
        if (!className.trim()) {
          setErrorMsg(
            bi(
              language,
              'Please select or add a class first.',
              'يرجى اختيار فصل أو إضافته أولاً.'
            )
          );
          return;
        }
        await saveFeeStructure({
          id: editingId,
          className,
          term,
          academicSessionId: sess.id,
          academicSessionName: sess.name,
          schoolFeesAmount: schoolAmt,
          computerFeesAmount: computerAmt,
          examFeesAmount: examAmt,
          ptaLevyAmount: ptaAmt,
        });
        setEditingId(undefined);
        setSuccessMsg(
          bi(
            language,
            `Saved fee schedule for "${formatClassLabel(className, schoolClasses, language)}".`,
            `تم حفظ هيكل الرسوم للفصل "${formatClassLabel(className, schoolClasses, language)}".`
          )
        );
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to save fee schedule.');
    } finally {
      setSaving(false);
    }
  }

  const currency = settings.currencySymbol || '₦';
  const totalPreview =
    (Number(schoolFees) || 0) +
    (Number(computerFees) || 0) +
    (Number(examFees) || 0) +
    (Number(ptaLevy) || 0);
  const hostelCombinedRef =
    (Number(hostelSchoolFee) || 0) + (Number(hostelExamFee) || 0) + (Number(hostelPtaLevy) || 0);
  const canEditHostel = canManageFeeStructures || canManageHostelStudents;

  return (
    <div className="space-y-5">
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-sm font-semibold text-slate-900">
            {bi(language, 'Fee Structure Configuration', 'إعداد هياكل الرسوم')}
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            {bi(
              language,
              'Manage general Class Fee Structures separately from Hostel Student Fee Structures.',
              'أدر هياكل رسوم الفصول بشكل منفصل عن هيكل رسوم طلاب السكن.'
            )}
          </p>
        </div>

        <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg self-start sm:self-auto">
          <button
            type="button"
            onClick={() => setActiveTab('class')}
            className={`px-3 py-1.5 text-xs font-semibold rounded-md whitespace-nowrap cursor-pointer ${
              activeTab === 'class'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            {bi(language, 'Class Fee Structures', 'رسوم الفصول الدراسية')} ({filtered.length})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('hostel')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md whitespace-nowrap cursor-pointer ${
              activeTab === 'hostel'
                ? 'bg-[#0F294A] text-white shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Building2 className="w-3.5 h-3.5" />
            {bi(language, 'Hostel Student Fee Structure', 'هيكل رسوم طلاب السكن')} ({filteredHostelStructures.length})
          </button>
        </div>
      </div>

      {activeTab === 'hostel' ? (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
          {canEditHostel && (
            <div className="xl:col-span-4 bg-white border border-slate-200 rounded-xl p-6 h-fit">
              <h2 className="text-base font-semibold text-slate-900">
                {hostelEditingId
                  ? bi(language, 'Update Hostel Fee Structure', 'تعديل هيكل رسوم السكن')
                  : bi(language, 'Add Hostel Student Fee Structure', 'إضافة هيكل رسوم طلاب السكن')}
              </h2>
              <p className="text-xs text-slate-500 mt-1 mb-4">
                {bi(
                  language,
                  'Hostel School Fees are calculated separately in Hostel Students & Fees. Exam Fee & PTA Levy use the same general amounts and go into general totals.',
                  'تُحسب رسوم السكن الدراسية بشكل منفصل تماماً، بينما تُضاف رسوم الامتحان والآباء للإجمالي العام.'
                )}
              </p>

              {successMsg && (
                <div className="mb-4 p-3 bg-emerald-50 border border-emerald-200 rounded-lg text-xs text-emerald-800 flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5">
                    <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                    <span>{successMsg}</span>
                  </div>
                  <button type="button" onClick={() => setSuccessMsg('')} className="cursor-pointer">
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}

              {errorMsg && (
                <div className="mb-4 p-3 bg-red-50 border border-red-200 rounded-lg text-xs text-red-700 flex items-center justify-between gap-2">
                  <span>{errorMsg}</span>
                  <button type="button" onClick={() => setErrorMsg('')} className="cursor-pointer">
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}

              <form onSubmit={handleSaveHostel} className="space-y-4">
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      {t(language, 'academicSessionLabel')}
                    </label>
                    <select
                      value={hostelSessionId || activeSession?.id || ''}
                      onChange={(e) => setHostelSessionId(e.target.value)}
                      className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                    >
                      {sessions.length === 0 ? (
                        <option value="">2026/2027</option>
                      ) : (
                        sessions.map((s) => (
                          <option key={s.id} value={s.id}>
                            {s.name}
                          </option>
                        ))
                      )}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      {bi(language, 'Term', 'الفصل الدراسي')}
                    </label>
                    <select
                      value={hostelTerm}
                      onChange={(e) => {
                        const next = e.target.value as TermName;
                        setHostelTerm(next);
                        void setActiveTerm(next);
                      }}
                      className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                    >
                      {Object.values(TermName).map((tm) => (
                        <option key={tm} value={tm}>
                          {tm}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    {bi(language, 'Hostel Wing / Group', 'جناح السكن / الفئة')}
                  </label>
                  <input
                    type="text"
                    maxLength={80}
                    required
                    value={hostelWing}
                    onChange={(e) => setHostelWing(e.target.value)}
                    placeholder="All Hostel Students"
                    className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                  />
                  <p className="text-[11px] text-slate-500 mt-1">
                    {bi(
                      language,
                      'Leave as "All Hostel Students" to apply to every hostel student, or enter a wing name (e.g. Boys Hostel).',
                      'اتركه "All Hostel Students" ليُطبق على جميع طلاب السكن، أو اكتب اسم الجناح.'
                    )}
                  </p>
                </div>

                <div className="p-3 bg-teal-50/60 border border-teal-200 rounded-lg space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <label className="block text-xs font-semibold text-teal-950">
                      {bi(language, 'Hostel School Fees (Calculated Separately)', 'رسوم السكن الدراسية (تُحسب منفصلة)')} ({currency})
                    </label>
                    <button
                      type="button"
                      onClick={() => setHostelSchoolFee(String(STANDARD_HOSTEL_SCHOOL_FEE))}
                      className="text-[11px] font-semibold text-teal-800 hover:underline cursor-pointer"
                    >
                      {formatCurrency(STANDARD_HOSTEL_SCHOOL_FEE, currency)}
                    </button>
                  </div>
                  <input
                    type="number"
                    min="0"
                    step="any"
                    required
                    value={hostelSchoolFee}
                    onChange={(e) => setHostelSchoolFee(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-teal-300 rounded-lg bg-white"
                  />
                  <p className="text-[11px] text-teal-800">
                    {bi(
                      language,
                      'Standard Hostel School Fee is ₦25,000, tracked separately in its own box. Exam Fee & PTA Levy match each student’s class.',
                      'رسوم السكن الدراسية القياسية 25,000 وتُحسب في صندوق منفصل، بينما تتبع رسوم الامتحان والآباء فصل كل طالب.'
                    )}
                  </p>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      {bi(language, 'Exam Fees (General)', 'رسوم الامتحان (للعام)')} ({currency})
                    </label>
                    <input
                      type="number"
                      min="0"
                      step="any"
                      required
                      value={hostelExamFee}
                      onChange={(e) => setHostelExamFee(e.target.value)}
                      className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      {bi(language, 'PTA Levy (General)', 'رسوم الآباء (للعام)')} ({currency})
                    </label>
                    <input
                      type="number"
                      min="0"
                      step="any"
                      required
                      value={hostelPtaLevy}
                      onChange={(e) => setHostelPtaLevy(e.target.value)}
                      className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg"
                    />
                  </div>
                </div>
                <p className="text-[11px] text-slate-500 -mt-2">
                  {bi(
                    language,
                    'Exam Fee & PTA Levy match general class amounts and are added into General Exam Fees & PTA Levies.',
                    'رسوم الامتحان والآباء تطابق الفصول العادية وتُضاف إلى إجمالي الامتحان والآباء العام.'
                  )}
                </p>

                <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg space-y-1 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="text-slate-600 font-medium">
                      {bi(language, 'Separate Hostel School Fee', 'رسوم السكن المنفصلة')}
                    </span>
                    <span className="font-mono font-bold text-teal-800 tabular-nums">
                      {formatCurrency(Number(hostelSchoolFee) || 0, currency)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between text-[11px] text-slate-500">
                    <span>{bi(language, 'General Exam + PTA (in General Ledger)', 'الامتحان والآباء (في العام)')}</span>
                    <span className="font-mono tabular-nums">
                      {formatCurrency((Number(hostelExamFee) || 0) + (Number(hostelPtaLevy) || 0), currency)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between pt-1 border-t border-slate-200">
                    <span className="text-slate-700 font-semibold">
                      {bi(language, 'Combined Student Total', 'إجمالي الطالب الكلي')}
                    </span>
                    <span className="font-mono font-bold text-[#0F294A] tabular-nums">
                      {formatCurrency(hostelCombinedRef, currency)}
                    </span>
                  </div>
                </div>

                {hostelStudents.length > 0 && (
                  <label className="flex items-start gap-2 text-xs text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={applyHostelToExisting}
                      onChange={(e) => setApplyHostelToExisting(e.target.checked)}
                      className="mt-0.5 rounded border-slate-300"
                    />
                    <span>
                      {bi(
                        language,
                        'Apply to all matching hostel students (use this schedule automatically)',
                        'تطبيق على طلاب السكن الحاليين تلقائياً'
                      )}
                    </span>
                  </label>
                )}

                <div className="flex items-center gap-2 pt-2">
                  {hostelEditingId && (
                    <button
                      type="button"
                      onClick={() => setHostelEditingId(undefined)}
                      className="px-3 py-2 text-xs font-medium text-slate-700 border border-slate-300 rounded-lg cursor-pointer"
                    >
                      {t(language, 'cancel')}
                    </button>
                  )}
                  <button
                    type="submit"
                    disabled={savingHostel}
                    className="flex-1 inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#0F294A] rounded-lg hover:bg-[#163864] disabled:opacity-60 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    {savingHostel
                      ? bi(language, 'Saving...', 'جاري الحفظ...')
                      : hostelEditingId
                        ? bi(language, 'Update Hostel Structure', 'تحديث هيكل السكن')
                        : bi(language, 'Save Hostel Fee Structure', 'حفظ هيكل رسوم السكن')}
                  </button>
                </div>
              </form>
            </div>
          )}

          <div
            className={`${
              canEditHostel ? 'xl:col-span-8' : 'xl:col-span-12'
            } bg-white border border-slate-200 rounded-xl overflow-hidden h-fit`}
          >
            <div className="px-6 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-semibold text-slate-900">
                  {bi(language, 'Hostel Student Fee Schedules', 'جداول رسوم طلاب السكن')} ({filteredHostelStructures.length})
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  {bi(
                    language,
                    'Hostel School Fees stay separate in Hostel Fees; Exam Fee & PTA Levy add to general totals.',
                    'رسوم السكن الدراسية منفصلة تماماً؛ ورسوم الامتحان والآباء تضاف للإجمالي العام.'
                  )}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <select
                  value={sessionFilter}
                  onChange={(e) => setSessionFilter(e.target.value)}
                  className="px-3 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                >
                  <option value="">{t(language, 'allSessions')}</option>
                  {sessions.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
                <select
                  value={termFilter}
                  onChange={(e) => {
                    const next = e.target.value as TermName | 'ALL';
                    setTermFilter(next);
                    if (next !== 'ALL') void setActiveTerm(next);
                  }}
                  className="px-3 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                >
                  <option value="ALL">{bi(language, 'All Terms', 'كل الفصول الدراسية')}</option>
                  {Object.values(TermName).map((tm) => (
                    <option key={tm} value={tm}>
                      {tm}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                  <tr>
                    <th className="py-3 px-4 font-medium">
                      {bi(language, 'Hostel Wing / Group', 'الجناح / الفئة')}
                    </th>
                    <th className="py-3 px-4 font-medium">
                      {bi(language, 'Session · Term', 'العام · الفصل الدراسي')}
                    </th>
                    <th className="py-3 px-4 font-medium text-right">
                      {bi(language, 'Hostel School Fees (Separate)', 'رسوم السكن (منفصلة)')}
                    </th>
                    <th className="py-3 px-4 font-medium text-right">
                      {bi(language, 'Exam Fee (General)', 'الامتحان (عام)')}
                    </th>
                    <th className="py-3 px-4 font-medium text-right">
                      {bi(language, 'PTA Levy (General)', 'الآباء (عام)')}
                    </th>
                    {canEditHostel && (
                      <th className="py-3 px-4 font-medium text-right">
                        {bi(language, 'Actions', 'إجراءات')}
                      </th>
                    )}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {filteredHostelStructures.length === 0 ? (
                    <tr>
                      <td colSpan={canEditHostel ? 6 : 5} className="py-10 text-center text-slate-500">
                        {bi(
                          language,
                          'No hostel fee structure configured yet. Use the form on the left to set Hostel School Fees separately from day students.',
                          'لا يوجد هيكل رسوم سكن بعد. أضف هيكل رسوم السكن من النموذج.'
                        )}
                      </td>
                    </tr>
                  ) : (
                    filteredHostelStructures.map((hfs) => (
                      <tr key={hfs.id} className="hover:bg-slate-50">
                        <td className="py-3 px-4 font-semibold text-slate-900" dir="auto">
                          {hfs.hostelWing}
                        </td>
                        <td className="py-3 px-4 text-slate-600">
                          {hfs.academicSessionName} · {hfs.term}
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums font-bold text-teal-800">
                          {formatCurrency(hfs.hostelSchoolFeesAmount, currency)}
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums">
                          {formatCurrency(hfs.examFeesAmount, currency)}
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums">
                          {formatCurrency(hfs.ptaLevyAmount, currency)}
                        </td>
                        {canEditHostel && (
                          <td className="py-3 px-4 text-right">
                            <div className="inline-flex items-center gap-2">
                              <button
                                type="button"
                                onClick={() => loadHostelForEdit(hfs)}
                                className="p-1.5 text-slate-500 hover:text-slate-900 cursor-pointer"
                                title="Edit Hostel Fee Structure"
                              >
                                <Edit2 className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => deleteHostelFeeStructure(hfs.id)}
                                className="p-1.5 text-slate-400 hover:text-red-600 cursor-pointer"
                                title="Delete Hostel Fee Structure"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </td>
                        )}
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      ) : (
        <div className="space-y-5">
          {canManageFeeStructures && (
            <div className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
              <div className="space-y-2">
                <div className="flex items-center gap-2">
                  <Sparkles className="w-4 h-4 text-[#0F294A]" />
                  <h3 className="text-sm font-semibold text-slate-900">
                    {bi(
                      language,
                      'Standard Class & Hostel Fee Schedule (Quick Apply)',
                      'جدول الرسوم القياسي للفصول والسكن (تطبيق سريع)'
                    )}
                  </h3>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2 text-[11px]">
                  {STANDARD_CLASS_FEE_PRESETS.map((p) => (
                    <div
                      key={p.canonicalName}
                      className="px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-lg"
                    >
                      <p className="font-semibold text-slate-900">{p.canonicalName}</p>
                      <p className="text-slate-600 font-mono tabular-nums">
                        School {formatCurrency(p.schoolFeesAmount, currency)}
                        {p.computerFeesAmount > 0
                          ? ` · Comp ${formatCurrency(p.computerFeesAmount, currency)}`
                          : ''}
                      </p>
                      <p className="text-slate-500 font-mono tabular-nums">
                        Exam {formatCurrency(p.examFeesAmount, currency)} · PTA{' '}
                        {formatCurrency(p.ptaLevyAmount, currency)}
                      </p>
                    </div>
                  ))}
                  <div className="px-2.5 py-1.5 bg-teal-50/70 border border-teal-200 rounded-lg">
                    <p className="font-semibold text-teal-950">
                      {bi(language, 'Hostel Students', 'طلاب السكن')}
                    </p>
                    <p className="text-teal-800 font-mono tabular-nums font-semibold">
                      School {formatCurrency(STANDARD_HOSTEL_SCHOOL_FEE, currency)}
                    </p>
                    <p className="text-teal-700">
                      {bi(language, 'Exam & PTA match class', 'الامتحان والآباء حسب الفصل')}
                    </p>
                  </div>
                </div>
              </div>
              <button
                type="button"
                disabled={applyingPreset}
                onClick={handleApplyStandardPreset}
                className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 text-xs font-semibold text-white bg-[#0F294A] rounded-lg hover:bg-[#163864] disabled:opacity-60 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Sparkles className="w-3.5 h-3.5" />
                {applyingPreset
                  ? bi(language, 'Applying...', 'جاري التطبيق...')
                  : bi(language, 'Apply Standard Fee Schedule', 'تطبيق جدول الرسوم القياسي')}
              </button>
            </div>
          )}

        <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
      {canManageFeeStructures && (
        <div className="xl:col-span-4 bg-white border border-slate-200 rounded-xl p-6 h-fit">
          <h2 className="text-base font-semibold text-slate-900">
            {editingId
              ? bi(language, 'Update Fee Schedule', 'تعديل هيكل الرسوم')
              : bi(language, 'Configure Class Fee Structure', 'إعداد هيكل رسوم الفصل')}
          </h2>
          <p className="text-xs text-slate-500 mt-1 mb-4">
            {bi(
              language,
              'Add your class in English & Arabic and configure School Fees, Computer Fee, Examination Fees, and PTA Levy.',
              'أضف الفصل بالإنجليزية والعربية وحدد الرسوم الدراسية ورسوم الحاسوب والامتحان والآباء.'
            )}
          </p>

          {successMsg && (
            <div className="mb-4 p-3 bg-emerald-50 border border-emerald-200 rounded-lg text-xs text-emerald-800 flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                <span>{successMsg}</span>
              </div>
              <button type="button" onClick={() => setSuccessMsg('')} className="cursor-pointer">
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {errorMsg && (
            <div className="mb-4 p-3 bg-red-50 border border-red-200 rounded-lg text-xs text-red-700 flex items-center justify-between gap-2">
              <span>{errorMsg}</span>
              <button type="button" onClick={() => setErrorMsg('')} className="cursor-pointer">
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          <form onSubmit={handleSave} className="space-y-4">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  {t(language, 'academicSessionLabel')}
                </label>
                <select
                  value={sessionId || activeSession?.id || ''}
                  onChange={(e) => setSessionId(e.target.value)}
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                >
                  {sessions.length === 0 ? (
                    <option value="">2026/2027</option>
                  ) : (
                    sessions.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))
                  )}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  {bi(language, 'Term', 'الفصل الدراسي')}
                </label>
                <select
                  value={term}
                  onChange={(e) => {
                    const next = e.target.value as TermName;
                    setTerm(next);
                    void setActiveTerm(next);
                  }}
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                >
                  {Object.values(TermName).map((tm) => (
                    <option key={tm} value={tm}>
                      {tm}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Class Selector or New Bilingual Class Entry */}
            {!editingId && (
              <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-slate-800">
                    {bi(language, 'Class (English & Arabic)', 'الفصل (بالعربية والإنجليزية)')}
                  </span>
                  {classOptions.length > 0 && (
                    <div className="inline-flex p-0.5 bg-white border border-slate-200 rounded-lg text-[11px]">
                      <button
                        type="button"
                        onClick={() => setClassMode('new')}
                        className={`px-2 py-1 rounded font-semibold cursor-pointer ${
                          classMode === 'new'
                            ? 'bg-[#0F294A] text-white'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        {bi(language, '+ Add New Class', '+ فصل جديد')}
                      </button>
                      <button
                        type="button"
                        onClick={() => setClassMode('existing')}
                        className={`px-2 py-1 rounded font-semibold cursor-pointer ${
                          classMode === 'existing'
                            ? 'bg-[#0F294A] text-white'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        {bi(language, 'Saved Classes', 'فصول محفوظة')}
                      </button>
                    </div>
                  )}
                </div>

                {classMode === 'new' ? (
                  <div className="space-y-2.5">
                    <div>
                      <label className="block text-[11px] font-medium text-slate-700 mb-1">
                        {t(language, 'classNameEnLabel')}
                      </label>
                      <input
                        type="text"
                        maxLength={80}
                        value={newClassEn}
                        onChange={(e) => {
                          const val = e.target.value;
                          setNewClassEn(val);
                          setNewClassEnManual(Boolean(val.trim()));
                          if (!newClassArManual) {
                            const suggested = suggestArabicClassName(val);
                            if (suggested) setNewClassAr(suggested);
                            else if (!val.trim()) setNewClassAr('');
                          }
                        }}
                        placeholder={bi(language, 'Enter class name in English', 'أدخل اسم الفصل بالإنجليزية')}
                        className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-medium text-slate-700 mb-1">
                        {t(language, 'classNameArLabel')}
                      </label>
                      <input
                        type="text"
                        dir="rtl"
                        maxLength={80}
                        value={newClassAr}
                        onChange={(e) => {
                          const val = e.target.value;
                          setNewClassAr(val);
                          setNewClassArManual(Boolean(val.trim()));
                          if (!newClassEnManual) {
                            const suggested = suggestEnglishClassName(val);
                            if (suggested) setNewClassEn(suggested);
                            else if (!val.trim()) setNewClassEn('');
                          }
                        }}
                        placeholder="أدخل اسم الفصل بالعربية"
                        className="w-full px-3 py-2 text-sm font-arabic bg-white border border-slate-300 rounded-lg"
                      />
                    </div>
                  </div>
                ) : (
                  <div className="space-y-2.5">
                    <div className="flex items-center gap-1.5">
                      <select
                        required
                        value={className}
                        onChange={(e) => setClassName(e.target.value)}
                        className="flex-1 min-w-0 px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                      >
                        {classOptions.map((c) => (
                          <option key={c.value} value={c.value}>
                            {c.label}
                          </option>
                        ))}
                      </select>
                      {className && (
                        <button
                          type="button"
                          onClick={async () => {
                            const opt = classOptions.find((c) => c.value === className);
                            const label = opt?.label || className;
                            try {
                              setSuccessMsg(
                                bi(
                                  language,
                                  `Removed class "${label}".`,
                                  `تم حذف الفصل "${label}".`
                                )
                              );
                              await deleteSchoolClass(opt?.id || className, className);
                            } catch (err) {
                              setSuccessMsg('');
                              setErrorMsg(
                                err instanceof Error ? err.message : 'Unable to remove class.'
                              );
                            }
                          }}
                          title={bi(language, 'Remove selected class', 'حذف الفصل المختار')}
                          className="inline-flex items-center gap-1 px-2.5 py-2 text-xs font-semibold text-red-700 bg-red-50 border border-red-200 rounded-lg hover:bg-red-100 whitespace-nowrap shrink-0 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          {bi(language, 'Remove', 'حذف')}
                        </button>
                      )}
                    </div>
                  </div>
                )}

                {schoolClasses.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 pt-2 border-t border-slate-200">
                    {schoolClasses.map((cls) => (
                      <span
                        key={cls.id}
                        className="inline-flex items-center gap-1 px-2 py-1 bg-white border border-slate-200 rounded text-[11px] text-slate-700"
                      >
                        <span>{formatClassLabel(cls.name, schoolClasses, language)}</span>
                        <button
                          type="button"
                          onClick={async () => {
                            const label = formatClassLabel(cls.name, schoolClasses, language);
                            try {
                              setSuccessMsg(
                                bi(
                                  language,
                                  `Removed class "${label}".`,
                                  `تم حذف الفصل "${cls.name}".`
                                )
                              );
                              await deleteSchoolClass(cls.id, cls.name);
                            } catch (err) {
                              setSuccessMsg('');
                              setErrorMsg(
                                err instanceof Error ? err.message : 'Unable to remove class.'
                              );
                            }
                          }}
                          title={bi(language, 'Remove class', 'إزالة الفصل')}
                          className="text-slate-400 hover:text-red-600 cursor-pointer"
                        >
                          <X className="w-3 h-3" />
                        </button>
                      </span>
                    ))}
                  </div>
                )}
              </div>
            )}

            {editingId && (
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  {bi(language, 'Class (English & Arabic)', 'الفصل')}
                </label>
                <select
                  required
                  value={className}
                  onChange={(e) => setClassName(e.target.value)}
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                >
                  {classOptions.map((c) => (
                    <option key={c.value} value={c.value}>
                      {c.label}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  {bi(language, 'School Fees', 'الرسوم الدراسية')} ({currency})
                </label>
                <input
                  type="number"
                  min="0"
                  required
                  value={schoolFees}
                  onChange={(e) => setSchoolFees(e.target.value)}
                  className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  {bi(language, 'Computer Fee', 'رسوم الحاسوب')} ({currency})
                </label>
                <input
                  type="number"
                  min="0"
                  required
                  value={computerFees}
                  onChange={(e) => setComputerFees(e.target.value)}
                  className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  {bi(language, 'Exam Fees', 'رسوم الامتحان')} ({currency})
                </label>
                <input
                  type="number"
                  min="0"
                  required
                  value={examFees}
                  onChange={(e) => setExamFees(e.target.value)}
                  className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  {bi(language, 'PTA Levy', 'رسوم الآباء')} ({currency})
                </label>
                <input
                  type="number"
                  min="0"
                  required
                  value={ptaLevy}
                  onChange={(e) => setPtaLevy(e.target.value)}
                  className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg"
                />
              </div>
            </div>

            <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg flex items-center justify-between text-xs">
              <span className="text-slate-600 font-medium">
                {bi(language, 'Total Expected per Student', 'إجمالي الرسوم للطالب')}
              </span>
              <span className="font-mono font-bold text-sm text-[#0F294A] tabular-nums">
                {formatCurrency(totalPreview, currency)}
              </span>
            </div>

            <div className="flex items-center gap-2 pt-2">
              {editingId && (
                <button
                  type="button"
                  onClick={() => setEditingId(undefined)}
                  className="px-3 py-2 text-xs font-medium text-slate-700 border border-slate-300 rounded-lg cursor-pointer"
                >
                  {t(language, 'cancel')}
                </button>
              )}
              <button
                type="submit"
                disabled={saving}
                className="flex-1 inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#0F294A] rounded-lg hover:bg-[#163864] disabled:opacity-60 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                {saving
                  ? bi(language, 'Saving...', 'جاري الحفظ...')
                  : editingId
                    ? bi(language, 'Update Schedule', 'تحديث الرسوم')
                    : classMode === 'new'
                      ? bi(language, 'Save Class & Fee Structure', 'حفظ الفصل والرسوم')
                      : bi(language, 'Save Fee Structure', 'حفظ هيكل الرسوم')}
              </button>
            </div>
          </form>
        </div>
      )}

      <div
        className={`${
          canManageFeeStructures ? 'xl:col-span-8' : 'xl:col-span-12'
        } bg-white border border-slate-200 rounded-xl overflow-hidden h-fit`}
      >
        <div className="px-6 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
          <h3 className="text-sm font-semibold text-slate-900">
            {bi(language, 'Configured Fee Schedules', 'جداول الرسوم المحفوظة')} ({filtered.length})
          </h3>
          <div className="flex items-center gap-2">
            <select
              value={sessionFilter}
              onChange={(e) => setSessionFilter(e.target.value)}
              className="px-3 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
            >
              <option value="">{t(language, 'allSessions')}</option>
              {sessions.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
            <select
              value={termFilter}
              onChange={(e) => {
                const next = e.target.value as TermName | 'ALL';
                setTermFilter(next);
                if (next !== 'ALL') void setActiveTerm(next);
              }}
              className="px-3 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
            >
              <option value="ALL">{bi(language, 'All Terms', 'كل الفصول الدراسية')}</option>
              {Object.values(TermName).map((tm) => (
                <option key={tm} value={tm}>
                  {tm}
                </option>
              ))}
            </select>
          </div>
        </div>

        {canManageFeeStructures && unlistedSchedules.length > 0 && (
          <div className="px-6 py-3 bg-amber-50 border-b border-amber-200 flex flex-wrap items-center justify-between gap-3 text-xs text-amber-900">
            <span>
              {bi(
                language,
                `${unlistedSchedules.length} old fee schedule(s) belong to classes you did not add or already removed (hidden from this table).`,
                `يوجد ${unlistedSchedules.length} جدول رسوم قديم لفصول لم تقم بإضافتها أو تم حذفها (مخفية من الجدول).`
              )}
            </span>
            <button
              type="button"
              onClick={async () => {
                try {
                  const count = await deleteUnlistedFeeStructures();
                  setSuccessMsg(
                    bi(
                      language,
                      `Permanently deleted ${count} unlisted fee schedule(s).`,
                      `تم حذف ${count} جدول رسوم غير مدرج نهائياً.`
                    )
                  );
                } catch (err) {
                  setErrorMsg(
                    err instanceof Error ? err.message : 'Unable to delete unlisted schedules.'
                  );
                }
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-red-700 rounded-lg hover:bg-red-800 whitespace-nowrap cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
              {bi(language, 'Delete Permanently', 'حذف نهائي')}
            </button>
          </div>
        )}

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
              <tr>
                <th className="py-3 px-4 font-medium">
                  {bi(language, 'Class (English & Arabic)', 'الفصل (إنجليزي وعربي)')}
                </th>
                <th className="py-3 px-4 font-medium">
                  {bi(language, 'Session · Term', 'العام · الفصل الدراسي')}
                </th>
                <th className="py-3 px-4 font-medium text-right">
                  {bi(language, 'School Fees', 'الرسوم الدراسية')}
                </th>
                <th className="py-3 px-4 font-medium text-right">
                  {bi(language, 'Computer Fee', 'رسوم الحاسوب')}
                </th>
                <th className="py-3 px-4 font-medium text-right">
                  {bi(language, 'Exam Fees', 'رسوم الامتحان')}
                </th>
                <th className="py-3 px-4 font-medium text-right">
                  {bi(language, 'PTA Levy', 'رسوم الآباء')}
                </th>
                <th className="py-3 px-4 font-medium text-right">
                  {bi(language, 'Total Expected', 'الإجمالي المتوقع')}
                </th>
                {canManageFeeStructures && (
                  <th className="py-3 px-4 font-medium text-right">
                    {bi(language, 'Actions', 'إجراءات')}
                  </th>
                )}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={canManageFeeStructures ? 8 : 7} className="py-10 text-center text-slate-500">
                    {bi(
                      language,
                      'No fee structures configured yet. Use "Apply Standard Fee Schedule" above or add your class on the left.',
                      'لا توجد هياكل رسوم بعد. استخدم "تطبيق جدول الرسوم القياسي" أعلاه أو أضف فصلك من النموذج.'
                    )}
                  </td>
                </tr>
              ) : (
                filtered.map((fs) => (
                  <tr key={fs.id} className="hover:bg-slate-50">
                    <td className="py-3 px-4 font-semibold text-slate-900" dir="auto">
                      {formatClassLabel(fs.className, schoolClasses, language)}
                    </td>
                    <td className="py-3 px-4 text-slate-600">
                      {fs.academicSessionName} · {fs.term}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums">
                      {formatCurrency(fs.schoolFeesAmount, currency)}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums">
                      {formatCurrency(fs.computerFeesAmount || 0, currency)}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums">
                      {formatCurrency(fs.examFeesAmount, currency)}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums">
                      {formatCurrency(fs.ptaLevyAmount, currency)}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums font-bold text-[#0F294A]">
                      {formatCurrency(fs.totalExpected, currency)}
                    </td>
                    {canManageFeeStructures && (
                      <td className="py-3 px-4 text-right">
                        <div className="inline-flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => loadForEdit(fs)}
                            className="p-1.5 text-slate-500 hover:text-slate-900 cursor-pointer"
                            title="Edit Fee Structure"
                          >
                            <Edit2 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => deleteFeeStructure(fs.id)}
                            className="p-1.5 text-slate-400 hover:text-red-600 cursor-pointer"
                            title="Delete Fee Structure"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    )}
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
        </div>
      )}
    </div>
  );
}
