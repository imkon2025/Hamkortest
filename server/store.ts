import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import type {
  AuditLog,
  ExamAnswerInput,
  ExamResult,
  Group,
  NotificationItem,
  Organization,
  PaymentRecord,
  Plan,
  Question,
  Role,
  Subject,
  SubscriptionRecord,
  TeacherPermissions,
  Test,
  TestAssignment,
} from '../src/types/platform.ts';

export interface StoredUser {
  id: string;
  organizationId: string | null;
  fullName: string;
  username: string;
  email: string;
  phone: string;
  passwordHash: string;
  passwordSalt: string;
  role: Role;
  status: 'active' | 'suspended';
  permissions: TeacherPermissions;
  preferredLang: 'ru' | 'tg' | 'en';
  subjectIds: string[];
  createdAt: string;
}

export interface StoredSession {
  id: string;
  organizationId: string;
  testId: string;
  studentId: string;
  attemptNumber: number;
  questionOrder: string[];
  startedAt: string;
  expiresAt: string;
  submittedAt: string | null;
  status: 'in_progress' | 'submitted' | 'expired';
  answers: Record<string, ExamAnswerInput>;
  manualGrades: Record<string, { pointsAwarded: number; isCorrect: boolean; teacherFeedback: string }>;
}

export interface SystemSettings {
  platformName: string;
  defaultLanguage: 'ru' | 'tg' | 'en';
  maintenanceMode: boolean;
  allowPublicRegistration: boolean;
}

export interface DatabaseState {
  plans: Plan[];
  organizations: Organization[];
  users: StoredUser[];
  subjects: Subject[];
  groups: Group[];
  tests: Test[];
  testAssignments: TestAssignment[];
  questions: Question[];
  sessions: StoredSession[];
  results: ExamResult[];
  subscriptions: SubscriptionRecord[];
  payments: PaymentRecord[];
  auditLogs: AuditLog[];
  notifications: NotificationItem[];
  systemSettings: SystemSettings;
}

const DATA_DIR = path.resolve(process.cwd(), 'data');
const DB_FILE = path.join(DATA_DIR, 'hamkor-db.json');
export const UPLOADS_DIR = path.join(DATA_DIR, 'uploads');

function createDefaultPlans(): Plan[] {
  return [
    {
      id: 'plan-starter',
      code: 'starter',
      nameRu: 'Starter',
      nameTg: 'Starter',
      nameEn: 'Starter',
      descriptionRu: 'Для небольших учебных центров и репетиторских студий.',
      descriptionTg: 'Барои марказҳои хурди таълимӣ ва студияҳои омӯзишӣ.',
      descriptionEn: 'For small learning centers and tutoring studios.',
      maxStudents: 150,
      maxTeachers: 10,
      maxTests: 50,
      analyticsEnabled: true,
      aiEnabled: false,
      excelExportEnabled: true,
      priceLabel: 'По запросу',
      isActive: true,
    },
    {
      id: 'plan-pro',
      code: 'pro',
      nameRu: 'Pro',
      nameTg: 'Pro',
      nameEn: 'Pro',
      descriptionRu: 'Для растущих образовательных центров и языковых школ.',
      descriptionTg: 'Барои марказҳои таълимии рушдёбанда ва мактабҳои забон.',
      descriptionEn: 'For scaling educational centers and language academies.',
      maxStudents: 1000,
      maxTeachers: 60,
      maxTests: 400,
      analyticsEnabled: true,
      aiEnabled: true,
      excelExportEnabled: true,
      priceLabel: 'По запросу',
      isActive: true,
    },
    {
      id: 'plan-business',
      code: 'business',
      nameRu: 'Business',
      nameTg: 'Business',
      nameEn: 'Business',
      descriptionRu: 'Для крупных образовательных сетей, лицеев и университетов.',
      descriptionTg: 'Барои шабакаҳои калони таълимӣ, литсейҳо ва донишгоҳҳо.',
      descriptionEn: 'For large educational networks, colleges, and universities.',
      maxStudents: 10000,
      maxTeachers: 500,
      maxTests: 5000,
      analyticsEnabled: true,
      aiEnabled: true,
      excelExportEnabled: true,
      priceLabel: 'Индивидуально',
      isActive: true,
    },
  ];
}

