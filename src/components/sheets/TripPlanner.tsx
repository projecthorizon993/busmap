import { memo, useState, useCallback, useMemo, useEffect } from 'react';
import { motion } from 'motion/react';
import type { Stop, Route } from '@/types';
import { TRANSPORT_COLORS } from '@/types';
import { useRoutes, useStops } from '@/lib';
import { haversineDistance } from '@/lib';
import { useLocationStore, requestUserLocation } from '@/stores';

export interface TripLeg {
  mode: 'bus' | 'walk';
  fromStop: Stop;
  toStop: Stop;
  route?: Route;
  distanceMeters: number;
  durationMinutes: number;
}

export interface TripPlan {
  id: string;
  legs: TripLeg[];
  totalMinutes: number;
  transfers: number;
  walkMeters: number;
}

interface TripPlannerProps {
  onClose: () => void;
  onPlanTrip: (fromStop: Stop, toStop: Stop, route?: Route, plan?: TripPlan) => void;
}

const TripPlannerComponent = memo(({ onClose, onPlanTrip }: TripPlannerProps) => {
  const { data: allRoutes } = useRoutes();
  const { data: allStops } = useStops();
  const userLocation = useLocationStore((state) => state.userLocation);
  
  const [fromStop, setFromStop] = useState<Stop | null>(null);
  const [toStop, setToStop] = useState<Stop | null>(null);
  const [fromQuery, setFromQuery] = useState('');
  const [toQuery, setToQuery] = useState('');
  const [showFromResults, setShowFromResults] = useState(false);
  const [showToResults, setShowToResults] = useState(false);
  const [selectedPlan, setSelectedPlan] = useState<TripPlan | null>(null);
  const [plans, setPlans] = useState<TripPlan[]>([]);
  const [isCalculating, setIsCalculating] = useState(false);

  // Search stops - deduplicate by physical location and prioritize stops near the current map center
  const searchStops = useCallback((query: string) => {
    if (!allStops || !query.trim()) return [];
    const q = query.toLowerCase().trim();
    const matches = allStops
      .filter(s => s.name.toLowerCase().includes(q) || s.code.toLowerCase().includes(q));

    // Deduplicate by physical location (name + rounded coordinates)
    const seen = new Map<string, Stop>();
    for (const stop of matches) {
      const key = `${stop.name.toLowerCase()}|${stop.lat.toFixed(4)}|${stop.lon.toFixed(4)}`;
      const existing = seen.get(key);
      if (!existing || stop.routes.length > existing.routes.length) {
        // Keep the one with more routes (more complete)
        seen.set(key, stop);
      }
    }

    const { latitude, longitude } = useLocationStore.getState().viewport;
    return Array.from(seen.values())
      .sort((a, b) =>
        haversineDistance(latitude, longitude, a.lat, a.lon) -
        haversineDistance(latitude, longitude, b.lat, b.lon),
      )
      .slice(0, 10);
  }, [allStops]);

  const fromResults = useMemo(() => searchStops(fromQuery), [fromQuery, searchStops]);
  const toResults = useMemo(() => searchStops(toQuery), [toQuery, searchStops]);

  // Find nearest stop to user location
  const useMyLocation = useCallback(async () => {
    let loc = useLocationStore.getState().userLocation;
    if (!loc) {
      try {
        await requestUserLocation();
        loc = useLocationStore.getState().userLocation;
      } catch {
        return;
      }
    }
    if (!loc || !allStops || allStops.length === 0) return;

    let nearest = allStops[0];
    let minDist = haversineDistance(loc.latitude, loc.longitude, nearest.lat, nearest.lon);

    for (const stop of allStops) {
      const dist = haversineDistance(loc.latitude, loc.longitude, stop.lat, stop.lon);
      if (dist < minDist) {
        minDist = dist;
        nearest = stop;
      }
    }
    setFromStop(nearest);
    setFromQuery(nearest.name);
    setShowFromResults(false);
  }, [allStops]);

  // Calculate trip plans when both stops selected
  useEffect(() => {
    if (!fromStop || !toStop || !allRoutes || !allStops) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setPlans([]);
      setIsCalculating(false);
      return;
    }

    setIsCalculating(true);

    // Debounce calculation
    const timeout = setTimeout(() => {
      const calculated = calculateTripPlans(fromStop, toStop, allRoutes, allStops);
      setPlans(calculated);
      setIsCalculating(false);
    }, 150);

    return () => clearTimeout(timeout);
  }, [fromStop, toStop, allRoutes, allStops]);

  return (
    <motion.div
      className="fixed inset-0 z-[60] bg-slate-50/90 dark:bg-gray-950/92 backdrop-blur-2xl"
      style={{
        paddingTop: 'var(--safe-area-inset-top)',
        paddingBottom: 'var(--safe-area-inset-bottom)',
      }}
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
    >
      <div className="flex flex-col h-full max-w-lg mx-auto">
        {/* Header */}
        <div className="flex items-center justify-between px-4 py-3.5 border-b border-gray-200/70 dark:border-gray-800/80">
          <div className="flex items-center gap-2.5">
            <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-emerald-500/15 text-emerald-600 dark:text-emerald-400">
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 20l-5.447-2.724A1 1 0 013 16.382V5.618a1 1 0 011.447-.894L9 7m0 13l6-3m-6 3V7m6 10l4.553 2.276A1 1 0 0021 18.382V7.618a1 1 0 00-.553-.894L15 4m0 13V4m0 0L9 7" />
              </svg>
            </span>
            <h2 className="text-lg font-semibold text-gray-900 dark:text-white tracking-tight">Plan Trip</h2>
          </div>
          <button
            type="button"
            aria-label="Close trip planner"
            onClick={onClose}
            className="w-10 h-10 rounded-xl bg-white/70 dark:bg-gray-800/70 border border-gray-200/70 dark:border-gray-700/60 hover:bg-white dark:hover:bg-gray-800 flex items-center justify-center transition-colors"
          >
            <svg className="w-5 h-5 text-gray-500 dark:text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>

        {/* Input fields */}
        <div className="p-4 space-y-3">
          <div className="rounded-2xl bg-white/75 dark:bg-gray-900/75 backdrop-blur-md border border-white/70 dark:border-gray-700/60 shadow-glass p-3.5 space-y-2.5 relative">
            {/* From */}
            <div className="relative">
              <label className="block text-[11px] font-semibold uppercase tracking-wider text-gray-500 dark:text-gray-400 mb-1 ml-10">From</label>
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-full flex items-center justify-center shrink-0 bg-emerald-500/15 border-2 border-emerald-500">
                  <svg className="w-4 h-4 text-emerald-500" fill="currentColor" viewBox="0 0 24 24"><path d="M12 2C7.58 2 4 5.58 4 10c0 5.25 8 14 8 14s8-8.75 8-14c0-4.42-3.58-8-8-8zm0 11c-1.66 0-3-1.34-3-3s1.34-3 3-3 3 1.34 3 3-1.34 3-3 3z"/></svg>
                </div>
                <input
                  type="text"
                  value={fromQuery}
                  onChange={e => { setFromQuery(e.target.value); setFromStop(null); setShowFromResults(true); }}
                  onFocus={() => setShowFromResults(true)}
                  onBlur={() => setTimeout(() => setShowFromResults(false), 200)}
                  placeholder="Search start location..."
                  className="flex-1 bg-gray-100/80 dark:bg-gray-800/80 border border-gray-200/80 dark:border-gray-700/70 rounded-xl px-3.5 py-2.5 text-sm text-gray-900 dark:text-white placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-emerald-500/70"
                />
                <button
                  type="button"
                  onClick={useMyLocation}
                  disabled={!userLocation && !allStops}
                  className="shrink-0 w-10 h-10 rounded-xl bg-emerald-500 hover:bg-emerald-600 text-white flex items-center justify-center disabled:opacity-50 disabled:cursor-not-allowed transition-colors shadow-xs"
                  title={userLocation ? "Use my location" : "Enable location access"}
                >
                  <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17.657 16.657L13.414 20.9a1.998 1.998 0 01-2.827 0l-4.244-4.243a8 8 0 1111.314 0z" />
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 11a3 3 0 11-6 0 3 3 0 016 0z" />
                  </svg>
                </button>
              </div>
              {fromStop && (
                <div className="mt-1 ml-10 text-xs text-emerald-700 dark:text-emerald-400 font-medium">
                  {fromStop.name} • {fromStop.routes.length} routes
                </div>
              )}
              {showFromResults && fromResults.length > 0 && !fromStop && (
                <motion.div
                  initial={{ opacity: 0, height: 0 }}
                  animate={{ opacity: 1, height: 'auto' }}
                  className="absolute top-full left-0 right-0 mt-1.5 bg-white/95 dark:bg-gray-800/95 backdrop-blur-xl rounded-2xl border border-gray-200/80 dark:border-gray-700/80 shadow-float overflow-hidden z-20 max-h-60 overflow-y-auto"
                >
                  {fromResults.map(stop => (
                    <button
                      key={stop.gtfsId}
                      onClick={() => { setFromStop(stop); setFromQuery(stop.name); setShowFromResults(false); }}
                      className="w-full text-left px-3.5 py-2.5 hover:bg-emerald-50/70 dark:hover:bg-gray-700/70 border-b border-gray-100 dark:border-gray-700/60 last:border-0 flex items-center gap-3 transition-colors"
                    >
                      <div className="w-8 h-8 rounded-lg flex items-center justify-center shrink-0" style={{ backgroundColor: `${TRANSPORT_COLORS[stop.vehicleMode] ?? TRANSPORT_COLORS.bus}20`, border: `1.5px solid ${TRANSPORT_COLORS[stop.vehicleMode] ?? TRANSPORT_COLORS.bus}` }}>
                        <svg className="w-4 h-4" fill={TRANSPORT_COLORS[stop.vehicleMode] ?? TRANSPORT_COLORS.bus} viewBox="0 0 24 24"><path d="M12 2C7.58 2 4 5.58 4 10c0 5.25 8 14 8 14s8-8.75 8-14c0-4.42-3.58-8-8-8zm0 11c-1.66 0-3-1.34-3-3s1.34-3 3-3 3 1.34 3 3-1.34 3-3 3z"/></svg>
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="text-sm font-medium text-gray-900 dark:text-white truncate">{stop.name}</div>
                        <div className="text-xs text-gray-500 dark:text-gray-400">{stop.code} • {stop.routes.length} routes</div>
                      </div>
                    </button>
                  ))}
                </motion.div>
              )}
            </div>

            {/* Connector + Swap */}
            <div className="flex items-center gap-2 pl-3.5">
              <div className="w-0.5 h-4 bg-gradient-to-b from-emerald-500/50 to-rose-500/50 rounded-full" />
              <div className="flex-1 h-px bg-gray-200/70 dark:bg-gray-700/60" />
              <button
                type="button"
                aria-label="Swap start and destination"
                onClick={() => {
                  const tempStop = fromStop;
                  const tempQuery = fromQuery;
                  setFromStop(toStop);
                  setFromQuery(toQuery);
                  setToStop(tempStop);
                  setToQuery(tempQuery);
                }}
                disabled={!fromStop && !toStop}
                className="w-8 h-8 rounded-xl bg-gray-100/90 dark:bg-gray-800/90 border border-gray-200/70 dark:border-gray-700/60 flex items-center justify-center text-gray-500 hover:text-emerald-600 dark:hover:text-emerald-400 disabled:opacity-40 transition-colors"
              >
                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M7 16V4m0 0L3 8m4-4l4 4m6 0v12m0 0l4-4m-4 4l-4-4" />
                </svg>
              </button>
            </div>

            {/* To */}
            <div className="relative">
              <label className="block text-[11px] font-semibold uppercase tracking-wider text-gray-500 dark:text-gray-400 mb-1 ml-10">To</label>
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-full flex items-center justify-center shrink-0 bg-rose-500/15 border-2 border-rose-500">
                  <svg className="w-4 h-4 text-rose-500" fill="currentColor" viewBox="0 0 24 24"><path d="M12 2C7.58 2 4 5.58 4 10c0 5.25 8 14 8 14s8-8.75 8-14c0-4.42-3.58-8-8-8zm0 11c-1.66 0-3-1.34-3-3s1.34-3 3-3 3 1.34 3 3-1.34 3-3 3z"/></svg>
                </div>
                <input
                  type="text"
                  value={toQuery}
                  onChange={e => { setToQuery(e.target.value); setToStop(null); setShowToResults(true); }}
                  onFocus={() => setShowToResults(true)}
                  onBlur={() => setTimeout(() => setShowToResults(false), 200)}
                  placeholder="Search destination..."
                  className="flex-1 bg-gray-100/80 dark:bg-gray-800/80 border border-gray-200/80 dark:border-gray-700/70 rounded-xl px-3.5 py-2.5 text-sm text-gray-900 dark:text-white placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-emerald-500/70"
                />
              </div>
              {toStop && (
                <div className="mt-1 ml-10 text-xs text-rose-600 dark:text-rose-400 font-medium">
                  {toStop.name} • {toStop.routes.length} routes
                </div>
              )}
              {showToResults && toResults.length > 0 && !toStop && (
                <motion.div
                  initial={{ opacity: 0, height: 0 }}
                  animate={{ opacity: 1, height: 'auto' }}
                  className="absolute top-full left-0 right-0 mt-1.5 bg-white/95 dark:bg-gray-800/95 backdrop-blur-xl rounded-2xl border border-gray-200/80 dark:border-gray-700/80 shadow-float overflow-hidden z-20 max-h-60 overflow-y-auto"
                >
                  {toResults.map(stop => (
                    <button
                      key={stop.gtfsId}
                      onClick={() => { setToStop(stop); setToQuery(stop.name); setShowToResults(false); }}
                      className="w-full text-left px-3.5 py-2.5 hover:bg-emerald-50/70 dark:hover:bg-gray-700/70 border-b border-gray-100 dark:border-gray-700/60 last:border-0 flex items-center gap-3 transition-colors"
                    >
                      <div className="w-8 h-8 rounded-lg flex items-center justify-center shrink-0" style={{ backgroundColor: `${TRANSPORT_COLORS[stop.vehicleMode] ?? TRANSPORT_COLORS.bus}20`, border: `1.5px solid ${TRANSPORT_COLORS[stop.vehicleMode] ?? TRANSPORT_COLORS.bus}` }}>
                        <svg className="w-4 h-4" fill={TRANSPORT_COLORS[stop.vehicleMode] ?? TRANSPORT_COLORS.bus} viewBox="0 0 24 24"><path d="M12 2C7.58 2 4 5.58 4 10c0 5.25 8 14 8 14s8-8.75 8-14c0-4.42-3.58-8-8-8zm0 11c-1.66 0-3-1.34-3-3s1.34-3 3-3 3 1.34 3 3-1.34 3-3 3z"/></svg>
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="text-sm font-medium text-gray-900 dark:text-white truncate">{stop.name}</div>
                        <div className="text-xs text-gray-500 dark:text-gray-400">{stop.code} • {stop.routes.length} routes</div>
                      </div>
                    </button>
                  ))}
                </motion.div>
              )}
            </div>
          </div>

          {/* Calculate button */}
          {(fromStop || toStop) && (
            <button
              type="button"
              onClick={() => {
                if (fromStop && toStop && allRoutes && allStops) {
                  setPlans(calculateTripPlans(fromStop, toStop, allRoutes, allStops));
                  setIsCalculating(false);
                }
              }}
              disabled={!fromStop || !toStop || isCalculating}
              className="w-full bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white font-semibold py-2.5 rounded-xl transition-colors shadow-xs"
            >
              {isCalculating ? 'Calculating...' : fromStop && toStop ? 'Find Routes' : 'Select both locations'}
            </button>
          )}
        </div>

        {/* Results */}
        <div className="flex-1 min-h-0 overflow-y-auto scrollbar-thin p-4 space-y-4">
          {(!fromStop || !toStop) && (
            <div className="text-center py-8 text-gray-500 dark:text-gray-400">
              <svg className="w-12 h-12 mx-auto mb-3 text-gray-300" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M9 20l-5.447-2.724A1 1 0 013 16.382V5.618a1 1 0 011.447-.894L9 7m0 13l6-3m-6 3V7m6 10l4.553 2.276A1 1 0 0021 18.382V7.618a1 1 0 00-.553-.894L15 4m0 13V4m0 0L9 7" />
              </svg>
              <p>Select start and destination to find routes</p>
            </div>
          )}

          {fromStop && toStop && plans.length > 0 && (
            <div className="space-y-3">
              <h3 className="text-sm font-semibold text-gray-900 dark:text-white">Route Options</h3>
              {plans.map((plan) => {
                const firstBusLeg = plan.legs.find((l) => l.mode === 'bus');
                return (
                  <TripPlanCard
                    key={plan.id}
                    plan={plan}
                    isSelected={selectedPlan?.id === plan.id}
                    onSelect={() => setSelectedPlan(plan)}
                    onPlanTrip={() => onPlanTrip(fromStop, toStop, firstBusLeg?.route, plan)}
                  />
                );
              })}
            </div>
          )}

          {fromStop && toStop && !isCalculating && plans.length === 0 && (
            <div className="text-center py-8 text-gray-500 dark:text-gray-400">
              <svg className="w-12 h-12 mx-auto mb-3 text-gray-300" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M9.172 16.172a4 4 0 015.656 0M9 10h.01M15 10h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
              </svg>
              <p>No direct route found</p>
              <p className="text-sm mt-1">Try a different destination or check back later</p>
            </div>
          )}
        </div>
      </div>
    </motion.div>
  );
});

