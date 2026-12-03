/**
 * Estimate bus position and ETA from VinBus `estimate_bus_to_station` API response.
 *
 * The API returns vehicles with:
 * - speed: -1 means no live GPS data (scheduled only)
 * - status: Time string like "21:36 " (scheduled departure time)
 * - info: Status text like "Last trip"
 * - vehicleNumber: Actually shows " Expected time " text
 *
 * We parse the status time into ETA seconds and place the bus at the stop location
 * since we don't have real GPS coordinates.
 */

import type { TrackedVehicle } from '@/types';

export interface RoutePoint {
  lat: number;
  lon: number;
}

export interface BusETAEstimate {
  busId: string;
  vehicleNumber: string;
  routeId?: string;
  routeNo: string;
  routeName: string;
  color: string;
  distanceToStopMeters: number;
  etaSeconds: number;
  speedMps: number;
  stopLat: number;
  stopLng: number;
  stopName: string;
  estimatedLat: number;
  estimatedLng: number;
  heading?: number;
  direction?: 1 | 2;
  progressPercent: number;
  hasArrived: boolean;
  isLiveData: boolean;      // true if speed >= 0 (real GPS data)
  statusText: string;       // Raw status string like "21:36 "
  infoText: string;         // Info text like "Last trip"
}

function computeBearing(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const dlat = lat2 - lat1;
  const dlng = (lon2 - lon1) * Math.cos((lat1 * Math.PI) / 180);
  if (Math.abs(dlat) < 1e-8 && Math.abs(dlng) < 1e-8) return 0;
  const bearing = (Math.atan2(dlng, dlat) * 180) / Math.PI;
  return ((bearing % 360) + 360) % 360;
}

/** Parse a time string like "21:36 " into seconds from now */
function parseETASeconds(timeStr: string): number {
  if (!timeStr || typeof timeStr !== 'string') return -1;

  const match = timeStr.trim().match(/(\d{1,2}):(\d{2})/);
  if (!match) return -1;

  const hours = parseInt(match[1], 10);
  const minutes = parseInt(match[2], 10);

  const now = new Date();
  const target = new Date();
  target.setHours(hours, minutes, 0, 0);

  // If target time already passed today, assume tomorrow
  if (target <= now) {
    target.setDate(target.getDate() + 1);
  }

  const diffMs = target.getTime() - now.getTime();
  return Math.max(0, Math.floor(diffMs / 1000));
}

