export type IslandId = 'math' | 'science' | 'vietnamese' | 'history_geo';

export type AvatarId = 'owl' | 'fox' | 'cat' | 'corgi';

export type DifficultyLevel = 'Nhận biết' | 'Thông hiểu' | 'Vận dụng';

export type IslandStatus = 'not_started' | 'in_progress' | 'passed';

export interface SchoolSettings {
  schoolName: string;
  teacherTitle: string;
  teacherDisplayName: string;
  rememberedTeacherUsername: string;
}

export interface BootSessionPayload {
  schoolSettings: SchoolSettings;
  role: 'student' | 'teacher' | null;
  studentPayload?: Omit<StudentSessionPayload, 'token'>;
  teacher?: TeacherProfile;
}

export interface StudentProfile {
  id: string;
  fullName: string;
  classId: string;
  className: string;
  avatarId: AvatarId;
  isActive: boolean;
}

export interface IslandProgressSummary {
  islandId: IslandId;
  status: IslandStatus;
  bestScore: number;
  bestCorrect: number;
  attemptsCount: number;
  lastSessionId: string | null;
  updatedAt: string;
}

export interface CertificateRecord {
  id: string;
  studentId: string;
  studentName?: string;
  className?: string;
  certType: 'island' | 'grand';
  islandId: IslandId | null;
  islandTitle?: string;
  title: string;
  totalScore: number;
  firstTryCorrect: number;
  secondTryCorrect: number;
  totalCorrect: number;
  islandsCompleted: number;
  certificateCode: string;
  teacherSignature: string;
  issuedAt: string;
}

export interface StudentSessionPayload {
  token: string;
  student: StudentProfile;
  progress: Record<IslandId, IslandProgressSummary>;
  certificates: CertificateRecord[];
  treasureUnlocked: boolean;
}

export type LuckEventType =
  | 'normal'
  | 'lucky_star'
  | 'hint_hammer'
  | 'trap_challenge'
  | 'shield_charm';

export interface ClientOption {
  id: string;
  content: string;
}

export interface ClientSessionQuestion {
  sessionQuestionId: string;
  questionId: string;
  order: number;
  topic: string;
  difficulty: DifficultyLevel;
  prompt: string;
  imageUrl: string | null;
  attemptCount: number;
  isResolved: boolean;
  pointsEarned: number;
  luckEvent: LuckEventType;
  eliminatedOptionId: string | null;
  options: ClientOption[];
}

export interface GameSessionState {
  sessionId: string;
  islandId: IslandId;
  islandTitle: string;
  subjectName: string;
  status: 'in_progress' | 'completed';
  totalQuestions: number;
  firstTryCorrect: number;
  secondTryCorrect: number;
  wrongBoth: number;
  totalCorrect: number;
  totalScore: number;
  passed: boolean;
  startedAt: string;
  completedAt: string | null;
  questions: ClientSessionQuestion[];
}

export interface SubmitAnswerResult {
  sessionQuestionId: string;
  attemptNumber: 1 | 2;
  isCorrect: boolean;
  pointsAwarded: number;
  luckEvent: LuckEventType;
  isResolved: boolean;
  needsSecondAttempt: boolean;
  reshuffledOptions?: ClientOption[];
  correctOptionId?: string;
  explanation?: string;
  runningScore: number;
  runningCorrect: number;
}

export interface FinishSessionResponse {
  session: GameSessionState;
  passed: boolean;
  newCertificate: CertificateRecord | null;
  grandCertificateReady: boolean;
  progress: Record<IslandId, IslandProgressSummary>;
  certificates: CertificateRecord[];
  treasureUnlocked: boolean;
}

// Teacher Admin Types
export interface TeacherProfile {
  id: string;
  username: string;
  displayName: string;
  role: string;
}

export interface ClassInfo {
  id: string;
  name: string;
  gradeLevel: string;
  schoolYear: string;
}

export interface AdminStudentRow {
  id: string;
  fullName: string;
  classId: string;
  className: string;
  studentCode: string;
  avatarId: AvatarId;
  isActive: boolean;
  activeSessionCount: number;
  createdAt: string;
  scores: Record<IslandId, number>;
  statuses: Record<IslandId, IslandStatus>;
  totalScore: number;
  islandsPassed: number;
  journeyCompleted: boolean;
}

export interface AdminQuestionOption {
  id: string;
  optionIndex: number;
  content: string;
  isCorrect: boolean;
}

export interface AdminQuestionRow {
  id: string;
  islandId: IslandId;
  topic: string;
  difficulty: DifficultyLevel;
  prompt: string;
  imageUrl: string | null;
  explanation: string;
  isActive: boolean;
  options: AdminQuestionOption[];
  updatedAt: string;
}

export interface AdminOverviewStats {
  totalStudents: number;
  participatingStudents: number;
  completedAllFourCount: number;
  totalGameSessions: number;
  totalCertificates: number;
  subjectStats: Array<{
    islandId: IslandId;
    title: string;
    subjectName: string;
    activeQuestionsCount: number;
    avgScore: number;
    passRate: number;
    passedCount: number;
  }>;
}

export interface AuditLogEntry {
  id: number;
  actorType: string;
  actorId: string;
  action: string;
  targetType: string | null;
  targetId: string | null;
  details: string | null;
  createdAt: string;
}
