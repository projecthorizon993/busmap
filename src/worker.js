/**
 * BusMap API Proxy + aggregation cache - Cloudflare Worker
 */
const IV_LENGTH = 16;

function hexToUint8Array(hex) {
  const cleaned = hex.replace(/^"(.*)"$/, '$1');
  if (cleaned.length % 2 !== 0) throw new Error('Invalid hex string');
  if (!/^[0-9a-fA-F]+$/.test(cleaned)) throw new Error('Invalid hex string');
  const bytes = new Uint8Array(cleaned.length / 2);
  for (let i = 0; i < bytes.length; i++) {
    bytes[i] = parseInt(cleaned.substr(i * 2, 2), 16);
  }
  return bytes;
}

async function decryptMessage(hex, key) {
  const bytes = hexToUint8Array(hex);
  const iv = bytes.subarray(0, IV_LENGTH);
  const ciphertext = bytes.subarray(IV_LENGTH);
  const keyBuf = new TextEncoder().encode(key).subarray(0, 32);
  const cryptoKey = await crypto.subtle.importKey('raw', keyBuf, { name: 'AES-CBC' }, false, ['decrypt']);
  const decrypted = await crypto.subtle.decrypt({ name: 'AES-CBC', iv }, cryptoKey, ciphertext);
  const str = new TextDecoder().decode(decrypted);
  try { return JSON.parse(str); } catch { return str; }
}

function sleep(ms) { return new Promise((r) => setTimeout(r, ms)); }

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
  'Access-Control-Max-Age': '86400',
};

async function fetchVinBus(path, env) {
  const url = new URL(`${env.VINBUS_API_BASE}${path}`);
  const res = await fetch(url.toString(), {
    method: 'GET',
    headers: {
      'Accept': 'application/json',
      'Referer': 'https://maps.vinbus.vn/',
      'Origin': 'https://maps.vinbus.vn',
      'X-Requested-With': 'XMLHttpRequest',
    },
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`HTTP ${res.status}: ${res.statusText}`);
  return decryptMessage(text, env.VITE_VIETNAM_DECRYPT_KEY || 'ViNbus2o21#K3(y)th3BUSNiElectric');
}

// Build a mapping from stationId -> ETA stationId (they match directly)
async function buildEtaStationMapping(env) {
  const cache = caches.default;
  const cacheKey = new Request('https://busmap-cache/eta-station-mapping-v2');
  const cached = await cache.match(cacheKey);
  if (cached) {
    const entries = await cached.json();
    return new Map(entries);
  }

  try {
    const stationList = await fetchVinBus('/client/station/list?regionCode=hn', env);
    if (!Array.isArray(stationList)) return new Map();

    const mapping = new Map();
    for (const s of stationList) {
      const stationId = s.stationId;
      if (stationId) {
        // stationId from station list matches route detail stationId directly
        mapping.set(String(stationId), stationId);
      }
    }

    const res = new Response(JSON.stringify(Array.from(mapping.entries())), {
      headers: { 'Content-Type': 'application/json', 'Cache-Control': 'public, max-age=86400' },
    });
    await cache.put(cacheKey, res.clone());
    return mapping;
  } catch (e) {
    console.error('Failed to build ETA station mapping:', e);
    return new Map();
  }
}

async function getRoutes(region, env, ctx) {
  const cache = caches.default;
  const cacheKey = new Request(`https://busmap-cache/api/routes?region=${region}&v=2`);
  const cached = await cache.match(cacheKey);
  if (cached) return cached.json();

  const raw = await fetchVinBus(`/client/route/list?regionCode=${region}`, env);
  const routes = (Array.isArray(raw) ? raw : []).map((r) => ({
    gtfsId: `TB:${r.routeId ?? r.id}`,
    shortName: String(r.routeNo ?? ''),
    longName: String(r.routeName ?? r.routeNo ?? ''),
    mode: 'bus',
    _routeId: r.routeId ?? r.id,
  }));

  const res = new Response(JSON.stringify(routes), {
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'public, max-age=86400', ...CORS_HEADERS },
  });
  await cache.put(cacheKey, res.clone());
  return routes;
}

