import { useMemo, useState } from 'react';
import {
  Anchor,
  ArrowRight,
  Award,
  CheckCircle2,
  Compass,
  Crown,
  Flag,
  Lock,
  LogOut,
  Play,
  Sparkles,
  Volume2,
  VolumeX,
} from 'lucide-react';
import {
  HARBOR_START_POS,
  ISLAND_CONFIGS,
  TREASURE_GATE_IMAGE_URL,
  TREASURE_GATE_POS,
  type IslandClientConfig,
} from '../data/islands.ts';
import {
  isSoundEnabled,
  playOpenIslandSound,
  playSelectOptionSound,
  setSoundEnabled,
  startMapMusic,
  stopMapMusic,
} from '../lib/sound.ts';
import type {
  CertificateRecord,
  IslandId,
  IslandProgressSummary,
  IslandStatus,
  SchoolSettings,
  StudentProfile,
} from '../types/game.ts';
import { ChibiAirshipMarker, ChibiAvatar } from './ChibiAvatar.tsx';

interface JourneyMapProps {
  student: StudentProfile;
  schoolSettings?: SchoolSettings;
  issuedDemoCode: string | null;
  progress: Record<IslandId, IslandProgressSummary>;
  certificates: CertificateRecord[];
  treasureUnlocked: boolean;
  onStartIsland: (islandId: IslandId) => void;
  onOpenTreasureGate: () => void;
  onOpenCertificates: () => void;
  onLogout: () => void;
}

type MapFocusTarget = IslandId | 'treasure';

function getStatusLabel(status: IslandStatus): { text: string; colorClass: string } {
  if (status === 'passed') {
    return { text: 'Đã vượt qua', colorClass: 'text-emerald-700' };
  }
  if (status === 'in_progress') {
    return { text: 'Đang chinh phục', colorClass: 'text-amber-700' };
  }
  return { text: 'Chưa chinh phục', colorClass: 'text-[#6e5a49]' };
}