const WALK_SPEED_MPM = 75; // ~4.5 km/h
const BUS_SPEED_MPM = 333; // ~20 km/h
const PURE_WALK_MAX_M = 800;
const WALK_CONNECT_MAX_M = 500;
const MIN_WALK_LEG_M = 15;

const formatWalkDist = (meters: number): string =>
  meters < 1000 ? `${Math.round(meters)} m` : `${(meters / 1000).toFixed(1)} km`;

const makeWalkLeg = (fromStop: Stop, toStop: Stop, distanceMeters: number): TripLeg => ({
  mode: 'walk',
  fromStop,
  toStop,
  distanceMeters: Math.round(distanceMeters),
  durationMinutes: Math.max(1, Math.round(distanceMeters / WALK_SPEED_MPM)),
});

const makeBusLeg = (fromStop: Stop, toStop: Stop, route: Route): TripLeg => {
  const dist = haversineDistance(fromStop.lat, fromStop.lon, toStop.lat, toStop.lon);
  return {
    mode: 'bus',
    fromStop,
    toStop,
    route: {
      gtfsId: route.gtfsId,
      shortName: route.shortName,
      longName: route.longName,
      mode: (route.mode ?? 'bus') as Route['mode'],
    },
    distanceMeters: Math.round(dist),
    durationMinutes: Math.max(2, Math.round(dist / BUS_SPEED_MPM)),
  };
};

