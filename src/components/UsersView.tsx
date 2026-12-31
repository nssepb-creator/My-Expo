import React, { useState } from 'react';
import { Plus, KeyRound, Pencil, Trash2, CheckCircle2, XCircle } from 'lucide-react';
import type { ErpUser, PasswordResetRequest, Student, UserRole } from '../types/erp';
import { deleteRecord, hashPasswordOnServer, logAudit, makeSafeId, saveRecord } from '../lib/erpService';
import { Modal } from './Modal';
import { ConfirmDialog } from './ConfirmDialog';

interface UsersViewProps {
  users: ErpUser[];
  students: Student[];
  resetRequests: PasswordResetRequest[];
  firebaseUid: string;
  actorName: string;
  onRefresh: () => Promise<void>;
  onNotify: (type: 'success' | 'error' | 'info', text: string) => void;
}

export function UsersView({
  users,
  students,
  resetRequests,
  firebaseUid,
  actorName,
  onRefresh,
  onNotify,
}: UsersViewProps) {
  const [subTab, setSubTab] = useState<'accounts' | 'resets'>('accounts');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<ErpUser | null>(null);
  const [username, setUsername] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [role, setRole] = useState<UserRole>('parent');
  const [password, setPassword] = useState('');
  const [isActive, setIsActive] = useState(true);
  const [linkedStudentIds, setLinkedStudentIds] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState<ErpUser | null>(null);

  const openNew = () => {
    setEditing(null);
    setUsername('');
    setDisplayName('');
    setEmail('');
    setRole('parent');
    setPassword('');
    setIsActive(true);
    setLinkedStudentIds([]);
    setModalOpen(true);
  };

  const openEdit = (u: ErpUser) => {
    setEditing(u);
    setUsername(u.username);
    setDisplayName(u.displayName);
    setEmail(u.email || '');
    setRole(u.role);
    setPassword('');
    setIsActive(u.isActive);
    setLinkedStudentIds(u.linkedStudentIds || []);
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const uname = username.trim();
    if (uname.length < 3 || !displayName.trim()) {
      onNotify('error', 'Username (min 3 chars) and display name are required.');
      return;
    }
    if (!editing && password.length < 4) {
      onNotify('error', 'Password must be at least 4 characters for new accounts.');
      return;
    }
    const dup = users.find((u) => u.id !== editing?.id && u.username.toLowerCase() === uname.toLowerCase());
    if (dup) {
      onNotify('error', `Username "${uname}" is already in use.`);
      return;
    }
    setBusy(true);
    try {
      const id = editing?.id || makeSafeId('usr', uname);
      const now = new Date().toISOString();
      let passwordHash = editing?.passwordHash || '';
      let passwordSalt = editing?.passwordSalt || '';
      if (password.length > 0) {
        const hashed = await hashPasswordOnServer(password);
        passwordHash = hashed.hash;
        passwordSalt = hashed.salt;
      }
      await saveRecord('erp_users', id, {
        username: uname.slice(0, 80),
        role,
        displayName: displayName.trim().slice(0, 160),
        email: email.trim().slice(0, 160),
        linkedEntityId: editing?.linkedEntityId || '',
        linkedStudentIds: role === 'parent' ? linkedStudentIds.slice(0, 20) : [],
        passwordHash,
        passwordSalt,
        mustChangePassword: false,
        isActive,
        firebaseUid: editing?.firebaseUid || firebaseUid,
        createdAt: editing?.createdAt || now,
        updatedAt: now,
      });
      await logAudit({
        action: editing ? 'User Account Updated' : 'User Account Created',
        module: 'User Management',
        severity: 'info',
        actorName,
        actorRole: 'admin',
        details: `${editing ? 'Updated' : 'Created'} ${role} user "${uname}".`,
      });
      await onRefresh();
      setModalOpen(false);
      onNotify('success', `User account "${uname}" saved.`);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Failed to save user.');
    } finally {
      setBusy(false);
    }
  };

  const handleResolveReset = async (req: PasswordResetRequest, status: 'resolved' | 'dismissed') => {
    try {
      await saveRecord('password_reset_requests', req.id, {
        ...req,
        status,
        resolvedAt: new Date().toISOString(),
      });
      await onRefresh();
      onNotify('success', `Reset request marked as ${status}.`);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Could not update request.');
    }
  };

  const handleDelete = async () => {
    if (!confirmDelete) return;
    if (confirmDelete.username.toLowerCase() === 'admin' && confirmDelete.role === 'admin') {
      onNotify('error', 'Cannot delete the primary administrator account.');
      setConfirmDelete(null);
      return;
    }
    setBusy(true);
    try {
      await deleteRecord('erp_users', confirmDelete.id);
      await onRefresh();
      setConfirmDelete(null);
      onNotify('success', 'Account deleted.');
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Delete failed.');
    } finally {
      setBusy(false);
    }
  };

  const pendingCount = resetRequests.filter((r) => r.status === 'pending').length;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg">
          <button type="button" onClick={() => setSubTab('accounts')} className={`px-3.5 py-1.5 text-xs font-medium rounded-md cursor-pointer ${subTab === 'accounts' ? 'bg-white text-blue-700 shadow-sm' : 'text-slate-600'}`}>
            User Accounts ({users.length})
          </button>
          <button type="button" onClick={() => setSubTab('resets')} className={`px-3.5 py-1.5 text-xs font-medium rounded-md cursor-pointer ${subTab === 'resets' ? 'bg-white text-blue-700 shadow-sm' : 'text-slate-600'}`}>
            Reset Requests ({pendingCount} pending)
          </button>
        </div>

        {subTab === 'accounts' && (
          <button type="button" onClick={openNew} className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-blue-700 rounded-lg hover:bg-blue-800 cursor-pointer">
            <Plus className="w-4 h-4" /> Create Account
          </button>
        )}
      </div>

      {subTab === 'accounts' ? (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                <tr>
                  <th className="px-4 py-3">Display Name</th>
                  <th className="px-4 py-3">Username</th>
                  <th className="px-4 py-3">Role</th>
                  <th className="px-4 py-3">Linked Children</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {users.map((u) => (
                  <tr key={u.id}>
                    <td className="px-4 py-2.5 font-medium text-slate-900">{u.displayName}</td>
                    <td className="px-4 py-2.5 font-mono text-xs text-slate-700">{u.username}</td>
                    <td className="px-4 py-2.5 text-xs capitalize text-slate-700">{u.role}</td>
                    <td className="px-4 py-2.5 text-xs text-slate-600 max-w-xs truncate">
                      {u.role === 'parent'
                        ? (u.linkedStudentIds || []).map((sid) => students.find((s) => s.id === sid)?.studentName || sid).join(', ') || 'None'
                        : '—'}
                    </td>
                    <td className="px-4 py-2.5 text-xs">
                      <span className={u.isActive ? 'text-emerald-700 font-medium' : 'text-red-600 font-medium'}>
                        {u.isActive ? 'Active' : 'Disabled'}
                      </span>
                      {u.mustChangePassword && <span className="ml-2 text-amber-700">· Reset req.</span>}
                    </td>
                    <td className="px-4 py-2.5 text-right whitespace-nowrap">
                      <button type="button" onClick={() => openEdit(u)} className="p-1.5 text-slate-500 hover:text-blue-700 cursor-pointer" title="Edit / Reset Password">
                        <Pencil className="w-4 h-4" />
                      </button>
                      <button type="button" onClick={() => setConfirmDelete(u)} className="p-1.5 text-slate-500 hover:text-red-600 cursor-pointer" title="Delete account">
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          {resetRequests.length === 0 ? (
            <div className="p-10 text-center text-sm text-slate-500">No password reset requests submitted.</div>
          ) : (
            <div className="divide-y divide-slate-100">
              {resetRequests.map((r) => (
                <div key={r.id} className="p-4 flex flex-wrap items-center justify-between gap-4 text-xs">
                  <div>
                    <div className="flex items-center gap-2 font-semibold text-slate-900">
                      <KeyRound className="w-3.5 h-3.5 text-amber-600" />
                      <span className="font-mono">{r.username}</span>
                      <span className="capitalize text-slate-500 font-normal">({r.role})</span>
                    </div>
                    <p className="text-slate-600 mt-1">{r.contactInfo || 'No contact'} · {r.note || 'No note'} · {r.createdAt.slice(0, 10)}</p>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="capitalize font-medium text-slate-600">{r.status}</span>
                    {r.status === 'pending' && (
                      <>
                        <button
                          type="button"
                          onClick={() => handleResolveReset(r, 'resolved')}
                          className="inline-flex items-center gap-1 px-2.5 py-1 bg-emerald-50 text-emerald-700 border border-emerald-200 rounded cursor-pointer"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" /> Resolve
                        </button>
                        <button
                          type="button"
                          onClick={() => handleResolveReset(r, 'dismissed')}
                          className="inline-flex items-center gap-1 px-2.5 py-1 bg-slate-50 text-slate-700 border border-slate-200 rounded cursor-pointer"
                        >
                          <XCircle className="w-3.5 h-3.5" /> Dismiss
                        </button>
                      </>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? `Edit Account: ${editing.username}` : 'Create Portal User Account'}
        subtitle="Create Parent, Teacher, or Administrator credentials. Passwords are stored strictly as scrypt hashes."
        size="md"
        footer={
          <>
            <button type="button" onClick={() => setModalOpen(false)} className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg cursor-pointer">Cancel</button>
            <button type="submit" form="user-form" disabled={busy} className="px-4 py-2 text-sm font-semibold text-white bg-blue-700 rounded-lg hover:bg-blue-800 cursor-pointer">
              {busy ? 'Saving…' : 'Save Account'}
            </button>
          </>
        }
      >
        <form id="user-form" onSubmit={handleSave} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Portal Role *</label>
              <select value={role} onChange={(e) => setRole(e.target.value as UserRole)} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white">
                <option value="parent">Parent</option>
                <option value="teacher">Staff / Teacher</option>
                <option value="admin">Administrator</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Username *</label>
              <input required value={username} onChange={(e) => setUsername(e.target.value)} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono" />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Display Name *</label>
              <input required value={displayName} onChange={(e) => setDisplayName(e.target.value)} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Email (optional)</label>
              <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Password {editing ? '(leave blank to keep existing)' : '*'}
              </label>
              <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="Min 4 characters" className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
            </div>
          </div>

          {role === 'parent' && (
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-2">Link Children to this Parent Account</label>
              <div className="max-h-44 overflow-y-auto border border-slate-200 rounded-lg p-3 bg-slate-50/50 space-y-1.5 text-xs">
                {students.length === 0 ? (
                  <p className="text-slate-400">No students registered yet.</p>
                ) : (
                  students.map((st) => (
                    <label key={st.id} className="flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={linkedStudentIds.includes(st.id)}
                        onChange={() =>
                          setLinkedStudentIds((prev) =>
                            prev.includes(st.id) ? prev.filter((x) => x !== st.id) : [...prev, st.id],
                          )
                        }
                      />
                      <span>
                        {st.studentName} · <span className="font-mono text-slate-500">{st.registrationNo}</span> · {st.className} {st.section}
                      </span>
                    </label>
                  ))
                )}
              </div>
            </div>
          )}

          <label className="flex items-center gap-2 text-sm text-slate-700 cursor-pointer">
            <input type="checkbox" checked={isActive} onChange={(e) => setIsActive(e.target.checked)} />
            Account active
          </label>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(confirmDelete)}
        title="Delete User Account"
        message={`Delete portal account "${confirmDelete?.username}"?`}
        confirmLabel="Delete"
        destructive
        busy={busy}
        onConfirm={handleDelete}
        onCancel={() => setConfirmDelete(null)}
      />
    </div>
  );
}
