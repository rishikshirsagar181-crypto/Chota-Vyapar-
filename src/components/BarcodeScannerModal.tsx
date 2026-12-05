import React, { useEffect, useRef, useState } from 'react';
import { Camera, Keyboard, ScanBarcode, X } from 'lucide-react';

interface BarcodeScannerModalProps {
  open: boolean;
  onClose: () => void;
  onDetected: (code: string) => void;
  title?: string;
}

interface DetectedBarcode {
  rawValue?: string;
}

interface BarcodeDetectorLike {
  detect: (source: HTMLVideoElement) => Promise<DetectedBarcode[]>;
}

export const BarcodeScannerModal: React.FC<BarcodeScannerModalProps> = ({
  open,
  onClose,
  onDetected,
  title = 'Scan Product Barcode / QR',
}) => {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const rafRef = useRef<number | null>(null);
  const [manualCode, setManualCode] = useState('');
  const [camError, setCamError] = useState('');
  const [detectorSupported, setDetectorSupported] = useState(true);

  useEffect(() => {
    if (!open) return;

    let cancelled = false;
    setCamError('');
    setManualCode('');

    const BarcodeDetectorCtor = (
      window as unknown as {
        BarcodeDetector?: new (opts?: { formats?: string[] }) => BarcodeDetectorLike;
      }
    ).BarcodeDetector;

    const supported = Boolean(BarcodeDetectorCtor);
    setDetectorSupported(supported);

    const startCamera = async () => {
      if (!navigator.mediaDevices?.getUserMedia) {
        setCamError('Camera access is unavailable in this browser. Type or USB-scan barcode below.');
        return;
      }
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: 'environment' } },
          audio: false,
        });
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play().catch(() => {});
        }

        if (BarcodeDetectorCtor) {
          const detector = new BarcodeDetectorCtor({
            formats: ['ean_13', 'ean_8', 'upc_a', 'upc_e', 'code_128', 'code_39', 'qr_code'],
          });

          const scanLoop = async () => {
            if (cancelled) return;
            const videoEl = videoRef.current;
            if (videoEl && videoEl.readyState >= 2) {
              try {
                const hits = await detector.detect(videoEl);
                const code = hits.find((h) => h.rawValue)?.rawValue?.trim();
                if (code) {
                  onDetected(code);
                  onClose();
                  return;
                }
              } catch {
                // ignore single frame detection failure
              }
            }
            rafRef.current = window.requestAnimationFrame(() => {
              void scanLoop();
            });
          };

          rafRef.current = window.requestAnimationFrame(() => {
            void scanLoop();
          });
        }
      } catch (err) {
        setCamError(
          err instanceof Error
            ? `Camera unavailable (${err.message}). Enter barcode manually below.`
            : 'Camera permission denied. Enter barcode manually below.'
        );
      }
    };

    void startCamera();

    return () => {
      cancelled = true;
      if (rafRef.current !== null) {
        window.cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
        streamRef.current = null;
      }
    };
  }, [open, onClose, onDetected]);

  if (!open) return null;

  const submitManual = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = manualCode.trim();
    if (!cleaned) return;
    onDetected(cleaned);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4 no-print">
      <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-md overflow-hidden">
        <div className="px-4 py-3.5 border-b border-slate-200 flex items-center justify-between bg-slate-50">
          <div className="flex items-center gap-2">
            <ScanBarcode className="w-4 h-4 text-[#1E3A8A]" />
            <h3 className="text-sm font-bold text-slate-900">{title}</h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-200"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 space-y-3">
          {!camError ? (
            <div className="relative rounded-xl overflow-hidden bg-slate-950 aspect-video flex items-center justify-center border border-slate-800">
              <video
                ref={videoRef}
                playsInline
                muted
                className="w-full h-full object-cover"
              />
              <div className="pointer-events-none absolute inset-6 border-2 border-emerald-400/80 rounded-lg shadow-[0_0_0_9999px_rgba(15,23,42,0.35)]" />
              <span className="absolute bottom-2 left-1/2 -translate-x-1/2 bg-slate-900/80 text-white text-[11px] px-2.5 py-1 rounded-full flex items-center gap-1.5">
                <Camera className="w-3 h-3 text-emerald-400" />
                {detectorSupported
                  ? 'Point camera at barcode'
                  : 'Auto-scan unsupported in this browser — enter below'}
              </span>
            </div>
          ) : (
            <div className="rounded-xl bg-amber-50 border border-amber-200 p-3 text-xs text-amber-800">
              {camError}
            </div>
          )}

          <form onSubmit={submitManual} className="space-y-2 pt-1">
            <label className="block text-[11px] font-semibold text-slate-600 uppercase tracking-wider">
              <Keyboard className="w-3.5 h-3.5 inline mr-1" />
              Or Type / USB Scanner Input
            </label>
            <div className="flex gap-2">
              <input
                type="text"
                autoFocus
                value={manualCode}
                onChange={(e) => setManualCode(e.target.value)}
                placeholder="Scan or type barcode..."
                className="flex-1 px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:border-[#1E3A8A]"
              />
              <button
                type="submit"
                className="px-4 py-2 rounded-lg bg-[#1E3A8A] text-white text-xs font-semibold hover:bg-[#172554]"
              >
                Use
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
};
