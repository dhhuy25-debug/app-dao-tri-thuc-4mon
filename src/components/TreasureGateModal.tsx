import { useState } from 'react';
import { ArrowLeft, Award, CheckCircle2, Crown, Lock, Sparkles } from 'lucide-react';
import { ISLAND_CONFIGS, TREASURE_GATE_IMAGE_URL } from '../data/islands.ts';
import { claimGrandTreasure } from '../lib/api.ts';
import { playVictoryFanfare } from '../lib/sound.ts';
import type {
  CertificateRecord,
  IslandId,
  IslandProgressSummary,
  StudentProfile,
} from '../types/game.ts';
import { ChibiAvatar } from './ChibiAvatar.tsx';

interface TreasureGateModalProps {
  student: StudentProfile;
  progress: Record<IslandId, IslandProgressSummary>;
  certificates: CertificateRecord[];
  treasureUnlocked: boolean;
  onClose: () => void;
  onJumpToIsland: (islandId: IslandId) => void;
  onGrandClaimed: (certificates: CertificateRecord[], certId: string) => void;
  onOpenCertificate: (certId: string) => void;
}

export function TreasureGateModal({
  student,
  progress,
  certificates,
  treasureUnlocked,
  onClose,
  onJumpToIsland,
  onGrandClaimed,
  onOpenCertificate,
}: TreasureGateModalProps) {
  const [claiming, setClaiming] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const passedCount = ISLAND_CONFIGS.filter((i) => progress[i.id]?.status === 'passed').length;
  const totalScore = ISLAND_CONFIGS.reduce((sum, i) => sum + (progress[i.id]?.bestScore ?? 0), 0);
  const totalCorrect = ISLAND_CONFIGS.reduce((sum, i) => sum + (progress[i.id]?.bestCorrect ?? 0), 0);
  const grandCert = certificates.find((c) => c.certType === 'grand') ?? null;

  async function handleClaim() {
    setClaiming(true);
    setError(null);
    try {
      const res = await claimGrandTreasure();
      playVictoryFanfare();
      onGrandClaimed(res.certificates, res.certificate.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể mở kho báu.');
    } finally {
      setClaiming(false);
    }
  }

  return (
    <div
      className="absolute inset-0 z-50 bg-[#0c2d48]/75 backdrop-blur-sm flex items-center justify-center p-3 sm:p-5 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-label="Cổng Kho Báu Tri Thức"
    >
      <div className="chibi-panel w-full max-w-2xl rounded-3xl overflow-hidden flex flex-col max-h-[92vh]">
        <div className="px-5 py-3.5 border-b-2 border-[#e3d1b0] bg-[#fff8ea] flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <Crown className="w-5 h-5 text-amber-600" />
            <h2 className="text-lg font-extrabold text-[#2a1e17]">Cổng Kho Báu Tri Thức</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="chibi-btn-wood px-3 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Về bản đồ</span>
          </button>
        </div>

        <div className="p-5 space-y-4 overflow-y-auto">
          <div className="flex flex-col sm:flex-row items-center gap-4">
            <div className="relative w-36 h-36 rounded-3xl overflow-hidden border-4 border-amber-400 shrink-0 shadow-md">
              <img
                src={TREASURE_GATE_IMAGE_URL}
                alt="Cổng Kho Báu Tri Thức"
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
              />
              {treasureUnlocked && (
                <div className="absolute bottom-1.5 right-1.5 bg-white rounded-full p-0.5 shadow-md border border-amber-400">
                  <ChibiAvatar avatarId={student.avatarId} size={30} />
                </div>
              )}
            </div>

            <div className="space-y-2 text-center sm:text-left">
              <div className="text-xs font-bold text-amber-700 tabular-nums">
                Hoàn thành: {passedCount} / 4 hòn đảo · Tổng điểm: {totalScore}/400
              </div>
              <h3 className="text-xl font-extrabold text-[#2a1e17]">
                {grandCert
                  ? `Chúc mừng ${student.fullName} đã chinh phục Kho Báu!`
                  : treasureUnlocked
                    ? 'Cánh cổng Kho Báu đã sẵn sàng mở ra!'
                    : 'Cổng Kho Báu đang khóa'}
              </h3>
              <p className="text-xs sm:text-sm text-[#5c4938] leading-relaxed">
                {grandCert
                  ? 'Bạn đã hoàn thành cả 4 hòn đảo môn học và nhận danh hiệu Nhà thám hiểm tri thức xuất sắc.'
                  : 'Cần vượt qua cả 4 hòn đảo (Toán học, Khoa học, Tiếng Việt, Lịch sử – Địa lí) với tối thiểu 5/10 câu đúng mỗi đảo để mở cổng.'}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {ISLAND_CONFIGS.map((isl) => {
              const prog = progress[isl.id];
              const passed = prog?.status === 'passed';
              return (
                <div
                  key={isl.id}
                  className={`p-3 rounded-2xl border-2 flex items-center justify-between gap-2 ${
                    passed ? 'bg-white border-emerald-300' : 'bg-[#f8f1e2] border-[#e2cfa9]'
                  }`}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span
                      className="w-8 h-8 rounded-xl flex items-center justify-center text-white shrink-0"
                      style={{ backgroundColor: passed ? isl.accentHex : '#b8a586' }}
                    >
                      {passed ? <CheckCircle2 className="w-4 h-4" /> : <Lock className="w-4 h-4" />}
                    </span>
                    <div className="min-w-0">
                      <div className="text-xs font-extrabold text-[#2a1e17] truncate">
                        {isl.title}
                      </div>
                      <div className="text-[11px] text-[#6e5a49] tabular-nums">
                        {prog?.bestScore ?? 0} điểm · {passed ? 'Đã vượt qua' : 'Chưa vượt qua'}
                      </div>
                    </div>
                  </div>
                  {!passed && (
                    <button
                      type="button"
                      onClick={() => onJumpToIsland(isl.id)}
                      className="chibi-btn-wood px-2.5 py-1.5 rounded-lg text-[11px] font-bold whitespace-nowrap cursor-pointer"
                    >
                      Tới đảo
                    </button>
                  )}
                </div>
              );
            })}
          </div>

          {error && (
            <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs font-semibold text-rose-700">
              {error}
            </div>
          )}

          {grandCert ? (
            <div className="p-4 rounded-2xl bg-gradient-to-r from-amber-100 via-yellow-50 to-amber-100 border-2 border-amber-400 flex flex-col sm:flex-row items-center justify-between gap-3">
              <div>
                <div className="text-xs font-extrabold text-amber-800">
                  Danh hiệu: {grandCert.title}
                </div>
                <div className="text-xs text-[#5c4938] tabular-nums mt-0.5">
                  Tổng điểm: {totalScore}/400 · Tổng câu đúng: {totalCorrect}/40 · Mã: {grandCert.certificateCode}
                </div>
              </div>
              <button
                type="button"
                onClick={() => onOpenCertificate(grandCert.id)}
                className="chibi-btn-gold px-4 py-2 rounded-xl text-xs font-extrabold flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
              >
                <Award className="w-4 h-4" />
                <span>Xem & Tải Thư Khen</span>
              </button>
            </div>
          ) : (
            <div className="flex justify-end pt-1">
              <button
                type="button"
                disabled={!treasureUnlocked || claiming}
                onClick={handleClaim}
                className="chibi-btn-gold px-5 py-2.5 rounded-xl text-sm font-extrabold flex items-center gap-2 cursor-pointer disabled:opacity-45"
              >
                <Sparkles className="w-4 h-4" />
                <span>
                  {claiming ? 'Đang mở Cổng Kho Báu...' : 'Mở Cổng Kho Báu & Nhận Thư Khen'}
                </span>
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
