export type Language = 'ru' | 'tg' | 'en';
export type ThemeMode = 'light' | 'dark';

export type Role = 'super_admin' | 'center_admin' | 'teacher' | 'student';

export type QuestionType =
  | 'single_choice'
  | 'multiple_choice'
  | 'true_false'
  | 'text_answer'
  | 'image_question'
  | 'audio_question'
  | 'listening'
  | 'matching'
  | 'fill_blanks'
  | 'ordering';

export type TestStatus = 'draft' | 'published' | 'completed' | 'archived';

export interface TeacherPermissions {
  canPublishTests: boolean;
  canDeleteOwnTests: boolean;
  canManualGrade: boolean;
  canUseAI: boolean;
}

export interface UserSession {
  id: string;
  username: string;
  email: string;
  fullName: string;
  phone?: string;
  role: Role;
  organizationId: string | null;
  organizationName: string | null;
  organizationStatus?: 'active' | 'suspended' | 'pending';
  permissions: TeacherPermissions;
  preferredLang: Language;
  planCode?: 'starter' | 'pro' | 'business' | null;
}

export interface Plan {
  id: string;
  code: 'starter' | 'pro' | 'business';
  nameRu: string;
  nameTg: string;
  nameEn: string;
  descriptionRu: string;
  descriptionTg: string;
  descriptionEn: string;
  maxStudents: number;
  maxTeachers: number;
  maxTests: number;
  analyticsEnabled: boolean;
  aiEnabled: boolean;
  excelExportEnabled: boolean;
  priceLabel: string;
  isActive: boolean;
}

export interface Organization {
  id: string;
  name: string;
  slug: string;
  city: string;
  phone: string;
  email: string;
  status: 'active' | 'suspended' | 'pending';
  createdAt: string;
  planCode?: 'starter' | 'pro' | 'business';
  subscriptionStatus?: 'active' | 'trial' | 'past_due' | 'cancelled';
  counts?: {
    students: number;
    teachers: number;
    tests: number;
    groups: number;
    sessions: number;
  };
}

export interface Subject {
  id: string;
  organizationId: string;
  name: string;
  code: string;
  description: string;
  createdAt: string;
}

export interface Group {
  id: string;
  organizationId: string;
  name: string;
  academicYear: string;
  studentIds: string[];
  teacherIds: string[];
  subjectIds: string[];
  createdAt: string;
}

export interface UserRecord {
  id: string;
  organizationId: string | null;
  organizationName?: string | null;
  fullName: string;
  username: string;
  email: string;
  phone: string;
  role: Role;
  status: 'active' | 'suspended';
  permissions: TeacherPermissions;
  subjectIds?: string[];
  groupIds?: string[];
  createdAt: string;
}

export interface QuestionOption {
  id: string;
  label: string;
  pairLabel?: string;
  orderIndex: number;
  isCorrect?: boolean; // Stripped for students before exam submission
}

export interface Question {
  id: string;
  organizationId: string;
  testId: string | null;
  inQuestionBank: boolean;
  subjectId: string | null;
  questionType: QuestionType;
  prompt: string;
  imageUrl?: string;
  audioUrl?: string;
  points: number;
  orderIndex: number;
  options: QuestionOption[];
  correctPayload?: {
    trueFalse?: boolean;
    acceptedText?: string[];
    blanks?: string[];
    orderingIds?: string[];
    matchingPairs?: { leftId: string; rightLabel: string }[];
  };
  explanation?: string;
  createdAt: string;
}

export interface Test {
  id: string;
  organizationId: string;
  subjectId: string | null;
  subjectName?: string;
  createdBy: string;
  creatorName?: string;
  title: string;
  topic: string;
  description: string;
  durationMinutes: number;
  passingScore: number;
  maxAttempts: number;
  shuffleQuestions: boolean;
  shuffleOptions: boolean;
  startsAt: string | null;
  endsAt: string | null;
  assignedGroupIds: string[];
  status: TestStatus;
  questionCount?: number;
  totalPoints?: number;
  questions?: Question[];
  createdAt: string;
  updatedAt: string;
}

export interface TestAssignment {
  id: string;
  organizationId: string;
  testId: string;
  groupId: string;
  assignedBy: string;
  createdAt: string;
}

export interface ExamAnswerInput {
  selectedOptionIds?: string[];
  trueFalse?: boolean;
  text?: string;
  blanks?: string[];
  orderingIds?: string[];
  matchingMap?: Record<string, string>;
}

export interface ExamSession {
  id: string;
  organizationId: string;
  testId: string;
  studentId: string;
  attemptNumber: number;
  questionOrder: string[];
  startedAt: string;
  expiresAt: string;
  serverNow: string;
  remainingSeconds: number;
  submittedAt: string | null;
  status: 'in_progress' | 'submitted' | 'expired';
  answers: Record<string, ExamAnswerInput>;
  test?: Omit<Test, 'questions'>;
  questions?: Question[];
}

export interface GradedAnswerDetail {
  questionId: string;
  prompt: string;
  questionType: QuestionType;
  points: number;
  pointsAwarded: number;
  isCorrect: boolean | null;
  needsManualReview: boolean;
  responsePayload: ExamAnswerInput;
  correctSummary?: string;
  explanation?: string;
  teacherFeedback?: string;
}

export interface ExamResult {
  id: string;
  organizationId: string;
  sessionId: string;
  testId: string;
  testTitle?: string;
  subjectName?: string;
  studentId: string;
  studentName?: string;
  groupNames?: string[];
  totalPoints: number;
  maxPoints: number;
  percentage: number;
  correctCount: number;
  incorrectCount: number;
  pendingManualCount: number;
  passed: boolean;
  gradedAt: string;
  details?: GradedAnswerDetail[];
}

export interface SubscriptionRecord {
  id: string;
  organizationId: string;
  organizationName: string;
  planId: string;
  planCode: 'starter' | 'pro' | 'business';
  status: 'active' | 'trial' | 'past_due' | 'cancelled';
  startsAt: string;
  endsAt: string | null;
}

export interface PaymentRecord {
  id: string;
  organizationId: string;
  organizationName: string;
  amount: number;
  currency: string;
  status: 'paid' | 'pending' | 'failed' | 'refunded';
  provider: string;
  referenceCode: string;
  createdAt: string;
}

export interface AuditLog {
  id: string;
  organizationId: string | null;
  organizationName?: string | null;
  actorId: string | null;
  actorName?: string | null;
  action: string;
  entityType: string;
  entityId: string | null;
  details: Record<string, unknown>;
  createdAt: string;
  level: 'info' | 'warning' | 'error';
}

export interface NotificationItem {
  id: string;
  organizationId: string | null;
  recipientId: string;
  title: string;
  body: string;
  isRead: boolean;
  createdAt: string;
}
