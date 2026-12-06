import { ISLAND_SEEDS, SEED_QUESTIONS } from '../../server/seedQuestions.ts';
import type {
  AdminOverviewStats,
  AdminQuestionRow,
  AdminStudentRow,
  AuditLogEntry,
  AvatarId,
  CertificateRecord,
  ClassInfo,
  DifficultyLevel,
  GameSessionState,
  IslandId,
  IslandProgressSummary,
  IslandStatus,
  LuckEventType,
  SchoolSettings,
} from '../../src/types/game.ts';

const LUCK_DECK: LuckEventType[] = [
  'lucky_star',
  'lucky_star',
  'trap_challenge',
  'trap_challenge',
  'hint_hammer',
  'shield_charm',
  'normal',
  'normal',
  'normal',
  'normal',
];

function computeOption2BPoints(
  luckEvent: LuckEventType,
  attemptNumber: 1 | 2,
  isCorrect: boolean
): number {
  if (!isCorrect) return 0;
  if (attemptNumber === 1) {
    if (luckEvent === 'lucky_star') return 20;
    if (luckEvent === 'trap_challenge') return 15;
    return 10;
  }
  if (luckEvent === 'lucky_star') return 10;
  if (luckEvent === 'trap_challenge' || luckEvent === 'shield_charm') return 8;
  return 5;
}

interface D1PreparedStatement {
  bind(...values: unknown[]): D1PreparedStatement;
  first<T = Record<string, unknown>>(colName?: string): Promise<T | null>;
  all<T = Record<string, unknown>>(): Promise<{ results: T[] }>;
  run(): Promise<{ success: boolean }>;
}

interface D1Database {
  prepare(query: string): D1PreparedStatement;
  batch?<T = Record<string, unknown>>(
    statements: D1PreparedStatement[]
  ): Promise<Array<{ success: boolean; results?: T[] }>>;
}

let isolateSeeded = false;

async function runD1Batch(db: D1Database, stmts: D1PreparedStatement[]): Promise<void> {
  if (stmts.length === 0) return;
  if (typeof db.batch === 'function') {
    for (let i = 0; i < stmts.length; i += 30) {
      await db.batch(stmts.slice(i, i + 30));
    }
    return;
  }
  for (const s of stmts) {
    await s.run();
  }
}

interface Env {
  DB: D1Database;
  TEACHER_ADMIN_PASSWORD?: string;
}

interface PagesContext {
  request: Request;
  env: Env;
}

const VALID_ISLANDS = new Set<IslandId>(['math', 'science', 'vietnamese', 'history_geo']);
const VALID_AVATARS = new Set<AvatarId>(['owl', 'fox', 'cat', 'corgi']);
const VALID_DIFFICULTIES = new Set<DifficultyLevel>(['Nhận biết', 'Thông hiểu', 'Vận dụng']);
const ISLAND_IDS: IslandId[] = ['math', 'science', 'vietnamese', 'history_geo'];
const CODE_ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
const SESSION_COOKIE_NAME = 'dao_tri_thuc_sid';

function json(data: unknown, status = 200, extraHeaders?: Record<string, string>): Response {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json; charset=utf-8',
    ...(extraHeaders ?? {}),
  };
  return new Response(JSON.stringify(data), {
    status,
    headers,
  });
}

function buildCookieHeader(request: Request, rawToken: string, maxAgeSeconds: number): string {
  const url = new URL(request.url);
  const isHttps = url.protocol === 'https:' || request.headers.get('x-forwarded-proto') === 'https';
  const attrs = [
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(rawToken)}`,
    'Path=/',
    'HttpOnly',
    `Max-Age=${maxAgeSeconds}`,
    isHttps ? 'SameSite=None; Secure' : 'SameSite=Lax',
  ];
  return attrs.join('; ');
}

function extractRawTokenD1(request: Request): string | null {
  const auth = request.headers.get('Authorization');
  if (auth && auth.startsWith('Bearer ')) {
    const t = auth.slice('Bearer '.length).trim();
    if (t) return t;
  }
  const cookieHeader = request.headers.get('Cookie');
  if (!cookieHeader) return null;
  for (const part of cookieHeader.split(';')) {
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
  const prefixMatch = upper.match(/^(?:ĐÁP ÁN|DAP AN|PHƯƠNG ÁN|PHUONG AN|CÂU|CAU)?\s*([ABCD])(?:[.):\-\s]|$)/);
  if (prefixMatch && directMap[prefixMatch[1]] !== undefined) {
    return directMap[prefixMatch[1]];
  }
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
  const lowerMap = new Map(Object.keys(item).map((k) => [k.trim().toLowerCase(), item[k]]));
  for (const k of keys) {
    const hit = lowerMap.get(k.toLowerCase());
    if (hit !== undefined && hit !== null && String(hit).trim() !== '') {
      return hit;
    }
  }
  return '';
}

function toHex(buf: ArrayBuffer | Uint8Array): string {
  const bytes = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function fromHex(hex: string): Uint8Array {
  const out = new Uint8Array(hex.length / 2);
  for (let i = 0; i < out.length; i++) {
    out[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

function constantTimeEqual(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a[i] ^ b[i];
  return diff === 0;
}

async function sha256Hex(value: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value));
  return toHex(digest);
}

async function hashPassword(password: string): Promise<string> {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, [
    'deriveBits',
  ]);
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', salt, iterations: 100000, hash: 'SHA-256' },
    key,
    256
  );
  return `${toHex(salt)}:${toHex(bits)}`;
}

async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const parts = stored.split(':');
  if (parts.length !== 2) return false;
  const salt = fromHex(parts[0]);
  const expected = fromHex(parts[1]);
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, [
    'deriveBits',
  ]);
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', salt: salt as unknown as BufferSource, iterations: 100000, hash: 'SHA-256' },
    key,
    256
  );
  return constantTimeEqual(new Uint8Array(bits), expected);
}

function generateStudentCode(length = 7): string {
  const bytes = crypto.getRandomValues(new Uint8Array(length));
  let code = '';
  for (let i = 0; i < length; i++) {
    code += CODE_ALPHABET[bytes[i] % CODE_ALPHABET.length];
  }
  return code;
}

function shuffleWeb<T>(items: T[]): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const r = new Uint32Array(1);
    crypto.getRandomValues(r);
    const j = r[0] % (i + 1);
    const tmp = arr[i];
    arr[i] = arr[j];
    arr[j] = tmp;
  }
  return arr;
}

async function writeAudit(
  db: D1Database,
  actorType: 'teacher' | 'student' | 'system',
  actorId: string,
  action: string,
  targetType: string | null = null,
  targetId: string | null = null,
  details: string | null = null
): Promise<void> {
  await db
    .prepare(
      `INSERT INTO audit_logs (actor_type, actor_id, action, target_type, target_id, details)
       VALUES (?, ?, ?, ?, ?, ?)`
    )
    .bind(actorType, actorId, action, targetType, targetId, details)
    .run();
}

async function getAppSettingD1(db: D1Database, key: string, fallback = ''): Promise<string> {
  const row = await db
    .prepare(`SELECT value FROM app_settings WHERE key = ?`)
    .bind(key)
    .first<{ value: string }>();
  return row ? row.value : fallback;
}

async function setAppSettingD1(db: D1Database, key: string, value: string): Promise<void> {
  await db
    .prepare(
      `INSERT INTO app_settings (key, value, updated_at) VALUES (?, ?, CURRENT_TIMESTAMP)
       ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = CURRENT_TIMESTAMP`
    )
    .bind(key, value)
    .run();
}

async function getSchoolSettingsD1(db: D1Database): Promise<SchoolSettings> {
  const firstTeacher = await db
    .prepare(`SELECT username, display_name FROM teachers ORDER BY created_at ASC LIMIT 1`)
    .first<{ username: string; display_name: string }>();

  return {
    schoolName: await getAppSettingD1(db, 'school_name', ''),
    teacherTitle: await getAppSettingD1(db, 'teacher_title', 'Giáo viên Chủ nhiệm'),
    teacherDisplayName: firstTeacher?.display_name ?? '',
    rememberedTeacherUsername: firstTeacher?.username ?? '',
  };
}

async function ensureSeeded(db: D1Database): Promise<void> {
  if (isolateSeeded) return;

  let state: {
    icnt: number;
    qcnt: number;
    cleared: string | null;
    v2: string | null;
  } | null = null;

  try {
    state = await db
      .prepare(
        `SELECT
           (SELECT COUNT(*) FROM islands) AS icnt,
           (SELECT COUNT(*) FROM questions) AS qcnt,
           (SELECT value FROM app_settings WHERE key = 'questions_cleared') AS cleared,
           (SELECT value FROM app_settings WHERE key = 'seed_v2_50_applied') AS v2`
      )
      .first<{
        icnt: number;
        qcnt: number;
        cleared: string | null;
        v2: string | null;
      }>();
  } catch {
    await db
      .prepare(
        `CREATE TABLE IF NOT EXISTS app_settings (
           key TEXT PRIMARY KEY,
           value TEXT NOT NULL,
           updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
         )`
      )
      .run();
    const icnt = (await db.prepare(`SELECT COUNT(*) as cnt FROM islands`).first<{ cnt: number }>())?.cnt ?? 0;
    const qcnt = (await db.prepare(`SELECT COUNT(*) as cnt FROM questions`).first<{ cnt: number }>())?.cnt ?? 0;
    const cleared = await getAppSettingD1(db, 'questions_cleared', '0');
    const v2 = await getAppSettingD1(db, 'seed_v2_50_applied', '0');
    state = { icnt, qcnt, cleared, v2 };
  }

  const stmts: D1PreparedStatement[] = [];

  if ((state?.icnt ?? 0) === 0) {
    for (const isl of ISLAND_SEEDS) {
      stmts.push(
        db
          .prepare(
            `INSERT OR IGNORE INTO islands (id, order_num, title, subject_name, theme_title, mascot_name, certificate_title, description)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
          )
          .bind(
            isl.id,
            isl.orderNum,
            isl.title,
            isl.subjectName,
            isl.themeTitle,
            isl.mascotName,
            isl.certificateTitle,
            isl.description
          )
      );
    }
    stmts.push(
      db.prepare(`INSERT OR IGNORE INTO classes (id, name, grade_level, school_year) VALUES ('cls-5a', '5A', 'Khối 5', '2025-2026')`),
      db.prepare(`INSERT OR IGNORE INTO classes (id, name, grade_level, school_year) VALUES ('cls-5b', '5B', 'Khối 5', '2025-2026')`),
      db.prepare(`INSERT OR IGNORE INTO classes (id, name, grade_level, school_year) VALUES ('cls-4a', '4A', 'Khối 4', '2025-2026')`)
    );
  }

  const qCount = state?.qcnt ?? 0;
  const clearedFlag = state?.cleared ?? '0';
  const v2Applied = state?.v2 ?? '0';

  if (clearedFlag !== '1' && (qCount === 0 || v2Applied !== '1')) {
    // Batch multi-row INSERTs keeping bound params <= 75 (well below D1's 100-param limit per statement)
    for (let i = 0; i < SEED_QUESTIONS.length; i += 10) {
      const chunk = SEED_QUESTIONS.slice(i, i + 10);
      const placeholders = chunk.map(() => '(?, ?, ?, ?, ?, ?, 1)').join(', ');
      const values: unknown[] = [];
      for (const q of chunk) {
        values.push(q.id, q.islandId, q.topic, q.difficulty, q.prompt, q.explanation);
      }
      stmts.push(
        db
          .prepare(
            `INSERT OR IGNORE INTO questions (id, island_id, topic, difficulty, prompt, explanation, is_active) VALUES ${placeholders}`
          )
          .bind(...values)
      );
    }

    const allOpts: Array<{ id: string; qId: string; idx: number; content: string; isCorrect: number }> = [];
    for (const q of SEED_QUESTIONS) {
      for (let idx = 0; idx < 4; idx++) {
        allOpts.push({
          id: `${q.id}-opt-${idx}`,
          qId: q.id,
          idx,
          content: q.options[idx],
          isCorrect: idx === q.correctIndex ? 1 : 0,
        });
      }
    }
    for (let i = 0; i < allOpts.length; i += 15) {
      const chunk = allOpts.slice(i, i + 15);
      const placeholders = chunk.map(() => '(?, ?, ?, ?, ?)').join(', ');
      const values: unknown[] = [];
      for (const o of chunk) {
        values.push(o.id, o.qId, o.idx, o.content, o.isCorrect);
      }
      stmts.push(
        db
          .prepare(
            `INSERT OR IGNORE INTO question_options (id, question_id, option_index, content, is_correct) VALUES ${placeholders}`
          )
          .bind(...values)
      );
    }

    stmts.push(
      db
        .prepare(
          `INSERT INTO app_settings (key, value, updated_at) VALUES ('seed_v2_50_applied', '1', CURRENT_TIMESTAMP)
           ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = CURRENT_TIMESTAMP`
        )
    );
  }

  if (stmts.length > 0) {
    await runD1Batch(db, stmts);
  }
  isolateSeeded = true;
}

