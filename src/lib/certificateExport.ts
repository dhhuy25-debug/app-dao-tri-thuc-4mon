import { jsPDF } from 'jspdf';
import { ISLAND_BY_ID } from '../data/islands.ts';
import type { CertificateRecord } from '../types/game.ts';

function getThemeColors(cert: CertificateRecord): {
  bg: string;
  border: string;
  accent: string;
  badgeBg: string;
  subtitle: string;
} {
  if (cert.certType === 'grand') {
    return {
      bg: '#FFFBF0',
      border: '#D97706',
      accent: '#B45309',
      badgeBg: '#FEF3C7',
      subtitle: 'HOÀN THÀNH TOÀN BỘ HÀNH TRÌNH 4 HÒN ĐẢO TRI THỨC',
    };
  }
  const isl = cert.islandId ? ISLAND_BY_ID[cert.islandId] : null;
  return {
    bg: isl?.certBgHex ?? '#FFFDF7',
    border: isl?.certBorderHex ?? '#059669',
    accent: isl?.accentHex ?? '#059669',
    badgeBg: '#FFFFFF',
    subtitle: `CHINH PHỤC THÀNH CÔNG ${isl ? isl.title.toUpperCase() : 'HÒN ĐẢO MÔN HỌC'}`,
  };
}

function drawRoundRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
  ctx.lineTo(x + w, y + h - radius);
  ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
  ctx.lineTo(x + radius, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
}

