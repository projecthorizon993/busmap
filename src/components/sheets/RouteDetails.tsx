import { DetailHeader, detailActionClass } from '../ui/DetailLayout';
import { DetailBackButton } from '../ui/DetailBackButton';
import type { Route, RoutePattern, SubscribedRoute, TrackedVehicle } from '@/types';
import { useSettingsStore } from '@/stores';
import { resolveRouteColor } from '@/lib';
import { DELAY_EARLY_THRESHOLD, DELAY_LATE_THRESHOLD, EARTH_RADIUS_M, KM_IN_METERS, MPS_TO_KMPH } from '@/constants';
import { StarIcon } from '../ui/StarToggleButton';
import { stripRouteIdPrefix } from '@/lib/routeId';

interface RouteDetailsProps {
  route: SubscribedRoute | Route;
  isSubscribed: boolean;
  patterns?: RoutePattern[];
  vehicles: TrackedVehicle[];
  onBack: () => void;
  onSubscribe: () => void;
  onUnsubscribe: () => void;
  onReCenter?: () => void;
  onVehicleSelect?: (vehicle: TrackedVehicle) => void;
  backTitle?: string;
}

const formatDistance = (meters: number): string => {
  if (meters < KM_IN_METERS) return `${Math.round(meters)} m`;
  return `${(meters / KM_IN_METERS).toFixed(1)} km`;
};

const formatDelay = (delaySeconds: number): string => {
  if (delaySeconds === 0) return 'On time';
  const minutes = Math.round(delaySeconds / 60);
  if (minutes === 0) return 'On time';
  if (minutes > 0) return `+${minutes} min`;
  return `${minutes} min`;
};

const formatSpeed = (mps: number): string => `${Math.round(mps * MPS_TO_KMPH)} km/h`;

const calculateRouteLength = (patterns: RoutePattern[]): number => {
  let maxLength = 0;
  for (const pattern of patterns) {
    let length = 0;
    for (let i = 1; i < pattern.geometry.length; i++) {
      const prev = pattern.geometry[i - 1];
      const curr = pattern.geometry[i];
      const dLat = ((curr.lat - prev.lat) * Math.PI) / 180;
      const dLon = ((curr.lon - prev.lon) * Math.PI) / 180;
      const a =
        Math.sin(dLat / 2) * Math.sin(dLat / 2) +
        Math.cos((prev.lat * Math.PI) / 180) *
          Math.cos((curr.lat * Math.PI) / 180) *
          Math.sin(dLon / 2) *
          Math.sin(dLon / 2);
      const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
      length += EARTH_RADIUS_M * c;
    }
    maxLength = Math.max(maxLength, length);
  }
  return maxLength;
};