export function parseBusETAList(
  rawList: unknown[],
  routeGeometry: unknown[],
  targetStopLat: number,
  targetStopLng: number,
  targetStopName: string,
): BusETAEstimate[] {
  const estimates: BusETAEstimate[] = [];

  for (const item of rawList) {
    if (typeof item !== 'object' || item === null) continue;
    const routeItem = item as Record<string, unknown>;

    const rawRouteId = routeItem.routeId ?? routeItem.id;
    const routeNo = String(routeItem.routeNo ?? '');
    const routeName = String(routeItem.routeName ?? '');
    const color = String(routeItem.color ?? '#3b82f6');
    const routeStatus = String(routeItem.status ?? '');
    const routeInfo = String(routeItem.info ?? '');
    const routeDir = Number(routeItem.direction ?? 0);

    // The API returns one object per route, with a nested `list` of buses.
    // Flatten that list so each bus becomes its own estimate.
    const busList = Array.isArray(routeItem.list) ? routeItem.list : [routeItem];

    for (const bus of busList) {
      if (typeof bus !== 'object' || bus === null) continue;
      const it = bus as Record<string, unknown>;

      const busId = String(it.busId ?? it.vehicleId ?? it.id ?? '');
      const vehicleNumber = String(it.vehicleNumber ?? it.busId ?? '');
      const itemRouteId = it.routeId ?? rawRouteId;
      const routeId = itemRouteId !== undefined && itemRouteId !== null && String(itemRouteId) !== ''
        ? (String(itemRouteId).startsWith('TB:') ? String(itemRouteId) : `TB:${itemRouteId}`)
        : undefined;
      const direction: 1 | 2 = Number(it.direction ?? routeDir) === 1 ? 2 : 1;
      const speedMps = Number(it.speed ?? -1);
      const apiTime = Number(it.time ?? NaN);
      const etaSeconds = Number.isFinite(apiTime) && apiTime >= 0
        ? apiTime
        : parseETASeconds(String(it.status ?? routeStatus));
      const statusText = String(it.status ?? routeStatus);
      const infoText = String(it.info ?? routeInfo);
      const isLiveData = speedMps >= 0;

      let estimatedLat = targetStopLat;
      let estimatedLng = targetStopLng;
      let heading = 0;
      // Compute progress toward stop on a 30-minute (1800s) horizon when ETA is known
      const progressPercent = etaSeconds < 0
        ? 0
        : etaSeconds === 0
          ? 100
          : Math.max(5, Math.min(98, Math.round(100 - (etaSeconds / 1800) * 100)));

      if (routeGeometry && Array.isArray(routeGeometry) && routeGeometry.length > 0) {
        const idx = Math.min(
          routeGeometry.length - 1,
          Math.max(0, Math.floor((progressPercent / 100) * (routeGeometry.length - 1))),
        );
        const point = routeGeometry[idx] as Record<string, unknown>;
        if (point) {
          estimatedLat = Number(point.lat ?? targetStopLat);
          estimatedLng = Number(point.lon ?? targetStopLng);
          const nextIdx = idx < routeGeometry.length - 1 ? idx + 1 : Math.max(0, idx - 1);
          const nextPoint = routeGeometry[nextIdx] as Record<string, unknown> | undefined;
          if (nextPoint && nextIdx !== idx) {
            const p1Lat = idx < nextIdx ? estimatedLat : Number(nextPoint.lat ?? estimatedLat);
            const p1Lon = idx < nextIdx ? estimatedLng : Number(nextPoint.lon ?? estimatedLng);
            const p2Lat = idx < nextIdx ? Number(nextPoint.lat ?? estimatedLat) : estimatedLat;
            const p2Lon = idx < nextIdx ? Number(nextPoint.lon ?? estimatedLng) : estimatedLng;
            heading = computeBearing(p1Lat, p1Lon, p2Lat, p2Lon);
          }
        }
      }

      estimates.push({
        busId,
        vehicleNumber,
        routeId,
        routeNo: routeNo || String(it.routeNo ?? ''),
        routeName,
        color,
        distanceToStopMeters: Number(it.distance ?? 0),
        etaSeconds,
        speedMps,
        stopLat: targetStopLat,
        stopLng: targetStopLng,
        stopName: targetStopName,
        estimatedLat,
        estimatedLng,
        heading,
        direction,
        progressPercent,
        hasArrived: etaSeconds <= 0,
        isLiveData,
        statusText,
        infoText,
      });
    }
  }

  return estimates;
}

export function estimatesToTrackedVehicles(estimates: BusETAEstimate[]): TrackedVehicle[] {
  const now = Date.now();
  const operatingDay = new Date(now).toISOString().slice(0, 10);
  const byId = new Map<string, TrackedVehicle>();

  for (let i = 0; i < estimates.length; i++) {
    const est = estimates[i];
    if (!Number.isFinite(est.estimatedLat) || !Number.isFinite(est.estimatedLng)) continue;
    const rawId = est.busId.trim() || `${est.statusText.trim() || est.etaSeconds}-${est.stopName}-${i}`;
    const vehicleId = `vn:${est.routeNo}:${rawId}`;
    if (byId.has(vehicleId)) continue;

    const parsedNum = parseInt(est.vehicleNumber, 10);
    const vehicleNumber = Number.isFinite(parsedNum) ? parsedNum : i + 1;
    const routeId = est.routeId ?? (est.routeNo ? `TB:${est.routeNo}` : '');

    byId.set(vehicleId, {
      vehicleId,
      operatorId: 0,
      vehicleNumber,
      lat: est.estimatedLat,
      lng: est.estimatedLng,
      heading: est.heading ?? 0,
      speed: est.speedMps > 0 ? est.speedMps : 0,
      acceleration: 0,
      routeId,
      routeShortName: est.routeNo,
      direction: est.direction ?? 1,
      headsign: est.routeName || est.stopName,
      startTime: est.statusText.trim(),
      operatingDay,
      delay: 0,
      nextStopId: null,
      doorStatus: 0,
      occupancy: 0,
      timestamp: new Date(now),
      receivedAt: new Date(now),
      mode: 'bus',
      isSubscribed: true,
      lastUpdate: now,
      lastPositionUpdate: now,
    });
  }

  return Array.from(byId.values());
}
