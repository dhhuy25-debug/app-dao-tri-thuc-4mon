import crypto from 'node:crypto';
import path from 'node:path';
import express from 'express';
import type { NextFunction, Request, Response } from 'express';
import { createServer as createViteServer } from 'vite';
import {
  createLoginSession,
  db,
  ensureStudentIslandProgress,
  generateStudentAccessCode,
  getAppSetting,
  getSchoolSettings,
  getStudentById,
  getStudentCertificates,
  getStudentProgressMap,
  getTeacherById,
  hashCode,
  hashPassword,
  hashToken,
  isCloudflareD1Configured,
  ISLAND_IDS,
  setAppSetting,
  validateLoginToken,
  verifyPassword,
  writeAuditLog,
} from './server/db.ts';
import {
  buildGameSessionState,
  finishIslandGameSession,
  getSessionReviewDetails,
  issueGrandTreasureCertificate,
  startIslandGameSession,
  submitQuestionAnswer,
} from './server/gameEngine.ts';
import type {
  AdminOverviewStats,
  AdminQuestionRow,
  AdminStudentRow,
  AuditLogEntry,
  AvatarId,
  ClassInfo,
  DifficultyLevel,
  IslandId,
  IslandStatus,
} from './src/types/game.ts';

const VALID_AVATARS = new Set<AvatarId>(['owl', 'fox', 'cat', 'corgi']);
const VALID_ISLANDS = new Set<IslandId>(['math', 'science', 'vietnamese', 'history_geo']);
const VALID_DIFFICULTIES = new Set<DifficultyLevel>(['Nhận biết', 'Thông hiểu', 'Vận dụng']);
const SESSION_COOKIE_NAME = 'dao_tri_thuc_sid';

interface AuthRequest extends Request {
  principalType?: 'student' | 'teacher';
  principalId?: string;
}

function parseSessionCookie(req: Request): string | null {
  const cookieHeader = req.headers.cookie;
  if (!cookieHeader) return null;
  const pairs = cookieHeader.split(';');
  for (const part of pairs) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const name = part.slice(0, idx).trim();
    if (name === SESSION_COOKIE_NAME) {
      const val = part.slice(idx + 1).trim();
      try {
        return val ? decodeURIComponent(val) : null;
      } catch {
        return val || null;
      }
    }
  }
  return null;
}

function extractRawToken(req: Request): string | null {
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    const t = authHeader.slice('Bearer '.length).trim();
    if (t) return t;
  }
  return parseSessionCookie(req);
}

function isHttpsRequest(req: Request): boolean {
  return Boolean(req.secure || req.headers['x-forwarded-proto'] === 'https');
}

function setSessionCookie(req: Request, res: Response, rawToken: string): void {
  const isHttps = isHttpsRequest(req);
  res.cookie(SESSION_COOKIE_NAME, rawToken, {
    httpOnly: true,
    sameSite: isHttps ? 'none' : 'lax',
    secure: isHttps,
    path: '/',
    maxAge: 7 * 24 * 60 * 60 * 1000,
  });
}

function clearSessionCookie(req: Request, res: Response): void {
  const isHttps = isHttpsRequest(req);
  res.clearCookie(SESSION_COOKIE_NAME, {
    httpOnly: true,
    sameSite: isHttps ? 'none' : 'lax',
    secure: isHttps,
    path: '/',
  });
}

function stripDiacritics(input: string): string {
  return input
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase();
}

function normalizeIslandInput(raw: unknown): IslandId | '' {
  const rawStr = String(raw ?? '').trim();
  const val = rawStr.toLowerCase();
  if (VALID_ISLANDS.has(val as IslandId)) return val as IslandId;
  const ascii = stripDiacritics(rawStr);
  if (ascii.includes('toan') || ascii === 'math' || ascii.includes('so hoc')) return 'math';
  if (
    ascii.includes('khoa') ||
    ascii.includes('tu nhien') ||
    ascii.includes('tnxh') ||
    ascii === 'science'
  ) {
    return 'science';
  }
  if (
    ascii.includes('tieng viet') ||
    ascii.includes('ngu van') ||
    ascii.includes('tap doc') ||
    ascii.includes('luyen tu') ||
    ascii === 'vietnamese'
  ) {
    return 'vietnamese';
  }
  if (
    ascii.includes('lich su') ||
    ascii.includes('dia li') ||
    ascii.includes('dia ly') ||
    ascii.includes('su - dia') ||
    ascii.includes('su dia') ||
    ascii.includes('lsdl') ||
    ascii.includes('ls-dl') ||
    ascii === 'su' ||
    ascii === 'dia' ||
    ascii === 'history_geo'
  ) {
    return 'history_geo';
  }
  return '';
}

function normalizeDifficultyInput(raw: unknown): DifficultyLevel {
  const ascii = stripDiacritics(String(raw ?? '').trim());
  if (
    ascii === 'nhan biet' ||
    ascii === 'de' ||
    ascii === 'easy' ||
    ascii === 'muc 1' ||
    ascii === '1' ||
    ascii === 'co ban'
  ) {
    return 'Nhận biết';
  }
  if (
    ascii === 'van dung' ||
    ascii === 'kho' ||
    ascii === 'hard' ||
    ascii === 'muc 3' ||
    ascii === '3' ||
    ascii === 'nang cao'
  ) {
    return 'Vận dụng';
  }
  return 'Thông hiểu';
}

function parseCorrectOptionIndex(
  raw: unknown,
  opts: [string, string, string, string]
): number | undefined {
  const str = String(raw ?? '').trim();
  if (!str) return undefined;
  const upper = str.toUpperCase();
  const directMap: Record<string, number> = {
    A: 0,
    B: 1,
    C: 2,
    D: 3,
    '1': 0,
    '2': 1,
    '3': 2,
    '4': 3,
  };
  if (directMap[upper] !== undefined) return directMap[upper];

  // Match patterns like "A.", "a)", "Đáp án B", "Phương án C", "Câu D"
  const prefixMatch = upper.match(/^(?:ĐÁP ÁN|DAP AN|PHƯƠNG ÁN|PHUONG AN|CÂU|CAU)?\s*([ABCD])(?:[.):\-\s]|$)/);
  if (prefixMatch && directMap[prefixMatch[1]] !== undefined) {
    return directMap[prefixMatch[1]];
  }

  // Fallback: exact match against one of the 4 option texts
  const lowerStr = str.toLowerCase();
  const textIdx = opts.findIndex((o) => o.trim().toLowerCase() === lowerStr);
  return textIdx >= 0 ? textIdx : undefined;
}

function pickField(item: Record<string, unknown>, keys: string[]): unknown {
  for (const k of keys) {
    if (item[k] !== undefined && item[k] !== null && String(item[k]).trim() !== '') {
      return item[k];
    }
  }
  // Case-insensitive fallback
  const lowerMap = new Map(Object.keys(item).map((k) => [k.trim().toLowerCase(), item[k]]));
  for (const k of keys) {
    const hit = lowerMap.get(k.toLowerCase());
    if (hit !== undefined && hit !== null && String(hit).trim() !== '') {
      return hit;
    }
  }
  return '';
}

// In-memory sliding-window rate limiters (anti-brute-force for student code & teacher login)
const failedLoginTracker = new Map<string, { count: number; lockedUntil: number; windowStart: number }>();
const apiRateTracker = new Map<string, { count: number; windowStart: number }>();

function getClientIp(req: Request): string {
  const fwd = req.headers['x-forwarded-for'];
  if (typeof fwd === 'string' && fwd.trim()) {
    return fwd.split(',')[0].trim();
  }
  return req.socket.remoteAddress || 'unknown';
}

