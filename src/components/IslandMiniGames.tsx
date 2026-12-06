import { useEffect, useRef } from 'react';
import type { ClientSessionQuestion, IslandId, LuckEventType } from '../types/game.ts';
import {
  playHookLaunchSound,
  playLuckBonusSound,
  playShootPopSound,
  playTargetCatchSound,
  playTrapAlertSound,
  playWaterSplashSound,
} from '../lib/sound.ts';

interface IslandMiniGamesProps {
  islandId: IslandId;
  questions: ClientSessionQuestion[];
  onTargetCaptured: (sessionQuestionId: string) => void;
}

interface TargetEntity {
  sq: ClientSessionQuestion;
  x: number;
  y: number;
  baseX: number;
  baseY: number;
  vx: number;
  vy: number;
  radius: number;
  phase: number;
  bobAmp: number;
  scale: number;
  label: string;
}

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  color: string;
  alpha: number;
  life: number;
  maxLife: number;
  gravity: number;
}

interface FloatingBanner {
  x: number;
  y: number;
  text: string;
  color: string;
  life: number;
}

export const LUCK_LABELS: Record<
  LuckEventType,
  { title: string; badge: string; desc: string; bgClass: string; borderClass: string; textClass: string }
> = {
  normal: {
    title: 'Kho báu Chuẩn',
    badge: '10đ / 5đ',
    desc: 'Trả lời đúng lần 1 được +10 điểm, đúng lần 2 được +5 điểm!',
    bgClass: 'bg-sky-50',
    borderClass: 'border-sky-300',
    textClass: 'text-sky-900',
  },
  lucky_star: {
    title: 'NGÔI SAO HY VỌNG ×2',
    badge: '×2 ĐIỂM (20đ / 10đ)',
    desc: 'May mắn cực đỉnh! Câu hỏi này được NHÂN ĐÔI ĐIỂM SỐ (+20đ lần 1, +10đ lần 2)!',
    bgClass: 'bg-gradient-to-r from-amber-50 via-yellow-50 to-amber-100',
    borderClass: 'border-amber-400',
    textClass: 'text-amber-950',
  },
  trap_challenge: {
    title: 'THỬ THÁCH GỠ BẪY',
    badge: '+15đ / +8đ',
    desc: 'Ô thử thách kịch tính! Gỡ bẫy thành công nhận ngay +15 điểm (lần 1) hoặc +8 điểm (lần 2)!',
    bgClass: 'bg-gradient-to-r from-orange-50 to-rose-50',
    borderClass: 'border-orange-400',
    textClass: 'text-orange-950',
  },
  hint_hammer: {
    title: 'BÚA GỢI Ý THẦN KỲ',
    badge: 'LOẠI 1 ĐÁP ÁN SAI',
    desc: 'Phép màu trợ giúp! Một đáp án sai đã tự động được gạch bỏ giúp bạn dễ chọn hơn!',
    bgClass: 'bg-gradient-to-r from-cyan-50 to-indigo-50',
    borderClass: 'border-cyan-400',
    textClass: 'text-cyan-950',
  },
  shield_charm: {
    title: 'KHIÊN BẢO VỆ',
    badge: 'LẦN 2 VẪN +8đ',
    desc: 'Khiên phép bảo hộ! Ngay cả khi cần thử đến lần 2, bạn vẫn bảo toàn tới +8 điểm!',
    bgClass: 'bg-gradient-to-r from-emerald-50 to-teal-50',
    borderClass: 'border-emerald-400',
    textClass: 'text-emerald-950',
  },
};

const LANDMARK_NAMES = [
  'Trống Đồng',
  'Hải Đăng',
  'Thuyền Rồng',
  'Đỉnh Núi',
  'Cột Cờ',
  'Thành Cổ',
  'Rừng Dừa',
  'Đảo Ngọc',
  'Thác Bạc',
  'Cầu Vồng',
];

const GAME_META: Record<
  IslandId,
  { name: string; hint: string; actionLabel: string }
> = {
  math: {
    name: 'Đào Vàng Kho Báu',
    hint: 'Nhấn trực tiếp vào vàng, kim cương hoặc túi "?" (hoặc nhấn phím Space) để thả móc gắp câu hỏi!',
    actionLabel: 'Thả móc bất kỳ (Space)',
  },
  science: {
    name: 'Bắn Bong Bóng & Chim Đưa Thư',
    hint: 'Di chuyển ngắm và nhấn vào khinh khí cầu, bong bóng cầu vồng hoặc chim đưa thư đang bay!',
    actionLabel: 'Bắn mục tiêu gần nhất',
  },
  vietnamese: {
    name: 'Câu Cá Ngọc Trai Hồ Sen',
    hint: 'Nhấn vào cá chép vàng, sò ngọc trai, sao biển hoặc chiếc ủng tinh nghịch đang bơi để kéo câu hỏi!',
    actionLabel: 'Thả cần câu nhanh',
  },
  history_geo: {
    name: 'Thám Hiểm La Bàn Cổ',
    hint: 'Chọn 1 địa danh rực sáng trên bản đồ cổ để căng buồm thám hiểm và mở câu hỏi bí ẩn!',
    actionLabel: 'Xoay la bàn chọn nhanh',
  },
};

const CANVAS_W = 860;
const CANVAS_H = 380;

function drawRoundRectPath(
  context: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const radius = Math.min(r, w / 2, h / 2);
  context.moveTo(x + radius, y);
  context.lineTo(x + w - radius, y);
  context.quadraticCurveTo(x + w, y, x + w, y + radius);
  context.lineTo(x + w, y + h - radius);
  context.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
  context.lineTo(x + radius, y + h);
  context.quadraticCurveTo(x, y + h, x, y + h - radius);
  context.lineTo(x, y + radius);
  context.quadraticCurveTo(x, y, x + radius, y);
  context.closePath();
}

