import React, { useEffect, useMemo, useState } from 'react';
import { Download, Printer, Save, Layers } from 'lucide-react';
import type {
  Examination,
  ExamMark,
  ResultRemark,
  ResultTemplateId,
  SchoolClass,
  SchoolSettings,
  StaffMember,
  Student,
  StudentAttendance,
  UserRole,
} from '../types/erp';
import { DEFAULT_CREST_URL } from '../types/erp';
import { computeStudentExamSummary, deterministicKey, getMediaAsset, saveRecord } from '../lib/erpService';
import { downloadBulkResultCardsPdf, downloadResultCardPdf, type ResultCardPdfData } from '../lib/pdfExport';
import { useMediaDataUrl, MediaAvatar } from './MediaImage';

interface ResultCardsViewProps {
  exams: Examination[];
  marks: ExamMark[];
  remarks: ResultRemark[];
  students: Student[];
  classes: SchoolClass[];
  staff: StaffMember[];
  attendance: StudentAttendance[];
  settings: SchoolSettings;
  userRole: UserRole;
  allowedStudentIds?: string[];
  initialExamId?: string;
  initialStudentId?: string;
  actorName: string;
  onRefresh: () => Promise<void>;
  onNotify: (type: 'success' | 'error' | 'info', text: string) => void;
}

