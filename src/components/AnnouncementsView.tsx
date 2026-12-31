import React, { useMemo, useState } from 'react';
import { Plus, Pin, Trash2, Pencil } from 'lucide-react';
import type { Announcement, AnnouncementCategory, SchoolClass, UserRole } from '../types/erp';
import { deleteRecord, logAudit, makeSafeId, saveRecord } from '../lib/erpService';
import { Modal } from './Modal';
import { ConfirmDialog } from './ConfirmDialog';

interface AnnouncementsViewProps {
  announcements: Announcement[];
  classes: SchoolClass[];
  userRole: UserRole;
  actorName: string;
  onRefresh: () => Promise<void>;
  onNotify: (type: 'success' | 'error' | 'info', text: string) => void;
}

const CATEGORIES: AnnouncementCategory[] = [
  'General',
  'Holiday',
  'Examination',
  'Parent Meeting',
  'Event',
  'Emergency',
];

export function AnnouncementsView({
  announcements,
  classes,
  userRole,
  actorName,
  onRefresh,
  onNotify,
}: AnnouncementsViewProps) {
  const isAdmin = userRole === 'admin';
  const [filterCat, setFilterCat] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Announcement | null>(null);
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState<AnnouncementCategory>('General');
  const [body, setBody] = useState('');
  const [audience, setAudience] = useState<Announcement['audience']>('all');
  const [targetClassId, setTargetClassId] = useState('');
  const [targetDate, setTargetDate] = useState('');
  const [isPinned, setIsPinned] = useState(false);
  const [busy, setBusy] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState<Announcement | null>(null);

  const visible = useMemo(() => {
    return announcements.filter((a) => {
      if (userRole === 'teacher' && a.audience === 'parents') return false;
      if (userRole === 'parent' && a.audience === 'teachers') return false;
      if (filterCat && a.category !== filterCat) return false;
      return true;
    });
  }, [announcements, userRole, filterCat]);

  const openNew = () => {
    setEditing(null);
    setTitle('');
    setCategory('General');
    setBody('');
    setAudience('all');
    setTargetClassId('');
    setTargetDate('');
    setIsPinned(false);
    setModalOpen(true);
  };

  const openEdit = (a: Announcement) => {
    setEditing(a);
    setTitle(a.title);
    setCategory(a.category);
    setBody(a.body);
    setAudience(a.audience);
    setTargetClassId(a.targetClassId || '');
    setTargetDate(a.targetDate || '');
    setIsPinned(Boolean(a.isPinned));
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !body.trim()) {
      onNotify('error', 'Title and announcement message are required.');
      return;
    }
    setBusy(true);
    try {
      const id = editing?.id || makeSafeId('ann');
      const now = new Date().toISOString();
      await saveRecord('announcements', id, {
        title: title.trim().slice(0, 200),
        category,
        body: body.trim().slice(0, 3000),
        audience,
        targetClassId: audience === 'class' ? targetClassId : '',
        targetDate: targetDate.slice(0, 30),
        isPinned,
        authorName: actorName,
        authorRole: userRole,
        createdAt: editing?.createdAt || now,
        updatedAt: now,
      });
      await logAudit({
        action: editing ? 'Announcement Updated' : 'Announcement Published',
        module: 'Announcements',
        severity: 'info',
        actorName,
        actorRole: userRole,
        details: `Published notice "${title.trim()}" (${category}, audience: ${audience}).`,
      });
      await onRefresh();
      setModalOpen(false);
      onNotify('success', 'Announcement published.');
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Failed to publish notice.');
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async () => {
    if (!confirmDelete) return;
    setBusy(true);
    try {
      await deleteRecord('announcements', confirmDelete.id);
      await onRefresh();
      setConfirmDelete(null);
      onNotify('success', 'Announcement deleted.');
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Delete failed.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <select value={filterCat} onChange={(e) => setFilterCat(e.target.value)} className="px-3 py-2 bg-white border border-slate-300 rounded-lg">
            <option value="">All Categories</option>
            {CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
          </select>
          <span className="text-slate-500">
            In-app notices active · Email / SMS / WhatsApp gateways are not connected
          </span>
        </div>
        {isAdmin && (
          <button
            type="button"
            onClick={openNew}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-blue-700 rounded-lg hover:bg-blue-800 cursor-pointer"
          >
            <Plus className="w-4 h-4" /> Publish Notice
          </button>
        )}
      </div>

      {visible.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-10 text-center text-sm text-slate-500">
          No announcements published yet.
        </div>
      ) : (
        <div className="space-y-3">
          {visible.map((a) => (
            <div key={a.id} className="bg-white border border-slate-200 rounded-xl p-5">
              <div className="flex items-start justify-between gap-4">
                <div className="min-w-0">
                  <div className="flex items-center gap-2 text-xs text-slate-500 mb-1">
                    {a.isPinned && <Pin className="w-3.5 h-3.5 text-blue-700" />}
                    <span className={a.category === 'Emergency' ? 'text-red-700 font-semibold' : 'font-medium text-blue-700'}>
                      {a.category}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="capitalize">Audience: {a.audience}</span>
                    <span aria-hidden="true">·</span>
                    <span className="tabular-nums">{a.targetDate || a.createdAt.slice(0, 10)}</span>
                  </div>
                  <h3 className="text-base font-semibold text-slate-900">{a.title}</h3>
                </div>
                {isAdmin && (
                  <div className="flex items-center gap-1 shrink-0">
                    <button type="button" onClick={() => openEdit(a)} className="p-1.5 text-slate-400 hover:text-blue-700 cursor-pointer"><Pencil className="w-4 h-4" /></button>
                    <button type="button" onClick={() => setConfirmDelete(a)} className="p-1.5 text-slate-400 hover:text-red-600 cursor-pointer"><Trash2 className="w-4 h-4" /></button>
                  </div>
                )}
              </div>
              <p className="text-sm text-slate-700 mt-2.5 whitespace-pre-wrap leading-relaxed">{a.body}</p>
            </div>
          ))}
        </div>
      )}

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? 'Edit Announcement' : 'Publish School Notice'}
        size="md"
        footer={
          <>
            <button type="button" onClick={() => setModalOpen(false)} className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg cursor-pointer">Cancel</button>
            <button type="submit" form="ann-form" disabled={busy} className="px-4 py-2 text-sm font-semibold text-white bg-blue-700 rounded-lg hover:bg-blue-800 disabled:opacity-50 cursor-pointer">
              {busy ? 'Publishing…' : 'Publish'}
            </button>
          </>
        }
      >
        <form id="ann-form" onSubmit={handleSave} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Notice Title *</label>
            <input required value={title} onChange={(e) => setTitle(e.target.value)} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Category</label>
              <select value={category} onChange={(e) => setCategory(e.target.value as AnnouncementCategory)} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white">
                {CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Audience</label>
              <select value={audience} onChange={(e) => setAudience(e.target.value as Announcement['audience'])} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white">
                <option value="all">All Portals (Staff &amp; Parents)</option>
                <option value="teachers">Staff / Teachers Only</option>
                <option value="parents">Parents Only</option>
                <option value="class">Specific Class</option>
              </select>
            </div>
            {audience === 'class' && (
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Target Class</label>
                <select value={targetClassId} onChange={(e) => setTargetClassId(e.target.value)} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white">
                  <option value="">Select class</option>
                  {classes.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                </select>
              </div>
            )}
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Event / Notice Date</label>
              <input type="date" value={targetDate} onChange={(e) => setTargetDate(e.target.value)} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
            </div>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Message *</label>
            <textarea required rows={4} value={body} onChange={(e) => setBody(e.target.value)} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
          </div>
          <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
            <input type="checkbox" checked={isPinned} onChange={(e) => setIsPinned(e.target.checked)} />
            Pin announcement to the top of dashboards
          </label>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(confirmDelete)}
        title="Delete Announcement"
        message={`Delete "${confirmDelete?.title}"?`}
        confirmLabel="Delete"
        destructive
        busy={busy}
        onConfirm={handleDelete}
        onCancel={() => setConfirmDelete(null)}
      />
    </div>
  );
}
