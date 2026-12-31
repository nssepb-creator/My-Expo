import React, { useMemo, useState } from 'react';
import { Plus, Pencil, Trash2, Paperclip, Download } from 'lucide-react';
import type { DiaryEntry, SchoolClass, Subject, UserRole } from '../types/erp';
import { deleteRecord, logAudit, makeSafeId, saveRecord } from '../lib/erpService';
import { Modal } from './Modal';
import { ConfirmDialog } from './ConfirmDialog';

interface DiaryViewProps {
  entries: DiaryEntry[];
  classes: SchoolClass[];
  subjects: Subject[];
  userRole: UserRole;
  actorId: string;
  actorName: string;
  assignedClassIds?: string[];
  parentClassFilters?: Array<{ classId: string; section: string }>;
  onRefresh: () => Promise<void>;
  onNotify: (type: 'success' | 'error' | 'info', text: string) => void;
}

export function DiaryView({
  entries,
  classes,
  subjects,
  userRole,
  actorId,
  actorName,
  assignedClassIds = [],
  parentClassFilters = [],
  onRefresh,
  onNotify,
}: DiaryViewProps) {
  const isParent = userRole === 'parent';
  const isAdmin = userRole === 'admin';

  const [filterDate, setFilterDate] = useState('');
  const [filterClassId, setFilterClassId] = useState('');
  const [filterSubject, setFilterSubject] = useState('');

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<DiaryEntry | null>(null);
  const [date, setDate] = useState(new Date().toISOString().slice(0, 10));
  const [classId, setClassId] = useState('');
  const [section, setSection] = useState('');
  const [subject, setSubject] = useState('');
  const [title, setTitle] = useState('');
  const [homeworkDetails, setHomeworkDetails] = useState('');
  const [classworkDetails, setClassworkDetails] = useState('');
  const [instructions, setInstructions] = useState('');
  const [testAnnouncement, setTestAnnouncement] = useState('');
  const [submissionDate, setSubmissionDate] = useState('');
  const [teacherRemarks, setTeacherRemarks] = useState('');
  const [attachmentName, setAttachmentName] = useState('');
  const [attachmentData, setAttachmentData] = useState('');
  const [busy, setBusy] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState<DiaryEntry | null>(null);

  const allowedClasses = useMemo(() => {
    if (isAdmin) return classes;
    if (userRole === 'teacher') return classes.filter((c) => assignedClassIds.includes(c.id));
    return classes.filter((c) => parentClassFilters.some((f) => f.classId === c.id));
  }, [classes, isAdmin, userRole, assignedClassIds, parentClassFilters]);

  const filtered = useMemo(() => {
    return entries.filter((e) => {
      if (isParent) {
        const match = parentClassFilters.some(
          (f) => f.classId === e.classId && (!f.section || f.section === e.section),
        );
        if (!match) return false;
      } else if (userRole === 'teacher' && assignedClassIds.length > 0 && !assignedClassIds.includes(e.classId)) {
        return false;
      }
      if (filterDate && e.date !== filterDate) return false;
      if (filterClassId && e.classId !== filterClassId) return false;
      if (filterSubject && e.subject !== filterSubject) return false;
      return true;
    });
  }, [entries, isParent, parentClassFilters, userRole, assignedClassIds, filterDate, filterClassId, filterSubject]);

  const openNew = () => {
    const cls = allowedClasses[0] || classes[0];
    setEditing(null);
    setDate(new Date().toISOString().slice(0, 10));
    setClassId(cls?.id || '');
    setSection(cls?.sections[0] || '');
    setSubject(subjects[0]?.name || '');
    setTitle('');
    setHomeworkDetails('');
    setClassworkDetails('');
    setInstructions('');
    setTestAnnouncement('');
    setSubmissionDate('');
    setTeacherRemarks('');
    setAttachmentName('');
    setAttachmentData('');
    setModalOpen(true);
  };

  const openEdit = (d: DiaryEntry) => {
    setEditing(d);
    setDate(d.date);
    setClassId(d.classId);
    setSection(d.section);
    setSubject(d.subject);
    setTitle(d.title || '');
    setHomeworkDetails(d.homeworkDetails);
    setClassworkDetails(d.classworkDetails || '');
    setInstructions(d.instructions || '');
    setTestAnnouncement(d.testAnnouncement || '');
    setSubmissionDate(d.submissionDate || '');
    setTeacherRemarks(d.teacherRemarks || '');
    setAttachmentName(d.attachmentName || '');
    setAttachmentData(d.attachmentData || '');
    setModalOpen(true);
  };

  const handleAttachment = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (file.size > 260_000) {
      onNotify('error', 'Attachment must be smaller than 250 KB.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      setAttachmentName(file.name.slice(0, 180));
      setAttachmentData(String(reader.result));
    };
    reader.readAsDataURL(file);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const cls = classes.find((c) => c.id === classId);
    if (!cls || !section || !subject || !homeworkDetails.trim()) {
      onNotify('error', 'Fill in class, section, subject, and homework details.');
      return;
    }
    setBusy(true);
    try {
      const id = editing?.id || makeSafeId('dry');
      const now = new Date().toISOString();
      await saveRecord('diary_entries', id, {
        date,
        classId: cls.id,
        className: cls.name,
        section,
        subject,
        teacherId: editing?.teacherId || actorId,
        teacherName: editing?.teacherName || actorName,
        title: title.trim().slice(0, 200),
        homeworkDetails: homeworkDetails.trim().slice(0, 2000),
        classworkDetails: classworkDetails.trim().slice(0, 1200),
        instructions: instructions.trim().slice(0, 1000),
        testAnnouncement: testAnnouncement.trim().slice(0, 600),
        submissionDate: submissionDate.slice(0, 30),
        teacherRemarks: teacherRemarks.trim().slice(0, 500),
        attachmentName,
        attachmentData,
        createdAt: editing?.createdAt || now,
        updatedAt: now,
      });
      await logAudit({
        action: editing ? 'Diary Updated' : 'Homework Published',
        module: 'Student Diary',
        severity: 'info',
        actorName,
        actorRole: userRole,
        details: `${editing ? 'Updated' : 'Published'} diary for ${cls.name}-${section} (${subject}).`,
      });
      await onRefresh();
      setModalOpen(false);
      onNotify('success', 'Student diary entry published.');
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Failed to save diary entry.');
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async () => {
    if (!confirmDelete) return;
    setBusy(true);
    try {
      await deleteRecord('diary_entries', confirmDelete.id);
      await onRefresh();
      setConfirmDelete(null);
      onNotify('success', 'Diary entry deleted.');
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Delete failed.');
    } finally {
      setBusy(false);
    }
  };

  const downloadAttachment = (d: DiaryEntry) => {
    if (!d.attachmentData || !d.attachmentName) return;
    const link = document.createElement('a');
    link.href = d.attachmentData;
    link.download = d.attachmentName;
    link.click();
  };

  const formSections = classes.find((c) => c.id === classId)?.sections || [];

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <input type="date" value={filterDate} onChange={(e) => setFilterDate(e.target.value)} className="px-3 py-2 bg-white border border-slate-300 rounded-lg" />
          <select value={filterClassId} onChange={(e) => setFilterClassId(e.target.value)} className="px-3 py-2 bg-white border border-slate-300 rounded-lg">
            <option value="">All Classes</option>
            {allowedClasses.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
          <select value={filterSubject} onChange={(e) => setFilterSubject(e.target.value)} className="px-3 py-2 bg-white border border-slate-300 rounded-lg">
            <option value="">All Subjects</option>
            {subjects.map((s) => <option key={s.id} value={s.name}>{s.name}</option>)}
          </select>
          {(filterDate || filterClassId || filterSubject) && (
            <button type="button" onClick={() => { setFilterDate(''); setFilterClassId(''); setFilterSubject(''); }} className="text-blue-700 underline cursor-pointer">
              Clear
            </button>
          )}
        </div>

        {!isParent && (
          <button
            type="button"
            onClick={openNew}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-blue-700 rounded-lg hover:bg-blue-800 cursor-pointer whitespace-nowrap"
          >
            <Plus className="w-4 h-4" /> Publish Homework
          </button>
        )}
      </div>

      {filtered.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-10 text-center text-sm text-slate-500">
          No homework or diary entries found.
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {filtered.map((d) => {
            const canEdit = isAdmin || (userRole === 'teacher' && d.teacherId === actorId);
            return (
              <div key={d.id} className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between gap-3">
                <div>
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <p className="text-xs text-slate-500 tabular-nums">
                        {d.date} · {d.className} Section {d.section} · {d.subject}
                      </p>
                      <h4 className="text-sm font-semibold text-slate-900 mt-1">{d.title || `${d.subject} Homework`}</h4>
                    </div>
                    {canEdit && (
                      <div className="flex items-center gap-1 shrink-0">
                        <button type="button" onClick={() => openEdit(d)} className="p-1 text-slate-400 hover:text-blue-700 cursor-pointer" title="Edit"><Pencil className="w-3.5 h-3.5" /></button>
                        <button type="button" onClick={() => setConfirmDelete(d)} className="p-1 text-slate-400 hover:text-red-600 cursor-pointer" title="Delete"><Trash2 className="w-3.5 h-3.5" /></button>
                      </div>
                    )}
                  </div>

                  <p className="text-sm text-slate-700 mt-3 whitespace-pre-wrap leading-relaxed">{d.homeworkDetails}</p>
                  {d.classworkDetails && <p className="text-xs text-slate-600 mt-2"><strong>Classwork:</strong> {d.classworkDetails}</p>}
                  {d.instructions && <p className="text-xs text-slate-600 mt-1"><strong>Instructions:</strong> {d.instructions}</p>}
                  {d.testAnnouncement && <p className="text-xs text-blue-800 mt-1"><strong>Test Notice:</strong> {d.testAnnouncement}</p>}
                  {d.teacherRemarks && <p className="text-xs text-slate-500 mt-1"><strong>Remarks:</strong> {d.teacherRemarks}</p>}
                </div>

                <div className="pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
                  <span>By {d.teacherName}{d.submissionDate ? ` · Due ${d.submissionDate}` : ''}</span>
                  {d.attachmentName && d.attachmentData && (
                    <button
                      type="button"
                      onClick={() => downloadAttachment(d)}
                      className="inline-flex items-center gap-1 text-blue-700 font-medium hover:underline cursor-pointer"
                    >
                      <Download className="w-3.5 h-3.5" /> {d.attachmentName}
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? 'Edit Diary Entry' : 'Publish Homework / Diary Entry'}
        size="lg"
        footer={
          <>
            <button type="button" onClick={() => setModalOpen(false)} className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg cursor-pointer">Cancel</button>
            <button type="submit" form="diary-form" disabled={busy} className="px-4 py-2 text-sm font-semibold text-white bg-blue-700 rounded-lg hover:bg-blue-800 disabled:opacity-50 cursor-pointer">
              {busy ? 'Publishing…' : 'Publish Entry'}
            </button>
          </>
        }
      >
        <form id="diary-form" onSubmit={handleSave} className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Date *</label>
            <input type="date" required value={date} onChange={(e) => setDate(e.target.value)} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Submission Date</label>
            <input type="date" value={submissionDate} onChange={(e) => setSubmissionDate(e.target.value)} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Class *</label>
            <select required value={classId} onChange={(e) => { setClassId(e.target.value); setSection(classes.find((c) => c.id === e.target.value)?.sections[0] || ''); }} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white">
              <option value="">Select class</option>
              {allowedClasses.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Section *</label>
            <select required value={section} onChange={(e) => setSection(e.target.value)} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white">
              <option value="">Select section</option>
              {formSections.map((s) => <option key={s} value={s}>{s}</option>)}
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Subject *</label>
            <select required value={subject} onChange={(e) => setSubject(e.target.value)} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white">
              <option value="">Select subject</option>
              {subjects.map((s) => <option key={s.id} value={s.name}>{s.name}</option>)}
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Heading / Title</label>
            <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. Chapter 4 Practice" className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
          </div>
          <div className="sm:col-span-2">
            <label className="block text-xs font-semibold text-slate-700 mb-1">Daily Homework Details *</label>
            <textarea required rows={3} value={homeworkDetails} onChange={(e) => setHomeworkDetails(e.target.value)} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
          </div>
          <div className="sm:col-span-2">
            <label className="block text-xs font-semibold text-slate-700 mb-1">Classwork Summary</label>
            <textarea rows={2} value={classworkDetails} onChange={(e) => setClassworkDetails(e.target.value)} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Important Instructions</label>
            <input value={instructions} onChange={(e) => setInstructions(e.target.value)} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Test Announcement</label>
            <input value={testAnnouncement} onChange={(e) => setTestAnnouncement(e.target.value)} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
          </div>
          <div className="sm:col-span-2 flex flex-wrap items-center gap-3">
            <label className="inline-flex items-center gap-2 px-3 py-2 text-xs font-medium text-slate-700 bg-slate-50 border border-slate-300 rounded-lg cursor-pointer hover:bg-slate-100">
              <Paperclip className="w-3.5 h-3.5" />
              Attach Worksheet / Note (max 250 KB)
              <input type="file" onChange={handleAttachment} className="hidden" />
            </label>
            {attachmentName && <span className="text-xs text-blue-700">{attachmentName}</span>}
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(confirmDelete)}
        title="Delete Diary Entry"
        message="Remove this homework entry?"
        confirmLabel="Delete"
        destructive
        busy={busy}
        onConfirm={handleDelete}
        onCancel={() => setConfirmDelete(null)}
      />
    </div>
  );
}
