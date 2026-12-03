interface DetailBackButtonProps {
  label: string;
  onClick: () => void;
}

export const DetailBackButton = ({ label, onClick }: DetailBackButtonProps) => (
  <button type="button" onClick={onClick} className="inline-flex items-center gap-1.5 max-w-full min-h-9 mb-2 rounded-xl px-2 py-1 text-sm font-medium text-gray-600 dark:text-gray-300 bg-white/60 dark:bg-gray-800/60 border border-white/50 dark:border-gray-700/40 hover:text-emerald-600 dark:hover:text-emerald-400 hover:bg-white/80 dark:hover:bg-gray-700/70 transition-colors focus-visible:outline-solid focus-visible:outline-2 focus-visible:outline-primary-500">
    <svg className="w-4 h-4 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" />
    </svg>
    <span className="truncate">{label}</span>
  </button>
);
