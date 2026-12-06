import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { ISLAND_SEEDS, SEED_QUESTIONS } from './seedQuestions.ts';
import type {
  AvatarId,
  CertificateRecord,
  IslandId,
  IslandProgressSummary,
  IslandStatus,
  SchoolSettings,
  StudentProfile,
  TeacherProfile,
} from '../src/types/game.ts';

export const ISLAND_IDS: IslandId[] = ['math', 'science', 'vietnamese', 'history_geo'];
const CODE_ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';

const dataDir = path.resolve(process.cwd(), 'data');
if (!fs.existsSync(dataDir)) {
  fs.mkdirSync(dataDir, { recursive: true });
}

const dbPath = path.join(dataDir, 'knowledge_islands.db');

function openAndMigrateDatabase(): DatabaseSync {
  let instance = new DatabaseSync(dbPath);
  // Check if upgrading from an older pre-spec prototype DB (which lacked 'students' table)
  const hasStudents = instance
    .prepare(`SELECT name FROM sqlite_master WHERE type='table' AND name='students'`)
    .get();
  const hasLegacyUsers = instance
    .prepare(`SELECT name FROM sqlite_master WHERE type='table' AND name='users'`)
    .get();

  if (!hasStudents && hasLegacyUsers) {
    instance.close();
    fs.unlinkSync(dbPath);
    instance = new DatabaseSync(dbPath);
  }

  instance.exec(`PRAGMA foreign_keys = ON;`);

  const migrationPath = path.resolve(process.cwd(), 'migrations', '0001_init.sql');
  const migrationSql = fs.readFileSync(migrationPath, 'utf8');
  instance.exec(migrationSql);

  const sqCols = instance.prepare(`PRAGMA table_info(session_questions)`).all() as Array<{ name: string }>;
  const colNames = new Set(sqCols.map((c) => c.name));
  if (!colNames.has('luck_event')) {
    instance.exec(`ALTER TABLE session_questions ADD COLUMN luck_event TEXT NOT NULL DEFAULT 'normal'`);
  }
  if (!colNames.has('eliminated_option_id')) {
    instance.exec(`ALTER TABLE session_questions ADD COLUMN eliminated_option_id TEXT`);
  }

  return instance;
}

export const db = openAndMigrateDatabase();

export function isCloudflareD1Configured(): boolean {
  return Boolean(
    process.env.CLOUDFLARE_ACCOUNT_ID &&
      process.env.CLOUDFLARE_D1_DATABASE_ID &&
      process.env.CLOUDFLARE_API_TOKEN
  );
}

export function generateStudentAccessCode(length = 7): string {
  const bytes = crypto.randomBytes(length);
  let code = '';
  for (let i = 0; i < length; i++) {
    code += CODE_ALPHABET[bytes[i] % CODE_ALPHABET.length];
  }
  return code;
}

export function hashCode(code: string): string {
  return crypto.createHash('sha256').update(code.trim().toUpperCase()).digest('hex');
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, expectedHex] = parts;
  const actualBuf = crypto.scryptSync(password, salt, 64);
  const expectedBuf = Buffer.from(expectedHex, 'hex');
  if (actualBuf.length !== expectedBuf.length) return false;
  return crypto.timingSafeEqual(actualBuf, expectedBuf);
}

export function hashToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

export function writeAuditLog(
  actorType: 'teacher' | 'student' | 'system',
  actorId: string,
  action: string,
  targetType: string | null = null,
  targetId: string | null = null,
  details: string | null = null
): void {
  db.prepare(
    `INSERT INTO audit_logs (actor_type, actor_id, action, target_type, target_id, details)
     VALUES (?, ?, ?, ?, ?, ?)`
  ).run(actorType, actorId, action, targetType, targetId, details);
}

export function getAppSetting(key: string, fallback = ''): string {
  const row = db.prepare(`SELECT value FROM app_settings WHERE key = ?`).get(key) as
    | { value: string }
    | undefined;
  return row ? row.value : fallback;
}

