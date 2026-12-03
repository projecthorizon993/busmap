import { memo, useState, useCallback, useMemo, useEffect } from 'react';
import { motion } from 'motion/react';
import type { Stop, Route } from '@/types';
import { TRANSPORT_COLORS } from '@/types';
import { useRoutes, useStops } from '@/lib';
import { haversineDistance } from '@/lib';
import { useLocationStore, requestUserLocation } from '@/stores';

interface TripPlannerProps {
  onClose: () => void;
  onPlanTrip: (fromStop: Stop, toStop: Stop, route: Route, pattern?: unknown) => void;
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

  // Search stops - deduplicate by physical location (name + coords rounded)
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
    return Array.from(seen.values()).slice(0, 10);
  }, [allStops]);

  const fromResults = useMemo(() => searchStops(fromQuery), [fromQuery, searchStops]);
  const toResults = useMemo(() => searchStops(toQuery), [toQuery, searchStops]);

  // Find nearest stop to user location
  const useMyLocation = useCallback(async () => {
    if (!userLocation) {
      try {
        await requestUserLocation();
      } catch {
        return;
      }
    }
    if (!userLocation || !allStops) return;
    
    let nearest = allStops[0];
    let minDist = haversineDistance(userLocation.latitude, userLocation.longitude, nearest.lat, nearest.lon);
    
    for (const stop of allStops) {
      const dist = haversineDistance(userLocation.latitude, userLocation.longitude, stop.lat, stop.lon);
      if (dist < minDist) {
        minDist = dist;
        nearest = stop;
      }
    }
    setFromStop(nearest);
    setFromQuery(nearest.name);
    setShowFromResults(false);
  }, [userLocation, allStops]);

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
      const calculated = calculateTripPlans(fromStop, toStop, allRoutes);
      setPlans(calculated);
      setIsCalculating(false);
    }, 300);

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
              onClick={() => {}}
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
              {plans.map((plan, idx) => (
                <TripPlanCard
                  key={idx}
                  plan={plan}
                  isSelected={selectedPlan?.id === plan.id}
                  onSelect={() => setSelectedPlan(plan)}
                  onPlanTrip={() => { const r = plan.legs[0].route; if (r) onPlanTrip(fromStop!, toStop!, r, plan.legs[0].pattern); }}
                />
              ))}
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

// Trip plan calculation logic
interface TripPlan {
  id: string;
  legs: TripLeg[];
  totalDuration: number;
  walkDistance: number;
  transfers: number;
}

interface TripLeg {
  type: 'walk' | 'ride';
  from: Stop;
  to: Stop;
  route?: Route;
  pattern?: unknown;
  duration: number;
  distance: number;
}

function calculateTripPlans(
  fromStop: Stop,
  toStop: Stop,
  allRoutes: Route[]
): TripPlan[] {
  const plans: TripPlan[] = [];
  const directDist = haversineDistance(fromStop.lat, fromStop.lon, toStop.lat, toStop.lon);

  // Direct walk if very close
  if (directDist <= 300) {
    plans.push({
      id: 'walk-direct',
      legs: [{
        type: 'walk',
        from: fromStop,
        to: toStop,
        duration: Math.round(directDist / 80), // ~80 m/min walking
        distance: directDist,
      }],
      totalDuration: Math.round(directDist / 80),
      walkDistance: directDist,
      transfers: 0,
    });
  }

  // Find direct routes
  const fromRouteIds = new Set(fromStop.routes.map(r => r.gtfsId));
  const toRouteIds = new Set(toStop.routes.map(r => r.gtfsId));
  const commonRoutes = [...fromRouteIds].filter(id => toRouteIds.has(id));

  for (const routeId of commonRoutes) {
    const route = allRoutes.find(r => r.gtfsId === routeId);
    if (!route) continue;

    // Find the stop sequence on this route
    const rideDist = haversineDistance(fromStop.lat, fromStop.lon, toStop.lat, toStop.lon);
    const rideDuration = Math.round(rideDist / 333); // ~20 km/h average

    plans.push({
      id: `direct-${routeId}`,
      legs: [
        {
          type: 'walk',
          from: fromStop,
          to: fromStop,
          duration: 0,
          distance: 0,
        },
        {
          type: 'ride',
          from: fromStop,
          to: toStop,
          route: { gtfsId: route.gtfsId, shortName: route.shortName, longName: route.longName, mode: (route.mode ?? 'bus') as Route['mode'] },
          duration: rideDuration,
          distance: rideDist,
        },
        {
          type: 'walk',
          from: toStop,
          to: toStop,
          duration: 0,
          distance: 0,
        },
      ],
      totalDuration: rideDuration,
      walkDistance: 0,
      transfers: 0,
    });
  }

  // Sort by total duration
  plans.sort((a, b) => a.totalDuration - b.totalDuration);
  
  return plans.slice(0, 5);
}

