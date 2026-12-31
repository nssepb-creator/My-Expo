import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import type { Examination, SchoolSettings, Student } from '../types/erp';

function hexToRgb(hex: string): [number, number, number] {
  const clean = (hex || '#1d4ed8').replace('#', '');
  if (clean.length !== 6) return [29, 78, 216];
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  if (Number.isNaN(r) || Number.isNaN(g) || Number.isNaN(b)) return [29, 78, 216];
  return [r, g, b];
}

export function exportTableToPdf(
  title: string,
  subtitle: string,
  headers: string[],
  rows: (string | number)[][],
  fileName: string,
  primaryColor = '#1d4ed8',
): void {
  const doc = new jsPDF({ orientation: rows[0]?.length > 7 ? 'landscape' : 'portrait', unit: 'mm', format: 'a4' });
  const [r, g, b] = hexToRgb(primaryColor);

  doc.setFillColor(r, g, b);
  doc.rect(0, 0, doc.internal.pageSize.getWidth(), 22, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14);
  doc.text(title, 14, 10);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.text(subtitle, 14, 16.5);

  autoTable(doc, {
    startY: 28,
    head: [headers],
    body: rows,
    theme: 'grid',
    headStyles: { fillColor: [r, g, b], textColor: 255, fontSize: 8.5, fontStyle: 'bold' },
    bodyStyles: { fontSize: 8, textColor: [30, 41, 59] },
    alternateRowStyles: { fillColor: [248, 250, 252] },
    styles: { cellPadding: 2.5 },
  });

  doc.save(fileName.endsWith('.pdf') ? fileName : `${fileName}.pdf`);
}

export interface ResultCardPdfData {
  student: Student;
  exam: Examination;
  settings: SchoolSettings;
  logoDataUrl?: string | null;
  studentPhotoDataUrl?: string | null;
  principalSignatureDataUrl?: string | null;
  inChargeName?: string;
  teacherRemarks?: string;
  summary: {
    rows: Array<{
      subject: string;
      maxMarks: number;
      passingMarks: number;
      obtainedMarks: number;
      isAbsent: boolean;
      percentage: number;
      grade: string;
      passed: boolean;
      remarks: string;
    }>;
    totalMax: number;
    totalObtained: number;
    percentage: number;
    grade: string;
    defaultRemarks: string;
    status: string;
    position: number | null;
    totalRanked: number;
    attendance: { present: number; late: number; absent: number; leave: number; totalDays: number; percentage: number };
  };
}