const summarizePlan = (id: string, legs: TripLeg[]): TripPlan => {
  const totalMinutes = legs.reduce((sum, l) => sum + l.durationMinutes, 0);
  const walkMeters = legs.filter((l) => l.mode === 'walk').reduce((sum, l) => sum + l.distanceMeters, 0);
  const busCount = legs.filter((l) => l.mode === 'bus').length;
  return {
    id,
    legs,
    totalMinutes,
    transfers: Math.max(0, busCount - 1),
    walkMeters,
  };
};

function calculateTripPlans(
  fromStop: Stop,
  toStop: Stop,
  allRoutes: Route[],
  allStops: Stop[],
): TripPlan[] {
  const plans: TripPlan[] = [];
  const directDist = haversineDistance(fromStop.lat, fromStop.lon, toStop.lat, toStop.lon);

  // 1. Pure walk if close enough (<= 800m)
  if (fromStop.gtfsId !== toStop.gtfsId && directDist <= PURE_WALK_MAX_M) {
    plans.push(summarizePlan('walk-direct', [makeWalkLeg(fromStop, toStop, directDist)]));
  }

  const routeMap = new Map<string, Route>(allRoutes.map((r) => [r.gtfsId, r]));

  // Find nearby stops within WALK_CONNECT_MAX_M for boarding and alighting
  const nearbyStart: Array<{ stop: Stop; walkDist: number }> = [{ stop: fromStop, walkDist: 0 }];
  const nearbyEnd: Array<{ stop: Stop; walkDist: number }> = [{ stop: toStop, walkDist: 0 }];

  for (const s of allStops) {
    if (s.gtfsId !== fromStop.gtfsId) {
      const dStart = haversineDistance(fromStop.lat, fromStop.lon, s.lat, s.lon);
      if (dStart <= WALK_CONNECT_MAX_M) nearbyStart.push({ stop: s, walkDist: dStart });
    }
    if (s.gtfsId !== toStop.gtfsId) {
      const dEnd = haversineDistance(toStop.lat, toStop.lon, s.lat, s.lon);
      if (dEnd <= WALK_CONNECT_MAX_M) nearbyEnd.push({ stop: s, walkDist: dEnd });
    }
  }

  nearbyStart.sort((a, b) => a.walkDist - b.walkDist);
  nearbyEnd.sort((a, b) => a.walkDist - b.walkDist);
  const startStops = nearbyStart.slice(0, 15);
  const endStops = nearbyEnd.slice(0, 15);

  // 2. Direct bus trips (with optional short walk <= 500m at start and/or end)
  const bestDirectByRoute = new Map<string, TripPlan>();
  for (const b of startStops) {
    for (const a of endStops) {
      if (b.stop.gtfsId === a.stop.gtfsId) continue;
      const endRouteIds = new Set(a.stop.routes.map((r) => r.gtfsId));
      for (const sr of b.stop.routes) {
        if (!endRouteIds.has(sr.gtfsId)) continue;
        const route = routeMap.get(sr.gtfsId) ?? {
          gtfsId: sr.gtfsId,
          shortName: sr.shortName,
          longName: sr.longName,
          mode: sr.mode,
        };
        const legs: TripLeg[] = [];
        if (b.walkDist > MIN_WALK_LEG_M) legs.push(makeWalkLeg(fromStop, b.stop, b.walkDist));
        legs.push(makeBusLeg(b.stop, a.stop, route));
        if (a.walkDist > MIN_WALK_LEG_M) legs.push(makeWalkLeg(a.stop, toStop, a.walkDist));

        const plan = summarizePlan(`direct-${sr.gtfsId}`, legs);
        const prev = bestDirectByRoute.get(sr.gtfsId);
        if (!prev || plan.totalMinutes < prev.totalMinutes) {
          bestDirectByRoute.set(sr.gtfsId, plan);
        }
      }
    }
  }
  plans.push(...bestDirectByRoute.values());

  // 3. 1-transfer bus trips (including by-foot transfer connections <= 500m)
  const stopsByRoute = new Map<string, Stop[]>();
  for (const s of allStops) {
    for (const r of s.routes) {
      let list = stopsByRoute.get(r.gtfsId);
      if (!list) {
        list = [];
        stopsByRoute.set(r.gtfsId, list);
      }
      list.push(s);
    }
  }

  const startRoutes = new Map<string, { stop: Stop; walkDist: number; route: Route }>();
  for (const b of startStops) {
    for (const sr of b.stop.routes) {
      if (!startRoutes.has(sr.gtfsId)) {
        const route = routeMap.get(sr.gtfsId) ?? { gtfsId: sr.gtfsId, shortName: sr.shortName, longName: sr.longName, mode: sr.mode };
        startRoutes.set(sr.gtfsId, { stop: b.stop, walkDist: b.walkDist, route });
      }
    }
  }

  const endRoutes = new Map<string, { stop: Stop; walkDist: number; route: Route }>();
  for (const a of endStops) {
    for (const sr of a.stop.routes) {
      if (!endRoutes.has(sr.gtfsId)) {
        const route = routeMap.get(sr.gtfsId) ?? { gtfsId: sr.gtfsId, shortName: sr.shortName, longName: sr.longName, mode: sr.mode };
        endRoutes.set(sr.gtfsId, { stop: a.stop, walkDist: a.walkDist, route });
      }
    }
  }

  const transferPlans: TripPlan[] = [];
  for (const [r1Id, board] of startRoutes) {
    if (bestDirectByRoute.has(r1Id)) continue;
    const stops1 = stopsByRoute.get(r1Id) ?? [];
    for (const [r2Id, alight] of endRoutes) {
      if (r1Id === r2Id || bestDirectByRoute.has(r2Id)) continue;
      const stops2 = stopsByRoute.get(r2Id) ?? [];

      let bestPair: { t1: Stop; t2: Stop; walkDist: number; totalMin: number } | null = null;
      for (const s1 of stops1) {
        if (s1.gtfsId === board.stop.gtfsId) continue;
        for (const s2 of stops2) {
          if (s2.gtfsId === alight.stop.gtfsId) continue;
          const tWalk = s1.gtfsId === s2.gtfsId ? 0 : haversineDistance(s1.lat, s1.lon, s2.lat, s2.lon);
          if (tWalk > WALK_CONNECT_MAX_M) continue;
          const totalMin =
            (board.walkDist > MIN_WALK_LEG_M ? Math.max(1, Math.round(board.walkDist / WALK_SPEED_MPM)) : 0) +
            Math.max(2, Math.round(haversineDistance(board.stop.lat, board.stop.lon, s1.lat, s1.lon) / BUS_SPEED_MPM)) +
            (tWalk > MIN_WALK_LEG_M ? Math.max(1, Math.round(tWalk / WALK_SPEED_MPM)) : 0) +
            Math.max(2, Math.round(haversineDistance(s2.lat, s2.lon, alight.stop.lat, alight.stop.lon) / BUS_SPEED_MPM)) +
            (alight.walkDist > MIN_WALK_LEG_M ? Math.max(1, Math.round(alight.walkDist / WALK_SPEED_MPM)) : 0);
          if (!bestPair || totalMin < bestPair.totalMin) {
            bestPair = { t1: s1, t2: s2, walkDist: tWalk, totalMin };
          }
        }
      }

      if (bestPair) {
        const legs: TripLeg[] = [];
        if (board.walkDist > MIN_WALK_LEG_M) legs.push(makeWalkLeg(fromStop, board.stop, board.walkDist));
        legs.push(makeBusLeg(board.stop, bestPair.t1, board.route));
        if (bestPair.walkDist > MIN_WALK_LEG_M) legs.push(makeWalkLeg(bestPair.t1, bestPair.t2, bestPair.walkDist));
        legs.push(makeBusLeg(bestPair.t2, alight.stop, alight.route));
        if (alight.walkDist > MIN_WALK_LEG_M) legs.push(makeWalkLeg(alight.stop, toStop, alight.walkDist));
        transferPlans.push(summarizePlan(`transfer-${r1Id}-${r2Id}`, legs));
      }
    }
  }

  transferPlans.sort((a, b) => a.totalMinutes - b.totalMinutes || a.walkMeters - b.walkMeters);
  plans.push(...transferPlans.slice(0, 3));

  plans.sort((a, b) => (a.totalMinutes + a.transfers * 4) - (b.totalMinutes + b.transfers * 4) || a.walkMeters - b.walkMeters);
  return plans.slice(0, 6);
}