export async function renderCertificateToCanvas(
  cert: CertificateRecord,
  schoolName?: string
): Promise<HTMLCanvasElement> {
  if (document.fonts && document.fonts.ready) {
    await document.fonts.ready;
  }

  const width = 1754; // A4 landscape @ 150 DPI
  const height = 1240;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Trình duyệt không hỗ trợ xuất ảnh Canvas 2D.');
  }
  const theme = getThemeColors(cert);

  // Background paper
  ctx.fillStyle = theme.bg;
  ctx.fillRect(0, 0, width, height);

  // Decorative outer and inner A4 frames
  ctx.strokeStyle = theme.border;
  ctx.lineWidth = 18;
  ctx.strokeRect(42, 42, width - 84, height - 84);

  ctx.strokeStyle = '#E6C67A';
  ctx.lineWidth = 5;
  ctx.strokeRect(70, 70, width - 140, height - 140);

  // Corner rosettes
  const corners = [
    [95, 95],
    [width - 95, 95],
    [95, height - 95],
    [width - 95, height - 95],
  ];
  for (const [cx, cy] of corners) {
    ctx.beginPath();
    ctx.arc(cx, cy, 16, 0, Math.PI * 2);
    ctx.fillStyle = theme.border;
    ctx.fill();
    ctx.beginPath();
    ctx.arc(cx, cy, 8, 0, Math.PI * 2);
    ctx.fillStyle = '#FBBF24';
    ctx.fill();
  }

  // Header Game Title & School Name
  ctx.textAlign = 'center';
  const cleanSchool = schoolName?.trim();
  if (cleanSchool) {
    ctx.fillStyle = '#4D3C2D';
    ctx.font = '800 32px "Outfit", sans-serif';
    ctx.fillText(cleanSchool.toUpperCase(), width / 2, 132);
    ctx.fillStyle = theme.accent;
    ctx.font = '700 26px "Outfit", sans-serif';
    ctx.fillText('THẾ GIỚI ĐẢO TRI THỨC · HÀNH TRÌNH CHINH PHỤC TRI THỨC', width / 2, 175);
  } else {
    ctx.fillStyle = theme.accent;
    ctx.font = '700 30px "Outfit", sans-serif';
    ctx.fillText('THẾ GIỚI ĐẢO TRI THỨC · HÀNH TRÌNH CHINH PHỤC TRI THỨC', width / 2, 165);
  }

  // Main Certificate Heading
  ctx.fillStyle = '#2A1E17';
  ctx.font = '800 76px "Outfit", sans-serif';
  ctx.fillText(cert.certType === 'grand' ? 'THƯ KHEN XUẤT SẮC' : 'GIẤY CHỨNG NHẬN', width / 2, 265);

  ctx.fillStyle = theme.accent;
  ctx.font = '700 32px "Plus Jakarta Sans", sans-serif';
  ctx.fillText(theme.subtitle, width / 2, 325);

  // Divider line
  ctx.strokeStyle = '#E2CBA4';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(420, 365);
  ctx.lineTo(width - 420, 365);
  ctx.stroke();

  // Trân trọng trao tặng
  ctx.fillStyle = '#5C4938';
  ctx.font = '600 30px "Plus Jakarta Sans", sans-serif';
  ctx.fillText('Trân trọng trao tặng nhà thám hiểm:', width / 2, 430);

  // Student Name
  ctx.fillStyle = '#1F1610';
  ctx.font = '800 68px "Outfit", sans-serif';
  ctx.fillText(cert.studentName || 'Học sinh', width / 2, 520);

  // Class Name
  ctx.fillStyle = '#5C4938';
  ctx.font = '700 32px "Plus Jakarta Sans", sans-serif';
  ctx.fillText(`Học sinh lớp: ${cert.className || '5A'}`, width / 2, 578);

  // Honor Title Banner
  ctx.fillStyle = theme.badgeBg;
  ctx.strokeStyle = theme.border;
  ctx.lineWidth = 4;
  const pillW = 920;
  const pillH = 92;
  const pillX = (width - pillW) / 2;
  const pillY = 625;
  ctx.beginPath();
  drawRoundRectPath(ctx, pillX, pillY, pillW, pillH, 24);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = theme.accent;
  ctx.font = '800 40px "Outfit", sans-serif';
  ctx.fillText(`Danh hiệu: ${cert.title}`, width / 2, pillY + 60);

  // Metrics Box
  ctx.fillStyle = '#2A1E17';
  ctx.font = '700 30px "Plus Jakarta Sans", sans-serif';
  if (cert.certType === 'grand') {
    ctx.fillText(
      `Tổng điểm 4 đảo: ${cert.totalScore} điểm   ·   Tổng số câu đúng: ${cert.totalCorrect}/40   ·   Số đảo hoàn thành: ${cert.islandsCompleted}/4`,
      width / 2,
      790
    );
  } else {
    ctx.fillText(
      `Tổng điểm: ${cert.totalScore} điểm   ·   Đúng lần 1: ${cert.firstTryCorrect} câu   ·   Đúng lần 2: ${cert.secondTryCorrect} câu`,
      width / 2,
      790
    );
  }

  // Date & Signature Footer
  const issuedDate = new Date(cert.issuedAt).toLocaleDateString('vi-VN', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  });

  ctx.textAlign = 'left';
  ctx.fillStyle = '#5C4938';
  ctx.font = '600 26px "Plus Jakarta Sans", sans-serif';
  ctx.fillText(`Ngày hoàn thành: ${issuedDate}`, 160, 960);
  ctx.font = '600 24px "JetBrains Mono", monospace';
  ctx.fillText(`Mã chứng nhận: ${cert.certificateCode}`, 160, 1008);

  ctx.textAlign = 'center';
  ctx.fillStyle = '#2A1E17';
  ctx.font = '700 28px "Plus Jakarta Sans", sans-serif';
  ctx.fillText('GIÁO VIÊN PHỤ TRÁCH', width - 370, 935);
  ctx.fillStyle = theme.accent;
  ctx.font = '700 34px "Outfit", sans-serif';
  ctx.fillText(cert.teacherSignature || 'Giáo viên Chủ nhiệm', width - 370, 1020);

  return canvas;
}

export async function downloadCertificatePng(
  cert: CertificateRecord,
  schoolName?: string
): Promise<void> {
  const canvas = await renderCertificateToCanvas(cert, schoolName);
  const url = canvas.toDataURL('image/png');
  const a = document.createElement('a');
  a.href = url;
  a.download = `Thu_Khen_${cert.certificateCode}.png`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
}

export async function downloadCertificatePdf(
  cert: CertificateRecord,
  schoolName?: string
): Promise<void> {
  const canvas = await renderCertificateToCanvas(cert, schoolName);
  const imgData = canvas.toDataURL('image/png');
  const pdf = new jsPDF({
    orientation: 'landscape',
    unit: 'mm',
    format: 'a4',
  });
  pdf.addImage(imgData, 'PNG', 0, 0, 297, 210);
  pdf.save(`Thu_Khen_${cert.certificateCode}.pdf`);
}
