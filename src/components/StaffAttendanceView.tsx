import React, { useEffect, useMemo, useState } from 'react';
import { Save, Download, FileText } from 'lucide-react';
import type {
  AttendanceStatus,
  SchoolSettings,
  StaffAttendance,
  StaffMember,
  UserRole,
} from '../types/erp';
import { batchSaveRecords, deterministicKey, logAudit } from '../lib/erpService';
import { exportRowsToExcel } from '../lib/excelUtils';
import { exportTableToPdf } from '../lib/pdfExport';

interface StaffAttendanceViewProps {
  staff: StaffMember[];
  staffAttendance: StaffAttendance[];
  settings: SchoolSettings;
  userRole: UserRole;
  ownStaffId?: string;
  actorName: string;
  onRefresh: () => Promise<void>;
  onNotify: (type: 'success' | 'error' | 'info', text: string) => void;
}

export function StaffAttendanceView({
  staff,
  staffAttendance,
  settings,
  userRole,
  ownStaffId,
  actorName,
  onRefresh,
  onNotify,
}: StaffAttendanceViewProps) {
  const isAdmin = userRole === 'admin';
  const [mode, setMode] = useState<'daily' | 'monthly'>('daily');
  const [date, setDate] = useState(new Date().toISOString().slice(0, 10));
  const [month, setMonth] = useState(new Date().toISOString().slice(0, 7));
  const [draft, setDraft] = useState<Record<string, { status: AttendanceStatus; remarks: string }>>({});
  const [busy, setBusy] = useState(false);

  // Teachers see ONLY their own attendance record
  const activeStaff = useMemo(() => {
    if (isAdmin) return staff.filter((s) => s.employmentStatus === 'active');
    return staff.filter((s) => s.id === ownStaffId);
  }, [staff, isAdmin, ownStaffId]);

  const dayRecords = useMemo(() => staffAttendance.filter((a) => a.date === date), [staffAttendance, date]);

  useEffect(() => {
    const next: Record<string, { status: AttendanceStatus; remarks: string }> = {};
    activeStaff.forEach((st) => {
      const rec = dayRecords.find((r) => r.staffId === st.id);
      next[st.id] = { status: rec?.status || 'present', remarks: rec?.remarks || '' };
    });
    setDraft(next);
  }, [activeStaff, dayRecords]);

  const handleSave = async () => {
    if (!isAdmin) return;
    setBusy(true);
    try {
      const now = new Date().toISOString();
      const targetMonth = date.slice(0, 7);
      const items = activeStaff.map((st) => {
        const entry = draft[st.id] || { status: 'present' as AttendanceStatus, remarks: '' };
        const id = deterministicKey(['stfatt', date, st.id]);
        const prev = dayRecords.find((r) => r.staffId === st.id);
        return {
          id,
          data: {
            date,
            month: targetMonth,
            staffId: st.id,
            employeeName: st.employeeName,
            staffIdCode: st.staffIdCode,
            status: entry.status,
            remarks: entry.remarks.slice(0, 240),
            markedBy: actorName,
            isLocked: false,
            createdAt: prev?.createdAt || now,
            updatedAt: now,
          },
        };
      });
      await batchSaveRecords('staff_attendance', items);
      await logAudit({
        action: 'Staff Attendance Saved',
        module: 'Staff Attendance',
        severity: 'info',
        actorName,
        actorRole: 'admin',
        details: `Recorded attendance for ${activeStaff.length} staff member(s) on ${date}.`,
      });
      await onRefresh();
      onNotify('success', `Staff attendance saved for ${date}.`);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Failed to save staff attendance.');
    } finally {
      setBusy(false);
    }
  };

  const monthlySummary = useMemo(() => {
    return activeStaff.map((st) => {
      const recs = staffAttendance.filter((a) => a.staffId === st.id && a.month === month);
      const present = recs.filter((r) => r.status === 'present').length;
      const absent = recs.filter((r) => r.status === 'absent').length;
      const leave = recs.filter((r) => r.status === 'leave').length;
      const late = recs.filter((r) => r.status === 'late').length;
      const total = recs.length;
      const pct = total > 0 ? Number((((present + late) / total) * 100).toFixed(1)) : 0;
      return { staff: st, present, absent, leave, late, total, pct };
    });
  }, [activeStaff, staffAttendance, month]);

  const handleExport = (fmt: 'xlsx' | 'pdf') => {
    const file = `Staff_Attendance_${month}`;
    if (fmt === 'xlsx') {
      exportRowsToExcel(
        monthlySummary.map((r) => ({
          'Staff ID': r.staff.staffIdCode,
          Name: r.staff.employeeName,
          Designation: r.staff.designation,
          Present: r.present,
          Absent: r.absent,
          Leave: r.leave,
          Late: r.late,
          Total: r.total,
          'Attendance %': `${r.pct}%`,
        })),
        'Staff Attendance',
        file,
        'xlsx',
      );
    } else {
      exportTableToPdf(
        `${settings.schoolName} — Staff Attendance Report`,
        `Month: ${month}`,
        ['Staff ID', 'Name', 'Present', 'Absent', 'Leave', 'Late', 'Total', '%'],
        monthlySummary.map((r) => [r.staff.staffIdCode, r.staff.employeeName, r.present, r.absent, r.leave, r.late, r.total, `${r.pct}%`]),
        file,
        settings.primaryColor,
      );
    }
  };

  if (!isAdmin) {
    const myRecords = staffAttendance
      .filter((a) => a.staffId === ownStaffId)
      .sort((a, b) => b.date.localeCompare(a.date));
    const present = myRecords.filter((r) => r.status === 'present').length;
    const absent = myRecords.filter((r) => r.status === 'absent').length;
    const leave = myRecords.filter((r) => r.status === 'leave').length;
    const late = myRecords.filter((r) => r.status === 'late').length;

    return (
      <div className="space-y-5">
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
          <div className="bg-white border border-slate-200 rounded-xl p-4"><div className="text-xs text-slate-500">Present</div><div className="text-2xl font-bold text-emerald-700 tabular-nums mt-1">{present}</div></div>
          <div className="bg-white border border-slate-200 rounded-xl p-4"><div className="text-xs text-slate-500">Absent</div><div className="text-2xl font-bold text-red-700 tabular-nums mt-1">{absent}</div></div>
          <div className="bg-white border border-slate-200 rounded-xl p-4"><div className="text-xs text-slate-500">Leave</div><div className="text-2xl font-bold text-amber-700 tabular-nums mt-1">{leave}</div></div>
          <div className="bg-white border border-slate-200 rounded-xl p-4"><div className="text-xs text-slate-500">Late</div><div className="text-2xl font-bold text-blue-700 tabular-nums mt-1">{late}</div></div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-700">My Attendance History</div>
          {myRecords.length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-500">No attendance records recorded for your account yet.</div>
          ) : (
            <table className="w-full text-sm text-left">
              <thead className="bg-slate-50 border-b border-slate-200 text-xs text-slate-600">
                <tr><th className="px-4 py-2.5">Date</th><th className="px-4 py-2.5">Status</th><th className="px-4 py-2.5">Remarks</th></tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {myRecords.map((r) => (
                  <tr key={r.id}>
                    <td className="px-4 py-2.5 font-mono text-xs tabular-nums">{r.date}</td>
                    <td className="px-4 py-2.5 capitalize font-medium text-slate-800">{r.status}</td>
                    <td className="px-4 py-2.5 text-xs text-slate-600">{r.remarks || '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg">
          <button type="button" onClick={() => setMode('daily')} className={`px-3.5 py-1.5 text-xs font-medium rounded-md cursor-pointer ${mode === 'daily' ? 'bg-white text-blue-700 shadow-sm' : 'text-slate-600'}`}>Daily</button>
          <button type="button" onClick={() => setMode('monthly')} className={`px-3.5 py-1.5 text-xs font-medium rounded-md cursor-pointer ${mode === 'monthly' ? 'bg-white text-blue-700 shadow-sm' : 'text-slate-600'}`}>Monthly Report</button>
        </div>

        <div className="flex items-center gap-2">
          {mode === 'daily' ? (
            <>
              <input type="date" value={date} onChange={(e) => setDate(e.target.value)} className="px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg" />
              <button
                type="button"
                onClick={handleSave}
                disabled={busy || activeStaff.length === 0}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-blue-700 rounded-lg hover:bg-blue-800 disabled:opacity-50 cursor-pointer"
              >
                <Save className="w-3.5 h-3.5" /> {busy ? 'Saving…' : 'Save Staff Attendance'}
              </button>
            </>
          ) : (
            <>
              <input type="month" value={month} onChange={(e) => setMonth(e.target.value)} className="px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg" />
              <button type="button" onClick={() => handleExport('xlsx')} className="inline-flex items-center gap-1 px-3 py-2 text-xs font-medium bg-white border border-slate-300 rounded-lg cursor-pointer"><Download className="w-3.5 h-3.5" /> XLSX</button>
              <button type="button" onClick={() => handleExport('pdf')} className="inline-flex items-center gap-1 px-3 py-2 text-xs font-medium bg-white border border-slate-300 rounded-lg cursor-pointer"><FileText className="w-3.5 h-3.5" /> PDF</button>
            </>
          )}
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        {activeStaff.length === 0 ? (
          <div className="p-10 text-center text-sm text-slate-500">No active staff members found.</div>
        ) : mode === 'daily' ? (
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                <tr><th className="px-4 py-2.5">Staff ID</th><th className="px-4 py-2.5">Employee Name</th><th className="px-4 py-2.5">Status</th><th className="px-4 py-2.5">Remarks</th></tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {activeStaff.map((st) => (
                  <tr key={st.id}>
                    <td className="px-4 py-2.5 font-mono text-xs text-slate-600">{st.staffIdCode}</td>
                    <td className="px-4 py-2.5 font-medium text-slate-900">{st.employeeName}<span className="ml-2 text-xs text-slate-400">{st.designation}</span></td>
                    <td className="px-4 py-2.5">
                      <select
                        value={draft[st.id]?.status || 'present'}
                        onChange={(e) => setDraft((prev) => ({ ...prev, [st.id]: { ...(prev[st.id] || { remarks: '' }), status: e.target.value as AttendanceStatus } }))}
                        className="px-2.5 py-1 text-xs border border-slate-300 rounded bg-white"
                      >
                        <option value="present">Present</option>
                        <option value="absent">Absent</option>
                        <option value="leave">Leave</option>
                        <option value="late">Late</option>
                      </select>
                    </td>
                    <td className="px-4 py-2.5">
                      <input
                        value={draft[st.id]?.remarks || ''}
                        onChange={(e) => setDraft((prev) => ({ ...prev, [st.id]: { ...(prev[st.id] || { status: 'present' }), remarks: e.target.value } }))}
                        placeholder="Optional leave reason or note"
                        className="w-full max-w-xs px-2.5 py-1 text-xs border border-slate-200 rounded"
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                <tr>
                  <th className="px-4 py-2.5">Staff ID</th><th className="px-4 py-2.5">Employee Name</th>
                  <th className="px-4 py-2.5 text-right">Present</th><th className="px-4 py-2.5 text-right">Absent</th>
                  <th className="px-4 py-2.5 text-right">Leave</th><th className="px-4 py-2.5 text-right">Late</th>
                  <th className="px-4 py-2.5 text-right">%</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {monthlySummary.map((r) => (
                  <tr key={r.staff.id}>
                    <td className="px-4 py-2.5 font-mono text-xs text-slate-600">{r.staff.staffIdCode}</td>
                    <td className="px-4 py-2.5 font-medium text-slate-900">{r.staff.employeeName}</td>
                    <td className="px-4 py-2.5 text-right tabular-nums text-emerald-700">{r.present}</td>
                    <td className="px-4 py-2.5 text-right tabular-nums text-red-700">{r.absent}</td>
                    <td className="px-4 py-2.5 text-right tabular-nums text-amber-700">{r.leave}</td>
                    <td className="px-4 py-2.5 text-right tabular-nums text-blue-700">{r.late}</td>
                    <td className="px-4 py-2.5 text-right tabular-nums font-semibold">{r.pct}%</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
