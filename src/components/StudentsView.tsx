import React, { useMemo, useRef, useState } from 'react';
import {
  Plus,
  Search,
  Upload,
  Download,
  Camera,
  Pencil,
  Trash2,
  Eye,
  Archive,
  FileSpreadsheet,
  FileText,
  AlertCircle,
  CheckCircle2,
} from 'lucide-react';
import type {
  DiaryEntry,
  Examination,
  ExamMark,
  SchoolClass,
  SchoolSettings,
  Student,
  StudentAttendance,
  UserRole,
} from '../types/erp';
import {
  batchSaveRecords,
  deleteRecord,
  logAudit,
  makeSafeId,
  saveMediaAsset,
  saveRecord,
} from '../lib/erpService';
import {
  downloadErrorReport,
  downloadSampleStudentTemplate,
  exportRowsToExcel,
  parseStudentImportFile,
  validateParsedRows,
  type ParsedStudentRow,
} from '../lib/excelUtils';
import { exportTableToPdf } from '../lib/pdfExport';
import { MediaAvatar, clearMediaCache } from './MediaImage';
import { Modal } from './Modal';
import { ConfirmDialog } from './ConfirmDialog';

interface StudentsViewProps {
  students: Student[];
  classes: SchoolClass[];
  attendance: StudentAttendance[];
  marks: ExamMark[];
  exams: Examination[];
  diaryEntries: DiaryEntry[];
  settings: SchoolSettings;
  userRole: UserRole;
  assignedClassIds?: string[];
  actorName: string;
  onRefresh: () => Promise<void>;
  onNotify: (type: 'success' | 'error' | 'info', text: string) => void;
  onOpenResultCard?: (studentId: string) => void;
}

const EMPTY_FORM = {
  registrationNo: '',
  studentName: '',
  fatherName: '',
  classId: '',
  section: '',
  gender: 'Male' as 'Male' | 'Female' | 'Other',
  admissionNo: '',
  dateOfBirth: '',
  admissionDate: new Date().toISOString().slice(0, 10),
  bFormNumber: '',
  parentMobile: '',
  address: '',
  status: 'active' as Student['status'],
};

