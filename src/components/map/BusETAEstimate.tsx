/**
 * BusETAEstimate - map overlay showing an estimated bus position with ETA loading bar.
 *
 * Used when live GPS coordinates are unavailable (VinBus API). The bus position is
 * estimated from ETA/distance data and interpolated along the route polyline.
 */

import { useState } from 'react';
import { Marker } from 'react-map-gl/maplibre';
import type { BusETAEstimate as BusETAEstimateType } from '@/lib/vinbus/busPositionEstimator';

interface BusETAEstimateProps {
  estimates?: BusETAEstimateType[];
  estimate?: BusETAEstimateType;
}

const formatEta = (etaSeconds: number): string => {
  const minutes = Math.floor(etaSeconds / 60);
  const seconds = etaSeconds % 60;
  return minutes > 0
    ? `${minutes}'${seconds.toString().padStart(2, '0')}"`
    : `${seconds}"`;
};

export const BusETAEstimate: React.FC<BusETAEstimateProps> = ({
  estimates,
  estimate,
}) => {
  const [expanded, setExpanded] = useState(false);

  const items = estimates?.length ? estimates : estimate ? [estimate] : [];
  if (items.length === 0) return null;

  const sorted = [...items].sort((a, b) => a.etaSeconds - b.etaSeconds);
  const primary = sorted[0];
  const hiddenCount = sorted.length - 3;
  const visible = expanded ? sorted : sorted.slice(0, 3);

  return (
    <Marker
      longitude={primary.estimatedLng}
      latitude={primary.estimatedLat}
      anchor="bottom"
    >
      <div
        className="w-48 bg-white/88 dark:bg-gray-900/88 backdrop-blur-xl rounded-2xl shadow-float border border-white/60 dark:border-gray-700/60 ring-1 ring-black/5 dark:ring-white/10 p-2.5 transition-all duration-300"
      >
        {/* Stop name header */}
        <div className="flex items-center justify-between gap-1.5 pb-1.5 mb-1.5 border-b border-gray-200/70 dark:border-gray-700/60">
          <span className="flex-1 min-w-0 text-[10px] font-semibold text-gray-800 dark:text-gray-100 truncate">
            {primary.stopName}
          </span>
          {sorted.length > 1 && (
            <span className="shrink-0 px-1.5 py-0.5 rounded-md bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 text-[9px] font-bold tabular-nums">
              {sorted.length}
            </span>
          )}
        </div>

        {/* Approaching buses list */}
        <div className="space-y-2">
          {visible.map((est, idx) => (
            <div key={`${est.routeNo}-${est.busId || idx}`} className="space-y-1">
              <div className="flex items-center justify-between gap-1.5">
                <span
                  className="inline-flex items-center px-1.5 py-0.5 rounded-md text-[10px] font-bold text-white shadow-xs shrink-0"
                  style={{ backgroundColor: est.color }}
                >
                  {est.routeNo}
                </span>
                <span className="text-[11px] font-semibold tabular-nums text-emerald-600 dark:text-emerald-400">
                  {formatEta(est.etaSeconds)}
                </span>
                <span
                  className={`shrink-0 px-1.5 py-0.5 rounded-md text-[9px] font-bold ${
                    est.isLiveData
                      ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                      : 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                  }`}
                >
                  {est.infoText || (est.isLiveData ? 'Live' : 'Sched')}
                </span>
              </div>
              <div className="w-full h-1 bg-gray-200/80 dark:bg-gray-700/80 rounded-full overflow-hidden">
                <div
                  className="h-full bg-gradient-to-r from-emerald-500 to-teal-400 rounded-full transition-all duration-500 ease-out"
                  style={{
                    width: `${Math.min(100, Math.max(0, est.progressPercent))}%`,
                  }}
                />
              </div>
            </div>
          ))}
        </div>

        {/* Expand/collapse toggle when > 3 buses */}
        {hiddenCount > 0 && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setExpanded((prev) => !prev);
            }}
            className="mt-2 w-full py-1 rounded-lg bg-gray-100/80 hover:bg-gray-200/80 dark:bg-gray-800/80 dark:hover:bg-gray-700/80 text-[10px] font-semibold text-gray-600 dark:text-gray-300 transition-colors"
          >
            {expanded ? 'Show less' : `+${hiddenCount} more`}
          </button>
        )}
      </div>
    </Marker>
  );
};

export default BusETAEstimate;
