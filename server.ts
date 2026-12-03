import { GoogleGenAI, Type } from '@google/genai';
import crypto from 'crypto';
import dotenv from 'dotenv';
import express from 'express';
import fs from 'fs';
import http from 'http';
import path from 'path';
import { createServer as createViteServer } from 'vite';
import {
  clearSessionCookie,
  extractToken,
  hashPassword,
  requireAuth,
  requireRoles,
  setSessionCookie,
  signSessionToken,
  verifyPassword,
  type AuthedRequest,
} from './server/auth.ts';
import { gradeSessionOnServer, stripQuestionsForStudent } from './server/grading.ts';
import {
  appendAuditLog,
  appendNotification,
  loadDb,
  newId,
  saveDb,
  UPLOADS_DIR,
  type StoredSession,
  type StoredUser,
} from './server/store.ts';
import type { Question, QuestionType, Role, TeacherPermissions, Test, UserSession } from './src/types/platform.ts';

dotenv.config();

const PORT = 3000;

function toUserSession(user: StoredUser): UserSession {
  const db = loadDb();
  const org = user.organizationId ? db.organizations.find((o) => o.id === user.organizationId) : null;
  const sub = user.organizationId ? db.subscriptions.find((s) => s.organizationId === user.organizationId) : null;
  return {
    id: user.id,
    username: user.username,
    email: user.email,
    fullName: user.fullName,
    phone: user.phone,
    role: user.role,
    organizationId: user.organizationId,
    organizationName: org?.name ?? null,
    organizationStatus: org?.status,
    permissions: user.permissions,
    preferredLang: user.preferredLang || 'ru',
    planCode: sub?.planCode ?? null,
  };
}

