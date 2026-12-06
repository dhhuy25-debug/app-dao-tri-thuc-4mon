import { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  ArrowLeft,
  ArrowRight,
  Award,
  CheckCircle2,
  Eye,
  Loader2,
  RotateCcw,
  Shield,
  Sparkles,
  Star,
  Wand2,
  Zap,
} from 'lucide-react';
import { ISLAND_BY_ID } from '../data/islands.ts';
import {
  fetchSessionReview,
  finishGameSession,
  startIslandSession,
  submitGameAnswer,
} from '../lib/api.ts';
import {
  playCorrectFirstTrySound,
  playCorrectSecondTrySound,
  playGentleEncourageSound,
  playLuckBonusSound,
  playSelectOptionSound,
  playVictoryFanfare,
} from '../lib/sound.ts';
import type {
  AvatarId,
  CertificateRecord,
  FinishSessionResponse,
  GameSessionState,
  IslandId,
  IslandProgressSummary,
  SubmitAnswerResult,
} from '../types/game.ts';
import { ChibiAvatar } from './ChibiAvatar.tsx';
import { IslandMiniGames, LUCK_LABELS } from './IslandMiniGames.tsx';

interface IslandQuestModalProps {
  islandId: IslandId;
  studentAvatar: AvatarId;
  onClose: () => void;
  onJourneyUpdated: (payload: {
    progress: Record<IslandId, IslandProgressSummary>;
    certificates: CertificateRecord[];
    treasureUnlocked: boolean;
  }) => void;
  onOpenCertificate: (certId: string) => void;
}

