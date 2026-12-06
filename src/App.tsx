import { useEffect, useState } from 'react';
import { CertificateModal } from './components/CertificateModal.tsx';
import { ChibiStageFrame } from './components/ChibiStageFrame.tsx';
import { IslandQuestModal } from './components/IslandQuestModal.tsx';
import { JourneyMap } from './components/JourneyMap.tsx';
import { LoginScreen } from './components/LoginScreen.tsx';
import { TeacherPortal } from './components/TeacherPortal.tsx';
import { TreasureGateModal } from './components/TreasureGateModal.tsx';
import { fetchBootSession, logoutSession, setSessionAuth } from './lib/api.ts';
import type {
  CertificateRecord,
  IslandId,
  IslandProgressSummary,
  SchoolSettings,
  StudentProfile,
  StudentSessionPayload,
  TeacherProfile,
} from './types/game.ts';

const DEFAULT_SCHOOL_SETTINGS: SchoolSettings = {
  schoolName: '',
  teacherTitle: 'Giáo viên Chủ nhiệm',
  teacherDisplayName: '',
  rememberedTeacherUsername: '',
};

export default function App() {
  const [viewMode, setViewMode] = useState<'student_login' | 'student_map' | 'teacher_portal'>(
    'student_login'
  );
  const [bootReady, setBootReady] = useState(false);
  const [schoolSettings, setSchoolSettings] = useState<SchoolSettings>(DEFAULT_SCHOOL_SETTINGS);
  const [restoredTeacher, setRestoredTeacher] = useState<TeacherProfile | null>(null);

  const [student, setStudent] = useState<StudentProfile | null>(null);
  const [issuedDemoCode, setIssuedDemoCode] = useState<string | null>(null);
  const [progress, setProgress] = useState<Record<IslandId, IslandProgressSummary> | null>(null);
  const [certificates, setCertificates] = useState<CertificateRecord[]>([]);
  const [treasureUnlocked, setTreasureUnlocked] = useState(false);

  const [activeQuestIsland, setActiveQuestIsland] = useState<IslandId | null>(null);
  const [showTreasureModal, setShowTreasureModal] = useState(false);
  const [certModalInitialId, setCertModalInitialId] = useState<string | null | undefined>(undefined);

  useEffect(() => {
    let active = true;
    fetchBootSession()
      .then((boot) => {
        if (!active) return;
        setSchoolSettings(boot.schoolSettings ?? DEFAULT_SCHOOL_SETTINGS);
        if (boot.role === 'student' && boot.studentPayload) {
          setSessionAuth(null, 'student');
          setStudent(boot.studentPayload.student);
          setProgress(boot.studentPayload.progress);
          setCertificates(boot.studentPayload.certificates);
          setTreasureUnlocked(boot.studentPayload.treasureUnlocked);
          setViewMode('student_map');
        } else if (boot.role === 'teacher' && boot.teacher) {
          setSessionAuth(null, 'teacher');
          setRestoredTeacher(boot.teacher);
          setViewMode('teacher_portal');
        }
      })
      .catch(() => {
        // Fallback silently to login screen
      })
      .finally(() => {
        if (active) setBootReady(true);
      });
    return () => {
      active = false;
    };
  }, []);

  function handleStudentAuthenticated(
    session: StudentSessionPayload & { issuedDemoCode?: string }
  ) {
    setStudent(session.student);
    setIssuedDemoCode(session.issuedDemoCode ?? null);
    setProgress(session.progress);
    setCertificates(session.certificates);
    setTreasureUnlocked(session.treasureUnlocked);
    setViewMode('student_map');
  }

  async function handleStudentLogout() {
    await logoutSession();
    setStudent(null);
    setIssuedDemoCode(null);
    setProgress(null);
    setCertificates([]);
    setTreasureUnlocked(false);
    setActiveQuestIsland(null);
    setShowTreasureModal(false);
    setCertModalInitialId(undefined);
    setViewMode('student_login');
  }

  return (
    <ChibiStageFrame>
      {!bootReady ? (
        <div className="flex-1 w-full h-full flex items-center justify-center bg-gradient-to-br from-[#0ea5e9] via-[#38bdf8] to-[#bae6fd] text-white font-display font-bold text-base">
          Đang khôi phục phiên hành trình...
        </div>
      ) : viewMode === 'teacher_portal' ? (
        <TeacherPortal
          schoolSettings={schoolSettings}
          initialTeacher={restoredTeacher}
          onSchoolSettingsUpdated={(next) => setSchoolSettings(next)}
          onBackToStudentLogin={() => {
            setRestoredTeacher(null);
            fetchBootSession()
              .then((b) => setSchoolSettings(b.schoolSettings ?? DEFAULT_SCHOOL_SETTINGS))
              .catch(() => {});
            setViewMode('student_login');
          }}
        />
      ) : viewMode === 'student_map' && student && progress ? (
        <>
          <JourneyMap
            student={student}
            schoolSettings={schoolSettings}
            issuedDemoCode={issuedDemoCode}
            progress={progress}
            certificates={certificates}
            treasureUnlocked={treasureUnlocked}
            onStartIsland={(islandId) => setActiveQuestIsland(islandId)}
            onOpenTreasureGate={() => setShowTreasureModal(true)}
            onOpenCertificates={() => setCertModalInitialId(certificates[0]?.id ?? null)}
            onLogout={handleStudentLogout}
          />

          {activeQuestIsland && (
            <IslandQuestModal
              islandId={activeQuestIsland}
              studentAvatar={student.avatarId}
              onClose={() => setActiveQuestIsland(null)}
              onJourneyUpdated={(payload) => {
                setProgress(payload.progress);
                setCertificates(payload.certificates);
                setTreasureUnlocked(payload.treasureUnlocked);
              }}
              onOpenCertificate={(certId) => {
                setActiveQuestIsland(null);
                setCertModalInitialId(certId);
              }}
            />
          )}

          {showTreasureModal && (
            <TreasureGateModal
              student={student}
              progress={progress}
              certificates={certificates}
              treasureUnlocked={treasureUnlocked}
              onClose={() => setShowTreasureModal(false)}
              onJumpToIsland={(islandId) => {
                setShowTreasureModal(false);
                setActiveQuestIsland(islandId);
              }}
              onGrandClaimed={(updatedCerts, certId) => {
                setCertificates(updatedCerts);
                setShowTreasureModal(false);
                setCertModalInitialId(certId);
              }}
              onOpenCertificate={(certId) => {
                setShowTreasureModal(false);
                setCertModalInitialId(certId);
              }}
            />
          )}

          {certModalInitialId !== undefined && (
            <CertificateModal
              certificates={certificates}
              initialCertificateId={certModalInitialId}
              schoolName={schoolSettings.schoolName}
              onClose={() => setCertModalInitialId(undefined)}
            />
          )}
        </>
      ) : (
        <LoginScreen
          schoolSettings={schoolSettings}
          onStudentAuthenticated={handleStudentAuthenticated}
          onOpenTeacherPortal={() => setViewMode('teacher_portal')}
        />
      )}
    </ChibiStageFrame>
  );
}
