import { useEffect, useMemo, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import * as XLSX from 'xlsx';
import {
  ArrowLeft,
  Award,
  BarChart3,
  BookOpen,
  Building2,
  CheckCircle2,
  Database,
  Download,
  Edit3,
  Eye,
  FileSpreadsheet,
  FileText,
  History,
  KeyRound,
  Loader2,
  Lock,
  LogOut,
  Plus,
  Printer,
  RefreshCw,
  Save,
  Search,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  Unlock,
  Upload,
  Users,
  X,
} from 'lucide-react';
import { AVATAR_OPTIONS, ISLAND_BY_ID, ISLAND_CONFIGS } from '../data/islands.ts';
import {
  ApiError,
  clearAllAdminQuestions,
  createAdminClass,
  createAdminQuestion,
  createAdminStudent,
  deleteAdminQuestion,
  deleteAdminStudent,
  fetchAdminAuditLogs,
  fetchAdminBackup,
  fetchAdminCertificates,
  fetchAdminClasses,
  fetchAdminOverview,
  fetchAdminQuestions,
  fetchAdminStudentHistory,
  fetchAdminStudents,
  fetchBootSession,
  fetchTeacherSetupStatus,
  importAdminQuestions,
  loginTeacher,
  logoutSession,
  regenerateStudentCode,
  revokeStudentSessions,
  setSessionAuth,
  setupFirstTeacher,
  updateAdminQuestion,
  updateAdminStudent,
  updateTeacherProfileSettings,
} from '../lib/api.ts';
import { downloadCertificatePdf, downloadCertificatePng } from '../lib/certificateExport.ts';
import type {
  AdminOverviewStats,
  AdminQuestionRow,
  AdminStudentRow,
  AuditLogEntry,
  AvatarId,
  CertificateRecord,
  ClassInfo,
  DifficultyLevel,
  IslandId,
  SchoolSettings,
  TeacherProfile,
} from '../types/game.ts';
import { CertificateModal } from './CertificateModal.tsx';

interface TeacherPortalProps {
  schoolSettings?: SchoolSettings;
  initialTeacher?: TeacherProfile | null;
  onSchoolSettingsUpdated?: (next: SchoolSettings) => void;
  onBackToStudentLogin: () => void;
}

type AdminTab = 'overview' | 'students' | 'questions' | 'results' | 'certificates';

export function TeacherPortal({
  schoolSettings,
  initialTeacher,
  onSchoolSettingsUpdated,
  onBackToStudentLogin,
}: TeacherPortalProps) {
  const [teacher, setTeacher] = useState<TeacherProfile | null>(initialTeacher ?? null);
  const [setupStatus, setSetupStatus] = useState<{
    needsFirstRunSetup: boolean;
    envOverrideActive: boolean;
  } | null>(null);
  const [setupStatusError, setSetupStatusError] = useState<string | null>(null);

  // Auth Form State
  const [authUser, setAuthUser] = useState(schoolSettings?.rememberedTeacherUsername ?? '');
  const [authDisplay, setAuthDisplay] = useState('');
  const [authPass, setAuthPass] = useState('');
  const [authLoading, setAuthLoading] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  // School & Teacher Profile State
  const [profileSchoolName, setProfileSchoolName] = useState(schoolSettings?.schoolName ?? '');
  const [profileTeacherName, setProfileTeacherName] = useState(
    initialTeacher?.displayName ?? schoolSettings?.teacherDisplayName ?? ''
  );
  const [profileTeacherTitle, setProfileTeacherTitle] = useState(
    schoolSettings?.teacherTitle ?? 'Giáo viên Chủ nhiệm'
  );
  const [savingProfile, setSavingProfile] = useState(false);

  // Dashboard State
  const [activeTab, setActiveTab] = useState<AdminTab>('overview');
  const [overview, setOverview] = useState<AdminOverviewStats | null>(null);
  const [classes, setClasses] = useState<ClassInfo[]>([]);
  const [students, setStudents] = useState<AdminStudentRow[]>([]);
  const [questions, setQuestions] = useState<AdminQuestionRow[]>([]);
  const [certificates, setCertificates] = useState<CertificateRecord[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLogEntry[]>([]);
  const [dashboardLoading, setDashboardLoading] = useState(false);
  const [dashboardError, setDashboardError] = useState<string | null>(null);
  const [bannerMsg, setBannerMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const didInitAuthUserRef = useRef(false);
  const bannerTimerRef = useRef<number | null>(null);

  // Student Tab Filters & Forms
  const [studentSearch, setStudentSearch] = useState('');
  const [newStudentName, setNewStudentName] = useState('');
  const [newStudentClassId, setNewStudentClassId] = useState('');
  const [newStudentAvatar, setNewStudentAvatar] = useState<AvatarId>('owl');
  const [newClassName, setNewClassName] = useState('');
  const [editingStudent, setEditingStudent] = useState<AdminStudentRow | null>(null);
  const [pendingDeleteStudent, setPendingDeleteStudent] = useState<AdminStudentRow | null>(null);
  const [historyModal, setHistoryModal] = useState<{
    studentName: string;
    rows: Array<{
      id: string;
      island_title: string;
      status: string;
      total_score: number;
      first_try_correct: number;
      second_try_correct: number;
      total_correct: number;
      passed: number;
      started_at: string;
    }>;
  } | null>(null);
  const [printSlipMode, setPrintSlipMode] = useState(false);

  // Question Tab Filters & Editor
  const [qIslandFilter, setQIslandFilter] = useState<IslandId | 'all'>('all');
  const [qDiffFilter, setQDiffFilter] = useState<DifficultyLevel | 'all'>('all');
  const [qTopicFilter, setQTopicFilter] = useState('');
  const [qSearch, setQSearch] = useState('');
  const [editingQuestion, setEditingQuestion] = useState<AdminQuestionRow | null>(null);
  const [creatingQuestion, setCreatingQuestion] = useState(false);
  const [previewQuestion, setPreviewQuestion] = useState<AdminQuestionRow | null>(null);
  const [confirmClearQuestions, setConfirmClearQuestions] = useState(false);
  const [clearingQuestions, setClearingQuestions] = useState(false);

  const [qForm, setQForm] = useState<{
    islandId: IslandId;
    topic: string;
    difficulty: DifficultyLevel;
    prompt: string;
    imageUrl: string;
    explanation: string;
    opt0: string;
    opt1: string;
    opt2: string;
    opt3: string;
    correctIndex: number;
    isActive: boolean;
  }>({
    islandId: 'math',
    topic: '',
    difficulty: 'Thông hiểu',
    prompt: '',
    imageUrl: '',
    explanation: '',
    opt0: '',
    opt1: '',
    opt2: '',
    opt3: '',
    correctIndex: 0,
    isActive: true,
  });

  // Certificate Preview State
  const [previewCert, setPreviewCert] = useState<CertificateRecord | null>(null);
  const [batchPrintCerts, setBatchPrintCerts] = useState(false);

  async function checkSetupStatus() {
    setSetupStatusError(null);
    try {
      const s = await fetchTeacherSetupStatus();
      setSetupStatus(s);
    } catch (err) {
      setSetupStatusError(
        err instanceof Error ? err.message : 'Không thể kết nối máy chủ kiểm tra tài khoản giáo viên.'
      );
    }
  }

  useEffect(() => {
    void checkSetupStatus();

    return () => {
      if (bannerTimerRef.current !== null) {
        window.clearTimeout(bannerTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (!schoolSettings) return;
    if (!didInitAuthUserRef.current && schoolSettings.rememberedTeacherUsername) {
      setAuthUser(schoolSettings.rememberedTeacherUsername);
      didInitAuthUserRef.current = true;
    }
    setProfileSchoolName(schoolSettings.schoolName ?? '');
    setProfileTeacherTitle(schoolSettings.teacherTitle || 'Giáo viên Chủ nhiệm');
    if (schoolSettings.teacherDisplayName) {
      setProfileTeacherName((prev) => prev || schoolSettings.teacherDisplayName);
    }
  }, [schoolSettings]);

  useEffect(() => {
    let active = true;
    if (initialTeacher) {
      setTeacher(initialTeacher);
      setProfileTeacherName(initialTeacher.displayName);
      void refreshAllAdminData();
    } else {
      fetchBootSession()
        .then((boot) => {
          if (!active) return;
          if (boot.role === 'teacher' && boot.teacher) {
            setSessionAuth(null, 'teacher');
            setTeacher(boot.teacher);
            setProfileTeacherName(boot.teacher.displayName);
            void refreshAllAdminData();
          }
        })
        .catch(() => {});
    }
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialTeacher]);

  async function refreshAllAdminData() {
    setDashboardLoading(true);
    setDashboardError(null);
    try {
      const [ov, cls, stu, qs, certs, logs] = await Promise.all([
        fetchAdminOverview(),
        fetchAdminClasses(),
        fetchAdminStudents(),
        fetchAdminQuestions(),
        fetchAdminCertificates(),
        fetchAdminAuditLogs(),
      ]);
      setOverview(ov);
      setClasses(cls.classes);
      if (cls.classes.length > 0 && !cls.classes.some((c) => c.id === newStudentClassId)) {
        setNewStudentClassId(cls.classes[0].id);
      }
      setStudents(stu.students);
      setQuestions(qs.questions);
      setCertificates(certs.certificates);
      setAuditLogs(logs.logs);
    } catch (err) {
      if (err instanceof ApiError && (err.status === 401 || err.status === 403)) {
        setSessionAuth(null, null);
        setTeacher(null);
        setOverview(null);
        setAuthError('Phiên đăng nhập giáo viên đã hết hạn. Vui lòng đăng nhập lại.');
        return;
      }
      const msg = err instanceof Error ? err.message : 'Không thể tải dữ liệu quản trị.';
      setDashboardError(msg);
      throw err;
    } finally {
      setDashboardLoading(false);
    }
  }

  async function handleAuthSubmit(e: FormEvent) {
    e.preventDefault();
    setAuthError(null);
    setAuthLoading(true);
    try {
      const res = setupStatus?.needsFirstRunSetup
        ? await setupFirstTeacher({
            username: authUser,
            displayName: authDisplay,
            password: authPass,
          })
        : await loginTeacher({ username: authUser, password: authPass });
      setTeacher(res.teacher);
      setProfileTeacherName(res.teacher.displayName);
      await refreshAllAdminData();
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Đăng nhập giáo viên thất bại.');
    } finally {
      setAuthLoading(false);
    }
  }

  async function handleSaveProfileSettings(e: FormEvent) {
    e.preventDefault();
    setSavingProfile(true);
    try {
      const res = await updateTeacherProfileSettings({
        schoolName: profileSchoolName,
        teacherDisplayName: profileTeacherName,
        teacherTitle: profileTeacherTitle,
      });
      setTeacher(res.teacher);
      onSchoolSettingsUpdated?.(res.schoolSettings);
      await refreshAllAdminData();
      showMsg('ok', 'Đã lưu và ghi nhớ tên trường cùng thông tin giáo viên.');
    } catch (err) {
      showMsg('err', err instanceof Error ? err.message : 'Không thể lưu thông tin trường và giáo viên.');
    } finally {
      setSavingProfile(false);
    }
  }

  async function handleTeacherLogout() {
    await logoutSession();
    setTeacher(null);
    setOverview(null);
    onBackToStudentLogin();
  }

  function showMsg(type: 'ok' | 'err', text: string) {
    if (bannerTimerRef.current !== null) {
      window.clearTimeout(bannerTimerRef.current);
      bannerTimerRef.current = null;
    }
    setBannerMsg({ type, text });
    bannerTimerRef.current = window.setTimeout(
      () => {
        setBannerMsg(null);
        bannerTimerRef.current = null;
      },
      type === 'err' ? 10000 : 6000
    );
  }

  // ================= STUDENT HANDLERS =================
  async function handleCreateClass(e: FormEvent) {
    e.preventDefault();
    if (!newClassName.trim()) return;
    try {
      const res = await createAdminClass({
        name: newClassName.trim(),
        gradeLevel: `Khối ${newClassName.trim().charAt(0) || '5'}`,
        schoolYear: '2025-2026',
      });
      setNewClassName('');
      setNewStudentClassId(res.classInfo.id);
      await refreshAllAdminData();
      showMsg('ok', `Đã thêm lớp ${res.classInfo.name}.`);
    } catch (err) {
      showMsg('err', err instanceof Error ? err.message : 'Lỗi tạo lớp.');
    }
  }

  async function handleCreateStudent(e: FormEvent) {
    e.preventDefault();
    if (!newStudentName.trim() || !newStudentClassId) return;
    try {
      const res = await createAdminStudent({
        fullName: newStudentName.trim(),
        classId: newStudentClassId,
        avatarId: newStudentAvatar,
      });
      setNewStudentName('');
      await refreshAllAdminData();
      showMsg('ok', `Đã tạo học sinh mới với mã đăng nhập: ${res.studentCode}`);
    } catch (err) {
      showMsg('err', err instanceof Error ? err.message : 'Lỗi tạo học sinh.');
    }
  }

  async function handleSaveStudentEdit(e: FormEvent) {
    e.preventDefault();
    if (!editingStudent) return;
    try {
      await updateAdminStudent(editingStudent.id, {
        fullName: editingStudent.fullName,
        classId: editingStudent.classId,
        avatarId: editingStudent.avatarId,
      });
      setEditingStudent(null);
      await refreshAllAdminData();
      showMsg('ok', 'Đã cập nhật thông tin học sinh.');
    } catch (err) {
      showMsg('err', err instanceof Error ? err.message : 'Lỗi cập nhật học sinh.');
    }
  }

  async function handleToggleStudentLock(s: AdminStudentRow) {
    try {
      await updateAdminStudent(s.id, { isActive: !s.isActive });
      await refreshAllAdminData();
      showMsg('ok', s.isActive ? `Đã khóa mã của ${s.fullName}.` : `Đã mở khóa mã của ${s.fullName}.`);
    } catch (err) {
      showMsg('err', err instanceof Error ? err.message : 'Lỗi cập nhật trạng thái.');
    }
  }

  async function handleRegenerateCode(s: AdminStudentRow) {
    try {
      const res = await regenerateStudentCode(s.id);
      await refreshAllAdminData();
      showMsg('ok', `Mã mới của ${s.fullName}: ${res.studentCode}`);
    } catch (err) {
      showMsg('err', err instanceof Error ? err.message : 'Không thể cấp lại mã.');
    }
  }

  async function handleRevokeSessions(s: AdminStudentRow) {
    try {
      await revokeStudentSessions(s.id);
      await refreshAllAdminData();
      showMsg('ok', `Đã thu hồi các phiên đăng nhập của ${s.fullName}.`);
    } catch (err) {
      showMsg('err', err instanceof Error ? err.message : 'Lỗi thu hồi phiên.');
    }
  }

  async function handleDeleteStudent(s: AdminStudentRow) {
    try {
      await deleteAdminStudent(s.id);
      setPendingDeleteStudent(null);
      await refreshAllAdminData();
      showMsg('ok', `Đã xóa học sinh ${s.fullName}.`);
    } catch (err) {
      showMsg('err', err instanceof Error ? err.message : 'Lỗi xóa học sinh.');
    }
  }

  async function handleViewHistory(s: AdminStudentRow) {
    try {
      const res = await fetchAdminStudentHistory(s.id);
      setHistoryModal({ studentName: s.fullName, rows: res.history });
    } catch (err) {
      showMsg('err', err instanceof Error ? err.message : 'Không thể tải lịch sử.');
    }
  }

  // ================= QUESTION BANK HANDLERS =================
  function openCreateQuestion() {
    setEditingQuestion(null);
    setCreatingQuestion(true);
    setQForm({
      islandId: qIslandFilter === 'all' ? 'math' : qIslandFilter,
      topic: '',
      difficulty: 'Thông hiểu',
      prompt: '',
      imageUrl: '',
      explanation: '',
      opt0: '',
      opt1: '',
      opt2: '',
      opt3: '',
      correctIndex: 0,
      isActive: true,
    });
  }

  function openEditQuestion(q: AdminQuestionRow) {
    setCreatingQuestion(false);
    setEditingQuestion(q);
    const correctIdx = q.options.findIndex((o) => o.isCorrect);
    setQForm({
      islandId: q.islandId,
      topic: q.topic,
      difficulty: q.difficulty,
      prompt: q.prompt,
      imageUrl: q.imageUrl ?? '',
      explanation: q.explanation,
      opt0: q.options[0]?.content ?? '',
      opt1: q.options[1]?.content ?? '',
      opt2: q.options[2]?.content ?? '',
      opt3: q.options[3]?.content ?? '',
      correctIndex: correctIdx >= 0 ? correctIdx : 0,
      isActive: q.isActive,
    });
  }

  async function handleSaveQuestion(e: FormEvent) {
    e.preventDefault();
    const cleanedImg = qForm.imageUrl.trim();
    if (cleanedImg && !/^https?:\/\//i.test(cleanedImg) && !cleanedImg.startsWith('/')) {
      showMsg('err', 'URL hình minh họa phải bắt đầu bằng https://, http:// hoặc /.');
      return;
    }

    const payload = {
      islandId: qForm.islandId,
      topic: qForm.topic,
      difficulty: qForm.difficulty,
      prompt: qForm.prompt,
      imageUrl: cleanedImg || null,
      explanation: qForm.explanation,
      options: [qForm.opt0, qForm.opt1, qForm.opt2, qForm.opt3] as [string, string, string, string],
      correctIndex: qForm.correctIndex,
      isActive: qForm.isActive,
    };

    try {
      if (editingQuestion) {
        await updateAdminQuestion(editingQuestion.id, payload);
        showMsg('ok', 'Đã cập nhật câu hỏi.');
      } else {
        await createAdminQuestion(payload);
        showMsg('ok', 'Đã thêm câu hỏi mới vào ngân hàng.');
      }
      setEditingQuestion(null);
      setCreatingQuestion(false);
      await refreshAllAdminData();
    } catch (err) {
      showMsg('err', err instanceof Error ? err.message : 'Lỗi lưu câu hỏi.');
    }
  }

  async function handleDeleteQuestion(qId: string) {
    try {
      await deleteAdminQuestion(qId);
      await refreshAllAdminData();
      showMsg('ok', 'Đã xóa / lưu trữ câu hỏi.');
    } catch (err) {
      showMsg('err', err instanceof Error ? err.message : 'Lỗi xóa câu hỏi.');
    }
  }

  async function handleClearAllQuestions() {
    setClearingQuestions(true);
    try {
      const res = await clearAllAdminQuestions();
      setConfirmClearQuestions(false);
      await refreshAllAdminData();
      showMsg(
        'ok',
        res.activeCount === 0
          ? 'Đã xóa sạch toàn bộ câu hỏi cũ. Bạn có thể tải bộ câu hỏi mới lên ngay.'
          : `Đã ẩn các câu hỏi từng thi và xóa sạch ngân hàng (${res.activeCount} câu đang hoạt động).`
      );
    } catch (err) {
      showMsg('err', err instanceof Error ? err.message : 'Không thể xóa toàn bộ câu hỏi.');
    } finally {
      setClearingQuestions(false);
    }
  }

  function handleExportQuestionsExcel() {
    const rows = filteredQuestions.map((q) => {
      const corrIdx = q.options.findIndex((o) => o.isCorrect);
      return {
        'Mã câu hỏi': q.id,
        'Môn học': ISLAND_BY_ID[q.islandId]?.subjectName ?? q.islandId,
        'Chủ đề': q.topic,
        'Mức độ': q.difficulty,
        'Câu hỏi': q.prompt,
        'Đáp án A': q.options[0]?.content ?? '',
        'Đáp án B': q.options[1]?.content ?? '',
        'Đáp án C': q.options[2]?.content ?? '',
        'Đáp án D': q.options[3]?.content ?? '',
        'Đáp án đúng': String.fromCharCode(65 + Math.max(0, corrIdx)),
        'Giải thích': q.explanation,
      };
    });
    const ws = XLSX.utils.json_to_sheet(rows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'NganHangCauHoi');
    XLSX.writeFile(wb, 'Ngan_Hang_Cau_Hoi_Dao_Tri_Thuc.xlsx');
  }

  function handleDownloadTemplateExcel() {
    const sample = [
      {
        'Môn học': 'Toán',
        'Chủ đề': 'Số học',
        'Mức độ': 'Nhận biết',
        'Câu hỏi': 'Ví dụ: 25 × 4 bằng bao nhiêu?',
        'Đáp án A': '80',
        'Đáp án B': '100',
        'Đáp án C': '120',
        'Đáp án D': '90',
        'Đáp án đúng': 'B',
        'Giải thích': '25 × 4 = 100.',
      },
      {
        'Môn học': 'Khoa học',
        'Chủ đề': 'Tự nhiên',
        'Mức độ': 'Thông hiểu',
        'Câu hỏi': 'Ví dụ: Nước sôi ở bao nhiêu độ C (ở áp suất thường)?',
        'Đáp án A': '50°C',
        'Đáp án B': '80°C',
        'Đáp án C': '100°C',
        'Đáp án D': '120°C',
        'Đáp án đúng': 'C',
        'Giải thích': 'Nước tinh khiết sôi ở 100°C.',
      },
    ];
    const ws = XLSX.utils.json_to_sheet(sample);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'MauCauHoi');
    XLSX.writeFile(wb, 'Mau_Nhap_Cau_Hoi.xlsx');
  }

  function normalizeHeaderToken(cell: unknown): string {
    return String(cell ?? '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/đ/g, 'd')
      .replace(/Đ/g, 'd')
      .trim()
      .toLowerCase();
  }

  async function handleImportFile(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    try {
      let items: Array<Record<string, unknown>> = [];
      const lowerName = file.name.toLowerCase();
      if (lowerName.endsWith('.json')) {
        const text = await file.text();
        const parsed = JSON.parse(text);
        items = Array.isArray(parsed) ? parsed : [];
      } else {
        const wb = lowerName.endsWith('.csv')
          ? XLSX.read(await file.text(), { type: 'string' })
          : XLSX.read(await file.arrayBuffer(), { type: 'array' });
        const firstSheetName = wb.SheetNames[0];
        const firstSheet = firstSheetName ? wb.Sheets[firstSheetName] : undefined;
        if (!firstSheet) {
          throw new Error('Không tìm thấy trang dữ liệu (sheet) trong tệp.');
        }

        // Auto-detect header row even if row 1 is a title banner
        const matrix = XLSX.utils.sheet_to_json<unknown[]>(firstSheet, { header: 1, defval: '' });
        let headerRowIdx = 0;
        const headerSignals = ['cau hoi', 'prompt', 'noi dung', 'dap an a', 'optiona', 'mon hoc', 'island'];
        for (let r = 0; r < Math.min(matrix.length, 10); r++) {
          const row = matrix[r] ?? [];
          const hitCount = row.filter((cell) => {
            const norm = normalizeHeaderToken(cell);
            return headerSignals.some((sig) => norm.includes(sig));
          }).length;
          if (hitCount >= 2) {
            headerRowIdx = r;
            break;
          }
        }

        items = XLSX.utils
          .sheet_to_json<Record<string, unknown>>(firstSheet, { range: headerRowIdx, defval: '' })
          .filter((row) => Object.values(row).some((val) => String(val ?? '').trim() !== ''));
      }

      if (items.length === 0) {
        showMsg('err', 'Tệp không có dòng dữ liệu câu hỏi nào để nhập.');
        return;
      }

      const res = await importAdminQuestions(items);
      await refreshAllAdminData();
      showMsg('ok', `Đã nhập thành công ${res.importedCount} câu hỏi mới.`);
    } catch (err) {
      showMsg('err', err instanceof Error ? err.message : 'Tệp nhập câu hỏi không hợp lệ.');
    }
  }

  function handleExportResultsExcel() {
    const rows = students.map((s) => ({
      'Họ tên': s.fullName,
      'Mã học sinh': s.studentCode,
      Lớp: s.className,
      'Điểm Toán': s.scores.math,
      'Điểm Khoa học': s.scores.science,
      'Điểm Tiếng Việt': s.scores.vietnamese,
      'Điểm Lịch sử - Địa lí': s.scores.history_geo,
      'Tổng điểm': s.totalScore,
      'Số đảo hoàn thành': `${s.islandsPassed}/4`,
      'Trạng thái hành trình': s.journeyCompleted ? 'Hoàn thành 4 đảo' : 'Đang thực hiện',
    }));
    const ws = XLSX.utils.json_to_sheet(rows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'KetQuaHocSinh');
    XLSX.writeFile(wb, 'Ket_Qua_Dao_Tri_Thuc.xlsx');
  }

  async function handleDownloadBackup() {
    try {
      const data = await fetchAdminBackup();
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `Backup_DaoTriThuc_${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      showMsg('ok', 'Đã xuất tệp sao lưu cơ sở dữ liệu.');
    } catch (err) {
      showMsg('err', err instanceof Error ? err.message : 'Lỗi sao lưu.');
    }
  }

  const filteredStudents = useMemo(() => {
    const q = studentSearch.trim().toLowerCase();
    if (!q) return students;
    return students.filter(
      (s) =>
        s.fullName.toLowerCase().includes(q) ||
        s.className.toLowerCase().includes(q) ||
        s.studentCode.toLowerCase().includes(q)
    );
  }, [students, studentSearch]);

  const filteredQuestions = useMemo(() => {
    const qText = qSearch.trim().toLowerCase();
    const topicText = qTopicFilter.trim().toLowerCase();
    return questions.filter((q) => {
      if (qIslandFilter !== 'all' && q.islandId !== qIslandFilter) return false;
      if (qDiffFilter !== 'all' && q.difficulty !== qDiffFilter) return false;
      if (topicText && !q.topic.toLowerCase().includes(topicText)) return false;
      if (qText && !q.prompt.toLowerCase().includes(qText) && !q.id.toLowerCase().includes(qText)) {
        return false;
      }
      return true;
    });
  }, [questions, qIslandFilter, qDiffFilter, qTopicFilter, qSearch]);

  // ================= TEACHER LOGIN / FIRST-RUN SETUP SCREEN =================
  if (!teacher) {
    return (
      <div className="flex-1 w-full h-full bg-[#f8fafc] flex flex-col overflow-y-auto">
        <div className="px-5 py-3.5 bg-white border-b border-slate-200 flex items-center justify-between">
          <div className="flex items-center gap-2 font-display font-extrabold text-slate-900">
            <ShieldCheck className="w-5 h-5 text-sky-600" />
            <span>Khu Vực Quản Trị Giáo Viên</span>
          </div>
          <button
            type="button"
            onClick={onBackToStudentLogin}
            className="px-3.5 py-1.5 rounded-lg border border-slate-300 text-xs font-bold text-slate-700 hover:bg-slate-50 flex items-center gap-1.5 cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Về Cổng Học Sinh</span>
          </button>
        </div>

        <div className="flex-1 flex items-center justify-center p-4 sm:p-6">
          <div className="w-full max-w-md bg-white rounded-2xl border border-slate-200 shadow-sm p-6 space-y-5">
            <div>
              <h1 className="text-xl font-extrabold text-slate-900">
                {setupStatus?.needsFirstRunSetup
                  ? 'Thiết Lập Tài Khoản Giáo Viên Đầu Tiên'
                  : 'Đăng Nhập Giáo Viên'}
              </h1>
              <p className="text-xs sm:text-sm text-slate-600 mt-1">
                {setupStatus?.needsFirstRunSetup
                  ? 'Chưa có tài khoản giáo viên trên hệ thống. Hãy tạo tài khoản quản trị đầu tiên để quản lý học sinh và ngân hàng câu hỏi.'
                  : setupStatus?.envOverrideActive
                    ? 'Nhập mật khẩu quản trị giáo viên đã cấu hình trên máy chủ.'
                    : 'Đăng nhập bằng tài khoản giáo viên để quản lý lớp học, mã học sinh và câu hỏi.'}
              </p>
            </div>

            {setupStatusError && (
              <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs font-semibold text-amber-800 flex items-center justify-between gap-2">
                <span>{setupStatusError}</span>
                <button
                  type="button"
                  onClick={() => void checkSetupStatus()}
                  className="px-2.5 py-1 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold shrink-0 cursor-pointer"
                >
                  Thử lại
                </button>
              </div>
            )}

            <form onSubmit={handleAuthSubmit} className="space-y-3.5">
              {(!setupStatus?.envOverrideActive || setupStatus?.needsFirstRunSetup) && (
                <div>
                  <label htmlFor="tUser" className="block text-xs font-bold text-slate-700 mb-1">
                    Tên đăng nhập giáo viên
                  </label>
                  <input
                    id="tUser"
                    type="text"
                    required
                    value={authUser}
                    onChange={(e) => setAuthUser(e.target.value)}
                    placeholder="vd: giaovien_5a"
                    className="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-sm focus:outline-none focus:border-sky-600"
                  />
                </div>
              )}

              {setupStatus?.needsFirstRunSetup && (
                <div>
                  <label htmlFor="tDisplay" className="block text-xs font-bold text-slate-700 mb-1">
                    Họ tên giáo viên hiển thị
                  </label>
                  <input
                    id="tDisplay"
                    type="text"
                    required
                    value={authDisplay}
                    onChange={(e) => setAuthDisplay(e.target.value)}
                    placeholder="vd: Cô Nguyễn Lan Anh"
                    className="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-sm focus:outline-none focus:border-sky-600"
                  />
                </div>
              )}

              <div>
                <label htmlFor="tPass" className="block text-xs font-bold text-slate-700 mb-1">
                  Mật khẩu (tối thiểu 6 ký tự)
                </label>
                <div className="relative">
                  <input
                    id="tPass"
                    type="password"
                    required
                    value={authPass}
                    onChange={(e) => setAuthPass(e.target.value)}
                    placeholder="Nhập mật khẩu..."
                    className="w-full pl-3.5 pr-9 py-2 rounded-xl border border-slate-300 text-sm focus:outline-none focus:border-sky-600"
                  />
                  <Lock className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2" />
                </div>
              </div>

              {authError && (
                <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs font-semibold text-rose-700">
                  {authError}
                </div>
              )}

              <button
                type="submit"
                disabled={authLoading}
                className="w-full py-2.5 px-4 rounded-xl bg-sky-700 hover:bg-sky-800 text-white text-sm font-bold transition-colors cursor-pointer disabled:opacity-60"
              >
                {authLoading
                  ? 'Đang xử lý...'
                  : setupStatus?.needsFirstRunSetup
                    ? 'Tạo tài khoản & Vào quản trị'
                    : 'Đăng nhập quản trị'}
              </button>
            </form>
          </div>
        </div>
      </div>
    );
  }

  // ================= PRINT MODE: STUDENT CODE SLIPS =================
  if (printSlipMode) {
    return (
      <div className="flex-1 w-full h-full bg-white p-6 overflow-y-auto">
        <div className="flex items-center justify-between mb-6 print:hidden">
          <h2 className="text-lg font-extrabold text-slate-900">
            Danh Sách Phiếu Mã Học Sinh ({filteredStudents.length})
          </h2>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => window.print()}
              className="px-4 py-2 rounded-xl bg-sky-700 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
            >
              <Printer className="w-4 h-4" />
              <span>In danh sách</span>
            </button>
            <button
              type="button"
              onClick={() => setPrintSlipMode(false)}
              className="px-4 py-2 rounded-xl border border-slate-300 text-xs font-bold cursor-pointer"
            >
              Quay lại
            </button>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 gap-4">
          {filteredStudents.map((s) => (
            <div
              key={s.id}
              className="border-2 border-dashed border-slate-400 rounded-xl p-4 space-y-1.5 break-inside-avoid"
            >
              {profileSchoolName.trim() && (
                <div className="text-[10px] font-bold text-slate-600 uppercase">
                  {profileSchoolName.trim()}
                </div>
              )}
              <div className="text-[11px] font-bold text-sky-700 uppercase">
                Thế Giới Đảo Tri Thức
              </div>
              <div className="text-base font-extrabold text-slate-900">{s.fullName}</div>
              <div className="text-xs text-slate-600">Lớp: {s.className}</div>
              <div className="pt-1 font-mono text-lg font-bold tracking-widest text-slate-900">
                MÃ: {s.studentCode}
              </div>
            </div>
          ))}
        </div>
      </div>
    );
  }

  // ================= PRINT MODE: BATCH CERTIFICATES A4 =================
  if (batchPrintCerts) {
    return (
      <div className="flex-1 w-full h-full bg-white p-6 overflow-y-auto space-y-6">
        <div className="flex items-center justify-between print:hidden">
          <h2 className="text-lg font-extrabold text-slate-900">
            In Hàng Loạt Chứng Nhận A4 ({certificates.length})
          </h2>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => window.print()}
              className="px-4 py-2 rounded-xl bg-amber-600 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
            >
              <Printer className="w-4 h-4" />
              <span>In tất cả (A4)</span>
            </button>
            <button
              type="button"
              onClick={() => setBatchPrintCerts(false)}
              className="px-4 py-2 rounded-xl border border-slate-300 text-xs font-bold cursor-pointer"
            >
              Quay lại
            </button>
          </div>
        </div>

        {certificates.map((cert) => (
          <div
            key={cert.id}
            className="border-8 border-amber-500 rounded-2xl p-8 text-center space-y-3 bg-[#fffdf7] break-after-page"
          >
            {profileSchoolName.trim() && (
              <div className="text-xs font-extrabold text-slate-700 uppercase">
                {profileSchoolName.trim()}
              </div>
            )}
            <div className="text-xs font-bold text-amber-700 uppercase">
              Thế Giới Đảo Tri Thức · Hành Trình Chinh Phục Tri Thức
            </div>
            <h3 className="text-3xl font-extrabold text-slate-900">
              {cert.certType === 'grand' ? 'THƯ KHEN XUẤT SẮC' : 'GIẤY CHỨNG NHẬN'}
            </h3>
            <div className="text-sm text-slate-600">Trân trọng trao tặng học sinh</div>
            <div className="text-2xl font-extrabold text-slate-900">{cert.studentName}</div>
            <div className="text-sm font-bold text-slate-700">Lớp: {cert.className}</div>
            <div className="text-lg font-extrabold text-amber-700">Danh hiệu: {cert.title}</div>
            <div className="text-sm font-semibold text-slate-700 tabular-nums">
              Điểm: {cert.totalScore} · Đúng: {cert.totalCorrect} câu · Mã: {cert.certificateCode}
            </div>
          </div>
        ))}
      </div>
    );
  }

  return (
    <div className="flex-1 w-full h-full bg-[#f8fafc] flex flex-col overflow-hidden text-slate-900">
      {/* Top 3-Zone Admin Header */}
      <header className="px-4 sm:px-6 py-3 bg-white border-b border-slate-200 flex flex-wrap items-center justify-between gap-4 shrink-0">
        <div className="flex items-center gap-2.5 min-w-0">
          <ShieldCheck className="w-5 h-5 text-sky-700 shrink-0" />
          <div className="leading-tight min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="font-display text-base sm:text-lg font-extrabold text-slate-900 whitespace-nowrap">
                Quản Trị Đảo Tri Thức
              </span>
              <span className="text-slate-300" aria-hidden="true">
                ·
              </span>
              <span className="text-xs font-semibold text-slate-700 whitespace-nowrap">
                {teacher.displayName}
              </span>
            </div>
            <div className="text-[11px] text-slate-500 truncate">
              {profileSchoolName.trim() ? profileSchoolName.trim() : 'Chưa đặt tên trường (cập nhật ở Tổng quan)'}
            </div>
          </div>
        </div>

        {/* Navigation Tabs */}
        <nav className="flex items-center gap-1 bg-slate-100 p-1 rounded-xl overflow-x-auto">
          {(
            [
              ['overview', 'Tổng quan', BarChart3],
              ['students', 'Học sinh', Users],
              ['questions', 'Câu hỏi', BookOpen],
              ['results', 'Kết quả', FileSpreadsheet],
              ['certificates', 'Chứng nhận', Award],
            ] as const
          ).map(([id, label, Icon]) => (
            <button
              key={id}
              type="button"
              onClick={() => setActiveTab(id)}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold whitespace-nowrap flex items-center gap-1.5 transition-colors cursor-pointer ${
                activeTab === id
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Icon className="w-3.5 h-3.5 shrink-0" />
              <span>{label}</span>
            </button>
          ))}
        </nav>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleDownloadBackup}
            className="px-3 py-1.5 rounded-lg border border-slate-300 text-xs font-bold text-slate-700 hover:bg-slate-50 flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
          >
            <Database className="w-3.5 h-3.5 text-sky-700" />
            <span className="hidden sm:inline">Sao lưu</span>
          </button>
          <button
            type="button"
            onClick={handleTeacherLogout}
            className="px-3 py-1.5 rounded-lg bg-slate-900 text-white text-xs font-bold hover:bg-slate-800 flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Đăng xuất</span>
          </button>
        </div>
      </header>

      {/* Notification Banner */}
      {bannerMsg && (
        <div
          className={`px-5 py-2.5 text-xs font-bold flex items-center justify-between ${
            bannerMsg.type === 'ok'
              ? 'bg-emerald-50 text-emerald-800 border-b border-emerald-200'
              : 'bg-rose-50 text-rose-800 border-b border-rose-200'
          }`}
        >
          <span>{bannerMsg.text}</span>
          <button type="button" onClick={() => setBannerMsg(null)} className="cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Main Content Area */}
      <main className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-6">
        {dashboardError && (
          <div className="p-4 rounded-2xl bg-rose-50 border border-rose-200 text-rose-800 text-xs sm:text-sm font-semibold flex flex-wrap items-center justify-between gap-3">
            <span>{dashboardError}</span>
            <button
              type="button"
              onClick={() => void refreshAllAdminData().catch(() => {})}
              className="px-3.5 py-1.5 rounded-xl bg-rose-700 text-white text-xs font-bold cursor-pointer"
            >
              Thử tải lại
            </button>
          </div>
        )}

        {dashboardLoading && !overview && (
          <div className="py-16 flex flex-col items-center justify-center gap-3 text-slate-600">
            <Loader2 className="w-7 h-7 animate-spin text-sky-700" />
            <span className="text-sm font-bold">Đang tải dữ liệu quản trị...</span>
          </div>
        )}

        {/* ==================== TAB 1: OVERVIEW ==================== */}
        {activeTab === 'overview' && overview && (
          <div className="space-y-6">
            {/* School & Teacher Profile Persistence Card */}
            <form
              onSubmit={handleSaveProfileSettings}
              className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Building2 className="w-5 h-5 text-sky-700 shrink-0" />
                  <div>
                    <h2 className="text-base font-extrabold text-slate-900">
                      Hồ Sơ Trường Học &amp; Giáo Viên (Đã Ghi Nhớ Lâu Dài)
                    </h2>
                    <p className="text-xs text-slate-500">
                      Hiển thị trên màn hình chào mừng, bản đồ học sinh, phiếu mã đăng nhập và thư khen A4.
                    </p>
                  </div>
                </div>
                <button
                  type="submit"
                  disabled={savingProfile}
                  className="px-4 py-2 rounded-xl bg-sky-700 hover:bg-sky-800 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                >
                  <Save className="w-3.5 h-3.5" />
                  <span>{savingProfile ? 'Đang lưu...' : 'Lưu thông tin'}</span>
                </button>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                <div>
                  <label htmlFor="schoolNameInput" className="block text-xs font-bold text-slate-700 mb-1">
                    Tên trường học
                  </label>
                  <input
                    id="schoolNameInput"
                    type="text"
                    value={profileSchoolName}
                    onChange={(e) => setProfileSchoolName(e.target.value)}
                    placeholder="VD: Trường Tiểu học Bình Minh"
                    maxLength={120}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs font-semibold focus:outline-none focus:border-sky-600"
                  />
                </div>
                <div>
                  <label htmlFor="teacherNameInput" className="block text-xs font-bold text-slate-700 mb-1">
                    Họ tên giáo viên
                  </label>
                  <input
                    id="teacherNameInput"
                    type="text"
                    required
                    value={profileTeacherName}
                    onChange={(e) => setProfileTeacherName(e.target.value)}
                    placeholder="VD: Thầy Dương Hoàng Huy"
                    maxLength={60}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs font-semibold focus:outline-none focus:border-sky-600"
                  />
                </div>
                <div>
                  <label htmlFor="teacherTitleInput" className="block text-xs font-bold text-slate-700 mb-1">
                    Chức danh phụ trách
                  </label>
                  <input
                    id="teacherTitleInput"
                    type="text"
                    value={profileTeacherTitle}
                    onChange={(e) => setProfileTeacherTitle(e.target.value)}
                    placeholder="VD: Giáo viên Chủ nhiệm"
                    maxLength={80}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs font-semibold focus:outline-none focus:border-sky-600"
                  />
                </div>
              </div>
            </form>

            <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 sm:gap-4 tabular-nums">
              {[
                ['Tổng học sinh', overview.totalStudents],
                ['Đã tham gia', overview.participatingStudents],
                ['Hoàn thành 4 đảo', overview.completedAllFourCount],
                ['Tổng lượt chơi', overview.totalGameSessions],
                ['Thư khen đã cấp', overview.totalCertificates],
              ].map(([label, val]) => (
                <div key={String(label)} className="bg-white rounded-2xl border border-slate-200 p-4">
                  <div className="text-xs font-semibold text-slate-500">{label}</div>
                  <div className="text-2xl font-extrabold text-slate-900 mt-1">{val}</div>
                </div>
              ))}
            </div>

            {/* Subject Progress Chart */}
            <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="text-base font-extrabold text-slate-900">
                  Thống kê điểm trung bình & Tỷ lệ vượt đảo theo môn
                </h2>
                <span className="text-xs text-slate-500">Yêu cầu tối thiểu 10 câu/môn</span>
              </div>

              <div className="space-y-4">
                {overview.subjectStats.map((st) => {
                  const cfg = ISLAND_BY_ID[st.islandId];
                  const lowBank = st.activeQuestionsCount < 10;
                  return (
                    <div key={st.islandId} className="space-y-1.5 tabular-nums">
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs sm:text-sm font-bold">
                        <div className="flex items-center gap-2">
                          <span style={{ color: cfg?.accentHex }}>{st.title}</span>
                          <span className="text-slate-400">·</span>
                          <span className={lowBank ? 'text-rose-600' : 'text-slate-600'}>
                            {st.activeQuestionsCount} câu hoạt động
                            {lowBank ? ' (Thiếu câu hỏi!)' : ''}
                          </span>
                        </div>
                        <div className="text-slate-700">
                          TB: {st.avgScore} điểm · Vượt đảo: {st.passRate}% ({st.passedCount} HS)
                        </div>
                      </div>
                      <div className="h-3 rounded-full bg-slate-100 overflow-hidden">
                        <div
                          className="h-full rounded-full transition-all"
                          style={{
                            width: `${Math.max(4, st.passRate)}%`,
                            backgroundColor: cfg?.accentHex ?? '#0284C7',
                          }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Recent Audit Log */}
            <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3">
              <h2 className="text-sm font-extrabold text-slate-900">
                Nhật ký hoạt động hệ thống gần đây
              </h2>
              {auditLogs.length === 0 ? (
                <div className="py-4 text-xs text-slate-500">Chưa có hoạt động nào được ghi nhận.</div>
              ) : (
                <div className="divide-y divide-slate-100 text-xs">
                  {auditLogs.slice(0, 8).map((log) => (
                    <div key={log.id} className="py-2 flex items-center justify-between gap-3">
                      <div className="font-medium text-slate-700">
                        <span className="font-mono font-bold text-slate-900">{log.action}</span>
                        {log.details ? ` · ${log.details}` : ''}
                      </div>
                      <div className="text-slate-400 font-mono shrink-0">
                        {new Date(log.createdAt).toLocaleString('vi-VN')}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {/* ==================== TAB 2: STUDENTS ==================== */}
        {activeTab === 'students' && (
          <div className="space-y-5">
            {/* Add Class & Add Student Forms */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
              <form
                onSubmit={handleCreateClass}
                className="lg:col-span-4 bg-white rounded-2xl border border-slate-200 p-4 space-y-3"
              >
                <h3 className="text-sm font-extrabold text-slate-900">Thêm lớp học mới</h3>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={newClassName}
                    onChange={(e) => setNewClassName(e.target.value)}
                    placeholder="VD: 5C, 4B..."
                    className="flex-1 px-3 py-2 rounded-xl border border-slate-300 text-xs font-semibold"
                  />
                  <button
                    type="submit"
                    className="px-3.5 py-2 rounded-xl bg-slate-900 text-white text-xs font-bold whitespace-nowrap cursor-pointer"
                  >
                    Tạo lớp
                  </button>
                </div>
                <div className="text-[11px] text-slate-500">
                  Các lớp hiện có: {classes.map((c) => c.name).join(', ')}
                </div>
              </form>

              <form
                onSubmit={handleCreateStudent}
                className="lg:col-span-8 bg-white rounded-2xl border border-slate-200 p-4 space-y-3"
              >
                <h3 className="text-sm font-extrabold text-slate-900">
                  Thêm học sinh (Hệ thống tự sinh mã đăng nhập bảo mật)
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5">
                  <input
                    type="text"
                    required
                    value={newStudentName}
                    onChange={(e) => setNewStudentName(e.target.value)}
                    placeholder="Họ và tên học sinh"
                    className="sm:col-span-2 px-3 py-2 rounded-xl border border-slate-300 text-xs font-semibold"
                  />
                  <select
                    value={newStudentClassId}
                    onChange={(e) => setNewStudentClassId(e.target.value)}
                    disabled={classes.length === 0}
                    className="px-3 py-2 rounded-xl border border-slate-300 text-xs font-semibold"
                  >
                    {classes.length === 0 ? (
                      <option value="">-- Tạo lớp trước --</option>
                    ) : (
                      classes.map((c) => (
                        <option key={c.id} value={c.id}>
                          Lớp {c.name}
                        </option>
                      ))
                    )}
                  </select>
                  <select
                    value={newStudentAvatar}
                    onChange={(e) => setNewStudentAvatar(e.target.value as AvatarId)}
                    className="px-3 py-2 rounded-xl border border-slate-300 text-xs font-semibold"
                  >
                    {AVATAR_OPTIONS.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="flex justify-end">
                  <button
                    type="submit"
                    disabled={!newStudentClassId}
                    className="px-4 py-2 rounded-xl bg-sky-700 hover:bg-sky-800 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                  >
                    <Plus className="w-4 h-4" />
                    <span>Thêm học sinh & Cấp mã</span>
                  </button>
                </div>
              </form>
            </div>

            {/* Search & Print Slips Toolbar */}
            <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="relative w-full sm:w-72">
                  <input
                    type="text"
                    value={studentSearch}
                    onChange={(e) => setStudentSearch(e.target.value)}
                    placeholder="Tìm tên, lớp hoặc mã học sinh..."
                    className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-300 text-xs font-medium"
                  />
                  <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                </div>

                <button
                  type="button"
                  onClick={() => setPrintSlipMode(true)}
                  className="px-3.5 py-2 rounded-xl border border-slate-300 text-xs font-bold text-slate-700 hover:bg-slate-50 flex items-center gap-1.5 cursor-pointer"
                >
                  <Printer className="w-4 h-4 text-sky-700" />
                  <span>In danh sách mã phát cho học sinh</span>
                </button>
              </div>

              {pendingDeleteStudent && (
                <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 flex flex-wrap items-center justify-between gap-3">
                  <div className="text-xs font-bold text-rose-900">
                    Xác nhận xóa học sinh {pendingDeleteStudent.fullName} ({pendingDeleteStudent.className}) và toàn bộ lượt chơi đã lưu?
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => setPendingDeleteStudent(null)}
                      className="px-3 py-1 rounded-lg border border-slate-300 bg-white text-xs font-bold text-slate-700 cursor-pointer"
                    >
                      Hủy
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleDeleteStudent(pendingDeleteStudent)}
                      className="px-3 py-1 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold cursor-pointer"
                    >
                      Xác nhận xóa
                    </button>
                  </div>
                </div>
              )}

              {/* Students Table */}
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 text-slate-500">
                      <th className="py-2.5 pr-3">Họ tên</th>
                      <th className="py-2.5 px-3">Lớp</th>
                      <th className="py-2.5 px-3">Mã đăng nhập</th>
                      <th className="py-2.5 px-3">Tiến độ</th>
                      <th className="py-2.5 px-3">Trạng thái</th>
                      <th className="py-2.5 pl-3 text-right">Thao tác</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 tabular-nums">
                    {filteredStudents.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="py-8 text-center text-xs text-slate-500">
                          {students.length === 0
                            ? 'Chưa có học sinh nào. Hãy thêm học sinh ở khung phía trên.'
                            : 'Không tìm thấy học sinh phù hợp với từ khóa.'}
                        </td>
                      </tr>
                    ) : (
                      filteredStudents.map((s) => (
                        <tr key={s.id} className="hover:bg-slate-50">
                          <td className="py-2.5 pr-3 font-bold text-slate-900">{s.fullName}</td>
                          <td className="py-2.5 px-3 text-slate-600">{s.className}</td>
                          <td className="py-2.5 px-3 font-mono font-bold text-sky-700">
                            {s.studentCode}
                          </td>
                          <td className="py-2.5 px-3 text-slate-700">
                            {s.islandsPassed}/4 đảo · {s.totalScore}đ
                          </td>
                          <td className="py-2.5 px-3">
                            {s.isActive ? (
                              <span className="text-emerald-700 font-bold">Hoạt động</span>
                            ) : (
                              <span className="text-rose-600 font-bold">Đang khóa</span>
                            )}
                          </td>
                          <td className="py-2.5 pl-3 text-right">
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                title="Lịch sử chơi"
                                onClick={() => handleViewHistory(s)}
                                className="p-1.5 rounded-lg border border-slate-200 hover:bg-slate-100 cursor-pointer"
                              >
                                <History className="w-3.5 h-3.5 text-slate-700" />
                              </button>
                              <button
                                type="button"
                                title="Sửa thông tin"
                                onClick={() => setEditingStudent(s)}
                                className="p-1.5 rounded-lg border border-slate-200 hover:bg-slate-100 cursor-pointer"
                              >
                                <Edit3 className="w-3.5 h-3.5 text-slate-700" />
                              </button>
                              <button
                                type="button"
                                title="Cấp lại mã mới"
                                onClick={() => handleRegenerateCode(s)}
                                className="p-1.5 rounded-lg border border-slate-200 hover:bg-slate-100 cursor-pointer"
                              >
                                <RefreshCw className="w-3.5 h-3.5 text-sky-700" />
                              </button>
                              <button
                                type="button"
                                title="Thu hồi phiên đăng nhập"
                                onClick={() => handleRevokeSessions(s)}
                                className="p-1.5 rounded-lg border border-slate-200 hover:bg-slate-100 cursor-pointer"
                              >
                                <KeyRound className="w-3.5 h-3.5 text-amber-700" />
                              </button>
                              <button
                                type="button"
                                title={s.isActive ? 'Khóa mã' : 'Mở khóa mã'}
                                onClick={() => handleToggleStudentLock(s)}
                                className="p-1.5 rounded-lg border border-slate-200 hover:bg-slate-100 cursor-pointer"
                              >
                                {s.isActive ? (
                                  <Lock className="w-3.5 h-3.5 text-rose-600" />
                                ) : (
                                  <Unlock className="w-3.5 h-3.5 text-emerald-600" />
                                )}
                              </button>
                              <button
                                type="button"
                                title="Xóa học sinh"
                                onClick={() => setPendingDeleteStudent(s)}
                                className="p-1.5 rounded-lg border border-slate-200 hover:bg-rose-50 cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5 text-rose-600" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* ==================== TAB 3: QUESTIONS ==================== */}
        {activeTab === 'questions' && (
          <div className="space-y-4">
            {/* Subject Counts Warning Bar */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              {ISLAND_CONFIGS.map((isl) => {
                const count = questions.filter((q) => q.islandId === isl.id && q.isActive).length;
                const ok = count >= 10;
                return (
                  <button
                    key={isl.id}
                    type="button"
                    onClick={() => setQIslandFilter(isl.id)}
                    className={`p-3 rounded-2xl border text-left transition-colors cursor-pointer ${
                      qIslandFilter === isl.id
                        ? 'bg-sky-50 border-sky-400'
                        : 'bg-white border-slate-200 hover:border-slate-300'
                    }`}
                  >
                    <div className="text-xs font-extrabold" style={{ color: isl.accentHex }}>
                      {isl.title}
                    </div>
                    <div className="text-xs font-bold mt-1 flex items-center gap-1.5 tabular-nums">
                      {ok ? (
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                      ) : (
                        <ShieldAlert className="w-3.5 h-3.5 text-rose-600" />
                      )}
                      <span>{count} câu hoạt động (Tối thiểu 10)</span>
                    </div>
                  </button>
                );
              })}
            </div>

            {/* Filters & Import/Export Toolbar */}
            <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2">
                  <select
                    value={qIslandFilter}
                    onChange={(e) => setQIslandFilter(e.target.value as IslandId | 'all')}
                    className="px-3 py-2 rounded-xl border border-slate-300 text-xs font-bold"
                  >
                    <option value="all">Tất cả 4 môn học</option>
                    {ISLAND_CONFIGS.map((i) => (
                      <option key={i.id} value={i.id}>
                        {i.subjectName}
                      </option>
                    ))}
                  </select>

                  <select
                    value={qDiffFilter}
                    onChange={(e) => setQDiffFilter(e.target.value as DifficultyLevel | 'all')}
                    className="px-3 py-2 rounded-xl border border-slate-300 text-xs font-bold"
                  >
                    <option value="all">Mọi mức độ</option>
                    <option value="Nhận biết">Nhận biết</option>
                    <option value="Thông hiểu">Thông hiểu</option>
                    <option value="Vận dụng">Vận dụng</option>
                  </select>

                  <input
                    type="text"
                    value={qTopicFilter}
                    onChange={(e) => setQTopicFilter(e.target.value)}
                    placeholder="Lọc chủ đề..."
                    className="px-3 py-2 rounded-xl border border-slate-300 text-xs font-medium w-36"
                  />

                  <input
                    type="text"
                    value={qSearch}
                    onChange={(e) => setQSearch(e.target.value)}
                    placeholder="Tìm nội dung câu hỏi..."
                    className="px-3 py-2 rounded-xl border border-slate-300 text-xs font-medium w-48"
                  />
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={handleDownloadTemplateExcel}
                    className="px-3 py-2 rounded-xl border border-slate-300 text-xs font-bold hover:bg-slate-50 cursor-pointer"
                  >
                    Mẫu Excel
                  </button>
                  <label className="px-3 py-2 rounded-xl border border-slate-300 text-xs font-bold hover:bg-slate-50 flex items-center gap-1.5 cursor-pointer">
                    <Upload className="w-3.5 h-3.5 text-sky-700" />
                    <span>Nhập Excel/JSON</span>
                    <input
                      type="file"
                      accept=".xlsx,.xls,.csv,.json"
                      onChange={handleImportFile}
                      className="hidden"
                    />
                  </label>
                  <button
                    type="button"
                    onClick={handleExportQuestionsExcel}
                    className="px-3 py-2 rounded-xl border border-slate-300 text-xs font-bold hover:bg-slate-50 flex items-center gap-1.5 cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5 text-emerald-700" />
                    <span>Xuất Excel</span>
                  </button>
                  <button
                    type="button"
                    onClick={openCreateQuestion}
                    className="px-3.5 py-2 rounded-xl bg-sky-700 hover:bg-sky-800 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                  >
                    <Plus className="w-4 h-4" />
                    <span>Thêm câu hỏi</span>
                  </button>
                  {questions.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setConfirmClearQuestions(true)}
                      className="px-3 py-2 rounded-xl border border-rose-300 text-rose-700 hover:bg-rose-50 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>Xóa tất cả</span>
                    </button>
                  )}
                </div>
              </div>

              {confirmClearQuestions && (
                <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 flex flex-wrap items-center justify-between gap-3">
                  <div className="text-xs font-bold text-rose-900">
                    Xác nhận xóa toàn bộ {questions.length} câu hỏi hiện có? Danh sách học sinh, lớp học và thông tin trường vẫn được giữ nguyên.
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      disabled={clearingQuestions}
                      onClick={() => setConfirmClearQuestions(false)}
                      className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-bold text-slate-700 cursor-pointer"
                    >
                      Hủy
                    </button>
                    <button
                      type="button"
                      disabled={clearingQuestions}
                      onClick={handleClearAllQuestions}
                      className="px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold cursor-pointer disabled:opacity-60"
                    >
                      {clearingQuestions ? 'Đang xóa...' : 'Xác nhận xóa hết'}
                    </button>
                  </div>
                </div>
              )}

              {/* Questions List */}
              <div className="divide-y divide-slate-100">
                {filteredQuestions.length === 0 ? (
                  <div className="py-10 text-center space-y-2">
                    <BookOpen className="w-10 h-10 mx-auto text-slate-300" />
                    <div className="text-sm font-extrabold text-slate-800">
                      {questions.length === 0
                        ? 'Ngân hàng câu hỏi hiện đang trống (0 câu)'
                        : 'Không tìm thấy câu hỏi phù hợp với bộ lọc'}
                    </div>
                    <p className="text-xs text-slate-500 max-w-md mx-auto">
                      {questions.length === 0
                        ? 'Nhấn "Nhập Excel/JSON" để tải lên bộ câu hỏi của bạn (hỗ trợ cả tiêu đề tiếng Việt hoặc tải "Mẫu Excel") hoặc bấm "Thêm câu hỏi".'
                        : 'Hãy thử đổi bộ lọc môn học, mức độ hoặc từ khóa tìm kiếm.'}
                    </p>
                  </div>
                ) : (
                  filteredQuestions.map((q) => {
                    const cfg = ISLAND_BY_ID[q.islandId];
                    const corr = q.options.find((o) => o.isCorrect);
                    return (
                      <div
                        key={q.id}
                        className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                      >
                        <div className="space-y-1 min-w-0">
                          <div className="flex flex-wrap items-center gap-2 text-[11px] font-bold">
                            <span style={{ color: cfg?.accentHex }}>{cfg?.subjectName}</span>
                            <span className="text-slate-300">·</span>
                            <span className="text-slate-600">{q.topic}</span>
                            <span className="text-slate-300">·</span>
                            <span className="text-slate-600">{q.difficulty}</span>
                            {!q.isActive && (
                              <span className="text-rose-600 font-extrabold">(Đã lưu trữ)</span>
                            )}
                          </div>
                          <div className="text-sm font-bold text-slate-900">{q.prompt}</div>
                          <div className="text-xs text-emerald-700 font-semibold">
                            Đáp án đúng: {corr?.content}
                          </div>
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => setPreviewQuestion(q)}
                            className="p-2 rounded-lg border border-slate-200 hover:bg-slate-50 cursor-pointer"
                            title="Xem trước"
                          >
                            <Eye className="w-4 h-4 text-slate-700" />
                          </button>
                          <button
                            type="button"
                            onClick={() => openEditQuestion(q)}
                            className="p-2 rounded-lg border border-slate-200 hover:bg-slate-50 cursor-pointer"
                            title="Chỉnh sửa"
                          >
                            <Edit3 className="w-4 h-4 text-sky-700" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteQuestion(q.id)}
                            className="p-2 rounded-lg border border-slate-200 hover:bg-rose-50 cursor-pointer"
                            title="Xóa"
                          >
                            <Trash2 className="w-4 h-4 text-rose-600" />
                          </button>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          </div>
        )}

        {/* ==================== TAB 4: RESULTS ==================== */}
        {activeTab === 'results' && (
          <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="text-base font-extrabold text-slate-900">
                Bảng Thống Kê Kết Quả Học Tập
              </h2>
              <button
                type="button"
                onClick={handleExportResultsExcel}
                className="px-4 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
              >
                <FileSpreadsheet className="w-4 h-4" />
                <span>Xuất Excel Kết Quả</span>
              </button>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-200 text-slate-500">
                    <th className="py-2.5 pr-3">Họ tên</th>
                    <th className="py-2.5 px-2">Mã HS</th>
                    <th className="py-2.5 px-2">Lớp</th>
                    <th className="py-2.5 px-2 text-right">Toán</th>
                    <th className="py-2.5 px-2 text-right">Khoa học</th>
                    <th className="py-2.5 px-2 text-right">Tiếng Việt</th>
                    <th className="py-2.5 px-2 text-right">Lịch sử – Địa lí</th>
                    <th className="py-2.5 px-2 text-right">Tổng điểm</th>
                    <th className="py-2.5 px-2 text-center">Số đảo</th>
                    <th className="py-2.5 pl-2">Trạng thái hành trình</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 tabular-nums">
                  {students.map((s) => (
                    <tr key={s.id} className="hover:bg-slate-50">
                      <td className="py-2.5 pr-3 font-bold text-slate-900">{s.fullName}</td>
                      <td className="py-2.5 px-2 font-mono text-sky-700">{s.studentCode}</td>
                      <td className="py-2.5 px-2">{s.className}</td>
                      <td className="py-2.5 px-2 text-right font-semibold">{s.scores.math}</td>
                      <td className="py-2.5 px-2 text-right font-semibold">{s.scores.science}</td>
                      <td className="py-2.5 px-2 text-right font-semibold">{s.scores.vietnamese}</td>
                      <td className="py-2.5 px-2 text-right font-semibold">{s.scores.history_geo}</td>
                      <td className="py-2.5 px-2 text-right font-extrabold text-slate-900">
                        {s.totalScore}
                      </td>
                      <td className="py-2.5 px-2 text-center">{s.islandsPassed}/4</td>
                      <td className="py-2.5 pl-2 font-bold">
                        {s.journeyCompleted ? (
                          <span className="text-emerald-700">Hoàn thành kho báu</span>
                        ) : (
                          <span className="text-amber-700">Đang chinh phục</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* ==================== TAB 5: CERTIFICATES ==================== */}
        {activeTab === 'certificates' && (
          <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="text-base font-extrabold text-slate-900">
                Danh Sách Chứng Nhận & Thư Khen ({certificates.length})
              </h2>
              {certificates.length > 0 && (
                <button
                  type="button"
                  onClick={() => setBatchPrintCerts(true)}
                  className="px-4 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                >
                  <Printer className="w-4 h-4" />
                  <span>In hàng loạt A4</span>
                </button>
              )}
            </div>

            {certificates.length === 0 ? (
              <div className="py-8 text-center text-xs text-slate-500">
                Chưa có học sinh nào nhận thư khen. Thư khen tự động được cấp khi học sinh vượt đảo (≥ 5/10 câu đúng).
              </div>
            ) : (
              <div className="divide-y divide-slate-100">
                {certificates.map((cert) => (
                  <div
                    key={cert.id}
                    className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div>
                      <div className="text-sm font-extrabold text-slate-900">
                        {cert.studentName} · Lớp {cert.className}
                      </div>
                      <div className="text-xs text-slate-600 mt-0.5 tabular-nums">
                        <strong className="text-amber-700">{cert.title}</strong> · Điểm:{' '}
                        {cert.totalScore} · Mã: <span className="font-mono">{cert.certificateCode}</span>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => setPreviewCert(cert)}
                        className="px-3 py-1.5 rounded-lg border border-slate-300 text-xs font-bold flex items-center gap-1 cursor-pointer"
                      >
                        <Eye className="w-3.5 h-3.5" />
                        <span>Xem / In A4</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          downloadCertificatePng(cert, profileSchoolName).catch((err) =>
                            showMsg('err', err instanceof Error ? err.message : 'Không thể xuất ảnh PNG.')
                          );
                        }}
                        className="px-3 py-1.5 rounded-lg border border-slate-300 text-xs font-bold flex items-center gap-1 cursor-pointer"
                      >
                        <Download className="w-3.5 h-3.5 text-sky-700" />
                        <span>PNG</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          downloadCertificatePdf(cert, profileSchoolName).catch((err) =>
                            showMsg('err', err instanceof Error ? err.message : 'Không thể xuất file PDF.')
                          );
                        }}
                        className="px-3 py-1.5 rounded-lg border border-slate-300 text-xs font-bold flex items-center gap-1 cursor-pointer"
                      >
                        <FileText className="w-3.5 h-3.5 text-rose-600" />
                        <span>PDF</span>
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </main>

      {/* ==================== MODALS ==================== */}
      {editingStudent && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveStudentEdit}
            className="bg-white rounded-2xl border border-slate-200 w-full max-w-md p-5 space-y-4"
          >
            <h3 className="text-base font-extrabold">Chỉnh sửa thông tin học sinh</h3>
            <div className="space-y-3">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Họ và tên</label>
                <input
                  type="text"
                  required
                  value={editingStudent.fullName}
                  onChange={(e) =>
                    setEditingStudent({ ...editingStudent, fullName: e.target.value })
                  }
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Lớp học</label>
                <select
                  value={editingStudent.classId}
                  onChange={(e) =>
                    setEditingStudent({ ...editingStudent, classId: e.target.value })
                  }
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
                >
                  {classes.map((c) => (
                    <option key={c.id} value={c.id}>
                      Lớp {c.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setEditingStudent(null)}
                className="px-4 py-2 rounded-xl border border-slate-300 text-xs font-bold cursor-pointer"
              >
                Hủy
              </button>
              <button
                type="submit"
                className="px-4 py-2 rounded-xl bg-sky-700 text-white text-xs font-bold cursor-pointer"
              >
                Lưu thay đổi
              </button>
            </div>
          </form>
        </div>
      )}

      {historyModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 w-full max-w-2xl p-5 space-y-4 max-h-[85vh] overflow-y-auto">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-extrabold">
                Lịch sử lượt chơi: {historyModal.studentName}
              </h3>
              <button
                type="button"
                onClick={() => setHistoryModal(null)}
                className="p-1.5 rounded-lg border border-slate-200 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            {historyModal.rows.length === 0 ? (
              <p className="text-xs text-slate-500 py-6 text-center">
                Học sinh chưa có lượt chơi nào.
              </p>
            ) : (
              <div className="divide-y divide-slate-100 text-xs tabular-nums">
                {historyModal.rows.map((r) => (
                  <div key={r.id} className="py-2.5 flex items-center justify-between gap-3">
                    <div>
                      <div className="font-bold text-slate-900">{r.island_title}</div>
                      <div className="text-slate-500">
                        {new Date(r.started_at).toLocaleString('vi-VN')}
                      </div>
                    </div>
                    <div className="text-right">
                      <div className="font-extrabold">
                        {r.total_score} điểm · {r.total_correct}/10 đúng
                      </div>
                      <div className={r.passed ? 'text-emerald-700 font-bold' : 'text-slate-500'}>
                        {r.passed ? 'Vượt đảo' : r.status === 'in_progress' ? 'Đang làm' : 'Chưa đạt'}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {(creatingQuestion || editingQuestion) && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4 overflow-y-auto">
          <form
            onSubmit={handleSaveQuestion}
            className="bg-white rounded-2xl border border-slate-200 w-full max-w-xl p-5 space-y-3.5 max-h-[92vh] overflow-y-auto"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-extrabold">
                {editingQuestion ? 'Chỉnh sửa câu hỏi' : 'Thêm câu hỏi mới'}
              </h3>
              <button
                type="button"
                onClick={() => {
                  setCreatingQuestion(false);
                  setEditingQuestion(null);
                }}
                className="p-1.5 rounded-lg border border-slate-200 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Môn học</label>
                <select
                  value={qForm.islandId}
                  onChange={(e) => setQForm({ ...qForm, islandId: e.target.value as IslandId })}
                  className="w-full px-2.5 py-2 rounded-xl border border-slate-300 text-xs font-semibold"
                >
                  {ISLAND_CONFIGS.map((i) => (
                    <option key={i.id} value={i.id}>
                      {i.subjectName}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Mức độ</label>
                <select
                  value={qForm.difficulty}
                  onChange={(e) =>
                    setQForm({ ...qForm, difficulty: e.target.value as DifficultyLevel })
                  }
                  className="w-full px-2.5 py-2 rounded-xl border border-slate-300 text-xs font-semibold"
                >
                  <option value="Nhận biết">Nhận biết</option>
                  <option value="Thông hiểu">Thông hiểu</option>
                  <option value="Vận dụng">Vận dụng</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Chủ đề</label>
                <input
                  type="text"
                  required
                  value={qForm.topic}
                  onChange={(e) => setQForm({ ...qForm, topic: e.target.value })}
                  placeholder="VD: Phân số"
                  className="w-full px-2.5 py-2 rounded-xl border border-slate-300 text-xs"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">Nội dung câu hỏi</label>
              <textarea
                required
                rows={2}
                value={qForm.prompt}
                onChange={(e) => setQForm({ ...qForm, prompt: e.target.value })}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {(
                [
                  ['opt0', 'Phương án A', 0],
                  ['opt1', 'Phương án B', 1],
                  ['opt2', 'Phương án C', 2],
                  ['opt3', 'Phương án D', 3],
                ] as const
              ).map(([field, label, idx]) => (
                <div key={field}>
                  <label className="flex items-center justify-between text-xs font-bold text-slate-700 mb-1">
                    <span>{label}</span>
                    <input
                      type="radio"
                      name="correctOpt"
                      checked={qForm.correctIndex === idx}
                      onChange={() => setQForm({ ...qForm, correctIndex: idx })}
                    />
                  </label>
                  <input
                    type="text"
                    required
                    value={qForm[field]}
                    onChange={(e) => setQForm({ ...qForm, [field]: e.target.value })}
                    className="w-full px-3 py-1.5 rounded-xl border border-slate-300 text-xs"
                  />
                </div>
              ))}
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">Giải thích đáp án</label>
              <textarea
                required
                rows={2}
                value={qForm.explanation}
                onChange={(e) => setQForm({ ...qForm, explanation: e.target.value })}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                URL hình minh họa (tuỳ chọn, https://...)
              </label>
              <input
                type="text"
                value={qForm.imageUrl}
                onChange={(e) => setQForm({ ...qForm, imageUrl: e.target.value })}
                placeholder="https://... hoặc để trống"
                className="w-full px-3 py-1.5 rounded-xl border border-slate-300 text-xs"
              />
            </div>

            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => {
                  setCreatingQuestion(false);
                  setEditingQuestion(null);
                }}
                className="px-4 py-2 rounded-xl border border-slate-300 text-xs font-bold cursor-pointer"
              >
                Hủy
              </button>
              <button
                type="submit"
                className="px-4 py-2 rounded-xl bg-sky-700 text-white text-xs font-bold cursor-pointer"
              >
                Lưu câu hỏi
              </button>
            </div>
          </form>
        </div>
      )}

      {previewQuestion && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 w-full max-w-lg p-5 space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-extrabold text-sky-700">
                Xem trước câu hỏi · {ISLAND_BY_ID[previewQuestion.islandId]?.subjectName}
              </span>
              <button
                type="button"
                onClick={() => setPreviewQuestion(null)}
                className="p-1 rounded-lg border border-slate-200 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-sm font-extrabold text-slate-900">{previewQuestion.prompt}</p>
            <div className="space-y-1.5 text-xs">
              {previewQuestion.options.map((o, i) => (
                <div
                  key={o.id}
                  className={`p-2 rounded-xl border ${
                    o.isCorrect
                      ? 'bg-emerald-50 border-emerald-400 font-bold text-emerald-900'
                      : 'border-slate-200'
                  }`}
                >
                  {String.fromCharCode(65 + i)}. {o.content}
                </div>
              ))}
            </div>
            <div className="text-xs text-slate-600 bg-slate-50 p-3 rounded-xl">
              <strong>Giải thích:</strong> {previewQuestion.explanation}
            </div>
          </div>
        </div>
      )}

      {previewCert && (
        <CertificateModal
          certificates={[previewCert]}
          initialCertificateId={previewCert.id}
          schoolName={profileSchoolName}
          onClose={() => setPreviewCert(null)}
        />
      )}
    </div>
  );
}