function checkRateLimit(req: Request, res: Response, next: NextFunction): void {
  if (!req.path.startsWith('/api')) {
    next();
    return;
  }
  const ip = getClientIp(req);
  const now = Date.now();
  const entry = apiRateTracker.get(ip);
  if (!entry || now - entry.windowStart > 60_000) {
    apiRateTracker.set(ip, { count: 1, windowStart: now });
    next();
    return;
  }
  entry.count += 1;
  if (entry.count > 240) {
    res.status(429).json({ error: 'Bạn thao tác quá nhanh. Vui lòng đợi một lát rồi thử lại.' });
    return;
  }
  next();
}

function isLoginLocked(key: string): number {
  const rec = failedLoginTracker.get(key);
  if (!rec) return 0;
  const now = Date.now();
  if (rec.lockedUntil > now) {
    return Math.ceil((rec.lockedUntil - now) / 1000);
  }
  if (now - rec.windowStart > 5 * 60_000) {
    failedLoginTracker.delete(key);
  }
  return 0;
}

function recordFailedLogin(key: string, principalType: 'student' | 'teacher'): number {
  const now = Date.now();
  const rec = failedLoginTracker.get(key);
  if (!rec || now - rec.windowStart > 5 * 60_000) {
    failedLoginTracker.set(key, { count: 1, lockedUntil: 0, windowStart: now });
    return 4;
  }
  rec.count += 1;
  if (rec.count >= 5) {
    rec.lockedUntil = now + 2 * 60_000;
    writeAuditLog('system', key, `${principalType.toUpperCase()}_LOGIN_LOCKOUT`, null, null, '5 failed attempts');
    return 0;
  }
  return 5 - rec.count;
}

function clearFailedLogin(key: string): void {
  failedLoginTracker.delete(key);
}

function requireAuth(role: 'student' | 'teacher') {
  return (req: AuthRequest, res: Response, next: NextFunction): void => {
    const rawToken = extractRawToken(req);
    if (!rawToken) {
      res.status(401).json({ error: 'Phiên làm việc chưa xác thực. Vui lòng đăng nhập.' });
      return;
    }
    const session = validateLoginToken(rawToken);
    if (!session) {
      res.status(401).json({ error: 'Phiên đăng nhập đã hết hạn hoặc bị thu hồi.' });
      return;
    }
    if (session.principalType !== role) {
      res.status(403).json({ error: 'Bạn không có quyền truy cập khu vực này.' });
      return;
    }
    req.principalType = session.principalType;
    req.principalId = session.principalId;
    next();
  };
}