export function JourneyMap({
  student,
  schoolSettings,
  issuedDemoCode,
  progress,
  certificates,
  treasureUnlocked,
  onStartIsland,
  onOpenTreasureGate,
  onOpenCertificates,
  onLogout,
}: JourneyMapProps) {
  const [focusedTarget, setFocusedTarget] = useState<MapFocusTarget>('math');
  const [hoveredTarget, setHoveredTarget] = useState<MapFocusTarget | null>(null);
  const [soundOn, setSoundOn] = useState<boolean>(isSoundEnabled());
  const [failedImages, setFailedImages] = useState<Record<string, boolean>>({});

  const passedCount = useMemo(
    () => ISLAND_CONFIGS.filter((isl) => progress[isl.id]?.status === 'passed').length,
    [progress]
  );

  const totalBestScore = useMemo(
    () => ISLAND_CONFIGS.reduce((sum, isl) => sum + (progress[isl.id]?.bestScore ?? 0), 0),
    [progress]
  );

  const airshipPos = useMemo(() => {
    const active = hoveredTarget ?? focusedTarget;
    if (active === 'treasure') return TREASURE_GATE_POS;
    const found = ISLAND_CONFIGS.find((i) => i.id === active);
    return found ? found.mapPos : HARBOR_START_POS;
  }, [focusedTarget, hoveredTarget]);

  const selectedIsland: IslandClientConfig | null = useMemo(() => {
    if (focusedTarget === 'treasure') return null;
    return ISLAND_CONFIGS.find((i) => i.id === focusedTarget) ?? ISLAND_CONFIGS[0];
  }, [focusedTarget]);

  function handleSelectIsland(islandId: IslandId) {
    playSelectOptionSound();
    setFocusedTarget(islandId);
  }

  function handleEnterIsland(islandId: IslandId) {
    playOpenIslandSound();
    onStartIsland(islandId);
  }

  function toggleSound() {
    const next = !soundOn;
    setSoundEnabled(next);
    setSoundOn(next);
    if (next) {
      playSelectOptionSound();
      startMapMusic();
    } else {
      stopMapMusic();
    }
  }

  const pathSegments = [
    {
      id: 'harbor-math',
      d: `M ${HARBOR_START_POS.x} ${HARBOR_START_POS.y} Q 10 38, ${ISLAND_CONFIGS[0].mapPos.x} ${ISLAND_CONFIGS[0].mapPos.y}`,
      active: true,
    },
    {
      id: 'math-sci',
      d: `M ${ISLAND_CONFIGS[0].mapPos.x} ${ISLAND_CONFIGS[0].mapPos.y} C 24 42, 27 32, ${ISLAND_CONFIGS[1].mapPos.x} ${ISLAND_CONFIGS[1].mapPos.y}`,
      active: progress.math?.status === 'passed',
    },
    {
      id: 'sci-vie',
      d: `M ${ISLAND_CONFIGS[1].mapPos.x} ${ISLAND_CONFIGS[1].mapPos.y} C 45 28, 46 60, ${ISLAND_CONFIGS[2].mapPos.x} ${ISLAND_CONFIGS[2].mapPos.y}`,
      active: progress.science?.status === 'passed',
    },
    {
      id: 'vie-hg',
      d: `M ${ISLAND_CONFIGS[2].mapPos.x} ${ISLAND_CONFIGS[2].mapPos.y} C 62 58, 62 34, ${ISLAND_CONFIGS[3].mapPos.x} ${ISLAND_CONFIGS[3].mapPos.y}`,
      active: progress.vietnamese?.status === 'passed',
    },
    {
      id: 'hg-treasure',
      d: `M ${ISLAND_CONFIGS[3].mapPos.x} ${ISLAND_CONFIGS[3].mapPos.y} Q 80 32, ${TREASURE_GATE_POS.x} ${TREASURE_GATE_POS.y}`,
      active: treasureUnlocked,
    },
  ];

  const grandCert = certificates.find((c) => c.certType === 'grand');

  return (
    <div className="relative flex-1 w-full h-full flex flex-col overflow-hidden bg-gradient-to-b from-[#bae6fd] via-[#7dd3fc] to-[#38bdf8]">
      {/* Top 3-Zone HUD */}
      <header className="relative z-30 flex flex-wrap md:flex-nowrap items-center justify-between gap-3 md:gap-6 px-3 sm:px-5 py-2.5 bg-[#fffdf7]/95 border-b-2 border-[#e2cfa9] shadow-sm">
        {/* Zone 1: Brand + Student Profile */}
        <div className="flex items-center gap-2.5 min-w-0 shrink-0">
          <div className="flex items-center gap-2">
            <Compass className="w-5 h-5 text-amber-600 shrink-0" />
            <div className="leading-tight">
              <span className="font-display text-base sm:text-lg font-extrabold tracking-tight text-[#2a1e17] whitespace-nowrap block">
                Đảo Tri Thức
              </span>
              {schoolSettings?.schoolName?.trim() && (
                <span className="text-[10px] font-bold text-[#6e5a49] truncate max-w-[160px] block">
                  {schoolSettings.schoolName.trim()}
                </span>
              )}
            </div>
          </div>
          <span className="text-[#c5b08b]" aria-hidden="true">
            ·
          </span>
          <div className="flex items-center gap-2 min-w-0">
            <ChibiAvatar avatarId={student.avatarId} size={30} className="shrink-0" />
            <div className="min-w-0 leading-tight">
              <div className="text-xs sm:text-sm font-bold text-[#2a1e17] truncate max-w-[140px] sm:max-w-[190px]">
                {student.fullName}
              </div>
              <div className="text-[11px] text-[#6e5a49] whitespace-nowrap">
                Lớp {student.className}
                {issuedDemoCode ? ` · Mã: ${issuedDemoCode}` : ''}
              </div>
            </div>
          </div>
        </div>

        {/* Zone 2: Journey Progress Metrics (tabular numerals) */}
        <div className="hidden lg:flex items-center gap-4 text-xs font-bold text-[#4d3c2d] tabular-nums">
          <div className="flex items-center gap-1.5 whitespace-nowrap">
            <Flag className="w-4 h-4 text-emerald-600 shrink-0" />
            <span>Đã vượt: {passedCount}/4 đảo</span>
          </div>
          <span className="text-[#c5b08b]" aria-hidden="true">
            ·
          </span>
          <div className="flex items-center gap-1.5 whitespace-nowrap">
            <Sparkles className="w-4 h-4 text-amber-500 shrink-0" />
            <span>Tổng điểm: {totalBestScore} đ</span>
          </div>
          <span className="text-[#c5b08b]" aria-hidden="true">
            ·
          </span>
          <div className="whitespace-nowrap">Thư khen: {certificates.length}</div>
        </div>

        {/* Zone 3: Primary Controls */}
        <div className="flex items-center gap-2 shrink-0 ml-auto md:ml-0">
          <button
            type="button"
            onClick={onOpenCertificates}
            className="chibi-btn-wood px-3 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
          >
            <Award className="w-3.5 h-3.5 text-amber-600 shrink-0" />
            <span>Thư khen ({certificates.length})</span>
          </button>
          <button
            type="button"
            onClick={toggleSound}
            aria-label={soundOn ? 'Tắt âm thanh' : 'Bật âm thanh'}
            title={soundOn ? 'Tắt âm thanh' : 'Bật âm thanh'}
            className="chibi-btn-wood p-2 rounded-xl cursor-pointer"
          >
            {soundOn ? (
              <Volume2 className="w-4 h-4 text-[#3d2c1e]" />
            ) : (
              <VolumeX className="w-4 h-4 text-[#8c7763]" />
            )}
          </button>
          <button
            type="button"
            onClick={() => {
              stopMapMusic();
              onLogout();
            }}
            className="chibi-btn-wood px-3 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1.5 whitespace-nowrap cursor-pointer text-[#6e3b2e]"
          >
            <LogOut className="w-3.5 h-3.5 shrink-0" />
            <span className="hidden sm:inline">Thoát</span>
          </button>
        </div>
      </header>

      {/* Main Interactive World Map */}
      <div className="relative flex-1 w-full overflow-y-auto md:overflow-hidden">
        {/* Ambient Layered Sky, Ocean & Clouds */}
        <div className="absolute inset-0 pointer-events-none overflow-hidden">
          <div className="absolute inset-0 bg-gradient-to-b from-[#e0f2fe] via-[#bae6fd] via-35% to-[#38bdf8]" />
          <div className="absolute inset-x-0 bottom-0 h-[68%] bg-gradient-to-b from-[#22d3ee]/35 via-[#0ea5e9]/45 to-[#0284c7]/65" />
          <svg
            viewBox="0 0 1200 220"
            className="w-full h-auto opacity-85 animate-cloud-drift"
            preserveAspectRatio="none"
          >
            <g fill="#FFFFFF">
              <ellipse cx="130" cy="68" rx="70" ry="24" />
              <ellipse cx="165" cy="54" rx="45" ry="26" />
              <ellipse cx="510" cy="46" rx="85" ry="22" />
              <ellipse cx="550" cy="36" rx="52" ry="24" />
              <ellipse cx="960" cy="72" rx="90" ry="25" />
              <ellipse cx="910" cy="58" rx="48" ry="24" />
            </g>
          </svg>
          <svg
            viewBox="0 0 1200 400"
            className="absolute bottom-0 inset-x-0 w-full h-[60%] opacity-25"
            preserveAspectRatio="none"
          >
            <path
              d="M0 90 Q 120 65, 240 90 T 480 90 T 720 90 T 960 90 T 1200 90"
              stroke="#FFFFFF"
              strokeWidth="4"
              fill="none"
              strokeLinecap="round"
            />
            <path
              d="M60 180 Q 180 155, 300 180 T 540 180 T 780 180 T 1020 180 T 1260 180"
              stroke="#FFFFFF"
              strokeWidth="3.5"
              fill="none"
              strokeLinecap="round"
            />
            <path
              d="M-40 280 Q 100 255, 240 280 T 480 280 T 720 280 T 960 280 T 1200 280"
              stroke="#FFFFFF"
              strokeWidth="4"
              fill="none"
              strokeLinecap="round"
            />
          </svg>
        </div>

        {/* DESKTOP / TABLET 16:9 INTERACTIVE SPATIAL MAP */}
        <div className="hidden md:block relative w-full h-full">
          {/* Interactive Winding SVG Paths */}
          <svg
            viewBox="0 0 100 100"
            preserveAspectRatio="none"
            className="absolute inset-0 w-full h-full pointer-events-none z-10"
          >
            <defs>
              <filter id="pathGlow" x="-20%" y="-20%" width="140%" height="140%">
                <feGaussianBlur stdDeviation="0.6" result="blur" />
                <feMerge>
                  <feMergeNode in="blur" />
                  <feMergeNode in="SourceGraphic" />
                </feMerge>
              </filter>
            </defs>

            {pathSegments.map((seg, idx) => {
              const targetMap: MapFocusTarget[] = [
                'math',
                'science',
                'vietnamese',
                'history_geo',
                'treasure',
              ];
              const target = targetMap[idx];
              const isHighlighted = (hoveredTarget ?? focusedTarget) === target;
              return (
                <g
                  key={seg.id}
                  className="pointer-events-stroke cursor-pointer"
                  onMouseEnter={() => setHoveredTarget(target)}
                  onMouseLeave={() => setHoveredTarget(null)}
                  onClick={() => {
                    playSelectOptionSound();
                    setFocusedTarget(target);
                  }}
                >
                  <path d={seg.d} fill="none" stroke="transparent" strokeWidth="5" />
                  <path
                    d={seg.d}
                    fill="none"
                    stroke="rgba(12, 45, 72, 0.32)"
                    strokeWidth={isHighlighted ? '2.0' : '1.6'}
                    strokeDasharray="2.2 2.2"
                    strokeLinecap="round"
                  />
                  <path
                    d={seg.d}
                    fill="none"
                    stroke={seg.active || isHighlighted ? '#FBBF24' : '#F8FAFC'}
                    strokeOpacity={seg.active || isHighlighted ? 0.98 : 0.65}
                    strokeWidth={seg.active || isHighlighted ? '1.15' : '0.85'}
                    strokeDasharray="2.2 2.2"
                    strokeLinecap="round"
                    filter={seg.active || isHighlighted ? 'url(#pathGlow)' : undefined}
                    className={seg.active || isHighlighted ? 'animate-path-flow' : undefined}
                  />
                </g>
              );
            })}

            {/* Victory Beams from passed islands to Treasure Gate */}
            {ISLAND_CONFIGS.map((isl) => {
              if (progress[isl.id]?.status !== 'passed') return null;
              return (
                <line
                  key={`beam-${isl.id}`}
                  x1={isl.mapPos.x}
                  y1={isl.mapPos.y}
                  x2={TREASURE_GATE_POS.x}
                  y2={TREASURE_GATE_POS.y}
                  stroke={isl.accentHex}
                  strokeOpacity="0.45"
                  strokeWidth="0.5"
                  strokeDasharray="1.2 1.8"
                  className="animate-path-flow"
                />
              );
            })}
          </svg>

          {/* Harbor Start */}
          <div
            style={{ left: `${HARBOR_START_POS.x}%`, top: `${HARBOR_START_POS.y}%` }}
            className="absolute -translate-x-1/2 -translate-y-1/2 z-10 flex flex-col items-center pointer-events-none"
          >
            <div className="w-10 h-10 rounded-2xl bg-[#fffdf7] border-2 border-[#d4bc94] shadow-md flex items-center justify-center">
              <Anchor className="w-5 h-5 text-sky-700" />
            </div>
            <span className="mt-1 px-2 py-0.5 rounded-lg bg-[#0c2d48]/80 text-white text-[11px] font-bold whitespace-nowrap">
              Bến Xuất Phát
            </span>
          </div>

          {/* 4 Subject Islands (Free Order!) */}
          {ISLAND_CONFIGS.map((island, idx) => {
            const prog = progress[island.id];
            const status: IslandStatus = prog?.status ?? 'not_started';
            const isPassed = status === 'passed';
            const isSelected = focusedTarget === island.id;
            const statusMeta = getStatusLabel(status);
            const floatClass =
              idx % 2 === 0 ? 'animate-chibi-float' : 'animate-chibi-float-delayed';

            return (
              <div
                key={island.id}
                style={{ left: `${island.mapPos.x}%`, top: `${island.mapPos.y}%` }}
                className="absolute -translate-x-1/2 -translate-y-1/2 z-20"
              >
                <button
                  type="button"
                  onClick={() => handleSelectIsland(island.id)}
                  onDoubleClick={() => handleEnterIsland(island.id)}
                  onMouseEnter={() => setHoveredTarget(island.id)}
                  onMouseLeave={() => setHoveredTarget(null)}
                  className={`group relative flex flex-col items-center cursor-pointer focus:outline-none ${floatClass}`}
                >
                  {/* Victory Flag on passed islands */}
                  {isPassed && (
                    <div
                      title="Đã vượt qua đảo!"
                      className="absolute -top-2.5 right-2 z-30 w-8 h-8 rounded-full bg-amber-400 border-2 border-white shadow-md flex items-center justify-center text-[#2b1806]"
                    >
                      <Flag className="w-4 h-4 fill-emerald-600 text-emerald-700" />
                    </div>
                  )}

                  {/* 3D Floating Island Diorama */}
                  <div
                    className={`relative w-[108px] h-[108px] lg:w-[132px] lg:h-[132px] xl:w-[144px] xl:h-[144px] rounded-full overflow-hidden border-4 transition-transform duration-200 ${
                      isPassed
                        ? 'border-amber-400 shadow-[0_0_28px_rgba(251,191,36,0.7),0_14px_28px_rgba(12,45,72,0.3)] group-hover:scale-105'
                        : isSelected
                          ? 'scale-105 border-amber-400 shadow-[0_18px_36px_rgba(12,45,72,0.36),0_0_0_5px_rgba(251,191,36,0.45)]'
                          : 'border-white/95 shadow-[0_14px_28px_rgba(12,45,72,0.3)] group-hover:scale-105'
                    }`}
                    style={{ backgroundColor: '#e0f2fe' }}
                  >
                    {!failedImages[island.id] ? (
                      <img
                        src={island.imageUrl}
                        alt={island.title}
                        referrerPolicy="no-referrer"
                        onError={() =>
                          setFailedImages((prev) => ({ ...prev, [island.id]: true }))
                        }
                        className="w-full h-full object-cover object-center scale-105"
                      />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center text-sm font-bold text-slate-700">
                        {island.subjectName}
                      </div>
                    )}
                  </div>

                  {/* Island Nameplate */}
                  <div
                    className={`mt-1.5 px-3 py-1.5 rounded-xl border-2 transition-all text-center min-w-[148px] ${
                      isSelected
                        ? 'bg-[#fffdf7] border-amber-500 shadow-[0_4px_0_#d97706]'
                        : 'bg-[#fffdf7]/95 border-[#dfcba6] shadow-[0_3px_0_#c6af84] group-hover:border-amber-400'
                    }`}
                  >
                    <div className="flex items-center justify-center gap-1 text-[11px] font-extrabold whitespace-nowrap">
                      <span style={{ color: island.accentHex }}>{island.title}</span>
                      {isPassed && <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />}
                    </div>
                    <div className="text-[11px] font-bold text-[#2a1e17] tabular-nums whitespace-nowrap mt-0.5">
                      {prog?.bestScore ?? 0} đ · {prog?.bestCorrect ?? 0}/10 câu
                    </div>
                    <div className={`text-[10px] font-bold whitespace-nowrap ${statusMeta.colorClass}`}>
                      {statusMeta.text}
                    </div>
                  </div>
                </button>
              </div>
            );
          })}

          {/* Cổng Kho Báu Tri Thức */}
          <div
            style={{ left: `${TREASURE_GATE_POS.x}%`, top: `${TREASURE_GATE_POS.y}%` }}
            className="absolute -translate-x-1/2 -translate-y-1/2 z-20"
          >
            <button
              type="button"
              onClick={() => {
                playOpenIslandSound();
                setFocusedTarget('treasure');
                onOpenTreasureGate();
              }}
              onMouseEnter={() => setHoveredTarget('treasure')}
              onMouseLeave={() => setHoveredTarget(null)}
              className="group relative flex flex-col items-center cursor-pointer focus:outline-none animate-chibi-float-slow"
            >
              <div
                className={`relative w-[120px] h-[120px] lg:w-[148px] lg:h-[148px] xl:w-[164px] xl:h-[164px] rounded-[2rem] overflow-hidden border-4 transition-transform duration-200 ${
                  treasureUnlocked
                    ? 'border-amber-400 shadow-[0_0_32px_rgba(251,191,36,0.75),0_18px_36px_rgba(12,45,72,0.34)] group-hover:scale-105'
                    : 'border-[#e7d4af] shadow-[0_16px_32px_rgba(12,45,72,0.34)] group-hover:scale-105'
                }`}
              >
                {!failedImages.treasure ? (
                  <img
                    src={TREASURE_GATE_IMAGE_URL}
                    alt="Cổng Kho Báu Tri Thức"
                    referrerPolicy="no-referrer"
                    onError={() =>
                      setFailedImages((prev) => ({ ...prev, treasure: true }))
                    }
                    className="w-full h-full object-cover object-center scale-105"
                  />
                ) : (
                  <div className="w-full h-full bg-amber-100 flex items-center justify-center">
                    <Crown className="w-12 h-12 text-amber-600" />
                  </div>
                )}

                {!treasureUnlocked && (
                  <div className="absolute top-2.5 right-2.5 w-7 h-7 rounded-full bg-[#2a1e17]/80 text-amber-200 flex items-center justify-center border border-amber-300/60">
                    <Lock className="w-3.5 h-3.5" />
                  </div>
                )}
              </div>

              <div className="mt-1.5 px-3.5 py-2 rounded-xl bg-[#fffdf7]/98 border-2 border-amber-400 shadow-[0_4px_0_#b45309] text-center min-w-[166px]">
                <div className="flex items-center justify-center gap-1.5 text-xs font-extrabold text-[#92400e] whitespace-nowrap">
                  <Crown className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                  <span>Cổng Kho Báu</span>
                </div>
                <div className="text-[11px] font-semibold text-[#6e5a49] mt-0.5 whitespace-nowrap">
                  {grandCert
                    ? 'Đã nhận Thư khen!'
                    : treasureUnlocked
                      ? 'Sẵn sàng mở cổng!'
                      : `Hoàn thành ${passedCount}/4 đảo`}
                </div>
                <div className="flex items-center justify-center gap-1.5 mt-1.5">
                  {ISLAND_CONFIGS.map((isl) => {
                    const active = progress[isl.id]?.status === 'passed';
                    return (
                      <span
                        key={isl.id}
                        title={`${isl.subjectName}: ${active ? 'Đã vượt qua' : 'Chưa vượt qua'}`}
                        className="w-4 h-4 rounded-full border-2 transition-all"
                        style={{
                          backgroundColor: active ? isl.accentHex : '#efe6d5',
                          borderColor: active ? '#ffffff' : '#cbb691',
                          boxShadow: active ? `0 0 8px ${isl.accentHex}` : 'none',
                        }}
                      />
                    );
                  })}
                </div>
              </div>
            </button>
          </div>

          {/* Animated Chibi Explorer Moving Along Map */}
          <div
            style={{
              left: `${airshipPos.x}%`,
              top: `${Math.max(11, airshipPos.y - 14)}%`,
            }}
            className="absolute -translate-x-1/2 -translate-y-1/2 z-30 transition-all duration-700 ease-out pointer-events-none"
          >
            <ChibiAirshipMarker avatarId={student.avatarId} />
          </div>

          {/* Bottom-Left Compact Island Briefing Dock */}
          {selectedIsland && (
            <div className="absolute left-3.5 bottom-3.5 z-30 w-[332px] lg:w-[374px] chibi-panel rounded-2xl p-3 flex items-center gap-3">
              <div className="w-14 h-14 rounded-2xl overflow-hidden border-2 border-[#e2cfa9] shrink-0 bg-sky-50">
                <img
                  src={selectedIsland.imageUrl}
                  alt={selectedIsland.title}
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
              </div>

              <div className="flex-1 min-w-0">
                <div
                  className="flex items-center gap-1.5 text-[11px] font-bold"
                  style={{ color: selectedIsland.accentHex }}
                >
                  <span>{selectedIsland.subjectName}</span>
                  <span aria-hidden="true">·</span>
                  <span className="text-[#6e5a49] truncate">{selectedIsland.mascotName}</span>
                </div>
                <h2 className="text-sm lg:text-base font-extrabold text-[#2a1e17] truncate">
                  {selectedIsland.title}
                </h2>
                <p className="text-[11px] lg:text-xs text-[#5c4938] line-clamp-2 leading-snug mt-0.5">
                  {selectedIsland.mascotGreeting}
                </p>
              </div>

              <button
                type="button"
                onClick={() => handleEnterIsland(selectedIsland.id)}
                className="chibi-btn-gold px-3.5 py-2.5 rounded-xl text-xs font-extrabold flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Play className="w-3.5 h-3.5 fill-current shrink-0" />
                <span>Chinh phục</span>
              </button>
            </div>
          )}
        </div>

        {/* MOBILE / SMALL-SCREEN RESPONSIVE ARCHIPELAGO VIEW */}
        <div className="md:hidden relative z-20 p-3.5 space-y-3">
          <div className="chibi-panel rounded-2xl p-3 flex items-center justify-between text-xs font-bold tabular-nums">
            <div className="flex items-center gap-1.5">
              <Flag className="w-4 h-4 text-emerald-600" />
              <span>Vượt đảo: {passedCount}/4</span>
            </div>
            <div className="flex items-center gap-1.5">
              <Sparkles className="w-4 h-4 text-amber-500" />
              <span>Điểm: {totalBestScore} đ</span>
            </div>
            <div>Thư khen: {certificates.length}</div>
          </div>

          <div className="space-y-3">
            {ISLAND_CONFIGS.map((island) => {
              const prog = progress[island.id];
              const status: IslandStatus = prog?.status ?? 'not_started';
              const statusMeta = getStatusLabel(status);
              return (
                <div key={island.id} className="chibi-panel rounded-2xl p-3 flex items-center gap-3">
                  <div className="w-20 h-20 rounded-2xl overflow-hidden border-2 border-[#e2cfa9] shrink-0">
                    <img
                      src={island.imageUrl}
                      alt={island.title}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                  </div>
                  <div className="flex-1 min-w-0">
                    <div
                      className="flex items-center gap-1.5 text-xs font-extrabold"
                      style={{ color: island.accentHex }}
                    >
                      <span>{island.title}</span>
                      {status === 'passed' && <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />}
                    </div>
                    <div className="text-[11px] text-[#665446] truncate">{island.themeTitle}</div>
                    <div className="text-xs font-bold text-[#2a1e17] mt-1 tabular-nums">
                      {prog?.bestScore ?? 0} đ ·{' '}
                      <span className={statusMeta.colorClass}>{statusMeta.text}</span>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleEnterIsland(island.id)}
                    className="chibi-btn-gold px-3.5 py-2.5 rounded-xl text-xs font-extrabold flex items-center gap-1 whitespace-nowrap shrink-0 min-h-[44px]"
                  >
                    <span>Vào đảo</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              );
            })}

            <div className="chibi-panel rounded-2xl p-3.5 flex items-center gap-3 border-amber-400">
              <div className="w-20 h-20 rounded-2xl overflow-hidden border-2 border-amber-400 shrink-0">
                <img
                  src={TREASURE_GATE_IMAGE_URL}
                  alt="Cổng Kho Báu Tri Thức"
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
              </div>
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-1.5 text-xs font-extrabold text-amber-700">
                  <Crown className="w-4 h-4" />
                  <span>Đích Đến Cuối Cùng</span>
                </div>
                <h2 className="text-base font-extrabold text-[#2a1e17]">Cổng Kho Báu</h2>
                <p className="text-xs text-[#665446]">
                  {treasureUnlocked
                    ? 'Đã mở khóa Kho Báu Tri Thức!'
                    : `Cần vượt qua ${4 - passedCount} đảo nữa`}
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  playOpenIslandSound();
                  onOpenTreasureGate();
                }}
                className="chibi-btn-gold px-3.5 py-2.5 rounded-xl text-xs font-extrabold whitespace-nowrap shrink-0 min-h-[44px]"
              >
                Mở Cổng
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
