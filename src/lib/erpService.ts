import {
  collection,
  doc,
  getDoc,
  getDocs,
  setDoc,
  updateDoc,
  deleteDoc,
  query,
  limit,
  orderBy,
  writeBatch,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from './firebase';
import type {
  Announcement,
  AuditLog,
  DiaryEntry,
  ErpUser,
  Examination,
  ExamMark,
  GradeRule,
  MediaAsset,
  PasswordResetRequest,
  ResultRemark,
  SchoolClass,
  SchoolSettings,
  StaffAttendance,
  StaffMember,
  Student,
  StudentAttendance,
  Subject,
  TimetableSlot,
} from '../types/erp';
import { DEFAULT_SCHOOL_SETTINGS, OFFICIAL_SCHOOL_NAME } from '../types/erp';

// Safe Firestore document ID generator (strictly matches ^[a-zA-Z0-9_\-]+$)
export function makeSafeId(prefix: string, raw?: string): string {
  const cleanPrefix = prefix.replace(/[^a-zA-Z0-9_]/g, '').slice(0, 20) || 'id';
  if (raw) {
    const cleanRaw = raw.replace(/[^a-zA-Z0-9_\-]/g, '_').slice(0, 96);
    if (cleanRaw.length > 0) return `${cleanPrefix}_${cleanRaw}`.slice(0, 128);
  }
  const rand = `${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
  return `${cleanPrefix}_${rand}`.slice(0, 128);
}

export function deterministicKey(parts: string[]): string {
  return parts
    .map((p) => p.trim().toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, ''))
    .filter(Boolean)
    .join('_')
    .slice(0, 124);
}

async function parseJsonResponse(res: Response, fallbackMessage: string) {
  const contentType = res.headers.get('content-type') || '';
  if (!contentType.includes('application/json')) {
    throw new Error('Authentication API endpoint is unavailable on this host. Please run the Node server or configure /api/auth serverless functions.');
  }
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.error || fallbackMessage);
  }
  return data;
}

// --- Server-side scrypt password hashing & session helpers ---
export async function hashPasswordOnServer(password: string): Promise<{ hash: string; salt: string }> {
  const res = await fetch('/api/auth/hash', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ password }),
  });
  return parseJsonResponse(res, 'Could not secure password.');
}

export async function verifyPasswordOnServer(
  password: string,
  salt: string,
  hash: string,
  user?: {
    userId: string;
    username: string;
    role: 'admin' | 'teacher' | 'parent';
    displayName: string;
    linkedEntityId?: string;
  },
): Promise<{ valid: boolean; token?: string }> {
  const res = await fetch('/api/auth/verify', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ password, salt, hash, user }),
  });
  return parseJsonResponse(res, 'Verification failed.');
}

export async function issueSessionOnServer(payload: {
  userId: string;
  username: string;
  role: 'admin' | 'teacher' | 'parent';
  displayName: string;
  linkedEntityId?: string;
}): Promise<string> {
  const res = await fetch('/api/auth/session/issue', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const data = await parseJsonResponse(res, 'Could not issue session.');
  return data.token;
}

// --- Image compression for safe Firestore storage (under 400KB) ---
export async function compressImageToDataUrl(
  file: File,
  maxWidth = 420,
  maxHeight = 420,
  quality = 0.78,
): Promise<{ dataUrl: string; mimeType: 'image/jpeg' | 'image/png'; sizeBytes: number }> {
  const allowed = ['image/jpeg', 'image/jpg', 'image/png'];
  if (!allowed.includes(file.type.toLowerCase())) {
    throw new Error('Only JPG, JPEG, and PNG images are allowed.');
  }
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('Failed to read image file.'));
    reader.readAsDataURL(file);
  });

  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error('Invalid image file.'));
    el.src = dataUrl;
  });

  const ratio = Math.min(maxWidth / img.width, maxHeight / img.height, 1);
  const w = Math.max(1, Math.round(img.width * ratio));
  const h = Math.max(1, Math.round(img.height * ratio));

  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Could not process image.');

  const isPng = file.type.toLowerCase() === 'image/png';
  if (!isPng) {
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, w, h);
  }
  ctx.drawImage(img, 0, 0, w, h);

  let out = canvas.toDataURL(isPng ? 'image/png' : 'image/jpeg', quality);
  let mimeType: 'image/jpeg' | 'image/png' = isPng ? 'image/png' : 'image/jpeg';
  if (out.length > 420_000) {
    out = canvas.toDataURL('image/jpeg', 0.65);
    mimeType = 'image/jpeg';
  }
  if (out.length > 520_000) {
    throw new Error('Image is still too large after compression. Please select a smaller image.');
  }
  return { dataUrl: out, mimeType, sizeBytes: out.length };
}

// --- Audit Logging ---
export async function logAudit(entry: Omit<AuditLog, 'id' | 'createdAt'>): Promise<void> {
  const id = makeSafeId('log');
  const payload: Omit<AuditLog, 'id'> = {
    action: entry.action.slice(0, 120),
    module: entry.module.slice(0, 80),
    severity: entry.severity,
    actorName: entry.actorName.slice(0, 160),
    actorRole: entry.actorRole.slice(0, 40),
    details: entry.details.slice(0, 800),
    createdAt: new Date().toISOString(),
  };
  try {
    await setDoc(doc(db, 'audit_logs', id), payload);
  } catch (err) {
    console.warn('Audit log write skipped:', err);
  }
}

// --- Generic bounded collection fetch ---
async function fetchCollection<T>(colName: string, maxItems = 500): Promise<T[]> {
  try {
    const q = query(collection(db, colName), limit(maxItems));
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ ...(d.data() as Record<string, unknown>), id: d.id } as T));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, colName);
  }
}

// --- School Settings ---
export async function loadSettings(): Promise<SchoolSettings> {
  try {
    const snap = await getDoc(doc(db, 'settings', 'school'));
    if (!snap.exists()) return { ...DEFAULT_SCHOOL_SETTINGS };
    const merged: SchoolSettings = { ...DEFAULT_SCHOOL_SETTINGS, ...(snap.data() as SchoolSettings) };
    if (!merged.schoolName || merged.schoolName.trim() === 'Apex Scholars Academy') {
      merged.schoolName = OFFICIAL_SCHOOL_NAME;
    }
    return merged;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, 'settings/school');
  }
}

export async function saveSettings(settings: SchoolSettings, updatedBy: string): Promise<void> {
  const payload = {
    schoolName: (settings.schoolName || OFFICIAL_SCHOOL_NAME).trim().slice(0, 200),
    address: (settings.address || '').trim().slice(0, 400),
    phone: (settings.phone || '').trim().slice(0, 60),
    email: (settings.email || '').trim().slice(0, 160),
    academicSession: settings.academicSession.trim().slice(0, 60),
    principalName: (settings.principalName || '').trim().slice(0, 120),
    resultTemplate: settings.resultTemplate,
    primaryColor: settings.primaryColor || '#047857',
    showPosition: Boolean(settings.showPosition),
    passingPercentage: Number(settings.passingPercentage) || 40,
    grades: (settings.grades || []).slice(0, 15),
    schoolLogoAssetId: settings.schoolLogoAssetId || '',
    principalSignatureAssetId: settings.principalSignatureAssetId || '',
    campusBannerAssetId: settings.campusBannerAssetId || '',
    updatedAt: new Date().toISOString(),
    updatedBy: updatedBy.slice(0, 128),
  };
  try {
    await setDoc(doc(db, 'settings', 'school'), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'settings/school');
  }
}

// --- Media Assets (photos, logos, signatures, campus banner) ---
export async function saveMediaAsset(
  assetId: string,
  ownerType: MediaAsset['ownerType'],
  ownerId: string,
  file: File,
  maxDim = 420,
  maxHeight = maxDim,
): Promise<MediaAsset> {
  const compressed = await compressImageToDataUrl(file, maxDim, maxHeight, 0.78);
  const id = makeSafeId(ownerType, assetId);
  const payload: Omit<MediaAsset, 'id'> = {
    ownerType,
    ownerId: ownerId.slice(0, 128),
    mimeType: compressed.mimeType,
    dataUrl: compressed.dataUrl,
    sizeBytes: compressed.sizeBytes,
    updatedAt: new Date().toISOString(),
  };
  try {
    await setDoc(doc(db, 'media_assets', id), payload);
    return { ...payload, id };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `media_assets/${id}`);
  }
}

export async function getMediaAsset(assetId?: string): Promise<MediaAsset | null> {
  if (!assetId) return null;
  try {
    const snap = await getDoc(doc(db, 'media_assets', assetId));
    if (!snap.exists()) return null;
    return { id: snap.id, ...(snap.data() as Omit<MediaAsset, 'id'>) };
  } catch (error) {
    console.warn('Could not load media asset:', assetId, error);
    return null;
  }
}

// --- Bootstrap initial admin account (admin / admin with mustChangePassword: true) ---
export async function ensureInitialSetup(firebaseUid: string, firebaseEmail: string): Promise<{
  initialized: boolean;
  adminUser: ErpUser | null;
}> {
  // Check if default admin user doc exists
  const users = await fetchCollection<ErpUser>('erp_users', 200);
  const existingAdmin = users.find((u) => u.username.toLowerCase() === 'admin');
  if (existingAdmin) {
    return { initialized: true, adminUser: existingAdmin };
  }

  // Create default settings + default admin account ('admin' / 'admin', forced change on first login)
  const { hash, salt } = await hashPasswordOnServer('admin');
  const now = new Date().toISOString();
  const adminDoc: Omit<ErpUser, 'id'> = {
    username: 'admin',
    role: 'admin',
    displayName: 'System Administrator',
    email: firebaseEmail || 'admin@school.edu',
    linkedEntityId: '',
    linkedStudentIds: [],
    passwordHash: hash,
    passwordSalt: salt,
    mustChangePassword: true,
    isActive: true,
    firebaseUid,
    createdAt: now,
    updatedAt: now,
  };

  try {
    await setDoc(doc(db, 'erp_users', 'user_admin_default'), adminDoc);
    await setDoc(doc(db, 'admins', firebaseUid), {
      uid: firebaseUid,
      email: firebaseEmail || 'nssepb@gmail.com',
      createdAt: now,
    });
    const settingsSnap = await getDoc(doc(db, 'settings', 'school'));
    if (!settingsSnap.exists()) {
      await setDoc(doc(db, 'settings', 'school'), {
        ...DEFAULT_SCHOOL_SETTINGS,
        updatedAt: now,
        updatedBy: firebaseUid,
      });
    }
    await logAudit({
      action: 'Initial ERP Setup',
      module: 'Authentication',
      severity: 'info',
      actorName: 'System',
      actorRole: 'admin',
      details: 'Initialized default admin account (password change required on first login) and school profile.',
    });
    return { initialized: true, adminUser: { ...adminDoc, id: 'user_admin_default' } };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'erp_users/user_admin_default');
  }
}

// --- Load all ERP datasets for authenticated Admin/Staff ---
export async function loadAllErpData() {
  const [
    settings,
    users,
    resetRequests,
    classes,
    subjects,
    staff,
    students,
    studentAttendance,
    staffAttendance,
    examinations,
    marks,
    resultRemarks,
    diaryEntries,
    announcements,
    timetables,
    auditLogs,
  ] = await Promise.all([
    loadSettings(),
    fetchCollection<ErpUser>('erp_users', 300),
    fetchCollection<PasswordResetRequest>('password_reset_requests', 100),
    fetchCollection<SchoolClass>('classes', 100),
    fetchCollection<Subject>('subjects', 150),
    fetchCollection<StaffMember>('staff', 250),
    fetchCollection<Student>('students', 1000),
    fetchCollection<StudentAttendance>('student_attendance', 2000),
    fetchCollection<StaffAttendance>('staff_attendance', 1000),
    fetchCollection<Examination>('examinations', 150),
    fetchCollection<ExamMark>('marks', 3000),
    fetchCollection<ResultRemark>('result_remarks', 500),
    fetchCollection<DiaryEntry>('diary_entries', 500),
    fetchCollection<Announcement>('announcements', 200),
    fetchCollection<TimetableSlot>('timetables', 500),
    (async () => {
      try {
        const q = query(collection(db, 'audit_logs'), orderBy('createdAt', 'desc'), limit(200));
        const snap = await getDocs(q);
        return snap.docs.map((d) => ({ ...(d.data() as Omit<AuditLog, 'id'>), id: d.id }));
      } catch {
        return fetchCollection<AuditLog>('audit_logs', 200);
      }
    })(),
  ]);

  return {
    settings,
    users,
    resetRequests,
    classes: classes.sort((a, b) => (a.order ?? 0) - (b.order ?? 0) || a.name.localeCompare(b.name)),
    subjects: subjects.sort((a, b) => a.name.localeCompare(b.name)),
    staff: staff.sort((a, b) => a.employeeName.localeCompare(b.employeeName)),
    students: students.sort((a, b) => a.studentName.localeCompare(b.studentName)),
    studentAttendance,
    staffAttendance,
    examinations: examinations.sort((a, b) => b.examDate.localeCompare(a.examDate)),
    marks,
    resultRemarks,
    diaryEntries: diaryEntries.sort((a, b) => b.date.localeCompare(a.date)),
    announcements: announcements.sort((a, b) => {
      if (a.isPinned !== b.isPinned) return a.isPinned ? -1 : 1;
      return b.createdAt.localeCompare(a.createdAt);
    }),
    timetables: timetables.sort((a, b) => a.periodNumber - b.periodNumber),
    auditLogs: auditLogs.sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
  };
}

// --- Generic Save & Delete ---
export async function saveRecord<T extends Record<string, unknown>>(
  colName: string,
  id: string,
  data: T,
): Promise<string> {
  const safeId = id || makeSafeId(colName.slice(0, 6));
  const cleanData = { ...data } as Record<string, unknown>;
  delete cleanData.id;
  try {
    await setDoc(doc(db, colName, safeId), cleanData);
    return safeId;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `${colName}/${safeId}`);
  }
}

export async function updateRecord(
  colName: string,
  id: string,
  data: Record<string, unknown>,
): Promise<void> {
  const cleanData = { ...data };
  delete cleanData.id;
  try {
    await updateDoc(doc(db, colName, id), cleanData);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `${colName}/${id}`);
  }
}

export async function deleteRecord(colName: string, id: string): Promise<void> {
  try {
    await deleteDoc(doc(db, colName, id));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `${colName}/${id}`);
  }
}

// --- Batch save helper (for attendance, marks, Excel import) ---
export async function batchSaveRecords<T extends Record<string, unknown>>(
  colName: string,
  items: Array<{ id: string; data: T }>,
): Promise<void> {
  const CHUNK_SIZE = 400;
  try {
    for (let i = 0; i < items.length; i += CHUNK_SIZE) {
      const batch = writeBatch(db);
      const slice = items.slice(i, i + CHUNK_SIZE);
      for (const item of slice) {
        const cleanData = { ...item.data } as Record<string, unknown>;
        delete cleanData.id;
        batch.set(doc(db, colName, item.id), cleanData);
      }
      await batch.commit();
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, colName);
  }
}

// --- Grade & Percentage Calculation ---
export function calculateGrade(percentage: number, grades: GradeRule[]): { grade: string; remarks: string } {
  const sorted = [...grades].sort((a, b) => b.minPercentage - a.minPercentage);
  for (const g of sorted) {
    if (percentage >= g.minPercentage) {
      return { grade: g.grade, remarks: g.remarks };
    }
  }
  const last = sorted[sorted.length - 1];
  return last ? { grade: last.grade, remarks: last.remarks } : { grade: 'F', remarks: 'Fail' };
}

export function computeStudentExamSummary(
  student: Student,
  exam: Examination,
  allMarks: ExamMark[],
  settings: SchoolSettings,
  allClassStudents: Student[],
  attendance: StudentAttendance[],
) {
  const studentMarks = allMarks.filter((m) => m.examId === exam.id && m.studentId === student.id);
  const subjectsList = exam.subjects.length
    ? exam.subjects
    : Array.from(new Set(studentMarks.map((m) => m.subject)));

  const rows = subjectsList.map((subject) => {
    const m = studentMarks.find((x) => x.subject.toLowerCase() === subject.toLowerCase());
    const maxMarks = m?.maxMarks ?? exam.maxMarks;
    const passingMarks = m?.passingMarks ?? exam.passingMarks;
    const obtainedMarks = m?.isAbsent ? 0 : (m?.obtainedMarks ?? 0);
    const pct = maxMarks > 0 ? (obtainedMarks / maxMarks) * 100 : 0;
    const gradeInfo = calculateGrade(pct, settings.grades);
    return {
      subject,
      maxMarks,
      passingMarks,
      obtainedMarks,
      isAbsent: m?.isAbsent ?? false,
      percentage: Number(pct.toFixed(1)),
      grade: m ? (m.isAbsent ? 'AB' : gradeInfo.grade) : '—',
      passed: m ? !m.isAbsent && obtainedMarks >= passingMarks : false,
      hasEntry: Boolean(m),
      remarks: m?.remarks || '',
    };
  });

  const totalMax = rows.reduce((sum, r) => sum + r.maxMarks, 0);
  const totalObtained = rows.reduce((sum, r) => sum + (r.isAbsent ? 0 : r.obtainedMarks), 0);
  const percentage = totalMax > 0 ? Number(((totalObtained / totalMax) * 100).toFixed(2)) : 0;
  const gradeInfo = calculateGrade(percentage, settings.grades);
  const allPassed =
    rows.length > 0 &&
    rows.every((r) => r.passed) &&
    percentage >= (settings.passingPercentage ?? 40);

  // Compute class position if enabled
  let position: number | null = null;
  let totalRanked = 0;
  if (settings.showPosition && allClassStudents.length > 0) {
    const totals = allClassStudents
      .map((st) => {
        const stMarks = allMarks.filter((m) => m.examId === exam.id && m.studentId === st.id);
        const obt = stMarks.reduce((s, m) => s + (m.isAbsent ? 0 : m.obtainedMarks), 0);
        const max = stMarks.reduce((s, m) => s + m.maxMarks, 0);
        return {
          studentId: st.id,
          pct: max > 0 ? (obt / max) * 100 : -1,
        };
      })
      .filter((t) => t.pct >= 0)
      .sort((a, b) => b.pct - a.pct);

    totalRanked = totals.length;
    const idx = totals.findIndex((t) => t.studentId === student.id);
    if (idx !== -1) position = idx + 1;
  }

  // Compute attendance summary
  const att = attendance.filter((a) => a.studentId === student.id);
  const present = att.filter((a) => a.status === 'present').length;
  const late = att.filter((a) => a.status === 'late').length;
  const absent = att.filter((a) => a.status === 'absent').length;
  const leave = att.filter((a) => a.status === 'leave').length;
  const totalDays = att.length;
  const attPct = totalDays > 0 ? Number((((present + late) / totalDays) * 100).toFixed(1)) : 0;

  return {
    rows,
    totalMax,
    totalObtained,
    percentage,
    grade: gradeInfo.grade,
    defaultRemarks: gradeInfo.remarks,
    status: allPassed ? 'Pass' : 'Fail',
    position,
    totalRanked,
    attendance: { present, late, absent, leave, totalDays, percentage: attPct },
  };
}

// --- Full Database JSON Backup & Restore ---
export async function exportFullBackupJson(): Promise<string> {
  const data = await loadAllErpData();
  const media = await fetchCollection<MediaAsset>('media_assets', 500);
  const backup = {
    version: '1.0',
    exportedAt: new Date().toISOString(),
    schoolName: data.settings.schoolName,
    data: {
      ...data,
      mediaAssets: media,
    },
  };
  return JSON.stringify(backup, null, 2);
}

export async function restoreBackupJson(jsonText: string, actorName: string): Promise<{ restoredCollections: number; restoredRecords: number }> {
  const parsed = JSON.parse(jsonText) as { data?: Record<string, unknown> };
  if (!parsed || !parsed.data || typeof parsed.data !== 'object') {
    throw new Error('Invalid backup file format.');
  }
  const d = parsed.data;
  let restoredCollections = 0;
  let restoredRecords = 0;

  if (d.settings && typeof d.settings === 'object') {
    await setDoc(doc(db, 'settings', 'school'), d.settings as Record<string, unknown>);
    restoredCollections += 1;
    restoredRecords += 1;
  }

  const map: Array<[string, string]> = [
    ['classes', 'classes'],
    ['subjects', 'subjects'],
    ['staff', 'staff'],
    ['students', 'students'],
    ['studentAttendance', 'student_attendance'],
    ['staffAttendance', 'staff_attendance'],
    ['examinations', 'examinations'],
    ['marks', 'marks'],
    ['resultRemarks', 'result_remarks'],
    ['diaryEntries', 'diary_entries'],
    ['announcements', 'announcements'],
    ['timetables', 'timetables'],
    ['mediaAssets', 'media_assets'],
  ];

  for (const [key, col] of map) {
    const arr = d[key];
    if (Array.isArray(arr) && arr.length > 0) {
      const items = arr
        .filter((x): x is Record<string, unknown> & { id: string } => Boolean(x && typeof x === 'object' && typeof x.id === 'string'))
        .map((x) => {
          const { id, ...rest } = x;
          return { id, data: rest };
        });
      if (items.length > 0) {
        await batchSaveRecords(col, items);
        restoredCollections += 1;
        restoredRecords += items.length;
      }
    }
  }

  await logAudit({
    action: 'Database Restored',
    module: 'Maintenance',
    severity: 'warning',
    actorName,
    actorRole: 'admin',
    details: `Restored ${restoredRecords} records across ${restoredCollections} collections from backup file.`,
  });

  return { restoredCollections, restoredRecords };
}