async function getStops(region, env, ctx) {
  const cache = caches.default;
  const cacheKey = new Request(`https://busmap-cache/api/stops?region=${region}&v=7`);
  const cached = await cache.match(cacheKey);
  if (cached) {
    return cached.json();
  }

  // Build ETA station mapping
  const etaMapping = await buildEtaStationMapping(env);

  const routes = await getRoutes(region, env, ctx);
  const stationsById = new Map();
  // Cap to 20 routes to stay well below Cloudflare's 50-subrequest limit per invocation
  for (const route of routes.slice(0, 20)) {
    try {
      const detail = await fetchVinBus(`/client/route/detail?routeId=${route._routeId}&regionCode=${region}`, env);
      const stations = Array.isArray(detail?.stations) ? detail.stations : [];
      for (const s of stations) {
        const stationId = s.stationId ?? s.id;
        if (!stationId) continue;
        const lat = typeof s.lat === 'number' ? s.lat : 0;
        const lon = typeof s.lng === 'number' ? s.lng : 0;
        const routeEntry = { gtfsId: route.gtfsId, shortName: route.shortName, longName: route.longName, mode: 'bus' };
        const key = String(stationId);
        const existing = stationsById.get(key);
        if (existing) {
          if (!existing.routes.some((r) => r.gtfsId === route.gtfsId)) existing.routes.push(routeEntry);
        } else {
          // Look up ETA stationId by stationId (direct match)
          const etaStationId = etaMapping.get(String(stationId));
          stationsById.set(key, {
            gtfsId: key,
            name: String(s.stationName ?? s.name ?? key),
            code: key,
            lat,
            lon,
            vehicleMode: 'bus',
            routes: [routeEntry],
            etaStationId: etaStationId || null,
          });
        }
      }
    } catch (e) {
      console.error('Error fetching route detail:', e.message);
    }
    await sleep(100);
  }

  const stops = Array.from(stationsById.values());
  const res = new Response(JSON.stringify(stops), {
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'public, max-age=86400', ...CORS_HEADERS },
  });
  await cache.put(cacheKey, res.clone());
  return stops;
}

async function fetchStationEtaRaw(region, stationId, group, isInternalStation, env) {
  const cache = caches.default;
  const cacheKey = new Request(
    `https://busmap-cache/api/eta?region=${encodeURIComponent(region)}&stationId=${encodeURIComponent(stationId)}&group=${encodeURIComponent(group)}&isInternal=${encodeURIComponent(isInternalStation)}`
  );
  const cached = await cache.match(cacheKey);
  if (cached) return { text: await cached.text(), status: cached.status, contentType: cached.headers.get('Content-Type') || 'text/plain; charset=utf-8' };

  const vinbusPath = `/client/station/estimate_bus_to_station?regionCode=${encodeURIComponent(region)}&stationId=${encodeURIComponent(stationId)}&group=${encodeURIComponent(group)}&isInternalStation=${encodeURIComponent(isInternalStation)}`;
  const vinbusUrl = new URL(`${env.VINBUS_API_BASE}${vinbusPath}`);
  const res = await fetch(vinbusUrl.toString(), {
    method: 'GET',
    headers: { 'Accept': 'application/json', 'Referer': 'https://maps.vinbus.vn/', 'Origin': 'https://maps.vinbus.vn', 'X-Requested-With': 'XMLHttpRequest' },
  });
  if (res.status === 404 || res.status === 204) {
    const emptyRes = new Response('[]', { status: 200, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'public, max-age=15', ...CORS_HEADERS } });
    await cache.put(cacheKey, emptyRes.clone());
    return { text: '[]', status: 200, contentType: 'application/json' };
  }
  const text = (await res.text()) || '[]';
  const contentType = 'text/plain; charset=utf-8';
  if (res.ok) {
    const toCache = new Response(text, { status: res.status, headers: { 'Content-Type': contentType, 'Cache-Control': 'public, max-age=15', ...CORS_HEADERS } });
    await cache.put(cacheKey, toCache);
  }
  return { text, status: res.status, contentType };
}

