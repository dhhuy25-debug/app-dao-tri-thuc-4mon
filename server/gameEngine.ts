import crypto from 'node:crypto';
import {
  db,
  ensureStudentIslandProgress,
  getSchoolSettings,
  getStudentCertificates,
  getStudentProgressMap,
  ISLAND_IDS,
  writeAuditLog,
} from './db.ts';
import type {
  CertificateRecord,
  ClientOption,
  ClientSessionQuestion,
  DifficultyLevel,
  FinishSessionResponse,
  GameSessionState,
  IslandId,
  LuckEventType,
  SubmitAnswerResult,
} from '../src/types/game.ts';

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

function shuffleCrypto<T>(items: T[]): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = crypto.randomInt(0, i + 1);
    const tmp = arr[i];
    arr[i] = arr[j];
    arr[j] = tmp;
  }
  return arr;
}

function getOptionsForQuestion(questionId: string): Array<{
  id: string;
  content: string;
  isCorrect: boolean;
}> {
  const rows = db
    .prepare(
      `SELECT id, content, is_correct FROM question_options WHERE question_id = ? ORDER BY option_index ASC`
    )
    .all(questionId) as Array<{ id: string; content: string; is_correct: number }>;
  return rows.map((r) => ({ id: r.id, content: r.content, isCorrect: r.is_correct === 1 }));
}

