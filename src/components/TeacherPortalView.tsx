import React from 'react';
import { CalendarCheck2, BookOpen, ClipboardCheck, Clock, Megaphone, Bell, ArrowRight } from 'lucide-react';
import type {
  Announcement,
  DiaryEntry,
  Examination,
  SchoolClass,
  StaffMember,
  Student,
  TimetableSlot,
} from '../types/erp';
import { DEFAULT_CAMPUS_BANNER_URL, OFFICIAL_SCHOOL_NAME } from '../types/erp';
import { MediaAvatar, useMediaDataUrl } from './MediaImage';

interface TeacherDashboardProps {
  staffMember: StaffMember | null;
  classes: SchoolClass[];
  students: Student[];
  exams: Examination[];
  diaryEntries: DiaryEntry[];
  announcements: Announcement[];
  timetables: TimetableSlot[];
  campusBannerAssetId?: string;
  schoolName?: string;
  onNavigate: (tab: string) => void;
}

export function TeacherDashboardView({
  staffMember,
  classes,
  students,
  exams,
  diaryEntries,
  announcements,
  timetables,
  campusBannerAssetId,
  schoolName,
  onNavigate,
}: TeacherDashboardProps) {
  const assignedClasses = classes.filter((c) => staffMember?.assignedClassIds?.includes(c.id));
  const assignedStudentsCount = students.filter(
    (s) => s.status === 'active' && staffMember?.assignedClassIds?.includes(s.classId),
  ).length;
  const openExams = exams.filter((e) => e.status === 'open' || e.status === 'draft');
  const myRecentDiary = diaryEntries.filter((d) => d.teacherId === staffMember?.id).slice(0, 4);
  const visibleNotices = announcements.filter((a) => a.audience !== 'parents').slice(0, 4);
  const todayName = new Date().toLocaleDateString('en-US', { weekday: 'long' });
  const todaySlots = timetables
    .filter((t) => t.staffId === staffMember?.id && t.dayOfWeek === todayName)
    .sort((a, b) => a.periodNumber - b.periodNumber);
  const bannerUrl =
    useMediaDataUrl(campusBannerAssetId, DEFAULT_CAMPUS_BANNER_URL) || DEFAULT_CAMPUS_BANNER_URL;
  const displaySchoolName =
    schoolName && schoolName.trim() !== 'Apex Scholars Academy' ? schoolName : OFFICIAL_SCHOOL_NAME;

  return (
    <div className="space-y-6">
      {/* Modern Faculty Profile Hero */}
      <div className="relative overflow-hidden rounded-2xl bg-slate-900 p-5 sm:p-6 text-white shadow-lg shadow-slate-900/10 flex flex-wrap items-center justify-between gap-4">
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
          <div className="rounded-xl p-0.5 bg-white/80 shadow-md">
            <MediaAvatar assetId={staffMember?.photoAssetId} alt={staffMember?.employeeName || 'Teacher'} label={staffMember?.employeeName || 'T'} sizeClass="w-14 h-14" />
          </div>
          <div>
            <p className="text-[11px] font-medium text-emerald-200">{displaySchoolName}</p>
            <h2 className="text-lg sm:text-xl font-bold text-white">{staffMember?.employeeName || 'Faculty Member'}</h2>
            <p className="text-xs text-emerald-100/90 mt-0.5">
              {staffMember?.designation || 'Teacher'} · {staffMember?.staffIdCode || ''} · {assignedClasses.map((c) => c.name).join(', ') || 'No classes assigned yet'}
            </p>
          </div>
        </div>
        <div className="relative z-10 flex items-center gap-2.5">
          <button
            type="button"
            onClick={() => onNavigate('attendance')}
            className="group inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-emerald-950 bg-white rounded-xl hover:bg-emerald-50 shadow-sm transition-all motion-safe:hover:-translate-y-0.5 cursor-pointer"
          >
            <CalendarCheck2 className="w-4 h-4 text-emerald-700 motion-safe:transition-transform motion-safe:duration-200 motion-safe:group-hover:scale-110" />
            Mark Attendance
          </button>
          <button
            type="button"
            onClick={() => onNavigate('diary')}
            className="group inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-white/12 border border-white/25 rounded-xl hover:bg-white/20 transition-all motion-safe:hover:-translate-y-0.5 cursor-pointer"
          >
            <BookOpen className="w-4 h-4 text-emerald-200 motion-safe:transition-transform motion-safe:duration-200 motion-safe:group-hover:scale-110" />
            Publish Homework
          </button>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="group bg-white border border-slate-200/90 rounded-2xl p-5 shadow-sm hover:shadow-md hover:border-slate-300 motion-safe:transition-all motion-safe:duration-200 motion-safe:hover:-translate-y-0.5">
          <div className="flex items-start justify-between gap-2">
            <div>
              <span className="text-xs font-medium text-slate-500">Assigned Classes</span>
              <div className="text-3xl font-bold text-slate-900 tabular-nums mt-1.5">{assignedClasses.length}</div>
            </div>
            <div className="w-10 h-10 rounded-xl bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200/70 flex items-center justify-center shrink-0 transition-all duration-200 motion-safe:group-hover:scale-110 motion-safe:group-hover:-rotate-3 group-hover:bg-emerald-600 group-hover:text-white group-hover:ring-emerald-600">
              <BookOpen className="w-5 h-5" />
            </div>
          </div>
          <div className="text-xs text-slate-500 mt-3 pt-2.5 border-t border-slate-100">{assignedStudentsCount} active students</div>
        </div>

        <div className="group bg-white border border-slate-200/90 rounded-2xl p-5 shadow-sm hover:shadow-md hover:border-slate-300 motion-safe:transition-all motion-safe:duration-200 motion-safe:hover:-translate-y-0.5">
          <div className="flex items-start justify-between gap-2">
            <div>
              <span className="text-xs font-medium text-slate-500">Open Exams</span>
              <div className="text-3xl font-bold text-slate-900 tabular-nums mt-1.5">{openExams.length}</div>
            </div>
            <div className="w-10 h-10 rounded-xl bg-violet-50 text-violet-700 ring-1 ring-violet-200/70 flex items-center justify-center shrink-0 transition-all duration-200 motion-safe:group-hover:scale-110 motion-safe:group-hover:-rotate-3 group-hover:bg-violet-600 group-hover:text-white group-hover:ring-violet-600">
              <ClipboardCheck className="w-5 h-5" />
            </div>
          </div>
          <div className="text-xs text-slate-500 mt-3 pt-2.5 border-t border-slate-100">Pending marks entry</div>
        </div>

        <div className="group bg-white border border-slate-200/90 rounded-2xl p-5 shadow-sm hover:shadow-md hover:border-slate-300 motion-safe:transition-all motion-safe:duration-200 motion-safe:hover:-translate-y-0.5">
          <div className="flex items-start justify-between gap-2">
            <div>
              <span className="text-xs font-medium text-slate-500">Today&apos;s Periods</span>
              <div className="text-3xl font-bold text-slate-900 tabular-nums mt-1.5">{todaySlots.length}</div>
            </div>
            <div className="w-10 h-10 rounded-xl bg-blue-50 text-blue-700 ring-1 ring-blue-200/70 flex items-center justify-center shrink-0 transition-all duration-200 motion-safe:group-hover:scale-110 motion-safe:group-hover:-rotate-3 group-hover:bg-blue-600 group-hover:text-white group-hover:ring-blue-600">
              <Clock className="w-5 h-5" />
            </div>
          </div>
          <div className="text-xs text-slate-500 mt-3 pt-2.5 border-t border-slate-100">{todayName}</div>
        </div>

        <div className="group bg-white border border-slate-200/90 rounded-2xl p-5 shadow-sm hover:shadow-md hover:border-slate-300 motion-safe:transition-all motion-safe:duration-200 motion-safe:hover:-translate-y-0.5">
          <div className="flex items-start justify-between gap-2">
            <div>
              <span className="text-xs font-medium text-slate-500">Assigned Subjects</span>
              <div className="text-3xl font-bold text-slate-900 tabular-nums mt-1.5">{staffMember?.assignedSubjects?.length || 0}</div>
            </div>
            <div className="w-10 h-10 rounded-xl bg-teal-50 text-teal-700 ring-1 ring-teal-200/70 flex items-center justify-center shrink-0 transition-all duration-200 motion-safe:group-hover:scale-110 motion-safe:group-hover:-rotate-3 group-hover:bg-teal-600 group-hover:text-white group-hover:ring-teal-600">
              <CalendarCheck2 className="w-5 h-5" />
            </div>
          </div>
          <div className="text-xs text-slate-500 mt-3 pt-2.5 border-t border-slate-100 truncate">{staffMember?.assignedSubjects?.join(', ') || 'None'}</div>
        </div>
      </div>

      {/* Timetable & Announcements */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white border border-slate-200/90 rounded-2xl shadow-sm p-5 sm:p-6">
          <div className="flex items-center gap-3 mb-4">
            <div className="w-9 h-9 rounded-xl bg-blue-50 text-blue-700 ring-1 ring-blue-200/70 flex items-center justify-center shrink-0 motion-safe:transition-transform motion-safe:duration-200 motion-safe:hover:scale-110 motion-safe:hover:-rotate-3">
              <Clock className="w-4 h-4" />
            </div>
            <h3 className="text-sm font-semibold text-slate-900">Today&apos;s Timetable ({todayName})</h3>
          </div>
          {todaySlots.length === 0 ? (
            <p className="text-sm text-slate-500 py-6 text-center">No classes scheduled for today.</p>
          ) : (
            <div className="divide-y divide-slate-100 text-xs">
              {todaySlots.map((s) => (
                <div key={s.id} className="group py-2.5 px-2 -mx-2 rounded-xl hover:bg-slate-50 transition-colors flex items-center justify-between gap-3">
                  <div>
                    <strong className="text-slate-900">P{s.periodNumber} · {s.subject}</strong>
                    <span className="text-slate-600"> — {s.className} {s.section}</span>
                  </div>
                  <span className="font-mono text-slate-500 tabular-nums">{s.startTime}–{s.endTime}</span>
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
            <h3 className="text-sm font-semibold text-slate-900">School Announcements</h3>
          </div>
          {visibleNotices.length === 0 ? (
            <p className="text-sm text-slate-500 py-6 text-center">No announcements yet.</p>
          ) : (
            <div className="divide-y divide-slate-100 text-xs">
              {visibleNotices.map((a) => (
                <div key={a.id} className="group py-2.5 px-2 -mx-2 rounded-xl hover:bg-slate-50 transition-colors flex items-start gap-2.5">
                  <Bell className="w-3.5 h-3.5 text-amber-600 mt-0.5 shrink-0 motion-safe:transition-transform motion-safe:duration-200 motion-safe:group-hover:rotate-12 motion-safe:group-hover:scale-110" />
                  <div>
                    <div className="font-semibold text-slate-900">{a.title}</div>
                    <div className="text-slate-500 mt-0.5">{a.category} · {a.createdAt.slice(0, 10)}</div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {myRecentDiary.length > 0 && (
        <div className="bg-white border border-slate-200/90 rounded-2xl shadow-sm p-5 sm:p-6">
          <div className="flex items-center justify-between mb-4">
            <div className="flex items-center gap-3">
              <div className="w-9 h-9 rounded-xl bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200/70 flex items-center justify-center shrink-0 motion-safe:transition-transform motion-safe:duration-200 motion-safe:hover:scale-110 motion-safe:hover:-rotate-3">
                <BookOpen className="w-4 h-4" />
              </div>
              <h3 className="text-sm font-semibold text-slate-900">My Recent Homework Entries</h3>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('diary')}
              className="group inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 hover:text-emerald-800 cursor-pointer"
            >
              Open diary
              <ArrowRight className="w-3.5 h-3.5 motion-safe:transition-transform motion-safe:duration-200 motion-safe:group-hover:translate-x-1" />
            </button>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
            {myRecentDiary.map((d) => (
              <div key={d.id} className="group p-3.5 bg-slate-50/60 border border-slate-200/90 rounded-xl hover:bg-white hover:border-emerald-200 hover:shadow-sm transition-all">
                <div className="font-semibold text-slate-900">{d.className} {d.section} · {d.subject} · {d.date}</div>
                <p className="text-slate-600 mt-1 line-clamp-2">{d.homeworkDetails}</p>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
