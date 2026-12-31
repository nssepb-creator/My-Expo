import React, { useEffect, useState } from 'react';
import { Lock, LogIn, ShieldCheck, KeyRound, Eye, EyeOff, Users, GraduationCap, UserCheck } from 'lucide-react';
import type { ErpUser, SchoolSettings, UserRole } from '../types/erp';
import { DEFAULT_CAMPUS_BANNER_URL, DEFAULT_CREST_URL, OFFICIAL_SCHOOL_NAME } from '../types/erp';
import { Modal } from './Modal';
import { useMediaDataUrl, getCampusBannerPreview } from './MediaImage';
import { hashPasswordOnServer, makeSafeId, saveRecord, logAudit } from '../lib/erpService';

interface LoginViewProps {
  firebaseEmail: string | null;
  firebaseReady: boolean;
  isConnectingGoogle: boolean;
  settings: SchoolSettings;
  users: ErpUser[];
  onConnectGoogle: () => Promise<void>;
  onSignOutGoogle: () => Promise<void>;
  onPortalLogin: (role: UserRole, username: string, password: string) => Promise<void>;
  onNotify: (type: 'success' | 'error' | 'info', text: string) => void;
}

export function LoginView({
  firebaseEmail,
  firebaseReady,
  isConnectingGoogle,
  settings,
  onConnectGoogle,
  onSignOutGoogle,
  onPortalLogin,
  onNotify,
}: LoginViewProps) {
  const [role, setRole] = useState<UserRole>('admin');
  const [username, setUsername] = useState('admin');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [forgotOpen, setForgotOpen] = useState(false);
  const [forgotUsername, setForgotUsername] = useState('');
  const [forgotRole, setForgotRole] = useState<UserRole>('teacher');
  const [forgotContact, setForgotContact] = useState('');
  const [forgotNote, setForgotNote] = useState('');
  const [forgotBusy, setForgotBusy] = useState(false);

  const logoSrc = useMediaDataUrl(settings.schoolLogoAssetId, DEFAULT_CREST_URL) || DEFAULT_CREST_URL;
  const cachedPreview = getCampusBannerPreview();
  const bannerUrl =
    useMediaDataUrl(settings.campusBannerAssetId, cachedPreview || DEFAULT_CAMPUS_BANNER_URL) ||
    cachedPreview ||
    DEFAULT_CAMPUS_BANNER_URL;
  const displaySchoolName =
    settings.schoolName && settings.schoolName.trim() !== 'Apex Scholars Academy'
      ? settings.schoolName
      : OFFICIAL_SCHOOL_NAME;
  const [bannerBroken, setBannerBroken] = useState(false);

  useEffect(() => {
    setBannerBroken(false);
  }, [bannerUrl]);

  const handleRoleSwitch = (nextRole: UserRole) => {
    setRole(nextRole);
    setErrorMsg('');
    if (nextRole === 'admin' && !username) setUsername('admin');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    if (!firebaseEmail) {
      setErrorMsg('Connect your Google account first to unlock the centralized school database.');
      return;
    }
    if (!username.trim() || !password) {
      setErrorMsg('Enter both your username and password.');
      return;
    }
    setSubmitting(true);
    try {
      await onPortalLogin(role, username.trim(), password);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Sign-in failed. Please verify your credentials.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleForgotSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseEmail) {
      onNotify('info', 'Please connect with Google first so your reset request can be delivered to the administrator.');
      return;
    }
    if (!forgotUsername.trim()) {
      onNotify('error', 'Please enter your username.');
      return;
    }
    setForgotBusy(true);
    try {
      const id = makeSafeId('rst');
      await saveRecord('password_reset_requests', id, {
        username: forgotUsername.trim().slice(0, 80),
        role: forgotRole,
        contactInfo: forgotContact.trim().slice(0, 160),
        note: forgotNote.trim().slice(0, 500),
        status: 'pending',
        createdAt: new Date().toISOString(),
      });
      await logAudit({
        action: 'Password Reset Requested',
        module: 'Authentication',
        severity: 'info',
        actorName: forgotUsername.trim(),
        actorRole: forgotRole,
        details: `Submitted password reset request for ${forgotRole} account "${forgotUsername.trim()}".`,
      });
      setForgotOpen(false);
      setForgotUsername('');
      setForgotContact('');
      setForgotNote('');
      onNotify('success', 'Password reset request submitted to the school administrator.');
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Could not submit reset request.');
    } finally {
      setForgotBusy(false);
    }
  };

  const portalOptions: Array<{ id: UserRole; label: string; icon: React.ComponentType<{ className?: string }> }> = [
    { id: 'admin', label: 'Admin Portal', icon: ShieldCheck },
    { id: 'teacher', label: 'Staff / Teacher', icon: UserCheck },
    { id: 'parent', label: 'Parent Portal', icon: Users },
  ];

  return (
    <div className="relative min-h-screen overflow-hidden bg-slate-950 flex items-center justify-center">
      {/* Full-bleed Live Campus Banner Background */}
      <img
        src={bannerBroken ? DEFAULT_CAMPUS_BANNER_URL : bannerUrl}
        alt={`${displaySchoolName} campus building`}
        referrerPolicy="no-referrer"
        onError={() => setBannerBroken(true)}
        className="absolute inset-0 w-full h-full object-cover object-[center_20%] scale-[1.01]"
      />
      {/* Balanced emerald-slate scrim preserving building signage visibility and text contrast */}
      <div className="absolute inset-0 bg-gradient-to-r from-slate-950/78 via-emerald-950/38 to-slate-950/72" />
      <div className="absolute inset-0 bg-gradient-to-t from-slate-950/82 via-transparent to-slate-950/48" />

      {/* Main Content Grid */}
      <div className="relative z-10 w-full max-w-7xl mx-auto px-4 sm:px-8 lg:px-12 py-8 lg:py-12 grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-center">
        {/* Left School Identity Showcase */}
        <div className="lg:col-span-7 text-white flex flex-col justify-between lg:min-h-[560px]">
          <div className="flex items-start sm:items-center gap-4">
            <div className="w-14 h-14 sm:w-16 sm:h-16 rounded-2xl bg-white/95 p-1.5 shadow-xl border border-white/60 shrink-0 motion-safe:transition-transform motion-safe:duration-300 motion-safe:hover:scale-105">
              <img
                src={logoSrc}
                alt={`${displaySchoolName} crest`}
                referrerPolicy="no-referrer"
                className="w-full h-full rounded-xl object-contain"
              />
            </div>
            <div className="min-w-0">
              <h1 className="text-lg sm:text-2xl font-bold tracking-tight leading-snug text-white drop-shadow-sm">
                {displaySchoolName}
              </h1>
              <p className="text-xs sm:text-sm text-emerald-100/90 mt-0.5 flex flex-wrap items-center gap-x-2">
                <span>Session {settings.academicSession}</span>
                <span aria-hidden="true">·</span>
                <span>Official School Portal</span>
              </p>
            </div>
          </div>

          <div className="max-w-xl mt-8 lg:mt-0 lg:pt-28">
            <p className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.14em] text-emerald-200 mb-3">
              <GraduationCap className="w-4 h-4" />
              <span>EduCore School ERP</span>
            </p>
            <h2 className="text-3xl sm:text-4xl xl:text-[2.75rem] font-bold tracking-tight leading-[1.12] text-white drop-shadow-sm text-balance">
              Centralized School Management ERP
            </h2>
            <p className="mt-4 text-sm sm:text-base text-slate-100/90 leading-relaxed max-w-lg drop-shadow-sm">
              One unified platform connecting school administration, teachers, and parents with real-time attendance, examinations, A4 result cards, Excel import/export, and daily student diaries.
            </p>
            <div className="mt-6 flex flex-wrap items-center gap-x-3 gap-y-2 text-xs font-medium text-emerald-100/90">
              <span className="inline-flex items-center gap-1.5 group">
                <ShieldCheck className="w-3.5 h-3.5 text-emerald-300 motion-safe:transition-transform motion-safe:duration-200 motion-safe:group-hover:scale-110" />
                Admin Portal
              </span>
              <span aria-hidden="true" className="text-white/40">·</span>
              <span className="inline-flex items-center gap-1.5 group">
                <UserCheck className="w-3.5 h-3.5 text-emerald-300 motion-safe:transition-transform motion-safe:duration-200 motion-safe:group-hover:scale-110" />
                Teacher Portal
              </span>
              <span aria-hidden="true" className="text-white/40">·</span>
              <span className="inline-flex items-center gap-1.5 group">
                <Users className="w-3.5 h-3.5 text-emerald-300 motion-safe:transition-transform motion-safe:duration-200 motion-safe:group-hover:scale-110" />
                Parent Portal
              </span>
              <span aria-hidden="true" className="text-white/40">·</span>
              <span>Cloud Synchronized</span>
            </div>
          </div>
        </div>

        {/* Right Elevated Frosted Login Card */}
        <div className="lg:col-span-5 w-full max-w-md mx-auto lg:ml-auto lg:mr-0">
          <div className="bg-white/95 backdrop-blur-md border border-white/70 rounded-2xl shadow-2xl shadow-slate-950/35 p-6 sm:p-8">
            <div className="mb-6">
              <div className="flex items-center gap-2 text-emerald-700 text-xs font-semibold mb-1.5 group w-fit">
                <GraduationCap className="w-4 h-4 motion-safe:transition-transform motion-safe:duration-200 motion-safe:group-hover:scale-110 motion-safe:group-hover:-rotate-6" />
                <span>EduCore School ERP</span>
              </div>
              <h2 className="text-2xl font-bold text-slate-900 tracking-tight">Sign in to your portal</h2>
              <p className="text-sm text-slate-600 mt-1">
                Select your portal role and enter your assigned credentials.
              </p>
            </div>

            {/* Step 1: Google Database Connection Gate */}
            <div className="mb-5 p-4 rounded-xl bg-slate-50/90 border border-slate-200/90">
              {!firebaseReady ? (
                <p className="text-sm text-slate-500">Checking database session…</p>
              ) : !firebaseEmail ? (
                <div>
                  <p className="text-xs font-semibold text-slate-800 mb-1">Step 1: Connect School Workspace</p>
                  <p className="text-xs text-slate-500 mb-3">
                    Authenticate once with Google to connect securely to the centralized school database.
                  </p>
                  <button
                    type="button"
                    onClick={onConnectGoogle}
                    disabled={isConnectingGoogle}
                    className="group w-full inline-flex items-center justify-center gap-2.5 px-4 py-2.5 text-sm font-medium text-slate-800 bg-white border border-slate-300 rounded-xl hover:bg-slate-50 hover:border-slate-400 hover:shadow-sm transition-all cursor-pointer disabled:opacity-60"
                  >
                    <svg className="w-4 h-4 motion-safe:transition-transform motion-safe:duration-200 motion-safe:group-hover:scale-110" viewBox="0 0 24 24" aria-hidden="true">
                      <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" />
                      <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" />
                      <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" />
                      <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" />
                    </svg>
                    {isConnectingGoogle ? 'Connecting…' : 'Continue with Google'}
                  </button>
                </div>
              ) : (
                <div className="flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-emerald-700">Workspace connected</p>
                    <p className="text-xs text-slate-600 truncate">{firebaseEmail}</p>
                  </div>
                  <button
                    type="button"
                    onClick={onSignOutGoogle}
                    className="text-xs font-medium text-slate-600 hover:text-slate-900 underline cursor-pointer shrink-0"
                  >
                    Disconnect
                  </button>
                </div>
              )}
            </div>

            {/* Portal Role Selector */}
            <div className="grid grid-cols-3 gap-1 p-1 bg-slate-200/75 rounded-xl mb-5" role="tablist" aria-label="Select portal">
              {portalOptions.map((opt) => {
                const Icon = opt.icon;
                const active = role === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => handleRoleSwitch(opt.id)}
                    className={`group flex items-center justify-center gap-1.5 px-2.5 py-2 text-xs font-medium rounded-lg transition-all cursor-pointer whitespace-nowrap ${
                      active
                        ? 'bg-white text-emerald-700 shadow-sm ring-1 ring-slate-200/70'
                        : 'text-slate-600 hover:text-slate-900 hover:bg-white/50'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5 shrink-0 motion-safe:transition-transform motion-safe:duration-200 motion-safe:group-hover:scale-110" />
                    <span className="truncate">{opt.label}</span>
                  </button>
                );
              })}
            </div>

            {/* Step 2: Portal Credentials Form */}
            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label htmlFor="erp-username" className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Username
                </label>
                <input
                  id="erp-username"
                  type="text"
                  autoComplete="username"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder={role === 'admin' ? 'admin' : role === 'teacher' ? 'teacher username' : 'parent username'}
                  className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-600/25 focus:border-emerald-600 transition-colors"
                />
              </div>

              <div>
                <label htmlFor="erp-password" className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Password
                </label>
                <div className="relative">
                  <input
                    id="erp-password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="current-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Enter your password"
                    className="w-full pl-3.5 pr-10 py-2.5 text-sm bg-white border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-600/25 focus:border-emerald-600 transition-colors"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    className="group absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer transition-colors"
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                  >
                    {showPassword ? (
                      <EyeOff className="w-4 h-4 motion-safe:transition-transform motion-safe:duration-200 motion-safe:group-hover:scale-110" />
                    ) : (
                      <Eye className="w-4 h-4 motion-safe:transition-transform motion-safe:duration-200 motion-safe:group-hover:scale-110" />
                    )}
                  </button>
                </div>
              </div>

              {errorMsg && (
                <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700 leading-relaxed">
                  {errorMsg}
                </div>
              )}

              <button
                type="submit"
                disabled={submitting || !firebaseEmail}
                className="group w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-gradient-to-r from-emerald-700 to-teal-700 rounded-xl hover:from-emerald-800 hover:to-teal-800 shadow-md shadow-emerald-900/15 hover:shadow-lg transition-all disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
              >
                <LogIn className="w-4 h-4 motion-safe:transition-transform motion-safe:duration-200 motion-safe:group-hover:translate-x-0.5" />
                {submitting ? 'Signing in…' : `Sign in to ${role === 'admin' ? 'Admin' : role === 'teacher' ? 'Teacher' : 'Parent'} Portal`}
              </button>

              <div className="pt-1 flex items-center justify-between gap-2 text-xs">
                <button
                  type="button"
                  onClick={() => {
                    setForgotRole(role);
                    setForgotUsername(username);
                    setForgotOpen(true);
                  }}
                  className="group text-emerald-700 hover:text-emerald-800 hover:underline font-medium inline-flex items-center gap-1 cursor-pointer"
                >
                  <KeyRound className="w-3.5 h-3.5 motion-safe:transition-transform motion-safe:duration-200 motion-safe:group-hover:-rotate-12" />
                  Forgot password?
                </button>
                {role === 'admin' && (
                  <span className="text-slate-500 flex items-center gap-1">
                    <Lock className="w-3 h-3" />
                    Initial setup: admin / admin
                  </span>
                )}
              </div>
            </form>

            <p className="mt-5 pt-4 border-t border-slate-100 text-[11px] text-slate-500 leading-relaxed">
              For security, passwords are hashed on the server with scrypt and never stored in plain text. Administrators must change the initial default password upon first sign-in.
            </p>
          </div>
        </div>
      </div>

      {/* Forgot Password Modal */}
      <Modal
        open={forgotOpen}
        onClose={() => setForgotOpen(false)}
        title="Request Password Reset"
        subtitle="Send a reset request to the school administrator."
        size="sm"
        footer={
          <>
            <button
              type="button"
              onClick={() => setForgotOpen(false)}
              className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              form="forgot-form"
              disabled={forgotBusy}
              className="px-4 py-2 text-sm font-medium text-white bg-blue-700 rounded-lg hover:bg-blue-800 disabled:opacity-50 cursor-pointer"
            >
              {forgotBusy ? 'Submitting…' : 'Submit Request'}
            </button>
          </>
        }
      >
        <form id="forgot-form" onSubmit={handleForgotSubmit} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Portal Role</label>
            <select
              value={forgotRole}
              onChange={(e) => setForgotRole(e.target.value as UserRole)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
            >
              <option value="admin">Admin</option>
              <option value="teacher">Staff / Teacher</option>
              <option value="parent">Parent</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Username</label>
            <input
              type="text"
              required
              value={forgotUsername}
              onChange={(e) => setForgotUsername(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              placeholder="Enter your account username"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Contact Mobile or Email</label>
            <input
              type="text"
              value={forgotContact}
              onChange={(e) => setForgotContact(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              placeholder="Optional contact for verification"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Additional Note</label>
            <textarea
              rows={3}
              value={forgotNote}
              onChange={(e) => setForgotNote(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              placeholder="Reason or verification details"
            />
          </div>
        </form>
      </Modal>
    </div>
  );
}

// Forced Password Change Modal used immediately after first login with default credentials
export function ForcePasswordChangeModal({
  open,
  username,
  onSave,
}: {
  open: boolean;
  username: string;
  onSave: (newUsername: string, newPassword: string) => Promise<void>;
}) {
  const [newUsername, setNewUsername] = useState(username);
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr('');
    if (newUsername.trim().length < 3) {
      setErr('Username must be at least 3 characters.');
      return;
    }
    if (newPassword.length < 6) {
      setErr('New password must be at least 6 characters.');
      return;
    }
    if (newPassword.toLowerCase() === 'admin') {
      setErr('Please choose a secure password different from the default "admin".');
      return;
    }
    if (newPassword !== confirmPassword) {
      setErr('Passwords do not match.');
      return;
    }
    setBusy(true);
    try {
      await hashPasswordOnServer(newPassword); // verifies server hashing works
      await onSave(newUsername.trim(), newPassword);
    } catch (error) {
      setErr(error instanceof Error ? error.message : 'Could not update credentials.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={() => {}}
      title="Security Update Required"
      subtitle="Change the default administrator password before continuing."
      size="sm"
      footer={
        <button
          type="submit"
          form="force-pw-form"
          disabled={busy}
          className="px-4 py-2 text-sm font-semibold text-white bg-blue-700 rounded-lg hover:bg-blue-800 disabled:opacity-50 cursor-pointer"
        >
          {busy ? 'Updating…' : 'Update Credentials & Continue'}
        </button>
      }
    >
      <form id="force-pw-form" onSubmit={handleSubmit} className="space-y-4">
        <div className="p-3 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-800">
          For school data protection, the default initial password cannot remain active. Please set a new strong password now.
        </div>
        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1">Administrator Username</label>
          <input
            type="text"
            required
            value={newUsername}
            onChange={(e) => setNewUsername(e.target.value)}
            className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
          />
        </div>
        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1">New Password (min 6 characters)</label>
          <input
            type="password"
            required
            value={newPassword}
            onChange={(e) => setNewPassword(e.target.value)}
            className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
          />
        </div>
        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1">Confirm New Password</label>
          <input
            type="password"
            required
            value={confirmPassword}
            onChange={(e) => setConfirmPassword(e.target.value)}
            className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
          />
        </div>
        {err && <p className="text-xs text-red-600">{err}</p>}
      </form>
    </Modal>
  );
}