function getGeminiClient(): GoogleGenAI | null {
  const key = process.env.GEMINI_API_KEY;
  if (!key || key === 'MY_GEMINI_API_KEY') return null;
  return new GoogleGenAI({
    apiKey: key,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function isSuperAdminClaimed(): boolean {
  const db = loadDb();
  const hasEnvPass = Boolean(process.env.SUPER_ADMIN_PASSCODE && process.env.SUPER_ADMIN_PASSCODE.trim().length > 0);
  const hasDbAdmin = db.users.some((u) => u.role === 'super_admin');
  return hasEnvPass || hasDbAdmin;
}

function defaultPermissionsForRole(role: Role): TeacherPermissions {
  if (role === 'center_admin' || role === 'super_admin') {
    return { canPublishTests: true, canDeleteOwnTests: true, canManualGrade: true, canUseAI: true };
  }
  if (role === 'teacher') {
    return { canPublishTests: true, canDeleteOwnTests: true, canManualGrade: true, canUseAI: true };
  }
  return { canPublishTests: false, canDeleteOwnTests: false, canManualGrade: false, canUseAI: false };
}

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '15mb' }));

  // ==================== PUBLIC ENDPOINTS ====================
  app.get('/api/public/plans', (_req, res) => {
    const db = loadDb();
    res.json({ plans: db.plans.filter((p) => p.isActive) });
  });

  app.get('/api/public/stats', (_req, res) => {
    const db = loadDb();
    res.json({
      organizationsCount: db.organizations.filter((o) => o.status === 'active').length,
      testsCount: db.tests.filter((t) => t.status === 'published').length,
      completedSessionsCount: db.results.length,
      supabaseConfigured: Boolean(process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL),
    });
  });

  // ==================== AUTH ENDPOINTS ====================
  app.get('/api/auth/me', (req: AuthedRequest, res) => {
    const authHeader = req.headers.authorization;
    const cookieHeader = req.headers.cookie || '';
    const hasCookie = cookieHeader.includes('hamkor_session=');
    if (!authHeader && !hasCookie) {
      res.json({ user: null, token: null, superAdminClaimed: isSuperAdminClaimed() });
      return;
    }
    requireAuth(req, res, () => {
      if (!req.authUser) {
        res.json({ user: null, token: null, superAdminClaimed: isSuperAdminClaimed() });
        return;
      }
      const activeToken =
        extractToken(req) ||
        signSessionToken({
          userId: req.authUser.id,
          role: req.authUser.role,
          organizationId: req.authUser.organizationId,
        });
      res.json({
        user: toUserSession(req.authUser),
        token: activeToken,
        superAdminClaimed: isSuperAdminClaimed(),
      });
    });
  });

  app.get('/api/super-admin/status', (_req, res) => {
    const db = loadDb();
    res.json({
      claimed: isSuperAdminClaimed(),
      envConfigured: Boolean(process.env.SUPER_ADMIN_PASSCODE && process.env.SUPER_ADMIN_PASSCODE.trim().length > 0),
      totalCenters: db.organizations.length,
    });
  });

  app.post('/api/super-admin/bootstrap', (req, res) => {
    if (isSuperAdminClaimed()) {
      res.status(409).json({ error: 'Super Admin already configured' });
      return;
    }
    const { fullName, email, password } = req.body as { fullName?: string; email?: string; password?: string };
    if (!email || !password || password.length < 8) {
      res.status(400).json({ error: 'Valid email and password (min 8 chars) required' });
      return;
    }
    const db = loadDb();
    const cleanEmail = email.trim().toLowerCase();
    const { hash, salt } = hashPassword(password);
    const adminUser: StoredUser = {
      id: newId('usr'),
      organizationId: null,
      fullName: (fullName || 'Super Admin').trim(),
      username: cleanEmail,
      email: cleanEmail,
      phone: '',
      passwordHash: hash,
      passwordSalt: salt,
      role: 'super_admin',
      status: 'active',
      permissions: defaultPermissionsForRole('super_admin'),
      preferredLang: 'ru',
      subjectIds: [],
      createdAt: new Date().toISOString(),
    };
    db.users.push(adminUser);
    appendAuditLog(db, {
      organizationId: null,
      actorId: adminUser.id,
      action: 'super_admin.bootstrap',
      entityType: 'user',
      entityId: adminUser.id,
      details: { email: cleanEmail },
    });
    saveDb(db);

    const token = signSessionToken({ userId: adminUser.id, role: 'super_admin', organizationId: null });
    setSessionCookie(req, res, token);
    res.json({ token, user: toUserSession(adminUser) });
  });

  app.post('/api/super-admin/login', (req, res) => {
    const { identifier, password } = req.body as { identifier?: string; password?: string };
    if (!identifier || !password) {
      res.status(400).json({ error: 'Credentials required' });
      return;
    }
    const db = loadDb();
    const cleanId = identifier.trim().toLowerCase();

    const envPass = process.env.SUPER_ADMIN_PASSCODE?.trim();
    const envEmail = (process.env.SUPER_ADMIN_EMAIL || 'superadmin@hamkor.test').trim().toLowerCase();

    if (envPass) {
      const passBuf = Buffer.from(password);
      const envBuf = Buffer.from(envPass);
      const emailMatch = cleanId === envEmail || cleanId === 'superadmin';
      const passMatch = passBuf.length === envBuf.length && crypto.timingSafeEqual(passBuf, envBuf);
      if (!emailMatch || !passMatch) {
        res.status(401).json({ error: 'Invalid Super Admin credentials' });
        return;
      }
      let user = db.users.find((u) => u.role === 'super_admin');
      if (!user) {
        const { hash, salt } = hashPassword(password);
        user = {
          id: newId('usr'),
          organizationId: null,
          fullName: 'Super Admin',
          username: envEmail,
          email: envEmail,
          phone: '',
          passwordHash: hash,
          passwordSalt: salt,
          role: 'super_admin',
          status: 'active',
          permissions: defaultPermissionsForRole('super_admin'),
          preferredLang: 'ru',
          subjectIds: [],
          createdAt: new Date().toISOString(),
        };
        db.users.push(user);
        saveDb(db);
      }
      const token = signSessionToken({ userId: user.id, role: 'super_admin', organizationId: null });
      setSessionCookie(req, res, token);
      res.json({ token, user: toUserSession(user) });
      return;
    }

    const user = db.users.find(
      (u) => u.role === 'super_admin' && (u.email.toLowerCase() === cleanId || u.username.toLowerCase() === cleanId)
    );
    if (!user || !verifyPassword(password, user.passwordHash, user.passwordSalt)) {
      res.status(401).json({ error: 'Invalid Super Admin credentials' });
      return;
    }
    appendAuditLog(db, {
      organizationId: null,
      actorId: user.id,
      action: 'super_admin.login',
      entityType: 'user',
      entityId: user.id,
    });
    saveDb(db);
    const token = signSessionToken({ userId: user.id, role: 'super_admin', organizationId: null });
    setSessionCookie(req, res, token);
    res.json({ token, user: toUserSession(user) });
  });

  app.post('/api/auth/register-center', (req, res) => {
    const db = loadDb();
    if (!db.systemSettings.allowPublicRegistration) {
      res.status(403).json({ error: 'Public registration is currently disabled' });
      return;
    }
    const { centerName, city, phone, email, adminName, username, password, planCode } = req.body as {
      centerName?: string;
      city?: string;
      phone?: string;
      email?: string;
      adminName?: string;
      username?: string;
      password?: string;
      planCode?: 'starter' | 'pro' | 'business';
    };

    if (!centerName || !adminName || !username || !password || password.length < 6) {
      res.status(400).json({ error: 'All required center and admin fields (password min 6 chars) must be provided' });
      return;
    }

    const cleanUsername = username.trim().toLowerCase();
    const cleanEmail = (email || `${cleanUsername}@center.local`).trim().toLowerCase();
    if (db.users.some((u) => u.username.toLowerCase() === cleanUsername)) {
      res.status(409).json({ error: 'Username already exists' });
      return;
    }

    const plan = db.plans.find((p) => p.code === (planCode || 'starter')) || db.plans[0];
    const orgId = newId('org');
    const slugBase = centerName
      .toLowerCase()
      .replace(/[^a-z0-9а-яё]+/gi, '-')
      .replace(/^-|-$/g, '') || 'center';
    const orgSlug = `${slugBase}-${orgId.slice(-6)}`;

    db.organizations.push({
      id: orgId,
      name: centerName.trim(),
      slug: orgSlug,
      city: (city || '').trim(),
      phone: (phone || '').trim(),
      email: cleanEmail,
      status: 'active',
      createdAt: new Date().toISOString(),
    });

    const subId = newId('sub');
    db.subscriptions.push({
      id: subId,
      organizationId: orgId,
      organizationName: centerName.trim(),
      planId: plan.id,
      planCode: plan.code,
      status: 'active',
      startsAt: new Date().toISOString(),
      endsAt: null,
    });

    const { hash, salt } = hashPassword(password);
    const adminUser: StoredUser = {
      id: newId('usr'),
      organizationId: orgId,
      fullName: adminName.trim(),
      username: cleanUsername,
      email: cleanEmail,
      phone: (phone || '').trim(),
      passwordHash: hash,
      passwordSalt: salt,
      role: 'center_admin',
      status: 'active',
      permissions: defaultPermissionsForRole('center_admin'),
      preferredLang: 'ru',
      subjectIds: [],
      createdAt: new Date().toISOString(),
    };
    db.users.push(adminUser);

    appendAuditLog(db, {
      organizationId: orgId,
      actorId: adminUser.id,
      action: 'organization.registered',
      entityType: 'organization',
      entityId: orgId,
      details: { centerName: centerName.trim(), planCode: plan.code },
    });
    saveDb(db);

    const token = signSessionToken({ userId: adminUser.id, role: 'center_admin', organizationId: orgId });
    setSessionCookie(req, res, token);
    res.status(201).json({ token, user: toUserSession(adminUser) });
  });

  app.post('/api/auth/login', (req, res) => {
    const { identifier, password } = req.body as { identifier?: string; password?: string };
    if (!identifier || !password) {
      res.status(400).json({ error: 'Username/email and password required' });
      return;
    }
    const db = loadDb();
    const cleanId = identifier.trim().toLowerCase();

    // Super Admin cannot log in via standard center login portal
    const user = db.users.find(
      (u) =>
        u.role !== 'super_admin' &&
        (u.username.toLowerCase() === cleanId || (u.email && u.email.toLowerCase() === cleanId))
    );

    if (!user || !verifyPassword(password, user.passwordHash, user.passwordSalt)) {
      res.status(401).json({ error: 'Invalid login or password' });
      return;
    }
    if (user.status !== 'active') {
      res.status(403).json({ error: 'Your account has been suspended' });
      return;
    }
    if (user.organizationId) {
      const org = db.organizations.find((o) => o.id === user.organizationId);
      if (!org || org.status === 'suspended') {
        res.status(403).json({ error: 'Educational center is suspended' });
        return;
      }
    }

    appendAuditLog(db, {
      organizationId: user.organizationId,
      actorId: user.id,
      action: 'user.login',
      entityType: 'user',
      entityId: user.id,
    });
    saveDb(db);

    const token = signSessionToken({ userId: user.id, role: user.role, organizationId: user.organizationId });
    setSessionCookie(req, res, token);
    res.json({ token, user: toUserSession(user) });
  });

  app.post('/api/auth/logout', (req, res) => {
    clearSessionCookie(req, res);
    res.json({ ok: true });
  });

  app.patch('/api/auth/preferences', requireAuth, (req: AuthedRequest, res) => {
    const db = loadDb();
    const user = db.users.find((u) => u.id === req.authUser!.id);
    if (!user) {
      res.status(404).json({ error: 'User not found' });
      return;
    }
    const { preferredLang, fullName, phone, newPassword } = req.body as {
      preferredLang?: 'ru' | 'tg' | 'en';
      fullName?: string;
      phone?: string;
      newPassword?: string;
    };
    if (preferredLang && ['ru', 'tg', 'en'].includes(preferredLang)) {
      user.preferredLang = preferredLang;
    }
    if (fullName && fullName.trim()) {
      user.fullName = fullName.trim();
    }
    if (typeof phone === 'string') {
      user.phone = phone.trim();
    }
    if (newPassword && newPassword.length >= 6) {
      const { hash, salt } = hashPassword(newPassword);
      user.passwordHash = hash;
      user.passwordSalt = salt;
    }
    saveDb(db);
    res.json({ user: toUserSession(user) });
  });

  app.get('/api/notifications', requireAuth, (req: AuthedRequest, res) => {
    const db = loadDb();
    const items = db.notifications.filter((n) => n.recipientId === req.authUser!.id).slice(0, 30);
    res.json({ notifications: items });
  });

  app.post('/api/notifications/read-all', requireAuth, (req: AuthedRequest, res) => {
    const db = loadDb();
    for (const n of db.notifications) {
      if (n.recipientId === req.authUser!.id) {
        n.isRead = true;
      }
    }
    saveDb(db);
    res.json({ ok: true });
  });

  // ==================== MEDIA UPLOAD & ACCESS ====================
  app.post('/api/media/upload', requireAuth, requireRoles(['super_admin', 'center_admin', 'teacher']), (req: AuthedRequest, res) => {
    const { fileName, mimeType, base64Data } = req.body as {
      fileName?: string;
      mimeType?: string;
      base64Data?: string;
    };
    if (!fileName || !mimeType || !base64Data) {
      res.status(400).json({ error: 'Missing file payload' });
      return;
    }
    const allowedMimes: Record<string, string> = {
      'image/jpeg': 'jpg',
      'image/png': 'png',
      'image/webp': 'webp',
      'image/gif': 'gif',
      'audio/mpeg': 'mp3',
      'audio/mp3': 'mp3',
      'audio/wav': 'wav',
      'audio/ogg': 'ogg',
      'audio/webm': 'webm',
    };
    const ext = allowedMimes[mimeType.toLowerCase()];
    if (!ext) {
      res.status(400).json({ error: 'Unsupported media type' });
      return;
    }

    const stripped = base64Data.includes(',') ? base64Data.split(',')[1] : base64Data;
    const buffer = Buffer.from(stripped, 'base64');
    if (buffer.length > 8 * 1024 * 1024) {
      res.status(413).json({ error: 'File exceeds 8MB limit' });
      return;
    }

    const orgScope = req.authUser!.organizationId || 'platform';
    const safeOrgDir = path.resolve(UPLOADS_DIR, orgScope);
    if (!safeOrgDir.startsWith(UPLOADS_DIR + path.sep)) {
      res.status(400).json({ error: 'Invalid storage scope' });
      return;
    }
    if (!fs.existsSync(safeOrgDir)) {
      fs.mkdirSync(safeOrgDir, { recursive: true });
    }
    const storedName = `${crypto.randomUUID()}.${ext}`;
    const targetPath = path.resolve(safeOrgDir, storedName);
    if (!targetPath.startsWith(safeOrgDir + path.sep)) {
      res.status(400).json({ error: 'Invalid file path' });
      return;
    }
    fs.writeFileSync(targetPath, buffer);

    res.status(201).json({
      url: `/api/media/${orgScope}/${storedName}`,
      mimeType,
      sizeBytes: buffer.length,
    });
  });

  app.get('/api/media/:orgScope/:fileName', requireAuth, (req: AuthedRequest, res) => {
    const { orgScope, fileName } = req.params;
    const user = req.authUser!;
    if (user.role !== 'super_admin' && orgScope !== 'platform' && user.organizationId !== orgScope) {
      res.status(403).json({ error: 'Forbidden media access' });
      return;
    }
    const safeDir = path.resolve(UPLOADS_DIR, orgScope);
    const targetPath = path.resolve(safeDir, fileName);
    if (!targetPath.startsWith(safeDir + path.sep) || !fs.existsSync(targetPath)) {
      res.status(404).json({ error: 'Media not found' });
      return;
    }
    res.sendFile(targetPath);
  });

  // ==================== SUPER ADMIN ENDPOINTS ====================
  app.get('/api/super-admin/overview', requireAuth, requireRoles(['super_admin']), (_req, res) => {
    const db = loadDb();
    const orgs = db.organizations.map((org) => {
      const orgUsers = db.users.filter((u) => u.organizationId === org.id);
      const sub = db.subscriptions.find((s) => s.organizationId === org.id);
      return {
        ...org,
        planCode: sub?.planCode || 'starter',
        subscriptionStatus: sub?.status || 'active',
        counts: {
          students: orgUsers.filter((u) => u.role === 'student').length,
          teachers: orgUsers.filter((u) => u.role === 'teacher').length,
          tests: db.tests.filter((t) => t.organizationId === org.id).length,
          groups: db.groups.filter((g) => g.organizationId === org.id).length,
          sessions: db.sessions.filter((s) => s.organizationId === org.id).length,
        },
      };
    });

    const totalStudents = db.users.filter((u) => u.role === 'student').length;
    const totalTeachers = db.users.filter((u) => u.role === 'teacher').length;
    const totalTests = db.tests.length;
    const totalSessions = db.sessions.length;
    const paidSum = db.payments
      .filter((p) => p.status === 'paid')
      .reduce((acc, p) => acc + Number(p.amount || 0), 0);

    const orgLookup = new Map(db.organizations.map((o) => [o.id, o.name]));
    const userLookup = new Map(db.users.map((u) => [u.id, u.fullName]));

    res.json({
      stats: {
        totalCenters: db.organizations.length,
        activeCenters: db.organizations.filter((o) => o.status === 'active').length,
        totalStudents,
        totalTeachers,
        totalTests,
        totalSessions,
        totalRevenue: paidSum,
      },
      organizations: orgs,
      subscriptions: db.subscriptions,
      plans: db.plans,
      payments: db.payments,
      users: db.users.map((u) => ({
        id: u.id,
        organizationId: u.organizationId,
        organizationName: u.organizationId ? orgLookup.get(u.organizationId) || null : null,
        fullName: u.fullName,
        username: u.username,
        email: u.email,
        phone: u.phone,
        role: u.role,
        status: u.status,
        permissions: u.permissions,
        createdAt: u.createdAt,
      })),
      auditLogs: db.auditLogs.slice(0, 150).map((l) => ({
        ...l,
        organizationName: l.organizationId ? orgLookup.get(l.organizationId) || null : 'Platform',
        actorName: l.actorId ? userLookup.get(l.actorId) || 'System' : 'System',
      })),
      systemSettings: db.systemSettings,
    });
  });

  app.post('/api/super-admin/organizations', requireAuth, requireRoles(['super_admin']), (req: AuthedRequest, res) => {
    const db = loadDb();
    const { name, city, phone, email, adminName, adminUsername, adminPassword, planCode } = req.body as {
      name?: string;
      city?: string;
      phone?: string;
      email?: string;
      adminName?: string;
      adminUsername?: string;
      adminPassword?: string;
      planCode?: 'starter' | 'pro' | 'business';
    };
    if (!name || !adminName || !adminUsername || !adminPassword || adminPassword.length < 6) {
      res.status(400).json({ error: 'Center name and admin credentials (min 6 chars) required' });
      return;
    }
    const cleanUsername = adminUsername.trim().toLowerCase();
    if (db.users.some((u) => u.username.toLowerCase() === cleanUsername)) {
      res.status(409).json({ error: 'Admin username already exists' });
      return;
    }

    const plan = db.plans.find((p) => p.code === (planCode || 'starter')) || db.plans[0];
    const orgId = newId('org');
    const org = {
      id: orgId,
      name: name.trim(),
      slug: `${name.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${orgId.slice(-5)}`,
      city: (city || '').trim(),
      phone: (phone || '').trim(),
      email: (email || `${cleanUsername}@center.local`).trim().toLowerCase(),
      status: 'active' as const,
      createdAt: new Date().toISOString(),
    };
    db.organizations.push(org);
    db.subscriptions.push({
      id: newId('sub'),
      organizationId: orgId,
      organizationName: org.name,
      planId: plan.id,
      planCode: plan.code,
      status: 'active',
      startsAt: new Date().toISOString(),
      endsAt: null,
    });

    const { hash, salt } = hashPassword(adminPassword);
    db.users.push({
      id: newId('usr'),
      organizationId: orgId,
      fullName: adminName.trim(),
      username: cleanUsername,
      email: org.email,
      phone: org.phone,
      passwordHash: hash,
      passwordSalt: salt,
      role: 'center_admin',
      status: 'active',
      permissions: defaultPermissionsForRole('center_admin'),
      preferredLang: 'ru',
      subjectIds: [],
      createdAt: new Date().toISOString(),
    });

    appendAuditLog(db, {
      organizationId: orgId,
      actorId: req.authUser!.id,
      action: 'super_admin.create_organization',
      entityType: 'organization',
      entityId: orgId,
      details: { name: org.name, planCode: plan.code },
    });
    saveDb(db);
    res.status(201).json({ organization: org });
  });

  app.patch('/api/super-admin/organizations/:id', requireAuth, requireRoles(['super_admin']), (req: AuthedRequest, res) => {
    const db = loadDb();
    const org = db.organizations.find((o) => o.id === req.params.id);
    if (!org) {
      res.status(404).json({ error: 'Organization not found' });
      return;
    }
    const { name, city, phone, email, status, planCode } = req.body as {
      name?: string;
      city?: string;
      phone?: string;
      email?: string;
      status?: 'active' | 'suspended' | 'pending';
      planCode?: 'starter' | 'pro' | 'business';
    };
    if (name) org.name = name.trim();
    if (typeof city === 'string') org.city = city.trim();
    if (typeof phone === 'string') org.phone = phone.trim();
    if (typeof email === 'string') org.email = email.trim();
    if (status && ['active', 'suspended', 'pending'].includes(status)) org.status = status;

    if (planCode) {
      const plan = db.plans.find((p) => p.code === planCode);
      const sub = db.subscriptions.find((s) => s.organizationId === org.id);
      if (plan && sub) {
        sub.planId = plan.id;
        sub.planCode = plan.code;
        sub.organizationName = org.name;
      }
    }

    appendAuditLog(db, {
      organizationId: org.id,
      actorId: req.authUser!.id,
      action: 'super_admin.update_organization',
      entityType: 'organization',
      entityId: org.id,
      details: { status: org.status, planCode },
    });
    saveDb(db);
    res.json({ organization: org });
  });

  app.patch('/api/super-admin/plans/:id', requireAuth, requireRoles(['super_admin']), (req: AuthedRequest, res) => {
    const db = loadDb();
    const plan = db.plans.find((p) => p.id === req.params.id);
    if (!plan) {
      res.status(404).json({ error: 'Plan not found' });
      return;
    }
    const { maxStudents, maxTeachers, maxTests, analyticsEnabled, aiEnabled, excelExportEnabled, priceLabel, isActive } =
      req.body;
    if (typeof maxStudents === 'number') plan.maxStudents = maxStudents;
    if (typeof maxTeachers === 'number') plan.maxTeachers = maxTeachers;
    if (typeof maxTests === 'number') plan.maxTests = maxTests;
    if (typeof analyticsEnabled === 'boolean') plan.analyticsEnabled = analyticsEnabled;
    if (typeof aiEnabled === 'boolean') plan.aiEnabled = aiEnabled;
    if (typeof excelExportEnabled === 'boolean') plan.excelExportEnabled = excelExportEnabled;
    if (typeof priceLabel === 'string') plan.priceLabel = priceLabel;
    if (typeof isActive === 'boolean') plan.isActive = isActive;
    saveDb(db);
    res.json({ plan });
  });

  app.patch('/api/super-admin/subscriptions/:id', requireAuth, requireRoles(['super_admin']), (req: AuthedRequest, res) => {
    const db = loadDb();
    const sub = db.subscriptions.find((s) => s.id === req.params.id);
    if (!sub) {
      res.status(404).json({ error: 'Subscription not found' });
      return;
    }
    const { planCode, status, endsAt } = req.body;
    if (planCode) {
      const plan = db.plans.find((p) => p.code === planCode);
      if (plan) {
        sub.planId = plan.id;
        sub.planCode = plan.code;
      }
    }
    if (status && ['active', 'trial', 'past_due', 'cancelled'].includes(status)) {
      sub.status = status;
    }
    if (endsAt !== undefined) sub.endsAt = endsAt;
    saveDb(db);
    res.json({ subscription: sub });
  });

  app.post('/api/super-admin/payments', requireAuth, requireRoles(['super_admin']), (req: AuthedRequest, res) => {
    const db = loadDb();
    const { organizationId, amount, currency, status, provider, referenceCode } = req.body;
    const org = db.organizations.find((o) => o.id === organizationId);
    if (!org) {
      res.status(404).json({ error: 'Organization not found' });
      return;
    }
    const payment = {
      id: newId('pay'),
      organizationId: org.id,
      organizationName: org.name,
      amount: Number(amount) || 0,
      currency: currency || 'USD',
      status: status || 'paid',
      provider: provider || 'invoice',
      referenceCode: referenceCode || `INV-${Date.now().toString().slice(-6)}`,
      createdAt: new Date().toISOString(),
    };
    db.payments.unshift(payment);
    appendAuditLog(db, {
      organizationId: org.id,
      actorId: req.authUser!.id,
      action: 'super_admin.record_payment',
      entityType: 'payment',
      entityId: payment.id,
      details: { amount: payment.amount, currency: payment.currency },
    });
    saveDb(db);
    res.status(201).json({ payment });
  });

  app.patch('/api/super-admin/users/:id/status', requireAuth, requireRoles(['super_admin']), (req: AuthedRequest, res) => {
    const db = loadDb();
    const target = db.users.find((u) => u.id === req.params.id);
    if (!target || target.role === 'super_admin') {
      res.status(404).json({ error: 'User not found or protected' });
      return;
    }
    const { status } = req.body as { status: 'active' | 'suspended' };
    if (status === 'active' || status === 'suspended') {
      target.status = status;
      saveDb(db);
    }
    res.json({ ok: true });
  });

  app.patch('/api/super-admin/settings', requireAuth, requireRoles(['super_admin']), (req: AuthedRequest, res) => {
    const db = loadDb();
    const { platformName, defaultLanguage, maintenanceMode, allowPublicRegistration } = req.body;
    if (typeof platformName === 'string' && platformName.trim()) db.systemSettings.platformName = platformName.trim();
    if (defaultLanguage && ['ru', 'tg', 'en'].includes(defaultLanguage)) db.systemSettings.defaultLanguage = defaultLanguage;
    if (typeof maintenanceMode === 'boolean') db.systemSettings.maintenanceMode = maintenanceMode;
    if (typeof allowPublicRegistration === 'boolean') db.systemSettings.allowPublicRegistration = allowPublicRegistration;
    saveDb(db);
    res.json({ systemSettings: db.systemSettings });
  });

  // ==================== CENTER ADMIN & TEACHER SHARED ORG DATA ====================
  function getOrgPlan(db: ReturnType<typeof loadDb>, orgId: string) {
    const sub = db.subscriptions.find((s) => s.organizationId === orgId);
    return db.plans.find((p) => p.code === (sub?.planCode || 'starter')) || db.plans[0];
  }

  function syncTestAssignments(db: ReturnType<typeof loadDb>, test: Test, assignedBy: string) {
    const orgGroupIds = new Set(
      db.groups.filter((g) => g.organizationId === test.organizationId).map((g) => g.id)
    );
    const uniqueGroupIds = Array.from(new Set(test.assignedGroupIds || [])).filter((gid) =>
      orgGroupIds.has(gid)
    );
    test.assignedGroupIds = uniqueGroupIds;

    const existingForTest = db.testAssignments.filter((a) => a.testId === test.id);
    const existingByGroup = new Map(existingForTest.map((a) => [a.groupId, a]));
    const otherAssignments = db.testAssignments.filter((a) => a.testId !== test.id);
    const now = new Date().toISOString();

    const nextForTest = uniqueGroupIds.map((gid) => {
      const existing = existingByGroup.get(gid);
      if (existing) return existing;
      return {
        id: newId('asg'),
        organizationId: test.organizationId,
        testId: test.id,
        groupId: gid,
        assignedBy,
        createdAt: now,
      };
    });

    db.testAssignments = [...otherAssignments, ...nextForTest];
  }

  function getTestAssignedGroupIds(db: ReturnType<typeof loadDb>, test: Test): string[] {
    const fromTest = Array.isArray(test.assignedGroupIds) ? test.assignedGroupIds : [];
    const fromTable = db.testAssignments
      .filter((a) => a.testId === test.id && a.organizationId === test.organizationId)
      .map((a) => a.groupId);
    return Array.from(new Set([...fromTest, ...fromTable]));
  }

  function getTestWindowStatus(test: Test, nowMs = Date.now()): 'upcoming' | 'open' | 'closed' {
    const startMs = test.startsAt ? new Date(test.startsAt).getTime() : NaN;
    const endMs = test.endsAt ? new Date(test.endsAt).getTime() : NaN;
    if (!Number.isNaN(startMs) && startMs > nowMs) return 'upcoming';
    if (!Number.isNaN(endMs) && endMs < nowMs) return 'closed';
    return 'open';
  }

  app.get('/api/org/overview', requireAuth, requireRoles(['center_admin', 'teacher']), (req: AuthedRequest, res) => {
    const db = loadDb();
    const user = req.authUser!;
    const orgId = user.organizationId!;
    const org = db.organizations.find((o) => o.id === orgId);
    const plan = getOrgPlan(db, orgId);
    const sub = db.subscriptions.find((s) => s.organizationId === orgId);

    const orgUsers = db.users.filter((u) => u.organizationId === orgId);
    const students = orgUsers.filter((u) => u.role === 'student');
    const teachers = orgUsers.filter((u) => u.role === 'teacher');
    const groups = db.groups.filter((g) => g.organizationId === orgId);
    const subjects = db.subjects.filter((s) => s.organizationId === orgId);
    const tests = db.tests.filter((t) => t.organizationId === orgId);
    const questions = db.questions.filter((q) => q.organizationId === orgId);
    const results = db.results.filter((r) => r.organizationId === orgId);

    const subjectLookup = new Map(subjects.map((s) => [s.id, s.name]));
    const userLookup = new Map(orgUsers.map((u) => [u.id, u.fullName]));
    const testLookup = new Map(tests.map((t) => [t.id, t]));

    const visibleGroups =
      user.role === 'teacher' ? groups.filter((g) => g.teacherIds.includes(user.id)) : groups;

    const visibleTests =
      user.role === 'teacher' ? tests.filter((t) => t.createdBy === user.id) : tests;

    const visibleTestIds = new Set(visibleTests.map((t) => t.id));
    const visibleResults =
      user.role === 'teacher' ? results.filter((r) => visibleTestIds.has(r.testId)) : results;

    res.json({
      organization: org,
      plan,
      subscription: sub,
      subjects,
      groups: visibleGroups,
      allGroups: groups,
      students: students.map((s) => ({
        id: s.id,
        organizationId: s.organizationId,
        fullName: s.fullName,
        username: s.username,
        email: s.email,
        phone: s.phone,
        role: s.role,
        status: s.status,
        permissions: s.permissions,
        groupIds: groups.filter((g) => g.studentIds.includes(s.id)).map((g) => g.id),
        createdAt: s.createdAt,
      })),
      teachers: teachers.map((t) => ({
        id: t.id,
        organizationId: t.organizationId,
        fullName: t.fullName,
        username: t.username,
        email: t.email,
        phone: t.phone,
        role: t.role,
        status: t.status,
        permissions: t.permissions,
        subjectIds: t.subjectIds,
        groupIds: groups.filter((g) => g.teacherIds.includes(t.id)).map((g) => g.id),
        createdAt: t.createdAt,
      })),
      tests: visibleTests.map((t) => {
        const tQuestions = questions.filter((q) => q.testId === t.id).sort((a, b) => a.orderIndex - b.orderIndex);
        return {
          ...t,
          subjectName: t.subjectId ? subjectLookup.get(t.subjectId) || '' : '',
          creatorName: userLookup.get(t.createdBy) || '',
          questionCount: tQuestions.length,
          totalPoints: tQuestions.reduce((sum, q) => sum + Number(q.points || 1), 0),
          questions: tQuestions,
        };
      }),
      questionBank: questions.filter((q) => q.inQuestionBank),
      results: visibleResults.map((r) => {
        const t = testLookup.get(r.testId);
        const sGroups = groups.filter((g) => g.studentIds.includes(r.studentId)).map((g) => g.name);
        return {
          ...r,
          testTitle: t?.title || 'Test',
          subjectName: t?.subjectId ? subjectLookup.get(t.subjectId) || '' : '',
          studentName: userLookup.get(r.studentId) || 'Student',
          groupNames: sGroups,
        };
      }),
    });
  });

  // ==================== CENTER ADMIN: SUBJECTS ====================
  app.post('/api/org/subjects', requireAuth, requireRoles(['center_admin']), (req: AuthedRequest, res) => {
    const db = loadDb();
    const orgId = req.authUser!.organizationId!;
    const { name, code, description } = req.body as { name?: string; code?: string; description?: string };
    if (!name || !name.trim()) {
      res.status(400).json({ error: 'Subject name required' });
      return;
    }
    const subject = {
      id: newId('subj'),
      organizationId: orgId,
      name: name.trim(),
      code: (code || '').trim(),
      description: (description || '').trim(),
      createdAt: new Date().toISOString(),
    };
    db.subjects.push(subject);
    saveDb(db);
    res.status(201).json({ subject });
  });

  app.patch('/api/org/subjects/:id', requireAuth, requireRoles(['center_admin']), (req: AuthedRequest, res) => {
    const db = loadDb();
    const orgId = req.authUser!.organizationId!;
    const subject = db.subjects.find((s) => s.id === req.params.id && s.organizationId === orgId);
    if (!subject) {
      res.status(404).json({ error: 'Subject not found' });
      return;
    }
    const { name, code, description } = req.body;
    if (name?.trim()) subject.name = name.trim();
    if (typeof code === 'string') subject.code = code.trim();
    if (typeof description === 'string') subject.description = description.trim();
    saveDb(db);
    res.json({ subject });
  });

  app.delete('/api/org/subjects/:id', requireAuth, requireRoles(['center_admin']), (req: AuthedRequest, res) => {
    const db = loadDb();
    const orgId = req.authUser!.organizationId!;
    db.subjects = db.subjects.filter((s) => !(s.id === req.params.id && s.organizationId === orgId));
    saveDb(db);
    res.json({ ok: true });
  });

  // ==================== CENTER ADMIN: GROUPS ====================
  app.post('/api/org/groups', requireAuth, requireRoles(['center_admin']), (req: AuthedRequest, res) => {
    const db = loadDb();
    const orgId = req.authUser!.organizationId!;
    const { name, academicYear, studentIds, teacherIds, subjectIds } = req.body;
    if (!name || !name.trim()) {
      res.status(400).json({ error: 'Group name required' });
      return;
    }
    const group = {
      id: newId('grp'),
      organizationId: orgId,
      name: name.trim(),
      academicYear: (academicYear || '2026').trim(),
      studentIds: Array.isArray(studentIds) ? studentIds : [],
      teacherIds: Array.isArray(teacherIds) ? teacherIds : [],
      subjectIds: Array.isArray(subjectIds) ? subjectIds : [],
      createdAt: new Date().toISOString(),
    };
    db.groups.push(group);
    saveDb(db);
    res.status(201).json({ group });
  });

  app.patch('/api/org/groups/:id', requireAuth, requireRoles(['center_admin']), (req: AuthedRequest, res) => {
    const db = loadDb();
    const orgId = req.authUser!.organizationId!;
    const group = db.groups.find((g) => g.id === req.params.id && g.organizationId === orgId);
    if (!group) {
      res.status(404).json({ error: 'Group not found' });
      return;
    }
    const { name, academicYear, studentIds, teacherIds, subjectIds } = req.body;
    if (name?.trim()) group.name = name.trim();
    if (typeof academicYear === 'string') group.academicYear = academicYear.trim();
    if (Array.isArray(studentIds)) group.studentIds = studentIds;
    if (Array.isArray(teacherIds)) group.teacherIds = teacherIds;
    if (Array.isArray(subjectIds)) group.subjectIds = subjectIds;
    saveDb(db);
    res.json({ group });
  });

  app.delete('/api/org/groups/:id', requireAuth, requireRoles(['center_admin']), (req: AuthedRequest, res) => {
    const db = loadDb();
    const orgId = req.authUser!.organizationId!;
    const groupId = req.params.id;
    db.groups = db.groups.filter((g) => !(g.id === groupId && g.organizationId === orgId));
    for (const tst of db.tests) {
      if (tst.organizationId === orgId && Array.isArray(tst.assignedGroupIds)) {
        tst.assignedGroupIds = tst.assignedGroupIds.filter((gid) => gid !== groupId);
      }
    }
    db.testAssignments = db.testAssignments.filter(
      (a) => !(a.organizationId === orgId && a.groupId === groupId)
    );
    saveDb(db);
    res.json({ ok: true });
  });

  // ==================== CENTER ADMIN: STUDENTS & TEACHERS ====================
  app.post('/api/org/users', requireAuth, requireRoles(['center_admin']), (req: AuthedRequest, res) => {
    const db = loadDb();
    const orgId = req.authUser!.organizationId!;
    const plan = getOrgPlan(db, orgId);
    const { fullName, username, email, phone, password, role, permissions, subjectIds, groupIds } = req.body as {
      fullName?: string;
      username?: string;
      email?: string;
      phone?: string;
      password?: string;
      role?: 'teacher' | 'student';
      permissions?: Partial<TeacherPermissions>;
      subjectIds?: string[];
      groupIds?: string[];
    };

    if (!fullName || !username || !password || password.length < 4 || (role !== 'teacher' && role !== 'student')) {
      res.status(400).json({ error: 'Valid name, username, password (min 4 chars), and role required' });
      return;
    }

    const orgUsers = db.users.filter((u) => u.organizationId === orgId);
    if (role === 'student' && orgUsers.filter((u) => u.role === 'student').length >= plan.maxStudents) {
      res.status(403).json({ error: `Student quota reached (${plan.maxStudents})` });
      return;
    }
    if (role === 'teacher' && orgUsers.filter((u) => u.role === 'teacher').length >= plan.maxTeachers) {
      res.status(403).json({ error: `Teacher quota reached (${plan.maxTeachers})` });
      return;
    }

    const orgGroups = db.groups.filter((g) => g.organizationId === orgId);
    const orgGroupIdSet = new Set(orgGroups.map((g) => g.id));
    const validGroupIds = Array.from(
      new Set(
        Array.isArray(groupIds)
          ? groupIds.filter((gid): gid is string => typeof gid === 'string' && orgGroupIdSet.has(gid))
          : []
      )
    );

    if (role === 'student') {
      if (orgGroups.length === 0) {
        res.status(400).json({ error: 'Сначала создайте учебную группу' });
        return;
      }
      if (validGroupIds.length === 0) {
        res.status(400).json({ error: 'Выберите учебную группу' });
        return;
      }
    }

    const cleanUsername = username.trim().toLowerCase();
    if (db.users.some((u) => u.username.toLowerCase() === cleanUsername)) {
      res.status(409).json({ error: 'Username already taken' });
      return;
    }

    const { hash, salt } = hashPassword(password);
    const newUser: StoredUser = {
      id: newId('usr'),
      organizationId: orgId,
      fullName: fullName.trim(),
      username: cleanUsername,
      email: (email || '').trim().toLowerCase(),
      phone: (phone || '').trim(),
      passwordHash: hash,
      passwordSalt: salt,
      role,
      status: 'active',
      permissions: {
        ...defaultPermissionsForRole(role),
        ...(permissions || {}),
      },
      preferredLang: 'ru',
      subjectIds: Array.isArray(subjectIds) ? subjectIds : [],
      createdAt: new Date().toISOString(),
    };
    db.users.push(newUser);

    const assignedTargetIds = role === 'student' ? [validGroupIds[0]] : validGroupIds;
    if (assignedTargetIds.length > 0) {
      for (const grp of db.groups) {
        if (grp.organizationId === orgId && assignedTargetIds.includes(grp.id)) {
          if (role === 'student' && !grp.studentIds.includes(newUser.id)) grp.studentIds.push(newUser.id);
          if (role === 'teacher' && !grp.teacherIds.includes(newUser.id)) grp.teacherIds.push(newUser.id);
        }
      }
    }

    appendAuditLog(db, {
      organizationId: orgId,
      actorId: req.authUser!.id,
      action: `org.create_${role}`,
      entityType: 'user',
      entityId: newUser.id,
      details: { username: cleanUsername, groupIds: assignedTargetIds },
    });
    saveDb(db);
    res.status(201).json({ id: newUser.id });
  });

  app.patch('/api/org/users/:id', requireAuth, requireRoles(['center_admin']), (req: AuthedRequest, res) => {
    const db = loadDb();
    const orgId = req.authUser!.organizationId!;
    const target = db.users.find(
      (u) => u.id === req.params.id && u.organizationId === orgId && (u.role === 'teacher' || u.role === 'student')
    );
    if (!target) {
      res.status(404).json({ error: 'User not found' });
      return;
    }
    const { fullName, email, phone, password, status, permissions, subjectIds, groupIds } = req.body;

    const orgGroups = db.groups.filter((g) => g.organizationId === orgId);
    const orgGroupIdSet = new Set(orgGroups.map((g) => g.id));
    let nextGroupIds: string[] | null = null;
    if (Array.isArray(groupIds)) {
      const validGroupIds = Array.from(
        new Set(groupIds.filter((gid: unknown): gid is string => typeof gid === 'string' && orgGroupIdSet.has(gid)))
      );
      if (target.role === 'student') {
        if (orgGroups.length === 0) {
          res.status(400).json({ error: 'Сначала создайте учебную группу' });
          return;
        }
        if (validGroupIds.length === 0) {
          res.status(400).json({ error: 'Выберите учебную группу' });
          return;
        }
        nextGroupIds = [validGroupIds[0]];
      } else {
        nextGroupIds = validGroupIds;
      }
    }

    if (fullName?.trim()) target.fullName = fullName.trim();
    if (typeof email === 'string') target.email = email.trim().toLowerCase();
    if (typeof phone === 'string') target.phone = phone.trim();
    if (password && String(password).length >= 4) {
      const { hash, salt } = hashPassword(String(password));
      target.passwordHash = hash;
      target.passwordSalt = salt;
    }
    if (status === 'active' || status === 'suspended') target.status = status;
    if (permissions && typeof permissions === 'object') {
      target.permissions = { ...target.permissions, ...permissions };
    }
    if (Array.isArray(subjectIds)) target.subjectIds = subjectIds;

    if (nextGroupIds !== null) {
      for (const grp of db.groups) {
        if (grp.organizationId !== orgId) continue;
        if (target.role === 'student') {
          grp.studentIds = grp.studentIds.filter((id) => id !== target.id);
          if (nextGroupIds.includes(grp.id) && !grp.studentIds.includes(target.id)) {
            grp.studentIds.push(target.id);
          }
        } else if (target.role === 'teacher') {
          grp.teacherIds = grp.teacherIds.filter((id) => id !== target.id);
          if (nextGroupIds.includes(grp.id) && !grp.teacherIds.includes(target.id)) {
            grp.teacherIds.push(target.id);
          }
        }
      }
    }

    saveDb(db);
    res.json({ ok: true });
  });

  app.delete('/api/org/users/:id', requireAuth, requireRoles(['center_admin']), (req: AuthedRequest, res) => {
    const db = loadDb();
    const orgId = req.authUser!.organizationId!;
    const target = db.users.find(
      (u) => u.id === req.params.id && u.organizationId === orgId && (u.role === 'teacher' || u.role === 'student')
    );
    if (!target) {
      res.status(404).json({ error: 'User not found' });
      return;
    }
    db.users = db.users.filter((u) => u.id !== target.id);
    for (const grp of db.groups) {
      if (grp.organizationId === orgId) {
        grp.studentIds = grp.studentIds.filter((id) => id !== target.id);
        grp.teacherIds = grp.teacherIds.filter((id) => id !== target.id);
      }
    }
    saveDb(db);
    res.json({ ok: true });
  });

  app.patch('/api/org/settings', requireAuth, requireRoles(['center_admin']), (req: AuthedRequest, res) => {
    const db = loadDb();
    const org = db.organizations.find((o) => o.id === req.authUser!.organizationId);
    if (!org) {
      res.status(404).json({ error: 'Organization not found' });
      return;
    }
    const { name, city, phone, email } = req.body;
    if (name?.trim()) org.name = name.trim();
    if (typeof city === 'string') org.city = city.trim();
    if (typeof phone === 'string') org.phone = phone.trim();
    if (typeof email === 'string') org.email = email.trim();
    saveDb(db);
    res.json({ organization: org });
  });

  // ==================== TESTS & QUESTION BANK ====================
  const VALID_TEST_STATUSES = new Set(['draft', 'published', 'completed', 'archived']);

  app.post('/api/tests', requireAuth, requireRoles(['center_admin', 'teacher']), (req: AuthedRequest, res) => {
    const db = loadDb();
    const user = req.authUser!;
    const orgId = user.organizationId!;
    const plan = getOrgPlan(db, orgId);

    const existingOrgTests = db.tests.filter((t) => t.organizationId === orgId);
    if (existingOrgTests.length >= plan.maxTests) {
      res.status(403).json({ error: `Test limit reached (${plan.maxTests})` });
      return;
    }

    const body = req.body;
    const desiredStatus = body.status || 'draft';
    if (!VALID_TEST_STATUSES.has(desiredStatus)) {
      res.status(400).json({ error: 'Invalid test status' });
      return;
    }
    if (desiredStatus === 'published' && user.role === 'teacher' && !user.permissions.canPublishTests) {
      res.status(403).json({ error: 'You do not have permission to publish tests directly' });
      return;
    }

    const orgSubjectIds = new Set(db.subjects.filter((s) => s.organizationId === orgId).map((s) => s.id));
    const orgGroupIds = new Set(db.groups.filter((g) => g.organizationId === orgId).map((g) => g.id));
    const safeSubjectId = body.subjectId && orgSubjectIds.has(body.subjectId) ? body.subjectId : null;
    const safeAssignedGroupIds = Array.from(
      new Set<string>(
        Array.isArray(body.assignedGroupIds)
          ? body.assignedGroupIds.filter((gid: unknown): gid is string => typeof gid === 'string' && orgGroupIds.has(gid))
          : []
      )
    );

    if (desiredStatus === 'published' && safeAssignedGroupIds.length === 0) {
      res.status(400).json({ error: 'Выберите хотя бы одну группу для публикации теста' });
      return;
    }

    if (body.startsAt && body.endsAt) {
      const startMs = new Date(body.startsAt).getTime();
      const endMs = new Date(body.endsAt).getTime();
      if (Number.isNaN(startMs) || Number.isNaN(endMs) || endMs <= startMs) {
        res.status(400).json({ error: 'Время окончания окна должно быть позже времени начала' });
        return;
      }
    }

    const testId = newId('tst');
    const now = new Date().toISOString();
    const newTest: Test = {
      id: testId,
      organizationId: orgId,
      subjectId: safeSubjectId,
      createdBy: user.id,
      title: (body.title || 'Новый тест').trim(),
      topic: (body.topic || '').trim(),
      description: (body.description || '').trim(),
      durationMinutes: Math.max(1, Number(body.durationMinutes) || 30),
      passingScore: Math.max(0, Math.min(100, Number(body.passingScore) ?? 60)),
      maxAttempts: Math.max(1, Number(body.maxAttempts) || 1),
      shuffleQuestions: Boolean(body.shuffleQuestions),
      shuffleOptions: Boolean(body.shuffleOptions),
      startsAt: body.startsAt || null,
      endsAt: body.endsAt || null,
      assignedGroupIds: safeAssignedGroupIds,
      status: desiredStatus,
      createdAt: now,
      updatedAt: now,
    };
    db.tests.unshift(newTest);
    syncTestAssignments(db, newTest, user.id);

    const incomingQuestions: Partial<Question>[] = Array.isArray(body.questions) ? body.questions : [];
    incomingQuestions.forEach((q, idx) => {
      const qId = newId('q');
      db.questions.push({
        id: qId,
        organizationId: orgId,
        testId,
        inQuestionBank: Boolean(q.inQuestionBank),
        subjectId: safeSubjectId || (q.subjectId && orgSubjectIds.has(q.subjectId) ? q.subjectId : null),
        questionType: (q.questionType || 'single_choice') as QuestionType,
        prompt: q.prompt || '',
        imageUrl: q.imageUrl,
        audioUrl: q.audioUrl,
        points: Math.max(0.5, Number(q.points) || 1),
        orderIndex: idx,
        options: (q.options || []).map((opt, oIdx) => ({
          id: opt.id || newId('opt'),
          label: opt.label || '',
          pairLabel: opt.pairLabel,
          orderIndex: oIdx,
          isCorrect: Boolean(opt.isCorrect),
        })),
        correctPayload: q.correctPayload || {},
        explanation: q.explanation,
        createdAt: now,
      });
    });

    if (desiredStatus === 'published' && newTest.assignedGroupIds.length > 0) {
      const targetStudentIds = new Set<string>();
      for (const grp of db.groups) {
        if (grp.organizationId === orgId && newTest.assignedGroupIds.includes(grp.id)) {
          grp.studentIds.forEach((sid) => targetStudentIds.add(sid));
        }
      }
      targetStudentIds.forEach((sid) => {
        appendNotification(db, {
          organizationId: orgId,
          recipientId: sid,
          title: `Назначен новый тест: ${newTest.title}`,
          body: `Длительность: ${newTest.durationMinutes} мин. Проходной балл: ${newTest.passingScore}%.`,
        });
      });
    }

    appendAuditLog(db, {
      organizationId: orgId,
      actorId: user.id,
      action: 'test.create',
      entityType: 'test',
      entityId: testId,
      details: { title: newTest.title, status: newTest.status, assignedGroupIds: newTest.assignedGroupIds },
    });
    saveDb(db);
    res.status(201).json({ test: newTest });
  });

  app.put('/api/tests/:id', requireAuth, requireRoles(['center_admin', 'teacher']), (req: AuthedRequest, res) => {
    const db = loadDb();
    const user = req.authUser!;
    const orgId = user.organizationId!;
    const test = db.tests.find((t) => t.id === req.params.id && t.organizationId === orgId);
    if (!test) {
      res.status(404).json({ error: 'Test not found' });
      return;
    }
    if (user.role === 'teacher' && test.createdBy !== user.id) {
      res.status(403).json({ error: 'You can only edit your own tests' });
      return;
    }

    const body = req.body;
    const prevStatus = test.status;
    const prevGroupIds = new Set(test.assignedGroupIds || []);
    const desiredStatus = body.status || test.status;
    if (!VALID_TEST_STATUSES.has(desiredStatus)) {
      res.status(400).json({ error: 'Invalid test status' });
      return;
    }
    if (desiredStatus === 'published' && user.role === 'teacher' && !user.permissions.canPublishTests) {
      res.status(403).json({ error: 'You do not have permission to publish tests' });
      return;
    }

    const orgSubjectIds = new Set(db.subjects.filter((s) => s.organizationId === orgId).map((s) => s.id));
    const orgGroupIds = new Set(db.groups.filter((g) => g.organizationId === orgId).map((g) => g.id));

    const nextAssignedGroupIds = Array.from(
      new Set<string>(
        Array.isArray(body.assignedGroupIds)
          ? body.assignedGroupIds.filter((gid: unknown): gid is string => typeof gid === 'string' && orgGroupIds.has(gid))
          : (test.assignedGroupIds || []).filter((gid) => orgGroupIds.has(gid))
      )
    );

    if (desiredStatus === 'published' && nextAssignedGroupIds.length === 0) {
      res.status(400).json({ error: 'Выберите хотя бы одну группу для публикации теста' });
      return;
    }

    const candidateStartsAt = body.startsAt !== undefined ? body.startsAt : test.startsAt;
    const candidateEndsAt = body.endsAt !== undefined ? body.endsAt : test.endsAt;
    if (candidateStartsAt && candidateEndsAt) {
      const startMs = new Date(candidateStartsAt).getTime();
      const endMs = new Date(candidateEndsAt).getTime();
      if (Number.isNaN(startMs) || Number.isNaN(endMs) || endMs <= startMs) {
        res.status(400).json({ error: 'Время окончания окна должно быть позже времени начала' });
        return;
      }
    }

    if (body.subjectId !== undefined) {
      test.subjectId = body.subjectId && orgSubjectIds.has(body.subjectId) ? body.subjectId : null;
    }
    test.title = body.title ? String(body.title).trim() : test.title;
    test.topic = body.topic !== undefined ? String(body.topic).trim() : test.topic;
    test.description = body.description !== undefined ? String(body.description).trim() : test.description;
    test.durationMinutes = body.durationMinutes ? Math.max(1, Number(body.durationMinutes)) : test.durationMinutes;
    test.passingScore = body.passingScore !== undefined ? Math.max(0, Math.min(100, Number(body.passingScore))) : test.passingScore;
    test.maxAttempts = body.maxAttempts ? Math.max(1, Number(body.maxAttempts)) : test.maxAttempts;
    test.shuffleQuestions = body.shuffleQuestions !== undefined ? Boolean(body.shuffleQuestions) : test.shuffleQuestions;
    test.shuffleOptions = body.shuffleOptions !== undefined ? Boolean(body.shuffleOptions) : test.shuffleOptions;
    test.startsAt = candidateStartsAt;
    test.endsAt = candidateEndsAt;
    test.assignedGroupIds = nextAssignedGroupIds;
    test.status = desiredStatus;
    test.updatedAt = new Date().toISOString();
    syncTestAssignments(db, test, user.id);

    if (Array.isArray(body.questions)) {
      // Preserve questions flagged for question bank by detaching or replacing test questions cleanly
      db.questions = db.questions.filter((q) => q.testId !== test.id);
      const now = new Date().toISOString();
      (body.questions as Partial<Question>[]).forEach((q, idx) => {
        db.questions.push({
          id: q.id && q.id.startsWith('q-') ? q.id : newId('q'),
          organizationId: orgId,
          testId: test.id,
          inQuestionBank: Boolean(q.inQuestionBank),
          subjectId: test.subjectId || (q.subjectId && orgSubjectIds.has(q.subjectId) ? q.subjectId : null),
          questionType: (q.questionType || 'single_choice') as QuestionType,
          prompt: q.prompt || '',
          imageUrl: q.imageUrl,
          audioUrl: q.audioUrl,
          points: Math.max(0.5, Number(q.points) || 1),
          orderIndex: idx,
          options: (q.options || []).map((opt, oIdx) => ({
            id: opt.id || newId('opt'),
            label: opt.label || '',
            pairLabel: opt.pairLabel,
            orderIndex: oIdx,
            isCorrect: Boolean(opt.isCorrect),
          })),
          correctPayload: q.correctPayload || {},
          explanation: q.explanation,
          createdAt: q.createdAt || now,
        });
      });
    }

    if (desiredStatus === 'published' && test.assignedGroupIds.length > 0) {
      const targetStudentIds = new Set<string>();
      const groupsToNotify =
        prevStatus !== 'published'
          ? test.assignedGroupIds
          : test.assignedGroupIds.filter((gid) => !prevGroupIds.has(gid));
      for (const grp of db.groups) {
        if (grp.organizationId === orgId && groupsToNotify.includes(grp.id)) {
          grp.studentIds.forEach((sid) => targetStudentIds.add(sid));
        }
      }
      targetStudentIds.forEach((sid) => {
        appendNotification(db, {
          organizationId: orgId,
          recipientId: sid,
          title: `Назначен новый тест: ${test.title}`,
          body: `Длительность: ${test.durationMinutes} мин. Проходной балл: ${test.passingScore}%.`,
        });
      });
    }

    appendAuditLog(db, {
      organizationId: orgId,
      actorId: user.id,
      action: 'test.update',
      entityType: 'test',
      entityId: test.id,
      details: { title: test.title, status: test.status, assignedGroupIds: test.assignedGroupIds },
    });
    saveDb(db);
    res.json({ test });
  });

  app.delete('/api/tests/:id', requireAuth, requireRoles(['center_admin', 'teacher']), (req: AuthedRequest, res) => {
    const db = loadDb();
    const user = req.authUser!;
    const orgId = user.organizationId!;
    const test = db.tests.find((t) => t.id === req.params.id && t.organizationId === orgId);
    if (!test) {
      res.status(404).json({ error: 'Test not found' });
      return;
    }
    if (user.role === 'teacher') {
      if (test.createdBy !== user.id || !user.permissions.canDeleteOwnTests) {
        res.status(403).json({ error: 'You do not have permission to delete this test' });
        return;
      }
    }
    db.tests = db.tests.filter((t) => t.id !== test.id);
    db.testAssignments = db.testAssignments.filter((a) => a.testId !== test.id);
    db.questions = db.questions.filter((q) => q.testId !== test.id || q.inQuestionBank);
    appendAuditLog(db, {
      organizationId: orgId,
      actorId: user.id,
      action: 'test.delete',
      entityType: 'test',
      entityId: test.id,
      details: { title: test.title },
    });
    saveDb(db);
    res.json({ ok: true });
  });

  app.post('/api/question-bank', requireAuth, requireRoles(['center_admin', 'teacher']), (req: AuthedRequest, res) => {
    const db = loadDb();
    const user = req.authUser!;
    const orgId = user.organizationId!;
    const q = req.body as Partial<Question>;
    const newQ: Question = {
      id: newId('q'),
      organizationId: orgId,
      testId: null,
      inQuestionBank: true,
      subjectId: q.subjectId || null,
      questionType: (q.questionType || 'single_choice') as QuestionType,
      prompt: q.prompt || '',
      imageUrl: q.imageUrl,
      audioUrl: q.audioUrl,
      points: Math.max(0.5, Number(q.points) || 1),
      orderIndex: 0,
      options: (q.options || []).map((opt, idx) => ({
        id: opt.id || newId('opt'),
        label: opt.label || '',
        pairLabel: opt.pairLabel,
        orderIndex: idx,
        isCorrect: Boolean(opt.isCorrect),
      })),
      correctPayload: q.correctPayload || {},
      explanation: q.explanation,
      createdAt: new Date().toISOString(),
    };
    db.questions.unshift(newQ);
    saveDb(db);
    res.status(201).json({ question: newQ });
  });

  app.delete('/api/question-bank/:id', requireAuth, requireRoles(['center_admin', 'teacher']), (req: AuthedRequest, res) => {
    const db = loadDb();
    const orgId = req.authUser!.organizationId!;
    db.questions = db.questions.filter((q) => !(q.id === req.params.id && q.organizationId === orgId && q.testId === null));
    saveDb(db);
    res.json({ ok: true });
  });

  // ==================== MANUAL GRADING ====================
  app.post('/api/results/:resultId/manual-grade', requireAuth, requireRoles(['center_admin', 'teacher']), (req: AuthedRequest, res) => {
    const db = loadDb();
    const user = req.authUser!;
    const orgId = user.organizationId!;
    if (user.role === 'teacher' && !user.permissions.canManualGrade) {
      res.status(403).json({ error: 'Manual grading permission disabled' });
      return;
    }

    const result = db.results.find((r) => r.id === req.params.resultId && r.organizationId === orgId);
    if (!result) {
      res.status(404).json({ error: 'Result not found' });
      return;
    }
    const session = db.sessions.find((s) => s.id === result.sessionId);
    const test = db.tests.find((t) => t.id === result.testId);
    if (!session || !test) {
      res.status(404).json({ error: 'Session or test not found' });
      return;
    }

    const { questionId, pointsAwarded, isCorrect, teacherFeedback } = req.body as {
      questionId: string;
      pointsAwarded: number;
      isCorrect: boolean;
      teacherFeedback?: string;
    };
    if (!session.manualGrades) session.manualGrades = {};
    session.manualGrades[questionId] = {
      pointsAwarded: Number(pointsAwarded) || 0,
      isCorrect: Boolean(isCorrect),
      teacherFeedback: (teacherFeedback || '').trim(),
    };

    const updated = gradeSessionOnServer(db, session, test, session.status === 'expired');
    saveDb(db);
    res.json({ result: updated });
  });

  // ==================== STUDENT & EXAMINATION ENGINE ====================
  app.get('/api/student/overview', requireAuth, requireRoles(['student']), (req: AuthedRequest, res) => {
    const db = loadDb();
    const student = req.authUser!;
    if (!student.organizationId) {
      res.status(403).json({ error: 'Учебный центр не привязан к аккаунту студента' });
      return;
    }
    const orgId = student.organizationId;
    const org = db.organizations.find((o) => o.id === orgId);

    const myGroups = db.groups.filter((g) => g.organizationId === orgId && g.studentIds.includes(student.id));
    const myGroupIds = new Set(myGroups.map((g) => g.id));
    const subjects = db.subjects.filter((s) => s.organizationId === orgId);
    const subjectMap = new Map(subjects.map((s) => [s.id, s.name]));

    // Auto-expire any overdue in_progress sessions on server check
    let dirty = false;
    const nowMs = Date.now();
    for (const s of db.sessions) {
      if (s.studentId === student.id && s.organizationId === orgId && s.status === 'in_progress' && new Date(s.expiresAt).getTime() <= nowMs) {
        const test = db.tests.find((t) => t.id === s.testId && t.organizationId === orgId);
        if (test) {
          gradeSessionOnServer(db, s, test, true);
          dirty = true;
        }
      }
    }
    if (dirty) saveDb(db);

    const assignedTests = db.tests
      .filter(
        (t) =>
          t.organizationId === orgId &&
          t.status === 'published' &&
          getTestAssignedGroupIds(db, t).some((gid) => myGroupIds.has(gid))
      )
      .map((t) => {
        const qList = db.questions.filter((q) => q.testId === t.id);
        const mySessions = db.sessions.filter(
          (s) => s.testId === t.id && s.studentId === student.id && s.organizationId === orgId
        );
        const activeSession = mySessions.find((s) => s.status === 'in_progress');
        return {
          ...t,
          subjectName: t.subjectId ? subjectMap.get(t.subjectId) || '' : '',
          questionCount: qList.length,
          totalPoints: qList.reduce((acc, q) => acc + Number(q.points || 1), 0),
          attemptsUsed: mySessions.length,
          activeSessionId: activeSession?.id || null,
          windowStatus: getTestWindowStatus(t, nowMs),
        };
      });

    const myResults = db.results
      .filter((r) => r.studentId === student.id && r.organizationId === orgId)
      .map((r) => {
        const t = db.tests.find((tst) => tst.id === r.testId);
        return {
          ...r,
          testTitle: t?.title || 'Test',
          subjectName: t?.subjectId ? subjectMap.get(t.subjectId) || '' : '',
        };
      });

    const activeSessions = db.sessions
      .filter((s) => s.studentId === student.id && s.organizationId === orgId && s.status === 'in_progress')
      .map((s) => {
        const t = db.tests.find((tst) => tst.id === s.testId);
        return {
          id: s.id,
          testId: s.testId,
          testTitle: t?.title || 'Test',
          startedAt: s.startedAt,
          expiresAt: s.expiresAt,
          remainingSeconds: Math.max(0, Math.floor((new Date(s.expiresAt).getTime() - Date.now()) / 1000)),
        };
      });

    res.json({
      organization: org,
      groups: myGroups,
      subjects,
      availableTests: assignedTests,
      activeSessions,
      results: myResults,
    });
  });

  app.post('/api/student/exams/:testId/start', requireAuth, requireRoles(['student']), (req: AuthedRequest, res) => {
    const db = loadDb();
    const student = req.authUser!;
    if (!student.organizationId) {
      res.status(403).json({ error: 'Учебный центр не привязан к аккаунту студента' });
      return;
    }
    const orgId = student.organizationId;

    const testById = db.tests.find((t) => t.id === req.params.testId);
    if (!testById) {
      res.status(404).json({ error: 'Тест не найден' });
      return;
    }
    if (testById.organizationId !== orgId) {
      res.status(403).json({ error: 'Доступ запрещён: тест принадлежит другому учебному центру' });
      return;
    }
    if (testById.status !== 'published') {
      res.status(403).json({ error: 'Тест ещё не опубликован или уже архивирован' });
      return;
    }
    const test = testById;

    const myGroupIds = new Set(
      db.groups.filter((g) => g.organizationId === orgId && g.studentIds.includes(student.id)).map((g) => g.id)
    );
    const assignedGroupIds = getTestAssignedGroupIds(db, test);
    if (!assignedGroupIds.some((gid) => myGroupIds.has(gid))) {
      res.status(403).json({ error: 'Этот тест не назначен вашей учебной группе' });
      return;
    }

    const nowMs = Date.now();
    const existingSessions = db.sessions.filter(
      (s) => s.testId === test.id && s.studentId === student.id && s.organizationId === orgId
    );
    const inProgress = existingSessions.find((s) => s.status === 'in_progress');

    if (inProgress) {
      if (new Date(inProgress.expiresAt).getTime() <= nowMs) {
        gradeSessionOnServer(db, inProgress, test, true);
        saveDb(db);
      } else {
        res.json({ sessionId: inProgress.id });
        return;
      }
    }

    const windowStatus = getTestWindowStatus(test, nowMs);
    if (windowStatus === 'upcoming') {
      res.status(403).json({ error: 'Время проведения теста ещё не началось' });
      return;
    }
    if (windowStatus === 'closed') {
      res.status(403).json({ error: 'Срок прохождения этого теста истёк' });
      return;
    }

    const updatedSessions = db.sessions.filter(
      (s) => s.testId === test.id && s.studentId === student.id && s.organizationId === orgId
    );
    if (updatedSessions.length >= test.maxAttempts) {
      res.status(403).json({ error: `Исчерпан лимит попыток (${test.maxAttempts})` });
      return;
    }

    let testQuestions = db.questions
      .filter((q) => q.testId === test.id && q.organizationId === orgId)
      .sort((a, b) => a.orderIndex - b.orderIndex);
    if (testQuestions.length === 0) {
      res.status(400).json({ error: 'В тесте пока нет вопросов' });
      return;
    }
    if (test.shuffleQuestions) {
      testQuestions = [...testQuestions].sort(() => Math.random() - 0.5);
    }

    const startedAt = new Date(nowMs).toISOString();
    const expiresAt = new Date(nowMs + test.durationMinutes * 60 * 1000).toISOString();
    const session: StoredSession = {
      id: newId('ses'),
      organizationId: orgId,
      testId: test.id,
      studentId: student.id,
      attemptNumber: updatedSessions.length + 1,
      questionOrder: testQuestions.map((q) => q.id),
      startedAt,
      expiresAt,
      submittedAt: null,
      status: 'in_progress',
      answers: {},
      manualGrades: {},
    };
    db.sessions.push(session);
    saveDb(db);
    res.status(201).json({ sessionId: session.id });
  });

  app.get('/api/student/exams/sessions/:sessionId', requireAuth, requireRoles(['student']), (req: AuthedRequest, res) => {
    const db = loadDb();
    const student = req.authUser!;
    if (!student.organizationId) {
      res.status(403).json({ error: 'Учебный центр не привязан к аккаунту студента' });
      return;
    }
    const sessionById = db.sessions.find((s) => s.id === req.params.sessionId);
    if (!sessionById) {
      res.status(404).json({ error: 'Сессия экзамена не найдена' });
      return;
    }
    if (sessionById.studentId !== student.id || sessionById.organizationId !== student.organizationId) {
      res.status(403).json({ error: 'Доступ запрещён: вы не можете открывать чужую попытку тестирования' });
      return;
    }
    const session = sessionById;
    const test = db.tests.find((t) => t.id === session.testId && t.organizationId === student.organizationId);
    if (!test) {
      res.status(404).json({ error: 'Тест не найден' });
      return;
    }

    const nowMs = Date.now();
    const remainingSeconds = Math.max(0, Math.floor((new Date(session.expiresAt).getTime() - nowMs) / 1000));
    if (session.status === 'in_progress' && remainingSeconds <= 0) {
      const result = gradeSessionOnServer(db, session, test, true);
      saveDb(db);
      res.json({
        session: {
          ...session,
          serverNow: new Date(nowMs).toISOString(),
          remainingSeconds: 0,
          test: {
            id: test.id,
            title: test.title,
            durationMinutes: test.durationMinutes,
            passingScore: test.passingScore,
          },
        },
        result,
      });
      return;
    }

    if (session.status !== 'in_progress') {
      const result = db.results.find((r) => r.sessionId === session.id);
      res.json({
        session: {
          ...session,
          serverNow: new Date(nowMs).toISOString(),
          remainingSeconds: 0,
          test: {
            id: test.id,
            title: test.title,
            durationMinutes: test.durationMinutes,
            passingScore: test.passingScore,
          },
        },
        result,
      });
      return;
    }

    const orderedQuestions = session.questionOrder
      .map((id) => db.questions.find((q) => q.id === id && q.organizationId === student.organizationId))
      .filter((q): q is Question => Boolean(q));

    const safeQuestions = stripQuestionsForStudent(orderedQuestions, test.shuffleOptions);

    res.json({
      session: {
        id: session.id,
        organizationId: session.organizationId,
        testId: session.testId,
        studentId: session.studentId,
        attemptNumber: session.attemptNumber,
        questionOrder: session.questionOrder,
        startedAt: session.startedAt,
        expiresAt: session.expiresAt,
        serverNow: new Date(nowMs).toISOString(),
        remainingSeconds,
        submittedAt: session.submittedAt,
        status: session.status,
        answers: session.answers,
        test: {
          ...test,
          questionCount: safeQuestions.length,
        },
        questions: safeQuestions,
      },
    });
  });

  app.put('/api/student/exams/sessions/:sessionId/answer', requireAuth, requireRoles(['student']), (req: AuthedRequest, res) => {
    const db = loadDb();
    const student = req.authUser!;
    if (!student.organizationId) {
      res.status(403).json({ error: 'Учебный центр не привязан к аккаунту студента' });
      return;
    }
    const sessionById = db.sessions.find((s) => s.id === req.params.sessionId);
    if (!sessionById) {
      res.status(404).json({ error: 'Сессия экзамена не найдена' });
      return;
    }
    if (sessionById.studentId !== student.id || sessionById.organizationId !== student.organizationId) {
      res.status(403).json({ error: 'Доступ запрещён: вы не можете изменять чужую попытку тестирования' });
      return;
    }
    const session = sessionById;
    const test = db.tests.find((t) => t.id === session.testId && t.organizationId === student.organizationId);
    if (!test) {
      res.status(404).json({ error: 'Тест не найден' });
      return;
    }

    const nowMs = Date.now();
    // 5-second network latency grace window on server expiration check
    if (session.status !== 'in_progress' || new Date(session.expiresAt).getTime() + 5000 < nowMs) {
      const result = gradeSessionOnServer(db, session, test, true);
      saveDb(db);
      res.status(409).json({ error: 'Время прохождения экзамена истекло', expired: true, result });
      return;
    }

    const { questionId, answer } = req.body as { questionId?: string; answer?: Record<string, unknown> };
    if (!questionId || !session.questionOrder.includes(questionId)) {
      res.status(400).json({ error: 'Некорректный вопрос для данной сессии' });
      return;
    }
    session.answers[questionId] = answer || {};
    saveDb(db);

    res.json({
      ok: true,
      serverNow: new Date().toISOString(),
      remainingSeconds: Math.max(0, Math.floor((new Date(session.expiresAt).getTime() - Date.now()) / 1000)),
    });
  });

  app.post('/api/student/exams/sessions/:sessionId/submit', requireAuth, requireRoles(['student']), (req: AuthedRequest, res) => {
    const db = loadDb();
    const student = req.authUser!;
    if (!student.organizationId) {
      res.status(403).json({ error: 'Учебный центр не привязан к аккаунту студента' });
      return;
    }
    const sessionById = db.sessions.find((s) => s.id === req.params.sessionId);
    if (!sessionById) {
      res.status(404).json({ error: 'Сессия экзамена не найдена' });
      return;
    }
    if (sessionById.studentId !== student.id || sessionById.organizationId !== student.organizationId) {
      res.status(403).json({ error: 'Доступ запрещён: вы не можете завершать чужую попытку тестирования' });
      return;
    }
    const session = sessionById;
    const test = db.tests.find((t) => t.id === session.testId && t.organizationId === student.organizationId);
    if (!test) {
      res.status(404).json({ error: 'Тест не найден' });
      return;
    }

    const isExpired = new Date(session.expiresAt).getTime() < Date.now();
    const result = gradeSessionOnServer(db, session, test, isExpired);
    saveDb(db);
    res.json({ result });
  });

  // ==================== AI ASSISTANT (SERVER-SIDE GEMINI API) ====================
  app.get('/api/ai/status', requireAuth, requireRoles(['center_admin', 'teacher']), (req: AuthedRequest, res) => {
    const db = loadDb();
    const plan = req.authUser!.organizationId ? getOrgPlan(db, req.authUser!.organizationId) : null;
    const key = process.env.GEMINI_API_KEY;
    res.json({
      apiConfigured: Boolean(key && key !== 'MY_GEMINI_API_KEY'),
      planEnabled: plan ? plan.aiEnabled : true,
      userPermitted: req.authUser!.permissions.canUseAI,
    });
  });

  app.post('/api/ai/generate-questions', requireAuth, requireRoles(['center_admin', 'teacher']), async (req: AuthedRequest, res) => {
    const db = loadDb();
    const user = req.authUser!;
    if (user.role === 'teacher' && !user.permissions.canUseAI) {
      res.status(403).json({ error: 'AI Assistant permission disabled for your account' });
      return;
    }
    if (user.organizationId) {
      const plan = getOrgPlan(db, user.organizationId);
      if (!plan.aiEnabled) {
        res.status(403).json({ error: 'AI Assistant requires Pro or Business subscription plan' });
        return;
      }
    }

    const ai = getGeminiClient();
    if (!ai) {
      res.status(503).json({ error: 'GEMINI_API_KEY_NOT_CONFIGURED' });
      return;
    }

    const { topic, sourceText, count, language } = req.body as {
      topic?: string;
      sourceText?: string;
      count?: number;
      language?: 'ru' | 'tg' | 'en';
    };

    const langLabel = language === 'tg' ? 'Tajik' : language === 'en' ? 'English' : 'Russian';
    const qCount = Math.min(10, Math.max(1, Number(count) || 4));
    const promptText = sourceText?.trim()
      ? `Generate ${qCount} high-quality educational test questions in ${langLabel} strictly based on the following source text:\n\n${sourceText.slice(0, 6000)}`
      : `Generate ${qCount} high-quality educational test questions in ${langLabel} on the topic: "${topic || 'General Knowledge'}".`;

    try {
      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: promptText,
        config: {
          systemInstruction:
            'You are an expert academic assessment designer. Return valid JSON matching the schema with clear prompts, 4 answer options for choice questions, exact correct index, points, and a concise explanation.',
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                questionType: { type: Type.STRING, description: 'single_choice or true_false' },
                prompt: { type: Type.STRING },
                options: { type: Type.ARRAY, items: { type: Type.STRING } },
                correctIndex: { type: Type.INTEGER },
                points: { type: Type.NUMBER },
                explanation: { type: Type.STRING },
              },
              required: ['questionType', 'prompt', 'options', 'correctIndex', 'points'],
            },
          },
        },
      });
      const parsed = JSON.parse((response.text ?? '[]').trim());
      res.json({ questions: parsed });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'AI generation failed';
      res.status(502).json({ error: msg });
    }
  });

  app.post('/api/ai/analyze-results', requireAuth, requireRoles(['center_admin', 'teacher']), async (req: AuthedRequest, res) => {
    const db = loadDb();
    const user = req.authUser!;
    if (user.organizationId) {
      const plan = getOrgPlan(db, user.organizationId);
      if (!plan.aiEnabled) {
        res.status(403).json({ error: 'AI Assistant requires Pro or Business subscription plan' });
        return;
      }
    }
    const ai = getGeminiClient();
    if (!ai) {
      res.status(503).json({ error: 'GEMINI_API_KEY_NOT_CONFIGURED' });
      return;
    }

    const { testId, language } = req.body as { testId?: string; language?: 'ru' | 'tg' | 'en' };
    const orgId = user.organizationId!;
    const results = db.results.filter((r) => r.organizationId === orgId && (!testId || r.testId === testId));
    if (results.length === 0) {
      res.status(400).json({ error: 'No completed results available for analysis' });
      return;
    }

    const questionMissCounts: Record<string, { prompt: string; misses: number; total: number }> = {};
    for (const r of results) {
      for (const d of r.details || []) {
        if (!questionMissCounts[d.questionId]) {
          questionMissCounts[d.questionId] = { prompt: d.prompt, misses: 0, total: 0 };
        }
        questionMissCounts[d.questionId].total++;
        if (d.isCorrect === false) questionMissCounts[d.questionId].misses++;
      }
    }

    const summaryPayload = {
      totalAttempts: results.length,
      avgPercentage: Number((results.reduce((s, r) => s + r.percentage, 0) / results.length).toFixed(1)),
      passRate: Number(((results.filter((r) => r.passed).length / results.length) * 100).toFixed(1)),
      hardestQuestions: Object.values(questionMissCounts)
        .sort((a, b) => b.misses - a.misses)
        .slice(0, 6),
    };

    const langLabel = language === 'tg' ? 'Tajik' : language === 'en' ? 'English' : 'Russian';
    try {
      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: `Analyze these real student exam statistics and provide concise weak topics and actionable teaching recommendations in ${langLabel}:\n${JSON.stringify(summaryPayload)}`,
      });
      res.json({ analysis: response.text || '', stats: summaryPayload });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'AI analysis failed';
      res.status(502).json({ error: msg });
    }
  });

  const httpServer = http.createServer(app);

  // ==================== VITE / STATIC SERVING ====================
  if (process.env.NODE_ENV !== 'production') {
    const hmrEnabled = process.env.DISABLE_HMR !== 'true';
    if (!hmrEnabled) {
      app.get('/@vite/client', (_req, res) => {
        res.type('application/javascript').send(`
const sheetsMap = new Map();
const linkSheetsMap = new Map();
if (typeof document !== 'undefined') {
  document.querySelectorAll('style[data-vite-dev-id]').forEach((el) => {
    sheetsMap.set(el.getAttribute('data-vite-dev-id'), el);
  });
  document.querySelectorAll('link[rel="stylesheet"][data-vite-dev-id]').forEach((el) => {
    linkSheetsMap.set(el.getAttribute('data-vite-dev-id'), el);
  });
}
let lastInsertedStyle;
export function updateStyle(id, content) {
  if (linkSheetsMap.has(id)) return;
  let style = sheetsMap.get(id);
  if (!style) {
    style = document.createElement('style');
    style.setAttribute('type', 'text/css');
    style.setAttribute('data-vite-dev-id', id);
    style.textContent = content;
    if (!lastInsertedStyle) {
      document.head.appendChild(style);
      setTimeout(() => { lastInsertedStyle = undefined; }, 0);
    } else {
      lastInsertedStyle.insertAdjacentElement('afterend', style);
    }
    lastInsertedStyle = style;
  } else if (style.textContent !== content) {
    style.textContent = content;
  }
  sheetsMap.set(id, style);
}
export function removeStyle(id) {
  if (linkSheetsMap.has(id)) {
    document.querySelectorAll('link[rel="stylesheet"][data-vite-dev-id="' + CSS.escape(id) + '"]').forEach((el) => el.remove());
    linkSheetsMap.delete(id);
  }
  const style = sheetsMap.get(id);
  if (style && style.parentNode) {
    style.parentNode.removeChild(style);
    sheetsMap.delete(id);
  }
}
export function createHotContext() {
  return {
    data: {},
    accept() {},
    acceptExports() {},
    dispose() {},
    prune() {},
    invalidate() {},
    on() {},
    off() {},
    send() {},
  };
}
export function injectQuery(url, queryToInject) {
  if (url[0] !== '.' && url[0] !== '/') return url;
  const pathname = url.replace(/[?#].*$/, '');
  const { search, hash } = new URL(url, 'http://vite.dev');
  return pathname + '?' + queryToInject + (search ? '&' + search.slice(1) : '') + (hash || '');
}
export class ErrorOverlay extends HTMLElement {}
`);
      });
    }
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        ws: hmrEnabled ? { server: httpServer } : false,
        hmr: hmrEnabled ? true : false,
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`HAMKOR.TEST server listening on http://localhost:${PORT}`);
  });
}

startServer();
