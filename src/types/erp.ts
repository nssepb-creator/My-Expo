export type UserRole = 'admin' | 'teacher' | 'parent';

export type AttendanceStatus = 'present' | 'absent' | 'leave' | 'late';

export type ExamStatus = 'draft' | 'open' | 'submitted' | 'approved' | 'locked';

export type ResultTemplateId = 'classic' | 'modern' | 'prestige';

export type AnnouncementCategory =
  | 'Holiday'
  | 'General'
  | 'Examination'
  | 'Parent Meeting'
  | 'Event'
  | 'Emergency';

export interface GradeRule {
  grade: string;
  minPercentage: number;
  maxPercentage: number;
  remarks: string;
}

export interface SchoolSettings {
  schoolName: string;
  address: string;
  phone: string;
  email: string;
  academicSession: string;
  principalName: string;
  resultTemplate: ResultTemplateId;
  primaryColor: string;
  showPosition: boolean;
  passingPercentage: number;
  grades: GradeRule[];
  schoolLogoAssetId?: string;
  principalSignatureAssetId?: string;
  campusBannerAssetId?: string;
  updatedAt?: string;
  updatedBy?: string;
}

export interface MediaAsset {
  id: string;
  ownerType: 'student' | 'staff' | 'school_logo' | 'signature' | 'campus_banner';
  ownerId: string;
  mimeType: 'image/jpeg' | 'image/jpg' | 'image/png';
  dataUrl: string;
  sizeBytes: number;
  updatedAt: string;
}

export interface ErpUser {
  id: string;
  username: string;
  role: UserRole;
  displayName: string;
  email: string;
  linkedEntityId: string;
  linkedStudentIds: string[];
  passwordHash: string;
  passwordSalt: string;
  mustChangePassword: boolean;
  isActive: boolean;
  firebaseUid: string;
  createdAt: string;
  updatedAt: string;
}

export interface PasswordResetRequest {
  id: string;
  username: string;
  role: UserRole;
  contactInfo: string;
  note: string;
  status: 'pending' | 'resolved' | 'dismissed';
  createdAt: string;
  resolvedAt?: string;
}

