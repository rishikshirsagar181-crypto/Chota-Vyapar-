import React from 'react';
import { WifiOff } from 'lucide-react';
import { useOnlineStatus } from '../hooks/useOnlineStatus';

export const OfflineIndicator: React.FC = () => {
  const isOnline = useOnlineStatus();

  if (isOnline) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-20 md:bottom-5 left-4 right-4 sm:right-auto z-40 inline-flex items-center gap-2.5 bg-amber-950 text-amber-50 border border-amber-700/60 px-4 py-2.5 rounded-xl shadow-xl text-xs font-medium no-print"
    >
      <WifiOff className="w-4 h-4 text-amber-300 shrink-0" />
      <span>Offline mode — viewing cached shop records. Reconnect to save vouchers.</span>
    </div>
  );
};
