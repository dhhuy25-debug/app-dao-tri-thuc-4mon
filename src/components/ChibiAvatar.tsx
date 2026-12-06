import type { AvatarId } from '../types/game.ts';

interface ChibiAvatarProps {
  avatarId: AvatarId;
  size?: number;
  className?: string;
}

export function ChibiAvatar({ avatarId, size = 44, className = '' }: ChibiAvatarProps) {
  if (avatarId === 'owl') {
    return (
      <svg
        width={size}
        height={size}
        viewBox="0 0 64 64"
        fill="none"
        className={className}
        aria-label="Cú Thông Thái"
      >
        <circle cx="32" cy="32" r="30" fill="#D1FAE5" stroke="#059669" strokeWidth="2.5" />
        {/* Ears */}
        <path d="M16 20 L22 10 L27 18 Z" fill="#92400E" />
        <path d="M48 20 L42 10 L37 18 Z" fill="#92400E" />
        {/* Head */}
        <ellipse cx="32" cy="34" rx="18" ry="16" fill="#B45309" />
        <ellipse cx="32" cy="39" rx="13" ry="10" fill="#FEF3C7" />
        {/* Glasses & Eyes */}
        <circle cx="25" cy="30" r="6.5" fill="#FFFFFF" stroke="#D97706" strokeWidth="2.2" />
        <circle cx="39" cy="30" r="6.5" fill="#FFFFFF" stroke="#D97706" strokeWidth="2.2" />
        <line x1="31.5" y1="30" x2="32.5" y2="30" stroke="#D97706" strokeWidth="2.2" />
        <circle cx="25.5" cy="30" r="2.8" fill="#1F2937" />
        <circle cx="38.5" cy="30" r="2.8" fill="#1F2937" />
        <circle cx="26.5" cy="29" r="1" fill="#FFFFFF" />
        <circle cx="39.5" cy="29" r="1" fill="#FFFFFF" />
        {/* Beak */}
        <path d="M29 34 L35 34 L32 39 Z" fill="#F59E0B" />
      </svg>
    );
  }

  if (avatarId === 'fox') {
    return (
      <svg
        width={size}
        height={size}
        viewBox="0 0 64 64"
        fill="none"
        className={className}
        aria-label="Cáo Văn Chương"
      >
        <circle cx="32" cy="32" r="30" fill="#FFEDD5" stroke="#EA580C" strokeWidth="2.5" />
        {/* Ears */}
        <path d="M14 28 L17 11 L28 21 Z" fill="#EA580C" />
        <path d="M50 28 L47 11 L36 21 Z" fill="#EA580C" />
        <path d="M17 24 L19 15 L25 21 Z" fill="#FED7AA" />
        <path d="M47 24 L45 15 L39 21 Z" fill="#FED7AA" />
        {/* Face */}
        <ellipse cx="32" cy="35" rx="18" ry="15" fill="#F97316" />
        <path d="M15 36 Q32 52 49 36 Q42 48 32 49 Q22 48 15 36 Z" fill="#FFF7ED" />
        {/* Eyes */}
        <circle cx="24" cy="32" r="3" fill="#1F2937" />
        <circle cx="40" cy="32" r="3" fill="#1F2937" />
        <circle cx="25" cy="31" r="1" fill="#FFFFFF" />
        <circle cx="41" cy="31" r="1" fill="#FFFFFF" />
        {/* Blush */}
        <ellipse cx="20" cy="37" rx="2.5" ry="1.5" fill="#FCA5A5" />
        <ellipse cx="44" cy="37" rx="2.5" ry="1.5" fill="#FCA5A5" />
        {/* Nose */}
        <circle cx="32" cy="38" r="2.2" fill="#2A1E17" />
      </svg>
    );
  }

  if (avatarId === 'cat') {
    return (
      <svg
        width={size}
        height={size}
        viewBox="0 0 64 64"
        fill="none"
        className={className}
        aria-label="Mèo Vũ Trụ"
      >
        <circle cx="32" cy="32" r="30" fill="#E0F2FE" stroke="#0284C7" strokeWidth="2.5" />
        {/* Ears */}
        <path d="M15 28 L18 13 L29 21 Z" fill="#F59E0B" />
        <path d="M49 28 L46 13 L35 21 Z" fill="#F59E0B" />
        {/* Head */}
        <ellipse cx="32" cy="35" rx="18" ry="15" fill="#FBBF24" />
        <ellipse cx="32" cy="40" rx="11" ry="8" fill="#FEF3C7" />
        {/* Goggles on forehead */}
        <rect x="19" y="19" width="11" height="8" rx="4" fill="#38BDF8" stroke="#92400E" strokeWidth="2" />
        <rect x="34" y="19" width="11" height="8" rx="4" fill="#38BDF8" stroke="#92400E" strokeWidth="2" />
        {/* Eyes */}
        <circle cx="24.5" cy="34" r="2.8" fill="#1F2937" />
        <circle cx="39.5" cy="34" r="2.8" fill="#1F2937" />
        <circle cx="25.5" cy="33" r="1" fill="#FFFFFF" />
        <circle cx="40.5" cy="33" r="1" fill="#FFFFFF" />
        {/* Nose & Whiskers */}
        <path d="M30 38 L34 38 L32 40.5 Z" fill="#FB7185" />
        <line x1="14" y1="36" x2="20" y2="37" stroke="#92400E" strokeWidth="1.4" strokeLinecap="round" />
        <line x1="44" y1="37" x2="50" y2="36" stroke="#92400E" strokeWidth="1.4" strokeLinecap="round" />
      </svg>
    );
  }

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      fill="none"
      className={className}
      aria-label="Cún Hải Trình"
    >
      <circle cx="32" cy="32" r="30" fill="#EDE9FE" stroke="#7C3AED" strokeWidth="2.5" />
      {/* Ears */}
      <ellipse cx="18" cy="24" rx="5.5" ry="10" transform="rotate(-20 18 24)" fill="#D97706" />
      <ellipse cx="46" cy="24" rx="5.5" ry="10" transform="rotate(20 46 24)" fill="#D97706" />
      {/* Head */}
      <ellipse cx="32" cy="35" rx="17" ry="15" fill="#F59E0B" />
      <path d="M22 33 Q32 27 42 33 Q44 48 32 49 Q20 48 22 33 Z" fill="#FFFBEB" />
      {/* Explorer Hat Brim */}
      <ellipse cx="32" cy="21" rx="16" ry="4" fill="#E7D5B3" stroke="#92400E" strokeWidth="1.6" />
      <path d="M22 20 Q32 10 42 20 Z" fill="#F3E8D2" stroke="#92400E" strokeWidth="1.6" />
      {/* Eyes & Smile */}
      <circle cx="25" cy="33" r="2.8" fill="#1F2937" />
      <circle cx="39" cy="33" r="2.8" fill="#1F2937" />
      <circle cx="26" cy="32" r="1" fill="#FFFFFF" />
      <circle cx="40" cy="32" r="1" fill="#FFFFFF" />
      <ellipse cx="32" cy="38" rx="3" ry="2.2" fill="#2A1E17" />
      <path d="M28 42 Q32 45 36 42" stroke="#2A1E17" strokeWidth="1.8" strokeLinecap="round" />
    </svg>
  );
}

