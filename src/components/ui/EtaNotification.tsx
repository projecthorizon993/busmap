interface EtaNotificationProps {
  routeShortName: string;
  stopName: string;
  etaSeconds: number;
  onDismiss: () => void;
}

export const EtaNotification: React.FC<EtaNotificationProps> = ({
  routeShortName, stopName, etaSeconds, onDismiss,
}) => {
  const minutes = Math.floor(etaSeconds / 60);
  const seconds = etaSeconds % 60;
  const etaText = minutes > 0
    ? `${minutes} min ${seconds}s`
    : `${seconds}s`;

  return (
    <div className="fixed top-16 left-4 right-4 max-w-md mx-auto z-40 flex items-start gap-3 rounded-2xl bg-white/88 dark:bg-gray-900/88 backdrop-blur-xl border border-white/60 dark:border-gray-700/60 ring-1 ring-amber-500/20 p-3.5 shadow-float">
      <div className="flex-shrink-0 w-9 h-9 rounded-xl bg-amber-500/15 dark:bg-amber-500/20 border border-amber-500/25 flex items-center justify-center text-amber-700 dark:text-amber-200 font-bold text-sm">
        🚌
      </div>
      <div className="flex-1 min-w-0">
        <div className="flex items-center justify-between gap-2">
          <span className="text-sm font-semibold text-gray-900 dark:text-white truncate">
            Bus {routeShortName} approaching
          </span>
          <span className="shrink-0 px-2 py-0.5 rounded-lg bg-amber-500/15 text-amber-700 dark:text-amber-300 text-xs font-bold tabular-nums">
            {etaText}
          </span>
        </div>
        <div className="text-xs text-gray-600 dark:text-gray-300 mt-0.5 truncate">
          {stopName}
        </div>
      </div>
      <button
        onClick={onDismiss}
        className="flex-shrink-0 w-7 h-7 rounded-full bg-white dark:bg-white/10 hover:bg-amber-200 dark:hover:bg-amber-800 flex items-center justify-center text-amber-600 dark:text-amber-300 transition-colors"
        aria-label="Dismiss"
      >
        <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
        </svg>
      </button>
    </div>
  );
};
