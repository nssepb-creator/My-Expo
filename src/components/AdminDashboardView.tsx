import React, { useMemo, useRef, useState } from 'react';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  CartesianGrid,
} from 'recharts';
import {
  Users,
  UserCheck,
  GraduationCap,
  CalendarCheck2,
  ClipboardList,
  Megaphone,
  ArrowRight,
  KeyRound,
  BarChart3,
  CheckCircle2,
  XCircle,
  Clock,
  FileSpreadsheet,
  Bell,
  ImagePlus,
  RotateCcw,
} from 'lucide-react';
import type {
  Announcement,
  Examination,
  PasswordResetRequest,
  SchoolClass,
  SchoolSettings,
  StaffAttendance,
  StaffMember,
  Student,
  StudentAttendance,
} from '../types/erp';
import { DEFAULT_CAMPUS_BANNER_URL, OFFICIAL_SCHOOL_NAME } from '../types/erp';
import { logAudit, saveMediaAsset, saveSettings } from '../lib/erpService';
import {
  persistCampusBannerPreview,
  setMediaCacheEntry,
  useMediaDataUrl,
} from './MediaImage';

interface AdminDashboardProps {
  students: Student[];
  staff: StaffMember[];
  classes: SchoolClass[];
  studentAttendance: StudentAttendance[];
  staffAttendance: StaffAttendance[];
  examinations: Examination[];
  announcements: Announcement[];
  resetRequests: PasswordResetRequest[];
  settings?: SchoolSettings;
  actorUid?: string;
  actorName?: string;
  onRefresh?: () => Promise<void>;
  onNotify?: (type: 'success' | 'error' | 'info', text: string) => void;
  onNavigate: (tab: string) => void;
}