export interface SchoolClass {
  id: string;
  name: string;
  code: string;
  order: number;
  inChargeStaffId: string;
  sections: string[];
  subjects: string[];
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface Subject {
  id: string;
  name: string;
  code: string;
  maxMarksDefault: number;
  passingMarksDefault: number;
  weightage: number;
  isActive: boolean;
  createdAt: string;
}

export interface StaffMember {
  id: string;
  staffIdCode: string;
  employeeName: string;
  fatherName: string;
  designation: string;
  qualification: string;
  mobile: string;
  email: string;
  address: string;
  joiningDate: string;
  assignedClassIds: string[];
  assignedSections: string[];
  assignedSubjects: string[];
  employmentStatus: 'active' | 'inactive' | 'on_leave' | 'resigned';
  photoAssetId?: string;
  userAccountId?: string;
  createdAt: string;
  updatedAt: string;
}

export interface Student {
  id: string;
  registrationNo: string;
  studentName: string;
  fatherName: string;
  classId: string;
  className: string;
  section: string;
  gender: 'Male' | 'Female' | 'Other';
  admissionNo: string;
  dateOfBirth: string;
  admissionDate: string;
  bFormNumber: string;
  parentMobile: string;
  address: string;
  photoAssetId?: string;
  status: 'active' | 'inactive' | 'graduated' | 'archived' | 'transferred';
  parentUserId?: string;
  createdAt: string;
  updatedAt: string;
}

export interface StudentAttendance {
  id: string;
  date: string;
  month: string;
  studentId: string;
  studentName: string;
  registrationNo: string;
  classId: string;
  section: string;
  status: AttendanceStatus;
  remarks: string;
  markedBy: string;
  isLocked: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface StaffAttendance {
  id: string;
  date: string;
  month: string;
  staffId: string;
  employeeName: string;
  staffIdCode: string;
  status: AttendanceStatus;
  remarks: string;
  markedBy: string;
  isLocked: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface Examination {
  id: string;
  name: string;
  type: string;
  examDate: string;
  session: string;
  classIds: string[];
  sections: string[];
  subjects: string[];
  maxMarks: number;
  passingMarks: number;
  status: ExamStatus;
  createdAt: string;
  updatedAt: string;
}

export interface ExamMark {
  id: string;
  examId: string;
  studentId: string;
  studentName: string;
  registrationNo: string;
  classId: string;
  section: string;
  subject: string;
  maxMarks: number;
  passingMarks: number;
  obtainedMarks: number;
  isAbsent: boolean;
  remarks: string;
  enteredBy: string;
  status: ExamStatus;
  createdAt: string;
  updatedAt: string;
}

export interface ResultRemark {
  id: string;
  examId: string;
  studentId: string;
  teacherRemarks: string;
  inChargeName: string;
  updatedBy: string;
  updatedAt: string;
}

export interface DiaryEntry {
  id: string;
  date: string;
  classId: string;
  className: string;
  section: string;
  subject: string;
  teacherId: string;
  teacherName: string;
  title: string;
  homeworkDetails: string;
  classworkDetails: string;
  instructions: string;
  testAnnouncement: string;
  submissionDate: string;
  teacherRemarks: string;
  attachmentName?: string;
  attachmentData?: string;
  createdAt: string;
  updatedAt: string;
}

export interface Announcement {
  id: string;
  title: string;
  category: AnnouncementCategory;
  body: string;
  audience: 'all' | 'teachers' | 'parents' | 'class';
  targetClassId?: string;
  targetDate?: string;
  isPinned: boolean;
  authorName: string;
  authorRole: UserRole;
  createdAt: string;
  updatedAt: string;
}

export interface TimetableSlot {
  id: string;
  classId: string;
  className: string;
  section: string;
  dayOfWeek: 'Monday' | 'Tuesday' | 'Wednesday' | 'Thursday' | 'Friday' | 'Saturday';
  periodNumber: number;
  startTime: string;
  endTime: string;
  subject: string;
  staffId: string;
  staffName: string;
  room: string;
  createdAt: string;
}

export interface AuditLog {
  id: string;
  action: string;
  module: string;
  severity: 'info' | 'warning' | 'error';
  actorName: string;
  actorRole: string;
  details: string;
  createdAt: string;
}

export interface PortalSession {
  userId: string;
  username: string;
  role: UserRole;
  displayName: string;
  linkedEntityId: string;
  linkedStudentIds: string[];
  mustChangePassword: boolean;
  token: string;
}

export const DEFAULT_GRADE_RULES: GradeRule[] = [
  { grade: 'A+', minPercentage: 90, maxPercentage: 100, remarks: 'Outstanding Performance' },
  { grade: 'A', minPercentage: 80, maxPercentage: 89.99, remarks: 'Excellent Work' },
  { grade: 'B', minPercentage: 70, maxPercentage: 79.99, remarks: 'Very Good Effort' },
  { grade: 'C', minPercentage: 60, maxPercentage: 69.99, remarks: 'Good, Keep Improving' },
  { grade: 'D', minPercentage: 50, maxPercentage: 59.99, remarks: 'Satisfactory' },
  { grade: 'E', minPercentage: 40, maxPercentage: 49.99, remarks: 'Needs More Focus' },
  { grade: 'F', minPercentage: 0, maxPercentage: 39.99, remarks: 'Requires Immediate Attention' },
];

export const OFFICIAL_SCHOOL_NAME = 'Nawaz Sharif School Of Eminence Pindi Bhattian Girls Campus';

export const DEFAULT_SCHOOL_SETTINGS: SchoolSettings = {
  schoolName: OFFICIAL_SCHOOL_NAME,
  address: 'Pindi Bhattian Girls Campus',
  phone: '+1 (555) 234-8900',
  email: 'nssepb@gmail.com',
  academicSession: '2026–2027',
  principalName: 'Principal',
  resultTemplate: 'classic',
  primaryColor: '#047857',
  showPosition: true,
  passingPercentage: 40,
  grades: DEFAULT_GRADE_RULES,
};

export const DAYS_OF_WEEK = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'] as const;

export const DEFAULT_CREST_URL = '/src/assets/images/school_crest_logo_1798625408848.jpg';
export const LOGIN_CAMPUS_URL = '/src/assets/images/school_campus_login_1798625408909.jpg';
export const DEFAULT_CAMPUS_BANNER_URL = '/assets/aistudio/WhatsApp_Image_2026-12-30_at_5.55.17_PM_902f908a.jpeg';