export function IslandMiniGames({
  islandId,
  questions,
  onTargetCaptured,
}: IslandMiniGamesProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const onCapturedRef = useRef(onTargetCaptured);
  onCapturedRef.current = onTargetCaptured;

  const triggerQuickRef = useRef<(() => void) | null>(null);
  const meta = GAME_META[islandId];
  const unresolved = questions.filter((q) => !q.isResolved);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = CANVAS_W * dpr;
    canvas.height = CANVAS_H * dpr;

    // Layout unresolved questions cleanly across the 860x380 playfield
    const entities: TargetEntity[] = unresolved.map((sq, idx) => {
      const cols = unresolved.length === 1 ? 1 : Math.min(5, Math.max(2, Math.ceil(unresolved.length / 2)));
      const col = idx % cols;
      const row = Math.floor(idx / cols);
      const spacingX = (CANVAS_W - 180) / Math.max(1, cols - 1);
      const baseX = cols === 1 ? CANVAS_W / 2 : 90 + col * spacingX + (row % 2 === 1 ? 22 : -14);
      const baseY =
        islandId === 'math'
          ? 162 + row * 110 + (col % 2) * 24
          : islandId === 'science'
            ? 88 + row * 98 + (col % 2) * 18
            : islandId === 'vietnamese'
              ? 172 + row * 102 + (col % 2) * 20
              : 108 + row * 128 + (col % 2) * 26;

      const radius = sq.luckEvent === 'lucky_star' ? 32 : sq.luckEvent === 'trap_challenge' ? 28 : 26;
      const speedDir = idx % 2 === 0 ? 1 : -1;
      return {
        sq,
        x: baseX,
        y: baseY,
        baseX,
        baseY,
        vx: speedDir * (28 + (idx % 4) * 14),
        vy: 0,
        radius,
        phase: idx * 0.9,
        bobAmp: islandId === 'math' ? 3 : 10 + (idx % 3) * 4,
        scale: 1,
        label: LANDMARK_NAMES[(sq.order - 1) % LANDMARK_NAMES.length],
      };
    });

    const particles: Particle[] = [];
    const banners: FloatingBanner[] = [];

    let pointerX = CANVAS_W / 2;
    let pointerY = CANVAS_H / 2;
    let hoveredId: string | null = null;
    let shakeFrames = 0;

    // Arcade action state (hook / projectile / bobber / ship)
    type ActionPhase = 'idle' | 'extending' | 'retracting' | 'resolving';
    let actionPhase: ActionPhase = 'idle';
    let craneAngle = 0;
    let craneDir = 1;
    let hookLen = 46;
    let lockedTarget: TargetEntity | null = null;
    let resolveTimer = 0;

    // Projectile / bobber / ship current position
    let actorX = islandId === 'history_geo' ? 120 : CANVAS_W / 2;
    let actorY = islandId === 'science' ? CANVAS_H - 42 : islandId === 'vietnamese' ? 76 : 56;
    let projX = actorX;
    let projY = actorY;
    let projStartX = actorX;
    let projStartY = actorY;
    let projProgress = 0;

    function spawnParticles(
      x: number,
      y: number,
      colors: string[],
      count = 20,
      speed = 160,
      gravity = 220
    ) {
      for (let i = 0; i < count; i++) {
        const ang = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.4;
        const spd = speed * (0.45 + Math.random() * 0.75);
        particles.push({
          x,
          y,
          vx: Math.cos(ang) * spd,
          vy: Math.sin(ang) * spd - 40,
          radius: 3 + Math.random() * 4.5,
          color: colors[i % colors.length],
          alpha: 1,
          life: 0,
          maxLife: 0.48 + Math.random() * 0.35,
          gravity,
        });
      }
    }

    function playCatchEffects(target: TargetEntity) {
      const luck = target.sq.luckEvent;
      if (luck === 'lucky_star') {
        playLuckBonusSound();
        spawnParticles(target.x, target.y, ['#fbbf24', '#fde047', '#ffffff', '#f59e0b'], 28, 210, 140);
        banners.push({ x: target.x, y: target.y - 24, text: 'NGÔI SAO ×2!', color: '#b45309', life: 0.9 });
      } else if (luck === 'trap_challenge') {
        playTrapAlertSound();
        shakeFrames = 14;
        spawnParticles(target.x, target.y, ['#fb7185', '#f97316', '#fde047', '#ffffff'], 26, 220, 180);
        banners.push({ x: target.x, y: target.y - 24, text: 'GỠ BẪY +15Đ!', color: '#be123c', life: 0.9 });
      } else if (luck === 'hint_hammer') {
        playLuckBonusSound();
        spawnParticles(target.x, target.y, ['#22d3ee', '#38bdf8', '#ffffff', '#a5f3fc'], 24, 180, 120);
        banners.push({ x: target.x, y: target.y - 24, text: 'BÚA GỢI Ý!', color: '#0e7490', life: 0.9 });
      } else if (luck === 'shield_charm') {
        playTargetCatchSound();
        spawnParticles(target.x, target.y, ['#34d399', '#10b981', '#ffffff', '#6ee7b7'], 24, 180, 120);
        banners.push({ x: target.x, y: target.y - 24, text: 'KHIÊN BẢO VỆ!', color: '#047857', life: 0.9 });
      } else {
        playTargetCatchSound();
        spawnParticles(target.x, target.y, ['#fbbf24', '#38bdf8', '#ffffff'], 18, 150, 150);
        banners.push({ x: target.x, y: target.y - 24, text: 'MỞ CÂU HỎI!', color: '#1e3a8a', life: 0.8 });
      }
    }

    function launchAtTarget(target: TargetEntity | null) {
      if (actionPhase !== 'idle' || entities.length === 0) return;

      if (!target) {
        // Spacebar / quick trigger: for Gold Miner raycast along craneAngle; else pick nearest to pointer
        if (islandId === 'math') {
          const originX = CANVAS_W / 2;
          const originY = 58;
          const dirX = Math.sin(craneAngle);
          const dirY = Math.cos(craneAngle);
          let bestDist = Infinity;
          for (const ent of entities) {
            const dx = ent.x - originX;
            const dy = ent.y - originY;
            const proj = dx * dirX + dy * dirY;
            if (proj > 0) {
              const perp = Math.abs(dx * dirY - dy * dirX);
              if (perp <= ent.radius + 18 && proj < bestDist) {
                bestDist = proj;
                target = ent;
              }
            }
          }
          if (!target) {
            playHookLaunchSound();
            actionPhase = 'extending';
            lockedTarget = null;
            return;
          }
        } else {
          let minD = Infinity;
          for (const ent of entities) {
            const d = Math.hypot(ent.x - pointerX, ent.y - pointerY);
            if (d < minD) {
              minD = d;
              target = ent;
            }
          }
        }
      }

      if (!target) return;
      lockedTarget = target;

      if (islandId === 'math') {
        craneAngle = Math.atan2(target.x - CANVAS_W / 2, target.y - 58);
        playHookLaunchSound();
        actionPhase = 'extending';
      } else if (islandId === 'science') {
        playShootPopSound();
        projStartX = CANVAS_W / 2;
        projStartY = CANVAS_H - 42;
        projX = projStartX;
        projY = projStartY;
        projProgress = 0;
        actionPhase = 'extending';
      } else if (islandId === 'vietnamese') {
        playHookLaunchSound();
        projStartX = CANVAS_W / 2;
        projStartY = 74;
        projX = projStartX;
        projY = projStartY;
        projProgress = 0;
        actionPhase = 'extending';
      } else {
        playHookLaunchSound();
        projStartX = actorX;
        projStartY = actorY;
        projProgress = 0;
        actionPhase = 'extending';
      }
    }

    triggerQuickRef.current = () => {
      if (entities.length === 0) return;
      const randomEnt = entities[Math.floor(Math.random() * entities.length)];
      launchAtTarget(randomEnt);
    };

    function toCanvasCoords(clientX: number, clientY: number) {
      const rect = canvas!.getBoundingClientRect();
      return {
        x: ((clientX - rect.left) / rect.width) * CANVAS_W,
        y: ((clientY - rect.top) / rect.height) * CANVAS_H,
      };
    }

    function handlePointerMove(e: PointerEvent) {
      const pt = toCanvasCoords(e.clientX, e.clientY);
      pointerX = pt.x;
      pointerY = pt.y;
      let hit: string | null = null;
      for (const ent of entities) {
        if (Math.hypot(ent.x - pt.x, ent.y - pt.y) <= ent.radius + 12) {
          hit = ent.sq.sessionQuestionId;
          break;
        }
      }
      hoveredId = hit;
      canvas!.style.cursor = hit ? 'pointer' : islandId === 'science' ? 'crosshair' : 'pointer';
    }

    function handlePointerDown(e: PointerEvent) {
      const pt = toCanvasCoords(e.clientX, e.clientY);
      pointerX = pt.x;
      pointerY = pt.y;
      let picked: TargetEntity | null = null;
      for (const ent of entities) {
        if (Math.hypot(ent.x - pt.x, ent.y - pt.y) <= ent.radius + 16) {
          picked = ent;
          break;
        }
      }
      if (picked) {
        launchAtTarget(picked);
      } else if (islandId === 'math') {
        craneAngle = Math.max(-1.25, Math.min(1.25, Math.atan2(pt.x - CANVAS_W / 2, Math.max(40, pt.y - 58))));
        launchAtTarget(null);
      } else {
        // Snap nearest within generous touch cone
        let nearest: TargetEntity | null = null;
        let best = 130;
        for (const ent of entities) {
          const d = Math.hypot(ent.x - pt.x, ent.y - pt.y);
          if (d < best) {
            best = d;
            nearest = ent;
          }
        }
        if (nearest) launchAtTarget(nearest);
      }
    }

    function handleKeyDown(e: KeyboardEvent) {
      const targetEl = e.target as HTMLElement | null;
      if (
        targetEl &&
        (['INPUT', 'TEXTAREA', 'SELECT', 'BUTTON'].includes(targetEl.tagName) ||
          targetEl.isContentEditable)
      ) {
        return;
      }
      if (e.code === 'Space' && actionPhase === 'idle') {
        e.preventDefault();
        launchAtTarget(null);
      }
    }

    canvas.addEventListener('pointermove', handlePointerMove);
    canvas.addEventListener('pointerdown', handlePointerDown);
    window.addEventListener('keydown', handleKeyDown);

    let rafId = 0;
    let lastTime = performance.now();
    let elapsed = 0;

    function drawTargetIcon(ent: TargetEntity, time: number) {
      const isHover = hoveredId === ent.sq.sessionQuestionId;
      const pulse = 1 + Math.sin(time * 4 + ent.phase) * 0.055 + (isHover ? 0.12 : 0);
      const r = ent.radius * pulse;
      const luck = ent.sq.luckEvent;

      ctx!.save();
      ctx!.translate(ent.x, ent.y);

      // Soft aura ring for special luck targets
      if (luck !== 'normal') {
        const glowColor =
          luck === 'lucky_star'
            ? 'rgba(251, 191, 36, 0.36)'
            : luck === 'trap_challenge'
              ? 'rgba(244, 63, 94, 0.30)'
              : luck === 'hint_hammer'
                ? 'rgba(34, 211, 238, 0.32)'
                : 'rgba(16, 185, 129, 0.30)';
        ctx!.beginPath();
        ctx!.arc(0, 0, r + 9 + Math.sin(time * 5 + ent.phase) * 2.5, 0, Math.PI * 2);
        ctx!.fillStyle = glowColor;
        ctx!.fill();
      }

      if (islandId === 'math') {
        // GOLD MINER OBJECTS
        if (luck === 'trap_challenge') {
          // Cartoon sparkling TNT Bomb
          ctx!.beginPath();
          ctx!.arc(0, 2, r * 0.85, 0, Math.PI * 2);
          ctx!.fillStyle = '#334155';
          ctx!.fill();
          ctx!.lineWidth = 3;
          ctx!.strokeStyle = '#f43f5e';
          ctx!.stroke();
          // Fuse + spark
          ctx!.beginPath();
          ctx!.moveTo(4, -r * 0.72);
          ctx!.quadraticCurveTo(14, -r - 4, 18, -r + 2);
          ctx!.strokeStyle = '#fde047';
          ctx!.lineWidth = 3;
          ctx!.stroke();
          ctx!.beginPath();
          ctx!.arc(18, -r + 2, 4 + Math.sin(time * 18) * 2, 0, Math.PI * 2);
          ctx!.fillStyle = '#fb923c';
          ctx!.fill();
          ctx!.fillStyle = '#ffffff';
          ctx!.font = '800 11px "Outfit", sans-serif';
          ctx!.textAlign = 'center';
          ctx!.fillText('BOM +15', 0, 6);
        } else if (luck === 'hint_hammer') {
          // Glowing Blue Diamond
          ctx!.beginPath();
          ctx!.moveTo(0, -r);
          ctx!.lineTo(r * 0.92, -4);
          ctx!.lineTo(0, r * 0.92);
          ctx!.lineTo(-r * 0.92, -4);
          ctx!.closePath();
          const grad = ctx!.createLinearGradient(-r, -r, r, r);
          grad.addColorStop(0, '#67e8f9');
          grad.addColorStop(1, '#0284c7');
          ctx!.fillStyle = grad;
          ctx!.fill();
          ctx!.lineWidth = 2.5;
          ctx!.strokeStyle = '#ffffff';
          ctx!.stroke();
          ctx!.fillStyle = '#ffffff';
          ctx!.font = '800 10px "Outfit", sans-serif';
          ctx!.textAlign = 'center';
          ctx!.fillText('GỢI Ý', 0, 4);
        } else {
          // Gold Nugget / Lucky Star Ingot / Shield Chest
          ctx!.beginPath();
          ctx!.moveTo(-r * 0.85, r * 0.4);
          ctx!.lineTo(-r * 0.6, -r * 0.7);
          ctx!.lineTo(r * 0.35, -r * 0.85);
          ctx!.lineTo(r * 0.92, -r * 0.1);
          ctx!.lineTo(r * 0.62, r * 0.72);
          ctx!.lineTo(-r * 0.4, r * 0.78);
          ctx!.closePath();
          const grad = ctx!.createLinearGradient(-r, -r, r, r);
          if (luck === 'lucky_star') {
            grad.addColorStop(0, '#fef08a');
            grad.addColorStop(0.5, '#fbbf24');
            grad.addColorStop(1, '#d97706');
          } else if (luck === 'shield_charm') {
            grad.addColorStop(0, '#6ee7b7');
            grad.addColorStop(1, '#059669');
          } else {
            grad.addColorStop(0, '#fde68a');
            grad.addColorStop(1, '#ca8a04');
          }
          ctx!.fillStyle = grad;
          ctx!.fill();
          ctx!.lineWidth = 2.5;
          ctx!.strokeStyle = '#78350f';
          ctx!.stroke();
          ctx!.fillStyle = '#451a03';
          ctx!.font = '800 11px "Outfit", sans-serif';
          ctx!.textAlign = 'center';
          ctx!.fillText(
            luck === 'lucky_star' ? '★ ×2' : luck === 'shield_charm' ? 'KHIÊN' : `? #${ent.sq.order}`,
            0,
            4
          );
        }
      } else if (islandId === 'science') {
        // SKY SHOOTER: CARRIER BIRDS & RAINBOW BALLOONS
        if (luck === 'hint_hammer') {
          // Cute Chibi Carrier Bird carrying blue scroll
          const flap = Math.sin(time * 12 + ent.phase) * 7;
          ctx!.fillStyle = '#38bdf8';
          ctx!.beginPath();
          ctx!.ellipse(0, 0, r * 0.95, r * 0.68, 0, 0, Math.PI * 2);
          ctx!.fill();
          ctx!.lineWidth = 2.5;
          ctx!.strokeStyle = '#0369a1';
          ctx!.stroke();
          // Wing
          ctx!.beginPath();
          ctx!.ellipse(-4, -6 + flap * 0.4, 13, 8, -0.3, 0, Math.PI * 2);
          ctx!.fillStyle = '#bae6fd';
          ctx!.fill();
          // Beak & eye
          ctx!.beginPath();
          ctx!.moveTo(r * 0.85, -3);
          ctx!.lineTo(r * 1.15, 1);
          ctx!.lineTo(r * 0.85, 5);
          ctx!.closePath();
          ctx!.fillStyle = '#f59e0b';
          ctx!.fill();
          ctx!.beginPath();
          ctx!.arc(r * 0.45, -5, 3.2, 0, Math.PI * 2);
          ctx!.fillStyle = '#0f172a';
          ctx!.fill();
          // Scroll underneath
          ctx!.fillStyle = '#fef3c7';
          ctx!.fillRect(-11, r * 0.48, 22, 10);
          ctx!.strokeRect(-11, r * 0.48, 22, 10);
        } else {
          // Floating Hot Air Balloon / Magic Bubble
          const bGrad = ctx!.createRadialGradient(-r * 0.3, -r * 0.3, 4, 0, 0, r);
          if (luck === 'lucky_star') {
            bGrad.addColorStop(0, '#fef08a');
            bGrad.addColorStop(1, '#f59e0b');
          } else if (luck === 'trap_challenge') {
            bGrad.addColorStop(0, '#fda4af');
            bGrad.addColorStop(1, '#e11d48');
          } else if (luck === 'shield_charm') {
            bGrad.addColorStop(0, '#6ee7b7');
            bGrad.addColorStop(1, '#059669');
          } else {
            bGrad.addColorStop(0, '#bae6fd');
            bGrad.addColorStop(1, '#0284c7');
          }
          ctx!.beginPath();
          ctx!.arc(0, -3, r * 0.88, 0, Math.PI * 2);
          ctx!.fillStyle = bGrad;
          ctx!.fill();
          ctx!.lineWidth = 2.5;
          ctx!.strokeStyle = 'rgba(255,255,255,0.88)';
          ctx!.stroke();
          // Shine
          ctx!.beginPath();
          ctx!.arc(-r * 0.32, -r * 0.34, r * 0.2, 0, Math.PI * 2);
          ctx!.fillStyle = 'rgba(255,255,255,0.65)';
          ctx!.fill();
          // Basket / string
          ctx!.fillStyle = '#92400e';
          ctx!.fillRect(-7, r * 0.82, 14, 9);
          ctx!.fillStyle = '#ffffff';
          ctx!.font = '800 11px "Outfit", sans-serif';
          ctx!.textAlign = 'center';
          ctx!.fillText(
            luck === 'lucky_star'
              ? '★ ×2'
              : luck === 'trap_challenge'
                ? 'SÉT +15'
                : luck === 'shield_charm'
                  ? 'KHIÊN'
                  : `#${ent.sq.order}`,
            0,
            2
          );
        }
      } else if (islandId === 'vietnamese') {
        // RIVER FISHING: KOI FISH, PEARL CLAM, OLD BOOT
        if (luck === 'trap_challenge') {
          // Funny Pirate Boot
          ctx!.fillStyle = '#92400e';
          ctx!.beginPath();
          drawRoundRectPath(ctx!, -14, -18, 18, 26, 5);
          ctx!.fill();
          ctx!.beginPath();
          drawRoundRectPath(ctx!, -14, 2, 30, 14, 6);
          ctx!.fill();
          ctx!.lineWidth = 2.2;
          ctx!.strokeStyle = '#451a03';
          ctx!.stroke();
          ctx!.fillStyle = '#fef3c7';
          ctx!.font = '800 10px "Outfit", sans-serif';
          ctx!.textAlign = 'center';
          ctx!.fillText('ỦNG +15', 0, 26);
        } else if (luck === 'hint_hammer') {
          // Pearl Clam
          ctx!.beginPath();
          ctx!.arc(0, 4, r * 0.85, Math.PI, 0);
          ctx!.fillStyle = '#f472b6';
          ctx!.fill();
          ctx!.strokeStyle = '#9d174d';
          ctx!.lineWidth = 2;
          ctx!.stroke();
          ctx!.beginPath();
          ctx!.arc(0, 3, 9, 0, Math.PI * 2);
          ctx!.fillStyle = '#f8fafc';
          ctx!.fill();
          ctx!.fillStyle = '#831843';
          ctx!.font = '800 10px "Outfit", sans-serif';
          ctx!.textAlign = 'center';
          ctx!.fillText('NGỌC', 0, 20);
        } else {
          // Swimming Fish facing vx direction
          const dir = ent.vx >= 0 ? 1 : -1;
          ctx!.scale(dir, 1);
          const tailWag = Math.sin(time * 10 + ent.phase) * 5;
          ctx!.beginPath();
          ctx!.moveTo(-r * 0.65, 0);
          ctx!.lineTo(-r * 1.15, -11 + tailWag);
          ctx!.lineTo(-r * 1.15, 11 + tailWag);
          ctx!.closePath();
          ctx!.fillStyle = luck === 'lucky_star' ? '#f59e0b' : luck === 'shield_charm' ? '#10b981' : '#fb7185';
          ctx!.fill();

          ctx!.beginPath();
          ctx!.ellipse(0, 0, r * 0.82, r * 0.56, 0, 0, Math.PI * 2);
          ctx!.fillStyle = luck === 'lucky_star' ? '#fbbf24' : luck === 'shield_charm' ? '#34d399' : '#f43f5e';
          ctx!.fill();
          ctx!.lineWidth = 2;
          ctx!.strokeStyle = '#ffffff';
          ctx!.stroke();
          // Eye
          ctx!.beginPath();
          ctx!.arc(r * 0.42, -4, 3.2, 0, Math.PI * 2);
          ctx!.fillStyle = '#0f172a';
          ctx!.fill();
          ctx!.scale(dir, 1);
          ctx!.fillStyle = '#ffffff';
          ctx!.font = '800 10px "Outfit", sans-serif';
          ctx!.textAlign = 'center';
          ctx!.fillText(luck === 'lucky_star' ? '★ ×2' : luck === 'shield_charm' ? 'KHIÊN' : `#${ent.sq.order}`, 0, 4);
        }
      } else {
        // HISTORY & GEO: ANCIENT COMPASS LANDMARKS
        const medGrad = ctx!.createRadialGradient(-6, -6, 3, 0, 0, r);
        if (luck === 'lucky_star') {
          medGrad.addColorStop(0, '#fef08a');
          medGrad.addColorStop(1, '#d97706');
        } else if (luck === 'trap_challenge') {
          medGrad.addColorStop(0, '#fed7aa');
          medGrad.addColorStop(1, '#e11d48');
        } else if (luck === 'hint_hammer') {
          medGrad.addColorStop(0, '#a5f3fc');
          medGrad.addColorStop(1, '#0284c7');
        } else if (luck === 'shield_charm') {
          medGrad.addColorStop(0, '#a7f3d0');
          medGrad.addColorStop(1, '#059669');
        } else {
          medGrad.addColorStop(0, '#fef3c7');
          medGrad.addColorStop(1, '#b45309');
        }
        ctx!.beginPath();
        ctx!.arc(0, 0, r, 0, Math.PI * 2);
        ctx!.fillStyle = medGrad;
        ctx!.fill();
        ctx!.lineWidth = 3;
        ctx!.strokeStyle = '#fffbeb';
        ctx!.stroke();
        ctx!.fillStyle = '#ffffff';
        ctx!.font = '800 11px "Outfit", sans-serif';
        ctx!.textAlign = 'center';
        ctx!.fillText(
          luck === 'lucky_star'
            ? '★ ×2'
            : luck === 'trap_challenge'
              ? 'BẪY +15'
              : luck === 'hint_hammer'
                ? 'GỢI Ý'
                : luck === 'shield_charm'
                  ? 'KHIÊN'
                  : `#${ent.sq.order}`,
          0,
          4
        );
        // Landmark caption underneath
        ctx!.fillStyle = 'rgba(42, 30, 23, 0.85)';
        ctx!.font = '700 11px "Plus Jakarta Sans", sans-serif';
        ctx!.fillText(ent.label, 0, r + 15);
      }

      ctx!.restore();
    }

    function tick(now: number) {
      const dt = Math.min(0.05, (now - lastTime) / 1000);
      lastTime = now;
      elapsed += dt;

      // Update idle crane oscillation for Gold Miner
      if (islandId === 'math' && actionPhase === 'idle') {
        craneAngle += craneDir * dt * 1.45;
        if (craneAngle > 1.15) {
          craneAngle = 1.15;
          craneDir = -1;
        } else if (craneAngle < -1.15) {
          craneAngle = -1.15;
          craneDir = 1;
        }
      }

      // Move swimming/flying entities smoothly
      for (const ent of entities) {
        if (lockedTarget === ent && actionPhase !== 'idle') continue;
        if (islandId === 'science' || islandId === 'vietnamese') {
          ent.x += ent.vx * dt;
          if (ent.x < 64) {
            ent.x = 64;
            ent.vx = Math.abs(ent.vx);
          } else if (ent.x > CANVAS_W - 64) {
            ent.x = CANVAS_W - 64;
            ent.vx = -Math.abs(ent.vx);
          }
          ent.y = ent.baseY + Math.sin(elapsed * 2.2 + ent.phase) * ent.bobAmp;
        } else {
          ent.y = ent.baseY + Math.sin(elapsed * 2 + ent.phase) * ent.bobAmp;
        }
      }

      // Update active catch animation
      if (actionPhase === 'extending') {
        if (islandId === 'math') {
          const maxLen = lockedTarget
            ? Math.hypot(lockedTarget.x - CANVAS_W / 2, lockedTarget.y - 58)
            : 320;
          hookLen += 560 * dt;
          if (hookLen >= maxLen) {
            hookLen = maxLen;
            if (lockedTarget) {
              playCatchEffects(lockedTarget);
            }
            actionPhase = 'retracting';
          }
        } else if (lockedTarget) {
          projProgress = Math.min(1, projProgress + dt * 3.4);
          const t = 1 - Math.pow(1 - projProgress, 2);
          projX = projStartX + (lockedTarget.x - projStartX) * t;
          projY = projStartY + (lockedTarget.y - projStartY) * t - Math.sin(projProgress * Math.PI) * 32;
          if (islandId === 'history_geo') {
            actorX = projX;
            actorY = projY;
          }
          if (projProgress >= 1) {
            if (islandId === 'vietnamese') playWaterSplashSound();
            playCatchEffects(lockedTarget);
            actionPhase = 'resolving';
            resolveTimer = 0.42;
          }
        }
      } else if (actionPhase === 'retracting') {
        hookLen -= 540 * dt;
        if (lockedTarget) {
          lockedTarget.x = CANVAS_W / 2 + Math.sin(craneAngle) * hookLen;
          lockedTarget.y = 58 + Math.cos(craneAngle) * hookLen;
        }
        if (hookLen <= 46) {
          hookLen = 46;
          if (!lockedTarget) {
            actionPhase = 'idle';
            banners.push({
              x: CANVAS_W / 2,
              y: 118,
              text: 'Trượt rồi! Nhắm lại nhé!',
              color: '#fef08a',
              life: 0.75,
            });
          } else {
            actionPhase = 'resolving';
            resolveTimer = 0.25;
          }
        }
      } else if (actionPhase === 'resolving') {
        resolveTimer -= dt;
        if (resolveTimer <= 0) {
          if (lockedTarget) {
            const capturedId = lockedTarget.sq.sessionQuestionId;
            actionPhase = 'idle';
            lockedTarget = null;
            onCapturedRef.current(capturedId);
            return;
          }
          actionPhase = 'idle';
        }
      }

      // Update particles & banners
      for (let i = particles.length - 1; i >= 0; i--) {
        const p = particles[i];
        p.life += dt;
        p.vy += p.gravity * dt;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.alpha = Math.max(0, 1 - p.life / p.maxLife);
        if (p.life >= p.maxLife) particles.splice(i, 1);
      }
      for (let i = banners.length - 1; i >= 0; i--) {
        banners[i].y -= 36 * dt;
        banners[i].life -= dt;
        if (banners[i].life <= 0) banners.splice(i, 1);
      }

      // ================= RENDER SCENE =================
      ctx!.save();
      ctx!.scale(dpr, dpr);
      if (shakeFrames > 0) {
        shakeFrames -= 1;
        ctx!.translate((Math.random() - 0.5) * 8, (Math.random() - 0.5) * 8);
      }

      // Draw themed background
      if (islandId === 'math') {
        const sky = ctx!.createLinearGradient(0, 0, 0, 82);
        sky.addColorStop(0, '#fef3c7');
        sky.addColorStop(1, '#fde68a');
        ctx!.fillStyle = sky;
        ctx!.fillRect(0, 0, CANVAS_W, 82);
        const dirt = ctx!.createLinearGradient(0, 82, 0, CANVAS_H);
        dirt.addColorStop(0, '#92400e');
        dirt.addColorStop(0.5, '#78350f');
        dirt.addColorStop(1, '#451a03');
        ctx!.fillStyle = dirt;
        ctx!.fillRect(0, 82, CANVAS_W, CANVAS_H - 82);
        // Wooden beam
        ctx!.fillStyle = '#713f12';
        ctx!.fillRect(0, 74, CANVAS_W, 12);
      } else if (islandId === 'science') {
        const sky = ctx!.createLinearGradient(0, 0, 0, CANVAS_H);
        sky.addColorStop(0, '#38bdf8');
        sky.addColorStop(0.7, '#bae6fd');
        sky.addColorStop(1, '#dcfce7');
        ctx!.fillStyle = sky;
        ctx!.fillRect(0, 0, CANVAS_W, CANVAS_H);
        // Drifting clouds
        ctx!.fillStyle = 'rgba(255,255,255,0.72)';
        for (let c = 0; c < 4; c++) {
          const cx = ((c * 240 + elapsed * 18) % (CANVAS_W + 120)) - 60;
          const cy = 54 + (c % 2) * 38;
          ctx!.beginPath();
          ctx!.arc(cx, cy, 24, 0, Math.PI * 2);
          ctx!.arc(cx + 22, cy - 6, 28, 0, Math.PI * 2);
          ctx!.arc(cx + 46, cy, 22, 0, Math.PI * 2);
          ctx!.fill();
        }
      } else if (islandId === 'vietnamese') {
        const sky = ctx!.createLinearGradient(0, 0, 0, 96);
        sky.addColorStop(0, '#fde68a');
        sky.addColorStop(1, '#fef9c3');
        ctx!.fillStyle = sky;
        ctx!.fillRect(0, 0, CANVAS_W, 96);
        const water = ctx!.createLinearGradient(0, 96, 0, CANVAS_H);
        water.addColorStop(0, '#38bdf8');
        water.addColorStop(0.4, '#0284c7');
        water.addColorStop(1, '#0369a1');
        ctx!.fillStyle = water;
        ctx!.fillRect(0, 96, CANVAS_W, CANVAS_H - 96);
        // Animated ripples
        ctx!.strokeStyle = 'rgba(255,255,255,0.22)';
        ctx!.lineWidth = 2;
        for (let w = 0; w < 5; w++) {
          const wy = 132 + w * 50;
          ctx!.beginPath();
          for (let x = 0; x <= CANVAS_W; x += 40) {
            const y = wy + Math.sin(x * 0.02 + elapsed * 2 + w) * 4;
            if (x === 0) ctx!.moveTo(x, y);
            else ctx!.lineTo(x, y);
          }
          ctx!.stroke();
        }
      } else {
        // History & Geo ancient parchment map
        const mapGrad = ctx!.createLinearGradient(0, 0, CANVAS_W, CANVAS_H);
        mapGrad.addColorStop(0, '#fef3c7');
        mapGrad.addColorStop(0.5, '#fde68a');
        mapGrad.addColorStop(1, '#fcd34d');
        ctx!.fillStyle = mapGrad;
        ctx!.fillRect(0, 0, CANVAS_W, CANVAS_H);
        // Dashed treasure route linking landmarks
        ctx!.setLineDash([7, 7]);
        ctx!.strokeStyle = 'rgba(180, 83, 9, 0.35)';
        ctx!.lineWidth = 2.5;
        ctx!.beginPath();
        entities.forEach((ent, i) => {
          if (i === 0) ctx!.moveTo(ent.x, ent.y);
          else ctx!.lineTo(ent.x, ent.y);
        });
        ctx!.stroke();
        ctx!.setLineDash([]);
      }

      // Draw all remaining targets
      for (const ent of entities) {
        drawTargetIcon(ent, elapsed);
      }

      // Draw active mechanic (Crane / Slingshot / Fishing Rod / Explorer Ship)
      if (islandId === 'math') {
        const ox = CANVAS_W / 2;
        const oy = 58;
        const hx = ox + Math.sin(craneAngle) * hookLen;
        const hy = oy + Math.cos(craneAngle) * hookLen;
        // Winch box
        ctx!.fillStyle = '#b45309';
        ctx!.beginPath();
        drawRoundRectPath(ctx!, ox - 28, 22, 56, 34, 10);
        ctx!.fill();
        ctx!.strokeStyle = '#451a03';
        ctx!.lineWidth = 3;
        ctx!.stroke();
        // Rope
        ctx!.beginPath();
        ctx!.moveTo(ox, oy);
        ctx!.lineTo(hx, hy);
        ctx!.strokeStyle = '#f8fafc';
        ctx!.lineWidth = 3.5;
        ctx!.stroke();
        // Claw
        ctx!.beginPath();
        ctx!.arc(hx, hy, 9, 0, Math.PI * 2);
        ctx!.fillStyle = '#fbbf24';
        ctx!.fill();
        ctx!.strokeStyle = '#78350f';
        ctx!.lineWidth = 2.5;
        ctx!.stroke();
      } else if (islandId === 'science') {
        const bx = CANVAS_W / 2;
        const by = CANVAS_H - 34;
        const aimAngle = Math.atan2(pointerY - by, pointerX - bx);
        ctx!.save();
        ctx!.translate(bx, by);
        ctx!.rotate(aimAngle + Math.PI / 2);
        ctx!.fillStyle = '#f59e0b';
        ctx!.beginPath();
        drawRoundRectPath(ctx!, -10, -28, 20, 36, 8);
        ctx!.fill();
        ctx!.strokeStyle = '#78350f';
        ctx!.lineWidth = 2.5;
        ctx!.stroke();
        ctx!.restore();
        if (actionPhase === 'extending') {
          ctx!.beginPath();
          ctx!.arc(projX, projY, 10, 0, Math.PI * 2);
          ctx!.fillStyle = '#fde047';
          ctx!.fill();
          ctx!.strokeStyle = '#ffffff';
          ctx!.lineWidth = 2.5;
          ctx!.stroke();
        }
      } else if (islandId === 'vietnamese') {
        // Wooden boat at top center
        const bx = CANVAS_W / 2;
        const by = 78 + Math.sin(elapsed * 2.5) * 3;
        ctx!.fillStyle = '#92400e';
        ctx!.beginPath();
        ctx!.moveTo(bx - 42, by);
        ctx!.lineTo(bx + 42, by);
        ctx!.lineTo(bx + 28, by + 18);
        ctx!.lineTo(bx - 28, by + 18);
        ctx!.closePath();
        ctx!.fill();
        ctx!.strokeStyle = '#451a03';
        ctx!.lineWidth = 2.5;
        ctx!.stroke();
        // Fishing line
        const lx = actionPhase === 'extending' ? projX : bx + 20;
        const ly = actionPhase === 'extending' ? projY : by + 26 + Math.sin(elapsed * 3) * 4;
        ctx!.beginPath();
        ctx!.moveTo(bx + 26, by - 14);
        ctx!.lineTo(lx, ly);
        ctx!.strokeStyle = 'rgba(255,255,255,0.85)';
        ctx!.lineWidth = 2;
        ctx!.stroke();
        ctx!.beginPath();
        ctx!.arc(lx, ly, 6, 0, Math.PI * 2);
        ctx!.fillStyle = '#f43f5e';
        ctx!.fill();
      } else {
        // Explorer Ship sailing on ancient map
        ctx!.save();
        ctx!.translate(actorX, actorY + Math.sin(elapsed * 3) * 3);
        ctx!.fillStyle = '#92400e';
        ctx!.beginPath();
        ctx!.moveTo(-22, 4);
        ctx!.lineTo(22, 4);
        ctx!.lineTo(14, 15);
        ctx!.lineTo(-14, 15);
        ctx!.closePath();
        ctx!.fill();
        ctx!.fillStyle = '#ffffff';
        ctx!.beginPath();
        ctx!.moveTo(-2, 2);
        ctx!.lineTo(-2, -22);
        ctx!.lineTo(16, -6);
        ctx!.closePath();
        ctx!.fill();
        ctx!.restore();
      }

      // Draw particles & banners
      for (const p of particles) {
        ctx!.save();
        ctx!.globalAlpha = p.alpha;
        ctx!.beginPath();
        ctx!.arc(p.x, p.y, p.radius, 0, Math.PI * 2);
        ctx!.fillStyle = p.color;
        ctx!.fill();
        ctx!.restore();
      }
      for (const b of banners) {
        ctx!.save();
        ctx!.globalAlpha = Math.min(1, b.life * 1.4);
        ctx!.fillStyle = b.color;
        ctx!.font = '900 16px "Outfit", sans-serif';
        ctx!.textAlign = 'center';
        ctx!.fillText(b.text, b.x, b.y);
        ctx!.restore();
      }

      ctx!.restore();
      rafId = window.requestAnimationFrame(tick);
    }

    rafId = window.requestAnimationFrame(tick);
    return () => {
      window.cancelAnimationFrame(rafId);
      canvas.removeEventListener('pointermove', handlePointerMove);
      canvas.removeEventListener('pointerdown', handlePointerDown);
      window.removeEventListener('keydown', handleKeyDown);
    };
    // Re-initialize interactive canvas whenever unresolved set changes
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [islandId, unresolved.map((u) => u.sessionQuestionId).join(',')]);

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs sm:text-sm">
        <div>
          <span className="font-extrabold text-[#2a1e17]">{meta.name}</span>
          <span className="text-[#6e5a49] ml-2">· Còn {unresolved.length}/10 mục tiêu chưa mở</span>
        </div>
        <button
          type="button"
          onClick={() => triggerQuickRef.current?.()}
          className="chibi-btn-gold px-3 py-1.5 rounded-xl text-xs font-extrabold cursor-pointer"
        >
          {meta.actionLabel}
        </button>
      </div>

      <div className="relative rounded-2xl overflow-hidden border-2 border-[#dfc9a2] shadow-[0_8px_24px_rgba(42,30,23,0.12)] bg-[#e6f4ff]">
        <canvas
          ref={canvasRef}
          className="w-full h-auto block select-none touch-none aspect-[860/380]"
        />
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] sm:text-xs font-semibold text-[#5c4938]">
        <span>{meta.hint}</span>
        <span className="font-bold text-amber-800">
          ★ Ngôi sao ×2 · Bom/Ủng +15đ · Búa Gợi Ý · Khiên +8đ
        </span>
      </div>
    </div>
  );
}
