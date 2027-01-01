// Public demo services for low-volume personal use. Swap these for managed
// endpoints before sharing a deployment with a larger audience.
export const services = {
  route: 'https://router.project-osrm.org/route/v1/driving/',
  search: 'https://nominatim.openstreetmap.org/search',
  tiles: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
};

export function point(name, lat, lng, region = '') {
  if (
    typeof name !== 'string' ||
    !name.trim() ||
    !Number.isFinite(lat) ||
    !Number.isFinite(lng) ||
    Math.abs(lat) > 85 ||
    Math.abs(lng) > 180
  )
    return null;
  return { name: name.trim().slice(0, 80), lat, lng, region: String(region).slice(0, 100) };
}

export function coordinates(text) {
  const m = text.match(/^\s*(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)\s*$/);
  if (!m) return null;
  return point(`${(+m[1]).toFixed(5)}, ${(+m[2]).toFixed(5)}`, +m[1], +m[2]);
}

export const same = (a, b) => a.lat === b.lat && a.lng === b.lng;
export function checkTrip(points) {
  if (
    points.length < 2 ||
    points.length > 5 ||
    points.some((p) => !p || !point(p.name, p.lat, p.lng))
  )
    throw Error('Choose a start, a destination and up to three stops.');
  if (points.some((p, i) => i && same(p, points[i - 1])))
    throw Error('Choose different places for consecutive stops.');
}

export function readTrip(raw) {
  try {
    const { places, option } = JSON.parse(raw);
    const points = places.map((p) => point(p.name, p.lat, p.lng, p.region || ''));
    checkTrip(points);
    return { places: points, option: Number.isInteger(option) && option >= 0 ? option : 0 };
  } catch {
    return null;
  }
}

export function duration(seconds) {
  const m = Math.max(1, Math.round(seconds / 60));
  return [m >= 60 ? Math.floor(m / 60) + ' hr' : '', m % 60 ? (m % 60) + ' min' : '']
    .filter(Boolean)
    .join(' ');
}
export function distance(metres) {
  if (metres < 1000) return Math.round(metres) + ' m';
  return (
    (metres / 1000).toLocaleString('en-US', { maximumFractionDigits: metres < 100000 ? 1 : 0 }) +
    ' km'
  );
}

async function getJSON(url, signal) {
  const timer = new AbortController();
  const abort = () => timer.abort();
  const timeout = setTimeout(abort, 16000);
  signal?.addEventListener('abort', abort);
  try {
    const response = await fetch(url, {
      signal: timer.signal,
      referrerPolicy: 'strict-origin-when-cross-origin',
    });
    if (response.status === 429) throw Error('Too many requests. Wait a moment and try again.');
    if (response.status === 400) return { code: 'NoRoute' };
    if (!response.ok) throw Error('The map service is busy. Please try again later.');
    return await response.json();
  } catch (e) {
    if (signal?.aborted) throw e;
    if (e instanceof TypeError || e.name === 'AbortError')
      throw Error('Could not reach the map service. Check your connection and try again.');
    throw e;
  } finally {
    clearTimeout(timeout);
    signal?.removeEventListener('abort', abort);
  }
}

// No remote autocomplete. Only an explicit search sends a query.
const cache = new Map();
const next = new Map();
async function throttle(service, signal) {
  const now = Date.now();
  const at = Math.max(next.get(service) || 0, now);
  next.set(service, at + 1100);
  if (at > now) await new Promise((resolve) => setTimeout(resolve, at - now));
  signal?.throwIfAborted();
}

export async function search(query, signal) {
  const key = query.trim().toLowerCase();
  if (key.length < 2) return [];
  if (cache.has(key)) return cache.get(key);
  const params = new URLSearchParams({
    q: query.trim(),
    format: 'jsonv2',
    limit: '6',
    'accept-language': 'en',
  });
  await throttle('search', signal);
  const data = await getJSON(services.search + '?' + params, signal);
  const matches = Array.isArray(data)
    ? data
        .map((d) => {
          const [name, ...parts] = d.display_name.split(', ');
          return point(name, +d.lat, +d.lon, parts.slice(-3).join(', '));
        })
        .filter(Boolean)
    : [];
  if (cache.size >= 80) cache.clear();
  cache.set(key, matches);
  return matches;
}

