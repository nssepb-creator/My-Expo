import React, { useEffect, useRef, useState } from 'react';
import { Save, Download, Upload, Plus, Trash2, UploadCloud, RotateCcw } from 'lucide-react';
import type { AuditLog, GradeRule, ResultTemplateId, SchoolSettings } from '../types/erp';
import { DEFAULT_CAMPUS_BANNER_URL, DEFAULT_CREST_URL } from '../types/erp';
import {
  exportFullBackupJson,
  logAudit,
  restoreBackupJson,
  saveMediaAsset,
  saveSettings,
} from '../lib/erpService';
import {
  useMediaDataUrl,
  clearMediaCache,
  setMediaCacheEntry,
  persistCampusBannerPreview,
} from './MediaImage';

interface SettingsViewProps {
  settings: SchoolSettings;
  auditLogs: AuditLog[];
  actorName: string;
  actorUid: string;
  onRefresh: () => Promise<void>;
  onNotify: (type: 'success' | 'error' | 'info', text: string) => void;
}

export function SettingsView({
  settings,
  auditLogs,
  actorName,
  actorUid,
  onRefresh,
  onNotify,
}: SettingsViewProps) {
  const [subTab, setSubTab] = useState<'school' | 'grading' | 'backup' | 'logs' | 'guide'>('school');
  const [draft, setDraft] = useState<SchoolSettings>({ ...settings, grades: [...(settings.grades || [])] });
  const [busy, setBusy] = useState(false);

  const logoRef = useRef<HTMLInputElement>(null);
  const sigRef = useRef<HTMLInputElement>(null);
  const bannerRef = useRef<HTMLInputElement>(null);
  const restoreRef = useRef<HTMLInputElement>(null);

  const logoUrl = useMediaDataUrl(draft.schoolLogoAssetId, DEFAULT_CREST_URL);
  const sigUrl = useMediaDataUrl(draft.principalSignatureAssetId);
  const bannerUrl = useMediaDataUrl(draft.campusBannerAssetId, DEFAULT_CAMPUS_BANNER_URL);

  useEffect(() => {
    setDraft((prev) => ({
      ...prev,
      schoolLogoAssetId: settings.schoolLogoAssetId,
      principalSignatureAssetId: settings.principalSignatureAssetId,
      campusBannerAssetId: settings.campusBannerAssetId,
    }));
  }, [settings.schoolLogoAssetId, settings.principalSignatureAssetId, settings.campusBannerAssetId]);

  const handleSave = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    setBusy(true);
    try {
      await saveSettings(draft, actorUid);
      await logAudit({
        action: 'School Settings Updated',
        module: 'Settings',
        severity: 'info',
        actorName,
        actorRole: 'admin',
        details: `Updated school profile "${draft.schoolName}" and grading/template configuration.`,
      });
      await onRefresh();
      onNotify('success', 'School settings saved.');
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Failed to save settings.');
    } finally {
      setBusy(false);
    }
  };

  const handleUploadAsset = async (
    e: React.ChangeEvent<HTMLInputElement>,
    kind: 'school_logo' | 'signature' | 'campus_banner',
  ) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setBusy(true);
    try {
      const asset = await saveMediaAsset(
        kind === 'school_logo'
          ? `logo_${Date.now().toString(36)}`
          : kind === 'signature'
            ? `sig_${Date.now().toString(36)}`
            : `banner_${Date.now().toString(36)}`,
        kind,
        'school',
        file,
        kind === 'campus_banner' ? 1200 : kind === 'school_logo' ? 400 : 500,
        kind === 'campus_banner' ? 675 : kind === 'school_logo' ? 400 : 500,
      );
      clearMediaCache(asset.id);
      setMediaCacheEntry(asset.id, asset.dataUrl);
      if (kind === 'campus_banner') {
        persistCampusBannerPreview(asset.dataUrl);
      }
      const next =
        kind === 'school_logo'
          ? { ...draft, schoolLogoAssetId: asset.id }
          : kind === 'signature'
            ? { ...draft, principalSignatureAssetId: asset.id }
            : { ...draft, campusBannerAssetId: asset.id };
      setDraft(next);
      await saveSettings(next, actorUid);
      await logAudit({
        action:
          kind === 'campus_banner'
            ? 'Campus Banner Updated'
            : kind === 'school_logo'
              ? 'School Logo Updated'
              : 'Principal Signature Updated',
        module: 'Settings',
        severity: 'info',
        actorName,
        actorRole: 'admin',
        details: `Uploaded updated ${kind.replace('_', ' ')} image in Settings.`,
      });
      await onRefresh();
      onNotify(
        'success',
        kind === 'school_logo'
          ? 'School logo updated.'
          : kind === 'campus_banner'
            ? 'Campus banner updated across dashboard and login screen.'
            : 'Principal signature uploaded.',
      );
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Image upload failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleResetBanner = async () => {
    setBusy(true);
    try {
      const next = { ...draft, campusBannerAssetId: '' };
      setDraft(next);
      persistCampusBannerPreview(null);
      await saveSettings(next, actorUid);
      await onRefresh();
      onNotify('info', 'Campus banner reset to the default school photo.');
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Could not reset banner.');
    } finally {
      setBusy(false);
    }
  };

  const handleBackupDownload = async () => {
    setBusy(true);
    try {
      const json = await exportFullBackupJson();
      const blob = new Blob([json], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `educore_backup_${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      URL.revokeObjectURL(url);
      await logAudit({
        action: 'Database Backup Downloaded',
        module: 'Maintenance',
        severity: 'info',
        actorName,
        actorRole: 'admin',
        details: 'Exported full database JSON backup.',
      });
      await onRefresh();
      onNotify('success', 'Database backup downloaded successfully.');
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Backup export failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleRestoreUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setBusy(true);
    try {
      const text = await file.text();
      const res = await restoreBackupJson(text, actorName);
      await onRefresh();
      onNotify('success', `Restored ${res.restoredRecords} records across ${res.restoredCollections} collections.`);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Database restore failed.');
    } finally {
      setBusy(false);
    }
  };

  const updateGrade = (idx: number, field: keyof GradeRule, value: string | number) => {
    const copy = [...draft.grades];
    copy[idx] = { ...copy[idx], [field]: value };
    setDraft({ ...draft, grades: copy });
  };

  return (
    <div className="space-y-5">
      <input ref={logoRef} type="file" accept=".jpg,.jpeg,.png" className="hidden" onChange={(e) => handleUploadAsset(e, 'school_logo')} />
      <input ref={sigRef} type="file" accept=".jpg,.jpeg,.png" className="hidden" onChange={(e) => handleUploadAsset(e, 'signature')} />
      <input ref={bannerRef} type="file" accept=".jpg,.jpeg,.png" className="hidden" onChange={(e) => handleUploadAsset(e, 'campus_banner')} />
      <input ref={restoreRef} type="file" accept=".json" className="hidden" onChange={handleRestoreUpload} />

      <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-200/70 rounded-lg w-fit">
        {[
          { id: 'school', label: 'School Profile' },
          { id: 'grading', label: 'Grading & Templates' },
          { id: 'backup', label: 'Backup & Restore' },
          { id: 'logs', label: `Audit Logs (${auditLogs.length})` },
          { id: 'guide', label: 'Admin Guide' },
        ].map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setSubTab(t.id as typeof subTab)}
            className={`px-3.5 py-1.5 text-xs font-medium rounded-md cursor-pointer whitespace-nowrap ${
              subTab === t.id ? 'bg-white text-blue-700 shadow-sm' : 'text-slate-600'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {subTab === 'school' && (
        <form onSubmit={handleSave} className="bg-white border border-slate-200 rounded-xl p-6 space-y-6">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">School Name *</label>
              <input required value={draft.schoolName} onChange={(e) => setDraft({ ...draft, schoolName: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Academic Session *</label>
              <input required value={draft.academicSession} onChange={(e) => setDraft({ ...draft, academicSession: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
            </div>
            <div className="md:col-span-2">
              <label className="block text-xs font-semibold text-slate-700 mb-1">School Address</label>
              <input value={draft.address} onChange={(e) => setDraft({ ...draft, address: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Contact Number</label>
              <input value={draft.phone} onChange={(e) => setDraft({ ...draft, phone: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">School Email</label>
              <input type="email" value={draft.email} onChange={(e) => setDraft({ ...draft, email: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Principal Name</label>
              <input value={draft.principalName} onChange={(e) => setDraft({ ...draft, principalName: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-6 pt-4 border-t border-slate-200">
            <div className="flex items-center gap-4">
              <img src={logoUrl || DEFAULT_CREST_URL} alt="School Logo" className="w-16 h-16 object-contain border border-slate-200 rounded-lg bg-white p-1" />
              <div>
                <p className="text-xs font-semibold text-slate-800">School Logo</p>
                <p className="text-xs text-slate-500 mb-2">Shown on login screen &amp; A4 result cards</p>
                <button type="button" onClick={() => logoRef.current?.click()} className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer">
                  <UploadCloud className="w-3.5 h-3.5" /> Upload Logo
                </button>
              </div>
            </div>
            <div className="flex items-center gap-4">
              <div className="w-24 h-16 border border-slate-200 rounded-lg bg-slate-50 flex items-center justify-center overflow-hidden">
                {sigUrl ? <img src={sigUrl} alt="Principal Signature" className="max-h-14 object-contain" /> : <span className="text-[10px] text-slate-400">No signature</span>}
              </div>
              <div>
                <p className="text-xs font-semibold text-slate-800">Principal Signature</p>
                <p className="text-xs text-slate-500 mb-2">PNG/JPG printed on official result cards</p>
                <button type="button" onClick={() => sigRef.current?.click()} className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer">
                  <UploadCloud className="w-3.5 h-3.5" /> Upload Signature
                </button>
              </div>
            </div>
            <div className="sm:col-span-2 flex flex-col sm:flex-row sm:items-center gap-4 pt-4 border-t border-slate-100">
              <div className="w-full sm:w-56 h-24 rounded-xl border border-slate-200 overflow-hidden bg-slate-100 shrink-0">
                <img
                  src={bannerUrl || DEFAULT_CAMPUS_BANNER_URL}
                  alt="Campus Banner Preview"
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover object-[center_24%]"
                />
              </div>
              <div className="min-w-0">
                <p className="text-xs font-semibold text-slate-800">Campus Banner / Login Background</p>
                <p className="text-xs text-slate-500 mt-0.5 mb-2.5">
                  Updates the main Admin, Teacher, Parent dashboard banner and login page immediately and persists across reloads.
                </p>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => bannerRef.current?.click()}
                    disabled={busy}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg cursor-pointer disabled:opacity-60"
                  >
                    <UploadCloud className="w-3.5 h-3.5" /> {busy ? 'Uploading…' : 'Upload Campus Banner'}
                  </button>
                  {draft.campusBannerAssetId && (
                    <button
                      type="button"
                      onClick={handleResetBanner}
                      disabled={busy}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg cursor-pointer disabled:opacity-60"
                    >
                      <RotateCcw className="w-3.5 h-3.5" /> Reset Default
                    </button>
                  )}
                </div>
              </div>
            </div>
          </div>

          <div className="flex justify-end">
            <button type="submit" disabled={busy} className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-blue-700 rounded-lg hover:bg-blue-800 cursor-pointer">
              <Save className="w-4 h-4" /> {busy ? 'Saving…' : 'Save School Profile'}
            </button>
          </div>
        </form>
      )}

      {subTab === 'grading' && (
        <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Default A4 Result Template</label>
              <select
                value={draft.resultTemplate}
                onChange={(e) => setDraft({ ...draft, resultTemplate: e.target.value as ResultTemplateId })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                <option value="classic">Classic Institutional</option>
                <option value="modern">Modern Academic</option>
                <option value="prestige">Minimal Prestige</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Passing Percentage (%)</label>
              <input type="number" min={0} max={100} value={draft.passingPercentage} onChange={(e) => setDraft({ ...draft, passingPercentage: Number(e.target.value) })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg tabular-nums" />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Brand Accent Color</label>
              <input type="color" value={draft.primaryColor} onChange={(e) => setDraft({ ...draft, primaryColor: e.target.value })} className="w-16 h-10 border border-slate-300 rounded cursor-pointer" />
            </div>
          </div>

          <label className="flex items-center gap-2 text-sm text-slate-700 cursor-pointer">
            <input type="checkbox" checked={draft.showPosition} onChange={(e) => setDraft({ ...draft, showPosition: e.target.checked })} />
            Display Class Position / Rank on Result Cards
          </label>

          <div className="pt-4 border-t border-slate-200">
            <div className="flex items-center justify-between mb-3">
              <h4 className="text-sm font-semibold text-slate-900">Grading Criteria Scale</h4>
              <button
                type="button"
                onClick={() => setDraft({ ...draft, grades: [...draft.grades, { grade: 'New', minPercentage: 0, maxPercentage: 0, remarks: '' }] })}
                className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" /> Add Grade Rule
              </button>
            </div>
            <div className="space-y-2">
              {draft.grades.map((g, idx) => (
                <div key={idx} className="grid grid-cols-12 gap-2 items-center text-xs">
                  <input value={g.grade} onChange={(e) => updateGrade(idx, 'grade', e.target.value)} className="col-span-2 px-2.5 py-1.5 border border-slate-300 rounded font-semibold" placeholder="A+" />
                  <input type="number" step="0.01" value={g.minPercentage} onChange={(e) => updateGrade(idx, 'minPercentage', Number(e.target.value))} className="col-span-2 px-2.5 py-1.5 border border-slate-300 rounded tabular-nums" placeholder="Min %" />
                  <input type="number" step="0.01" value={g.maxPercentage} onChange={(e) => updateGrade(idx, 'maxPercentage', Number(e.target.value))} className="col-span-2 px-2.5 py-1.5 border border-slate-300 rounded tabular-nums" placeholder="Max %" />
                  <input value={g.remarks} onChange={(e) => updateGrade(idx, 'remarks', e.target.value)} className="col-span-5 px-2.5 py-1.5 border border-slate-300 rounded" placeholder="Default remarks" />
                  <button type="button" onClick={() => setDraft({ ...draft, grades: draft.grades.filter((_, i) => i !== idx) })} className="col-span-1 p-1.5 text-slate-400 hover:text-red-600 cursor-pointer">
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ))}
            </div>
          </div>

          <div className="flex justify-end">
            <button type="button" onClick={() => handleSave()} disabled={busy} className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-blue-700 rounded-lg hover:bg-blue-800 cursor-pointer">
              <Save className="w-4 h-4" /> Save Grading &amp; Template Settings
            </button>
          </div>
        </div>
      )}

      {subTab === 'backup' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-3">
            <h3 className="text-base font-semibold text-slate-900">Export Database Backup</h3>
            <p className="text-sm text-slate-600 leading-relaxed">
              Download a complete JSON snapshot containing school settings, classes, subjects, staff, students, attendance records, examinations, marks, diaries, notices, timetables, and uploaded photos.
            </p>
            <button type="button" onClick={handleBackupDownload} disabled={busy} className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-blue-700 rounded-lg hover:bg-blue-800 disabled:opacity-50 cursor-pointer">
              <Download className="w-4 h-4" /> {busy ? 'Preparing Backup…' : 'Download Full Backup (.json)'}
            </button>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-3">
            <h3 className="text-base font-semibold text-slate-900">Restore Database Backup</h3>
            <p className="text-sm text-slate-600 leading-relaxed">
              Upload a previously downloaded EduCore JSON backup file to restore records into the centralized database without erasing user logins.
            </p>
            <button type="button" onClick={() => restoreRef.current?.click()} disabled={busy} className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-semibold text-slate-800 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 disabled:opacity-50 cursor-pointer">
              <Upload className="w-4 h-4" /> {busy ? 'Restoring…' : 'Upload Backup & Restore'}
            </button>
          </div>
        </div>
      )}

      {subTab === 'logs' && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="overflow-x-auto max-h-[60vh]">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50 border-b border-slate-200 font-semibold text-slate-600 sticky top-0">
                <tr>
                  <th className="px-4 py-2.5">Timestamp</th>
                  <th className="px-4 py-2.5">Module</th>
                  <th className="px-4 py-2.5">Action</th>
                  <th className="px-4 py-2.5">Actor</th>
                  <th className="px-4 py-2.5">Details</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {auditLogs.map((log) => (
                  <tr key={log.id}>
                    <td className="px-4 py-2 font-mono text-slate-500 whitespace-nowrap tabular-nums">{log.createdAt.replace('T', ' ').slice(0, 19)}</td>
                    <td className="px-4 py-2 text-slate-700">{log.module}</td>
                    <td className="px-4 py-2 font-medium text-slate-900">{log.action}</td>
                    <td className="px-4 py-2 text-slate-600">{log.actorName} ({log.actorRole})</td>
                    <td className="px-4 py-2 text-slate-600">{log.details}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {subTab === 'guide' && (
        <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4 text-sm text-slate-700 leading-relaxed max-w-3xl">
          <h3 className="text-lg font-bold text-slate-900">Administrator Handover &amp; Operations Guide</h3>
          <div>
            <h4 className="font-semibold text-slate-900">1. Initial Admin Login &amp; Password Security</h4>
            <p className="mt-1">Connect with Google once to unlock the centralized database, then sign in to the Admin Portal using username <code className="font-mono bg-slate-100 px-1">admin</code> and password <code className="font-mono bg-slate-100 px-1">admin</code>. You will immediately be required to set a new strong password (hashed server-side with scrypt).</p>
          </div>
          <div>
            <h4 className="font-semibold text-slate-900">2. Classes, Staff &amp; Parent Accounts</h4>
            <p className="mt-1">Add dynamic classes, sections, and subjects in <strong>Classes &amp; Sections</strong>. Register teachers under <strong>Staff Directory</strong> and click the key icon to create their login credentials. Create Parent accounts under <strong>User Accounts</strong> and link their children.</p>
          </div>
          <div>
            <h4 className="font-semibold text-slate-900">3. Bulk Excel Import &amp; Separate Photograph Upload</h4>
            <p className="mt-1">Open <strong>Students</strong>, download the Sample Excel Template (Columns A–G: Registration No, Student Name, Father Name, Class, Section, Gender, Admission No), fill it out, and click <strong>Import Excel</strong>. Fix any flagged duplicates/errors inline, import valid rows, and then upload student JPG/JPEG/PNG photos individually using the camera button.</p>
          </div>
          <div>
            <h4 className="font-semibold text-slate-900">4. Examinations &amp; A4 Result Cards</h4>
            <p className="mt-1">Configure exams in <strong>Examinations</strong>, let assigned teachers enter marks, approve &amp; lock finalized results, then preview, print, or download single and class-wise bulk A4 PDF result cards from <strong>Result Cards</strong>.</p>
          </div>
          <div>
            <h4 className="font-semibold text-slate-900">5. Database Backups &amp; Security Note</h4>
            <p className="mt-1">Download regular JSON backups from the <strong>Backup &amp; Restore</strong> tab. Before sharing broadly, review the deployed Firestore security rules and keep admin credentials confidential. Email, SMS, and WhatsApp gateways are intentionally marked unconfigured until an external provider is connected.</p>
          </div>
        </div>
      )}
    </div>
  );
}
