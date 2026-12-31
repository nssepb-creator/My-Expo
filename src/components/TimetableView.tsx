import React, { useMemo, useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import type { SchoolClass, StaffMember, Subject, TimetableSlot, UserRole } from '../types/erp';
import { DAYS_OF_WEEK } from '../types/erp';
import { deleteRecord, makeSafeId, saveRecord } from '../lib/erpService';
import { Modal } from './Modal';

interface TimetableViewProps {
  timetables: TimetableSlot[];
  classes: SchoolClass[];
  subjects: Subject[];
  staff: StaffMember[];
  userRole: UserRole;
  ownStaffId?: string;
  onRefresh: () => Promise<void>;
  onNotify: (type: 'success' | 'error' | 'info', text: string) => void;
}

export function TimetableView({
  timetables,
  classes,
  subjects,
  staff,
  userRole,
  ownStaffId,
  onRefresh,
  onNotify,
}: TimetableViewProps) {
  const isAdmin = userRole === 'admin';
  const [filterClassId, setFilterClassId] = useState(isAdmin ? classes[0]?.id || '' : '');
  const [modalOpen, setModalOpen] = useState(false);
  const [classId, setClassId] = useState(classes[0]?.id || '');
  const [section, setSection] = useState(classes[0]?.sections[0] || '');
  const [dayOfWeek, setDayOfWeek] = useState<TimetableSlot['dayOfWeek']>('Monday');
  const [periodNumber, setPeriodNumber] = useState(1);
  const [startTime, setStartTime] = useState('08:00');
  const [endTime, setEndTime] = useState('08:45');
  const [subject, setSubject] = useState(subjects[0]?.name || '');
  const [staffId, setStaffId] = useState(staff[0]?.id || '');
  const [room, setRoom] = useState('');
  const [busy, setBusy] = useState(false);

  const visibleSlots = useMemo(() => {
    return timetables.filter((t) => {
      if (!isAdmin && ownStaffId) return t.staffId === ownStaffId;
      if (filterClassId && t.classId !== filterClassId) return false;
      return true;
    });
  }, [timetables, isAdmin, ownStaffId, filterClassId]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const cls = classes.find((c) => c.id === classId);
    const stf = staff.find((s) => s.id === staffId);
    if (!cls || !stf || !subject) {
      onNotify('error', 'Select class, teacher, and subject.');
      return;
    }
    setBusy(true);
    try {
      const id = makeSafeId('tt');
      await saveRecord('timetables', id, {
        classId: cls.id,
        className: cls.name,
        section: section || cls.sections[0] || 'A',
        dayOfWeek,
        periodNumber: Number(periodNumber),
        startTime,
        endTime,
        subject,
        staffId: stf.id,
        staffName: stf.employeeName,
        room: room.trim().slice(0, 40),
        createdAt: new Date().toISOString(),
      });
      await onRefresh();
      setModalOpen(false);
      onNotify('success', 'Timetable slot added.');
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Failed to save timetable slot.');
    } finally {
      setBusy(false);
    }
  };

  const handleRemove = async (id: string) => {
    try {
      await deleteRecord('timetables', id);
      await onRefresh();
      onNotify('success', 'Slot removed.');
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Remove failed.');
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        {isAdmin ? (
          <select value={filterClassId} onChange={(e) => setFilterClassId(e.target.value)} className="px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg">
            <option value="">All Classes</option>
            {classes.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        ) : (
          <span className="text-sm font-medium text-slate-700">My Weekly Teaching Timetable</span>
        )}
        {isAdmin && (
          <button
            type="button"
            onClick={() => {
              setClassId(classes[0]?.id || '');
              setSection(classes[0]?.sections[0] || '');
              setSubject(subjects[0]?.name || '');
              setStaffId(staff[0]?.id || '');
              setModalOpen(true);
            }}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-blue-700 rounded-lg hover:bg-blue-800 cursor-pointer"
          >
            <Plus className="w-4 h-4" /> Add Period
          </button>
        )}
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
        {DAYS_OF_WEEK.map((day) => {
          const slots = visibleSlots.filter((s) => s.dayOfWeek === day).sort((a, b) => a.periodNumber - b.periodNumber);
          return (
            <div key={day} className="bg-white border border-slate-200 rounded-xl overflow-hidden">
              <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-800">{day}</div>
              {slots.length === 0 ? (
                <div className="p-4 text-xs text-slate-400">No periods scheduled</div>
              ) : (
                <div className="divide-y divide-slate-100">
                  {slots.map((s) => (
                    <div key={s.id} className="p-3.5 flex items-start justify-between gap-2 text-xs">
                      <div>
                        <div className="font-semibold text-slate-900">
                          P{s.periodNumber} · {s.subject}
                        </div>
                        <div className="text-slate-500 mt-0.5 tabular-nums">
                          {s.startTime}–{s.endTime} · {s.className} {s.section}
                          {s.room ? ` · Room ${s.room}` : ''}
                        </div>
                        <div className="text-slate-600 mt-0.5">{s.staffName}</div>
                      </div>
                      {isAdmin && (
                        <button type="button" onClick={() => handleRemove(s.id)} className="p-1 text-slate-400 hover:text-red-600 cursor-pointer">
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          );
        })}
      </div>

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title="Add Timetable Period"
        size="md"
        footer={
          <>
            <button type="button" onClick={() => setModalOpen(false)} className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg cursor-pointer">Cancel</button>
            <button type="submit" form="tt-form" disabled={busy} className="px-4 py-2 text-sm font-semibold text-white bg-blue-700 rounded-lg hover:bg-blue-800 cursor-pointer">Save</button>
          </>
        }
      >
        <form id="tt-form" onSubmit={handleSave} className="grid grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Day</label>
            <select value={dayOfWeek} onChange={(e) => setDayOfWeek(e.target.value as TimetableSlot['dayOfWeek'])} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white">
              {DAYS_OF_WEEK.map((d) => <option key={d} value={d}>{d}</option>)}
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Period #</label>
            <input type="number" min={1} max={12} value={periodNumber} onChange={(e) => setPeriodNumber(Number(e.target.value))} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg tabular-nums" />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Start Time</label>
            <input type="time" value={startTime} onChange={(e) => setStartTime(e.target.value)} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">End Time</label>
            <input type="time" value={endTime} onChange={(e) => setEndTime(e.target.value)} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Class</label>
            <select value={classId} onChange={(e) => { setClassId(e.target.value); setSection(classes.find((c) => c.id === e.target.value)?.sections[0] || ''); }} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white">
              {classes.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Section</label>
            <select value={section} onChange={(e) => setSection(e.target.value)} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white">
              {(classes.find((c) => c.id === classId)?.sections || []).map((s) => <option key={s} value={s}>{s}</option>)}
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Subject</label>
            <select value={subject} onChange={(e) => setSubject(e.target.value)} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white">
              {subjects.map((s) => <option key={s.id} value={s.name}>{s.name}</option>)}
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Teacher</label>
            <select value={staffId} onChange={(e) => setStaffId(e.target.value)} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white">
              {staff.map((s) => <option key={s.id} value={s.id}>{s.employeeName}</option>)}
            </select>
          </div>
          <div className="col-span-2">
            <label className="block text-xs font-semibold text-slate-700 mb-1">Room (optional)</label>
            <input value={room} onChange={(e) => setRoom(e.target.value)} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
          </div>
        </form>
      </Modal>
    </div>
  );
}