export function IslandQuestModal({
  islandId,
  studentAvatar,
  onClose,
  onJourneyUpdated,
  onOpenCertificate,
}: IslandQuestModalProps) {
  const island = ISLAND_BY_ID[islandId];

  const [session, setSession] = useState<GameSessionState | null>(null);
  // null => Student is actively playing the 60fps Flash Mini-Game Stage to pick next target
  const [activeQuestionId, setActiveQuestionId] = useState<string | null>(null);
  const [selectedOptId, setSelectedOptId] = useState<string | null>(null);
  const [lastFeedback, setLastFeedback] = useState<SubmitAnswerResult | null>(null);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [finishing, setFinishing] = useState(false);
  const [reviewLoading, setReviewLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [finishData, setFinishData] = useState<FinishSessionResponse | null>(null);
  const [reviewItems, setReviewItems] = useState<
    Array<{
      order: number;
      prompt: string;
      topic: string;
      pointsEarned: number;
      correctContent: string;
      explanation: string;
      attempts: Array<{ attemptNumber: number; selectedContent: string; isCorrect: boolean }>;
    }> | null
  >(null);

  async function beginNewSession() {
    setLoading(true);
    setLoadError(null);
    setActionError(null);
    setSession(null);
    setActiveQuestionId(null);
    setSelectedOptId(null);
    setLastFeedback(null);
    setFinishData(null);
    setReviewItems(null);
    try {
      const res = await startIslandSession(islandId);
      setSession(res.session);
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'Không thể bắt đầu lượt chơi.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void beginNewSession();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [islandId]);

  const currentQuestion =
    session && activeQuestionId
      ? session.questions.find((q) => q.sessionQuestionId === activeQuestionId) ?? null
      : null;

  const resolvedCount = session ? session.questions.filter((q) => q.isResolved).length : 0;
  const allAnswered = session ? resolvedCount === session.questions.length : false;

  async function handleConfirmAnswer() {
    if (!session || !currentQuestion || !selectedOptId || submitting) return;
    if (currentQuestion.isResolved) return;

    setSubmitting(true);
    setActionError(null);
    try {
      const res = await submitGameAnswer(
        session.sessionId,
        currentQuestion.sessionQuestionId,
        selectedOptId
      );
      setLastFeedback(res);

      setSession((prev) => {
        if (!prev) return prev;
        const nextQuestions = prev.questions.map((q) => {
          if (q.sessionQuestionId !== currentQuestion.sessionQuestionId) return q;
          return {
            ...q,
            attemptCount: res.attemptNumber,
            isResolved: res.isResolved,
            pointsEarned: res.pointsAwarded,
            options: res.reshuffledOptions ?? q.options,
          };
        });
        return {
          ...prev,
          totalScore: res.runningScore,
          totalCorrect: res.runningCorrect,
          questions: nextQuestions,
        };
      });

      setSelectedOptId(null);

      if (res.isCorrect && res.pointsAwarded > 10) {
        playLuckBonusSound();
      } else if (res.isCorrect && res.attemptNumber === 1) {
        playCorrectFirstTrySound();
      } else if (res.isCorrect && res.attemptNumber === 2) {
        playCorrectSecondTrySound();
      } else {
        playGentleEncourageSound();
      }
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Không thể gửi câu trả lời.');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleReturnToMiniGameOrFinish() {
    if (!session) return;
    if (!allAnswered) {
      setActiveQuestionId(null);
      setSelectedOptId(null);
      setLastFeedback(null);
      setActionError(null);
      return;
    }

    setFinishing(true);
    setActionError(null);
    try {
      const res = await finishGameSession(session.sessionId);
      setFinishData(res);
      onJourneyUpdated({
        progress: res.progress,
        certificates: res.certificates,
        treasureUnlocked: res.treasureUnlocked,
      });
      if (res.passed) {
        playVictoryFanfare();
      } else {
        playGentleEncourageSound();
      }
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Không thể tổng kết lượt chơi.');
    } finally {
      setFinishing(false);
    }
  }

  async function handleLoadReview() {
    if (!session || reviewLoading) return;
    if (reviewItems) {
      setReviewItems(null);
      return;
    }
    setReviewLoading(true);
    setActionError(null);
    try {
      const res = await fetchSessionReview(session.sessionId);
      setReviewItems(res.items);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Không thể tải lời giải chi tiết.');
    } finally {
      setReviewLoading(false);
    }
  }

  const luckMeta = currentQuestion ? LUCK_LABELS[currentQuestion.luckEvent] : null;

  return (
    <div
      className="absolute inset-0 z-50 bg-[#0c2d48]/75 backdrop-blur-sm flex items-center justify-center p-2.5 sm:p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-label={island.title}
    >
      <div className="chibi-panel w-full max-w-4xl rounded-3xl overflow-hidden flex flex-col max-h-[94vh]">
        {/* Header */}
        <div className="px-4 sm:px-5 py-3 border-b-2 border-[#e3d1b0] bg-[#fff8ea] flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-11 h-11 rounded-2xl overflow-hidden border-2 border-[#dfc9a2] shrink-0">
              <img
                src={island.imageUrl}
                alt={island.title}
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
              />
            </div>
            <div className="min-w-0">
              <div className="text-xs font-extrabold" style={{ color: island.accentHex }}>
                {island.title} · {island.mascotName}
              </div>
              <h2 className="text-base sm:text-lg font-extrabold text-[#2a1e17] truncate">
                {island.themeTitle}
              </h2>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            {session && !finishData && (
              <div className="hidden sm:flex items-center gap-3 text-xs font-extrabold text-[#2a1e17] tabular-nums">
                <span className="flex items-center gap-1">
                  <Star className="w-4 h-4 text-amber-500 fill-amber-400" />
                  {session.totalScore} điểm
                </span>
                <span className="text-[#c5b08b]" aria-hidden="true">
                  ·
                </span>
                <span>Đúng {session.totalCorrect}/10</span>
              </div>
            )}

            <button
              type="button"
              onClick={onClose}
              className="chibi-btn-wood px-3 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Về bản đồ</span>
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="p-4 sm:p-5 overflow-y-auto flex-1 space-y-4">
          {loading && (
            <div className="py-12 flex flex-col items-center gap-3 text-[#5c4938]">
              <Loader2 className="w-7 h-7 animate-spin text-amber-600" />
              <p className="text-sm font-bold">Đang chuẩn bị sân chơi 3D & 10 thử thách bí ẩn...</p>
            </div>
          )}

          {loadError && !loading && (
            <div className="p-5 rounded-2xl bg-amber-50 border-2 border-amber-300 text-amber-950 text-sm font-semibold space-y-3">
              <p className="leading-relaxed">{loadError}</p>
              <div className="flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  onClick={beginNewSession}
                  className="chibi-btn-gold px-4 py-2 rounded-xl text-xs font-extrabold cursor-pointer"
                >
                  Thử lại
                </button>
                <button
                  type="button"
                  onClick={onClose}
                  className="chibi-btn-wood px-4 py-2 rounded-xl text-xs font-bold cursor-pointer"
                >
                  Quay lại bản đồ
                </button>
              </div>
            </div>
          )}

          {actionError && !loading && (
            <div className="px-4 py-2.5 rounded-2xl bg-rose-50 border border-rose-200 text-rose-800 text-xs sm:text-sm font-semibold flex items-center justify-between gap-3">
              <span>{actionError}</span>
              <button
                type="button"
                onClick={() => setActionError(null)}
                className="text-xs font-extrabold underline cursor-pointer shrink-0"
              >
                Đóng
              </button>
            </div>
          )}

          {/* ACTIVE GAMEPLAY: EITHER 60FPS MINI-GAME PICKER OR ANIMATED QUESTION CARD */}
          {!loading && !loadError && session && !finishData && (
            <div className="space-y-4">
              {/* 10-target Progress Strip */}
              <div className="grid grid-cols-10 gap-1.5">
                {session.questions.map((q) => (
                  <div
                    key={q.sessionQuestionId}
                    className={`h-2.5 rounded-full transition-all ${
                      q.sessionQuestionId === activeQuestionId
                        ? 'bg-amber-500 ring-2 ring-amber-300'
                        : q.isResolved
                          ? q.pointsEarned > 0
                            ? 'bg-emerald-500'
                            : 'bg-slate-400'
                          : 'bg-[#e6d6b8]'
                    }`}
                  />
                ))}
              </div>

              <AnimatePresence mode="wait">
                {!currentQuestion ? (
                  <motion.div
                    key="mini-game-stage"
                    initial={{ opacity: 0, scale: 0.96 }}
                    animate={{ opacity: 1, scale: 1 }}
                    exit={{ opacity: 0, scale: 0.96 }}
                    transition={{ type: 'spring', stiffness: 320, damping: 26 }}
                  >
                    {allAnswered ? (
                      <div className="py-10 text-center space-y-4 bg-gradient-to-br from-amber-50 to-emerald-50 rounded-3xl border-2 border-amber-300 p-6">
                        <div className="text-lg font-extrabold text-[#2a1e17]">
                          Bạn đã chinh phục đủ 10/10 mục tiêu trên hòn đảo!
                        </div>
                        <button
                          type="button"
                          disabled={finishing}
                          onClick={handleReturnToMiniGameOrFinish}
                          className="chibi-btn-gold px-6 py-3 rounded-2xl text-sm font-extrabold inline-flex items-center gap-2 cursor-pointer"
                        >
                          <Sparkles className="w-4 h-4" />
                          <span>{finishing ? 'Đang tổng kết...' : 'Mở Kho Báu Tổng Kết'}</span>
                        </button>
                      </div>
                    ) : (
                      <IslandMiniGames
                        islandId={islandId}
                        questions={session.questions}
                        onTargetCaptured={(sqId) => {
                          setActiveQuestionId(sqId);
                          setSelectedOptId(null);
                          setLastFeedback(null);
                        }}
                      />
                    )}
                  </motion.div>
                ) : (
                  <motion.div
                    key={currentQuestion.sessionQuestionId}
                    initial={{ opacity: 0, scale: 0.9, y: 18 }}
                    animate={{ opacity: 1, scale: 1, y: 0 }}
                    exit={{ opacity: 0, scale: 0.92, y: -12 }}
                    transition={{ type: 'spring', stiffness: 360, damping: 24 }}
                    className="space-y-3.5"
                  >
                    {/* Option 2B Luck Banner */}
                    {luckMeta && (
                      <div
                        className={`px-4 py-2.5 rounded-2xl border-2 ${luckMeta.bgClass} ${luckMeta.borderClass} ${luckMeta.textClass} flex flex-wrap items-center justify-between gap-2`}
                      >
                        <div className="flex items-center gap-2 text-xs sm:text-sm font-extrabold">
                          {currentQuestion.luckEvent === 'lucky_star' && <Star className="w-4 h-4 fill-amber-400 text-amber-600" />}
                          {currentQuestion.luckEvent === 'trap_challenge' && <Zap className="w-4 h-4 text-rose-600" />}
                          {currentQuestion.luckEvent === 'hint_hammer' && <Wand2 className="w-4 h-4 text-cyan-700" />}
                          {currentQuestion.luckEvent === 'shield_charm' && <Shield className="w-4 h-4 text-emerald-700" />}
                          <span>{luckMeta.title}</span>
                          <span className="text-[11px] font-bold opacity-85">· {luckMeta.badge}</span>
                        </div>
                        <span className="text-[11px] sm:text-xs font-semibold">{luckMeta.desc}</span>
                      </div>
                    )}

                    {/* Meta Strip */}
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-bold text-[#5c4938] tabular-nums">
                      <span>
                        Mục tiêu #{resolvedCount + (currentQuestion.isResolved ? 0 : 1)}/10 · {currentQuestion.topic} · {currentQuestion.difficulty}
                      </span>
                      <span>
                        {currentQuestion.isResolved
                          ? `Đã hoàn thành (+${currentQuestion.pointsEarned}đ)`
                          : currentQuestion.attemptCount === 0
                            ? 'Lần trả lời 1'
                            : 'Lần trả lời 2 (Đã xáo lại đáp án)'}
                      </span>
                    </div>

                    {/* Question Prompt */}
                    <div className="p-4 sm:p-5 rounded-2xl bg-white border-2 border-[#e6d6b8] space-y-3">
                      <p className="text-base sm:text-lg font-extrabold text-[#2a1e17] leading-relaxed">
                        {currentQuestion.prompt}
                      </p>
                      {currentQuestion.imageUrl && (
                        <img
                          src={currentQuestion.imageUrl}
                          alt="Minh họa câu hỏi"
                          referrerPolicy="no-referrer"
                          className="max-h-44 rounded-xl border border-[#e6d6b8] object-contain mx-auto"
                        />
                      )}
                    </div>

                    {/* 4 Answer Options */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      {currentQuestion.options.map((opt, idx) => {
                        const letter = String.fromCharCode(65 + idx);
                        const isEliminated =
                          currentQuestion.luckEvent === 'hint_hammer' &&
                          currentQuestion.eliminatedOptionId === opt.id;
                        const isSelected = selectedOptId === opt.id;
                        const isCorrectHighlight =
                          currentQuestion.isResolved && lastFeedback?.correctOptionId === opt.id;

                        return (
                          <button
                            key={opt.id}
                            type="button"
                            disabled={currentQuestion.isResolved || submitting || isEliminated}
                            onClick={() => {
                              playSelectOptionSound();
                              setSelectedOptId(opt.id);
                            }}
                            className={`text-left p-3.5 rounded-2xl border-2 transition-all flex items-center gap-3 min-h-[56px] ${
                              isEliminated
                                ? 'bg-slate-100 border-slate-200 opacity-45 line-through'
                                : isCorrectHighlight
                                  ? 'bg-emerald-50 border-emerald-500 shadow-[0_4px_0_#059669]'
                                  : isSelected
                                    ? 'bg-amber-50 border-amber-500 shadow-[0_4px_0_#d97706] -translate-y-0.5'
                                    : 'bg-white border-[#e2cfa9] hover:border-amber-400 shadow-[0_3px_0_#d6c098]'
                            } disabled:cursor-default`}
                          >
                            <span
                              className={`w-8 h-8 rounded-xl flex items-center justify-center text-sm font-extrabold shrink-0 ${
                                isEliminated
                                  ? 'bg-slate-300 text-slate-600'
                                  : isCorrectHighlight
                                    ? 'bg-emerald-500 text-white'
                                    : isSelected
                                      ? 'bg-amber-500 text-white'
                                      : 'bg-[#f4ead5] text-[#4d3c2d]'
                              }`}
                            >
                              {letter}
                            </span>
                            <span className="text-sm font-bold text-[#2a1e17] flex-1">{opt.content}</span>
                            {isEliminated && (
                              <span className="text-[10px] font-bold text-cyan-800 no-underline shrink-0">
                                Đã loại
                              </span>
                            )}
                          </button>
                        );
                      })}
                    </div>

                    {/* Instant Chibi Feedback */}
                    {lastFeedback && (
                      <motion.div
                        initial={{ opacity: 0, y: 8 }}
                        animate={{ opacity: 1, y: 0 }}
                        className={`p-4 rounded-2xl border-2 flex items-start gap-3 ${
                          lastFeedback.isCorrect
                            ? 'bg-emerald-50 border-emerald-300 text-emerald-950'
                            : lastFeedback.needsSecondAttempt
                              ? 'bg-amber-50 border-amber-300 text-amber-950'
                              : 'bg-sky-50 border-sky-300 text-sky-950'
                        }`}
                      >
                        <ChibiAvatar avatarId={studentAvatar} size={38} className="shrink-0 mt-0.5" />
                        <div className="space-y-1 text-xs sm:text-sm">
                          <div className="font-extrabold flex items-center gap-2">
                            {lastFeedback.isCorrect ? (
                              <>
                                <Sparkles className="w-4 h-4 text-amber-500" />
                                <span>
                                  Tuyệt vời! Bạn vừa ghi được +{lastFeedback.pointsAwarded} điểm
                                  {lastFeedback.luckEvent === 'lucky_star'
                                    ? ' (Ngôi sao ×2!)'
                                    : lastFeedback.luckEvent === 'trap_challenge'
                                      ? ' (Phá bẫy thành công!)'
                                      : lastFeedback.luckEvent === 'shield_charm' && lastFeedback.attemptNumber === 2
                                        ? ' (Khiên bảo vệ!)'
                                        : '!'}
                                </span>
                              </>
                            ) : lastFeedback.needsSecondAttempt ? (
                              <span>
                                Chưa chính xác ở lần 1. Các phương án vừa được xáo trộn lại — hãy thử lần 2 nhé!
                              </span>
                            ) : (
                              <span>
                                Chưa chính xác ở lần 2 (0 điểm). Cùng xem lời giải để ghi nhớ kiến thức nhé!
                              </span>
                            )}
                          </div>
                          {lastFeedback.explanation && (
                            <p className="text-xs sm:text-sm leading-relaxed">{lastFeedback.explanation}</p>
                          )}
                        </div>
                      </motion.div>
                    )}

                    {/* Bottom Action Bar */}
                    <div className="flex items-center justify-between pt-1 gap-3">
                      <div className="text-xs font-semibold text-[#6e5a49]">
                        Mỗi câu tối đa 2 lần · Cần ≥ 5/10 câu để vượt đảo
                      </div>

                      {!currentQuestion.isResolved ? (
                        <button
                          type="button"
                          disabled={!selectedOptId || submitting}
                          onClick={handleConfirmAnswer}
                          className="chibi-btn-gold px-5 py-2.5 rounded-xl text-xs sm:text-sm font-extrabold flex items-center gap-2 cursor-pointer disabled:opacity-45"
                        >
                          <CheckCircle2 className="w-4 h-4" />
                          <span>
                            {submitting
                              ? 'Đang chấm...'
                              : currentQuestion.attemptCount === 0
                                ? 'Gửi đáp án (Lần 1)'
                                : 'Gửi đáp án (Lần 2)'}
                          </span>
                        </button>
                      ) : (
                        <button
                          type="button"
                          disabled={finishing}
                          onClick={handleReturnToMiniGameOrFinish}
                          className="chibi-btn-gold px-5 py-2.5 rounded-xl text-xs sm:text-sm font-extrabold flex items-center gap-2 cursor-pointer disabled:opacity-50"
                        >
                          <span>
                            {finishing
                              ? 'Đang tổng kết...'
                              : allAnswered
                                ? 'Xem tổng kết lượt chơi'
                                : 'Tiếp tục chọn mục tiêu'}
                          </span>
                          <ArrowRight className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          )}

          {/* SESSION COMPLETION SUMMARY */}
          {finishData && (
            <div className="space-y-4">
              <div
                className={`p-5 rounded-3xl border-2 flex flex-col sm:flex-row items-center justify-between gap-4 ${
                  finishData.passed
                    ? 'bg-gradient-to-br from-amber-50 via-yellow-50 to-emerald-50 border-amber-400'
                    : 'bg-sky-50 border-sky-300'
                }`}
              >
                <div className="flex items-center gap-4">
                  <ChibiAvatar avatarId={studentAvatar} size={64} className="shrink-0" />
                  <div>
                    <div
                      className="text-xs font-extrabold uppercase tracking-wide"
                      style={{ color: finishData.passed ? '#059669' : '#0284C7' }}
                    >
                      {finishData.passed
                        ? 'Chúc mừng · VƯỢT ĐẢO THÀNH CÔNG!'
                        : 'Chưa đủ điều kiện vượt đảo · Cố gắng lên nhé!'}
                    </div>
                    <h3 className="text-xl sm:text-2xl font-extrabold text-[#2a1e17] mt-0.5 tabular-nums">
                      {finishData.session.totalScore} điểm · Đúng {finishData.session.totalCorrect}/10 câu
                    </h3>
                    <p className="text-xs sm:text-sm text-[#5c4938] mt-1">
                      {finishData.passed
                        ? `Bạn đã đạt danh hiệu "${finishData.newCertificate?.title ?? island.certificateTitle}" và dựng cờ chiến thắng trên ${island.title}!`
                        : 'Cần trả lời đúng ít nhất 5/10 câu (tính cả lần 1 và lần 2) để vượt đảo. Hãy xem lại lời giải và thử lượt mới nhé!'}
                    </p>
                  </div>
                </div>

                <div className="text-center px-4 py-2.5 rounded-2xl bg-white border border-[#e2cfa9] shrink-0 tabular-nums">
                  <div className="text-[11px] font-bold text-[#6e5a49]">Tỷ lệ hoàn thành</div>
                  <div className="text-2xl font-extrabold text-[#2a1e17]">
                    {finishData.session.totalCorrect * 10}%
                  </div>
                </div>
              </div>

              {/* Exact Breakdown */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-center tabular-nums">
                <div className="p-3 rounded-2xl bg-white border border-[#e2cfa9]">
                  <div className="text-[11px] font-bold text-[#6e5a49]">Đúng lần 1</div>
                  <div className="text-xl font-extrabold text-emerald-700 mt-0.5">
                    {finishData.session.firstTryCorrect}
                  </div>
                </div>
                <div className="p-3 rounded-2xl bg-white border border-[#e2cfa9]">
                  <div className="text-[11px] font-bold text-[#6e5a49]">Đúng lần 2</div>
                  <div className="text-xl font-extrabold text-amber-600 mt-0.5">
                    {finishData.session.secondTryCorrect}
                  </div>
                </div>
                <div className="p-3 rounded-2xl bg-white border border-[#e2cfa9]">
                  <div className="text-[11px] font-bold text-[#6e5a49]">Chưa đúng (0đ)</div>
                  <div className="text-xl font-extrabold text-slate-600 mt-0.5">
                    {finishData.session.wrongBoth}
                  </div>
                </div>
                <div className="p-3 rounded-2xl bg-white border border-[#e2cfa9]">
                  <div className="text-[11px] font-bold text-[#6e5a49]">Tổng câu đúng</div>
                  <div className="text-xl font-extrabold text-[#2a1e17] mt-0.5">
                    {finishData.session.totalCorrect}/10
                  </div>
                </div>
              </div>

              {/* Action Buttons */}
              <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                <button
                  type="button"
                  disabled={reviewLoading}
                  onClick={handleLoadReview}
                  className="chibi-btn-wood px-4 py-2 rounded-xl text-xs font-extrabold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  <Eye className="w-4 h-4" />
                  <span>
                    {reviewLoading
                      ? 'Đang tải lời giải...'
                      : reviewItems
                        ? 'Ẩn lời giải'
                        : 'Xem lại lời giải 10 câu'}
                  </span>
                </button>

                <div className="flex flex-wrap items-center gap-2.5">
                  <button
                    type="button"
                    onClick={beginNewSession}
                    className="chibi-btn-wood px-4 py-2 rounded-xl text-xs font-extrabold flex items-center gap-1.5 cursor-pointer"
                  >
                    <RotateCcw className="w-4 h-4" />
                    <span>Chơi lượt mới (10 mục tiêu mới)</span>
                  </button>

                  {finishData.passed && finishData.newCertificate && (
                    <button
                      type="button"
                      onClick={() => onOpenCertificate(finishData.newCertificate!.id)}
                      className="chibi-btn-gold px-4 py-2 rounded-xl text-xs font-extrabold flex items-center gap-1.5 cursor-pointer"
                    >
                      <Award className="w-4 h-4" />
                      <span>Xem & Tải Thư Khen</span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={onClose}
                    className="chibi-btn-gold px-4 py-2 rounded-xl text-xs font-extrabold cursor-pointer"
                  >
                    Về bản đồ
                  </button>
                </div>
              </div>

              {/* Detailed Review Drawer */}
              {reviewItems && (
                <div className="space-y-2.5 pt-2 border-t border-[#e5d5b7]">
                  {reviewItems.map((item) => (
                    <div
                      key={item.order}
                      className="p-3.5 rounded-2xl bg-white border border-[#e2cfa9] text-xs sm:text-sm space-y-1"
                    >
                      <div className="flex items-center justify-between gap-2 font-extrabold text-[#2a1e17]">
                        <span>
                          Câu {item.order} ({item.topic}): {item.prompt}
                        </span>
                        <span className="shrink-0 font-mono text-amber-700">+{item.pointsEarned}đ</span>
                      </div>
                      <div className="text-emerald-700 font-bold">
                        Đáp án đúng: {item.correctContent}
                      </div>
                      <div className="text-[#5c4938]">{item.explanation}</div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