function TripPlanCard({
  plan,
  isSelected,
  onSelect,
  onPlanTrip,
}: {
  plan: TripPlan;
  isSelected: boolean;
  onSelect: () => void;
  onPlanTrip: () => void;
}) {
  const busLegs = plan.legs.filter((l) => l.mode === 'bus');
  const firstRoute = busLegs[0]?.route;
  const titleText = busLegs.length > 1
    ? busLegs.map((l) => l.route?.shortName).filter(Boolean).join(' → ')
    : firstRoute?.longName || 'By foot';

  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      onClick={onSelect}
      className={`w-full rounded-2xl border p-3.5 cursor-pointer transition-all backdrop-blur-md shadow-glass ${
        isSelected
          ? 'ring-2 ring-emerald-500/70 bg-emerald-50/70 dark:bg-emerald-950/30 border-emerald-300/70 dark:border-emerald-700/60'
          : 'bg-white/70 dark:bg-gray-800/65 border-white/60 dark:border-gray-700/50 hover:bg-white/90 dark:hover:bg-gray-800/85'
      }`}
    >
      <div className="flex items-start gap-3">
        {/* Route or Walk badge */}
        {firstRoute ? (
          <div
            className="w-11 h-11 rounded-xl flex items-center justify-center shrink-0 text-white font-bold text-sm shadow-xs"
            style={{ backgroundColor: TRANSPORT_COLORS[firstRoute.mode as keyof typeof TRANSPORT_COLORS] ?? TRANSPORT_COLORS.bus }}
          >
            {firstRoute.shortName}
          </div>
        ) : (
          <div className="w-11 h-11 rounded-xl flex items-center justify-center shrink-0 bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border border-emerald-500/30">
            <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 4a2 2 0 11-4 0 2 2 0 014 0zM9 20l2-5m0 0l2-4m-2 4l-3-2m3 2l3 5m-3-9l3-2" />
            </svg>
          </div>
        )}

        {/* Plan details */}
        <div className="flex-1 min-w-0">
          <div className="flex items-center justify-between gap-2">
            <span className="font-semibold text-gray-900 dark:text-white truncate">
              {titleText}
            </span>
            <span className="text-xs font-semibold text-emerald-700 dark:text-emerald-300 bg-emerald-500/15 px-2 py-0.5 rounded-lg tabular-nums shrink-0">
              {plan.totalMinutes} min
            </span>
          </div>

          <div className="mt-1 flex items-center gap-2 text-xs text-gray-500 dark:text-gray-400">
            {plan.transfers > 0 && (
              <span className="flex items-center gap-1">
                {plan.transfers} transfer{plan.transfers > 1 ? 's' : ''}
              </span>
            )}
            {plan.walkMeters > 0 && (
              <span className="flex items-center gap-1">
                {plan.transfers > 0 && <span>·</span>}
                Walk {formatWalkDist(plan.walkMeters)}
              </span>
            )}
          </div>

          {/* Legs */}
          <div className="mt-2 space-y-1.5">
            {plan.legs.map((leg, i) => (
              <div key={i} className="flex items-center gap-2 text-[11px] text-gray-600 dark:text-gray-300">
                {leg.mode === 'walk' ? (
                  <>
                    <span className="w-5 h-5 rounded-md bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
                      <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 4a2 2 0 11-4 0 2 2 0 014 0zM9 20l2-5m0 0l2-4m-2 4l-3-2m3 2l3 5m-3-9l3-2" />
                      </svg>
                    </span>
                    <span className="truncate">
                      By foot · {formatWalkDist(leg.distanceMeters)} (~{leg.durationMinutes} min) · {leg.fromStop.name} → {leg.toStop.name}
                    </span>
                  </>
                ) : (
                  <>
                    <div
                      className="w-5 h-5 rounded-md flex items-center justify-center text-white text-[10px] font-bold shrink-0"
                      style={{ backgroundColor: TRANSPORT_COLORS[leg.route?.mode as keyof typeof TRANSPORT_COLORS] ?? TRANSPORT_COLORS.bus }}
                    >
                      {leg.route?.shortName}
                    </div>
                    <span className="truncate">{leg.fromStop.name} → {leg.toStop.name}</span>
                    <span className="shrink-0 text-gray-400">({leg.durationMinutes} min)</span>
                  </>
                )}
              </div>
            ))}
          </div>
        </div>

        {/* Select button */}
        <button
          onClick={(e) => { e.stopPropagation(); onPlanTrip(); }}
          className="shrink-0 ml-2 px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold rounded-xl transition-colors shadow-xs"
        >
          Go
        </button>
      </div>
    </motion.div>
  );
}

export const TripPlanner = TripPlannerComponent;