async function getProgressMap(
  db: D1Database,
  studentId: string
): Promise<Record<IslandId, IslandProgressSummary>> {
  for (const id of ISLAND_IDS) {
    await db
      .prepare(
        `INSERT OR IGNORE INTO island_progress (student_id, island_id, status, best_score, best_correct, attempts_count)
         VALUES (?, ?, 'not_started', 0, 0, 0)`
      )
      .bind(studentId, id)
      .run();
  }
  const { results } = await db
    .prepare(`SELECT * FROM island_progress WHERE student_id = ?`)
    .bind(studentId)
    .all<{
      island_id: IslandId;
      status: IslandStatus;
      best_score: number;
      best_correct: number;
      attempts_count: number;
      last_session_id: string | null;
      updated_at: string;
    }>();

  const out = {} as Record<IslandId, IslandProgressSummary>;
  for (const r of results) {
    out[r.island_id] = {
      islandId: r.island_id,
      status: r.status,
      bestScore: r.best_score,
      bestCorrect: r.best_correct,
      attemptsCount: r.attempts_count,
      lastSessionId: r.last_session_id,
      updatedAt: r.updated_at,
    };
  }
  return out;
}

async function getStudentCerts(db: D1Database, studentId: string): Promise<CertificateRecord[]> {
  const { results } = await db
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
    .bind(studentId)
    .all<{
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
    }>();

  return results.map((r) => ({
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

async function buildSessionStateD1(db: D1Database, sessionId: string): Promise<GameSessionState | null> {
  const s = await db
    .prepare(
      `SELECT gs.*, i.title as island_title, i.subject_name
       FROM game_sessions gs
       JOIN islands i ON i.id = gs.island_id
       WHERE gs.id = ?`
    )
    .bind(sessionId)
    .first<{
      id: string;
      student_id: string;
      island_id: IslandId;
      island_title: string;
      subject_name: string;
      status: 'in_progress' | 'completed';
      total_questions: number;
      first_try_correct: number;
      second_try_correct: number;
      wrong_both: number;
      total_correct: number;
      total_score: number;
      passed: number;
      started_at: string;
      completed_at: string | null;
    }>();
  if (!s) return null;

  const { results: sqRows } = await db
    .prepare(
      `SELECT sq.*, q.topic, q.difficulty, q.prompt, q.image_url
       FROM session_questions sq
       JOIN questions q ON q.id = sq.question_id
       WHERE sq.session_id = ?
       ORDER BY sq.question_order ASC`
    )
    .bind(sessionId)
    .all<{
      id: string;
      question_id: string;
      question_order: number;
      attempt_count: number;
      is_resolved: number;
      points_earned: number;
      current_option_order: string;
      luck_event: LuckEventType | null;
      eliminated_option_id: string | null;
      topic: string;
      difficulty: DifficultyLevel;
      prompt: string;
      image_url: string | null;
    }>();

  const optByQuestion = new Map<string, Map<string, { id: string; content: string }>>();
  if (sqRows.length > 0) {
    const qIds = sqRows.map((sq) => sq.question_id);
    const placeholders = qIds.map(() => '?').join(', ');
    const { results: allOpts } = await db
      .prepare(`SELECT id, question_id, content FROM question_options WHERE question_id IN (${placeholders})`)
      .bind(...qIds)
      .all<{ id: string; question_id: string; content: string }>();
    for (const o of allOpts) {
      let map = optByQuestion.get(o.question_id);
      if (!map) {
        map = new Map();
        optByQuestion.set(o.question_id, map);
      }
      map.set(o.id, { id: o.id, content: o.content });
    }
  }

  const questions = sqRows.map((sq) => {
    const optionIds = JSON.parse(sq.current_option_order) as string[];
    const optMap = optByQuestion.get(sq.question_id) ?? new Map();
    return {
      sessionQuestionId: sq.id,
      questionId: sq.question_id,
      order: sq.question_order,
      topic: sq.topic,
      difficulty: sq.difficulty,
      prompt: sq.prompt,
      imageUrl: sq.image_url,
      attemptCount: sq.attempt_count,
      isResolved: sq.is_resolved === 1,
      pointsEarned: sq.points_earned,
      luckEvent: (sq.luck_event || 'normal') as LuckEventType,
      eliminatedOptionId: sq.eliminated_option_id ?? null,
      options: optionIds
        .map((oid) => optMap.get(oid))
        .filter((o): o is { id: string; content: string } => Boolean(o)),
    };
  });

  return {
    sessionId: s.id,
    islandId: s.island_id,
    islandTitle: s.island_title,
    subjectName: s.subject_name,
    status: s.status,
    totalQuestions: s.total_questions,
    firstTryCorrect: s.first_try_correct,
    secondTryCorrect: s.second_try_correct,
    wrongBoth: s.wrong_both,
    totalCorrect: s.total_correct,
    totalScore: s.total_score,
    passed: s.passed === 1,
    startedAt: s.started_at,
    completedAt: s.completed_at,
    questions,
  };
}

async function createSessionToken(
  db: D1Database,
  principalType: 'student' | 'teacher',
  principalId: string,
  deviceLabel = 'Cloudflare Worker'
): Promise<string> {
  const raw = toHex(crypto.getRandomValues(new Uint8Array(32)));
  const tokenHash = await sha256Hex(raw);
  const exp = new Date(Date.now() + 7 * 86400 * 1000).toISOString();
  await db
    .prepare(
      `INSERT INTO login_sessions (token_hash, principal_type, principal_id, device_label, is_revoked, expires_at)
       VALUES (?, ?, ?, ?, 0, ?)`
    )
    .bind(tokenHash, principalType, principalId, deviceLabel.slice(0, 80), exp)
    .run();
  return raw;
}

async function authenticate(
  request: Request,
  db: D1Database,
  expectedRole: 'student' | 'teacher'
): Promise<{ status: number; principalId?: string; error?: string }> {
  const rawToken = extractRawTokenD1(request);
  if (!rawToken) {
    return { status: 401, error: 'Phiên làm việc chưa xác thực. Vui lòng đăng nhập.' };
  }
  const tokenHash = await sha256Hex(rawToken);
  const row = await db
    .prepare(`SELECT principal_type, principal_id, is_revoked, expires_at FROM login_sessions WHERE token_hash = ?`)
    .bind(tokenHash)
    .first<{ principal_type: string; principal_id: string; is_revoked: number; expires_at: string }>();
  if (!row || row.is_revoked === 1) {
    return { status: 401, error: 'Phiên đăng nhập đã hết hạn hoặc bị thu hồi.' };
  }
  if (new Date(row.expires_at).getTime() < Date.now()) {
    await db.prepare(`DELETE FROM login_sessions WHERE token_hash = ?`).bind(tokenHash).run();
    return { status: 401, error: 'Phiên đăng nhập đã hết hạn.' };
  }
  if (row.principal_type !== expectedRole) {
    return { status: 403, error: 'Bạn không có quyền truy cập khu vực này.' };
  }
  return { status: 200, principalId: row.principal_id };
}

export async function onRequest(context: PagesContext): Promise<Response> {
  const { request, env } = context;
  const db = env?.DB;
  if (!db) {
    return json(
      {
        error:
          'Chưa gắn cơ sở dữ liệu Cloudflare D1 (biến binding tên DB). Hãy vào Settings -> Bindings -> Add -> D1 database (Variable name: DB) rồi triển khai lại.',
      },
      503
    );
  }
  try {
    await ensureSeeded(db);

    const url = new URL(request.url);
    const path = url.pathname.replace(/^\/api/, '');
    const method = request.method.toUpperCase();

  if (method === 'GET' && path === '/health') {
    return json({ ok: true, storage: 'cloudflare-d1' });
  }

  if (method === 'GET' && path === '/islands') {
    const { results } = await db
      .prepare(
        `SELECT i.*, COUNT(CASE WHEN q.is_active = 1 THEN 1 END) as active_questions
         FROM islands i
         LEFT JOIN questions q ON q.island_id = i.id
         GROUP BY i.id
         ORDER BY i.order_num ASC`
      )
      .all();
    return json({ islands: results });
  }

  // Boot session + school settings
  if (method === 'GET' && path === '/auth/session') {
    const schoolSettings = await getSchoolSettingsD1(db);
    const rawToken = extractRawTokenD1(request);
    if (!rawToken) return json({ schoolSettings, role: null });

    const tokenHash = await sha256Hex(rawToken);
    const sess = await db
      .prepare(`SELECT principal_type, principal_id, is_revoked, expires_at FROM login_sessions WHERE token_hash = ?`)
      .bind(tokenHash)
      .first<{ principal_type: 'student' | 'teacher'; principal_id: string; is_revoked: number; expires_at: string }>();

    if (!sess || sess.is_revoked === 1 || new Date(sess.expires_at).getTime() < Date.now()) {
      return json({ schoolSettings, role: null }, 200, {
        'Set-Cookie': buildCookieHeader(request, '', 0),
      });
    }

    if (sess.principal_type === 'student') {
      const sRow = await db
        .prepare(`SELECT id, full_name, class_id, class_name, avatar_id, is_active FROM students WHERE id = ?`)
        .bind(sess.principal_id)
        .first<{
          id: string;
          full_name: string;
          class_id: string;
          class_name: string;
          avatar_id: AvatarId;
          is_active: number;
        }>();
      if (!sRow || sRow.is_active !== 1) {
        return json({ schoolSettings, role: null }, 200, {
          'Set-Cookie': buildCookieHeader(request, '', 0),
        });
      }
      const progress = await getProgressMap(db, sRow.id);
      const certificates = await getStudentCerts(db, sRow.id);
      return json({
        schoolSettings,
        role: 'student',
        studentPayload: {
          student: {
            id: sRow.id,
            fullName: sRow.full_name,
            classId: sRow.class_id,
            className: sRow.class_name,
            avatarId: sRow.avatar_id,
            isActive: true,
          },
          progress,
          certificates,
          treasureUnlocked: ISLAND_IDS.every((id) => progress[id]?.status === 'passed'),
        },
      });
    }

    const tRow = await db
      .prepare(`SELECT id, username, display_name, role FROM teachers WHERE id = ?`)
      .bind(sess.principal_id)
      .first<{ id: string; username: string; display_name: string; role: string }>();
    if (!tRow) {
      return json({ schoolSettings, role: null }, 200, {
        'Set-Cookie': buildCookieHeader(request, '', 0),
      });
    }
    return json({
      schoolSettings,
      role: 'teacher',
      teacher: { id: tRow.id, username: tRow.username, displayName: tRow.display_name, role: tRow.role },
    });
  }

  // Student Login
  if (method === 'POST' && path === '/auth/student-login') {
    const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
    const code = String(body.code ?? '').trim().toUpperCase();
    if (code.length < 4 || code.length > 16) {
      return json({ error: 'Vui lòng nhập mã học sinh gồm 6–8 ký tự do giáo viên cấp.' }, 400);
    }
    const row = await db
      .prepare(`SELECT id, full_name, class_id, class_name, avatar_id, is_active FROM students WHERE student_code_hash = ?`)
      .bind(await sha256Hex(code))
      .first<{
        id: string;
        full_name: string;
        class_id: string;
        class_name: string;
        avatar_id: AvatarId;
        is_active: number;
      }>();
    if (!row) return json({ error: 'Mã học sinh chưa đúng.' }, 401);
    if (row.is_active !== 1) return json({ error: 'Mã học sinh đang tạm khóa.' }, 403);

    const token = await createSessionToken(db, 'student', row.id, String(body.deviceLabel || 'Web Browser'));
    const progress = await getProgressMap(db, row.id);
    const certificates = await getStudentCerts(db, row.id);

    return json(
      {
        token,
        student: {
          id: row.id,
          fullName: row.full_name,
          classId: row.class_id,
          className: row.class_name,
          avatarId: row.avatar_id,
          isActive: true,
        },
        progress,
        certificates,
        treasureUnlocked: ISLAND_IDS.every((id) => progress[id]?.status === 'passed'),
      },
      200,
      { 'Set-Cookie': buildCookieHeader(request, token, 7 * 86400) }
    );
  }

  // Quick Trial Student
  if (method === 'POST' && path === '/auth/demo-student') {
    const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
    const fullName = String(body.fullName || 'Nhà Thám Hiểm Nhí').trim().slice(0, 40) || 'Nhà Thám Hiểm Nhí';
    const avatarId: AvatarId = VALID_AVATARS.has(body.avatarId as AvatarId) ? (body.avatarId as AvatarId) : 'owl';
    const id = crypto.randomUUID();
    const code = generateStudentCode(7);
    await db
      .prepare(
        `INSERT INTO students (id, full_name, class_id, class_name, student_code_hash, student_code_display, avatar_id, is_active)
         VALUES (?, ?, 'cls-5a', '5A', ?, ?, ?, 1)`
      )
      .bind(id, fullName, await sha256Hex(code), code, avatarId)
      .run();

    const token = await createSessionToken(db, 'student', id, String(body.deviceLabel || 'Web Browser'));
    const progress = await getProgressMap(db, id);
    return json(
      {
        token,
        issuedDemoCode: code,
        student: { id, fullName, classId: 'cls-5a', className: '5A', avatarId, isActive: true },
        progress,
        certificates: [],
        treasureUnlocked: false,
      },
      201,
      { 'Set-Cookie': buildCookieHeader(request, token, 7 * 86400) }
    );
  }

  if (method === 'POST' && path === '/auth/logout') {
    const rawToken = extractRawTokenD1(request);
    if (rawToken) {
      const tokenHash = await sha256Hex(rawToken);
      await db.prepare(`DELETE FROM login_sessions WHERE token_hash = ?`).bind(tokenHash).run();
    }
    return json({ ok: true }, 200, { 'Set-Cookie': buildCookieHeader(request, '', 0) });
  }

  // Student Profile & Avatar
  if (method === 'GET' && path === '/student/me') {
    const auth = await authenticate(request, db, 'student');
    if (!auth.principalId) return json({ error: auth.error }, auth.status);
    const row = await db
      .prepare(`SELECT id, full_name, class_id, class_name, avatar_id, is_active FROM students WHERE id = ?`)
      .bind(auth.principalId)
      .first<{
        id: string;
        full_name: string;
        class_id: string;
        class_name: string;
        avatar_id: AvatarId;
        is_active: number;
      }>();
    if (!row || row.is_active !== 1) return json({ error: 'Tài khoản học sinh không hợp lệ.' }, 403);
    const progress = await getProgressMap(db, row.id);
    const certificates = await getStudentCerts(db, row.id);
    return json({
      student: {
        id: row.id,
        fullName: row.full_name,
        classId: row.class_id,
        className: row.class_name,
        avatarId: row.avatar_id,
        isActive: true,
      },
      progress,
      certificates,
      treasureUnlocked: ISLAND_IDS.every((id) => progress[id]?.status === 'passed'),
    });
  }

  if (method === 'PATCH' && path === '/student/avatar') {
    const auth = await authenticate(request, db, 'student');
    if (!auth.principalId) return json({ error: auth.error }, auth.status);
    const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
    if (!VALID_AVATARS.has(body.avatarId as AvatarId)) {
      return json({ error: 'Nhân vật Chibi không hợp lệ.' }, 400);
    }
    await db.prepare(`UPDATE students SET avatar_id = ? WHERE id = ?`).bind(body.avatarId, auth.principalId).run();
    const row = await db
      .prepare(`SELECT id, full_name, class_id, class_name, avatar_id, is_active FROM students WHERE id = ?`)
      .bind(auth.principalId)
      .first<{
        id: string;
        full_name: string;
        class_id: string;
        class_name: string;
        avatar_id: AvatarId;
        is_active: number;
      }>();
    return json({
      student: row
        ? {
            id: row.id,
            fullName: row.full_name,
            classId: row.class_id,
            className: row.class_name,
            avatarId: row.avatar_id,
            isActive: row.is_active === 1,
          }
        : null,
    });
  }

  // Start Game Session
  const startMatch = path.match(/^\/game\/islands\/([a-z_]+)\/start$/);
  if (method === 'POST' && startMatch) {
    const auth = await authenticate(request, db, 'student');
    if (!auth.principalId) return json({ error: auth.error }, auth.status);
    const islandId = startMatch[1] as IslandId;
    if (!VALID_ISLANDS.has(islandId)) return json({ error: 'Môn học không hợp lệ.' }, 404);

    const { results: activeQs } = await db
      .prepare(`SELECT id FROM questions WHERE island_id = ? AND is_active = 1`)
      .bind(islandId)
      .all<{ id: string }>();

    if (activeQs.length < 10) {
      return json(
        {
          error: `Ngân hàng câu hỏi môn này hiện có ${activeQs.length}/10 câu đang hoạt động. Giáo viên cần bổ sung đủ tối thiểu 10 câu hỏi trước khi bắt đầu lượt chơi.`,
        },
        400
      );
    }

    const progress = await getProgressMap(db, auth.principalId);
    const prevProg = progress[islandId];
    const prevSet = new Set<string>();
    if (prevProg?.lastSessionId) {
      const { results: prevQs } = await db
        .prepare(`SELECT question_id FROM session_questions WHERE session_id = ?`)
        .bind(prevProg.lastSessionId)
        .all<{ question_id: string }>();
      prevQs.forEach((p) => prevSet.add(p.question_id));
    }

    const freshPool = shuffleWeb(activeQs.filter((q) => !prevSet.has(q.id)));
    const repeatPool = shuffleWeb(activeQs.filter((q) => prevSet.has(q.id)));
    const picked10 = shuffleWeb([...freshPool, ...repeatPool].slice(0, 10));

    const sessionId = crypto.randomUUID();
    await db
      .prepare(`INSERT INTO game_sessions (id, student_id, island_id, status, total_questions) VALUES (?, ?, ?, 'in_progress', 10)`)
      .bind(sessionId, auth.principalId, islandId)
      .run();

    const shuffledLuck = shuffleWeb(LUCK_DECK);

    const qIds10 = picked10.map((q) => q.id);
    const placeholders10 = qIds10.map(() => '?').join(', ');
    const { results: allPickedOpts } = await db
      .prepare(`SELECT id, question_id, is_correct FROM question_options WHERE question_id IN (${placeholders10})`)
      .bind(...qIds10)
      .all<{ id: string; question_id: string; is_correct: number }>();
    const optsByQ = new Map<string, Array<{ id: string; is_correct: number }>>();
    for (const o of allPickedOpts) {
      const list = optsByQ.get(o.question_id) ?? [];
      list.push({ id: o.id, is_correct: o.is_correct });
      optsByQ.set(o.question_id, list);
    }

    const sqStmts: D1PreparedStatement[] = [];
    for (let i = 0; i < picked10.length; i++) {
      const q = picked10[i];
      const opts = optsByQ.get(q.id) ?? [];
      const shuffledIds = shuffleWeb(opts.map((o) => o.id));
      const luckEvent = shuffledLuck[i] ?? 'normal';
      let eliminatedOptionId: string | null = null;
      if (luckEvent === 'hint_hammer') {
        const wrongOpts = shuffleWeb(opts.filter((o) => o.is_correct !== 1));
        eliminatedOptionId = wrongOpts[0]?.id ?? null;
      }
      sqStmts.push(
        db
          .prepare(
            `INSERT INTO session_questions (id, session_id, question_id, question_order, attempt_count, is_resolved, points_earned, current_option_order, luck_event, eliminated_option_id)
             VALUES (?, ?, ?, ?, 0, 0, 0, ?, ?, ?)`
          )
          .bind(crypto.randomUUID(), sessionId, q.id, i + 1, JSON.stringify(shuffledIds), luckEvent, eliminatedOptionId)
      );
    }
    await runD1Batch(db, sqStmts);

    if (prevProg?.status === 'not_started') {
      await db
        .prepare(
          `UPDATE island_progress SET status = 'in_progress', last_session_id = ?, updated_at = CURRENT_TIMESTAMP WHERE student_id = ? AND island_id = ?`
        )
        .bind(sessionId, auth.principalId, islandId)
        .run();
    } else {
      await db
        .prepare(
          `UPDATE island_progress SET last_session_id = ?, updated_at = CURRENT_TIMESTAMP WHERE student_id = ? AND island_id = ?`
        )
        .bind(sessionId, auth.principalId, islandId)
        .run();
    }

    return json({ session: await buildSessionStateD1(db, sessionId) }, 201);
  }

  // Get Session
  const getSessMatch = path.match(/^\/game\/sessions\/([^/]+)$/);
  if (method === 'GET' && getSessMatch) {
    const auth = await authenticate(request, db, 'student');
    if (!auth.principalId) return json({ error: auth.error }, auth.status);
    const sessionId = decodeURIComponent(getSessMatch[1]);
    const owner = await db
      .prepare(`SELECT student_id FROM game_sessions WHERE id = ?`)
      .bind(sessionId)
      .first<{ student_id: string }>();
    if (!owner || owner.student_id !== auth.principalId) return json({ error: 'Không tìm thấy lượt chơi.' }, 404);
    return json({ session: await buildSessionStateD1(db, sessionId) });
  }

  // Submit Answer
  const ansMatch = path.match(/^\/game\/sessions\/([^/]+)\/answer$/);
  if (method === 'POST' && ansMatch) {
    const auth = await authenticate(request, db, 'student');
    if (!auth.principalId) return json({ error: auth.error }, auth.status);
    const sessionId = decodeURIComponent(ansMatch[1]);
    const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
    const sessionQuestionId = String(body.sessionQuestionId ?? '');
    const selectedOptionId = String(body.selectedOptionId ?? '');
    if (!sessionQuestionId || !selectedOptionId) {
      return json({ error: 'Thiếu thông tin câu trả lời.' }, 400);
    }

    const sessionRow = await db
      .prepare(`SELECT id, student_id, status FROM game_sessions WHERE id = ?`)
      .bind(sessionId)
      .first<{ id: string; student_id: string; status: string }>();
    if (!sessionRow || sessionRow.student_id !== auth.principalId) return json({ error: 'Không tìm thấy lượt chơi hợp lệ.' }, 404);
    if (sessionRow.status !== 'in_progress') return json({ error: 'Lượt chơi này đã kết thúc.' }, 400);

    const sq = await db
      .prepare(
        `SELECT sq.*, q.explanation FROM session_questions sq JOIN questions q ON q.id = sq.question_id WHERE sq.id = ? AND sq.session_id = ?`
      )
      .bind(sessionQuestionId, sessionId)
      .first<{
        id: string;
        question_id: string;
        attempt_count: number;
        is_resolved: number;
        luck_event: LuckEventType | null;
        explanation: string;
      }>();
    if (!sq) return json({ error: 'Không tìm thấy câu hỏi trong lượt chơi.' }, 404);
    if (sq.is_resolved === 1 || sq.attempt_count >= 2) {
      return json({ error: 'Câu hỏi này đã hoàn tất, không thể trả lời thêm.' }, 409);
    }

    const { results: allOpts } = await db
      .prepare(`SELECT id, content, is_correct FROM question_options WHERE question_id = ? ORDER BY option_index ASC`)
      .bind(sq.question_id)
      .all<{ id: string; content: string; is_correct: number }>();

    const picked = allOpts.find((o) => o.id === selectedOptionId);
    const correctOpt = allOpts.find((o) => o.is_correct === 1);
    if (!picked || !correctOpt) return json({ error: 'Phương án lựa chọn không hợp lệ.' }, 400);

    const luckEvent = (sq.luck_event || 'normal') as LuckEventType;
    const attemptNumber = (sq.attempt_count + 1) as 1 | 2;
    const isCorrect = picked.is_correct === 1;

    const existingAttempt = await db
      .prepare(`SELECT id FROM answers WHERE session_question_id = ? AND attempt_number = ?`)
      .bind(sq.id, attemptNumber)
      .first();
    if (existingAttempt) return json({ error: 'Lần trả lời này đã được ghi nhận.' }, 409);

    if (attemptNumber === 1) {
      if (isCorrect) {
        const pts = computeOption2BPoints(luckEvent, 1, true);
        await db
          .prepare(
            `INSERT INTO answers (session_id, session_question_id, student_id, question_id, attempt_number, selected_option_id, is_correct, points_awarded)
             VALUES (?, ?, ?, ?, 1, ?, 1, ?)`
          )
          .bind(sessionId, sq.id, auth.principalId, sq.question_id, selectedOptionId, pts)
          .run();
        await db
          .prepare(`UPDATE session_questions SET attempt_count = 1, is_resolved = 1, points_earned = ? WHERE id = ?`)
          .bind(pts, sq.id)
          .run();
        await db
          .prepare(
            `UPDATE game_sessions SET first_try_correct = first_try_correct + 1, total_correct = total_correct + 1, total_score = total_score + ? WHERE id = ?`
          )
          .bind(pts, sessionId)
          .run();
        const updated = await db
          .prepare(`SELECT total_score, total_correct FROM game_sessions WHERE id = ?`)
          .bind(sessionId)
          .first<{ total_score: number; total_correct: number }>();
        return json({
          sessionQuestionId: sq.id,
          attemptNumber: 1,
          isCorrect: true,
          pointsAwarded: pts,
          luckEvent,
          isResolved: true,
          needsSecondAttempt: false,
          correctOptionId: correctOpt.id,
          explanation: sq.explanation,
          runningScore: updated?.total_score ?? pts,
          runningCorrect: updated?.total_correct ?? 1,
        });
      }

      await db
        .prepare(
          `INSERT INTO answers (session_id, session_question_id, student_id, question_id, attempt_number, selected_option_id, is_correct, points_awarded)
           VALUES (?, ?, ?, ?, 1, ?, 0, 0)`
        )
        .bind(sessionId, sq.id, auth.principalId, sq.question_id, selectedOptionId)
        .run();
      const reshuffled = shuffleWeb(allOpts);
      await db
        .prepare(`UPDATE session_questions SET attempt_count = 1, is_resolved = 0, current_option_order = ? WHERE id = ?`)
        .bind(JSON.stringify(reshuffled.map((o) => o.id)), sq.id)
        .run();
      const updated = await db
        .prepare(`SELECT total_score, total_correct FROM game_sessions WHERE id = ?`)
        .bind(sessionId)
        .first<{ total_score: number; total_correct: number }>();
      return json({
        sessionQuestionId: sq.id,
        attemptNumber: 1,
        isCorrect: false,
        pointsAwarded: 0,
        luckEvent,
        isResolved: false,
        needsSecondAttempt: true,
        reshuffledOptions: reshuffled.map((o) => ({ id: o.id, content: o.content })),
        runningScore: updated?.total_score ?? 0,
        runningCorrect: updated?.total_correct ?? 0,
      });
    }

    // Attempt 2
    const pts = computeOption2BPoints(luckEvent, 2, isCorrect);
    await db
      .prepare(
        `INSERT INTO answers (session_id, session_question_id, student_id, question_id, attempt_number, selected_option_id, is_correct, points_awarded)
         VALUES (?, ?, ?, ?, 2, ?, ?, ?)`
      )
      .bind(sessionId, sq.id, auth.principalId, sq.question_id, selectedOptionId, isCorrect ? 1 : 0, pts)
      .run();
    await db
      .prepare(`UPDATE session_questions SET attempt_count = 2, is_resolved = 1, points_earned = ? WHERE id = ?`)
      .bind(pts, sq.id)
      .run();
    if (isCorrect) {
      await db
        .prepare(
          `UPDATE game_sessions SET second_try_correct = second_try_correct + 1, total_correct = total_correct + 1, total_score = total_score + ? WHERE id = ?`
        )
        .bind(pts, sessionId)
        .run();
    } else {
      await db.prepare(`UPDATE game_sessions SET wrong_both = wrong_both + 1 WHERE id = ?`).bind(sessionId).run();
    }
    const updated = await db
      .prepare(`SELECT total_score, total_correct FROM game_sessions WHERE id = ?`)
      .bind(sessionId)
      .first<{ total_score: number; total_correct: number }>();
    return json({
      sessionQuestionId: sq.id,
      attemptNumber: 2,
      isCorrect,
      pointsAwarded: pts,
      luckEvent,
      isResolved: true,
      needsSecondAttempt: false,
      correctOptionId: correctOpt.id,
      explanation: sq.explanation,
      runningScore: updated?.total_score ?? 0,
      runningCorrect: updated?.total_correct ?? 0,
    });
  }

  // Finish Session
  const finishMatch = path.match(/^\/game\/sessions\/([^/]+)\/finish$/);
  if (method === 'POST' && finishMatch) {
    const auth = await authenticate(request, db, 'student');
    if (!auth.principalId) return json({ error: auth.error }, auth.status);
    const sessionId = decodeURIComponent(finishMatch[1]);
    const sessionRow = await db
      .prepare(`SELECT * FROM game_sessions WHERE id = ?`)
      .bind(sessionId)
      .first<{
        id: string;
        student_id: string;
        island_id: IslandId;
        status: string;
        first_try_correct: number;
        second_try_correct: number;
        wrong_both: number;
        total_correct: number;
        total_score: number;
      }>();
    if (!sessionRow || sessionRow.student_id !== auth.principalId) return json({ error: 'Không tìm thấy lượt chơi.' }, 404);

    const unresolved = await db
      .prepare(`SELECT COUNT(*) as cnt FROM session_questions WHERE session_id = ? AND is_resolved = 0`)
      .bind(sessionId)
      .first<{ cnt: number }>();
    if ((unresolved?.cnt ?? 0) > 0 && sessionRow.status === 'in_progress') {
      return json({ error: `Còn ${unresolved?.cnt} câu hỏi chưa hoàn thành trong lượt chơi.` }, 400);
    }

    const passed = sessionRow.total_correct >= 5;
    if (sessionRow.status === 'in_progress') {
      await db
        .prepare(`UPDATE game_sessions SET status = 'completed', passed = ?, completed_at = CURRENT_TIMESTAMP WHERE id = ?`)
        .bind(passed ? 1 : 0, sessionId)
        .run();

      const progressMap = await getProgressMap(db, auth.principalId);
      const prevProg = progressMap[sessionRow.island_id];
      const nextStatus = prevProg?.status === 'passed' || passed ? 'passed' : 'in_progress';
      const nextBestScore = Math.max(prevProg?.bestScore ?? 0, sessionRow.total_score);
      const nextBestCorrect = Math.max(prevProg?.bestCorrect ?? 0, sessionRow.total_correct);

      await db
        .prepare(
          `UPDATE island_progress SET status = ?, best_score = ?, best_correct = ?, attempts_count = attempts_count + 1, last_session_id = ?, updated_at = CURRENT_TIMESTAMP
           WHERE student_id = ? AND island_id = ?`
        )
        .bind(nextStatus, nextBestScore, nextBestCorrect, sessionId, auth.principalId, sessionRow.island_id)
        .run();
    }

    if (passed) {
      const islMeta = ISLAND_SEEDS.find((i) => i.id === sessionRow.island_id)!;
      const existingCert = await db
        .prepare(`SELECT id, total_score FROM certificates WHERE student_id = ? AND cert_type = 'island' AND island_id = ?`)
        .bind(auth.principalId, sessionRow.island_id)
        .first<{ id: string; total_score: number }>();
      if (!existingCert) {
        const certId = crypto.randomUUID();
        const certCode = `DAO-${sessionRow.island_id.slice(0, 3).toUpperCase()}-${toHex(crypto.getRandomValues(new Uint8Array(3))).toUpperCase()}`;
        const settings = await getSchoolSettingsD1(db);
        const sig = settings.teacherDisplayName || settings.teacherTitle || 'Giáo viên Chủ nhiệm';
        await db
          .prepare(
            `INSERT INTO certificates (id, student_id, cert_type, island_id, title, total_score, first_try_correct, second_try_correct, total_correct, islands_completed, certificate_code, teacher_signature)
             VALUES (?, ?, 'island', ?, ?, ?, ?, ?, ?, 1, ?, ?)`
          )
          .bind(
            certId,
            auth.principalId,
            sessionRow.island_id,
            islMeta.certificateTitle,
            sessionRow.total_score,
            sessionRow.first_try_correct,
            sessionRow.second_try_correct,
            sessionRow.total_correct,
            certCode,
            sig
          )
          .run();
      } else if (sessionRow.total_score > existingCert.total_score) {
        await db
          .prepare(
            `UPDATE certificates SET total_score = ?, first_try_correct = ?, second_try_correct = ?, total_correct = ?, issued_at = CURRENT_TIMESTAMP WHERE id = ?`
          )
          .bind(
            sessionRow.total_score,
            sessionRow.first_try_correct,
            sessionRow.second_try_correct,
            sessionRow.total_correct,
            existingCert.id
          )
          .run();
      }
    }

    const progress = await getProgressMap(db, auth.principalId);
    const allPassed = ISLAND_IDS.every((id) => progress[id]?.status === 'passed');
    if (allPassed) {
      const grandRow = await db
        .prepare(`SELECT id, total_score FROM certificates WHERE student_id = ? AND cert_type = 'grand'`)
        .bind(auth.principalId)
        .first<{ id: string; total_score: number }>();
      const sumScore = ISLAND_IDS.reduce((acc, id) => acc + (progress[id]?.bestScore ?? 0), 0);
      const sumCorrect = ISLAND_IDS.reduce((acc, id) => acc + (progress[id]?.bestCorrect ?? 0), 0);
      if (grandRow && sumScore > grandRow.total_score) {
        await db
          .prepare(`UPDATE certificates SET total_score = ?, total_correct = ?, issued_at = CURRENT_TIMESTAMP WHERE id = ?`)
          .bind(sumScore, sumCorrect, grandRow.id)
          .run();
      }
    }

    const certificates = await getStudentCerts(db, auth.principalId);
    const newCertificate = passed
      ? certificates.find((c) => c.certType === 'island' && c.islandId === sessionRow.island_id) ?? null
      : null;

    return json({
      session: await buildSessionStateD1(db, sessionId),
      passed,
      newCertificate,
      grandCertificateReady: allPassed,
      progress,
      certificates,
      treasureUnlocked: allPassed,
    });
  }

  // Review Session
  const reviewMatch = path.match(/^\/game\/sessions\/([^/]+)\/review$/);
  if (method === 'GET' && reviewMatch) {
    const auth = await authenticate(request, db, 'student');
    if (!auth.principalId) return json({ error: auth.error }, auth.status);
    const sessionId = decodeURIComponent(reviewMatch[1]);
    const sRow = await db
      .prepare(`SELECT student_id, status FROM game_sessions WHERE id = ?`)
      .bind(sessionId)
      .first<{ student_id: string; status: string }>();
    if (!sRow || sRow.student_id !== auth.principalId) return json({ error: 'Không tìm thấy lượt chơi.' }, 404);
    if (sRow.status !== 'completed') return json({ error: 'Chỉ được xem lại lời giải sau khi hoàn thành.' }, 403);

    const { results: sqRows } = await db
      .prepare(
        `SELECT sq.id, sq.question_id, sq.question_order, sq.points_earned, q.prompt, q.topic, q.explanation
         FROM session_questions sq JOIN questions q ON q.id = sq.question_id WHERE sq.session_id = ? ORDER BY sq.question_order ASC`
      )
      .bind(sessionId)
      .all<{
        id: string;
        question_id: string;
        question_order: number;
        points_earned: number;
        prompt: string;
        topic: string;
        explanation: string;
      }>();

    const items = [];
    for (const sq of sqRows) {
      const { results: opts } = await db
        .prepare(`SELECT id, content, is_correct FROM question_options WHERE question_id = ?`)
        .bind(sq.question_id)
        .all<{ id: string; content: string; is_correct: number }>();
      const optMap = new Map(opts.map((o) => [o.id, o]));
      const { results: ans } = await db
        .prepare(`SELECT attempt_number, selected_option_id, is_correct FROM answers WHERE session_question_id = ? ORDER BY attempt_number ASC`)
        .bind(sq.id)
        .all<{ attempt_number: number; selected_option_id: string; is_correct: number }>();

      items.push({
        order: sq.question_order,
        prompt: sq.prompt,
        topic: sq.topic,
        pointsEarned: sq.points_earned,
        correctContent: opts.find((o) => o.is_correct === 1)?.content ?? '',
        explanation: sq.explanation,
        attempts: ans.map((a) => ({
          attemptNumber: a.attempt_number,
          selectedContent: optMap.get(a.selected_option_id)?.content ?? '',
          isCorrect: a.is_correct === 1,
        })),
      });
    }
    return json({ items });
  }

  // Claim Grand Treasure Certificate
  if (method === 'POST' && path === '/student/treasure/claim') {
    const auth = await authenticate(request, db, 'student');
    if (!auth.principalId) return json({ error: auth.error }, auth.status);
    const progress = await getProgressMap(db, auth.principalId);
    const completedCount = ISLAND_IDS.filter((id) => progress[id]?.status === 'passed').length;
    if (completedCount < 4) {
      return json(
        { error: `Cổng Kho Báu Tri Thức chỉ mở khi đã vượt qua cả 4 hòn đảo (hiện tại: ${completedCount}/4).` },
        403
      );
    }
    const existing = await db
      .prepare(`SELECT id FROM certificates WHERE student_id = ? AND cert_type = 'grand'`)
      .bind(auth.principalId)
      .first();
    if (!existing) {
      const sumScore = ISLAND_IDS.reduce((acc, id) => acc + (progress[id]?.bestScore ?? 0), 0);
      const sumCorrect = ISLAND_IDS.reduce((acc, id) => acc + (progress[id]?.bestCorrect ?? 0), 0);
      const certId = crypto.randomUUID();
      const certCode = `KHOBAU-${toHex(crypto.getRandomValues(new Uint8Array(3))).toUpperCase()}`;
      const settings = await getSchoolSettingsD1(db);
      const sig = settings.teacherDisplayName || settings.teacherTitle || 'Giáo viên Chủ nhiệm';
      await db
        .prepare(
          `INSERT INTO certificates (id, student_id, cert_type, island_id, title, total_score, first_try_correct, second_try_correct, total_correct, islands_completed, certificate_code, teacher_signature)
           VALUES (?, ?, 'grand', NULL, 'Nhà thám hiểm tri thức xuất sắc', ?, 0, 0, ?, 4, ?, ?)`
        )
        .bind(certId, auth.principalId, sumScore, sumCorrect, certCode, sig)
        .run();
    }
    const certificates = await getStudentCerts(db, auth.principalId);
    const certificate = certificates.find((c) => c.certType === 'grand');
    return json({ certificate, certificates }, 201);
  }

  // Teacher Setup Status & Auth
  if (method === 'GET' && path === '/teacher/setup-status') {
    const cnt = await db.prepare(`SELECT COUNT(*) as cnt FROM teachers`).first<{ cnt: number }>();
    const hasEnv = Boolean(env.TEACHER_ADMIN_PASSWORD && env.TEACHER_ADMIN_PASSWORD.trim());
    return json({ needsFirstRunSetup: !hasEnv && (cnt?.cnt ?? 0) === 0, envOverrideActive: hasEnv });
  }

  if (method === 'POST' && path === '/teacher/setup') {
    const hasEnv = Boolean(env.TEACHER_ADMIN_PASSWORD && env.TEACHER_ADMIN_PASSWORD.trim());
    const cnt = await db.prepare(`SELECT COUNT(*) as cnt FROM teachers`).first<{ cnt: number }>();
    if (hasEnv || (cnt?.cnt ?? 0) > 0) return json({ error: 'Đã thiết lập tài khoản giáo viên.' }, 409);
    const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
    const username = String(body.username ?? '').trim().toLowerCase();
    const displayName = String(body.displayName ?? '').trim().slice(0, 40);
    const password = String(body.password ?? '');
    if (password.length < 6 || password.length > 72 || !/^[a-z0-9_]{3,24}$/.test(username) || displayName.length < 2) {
      return json({ error: 'Thông tin tài khoản giáo viên không hợp lệ.' }, 400);
    }
    const tid = crypto.randomUUID();
    await db
      .prepare(`INSERT INTO teachers (id, username, display_name, password_hash, role) VALUES (?, ?, ?, ?, 'teacher')`)
      .bind(tid, username, displayName, await hashPassword(password))
      .run();
    await writeAudit(db, 'teacher', tid, 'TEACHER_FIRST_RUN_SETUP', 'teacher', tid, username);
    const token = await createSessionToken(db, 'teacher', tid, 'Teacher Console');
    return json(
      { token, teacher: { id: tid, username, displayName, role: 'teacher' } },
      201,
      { 'Set-Cookie': buildCookieHeader(request, token, 7 * 86400) }
    );
  }

  if (method === 'POST' && path === '/teacher/login') {
    const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
    const password = String(body.password ?? '');
    const envPass = env.TEACHER_ADMIN_PASSWORD?.trim();
    if (envPass) {
      const encoder = new TextEncoder();
      if (!constantTimeEqual(encoder.encode(password), encoder.encode(envPass))) {
        return json({ error: 'Thông tin đăng nhập giáo viên chưa chính xác.' }, 401);
      }
      let tRow = await db
        .prepare(`SELECT id, username, display_name, role FROM teachers WHERE username = 'admin'`)
        .first<{ id: string; username: string; display_name: string; role: string }>();
      if (!tRow) {
        const tid = crypto.randomUUID();
        await db
          .prepare(`INSERT INTO teachers (id, username, display_name, password_hash, role) VALUES (?, 'admin', 'Giáo viên Quản trị', ?, 'teacher')`)
          .bind(tid, await hashPassword(envPass))
          .run();
        tRow = { id: tid, username: 'admin', display_name: 'Giáo viên Quản trị', role: 'teacher' };
      }
      const token = await createSessionToken(db, 'teacher', tRow.id, 'Teacher Console');
      return json(
        {
          token,
          teacher: { id: tRow.id, username: tRow.username, displayName: tRow.display_name, role: tRow.role },
        },
        200,
        { 'Set-Cookie': buildCookieHeader(request, token, 7 * 86400) }
      );
    }

    const username = String(body.username ?? '').trim().toLowerCase();
    const row = await db
      .prepare(`SELECT id, username, display_name, password_hash, role FROM teachers WHERE username = ?`)
      .bind(username)
      .first<{ id: string; username: string; display_name: string; password_hash: string; role: string }>();
    if (!row || !(await verifyPassword(password, row.password_hash))) {
      return json({ error: 'Thông tin đăng nhập giáo viên chưa chính xác.' }, 401);
    }
    const token = await createSessionToken(db, 'teacher', row.id, 'Teacher Console');
    return json(
      {
        token,
        teacher: { id: row.id, username: row.username, displayName: row.display_name, role: row.role },
      },
      200,
      { 'Set-Cookie': buildCookieHeader(request, token, 7 * 86400) }
    );
  }

  // All remaining routes under /teacher/* require Teacher auth
  if (path.startsWith('/teacher/')) {
    const auth = await authenticate(request, db, 'teacher');
    if (!auth.principalId) return json({ error: auth.error }, auth.status);
    const teacherId = auth.principalId;

    if (method === 'GET' && path === '/teacher/me') {
      const t = await db
        .prepare(`SELECT id, username, display_name, role FROM teachers WHERE id = ?`)
        .bind(teacherId)
        .first<{ id: string; username: string; display_name: string; role: string }>();
      if (!t) return json({ error: 'Không tìm thấy giáo viên.' }, 404);
      return json({
        teacher: { id: t.id, username: t.username, displayName: t.display_name, role: t.role },
        schoolSettings: await getSchoolSettingsD1(db),
      });
    }

    if (method === 'PUT' && path === '/teacher/profile-settings') {
      const prevTeacher = await db
        .prepare(`SELECT id, username, display_name, role FROM teachers WHERE id = ?`)
        .bind(teacherId)
        .first<{ id: string; username: string; display_name: string; role: string }>();
      if (!prevTeacher) return json({ error: 'Không tìm thấy giáo viên.' }, 404);

      const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
      if (typeof body.schoolName === 'string') {
        await setAppSettingD1(db, 'school_name', body.schoolName.trim().slice(0, 120));
      }
      if (typeof body.teacherTitle === 'string' && body.teacherTitle.trim()) {
        await setAppSettingD1(db, 'teacher_title', body.teacherTitle.trim().slice(0, 80));
      }
      if (typeof body.teacherDisplayName === 'string') {
        const cleanName = body.teacherDisplayName.trim().slice(0, 60);
        if (cleanName.length < 2) return json({ error: 'Họ tên giáo viên cần ít nhất 2 ký tự.' }, 400);
        await db.prepare(`UPDATE teachers SET display_name = ? WHERE id = ?`).bind(cleanName, teacherId).run();
        await db
          .prepare(
            `UPDATE certificates SET teacher_signature = ? WHERE teacher_signature = ? OR teacher_signature = 'Giáo viên Chủ nhiệm'`
          )
          .bind(cleanName, prevTeacher.display_name)
          .run();
      }

      const updatedT = await db
        .prepare(`SELECT id, username, display_name, role FROM teachers WHERE id = ?`)
        .bind(teacherId)
        .first<{ id: string; username: string; display_name: string; role: string }>();
      const schoolSettings = await getSchoolSettingsD1(db);
      await writeAudit(
        db,
        'teacher',
        teacherId,
        'UPDATE_PROFILE_SETTINGS',
        'school',
        null,
        `school=${schoolSettings.schoolName || '(trống)'}`
      );
      return json({
        schoolSettings,
        teacher: updatedT
          ? { id: updatedT.id, username: updatedT.username, displayName: updatedT.display_name, role: updatedT.role }
          : null,
      });
    }

    if (method === 'GET' && path === '/teacher/overview') {
      const totalStudents = (await db.prepare(`SELECT COUNT(*) as cnt FROM students`).first<{ cnt: number }>())?.cnt ?? 0;
      const participatingStudents =
        (await db.prepare(`SELECT COUNT(DISTINCT student_id) as cnt FROM game_sessions`).first<{ cnt: number }>())?.cnt ?? 0;
      const completedAllFourCount =
        (
          await db
            .prepare(
              `SELECT COUNT(*) as cnt FROM (SELECT student_id FROM island_progress WHERE status = 'passed' GROUP BY student_id HAVING COUNT(*) >= 4)`
            )
            .first<{ cnt: number }>()
        )?.cnt ?? 0;
      const totalGameSessions =
        (await db.prepare(`SELECT COUNT(*) as cnt FROM game_sessions WHERE status = 'completed'`).first<{ cnt: number }>())?.cnt ?? 0;
      const totalCertificates =
        (await db.prepare(`SELECT COUNT(*) as cnt FROM certificates`).first<{ cnt: number }>())?.cnt ?? 0;

      const subjectStats = [];
      for (const isl of ISLAND_SEEDS) {
        const activeQ =
          (
            await db
              .prepare(`SELECT COUNT(*) as cnt FROM questions WHERE island_id = ? AND is_active = 1`)
              .bind(isl.id)
              .first<{ cnt: number }>()
          )?.cnt ?? 0;
        const avgRow = await db
          .prepare(
            `SELECT AVG(total_score) as avg_score, SUM(CASE WHEN passed = 1 THEN 1 ELSE 0 END) as pass_sessions, COUNT(*) as total_sessions
             FROM game_sessions WHERE island_id = ? AND status = 'completed'`
          )
          .bind(isl.id)
          .first<{ avg_score: number | null; pass_sessions: number | null; total_sessions: number }>();
        const passedCount =
          (
            await db
              .prepare(`SELECT COUNT(*) as cnt FROM island_progress WHERE island_id = ? AND status = 'passed'`)
              .bind(isl.id)
              .first<{ cnt: number }>()
          )?.cnt ?? 0;
        subjectStats.push({
          islandId: isl.id,
          title: isl.title,
          subjectName: isl.subjectName,
          activeQuestionsCount: activeQ,
          avgScore: avgRow?.avg_score ? Math.round(avgRow.avg_score) : 0,
          passRate:
            avgRow && avgRow.total_sessions > 0
              ? Math.round(((avgRow.pass_sessions ?? 0) / avgRow.total_sessions) * 100)
              : 0,
          passedCount,
        });
      }

      const out: AdminOverviewStats = {
        totalStudents,
        participatingStudents,
        completedAllFourCount,
        totalGameSessions,
        totalCertificates,
        subjectStats,
      };
      return json(out);
    }

    if (method === 'GET' && path === '/teacher/classes') {
      const { results } = await db
        .prepare(`SELECT id, name, grade_level, school_year FROM classes ORDER BY name ASC`)
        .all<{ id: string; name: string; grade_level: string; school_year: string }>();
      const classes: ClassInfo[] = results.map((r) => ({
        id: r.id,
        name: r.name,
        gradeLevel: r.grade_level,
        schoolYear: r.school_year,
      }));
      return json({ classes });
    }

    if (method === 'POST' && path === '/teacher/classes') {
      const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
      const name = String(body.name ?? '').trim().slice(0, 24);
      if (!name) return json({ error: 'Vui lòng nhập tên lớp học.' }, 400);
      const exists = await db.prepare(`SELECT id FROM classes WHERE name = ?`).bind(name).first();
      if (exists) return json({ error: 'Tên lớp học này đã tồn tại.' }, 409);
      const id = crypto.randomUUID();
      const gradeLevel = String(body.gradeLevel || 'Khối 5').trim();
      const schoolYear = String(body.schoolYear || '2025-2026').trim();
      await db
        .prepare(`INSERT INTO classes (id, name, grade_level, school_year) VALUES (?, ?, ?, ?)`)
        .bind(id, name, gradeLevel, schoolYear)
        .run();
      await writeAudit(db, 'teacher', teacherId, 'CREATE_CLASS', 'class', id, name);
      return json({ classInfo: { id, name, gradeLevel, schoolYear } }, 201);
    }

    if (method === 'GET' && path === '/teacher/students') {
      const { results } = await db
        .prepare(
          `SELECT s.id, s.full_name, s.class_id, s.class_name, s.student_code_display, s.avatar_id, s.is_active, s.created_at,
                  (SELECT COUNT(*) FROM login_sessions ls WHERE ls.principal_type = 'student' AND ls.principal_id = s.id AND ls.is_revoked = 0) as active_sessions
           FROM students s ORDER BY s.class_name ASC, s.created_at DESC`
        )
        .all<{
          id: string;
          full_name: string;
          class_id: string;
          class_name: string;
          student_code_display: string;
          avatar_id: AvatarId;
          is_active: number;
          created_at: string;
          active_sessions: number;
        }>();

      const { results: allProgRows } = await db
        .prepare(`SELECT student_id, island_id, status, best_score FROM island_progress`)
        .all<{ student_id: string; island_id: IslandId; status: IslandStatus; best_score: number }>();
      const progByStudent = new Map<string, Partial<Record<IslandId, { status: IslandStatus; bestScore: number }>>>();
      for (const p of allProgRows) {
        const cur = progByStudent.get(p.student_id) ?? {};
        cur[p.island_id] = { status: p.status, bestScore: p.best_score };
        progByStudent.set(p.student_id, cur);
      }

      const students: AdminStudentRow[] = results.map((s) => {
        const prog = progByStudent.get(s.id) ?? {};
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
      return json({ students });
    }

    if (method === 'POST' && path === '/teacher/students') {
      const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
      const fullName = String(body.fullName ?? '').trim().slice(0, 60);
      if (fullName.length < 2) return json({ error: 'Họ tên học sinh cần ít nhất 2 ký tự.' }, 400);
      const classRow = await db
        .prepare(`SELECT id, name FROM classes WHERE id = ?`)
        .bind(String(body.classId ?? ''))
        .first<{ id: string; name: string }>();
      if (!classRow) return json({ error: 'Vui lòng chọn lớp học hợp lệ.' }, 400);

      const avatarId: AvatarId = VALID_AVATARS.has(body.avatarId as AvatarId) ? (body.avatarId as AvatarId) : 'owl';
      const studentId = crypto.randomUUID();
      let code = generateStudentCode(7);
      while (await db.prepare(`SELECT id FROM students WHERE student_code_hash = ?`).bind(await sha256Hex(code)).first()) {
        code = generateStudentCode(7);
      }

      await db
        .prepare(
          `INSERT INTO students (id, full_name, class_id, class_name, student_code_hash, student_code_display, avatar_id, is_active)
           VALUES (?, ?, ?, ?, ?, ?, ?, 1)`
        )
        .bind(studentId, fullName, classRow.id, classRow.name, await sha256Hex(code), code, avatarId)
        .run();
      await getProgressMap(db, studentId);
      await writeAudit(db, 'teacher', teacherId, 'CREATE_STUDENT', 'student', studentId, `${fullName} (${classRow.name})`);
      return json({ id: studentId, studentCode: code }, 201);
    }

    const stuPatchMatch = path.match(/^\/teacher\/students\/([^/]+)$/);
    if (method === 'PATCH' && stuPatchMatch) {
      const studentId = decodeURIComponent(stuPatchMatch[1]);
      const existing = await db
        .prepare(`SELECT id, full_name, class_id, class_name, is_active, avatar_id FROM students WHERE id = ?`)
        .bind(studentId)
        .first<{ id: string; full_name: string; class_id: string; class_name: string; is_active: number; avatar_id: string }>();
      if (!existing) return json({ error: 'Không tìm thấy học sinh.' }, 404);

      const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
      const nextName =
        typeof body.fullName === 'string' && body.fullName.trim().length >= 2
          ? body.fullName.trim().slice(0, 60)
          : existing.full_name;
      let nextClassId = existing.class_id;
      let nextClassName = existing.class_name;
      if (typeof body.classId === 'string' && body.classId !== existing.class_id) {
        const cRow = await db.prepare(`SELECT id, name FROM classes WHERE id = ?`).bind(body.classId).first<{ id: string; name: string }>();
        if (cRow) {
          nextClassId = cRow.id;
          nextClassName = cRow.name;
        }
      }
      const nextActive = typeof body.isActive === 'boolean' ? (body.isActive ? 1 : 0) : existing.is_active;
      const nextAvatar = VALID_AVATARS.has(body.avatarId as AvatarId) ? (body.avatarId as AvatarId) : existing.avatar_id;

      await db
        .prepare(`UPDATE students SET full_name = ?, class_id = ?, class_name = ?, is_active = ?, avatar_id = ? WHERE id = ?`)
        .bind(nextName, nextClassId, nextClassName, nextActive, nextAvatar, studentId)
        .run();
      if (nextActive === 0) {
        await db
          .prepare(`UPDATE login_sessions SET is_revoked = 1 WHERE principal_type = 'student' AND principal_id = ?`)
          .bind(studentId)
          .run();
      }
      await writeAudit(db, 'teacher', teacherId, 'UPDATE_STUDENT', 'student', studentId, `active=${nextActive}`);
      return json({ ok: true });
    }

    if (method === 'DELETE' && stuPatchMatch) {
      const studentId = decodeURIComponent(stuPatchMatch[1]);
      await db.prepare(`DELETE FROM login_sessions WHERE principal_type = 'student' AND principal_id = ?`).bind(studentId).run();
      await db.prepare(`DELETE FROM students WHERE id = ?`).bind(studentId).run();
      await writeAudit(db, 'teacher', teacherId, 'DELETE_STUDENT', 'student', studentId);
      return json({ ok: true });
    }

    const regenMatch = path.match(/^\/teacher\/students\/([^/]+)\/regenerate-code$/);
    if (method === 'POST' && regenMatch) {
      const studentId = decodeURIComponent(regenMatch[1]);
      const existing = await db.prepare(`SELECT id FROM students WHERE id = ?`).bind(studentId).first();
      if (!existing) return json({ error: 'Không tìm thấy học sinh.' }, 404);
      let code = generateStudentCode(7);
      while (await db.prepare(`SELECT id FROM students WHERE student_code_hash = ?`).bind(await sha256Hex(code)).first()) {
        code = generateStudentCode(7);
      }
      await db
        .prepare(`UPDATE students SET student_code_hash = ?, student_code_display = ? WHERE id = ?`)
        .bind(await sha256Hex(code), code, studentId)
        .run();
      await db
        .prepare(`UPDATE login_sessions SET is_revoked = 1 WHERE principal_type = 'student' AND principal_id = ?`)
        .bind(studentId)
        .run();
      await writeAudit(db, 'teacher', teacherId, 'REGENERATE_STUDENT_CODE', 'student', studentId);
      return json({ studentCode: code });
    }

    const revokeMatch = path.match(/^\/teacher\/students\/([^/]+)\/revoke-sessions$/);
    if (method === 'POST' && revokeMatch) {
      const studentId = decodeURIComponent(revokeMatch[1]);
      await db
        .prepare(`UPDATE login_sessions SET is_revoked = 1 WHERE principal_type = 'student' AND principal_id = ?`)
        .bind(studentId)
        .run();
      await writeAudit(db, 'teacher', teacherId, 'REVOKE_STUDENT_SESSIONS', 'student', studentId);
      return json({ ok: true });
    }

    const histMatch = path.match(/^\/teacher\/students\/([^/]+)\/history$/);
    if (method === 'GET' && histMatch) {
      const studentId = decodeURIComponent(histMatch[1]);
      const { results } = await db
        .prepare(
          `SELECT gs.id, gs.island_id, i.title as island_title, gs.status, gs.total_score,
                  gs.first_try_correct, gs.second_try_correct, gs.wrong_both, gs.total_correct, gs.passed, gs.started_at, gs.completed_at
           FROM game_sessions gs JOIN islands i ON i.id = gs.island_id
           WHERE gs.student_id = ? ORDER BY gs.started_at DESC LIMIT 30`
        )
        .bind(studentId)
        .all();
      return json({ history: results });
    }

    if (method === 'GET' && path === '/teacher/questions') {
      const islandFilter = url.searchParams.get('islandId');
      const includeArchived = url.searchParams.get('includeArchived') === '1';
      const activeClause = includeArchived ? '' : 'is_active = 1';
      const { results: qRows } =
        islandFilter && VALID_ISLANDS.has(islandFilter as IslandId)
          ? await db
              .prepare(
                `SELECT * FROM questions WHERE island_id = ?${activeClause ? ` AND ${activeClause}` : ''} ORDER BY updated_at DESC, id ASC`
              )
              .bind(islandFilter)
              .all<{
                id: string;
                island_id: IslandId;
                topic: string;
                difficulty: DifficultyLevel;
                prompt: string;
                image_url: string | null;
                explanation: string;
                is_active: number;
                updated_at: string;
              }>()
          : await db
              .prepare(
                `SELECT * FROM questions${activeClause ? ` WHERE ${activeClause}` : ''} ORDER BY island_id ASC, updated_at DESC`
              )
              .all<{
                id: string;
                island_id: IslandId;
                topic: string;
                difficulty: DifficultyLevel;
                prompt: string;
                image_url: string | null;
                explanation: string;
                is_active: number;
                updated_at: string;
              }>();

      const { results: allOptRows } = await db
        .prepare(
          `SELECT id, question_id, option_index, content, is_correct FROM question_options ORDER BY option_index ASC`
        )
        .all<{ id: string; question_id: string; option_index: number; content: string; is_correct: number }>();
      const optMap = new Map<
        string,
        Array<{ id: string; optionIndex: number; content: string; isCorrect: boolean }>
      >();
      for (const o of allOptRows) {
        const arr = optMap.get(o.question_id) ?? [];
        arr.push({
          id: o.id,
          optionIndex: o.option_index,
          content: o.content,
          isCorrect: o.is_correct === 1,
        });
        optMap.set(o.question_id, arr);
      }

      const questions: AdminQuestionRow[] = qRows.map((q) => ({
        id: q.id,
        islandId: q.island_id,
        topic: q.topic,
        difficulty: q.difficulty,
        prompt: q.prompt,
        imageUrl: q.image_url,
        explanation: q.explanation,
        isActive: q.is_active === 1,
        updatedAt: q.updated_at,
        options: optMap.get(q.id) ?? [],
      }));
      return json({ questions });
    }

    if (method === 'POST' && path === '/teacher/questions') {
      const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
      const islandId = body.islandId as IslandId;
      if (!VALID_ISLANDS.has(islandId)) return json({ error: 'Môn học không hợp lệ.' }, 400);
      const prompt = String(body.prompt ?? '').trim();
      if (prompt.length < 2) return json({ error: 'Nội dung câu hỏi cần ít nhất 2 ký tự.' }, 400);
      const options = body.options;
      if (!Array.isArray(options) || options.length !== 4 || options.some((o) => typeof o !== 'string' || !o.trim())) {
        return json({ error: 'Cần nhập đầy đủ 4 phương án A, B, C, D.' }, 400);
      }
      const correctIndex = body.correctIndex;
      if (typeof correctIndex !== 'number' || correctIndex < 0 || correctIndex > 3) {
        return json({ error: 'Vui lòng chọn 1 đáp án đúng (A–D).' }, 400);
      }

      const qId = `q-${islandId}-${toHex(crypto.getRandomValues(new Uint8Array(4)))}`;
      const cleanDiff: DifficultyLevel = VALID_DIFFICULTIES.has(body.difficulty as DifficultyLevel)
        ? (body.difficulty as DifficultyLevel)
        : 'Thông hiểu';
      const cleanTopic = String(body.topic || 'Tổng hợp').trim().slice(0, 60);
      const cleanExp = String(body.explanation || 'Hãy ôn lại kiến thức trọng tâm của bài học nhé.').trim();
      const cleanImg =
        typeof body.imageUrl === 'string' && /^https?:\/\//i.test(body.imageUrl.trim()) ? body.imageUrl.trim() : null;

      await db
        .prepare(
          `INSERT INTO questions (id, island_id, topic, difficulty, prompt, image_url, explanation, is_active) VALUES (?, ?, ?, ?, ?, ?, ?, 1)`
        )
        .bind(qId, islandId, cleanTopic, cleanDiff, prompt, cleanImg, cleanExp)
        .run();

      for (let idx = 0; idx < 4; idx++) {
        await db
          .prepare(`INSERT INTO question_options (id, question_id, option_index, content, is_correct) VALUES (?, ?, ?, ?, ?)`)
          .bind(`${qId}-opt-${idx}`, qId, idx, String(options[idx]).trim(), idx === correctIndex ? 1 : 0)
          .run();
      }
      await writeAudit(db, 'teacher', teacherId, 'CREATE_QUESTION', 'question', qId, islandId);
      return json({ id: qId }, 201);
    }

    if (method === 'DELETE' && path === '/teacher/questions') {
      await setAppSettingD1(db, 'questions_cleared', '1');
      await db
        .prepare(`DELETE FROM question_options WHERE question_id NOT IN (SELECT DISTINCT question_id FROM session_questions)`)
        .run();
      await db
        .prepare(`DELETE FROM questions WHERE id NOT IN (SELECT DISTINCT question_id FROM session_questions)`)
        .run();
      await db
        .prepare(`UPDATE questions SET is_active = 0, updated_at = CURRENT_TIMESTAMP WHERE id IN (SELECT DISTINCT question_id FROM session_questions)`)
        .run();
      const remainingCount = (await db.prepare(`SELECT COUNT(*) as cnt FROM questions`).first<{ cnt: number }>())?.cnt ?? 0;
      const activeCount =
        (await db.prepare(`SELECT COUNT(*) as cnt FROM questions WHERE is_active = 1`).first<{ cnt: number }>())?.cnt ?? 0;
      await writeAudit(db, 'teacher', teacherId, 'CLEAR_ALL_QUESTIONS', 'question', null, `remaining=${remainingCount}, active=${activeCount}`);
      return json({ ok: true, remainingCount, activeCount });
    }

    if (method === 'POST' && path === '/teacher/questions/import') {
      const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
      const items = body.items;
      if (!Array.isArray(items) || items.length === 0) return json({ error: 'Danh sách câu hỏi trống.' }, 400);

      const nonEmptyItems = items.filter((raw) => {
        if (!raw || typeof raw !== 'object') return false;
        return Object.values(raw as Record<string, unknown>).some(
          (v) => v !== undefined && v !== null && String(v).trim() !== ''
        );
      });
      if (nonEmptyItems.length === 0) {
        return json({ error: 'Tệp tải lên không có dòng dữ liệu câu hỏi nào.' }, 400);
      }

      const errors: string[] = [];
      const seenIds = new Set<string>();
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

      for (let idx = 0; idx < nonEmptyItems.length; idx++) {
        const rowNum = idx + 1;
        const item = nonEmptyItems[idx] as Record<string, unknown>;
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
          errors.push(`Dòng ${rowNum}: Môn học "${String(rawIsland || '')}" không hợp lệ.`);
          continue;
        }
        const prompt = String(
          pickField(item, ['prompt', 'Câu hỏi', 'Nội dung câu hỏi', 'Nội dung', 'Đề bài', 'Question']) || ''
        ).trim();
        if (prompt.length < 2) {
          errors.push(`Dòng ${rowNum}: Nội dung câu hỏi bị trống hoặc quá ngắn.`);
          continue;
        }
        const opts = [
          String(pickField(item, ['optionA', 'Đáp án A', 'Phương án A', 'Lựa chọn A', 'A']) || '').trim(),
          String(pickField(item, ['optionB', 'Đáp án B', 'Phương án B', 'Lựa chọn B', 'B']) || '').trim(),
          String(pickField(item, ['optionC', 'Đáp án C', 'Phương án C', 'Lựa chọn C', 'C']) || '').trim(),
          String(pickField(item, ['optionD', 'Đáp án D', 'Phương án D', 'Lựa chọn D', 'D']) || '').trim(),
        ] as [string, string, string, string];
        if (opts.some((o) => !o)) {
          errors.push(`Dòng ${rowNum}: Thiếu phương án A/B/C/D.`);
          continue;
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
          errors.push(`Dòng ${rowNum}: Đáp án đúng phải là A, B, C hoặc D.`);
          continue;
        }

        const rawId = String(pickField(item, ['id', 'Mã câu hỏi', 'Mã', 'ID']) || '').trim();
        let qId = rawId || `q-imp-${toHex(crypto.getRandomValues(new Uint8Array(4)))}`;
        if (seenIds.has(qId)) {
          errors.push(`Dòng ${rowNum}: Trùng Mã câu hỏi (${qId}) trong tệp.`);
          continue;
        }
        const existingRow = await db
          .prepare(`SELECT id, is_active FROM questions WHERE id = ?`)
          .bind(qId)
          .first<{ id: string; is_active: number }>();
        if (existingRow) {
          if (existingRow.is_active === 1) {
            errors.push(`Dòng ${rowNum}: Mã câu hỏi (${qId}) đã tồn tại trong ngân hàng.`);
            continue;
          }
          qId = `${qId}-${toHex(crypto.getRandomValues(new Uint8Array(2)))}`;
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
      }

      if (errors.length > 0) {
        return json({ error: errors.slice(0, 5).join(' '), details: errors }, 400);
      }

      await setAppSettingD1(db, 'questions_cleared', '1');
      const importStmts: D1PreparedStatement[] = [];
      for (const v of validItems) {
        importStmts.push(
          db
            .prepare(
              `INSERT INTO questions (id, island_id, topic, difficulty, prompt, explanation, is_active) VALUES (?, ?, ?, ?, ?, ?, 1)`
            )
            .bind(v.id, v.islandId, v.topic, v.difficulty, v.prompt, v.explanation)
        );
        for (let i = 0; i < 4; i++) {
          importStmts.push(
            db
              .prepare(
                `INSERT INTO question_options (id, question_id, option_index, content, is_correct) VALUES (?, ?, ?, ?, ?)`
              )
              .bind(`${v.id}-opt-${i}`, v.id, i, v.options[i], i === v.correctIndex ? 1 : 0)
          );
        }
      }
      await runD1Batch(db, importStmts);
      await writeAudit(db, 'teacher', teacherId, 'IMPORT_QUESTIONS', 'question', null, `imported=${validItems.length}`);
      return json({ importedCount: validItems.length }, 201);
    }

    const qMatch = path.match(/^\/teacher\/questions\/([^/]+)$/);
    if (method === 'PUT' && qMatch) {
      const questionId = decodeURIComponent(qMatch[1]);
      const existing = await db.prepare(`SELECT id FROM questions WHERE id = ?`).bind(questionId).first();
      if (!existing) return json({ error: 'Không tìm thấy câu hỏi.' }, 404);
      const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
      const islandId = body.islandId as IslandId;
      const prompt = String(body.prompt ?? '').trim();
      const options = body.options;
      const correctIndex = body.correctIndex;
      if (
        !VALID_ISLANDS.has(islandId) ||
        prompt.length < 2 ||
        !Array.isArray(options) ||
        options.length !== 4 ||
        options.some((o) => typeof o !== 'string' || !o.trim()) ||
        typeof correctIndex !== 'number' ||
        correctIndex < 0 ||
        correctIndex > 3
      ) {
        return json({ error: 'Dữ liệu câu hỏi không hợp lệ.' }, 400);
      }

      const cleanDiff: DifficultyLevel = VALID_DIFFICULTIES.has(body.difficulty as DifficultyLevel)
        ? (body.difficulty as DifficultyLevel)
        : 'Thông hiểu';
      const cleanImg =
        typeof body.imageUrl === 'string' && /^https?:\/\//i.test(body.imageUrl.trim()) ? body.imageUrl.trim() : null;
      await db
        .prepare(
          `UPDATE questions SET island_id = ?, topic = ?, difficulty = ?, prompt = ?, image_url = ?, explanation = ?, is_active = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?`
        )
        .bind(
          islandId,
          String(body.topic || 'Tổng hợp').trim(),
          cleanDiff,
          prompt,
          cleanImg,
          String(body.explanation || 'Xem lại lời giải.').trim(),
          body.isActive === false ? 0 : 1,
          questionId
        )
        .run();

      const { results: existingOpts } = await db
        .prepare(`SELECT id FROM question_options WHERE question_id = ? ORDER BY option_index ASC`)
        .bind(questionId)
        .all<{ id: string }>();
      if (existingOpts.length === 4) {
        for (let i = 0; i < 4; i++) {
          await db
            .prepare(`UPDATE question_options SET content = ?, is_correct = ? WHERE id = ?`)
            .bind(String(options[i]).trim(), i === correctIndex ? 1 : 0, existingOpts[i].id)
            .run();
        }
      } else {
        await db.prepare(`DELETE FROM question_options WHERE question_id = ?`).bind(questionId).run();
        for (let i = 0; i < 4; i++) {
          await db
            .prepare(`INSERT INTO question_options (id, question_id, option_index, content, is_correct) VALUES (?, ?, ?, ?, ?)`)
            .bind(`${questionId}-opt-${i}`, questionId, i, String(options[i]).trim(), i === correctIndex ? 1 : 0)
            .run();
        }
      }
      await writeAudit(db, 'teacher', teacherId, 'UPDATE_QUESTION', 'question', questionId, islandId);
      return json({ ok: true });
    }

    if (method === 'DELETE' && qMatch) {
      const questionId = decodeURIComponent(qMatch[1]);
      const used = await db
        .prepare(`SELECT COUNT(*) as cnt FROM session_questions WHERE question_id = ?`)
        .bind(questionId)
        .first<{ cnt: number }>();
      if ((used?.cnt ?? 0) > 0) {
        await db.prepare(`UPDATE questions SET is_active = 0, updated_at = CURRENT_TIMESTAMP WHERE id = ?`).bind(questionId).run();
      } else {
        await db.prepare(`DELETE FROM questions WHERE id = ?`).bind(questionId).run();
      }
      await writeAudit(db, 'teacher', teacherId, 'DELETE_QUESTION', 'question', questionId);
      return json({ ok: true });
    }

    if (method === 'GET' && path === '/teacher/certificates') {
      const { results } = await db
        .prepare(
          `SELECT c.id, c.student_id, s.full_name as student_name, s.class_name,
                  c.cert_type, c.island_id, i.title as island_title, c.title,
                  c.total_score, c.first_try_correct, c.second_try_correct, c.total_correct,
                  c.islands_completed, c.certificate_code, c.teacher_signature, c.issued_at
           FROM certificates c JOIN students s ON s.id = c.student_id LEFT JOIN islands i ON i.id = c.island_id
           ORDER BY c.issued_at DESC`
        )
        .all<{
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
        }>();
      return json({
        certificates: results.map((r) => ({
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
    }

    if (method === 'GET' && path === '/teacher/audit-logs') {
      const { results } = await db
        .prepare(`SELECT * FROM audit_logs ORDER BY id DESC LIMIT 50`)
        .all<{
          id: number;
          actor_type: string;
          actor_id: string;
          action: string;
          target_type: string | null;
          target_id: string | null;
          details: string | null;
          created_at: string;
        }>();
      const logs: AuditLogEntry[] = results.map((r) => ({
        id: r.id,
        actorType: r.actor_type,
        actorId: r.actor_id,
        action: r.action,
        targetType: r.target_type,
        targetId: r.target_id,
        details: r.details,
        createdAt: r.created_at,
      }));
      return json({ logs });
    }

    if (method === 'GET' && path === '/teacher/backup') {
      const app_settings = (await db.prepare(`SELECT * FROM app_settings`).all()).results;
      const teachers = (await db.prepare(`SELECT id, username, display_name, role, created_at FROM teachers`).all()).results;
      const classes = (await db.prepare(`SELECT * FROM classes`).all()).results;
      const students = (await db.prepare(`SELECT * FROM students`).all()).results;
      const questions = (await db.prepare(`SELECT * FROM questions`).all()).results;
      const question_options = (await db.prepare(`SELECT * FROM question_options`).all()).results;
      const island_progress = (await db.prepare(`SELECT * FROM island_progress`).all()).results;
      const certificates = (await db.prepare(`SELECT * FROM certificates`).all()).results;
      await writeAudit(db, 'teacher', teacherId, 'EXPORT_BACKUP');
      return json({
        exportedAt: new Date().toISOString(),
        app_settings,
        teachers,
        classes,
        students,
        questions,
        question_options,
        island_progress,
        certificates,
      });
    }
  }

  return json({ error: 'Endpoint không tồn tại trên Cloudflare Worker.' }, 404);
  } catch (err) {
    console.error('Worker API error:', err);
    return json(
      {
        error: err instanceof Error ? `Lỗi máy chủ D1: ${err.message}` : 'Đã xảy ra lỗi xử lý trên máy chủ.',
      },
      500
    );
  }
}