export function ChibiAirshipMarker({ avatarId }: { avatarId: AvatarId }) {
  return (
    <div className="relative flex flex-col items-center pointer-events-none select-none animate-chibi-float">
      <div className="relative drop-shadow-[0_6px_10px_rgba(15,23,42,0.3)]">
        {/* Hot-air balloon / explorer gondola */}
        <svg width="56" height="58" viewBox="0 0 64 68" fill="none">
          <ellipse cx="32" cy="23" rx="18" ry="19" fill="#F59E0B" stroke="#92400E" strokeWidth="2.2" />
          <path d="M32 4 C24 12 24 34 32 42" fill="#FEF3C7" opacity="0.85" />
          <path d="M32 4 C40 12 40 34 32 42" fill="#EF4444" opacity="0.82" />
          <ellipse cx="32" cy="23" rx="18" ry="19" stroke="#78350F" strokeWidth="2.2" />
          <line x1="23" y1="40" x2="26" y2="50" stroke="#78350F" strokeWidth="2" />
          <line x1="41" y1="40" x2="38" y2="50" stroke="#78350F" strokeWidth="2" />
          <rect x="22" y="49" width="20" height="12" rx="4" fill="#B45309" stroke="#78350F" strokeWidth="2" />
        </svg>
        <div className="absolute -bottom-1 left-1/2 -translate-x-1/2 bg-white rounded-full p-0.5 shadow-md border border-amber-400">
          <ChibiAvatar avatarId={avatarId} size={22} />
        </div>
      </div>
    </div>
  );
}
