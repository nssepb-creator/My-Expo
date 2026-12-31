import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { onAuthStateChanged } from 'firebase/auth';
import {
  LayoutDashboard,
  Users,
  Layers,
  CalendarCheck2,
  UserCheck,
  ClipboardList,
  Award,
  BookOpen,
  Megaphone,
  Clock,
  Shield,
  Settings,
  LogOut,
  Menu,
  X,
  RefreshCw,
} from 'lucide-react';
import {
  auth,
  logOutFirebase,
  signInWithGoogle,
} from './lib/firebase';
import {
  ensureInitialSetup,
  hashPasswordOnServer,
  loadAllErpData,
  logAudit,
  saveRecord,
  verifyPasswordOnServer,
} from './lib/erpService';
import type {
  Announcement,
  AuditLog,
  DiaryEntry,
  ErpUser,
  Examination,
  ExamMark,
  PasswordResetRequest,
  PortalSession,
  ResultRemark,
  SchoolClass,
  SchoolSettings,
  StaffAttendance,
  StaffMember,
  Student,
  StudentAttendance,
  Subject,
  TimetableSlot,
  UserRole,
} from './types/erp';
import { DEFAULT_CAMPUS_BANNER_URL, DEFAULT_CREST_URL, DEFAULT_SCHOOL_SETTINGS, OFFICIAL_SCHOOL_NAME } from './types/erp';
import { ErrorBoundary } from './components/ErrorBoundary';
import { ToastContainer, type ToastMessage } from './components/Toast';
import { LoginView, ForcePasswordChangeModal } from './components/LoginView';
import { AdminDashboardView } from './components/AdminDashboardView';
import { ClassesView } from './components/ClassesView';
import { StudentsView } from './components/StudentsView';
import { StaffView } from './components/StaffView';
import { AttendanceView } from './components/AttendanceView';
import { StaffAttendanceView } from './components/StaffAttendanceView';
import { ExaminationsView } from './components/ExaminationsView';
import { ResultCardsView } from './components/ResultCardsView';
import { DiaryView } from './components/DiaryView';
import { AnnouncementsView } from './components/AnnouncementsView';
import { TimetableView } from './components/TimetableView';
import { UsersView } from './components/UsersView';
import { SettingsView } from './components/SettingsView';
import { TeacherDashboardView } from './components/TeacherPortalView';
import { ParentPortalView } from './components/ParentPortalView';
import { persistCampusBannerPreview, useMediaDataUrl } from './components/MediaImage';

interface NavItem {
  id: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  roles: UserRole[];
}

const NAV_ITEMS: NavItem[] = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard, roles: ['admin', 'teacher', 'parent'] },
  { id: 'students', label: 'Students', icon: Users, roles: ['admin', 'teacher'] },
  { id: 'classes', label: 'Classes & Subjects', icon: Layers, roles: ['admin'] },
  { id: 'attendance', label: 'Student Attendance', icon: CalendarCheck2, roles: ['admin', 'teacher'] },
  { id: 'staff', label: 'Staff Directory', icon: UserCheck, roles: ['admin'] },
  { id: 'staff-attendance', label: 'Staff Attendance', icon: Clock, roles: ['admin', 'teacher'] },
  { id: 'exams', label: 'Examinations & Marks', icon: ClipboardList, roles: ['admin', 'teacher'] },
  { id: 'results', label: 'Result Cards', icon: Award, roles: ['admin', 'teacher', 'parent'] },
  { id: 'diary', label: 'Student Diary', icon: BookOpen, roles: ['admin', 'teacher', 'parent'] },
  { id: 'announcements', label: 'Announcements', icon: Megaphone, roles: ['admin', 'teacher', 'parent'] },
  { id: 'timetable', label: 'Timetable', icon: Clock, roles: ['admin', 'teacher'] },
  { id: 'users', label: 'User Accounts', icon: Shield, roles: ['admin'] },
  { id: 'settings', label: 'Settings & Backup', icon: Settings, roles: ['admin'] },
];

