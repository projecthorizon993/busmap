/**
 * BusETAEstimate - map overlay showing an estimated bus position with ETA loading bar.
 *
 * Used when live GPS coordinates are unavailable (VinBus API). The bus position is
 * estimated from ETA/distance data and interpolated along the route polyline.
 */

import { Marker } from 'react-map-gl/maplibre';
import type { BusETAEstimate as BusETAEstimateType } from '@/lib/vinbus/busPositionEstimator';

interface BusETAEstimateProps {
  estimate: BusETAEstimateType;
}

export const BusETAEstimate: React.FC<BusETAEstimateProps> = ({
  estimate,
}) => {
  const minutes = Math.floor(estimate.etaSeconds / 60);
  const seconds = estimate.etaSeconds % 60;
  const etaText = minutes > 0
    ? `${minutes}'${seconds.toString().padStart(2, '0')}"`
    : `${seconds}"`;

  const progress = estimate.progressPercent;

  return (
    <Marker
      key={estimate.busId}
      longitude={estimate.estimatedLng}
      latitude={estimate.estimatedLat}
      anchor="bottom"
    >
      <div
        className="w-44 bg-white/88 dark:bg-gray-900/88 backdrop-blur-xl rounded-2xl shadow-float border border-white/60 dark:border-gray-700/60 ring-1 ring-black/5 dark:ring-white/10 p-2.5 transition-all duration-300"
      >
        {/* Route badge & ETA */}
        <div className="flex items-center justify-between gap-1.5 mb-1.5">
          <span
            className="inline-flex items-center px-2 py-0.5 rounded-lg text-[11px] font-bold text-white shadow-xs"
            style={{ backgroundColor: estimate.color }}
          >
            {estimate.routeNo}
          </span>
          <span className="text-[11px] font-semibold tabular-nums text-emerald-600 dark:text-emerald-400">
            {etaText}
          </span>
        </div>

        {/* ETA loading bar */}
        <div className="mb-1.5">
          <div className="w-full h-1.5 bg-gray-200/80 dark:bg-gray-700/80 rounded-full overflow-hidden">
            <div
              className="h-full bg-gradient-to-r from-emerald-500 to-teal-400 rounded-full transition-all duration-500 ease-out"
              style={{
                width: `${Math.min(100, Math.max(0, progress))}%`,
              }}
            />
          </div>
        </div>

        {/* Stop name + status */}
        <div className="flex items-center justify-between gap-1.5">
          <div className="flex-1 min-w-0 text-[10px] font-medium text-gray-700 dark:text-gray-300 truncate">
            {estimate.stopName}
          </div>
          <div className={`shrink-0 px-1.5 py-0.5 rounded-md text-[9px] font-bold ${
            estimate.isLiveData
              ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
              : 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
          }`}>
            {estimate.infoText || (estimate.isLiveData ? 'Live' : 'Scheduled')}
          </div>
        </div>
      </div>
    </Marker>
  );
};

export default BusETAEstimate;
