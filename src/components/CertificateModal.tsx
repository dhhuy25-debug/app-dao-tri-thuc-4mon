import { useState } from 'react';
import { Award, Crown, Download, FileText, Printer, X } from 'lucide-react';
import { ISLAND_BY_ID } from '../data/islands.ts';
import { downloadCertificatePdf, downloadCertificatePng } from '../lib/certificateExport.ts';
import { playCertificateSound } from '../lib/sound.ts';
import type { CertificateRecord } from '../types/game.ts';

interface CertificateModalProps {
  certificates: CertificateRecord[];
  initialCertificateId?: string | null;
  schoolName?: string;
  onClose: () => void;
}

export function CertificateModal({
  certificates,
  initialCertificateId,
  schoolName,
  onClose,
}: CertificateModalProps) {
  const [selectedId, setSelectedId] = useState<string>(
    initialCertificateId ?? certificates[0]?.id ?? ''
  );
  const [exporting, setExporting] = useState<'pdf' | 'png' | null>(null);
  const [exportError, setExportError] = useState<string | null>(null);

  const selected = certificates.find((c) => c.id === selectedId) ?? certificates[0] ?? null;

  async function handleDownloadPdf(cert: CertificateRecord) {
    setExporting('pdf');
    setExportError(null);
    try {
      playCertificateSound();
      await downloadCertificatePdf(cert, schoolName);
    } catch (err) {
      setExportError(err instanceof Error ? err.message : 'Không thể xuất file PDF.');
    } finally {
      setExporting(null);
    }
  }

  async function handleDownloadPng(cert: CertificateRecord) {
    setExporting('png');
    setExportError(null);
    try {
      playCertificateSound();
      await downloadCertificatePng(cert, schoolName);
    } catch (err) {
      setExportError(err instanceof Error ? err.message : 'Không thể xuất ảnh PNG.');
    } finally {
      setExporting(null);
    }
  }

  function handlePrintA4() {
    playCertificateSound();
    window.print();
  }

  const themeIsland = selected?.islandId ? ISLAND_BY_ID[selected.islandId] : null;
  const borderColor =
    selected?.certType === 'grand' ? '#D97706' : themeIsland?.certBorderHex ?? '#059669';
  const bgColor =
    selected?.certType === 'grand' ? '#FFFBF0' : themeIsland?.certBgHex ?? '#FFFDF7';

  return (
    <div
      className="fixed inset-0 z-50 bg-[#0c2d48]/75 backdrop-blur-sm flex items-center justify-center p-3 sm:p-5 overflow-y-auto print:bg-white print:p-0"
      role="dialog"
      aria-modal="true"
      aria-label="Thư khen và Chứng nhận"
    >
      <div className="chibi-panel w-full max-w-4xl rounded-3xl overflow-hidden flex flex-col max-h-[94vh] print:border-0 print:shadow-none print:max-h-none">
        {/* Top Modal Bar (hidden when printing A4) */}
        <div className="px-5 py-3.5 border-b-2 border-[#e3d1b0] bg-[#fff8ea] flex items-center justify-between gap-4 print:hidden">
          <div className="flex items-center gap-2.5">
            <Award className="w-5 h-5 text-amber-600" />
            <h2 className="text-lg font-extrabold text-[#2a1e17]">
              Bộ Sưu Tập Thư Khen ({certificates.length})
            </h2>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="chibi-btn-wood p-2 rounded-xl cursor-pointer"
            aria-label="Đóng"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 sm:p-6 overflow-y-auto flex-1 space-y-4 print:p-0">
          {certificates.length === 0 ? (
            <div className="py-12 text-center space-y-2 text-[#5c4938]">
              <Award className="w-12 h-12 mx-auto text-amber-400" />
              <div className="text-base font-bold text-[#2a1e17]">Chưa có thư khen nào</div>
              <p className="text-xs sm:text-sm max-w-md mx-auto">
                Hãy chinh phục từng hòn đảo (trả lời đúng từ 5/10 câu trở lên) để nhận thư khen danh dự của từng môn học!
              </p>
            </div>
          ) : (
            <>
              {/* Selector tabs when multiple certificates earned */}
              {certificates.length > 1 && (
                <div className="flex flex-wrap gap-2 print:hidden">
                  {certificates.map((cert) => (
                    <button
                      key={cert.id}
                      type="button"
                      onClick={() => {
                        setExportError(null);
                        setSelectedId(cert.id);
                      }}
                      className={`px-3 py-1.5 rounded-xl text-xs font-bold border-2 transition-all cursor-pointer flex items-center gap-1.5 ${
                        selected?.id === cert.id
                          ? 'bg-amber-50 border-amber-500 text-[#2a1e17]'
                          : 'bg-white border-[#e2cfa9] text-[#5c4938] hover:border-amber-300'
                      }`}
                    >
                      {cert.certType === 'grand' ? (
                        <Crown className="w-3.5 h-3.5 text-amber-600" />
                      ) : (
                        <Award className="w-3.5 h-3.5 text-emerald-600" />
                      )}
                      <span>{cert.title}</span>
                    </button>
                  ))}
                </div>
              )}

              {/* A4 Landscape Certificate Preview */}
              {selected && (
                <div
                  className="rounded-2xl p-6 sm:p-8 border-[6px] shadow-inner relative text-center space-y-4 print:rounded-none print:shadow-none"
                  style={{ backgroundColor: bgColor, borderColor }}
                >
                  <div className="border-2 border-[#e6c67a] rounded-xl p-5 sm:p-7 space-y-3">
                    {schoolName?.trim() && (
                      <div className="text-xs sm:text-sm font-extrabold tracking-wide uppercase text-[#4d3c2d]">
                        {schoolName.trim()}
                      </div>
                    )}
                    <div
                      className="text-xs sm:text-sm font-extrabold tracking-wide uppercase"
                      style={{ color: borderColor }}
                    >
                      Thế Giới Đảo Tri Thức · Hành Trình Chinh Phục Tri Thức
                    </div>

                    <h3 className="font-display text-2xl sm:text-4xl font-extrabold text-[#2a1e17]">
                      {selected.certType === 'grand' ? 'THƯ KHEN XUẤT SẮC' : 'GIẤY CHỨNG NHẬN'}
                    </h3>

                    <div className="text-xs sm:text-sm font-bold text-[#5c4938]">
                      {selected.certType === 'grand'
                        ? 'HOÀN THÀNH TOÀN BỘ HÀNH TRÌNH 4 HÒN ĐẢO TRI THỨC'
                        : `CHINH PHỤC ${selected.islandTitle?.toUpperCase() ?? 'HÒN ĐẢO MÔN HỌC'}`}
                    </div>

                    <div className="pt-2">
                      <div className="text-xs text-[#6e5a49]">Trân trọng trao tặng học sinh</div>
                      <div className="font-display text-2xl sm:text-3xl font-extrabold text-[#1f1610] mt-1">
                        {selected.studentName}
                      </div>
                      <div className="text-xs sm:text-sm font-bold text-[#5c4938] mt-0.5">
                        Lớp: {selected.className}
                      </div>
                    </div>

                    <div
                      className="inline-block px-5 py-2.5 rounded-2xl border-2 text-sm sm:text-lg font-extrabold"
                      style={{
                        backgroundColor: '#FFFFFF',
                        borderColor,
                        color: borderColor,
                      }}
                    >
                      Danh hiệu: {selected.title}
                    </div>

                    <div className="text-xs sm:text-sm font-bold text-[#3d2c1e] tabular-nums pt-1">
                      {selected.certType === 'grand' ? (
                        <span>
                          Tổng điểm 4 đảo: {selected.totalScore} điểm · Tổng số câu đúng:{' '}
                          {selected.totalCorrect}/40 · Hoàn thành: {selected.islandsCompleted}/4 đảo
                        </span>
                      ) : (
                        <span>
                          Tổng điểm: {selected.totalScore} điểm · Đúng lần 1: {selected.firstTryCorrect} câu ·
                          Đúng lần 2: {selected.secondTryCorrect} câu
                        </span>
                      )}
                    </div>

                    <div className="pt-4 border-t border-[#e5d5b7] flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-[#5c4938]">
                      <div className="text-center sm:text-left">
                        <div>
                          Ngày hoàn thành:{' '}
                          <strong>
                            {new Date(selected.issuedAt).toLocaleDateString('vi-VN')}
                          </strong>
                        </div>
                        <div className="font-mono text-[11px] mt-0.5">
                          Mã: {selected.certificateCode}
                        </div>
                      </div>
                      <div className="text-center">
                        <div className="font-bold text-[#2a1e17]">GIÁO VIÊN PHỤ TRÁCH</div>
                        <div className="font-display text-base font-extrabold mt-1" style={{ color: borderColor }}>
                          {selected.teacherSignature}
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {exportError && (
                <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-semibold print:hidden">
                  {exportError}
                </div>
              )}

              {/* Export Actions */}
              {selected && (
                <div className="flex flex-wrap items-center justify-end gap-2.5 print:hidden">
                  <button
                    type="button"
                    disabled={exporting !== null}
                    onClick={() => handleDownloadPng(selected)}
                    className="chibi-btn-wood px-4 py-2 rounded-xl text-xs font-extrabold flex items-center gap-1.5 cursor-pointer"
                  >
                    <Download className="w-4 h-4 text-sky-700" />
                    <span>{exporting === 'png' ? 'Đang tạo PNG...' : 'Tải PNG'}</span>
                  </button>
                  <button
                    type="button"
                    disabled={exporting !== null}
                    onClick={() => handleDownloadPdf(selected)}
                    className="chibi-btn-wood px-4 py-2 rounded-xl text-xs font-extrabold flex items-center gap-1.5 cursor-pointer"
                  >
                    <FileText className="w-4 h-4 text-rose-600" />
                    <span>{exporting === 'pdf' ? 'Đang tạo PDF...' : 'Tải PDF'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={handlePrintA4}
                    className="chibi-btn-gold px-4 py-2 rounded-xl text-xs font-extrabold flex items-center gap-1.5 cursor-pointer"
                  >
                    <Printer className="w-4 h-4" />
                    <span>In giấy A4</span>
                  </button>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