async function decodeEtaPayload(text, env) {
  if (!text || text === '[]') return [];
  try {
    const decoded = await decryptMessage(text, env.VITE_VIETNAM_DECRYPT_KEY || 'ViNbus2o21#K3(y)th3BUSNiElectric');
    return Array.isArray(decoded) ? decoded : [];
  } catch {
    try {
      const parsed = JSON.parse(text);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }
}

// Keep aggregation helpers but expose a batched endpoint to avoid
// Cloudflare's 50-subrequest limit.
export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    if (request.method === 'OPTIONS') {
      return new Response(null, { headers: CORS_HEADERS });
    }
    if (request.method !== 'GET') {
      return new Response(JSON.stringify({ error: 'Method not allowed' }), { status: 405, headers: { 'Content-Type': 'application/json', ...CORS_HEADERS } });
    }

    const path = url.pathname;
    const region = url.searchParams.get('regionCode') || 'hn';

    const origin = env.PAGES_ORIGIN || 'https://master.busmap-a2b.pages.dev';

    if (path === '/api/routes') {
      const cache = caches.default;
      const cacheKey = new Request(`https://busmap-cache/api/routes?region=${encodeURIComponent(region)}`);
      const cached = await cache.match(cacheKey);
      if (cached) return cached;
      try {
        if (region === 'hn') {
          const res = await fetch(`${origin}/data/vn-routes.json`);
          const text = await res.text();
          const response = new Response(text, { status: res.status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'public, max-age=86400', ...CORS_HEADERS } });
          if (res.ok) await cache.put(cacheKey, response.clone());
          return response;
        }
        const routes = await getRoutes(region, env, ctx);
        return new Response(JSON.stringify(routes), { headers: { 'Content-Type': 'application/json', 'Cache-Control': 'public, max-age=86400', ...CORS_HEADERS } });
      } catch (error) {
        return new Response(JSON.stringify({ error: error.message }), { status: 502, headers: { 'Content-Type': 'application/json', ...CORS_HEADERS } });
      }
    }

    if (path === '/api/stops') {
      const cache = caches.default;
      const cacheKey = new Request(`https://busmap-cache/api/stops?region=${encodeURIComponent(region)}&v=7`);
      const cached = await cache.match(cacheKey);
      if (cached) return cached;
      try {
        const stops = await getStops(region, env, ctx);
        return new Response(JSON.stringify(stops), { headers: { 'Content-Type': 'application/json', 'Cache-Control': 'public, max-age=86400', ...CORS_HEADERS } });
      } catch (error) {
        return new Response(JSON.stringify({ error: error.message }), { status: 502, headers: { 'Content-Type': 'application/json', ...CORS_HEADERS } });
      }
    }

    if (path === '/api/eta') {
      let stationId = url.searchParams.get('stationId');
      const gtfsId = url.searchParams.get('gtfsId');

      // If gtfsId provided without stationId, use numeric gtfsId directly or look up etaStationId
      if (!stationId && gtfsId) {
        const stripped = gtfsId.replace(/^TB:/, '');
        if (/^\d+$/.test(stripped)) {
          stationId = stripped;
        } else {
          const stops = await getStops(region, env, ctx);
          const stop = stops.find(s => s.gtfsId === gtfsId);
          stationId = stop?.etaStationId ? String(stop.etaStationId) : stripped;
        }
      }

      if (!stationId) {
        return new Response(JSON.stringify({ error: 'stationId or gtfsId required' }), { status: 400, headers: { 'Content-Type': 'application/json', ...CORS_HEADERS } });
      }

      const group = url.searchParams.get('group') || '1';
      const isInternalStation = url.searchParams.get('isInternalStation') || '0';
      try {
        const { text, status, contentType } = await fetchStationEtaRaw(region, stationId, group, isInternalStation, env);
        return new Response(text, { status, headers: { 'Content-Type': contentType, 'Cache-Control': 'public, max-age=15', ...CORS_HEADERS } });
      } catch (error) {
        return new Response(JSON.stringify({ error: error.message }), { status: 502, headers: { 'Content-Type': 'application/json', ...CORS_HEADERS } });
      }
    }

    if (path === '/api/eta-batch') {
      const rawIds = (url.searchParams.get('stationIds') || '')
        .split(',')
        .map((id) => id.trim().replace(/^TB:/, ''))
        .filter(Boolean)
        .slice(0, 5);
      const group = url.searchParams.get('group') || '1';
      const isInternalStation = url.searchParams.get('isInternalStation') || '0';

      const results = {};
      await Promise.all(rawIds.map(async (stationId) => {
        try {
          const { text, status } = await fetchStationEtaRaw(region, stationId, group, isInternalStation, env);
          results[stationId] = status >= 200 && status < 300 ? await decodeEtaPayload(text, env) : [];
        } catch {
          results[stationId] = [];
        }
      }));

      return new Response(JSON.stringify({ results }), {
        status: 200,
        headers: { 'Content-Type': 'application/json', 'Cache-Control': 'public, max-age=15', ...CORS_HEADERS },
      });
    }

    // Default raw proxy
    const isRouteDetail = path === '/client/route/detail';
    const proxyMaxAge = isRouteDetail ? 86400 : 300;
    const cache = isRouteDetail ? caches.default : null;
    const proxyCacheKey = cache ? new Request(`https://busmap-cache${path}?${url.searchParams.toString()}`) : null;
    if (cache && proxyCacheKey) {
      const cached = await cache.match(proxyCacheKey);
      if (cached) return cached;
    }

    const vinbusUrl = new URL(`${env.VINBUS_API_BASE}${path}`);
    url.searchParams.forEach((v, k) => vinbusUrl.searchParams.set(k, v));
    try {
      const response = await fetch(vinbusUrl.toString(), {
        method: 'GET',
        headers: { 'Accept': 'application/json', 'Referer': 'https://maps.vinbus.vn/', 'Origin': 'https://maps.vinbus.vn', 'X-Requested-With': 'XMLHttpRequest' },
      });
      const responseText = await response.text();
      const out = new Response(responseText, {
        status: response.status,
        headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Methods': 'GET, OPTIONS', 'Access-Control-Allow-Headers': 'Content-Type', 'Cache-Control': `public, max-age=${proxyMaxAge}` },
      });
      if (cache && proxyCacheKey && response.ok) {
        await cache.put(proxyCacheKey, out.clone());
      }
      return out;
    } catch (error) {
      return new Response(JSON.stringify({ error: error.message }), { status: 500, headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' } });
    }
  },
};