function renderSingleResultCardPage(doc: jsPDF, data: ResultCardPdfData): void {
  const { student, exam, settings, summary } = data;
  const tpl = settings.resultTemplate || 'classic';
  const [pr, pg, pb] = hexToRgb(settings.primaryColor || '#1d4ed8');
  const pageW = 210;
  const pageH = 297;

  // Outer border frame based on selected template
  if (tpl === 'classic') {
    doc.setDrawColor(pr, pg, pb);
    doc.setLineWidth(1.2);
    doc.rect(8, 8, pageW - 16, pageH - 16);
    doc.setLineWidth(0.3);
    doc.rect(10, 10, pageW - 20, pageH - 20);
  } else if (tpl === 'modern') {
    doc.setFillColor(pr, pg, pb);
    doc.rect(0, 0, pageW, 38, 'F');
    doc.setDrawColor(226, 232, 240);
    doc.setLineWidth(0.4);
    doc.rect(10, 44, pageW - 20, pageH - 54);
  } else {
    // prestige
    doc.setDrawColor(30, 41, 59);
    doc.setLineWidth(0.8);
    doc.rect(9, 9, pageW - 18, pageH - 18);
    doc.setDrawColor(pr, pg, pb);
    doc.setLineWidth(1.8);
    doc.line(9, 9, pageW - 9, 9);
    doc.line(9, pageH - 9, pageW - 9, pageH - 9);
  }

  // Logo
  const logoY = tpl === 'modern' ? 6 : 15;
  if (data.logoDataUrl) {
    try {
      doc.addImage(data.logoDataUrl, data.logoDataUrl.includes('image/png') ? 'PNG' : 'JPEG', 15, logoY, 22, 22);
    } catch {
      // ignore invalid image
    }
  }

  // Header text
  const textX = data.logoDataUrl ? 42 : pageW / 2;
  const alignOpt = data.logoDataUrl ? 'left' : 'center';
  if (tpl === 'modern') {
    doc.setTextColor(255, 255, 255);
  } else {
    doc.setTextColor(15, 23, 42);
  }
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(17);
  doc.text(settings.schoolName.toUpperCase(), textX, tpl === 'modern' ? 16 : 23, { align: alignOpt });
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.8);
  if (tpl === 'modern') {
    doc.setTextColor(226, 232, 240);
  } else {
    doc.setTextColor(71, 85, 105);
  }
  doc.text(settings.address || '', textX, tpl === 'modern' ? 22 : 28.5, { align: alignOpt });
  doc.text(
    `Tel: ${settings.phone || '—'}  |  ${settings.email || '—'}  |  Session: ${exam.session || settings.academicSession}`,
    textX,
    tpl === 'modern' ? 27.5 : 33.5,
    { align: alignOpt },
  );

  // Exam title banner
  const bannerY = tpl === 'modern' ? 48 : 42;
  doc.setFillColor(tpl === 'classic' ? pr : 241, tpl === 'classic' ? pg : 245, tpl === 'classic' ? pb : 249);
  doc.rect(14, bannerY, pageW - 28, 10, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.setTextColor(tpl === 'classic' ? 255 : pr, tpl === 'classic' ? 255 : pg, tpl === 'classic' ? 255 : pb);
  doc.text(`OFFICIAL RESULT CARD — ${exam.name.toUpperCase()}`, pageW / 2, bannerY + 6.7, { align: 'center' });

  // Student info + Photo
  const infoY = bannerY + 16;
  const infoW = pageW - 28 - 32;
  doc.setDrawColor(203, 213, 225);
  doc.setLineWidth(0.3);
  doc.rect(14, infoY, infoW, 34);

  const infoRows: Array<[string, string, string, string]> = [
    ['Student Name', student.studentName, 'Registration No', student.registrationNo],
    ['Father Name', student.fatherName, 'Admission No', student.admissionNo],
    ['Class / Section', `${student.className} — ${student.section}`, 'Gender', student.gender],
    ['Exam Date', exam.examDate || '—', 'Session', exam.session || settings.academicSession],
  ];

  infoRows.forEach((row, idx) => {
    const y = infoY + 7 + idx * 7.8;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.2);
    doc.setTextColor(71, 85, 105);
    doc.text(`${row[0]}:`, 17, y);
    doc.text(`${row[2]}:`, 95, y);

    doc.setFont('helvetica', 'normal');
    doc.setTextColor(15, 23, 42);
    doc.text(String(row[1]).slice(0, 28), 44, y);
    doc.text(String(row[3]).slice(0, 22), 122, y);
  });

  // Student photo frame
  const photoX = 14 + infoW + 4;
  doc.setDrawColor(148, 163, 184);
  doc.rect(photoX, infoY, 28, 34);
  if (data.studentPhotoDataUrl) {
    try {
      doc.addImage(
        data.studentPhotoDataUrl,
        data.studentPhotoDataUrl.includes('image/png') ? 'PNG' : 'JPEG',
        photoX + 1,
        infoY + 1,
        26,
        32,
      );
    } catch {
      doc.setFontSize(7);
      doc.setTextColor(100, 116, 139);
      doc.text('PHOTO', photoX + 14, infoY + 18, { align: 'center' });
    }
  } else {
    doc.setFontSize(7);
    doc.setTextColor(148, 163, 184);
    doc.text('NO PHOTO', photoX + 14, infoY + 18, { align: 'center' });
  }

  // Subject marks table
  const tableStartY = infoY + 42;
  const tableBody = summary.rows.map((row, idx) => [
    idx + 1,
    row.subject,
    row.maxMarks,
    row.passingMarks,
    row.isAbsent ? 'AB' : row.obtainedMarks,
    `${row.percentage}%`,
    row.grade,
    row.isAbsent ? 'Absent' : row.passed ? 'Pass' : 'Fail',
  ]);

  autoTable(doc, {
    startY: tableStartY,
    margin: { left: 14, right: 14 },
    head: [['#', 'Subject', 'Max Marks', 'Passing', 'Obtained', '%', 'Grade', 'Status']],
    body: tableBody,
    foot: [
      [
        '',
        'TOTAL',
        summary.totalMax,
        summary.rows.reduce((s, r) => s + r.passingMarks, 0),
        summary.totalObtained,
        `${summary.percentage}%`,
        summary.grade,
        summary.status,
      ],
    ],
    theme: 'grid',
    headStyles: { fillColor: [pr, pg, pb], textColor: 255, fontSize: 8.8, fontStyle: 'bold', halign: 'center' },
    footStyles: { fillColor: [241, 245, 249], textColor: [15, 23, 42], fontSize: 9, fontStyle: 'bold', halign: 'center' },
    bodyStyles: { fontSize: 8.8, textColor: [30, 41, 59], halign: 'center' },
    columnStyles: {
      0: { cellWidth: 10 },
      1: { halign: 'left', cellWidth: 52 },
    },
    styles: { cellPadding: 3 },
  });

  const finalY = ((doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY ?? 180) + 10;

  // Summary metrics box
  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(203, 213, 225);
  doc.rect(14, finalY, pageW - 28, 22, 'FD');

  const kpis: Array<[string, string]> = [
    ['Total Marks', `${summary.totalObtained} / ${summary.totalMax}`],
    ['Percentage', `${summary.percentage}%`],
    ['Final Grade', summary.grade],
    ['Result Status', summary.status],
    [
      'Class Position',
      settings.showPosition && summary.position ? `${summary.position} of ${summary.totalRanked}` : 'N/A',
    ],
  ];
  const colW = (pageW - 28) / kpis.length;
  kpis.forEach(([label, val], idx) => {
    const cx = 14 + idx * colW + colW / 2;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(100, 116, 139);
    doc.text(label, cx, finalY + 8, { align: 'center' });
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.setTextColor(15, 23, 42);
    doc.text(val, cx, finalY + 16, { align: 'center' });
  });

  // Attendance & Remarks
  const remY = finalY + 30;
  doc.setDrawColor(203, 213, 225);
  doc.rect(14, remY, pageW - 28, 26);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(71, 85, 105);
  doc.text('Attendance Summary:', 18, remY + 7);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(15, 23, 42);
  doc.text(
    `Present: ${summary.attendance.present}   |   Late: ${summary.attendance.late}   |   Absent: ${summary.attendance.absent}   |   Leave: ${summary.attendance.leave}   |   Attendance Rate: ${summary.attendance.percentage}%`,
    56,
    remY + 7,
  );

  doc.setFont('helvetica', 'bold');
  doc.setTextColor(71, 85, 105);
  doc.text('Teacher Remarks:', 18, remY + 16);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(15, 23, 42);
  const remarkText = (data.teacherRemarks || summary.defaultRemarks || '—').slice(0, 140);
  doc.text(remarkText, 56, remY + 16, { maxWidth: 130 });

  // Grading Scale Key
  const scaleY = remY + 33;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.5);
  doc.setTextColor(100, 116, 139);
  const scaleStr = settings.grades
    .map((gr) => `${gr.grade}: ${gr.minPercentage}%–${gr.maxPercentage}%`)
    .join('   ·   ');
  doc.text(`Grading Scale: ${scaleStr}`, pageW / 2, scaleY, { align: 'center' });

  // Signatures
  const sigY = pageH - 36;
  if (data.principalSignatureDataUrl) {
    try {
      doc.addImage(
        data.principalSignatureDataUrl,
        data.principalSignatureDataUrl.includes('image/png') ? 'PNG' : 'JPEG',
        150,
        sigY - 14,
        36,
        13,
      );
    } catch {
      // ignore
    }
  }
  doc.setDrawColor(100, 116, 139);
  doc.setLineWidth(0.3);
  doc.line(22, sigY, 72, sigY);
  doc.line(82, sigY, 128, sigY);
  doc.line(138, sigY, 188, sigY);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.2);
  doc.setTextColor(30, 41, 59);
  doc.text(data.inChargeName || 'Class In-Charge', 47, sigY + 5, { align: 'center' });
  doc.text('Parent / Guardian', 105, sigY + 5, { align: 'center' });
  doc.text(settings.principalName || 'Principal', 163, sigY + 5, { align: 'center' });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.2);
  doc.setTextColor(100, 116, 139);
  doc.text('Class In-Charge Signature', 47, sigY + 9.5, { align: 'center' });
  doc.text('Signature', 105, sigY + 9.5, { align: 'center' });
  doc.text('Principal Signature', 163, sigY + 9.5, { align: 'center' });

  // Footer
  doc.setFontSize(7);
  doc.setTextColor(148, 163, 184);
  doc.text(`Issued: ${new Date().toLocaleDateString()}   ·   ${settings.schoolName}`, pageW / 2, pageH - 13, {
    align: 'center',
  });
}

export function downloadResultCardPdf(data: ResultCardPdfData): void {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  renderSingleResultCardPage(doc, data);
  const safeName = `${data.student.registrationNo}_${data.exam.name}`.replace(/[^a-zA-Z0-9_\-]/g, '_');
  doc.save(`ResultCard_${safeName}.pdf`);
}

export function downloadBulkResultCardsPdf(items: ResultCardPdfData[], fileName: string): void {
  if (items.length === 0) return;
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  items.forEach((item, idx) => {
    if (idx > 0) doc.addPage('a4', 'portrait');
    renderSingleResultCardPage(doc, item);
  });
  doc.save(fileName.endsWith('.pdf') ? fileName : `${fileName}.pdf`);
}