export function ResultCardsView({
  exams,
  marks,
  remarks,
  students,
  classes,
  staff,
  attendance,
  settings,
  userRole,
  allowedStudentIds,
  initialExamId,
  initialStudentId,
  actorName,
  onRefresh,
  onNotify,
}: ResultCardsViewProps) {
  const isParent = userRole === 'parent';
  const [examId, setExamId] = useState(initialExamId || exams[0]?.id || '');
  const [classId, setClassId] = useState('');
  const [section, setSection] = useState('');
  const [studentId, setStudentId] = useState(initialStudentId || '');
  const [template, setTemplate] = useState<ResultTemplateId>(settings.resultTemplate || 'classic');
  const [accentColor, setAccentColor] = useState(settings.primaryColor || '#1d4ed8');
  const [remarkDraft, setRemarkDraft] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (initialExamId) setExamId(initialExamId);
  }, [initialExamId]);

  useEffect(() => {
    if (!examId && exams[0]) setExamId(exams[0].id);
  }, [exams, examId]);

  const visibleStudents = useMemo(() => {
    if (isParent && allowedStudentIds) {
      return students.filter((s) => allowedStudentIds.includes(s.id));
    }
    return students.filter((s) => {
      if (classId && s.classId !== classId) return false;
      if (section && s.section !== section) return false;
      return true;
    });
  }, [students, isParent, allowedStudentIds, classId, section]);

  useEffect(() => {
    if (initialStudentId && visibleStudents.some((s) => s.id === initialStudentId)) {
      setStudentId(initialStudentId);
    } else if (!visibleStudents.some((s) => s.id === studentId)) {
      setStudentId(visibleStudents[0]?.id || '');
    }
  }, [visibleStudents, studentId, initialStudentId]);

  const exam = exams.find((e) => e.id === examId) || null;
  const student = visibleStudents.find((s) => s.id === studentId) || null;
  const studentClass = student ? classes.find((c) => c.id === student.classId) : null;
  const inChargeName =
    staff.find((st) => st.id === studentClass?.inChargeStaffId)?.employeeName || 'Class In-Charge';

  const savedRemark = useMemo(
    () => remarks.find((r) => r.examId === examId && r.studentId === studentId),
    [remarks, examId, studentId],
  );

  useEffect(() => {
    setRemarkDraft(savedRemark?.teacherRemarks || '');
  }, [savedRemark, studentId, examId]);

  const classPeers = useMemo(
    () => (student ? students.filter((s) => s.classId === student.classId && s.section === student.section) : []),
    [students, student],
  );

  const summary = useMemo(() => {
    if (!student || !exam) return null;
    return computeStudentExamSummary(student, exam, marks, settings, classPeers, attendance);
  }, [student, exam, marks, settings, classPeers, attendance]);

  const logoDataUrl = useMediaDataUrl(settings.schoolLogoAssetId, DEFAULT_CREST_URL);
  const principalSigUrl = useMediaDataUrl(settings.principalSignatureAssetId);

  const handleSaveRemark = async () => {
    if (!exam || !student) return;
    setBusy(true);
    try {
      const id = deterministicKey(['rem', exam.id, student.id]);
      await saveRecord('result_remarks', id, {
        examId: exam.id,
        studentId: student.id,
        teacherRemarks: remarkDraft.trim().slice(0, 400),
        inChargeName,
        updatedBy: actorName,
        updatedAt: new Date().toISOString(),
      });
      await onRefresh();
      onNotify('success', 'Result card remarks saved.');
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Could not save remarks.');
    } finally {
      setBusy(false);
    }
  };

  const buildPdfPayload = async (target: Student): Promise<ResultCardPdfData | null> => {
    if (!exam) return null;
    const peers = students.filter((s) => s.classId === target.classId && s.section === target.section);
    const sum = computeStudentExamSummary(target, exam, marks, settings, peers, attendance);
    const cls = classes.find((c) => c.id === target.classId);
    const inCharge = staff.find((st) => st.id === cls?.inChargeStaffId)?.employeeName || 'Class In-Charge';
    const rem = remarks.find((r) => r.examId === exam.id && r.studentId === target.id)?.teacherRemarks;
    const photoAsset = target.photoAssetId ? await getMediaAsset(target.photoAssetId) : null;
    const logoAsset = settings.schoolLogoAssetId ? await getMediaAsset(settings.schoolLogoAssetId) : null;
    const sigAsset = settings.principalSignatureAssetId ? await getMediaAsset(settings.principalSignatureAssetId) : null;
    return {
      student: target,
      exam,
      settings: { ...settings, resultTemplate: template, primaryColor: accentColor },
      logoDataUrl: logoAsset?.dataUrl || null,
      studentPhotoDataUrl: photoAsset?.dataUrl || null,
      principalSignatureDataUrl: sigAsset?.dataUrl || null,
      inChargeName: inCharge,
      teacherRemarks: rem || sum.defaultRemarks,
      summary: sum,
    };
  };

  const handleDownloadPdf = async () => {
    if (!student || !exam) return;
    setBusy(true);
    try {
      const payload = await buildPdfPayload(student);
      if (payload) {
        downloadResultCardPdf(payload);
        onNotify('success', `Downloaded A4 PDF result card for ${student.studentName}.`);
      }
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'PDF generation failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleBulkDownload = async () => {
    if (!exam || visibleStudents.length === 0) return;
    setBusy(true);
    try {
      const list: ResultCardPdfData[] = [];
      for (const st of visibleStudents.slice(0, 60)) {
        const p = await buildPdfPayload(st);
        if (p) list.push(p);
      }
      if (list.length > 0) {
        const clsName = classId ? classes.find((c) => c.id === classId)?.name || 'Class' : 'All';
        downloadBulkResultCardsPdf(list, `Bulk_ResultCards_${clsName}_${exam.name}`.replace(/\s+/g, '_'));
        onNotify('success', `Generated bulk A4 PDF with ${list.length} result card(s).`);
      }
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Bulk PDF failed.');
    } finally {
      setBusy(false);
    }
  };

  const sections = classes.find((c) => c.id === classId)?.sections || [];

  return (
    <div className="space-y-5">
      {/* Controls Bar (hidden on print) */}
      <div className="no-print bg-white border border-slate-200 rounded-xl p-4 space-y-4">
        <div className="flex flex-wrap items-center gap-2.5 text-xs">
          <select value={examId} onChange={(e) => setExamId(e.target.value)} className="px-3 py-2 border border-slate-300 rounded-lg bg-white font-medium">
            {exams.length === 0 && <option value="">No examinations</option>}
            {exams.map((ex) => (
              <option key={ex.id} value={ex.id}>{ex.name} ({ex.session})</option>
            ))}
          </select>

          {!isParent && (
            <>
              <select value={classId} onChange={(e) => { setClassId(e.target.value); setSection(''); }} className="px-3 py-2 border border-slate-300 rounded-lg bg-white">
                <option value="">All Classes</option>
                {classes.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
              <select value={section} onChange={(e) => setSection(e.target.value)} className="px-3 py-2 border border-slate-300 rounded-lg bg-white">
                <option value="">All Sections</option>
                {sections.map((s) => <option key={s} value={s}>Section {s}</option>)}
              </select>
            </>
          )}

          <select value={studentId} onChange={(e) => setStudentId(e.target.value)} className="px-3 py-2 border border-slate-300 rounded-lg bg-white min-w-[200px]">
            {visibleStudents.length === 0 && <option value="">No students</option>}
            {visibleStudents.map((st) => (
              <option key={st.id} value={st.id}>
                {st.studentName} ({st.registrationNo})
              </option>
            ))}
          </select>

          <div className="ml-auto flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => window.print()}
              disabled={!student || !exam}
              className="inline-flex items-center gap-1.5 px-3 py-2 bg-white border border-slate-300 rounded-lg font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5" /> Print A4
            </button>
            <button
              type="button"
              onClick={handleDownloadPdf}
              disabled={busy || !student || !exam}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-blue-700 text-white rounded-lg font-semibold hover:bg-blue-800 disabled:opacity-50 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" /> {busy ? 'Generating…' : 'Download PDF'}
            </button>
            {!isParent && (
              <button
                type="button"
                onClick={handleBulkDownload}
                disabled={busy || visibleStudents.length === 0 || !exam}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-slate-900 text-white rounded-lg font-semibold hover:bg-slate-800 disabled:opacity-50 cursor-pointer"
              >
                <Layers className="w-3.5 h-3.5" /> Bulk PDF ({visibleStudents.length})
              </button>
            )}
          </div>
        </div>

        {/* Template & Remark controls for Admin / Teacher */}
        {!isParent && (
          <div className="flex flex-wrap items-end gap-4 pt-3 border-t border-slate-100 text-xs">
            <div>
              <label className="block text-slate-500 font-medium mb-1">A4 Result Card Template</label>
              <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
                {(['classic', 'modern', 'prestige'] as ResultTemplateId[]).map((tpl) => (
                  <button
                    key={tpl}
                    type="button"
                    onClick={() => setTemplate(tpl)}
                    className={`px-3 py-1 rounded capitalize font-medium cursor-pointer ${template === tpl ? 'bg-white text-blue-700 shadow-sm' : 'text-slate-600'}`}
                  >
                    {tpl}
                  </button>
                ))}
              </div>
            </div>
            <div>
              <label className="block text-slate-500 font-medium mb-1">Accent Color</label>
              <input type="color" value={accentColor} onChange={(e) => setAccentColor(e.target.value)} className="w-10 h-8 rounded border border-slate-300 cursor-pointer" />
            </div>
            <div className="flex-1 min-w-[240px]">
              <label className="block text-slate-500 font-medium mb-1">Teacher Remarks (for selected student)</label>
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  value={remarkDraft}
                  onChange={(e) => setRemarkDraft(e.target.value)}
                  placeholder={summary?.defaultRemarks || 'Enter custom remarks'}
                  className="flex-1 px-3 py-1.5 border border-slate-300 rounded-lg"
                />
                <button
                  type="button"
                  onClick={handleSaveRemark}
                  disabled={busy || !student || !exam}
                  className="inline-flex items-center gap-1 px-3 py-1.5 bg-slate-800 text-white rounded-lg font-medium hover:bg-slate-900 disabled:opacity-50 cursor-pointer"
                >
                  <Save className="w-3.5 h-3.5" /> Save
                </button>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Live A4 Preview Sheet */}
      {!student || !exam || !summary ? (
        <div className="no-print bg-white border border-slate-200 rounded-xl p-12 text-center text-sm text-slate-500">
          Select an examination and a student to preview and download the A4 result card.
        </div>
      ) : (
        <div className="overflow-x-auto pb-8 flex justify-center">
          <div
            className={`a4-page a4-preview-sheet bg-white shadow-lg text-slate-900 flex flex-col justify-between p-8 sm:p-10 ${
              template === 'classic'
                ? 'border-[6px]'
                : template === 'modern'
                  ? 'border border-slate-200'
                  : 'border-y-[8px] border-x border-slate-300'
            }`}
            style={{
              borderColor: template === 'classic' || template === 'prestige' ? accentColor : undefined,
            }}
          >
            <div>
              {/* Header */}
              <div
                className={`flex items-center gap-5 pb-5 mb-5 ${
                  template === 'modern' ? 'p-6 -mx-8 -mt-8 sm:-mx-10 sm:-mt-10 text-white' : 'border-b-2 border-slate-200'
                }`}
                style={{
                  backgroundColor: template === 'modern' ? accentColor : undefined,
                  borderBottomColor: template === 'classic' ? accentColor : undefined,
                }}
              >
                <img
                  src={logoDataUrl || DEFAULT_CREST_URL}
                  alt="School Logo"
                  referrerPolicy="no-referrer"
                  className="w-20 h-20 object-contain rounded-lg bg-white p-1.5 border border-slate-200 shrink-0"
                />
                <div className="flex-1 text-center sm:text-left">
                  <h1 className="text-2xl font-bold tracking-tight uppercase">{settings.schoolName}</h1>
                  <p className={`text-xs mt-1 ${template === 'modern' ? 'text-white/85' : 'text-slate-600'}`}>{settings.address}</p>
                  <p className={`text-xs mt-0.5 ${template === 'modern' ? 'text-white/80' : 'text-slate-500'}`}>
                    Tel: {settings.phone || '—'} · {settings.email || '—'} · Session {exam.session || settings.academicSession}
                  </p>
                </div>
              </div>

              {/* Exam Banner */}
              <div
                className="text-center py-2.5 mb-6 rounded font-bold tracking-wide text-sm uppercase"
                style={{
                  backgroundColor: template === 'classic' ? accentColor : '#f1f5f9',
                  color: template === 'classic' ? '#ffffff' : accentColor,
                }}
              >
                Academic Result Card — {exam.name}
              </div>

              {/* Student Details + Photo */}
              <div className="flex gap-5 mb-6">
                <div className="flex-1 grid grid-cols-2 gap-x-6 gap-y-2.5 p-4 border border-slate-300 rounded-lg text-xs">
                  <div><span className="text-slate-500 font-semibold">Student Name:</span> <span className="font-bold text-slate-900 ml-1">{student.studentName}</span></div>
                  <div><span className="text-slate-500 font-semibold">Registration No:</span> <span className="font-mono font-bold text-slate-900 ml-1">{student.registrationNo}</span></div>
                  <div><span className="text-slate-500 font-semibold">Father Name:</span> <span className="font-medium text-slate-900 ml-1">{student.fatherName}</span></div>
                  <div><span className="text-slate-500 font-semibold">Admission No:</span> <span className="font-mono font-medium text-slate-900 ml-1">{student.admissionNo}</span></div>
                  <div><span className="text-slate-500 font-semibold">Class / Section:</span> <span className="font-medium text-slate-900 ml-1">{student.className} — {student.section}</span></div>
                  <div><span className="text-slate-500 font-semibold">Gender:</span> <span className="font-medium text-slate-900 ml-1">{student.gender}</span></div>
                  <div><span className="text-slate-500 font-semibold">Examination Date:</span> <span className="tabular-nums text-slate-900 ml-1">{exam.examDate}</span></div>
                  <div><span className="text-slate-500 font-semibold">Session:</span> <span className="tabular-nums text-slate-900 ml-1">{exam.session}</span></div>
                </div>
                <div className="shrink-0">
                  <MediaAvatar
                    assetId={student.photoAssetId}
                    alt={student.studentName}
                    label={student.studentName}
                    sizeClass="w-24 h-30"
                    roundedClass="rounded-lg"
                  />
                </div>
              </div>

              {/* Marks Table */}
              <table className="w-full text-xs border-collapse border border-slate-300 mb-6">
                <thead>
                  <tr style={{ backgroundColor: accentColor, color: '#ffffff' }}>
                    <th className="border border-slate-300 px-3 py-2.5 text-center w-10">#</th>
                    <th className="border border-slate-300 px-3 py-2.5 text-left">Subject</th>
                    <th className="border border-slate-300 px-3 py-2.5 text-center">Max Marks</th>
                    <th className="border border-slate-300 px-3 py-2.5 text-center">Passing</th>
                    <th className="border border-slate-300 px-3 py-2.5 text-center">Obtained</th>
                    <th className="border border-slate-300 px-3 py-2.5 text-center">%</th>
                    <th className="border border-slate-300 px-3 py-2.5 text-center">Grade</th>
                    <th className="border border-slate-300 px-3 py-2.5 text-center">Status</th>
                  </tr>
                </thead>
                <tbody>
                  {summary.rows.map((r, i) => (
                    <tr key={r.subject} className={i % 2 === 1 ? 'bg-slate-50' : 'bg-white'}>
                      <td className="border border-slate-300 px-3 py-2 text-center tabular-nums">{i + 1}</td>
                      <td className="border border-slate-300 px-3 py-2 font-medium text-slate-900">{r.subject}</td>
                      <td className="border border-slate-300 px-3 py-2 text-center tabular-nums">{r.maxMarks}</td>
                      <td className="border border-slate-300 px-3 py-2 text-center tabular-nums">{r.passingMarks}</td>
                      <td className="border border-slate-300 px-3 py-2 text-center font-mono font-semibold tabular-nums">{r.isAbsent ? 'AB' : r.obtainedMarks}</td>
                      <td className="border border-slate-300 px-3 py-2 text-center tabular-nums">{r.percentage}%</td>
                      <td className="border border-slate-300 px-3 py-2 text-center font-semibold">{r.grade}</td>
                      <td className={`border border-slate-300 px-3 py-2 text-center font-semibold ${r.passed ? 'text-emerald-700' : 'text-red-700'}`}>
                        {r.isAbsent ? 'Absent' : r.passed ? 'Pass' : 'Fail'}
                      </td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr className="bg-slate-100 font-bold">
                    <td className="border border-slate-300 px-3 py-2.5" colSpan={2}>GRAND TOTAL</td>
                    <td className="border border-slate-300 px-3 py-2.5 text-center tabular-nums">{summary.totalMax}</td>
                    <td className="border border-slate-300 px-3 py-2.5 text-center tabular-nums">{summary.rows.reduce((s, x) => s + x.passingMarks, 0)}</td>
                    <td className="border border-slate-300 px-3 py-2.5 text-center font-mono tabular-nums">{summary.totalObtained}</td>
                    <td className="border border-slate-300 px-3 py-2.5 text-center tabular-nums">{summary.percentage}%</td>
                    <td className="border border-slate-300 px-3 py-2.5 text-center">{summary.grade}</td>
                    <td className={`border border-slate-300 px-3 py-2.5 text-center ${summary.status === 'Pass' ? 'text-emerald-700' : 'text-red-700'}`}>{summary.status}</td>
                  </tr>
                </tfoot>
              </table>

              {/* Summary Strip */}
              <div className="grid grid-cols-5 border border-slate-300 rounded-lg bg-slate-50 divide-x divide-slate-300 text-center py-3 mb-6">
                <div><div className="text-[11px] text-slate-500">Total Marks</div><div className="text-sm font-bold tabular-nums mt-0.5">{summary.totalObtained} / {summary.totalMax}</div></div>
                <div><div className="text-[11px] text-slate-500">Percentage</div><div className="text-sm font-bold tabular-nums mt-0.5">{summary.percentage}%</div></div>
                <div><div className="text-[11px] text-slate-500">Grade</div><div className="text-sm font-bold mt-0.5">{summary.grade}</div></div>
                <div><div className="text-[11px] text-slate-500">Result</div><div className={`text-sm font-bold mt-0.5 ${summary.status === 'Pass' ? 'text-emerald-700' : 'text-red-700'}`}>{summary.status}</div></div>
                <div><div className="text-[11px] text-slate-500">Position</div><div className="text-sm font-bold tabular-nums mt-0.5">{settings.showPosition && summary.position ? `${summary.position} / ${summary.totalRanked}` : 'N/A'}</div></div>
              </div>

              {/* Attendance & Remarks */}
              <div className="border border-slate-300 rounded-lg p-4 space-y-2.5 text-xs mb-6">
                <div>
                  <span className="font-semibold text-slate-600">Attendance:</span>{' '}
                  <span className="tabular-nums text-slate-900">
                    Present: {summary.attendance.present} · Late: {summary.attendance.late} · Absent: {summary.attendance.absent} · Leave: {summary.attendance.leave} · Rate: <strong>{summary.attendance.percentage}%</strong>
                  </span>
                </div>
                <div>
                  <span className="font-semibold text-slate-600">Teacher Remarks:</span>{' '}
                  <span className="text-slate-900">{remarkDraft || savedRemark?.teacherRemarks || summary.defaultRemarks}</span>
                </div>
              </div>

              {/* Grading Scale */}
              <p className="text-[10px] text-center text-slate-500">
                Grading Criteria: {settings.grades.map((g) => `${g.grade} (${g.minPercentage}%–${g.maxPercentage}%)`).join(' · ')}
              </p>
            </div>

            {/* Signatures */}
            <div className="pt-12">
              <div className="grid grid-cols-3 gap-8 text-center text-xs">
                <div className="flex flex-col items-center justify-end">
                  <div className="h-10" />
                  <div className="w-full border-t border-slate-500 pt-1.5 font-semibold text-slate-900">{inChargeName}</div>
                  <div className="text-[10px] text-slate-500">Class In-Charge Signature</div>
                </div>
                <div className="flex flex-col items-center justify-end">
                  <div className="h-10" />
                  <div className="w-full border-t border-slate-500 pt-1.5 font-semibold text-slate-900">Parent / Guardian</div>
                  <div className="text-[10px] text-slate-500">Signature</div>
                </div>
                <div className="flex flex-col items-center justify-end">
                  <div className="h-10 flex items-end justify-center mb-1">
                    {principalSigUrl && (
                      <img src={principalSigUrl} alt="Principal Signature" className="max-h-10 object-contain" />
                    )}
                  </div>
                  <div className="w-full border-t border-slate-500 pt-1.5 font-semibold text-slate-900">{settings.principalName}</div>
                  <div className="text-[10px] text-slate-500">Principal Signature</div>
                </div>
              </div>
              <p className="text-[10px] text-center text-slate-400 mt-6">
                Issued on {new Date().toLocaleDateString()} · {settings.schoolName}
              </p>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