function EduCoreApp() {
  const [firebaseReady, setFirebaseReady] = useState(false);
  const [firebaseUid, setFirebaseUid] = useState<string | null>(null);
  const [firebaseEmail, setFirebaseEmail] = useState<string | null>(null);
  const [isConnectingGoogle, setIsConnectingGoogle] = useState(false);

  const [session, setSession] = useState<PortalSession | null>(null);
  const [activeTab, setActiveTab] = useState('dashboard');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [loadingData, setLoadingData] = useState(false);

  // Result Card deep-link targets
  const [resultExamId, setResultExamId] = useState<string | undefined>(undefined);
  const [resultStudentId, setResultStudentId] = useState<string | undefined>(undefined);

  // Centralized Firestore data state
  const [settings, setSettings] = useState<SchoolSettings>(DEFAULT_SCHOOL_SETTINGS);
  const [users, setUsers] = useState<ErpUser[]>([]);
  const [resetRequests, setResetRequests] = useState<PasswordResetRequest[]>([]);
  const [classes, setClasses] = useState<SchoolClass[]>([]);
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [staff, setStaff] = useState<StaffMember[]>([]);
  const [students, setStudents] = useState<Student[]>([]);
  const [studentAttendance, setStudentAttendance] = useState<StudentAttendance[]>([]);
  const [staffAttendance, setStaffAttendance] = useState<StaffAttendance[]>([]);
  const [examinations, setExaminations] = useState<Examination[]>([]);
  const [marks, setMarks] = useState<ExamMark[]>([]);
  const [resultRemarks, setResultRemarks] = useState<ResultRemark[]>([]);
  const [diaryEntries, setDiaryEntries] = useState<DiaryEntry[]>([]);
  const [announcements, setAnnouncements] = useState<Announcement[]>([]);
  const [timetables, setTimetables] = useState<TimetableSlot[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>([]);

  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  const notify = useCallback((type: ToastMessage['type'], text: string) => {
    const id = `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    setToasts((prev) => [...prev, { id, type, text }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4500);
  }, []);

  const refreshAllData = useCallback(async () => {
    setLoadingData(true);
    try {
      const data = await loadAllErpData();
      setSettings(data.settings);
      setUsers(data.users);
      setResetRequests(data.resetRequests);
      setClasses(data.classes);
      setSubjects(data.subjects);
      setStaff(data.staff);
      setStudents(data.students);
      setStudentAttendance(data.studentAttendance);
      setStaffAttendance(data.staffAttendance);
      setExaminations(data.examinations);
      setMarks(data.marks);
      setResultRemarks(data.resultRemarks);
      setDiaryEntries(data.diaryEntries);
      setAnnouncements(data.announcements);
      setTimetables(data.timetables);
      setAuditLogs(data.auditLogs);
    } catch (err) {
      console.error('Failed to load ERP data:', err);
      notify('error', 'Could not refresh school records from the database.');
    } finally {
      setLoadingData(false);
    }
  }, [notify]);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (user) => {
      setFirebaseReady(true);
      if (user) {
        setFirebaseUid(user.uid);
        setFirebaseEmail(user.email);
        try {
          await ensureInitialSetup(user.uid, user.email || '');
          await refreshAllData();
        } catch (err) {
          console.error('Workspace bootstrap notice:', err);
        }
      } else {
        setFirebaseUid(null);
        setFirebaseEmail(null);
        setSession(null);
      }
    });
    return unsub;
  }, [refreshAllData]);

  const handleConnectGoogle = async () => {
    setIsConnectingGoogle(true);
    try {
      await signInWithGoogle();
      notify('success', 'Connected to centralized school database.');
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Google sign-in was cancelled.');
    } finally {
      setIsConnectingGoogle(false);
    }
  };

  const handleSignOutGoogle = async () => {
    await logOutFirebase();
    setSession(null);
    notify('info', 'Disconnected from workspace.');
  };

  const handlePortalLogin = async (role: UserRole, username: string, password: string) => {
    if (!firebaseUid) {
      throw new Error('Connect your Google account first.');
    }
    // Always ensure latest user records before checking credentials
    const latest = await loadAllErpData();
    setUsers(latest.users);
    const match = latest.users.find(
      (u) => u.username.toLowerCase() === username.toLowerCase() && u.role === role,
    );
    if (!match) {
      throw new Error(`No ${role} account found with username "${username}".`);
    }
    if (!match.isActive) {
      throw new Error('This account has been deactivated. Contact the school administrator.');
    }
    const res = await verifyPasswordOnServer(password, match.passwordSalt, match.passwordHash, {
      userId: match.id,
      username: match.username,
      role: match.role,
      displayName: match.displayName,
      linkedEntityId: match.linkedEntityId,
    });
    if (!res.valid || !res.token) {
      throw new Error('Incorrect password. Please try again.');
    }
    setSession({
      userId: match.id,
      username: match.username,
      role: match.role,
      displayName: match.displayName,
      linkedEntityId: match.linkedEntityId || '',
      linkedStudentIds: match.linkedStudentIds || [],
      mustChangePassword: Boolean(match.mustChangePassword),
      token: res.token,
    });
    setActiveTab('dashboard');
    await logAudit({
      action: 'Portal Login',
      module: 'Authentication',
      severity: 'info',
      actorName: match.displayName,
      actorRole: match.role,
      details: `${match.role} user "${match.username}" signed in.`,
    });
    await refreshAllData();
    notify('success', `Welcome back, ${match.displayName}.`);
  };

  const handleForcedPasswordUpdate = async (newUsername: string, newPassword: string) => {
    if (!session) return;
    const existing = users.find((u) => u.id === session.userId);
    if (!existing) throw new Error('Account record not found.');
    const { hash, salt } = await hashPasswordOnServer(newPassword);
    await saveRecord('erp_users', existing.id, {
      ...existing,
      username: newUsername,
      passwordHash: hash,
      passwordSalt: salt,
      mustChangePassword: false,
      updatedAt: new Date().toISOString(),
    });
    await logAudit({
      action: 'Default Admin Password Changed',
      module: 'Authentication',
      severity: 'info',
      actorName: existing.displayName,
      actorRole: 'admin',
      details: `Updated default administrator username to "${newUsername}" and rotated password.`,
    });
    setSession({ ...session, username: newUsername, mustChangePassword: false });
    await refreshAllData();
    notify('success', 'Administrator credentials updated securely.');
  };

  const handleLogoutPortal = () => {
    setSession(null);
    setActiveTab('dashboard');
    notify('info', 'Signed out of portal.');
  };

  const logoSrc = useMediaDataUrl(settings.schoolLogoAssetId, DEFAULT_CREST_URL) || DEFAULT_CREST_URL;
  const activeBannerSrc = useMediaDataUrl(settings.campusBannerAssetId, DEFAULT_CAMPUS_BANNER_URL);
  const displaySchoolName =
    settings.schoolName && settings.schoolName.trim() !== 'Apex Scholars Academy'
      ? settings.schoolName
      : OFFICIAL_SCHOOL_NAME;

  useEffect(() => {
    document.title = displaySchoolName;
  }, [displaySchoolName]);

  useEffect(() => {
    if (firebaseEmail) {
      if (settings.campusBannerAssetId && activeBannerSrc && activeBannerSrc !== DEFAULT_CAMPUS_BANNER_URL) {
        persistCampusBannerPreview(activeBannerSrc);
      } else if (!settings.campusBannerAssetId) {
        persistCampusBannerPreview(null);
      }
    }
  }, [firebaseEmail, settings.campusBannerAssetId, activeBannerSrc]);

  const teacherRecord = useMemo(
    () => (session?.role === 'teacher' ? staff.find((s) => s.id === session.linkedEntityId) || null : null),
    [session, staff],
  );

  const parentChildren = useMemo(
    () => (session?.role === 'parent' ? students.filter((s) => session.linkedStudentIds.includes(s.id)) : []),
    [session, students],
  );

  const navItems = useMemo(
    () => (session ? NAV_ITEMS.filter((item) => item.roles.includes(session.role)) : []),
    [session],
  );

  const currentNavLabel = navItems.find((n) => n.id === activeTab)?.label || 'Dashboard';

  if (!session) {
    return (
      <>
        <LoginView
          firebaseEmail={firebaseEmail}
          firebaseReady={firebaseReady}
          isConnectingGoogle={isConnectingGoogle}
          settings={settings}
          users={users}
          onConnectGoogle={handleConnectGoogle}
          onSignOutGoogle={handleSignOutGoogle}
          onPortalLogin={handlePortalLogin}
          onNotify={notify}
        />
        <ToastContainer toasts={toasts} onDismiss={(id) => setToasts((p) => p.filter((t) => t.id !== id))} />
      </>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 flex">
      {/* Forced Password Change Gate */}
      <ForcePasswordChangeModal
        open={session.mustChangePassword}
        username={session.username}
        onSave={handleForcedPasswordUpdate}
      />

      {/* Mobile Sidebar Backdrop */}
      {mobileMenuOpen && (
        <div
          className="no-print fixed inset-0 z-30 bg-slate-900/40 lg:hidden"
          onClick={() => setMobileMenuOpen(false)}
        />
      )}

      {/* Responsive Sidebar */}
      <aside
        className={`no-print fixed lg:sticky top-0 left-0 z-40 h-screen w-64 bg-white border-r border-slate-200 flex flex-col transition-transform lg:translate-x-0 ${
          mobileMenuOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="p-4 border-b border-slate-200 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <img
              src={logoSrc}
              alt="School logo"
              referrerPolicy="no-referrer"
              className="w-9 h-9 rounded-lg object-contain border border-slate-200 bg-white p-0.5 shrink-0"
            />
            <div className="min-w-0">
              <div className="text-xs font-bold text-slate-900 leading-snug">{displaySchoolName}</div>
              <div className="text-[11px] text-emerald-700 font-medium capitalize truncate mt-0.5">
                {session.role === 'teacher' ? 'Staff Portal' : `${session.role} Portal`}
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setMobileMenuOpen(false)}
            className="lg:hidden p-1 text-slate-500 cursor-pointer"
            aria-label="Close navigation"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto p-3 space-y-1">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setActiveTab(item.id);
                  setMobileMenuOpen(false);
                }}
                className={`w-full flex items-center gap-2.5 px-3 py-2 text-xs font-medium rounded-lg transition-colors cursor-pointer whitespace-nowrap ${
                  active
                    ? 'bg-blue-50 text-blue-700 font-semibold'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="p-3 border-t border-slate-200 space-y-2">
          <div className="px-2 py-1">
            <p className="text-xs font-semibold text-slate-900 truncate">{session.displayName}</p>
            <p className="text-[11px] text-slate-500 truncate">{session.username} · {settings.academicSession}</p>
          </div>
          <button
            type="button"
            onClick={handleLogoutPortal}
            className="w-full flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            Sign Out
          </button>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0">
        <header className="no-print sticky top-0 z-20 bg-white border-b border-slate-200 px-4 sm:px-6 py-3.5 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-1.5 rounded-lg text-slate-600 hover:bg-slate-100 cursor-pointer"
              aria-label="Open menu"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="min-w-0">
              <p className="text-[11px] font-semibold text-emerald-700 leading-tight truncate sm:whitespace-normal">
                {displaySchoolName}
              </p>
              <h1 className="text-base sm:text-lg font-bold text-slate-900 truncate leading-tight">
                {currentNavLabel}
              </h1>
            </div>
          </div>
          <button
            type="button"
            onClick={() => refreshAllData()}
            disabled={loadingData}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 disabled:opacity-50 cursor-pointer whitespace-nowrap shrink-0"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loadingData ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        </header>

        <main className="flex-1 p-4 sm:p-6 max-w-[1440px] w-full mx-auto">
          {activeTab === 'dashboard' && session.role === 'admin' && (
            <AdminDashboardView
              students={students}
              staff={staff}
              classes={classes}
              studentAttendance={studentAttendance}
              staffAttendance={staffAttendance}
              examinations={examinations}
              announcements={announcements}
              resetRequests={resetRequests}
              settings={settings}
              actorUid={firebaseUid || ''}
              actorName={session.displayName}
              onRefresh={refreshAllData}
              onNotify={notify}
              onNavigate={setActiveTab}
            />
          )}

          {activeTab === 'dashboard' && session.role === 'teacher' && (
            <TeacherDashboardView
              staffMember={teacherRecord}
              classes={classes}
              students={students}
              exams={examinations}
              diaryEntries={diaryEntries}
              announcements={announcements}
              timetables={timetables}
              campusBannerAssetId={settings.campusBannerAssetId}
              schoolName={displaySchoolName}
              onNavigate={setActiveTab}
            />
          )}

          {activeTab === 'dashboard' && session.role === 'parent' && (
            <ParentPortalView
              childrenList={parentChildren}
              attendance={studentAttendance}
              exams={examinations}
              marks={marks}
              remarks={resultRemarks}
              diaryEntries={diaryEntries}
              announcements={announcements}
              settings={settings}
              onOpenResultCard={(studentId, examId) => {
                setResultStudentId(studentId);
                if (examId) setResultExamId(examId);
                setActiveTab('results');
              }}
            />
          )}

          {activeTab === 'students' && (
            <StudentsView
              students={students}
              classes={classes}
              attendance={studentAttendance}
              marks={marks}
              exams={examinations}
              diaryEntries={diaryEntries}
              settings={settings}
              userRole={session.role}
              assignedClassIds={teacherRecord?.assignedClassIds || []}
              actorName={session.displayName}
              onRefresh={refreshAllData}
              onNotify={notify}
              onOpenResultCard={(stuId) => {
                setResultStudentId(stuId);
                setActiveTab('results');
              }}
            />
          )}

          {activeTab === 'classes' && session.role === 'admin' && (
            <ClassesView
              classes={classes}
              subjects={subjects}
              staff={staff}
              students={students}
              actorName={session.displayName}
              onRefresh={refreshAllData}
              onNotify={notify}
            />
          )}

          {activeTab === 'attendance' && (
            <AttendanceView
              students={students}
              classes={classes}
              attendance={studentAttendance}
              settings={settings}
              userRole={session.role}
              assignedClassIds={teacherRecord?.assignedClassIds || []}
              actorName={session.displayName}
              onRefresh={refreshAllData}
              onNotify={notify}
            />
          )}

          {activeTab === 'staff' && session.role === 'admin' && (
            <StaffView
              staff={staff}
              classes={classes}
              subjects={subjects}
              users={users}
              settings={settings}
              firebaseUid={firebaseUid || ''}
              actorName={session.displayName}
              onRefresh={refreshAllData}
              onNotify={notify}
            />
          )}

          {activeTab === 'staff-attendance' && (
            <StaffAttendanceView
              staff={staff}
              staffAttendance={staffAttendance}
              settings={settings}
              userRole={session.role}
              ownStaffId={teacherRecord?.id}
              actorName={session.displayName}
              onRefresh={refreshAllData}
              onNotify={notify}
            />
          )}

          {activeTab === 'exams' && (
            <ExaminationsView
              exams={examinations}
              marks={marks}
              classes={classes}
              subjects={subjects}
              students={students}
              settings={settings}
              userRole={session.role}
              assignedClassIds={teacherRecord?.assignedClassIds || []}
              assignedSubjects={teacherRecord?.assignedSubjects || []}
              actorName={session.displayName}
              onRefresh={refreshAllData}
              onNotify={notify}
              onOpenResults={(exId) => {
                setResultExamId(exId);
                setActiveTab('results');
              }}
            />
          )}

          {activeTab === 'results' && (
            <ResultCardsView
              exams={examinations}
              marks={marks}
              remarks={resultRemarks}
              students={students}
              classes={classes}
              staff={staff}
              attendance={studentAttendance}
              settings={settings}
              userRole={session.role}
              allowedStudentIds={session.role === 'parent' ? session.linkedStudentIds : undefined}
              initialExamId={resultExamId}
              initialStudentId={resultStudentId}
              actorName={session.displayName}
              onRefresh={refreshAllData}
              onNotify={notify}
            />
          )}

          {activeTab === 'diary' && (
            <DiaryView
              entries={diaryEntries}
              classes={classes}
              subjects={subjects}
              userRole={session.role}
              actorId={session.role === 'teacher' ? teacherRecord?.id || session.userId : session.userId}
              actorName={session.displayName}
              assignedClassIds={teacherRecord?.assignedClassIds || []}
              parentClassFilters={parentChildren.map((c) => ({ classId: c.classId, section: c.section }))}
              onRefresh={refreshAllData}
              onNotify={notify}
            />
          )}

          {activeTab === 'announcements' && (
            <AnnouncementsView
              announcements={announcements}
              classes={classes}
              userRole={session.role}
              actorName={session.displayName}
              onRefresh={refreshAllData}
              onNotify={notify}
            />
          )}

          {activeTab === 'timetable' && (
            <TimetableView
              timetables={timetables}
              classes={classes}
              subjects={subjects}
              staff={staff}
              userRole={session.role}
              ownStaffId={teacherRecord?.id}
              onRefresh={refreshAllData}
              onNotify={notify}
            />
          )}

          {activeTab === 'users' && session.role === 'admin' && (
            <UsersView
              users={users}
              students={students}
              resetRequests={resetRequests}
              firebaseUid={firebaseUid || ''}
              actorName={session.displayName}
              onRefresh={refreshAllData}
              onNotify={notify}
            />
          )}

          {activeTab === 'settings' && session.role === 'admin' && (
            <SettingsView
              settings={settings}
              auditLogs={auditLogs}
              actorName={session.displayName}
              actorUid={firebaseUid || ''}
              onRefresh={refreshAllData}
              onNotify={notify}
            />
          )}
        </main>
      </div>

      <ToastContainer toasts={toasts} onDismiss={(id) => setToasts((p) => p.filter((t) => t.id !== id))} />
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <EduCoreApp />
    </ErrorBoundary>
  );
}