async function startServer(): Promise<void> {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '4mb' }));
  app.use(checkRateLimit);

  // ================= HEALTH & PUBLIC ISLANDS METADATA =================
  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      storage: isCloudflareD1Configured() ? 'sqlite+d1-mirror' : 'sqlite-d1-compatible',
    });
  });

  app.get('/api/islands', (_req, res) => {
    const islands = db
      .prepare(
        `SELECT i.*, COUNT(CASE WHEN q.is_active = 1 THEN 1 END) as active_questions
         FROM islands i
         LEFT JOIN questions q ON q.island_id = i.id
         GROUP BY i.id
         ORDER BY i.order_num ASC`
      )
      .all();
    res.json({ islands });
  });

  // ================= SESSION BOOTSTRAP & SCHOOL SETTINGS =================
  app.get('/api/auth/session', (req, res) => {
    const schoolSettings = getSchoolSettings();
    const rawToken = extractRawToken(req);
    if (!rawToken) {
      res.json({ schoolSettings, role: null });
      return;
    }
    const session = validateLoginToken(rawToken);
    if (!session) {
      clearSessionCookie(req, res);
      res.json({ schoolSettings, role: null });
      return;
    }

    if (session.principalType === 'student') {
      const student = getStudentById(session.principalId);
      if (!student || !student.isActive) {
        clearSessionCookie(req, res);
        res.json({ schoolSettings, role: null });
        return;
      }
      const progress = getStudentProgressMap(student.id);
      const certificates = getStudentCertificates(student.id);
      const treasureUnlocked = ISLAND_IDS.every((id) => progress[id]?.status === 'passed');
      res.json({
        schoolSettings,
        role: 'student',
        studentPayload: { student, progress, certificates, treasureUnlocked },
      });
      return;
    }

    const teacher = getTeacherById(session.principalId);
    if (!teacher) {
      clearSessionCookie(req, res);
      res.json({ schoolSettings, role: null });
      return;
    }
    res.json({ schoolSettings, role: 'teacher', teacher });
  });

  // ================= STUDENT LOGIN (ACCESS CODE ONLY) =================
  app.post('/api/auth/student-login', (req, res) => {
    const ip = getClientIp(req);
    const lockKey = `student:${ip}`;
    const lockSecs = isLoginLocked(lockKey);
    if (lockSecs > 0) {
      res.status(429).json({
        error: `Bạn đã nhập sai mã quá nhiều lần. Vui lòng thử lại sau ${lockSecs} giây.`,
      });
      return;
    }

    const { code, deviceLabel } = req.body ?? {};
    if (typeof code !== 'string' || code.trim().length < 4 || code.trim().length > 16) {
      res.status(400).json({ error: 'Vui lòng nhập mã học sinh gồm 6–8 ký tự do giáo viên cấp.' });
      return;
    }

    const normalized = code.trim().toUpperCase();
    const codeHash = hashCode(normalized);
    const studentRow = db
      .prepare(`SELECT id, is_active FROM students WHERE student_code_hash = ?`)
      .get(codeHash) as { id: string; is_active: number } | undefined;

    if (!studentRow) {
      const remaining = recordFailedLogin(lockKey, 'student');
      res.status(401).json({
        error:
          remaining > 0
            ? `Mã học sinh chưa đúng. Bạn còn ${remaining} lần thử trước khi tạm khóa.`
            : 'Bạn đã nhập sai quá 5 lần. Hệ thống tạm khóa 2 phút để bảo vệ tài khoản.',
      });
      return;
    }

    if (studentRow.is_active !== 1) {
      res.status(403).json({ error: 'Mã học sinh này đang tạm khóa. Hãy liên hệ giáo viên để mở lại.' });
      return;
    }

    clearFailedLogin(lockKey);
    ensureStudentIslandProgress(studentRow.id);

    const token = createLoginSession(
      'student',
      studentRow.id,
      typeof deviceLabel === 'string' ? deviceLabel : 'Web Browser',
      ip
    );
    const student = getStudentById(studentRow.id)!;
    const progress = getStudentProgressMap(studentRow.id);
    const certificates = getStudentCertificates(studentRow.id);
    const treasureUnlocked = ISLAND_IDS.every((id) => progress[id]?.status === 'passed');

    setSessionCookie(req, res, token);
    res.json({ token, student, progress, certificates, treasureUnlocked });
  });

  // Quick demo student creator (creates a real DB student in class 5A with a fresh 7-char code, zero hardcoded secrets)
  app.post('/api/auth/demo-student', (req, res) => {
    const { fullName, avatarId, deviceLabel } = req.body ?? {};
    const cleanName =
      typeof fullName === 'string' && fullName.trim().length >= 2
        ? fullName.trim().slice(0, 40)
        : 'Nhà Thám Hiểm Nhí';
    const cleanAvatar: AvatarId = VALID_AVATARS.has(avatarId) ? avatarId : 'owl';

    const studentId = crypto.randomUUID();
    const accessCode = generateStudentAccessCode(7);
    const codeHash = hashCode(accessCode);

    db.prepare(
      `INSERT INTO students (id, full_name, class_id, class_name, student_code_hash, student_code_display, avatar_id, is_active)
       VALUES (?, ?, 'cls-5a', '5A', ?, ?, ?, 1)`
    ).run(studentId, cleanName, codeHash, accessCode, cleanAvatar);

    ensureStudentIslandProgress(studentId);
    const token = createLoginSession(
      'student',
      studentId,
      typeof deviceLabel === 'string' ? deviceLabel : 'Web Browser',
      getClientIp(req)
    );
    const student = getStudentById(studentId)!;
    const progress = getStudentProgressMap(studentId);

    setSessionCookie(req, res, token);
    res.status(201).json({
      token,
      issuedDemoCode: accessCode,
      student,
      progress,
      certificates: [],
      treasureUnlocked: false,
    });
  });

  app.post('/api/auth/logout', (req, res) => {
    const rawToken = extractRawToken(req);
    if (rawToken) {
      db.prepare(`DELETE FROM login_sessions WHERE token_hash = ?`).run(hashToken(rawToken));
    }
    clearSessionCookie(req, res);
    res.json({ ok: true });
  });

  // ================= STUDENT PROTECTED ROUTES =================
  app.get('/api/student/me', requireAuth('student'), (req: AuthRequest, res) => {
    const student = getStudentById(req.principalId!);
    if (!student || !student.isActive) {
      res.status(403).json({ error: 'Tài khoản học sinh không tồn tại hoặc đã bị khóa.' });
      return;
    }
    const progress = getStudentProgressMap(student.id);
    const certificates = getStudentCertificates(student.id);
    const treasureUnlocked = ISLAND_IDS.every((id) => progress[id]?.status === 'passed');
    res.json({ student, progress, certificates, treasureUnlocked });
  });

  app.patch('/api/student/avatar', requireAuth('student'), (req: AuthRequest, res) => {
    const { avatarId } = req.body ?? {};
    if (!VALID_AVATARS.has(avatarId)) {
      res.status(400).json({ error: 'Nhân vật Chibi không hợp lệ.' });
      return;
    }
    db.prepare(`UPDATE students SET avatar_id = ? WHERE id = ?`).run(avatarId, req.principalId!);
    res.json({ student: getStudentById(req.principalId!) });
  });

  // Start a 10-question random game session
  app.post('/api/game/islands/:islandId/start', requireAuth('student'), (req: AuthRequest, res) => {
    const islandId = req.params.islandId as IslandId;
    if (!VALID_ISLANDS.has(islandId)) {
      res.status(404).json({ error: 'Không tìm thấy hòn đảo môn học.' });
      return;
    }
    const out = startIslandGameSession(req.principalId!, islandId);
    if (out.error) {
      res.status(out.status ?? 400).json({ error: out.error });
      return;
    }
    res.status(201).json({ session: out.session });
  });

  // Resume/fetch an existing game session (safe for page reload / multi-device sync)
  app.get('/api/game/sessions/:sessionId', requireAuth('student'), (req: AuthRequest, res) => {
    const sessionRow = db
      .prepare(`SELECT student_id FROM game_sessions WHERE id = ?`)
      .get(req.params.sessionId) as { student_id: string } | undefined;

    if (!sessionRow || sessionRow.student_id !== req.principalId) {
      res.status(404).json({ error: 'Không tìm thấy lượt chơi.' });
      return;
    }
    const session = buildGameSessionState(req.params.sessionId);
    res.json({ session });
  });

  // Submit answer (Attempt 1 -> +10 or reshuffle; Attempt 2 -> +5 or 0 + reveal)
  app.post('/api/game/sessions/:sessionId/answer', requireAuth('student'), (req: AuthRequest, res) => {
    const { sessionQuestionId, selectedOptionId } = req.body ?? {};
    if (typeof sessionQuestionId !== 'string' || typeof selectedOptionId !== 'string') {
      res.status(400).json({ error: 'Thiếu thông tin câu trả lời.' });
      return;
    }
    const out = submitQuestionAnswer(req.principalId!, req.params.sessionId, sessionQuestionId, selectedOptionId);
    if (out.error) {
      res.status(out.status ?? 400).json({ error: out.error });
      return;
    }
    res.json(out.result);
  });

  // Finish session & evaluate pass (>= 5/10) + issue island certificate
  app.post('/api/game/sessions/:sessionId/finish', requireAuth('student'), (req: AuthRequest, res) => {
    const out = finishIslandGameSession(req.principalId!, req.params.sessionId);
    if (out.error) {
      res.status(out.status ?? 400).json({ error: out.error });
      return;
    }
    res.json(out.response);
  });

  // Review answers & explanations after session completion
  app.get('/api/game/sessions/:sessionId/review', requireAuth('student'), (req: AuthRequest, res) => {
    const out = getSessionReviewDetails(req.principalId!, req.params.sessionId);
    if (out.error) {
      res.status(out.status ?? 400).json({ error: out.error });
      return;
    }
    res.json({ items: out.items });
  });

  // Claim Grand Treasure Gate Certificate (only when all 4 islands are passed)
  app.post('/api/student/treasure/claim', requireAuth('student'), (req: AuthRequest, res) => {
    const out = issueGrandTreasureCertificate(req.principalId!);
    if (out.error) {
      res.status(out.status ?? 403).json({ error: out.error });
      return;
    }
    res.status(201).json({ certificate: out.certificate, certificates: out.certificates });
  });

  // ================= TEACHER FIRST-RUN SETUP & AUTH =================
  app.get('/api/teacher/setup-status', (_req, res) => {
    const hasEnvPasscode = Boolean(process.env.TEACHER_ADMIN_PASSWORD && process.env.TEACHER_ADMIN_PASSWORD.trim());
    const teacherCount = (db.prepare(`SELECT COUNT(*) as cnt FROM teachers`).get() as { cnt: number }).cnt;
    res.json({
      needsFirstRunSetup: !hasEnvPasscode && teacherCount === 0,
      envOverrideActive: hasEnvPasscode,
    });
  });

  app.post('/api/teacher/setup', (req, res) => {
    const hasEnvPasscode = Boolean(process.env.TEACHER_ADMIN_PASSWORD && process.env.TEACHER_ADMIN_PASSWORD.trim());
    const teacherCount = (db.prepare(`SELECT COUNT(*) as cnt FROM teachers`).get() as { cnt: number }).cnt;
    if (hasEnvPasscode || teacherCount > 0) {
      res.status(409).json({ error: 'Tài khoản giáo viên quản trị đã được thiết lập trước đó.' });
      return;
    }

    const { username, displayName, password } = req.body ?? {};
    if (typeof username !== 'string' || typeof displayName !== 'string' || typeof password !== 'string') {
      res.status(400).json({ error: 'Vui lòng điền đầy đủ thông tin tài khoản giáo viên.' });
      return;
    }
    const cleanUser = username.trim().toLowerCase();
    const cleanDisplay = displayName.trim().slice(0, 40);
    if (!/^[a-z0-9_]{3,24}$/.test(cleanUser)) {
      res.status(400).json({ error: 'Tên đăng nhập gồm 3–24 ký tự (chữ thường, số hoặc dấu _).' });
      return;
    }
    if (password.length < 6 || password.length > 72) {
      res.status(400).json({ error: 'Mật khẩu giáo viên cần tối thiểu 6 ký tự.' });
      return;
    }
    if (cleanDisplay.length < 2) {
      res.status(400).json({ error: 'Tên hiển thị giáo viên quá ngắn.' });
      return;
    }

    const teacherId = crypto.randomUUID();
    db.prepare(
      `INSERT INTO teachers (id, username, display_name, password_hash, role)
       VALUES (?, ?, ?, ?, 'teacher')`
    ).run(teacherId, cleanUser, cleanDisplay, hashPassword(password));

    writeAuditLog('teacher', teacherId, 'TEACHER_FIRST_RUN_SETUP', 'teacher', teacherId, cleanUser);
    const token = createLoginSession('teacher', teacherId, 'Teacher Console', getClientIp(req));
    setSessionCookie(req, res, token);
    res.status(201).json({ token, teacher: getTeacherById(teacherId) });
  });

  app.post('/api/teacher/login', (req, res) => {
    const ip = getClientIp(req);
    const lockKey = `teacher:${ip}`;
    const lockSecs = isLoginLocked(lockKey);
    if (lockSecs > 0) {
      res.status(429).json({ error: `Tài khoản quản trị tạm khóa. Thử lại sau ${lockSecs} giây.` });
      return;
    }

    const { username, password } = req.body ?? {};
    if (typeof password !== 'string') {
      res.status(400).json({ error: 'Vui lòng nhập mật khẩu giáo viên.' });
      return;
    }

    const envPasscode = process.env.TEACHER_ADMIN_PASSWORD?.trim();
    if (envPasscode) {
      const actualBuf = Buffer.from(password);
      const expectedBuf = Buffer.from(envPasscode);
      const matches = actualBuf.length === expectedBuf.length && crypto.timingSafeEqual(actualBuf, expectedBuf);
      if (!matches) {
        recordFailedLogin(lockKey, 'teacher');
        res.status(401).json({ error: 'Thông tin đăng nhập giáo viên chưa chính xác.' });
        return;
      }
      clearFailedLogin(lockKey);
      let teacherRow = db.prepare(`SELECT id FROM teachers WHERE username = 'admin'`).get() as
        | { id: string }
        | undefined;
      if (!teacherRow) {
        const tid = crypto.randomUUID();
        db.prepare(
          `INSERT INTO teachers (id, username, display_name, password_hash, role)
           VALUES (?, 'admin', 'Giáo viên Quản trị', ?, 'teacher')`
        ).run(tid, hashPassword(envPasscode));
        teacherRow = { id: tid };
      }
      const token = createLoginSession('teacher', teacherRow.id, 'Teacher Console', ip);
      writeAuditLog('teacher', teacherRow.id, 'TEACHER_LOGIN_ENV');
      setSessionCookie(req, res, token);
      res.json({ token, teacher: getTeacherById(teacherRow.id) });
      return;
    }

    if (typeof username !== 'string') {
      res.status(400).json({ error: 'Vui lòng nhập tên đăng nhập và mật khẩu.' });
      return;
    }

    const row = db
      .prepare(`SELECT id, password_hash FROM teachers WHERE username = ?`)
      .get(username.trim().toLowerCase()) as { id: string; password_hash: string } | undefined;

    if (!row || !verifyPassword(password, row.password_hash)) {
      recordFailedLogin(lockKey, 'teacher');
      res.status(401).json({ error: 'Tên đăng nhập hoặc mật khẩu giáo viên chưa chính xác.' });
      return;
    }

    clearFailedLogin(lockKey);
    const token = createLoginSession('teacher', row.id, 'Teacher Console', ip);
    writeAuditLog('teacher', row.id, 'TEACHER_LOGIN');
    setSessionCookie(req, res, token);
    res.json({ token, teacher: getTeacherById(row.id) });
  });

  // ================= TEACHER PROTECTED ADMIN ROUTES =================
  const teacherGuard = requireAuth('teacher');

  app.get('/api/teacher/me', teacherGuard, (req: AuthRequest, res) => {
    const teacher = getTeacherById(req.principalId!);
    if (!teacher) {
      res.status(404).json({ error: 'Không tìm thấy tài khoản giáo viên.' });
      return;
    }
    res.json({ teacher, schoolSettings: getSchoolSettings() });
  });

  app.put('/api/teacher/profile-settings', teacherGuard, (req: AuthRequest, res) => {
    const { schoolName, teacherDisplayName, teacherTitle } = req.body ?? {};
    const prevTeacher = getTeacherById(req.principalId!);
    if (!prevTeacher) {
      res.status(404).json({ error: 'Không tìm thấy tài khoản giáo viên.' });
      return;
    }

    if (typeof schoolName === 'string') {
      setAppSetting('school_name', schoolName.trim().slice(0, 120));
    }
    if (typeof teacherTitle === 'string' && teacherTitle.trim()) {
      setAppSetting('teacher_title', teacherTitle.trim().slice(0, 80));
    }
    if (typeof teacherDisplayName === 'string') {
      const cleanName = teacherDisplayName.trim().slice(0, 60);
      if (cleanName.length < 2) {
        res.status(400).json({ error: 'Họ tên giáo viên cần ít nhất 2 ký tự.' });
        return;
      }
      db.prepare(`UPDATE teachers SET display_name = ? WHERE id = ?`).run(cleanName, req.principalId!);
      db.prepare(
        `UPDATE certificates SET teacher_signature = ? WHERE teacher_signature = ? OR teacher_signature = 'Giáo viên Chủ nhiệm'`
      ).run(cleanName, prevTeacher.displayName);
    }

    const schoolSettings = getSchoolSettings();
    writeAuditLog(
      'teacher',
      req.principalId!,
      'UPDATE_PROFILE_SETTINGS',
      'school',
      null,
      `school=${schoolSettings.schoolName || '(trống)'}`
    );
    res.json({ schoolSettings, teacher: getTeacherById(req.principalId!) });
  });

  app.get('/api/teacher/overview', teacherGuard, (_req, res) => {
    const totalStudents = (db.prepare(`SELECT COUNT(*) as cnt FROM students`).get() as { cnt: number }).cnt;
    const participatingStudents = (
      db.prepare(`SELECT COUNT(DISTINCT student_id) as cnt FROM game_sessions`).get() as { cnt: number }
    ).cnt;
    const completedAllFourCount = (
      db
        .prepare(
          `SELECT COUNT(*) as cnt FROM (
             SELECT student_id FROM island_progress WHERE status = 'passed'
             GROUP BY student_id HAVING COUNT(*) >= 4
           )`
        )
        .get() as { cnt: number }
    ).cnt;
    const totalGameSessions = (
      db.prepare(`SELECT COUNT(*) as cnt FROM game_sessions WHERE status = 'completed'`).get() as {
        cnt: number;
      }
    ).cnt;
    const totalCertificates = (
      db.prepare(`SELECT COUNT(*) as cnt FROM certificates`).get() as { cnt: number }
    ).cnt;

    const islands = db
      .prepare(`SELECT id, title, subject_name FROM islands ORDER BY order_num ASC`)
      .all() as Array<{ id: IslandId; title: string; subject_name: string }>;

    const subjectStats = islands.map((isl) => {
      const activeQuestionsCount = (
        db
          .prepare(`SELECT COUNT(*) as cnt FROM questions WHERE island_id = ? AND is_active = 1`)
          .get(isl.id) as { cnt: number }
      ).cnt;

      const avgRow = db
        .prepare(
          `SELECT AVG(total_score) as avg_score,
                  SUM(CASE WHEN passed = 1 THEN 1 ELSE 0 END) as pass_sessions,
                  COUNT(*) as total_sessions
           FROM game_sessions WHERE island_id = ? AND status = 'completed'`
        )
        .get(isl.id) as { avg_score: number | null; pass_sessions: number | null; total_sessions: number };

      const passedCount = (
        db
          .prepare(`SELECT COUNT(*) as cnt FROM island_progress WHERE island_id = ? AND status = 'passed'`)
          .get(isl.id) as { cnt: number }
      ).cnt;

      const avgScore = avgRow.avg_score ? Math.round(avgRow.avg_score) : 0;
      const passRate =
        avgRow.total_sessions > 0
          ? Math.round(((avgRow.pass_sessions ?? 0) / avgRow.total_sessions) * 100)
          : 0;

      return {
        islandId: isl.id,
        title: isl.title,
        subjectName: isl.subject_name,
        activeQuestionsCount,
        avgScore,
        passRate,
        passedCount,
      };
    });

    const stats: AdminOverviewStats = {
      totalStudents,
      participatingStudents,
      completedAllFourCount,
      totalGameSessions,
      totalCertificates,
      subjectStats,
    };

    res.json(stats);
  });

  // Classes management
  app.get('/api/teacher/classes', teacherGuard, (_req, res) => {
    const rows = db
      .prepare(`SELECT id, name, grade_level, school_year FROM classes ORDER BY name ASC`)
      .all() as Array<{ id: string; name: string; grade_level: string; school_year: string }>;
    const classes: ClassInfo[] = rows.map((r) => ({
      id: r.id,
      name: r.name,
      gradeLevel: r.grade_level,
      schoolYear: r.school_year,
    }));
    res.json({ classes });
  });

  app.post('/api/teacher/classes', teacherGuard, (req: AuthRequest, res) => {
    const { name, gradeLevel, schoolYear } = req.body ?? {};
    if (typeof name !== 'string' || !name.trim()) {
      res.status(400).json({ error: 'Vui lòng nhập tên lớp học.' });
      return;
    }
    const cleanName = name.trim().slice(0, 24);
    const cleanGrade = typeof gradeLevel === 'string' && gradeLevel.trim() ? gradeLevel.trim() : 'Khối 5';
    const cleanYear = typeof schoolYear === 'string' && schoolYear.trim() ? schoolYear.trim() : '2025-2026';
    const existing = db.prepare(`SELECT id FROM classes WHERE name = ?`).get(cleanName);
    if (existing) {
      res.status(409).json({ error: 'Tên lớp học này đã tồn tại.' });
      return;
    }
    const id = crypto.randomUUID();
    db.prepare(`INSERT INTO classes (id, name, grade_level, school_year) VALUES (?, ?, ?, ?)`).run(
      id,
      cleanName,
      cleanGrade,
      cleanYear
    );
    writeAuditLog('teacher', req.principalId!, 'CREATE_CLASS', 'class', id, cleanName);
    res.status(201).json({ classInfo: { id, name: cleanName, gradeLevel: cleanGrade, schoolYear: cleanYear } });
  });

  // Students management
  app.get('/api/teacher/students', teacherGuard, (_req, res) => {
    const rows = db
      .prepare(
        `SELECT s.id, s.full_name, s.class_id, s.class_name, s.student_code_display, s.avatar_id, s.is_active, s.created_at,
                (SELECT COUNT(*) FROM login_sessions ls WHERE ls.principal_type = 'student' AND ls.principal_id = s.id AND ls.is_revoked = 0) as active_sessions
         FROM students s
         ORDER BY s.class_name ASC, s.created_at DESC`
      )
      .all() as Array<{
      id: string;
      full_name: string;
      class_id: string;
      class_name: string;
      student_code_display: string;
      avatar_id: AvatarId;
      is_active: number;
      created_at: string;
      active_sessions: number;
    }>;

    const students: AdminStudentRow[] = rows.map((s) => {
      const prog = getStudentProgressMap(s.id);
      const scores = {
        math: prog.math?.bestScore ?? 0,
        science: prog.science?.bestScore ?? 0,
        vietnamese: prog.vietnamese?.bestScore ?? 0,
        history_geo: prog.history_geo?.bestScore ?? 0,
      };
      const statuses: Record<IslandId, IslandStatus> = {
        math: prog.math?.status ?? 'not_started',
        science: prog.science?.status ?? 'not_started',
        vietnamese: prog.vietnamese?.status ?? 'not_started',
        history_geo: prog.history_geo?.status ?? 'not_started',
      };
      const totalScore = scores.math + scores.science + scores.vietnamese + scores.history_geo;
      const islandsPassed = ISLAND_IDS.filter((id) => statuses[id] === 'passed').length;

      return {
        id: s.id,
        fullName: s.full_name,
        classId: s.class_id,
        className: s.class_name,
        studentCode: s.student_code_display,
        avatarId: s.avatar_id,
        isActive: s.is_active === 1,
        activeSessionCount: s.active_sessions,
        createdAt: s.created_at,
        scores,
        statuses,
        totalScore,
        islandsPassed,
        journeyCompleted: islandsPassed === 4,
      };
    });

    res.json({ students });
  });

  app.post('/api/teacher/students', teacherGuard, (req: AuthRequest, res) => {
    const { fullName, classId, avatarId } = req.body ?? {};
    if (typeof fullName !== 'string' || fullName.trim().length < 2) {
      res.status(400).json({ error: 'Họ tên học sinh cần ít nhất 2 ký tự.' });
      return;
    }
    const cleanName = fullName.trim().slice(0, 60);
    const cleanAvatar: AvatarId = VALID_AVATARS.has(avatarId) ? avatarId : 'owl';

    const classRow = db.prepare(`SELECT id, name FROM classes WHERE id = ?`).get(classId) as
      | { id: string; name: string }
      | undefined;
    if (!classRow) {
      res.status(400).json({ error: 'Vui lòng chọn lớp học hợp lệ.' });
      return;
    }

    const studentId = crypto.randomUUID();
    let code = generateStudentAccessCode(7);
    while (db.prepare(`SELECT id FROM students WHERE student_code_hash = ?`).get(hashCode(code))) {
      code = generateStudentAccessCode(7);
    }

    db.prepare(
      `INSERT INTO students (id, full_name, class_id, class_name, student_code_hash, student_code_display, avatar_id, is_active)
       VALUES (?, ?, ?, ?, ?, ?, ?, 1)`
    ).run(studentId, cleanName, classRow.id, classRow.name, hashCode(code), code, cleanAvatar);

    ensureStudentIslandProgress(studentId);
    writeAuditLog('teacher', req.principalId!, 'CREATE_STUDENT', 'student', studentId, `${cleanName} (${classRow.name})`);
    res.status(201).json({ id: studentId, studentCode: code });
  });

  app.patch('/api/teacher/students/:studentId', teacherGuard, (req: AuthRequest, res) => {
    const { studentId } = req.params;
    const { fullName, classId, isActive, avatarId } = req.body ?? {};
    const existing = db.prepare(`SELECT id, full_name, class_id, class_name, is_active, avatar_id FROM students WHERE id = ?`).get(studentId) as
      | { id: string; full_name: string; class_id: string; class_name: string; is_active: number; avatar_id: string }
      | undefined;

    if (!existing) {
      res.status(404).json({ error: 'Không tìm thấy học sinh.' });
      return;
    }

    const nextName = typeof fullName === 'string' && fullName.trim().length >= 2 ? fullName.trim().slice(0, 60) : existing.full_name;
    let nextClassId = existing.class_id;
    let nextClassName = existing.class_name;
    if (typeof classId === 'string' && classId !== existing.class_id) {
      const cRow = db.prepare(`SELECT id, name FROM classes WHERE id = ?`).get(classId) as { id: string; name: string } | undefined;
      if (cRow) {
        nextClassId = cRow.id;
        nextClassName = cRow.name;
      }
    }
    const nextActive = typeof isActive === 'boolean' ? (isActive ? 1 : 0) : existing.is_active;
    const nextAvatar = VALID_AVATARS.has(avatarId) ? avatarId : existing.avatar_id;

    db.prepare(
      `UPDATE students SET full_name = ?, class_id = ?, class_name = ?, is_active = ?, avatar_id = ? WHERE id = ?`
    ).run(nextName, nextClassId, nextClassName, nextActive, nextAvatar, studentId);

    if (nextActive === 0) {
      db.prepare(`UPDATE login_sessions SET is_revoked = 1 WHERE principal_type = 'student' AND principal_id = ?`).run(
        studentId
      );
    }

    writeAuditLog('teacher', req.principalId!, 'UPDATE_STUDENT', 'student', studentId, `active=${nextActive}`);
    res.json({ ok: true });
  });

  app.post('/api/teacher/students/:studentId/regenerate-code', teacherGuard, (req: AuthRequest, res) => {
    const { studentId } = req.params;
    const existing = db.prepare(`SELECT id FROM students WHERE id = ?`).get(studentId);
    if (!existing) {
      res.status(404).json({ error: 'Không tìm thấy học sinh.' });
      return;
    }

    let code = generateStudentAccessCode(7);
    while (db.prepare(`SELECT id FROM students WHERE student_code_hash = ?`).get(hashCode(code))) {
      code = generateStudentAccessCode(7);
    }

    db.prepare(`UPDATE students SET student_code_hash = ?, student_code_display = ? WHERE id = ?`).run(
      hashCode(code),
      code,
      studentId
    );
    db.prepare(`UPDATE login_sessions SET is_revoked = 1 WHERE principal_type = 'student' AND principal_id = ?`).run(
      studentId
    );

    writeAuditLog('teacher', req.principalId!, 'REGENERATE_STUDENT_CODE', 'student', studentId);
    res.json({ studentCode: code });
  });

  app.post('/api/teacher/students/:studentId/revoke-sessions', teacherGuard, (req: AuthRequest, res) => {
    const { studentId } = req.params;
    db.prepare(`UPDATE login_sessions SET is_revoked = 1 WHERE principal_type = 'student' AND principal_id = ?`).run(
      studentId
    );
    writeAuditLog('teacher', req.principalId!, 'REVOKE_STUDENT_SESSIONS', 'student', studentId);
    res.json({ ok: true });
  });

  app.delete('/api/teacher/students/:studentId', teacherGuard, (req: AuthRequest, res) => {
    const { studentId } = req.params;
    db.prepare(`DELETE FROM login_sessions WHERE principal_type = 'student' AND principal_id = ?`).run(studentId);
    db.prepare(`DELETE FROM students WHERE id = ?`).run(studentId);
    writeAuditLog('teacher', req.principalId!, 'DELETE_STUDENT', 'student', studentId);
    res.json({ ok: true });
  });

  app.get('/api/teacher/students/:studentId/history', teacherGuard, (req, res) => {
    const rows = db
      .prepare(
        `SELECT gs.id, gs.island_id, i.title as island_title, gs.status, gs.total_score,
                gs.first_try_correct, gs.second_try_correct, gs.wrong_both, gs.total_correct, gs.passed, gs.started_at, gs.completed_at
         FROM game_sessions gs
         JOIN islands i ON i.id = gs.island_id
         WHERE gs.student_id = ?
         ORDER BY gs.started_at DESC
         LIMIT 30`
      )
      .all(req.params.studentId);
    res.json({ history: rows });
  });

  // Question Bank CRUD & Bulk Import
  app.get('/api/teacher/questions', teacherGuard, (req, res) => {
    const islandFilter = req.query.islandId as string | undefined;
    const includeArchived = req.query.includeArchived === '1';
    const activeClause = includeArchived ? '' : 'is_active = 1';
    const qRows = (
      islandFilter && VALID_ISLANDS.has(islandFilter as IslandId)
        ? db
            .prepare(
              `SELECT * FROM questions WHERE island_id = ?${activeClause ? ` AND ${activeClause}` : ''} ORDER BY updated_at DESC, id ASC`
            )
            .all(islandFilter)
        : db
            .prepare(
              `SELECT * FROM questions${activeClause ? ` WHERE ${activeClause}` : ''} ORDER BY island_id ASC, updated_at DESC`
            )
            .all()
    ) as Array<{
      id: string;
      island_id: IslandId;
      topic: string;
      difficulty: DifficultyLevel;
      prompt: string;
      image_url: string | null;
      explanation: string;
      is_active: number;
      updated_at: string;
    }>;

    const optStmt = db.prepare(
      `SELECT id, option_index, content, is_correct FROM question_options WHERE question_id = ? ORDER BY option_index ASC`
    );

    const questions: AdminQuestionRow[] = qRows.map((q) => {
      const opts = optStmt.all(q.id) as Array<{
        id: string;
        option_index: number;
        content: string;
        is_correct: number;
      }>;
      return {
        id: q.id,
        islandId: q.island_id,
        topic: q.topic,
        difficulty: q.difficulty,
        prompt: q.prompt,
        imageUrl: q.image_url,
        explanation: q.explanation,
        isActive: q.is_active === 1,
        updatedAt: q.updated_at,
        options: opts.map((o) => ({
          id: o.id,
          optionIndex: o.option_index,
          content: o.content,
          isCorrect: o.is_correct === 1,
        })),
      };
    });

    res.json({ questions });
  });

  app.post('/api/teacher/questions', teacherGuard, (req: AuthRequest, res) => {
    const { id, islandId, topic, difficulty, prompt, imageUrl, explanation, options, correctIndex } = req.body ?? {};
    if (!VALID_ISLANDS.has(islandId)) {
      res.status(400).json({ error: 'Môn học không hợp lệ.' });
      return;
    }
    if (typeof prompt !== 'string' || prompt.trim().length < 2) {
      res.status(400).json({ error: 'Nội dung câu hỏi cần ít nhất 2 ký tự.' });
      return;
    }
    if (!Array.isArray(options) || options.length !== 4 || options.some((o) => typeof o !== 'string' || !o.trim())) {
      res.status(400).json({ error: 'Cần nhập đầy đủ 4 phương án A, B, C, D.' });
      return;
    }
    if (typeof correctIndex !== 'number' || correctIndex < 0 || correctIndex > 3) {
      res.status(400).json({ error: 'Vui lòng chọn 1 đáp án đúng (A–D).' });
      return;
    }

    const qId = typeof id === 'string' && id.trim() ? id.trim() : `q-${islandId}-${crypto.randomBytes(4).toString('hex')}`;
    if (db.prepare(`SELECT id FROM questions WHERE id = ?`).get(qId)) {
      res.status(409).json({ error: `Trùng ID câu hỏi (${qId}).` });
      return;
    }

    const cleanDiff: DifficultyLevel = VALID_DIFFICULTIES.has(difficulty) ? difficulty : 'Thông hiểu';
    const cleanTopic = typeof topic === 'string' && topic.trim() ? topic.trim().slice(0, 60) : 'Tổng hợp';
    const cleanExp =
      typeof explanation === 'string' && explanation.trim()
        ? explanation.trim()
        : 'Hãy ôn lại kiến thức trọng tâm của bài học nhé.';
    const cleanImg =
      typeof imageUrl === 'string' && /^https?:\/\//i.test(imageUrl.trim()) ? imageUrl.trim() : null;

    db.prepare(
      `INSERT INTO questions (id, island_id, topic, difficulty, prompt, image_url, explanation, is_active)
       VALUES (?, ?, ?, ?, ?, ?, ?, 1)`
    ).run(qId, islandId, cleanTopic, cleanDiff, prompt.trim(), cleanImg, cleanExp);

    const insOpt = db.prepare(
      `INSERT INTO question_options (id, question_id, option_index, content, is_correct) VALUES (?, ?, ?, ?, ?)`
    );
    options.forEach((opt: string, idx: number) => {
      insOpt.run(`${qId}-opt-${idx}`, qId, idx, opt.trim(), idx === correctIndex ? 1 : 0);
    });

    writeAuditLog('teacher', req.principalId!, 'CREATE_QUESTION', 'question', qId, islandId);
    res.status(201).json({ id: qId });
  });

  app.put('/api/teacher/questions/:questionId', teacherGuard, (req: AuthRequest, res) => {
    const { questionId } = req.params;
    const { islandId, topic, difficulty, prompt, imageUrl, explanation, options, correctIndex, isActive } = req.body ?? {};
    const existing = db.prepare(`SELECT id FROM questions WHERE id = ?`).get(questionId);
    if (!existing) {
      res.status(404).json({ error: 'Không tìm thấy câu hỏi.' });
      return;
    }
    if (!VALID_ISLANDS.has(islandId)) {
      res.status(400).json({ error: 'Môn học không hợp lệ.' });
      return;
    }
    if (typeof prompt !== 'string' || prompt.trim().length < 2) {
      res.status(400).json({ error: 'Nội dung câu hỏi cần ít nhất 2 ký tự.' });
      return;
    }
    if (!Array.isArray(options) || options.length !== 4 || options.some((o) => typeof o !== 'string' || !o.trim())) {
      res.status(400).json({ error: 'Cần nhập đầy đủ 4 phương án A, B, C, D.' });
      return;
    }
    if (typeof correctIndex !== 'number' || correctIndex < 0 || correctIndex > 3) {
      res.status(400).json({ error: 'Vui lòng chọn đáp án đúng.' });
      return;
    }

    const cleanDiff: DifficultyLevel = VALID_DIFFICULTIES.has(difficulty) ? difficulty : 'Thông hiểu';
    const cleanTopic = typeof topic === 'string' && topic.trim() ? topic.trim().slice(0, 60) : 'Tổng hợp';
    const cleanExp = typeof explanation === 'string' && explanation.trim() ? explanation.trim() : 'Xem lại lời giải.';
    const cleanImg =
      typeof imageUrl === 'string' && /^https?:\/\//i.test(imageUrl.trim()) ? imageUrl.trim() : null;
    const activeFlag = typeof isActive === 'boolean' ? (isActive ? 1 : 0) : 1;

    db.prepare(
      `UPDATE questions
       SET island_id = ?, topic = ?, difficulty = ?, prompt = ?, image_url = ?, explanation = ?, is_active = ?, updated_at = CURRENT_TIMESTAMP
       WHERE id = ?`
    ).run(islandId, cleanTopic, cleanDiff, prompt.trim(), cleanImg, cleanExp, activeFlag, questionId);

    // Update options in place if already referenced in answers, or replace safely
    const existingOpts = db
      .prepare(`SELECT id, option_index FROM question_options WHERE question_id = ? ORDER BY option_index ASC`)
      .all(questionId) as Array<{ id: string; option_index: number }>;

    if (existingOpts.length === 4) {
      const updOpt = db.prepare(`UPDATE question_options SET content = ?, is_correct = ? WHERE id = ?`);
      existingOpts.forEach((eo, idx) => {
        updOpt.run(options[idx].trim(), idx === correctIndex ? 1 : 0, eo.id);
      });
    } else {
      db.prepare(`DELETE FROM question_options WHERE question_id = ?`).run(questionId);
      const insOpt = db.prepare(
        `INSERT INTO question_options (id, question_id, option_index, content, is_correct) VALUES (?, ?, ?, ?, ?)`
      );
      options.forEach((opt: string, idx: number) => {
        insOpt.run(`${questionId}-opt-${idx}`, questionId, idx, opt.trim(), idx === correctIndex ? 1 : 0);
      });
    }

    writeAuditLog('teacher', req.principalId!, 'UPDATE_QUESTION', 'question', questionId, islandId);
    res.json({ ok: true });
  });

  app.delete('/api/teacher/questions/:questionId', teacherGuard, (req: AuthRequest, res) => {
    const { questionId } = req.params;
    const usedInSession = db
      .prepare(`SELECT COUNT(*) as cnt FROM session_questions WHERE question_id = ?`)
      .get(questionId) as { cnt: number };

    if (usedInSession.cnt > 0) {
      // Soft-archive to preserve historical session integrity
      db.prepare(`UPDATE questions SET is_active = 0, updated_at = CURRENT_TIMESTAMP WHERE id = ?`).run(questionId);
      writeAuditLog('teacher', req.principalId!, 'ARCHIVE_QUESTION', 'question', questionId);
    } else {
      db.prepare(`DELETE FROM questions WHERE id = ?`).run(questionId);
      writeAuditLog('teacher', req.principalId!, 'DELETE_QUESTION', 'question', questionId);
    }
    res.json({ ok: true });
  });

  app.delete('/api/teacher/questions', teacherGuard, (req: AuthRequest, res) => {
    setAppSetting('questions_cleared', '1');
    db.prepare(
      `DELETE FROM question_options WHERE question_id NOT IN (SELECT DISTINCT question_id FROM session_questions)`
    ).run();
    db.prepare(
      `DELETE FROM questions WHERE id NOT IN (SELECT DISTINCT question_id FROM session_questions)`
    ).run();
    db.prepare(
      `UPDATE questions SET is_active = 0, updated_at = CURRENT_TIMESTAMP WHERE id IN (SELECT DISTINCT question_id FROM session_questions)`
    ).run();

    const remainingCount = (db.prepare(`SELECT COUNT(*) as cnt FROM questions`).get() as { cnt: number }).cnt;
    const activeCount = (
      db.prepare(`SELECT COUNT(*) as cnt FROM questions WHERE is_active = 1`).get() as { cnt: number }
    ).cnt;

    writeAuditLog(
      'teacher',
      req.principalId!,
      'CLEAR_ALL_QUESTIONS',
      'question',
      null,
      `remaining=${remainingCount}, active=${activeCount}`
    );
    res.json({ ok: true, remainingCount, activeCount });
  });

  // Bulk import questions (validated from Excel/JSON, supports both English & Vietnamese headers)
  app.post('/api/teacher/questions/import', teacherGuard, (req: AuthRequest, res) => {
    const { items } = req.body ?? {};
    if (!Array.isArray(items) || items.length === 0) {
      res.status(400).json({ error: 'Danh sách câu hỏi nhập vào đang trống.' });
      return;
    }

    const nonEmptyItems = items.filter((raw) => {
      if (!raw || typeof raw !== 'object') return false;
      return Object.values(raw as Record<string, unknown>).some(
        (v) => v !== undefined && v !== null && String(v).trim() !== ''
      );
    });

    if (nonEmptyItems.length === 0) {
      res.status(400).json({ error: 'Tệp tải lên không có dòng dữ liệu câu hỏi nào.' });
      return;
    }

    const errors: string[] = [];
    const validItems: Array<{
      id: string;
      islandId: IslandId;
      topic: string;
      difficulty: DifficultyLevel;
      prompt: string;
      explanation: string;
      options: [string, string, string, string];
      correctIndex: number;
    }> = [];

    const seenIds = new Set<string>();
    nonEmptyItems.forEach((raw, idx) => {
      const rowNum = idx + 1;
      const item = raw as Record<string, unknown>;
      const rawIsland = pickField(item, [
        'islandId',
        'Môn học',
        'Môn',
        'Hòn đảo',
        'Đảo',
        'subject',
        'Tên môn',
        'Môn thi',
      ]);
      const islandId = normalizeIslandInput(rawIsland);
      if (!islandId || !VALID_ISLANDS.has(islandId)) {
        errors.push(
          `Dòng ${rowNum}: Môn học "${String(rawIsland || '')}" không hợp lệ (dùng Toán, Khoa học, Tiếng Việt, Lịch sử - Địa lí hoặc math/science/vietnamese/history_geo).`
        );
        return;
      }
      const prompt = String(
        pickField(item, ['prompt', 'Câu hỏi', 'Nội dung câu hỏi', 'Nội dung', 'Đề bài', 'Question']) || ''
      ).trim();
      if (prompt.length < 2) {
        errors.push(`Dòng ${rowNum}: Nội dung câu hỏi bị trống hoặc quá ngắn.`);
        return;
      }
      const opts = [
        String(pickField(item, ['optionA', 'Đáp án A', 'Phương án A', 'Lựa chọn A', 'A']) || '').trim(),
        String(pickField(item, ['optionB', 'Đáp án B', 'Phương án B', 'Lựa chọn B', 'B']) || '').trim(),
        String(pickField(item, ['optionC', 'Đáp án C', 'Phương án C', 'Lựa chọn C', 'C']) || '').trim(),
        String(pickField(item, ['optionD', 'Đáp án D', 'Phương án D', 'Lựa chọn D', 'D']) || '').trim(),
      ] as [string, string, string, string];
      if (opts.some((o) => !o)) {
        errors.push(`Dòng ${rowNum}: Thiếu phương án A/B/C/D.`);
        return;
      }
      const corrRaw = pickField(item, [
        'correctOption',
        'Đáp án đúng',
        'Đáp án',
        'Đúng',
        'Kết quả đúng',
        'Correct',
      ]);
      const correctIndex = parseCorrectOptionIndex(corrRaw, opts);
      if (correctIndex === undefined) {
        errors.push(`Dòng ${rowNum}: Đáp án đúng "${String(corrRaw || '')}" phải là A, B, C hoặc D.`);
        return;
      }

      const rawId = String(pickField(item, ['id', 'Mã câu hỏi', 'Mã', 'ID']) || '').trim();
      let qId = rawId || `q-imp-${crypto.randomBytes(4).toString('hex')}`;
      const existingRow = db
        .prepare(`SELECT id, is_active FROM questions WHERE id = ?`)
        .get(qId) as { id: string; is_active: number } | undefined;

      if (seenIds.has(qId)) {
        errors.push(`Dòng ${rowNum}: Trùng Mã câu hỏi (${qId}) trong tệp.`);
        return;
      }
      if (existingRow) {
        if (existingRow.is_active === 1) {
          errors.push(`Dòng ${rowNum}: Mã câu hỏi (${qId}) đã tồn tại trong ngân hàng.`);
          return;
        }
        // Archived question from cleared session: assign fresh non-colliding ID
        qId = `${qId}-${crypto.randomBytes(2).toString('hex')}`;
      }
      seenIds.add(qId);

      const rawTopic = String(
        pickField(item, ['topic', 'Chủ đề', 'Chuyên đề', 'Bài học', 'Nội dung kiến thức']) || 'Tổng hợp'
      ).trim();
      const rawDiff = pickField(item, ['difficulty', 'Mức độ', 'Độ khó', 'Mức']);
      const rawExp = String(
        pickField(item, ['explanation', 'Giải thích', 'Lời giải', 'Gợi ý', 'Hướng dẫn']) ||
          'Ôn tập kiến thức bài học.'
      ).trim();

      validItems.push({
        id: qId,
        islandId,
        topic: rawTopic || 'Tổng hợp',
        difficulty: normalizeDifficultyInput(rawDiff),
        prompt,
        explanation: rawExp || 'Ôn tập kiến thức bài học.',
        options: opts,
        correctIndex,
      });
    });

    if (errors.length > 0) {
      res.status(400).json({ error: errors.slice(0, 5).join(' '), details: errors });
      return;
    }

    setAppSetting('questions_cleared', '1');
    const insQ = db.prepare(
      `INSERT INTO questions (id, island_id, topic, difficulty, prompt, explanation, is_active) VALUES (?, ?, ?, ?, ?, ?, 1)`
    );
    const insOpt = db.prepare(
      `INSERT INTO question_options (id, question_id, option_index, content, is_correct) VALUES (?, ?, ?, ?, ?)`
    );

    db.exec('BEGIN IMMEDIATE');
    try {
      for (const v of validItems) {
        insQ.run(v.id, v.islandId, v.topic, v.difficulty, v.prompt, v.explanation);
        v.options.forEach((opt, i) => {
          insOpt.run(`${v.id}-opt-${i}`, v.id, i, opt, i === v.correctIndex ? 1 : 0);
        });
      }
      db.exec('COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }

    writeAuditLog('teacher', req.principalId!, 'IMPORT_QUESTIONS', 'question', null, `imported=${validItems.length}`);
    res.status(201).json({ importedCount: validItems.length });
  });

  // Certificates management for Teacher
  app.get('/api/teacher/certificates', teacherGuard, (_req, res) => {
    const rows = db
      .prepare(
        `SELECT c.id, c.student_id, s.full_name as student_name, s.class_name,
                c.cert_type, c.island_id, i.title as island_title, c.title,
                c.total_score, c.first_try_correct, c.second_try_correct, c.total_correct,
                c.islands_completed, c.certificate_code, c.teacher_signature, c.issued_at
         FROM certificates c
         JOIN students s ON s.id = c.student_id
         LEFT JOIN islands i ON i.id = c.island_id
         ORDER BY c.issued_at DESC`
      )
      .all() as Array<{
      id: string;
      student_id: string;
      student_name: string;
      class_name: string;
      cert_type: 'island' | 'grand';
      island_id: IslandId | null;
      island_title: string | null;
      title: string;
      total_score: number;
      first_try_correct: number;
      second_try_correct: number;
      total_correct: number;
      islands_completed: number;
      certificate_code: string;
      teacher_signature: string;
      issued_at: string;
    }>;

    res.json({
      certificates: rows.map((r) => ({
        id: r.id,
        studentId: r.student_id,
        studentName: r.student_name,
        className: r.class_name,
        certType: r.cert_type,
        islandId: r.island_id,
        islandTitle: r.island_title ?? undefined,
        title: r.title,
        totalScore: r.total_score,
        firstTryCorrect: r.first_try_correct,
        secondTryCorrect: r.second_try_correct,
        totalCorrect: r.total_correct,
        islandsCompleted: r.islands_completed,
        certificateCode: r.certificate_code,
        teacherSignature: r.teacher_signature,
        issuedAt: r.issued_at,
      })),
    });
  });

  // Audit logs & Data Backup
  app.get('/api/teacher/audit-logs', teacherGuard, (_req, res) => {
    const rows = db
      .prepare(`SELECT * FROM audit_logs ORDER BY id DESC LIMIT 50`)
      .all() as Array<{
      id: number;
      actor_type: string;
      actor_id: string;
      action: string;
      target_type: string | null;
      target_id: string | null;
      details: string | null;
      created_at: string;
    }>;
    const logs: AuditLogEntry[] = rows.map((r) => ({
      id: r.id,
      actorType: r.actor_type,
      actorId: r.actor_id,
      action: r.action,
      targetType: r.target_type,
      targetId: r.target_id,
      details: r.details,
      createdAt: r.created_at,
    }));
    res.json({ logs });
  });

  app.get('/api/teacher/backup', teacherGuard, (req: AuthRequest, res) => {
    const backup = {
      exportedAt: new Date().toISOString(),
      app_settings: db.prepare(`SELECT * FROM app_settings`).all(),
      teachers: db.prepare(`SELECT id, username, display_name, role, created_at FROM teachers`).all(),
      classes: db.prepare(`SELECT * FROM classes`).all(),
      students: db.prepare(`SELECT * FROM students`).all(),
      questions: db.prepare(`SELECT * FROM questions`).all(),
      question_options: db.prepare(`SELECT * FROM question_options`).all(),
      island_progress: db.prepare(`SELECT * FROM island_progress`).all(),
      certificates: db.prepare(`SELECT * FROM certificates`).all(),
    };
    writeAuditLog('teacher', req.principalId!, 'EXPORT_BACKUP');
    res.json(backup);
  });

  // JSON syntax error & API error guard
  app.use((err: Error & { status?: number }, req: Request, res: Response, next: NextFunction) => {
    if (err && err.status === 400 && 'body' in err) {
      res.status(400).json({ error: 'Dữ liệu JSON gửi lên không hợp lệ.' });
      return;
    }
    if (req.path.startsWith('/api')) {
      console.error('API Error:', err);
      res.status(err.status && err.status >= 400 ? err.status : 500).json({
        error: err.message || 'Đã xảy ra lỗi xử lý trên máy chủ.',
      });
      return;
    }
    next(err);
  });

  // Vite dev middleware or production static assets
  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: process.env.DISABLE_HMR === 'true' ? false : undefined,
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

  const PORT = Number(process.env.PORT) || 3000;
  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