export function AdminDashboardView({
  students,
  staff,
  classes,
  studentAttendance,
  staffAttendance,
  examinations,
  announcements,
  resetRequests,
  settings,
  actorUid,
  actorName,
  onRefresh,
  onNotify,
  onNavigate,
}: AdminDashboardProps) {
  const today = new Date().toISOString().slice(0, 10);
  const bannerInputRef = useRef<HTMLInputElement>(null);
  const [bannerUploading, setBannerUploading] = useState(false);

  const liveBannerUrl =
    useMediaDataUrl(settings?.campusBannerAssetId, DEFAULT_CAMPUS_BANNER_URL) || DEFAULT_CAMPUS_BANNER_URL;
  const displaySchoolName =
    settings?.schoolName && settings.schoolName.trim() !== 'Apex Scholars Academy'
      ? settings.schoolName
      : OFFICIAL_SCHOOL_NAME;

  const handleBannerUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !settings || !actorUid) return;
    setBannerUploading(true);
    try {
      const asset = await saveMediaAsset(
        `banner_${Date.now().toString(36)}`,
        'campus_banner',
        'school',
        file,
        1200,
        675,
      );
      setMediaCacheEntry(asset.id, asset.dataUrl);
      persistCampusBannerPreview(asset.dataUrl);
      await saveSettings({ ...settings, campusBannerAssetId: asset.id }, actorUid);
      await logAudit({
        action: 'Campus Banner Updated',
        module: 'Settings',
        severity: 'info',
        actorName: actorName || 'Administrator',
        actorRole: 'admin',
        details: 'Uploaded a new live campus banner image from the dashboard.',
      });
      if (onRefresh) await onRefresh();
      onNotify?.('success', 'Campus banner updated across dashboard and login screen.');
    } catch (err) {
      onNotify?.('error', err instanceof Error ? err.message : 'Banner upload failed.');
    } finally {
      setBannerUploading(false);
    }
  };

  const handleBannerReset = async () => {
    if (!settings || !actorUid) return;
    setBannerUploading(true);
    try {
      persistCampusBannerPreview(null);
      await saveSettings({ ...settings, campusBannerAssetId: '' }, actorUid);
      await logAudit({
        action: 'Campus Banner Reset',
        module: 'Settings',
        severity: 'info',
        actorName: actorName || 'Administrator',
        actorRole: 'admin',
        details: 'Reset campus banner to the default school building photograph.',
      });
      if (onRefresh) await onRefresh();
      onNotify?.('info', 'Campus banner reset to the default school photo.');
    } catch (err) {
      onNotify?.('error', err instanceof Error ? err.message : 'Could not reset banner.');
    } finally {
      setBannerUploading(false);
    }
  };

  const stats = useMemo(() => {
    const activeStudents = students.filter((s) => s.status === 'active').length;
    const activeStaff = staff.filter((s) => s.employmentStatus === 'active').length;
    const todayStuAtt = studentAttendance.filter((a) => a.date === today);
    const presentToday = todayStuAtt.filter((a) => a.status === 'present' || a.status === 'late').length;
    const absentToday = todayStuAtt.filter((a) => a.status === 'absent').length;
    const leaveToday = todayStuAtt.filter((a) => a.status === 'leave').length;
    const stuAttPct = todayStuAtt.length > 0 ? Math.round((presentToday / todayStuAtt.length) * 100) : 0;

    const todayStaffAtt = staffAttendance.filter((a) => a.date === today);
    const staffPresentToday = todayStaffAtt.filter((a) => a.status === 'present' || a.status === 'late').length;

    const pendingResets = resetRequests.filter((r) => r.status === 'pending').length;

    return {
      totalStudents: students.length,
      activeStudents,
      activeStaff,
      totalClasses: classes.filter((c) => c.isActive).length,
      todayStuTotal: todayStuAtt.length,
      presentToday,
      absentToday,
      leaveToday,
      stuAttPct,
      todayStaffTotal: todayStaffAtt.length,
      staffPresentToday,
      pendingResets,
    };
  }, [students, staff, classes, studentAttendance, staffAttendance, resetRequests, today]);

  const classDistribution = useMemo(() => {
    return classes
      .filter((c) => c.isActive)
      .slice(0, 10)
      .map((c) => ({
        name: c.name,
        students: students.filter((s) => s.classId === c.id && s.status === 'active').length,
      }));
  }, [classes, students]);

  const upcomingExams = examinations
    .filter((e) => e.status !== 'locked')
    .slice(0, 5);

  const recentAnnouncements = announcements.slice(0, 5);

  const formattedDate = useMemo(
    () =>
      new Date().toLocaleDateString('en-US', {
        weekday: 'long',
        year: 'numeric',
        month: 'long',
        day: 'numeric',
      }),
    [],
  );

  const kpis = [
    {
      label: 'Total Students',
      value: stats.totalStudents,
      sub: `${stats.activeStudents} active enrolled`,
      icon: Users,
      nav: 'students',
      iconBg: 'bg-emerald-50 text-emerald-700 ring-emerald-200/70 group-hover:bg-emerald-600 group-hover:text-white group-hover:ring-emerald-600',
      accentText: 'text-emerald-700',
    },
    {
      label: 'Active Staff',
      value: stats.activeStaff,
      sub: `${staff.length} total records`,
      icon: UserCheck,
      nav: 'staff',
      iconBg: 'bg-blue-50 text-blue-700 ring-blue-200/70 group-hover:bg-blue-600 group-hover:text-white group-hover:ring-blue-600',
      accentText: 'text-blue-700',
    },
    {
      label: 'Active Classes',
      value: stats.totalClasses,
      sub: `${classes.reduce((s, c) => s + c.sections.length, 0)} sections configured`,
      icon: GraduationCap,
      nav: 'classes',
      iconBg: 'bg-indigo-50 text-indigo-700 ring-indigo-200/70 group-hover:bg-indigo-600 group-hover:text-white group-hover:ring-indigo-600',
      accentText: 'text-indigo-700',
    },
    {
      label: "Today's Student Attendance",
      value: stats.todayStuTotal > 0 ? `${stats.stuAttPct}%` : '—',
      sub: `${stats.presentToday} present · ${stats.absentToday} absent`,
      icon: CalendarCheck2,
      nav: 'attendance',
      iconBg: 'bg-teal-50 text-teal-700 ring-teal-200/70 group-hover:bg-teal-600 group-hover:text-white group-hover:ring-teal-600',
      accentText: 'text-teal-700',
    },
    {
      label: "Today's Staff Attendance",
      value: stats.todayStaffTotal > 0 ? `${stats.staffPresentToday}/${stats.todayStaffTotal}` : '—',
      sub: `${stats.todayStaffTotal} marked today`,
      icon: ClipboardList,
      nav: 'staff-attendance',
      iconBg: 'bg-amber-50 text-amber-700 ring-amber-200/70 group-hover:bg-amber-600 group-hover:text-white group-hover:ring-amber-600',
      accentText: 'text-amber-700',
    },
    {
      label: 'Examinations',
      value: examinations.length,
      sub: `${upcomingExams.length} open or upcoming`,
      icon: FileSpreadsheet,
      nav: 'exams',
      iconBg: 'bg-violet-50 text-violet-700 ring-violet-200/70 group-hover:bg-violet-600 group-hover:text-white group-hover:ring-violet-600',
      accentText: 'text-violet-700',
    },
  ];

  return (
    <div className="space-y-6">
      {/* Modern Overview Hero Banner with Live Campus Image */}
      <div className="relative overflow-hidden rounded-2xl bg-slate-900 p-6 sm:p-7 text-white shadow-lg shadow-slate-900/10">
        <img
          src={liveBannerUrl}
          alt={`${displaySchoolName} campus banner`}
          referrerPolicy="no-referrer"
          className="absolute inset-0 w-full h-full object-cover object-[center_24%]"
        />
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-gradient-to-r from-slate-950/88 via-emerald-950/76 to-slate-950/70"
        />
        <input
          ref={bannerInputRef}
          type="file"
          accept=".jpg,.jpeg,.png"
          className="hidden"
          onChange={handleBannerUpload}
        />
        <div className="relative z-10 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-5">
          <div>
            <p className="text-xs font-medium text-emerald-200 tracking-wide">
              {displaySchoolName} · {formattedDate}
            </p>
            <h2 className="text-xl sm:text-2xl font-bold tracking-tight text-white mt-1.5 drop-shadow-sm">
              School Operations Overview
            </h2>
            <p className="text-xs sm:text-sm text-emerald-50/90 mt-1.5 max-w-xl leading-relaxed">
              Live snapshot of enrollment, daily attendance, examinations, and campus notices across your school portals.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            {settings && actorUid && (
              <>
                <button
                  type="button"
                  onClick={() => bannerInputRef.current?.click()}
                  disabled={bannerUploading}
                  className="group inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold text-white bg-emerald-600/90 hover:bg-emerald-600 border border-emerald-400/40 rounded-xl shadow-sm transition-all motion-safe:hover:-translate-y-0.5 cursor-pointer disabled:opacity-60"
                >
                  <ImagePlus className="w-4 h-4 motion-safe:transition-transform motion-safe:duration-200 motion-safe:group-hover:scale-110" />
                  {bannerUploading ? 'Updating…' : 'Update Banner'}
                </button>
                {settings.campusBannerAssetId && (
                  <button
                    type="button"
                    onClick={handleBannerReset}
                    disabled={bannerUploading}
                    title="Reset banner to default campus photo"
                    aria-label="Reset banner to default campus photo"
                    className="group inline-flex items-center justify-center p-2 text-white/90 bg-white/12 border border-white/25 rounded-xl hover:bg-white/20 transition-all cursor-pointer disabled:opacity-60"
                  >
                    <RotateCcw className="w-4 h-4 motion-safe:transition-transform motion-safe:duration-200 motion-safe:group-hover:-rotate-45" />
                  </button>
                )}
              </>
            )}
            <button
              type="button"
              onClick={() => onNavigate('students')}
              className="group inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-emerald-950 bg-white rounded-xl hover:bg-emerald-50 shadow-sm transition-all motion-safe:hover:-translate-y-0.5 cursor-pointer"
            >
              <Users className="w-4 h-4 text-emerald-700 motion-safe:transition-transform motion-safe:duration-200 motion-safe:group-hover:scale-110" />
              Students
            </button>
            <button
              type="button"
              onClick={() => onNavigate('attendance')}
              className="group inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-white/12 border border-white/25 rounded-xl hover:bg-white/20 transition-all motion-safe:hover:-translate-y-0.5 cursor-pointer"
            >
              <CalendarCheck2 className="w-4 h-4 text-emerald-200 motion-safe:transition-transform motion-safe:duration-200 motion-safe:group-hover:scale-110" />
              Attendance
            </button>
            <button
              type="button"
              onClick={() => onNavigate('announcements')}
              className="group inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-white/12 border border-white/25 rounded-xl hover:bg-white/20 transition-all motion-safe:hover:-translate-y-0.5 cursor-pointer"
            >
              <Megaphone className="w-4 h-4 text-emerald-200 motion-safe:transition-transform motion-safe:duration-200 motion-safe:group-hover:-rotate-12 motion-safe:group-hover:scale-110" />
              Publish Notice
            </button>
          </div>
        </div>
      </div>

      {stats.pendingResets > 0 && (
        <div className="group flex items-center justify-between gap-4 p-4 rounded-2xl bg-amber-50 border border-amber-200/90 text-amber-900 shadow-sm transition-colors hover:border-amber-300">
          <div className="flex items-center gap-3 text-sm">
            <div className="w-9 h-9 rounded-xl bg-amber-100 text-amber-700 flex items-center justify-center shrink-0 motion-safe:transition-transform motion-safe:duration-200 motion-safe:group-hover:scale-110 motion-safe:group-hover:-rotate-6">
              <KeyRound className="w-4 h-4" />
            </div>
            <span>
              <strong className="tabular-nums">{stats.pendingResets}</strong> pending password reset request{stats.pendingResets > 1 ? 's' : ''} awaiting review.
            </span>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('users')}
            className="inline-flex items-center gap-1 text-xs font-semibold text-amber-900 hover:text-amber-950 underline whitespace-nowrap cursor-pointer"
          >
            Review requests
            <ArrowRight className="w-3.5 h-3.5 motion-safe:transition-transform motion-safe:duration-200 motion-safe:group-hover:translate-x-0.5" />
          </button>
        </div>
      )}

      {/* KPI Summary Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4">
        {kpis.map((item) => {
          const Icon = item.icon;
          return (
            <button
              key={item.label}
              type="button"
              onClick={() => onNavigate(item.nav)}
              className="group text-left p-5 bg-white border border-slate-200/90 rounded-2xl shadow-sm hover:shadow-md hover:border-slate-300 motion-safe:transition-all motion-safe:duration-200 motion-safe:hover:-translate-y-0.5 cursor-pointer flex flex-col justify-between"
            >
              <div className="flex items-start justify-between gap-3 mb-4">
                <div className="min-w-0">
                  <span className="text-xs font-medium text-slate-500 block">{item.label}</span>
                  <div className="text-3xl font-bold text-slate-900 tabular-nums tracking-tight mt-1.5">
                    {item.value}
                  </div>
                </div>
                <div
                  className={`w-11 h-11 rounded-xl ring-1 flex items-center justify-center shrink-0 transition-all duration-200 motion-safe:group-hover:scale-110 motion-safe:group-hover:-rotate-3 ${item.iconBg}`}
                >
                  <Icon className="w-5 h-5" />
                </div>
              </div>
              <div className="flex items-center justify-between gap-2 pt-3 border-t border-slate-100 text-xs">
                <span className="text-slate-500 truncate">{item.sub}</span>
                <span className={`inline-flex items-center gap-1 font-semibold shrink-0 ${item.accentText}`}>
                  Open
                  <ArrowRight className="w-3.5 h-3.5 motion-safe:transition-transform motion-safe:duration-200 motion-safe:group-hover:translate-x-1" />
                </span>
              </div>
            </button>
          );
        })}
      </div>

      {/* Main Analytics Row */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 bg-white border border-slate-200/90 rounded-2xl shadow-sm p-5 sm:p-6">
          <div className="flex items-center justify-between gap-4 mb-5">
            <div className="flex items-center gap-3">
              <div className="group/icon w-10 h-10 rounded-xl bg-blue-50 text-blue-700 ring-1 ring-blue-200/70 flex items-center justify-center shrink-0 motion-safe:transition-transform motion-safe:duration-200 motion-safe:hover:scale-110 motion-safe:hover:-rotate-3">
                <BarChart3 className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-sm font-semibold text-slate-900">Active Enrollment by Class</h3>
                <p className="text-xs text-slate-500 mt-0.5">Live counts calculated from the student database</p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('students')}
              className="group inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 hover:text-emerald-800 cursor-pointer shrink-0"
            >
              Manage students
              <ArrowRight className="w-3.5 h-3.5 motion-safe:transition-transform motion-safe:duration-200 motion-safe:group-hover:translate-x-1" />
            </button>
          </div>
          {classDistribution.length === 0 ? (
            <div className="h-64 flex flex-col items-center justify-center text-center border border-dashed border-slate-200 rounded-xl p-6 bg-slate-50/50">
              <div className="w-12 h-12 rounded-2xl bg-slate-100 text-slate-400 flex items-center justify-center mb-3">
                <GraduationCap className="w-6 h-6" />
              </div>
              <p className="text-sm font-medium text-slate-700">No classes created yet</p>
              <p className="text-xs text-slate-500 mt-1 mb-4">Create your first class and section to begin enrolling students.</p>
              <button
                type="button"
                onClick={() => onNavigate('classes')}
                className="px-4 py-2 text-xs font-semibold text-white bg-emerald-700 rounded-xl hover:bg-emerald-800 transition-colors cursor-pointer"
              >
                Create Classes
              </button>
            </div>
          ) : (
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={classDistribution} margin={{ top: 8, right: 12, left: -12, bottom: 4 }}>
                  <defs>
                    <linearGradient id="enrollmentBarGradient" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#059669" stopOpacity={0.95} />
                      <stop offset="100%" stopColor="#0284c7" stopOpacity={0.85} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                  <XAxis dataKey="name" tick={{ fontSize: 12, fill: '#475569' }} axisLine={false} tickLine={false} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 12, fill: '#475569' }} axisLine={false} tickLine={false} />
                  <Tooltip
                    cursor={{ fill: '#f1f5f9' }}
                    contentStyle={{
                      backgroundColor: '#ffffff',
                      borderColor: '#cbd5e1',
                      borderRadius: '12px',
                      fontSize: '12px',
                      boxShadow: '0 8px 24px -4px rgba(15, 23, 42, 0.12)',
                    }}
                  />
                  <Bar dataKey="students" fill="url(#enrollmentBarGradient)" radius={[6, 6, 0, 0]} maxBarSize={44} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        {/* Today's Attendance Breakdown */}
        <div className="bg-white border border-slate-200/90 rounded-2xl shadow-sm p-5 sm:p-6 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-teal-50 text-teal-700 ring-1 ring-teal-200/70 flex items-center justify-center shrink-0 motion-safe:transition-transform motion-safe:duration-200 motion-safe:hover:scale-110 motion-safe:hover:rotate-3">
                  <CalendarCheck2 className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-sm font-semibold text-slate-900">Today&apos;s Attendance</h3>
                  <p className="text-xs text-slate-500 mt-0.5 tabular-nums">{today}</p>
                </div>
              </div>
              {stats.todayStuTotal > 0 && (
                <span className="text-sm font-bold text-emerald-700 tabular-nums">{stats.stuAttPct}%</span>
              )}
            </div>

            {/* Compact Progress Bar */}
            <div className="mt-4 h-2 w-full rounded-full bg-slate-100 overflow-hidden">
              <div
                className="h-full rounded-full bg-gradient-to-r from-emerald-500 to-teal-600 transition-all duration-500"
                style={{ width: `${stats.todayStuTotal > 0 ? stats.stuAttPct : 0}%` }}
              />
            </div>

            <div className="mt-4 space-y-1.5 text-sm">
              <div className="group flex items-center justify-between px-2.5 py-2 rounded-xl hover:bg-emerald-50/60 transition-colors">
                <span className="flex items-center gap-2.5 text-slate-700">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 motion-safe:transition-transform motion-safe:duration-200 motion-safe:group-hover:scale-110" />
                  Students Present / Late
                </span>
                <span className="font-semibold text-emerald-700 tabular-nums">{stats.presentToday}</span>
              </div>
              <div className="group flex items-center justify-between px-2.5 py-2 rounded-xl hover:bg-red-50/60 transition-colors">
                <span className="flex items-center gap-2.5 text-slate-700">
                  <XCircle className="w-4 h-4 text-red-600 motion-safe:transition-transform motion-safe:duration-200 motion-safe:group-hover:scale-110" />
                  Students Absent
                </span>
                <span className="font-semibold text-red-700 tabular-nums">{stats.absentToday}</span>
              </div>
              <div className="group flex items-center justify-between px-2.5 py-2 rounded-xl hover:bg-amber-50/60 transition-colors">
                <span className="flex items-center gap-2.5 text-slate-700">
                  <Clock className="w-4 h-4 text-amber-600 motion-safe:transition-transform motion-safe:duration-200 motion-safe:group-hover:scale-110" />
                  Students on Leave
                </span>
                <span className="font-semibold text-amber-700 tabular-nums">{stats.leaveToday}</span>
              </div>
              <div className="group flex items-center justify-between px-2.5 py-2 rounded-xl hover:bg-blue-50/60 transition-colors">
                <span className="flex items-center gap-2.5 text-slate-700">
                  <UserCheck className="w-4 h-4 text-blue-600 motion-safe:transition-transform motion-safe:duration-200 motion-safe:group-hover:scale-110" />
                  Staff Present
                </span>
                <span className="font-semibold text-blue-700 tabular-nums">
                  {stats.staffPresentToday} / {stats.todayStaffTotal}
                </span>
              </div>
            </div>
          </div>

          <div className="mt-5 grid grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={() => onNavigate('attendance')}
              className="group inline-flex items-center justify-center gap-1.5 px-3 py-2.5 text-xs font-semibold text-white bg-emerald-700 rounded-xl hover:bg-emerald-800 transition-colors cursor-pointer"
            >
              <CalendarCheck2 className="w-3.5 h-3.5 motion-safe:transition-transform motion-safe:duration-200 motion-safe:group-hover:scale-110" />
              Mark Student Att.
            </button>
            <button
              type="button"
              onClick={() => onNavigate('staff-attendance')}
              className="group inline-flex items-center justify-center gap-1.5 px-3 py-2.5 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-xl hover:bg-slate-50 hover:border-slate-400 transition-colors cursor-pointer"
            >
              <ClipboardList className="w-3.5 h-3.5 text-slate-600 motion-safe:transition-transform motion-safe:duration-200 motion-safe:group-hover:scale-110" />
              Mark Staff Att.
            </button>
          </div>
        </div>
      </div>

      {/* Bottom Split: Examinations & Recent Announcements */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white border border-slate-200/90 rounded-2xl shadow-sm p-5 sm:p-6">
          <div className="flex items-center justify-between mb-4">
            <div className="flex items-center gap-3">
              <div className="w-9 h-9 rounded-xl bg-violet-50 text-violet-700 ring-1 ring-violet-200/70 flex items-center justify-center shrink-0 motion-safe:transition-transform motion-safe:duration-200 motion-safe:hover:scale-110 motion-safe:hover:-rotate-3">
                <FileSpreadsheet className="w-4 h-4" />
              </div>
              <h3 className="text-sm font-semibold text-slate-900">Examinations</h3>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('exams')}
              className="group inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 hover:text-emerald-800 cursor-pointer"
            >
              View all
              <ArrowRight className="w-3.5 h-3.5 motion-safe:transition-transform motion-safe:duration-200 motion-safe:group-hover:translate-x-1" />
            </button>
          </div>
          {upcomingExams.length === 0 ? (
            <p className="text-sm text-slate-500 py-8 text-center">No open examinations scheduled.</p>
          ) : (
            <div className="divide-y divide-slate-100">
              {upcomingExams.map((exam) => (
                <div
                  key={exam.id}
                  className="group py-3 px-2 -mx-2 rounded-xl hover:bg-slate-50 transition-colors flex items-center justify-between gap-4"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <ClipboardList className="w-4 h-4 text-violet-600 shrink-0 motion-safe:transition-transform motion-safe:duration-200 motion-safe:group-hover:scale-110" />
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-slate-900 truncate">{exam.name}</p>
                      <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
                        {exam.type} · {exam.examDate} · {exam.session}
                      </p>
                    </div>
                  </div>
                  <span className="text-xs font-semibold text-slate-600 capitalize shrink-0">{exam.status}</span>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="bg-white border border-slate-200/90 rounded-2xl shadow-sm p-5 sm:p-6">
          <div className="flex items-center justify-between mb-4">
            <div className="flex items-center gap-3">
              <div className="w-9 h-9 rounded-xl bg-amber-50 text-amber-700 ring-1 ring-amber-200/70 flex items-center justify-center shrink-0 motion-safe:transition-transform motion-safe:duration-200 motion-safe:hover:scale-110 motion-safe:hover:rotate-6">
                <Megaphone className="w-4 h-4" />
              </div>
              <h3 className="text-sm font-semibold text-slate-900">Recent Announcements</h3>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('announcements')}
              className="group inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 hover:text-emerald-800 cursor-pointer"
            >
              Publish notice
              <ArrowRight className="w-3.5 h-3.5 motion-safe:transition-transform motion-safe:duration-200 motion-safe:group-hover:translate-x-1" />
            </button>
          </div>
          {recentAnnouncements.length === 0 ? (
            <p className="text-sm text-slate-500 py-8 text-center">No notices published yet.</p>
          ) : (
            <div className="divide-y divide-slate-100">
              {recentAnnouncements.map((ann) => (
                <div
                  key={ann.id}
                  className="group py-3 px-2 -mx-2 rounded-xl hover:bg-slate-50 transition-colors flex items-start gap-3"
                >
                  <Bell className="w-4 h-4 text-amber-600 mt-0.5 shrink-0 motion-safe:transition-transform motion-safe:duration-200 motion-safe:group-hover:rotate-12 motion-safe:group-hover:scale-110" />
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-slate-900">{ann.title}</p>
                    <p className="text-xs text-slate-500 mt-0.5">
                      {ann.category} · Audience: {ann.audience} · {ann.createdAt.slice(0, 10)}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
