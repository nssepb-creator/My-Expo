import React, { useEffect, useMemo, useState } from 'react';
import { Plus, Save, Lock, CheckCircle2, Trash2, Download, Pencil } from 'lucide-react';
import type {
  Examination,
  ExamMark,
  ExamStatus,
  SchoolClass,
  SchoolSettings,
  Student,
  Subject,
  UserRole,
} from '../types/erp';
import { batchSaveRecords, deleteRecord, deterministicKey, logAudit, makeSafeId, saveRecord } from '../lib/erpService';
import { exportRowsToExcel } from '../lib/excelUtils';
import { exportTableToPdf } from '../lib/pdfExport';
import { Modal } from './Modal';
import { ConfirmDialog } from './ConfirmDialog';

interface ExaminationsViewProps {
  exams: Examination[];
  marks: ExamMark[];
  classes: SchoolClass[];
  subjects: Subject[];
  students: Student[];
  settings: SchoolSettings;
  userRole: UserRole;
  assignedClassIds?: string[];
  assignedSubjects?: string[];
  actorName: string;
  onRefresh: () => Promise<void>;
  onNotify: (type: 'success' | 'error' | 'info', text: string) => void;
  onOpenResults?: (examId: string) => void;
}

export function ExaminationsView({
  exams,
  marks,
  classes,
  subjects,
  students,
  settings,
  userRole,
  assignedClassIds = [],
  assignedSubjects = [],
  actorName,
  onRefresh,
  onNotify,
  onOpenResults,
}: ExaminationsViewProps) {
  const isAdmin = userRole === 'admin';
  const [subTab, setSubTab] = useState<'setup' | 'marks'>(isAdmin ? 'setup' : 'marks');

  // Exam setup form state
  const [examModalOpen, setExamModalOpen] = useState(false);
  const [editingExam, setEditingExam] = useState<Examination | null>(null);
  const [name, setName] = useState('');
  const [type, setType] = useState('Monthly Test');
  const [examDate, setExamDate] = useState(new Date().toISOString().slice(0, 10));
  const [session, setSession] = useState(settings.academicSession);
  const [selectedClassIds, setSelectedClassIds] = useState<string[]>([]);
  const [selectedSubjects, setSelectedSubjects] = useState<string[]>([]);
  const [maxMarks, setMaxMarks] = useState(100);
  const [passingMarks, setPassingMarks] = useState(40);
  const [examStatus, setExamStatus] = useState<ExamStatus>('open');
  const [busy, setBusy] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState<Examination | null>(null);

  // Marks entry state
  const [selExamId, setSelExamId] = useState(exams[0]?.id || '');
  const [selClassId, setSelClassId] = useState('');
  const [selSection, setSelSection] = useState('');
  const [selSubject, setSelSubject] = useState('');
  const [marksDraft, setMarksDraft] = useState<Record<string, { obtained: string; isAbsent: boolean; remarks: string }>>({});

  useEffect(() => {
    if (!selExamId && exams[0]) setSelExamId(exams[0].id);
  }, [exams, selExamId]);

  const currentExam = useMemo(() => exams.find((e) => e.id === selExamId) || null, [exams, selExamId]);

  const examClasses = useMemo(() => {
    const base = currentExam?.classIds?.length
      ? classes.filter((c) => currentExam.classIds.includes(c.id))
      : classes;
    return isAdmin ? base : base.filter((c) => assignedClassIds.includes(c.id));
  }, [currentExam, classes, isAdmin, assignedClassIds]);

  const examSubjects = useMemo(() => {
    const base = currentExam?.subjects?.length ? currentExam.subjects : subjects.map((s) => s.name);
    if (isAdmin || assignedSubjects.length === 0) return base;
    const filtered = base.filter((sub) => assignedSubjects.some((as) => as.toLowerCase() === sub.toLowerCase()));
    return filtered.length > 0 ? filtered : base;
  }, [currentExam, subjects, isAdmin, assignedSubjects]);

  useEffect(() => {
    if (!examClasses.some((c) => c.id === selClassId)) {
      setSelClassId(examClasses[0]?.id || '');
      setSelSection(examClasses[0]?.sections[0] || '');
    }
  }, [examClasses, selClassId]);

  useEffect(() => {
    if (!examSubjects.includes(selSubject)) {
      setSelSubject(examSubjects[0] || '');
    }
  }, [examSubjects, selSubject]);

  const sections = useMemo(
    () => examClasses.find((c) => c.id === selClassId)?.sections || [],
    [examClasses, selClassId],
  );

  const rosterStudents = useMemo(
    () =>
      students.filter(
        (s) => s.status === 'active' && s.classId === selClassId && (!selSection || s.section === selSection),
      ),
    [students, selClassId, selSection],
  );

  const existingMarks = useMemo(
    () =>
      marks.filter(
        (m) =>
          m.examId === selExamId &&
          m.classId === selClassId &&
          (!selSection || m.section === selSection) &&
          m.subject === selSubject,
      ),
    [marks, selExamId, selClassId, selSection, selSubject],
  );

  useEffect(() => {
    const next: Record<string, { obtained: string; isAbsent: boolean; remarks: string }> = {};
    rosterStudents.forEach((st) => {
      const m = existingMarks.find((x) => x.studentId === st.id);
      next[st.id] = {
        obtained: m ? String(m.obtainedMarks) : '',
        isAbsent: Boolean(m?.isAbsent),
        remarks: m?.remarks || '',
      };
    });
    setMarksDraft(next);
  }, [rosterStudents, existingMarks]);

  const isMarksLocked = Boolean(currentExam?.status === 'locked' && !isAdmin);

  const openNewExam = () => {
    setEditingExam(null);
    setName('');
    setType('Midterm Examination');
    setExamDate(new Date().toISOString().slice(0, 10));
    setSession(settings.academicSession);
    setSelectedClassIds(classes.map((c) => c.id));
    setSelectedSubjects(subjects.map((s) => s.name));
    setMaxMarks(100);
    setPassingMarks(40);
    setExamStatus('open');
    setExamModalOpen(true);
  };

  const openEditExam = (ex: Examination) => {
    setEditingExam(ex);
    setName(ex.name);
    setType(ex.type);
    setExamDate(ex.examDate);
    setSession(ex.session);
    setSelectedClassIds(ex.classIds || []);
    setSelectedSubjects(ex.subjects || []);
    setMaxMarks(ex.maxMarks);
    setPassingMarks(ex.passingMarks);
    setExamStatus(ex.status);
    setExamModalOpen(true);
  };

  const handleSaveExam = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || selectedClassIds.length === 0 || selectedSubjects.length === 0) {
      onNotify('error', 'Enter exam name and select at least one class and subject.');
      return;
    }
    setBusy(true);
    try {
      const id = editingExam?.id || makeSafeId('exm', name.trim());
      const now = new Date().toISOString();
      await saveRecord('examinations', id, {
        name: name.trim().slice(0, 160),
        type: type.slice(0, 60),
        examDate: examDate.slice(0, 30),
        session: session.trim().slice(0, 60),
        classIds: selectedClassIds.slice(0, 30),
        sections: [],
        subjects: selectedSubjects.slice(0, 30),
        maxMarks: Math.max(1, Number(maxMarks) || 100),
        passingMarks: Math.max(0, Number(passingMarks) || 40),
        status: examStatus,
        createdAt: editingExam?.createdAt || now,
        updatedAt: now,
      });
      await logAudit({
        action: editingExam ? 'Examination Updated' : 'Examination Created',
        module: 'Examinations',
        severity: 'info',
        actorName,
        actorRole: userRole,
        details: `${editingExam ? 'Updated' : 'Created'} exam "${name.trim()}" (${examStatus}).`,
      });
      await onRefresh();
      setSelExamId(id);
      setExamModalOpen(false);
      onNotify('success', `Examination "${name.trim()}" saved.`);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Could not save examination.');
    } finally {
      setBusy(false);
    }
  };

  const handleUpdateExamStatus = async (ex: Examination, nextStatus: ExamStatus) => {
    setBusy(true);
    try {
      await saveRecord('examinations', ex.id, {
        ...ex,
        status: nextStatus,
        updatedAt: new Date().toISOString(),
      });
      await logAudit({
        action: `Examination ${nextStatus}`,
        module: 'Examinations',
        severity: nextStatus === 'locked' ? 'warning' : 'info',
        actorName,
        actorRole: 'admin',
        details: `Changed examination "${ex.name}" status to ${nextStatus}.`,
      });
      await onRefresh();
      onNotify('success', `Examination status set to ${nextStatus}.`);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Status update failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleSaveMarks = async (submitStatus: ExamStatus = 'submitted') => {
    if (!currentExam || !selClassId || !selSubject) {
      onNotify('error', 'Select an examination, class, and subject.');
      return;
    }
    if (isMarksLocked) {
      onNotify('error', 'This examination is locked by the administrator.');
      return;
    }
    const items: Array<{ id: string; data: Record<string, unknown> }> = [];
    const now = new Date().toISOString();
    const maxM = currentExam.maxMarks;
    const passM = currentExam.passingMarks;

    for (const st of rosterStudents) {
      const entry = marksDraft[st.id];
      if (!entry) continue;
      if (!entry.isAbsent && entry.obtained.trim() === '') continue;
      const numeric = entry.isAbsent ? 0 : Number(entry.obtained);
      if (Number.isNaN(numeric) || numeric < 0 || numeric > maxM) {
        onNotify('error', `Invalid marks for ${st.studentName}. Must be between 0 and ${maxM}.`);
        return;
      }
      const id = deterministicKey(['mk', currentExam.id, st.id, selSubject]);
      const prev = existingMarks.find((x) => x.studentId === st.id);
      items.push({
        id,
        data: {
          examId: currentExam.id,
          studentId: st.id,
          studentName: st.studentName,
          registrationNo: st.registrationNo,
          classId: st.classId,
          section: st.section,
          subject: selSubject,
          maxMarks: maxM,
          passingMarks: passM,
          obtainedMarks: numeric,
          isAbsent: entry.isAbsent,
          remarks: entry.remarks.slice(0, 240),
          enteredBy: actorName,
          status: isAdmin ? submitStatus : prev?.status === 'locked' ? 'locked' : submitStatus,
          createdAt: prev?.createdAt || now,
          updatedAt: now,
        },
      });
    }

    if (items.length === 0) {
      onNotify('info', 'Enter marks for at least one student before saving.');
      return;
    }

    setBusy(true);
    try {
      await batchSaveRecords('marks', items);
      await logAudit({
        action: 'Exam Marks Saved',
        module: 'Examinations',
        severity: 'info',
        actorName,
        actorRole: userRole,
        details: `Saved ${items.length} mark(s) for "${currentExam.name}" · ${selSubject}.`,
      });
      await onRefresh();
      onNotify('success', `Saved marks for ${items.length} student(s).`);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Failed to save marks.');
    } finally {
      setBusy(false);
    }
  };

  const handleExportMarks = (fmt: 'xlsx' | 'pdf') => {
    if (!currentExam) return;
    const rows = rosterStudents.map((st) => {
      const m = existingMarks.find((x) => x.studentId === st.id);
      return {
        'Reg No': st.registrationNo,
        'Student Name': st.studentName,
        Subject: selSubject,
        'Max Marks': currentExam.maxMarks,
        Obtained: m ? (m.isAbsent ? 'AB' : m.obtainedMarks) : '',
        Status: m ? (m.isAbsent ? 'Absent' : m.obtainedMarks >= currentExam.passingMarks ? 'Pass' : 'Fail') : 'Pending',
      };
    });
    const file = `Marks_${currentExam.name}_${selSubject}`.replace(/\s+/g, '_');
    if (fmt === 'xlsx') {
      exportRowsToExcel(rows, 'Marks', file, 'xlsx');
    } else {
      exportTableToPdf(
        `${settings.schoolName} — Examination Marks`,
        `${currentExam.name} · Subject: ${selSubject}`,
        ['Reg No', 'Student Name', 'Subject', 'Max', 'Obtained', 'Status'],
        rows.map((r) => [r['Reg No'], r['Student Name'], r.Subject, r['Max Marks'], String(r.Obtained), r.Status]),
        file,
        settings.primaryColor,
      );
    }
  };

  const handleDeleteExam = async () => {
    if (!confirmDelete) return;
    setBusy(true);
    try {
      await deleteRecord('examinations', confirmDelete.id);
      await onRefresh();
      setConfirmDelete(null);
      onNotify('success', 'Examination deleted.');
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Delete failed.');
    } finally {
      setBusy(false);
    }
  };

  const toggleArr = (arr: string[], val: string) =>
    arr.includes(val) ? arr.filter((x) => x !== val) : [...arr, val];

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg">
          {isAdmin && (
            <button
              type="button"
              onClick={() => setSubTab('setup')}
              className={`px-3.5 py-1.5 text-xs font-medium rounded-md cursor-pointer ${subTab === 'setup' ? 'bg-white text-blue-700 shadow-sm' : 'text-slate-600'}`}
            >
              Examinations ({exams.length})
            </button>
          )}
          <button
            type="button"
            onClick={() => setSubTab('marks')}
            className={`px-3.5 py-1.5 text-xs font-medium rounded-md cursor-pointer ${subTab === 'marks' ? 'bg-white text-blue-700 shadow-sm' : 'text-slate-600'}`}
          >
            Marks Entry
          </button>
        </div>
        {isAdmin && subTab === 'setup' && (
          <button
            type="button"
            onClick={openNewExam}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-blue-700 rounded-lg hover:bg-blue-800 cursor-pointer"
          >
            <Plus className="w-4 h-4" /> Create Examination
          </button>
        )}
      </div>

      {subTab === 'setup' && isAdmin ? (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          {exams.length === 0 ? (
            <div className="p-10 text-center text-sm text-slate-500">
              No examinations configured yet. Create Monthly Tests, Midterm, Final, or Custom examinations.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm text-left">
                <thead className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                  <tr>
                    <th className="px-4 py-3">Examination</th>
                    <th className="px-4 py-3">Date / Session</th>
                    <th className="px-4 py-3">Subjects</th>
                    <th className="px-4 py-3 text-right">Max / Pass</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {exams.map((ex) => (
                    <tr key={ex.id} className="hover:bg-slate-50/70">
                      <td className="px-4 py-3">
                        <div className="font-medium text-slate-900">{ex.name}</div>
                        <div className="text-xs text-slate-500">{ex.type}</div>
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-600 tabular-nums">
                        <div>{ex.examDate}</div>
                        <div className="text-slate-400">{ex.session}</div>
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-600 max-w-xs truncate">{ex.subjects.join(', ')}</td>
                      <td className="px-4 py-3 text-right font-mono text-xs tabular-nums text-slate-700">{ex.maxMarks} / {ex.passingMarks}</td>
                      <td className="px-4 py-3 text-xs capitalize font-medium text-slate-800">{ex.status}</td>
                      <td className="px-4 py-3 text-right whitespace-nowrap">
                        {ex.status !== 'approved' && ex.status !== 'locked' && (
                          <button type="button" onClick={() => handleUpdateExamStatus(ex, 'approved')} className="p-1.5 text-emerald-700 hover:bg-emerald-50 rounded cursor-pointer" title="Approve results">
                            <CheckCircle2 className="w-4 h-4" />
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => handleUpdateExamStatus(ex, ex.status === 'locked' ? 'open' : 'locked')}
                          className="p-1.5 text-slate-600 hover:text-amber-700 cursor-pointer"
                          title={ex.status === 'locked' ? 'Unlock exam' : 'Lock finalized exam'}
                        >
                          <Lock className="w-4 h-4" />
                        </button>
                        {onOpenResults && (
                          <button
                            type="button"
                            onClick={() => onOpenResults(ex.id)}
                            className="px-2.5 py-1 text-xs font-medium text-blue-700 hover:underline cursor-pointer"
                          >
                            Results
                          </button>
                        )}
                        <button type="button" onClick={() => openEditExam(ex)} className="p-1.5 text-slate-500 hover:text-blue-700 cursor-pointer" title="Edit exam"><Pencil className="w-4 h-4" /></button>
                        <button type="button" onClick={() => setConfirmDelete(ex)} className="p-1.5 text-slate-500 hover:text-red-600 cursor-pointer" title="Delete exam"><Trash2 className="w-4 h-4" /></button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      ) : (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-2.5 text-xs">
            <select value={selExamId} onChange={(e) => setSelExamId(e.target.value)} className="px-3 py-2 bg-white border border-slate-300 rounded-lg font-medium">
              {exams.length === 0 && <option value="">No examinations</option>}
              {exams.map((ex) => (
                <option key={ex.id} value={ex.id}>{ex.name} ({ex.status})</option>
              ))}
            </select>
            <select value={selClassId} onChange={(e) => { setSelClassId(e.target.value); setSelSection(examClasses.find((c) => c.id === e.target.value)?.sections[0] || ''); }} className="px-3 py-2 bg-white border border-slate-300 rounded-lg">
              {examClasses.length === 0 && <option value="">No classes</option>}
              {examClasses.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
            <select value={selSection} onChange={(e) => setSelSection(e.target.value)} className="px-3 py-2 bg-white border border-slate-300 rounded-lg">
              <option value="">All Sections</option>
              {sections.map((s) => <option key={s} value={s}>Section {s}</option>)}
            </select>
            <select value={selSubject} onChange={(e) => setSelSubject(e.target.value)} className="px-3 py-2 bg-white border border-slate-300 rounded-lg">
              {examSubjects.length === 0 && <option value="">No subjects</option>}
              {examSubjects.map((sub) => <option key={sub} value={sub}>{sub}</option>)}
            </select>
            <div className="ml-auto flex items-center gap-2">
              <button type="button" onClick={() => handleExportMarks('xlsx')} className="inline-flex items-center gap-1 px-3 py-2 bg-white border border-slate-300 rounded-lg cursor-pointer"><Download className="w-3.5 h-3.5" /> XLSX</button>
              <button type="button" onClick={() => handleExportMarks('pdf')} className="px-3 py-2 bg-white border border-slate-300 rounded-lg cursor-pointer">PDF</button>
              {!isMarksLocked && (
                <button
                  type="button"
                  onClick={() => handleSaveMarks(isAdmin ? 'approved' : 'submitted')}
                  disabled={busy || rosterStudents.length === 0}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-blue-700 rounded-lg hover:bg-blue-800 disabled:opacity-50 cursor-pointer"
                >
                  <Save className="w-3.5 h-3.5" /> {busy ? 'Saving…' : 'Save Marks'}
                </button>
              )}
            </div>
          </div>

          {isMarksLocked && (
            <div className="p-3 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-800 flex items-center gap-2">
              <Lock className="w-4 h-4 shrink-0" />
              <span>This examination has been finalized and locked by administration. Marks can no longer be edited.</span>
            </div>
          )}

          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            {rosterStudents.length === 0 || !currentExam ? (
              <div className="p-10 text-center text-sm text-slate-500">Select an examination, class, section, and subject to enter marks.</div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm text-left">
                  <thead className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                    <tr>
                      <th className="px-4 py-2.5">Reg No</th>
                      <th className="px-4 py-2.5">Student Name</th>
                      <th className="px-4 py-2.5 text-right">Max Marks</th>
                      <th className="px-4 py-2.5">Obtained Marks</th>
                      <th className="px-4 py-2.5">Absent</th>
                      <th className="px-4 py-2.5">Remarks</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {rosterStudents.map((st) => {
                      const d = marksDraft[st.id] || { obtained: '', isAbsent: false, remarks: '' };
                      return (
                        <tr key={st.id}>
                          <td className="px-4 py-2.5 font-mono text-xs text-slate-600">{st.registrationNo}</td>
                          <td className="px-4 py-2.5 font-medium text-slate-900">{st.studentName}</td>
                          <td className="px-4 py-2.5 text-right font-mono tabular-nums text-slate-500">{currentExam.maxMarks}</td>
                          <td className="px-4 py-2.5">
                            <input
                              type="number"
                              min={0}
                              max={currentExam.maxMarks}
                              step="0.5"
                              disabled={isMarksLocked || d.isAbsent}
                              value={d.isAbsent ? '' : d.obtained}
                              onChange={(e) => setMarksDraft((prev) => ({ ...prev, [st.id]: { ...d, obtained: e.target.value } }))}
                              placeholder="0"
                              className="w-24 px-2.5 py-1.5 text-sm font-mono tabular-nums border border-slate-300 rounded-lg disabled:bg-slate-50"
                            />
                          </td>
                          <td className="px-4 py-2.5">
                            <input
                              type="checkbox"
                              disabled={isMarksLocked}
                              checked={d.isAbsent}
                              onChange={(e) => setMarksDraft((prev) => ({ ...prev, [st.id]: { ...d, isAbsent: e.target.checked, obtained: e.target.checked ? '0' : d.obtained } }))}
                            />
                          </td>
                          <td className="px-4 py-2.5">
                            <input
                              type="text"
                              disabled={isMarksLocked}
                              value={d.remarks}
                              onChange={(e) => setMarksDraft((prev) => ({ ...prev, [st.id]: { ...d, remarks: e.target.value } }))}
                              placeholder="Optional"
                              className="w-full max-w-xs px-2.5 py-1 text-xs border border-slate-200 rounded"
                            />
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Create/Edit Examination Modal */}
      <Modal
        open={examModalOpen}
        onClose={() => setExamModalOpen(false)}
        title={editingExam ? `Edit Exam: ${editingExam.name}` : 'Create Examination'}
        size="lg"
        footer={
          <>
            <button type="button" onClick={() => setExamModalOpen(false)} className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg cursor-pointer">Cancel</button>
            <button type="submit" form="exam-form" disabled={busy} className="px-4 py-2 text-sm font-semibold text-white bg-blue-700 rounded-lg hover:bg-blue-800 disabled:opacity-50 cursor-pointer">
              {busy ? 'Saving…' : 'Save Examination'}
            </button>
          </>
        }
      >
        <form id="exam-form" onSubmit={handleSaveExam} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Examination Name *</label>
              <input required value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Midterm Examination 2026" className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Examination Type</label>
              <select value={type} onChange={(e) => setType(e.target.value)} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white">
                <option>Weekly Test</option>
                <option>Monthly Test</option>
                <option>Midterm Examination</option>
                <option>Final Examination</option>
                <option>Annual Examination</option>
                <option>Custom Examination</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Examination Date *</label>
              <input type="date" required value={examDate} onChange={(e) => setExamDate(e.target.value)} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Academic Session *</label>
              <input required value={session} onChange={(e) => setSession(e.target.value)} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Default Max Marks *</label>
              <input type="number" required min={1} max={1000} value={maxMarks} onChange={(e) => setMaxMarks(Number(e.target.value))} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg tabular-nums" />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Default Passing Marks *</label>
              <input type="number" required min={0} max={1000} value={passingMarks} onChange={(e) => setPassingMarks(Number(e.target.value))} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg tabular-nums" />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Status</label>
              <select value={examStatus} onChange={(e) => setExamStatus(e.target.value as ExamStatus)} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white">
                <option value="draft">Draft</option>
                <option value="open">Open for Marks Entry</option>
                <option value="submitted">Submitted</option>
                <option value="approved">Approved</option>
                <option value="locked">Locked</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-slate-200">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-2">Classes Included *</label>
              <div className="space-y-1.5 max-h-40 overflow-y-auto border border-slate-200 rounded-lg p-3 bg-slate-50/50 text-xs">
                {classes.map((c) => (
                  <label key={c.id} className="flex items-center gap-2 cursor-pointer">
                    <input type="checkbox" checked={selectedClassIds.includes(c.id)} onChange={() => setSelectedClassIds((p) => toggleArr(p, c.id))} />
                    <span>{c.name}</span>
                  </label>
                ))}
              </div>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-2">Subjects Included *</label>
              <div className="space-y-1.5 max-h-40 overflow-y-auto border border-slate-200 rounded-lg p-3 bg-slate-50/50 text-xs">
                {subjects.map((sub) => (
                  <label key={sub.id} className="flex items-center gap-2 cursor-pointer">
                    <input type="checkbox" checked={selectedSubjects.includes(sub.name)} onChange={() => setSelectedSubjects((p) => toggleArr(p, sub.name))} />
                    <span>{sub.name}</span>
                  </label>
                ))}
              </div>
            </div>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(confirmDelete)}
        title="Delete Examination"
        message={`Delete "${confirmDelete?.name}"? Existing marks remain safe in storage unless deleted separately.`}
        confirmLabel="Delete"
        destructive
        busy={busy}
        onConfirm={handleDeleteExam}
        onCancel={() => setConfirmDelete(null)}
      />
    </div>
  );
}
