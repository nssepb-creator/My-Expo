import React, { useMemo, useState } from 'react';
import { CalendarCheck2, Award, BookOpen, Megaphone, FileDown, TrendingUp, Bell } from 'lucide-react';
import type {
  Announcement,
  DiaryEntry,
  Examination,
  ExamMark,
  ResultRemark,
  SchoolSettings,
  Student,
  StudentAttendance,
} from '../types/erp';
import { DEFAULT_CAMPUS_BANNER_URL, OFFICIAL_SCHOOL_NAME } from '../types/erp';
import { calculateGrade } from '../lib/erpService';
import { MediaAvatar, useMediaDataUrl } from './MediaImage';

interface ParentPortalProps {
  childrenList: Student[];
  attendance: StudentAttendance[];
  exams: Examination[];
  marks: ExamMark[];
  remarks: ResultRemark[];
  diaryEntries: DiaryEntry[];
  announcements: Announcement[];
  settings: SchoolSettings;
  onOpenResultCard: (studentId: string, examId?: string) => void;
}

export function ParentPortalView({
  childrenList,
  attendance,
  exams,
  marks,
  remarks,
  diaryEntries,
  announcements,
  settings,
  onOpenResultCard,
}: ParentPortalProps) {
  const [selectedId, setSelectedId] = useState(childrenList[0]?.id || '');
  const child = childrenList.find((c) => c.id === selectedId) || childrenList[0] || null;
  const today = new Date().toISOString().slice(0, 10);
  const currentMonth = today.slice(0, 7);
  const bannerUrl =
    useMediaDataUrl(settings.campusBannerAssetId, DEFAULT_CAMPUS_BANNER_URL) || DEFAULT_CAMPUS_BANNER_URL;
  const displaySchoolName =
    settings.schoolName && settings.schoolName.trim() !== 'Apex Scholars Academy'
      ? settings.schoolName
      : OFFICIAL_SCHOOL_NAME;

  const childStats = useMemo(() => {
    if (!child) return null;
    const allAtt = attendance.filter((a) => a.studentId === child.id).sort((a, b) => b.date.localeCompare(a.date));
    const todayAtt = allAtt.find((a) => a.date === today);
    const monthAtt = allAtt.filter((a) => a.month === currentMonth);
    const mPresent = monthAtt.filter((a) => a.status === 'present').length;
    const mAbsent = monthAtt.filter((a) => a.status === 'absent').length;
    const mLeave = monthAtt.filter((a) => a.status === 'leave').length;
    const mLate = monthAtt.filter((a) => a.status === 'late').length;
    const mPct = monthAtt.length > 0 ? Math.round(((mPresent + mLate) / monthAtt.length) * 100) : 0;

    const childMarks = marks.filter((m) => m.studentId === child.id);
    const latestExamIds = Array.from(new Set(childMarks.map((m) => m.examId)));
    const examSummaries = latestExamIds
      .map((eid) => {
        const ex = exams.find((e) => e.id === eid);
        if (!ex) return null;
        const ms = childMarks.filter((m) => m.examId === eid);
        const totMax = ms.reduce((s, m) => s + m.maxMarks, 0);
        const totObt = ms.reduce((s, m) => s + (m.isAbsent ? 0 : m.obtainedMarks), 0);
        const pct = totMax > 0 ? Number(((totObt / totMax) * 100).toFixed(1)) : 0;
        const grade = calculateGrade(pct, settings.grades).grade;
        const rem = remarks.find((r) => r.examId === eid && r.studentId === child.id)?.teacherRemarks;
        return { exam: ex, totMax, totObt, pct, grade, rem };
      })
      .filter((x): x is NonNullable<typeof x> => Boolean(x));

    const childDiary = diaryEntries
      .filter((d) => d.classId === child.classId && (!d.section || d.section === child.section))
      .slice(0, 6);

    return { todayAtt, mPresent, mAbsent, mLeave, mLate, mPct, monthTotal: monthAtt.length, allAtt, examSummaries, childDiary };
  }, [child, attendance, marks, exams, remarks, diaryEntries, settings.grades, today, currentMonth]);

  const parentNotices = announcements.filter((a) => a.audience !== 'teachers').slice(0, 5);

  if (!child || !childStats) {
    return (
      <div className="bg-white border border-slate-200/90 rounded-2xl shadow-sm p-10 text-center">
        <h3 className="text-base font-semibold text-slate-900">No children linked to this account yet</h3>
        <p className="text-sm text-slate-500 mt-1">Please ask the school administrator to link your child&apos;s student profile to your parent account.</p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {childrenList.length > 1 && (
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-semibold text-slate-600">Select Child:</span>
          {childrenList.map((c) => (
            <button
              key={c.id}
              type="button"
              onClick={() => setSelectedId(c.id)}
              className={`px-3.5 py-1.5 text-xs font-medium rounded-xl border transition-all cursor-pointer ${
                c.id === child.id
                  ? 'bg-emerald-700 text-white border-emerald-700 shadow-sm'
                  : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
              }`}
            >
              {c.studentName} ({c.className})
            </button>
          ))}
        </div>
      )}

      {/* Child Profile Hero Card */}
      <div className="relative overflow-hidden rounded-2xl bg-slate-900 p-5 sm:p-6 text-white shadow-lg shadow-slate-900/10 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <img
          src={bannerUrl}
          alt={`${displaySchoolName} campus banner`}
          referrerPolicy="no-referrer"
          className="absolute inset-0 w-full h-full object-cover object-[center_24%]"
        />
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-gradient-to-r from-slate-950/88 via-emerald-950/76 to-slate-950/72"
        />
        <div className="relative z-10 flex items-center gap-4">
          <div className="rounded-xl p-1 bg-white/90 shadow-md">
            <MediaAvatar assetId={child.photoAssetId} alt={child.studentName} label={child.studentName} sizeClass="w-20 h-24" />
          </div>
          <div>
            <p className="text-[11px] font-medium text-emerald-200">{displaySchoolName}</p>
            <h2 className="text-xl sm:text-2xl font-bold text-white">{child.studentName}</h2>
            <p className="text-xs text-emerald-100/90 mt-1">
              {child.className} · Section {child.section} · Father: {child.fatherName}
            </p>
            <p className="text-xs text-emerald-100/75 mt-0.5 font-mono">
              Reg: {child.registrationNo} · Adm: {child.admissionNo}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => onOpenResultCard(child.id, childStats.examSummaries[0]?.exam.id)}
          className="group relative z-10 inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold text-emerald-950 bg-white rounded-xl hover:bg-emerald-50 shadow-sm transition-all motion-safe:hover:-translate-y-0.5 cursor-pointer"
        >
          <FileDown className="w-4 h-4 text-emerald-700 motion-safe:transition-transform motion-safe:duration-200 motion-safe:group-hover:translate-y-0.5" />
          Download Result Card
        </button>
      </div>

      {/* KPI Summary */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="group bg-white border border-slate-200/90 rounded-2xl p-5 shadow-sm hover:shadow-md hover:border-slate-300 motion-safe:transition-all motion-safe:duration-200 motion-safe:hover:-translate-y-0.5">
          <div className="flex items-start justify-between gap-2">
            <div>
              <span className="text-xs font-medium text-slate-500">Today&apos;s Attendance</span>
              <div className="text-2xl font-bold text-slate-900 capitalize mt-1.5">{childStats.todayAtt?.status || 'Not marked'}</div>
            </div>
            <div className="w-10 h-10 rounded-xl bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200/70 flex items-center justify-center shrink-0 transition-all duration-200 motion-safe:group-hover:scale-110 motion-safe:group-hover:-rotate-3 group-hover:bg-emerald-600 group-hover:text-white group-hover:ring-emerald-600">
              <CalendarCheck2 className="w-5 h-5" />
            </div>
          </div>
          <div className="text-xs text-slate-500 mt-3 pt-2.5 border-t border-slate-100 tabular-nums">{today}</div>
        </div>

        <div className="group bg-white border border-slate-200/90 rounded-2xl p-5 shadow-sm hover:shadow-md hover:border-slate-300 motion-safe:transition-all motion-safe:duration-200 motion-safe:hover:-translate-y-0.5">
          <div className="flex items-start justify-between gap-2">
            <div>
              <span className="text-xs font-medium text-slate-500">This Month ({currentMonth})</span>
              <div className="text-2xl font-bold text-slate-900 tabular-nums mt-1.5">{childStats.monthTotal > 0 ? `${childStats.mPct}%` : '—'}</div>
            </div>
            <div className="w-10 h-10 rounded-xl bg-teal-50 text-teal-700 ring-1 ring-teal-200/70 flex items-center justify-center shrink-0 transition-all duration-200 motion-safe:group-hover:scale-110 motion-safe:group-hover:-rotate-3 group-hover:bg-teal-600 group-hover:text-white group-hover:ring-teal-600">
              <TrendingUp className="w-5 h-5" />
            </div>
          </div>
          <div className="text-xs text-slate-500 mt-3 pt-2.5 border-t border-slate-100 tabular-nums">
            P:{childStats.mPresent} · A:{childStats.mAbsent} · L:{childStats.mLeave}
          </div>
        </div>

        <div className="group bg-white border border-slate-200/90 rounded-2xl p-5 shadow-sm hover:shadow-md hover:border-slate-300 motion-safe:transition-all motion-safe:duration-200 motion-safe:hover:-translate-y-0.5">
          <div className="flex items-start justify-between gap-2">
            <div>
              <span className="text-xs font-medium text-slate-500">Exam Results</span>
              <div className="text-2xl font-bold text-slate-900 tabular-nums mt-1.5">{childStats.examSummaries.length}</div>
            </div>
            <div className="w-10 h-10 rounded-xl bg-violet-50 text-violet-700 ring-1 ring-violet-200/70 flex items-center justify-center shrink-0 transition-all duration-200 motion-safe:group-hover:scale-110 motion-safe:group-hover:-rotate-3 group-hover:bg-violet-600 group-hover:text-white group-hover:ring-violet-600">
              <Award className="w-5 h-5" />
            </div>
          </div>
          <div className="text-xs text-slate-500 mt-3 pt-2.5 border-t border-slate-100">
            {childStats.examSummaries[0] ? `Latest: ${childStats.examSummaries[0].pct}% (${childStats.examSummaries[0].grade})` : 'Pending'}
          </div>
        </div>

        <div className="group bg-white border border-slate-200/90 rounded-2xl p-5 shadow-sm hover:shadow-md hover:border-slate-300 motion-safe:transition-all motion-safe:duration-200 motion-safe:hover:-translate-y-0.5">
          <div className="flex items-start justify-between gap-2">
            <div>
              <span className="text-xs font-medium text-slate-500">Recent Homework</span>
              <div className="text-2xl font-bold text-slate-900 tabular-nums mt-1.5">{childStats.childDiary.length}</div>
            </div>
            <div className="w-10 h-10 rounded-xl bg-blue-50 text-blue-700 ring-1 ring-blue-200/70 flex items-center justify-center shrink-0 transition-all duration-200 motion-safe:group-hover:scale-110 motion-safe:group-hover:-rotate-3 group-hover:bg-blue-600 group-hover:text-white group-hover:ring-blue-600">
              <BookOpen className="w-5 h-5" />
            </div>
          </div>
          <div className="text-xs text-slate-500 mt-3 pt-2.5 border-t border-slate-100">Diary entries</div>
        </div>
      </div>

      {/* Results & Notices */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white border border-slate-200/90 rounded-2xl shadow-sm p-5 sm:p-6">
          <div className="flex items-center gap-3 mb-4">
            <div className="w-9 h-9 rounded-xl bg-violet-50 text-violet-700 ring-1 ring-violet-200/70 flex items-center justify-center shrink-0 motion-safe:transition-transform motion-safe:duration-200 motion-safe:hover:scale-110 motion-safe:hover:-rotate-3">
              <Award className="w-4 h-4" />
            </div>
            <h3 className="text-sm font-semibold text-slate-900">Examination Results &amp; Remarks</h3>
          </div>
          {childStats.examSummaries.length === 0 ? (
            <p className="text-sm text-slate-500 py-6 text-center">No examination marks published yet.</p>
          ) : (
            <div className="divide-y divide-slate-100 text-xs">
              {childStats.examSummaries.map((es) => (
                <div key={es.exam.id} className="group py-3 px-2 -mx-2 rounded-xl hover:bg-slate-50 transition-colors flex items-center justify-between gap-3">
                  <div>
                    <div className="font-semibold text-slate-900">{es.exam.name}</div>
                    <div className="text-slate-500 mt-0.5 tabular-nums">{es.totObt}/{es.totMax} · {es.pct}% · Grade {es.grade}</div>
                    {es.rem && <div className="text-slate-600 mt-1">Remarks: {es.rem}</div>}
                  </div>
                  <button
                    type="button"
                    onClick={() => onOpenResultCard(child.id, es.exam.id)}
                    className="px-3 py-1.5 text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-xl font-semibold hover:bg-emerald-100 transition-colors cursor-pointer whitespace-nowrap"
                  >
                    Result Card
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="bg-white border border-slate-200/90 rounded-2xl shadow-sm p-5 sm:p-6">
          <div className="flex items-center gap-3 mb-4">
            <div className="w-9 h-9 rounded-xl bg-amber-50 text-amber-700 ring-1 ring-amber-200/70 flex items-center justify-center shrink-0 motion-safe:transition-transform motion-safe:duration-200 motion-safe:hover:scale-110 motion-safe:hover:rotate-6">
              <Megaphone className="w-4 h-4" />
            </div>
            <h3 className="text-sm font-semibold text-slate-900">School Notices &amp; Exam Schedule</h3>
          </div>
          {parentNotices.length === 0 ? (
            <p className="text-sm text-slate-500 py-6 text-center">No notices posted.</p>
          ) : (
            <div className="divide-y divide-slate-100 text-xs">
              {parentNotices.map((a) => (
                <div key={a.id} className="group py-3 px-2 -mx-2 rounded-xl hover:bg-slate-50 transition-colors flex items-start gap-2.5">
                  <Bell className="w-3.5 h-3.5 text-amber-600 mt-0.5 shrink-0 motion-safe:transition-transform motion-safe:duration-200 motion-safe:group-hover:rotate-12 motion-safe:group-hover:scale-110" />
                  <div>
                    <div className="font-semibold text-slate-900">{a.title}</div>
                    <div className="text-slate-500 mt-0.5">{a.category} · {a.targetDate || a.createdAt.slice(0, 10)}</div>
                    <p className="text-slate-600 mt-1 line-clamp-2">{a.body}</p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Recent Diary Entries */}
      <div className="bg-white border border-slate-200/90 rounded-2xl shadow-sm p-5 sm:p-6">
        <div className="flex items-center gap-3 mb-4">
          <div className="w-9 h-9 rounded-xl bg-blue-50 text-blue-700 ring-1 ring-blue-200/70 flex items-center justify-center shrink-0 motion-safe:transition-transform motion-safe:duration-200 motion-safe:hover:scale-110 motion-safe:hover:-rotate-3">
            <BookOpen className="w-4 h-4" />
          </div>
          <h3 className="text-sm font-semibold text-slate-900">Latest Homework &amp; Student Diary</h3>
        </div>
        {childStats.childDiary.length === 0 ? (
          <p className="text-sm text-slate-500 py-3">No homework assigned yet for {child.className} Section {child.section}.</p>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
            {childStats.childDiary.map((d) => (
              <div key={d.id} className="group p-4 bg-slate-50/60 border border-slate-200/90 rounded-xl hover:bg-white hover:border-emerald-200 hover:shadow-sm transition-all">
                <div className="font-semibold text-slate-900">{d.subject} · {d.date}</div>
                <p className="text-slate-700 mt-1">{d.homeworkDetails}</p>
                <div className="text-slate-500 mt-1.5">By {d.teacherName}{d.submissionDate ? ` · Due ${d.submissionDate}` : ''}</div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
