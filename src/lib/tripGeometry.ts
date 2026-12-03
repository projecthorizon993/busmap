import type { RoutePattern, Stop } from '@/types';
import { TRANSPORT_COLORS } from '@/types';
import type { TripLeg, TripPlan } from '@/components/sheets/TripPlanner';
import { haversineDistance } from './utils';

export interface TripGeoJsonFeature {
  type: 'Feature';
  properties: {
    mode: 'walk' | 'bus';
    legIndex: number;
    routeShortName?: string;
    color: string;
  };
  geometry: {
    type: 'LineString';
    coordinates: Array<[number, number]>;
  };
}

export interface TripPin {
  type: 'start' | 'transfer' | 'end';
  stop: Stop;
  label: string;
}

export interface TripMapGeometry {
  walkCollection: {
    type: 'FeatureCollection';
    features: TripGeoJsonFeature[];
  };
  busCollection: {
    type: 'FeatureCollection';
    features: TripGeoJsonFeature[];
  };
  pins: TripPin[];
  bounds: [[number, number], [number, number]] | null;
}

const findNearestPointIndex = (
  geometry: Array<{ lat: number; lon: number }>,
  lat: number,
  lon: number,
): { index: number; distance: number } => {
  let bestIdx = 0;
  let bestDist = Infinity;
  for (let i = 0; i < geometry.length; i++) {
    const d = haversineDistance(lat, lon, geometry[i].lat, geometry[i].lon);
    if (d < bestDist) {
      bestDist = d;
      bestIdx = i;
    }
  }
  return { index: bestIdx, distance: bestDist };
};

const findRoutePatterns = (
  routeId: string | undefined,
  routePatternsByRouteId: Map<string, RoutePattern[]>,
): RoutePattern[] | undefined => {
  if (!routeId) return undefined;
  const direct = routePatternsByRouteId.get(routeId);
  if (direct && direct.length > 0) return direct;
  const stripped = routeId.replace(/^TB:/, '');
  const byStripped = routePatternsByRouteId.get(stripped);
  if (byStripped && byStripped.length > 0) return byStripped;
  const prefixed = `TB:${stripped}`;
  const byPrefixed = routePatternsByRouteId.get(prefixed);
  if (byPrefixed && byPrefixed.length > 0) return byPrefixed;
  return undefined;
};

export const sliceBusLegCoordinates = (
  leg: TripLeg,
  patterns: RoutePattern[] | undefined,
): Array<[number, number]> => {
  const fallback: Array<[number, number]> = [
    [leg.fromStop.lon, leg.fromStop.lat],
    [leg.toStop.lon, leg.toStop.lat],
  ];

  if (!patterns || patterns.length === 0) return fallback;

  let bestCoords: Array<[number, number]> | null = null;
  let bestScore = Infinity;

  for (const pattern of patterns) {
    if (pattern.geometry.length < 2) continue;
    const start = findNearestPointIndex(pattern.geometry, leg.fromStop.lat, leg.fromStop.lon);
    const end = findNearestPointIndex(pattern.geometry, leg.toStop.lat, leg.toStop.lon);
    const first = pattern.geometry[0];
    const last = pattern.geometry[pattern.geometry.length - 1];
    const isLoop = haversineDistance(first.lat, first.lon, last.lat, last.lon) <= 500;
    const orderPenalty = start.index <= end.index ? 0 : 10;
    const score = start.distance + end.distance + orderPenalty;

    if (score < bestScore) {
      bestScore = score;
      let sliced: Array<{ lat: number; lon: number }>;
      if (start.index <= end.index) {
        sliced = pattern.geometry.slice(start.index, end.index + 1);
      } else if (isLoop) {
        sliced = [...pattern.geometry.slice(start.index), ...pattern.geometry.slice(0, end.index + 1)];
      } else {
        sliced = pattern.geometry.slice(end.index, start.index + 1).reverse();
      }

      const coords: Array<[number, number]> = sliced.map((p) => [p.lon, p.lat]);
      if (coords.length > 0 && start.distance > 30) {
        coords.unshift([leg.fromStop.lon, leg.fromStop.lat]);
      }
      if (coords.length > 0 && end.distance > 30) {
        coords.push([leg.toStop.lon, leg.toStop.lat]);
      }
      if (coords.length >= 2) {
        bestCoords = coords;
      }
    }
  }

  return bestCoords ?? fallback;
};

export const buildTripMapGeometry = (
  plan: TripPlan,
  routePatternsByRouteId: Map<string, RoutePattern[]>,
): TripMapGeometry => {
  const walkFeatures: TripGeoJsonFeature[] = [];
  const busFeatures: TripGeoJsonFeature[] = [];
  const pins: TripPin[] = [];

  let minLon = Infinity;
  let minLat = Infinity;
  let maxLon = -Infinity;
  let maxLat = -Infinity;

  const includeCoord = (lon: number, lat: number) => {
    if (lon < minLon) minLon = lon;
    if (lon > maxLon) maxLon = lon;
    if (lat < minLat) minLat = lat;
    if (lat > maxLat) maxLat = lat;
  };

  if (plan.legs.length > 0) {
    pins.push({ type: 'start', stop: plan.legs[0].fromStop, label: plan.legs[0].fromStop.name });
  }

  plan.legs.forEach((leg, legIndex) => {
    if (leg.mode === 'walk') {
      const coords: Array<[number, number]> = [
        [leg.fromStop.lon, leg.fromStop.lat],
        [leg.toStop.lon, leg.toStop.lat],
      ];
      coords.forEach(([lon, lat]) => includeCoord(lon, lat));
      walkFeatures.push({
        type: 'Feature',
        properties: { mode: 'walk', legIndex, color: '#10b981' },
        geometry: { type: 'LineString', coordinates: coords },
      });
    } else {
      const patterns = findRoutePatterns(leg.route?.gtfsId, routePatternsByRouteId);
      const coords = sliceBusLegCoordinates(leg, patterns);
      coords.forEach(([lon, lat]) => includeCoord(lon, lat));
      const modeKey = (leg.route?.mode ?? 'bus') as keyof typeof TRANSPORT_COLORS;
      const color = TRANSPORT_COLORS[modeKey] ?? TRANSPORT_COLORS.bus;
      busFeatures.push({
        type: 'Feature',
        properties: {
          mode: 'bus',
          legIndex,
          routeShortName: leg.route?.shortName,
          color,
        },
        geometry: { type: 'LineString', coordinates: coords },
      });
    }

    if (legIndex < plan.legs.length - 1) {
      pins.push({ type: 'transfer', stop: leg.toStop, label: leg.toStop.name });
    }
  });

  if (plan.legs.length > 0) {
    const lastStop = plan.legs[plan.legs.length - 1].toStop;
    pins.push({ type: 'end', stop: lastStop, label: lastStop.name });
  }

  const bounds: [[number, number], [number, number]] | null =
    Number.isFinite(minLon) && Number.isFinite(minLat)
      ? [[minLon, minLat], [maxLon, maxLat]]
      : null;

  return {
    walkCollection: { type: 'FeatureCollection', features: walkFeatures },
    busCollection: { type: 'FeatureCollection', features: busFeatures },
    pins,
    bounds,
  };
};