export function setAppSetting(key: string, value: string): void {
  db.prepare(
    `INSERT INTO app_settings (key, value, updated_at) VALUES (?, ?, CURRENT_TIMESTAMP)
     ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = CURRENT_TIMESTAMP`
  ).run(key, value);
}

export function getSchoolSettings(): SchoolSettings {
  const firstTeacher = db
    .prepare(`SELECT username, display_name FROM teachers ORDER BY created_at ASC LIMIT 1`)
    .get() as { username: string; display_name: string } | undefined;

  return {
    schoolName: getAppSetting('school_name', ''),
    teacherTitle: getAppSetting('teacher_title', 'Giáo viên Chủ nhiệm'),
    teacherDisplayName: firstTeacher?.display_name ?? '',
    rememberedTeacherUsername: firstTeacher?.username ?? '',
  };
}

function seedCoreData(): void {
  // 1. Seed 4 Islands
  const insertIsland = db.prepare(
    `INSERT OR IGNORE INTO islands (id, order_num, title, subject_name, theme_title, mascot_name, certificate_title, description)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
  );
  for (const isl of ISLAND_SEEDS) {
    insertIsland.run(
      isl.id,
      isl.orderNum,
      isl.title,
      isl.subjectName,
      isl.themeTitle,
      isl.mascotName,
      isl.certificateTitle,
      isl.description
    );
  }

  // 2. Seed default primary school classes if empty
  const classCount = (db.prepare(`SELECT COUNT(*) as cnt FROM classes`).get() as { cnt: number }).cnt;
  if (classCount === 0) {
    const insertClass = db.prepare(
      `INSERT INTO classes (id, name, grade_level, school_year) VALUES (?, ?, ?, '2025-2026')`
    );
    insertClass.run('cls-5a', '5A', 'Khối 5');
    insertClass.run('cls-5b', '5B', 'Khối 5');
    insertClass.run('cls-4a', '4A', 'Khối 4');
  }

  // 3. Seed curriculum questions (50 per island / 200 total) when not intentionally cleared by teacher
  const qCount = (db.prepare(`SELECT COUNT(*) as cnt FROM questions`).get() as { cnt: number }).cnt;
  const clearedFlag = getAppSetting('questions_cleared', '0');
  const v2Applied = getAppSetting('seed_v2_50_applied', '0');
  if (clearedFlag !== '1' && (qCount === 0 || v2Applied !== '1')) {
    const insertQ = db.prepare(
      `INSERT OR IGNORE INTO questions (id, island_id, topic, difficulty, prompt, image_url, explanation, is_active)
       VALUES (?, ?, ?, ?, ?, NULL, ?, 1)`
    );
    const insertOpt = db.prepare(
      `INSERT OR IGNORE INTO question_options (id, question_id, option_index, content, is_correct)
       VALUES (?, ?, ?, ?, ?)`
    );

    for (const q of SEED_QUESTIONS) {
      insertQ.run(q.id, q.islandId, q.topic, q.difficulty, q.prompt, q.explanation);
      q.options.forEach((optText, idx) => {
        insertOpt.run(`${q.id}-opt-${idx}`, q.id, idx, optText, idx === q.correctIndex ? 1 : 0);
      });
    }
    setAppSetting('seed_v2_50_applied', '1');
  }
}

seedCoreData();

export function ensureStudentIslandProgress(studentId: string): void {
  const stmt = db.prepare(
    `INSERT OR IGNORE INTO island_progress (student_id, island_id, status, best_score, best_correct, attempts_count)
     VALUES (?, ?, 'not_started', 0, 0, 0)`
  );
  for (const islandId of ISLAND_IDS) {
    stmt.run(studentId, islandId);
  }
}

export function getStudentById(studentId: string): StudentProfile | null {
  const row = db
    .prepare(
      `SELECT id, full_name, class_id, class_name, avatar_id, is_active
       FROM students WHERE id = ?`
    )
    .get(studentId) as
    | {
        id: string;
        full_name: string;
        class_id: string;
        class_name: string;
        avatar_id: AvatarId;
        is_active: number;
      }
    | undefined;

  if (!row) return null;
  return {
    id: row.id,
    fullName: row.full_name,
    classId: row.class_id,
    className: row.class_name,
    avatarId: row.avatar_id,
    isActive: row.is_active === 1,
  };
}

export function getTeacherById(teacherId: string): TeacherProfile | null {
  const row = db
    .prepare(`SELECT id, username, display_name, role FROM teachers WHERE id = ?`)
    .get(teacherId) as { id: string; username: string; display_name: string; role: string } | undefined;
  if (!row) return null;
  return {
    id: row.id,
    username: row.username,
    displayName: row.display_name,
    role: row.role,
  };
}

export function getStudentProgressMap(studentId: string): Record<IslandId, IslandProgressSummary> {
  ensureStudentIslandProgress(studentId);
  const rows = db
    .prepare(
      `SELECT island_id, status, best_score, best_correct, attempts_count, last_session_id, updated_at
       FROM island_progress WHERE student_id = ?`
    )
    .all(studentId) as Array<{
    island_id: IslandId;
    status: IslandStatus;
    best_score: number;
    best_correct: number;
    attempts_count: number;
    last_session_id: string | null;
    updated_at: string;
  }>;

  const map = {} as Record<IslandId, IslandProgressSummary>;
  for (const r of rows) {
    map[r.island_id] = {
      islandId: r.island_id,
      status: r.status,
      bestScore: r.best_score,
      bestCorrect: r.best_correct,
      attemptsCount: r.attempts_count,
      lastSessionId: r.last_session_id,
      updatedAt: r.updated_at,
    };
  }
  return map;
}

export function getStudentCertificates(studentId: string): CertificateRecord[] {
  const rows = db
    .prepare(
      `SELECT c.id, c.student_id, s.full_name as student_name, s.class_name,
              c.cert_type, c.island_id, i.title as island_title, c.title,
              c.total_score, c.first_try_correct, c.second_try_correct, c.total_correct,
              c.islands_completed, c.certificate_code, c.teacher_signature, c.issued_at
       FROM certificates c
       JOIN students s ON s.id = c.student_id
       LEFT JOIN islands i ON i.id = c.island_id
       WHERE c.student_id = ?
       ORDER BY c.issued_at ASC`
    )
    .all(studentId) as Array<{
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

  return rows.map((r) => ({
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
  }));
}

export function createLoginSession(
  principalType: 'student' | 'teacher',
  principalId: string,
  deviceLabel: string,
  ipAddress: string
): string {
  const rawToken = crypto.randomBytes(32).toString('hex');
  const tokenHash = hashToken(rawToken);
  const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();
  db.prepare(
    `INSERT INTO login_sessions (token_hash, principal_type, principal_id, device_label, ip_address, is_revoked, expires_at)
     VALUES (?, ?, ?, ?, ?, 0, ?)`
  ).run(tokenHash, principalType, principalId, deviceLabel.slice(0, 80), ipAddress.slice(0, 64), expiresAt);
  return rawToken;
}

export function validateLoginToken(
  rawToken: string
): { principalType: 'student' | 'teacher'; principalId: string } | null {
  const tokenHash = hashToken(rawToken);
  const row = db
    .prepare(
      `SELECT principal_type, principal_id, is_revoked, expires_at
       FROM login_sessions WHERE token_hash = ?`
    )
    .get(tokenHash) as
    | {
        principal_type: 'student' | 'teacher';
        principal_id: string;
        is_revoked: number;
        expires_at: string;
      }
    | undefined;

  if (!row || row.is_revoked === 1) return null;
  if (new Date(row.expires_at).getTime() < Date.now()) {
    db.prepare(`DELETE FROM login_sessions WHERE token_hash = ?`).run(tokenHash);
    return null;
  }
  return { principalType: row.principal_type, principalId: row.principal_id };
}
