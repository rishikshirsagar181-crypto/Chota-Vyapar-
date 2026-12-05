import React, { useState } from 'react';
import { Download, Share, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  compact?: boolean;
  tone?: 'light' | 'dark';
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({
  compact = false,
  tone = 'light',
}) => {
  const { canInstall, isInstalled, isIOS, installApp } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) return null;
  if (!canInstall && !isIOS) return null;

  const btnClasses =
    tone === 'dark'
      ? 'bg-white/10 hover:bg-white/18 text-white border border-white/20 backdrop-blur-xs'
      : canInstall
        ? 'bg-[#1E3A8A] text-white hover:bg-[#172554] shadow-xs'
        : 'bg-slate-100 text-slate-700 hover:bg-slate-200 border border-slate-200';

  return (
    <>
      {canInstall && (
        <button
          type="button"
          onClick={() => void installApp()}
          className={`inline-flex items-center gap-1.5 rounded-xl transition-all duration-150 font-medium whitespace-nowrap ${btnClasses} ${
            compact ? 'px-3 py-1.5 text-xs' : 'px-3.5 py-2.5 text-xs w-full justify-center'
          }`}
        >
          <Download className="w-3.5 h-3.5" />
          <span>{compact ? 'Install App' : 'Install Desktop / Mobile App'}</span>
        </button>
      )}

      {isIOS && !canInstall && (
        <button
          type="button"
          onClick={() => setShowIOSGuide(true)}
          className={`inline-flex items-center gap-1.5 rounded-xl transition-all duration-150 font-medium whitespace-nowrap ${btnClasses} ${
            compact ? 'px-3 py-1.5 text-xs' : 'px-3.5 py-2.5 text-xs w-full justify-center'
          }`}
        >
          <Download className="w-3.5 h-3.5" />
          <span>Install on iPhone</span>
        </button>
      )}

      {showIOSGuide && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-end sm:items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 max-w-sm w-full p-5 shadow-2xl space-y-3 text-slate-900">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900">Install on iPhone / iPad</h3>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <ol className="text-xs text-slate-600 space-y-2 list-decimal pl-4">
              <li>
                Tap the <Share className="w-3.5 h-3.5 inline text-[#1E3A8A] mx-0.5" />{' '}
                <strong className="text-slate-800">Share</strong> button in Safari.
              </li>
              <li>
                Scroll down and choose <strong className="text-slate-800">Add to Home Screen</strong>.
              </li>
              <li>
                Tap <strong className="text-slate-800">Add</strong> to launch Chota Vyapar like a native POS app.
              </li>
            </ol>
            <button
              type="button"
              onClick={() => setShowIOSGuide(false)}
              className="w-full py-2.5 erp-btn-primary text-xs"
            >
              Got it
            </button>
          </div>
        </div>
      )}
    </>
  );
};