export function instruction(step) {
  const { type, modifier, exit } = step.maneuver;
  const road = step.name || step.ref || '';
  const side = (modifier || '').replace('uturn', 'around');
  if (type === 'arrive') return 'Arrive at your destination';
  if (type === 'depart') return 'Start' + (road ? ' on ' + road : ' driving');
  if (type === 'rotary' || type === 'roundabout')
    return (
      'At the roundabout, ' +
      (exit ? 'take exit ' + exit : 'continue') +
      (road ? ' onto ' + road : '')
    );
  let action =
    {
      'new name': 'Continue',
      merge: 'Merge',
      'on ramp': 'Take the ramp',
      'off ramp': 'Take the exit',
      fork: 'Keep',
      'exit roundabout': 'Exit the roundabout',
      'end of road': 'At the end of the road, turn',
      continue: 'Continue',
    }[type] || 'Turn';
  if (modifier === 'uturn') action = 'Make a U-turn';
  else if (modifier === 'straight') action = 'Continue straight';
  else if (side && type !== 'new name') action += ' ' + side;
  return action + (road ? ' onto ' + road : '');
}

export function parseRoutes(body) {
  if (body.code !== 'Ok' || !body.routes?.length)
    throw Error('No driving route found. Try points closer to a road or on the same landmass.');
  return body.routes
    .map((route) => {
      const steps = [];
      const roads = new Map();
      for (const [i, leg] of route.legs.entries()) {
        for (const step of leg.steps) {
          const ref = (step.ref || step.name || '').split(';')[0].trim();
          if (ref) roads.set(ref, (roads.get(ref) || 0) + step.distance);
          const { type, modifier, location } = step.maneuver;
          steps.push({
            text:
              type === 'arrive' && i < route.legs.length - 1
                ? 'Arrive at stop ' + (i + 1)
                : instruction(step),
            turn: modifier || type,
            at: [location[1], location[0]],
            metres: step.distance,
          });
        }
      }
      const via = [...roads]
        .sort((a, b) => b[1] - a[1])
        .slice(0, 2)
        .map(([name]) => name.replace(/^NH(\d)/, 'NH $1'))
        .join(' & ');
      const line = route.geometry.coordinates.map(([x, y]) => [y, x]);
      if (line.length < 2 || !Number.isFinite(route.duration) || !Number.isFinite(route.distance))
        throw Error('Incomplete route. Try different endpoints.');
      return {
        seconds: route.duration,
        metres: route.distance,
        via: via || 'Local roads',
        line,
        steps,
      };
    })
    .sort((a, b) => a.seconds - b.seconds);
}

export async function drive(places, signal) {
  checkTrip(places);
  const coords = places.map((p) => p.lng.toFixed(6) + ',' + p.lat.toFixed(6)).join(';');
  const params = new URLSearchParams({
    alternatives: String(places.length === 2),
    steps: 'true',
    overview: 'full',
    geometries: 'geojson',
    radiuses: places.map(() => 3000).join(';'),
  });
  await throttle('route', signal);
  return parseRoutes(await getJSON(services.route + coords + '?' + params, signal));
}

export function googleDirections(places) {
  checkTrip(places);
  const coords = places.map((p) => p.lat.toFixed(6) + ',' + p.lng.toFixed(6));
  const url = new URL('https://www.google.com/maps/dir/');
  url.search = new URLSearchParams({
    api: '1',
    origin: coords[0],
    destination: coords.at(-1),
    travelmode: 'driving',
  });
  if (coords.length > 2) url.searchParams.set('waypoints', coords.slice(1, -1).join('|'));
  return url.href;
}
