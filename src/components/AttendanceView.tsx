import React, { useEffect, useMemo, useState } from 'react';
import { Lock, Unlock, Save, Download, FileText } from 'lucide-react';
import type {
  AttendanceStatus,
  SchoolClass,
  SchoolSettings,
  Student,
  StudentAttendance,
  UserRole,
} from '../types/erp';
import { batchSaveRecords, deterministicKey, logAudit } from '../lib/erpService';
import { exportRowsToExcel } from '../lib/excelUtils';
import { exportTableToPdf } from '../lib/pdfExport';

interface AttendanceViewProps {
  students: Student[];
  classes: SchoolClass[];
  attendance: StudentAttendance[];
  settings: SchoolSettings;
  userRole: UserRole;
  assignedClassIds?: string[];
  actorName: string;
  onRefresh: () => Promise<void>;
  onNotify: (type: 'success' | 'error' | 'info', text: string) => void;
}

export function AttendanceView({
  students,
  classes,
  attendance,
  settings,
  userRole,
  assignedClassIds = [],
  actorName,
  onRefresh,
  onNotify,
}: AttendanceViewProps) {
  const isAdmin = userRole === 'admin';
  const [mode, setMode] = useState<'daily' | 'monthly'>('daily');
  const allowedClasses = useMemo(
    () => (isAdmin ? classes : classes.filter((c) => assignedClassIds.includes(c.id))),
    [classes, isAdmin, assignedClassIds],
  );

  const [classId, setClassId] = useState(allowedClasses[0]?.id || '');
  const [section, setSection] = useState(allowedClasses[0]?.sections[0] || '');
  const [date, setDate] = useState(new Date().toISOString().slice(0, 10));
  const [month, setMonth] = useState(new Date().toISOString().slice(0, 7));
  const [draft, setDraft] = useState<Record<string, { status: AttendanceStatus; remarks: string }>>({});
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!classId && allowedClasses[0]) {
      setClassId(allowedClasses[0].id);
      setSection(allowedClasses[0].sections[0] || '');
    }
  }, [allowedClasses, classId]);

  const sections = useMemo(
    () => allowedClasses.find((c) => c.id === classId)?.sections || [],
    [allowedClasses, classId],
  );

  const classStudents = useMemo(
    () =>
      students.filter(
        (s) => s.status === 'active' && s.classId === classId && (!section || s.section === section),
      ),
    [students, classId, section],
  );

  const existingDayRecords = useMemo(
    () => attendance.filter((a) => a.date === date && a.classId === classId && (!section || a.section === section)),
    [attendance, date, classId, section],
  );

  const isDayLocked = useMemo(
    () => existingDayRecords.length > 0 && existingDayRecords.every((r) => r.isLocked),
    [existingDayRecords],
  );

  useEffect(() => {
    const next: Record<string, { status: AttendanceStatus; remarks: string }> = {};
    for (const st of classStudents) {
      const rec = existingDayRecords.find((r) => r.studentId === st.id);
      next[st.id] = { status: rec?.status || 'present', remarks: rec?.remarks || '' };
    }
    setDraft(next);
  }, [classStudents, existingDayRecords]);

  const markAll = (status: AttendanceStatus) => {
    if (isDayLocked && !isAdmin) return;
    const next: Record<string, { status: AttendanceStatus; remarks: string }> = {};
    classStudents.forEach((st) => {
      next[st.id] = { status, remarks: draft[st.id]?.remarks || '' };
    });
    setDraft(next);
  };

  const handleSave = async (lockAfterSave = false) => {
    if (!classId || classStudents.length === 0) {
      onNotify('error', 'No students in the selected class and section.');
      return;
    }
    if (isDayLocked && !isAdmin) {
      onNotify('error', 'Attendance for this date is locked by the administrator.');
      return;
    }
    setBusy(true);
    try {
      const now = new Date().toISOString();
      const targetMonth = date.slice(0, 7);
      const items = classStudents.map((st) => {
        const entry = draft[st.id] || { status: 'present' as AttendanceStatus, remarks: '' };
        const id = deterministicKey(['att', date, st.id]);
        const prev = existingDayRecords.find((r) => r.studentId === st.id);
        return {
          id,
          data: {
            date,
            month: targetMonth,
            studentId: st.id,
            studentName: st.studentName,
            registrationNo: st.registrationNo,
            classId: st.classId,
            section: st.section,
            status: entry.status,
            remarks: entry.remarks.slice(0, 240),
            markedBy: actorName,
            isLocked: lockAfterSave ? true : Boolean(prev?.isLocked && !isAdmin),
            createdAt: prev?.createdAt || now,
            updatedAt: now,
          },
        };
      });
      await batchSaveRecords('student_attendance', items);
      await logAudit({
        action: lockAfterSave ? 'Student Attendance Locked' : 'Student Attendance Saved',
        module: 'Attendance',
        severity: 'info',
        actorName,
        actorRole: userRole,
        details: `Saved attendance for ${classStudents.length} student(s) on ${date}.`,
      });
      await onRefresh();
      onNotify('success', lockAfterSave ? 'Attendance saved and locked.' : `Attendance saved for ${date}.`);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Failed to save attendance.');
    } finally {
      setBusy(false);
    }
  };

  const handleToggleLock = async () => {
    if (!isAdmin || existingDayRecords.length === 0) return;
    setBusy(true);
    try {
      const nextLock = !isDayLocked;
      const now = new Date().toISOString();
      const items = existingDayRecords.map((r) => ({
        id: r.id,
        data: {
          ...r,
          isLocked: nextLock,
          updatedAt: now,
        },
      }));
      await batchSaveRecords('student_attendance', items);
      await onRefresh();
      onNotify('success', nextLock ? 'Attendance locked.' : 'Attendance unlocked for editing.');
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Could not update lock state.');
    } finally {
      setBusy(false);
    }
  };

  const monthlySummary = useMemo(() => {
    return classStudents.map((st) => {
      const recs = attendance.filter((a) => a.studentId === st.id && a.month === month);
      const present = recs.filter((r) => r.status === 'present').length;
      const absent = recs.filter((r) => r.status === 'absent').length;
      const leave = recs.filter((r) => r.status === 'leave').length;
      const late = recs.filter((r) => r.status === 'late').length;
      const total = recs.length;
      const pct = total > 0 ? Number((((present + late) / total) * 100).toFixed(1)) : 0;
      return { student: st, present, absent, leave, late, total, pct };
    });
  }, [classStudents, attendance, month]);

  const clsName = classes.find((c) => c.id === classId)?.name || 'Class';

  const handleExportMonthly = (fmt: 'xlsx' | 'pdf') => {
    const file = `Attendance_${clsName}_${section}_${month}`.replace(/\s+/g, '_');
    if (fmt === 'xlsx') {
      exportRowsToExcel(
        monthlySummary.map((r) => ({
          'Reg No': r.student.registrationNo,
          'Student Name': r.student.studentName,
          Class: r.student.className,
          Section: r.student.section,
          Present: r.present,
          Absent: r.absent,
          Leave: r.leave,
          Late: r.late,
          'Total Days': r.total,
          'Attendance %': `${r.pct}%`,
        })),
        'Monthly Attendance',
        file,
        'xlsx',
      );
    } else {
      exportTableToPdf(
        `${settings.schoolName} — Monthly Student Attendance`,
        `${clsName} · Section ${section || 'All'} · Month: ${month}`,
        ['Reg No', 'Student Name', 'Present', 'Absent', 'Leave', 'Late', 'Total', '%'],
        monthlySummary.map((r) => [r.student.registrationNo, r.student.studentName, r.present, r.absent, r.leave, r.late, r.total, `${r.pct}%`]),
        file,
        settings.primaryColor,
      );
    }
  };

  const statusBtn = (stId: string, val: AttendanceStatus, label: string) => {
    const current = draft[stId]?.status || 'present';
    const active = current === val;
    const styles: Record<AttendanceStatus, string> = {
      present: active ? 'bg-emerald-600 text-white border-emerald-600' : 'bg-white text-slate-600 border-slate-200 hover:bg-emerald-50',
      absent: active ? 'bg-red-600 text-white border-red-600' : 'bg-white text-slate-600 border-slate-200 hover:bg-red-50',
      leave: active ? 'bg-amber-500 text-white border-amber-500' : 'bg-white text-slate-600 border-slate-200 hover:bg-amber-50',
      late: active ? 'bg-blue-600 text-white border-blue-600' : 'bg-white text-slate-600 border-slate-200 hover:bg-blue-50',
    };
    return (
      <button
        type="button"
        disabled={isDayLocked && !isAdmin}
        onClick={() => setDraft((prev) => ({ ...prev, [stId]: { ...(prev[stId] || { remarks: '' }), status: val } }))}
        className={`px-2.5 py-1 text-xs font-medium rounded border transition-colors cursor-pointer disabled:opacity-50 ${styles[val]}`}
      >
        {label}
      </button>
    );
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg">
          <button
            type="button"
            onClick={() => setMode('daily')}
            className={`px-3.5 py-1.5 text-xs font-medium rounded-md cursor-pointer ${mode === 'daily' ? 'bg-white text-blue-700 shadow-sm' : 'text-slate-600'}`}
          >
            Daily Attendance
          </button>
          <button
            type="button"
            onClick={() => setMode('monthly')}
            className={`px-3.5 py-1.5 text-xs font-medium rounded-md cursor-pointer ${mode === 'monthly' ? 'bg-white text-blue-700 shadow-sm' : 'text-slate-600'}`}
          >
            Monthly Report
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <select
            value={classId}
            onChange={(e) => {
              setClassId(e.target.value);
              const nextCls = allowedClasses.find((c) => c.id === e.target.value);
              setSection(nextCls?.sections[0] || '');
            }}
            className="px-3 py-2 bg-white border border-slate-300 rounded-lg"
          >
            {allowedClasses.length === 0 && <option value="">No assigned classes</option>}
            {allowedClasses.map((c) => (
              <option key={c.id} value={c.id}>{c.name}</option>
            ))}
          </select>
          <select value={section} onChange={(e) => setSection(e.target.value)} className="px-3 py-2 bg-white border border-slate-300 rounded-lg">
            <option value="">All Sections</option>
            {sections.map((s) => (
              <option key={s} value={s}>Section {s}</option>
            ))}
          </select>
          {mode === 'daily' ? (
            <input type="date" value={date} onChange={(e) => setDate(e.target.value)} className="px-3 py-2 bg-white border border-slate-300 rounded-lg" />
          ) : (
            <input type="month" value={month} onChange={(e) => setMonth(e.target.value)} className="px-3 py-2 bg-white border border-slate-300 rounded-lg" />
          )}
        </div>
      </div>

      {mode === 'daily' ? (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 border-b border-slate-200 bg-slate-50/70 text-xs">
            <div className="flex items-center gap-3">
              <span className="font-semibold text-slate-800">{clsName} · {section ? `Section ${section}` : 'All Sections'} · {date}</span>
              {isDayLocked && (
                <span className="inline-flex items-center gap-1 text-amber-800 font-semibold">
                  <Lock className="w-3.5 h-3.5" /> Locked
                </span>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {(!isDayLocked || isAdmin) && (
                <>
                  <button type="button" onClick={() => markAll('present')} className="px-2.5 py-1 bg-white border border-slate-300 rounded hover:bg-slate-50 cursor-pointer">Mark All Present</button>
                  <button type="button" onClick={() => markAll('absent')} className="px-2.5 py-1 bg-white border border-slate-300 rounded hover:bg-slate-50 cursor-pointer">All Absent</button>
                </>
              )}
              {isAdmin && existingDayRecords.length > 0 && (
                <button
                  type="button"
                  onClick={handleToggleLock}
                  disabled={busy}
                  className="inline-flex items-center gap-1 px-3 py-1.5 bg-white border border-slate-300 rounded-lg font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  {isDayLocked ? <Unlock className="w-3.5 h-3.5" /> : <Lock className="w-3.5 h-3.5" />}
                  {isDayLocked ? 'Unlock' : 'Lock'}
                </button>
              )}
              {(!isDayLocked || isAdmin) && (
                <button
                  type="button"
                  onClick={() => handleSave(false)}
                  disabled={busy || classStudents.length === 0}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 bg-blue-700 text-white rounded-lg font-semibold hover:bg-blue-800 disabled:opacity-50 cursor-pointer"
                >
                  <Save className="w-3.5 h-3.5" />
                  {busy ? 'Saving…' : 'Save Attendance'}
                </button>
              )}
            </div>
          </div>

          {classStudents.length === 0 ? (
            <div className="p-10 text-center text-sm text-slate-500">No active students in this class/section.</div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm text-left">
                <thead className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                  <tr>
                    <th className="px-4 py-2.5">Reg No</th>
                    <th className="px-4 py-2.5">Student Name</th>
                    <th className="px-4 py-2.5">Status</th>
                    <th className="px-4 py-2.5">Remarks</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {classStudents.map((st) => (
                    <tr key={st.id} className="hover:bg-slate-50/60">
                      <td className="px-4 py-2.5 font-mono text-xs text-slate-600">{st.registrationNo}</td>
                      <td className="px-4 py-2.5 font-medium text-slate-900">{st.studentName}</td>
                      <td className="px-4 py-2.5">
                        <div className="flex items-center gap-1.5">
                          {statusBtn(st.id, 'present', 'Present')}
                          {statusBtn(st.id, 'absent', 'Absent')}
                          {statusBtn(st.id, 'leave', 'Leave')}
                          {statusBtn(st.id, 'late', 'Late')}
                        </div>
                      </td>
                      <td className="px-4 py-2.5">
                        <input
                          type="text"
                          disabled={isDayLocked && !isAdmin}
                          value={draft[st.id]?.remarks || ''}
                          onChange={(e) =>
                            setDraft((prev) => ({
                              ...prev,
                              [st.id]: { ...(prev[st.id] || { status: 'present' }), remarks: e.target.value },
                            }))
                          }
                          placeholder="Optional note"
                          className="w-full max-w-xs px-2.5 py-1 text-xs border border-slate-200 rounded bg-white disabled:bg-slate-50"
                        />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      ) : (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="flex items-center justify-between px-4 py-3 border-b border-slate-200 bg-slate-50/70">
            <span className="text-xs font-semibold text-slate-800">Monthly Summary · {clsName} · {month}</span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => handleExportMonthly('xlsx')}
                className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" /> XLSX
              </button>
              <button
                type="button"
                onClick={() => handleExportMonthly('pdf')}
                className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer"
              >
                <FileText className="w-3.5 h-3.5" /> PDF
              </button>
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                <tr>
                  <th className="px-4 py-2.5">Reg No</th>
                  <th className="px-4 py-2.5">Student Name</th>
                  <th className="px-4 py-2.5 text-right">Present</th>
                  <th className="px-4 py-2.5 text-right">Absent</th>
                  <th className="px-4 py-2.5 text-right">Leave</th>
                  <th className="px-4 py-2.5 text-right">Late</th>
                  <th className="px-4 py-2.5 text-right">Total Days</th>
                  <th className="px-4 py-2.5 text-right">Percentage</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {monthlySummary.map((row) => (
                  <tr key={row.student.id} className="hover:bg-slate-50/60">
                    <td className="px-4 py-2.5 font-mono text-xs text-slate-600">{row.student.registrationNo}</td>
                    <td className="px-4 py-2.5 font-medium text-slate-900">{row.student.studentName}</td>
                    <td className="px-4 py-2.5 text-right tabular-nums text-emerald-700 font-medium">{row.present}</td>
                    <td className="px-4 py-2.5 text-right tabular-nums text-red-700 font-medium">{row.absent}</td>
                    <td className="px-4 py-2.5 text-right tabular-nums text-amber-700">{row.leave}</td>
                    <td className="px-4 py-2.5 text-right tabular-nums text-blue-700">{row.late}</td>
                    <td className="px-4 py-2.5 text-right tabular-nums text-slate-700">{row.total}</td>
                    <td className="px-4 py-2.5 text-right tabular-nums font-semibold text-slate-900">{row.pct}%</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