function createInitialState(): DatabaseState {
  return {
    plans: createDefaultPlans(),
    organizations: [],
    users: [],
    subjects: [],
    groups: [],
    tests: [],
    testAssignments: [],
    questions: [],
    sessions: [],
    results: [],
    subscriptions: [],
    payments: [],
    auditLogs: [],
    notifications: [],
    systemSettings: {
      platformName: 'HAMKOR.TEST',
      defaultLanguage: 'ru',
      maintenanceMode: false,
      allowPublicRegistration: true,
    },
  };
}

let cachedState: DatabaseState | null = null;

function ensureDirs(): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  if (!fs.existsSync(UPLOADS_DIR)) {
    fs.mkdirSync(UPLOADS_DIR, { recursive: true });
  }
}

export function loadDb(): DatabaseState {
  if (cachedState) {
    return cachedState;
  }
  ensureDirs();
  if (fs.existsSync(DB_FILE)) {
    try {
      const raw = fs.readFileSync(DB_FILE, 'utf-8');
      const parsed = JSON.parse(raw) as Partial<DatabaseState>;
      const initial = createInitialState();
      const loadedTests = Array.isArray(parsed.tests) ? parsed.tests : [];
      const rawAssignments = Array.isArray(parsed.testAssignments) ? parsed.testAssignments : [];
      const seenPairs = new Set<string>();
      const normalizedAssignments: TestAssignment[] = [];

      for (const a of rawAssignments) {
        const key = `${a.testId}:${a.groupId}`;
        if (!seenPairs.has(key)) {
          seenPairs.add(key);
          normalizedAssignments.push(a);
        }
      }

      for (const t of loadedTests) {
        for (const gid of Array.isArray(t.assignedGroupIds) ? t.assignedGroupIds : []) {
          const key = `${t.id}:${gid}`;
          if (!seenPairs.has(key)) {
            seenPairs.add(key);
            normalizedAssignments.push({
              id: newId('asg'),
              organizationId: t.organizationId,
              testId: t.id,
              groupId: gid,
              assignedBy: t.createdBy,
              createdAt: t.updatedAt || t.createdAt || new Date().toISOString(),
            });
          }
        }
      }

      cachedState = {
        ...initial,
        ...parsed,
        testAssignments: normalizedAssignments,
        plans: parsed.plans && parsed.plans.length > 0 ? parsed.plans : initial.plans,
        systemSettings: { ...initial.systemSettings, ...(parsed.systemSettings || {}) },
      };
      return cachedState;
    } catch {
      cachedState = createInitialState();
      saveDb(cachedState);
      return cachedState;
    }
  }
  cachedState = createInitialState();
  saveDb(cachedState);
  return cachedState;
}

export function saveDb(state: DatabaseState): void {
  ensureDirs();
  cachedState = state;
  const tmpFile = `${DB_FILE}.${process.pid}.tmp`;
  fs.writeFileSync(tmpFile, JSON.stringify(state, null, 2), 'utf-8');
  fs.renameSync(tmpFile, DB_FILE);
}

export function newId(prefix: string): string {
  return `${prefix}-${crypto.randomUUID()}`;
}

export function appendAuditLog(
  db: DatabaseState,
  entry: {
    organizationId: string | null;
    actorId: string | null;
    action: string;
    entityType: string;
    entityId?: string | null;
    details?: Record<string, unknown>;
    level?: 'info' | 'warning' | 'error';
  }
): void {
  db.auditLogs.unshift({
    id: newId('log'),
    organizationId: entry.organizationId,
    actorId: entry.actorId,
    action: entry.action,
    entityType: entry.entityType,
    entityId: entry.entityId ?? null,
    details: entry.details ?? {},
    createdAt: new Date().toISOString(),
    level: entry.level ?? 'info',
  });
  if (db.auditLogs.length > 1000) {
    db.auditLogs = db.auditLogs.slice(0, 1000);
  }
}

export function appendNotification(
  db: DatabaseState,
  entry: {
    organizationId: string | null;
    recipientId: string;
    title: string;
    body: string;
  }
): void {
  db.notifications.unshift({
    id: newId('notif'),
    organizationId: entry.organizationId,
    recipientId: entry.recipientId,
    title: entry.title,
    body: entry.body,
    isRead: false,
    createdAt: new Date().toISOString(),
  });
  if (db.notifications.length > 1000) {
    db.notifications = db.notifications.slice(0, 1000);
  }
}
