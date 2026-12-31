import React, { useMemo, useRef, useState } from 'react';
import { Plus, Search, Pencil, Camera, KeyRound, Download, Trash2, Eye } from 'lucide-react';
import type { ErpUser, SchoolClass, SchoolSettings, StaffMember, Subject } from '../types/erp';
import {
  deleteRecord,
  hashPasswordOnServer,
  logAudit,
  makeSafeId,
  saveMediaAsset,
  saveRecord,
} from '../lib/erpService';
import { exportRowsToExcel } from '../lib/excelUtils';
import { exportTableToPdf } from '../lib/pdfExport';
import { MediaAvatar, clearMediaCache } from './MediaImage';
import { Modal } from './Modal';
import { ConfirmDialog } from './ConfirmDialog';

interface StaffViewProps {
  staff: StaffMember[];
  classes: SchoolClass[];
  subjects: Subject[];
  users: ErpUser[];
  settings: SchoolSettings;
  firebaseUid: string;
  actorName: string;
  onRefresh: () => Promise<void>;
  onNotify: (type: 'success' | 'error' | 'info', text: string) => void;
}

const EMPTY_STAFF = {
  staffIdCode: '',
  employeeName: '',
  fatherName: '',
  designation: 'Teacher',
  qualification: '',
  mobile: '',
  email: '',
  address: '',
  joiningDate: new Date().toISOString().slice(0, 10),
  assignedClassIds: [] as string[],
  assignedSections: [] as string[],
  assignedSubjects: [] as string[],
  employmentStatus: 'active' as StaffMember['employmentStatus'],
};

