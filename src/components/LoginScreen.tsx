import { useState, type FormEvent } from 'react';
import { Compass, GraduationCap, KeyRound, ShieldCheck, Sparkles } from 'lucide-react';
import { AVATAR_OPTIONS, ISLAND_CONFIGS, LOGIN_BACKDROP_URL } from '../data/islands.ts';
import { loginDemoStudent, loginStudentByCode } from '../lib/api.ts';
import { playOpenIslandSound, startMapMusic } from '../lib/sound.ts';
import type { AvatarId, SchoolSettings, StudentSessionPayload } from '../types/game.ts';
import { ChibiAvatar } from './ChibiAvatar.tsx';

interface LoginScreenProps {
  schoolSettings?: SchoolSettings;
  onStudentAuthenticated: (
    session: StudentSessionPayload & { issuedDemoCode?: string }
  ) => void;
  onOpenTeacherPortal: () => void;
}

export function LoginScreen({
  schoolSettings,
  onStudentAuthenticated,
  onOpenTeacherPortal,
}: LoginScreenProps) {
  const [studentCode, setStudentCode] = useState('');
  const [demoName, setDemoName] = useState('');
  const [demoAvatar, setDemoAvatar] = useState<AvatarId>('owl');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [backdropFailed, setBackdropFailed] = useState(false);

  async function handleCodeLogin(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const session = await loginStudentByCode(studentCode);
      playOpenIslandSound();
      startMapMusic();
      onStudentAuthenticated(session);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể xác thực mã học sinh.');
    } finally {
      setLoading(false);
    }
  }

  async function handleQuickTrial() {
    setError(null);
    setLoading(true);
    try {
      const session = await loginDemoStudent(
        demoName.trim() || 'Nhà Thám Hiểm Nhí',
        demoAvatar
      );
      playOpenIslandSound();
      startMapMusic();
      onStudentAuthenticated(session);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể khởi tạo phiên học thử.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="relative flex-1 w-full h-full flex flex-col overflow-y-auto">
      {/* 3D Chibi World Backdrop */}
      <div className="absolute inset-0 z-0 overflow-hidden bg-gradient-to-br from-[#0ea5e9] via-[#38bdf8] to-[#bae6fd]">
        {!backdropFailed && (
          <img
            src={LOGIN_BACKDROP_URL}
            alt="Thế Giới Đảo Tri Thức 3D Chibi"
            referrerPolicy="no-referrer"
            onError={() => setBackdropFailed(true)}
            className="w-full h-full object-cover object-center scale-[1.02]"
          />
        )}
        <div className="absolute inset-0 bg-gradient-to-r from-[#0c2d48]/85 via-[#0c2d48]/58 to-[#0c2d48]/42" />
      </div>

      {/* Top Subtle Bar with School Name & Teacher Portal Access */}
      <div className="relative z-20 flex items-center justify-between gap-3 px-4 sm:px-6 pt-3 sm:pt-4">
        <div className="inline-flex items-center gap-2 text-xs sm:text-sm font-bold text-amber-200 min-w-0">
          <Compass className="w-4 h-4 text-amber-300 shrink-0" />
          <span className="truncate">
            {schoolSettings?.schoolName?.trim()
              ? `${schoolSettings.schoolName.trim()} · Hành Trình Chinh Phục Tri Thức`
              : 'Hành Trình Chinh Phục Tri Thức'}
          </span>
        </div>

        <button
          type="button"
          onClick={onOpenTeacherPortal}
          className="chibi-btn-wood px-3.5 py-1.5 rounded-xl text-xs font-extrabold flex items-center gap-1.5 shrink-0 cursor-pointer"
        >
          <ShieldCheck className="w-4 h-4 text-sky-700 shrink-0" />
          <span>
            {schoolSettings?.teacherDisplayName
              ? `Cổng GV · ${schoolSettings.teacherDisplayName}`
              : 'Cổng Giáo Viên'}
          </span>
        </button>
      </div>

      {/* Foreground 16:9 Split Content */}
      <div className="relative z-10 flex-1 grid grid-cols-1 lg:grid-cols-12 gap-4 lg:gap-7 p-4 sm:p-6 items-center">
        {/* Left Zone: Storybook World & 4 Subject Islands */}
        <div className="lg:col-span-7 flex flex-col justify-center text-white space-y-4 lg:pr-4">
          <div className="space-y-2.5">
            <h1 className="text-3xl sm:text-4xl lg:text-[2.85rem] font-extrabold leading-[1.1] tracking-tight text-white [text-wrap:balance] drop-shadow-[0_3px_10px_rgba(12,45,72,0.55)]">
              Thế Giới Đảo Tri Thức
            </h1>

            <p className="text-sm sm:text-base text-sky-50/95 max-w-xl leading-relaxed drop-shadow-[0_1px_4px_rgba(12,45,72,0.5)]">
              Chào mừng các nhà thám hiểm tiểu học! Nhập mã học sinh do thầy cô cấp để chinh phục 4 hòn đảo Toán học, Khoa học, Tiếng Việt, Lịch sử – Địa lí và mở khóa Cổng Kho Báu.
            </p>
          </div>

          {/* 4 Subject Islands Showcase */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 sm:gap-3">
            {ISLAND_CONFIGS.map((island) => (
              <div
                key={island.id}
                className="rounded-2xl bg-[#fffdf7]/95 text-[#2a1e17] p-2.5 border-2 border-[#e4d2b0] shadow-[0_6px_16px_rgba(12,45,72,0.22)] flex flex-col items-center text-center gap-1.5"
              >
                <div className="w-14 h-14 rounded-2xl overflow-hidden border-2 border-[#e4d2b0] bg-sky-50 shrink-0">
                  <img
                    src={island.imageUrl}
                    alt={island.title}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                  />
                </div>
                <div className="min-w-0 w-full">
                  <div className="text-xs font-extrabold truncate" style={{ color: island.accentHex }}>
                    {island.subjectName}
                  </div>
                  <div className="text-[11px] font-semibold text-[#665446] truncate">
                    {island.themeTitle}
                  </div>
                </div>
              </div>
            ))}
          </div>

          <div className="hidden sm:flex items-center gap-4 text-xs text-sky-100/95 font-medium">
            <span>10 câu ngẫu nhiên mỗi lượt</span>
            <span aria-hidden="true">·</span>
            <span>Tối đa 2 lần trả lời (10đ / 5đ)</span>
            <span aria-hidden="true">·</span>
            <span>Đạt ≥ 5 câu mở thư khen</span>
          </div>
        </div>

        {/* Right Zone: Student Access Code Card (NO email/password/registration required) */}
        <div className="lg:col-span-5 flex items-center justify-center">
          <div className="chibi-panel w-full max-w-md rounded-3xl p-4 sm:p-5 text-[#2a1e17] space-y-4">
            <div className="flex items-center gap-2.5">
              <div className="w-10 h-10 rounded-2xl bg-amber-100 border-2 border-amber-300 flex items-center justify-center shrink-0">
                <GraduationCap className="w-5 h-5 text-amber-700" />
              </div>
              <div>
                <h2 className="text-lg font-extrabold text-[#2a1e17]">Cổng Học Sinh</h2>
                <p className="text-xs text-[#665446]">
                  Không cần tạo tài khoản · Chỉ cần mã học sinh
                </p>
              </div>
            </div>

            <form onSubmit={handleCodeLogin} className="space-y-3">
              <div>
                <label htmlFor="studentCode" className="block text-xs font-bold text-[#5c4938] mb-1">
                  Nhập Mã Học Sinh (6–8 ký tự do giáo viên cấp)
                </label>
                <div className="relative">
                  <input
                    id="studentCode"
                    type="text"
                    required
                    value={studentCode}
                    onChange={(e) => setStudentCode(e.target.value.toUpperCase())}
                    placeholder="VD: K7M9P2X"
                    maxLength={12}
                    autoComplete="off"
                    className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-white border-2 border-[#dfc9a2] text-base font-mono font-bold tracking-widest uppercase focus:outline-none focus:border-amber-500"
                  />
                  <KeyRound className="w-4 h-4 text-amber-600 absolute left-3.5 top-1/2 -translate-y-1/2" />
                </div>
              </div>

              {error && (
                <div
                  role="alert"
                  className="text-xs font-semibold text-red-700 bg-red-50 border border-red-200 rounded-xl px-3 py-2"
                >
                  {error}
                </div>
              )}

              <button
                type="submit"
                disabled={loading}
                className="chibi-btn-gold w-full py-2.5 px-4 rounded-xl text-sm font-extrabold flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
              >
                <span>{loading ? 'Đang kiểm tra mã...' : 'Bắt đầu hành trình'}</span>
              </button>
            </form>

            {/* Quick Trial Section for Immediate Exploration */}
            <div className="pt-3 border-t border-[#e5d5b7] space-y-2.5">
              <div className="flex items-center justify-between text-xs font-bold text-[#5c4938]">
                <span>Chưa có mã lớp? Học thử nhanh:</span>
              </div>

              <div className="grid grid-cols-4 gap-2">
                {AVATAR_OPTIONS.map((av) => {
                  const selected = demoAvatar === av.id;
                  return (
                    <button
                      key={av.id}
                      type="button"
                      onClick={() => setDemoAvatar(av.id)}
                      className={`p-1.5 rounded-xl border-2 flex flex-col items-center gap-1 transition-all cursor-pointer ${
                        selected
                          ? 'bg-amber-50 border-amber-500 shadow-[0_3px_0_#d97706]'
                          : 'bg-white/80 border-[#e4d2b0] hover:border-amber-300'
                      }`}
                    >
                      <ChibiAvatar avatarId={av.id} size={32} />
                      <span className="text-[10px] font-bold truncate w-full text-center text-[#3d2c1e]">
                        {av.name.split(' ')[0]}
                      </span>
                    </button>
                  );
                })}
              </div>

              <div className="flex gap-2">
                <input
                  type="text"
                  value={demoName}
                  onChange={(e) => setDemoName(e.target.value)}
                  placeholder="Tên của bạn (tuỳ chọn)"
                  maxLength={32}
                  className="flex-1 min-w-0 px-3 py-2 rounded-xl bg-white border-2 border-[#e0cea9] text-xs font-semibold focus:outline-none focus:border-amber-500"
                />
                <button
                  type="button"
                  disabled={loading}
                  onClick={handleQuickTrial}
                  className="chibi-btn-wood px-3.5 py-2 rounded-xl text-xs font-extrabold flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
                >
                  <Sparkles className="w-3.5 h-3.5 text-amber-600" />
                  <span>Cấp mã & Vào ngay</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
