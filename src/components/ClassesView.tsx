import React, { useState } from 'react';
import { Plus, Pencil, Trash2, BookOpen, Layers } from 'lucide-react';
import type { SchoolClass, StaffMember, Student, Subject } from '../types/erp';
import { deleteRecord, logAudit, makeSafeId, saveRecord } from '../lib/erpService';
import { Modal } from './Modal';
import { ConfirmDialog } from './ConfirmDialog';

interface ClassesViewProps {
  classes: SchoolClass[];
  subjects: Subject[];
  staff: StaffMember[];
  students: Student[];
  actorName: string;
  onRefresh: () => Promise<void>;
  onNotify: (type: 'success' | 'error' | 'info', text: string) => void;
}

export function ClassesView({
  classes,
  subjects,
  staff,
  students,
  actorName,
  onRefresh,
  onNotify,
}: ClassesViewProps) {
  const [subTab, setSubTab] = useState<'classes' | 'subjects'>('classes');
  const [classModalOpen, setClassModalOpen] = useState(false);
  const [editingClass, setEditingClass] = useState<SchoolClass | null>(null);
  const [className, setClassName] = useState('');
  const [classCode, setClassCode] = useState('');
  const [classOrder, setClassOrder] = useState(1);
  const [inChargeId, setInChargeId] = useState('');
  const [sectionsText, setSectionsText] = useState('A, B');
  const [selectedSubjects, setSelectedSubjects] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);

  const [subjectModalOpen, setSubjectModalOpen] = useState(false);
  const [editingSubject, setEditingSubject] = useState<Subject | null>(null);
  const [subName, setSubName] = useState('');
  const [subCode, setSubCode] = useState('');
  const [subMax, setSubMax] = useState(100);
  const [subPass, setSubPass] = useState(40);
  const [subWeight, setSubWeight] = useState(1);

  const [confirmDelete, setConfirmDelete] = useState<{ type: 'class' | 'subject'; id: string; label: string } | null>(null);

  const openNewClass = () => {
    setEditingClass(null);
    setClassName('');
    setClassCode('');
    setClassOrder(classes.length + 1);
    setInChargeId('');
    setSectionsText('A');
    setSelectedSubjects(subjects.slice(0, 5).map((s) => s.name));
    setClassModalOpen(true);
  };

  const openEditClass = (cls: SchoolClass) => {
    setEditingClass(cls);
    setClassName(cls.name);
    setClassCode(cls.code || '');
    setClassOrder(cls.order ?? 1);
    setInChargeId(cls.inChargeStaffId || '');
    setSectionsText(cls.sections.join(', '));
    setSelectedSubjects(cls.subjects || []);
    setClassModalOpen(true);
  };

  const handleSaveClass = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = className.trim();
    if (!trimmed) {
      onNotify('error', 'Class name is required.');
      return;
    }
    const sections = Array.from(
      new Set(
        sectionsText
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean),
      ),
    ).slice(0, 20);
    if (sections.length === 0) {
      onNotify('error', 'Add at least one section.');
      return;
    }
    setBusy(true);
    try {
      const id = editingClass?.id || makeSafeId('cls', trimmed);
      const now = new Date().toISOString();
      await saveRecord('classes', id, {
        name: trimmed.slice(0, 80),
        code: (classCode.trim() || trimmed.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 12)).slice(0, 40),
        order: Number(classOrder) || 1,
        inChargeStaffId: inChargeId,
        sections,
        subjects: selectedSubjects.slice(0, 30),
        isActive: true,
        createdAt: editingClass?.createdAt || now,
        updatedAt: now,
      });
      await logAudit({
        action: editingClass ? 'Class Updated' : 'Class Created',
        module: 'Classes & Sections',
        severity: 'info',
        actorName,
        actorRole: 'admin',
        details: `${editingClass ? 'Updated' : 'Created'} class "${trimmed}" with sections [${sections.join(', ')}].`,
      });
      await onRefresh();
      setClassModalOpen(false);
      onNotify('success', `Class "${trimmed}" saved.`);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Could not save class.');
    } finally {
      setBusy(false);
    }
  };

  const openNewSubject = () => {
    setEditingSubject(null);
    setSubName('');
    setSubCode('');
    setSubMax(100);
    setSubPass(40);
    setSubWeight(1);
    setSubjectModalOpen(true);
  };

  const openEditSubject = (sub: Subject) => {
    setEditingSubject(sub);
    setSubName(sub.name);
    setSubCode(sub.code || '');
    setSubMax(sub.maxMarksDefault);
    setSubPass(sub.passingMarksDefault);
    setSubWeight(sub.weightage ?? 1);
    setSubjectModalOpen(true);
  };

  const handleSaveSubject = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = subName.trim();
    if (!trimmed) {
      onNotify('error', 'Subject name is required.');
      return;
    }
    setBusy(true);
    try {
      const id = editingSubject?.id || makeSafeId('sub', trimmed);
      await saveRecord('subjects', id, {
        name: trimmed.slice(0, 100),
        code: (subCode.trim() || trimmed.slice(0, 6).toUpperCase()).slice(0, 40),
        maxMarksDefault: Math.max(1, Number(subMax) || 100),
        passingMarksDefault: Math.max(0, Number(subPass) || 40),
        weightage: Number(subWeight) || 1,
        isActive: true,
        createdAt: editingSubject?.createdAt || new Date().toISOString(),
      });
      await logAudit({
        action: editingSubject ? 'Subject Updated' : 'Subject Created',
        module: 'Classes & Sections',
        severity: 'info',
        actorName,
        actorRole: 'admin',
        details: `${editingSubject ? 'Updated' : 'Created'} subject "${trimmed}".`,
      });
      await onRefresh();
      setSubjectModalOpen(false);
      onNotify('success', `Subject "${trimmed}" saved.`);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Could not save subject.');
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!confirmDelete) return;
    setBusy(true);
    try {
      if (confirmDelete.type === 'class') {
        const assignedCount = students.filter((s) => s.classId === confirmDelete.id).length;
        if (assignedCount > 0) {
          onNotify('error', `Cannot delete "${confirmDelete.label}" because ${assignedCount} student(s) are assigned to it.`);
          setConfirmDelete(null);
          return;
        }
        await deleteRecord('classes', confirmDelete.id);
      } else {
        await deleteRecord('subjects', confirmDelete.id);
      }
      await logAudit({
        action: confirmDelete.type === 'class' ? 'Class Deleted' : 'Subject Deleted',
        module: 'Classes & Sections',
        severity: 'warning',
        actorName,
        actorRole: 'admin',
        details: `Deleted ${confirmDelete.type} "${confirmDelete.label}".`,
      });
      await onRefresh();
      setConfirmDelete(null);
      onNotify('success', `Deleted "${confirmDelete.label}".`);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Delete failed.');
    } finally {
      setBusy(false);
    }
  };

  const toggleSubjectInClass = (name: string) => {
    setSelectedSubjects((prev) => (prev.includes(name) ? prev.filter((x) => x !== name) : [...prev, name]));
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg">
          <button
            type="button"
            onClick={() => setSubTab('classes')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium rounded-md cursor-pointer ${
              subTab === 'classes' ? 'bg-white text-blue-700 shadow-sm' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Layers className="w-3.5 h-3.5" />
            Classes &amp; Sections ({classes.length})
          </button>
          <button
            type="button"
            onClick={() => setSubTab('subjects')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium rounded-md cursor-pointer ${
              subTab === 'subjects' ? 'bg-white text-blue-700 shadow-sm' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <BookOpen className="w-3.5 h-3.5" />
            Subjects ({subjects.length})
          </button>
        </div>

        <button
          type="button"
          onClick={subTab === 'classes' ? openNewClass : openNewSubject}
          className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-blue-700 rounded-lg hover:bg-blue-800 cursor-pointer whitespace-nowrap"
        >
          <Plus className="w-4 h-4" />
          {subTab === 'classes' ? 'Add Class' : 'Add Subject'}
        </button>
      </div>

      {subTab === 'classes' ? (
        classes.length === 0 ? (
          <div className="bg-white border border-slate-200 rounded-xl p-10 text-center">
            <p className="text-sm font-medium text-slate-800">No classes configured yet</p>
            <p className="text-xs text-slate-500 mt-1 mb-4">Add dynamic classes, sections, subjects, and class in-charge teachers. All forms update automatically.</p>
            <button
              type="button"
              onClick={openNewClass}
              className="px-4 py-2 text-xs font-semibold text-white bg-blue-700 rounded-lg hover:bg-blue-800 cursor-pointer"
            >
              Add First Class
            </button>
          </div>
        ) : (
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-sm text-left">
                <thead className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                  <tr>
                    <th className="px-4 py-3">Class</th>
                    <th className="px-4 py-3">Sections</th>
                    <th className="px-4 py-3">Subjects</th>
                    <th className="px-4 py-3">Class In-Charge</th>
                    <th className="px-4 py-3 text-right">Students</th>
                    <th className="px-4 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {classes.map((cls) => {
                    const count = students.filter((s) => s.classId === cls.id).length;
                    const inCharge = staff.find((st) => st.id === cls.inChargeStaffId)?.employeeName || 'Unassigned';
                    return (
                      <tr key={cls.id} className="hover:bg-slate-50/70">
                        <td className="px-4 py-3 font-medium text-slate-900">
                          {cls.name}
                          <span className="ml-2 text-xs text-slate-400 font-mono">{cls.code}</span>
                        </td>
                        <td className="px-4 py-3 text-xs text-slate-700">{cls.sections.join(', ')}</td>
                        <td className="px-4 py-3 text-xs text-slate-600 max-w-xs truncate">
                          {cls.subjects.length ? cls.subjects.join(', ') : 'None assigned'}
                        </td>
                        <td className="px-4 py-3 text-xs text-slate-700">{inCharge}</td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-800">{count}</td>
                        <td className="px-4 py-3 text-right whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => openEditClass(cls)}
                            className="p-1.5 text-slate-500 hover:text-blue-700 cursor-pointer"
                            title="Edit class"
                          >
                            <Pencil className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDelete({ type: 'class', id: cls.id, label: cls.name })}
                            className="p-1.5 text-slate-500 hover:text-red-600 cursor-pointer"
                            title="Delete unused class"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )
      ) : subjects.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-10 text-center">
          <p className="text-sm font-medium text-slate-800">No subjects configured yet</p>
          <p className="text-xs text-slate-500 mt-1 mb-4">Add subjects like Mathematics, English, Science, and Urdu to assign them to classes and exams.</p>
          <button
            type="button"
            onClick={openNewSubject}
            className="px-4 py-2 text-xs font-semibold text-white bg-blue-700 rounded-lg hover:bg-blue-800 cursor-pointer"
          >
            Add First Subject
          </button>
        </div>
      ) : (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                <tr>
                  <th className="px-4 py-3">Subject</th>
                  <th className="px-4 py-3">Code</th>
                  <th className="px-4 py-3 text-right">Default Max Marks</th>
                  <th className="px-4 py-3 text-right">Default Passing</th>
                  <th className="px-4 py-3 text-right">Weightage</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {subjects.map((sub) => (
                  <tr key={sub.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3 font-medium text-slate-900">{sub.name}</td>
                    <td className="px-4 py-3 text-xs text-slate-500 font-mono">{sub.code}</td>
                    <td className="px-4 py-3 text-right tabular-nums text-slate-700">{sub.maxMarksDefault}</td>
                    <td className="px-4 py-3 text-right tabular-nums text-slate-700">{sub.passingMarksDefault}</td>
                    <td className="px-4 py-3 text-right tabular-nums text-slate-700">{sub.weightage}x</td>
                    <td className="px-4 py-3 text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => openEditSubject(sub)}
                        className="p-1.5 text-slate-500 hover:text-blue-700 cursor-pointer"
                        title="Edit subject"
                      >
                        <Pencil className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDelete({ type: 'subject', id: sub.id, label: sub.name })}
                        className="p-1.5 text-slate-500 hover:text-red-600 cursor-pointer"
                        title="Delete subject"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Class Modal */}
      <Modal
        open={classModalOpen}
        onClose={() => setClassModalOpen(false)}
        title={editingClass ? `Edit Class: ${editingClass.name}` : 'Create New Class'}
        size="md"
        footer={
          <>
            <button
              type="button"
              onClick={() => setClassModalOpen(false)}
              className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              form="class-form"
              disabled={busy}
              className="px-4 py-2 text-sm font-semibold text-white bg-blue-700 rounded-lg hover:bg-blue-800 disabled:opacity-50 cursor-pointer"
            >
              {busy ? 'Saving…' : 'Save Class'}
            </button>
          </>
        }
      >
        <form id="class-form" onSubmit={handleSaveClass} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-slate-700 mb-1">Class Name</label>
              <input
                type="text"
                required
                value={className}
                onChange={(e) => setClassName(e.target.value)}
                placeholder="e.g. Grade 5, Nursery, Class 10"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Sort Order</label>
              <input
                type="number"
                value={classOrder}
                onChange={(e) => setClassOrder(Number(e.target.value))}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg tabular-nums"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Sections (comma-separated)</label>
              <input
                type="text"
                required
                value={sectionsText}
                onChange={(e) => setSectionsText(e.target.value)}
                placeholder="A, B, C"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Class In-Charge Teacher</label>
              <select
                value={inChargeId}
                onChange={(e) => setInChargeId(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                <option value="">Unassigned</option>
                {staff
                  .filter((st) => st.employmentStatus === 'active')
                  .map((st) => (
                    <option key={st.id} value={st.id}>
                      {st.employeeName} ({st.designation})
                    </option>
                  ))}
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-2">Assigned Subjects</label>
            {subjects.length === 0 ? (
              <p className="text-xs text-slate-500">Add subjects in the Subjects tab first to assign them here.</p>
            ) : (
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 max-h-48 overflow-y-auto border border-slate-200 rounded-lg p-3 bg-slate-50/50">
                {subjects.map((sub) => (
                  <label key={sub.id} className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={selectedSubjects.includes(sub.name)}
                      onChange={() => toggleSubjectInClass(sub.name)}
                      className="rounded border-slate-300 text-blue-700"
                    />
                    <span className="truncate">{sub.name}</span>
                  </label>
                ))}
              </div>
            )}
          </div>
        </form>
      </Modal>

      {/* Subject Modal */}
      <Modal
        open={subjectModalOpen}
        onClose={() => setSubjectModalOpen(false)}
        title={editingSubject ? `Edit Subject: ${editingSubject.name}` : 'Add Subject'}
        size="sm"
        footer={
          <>
            <button
              type="button"
              onClick={() => setSubjectModalOpen(false)}
              className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              form="subject-form"
              disabled={busy}
              className="px-4 py-2 text-sm font-semibold text-white bg-blue-700 rounded-lg hover:bg-blue-800 disabled:opacity-50 cursor-pointer"
            >
              {busy ? 'Saving…' : 'Save Subject'}
            </button>
          </>
        }
      >
        <form id="subject-form" onSubmit={handleSaveSubject} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Subject Name</label>
            <input
              type="text"
              required
              value={subName}
              onChange={(e) => setSubName(e.target.value)}
              placeholder="e.g. Mathematics"
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Subject Code</label>
            <input
              type="text"
              value={subCode}
              onChange={(e) => setSubCode(e.target.value)}
              placeholder="e.g. MATH"
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>
          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Max Marks</label>
              <input
                type="number"
                required
                min={1}
                max={1000}
                value={subMax}
                onChange={(e) => setSubMax(Number(e.target.value))}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg tabular-nums"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Passing</label>
              <input
                type="number"
                required
                min={0}
                max={1000}
                value={subPass}
                onChange={(e) => setSubPass(Number(e.target.value))}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg tabular-nums"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Weightage</label>
              <input
                type="number"
                step="0.1"
                min={0.1}
                max={10}
                value={subWeight}
                onChange={(e) => setSubWeight(Number(e.target.value))}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg tabular-nums"
              />
            </div>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(confirmDelete)}
        title={`Delete ${confirmDelete?.type === 'class' ? 'Class' : 'Subject'}`}
        message={`Are you sure you want to delete "${confirmDelete?.label}"? This action cannot be undone.`}
        confirmLabel="Delete"
        destructive
        busy={busy}
        onConfirm={handleConfirmDelete}
        onCancel={() => setConfirmDelete(null)}
      />
    </div>
  );
}