export function StaffView({
  staff,
  classes,
  subjects,
  users,
  settings,
  firebaseUid,
  actorName,
  onRefresh,
  onNotify,
}: StaffViewProps) {
  const [search, setSearch] = useState('');
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<StaffMember | null>(null);
  const [form, setForm] = useState(EMPTY_STAFF);
  const [busy, setBusy] = useState(false);

  const [viewStaff, setViewStaff] = useState<StaffMember | null>(null);
  const [accountTarget, setAccountTarget] = useState<StaffMember | null>(null);
  const [accUsername, setAccUsername] = useState('');
  const [accPassword, setAccPassword] = useState('');
  const [accActive, setAccActive] = useState(true);
  const [confirmDelete, setConfirmDelete] = useState<StaffMember | null>(null);
  const [photoTarget, setPhotoTarget] = useState<StaffMember | null>(null);
  const photoRef = useRef<HTMLInputElement>(null);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return staff;
    return staff.filter(
      (s) =>
        s.employeeName.toLowerCase().includes(q) ||
        s.staffIdCode.toLowerCase().includes(q) ||
        s.designation.toLowerCase().includes(q) ||
        (s.mobile || '').toLowerCase().includes(q),
    );
  }, [staff, search]);

  const openAdd = () => {
    setEditing(null);
    setForm({ ...EMPTY_STAFF, staffIdCode: `STF-${String(staff.length + 1).padStart(3, '0')}` });
    setFormOpen(true);
  };

  const openEdit = (st: StaffMember) => {
    setEditing(st);
    setForm({
      staffIdCode: st.staffIdCode,
      employeeName: st.employeeName,
      fatherName: st.fatherName || '',
      designation: st.designation,
      qualification: st.qualification || '',
      mobile: st.mobile || '',
      email: st.email || '',
      address: st.address || '',
      joiningDate: st.joiningDate || '',
      assignedClassIds: st.assignedClassIds || [],
      assignedSections: st.assignedSections || [],
      assignedSubjects: st.assignedSubjects || [],
      employmentStatus: st.employmentStatus,
    });
    setFormOpen(true);
  };

  const toggleItem = (arr: string[], val: string) =>
    arr.includes(val) ? arr.filter((x) => x !== val) : [...arr, val];

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.staffIdCode.trim() || !form.employeeName.trim()) {
      onNotify('error', 'Staff ID and Employee Name are required.');
      return;
    }
    setBusy(true);
    try {
      const id = editing?.id || makeSafeId('stf', form.staffIdCode.trim());
      const now = new Date().toISOString();
      await saveRecord('staff', id, {
        staffIdCode: form.staffIdCode.trim().slice(0, 60),
        employeeName: form.employeeName.trim().slice(0, 160),
        fatherName: form.fatherName.trim().slice(0, 160),
        designation: form.designation.trim().slice(0, 100),
        qualification: form.qualification.trim().slice(0, 120),
        mobile: form.mobile.trim().slice(0, 40),
        email: form.email.trim().slice(0, 160),
        address: form.address.trim().slice(0, 400),
        joiningDate: form.joiningDate.slice(0, 30),
        assignedClassIds: form.assignedClassIds.slice(0, 20),
        assignedSections: form.assignedSections.slice(0, 30),
        assignedSubjects: form.assignedSubjects.slice(0, 30),
        employmentStatus: form.employmentStatus,
        photoAssetId: editing?.photoAssetId || '',
        userAccountId: editing?.userAccountId || '',
        createdAt: editing?.createdAt || now,
        updatedAt: now,
      });
      await logAudit({
        action: editing ? 'Staff Updated' : 'Staff Added',
        module: 'Staff',
        severity: 'info',
        actorName,
        actorRole: 'admin',
        details: `${editing ? 'Updated' : 'Added'} staff member ${form.employeeName.trim()} (${form.staffIdCode.trim()}).`,
      });
      await onRefresh();
      setFormOpen(false);
      onNotify('success', `Staff member "${form.employeeName.trim()}" saved.`);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Failed to save staff.');
    } finally {
      setBusy(false);
    }
  };

  const openAccountModal = (st: StaffMember) => {
    const existing = users.find((u) => u.linkedEntityId === st.id || u.id === st.userAccountId);
    setAccountTarget(st);
    setAccUsername(existing?.username || st.employeeName.toLowerCase().replace(/[^a-z0-9]/g, '.').replace(/\.+/g, '.').slice(0, 24));
    setAccPassword('');
    setAccActive(existing ? existing.isActive : true);
  };

  const handleSaveAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!accountTarget) return;
    const uname = accUsername.trim();
    if (uname.length < 3) {
      onNotify('error', 'Username must be at least 3 characters.');
      return;
    }
    const existing = users.find((u) => u.linkedEntityId === accountTarget.id || u.id === accountTarget.userAccountId);
    if (!existing && accPassword.length < 4) {
      onNotify('error', 'Password must be at least 4 characters for a new account.');
      return;
    }
    const duplicate = users.find((u) => u.id !== existing?.id && u.username.toLowerCase() === uname.toLowerCase());
    if (duplicate) {
      onNotify('error', `Username "${uname}" is already taken.`);
      return;
    }

    setBusy(true);
    try {
      const uid = existing?.id || makeSafeId('usr', uname);
      const now = new Date().toISOString();
      let passwordHash = existing?.passwordHash || '';
      let passwordSalt = existing?.passwordSalt || '';
      if (accPassword.length > 0) {
        const hashed = await hashPasswordOnServer(accPassword);
        passwordHash = hashed.hash;
        passwordSalt = hashed.salt;
      }

      await saveRecord('erp_users', uid, {
        username: uname.slice(0, 80),
        role: 'teacher',
        displayName: accountTarget.employeeName,
        email: accountTarget.email || '',
        linkedEntityId: accountTarget.id,
        linkedStudentIds: [],
        passwordHash,
        passwordSalt,
        mustChangePassword: false,
        isActive: accActive,
        firebaseUid: existing?.firebaseUid || firebaseUid,
        createdAt: existing?.createdAt || now,
        updatedAt: now,
      });

      await saveRecord('staff', accountTarget.id, {
        ...accountTarget,
        userAccountId: uid,
        updatedAt: now,
      });

      await logAudit({
        action: existing ? 'Teacher Account Updated' : 'Teacher Account Created',
        module: 'User Management',
        severity: 'info',
        actorName,
        actorRole: 'admin',
        details: `${existing ? 'Updated' : 'Created'} login "${uname}" for ${accountTarget.employeeName}.`,
      });
      await onRefresh();
      setAccountTarget(null);
      onNotify('success', `Teacher login account "${uname}" saved.`);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Could not save account.');
    } finally {
      setBusy(false);
    }
  };

  const handlePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !photoTarget) return;
    setBusy(true);
    try {
      const asset = await saveMediaAsset(`stf_${photoTarget.id}`, 'staff', photoTarget.id, file, 360);
      clearMediaCache(asset.id);
      await saveRecord('staff', photoTarget.id, {
        ...photoTarget,
        photoAssetId: asset.id,
        updatedAt: new Date().toISOString(),
      });
      await onRefresh();
      onNotify('success', `Photograph updated for ${photoTarget.employeeName}.`);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Upload failed.');
    } finally {
      setBusy(false);
      setPhotoTarget(null);
    }
  };

  const handleExport = (fmt: 'xlsx' | 'pdf') => {
    if (fmt === 'xlsx') {
      exportRowsToExcel(
        filtered.map((s) => ({
          'Staff ID': s.staffIdCode,
          'Employee Name': s.employeeName,
          'Father Name': s.fatherName,
          Designation: s.designation,
          Qualification: s.qualification,
          Mobile: s.mobile,
          Email: s.email,
          'Joining Date': s.joiningDate,
          'Assigned Classes': s.assignedClassIds.map((id) => classes.find((c) => c.id === id)?.name || id).join(', '),
          'Assigned Subjects': s.assignedSubjects.join(', '),
          Status: s.employmentStatus,
        })),
        'Staff',
        'Staff_Directory',
        'xlsx',
      );
    } else {
      exportTableToPdf(
        `${settings.schoolName} — Staff Directory`,
        `Total Staff: ${filtered.length}`,
        ['Staff ID', 'Name', 'Designation', 'Mobile', 'Email', 'Joining', 'Status'],
        filtered.map((s) => [s.staffIdCode, s.employeeName, s.designation, s.mobile || '—', s.email || '—', s.joiningDate || '—', s.employmentStatus]),
        'Staff_Directory',
        settings.primaryColor,
      );
    }
  };

  const handleDelete = async () => {
    if (!confirmDelete) return;
    setBusy(true);
    try {
      await deleteRecord('staff', confirmDelete.id);
      await onRefresh();
      setConfirmDelete(null);
      onNotify('success', 'Staff record deleted.');
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Could not delete staff.');
    } finally {
      setBusy(false);
    }
  };

  const allAvailableSections = Array.from(new Set(classes.flatMap((c) => c.sections)));

  return (
    <div className="space-y-5">
      <input ref={photoRef} type="file" accept=".jpg,.jpeg,.png,image/jpeg,image/png" className="hidden" onChange={handlePhotoUpload} />

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="relative flex-1 min-w-[220px] max-w-md">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search staff by name, ID, designation…"
            className="w-full pl-9 pr-3 py-2 text-sm bg-white border border-slate-300 rounded-lg"
          />
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => handleExport('xlsx')}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            Export XLSX
          </button>
          <button
            type="button"
            onClick={() => handleExport('pdf')}
            className="px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer"
          >
            PDF
          </button>
          <button
            type="button"
            onClick={openAdd}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-blue-700 rounded-lg hover:bg-blue-800 cursor-pointer whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            Add Staff
          </button>
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        {filtered.length === 0 ? (
          <div className="p-10 text-center text-sm text-slate-500">No staff records yet. Add teachers and staff members to assign classes and login accounts.</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                <tr>
                  <th className="px-4 py-3">Employee</th>
                  <th className="px-4 py-3">Staff ID</th>
                  <th className="px-4 py-3">Designation</th>
                  <th className="px-4 py-3">Assigned Classes</th>
                  <th className="px-4 py-3">Portal Login</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((st) => {
                  const acc = users.find((u) => u.linkedEntityId === st.id || u.id === st.userAccountId);
                  return (
                    <tr key={st.id} className="hover:bg-slate-50/70">
                      <td className="px-4 py-2.5">
                        <div className="flex items-center gap-3">
                          <MediaAvatar assetId={st.photoAssetId} alt={st.employeeName} label={st.employeeName} sizeClass="w-9 h-9" />
                          <div>
                            <p className="font-medium text-slate-900">{st.employeeName}</p>
                            <p className="text-xs text-slate-500">{st.mobile || st.email || 'No contact'}</p>
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-2.5 font-mono text-xs text-slate-700">{st.staffIdCode}</td>
                      <td className="px-4 py-2.5 text-slate-700">{st.designation}</td>
                      <td className="px-4 py-2.5 text-xs text-slate-600 max-w-[200px] truncate">
                        {st.assignedClassIds.length
                          ? st.assignedClassIds.map((id) => classes.find((c) => c.id === id)?.name || '').filter(Boolean).join(', ')
                          : 'None'}
                      </td>
                      <td className="px-4 py-2.5 text-xs">
                        {acc ? (
                          <span className={acc.isActive ? 'text-emerald-700 font-medium' : 'text-slate-400'}>
                            {acc.username} {!acc.isActive ? '(disabled)' : ''}
                          </span>
                        ) : (
                          <span className="text-slate-400">Not created</span>
                        )}
                      </td>
                      <td className="px-4 py-2.5 text-xs capitalize text-slate-700">{st.employmentStatus.replace('_', ' ')}</td>
                      <td className="px-4 py-2.5 text-right whitespace-nowrap">
                        <button type="button" onClick={() => setViewStaff(st)} className="p-1.5 text-slate-500 hover:text-blue-700 cursor-pointer" title="View profile"><Eye className="w-4 h-4" /></button>
                        <button type="button" onClick={() => { setPhotoTarget(st); photoRef.current?.click(); }} className="p-1.5 text-slate-500 hover:text-blue-700 cursor-pointer" title="Upload photo"><Camera className="w-4 h-4" /></button>
                        <button type="button" onClick={() => openAccountModal(st)} className="p-1.5 text-slate-500 hover:text-blue-700 cursor-pointer" title="Manage login account"><KeyRound className="w-4 h-4" /></button>
                        <button type="button" onClick={() => openEdit(st)} className="p-1.5 text-slate-500 hover:text-blue-700 cursor-pointer" title="Edit staff"><Pencil className="w-4 h-4" /></button>
                        <button type="button" onClick={() => setConfirmDelete(st)} className="p-1.5 text-slate-500 hover:text-red-600 cursor-pointer" title="Delete staff"><Trash2 className="w-4 h-4" /></button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Add / Edit Staff Modal */}
      <Modal
        open={formOpen}
        onClose={() => setFormOpen(false)}
        title={editing ? `Edit Staff: ${editing.employeeName}` : 'Add Staff Member'}
        size="lg"
        footer={
          <>
            <button type="button" onClick={() => setFormOpen(false)} className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg cursor-pointer">Cancel</button>
            <button type="submit" form="staff-form" disabled={busy} className="px-4 py-2 text-sm font-semibold text-white bg-blue-700 rounded-lg hover:bg-blue-800 disabled:opacity-50 cursor-pointer">
              {busy ? 'Saving…' : 'Save Staff'}
            </button>
          </>
        }
      >
        <form id="staff-form" onSubmit={handleSave} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Staff ID *</label>
              <input required value={form.staffIdCode} onChange={(e) => setForm({ ...form, staffIdCode: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono" />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Employee Name *</label>
              <input required value={form.employeeName} onChange={(e) => setForm({ ...form, employeeName: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Father&apos;s Name</label>
              <input value={form.fatherName} onChange={(e) => setForm({ ...form, fatherName: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Designation *</label>
              <input required value={form.designation} onChange={(e) => setForm({ ...form, designation: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Qualification</label>
              <input value={form.qualification} onChange={(e) => setForm({ ...form, qualification: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Employment Status</label>
              <select value={form.employmentStatus} onChange={(e) => setForm({ ...form, employmentStatus: e.target.value as StaffMember['employmentStatus'] })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white">
                <option value="active">Active</option>
                <option value="on_leave">On Leave</option>
                <option value="inactive">Inactive</option>
                <option value="resigned">Resigned</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Mobile Number</label>
              <input value={form.mobile} onChange={(e) => setForm({ ...form, mobile: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Email</label>
              <input type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Joining Date</label>
              <input type="date" value={form.joiningDate} onChange={(e) => setForm({ ...form, joiningDate: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
            </div>
            <div className="sm:col-span-3">
              <label className="block text-xs font-semibold text-slate-700 mb-1">Address</label>
              <input value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-2 border-t border-slate-200">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-2">Assigned Classes</label>
              <div className="space-y-1.5 max-h-36 overflow-y-auto border border-slate-200 rounded-lg p-2.5 bg-slate-50/50 text-xs">
                {classes.length === 0 ? <span className="text-slate-400">No classes yet</span> : classes.map((c) => (
                  <label key={c.id} className="flex items-center gap-2 cursor-pointer">
                    <input type="checkbox" checked={form.assignedClassIds.includes(c.id)} onChange={() => setForm({ ...form, assignedClassIds: toggleItem(form.assignedClassIds, c.id) })} />
                    <span>{c.name}</span>
                  </label>
                ))}
              </div>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-2">Assigned Sections</label>
              <div className="space-y-1.5 max-h-36 overflow-y-auto border border-slate-200 rounded-lg p-2.5 bg-slate-50/50 text-xs">
                {allAvailableSections.length === 0 ? <span className="text-slate-400">No sections yet</span> : allAvailableSections.map((sec) => (
                  <label key={sec} className="flex items-center gap-2 cursor-pointer">
                    <input type="checkbox" checked={form.assignedSections.includes(sec)} onChange={() => setForm({ ...form, assignedSections: toggleItem(form.assignedSections, sec) })} />
                    <span>Section {sec}</span>
                  </label>
                ))}
              </div>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-2">Assigned Subjects</label>
              <div className="space-y-1.5 max-h-36 overflow-y-auto border border-slate-200 rounded-lg p-2.5 bg-slate-50/50 text-xs">
                {subjects.length === 0 ? <span className="text-slate-400">No subjects yet</span> : subjects.map((sub) => (
                  <label key={sub.id} className="flex items-center gap-2 cursor-pointer">
                    <input type="checkbox" checked={form.assignedSubjects.includes(sub.name)} onChange={() => setForm({ ...form, assignedSubjects: toggleItem(form.assignedSubjects, sub.name) })} />
                    <span>{sub.name}</span>
                  </label>
                ))}
              </div>
            </div>
          </div>
        </form>
      </Modal>

      {/* Teacher Account Modal */}
      <Modal
        open={Boolean(accountTarget)}
        onClose={() => setAccountTarget(null)}
        title={accountTarget ? `Teacher Account: ${accountTarget.employeeName}` : 'Teacher Login'}
        subtitle="Passwords are hashed securely with scrypt before saving."
        size="sm"
        footer={
          <>
            <button type="button" onClick={() => setAccountTarget(null)} className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg cursor-pointer">Cancel</button>
            <button type="submit" form="staff-acc-form" disabled={busy} className="px-4 py-2 text-sm font-semibold text-white bg-blue-700 rounded-lg hover:bg-blue-800 disabled:opacity-50 cursor-pointer">
              {busy ? 'Saving…' : 'Save Login Account'}
            </button>
          </>
        }
      >
        <form id="staff-acc-form" onSubmit={handleSaveAccount} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Username *</label>
            <input required value={accUsername} onChange={(e) => setAccUsername(e.target.value)} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono" />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">New Password {users.some((u) => u.linkedEntityId === accountTarget?.id) ? '(leave blank to keep current)' : '*'}</label>
            <input type="password" value={accPassword} onChange={(e) => setAccPassword(e.target.value)} placeholder="Minimum 4 characters" className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
          </div>
          <label className="flex items-center gap-2 text-sm text-slate-700 cursor-pointer">
            <input type="checkbox" checked={accActive} onChange={(e) => setAccActive(e.target.checked)} />
            <span>Account active (allow login)</span>
          </label>
        </form>
      </Modal>

      {/* Staff Profile Modal */}
      <Modal open={Boolean(viewStaff)} onClose={() => setViewStaff(null)} title={viewStaff?.employeeName || 'Staff Profile'} size="md">
        {viewStaff && (
          <div className="space-y-4 text-xs">
            <div className="flex items-center gap-4 pb-4 border-b border-slate-200">
              <MediaAvatar assetId={viewStaff.photoAssetId} alt={viewStaff.employeeName} label={viewStaff.employeeName} sizeClass="w-20 h-20" />
              <div>
                <h4 className="text-base font-bold text-slate-900">{viewStaff.employeeName}</h4>
                <p className="text-slate-600">{viewStaff.designation} · {viewStaff.staffIdCode}</p>
                <p className="text-slate-500 mt-1">{viewStaff.qualification || 'Qualification not specified'}</p>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div><span className="text-slate-500">Father Name</span><p className="font-medium text-slate-900 mt-0.5">{viewStaff.fatherName || '—'}</p></div>
              <div><span className="text-slate-500">Joining Date</span><p className="font-medium text-slate-900 mt-0.5 tabular-nums">{viewStaff.joiningDate || '—'}</p></div>
              <div><span className="text-slate-500">Mobile</span><p className="font-medium text-slate-900 mt-0.5 tabular-nums">{viewStaff.mobile || '—'}</p></div>
              <div><span className="text-slate-500">Email</span><p className="font-medium text-slate-900 mt-0.5">{viewStaff.email || '—'}</p></div>
              <div className="col-span-2"><span className="text-slate-500">Address</span><p className="font-medium text-slate-900 mt-0.5">{viewStaff.address || '—'}</p></div>
              <div className="col-span-2"><span className="text-slate-500">Assigned Classes</span><p className="font-medium text-slate-900 mt-0.5">{viewStaff.assignedClassIds.map((id) => classes.find((c) => c.id === id)?.name || '').filter(Boolean).join(', ') || 'None'}</p></div>
              <div className="col-span-2"><span className="text-slate-500">Assigned Subjects</span><p className="font-medium text-slate-900 mt-0.5">{viewStaff.assignedSubjects.join(', ') || 'None'}</p></div>
            </div>
          </div>
        )}
      </Modal>

      <ConfirmDialog
        open={Boolean(confirmDelete)}
        title="Delete Staff Record"
        message={`Delete "${confirmDelete?.employeeName}" from staff directory?`}
        confirmLabel="Delete"
        destructive
        busy={busy}
        onConfirm={handleDelete}
        onCancel={() => setConfirmDelete(null)}
      />
    </div>
  );
}
