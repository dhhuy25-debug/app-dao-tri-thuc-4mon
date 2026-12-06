import type {
  AdminOverviewStats,
  AdminQuestionRow,
  AdminStudentRow,
  AuditLogEntry,
  AvatarId,
  BootSessionPayload,
  CertificateRecord,
  ClassInfo,
  DifficultyLevel,
  FinishSessionResponse,
  GameSessionState,
  IslandId,
  SchoolSettings,
  StudentProfile,
  StudentSessionPayload,
  SubmitAnswerResult,
  TeacherProfile,
} from '../types/game.ts';

// Token stored exclusively in JS memory (never localStorage/sessionStorage)
let memoryToken: string | null = null;
let memoryRole: 'student' | 'teacher' | null = null;

export function setSessionAuth(token: string | null, role: 'student' | 'teacher' | null): void {
  memoryToken = token;
  memoryRole = role;
}

export function getSessionRole(): 'student' | 'teacher' | null {
  return memoryRole;
}

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
  }
}

async function apiFetch<T>(url: string, options: RequestInit = {}): Promise<T> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(options.headers as Record<string, string> | undefined),
  };
  if (memoryToken) {
    headers.Authorization = `Bearer ${memoryToken}`;
  }

  const res = await fetch(url, { ...options, credentials: 'include', headers });
  const data = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) {
    throw new ApiError(data.error || `Lỗi kết nối máy chủ (${res.status})`, res.status);
  }
  return data;
}

export async function fetchBootSession(): Promise<BootSessionPayload> {
  return apiFetch<BootSessionPayload>('/api/auth/session');
}

// ================= STUDENT AUTH & GAMEPLAY =================
export async function loginStudentByCode(code: string): Promise<StudentSessionPayload> {
  const res = await apiFetch<StudentSessionPayload>('/api/auth/student-login', {
    method: 'POST',
    body: JSON.stringify({ code, deviceLabel: navigator.userAgent.slice(0, 60) }),
  });
  setSessionAuth(res.token, 'student');
  return res;
}

export async function loginDemoStudent(
  fullName: string,
  avatarId: AvatarId
): Promise<StudentSessionPayload & { issuedDemoCode: string }> {
  const res = await apiFetch<StudentSessionPayload & { issuedDemoCode: string }>(
    '/api/auth/demo-student',
    {
      method: 'POST',
      body: JSON.stringify({ fullName, avatarId, deviceLabel: navigator.userAgent.slice(0, 60) }),
    }
  );
  setSessionAuth(res.token, 'student');
  return res;
}

export async function fetchStudentMe(): Promise<Omit<StudentSessionPayload, 'token'>> {
  return apiFetch('/api/student/me');
}

export async function updateStudentAvatar(avatarId: AvatarId): Promise<{ student: StudentProfile }> {
  return apiFetch('/api/student/avatar', {
    method: 'PATCH',
    body: JSON.stringify({ avatarId }),
  });
}

export async function logoutSession(): Promise<void> {
  try {
    await apiFetch('/api/auth/logout', { method: 'POST' });
  } catch {
    // Ignore logout network error and still clear client memory
  } finally {
    setSessionAuth(null, null);
  }
}

export async function startIslandSession(islandId: IslandId): Promise<{ session: GameSessionState }> {
  return apiFetch(`/api/game/islands/${encodeURIComponent(islandId)}/start`, {
    method: 'POST',
  });
}

export async function fetchGameSession(sessionId: string): Promise<{ session: GameSessionState }> {
  return apiFetch(`/api/game/sessions/${encodeURIComponent(sessionId)}`);
}

export async function submitGameAnswer(
  sessionId: string,
  sessionQuestionId: string,
  selectedOptionId: string
): Promise<SubmitAnswerResult> {
  return apiFetch(`/api/game/sessions/${encodeURIComponent(sessionId)}/answer`, {
    method: 'POST',
    body: JSON.stringify({ sessionQuestionId, selectedOptionId }),
  });
}

export async function finishGameSession(sessionId: string): Promise<FinishSessionResponse> {
  return apiFetch(`/api/game/sessions/${encodeURIComponent(sessionId)}/finish`, {
    method: 'POST',
  });
}

export async function fetchSessionReview(sessionId: string): Promise<{
  items: Array<{
    order: number;
    prompt: string;
    topic: string;
    pointsEarned: number;
    correctContent: string;
    explanation: string;
    attempts: Array<{ attemptNumber: number; selectedContent: string; isCorrect: boolean }>;
  }>;
}> {
  return apiFetch(`/api/game/sessions/${encodeURIComponent(sessionId)}/review`);
}

export async function claimGrandTreasure(): Promise<{
  certificate: CertificateRecord;
  certificates: CertificateRecord[];
}> {
  return apiFetch('/api/student/treasure/claim', { method: 'POST' });
}

// ================= TEACHER AUTH & ADMIN =================
export async function fetchTeacherSetupStatus(): Promise<{
  needsFirstRunSetup: boolean;
  envOverrideActive: boolean;
}> {
  return apiFetch('/api/teacher/setup-status');
}

