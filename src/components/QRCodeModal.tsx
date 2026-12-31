import React, { useState, useEffect, useRef } from 'react';
import QRCode from 'qrcode';
import {
  QrCode,
  Download,
  Printer,
  Copy,
  Check,
  X,
  ExternalLink,
  Camera,
  Sparkles,
} from 'lucide-react';

export interface QRCodeModalProps {
  isOpen: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  shareUrl: string;
  coverImageUrl?: string;
  categoryName?: string;
}

export const QRCodeModal: React.FC<QRCodeModalProps> = ({
  isOpen,
  onClose,
  title,
  subtitle,
  shareUrl,
  coverImageUrl,
  categoryName = 'Album',
}) => {
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [isCopied, setIsCopied] = useState(false);
  const [isDownloading, setIsDownloading] = useState(false);
  const cardRef = useRef<HTMLDivElement>(null);

  // Generate high-resolution QR code whenever shareUrl changes
  useEffect(() => {
    if (!isOpen || !shareUrl) return;

    QRCode.toDataURL(shareUrl, {
      width: 480,
      margin: 2,
      errorCorrectionLevel: 'H',
      color: {
        dark: '#0f172a',
        light: '#ffffff',
      },
    })
      .then(url => setQrDataUrl(url))
      .catch(err => console.error('Failed to generate QR code:', err));
  }, [isOpen, shareUrl]);

  if (!isOpen) return null;

  const handleCopyLink = () => {
    if (navigator.clipboard) {
      navigator.clipboard.writeText(shareUrl);
      setIsCopied(true);
      setTimeout(() => setIsCopied(false), 2500);
    }
  };

  // Download high-res printable standee card as PNG
  const handleDownloadCard = async () => {
    setIsDownloading(true);
    try {
      const canvas = document.createElement('canvas');
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      // High-resolution 1200x1600 portrait standee format (300 DPI ready for 4x6 print)
      canvas.width = 1200;
      canvas.height = 1600;

      // Background gradient
      const bgGrad = ctx.createLinearGradient(0, 0, 0, 1600);
      bgGrad.addColorStop(0, '#f8fafc');
      bgGrad.addColorStop(0.5, '#ffffff');
      bgGrad.addColorStop(1, '#f1f5f9');
      ctx.fillStyle = bgGrad;
      ctx.fillRect(0, 0, 1200, 1600);

      // Outer Card Frame
      ctx.strokeStyle = '#e2e8f0';
      ctx.lineWidth = 14;
      ctx.strokeRect(50, 50, 1100, 1500);

      // Top decorative header bar
      const topBarGrad = ctx.createLinearGradient(60, 60, 1140, 60);
      topBarGrad.addColorStop(0, '#7c3aed');
      topBarGrad.addColorStop(0.5, '#6366f1');
      topBarGrad.addColorStop(1, '#0284c7');
      ctx.fillStyle = topBarGrad;
      ctx.fillRect(60, 60, 1080, 24);

      // Category Pill
      ctx.fillStyle = '#f3e8ff';
      const pillX = 460;
      const pillY = 130;
      const pillW = 280;
      const pillH = 50;
      const pillR = 25;
      ctx.beginPath();
      ctx.roundRect(pillX, pillY, pillW, pillH, pillR);
      ctx.fill();

      ctx.fillStyle = '#6b21a8';
      ctx.font = 'bold 22px system-ui, -apple-system, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(`${categoryName.toUpperCase()} GALLERY`, 600, 163);

      // UPPER (Top): Album / Gallery Name
      ctx.fillStyle = '#0f172a';
      ctx.font = '900 58px system-ui, -apple-system, sans-serif';
      ctx.textAlign = 'center';

      // Text wrapping for title
      const wrapText = (text: string, maxWidth: number) => {
        const words = text.split(' ');
        const lines: string[] = [];
        let currentLine = words[0];

        for (let i = 1; i < words.length; i++) {
          const word = words[i];
          const width = ctx.measureText(currentLine + ' ' + word).width;
          if (width < maxWidth) {
            currentLine += ' ' + word;
          } else {
            lines.push(currentLine);
            currentLine = word;
          }
        }
        lines.push(currentLine);
        return lines.slice(0, 3); // Max 3 lines
      };

      const titleLines = wrapText(title, 950);
      let curY = 250;
      for (const line of titleLines) {
        ctx.fillText(line, 600, curY);
        curY += 68;
      }

      // Subtitle if available
      if (subtitle) {
        ctx.fillStyle = '#64748b';
        ctx.font = '500 28px system-ui, -apple-system, sans-serif';
        ctx.fillText(subtitle, 600, curY + 10);
        curY += 50;
      } else {
        curY += 20;
      }

      // MIDDLE (Bich me): QR Code with white rounded container and shadow
      const qrBoxSize = 560;
      const qrBoxX = (1200 - qrBoxSize) / 2;
      const qrBoxY = Math.max(curY + 30, 480);

      // White QR Box
      ctx.fillStyle = '#ffffff';
      ctx.shadowColor = 'rgba(15, 23, 42, 0.12)';
      ctx.shadowBlur = 35;
      ctx.shadowOffsetY = 15;
      ctx.beginPath();
      ctx.roundRect(qrBoxX, qrBoxY, qrBoxSize, qrBoxSize, 36);
      ctx.fill();
      ctx.shadowColor = 'transparent';

      // Subtle QR Border
      ctx.strokeStyle = '#cbd5e1';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.roundRect(qrBoxX, qrBoxY, qrBoxSize, qrBoxSize, 36);
      ctx.stroke();

      // Draw QR Code Image
      if (qrDataUrl) {
        const qrImg = new Image();
        qrImg.src = qrDataUrl;
        await new Promise(res => {
          qrImg.onload = res;
        });
        const qrPadding = 36;
        ctx.drawImage(
          qrImg,
          qrBoxX + qrPadding,
          qrBoxY + qrPadding,
          qrBoxSize - qrPadding * 2,
          qrBoxSize - qrPadding * 2
        );
      }

      // LOWER (Niche): "GET YOUR PHOTOS"
      const lowerY = qrBoxY + qrBoxSize + 110;

      // Glow accent for "GET YOUR PHOTOS"
      ctx.fillStyle = '#7c3aed';
      ctx.font = '900 64px system-ui, -apple-system, sans-serif';
      ctx.textAlign = 'center';
      ctx.letterSpacing = '6px';
      ctx.fillText('GET YOUR PHOTOS', 600, lowerY);

      // Subtext instructions
      ctx.fillStyle = '#334155';
      ctx.font = '600 30px system-ui, -apple-system, sans-serif';
      ctx.letterSpacing = '0px';
      ctx.fillText('Scan with your phone camera to view & download', 600, lowerY + 60);

      // Clean website URL footer
      ctx.fillStyle = '#94a3b8';
      ctx.font = 'mono 22px system-ui, monospace';
      const cleanDisplayUrl = shareUrl.replace(/^https?:\/\//, '');
      const truncatedUrl = cleanDisplayUrl.length > 55 ? cleanDisplayUrl.slice(0, 52) + '...' : cleanDisplayUrl;
      ctx.fillText(truncatedUrl, 600, lowerY + 120);

      // Trigger download
      const link = document.createElement('a');
      const filenameSlug = title.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 30);
      link.download = `${filenameSlug || 'photos'}-qr-card.png`;
      link.href = canvas.toDataURL('image/png');
      link.click();
    } catch (e) {
      console.error('Error generating card image:', e);
    } finally {
      setIsDownloading(false);
    }
  };

  const handlePrint = () => {
    window.print();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 bg-slate-950/75 backdrop-blur-md overflow-y-auto animate-fade-in">
      <div className="relative w-full max-w-md bg-white rounded-3xl shadow-2xl border border-slate-100 overflow-hidden my-auto flex flex-col">
        {/* Top Decorative Header Bar */}
        <div className="h-2.5 w-full bg-gradient-to-r from-violet-600 via-indigo-600 to-sky-500" />

        {/* Modal Header Controls */}
        <div className="flex items-center justify-between px-5 pt-4 pb-2 border-b border-slate-100">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-xl bg-violet-100 text-violet-700 flex items-center justify-center shrink-0">
              <QrCode className="w-4 h-4" />
            </div>
            <div>
              <span className="text-[10px] font-bold uppercase tracking-wider text-violet-600 block">
                {categoryName} QR Card
              </span>
              <h3 className="font-display font-bold text-sm text-slate-800 truncate max-w-[220px]">
                Scan & Download
              </h3>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-xl hover:bg-slate-100 text-slate-400 hover:text-slate-700 transition-colors cursor-pointer"
            title="Close"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* ======================================================== */}
        {/* STANDEE QR CARD (Exact layout requested by user):         */}
        {/* Upper: Album Name                                        */}
        {/* Bich Me (Middle): QR Code                                */}
        {/* Niche (Lower): GET YOUR PHOTOS                           */}
        {/* ======================================================== */}
        <div className="p-5 sm:p-6 flex flex-col items-center justify-center bg-gradient-to-b from-slate-50 via-white to-slate-50">
          <div
            ref={cardRef}
            id="qr-standee-printable-card"
            className="w-full bg-white rounded-2xl p-5 border-2 border-slate-200/90 shadow-md text-center flex flex-col items-center space-y-4"
          >
            {/* Category Tag */}
            <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-violet-100/90 text-violet-800 text-[11px] font-extrabold uppercase tracking-wider">
              <Sparkles className="w-3 h-3 text-violet-600" />
              <span>{categoryName} Gallery</span>
            </div>

            {/* UPPER: Album Name */}
            <div className="space-y-1 w-full px-2">
              <h2 className="font-display font-black text-xl sm:text-2xl text-slate-900 leading-snug tracking-tight line-clamp-2">
                {title}
              </h2>
              {subtitle && (
                <p className="text-xs font-semibold text-slate-500 truncate">
                  {subtitle}
                </p>
              )}
            </div>

            {/* BICH ME (MIDDLE): QR Code */}
            <div className="relative p-3 rounded-2xl bg-white border-2 border-slate-200 shadow-sm group">
              {qrDataUrl ? (
                <img
                  src={qrDataUrl}
                  alt={`QR Code for ${title}`}
                  className="w-56 h-56 sm:w-60 sm:h-60 object-contain rounded-xl"
                />
              ) : (
                <div className="w-56 h-56 sm:w-60 sm:h-60 rounded-xl bg-slate-100 animate-pulse flex items-center justify-center text-slate-400 text-xs">
                  Generating QR Code...
                </div>
              )}
              <div className="absolute inset-0 border-2 border-violet-500/20 rounded-2xl pointer-events-none" />
            </div>

            {/* NICHE (LOWER): GET YOUR PHOTOS */}
            <div className="space-y-1.5 w-full pt-1">
              <div className="inline-block px-4 py-1.5 rounded-xl bg-gradient-to-r from-violet-600 via-indigo-600 to-sky-600 shadow-xs">
                <span className="font-display font-black text-base sm:text-lg text-white tracking-widest uppercase block drop-shadow-xs">
                  GET YOUR PHOTOS
                </span>
              </div>
              <p className="text-xs font-bold text-slate-600 flex items-center justify-center gap-1.5 mt-1">
                <Camera className="w-3.5 h-3.5 text-violet-600 shrink-0" />
                <span>Scan with your phone camera</span>
              </p>
              <p className="text-[11px] text-slate-400">
                View, browse and download your photographs
              </p>
            </div>
          </div>

          {/* Quick Share Link Box */}
          <div className="w-full mt-4 p-2.5 rounded-xl bg-slate-100 border border-slate-200 flex items-center justify-between gap-2 text-xs">
            <span className="font-mono text-slate-600 truncate text-[11px] select-all flex-1 text-left pl-1">
              {shareUrl}
            </span>
            <button
              type="button"
              onClick={handleCopyLink}
              className={`px-3 py-1.5 rounded-lg font-bold text-xs flex items-center gap-1 shrink-0 transition-colors cursor-pointer ${
                isCopied
                  ? 'bg-emerald-600 text-white shadow-xs'
                  : 'bg-violet-600 hover:bg-violet-700 text-white shadow-xs'
              }`}
            >
              {isCopied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{isCopied ? 'Copied' : 'Copy'}</span>
            </button>
          </div>
        </div>

        {/* Modal Actions Footer */}
        <div className="px-5 py-3.5 bg-slate-50 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2">
          <a
            href={shareUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="text-xs font-bold text-slate-600 hover:text-slate-900 flex items-center gap-1"
          >
            <ExternalLink className="w-3.5 h-3.5 text-sky-600" />
            <span>Open Link</span>
          </a>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleDownloadCard}
              disabled={isDownloading || !qrDataUrl}
              className="px-4 py-2 rounded-xl bg-violet-600 hover:bg-violet-700 text-white text-xs font-bold shadow-md inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50 transition-colors"
              title="Download high-resolution standee card for printing"
            >
              <Download className="w-3.5 h-3.5" />
              <span>{isDownloading ? 'Generating...' : 'Download Card'}</span>
            </button>

            <button
              type="button"
              onClick={handlePrint}
              className="px-3.5 py-2 rounded-xl bg-white hover:bg-slate-100 text-slate-700 text-xs font-bold border border-slate-200 shadow-2xs inline-flex items-center gap-1.5 cursor-pointer transition-colors"
              title="Print QR Standee"
            >
              <Printer className="w-3.5 h-3.5 text-slate-600" />
              <span>Print</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
