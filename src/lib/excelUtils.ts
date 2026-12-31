import * as XLSX from 'xlsx';
import type { Student } from '../types/erp';

export const STUDENT_TEMPLATE_COLUMNS = [
  'Registration No',
  'Student Name',
  'Father Name',
  'Class',
  'Section',
  'Gender',
  'Admission No',
] as const;

export interface ParsedStudentRow {
  rowNumber: number;
  registrationNo: string;
  studentName: string;
  fatherName: string;
  className: string;
  section: string;
  gender: string;
  admissionNo: string;
  errors: string[];
  isValid: boolean;
}

export function downloadSampleStudentTemplate(): void {
  const sampleRows = [
    {
      'Registration No': 'REG-2026-001',
      'Student Name': 'Ayesha Khan',
      'Father Name': 'Tariq Khan',
      Class: 'Grade 5',
      Section: 'A',
      Gender: 'Female',
      'Admission No': 'ADM-1001',
    },
    {
      'Registration No': 'REG-2026-002',
      'Student Name': 'Omar Siddiqui',
      'Father Name': 'Bilal Siddiqui',
      Class: 'Grade 5',
      Section: 'A',
      Gender: 'Male',
      'Admission No': 'ADM-1002',
    },
  ];
  const ws = XLSX.utils.json_to_sheet(sampleRows, { header: [...STUDENT_TEMPLATE_COLUMNS] });
  ws['!cols'] = [
    { wch: 18 },
    { wch: 22 },
    { wch: 22 },
    { wch: 14 },
    { wch: 10 },
    { wch: 10 },
    { wch: 16 },
  ];
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Students');
  XLSX.writeFile(wb, 'student_import_template.xlsx');
}

function normalizeHeader(h: string): string {
  return String(h || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');
}

function pickColumn(row: Record<string, unknown>, candidates: string[]): string {
  const keys = Object.keys(row);
  for (const cand of candidates) {
    const found = keys.find((k) => normalizeHeader(k) === cand);
    if (found !== undefined && row[found] !== null && row[found] !== undefined) {
      return String(row[found]).trim();
    }
  }
  return '';
}

export function validateParsedRows(
  rows: ParsedStudentRow[],
  existingStudents: Student[],
): ParsedStudentRow[] {
  const existingReg = new Set(existingStudents.map((s) => s.registrationNo.trim().toLowerCase()));
  const existingAdm = new Set(existingStudents.map((s) => s.admissionNo.trim().toLowerCase()));
  const seenReg = new Map<string, number>();
  const seenAdm = new Map<string, number>();

  for (const r of rows) {
    const rk = r.registrationNo.trim().toLowerCase();
    const ak = r.admissionNo.trim().toLowerCase();
    if (rk) seenReg.set(rk, (seenReg.get(rk) || 0) + 1);
    if (ak) seenAdm.set(ak, (seenAdm.get(ak) || 0) + 1);
  }

  return rows.map((r) => {
    const errors: string[] = [];
    const rk = r.registrationNo.trim().toLowerCase();
    const ak = r.admissionNo.trim().toLowerCase();

    if (!r.registrationNo.trim()) errors.push('Missing Registration No');
    if (!r.studentName.trim()) errors.push('Missing Student Name');
    if (!r.fatherName.trim()) errors.push('Missing Father Name');
    if (!r.className.trim()) errors.push('Missing Class');
    if (!r.section.trim()) errors.push('Missing Section');
    if (!r.admissionNo.trim()) errors.push('Missing Admission No');

    const g = r.gender.trim().toLowerCase();
    if (!['male', 'female', 'other', 'm', 'f'].includes(g)) {
      errors.push('Gender must be Male, Female, or Other');
    }

    if (rk && existingReg.has(rk)) {
      errors.push('Duplicate Registration No (already exists in database)');
    }
    if (ak && existingAdm.has(ak)) {
      errors.push('Duplicate Admission No (already exists in database)');
    }
    if (rk && (seenReg.get(rk) || 0) > 1) {
      errors.push('Duplicate Registration No inside upload file');
    }
    if (ak && (seenAdm.get(ak) || 0) > 1) {
      errors.push('Duplicate Admission No inside upload file');
    }

    const normalizedGender =
      g === 'm' || g === 'male' ? 'Male' : g === 'f' || g === 'female' ? 'Female' : g === 'other' ? 'Other' : r.gender;

    return {
      ...r,
      gender: normalizedGender,
      errors,
      isValid: errors.length === 0,
    };
  });
}

export async function parseStudentImportFile(
  file: File,
  existingStudents: Student[],
): Promise<ParsedStudentRow[]> {
  const buf = await file.arrayBuffer();
  const wb = XLSX.read(buf, { type: 'array' });
  const sheetName = wb.SheetNames[0];
  if (!sheetName) throw new Error('The uploaded file contains no worksheets.');
  const sheet = wb.Sheets[sheetName];
  const raw = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, { defval: '' });
  if (raw.length === 0) throw new Error('The uploaded file contains no student rows.');

  const initial: ParsedStudentRow[] = raw.map((row, idx) => ({
    rowNumber: idx + 2,
    registrationNo: pickColumn(row, ['registrationno', 'regno', 'registrationnumber', 'reg']),
    studentName: pickColumn(row, ['studentname', 'name', 'fullname', 'student']),
    fatherName: pickColumn(row, ['fathername', 'fathersname', 'guardianname', 'father']),
    className: pickColumn(row, ['class', 'classname', 'grade']),
    section: pickColumn(row, ['section', 'sec']),
    gender: pickColumn(row, ['gender', 'sex']),
    admissionNo: pickColumn(row, ['admissionno', 'admno', 'admissionnumber', 'adm']),
    errors: [],
    isValid: false,
  }));

  return validateParsedRows(initial, existingStudents);
}

export function exportRowsToExcel(
  rows: Record<string, unknown>[],
  sheetName: string,
  fileName: string,
  format: 'xlsx' | 'csv' = 'xlsx',
): void {
  const ws = XLSX.utils.json_to_sheet(rows);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, sheetName.slice(0, 31));
  if (format === 'csv') {
    XLSX.writeFile(wb, fileName.endsWith('.csv') ? fileName : `${fileName}.csv`, { bookType: 'csv' });
  } else {
    XLSX.writeFile(wb, fileName.endsWith('.xlsx') ? fileName : `${fileName}.xlsx`, { bookType: 'xlsx' });
  }
}

export function downloadErrorReport(rejectedRows: ParsedStudentRow[]): void {
  const rows = rejectedRows.map((r) => ({
    Row: r.rowNumber,
    'Registration No': r.registrationNo,
    'Student Name': r.studentName,
    'Father Name': r.fatherName,
    Class: r.className,
    Section: r.section,
    Gender: r.gender,
    'Admission No': r.admissionNo,
    'Validation Errors': r.errors.join('; '),
  }));
  exportRowsToExcel(rows, 'Rejected Records', 'student_import_errors.xlsx', 'xlsx');
}