export function buildGameSessionState(sessionId: string): GameSessionState | null {
  const s = db
    .prepare(
      `SELECT gs.*, i.title as island_title, i.subject_name
       FROM game_sessions gs
       JOIN islands i ON i.id = gs.island_id
       WHERE gs.id = ?`
    )
    .get(sessionId) as
    | {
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
      }
    | undefined;

  if (!s) return null;

  const sqRows = db
    .prepare(
      `SELECT sq.*, q.topic, q.difficulty, q.prompt, q.image_url
       FROM session_questions sq
       JOIN questions q ON q.id = sq.question_id
       WHERE sq.session_id = ?
       ORDER BY sq.question_order ASC`
    )
    .all(sessionId) as Array<{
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
  }>;

  const questions: ClientSessionQuestion[] = sqRows.map((sq) => {
    const optionIds = JSON.parse(sq.current_option_order) as string[];
    const allOpts = getOptionsForQuestion(sq.question_id);
    const optMap = new Map(allOpts.map((o) => [o.id, o]));
    // NEVER include is_correct or explanation in active un-resolved client payload
    const options: ClientOption[] = optionIds
      .map((oid) => optMap.get(oid))
      .filter((o): o is NonNullable<typeof o> => Boolean(o))
      .map((o) => ({ id: o.id, content: o.content }));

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
      options,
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

export function startIslandGameSession(
  studentId: string,
  islandId: IslandId
): { error?: string; status?: number; session?: GameSessionState } {
  // Check active question bank count (must be >= 10, never pad with fake questions)
  const activeQuestions = db
    .prepare(`SELECT id FROM questions WHERE island_id = ? AND is_active = 1`)
    .all(islandId) as Array<{ id: string }>;

  if (activeQuestions.length < 10) {
    return {
      status: 400,
      error: `Ngân hàng câu hỏi môn này hiện có ${activeQuestions.length}/10 câu đang hoạt động. Giáo viên cần bổ sung đủ tối thiểu 10 câu hỏi trước khi bắt đầu lượt chơi.`,
    };
  }

  ensureStudentIslandProgress(studentId);
  const prevProg = db
    .prepare(`SELECT status, last_session_id FROM island_progress WHERE student_id = ? AND island_id = ?`)
    .get(studentId, islandId) as { status: string; last_session_id: string | null } | undefined;

  // Avoid repeating the exact same set from the last session if bank > 10
  let prevQuestionIds = new Set<string>();
  if (prevProg?.last_session_id) {
    const prevRows = db
      .prepare(`SELECT question_id FROM session_questions WHERE session_id = ?`)
      .all(prevProg.last_session_id) as Array<{ question_id: string }>;
    prevQuestionIds = new Set(prevRows.map((r) => r.question_id));
  }

  const freshPool = shuffleCrypto(activeQuestions.filter((q) => !prevQuestionIds.has(q.id)));
  const repeatPool = shuffleCrypto(activeQuestions.filter((q) => prevQuestionIds.has(q.id)));
  const selected10 = [...freshPool, ...repeatPool].slice(0, 10);
  const ordered10 = shuffleCrypto(selected10);

  const sessionId = crypto.randomUUID();
  db.prepare(
    `INSERT INTO game_sessions (id, student_id, island_id, status, total_questions)
     VALUES (?, ?, ?, 'in_progress', 10)`
  ).run(sessionId, studentId, islandId);

  const insertSQ = db.prepare(
    `INSERT INTO session_questions (id, session_id, question_id, question_order, attempt_count, is_resolved, points_earned, current_option_order, luck_event, eliminated_option_id)
     VALUES (?, ?, ?, ?, 0, 0, 0, ?, ?, ?)`
  );

  const shuffledLuck = shuffleCrypto(LUCK_DECK);

  ordered10.forEach((q, idx) => {
    const opts = getOptionsForQuestion(q.id);
    const shuffledOptIds = shuffleCrypto(opts.map((o) => o.id));
    const luckEvent = shuffledLuck[idx] ?? 'normal';
    let eliminatedOptionId: string | null = null;
    if (luckEvent === 'hint_hammer') {
      const wrongOpts = shuffleCrypto(opts.filter((o) => !o.isCorrect));
      eliminatedOptionId = wrongOpts[0]?.id ?? null;
    }
    insertSQ.run(
      crypto.randomUUID(),
      sessionId,
      q.id,
      idx + 1,
      JSON.stringify(shuffledOptIds),
      luckEvent,
      eliminatedOptionId
    );
  });

  if (prevProg?.status === 'not_started') {
    db.prepare(
      `UPDATE island_progress SET status = 'in_progress', last_session_id = ?, updated_at = CURRENT_TIMESTAMP
       WHERE student_id = ? AND island_id = ?`
    ).run(sessionId, studentId, islandId);
  } else {
    db.prepare(
      `UPDATE island_progress SET last_session_id = ?, updated_at = CURRENT_TIMESTAMP
       WHERE student_id = ? AND island_id = ?`
    ).run(sessionId, studentId, islandId);
  }

  return { session: buildGameSessionState(sessionId)! };
}

export function submitQuestionAnswer(
  studentId: string,
  sessionId: string,
  sessionQuestionId: string,
  selectedOptionId: string
): { error?: string; status?: number; result?: SubmitAnswerResult } {
  const session = db
    .prepare(`SELECT id, student_id, status FROM game_sessions WHERE id = ?`)
    .get(sessionId) as { id: string; student_id: string; status: string } | undefined;

  if (!session || session.student_id !== studentId) {
    return { status: 404, error: 'Không tìm thấy lượt chơi hợp lệ.' };
  }
  if (session.status !== 'in_progress') {
    return { status: 400, error: 'Lượt chơi này đã kết thúc.' };
  }

  const sq = db
    .prepare(
      `SELECT sq.*, q.explanation
       FROM session_questions sq
       JOIN questions q ON q.id = sq.question_id
       WHERE sq.id = ? AND sq.session_id = ?`
    )
    .get(sessionQuestionId, sessionId) as
    | {
        id: string;
        question_id: string;
        attempt_count: number;
        is_resolved: number;
        current_option_order: string;
        luck_event: LuckEventType | null;
        explanation: string;
      }
    | undefined;

  if (!sq) {
    return { status: 404, error: 'Không tìm thấy câu hỏi trong lượt chơi.' };
  }
  if (sq.is_resolved === 1 || sq.attempt_count >= 2) {
    return { status: 409, error: 'Câu hỏi này đã hoàn tất, không thể trả lời thêm.' };
  }

  const allOpts = getOptionsForQuestion(sq.question_id);
  const picked = allOpts.find((o) => o.id === selectedOptionId);
  const correctOpt = allOpts.find((o) => o.isCorrect);
  if (!picked || !correctOpt) {
    return { status: 400, error: 'Phương án lựa chọn không hợp lệ.' };
  }

  const luckEvent = (sq.luck_event || 'normal') as LuckEventType;
  const attemptNumber = (sq.attempt_count + 1) as 1 | 2;
  const isCorrect = picked.isCorrect;

  // Prevent duplicate submission for the same attempt_number via UNIQUE constraint
  const existingAttempt = db
    .prepare(`SELECT id FROM answers WHERE session_question_id = ? AND attempt_number = ?`)
    .get(sq.id, attemptNumber);
  if (existingAttempt) {
    return { status: 409, error: 'Lần trả lời này đã được ghi nhận.' };
  }

  if (attemptNumber === 1) {
    if (isCorrect) {
      const pointsAwarded = computeOption2BPoints(luckEvent, 1, true);
      db.prepare(
        `INSERT INTO answers (session_id, session_question_id, student_id, question_id, attempt_number, selected_option_id, is_correct, points_awarded)
         VALUES (?, ?, ?, ?, 1, ?, 1, ?)`
      ).run(sessionId, sq.id, studentId, sq.question_id, selectedOptionId, pointsAwarded);

      db.prepare(
        `UPDATE session_questions SET attempt_count = 1, is_resolved = 1, points_earned = ? WHERE id = ?`
      ).run(pointsAwarded, sq.id);

      db.prepare(
        `UPDATE game_sessions
         SET first_try_correct = first_try_correct + 1,
             total_correct = total_correct + 1,
             total_score = total_score + ?
         WHERE id = ?`
      ).run(pointsAwarded, sessionId);

      const updated = db
        .prepare(`SELECT total_score, total_correct FROM game_sessions WHERE id = ?`)
        .get(sessionId) as { total_score: number; total_correct: number };

      return {
        result: {
          sessionQuestionId: sq.id,
          attemptNumber: 1,
          isCorrect: true,
          pointsAwarded,
          luckEvent,
          isResolved: true,
          needsSecondAttempt: false,
          correctOptionId: correctOpt.id,
          explanation: sq.explanation,
          runningScore: updated.total_score,
          runningCorrect: updated.total_correct,
        },
      };
    }

    // Attempt 1 WRONG -> reshuffle 4 options for Attempt 2, do NOT reveal answer yet!
    db.prepare(
      `INSERT INTO answers (session_id, session_question_id, student_id, question_id, attempt_number, selected_option_id, is_correct, points_awarded)
       VALUES (?, ?, ?, ?, 1, ?, 0, 0)`
    ).run(sessionId, sq.id, studentId, sq.question_id, selectedOptionId);

    const reshuffled = shuffleCrypto(allOpts);
    const reshuffledIds = reshuffled.map((o) => o.id);

    db.prepare(
      `UPDATE session_questions SET attempt_count = 1, is_resolved = 0, current_option_order = ? WHERE id = ?`
    ).run(JSON.stringify(reshuffledIds), sq.id);

    const updated = db
      .prepare(`SELECT total_score, total_correct FROM game_sessions WHERE id = ?`)
      .get(sessionId) as { total_score: number; total_correct: number };

    return {
      result: {
        sessionQuestionId: sq.id,
        attemptNumber: 1,
        isCorrect: false,
        pointsAwarded: 0,
        luckEvent,
        isResolved: false,
        needsSecondAttempt: true,
        reshuffledOptions: reshuffled.map((o) => ({ id: o.id, content: o.content })),
        runningScore: updated.total_score,
        runningCorrect: updated.total_correct,
      },
    };
  }

  // Attempt 2
  const pointsAwarded = computeOption2BPoints(luckEvent, 2, isCorrect);
  db.prepare(
    `INSERT INTO answers (session_id, session_question_id, student_id, question_id, attempt_number, selected_option_id, is_correct, points_awarded)
     VALUES (?, ?, ?, ?, 2, ?, ?, ?)`
  ).run(sessionId, sq.id, studentId, sq.question_id, selectedOptionId, isCorrect ? 1 : 0, pointsAwarded);

  db.prepare(
    `UPDATE session_questions SET attempt_count = 2, is_resolved = 1, points_earned = ? WHERE id = ?`
  ).run(pointsAwarded, sq.id);

  if (isCorrect) {
    db.prepare(
      `UPDATE game_sessions
       SET second_try_correct = second_try_correct + 1,
           total_correct = total_correct + 1,
           total_score = total_score + ?
       WHERE id = ?`
    ).run(pointsAwarded, sessionId);
  } else {
    db.prepare(`UPDATE game_sessions SET wrong_both = wrong_both + 1 WHERE id = ?`).run(sessionId);
  }

  const updated = db
    .prepare(`SELECT total_score, total_correct FROM game_sessions WHERE id = ?`)
    .get(sessionId) as { total_score: number; total_correct: number };

  return {
    result: {
      sessionQuestionId: sq.id,
      attemptNumber: 2,
      isCorrect,
      pointsAwarded,
      luckEvent,
      isResolved: true,
      needsSecondAttempt: false,
      correctOptionId: correctOpt.id,
      explanation: sq.explanation,
      runningScore: updated.total_score,
      runningCorrect: updated.total_correct,
    },
  };
}

export function finishIslandGameSession(
  studentId: string,
  sessionId: string
): { error?: string; status?: number; response?: FinishSessionResponse } {
  const sessionRow = db
    .prepare(`SELECT * FROM game_sessions WHERE id = ?`)
    .get(sessionId) as
    | {
        id: string;
        student_id: string;
        island_id: IslandId;
        status: string;
        first_try_correct: number;
        second_try_correct: number;
        wrong_both: number;
        total_correct: number;
        total_score: number;
      }
    | undefined;

  if (!sessionRow || sessionRow.student_id !== studentId) {
    return { status: 404, error: 'Không tìm thấy lượt chơi.' };
  }

  const unresolvedCount = (
    db
      .prepare(`SELECT COUNT(*) as cnt FROM session_questions WHERE session_id = ? AND is_resolved = 0`)
      .get(sessionId) as { cnt: number }
  ).cnt;

  if (unresolvedCount > 0 && sessionRow.status === 'in_progress') {
    return { status: 400, error: `Còn ${unresolvedCount} câu hỏi chưa hoàn thành trong lượt chơi.` };
  }

  // Exact integer math, pass requires >= 5/10 correct answers
  const passed = sessionRow.total_correct >= 5;

  if (sessionRow.status === 'in_progress') {
    db.prepare(
      `UPDATE game_sessions
       SET status = 'completed', passed = ?, completed_at = CURRENT_TIMESTAMP
       WHERE id = ?`
    ).run(passed ? 1 : 0, sessionId);

    ensureStudentIslandProgress(studentId);
    const prevProg = db
      .prepare(`SELECT status, best_score, best_correct FROM island_progress WHERE student_id = ? AND island_id = ?`)
      .get(studentId, sessionRow.island_id) as {
      status: string;
      best_score: number;
      best_correct: number;
    };

    const nextStatus = prevProg.status === 'passed' || passed ? 'passed' : 'in_progress';
    const nextBestScore = Math.max(prevProg.best_score, sessionRow.total_score);
    const nextBestCorrect = Math.max(prevProg.best_correct, sessionRow.total_correct);

    db.prepare(
      `UPDATE island_progress
       SET status = ?, best_score = ?, best_correct = ?, attempts_count = attempts_count + 1,
           last_session_id = ?, updated_at = CURRENT_TIMESTAMP
       WHERE student_id = ? AND island_id = ?`
    ).run(nextStatus, nextBestScore, nextBestCorrect, sessionId, studentId, sessionRow.island_id);
  }

  let newCertificate: CertificateRecord | null = null;
  if (passed) {
    const islandMeta = db
      .prepare(`SELECT certificate_title FROM islands WHERE id = ?`)
      .get(sessionRow.island_id) as { certificate_title: string };

    const existingCert = db
      .prepare(
        `SELECT id, total_score FROM certificates WHERE student_id = ? AND cert_type = 'island' AND island_id = ?`
      )
      .get(studentId, sessionRow.island_id) as { id: string; total_score: number } | undefined;

    if (!existingCert) {
      const certId = crypto.randomUUID();
      const certCode = `DAO-${sessionRow.island_id.slice(0, 3).toUpperCase()}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
      const settings = getSchoolSettings();
      const sig = settings.teacherDisplayName || settings.teacherTitle || 'Giáo viên Chủ nhiệm';
      db.prepare(
        `INSERT INTO certificates (id, student_id, cert_type, island_id, title, total_score, first_try_correct, second_try_correct, total_correct, islands_completed, certificate_code, teacher_signature)
         VALUES (?, ?, 'island', ?, ?, ?, ?, ?, ?, 1, ?, ?)`
      ).run(
        certId,
        studentId,
        sessionRow.island_id,
        islandMeta.certificate_title,
        sessionRow.total_score,
        sessionRow.first_try_correct,
        sessionRow.second_try_correct,
        sessionRow.total_correct,
        certCode,
        sig
      );
      writeAuditLog('system', studentId, 'ISSUE_ISLAND_CERTIFICATE', 'certificate', certId, sessionRow.island_id);
    } else if (sessionRow.total_score > existingCert.total_score) {
      db.prepare(
        `UPDATE certificates
         SET total_score = ?, first_try_correct = ?, second_try_correct = ?, total_correct = ?, issued_at = CURRENT_TIMESTAMP
         WHERE id = ?`
      ).run(
        sessionRow.total_score,
        sessionRow.first_try_correct,
        sessionRow.second_try_correct,
        sessionRow.total_correct,
        existingCert.id
      );
    }
  }

  const progress = getStudentProgressMap(studentId);
  const allPassed = ISLAND_IDS.every((id) => progress[id]?.status === 'passed');

  if (allPassed) {
    // Auto-issue or refresh grand certificate only when all 4 islands passed
    const grandRow = db
      .prepare(`SELECT id, total_score FROM certificates WHERE student_id = ? AND cert_type = 'grand'`)
      .get(studentId) as { id: string; total_score: number } | undefined;

    const sumScore = ISLAND_IDS.reduce((acc, id) => acc + (progress[id]?.bestScore ?? 0), 0);
    const sumCorrect = ISLAND_IDS.reduce((acc, id) => acc + (progress[id]?.bestCorrect ?? 0), 0);

    if (grandRow && sumScore > grandRow.total_score) {
      db.prepare(
        `UPDATE certificates SET total_score = ?, total_correct = ?, issued_at = CURRENT_TIMESTAMP WHERE id = ?`
      ).run(sumScore, sumCorrect, grandRow.id);
    }
  }

  const certificates = getStudentCertificates(studentId);
  if (passed) {
    newCertificate =
      certificates.find((c) => c.certType === 'island' && c.islandId === sessionRow.island_id) ?? null;
  }

  return {
    response: {
      session: buildGameSessionState(sessionId)!,
      passed,
      newCertificate,
      grandCertificateReady: allPassed,
      progress,
      certificates,
      treasureUnlocked: allPassed,
    },
  };
}

export function getSessionReviewDetails(
  studentId: string,
  sessionId: string
): {
  error?: string;
  status?: number;
  items?: Array<{
    order: number;
    prompt: string;
    topic: string;
    pointsEarned: number;
    correctContent: string;
    explanation: string;
    attempts: Array<{ attemptNumber: number; selectedContent: string; isCorrect: boolean }>;
  }>;
} {
  const session = db
    .prepare(`SELECT student_id, status FROM game_sessions WHERE id = ?`)
    .get(sessionId) as { student_id: string; status: string } | undefined;

  if (!session || session.student_id !== studentId) {
    return { status: 404, error: 'Không tìm thấy lượt chơi.' };
  }
  if (session.status !== 'completed') {
    return { status: 403, error: 'Chỉ được xem lại lời giải sau khi hoàn thành lượt chơi.' };
  }

  const sqRows = db
    .prepare(
      `SELECT sq.id, sq.question_id, sq.question_order, sq.points_earned, q.prompt, q.topic, q.explanation
       FROM session_questions sq
       JOIN questions q ON q.id = sq.question_id
       WHERE sq.session_id = ?
       ORDER BY sq.question_order ASC`
    )
    .all(sessionId) as Array<{
    id: string;
    question_id: string;
    question_order: number;
    points_earned: number;
    prompt: string;
    topic: string;
    explanation: string;
  }>;

  const items = sqRows.map((sq) => {
    const opts = getOptionsForQuestion(sq.question_id);
    const optMap = new Map(opts.map((o) => [o.id, o]));
    const correctOpt = opts.find((o) => o.isCorrect);

    const ansRows = db
      .prepare(
        `SELECT attempt_number, selected_option_id, is_correct
         FROM answers WHERE session_question_id = ? ORDER BY attempt_number ASC`
      )
      .all(sq.id) as Array<{ attempt_number: number; selected_option_id: string; is_correct: number }>;

    return {
      order: sq.question_order,
      prompt: sq.prompt,
      topic: sq.topic,
      pointsEarned: sq.points_earned,
      correctContent: correctOpt?.content ?? '',
      explanation: sq.explanation,
      attempts: ansRows.map((a) => ({
        attemptNumber: a.attempt_number,
        selectedContent: optMap.get(a.selected_option_id)?.content ?? '',
        isCorrect: a.is_correct === 1,
      })),
    };
  });

  return { items };
}

export function issueGrandTreasureCertificate(studentId: string): {
  error?: string;
  status?: number;
  certificate?: CertificateRecord;
  certificates?: CertificateRecord[];
} {
  const progress = getStudentProgressMap(studentId);
  const completedCount = ISLAND_IDS.filter((id) => progress[id]?.status === 'passed').length;

  if (completedCount < 4) {
    return {
      status: 403,
      error: `Cổng Kho Báu Tri Thức chỉ mở khi đã vượt qua cả 4 hòn đảo (hiện tại: ${completedCount}/4).`,
    };
  }

  const existing = db
    .prepare(`SELECT id FROM certificates WHERE student_id = ? AND cert_type = 'grand'`)
    .get(studentId) as { id: string } | undefined;

  const sumScore = ISLAND_IDS.reduce((acc, id) => acc + (progress[id]?.bestScore ?? 0), 0);
  const sumCorrect = ISLAND_IDS.reduce((acc, id) => acc + (progress[id]?.bestCorrect ?? 0), 0);

  if (!existing) {
    const certId = crypto.randomUUID();
    const certCode = `KHOBAU-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
    const settings = getSchoolSettings();
    const sig = settings.teacherDisplayName || settings.teacherTitle || 'Giáo viên Chủ nhiệm';
    db.prepare(
      `INSERT INTO certificates (id, student_id, cert_type, island_id, title, total_score, first_try_correct, second_try_correct, total_correct, islands_completed, certificate_code, teacher_signature)
       VALUES (?, ?, 'grand', NULL, 'Nhà thám hiểm tri thức xuất sắc', ?, 0, 0, ?, 4, ?, ?)`
    ).run(certId, studentId, sumScore, sumCorrect, certCode, sig);
    writeAuditLog('system', studentId, 'ISSUE_GRAND_CERTIFICATE', 'certificate', certId, `score=${sumScore}`);
  }

  const certificates = getStudentCertificates(studentId);
  const certificate = certificates.find((c) => c.certType === 'grand')!;
  return { certificate, certificates };
}
