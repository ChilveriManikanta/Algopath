// Only a short, user-initiated watch. A later, coarser fix must not displace
// a better one. Accuracy is a device estimate, independent of decimal places.
export const ROAD_LIMIT = 150;
const TARGET_ACCURACY = 20;
const FRESH_MS = 15000;

export function validCoords(lat, lng) {
  return (
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    Math.abs(lat) <= 85.05112878 &&
    Math.abs(lng) <= 180
  );
}

export function formatCoords({ lat, lng }) {
  return `${lat.toFixed(6)}, ${lng.toFixed(6)}`;
}

export function deviceFix(geo, { signal, onReading, timeoutMs = 12000 } = {}) {
  return new Promise((resolve, reject) => {
    if (!geo) return reject(Error('Location unavailable. Choose a point on the map.'));
    if (signal?.aborted) return reject(signal.reason);
    let best,
      id,
      settled = false;
    const abort = () => finish(signal.reason ?? new DOMException('Cancelled', 'AbortError'));
    const timer = setTimeout(() => finish(), timeoutMs);
    function finish(error) {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      signal?.removeEventListener('abort', abort);
      if (id !== undefined) geo.clearWatch(id);
      if (error) reject(error);
      else if (best && Date.now() - best.timestamp <= FRESH_MS) resolve(best);
      else reject(Error('No fresh location reading. Try again or pick a point on the map.'));
    }
    function update({ coords, timestamp }) {
      if (
        settled ||
        !coords ||
        !Number.isFinite(timestamp) ||
        Math.abs(Date.now() - timestamp) > FRESH_MS
      )
        return;
      const { latitude: lat, longitude: lng, accuracy } = coords;
      if (!validCoords(lat, lng) || !Number.isFinite(accuracy) || accuracy <= 0) return;
      if (best && best.accuracy < accuracy && Date.now() - best.timestamp <= FRESH_MS) return;
      best = { lat, lng, accuracy, timestamp };
      onReading?.(best);
      if (accuracy <= TARGET_ACCURACY) finish();
    }
    signal?.addEventListener('abort', abort, { once: true });
    try {
      id = geo.watchPosition(
        update,
        (error) => {
          if (error.code === 1)
            finish(Error('Location permission denied. Allow access or pick a point on the map.'));
          else if (error.code === 3) finish();
          // A temporary POSITION_UNAVAILABLE may be followed by a valid fix.
        },
        { enableHighAccuracy: true, maximumAge: 0, timeout: timeoutMs },
      );
      if (settled) geo.clearWatch(id);
    } catch {
      finish(Error('Location unavailable. Allow access or pick a point on the map.'));
    }
  });
}

// Great-circle separation, in metres. Never infer a walkable path from this.
export function separation(a, b) {
  const rad = Math.PI / 180;
  const dLat = (b.lat - a.lat) * rad,
    dLng = (b.lng - a.lng) * rad;
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLng / 2) ** 2;
  return 12742000 * Math.asin(Math.min(1, Math.sqrt(h)));
}

export function roadMatches(places, waypoints) {
  if (!Array.isArray(waypoints) || waypoints.length !== places.length)
    throw Error('Missing road matches. Try the route again.');
  const matches = places.map((p, i) => {
    const waypoint = waypoints[i];
    if (!Array.isArray(waypoint?.location)) throw Error('Invalid road match. Try the route again.');
    const [lng, lat] = waypoint.location;
    if (!validCoords(lat, lng)) throw Error('Invalid road match. Try the route again.');
    const metres = separation(p, { lat, lng });
    if (metres > ROAD_LIMIT || waypoint.distance > ROAD_LIMIT) {
      throw Error(
        `No driving road within ${ROAD_LIMIT} m of ${p.name}. Refine the pin near an entrance.`,
      );
    }
    return { lat, lng, metres, road: waypoint.name || '' };
  });
  if (matches.some((p, i) => i > 0 && separation(p, matches[i - 1]) < 1))
    throw Error('Two stops match the same road point. Move one of the pins.');
  return matches;
}