export const RouteDetails = ({
  route,
  isSubscribed,
  patterns,
  vehicles,
  onBack,
  onSubscribe,
  onUnsubscribe,
  onReCenter,
  onVehicleSelect,
  backTitle = 'Back to routes',
}: RouteDetailsProps) => {
  const routeColorMode = useSettingsStore((state) => state.routeColorMode);
  const color = resolveRouteColor({
    routeId: route.gtfsId,
    mode: route.mode ?? 'bus',
    colorMode: routeColorMode,
    isSubscribed,
  });
  const routeLength = patterns && patterns.length > 0 ? calculateRouteLength(patterns) : 0;
  const routeVehicles = vehicles.filter(
    (vehicle) => stripRouteIdPrefix(vehicle.routeId) === stripRouteIdPrefix(route.gtfsId),
  ).sort((a, b) => {
    if (a.direction !== b.direction) return a.direction - b.direction;
    return a.vehicleNumber - b.vehicleNumber;
  });

  return (
    <div className="space-y-3 px-0.5">
      <DetailBackButton label={backTitle} onClick={onBack} />
      <div className="rounded-2xl bg-white/65 dark:bg-gray-800/60 backdrop-blur-md border border-white/60 dark:border-gray-700/50 p-3.5 shadow-glass space-y-3">
        <DetailHeader
          badge={<span className="flex h-11 min-w-11 items-center justify-center rounded-xl px-2 font-bold text-white shadow-xs" style={{ backgroundColor: color }}>{route.shortName}</span>}
          title={route.longName || `Route ${route.shortName}`}
          subtitle={<><span className="capitalize">{route.mode ?? 'bus'}</span>{routeLength > 0 && <span>· {formatDistance(routeLength)} route</span>}<span>· {routeVehicles.length} {routeVehicles.length === 1 ? 'vehicle' : 'vehicles'}</span></>}
        />
        <div className="flex flex-wrap gap-2">
          <button onClick={isSubscribed ? onUnsubscribe : onSubscribe} className={detailActionClass}
            aria-label={isSubscribed ? 'Stop tracking route' : 'Track this route'} aria-pressed={isSubscribed}>
            <StarIcon active={isSubscribed} className="h-4 w-4" />{isSubscribed ? 'Tracking' : 'Track route'}
          </button>
          {onReCenter && <button onClick={onReCenter} className={detailActionClass}>Show route on map</button>}
        </div>
      </div>
      <section aria-label="Route vehicles" className="space-y-3">
        <div className="flex items-center justify-between px-0.5">
          <h3 className="text-sm font-semibold text-gray-900 dark:text-white">Live vehicles</h3>
          {routeVehicles.length > 0 && (
            <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/10 dark:bg-emerald-500/15 px-2.5 py-0.5 text-[11px] font-medium text-emerald-700 dark:text-emerald-300">
              <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-emerald-500 animate-pulse" />
              {routeVehicles.length} active
            </span>
          )}
        </div>
        {[1, 2].map((direction) => {
          const group = routeVehicles.filter((vehicle) => vehicle.direction === direction);
          if (!group.length) return null;
          const destination = group[0].headsign || 'Unknown destination';
          return <div key={direction} className="overflow-hidden rounded-2xl border border-white/60 dark:border-gray-700/50 bg-white/65 dark:bg-gray-800/60 backdrop-blur-md shadow-glass">
            <h4 className="bg-white/55 px-3.5 py-2 text-xs font-semibold text-gray-700 dark:bg-gray-800/80 dark:text-gray-200 border-b border-gray-200/60 dark:border-gray-700/50">Towards {destination}</h4>
            <div className="divide-y divide-gray-200/50 dark:divide-gray-700/50">
              {group.map((vehicle) => {
                const delayClass = vehicle.delay > DELAY_LATE_THRESHOLD ? 'text-red-600 dark:text-red-400 bg-red-500/10'
                  : vehicle.delay < DELAY_EARLY_THRESHOLD ? 'text-amber-700 dark:text-amber-400 bg-amber-500/10' : 'text-emerald-700 dark:text-emerald-300 bg-emerald-500/10';
                return <button key={vehicle.vehicleId} onClick={() => onVehicleSelect?.(vehicle)} disabled={!onVehicleSelect}
                  className="flex min-h-14 w-full items-center gap-3 px-3.5 py-2.5 text-left enabled:hover:bg-white/80 dark:enabled:hover:bg-gray-700/70 focus-visible:outline-emerald-500 transition-colors">
                  <div className="min-w-0 flex-1">
                    <div className="text-sm font-semibold text-gray-900 dark:text-white">Vehicle {vehicle.vehicleNumber}</div>
                    <div className="text-xs text-gray-500 dark:text-gray-400">{vehicle.headsign && vehicle.headsign !== destination ? vehicle.headsign + ' · ' : ''}{formatSpeed(vehicle.speed)}</div>
                  </div>
                  <span className={`rounded-lg px-2 py-0.5 text-xs font-semibold tabular-nums ${delayClass}`}>{formatDelay(vehicle.delay)}</span>
                  <span aria-hidden="true" className="text-gray-400">›</span>
                </button>;
              })}
            </div>
          </div>;
        })}
        {!routeVehicles.length && <p className="rounded-2xl bg-white/60 dark:bg-gray-800/60 backdrop-blur-sm border border-white/50 dark:border-gray-700/40 p-4 text-sm text-gray-500 dark:text-gray-400 shadow-glass">No live vehicle tracking for this route; check stop ETAs for upcoming buses.</p>}
      </section>
    </div>
  );
};