function TripPlanCard({ 
  plan, 
  isSelected, 
  onSelect, 
  onPlanTrip 
}: { 
  plan: TripPlan;
  isSelected: boolean;
  onSelect: () => void;
  onPlanTrip: () => void;
}) {
  const rideLeg = plan.legs.find(l => l.type === 'ride');
  const route = rideLeg?.route;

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
        {/* Route badge */}
        {route && (
          <div className="w-11 h-11 rounded-xl flex items-center justify-center shrink-0 text-white font-bold text-sm shadow-xs"
            style={{ backgroundColor: TRANSPORT_COLORS[route.mode as keyof typeof TRANSPORT_COLORS] ?? TRANSPORT_COLORS.bus }}>
            {route.shortName}
          </div>
        )}

        {/* Plan details */}
        <div className="flex-1 min-w-0">
          <div className="flex items-center justify-between gap-2">
            <span className="font-semibold text-gray-900 dark:text-white truncate">
              {route?.longName || 'Walking'}
            </span>
            <span className="text-xs font-semibold text-emerald-700 dark:text-emerald-300 bg-emerald-500/15 px-2 py-0.5 rounded-lg tabular-nums shrink-0">
              {plan.totalDuration} min
            </span>
          </div>
          
          <div className="mt-1 flex items-center gap-2 text-xs text-gray-500 dark:text-gray-400">
            {plan.transfers > 0 && (
              <span className="flex items-center gap-1">
                <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 7h12m0 0l-4-4m4 4l-4 4m0 6H4m0 0l4 4m-4-4l4-4" />
                </svg>
                {plan.transfers} transfer{plan.transfers > 1 ? 's' : ''}
              </span>
            )}
            {plan.walkDistance > 0 && (
              <span className="flex items-center gap-1">
                <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 15l-2 5L9 9l11 4-5 2zm0 0l5 5M7.188 2.239l.777 2.897M5.136 7.965l-2.898-.777M13.95 4.05l-2.122 2.122m-5.657 5.656l-2.12 2.122" />
                </svg>
                {plan.walkDistance < 1000 ? `${Math.round(plan.walkDistance)}m` : `${(plan.walkDistance/1000).toFixed(1)}km`}
              </span>
            )}
          </div>

          {/* Legs */}
          <div className="mt-2 space-y-1">
            {plan.legs.map((leg, i) => (
              <div key={i} className="flex items-center gap-2 text-[11px] text-gray-500 dark:text-gray-400">
                {leg.type === 'walk' ? (
                  <>
                    <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 15l-2 5L9 9l11 4-5 2zm0 0l5 5M7.188 2.239l.777 2.897M5.136 7.965l-2.898-.777M13.95 4.05l-2.122 2.122m-5.657 5.656l-2.12 2.122" /></svg>
                    <span>Walk {leg.distance < 1000 ? `${Math.round(leg.distance)}m` : `${(leg.distance/1000).toFixed(1)}km`}</span>
                    <span>({leg.duration} min)</span>
                  </>
                ) : (
                  <>
                    <div className="w-5 h-5 rounded flex items-center justify-center text-white text-[10px] font-bold shrink-0" style={{ backgroundColor: TRANSPORT_COLORS[leg.route?.mode as keyof typeof TRANSPORT_COLORS] ?? TRANSPORT_COLORS.bus }}>
                      {leg.route?.shortName}
                    </div>
                    <span className="truncate">{leg.route?.longName}</span>
                    <span>({leg.duration} min)</span>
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