export function StudentsView({
  students,
  classes,
  attendance,
  marks,
  exams,
  diaryEntries,
  settings,
  userRole,
  assignedClassIds = [],
  actorName,
  onRefresh,
  onNotify,
  onOpenResultCard,
}: StudentsViewProps) {
  const isAdmin = userRole === 'admin';
  const [search, setSearch] = useState('');
  const [filterClassId, setFilterClassId] = useState('');
  const [filterSection, setFilterSection] = useState('');
  const [filterGender, setFilterGender] = useState('');
  const [filterStatus, setFilterStatus] = useState('');

  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Student | null>(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [busy, setBusy] = useState(false);

  const [profileStudent, setProfileStudent] = useState<Student | null>(null);
  const [photoTarget, setPhotoTarget] = useState<Student | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<Student | null>(null);
  const photoInputRef = useRef<HTMLInputElement>(null);

  // Excel import state
  const [importOpen, setImportOpen] = useState(false);
  const [importRows, setImportRows] = useState<ParsedStudentRow[]>([]);
  const [importSummary, setImportSummary] = useState<{ imported: number; rejected: number } | null>(null);
  const excelInputRef = useRef<HTMLInputElement>(null);

  const visibleClasses = useMemo(() => {
    if (isAdmin) return classes;
    return classes.filter((c) => assignedClassIds.includes(c.id));
  }, [classes, isAdmin, assignedClassIds]);

  const filterSectionsList = useMemo(() => {
    if (!filterClassId) return Array.from(new Set(visibleClasses.flatMap((c) => c.sections)));
    return visibleClasses.find((c) => c.id === filterClassId)?.sections || [];
  }, [filterClassId, visibleClasses]);

  const formSectionsList = useMemo(() => {
    return classes.find((c) => c.id === form.classId)?.sections || [];
  }, [form.classId, classes]);

  const filteredStudents = useMemo(() => {
    const q = search.trim().toLowerCase();
    return students.filter((st) => {
      if (!isAdmin && assignedClassIds.length > 0 && !assignedClassIds.includes(st.classId)) return false;
      if (filterClassId && st.classId !== filterClassId) return false;
      if (filterSection && st.section !== filterSection) return false;
      if (filterGender && st.gender !== filterGender) return false;
      if (filterStatus && st.status !== filterStatus) return false;
      if (q) {
        return (
          st.studentName.toLowerCase().includes(q) ||
          st.fatherName.toLowerCase().includes(q) ||
          st.registrationNo.toLowerCase().includes(q) ||
          st.admissionNo.toLowerCase().includes(q) ||
          (st.parentMobile || '').toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [students, isAdmin, assignedClassIds, filterClassId, filterSection, filterGender, filterStatus, search]);

  const openAddStudent = () => {
    setEditing(null);
    const defaultCls = classes[0];
    setForm({
      ...EMPTY_FORM,
      classId: defaultCls?.id || '',
      section: defaultCls?.sections[0] || '',
    });
    setFormOpen(true);
  };

  const openEditStudent = (st: Student) => {
    setEditing(st);
    setForm({
      registrationNo: st.registrationNo,
      studentName: st.studentName,
      fatherName: st.fatherName,
      classId: st.classId,
      section: st.section,
      gender: st.gender,
      admissionNo: st.admissionNo,
      dateOfBirth: st.dateOfBirth || '',
      admissionDate: st.admissionDate || '',
      bFormNumber: st.bFormNumber || '',
      parentMobile: st.parentMobile || '',
      address: st.address || '',
      status: st.status,
    });
    setFormOpen(true);
  };

  const handleSaveStudent = async (e: React.FormEvent) => {
    e.preventDefault();
    const reg = form.registrationNo.trim();
    const adm = form.admissionNo.trim();
    if (!reg || !adm || !form.studentName.trim() || !form.fatherName.trim() || !form.classId || !form.section) {
      onNotify('error', 'Please fill in all required student fields.');
      return;
    }

    const dupReg = students.find((s) => s.id !== editing?.id && s.registrationNo.toLowerCase() === reg.toLowerCase());
    if (dupReg) {
      onNotify('error', `Registration No "${reg}" already belongs to ${dupReg.studentName}.`);
      return;
    }
    const dupAdm = students.find((s) => s.id !== editing?.id && s.admissionNo.toLowerCase() === adm.toLowerCase());
    if (dupAdm) {
      onNotify('error', `Admission No "${adm}" already belongs to ${dupAdm.studentName}.`);
      return;
    }

    const cls = classes.find((c) => c.id === form.classId);
    if (!cls) {
      onNotify('error', 'Select a valid class.');
      return;
    }

    setBusy(true);
    try {
      const id = editing?.id || makeSafeId('stu', reg);
      const now = new Date().toISOString();
      await saveRecord('students', id, {
        registrationNo: reg.slice(0, 60),
        studentName: form.studentName.trim().slice(0, 160),
        fatherName: form.fatherName.trim().slice(0, 160),
        classId: cls.id,
        className: cls.name,
        section: form.section.trim().slice(0, 40),
        gender: form.gender,
        admissionNo: adm.slice(0, 60),
        dateOfBirth: form.dateOfBirth.slice(0, 30),
        admissionDate: form.admissionDate.slice(0, 30),
        bFormNumber: form.bFormNumber.trim().slice(0, 60),
        parentMobile: form.parentMobile.trim().slice(0, 40),
        address: form.address.trim().slice(0, 400),
        photoAssetId: editing?.photoAssetId || '',
        status: form.status,
        parentUserId: editing?.parentUserId || '',
        createdAt: editing?.createdAt || now,
        updatedAt: now,
      });
      await logAudit({
        action: editing ? 'Student Updated' : 'Student Registered',
        module: 'Students',
        severity: 'info',
        actorName,
        actorRole: userRole,
        details: `${editing ? 'Updated' : 'Registered'} student ${form.studentName.trim()} (${reg}).`,
      });
      await onRefresh();
      setFormOpen(false);
      onNotify('success', `Student "${form.studentName.trim()}" saved.`);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Failed to save student.');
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
      const asset = await saveMediaAsset(`stu_${photoTarget.id}`, 'student', photoTarget.id, file, 360);
      clearMediaCache(asset.id);
      await saveRecord('students', photoTarget.id, {
        ...photoTarget,
        photoAssetId: asset.id,
        updatedAt: new Date().toISOString(),
      });
      await logAudit({
        action: 'Student Photo Uploaded',
        module: 'Students',
        severity: 'info',
        actorName,
        actorRole: userRole,
        details: `Uploaded photograph for ${photoTarget.studentName} (${photoTarget.registrationNo}).`,
      });
      await onRefresh();
      if (profileStudent?.id === photoTarget.id) {
        setProfileStudent({ ...photoTarget, photoAssetId: asset.id });
      }
      onNotify('success', `Photograph updated for ${photoTarget.studentName}.`);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Could not upload photograph.');
    } finally {
      setBusy(false);
      setPhotoTarget(null);
    }
  };

  const handleArchiveToggle = async (st: Student) => {
    const nextStatus = st.status === 'archived' ? 'active' : 'archived';
    try {
      await saveRecord('students', st.id, {
        ...st,
        status: nextStatus,
        updatedAt: new Date().toISOString(),
      });
      await onRefresh();
      onNotify('success', `${st.studentName} marked as ${nextStatus}.`);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Could not update status.');
    }
  };

  const handleDeleteStudent = async () => {
    if (!confirmDelete) return;
    setBusy(true);
    try {
      await deleteRecord('students', confirmDelete.id);
      await logAudit({
        action: 'Student Deleted',
        module: 'Students',
        severity: 'warning',
        actorName,
        actorRole: userRole,
        details: `Deleted student ${confirmDelete.studentName} (${confirmDelete.registrationNo}).`,
      });
      await onRefresh();
      setConfirmDelete(null);
      if (profileStudent?.id === confirmDelete.id) setProfileStudent(null);
      onNotify('success', 'Student record deleted.');
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Delete failed.');
    } finally {
      setBusy(false);
    }
  };

  // --- Excel Import Handlers ---
  const handleExcelFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setImportSummary(null);
    try {
      const parsed = await parseStudentImportFile(file, students);
      setImportRows(parsed);
      setImportOpen(true);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Could not parse Excel/CSV file.');
    }
  };

  const updateImportCell = (idx: number, field: keyof ParsedStudentRow, value: string) => {
    setImportRows((prev) => {
      const copy = [...prev];
      copy[idx] = { ...copy[idx], [field]: value };
      return validateParsedRows(copy, students);
    });
  };

  const handleCommitImport = async () => {
    const validRows = importRows.filter((r) => r.isValid);
    const rejectedRows = importRows.filter((r) => !r.isValid);
    if (validRows.length === 0) {
      onNotify('error', 'No valid student rows to import. Correct errors or download the error report.');
      return;
    }

    setBusy(true);
    try {
      // Automatically ensure any referenced class/section exists dynamically
      const classMap = new Map<string, SchoolClass>();
      classes.forEach((c) => classMap.set(c.name.trim().toLowerCase(), c));
      const newClassesToSave: Array<{ id: string; data: Record<string, unknown> }> = [];
      const now = new Date().toISOString();

      for (const r of validRows) {
        const key = r.className.trim().toLowerCase();
        const sec = r.section.trim();
        const existingCls = classMap.get(key);
        if (!existingCls) {
          const cid = makeSafeId('cls', r.className.trim());
          const created: SchoolClass = {
            id: cid,
            name: r.className.trim().slice(0, 80),
            code: r.className.trim().toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 12),
            order: classMap.size + 1,
            inChargeStaffId: '',
            sections: [sec],
            subjects: [],
            isActive: true,
            createdAt: now,
            updatedAt: now,
          };
          classMap.set(key, created);
          const { id, ...rest } = created;
          newClassesToSave.push({ id, data: rest });
        } else if (!existingCls.sections.some((s) => s.toLowerCase() === sec.toLowerCase())) {
          existingCls.sections = [...existingCls.sections, sec].slice(0, 20);
          const { id, ...rest } = existingCls;
          newClassesToSave.push({ id, data: { ...rest, updatedAt: now } });
        }
      }

      if (newClassesToSave.length > 0) {
        await batchSaveRecords('classes', newClassesToSave);
      }

      const items = validRows.map((r) => {
        const cls = classMap.get(r.className.trim().toLowerCase())!;
        const id = makeSafeId('stu', r.registrationNo.trim());
        return {
          id,
          data: {
            registrationNo: r.registrationNo.trim().slice(0, 60),
            studentName: r.studentName.trim().slice(0, 160),
            fatherName: r.fatherName.trim().slice(0, 160),
            classId: cls.id,
            className: cls.name,
            section: r.section.trim().slice(0, 40),
            gender: (r.gender === 'Female' || r.gender === 'Other' ? r.gender : 'Male') as 'Male' | 'Female' | 'Other',
            admissionNo: r.admissionNo.trim().slice(0, 60),
            dateOfBirth: '',
            admissionDate: now.slice(0, 10),
            bFormNumber: '',
            parentMobile: '',
            address: '',
            photoAssetId: '',
            status: 'active',
            parentUserId: '',
            createdAt: now,
            updatedAt: now,
          },
        };
      });

      await batchSaveRecords('students', items);
      await logAudit({
        action: 'Excel Bulk Import',
        module: 'Students',
        severity: 'info',
        actorName,
        actorRole: userRole,
        details: `Imported ${validRows.length} student record(s); rejected ${rejectedRows.length} invalid/duplicate row(s).`,
      });
      await onRefresh();
      setImportSummary({ imported: validRows.length, rejected: rejectedRows.length });
      onNotify('success', `Imported ${validRows.length} student(s). ${rejectedRows.length > 0 ? `${rejectedRows.length} row(s) rejected.` : ''}`);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Bulk import failed.');
    } finally {
      setBusy(false);
    }
  };

  // --- Export Handlers ---
  const buildExportData = (list: Student[]) =>
    list.map((s) => ({
      'Registration No': s.registrationNo,
      'Student Name': s.studentName,
      'Father Name': s.fatherName,
      Class: s.className,
      Section: s.section,
      Gender: s.gender,
      'Admission No': s.admissionNo,
      'Date of Birth': s.dateOfBirth || '',
      'Admission Date': s.admissionDate || '',
      'B-Form Number': s.bFormNumber || '',
      'Parent Mobile': s.parentMobile || '',
      Address: s.address || '',
      Status: s.status,
    }));

  const handleExport = (format: 'xlsx' | 'csv' | 'pdf') => {
    const label = filterClassId
      ? classes.find((c) => c.id === filterClassId)?.name || 'Filtered'
      : 'All_Students';
    const fileName = `Students_${label.replace(/\s+/g, '_')}`;
    if (format === 'pdf') {
      exportTableToPdf(
        `${settings.schoolName} — Student Directory`,
        `Filter: ${label} · Section: ${filterSection || 'All'} · Gender: ${filterGender || 'All'} · Total: ${filteredStudents.length}`,
        ['Reg No', 'Student Name', 'Father Name', 'Class', 'Sec', 'Gender', 'Adm No', 'Mobile', 'Status'],
        filteredStudents.map((s) => [
          s.registrationNo,
          s.studentName,
          s.fatherName,
          s.className,
          s.section,
          s.gender,
          s.admissionNo,
          s.parentMobile || '—',
          s.status,
        ]),
        fileName,
        settings.primaryColor,
      );
    } else {
      exportRowsToExcel(buildExportData(filteredStudents), 'Students', fileName, format);
    }
  };

  // Profile sub-data
  const profileAtt = useMemo(() => {
    if (!profileStudent) return [];
    return attendance.filter((a) => a.studentId === profileStudent.id).sort((a, b) => b.date.localeCompare(a.date));
  }, [profileStudent, attendance]);

  const profileMarks = useMemo(() => {
    if (!profileStudent) return [];
    return marks.filter((m) => m.studentId === profileStudent.id);
  }, [profileStudent, marks]);

  const profileDiary = useMemo(() => {
    if (!profileStudent) return [];
    return diaryEntries
      .filter((d) => d.classId === profileStudent.classId && (!d.section || d.section === profileStudent.section))
      .slice(0, 10);
  }, [profileStudent, diaryEntries]);

  return (
    <div className="space-y-5">
      {/* Hidden global photo & excel inputs */}
      <input
        ref={photoInputRef}
        type="file"
        accept=".jpg,.jpeg,.png,image/jpeg,image/png"
        className="hidden"
        onChange={handlePhotoUpload}
      />
      <input
        ref={excelInputRef}
        type="file"
        accept=".xlsx,.xls,.csv"
        className="hidden"
        onChange={handleExcelFileChange}
      />

      {/* Action Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="relative flex-1 min-w-[220px] max-w-md">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by name, registration no, admission no…"
            className="w-full pl-9 pr-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {isAdmin && (
            <>
              <button
                type="button"
                onClick={downloadSampleStudentTemplate}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer whitespace-nowrap"
              >
                <FileSpreadsheet className="w-3.5 h-3.5" />
                Sample Template
              </button>
              <button
                type="button"
                onClick={() => excelInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-blue-700 bg-blue-50 border border-blue-200 rounded-lg hover:bg-blue-100 cursor-pointer whitespace-nowrap"
              >
                <Upload className="w-3.5 h-3.5" />
                Import Excel
              </button>
            </>
          )}
          <div className="flex items-center border border-slate-300 rounded-lg overflow-hidden bg-white">
            <button
              type="button"
              onClick={() => handleExport('xlsx')}
              className="inline-flex items-center gap-1 px-2.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 border-r border-slate-200 cursor-pointer"
              title="Export Excel XLSX"
            >
              <Download className="w-3.5 h-3.5" />
              XLSX
            </button>
            <button
              type="button"
              onClick={() => handleExport('csv')}
              className="px-2.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 border-r border-slate-200 cursor-pointer"
              title="Export CSV"
            >
              CSV
            </button>
            <button
              type="button"
              onClick={() => handleExport('pdf')}
              className="inline-flex items-center gap-1 px-2.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
              title="Export PDF"
            >
              <FileText className="w-3.5 h-3.5" />
              PDF
            </button>
          </div>
          {isAdmin && (
            <button
              type="button"
              onClick={openAddStudent}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-blue-700 rounded-lg hover:bg-blue-800 cursor-pointer whitespace-nowrap"
            >
              <Plus className="w-4 h-4" />
              Add Student
            </button>
          )}
        </div>
      </div>

      {/* Filters Row */}
      <div className="flex flex-wrap items-center gap-2.5 text-xs">
        <select
          value={filterClassId}
          onChange={(e) => {
            setFilterClassId(e.target.value);
            setFilterSection('');
          }}
          className="px-3 py-1.5 bg-white border border-slate-300 rounded-lg"
        >
          <option value="">All Classes</option>
          {visibleClasses.map((c) => (
            <option key={c.id} value={c.id}>{c.name}</option>
          ))}
        </select>
        <select
          value={filterSection}
          onChange={(e) => setFilterSection(e.target.value)}
          className="px-3 py-1.5 bg-white border border-slate-300 rounded-lg"
        >
          <option value="">All Sections</option>
          {filterSectionsList.map((sec) => (
            <option key={sec} value={sec}>Section {sec}</option>
          ))}
        </select>
        <select
          value={filterGender}
          onChange={(e) => setFilterGender(e.target.value)}
          className="px-3 py-1.5 bg-white border border-slate-300 rounded-lg"
        >
          <option value="">All Genders</option>
          <option value="Male">Male</option>
          <option value="Female">Female</option>
          <option value="Other">Other</option>
        </select>
        <select
          value={filterStatus}
          onChange={(e) => setFilterStatus(e.target.value)}
          className="px-3 py-1.5 bg-white border border-slate-300 rounded-lg"
        >
          <option value="">All Statuses</option>
          <option value="active">Active</option>
          <option value="inactive">Inactive</option>
          <option value="graduated">Graduated</option>
          <option value="transferred">Transferred</option>
          <option value="archived">Archived</option>
        </select>
        <span className="ml-auto text-slate-500 tabular-nums">
          Showing {filteredStudents.length} of {students.length} student(s)
        </span>
      </div>

      {/* Students Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        {filteredStudents.length === 0 ? (
          <div className="p-10 text-center">
            <p className="text-sm font-medium text-slate-800">No students found</p>
            <p className="text-xs text-slate-500 mt-1">
              {students.length === 0
                ? 'Register students manually or bulk import via Excel XLSX/CSV.'
                : 'Try adjusting your search or filter criteria.'}
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                <tr>
                  <th className="px-4 py-3">Student</th>
                  <th className="px-4 py-3">Reg / Adm No</th>
                  <th className="px-4 py-3">Father Name</th>
                  <th className="px-4 py-3">Class / Sec</th>
                  <th className="px-4 py-3">Gender</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredStudents.map((st) => (
                  <tr key={st.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-2.5">
                      <div className="flex items-center gap-3">
                        <MediaAvatar assetId={st.photoAssetId} alt={st.studentName} label={st.studentName} sizeClass="w-9 h-9" />
                        <div className="min-w-0">
                          <p className="font-medium text-slate-900 truncate">{st.studentName}</p>
                          <p className="text-xs text-slate-500 truncate">{st.parentMobile || 'No mobile'}</p>
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-2.5 font-mono text-xs text-slate-700 tabular-nums">
                      <div>{st.registrationNo}</div>
                      <div className="text-slate-400">{st.admissionNo}</div>
                    </td>
                    <td className="px-4 py-2.5 text-slate-700">{st.fatherName}</td>
                    <td className="px-4 py-2.5 text-slate-700 whitespace-nowrap">
                      {st.className} · {st.section}
                    </td>
                    <td className="px-4 py-2.5 text-xs text-slate-600">{st.gender}</td>
                    <td className="px-4 py-2.5 text-xs capitalize text-slate-700">{st.status}</td>
                    <td className="px-4 py-2.5 text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => setProfileStudent(st)}
                        className="p-1.5 text-slate-500 hover:text-blue-700 cursor-pointer"
                        title="View student profile"
                      >
                        <Eye className="w-4 h-4" />
                      </button>
                      {isAdmin && (
                        <>
                          <button
                            type="button"
                            onClick={() => {
                              setPhotoTarget(st);
                              photoInputRef.current?.click();
                            }}
                            className="p-1.5 text-slate-500 hover:text-blue-700 cursor-pointer"
                            title="Upload / Replace Photograph"
                          >
                            <Camera className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => openEditStudent(st)}
                            className="p-1.5 text-slate-500 hover:text-blue-700 cursor-pointer"
                            title="Edit student"
                          >
                            <Pencil className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleArchiveToggle(st)}
                            className="p-1.5 text-slate-500 hover:text-amber-600 cursor-pointer"
                            title={st.status === 'archived' ? 'Restore student' : 'Archive student'}
                          >
                            <Archive className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDelete(st)}
                            className="p-1.5 text-slate-500 hover:text-red-600 cursor-pointer"
                            title="Delete student"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Add / Edit Student Modal */}
      <Modal
        open={formOpen}
        onClose={() => setFormOpen(false)}
        title={editing ? `Edit Student: ${editing.studentName}` : 'Register New Student'}
        subtitle="Registration Number and Admission Number must be unique. Photos can be uploaded separately."
        size="lg"
        footer={
          <>
            <button
              type="button"
              onClick={() => setFormOpen(false)}
              className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              form="student-form"
              disabled={busy}
              className="px-4 py-2 text-sm font-semibold text-white bg-blue-700 rounded-lg hover:bg-blue-800 disabled:opacity-50 cursor-pointer"
            >
              {busy ? 'Saving…' : 'Save Student'}
            </button>
          </>
        }
      >
        <form id="student-form" onSubmit={handleSaveStudent} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Registration No *</label>
            <input
              type="text"
              required
              value={form.registrationNo}
              onChange={(e) => setForm({ ...form, registrationNo: e.target.value })}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Admission No *</label>
            <input
              type="text"
              required
              value={form.admissionNo}
              onChange={(e) => setForm({ ...form, admissionNo: e.target.value })}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Student Status *</label>
            <select
              value={form.status}
              onChange={(e) => setForm({ ...form, status: e.target.value as Student['status'] })}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
            >
              <option value="active">Active</option>
              <option value="inactive">Inactive</option>
              <option value="graduated">Graduated</option>
              <option value="transferred">Transferred</option>
              <option value="archived">Archived</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Student Name *</label>
            <input
              type="text"
              required
              value={form.studentName}
              onChange={(e) => setForm({ ...form, studentName: e.target.value })}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Father Name *</label>
            <input
              type="text"
              required
              value={form.fatherName}
              onChange={(e) => setForm({ ...form, fatherName: e.target.value })}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Gender *</label>
            <select
              value={form.gender}
              onChange={(e) => setForm({ ...form, gender: e.target.value as Student['gender'] })}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
            >
              <option value="Male">Male</option>
              <option value="Female">Female</option>
              <option value="Other">Other</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Class *</label>
            <select
              required
              value={form.classId}
              onChange={(e) => {
                const nextCls = classes.find((c) => c.id === e.target.value);
                setForm({ ...form, classId: e.target.value, section: nextCls?.sections[0] || '' });
              }}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
            >
              <option value="">Select class</option>
              {classes.map((c) => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Section *</label>
            <select
              required
              value={form.section}
              onChange={(e) => setForm({ ...form, section: e.target.value })}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
            >
              <option value="">Select section</option>
              {formSectionsList.map((sec) => (
                <option key={sec} value={sec}>{sec}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Date of Birth</label>
            <input
              type="date"
              value={form.dateOfBirth}
              onChange={(e) => setForm({ ...form, dateOfBirth: e.target.value })}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Admission Date</label>
            <input
              type="date"
              value={form.admissionDate}
              onChange={(e) => setForm({ ...form, admissionDate: e.target.value })}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">B-Form Number</label>
            <input
              type="text"
              value={form.bFormNumber}
              onChange={(e) => setForm({ ...form, bFormNumber: e.target.value })}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Parent Mobile Number</label>
            <input
              type="tel"
              value={form.parentMobile}
              onChange={(e) => setForm({ ...form, parentMobile: e.target.value })}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>
          <div className="sm:col-span-2 lg:col-span-3">
            <label className="block text-xs font-semibold text-slate-700 mb-1">Home Address</label>
            <input
              type="text"
              value={form.address}
              onChange={(e) => setForm({ ...form, address: e.target.value })}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>
        </form>
      </Modal>

      {/* Student Profile Modal */}
      <Modal
        open={Boolean(profileStudent)}
        onClose={() => setProfileStudent(null)}
        title={profileStudent ? profileStudent.studentName : 'Student Profile'}
        subtitle={profileStudent ? `${profileStudent.registrationNo} · ${profileStudent.className} — Section ${profileStudent.section}` : ''}
        size="xl"
        footer={
          profileStudent && (
            <>
              {isAdmin && (
                <button
                  type="button"
                  onClick={() => {
                    setPhotoTarget(profileStudent);
                    photoInputRef.current?.click();
                  }}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-blue-700 bg-blue-50 border border-blue-200 rounded-lg hover:bg-blue-100 cursor-pointer"
                >
                  <Camera className="w-3.5 h-3.5" />
                  {profileStudent.photoAssetId ? 'Replace Photograph' : 'Upload Photograph'}
                </button>
              )}
              {onOpenResultCard && (
                <button
                  type="button"
                  onClick={() => {
                    const id = profileStudent.id;
                    setProfileStudent(null);
                    onOpenResultCard(id);
                  }}
                  className="px-4 py-2 text-xs font-semibold text-white bg-blue-700 rounded-lg hover:bg-blue-800 cursor-pointer"
                >
                  View Result Card
                </button>
              )}
            </>
          )
        }
      >
        {profileStudent && (
          <div className="space-y-6">
            <div className="flex flex-col sm:flex-row gap-5 pb-5 border-b border-slate-200">
              <MediaAvatar
                assetId={profileStudent.photoAssetId}
                alt={profileStudent.studentName}
                label={profileStudent.studentName}
                sizeClass="w-24 h-28"
              />
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-x-6 gap-y-3 flex-1 text-xs">
                <div>
                  <span className="text-slate-500">Registration No</span>
                  <p className="font-mono font-semibold text-slate-900 mt-0.5">{profileStudent.registrationNo}</p>
                </div>
                <div>
                  <span className="text-slate-500">Admission No</span>
                  <p className="font-mono font-semibold text-slate-900 mt-0.5">{profileStudent.admissionNo}</p>
                </div>
                <div>
                  <span className="text-slate-500">Status</span>
                  <p className="font-semibold text-slate-900 capitalize mt-0.5">{profileStudent.status}</p>
                </div>
                <div>
                  <span className="text-slate-500">Father Name</span>
                  <p className="font-medium text-slate-900 mt-0.5">{profileStudent.fatherName}</p>
                </div>
                <div>
                  <span className="text-slate-500">Gender</span>
                  <p className="font-medium text-slate-900 mt-0.5">{profileStudent.gender}</p>
                </div>
                <div>
                  <span className="text-slate-500">Date of Birth</span>
                  <p className="font-medium text-slate-900 mt-0.5 tabular-nums">{profileStudent.dateOfBirth || '—'}</p>
                </div>
                <div>
                  <span className="text-slate-500">Admission Date</span>
                  <p className="font-medium text-slate-900 mt-0.5 tabular-nums">{profileStudent.admissionDate || '—'}</p>
                </div>
                <div>
                  <span className="text-slate-500">B-Form Number</span>
                  <p className="font-medium text-slate-900 mt-0.5 tabular-nums">{profileStudent.bFormNumber || '—'}</p>
                </div>
                <div>
                  <span className="text-slate-500">Parent Mobile</span>
                  <p className="font-medium text-slate-900 mt-0.5 tabular-nums">{profileStudent.parentMobile || '—'}</p>
                </div>
                <div className="col-span-2 sm:col-span-3">
                  <span className="text-slate-500">Address</span>
                  <p className="font-medium text-slate-900 mt-0.5">{profileStudent.address || '—'}</p>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <div>
                <h4 className="text-xs font-semibold text-slate-800 mb-2">Attendance Summary ({profileAtt.length} days)</h4>
                <div className="grid grid-cols-4 gap-2 text-center border border-slate-200 rounded-lg p-3 bg-slate-50 text-xs">
                  <div>
                    <div className="font-bold text-emerald-700 tabular-nums text-base">{profileAtt.filter((a) => a.status === 'present').length}</div>
                    <div className="text-slate-500">Present</div>
                  </div>
                  <div>
                    <div className="font-bold text-red-700 tabular-nums text-base">{profileAtt.filter((a) => a.status === 'absent').length}</div>
                    <div className="text-slate-500">Absent</div>
                  </div>
                  <div>
                    <div className="font-bold text-amber-700 tabular-nums text-base">{profileAtt.filter((a) => a.status === 'leave').length}</div>
                    <div className="text-slate-500">Leave</div>
                  </div>
                  <div>
                    <div className="font-bold text-blue-700 tabular-nums text-base">{profileAtt.filter((a) => a.status === 'late').length}</div>
                    <div className="text-slate-500">Late</div>
                  </div>
                </div>
              </div>

              <div>
                <h4 className="text-xs font-semibold text-slate-800 mb-2">Examination Records ({profileMarks.length} entries)</h4>
                {profileMarks.length === 0 ? (
                  <p className="text-xs text-slate-500 py-3">No examination marks entered yet.</p>
                ) : (
                  <div className="max-h-36 overflow-y-auto border border-slate-200 rounded-lg divide-y divide-slate-100 text-xs">
                    {profileMarks.map((m) => (
                      <div key={m.id} className="px-3 py-2 flex items-center justify-between">
                        <span>
                          {exams.find((e) => e.id === m.examId)?.name || 'Exam'} · {m.subject}
                        </span>
                        <span className="font-mono font-semibold tabular-nums">
                          {m.isAbsent ? 'AB' : `${m.obtainedMarks}/${m.maxMarks}`}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>

            <div>
              <h4 className="text-xs font-semibold text-slate-800 mb-2">Recent Diary / Homework ({profileDiary.length})</h4>
              {profileDiary.length === 0 ? (
                <p className="text-xs text-slate-500">No homework entries for this class yet.</p>
              ) : (
                <div className="divide-y divide-slate-100 border border-slate-200 rounded-lg text-xs">
                  {profileDiary.map((d) => (
                    <div key={d.id} className="p-3">
                      <div className="font-semibold text-slate-800">
                        {d.subject} · {d.date}
                      </div>
                      <p className="text-slate-600 mt-0.5">{d.homeworkDetails}</p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </Modal>

      {/* Excel Bulk Import Preview Modal */}
      <Modal
        open={importOpen}
        onClose={() => setImportOpen(false)}
        title="Excel / CSV Student Import Preview"
        subtitle="Review, fix validation errors inline, and import valid student records. Duplicates are blocked automatically."
        size="2xl"
        footer={
          <>
            {importRows.some((r) => !r.isValid) && (
              <button
                type="button"
                onClick={() => downloadErrorReport(importRows.filter((r) => !r.isValid))}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-red-700 bg-red-50 border border-red-200 rounded-lg hover:bg-red-100 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                Download Error Report
              </button>
            )}
            <button
              type="button"
              onClick={() => setImportOpen(false)}
              className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer"
            >
              Close
            </button>
            <button
              type="button"
              onClick={handleCommitImport}
              disabled={busy || importRows.filter((r) => r.isValid).length === 0}
              className="px-4 py-2 text-xs font-semibold text-white bg-blue-700 rounded-lg hover:bg-blue-800 disabled:opacity-50 cursor-pointer"
            >
              {busy ? 'Importing…' : `Import ${importRows.filter((r) => r.isValid).length} Valid Record(s)`}
            </button>
          </>
        }
      >
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-4 text-xs">
            <span className="inline-flex items-center gap-1.5 text-emerald-700 font-semibold">
              <CheckCircle2 className="w-4 h-4" />
              {importRows.filter((r) => r.isValid).length} Valid
            </span>
            <span className="inline-flex items-center gap-1.5 text-red-700 font-semibold">
              <AlertCircle className="w-4 h-4" />
              {importRows.filter((r) => !r.isValid).length} Invalid / Duplicate
            </span>
            {importSummary && (
              <span className="text-blue-700 font-medium">
                Last import: {importSummary.imported} imported, {importSummary.rejected} rejected.
              </span>
            )}
          </div>

          <div className="overflow-x-auto border border-slate-200 rounded-lg max-h-[55vh]">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 sticky top-0">
                <tr>
                  <th className="px-2 py-2">Row</th>
                  <th className="px-2 py-2">Registration No</th>
                  <th className="px-2 py-2">Student Name</th>
                  <th className="px-2 py-2">Father Name</th>
                  <th className="px-2 py-2">Class</th>
                  <th className="px-2 py-2">Section</th>
                  <th className="px-2 py-2">Gender</th>
                  <th className="px-2 py-2">Admission No</th>
                  <th className="px-2 py-2">Validation</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {importRows.map((row, idx) => (
                  <tr key={row.rowNumber} className={row.isValid ? 'bg-white' : 'bg-red-50/60'}>
                    <td className="px-2 py-1.5 font-mono text-slate-500">{row.rowNumber}</td>
                    <td className="px-1.5 py-1">
                      <input
                        value={row.registrationNo}
                        onChange={(e) => updateImportCell(idx, 'registrationNo', e.target.value)}
                        className="w-28 px-2 py-1 border border-slate-200 rounded bg-white font-mono"
                      />
                    </td>
                    <td className="px-1.5 py-1">
                      <input
                        value={row.studentName}
                        onChange={(e) => updateImportCell(idx, 'studentName', e.target.value)}
                        className="w-32 px-2 py-1 border border-slate-200 rounded bg-white"
                      />
                    </td>
                    <td className="px-1.5 py-1">
                      <input
                        value={row.fatherName}
                        onChange={(e) => updateImportCell(idx, 'fatherName', e.target.value)}
                        className="w-32 px-2 py-1 border border-slate-200 rounded bg-white"
                      />
                    </td>
                    <td className="px-1.5 py-1">
                      <input
                        value={row.className}
                        onChange={(e) => updateImportCell(idx, 'className', e.target.value)}
                        className="w-24 px-2 py-1 border border-slate-200 rounded bg-white"
                      />
                    </td>
                    <td className="px-1.5 py-1">
                      <input
                        value={row.section}
                        onChange={(e) => updateImportCell(idx, 'section', e.target.value)}
                        className="w-16 px-2 py-1 border border-slate-200 rounded bg-white"
                      />
                    </td>
                    <td className="px-1.5 py-1">
                      <select
                        value={row.gender}
                        onChange={(e) => updateImportCell(idx, 'gender', e.target.value)}
                        className="px-2 py-1 border border-slate-200 rounded bg-white"
                      >
                        <option value="Male">Male</option>
                        <option value="Female">Female</option>
                        <option value="Other">Other</option>
                      </select>
                    </td>
                    <td className="px-1.5 py-1">
                      <input
                        value={row.admissionNo}
                        onChange={(e) => updateImportCell(idx, 'admissionNo', e.target.value)}
                        className="w-28 px-2 py-1 border border-slate-200 rounded bg-white font-mono"
                      />
                    </td>
                    <td className="px-2 py-1.5 min-w-[180px]">
                      {row.isValid ? (
                        <span className="text-emerald-700 font-medium">Valid</span>
                      ) : (
                        <span className="text-red-700">{row.errors.join(' · ')}</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="text-xs text-slate-500">
            Student photographs are intentionally excluded from Excel imports. Upload JPG/JPEG/PNG photos separately from the student list or profile after importing.
          </p>
        </div>
      </Modal>

      <ConfirmDialog
        open={Boolean(confirmDelete)}
        title="Delete Student Record"
        message={`Are you sure you want to permanently delete "${confirmDelete?.studentName}" (${confirmDelete?.registrationNo})? Consider archiving instead to retain history.`}
        confirmLabel="Delete"
        destructive
        busy={busy}
        onConfirm={handleDeleteStudent}
        onCancel={() => setConfirmDelete(null)}
      />
    </div>
  );
}