export async function setupFirstTeacher(payload: {
  username: string;
  displayName: string;
  password: string;
}): Promise<{ token: string; teacher: TeacherProfile }> {
  const res = await apiFetch<{ token: string; teacher: TeacherProfile }>('/api/teacher/setup', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  setSessionAuth(res.token, 'teacher');
  return res;
}

export async function loginTeacher(payload: {
  username: string;
  password: string;
}): Promise<{ token: string; teacher: TeacherProfile }> {
  const res = await apiFetch<{ token: string; teacher: TeacherProfile }>('/api/teacher/login', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  setSessionAuth(res.token, 'teacher');
  return res;
}

export async function updateTeacherProfileSettings(payload: {
  schoolName?: string;
  teacherDisplayName?: string;
  teacherTitle?: string;
}): Promise<{ schoolSettings: SchoolSettings; teacher: TeacherProfile }> {
  return apiFetch('/api/teacher/profile-settings', {
    method: 'PUT',
    body: JSON.stringify(payload),
  });
}

export async function fetchAdminOverview(): Promise<AdminOverviewStats> {
  return apiFetch('/api/teacher/overview');
}

export async function fetchAdminClasses(): Promise<{ classes: ClassInfo[] }> {
  return apiFetch('/api/teacher/classes');
}

export async function createAdminClass(payload: {
  name: string;
  gradeLevel: string;
  schoolYear: string;
}): Promise<{ classInfo: ClassInfo }> {
  return apiFetch('/api/teacher/classes', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function fetchAdminStudents(): Promise<{ students: AdminStudentRow[] }> {
  return apiFetch('/api/teacher/students');
}

export async function createAdminStudent(payload: {
  fullName: string;
  classId: string;
  avatarId: AvatarId;
}): Promise<{ id: string; studentCode: string }> {
  return apiFetch('/api/teacher/students', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function updateAdminStudent(
  studentId: string,
  payload: { fullName?: string; classId?: string; isActive?: boolean; avatarId?: AvatarId }
): Promise<{ ok: boolean }> {
  return apiFetch(`/api/teacher/students/${encodeURIComponent(studentId)}`, {
    method: 'PATCH',
    body: JSON.stringify(payload),
  });
}

export async function regenerateStudentCode(studentId: string): Promise<{ studentCode: string }> {
  return apiFetch(`/api/teacher/students/${encodeURIComponent(studentId)}/regenerate-code`, {
    method: 'POST',
  });
}

export async function revokeStudentSessions(studentId: string): Promise<{ ok: boolean }> {
  return apiFetch(`/api/teacher/students/${encodeURIComponent(studentId)}/revoke-sessions`, {
    method: 'POST',
  });
}

export async function deleteAdminStudent(studentId: string): Promise<{ ok: boolean }> {
  return apiFetch(`/api/teacher/students/${encodeURIComponent(studentId)}`, {
    method: 'DELETE',
  });
}

export async function fetchAdminStudentHistory(studentId: string): Promise<{
  history: Array<{
    id: string;
    island_id: IslandId;
    island_title: string;
    status: string;
    total_score: number;
    first_try_correct: number;
    second_try_correct: number;
    wrong_both: number;
    total_correct: number;
    passed: number;
    started_at: string;
    completed_at: string | null;
  }>;
}> {
  return apiFetch(`/api/teacher/students/${encodeURIComponent(studentId)}/history`);
}

export async function fetchAdminQuestions(islandId?: IslandId): Promise<{ questions: AdminQuestionRow[] }> {
  const qs = islandId ? `?islandId=${encodeURIComponent(islandId)}` : '';
  return apiFetch(`/api/teacher/questions${qs}`);
}

export async function createAdminQuestion(payload: {
  islandId: IslandId;
  topic: string;
  difficulty: DifficultyLevel;
  prompt: string;
  imageUrl?: string | null;
  explanation: string;
  options: [string, string, string, string];
  correctIndex: number;
}): Promise<{ id: string }> {
  return apiFetch('/api/teacher/questions', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function updateAdminQuestion(
  questionId: string,
  payload: {
    islandId: IslandId;
    topic: string;
    difficulty: DifficultyLevel;
    prompt: string;
    imageUrl?: string | null;
    explanation: string;
    options: [string, string, string, string];
    correctIndex: number;
    isActive: boolean;
  }
): Promise<{ ok: boolean }> {
  return apiFetch(`/api/teacher/questions/${encodeURIComponent(questionId)}`, {
    method: 'PUT',
    body: JSON.stringify(payload),
  });
}

export async function deleteAdminQuestion(questionId: string): Promise<{ ok: boolean }> {
  return apiFetch(`/api/teacher/questions/${encodeURIComponent(questionId)}`, {
    method: 'DELETE',
  });
}

export async function clearAllAdminQuestions(): Promise<{
  ok: boolean;
  remainingCount: number;
  activeCount: number;
}> {
  return apiFetch('/api/teacher/questions', {
    method: 'DELETE',
  });
}

export async function importAdminQuestions(
  items: Array<Record<string, unknown>>
): Promise<{ importedCount: number }> {
  return apiFetch('/api/teacher/questions/import', {
    method: 'POST',
    body: JSON.stringify({ items }),
  });
}

export async function fetchAdminCertificates(): Promise<{ certificates: CertificateRecord[] }> {
  return apiFetch('/api/teacher/certificates');
}

export async function fetchAdminAuditLogs(): Promise<{ logs: AuditLogEntry[] }> {
  return apiFetch('/api/teacher/audit-logs');
}

export async function fetchAdminBackup(): Promise<Record<string, unknown>> {
  return apiFetch('/api/teacher/backup');
}
