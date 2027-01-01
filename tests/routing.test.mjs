import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  googleDirections,
  checkTrip,
  coordinates,
  distance,
  drive,
  duration,
  instruction,
  parseRoutes,
  point,
  readTrip,
  search,
  searchPlace,
} from '../web/routing.mjs';
import { safe } from '../web/ui.mjs';

import { deviceFix, roadMatches, separation } from '../web/location.mjs';

function waypoint(p) {
  return { location: [p.lng, p.lat], distance: 0 };
}
const a = point('Hyderabad', 17.385, 78.4867);
const b = point('Chennai', 13.0827, 80.2707);
const stop = point('Vijayawada', 16.52, 80.62);
const leg = {
  steps: [
    {
      distance: 100,
      ref: 'NH16',
      name: '',
      maneuver: { location: [78.48, 17.38], type: 'depart' },
    },
    { distance: 0, maneuver: { location: [80.27, 13.08], type: 'arrive' } },
  ],
};
const route = {
  duration: 1000,
  distance: 8500,
  geometry: {
    coordinates: [
      [78.48, 17.38],
      [80.27, 13.08],
    ],
  },
  legs: [leg],
};

test('places and share links reject malformed, missing and out-of-range inputs', () => {
  assert.equal(coordinates('99,23'), null);
  assert.equal(coordinates('0,181'), null);
  assert.equal(coordinates('13,80 extra'), null);
  assert.equal(coordinates('-13.25, 80.1').lat, -13.25);
  for (const raw of ['bad', '{}', '{"places":[{},{}]}', JSON.stringify({ places: [a, a] })]) {
    assert.equal(readTrip(raw), null);
  }
  assert.throws(() => checkTrip([a, null, b]));
  assert.throws(() => checkTrip([a, b, a, b, a, b]));
  checkTrip([a, b, a]);
  assert.deepEqual(readTrip(JSON.stringify({ places: [a, b], option: 1 })), {
    places: [a, b],
    option: 1,
  });
  assert.equal(safe('<img src=x>'), '&lt;img src=x&gt;');
});

test('OSRM results are ordered by duration, georeferenced and include stop markers', () => {
  const [fast, slow] = parseRoutes({
    code: 'Ok',
    routes: [route, { ...route, duration: 600, legs: [leg, leg] }],
  });
  assert.equal(fast.seconds, 600);
  assert.equal(slow.metres, 8500);
  assert.deepEqual(fast.line[0], [17.38, 78.48]);
  assert.deepEqual(fast.steps[1].at, [13.08, 80.27]);
  assert.equal(fast.steps[1].text, 'Arrive at stop 1');
  assert.equal(fast.via, 'NH 16');
  assert.equal(fast.steps.at(-1).text, 'Arrive at your destination');
  assert.match(instruction({ maneuver: { type: 'roundabout', exit: 3 } }), /exit 3/);
});
test('unroutable and invalid responses are reported', () => {
  assert.throws(() => parseRoutes({ code: 'NoRoute' }), /No driving route/);
  assert.throws(() => parseRoutes({ code: 'Ok', routes: [] }), /No driving route/);
  assert.throws(
    () => parseRoutes({ code: 'Ok', routes: [{ ...route, duration: null }] }),
    /Incomplete route/,
  );
});
test('multi-stop requests preserve longitude first and disable alternatives', async (t) => {
  t.mock.method(globalThis, 'fetch', async (url) => {
    const query = new URL(url);
    assert.ok(
      query.pathname.endsWith('78.486700,17.385000;80.620000,16.520000;80.270700,13.082700'),
    );
    assert.equal(query.searchParams.get('alternatives'), 'false');
    assert.equal(query.searchParams.get('radiuses'), '150;150;150');
    assert.equal(query.searchParams.get('overview'), 'full');
    const waypoints = [a, stop, b].map(waypoint);
    const geometry = { coordinates: waypoints.map((w) => w.location) };
    return Response.json({ code: 'Ok', waypoints, routes: [{ ...route, geometry }] });
  });
  assert.equal((await drive([a, stop, b]))[0].seconds, 1000);
});
test('manual place search encodes queries and caches repeat lookups', async (t) => {
  const call = t.mock.method(globalThis, 'fetch', async (url) => {
    assert.equal(new URL(url).searchParams.get('q'), 'A & B');
    assert.equal(new URL(url).searchParams.get('addressdetails'), '1');
    return Response.json([{ display_name: 'A, B', lat: '12.2', lon: '78.5' }]);
  });
  assert.deepEqual(await search('A & B'), [point('A', 12.2, 78.5, 'B')]);
  await search('a & b');
  assert.equal(call.mock.callCount(), 1);
});
test('example geometry, summaries and time units', () => {
  const routes = JSON.parse(readFileSync(new URL('../web/example.json', import.meta.url)));
  assert.equal(distance(routes[0].metres), '623 km');
  assert.equal(duration(routes[0].seconds), '7 hr 56 min');
  assert.equal(duration(3599), '1 hr');
  assert.equal(distance(85), '85 m');
  for (const r of routes) {
    assert.ok(r.steps.length > 10 && r.line.length > 7000);
    assert.equal(r.matches.length, 2);
    for (const [i, p] of [a, b].entries()) {
      const m = r.matches[i];
      assert.deepEqual(i ? r.line.at(-1) : r.line[0], [m.lat, m.lng]);
      assert.ok(separation(p, m) < 15);
      assert.equal(m.metres, separation(p, m));
    }
  }
});
test('Google Maps link keeps the travel order and sends no place labels', () => {
  const url = new URL(googleDirections([a, stop, b]));
  assert.equal(url.origin, 'https://www.google.com');
  assert.equal(url.searchParams.get('origin'), '17.385000,78.486700');
  assert.equal(url.searchParams.get('destination'), '13.082700,80.270700');
  assert.equal(url.searchParams.get('waypoints'), '16.520000,80.620000');
  assert.equal(url.searchParams.get('travelmode'), 'driving');
  assert.ok(!url.href.includes(a.name));
  assert.ok(!new URL(googleDirections([a, b])).searchParams.has('waypoints'));
});

test('coordinates keep full precision through saved trips and stay local', async (t) => {
  const fetch = t.mock.method(globalThis, 'fetch', () => assert.fail('Unexpected network request'));
  const text = '+17.12345678, 78.12345678';
  const pin = coordinates(text);
  assert.equal(pin.name, '17.123457, 78.123457');
  assert.equal(pin.lat, 17.12345678);
  assert.equal(pin.lng, 78.12345678);
  assert.deepEqual(readTrip(JSON.stringify({ places: [a, pin] })).places[1], pin);
  assert.deepEqual(await search(text), [pin]);
  await assert.rejects(search('92.12, 78.2'), /latitude/);
  assert.equal(fetch.mock.callCount(), 0);
});

test('geocoding distinguishes similar names and filters missing locations', () => {
  const result = {
    lat: '17.3849981',
    lon: '78.4877',
    name: 'Library',
    address: {
      house_number: '7',
      road: 'Main Road',
      suburb: 'Koti',
      city: 'Hyderabad',
      postcode: '500095',
      country: 'India',
    },
  };
  assert.deepEqual(
    searchPlace(result),
    point('Library', 17.3849981, 78.4877, '7 Main Road, Koti, Hyderabad, 500095, India'),
  );
  for (const lat of [null, undefined, '', '  ', '123', 'NaN'])
    assert.equal(searchPlace({ ...result, lat }), null);
  assert.equal(searchPlace({ ...result, lon: null }), null);
});

test('each stop must be on a road within 150 m, even with misleading service distances', () => {
  const places = [a, stop, b];
  const atDistance = (metres) => ({ ...stop, lat: stop.lat + metres / 111195 });
  const matches = roadMatches(places, [waypoint(a), waypoint(atDistance(149)), waypoint(b)]);
  assert.equal(Math.round(matches[1].metres), 149);
  for (const bad of [
    waypoint(atDistance(151)),
    { ...waypoint(stop), distance: 151 },
    { location: [stop.lat, stop.lng] },
  ])
    assert.throws(
      () => roadMatches(places, [waypoint(a), bad, waypoint(b)]),
      /150 m of Vijayawada/,
    );
  assert.throws(() => roadMatches(places, []), /Missing/);
  for (const bad of [null, { location: {} }, { location: [NaN, 0] }, { location: [10, 91] }])
    assert.throws(() => roadMatches([a, b], [bad, waypoint(b)]), /Invalid road match/);
  assert.throws(
    () => roadMatches([a, { ...a, lat: a.lat + 0.0001 }], [waypoint(a), waypoint(a)]),
    /same road point/,
  );
});

test('inconsistent or invalid route geometry cannot override the selected road points', () => {
  const body = { code: 'Ok', waypoints: [waypoint(a), waypoint(b)], routes: [route] };
  assert.throws(() => parseRoutes(body, [a, b]), /endpoints disagree/);
  const invalid = {
    ...route,
    geometry: {
      coordinates: [
        [180, 90],
        [180, 91],
      ],
    },
  };
  assert.throws(() => parseRoutes({ ...body, routes: [invalid] }, [a, b]), /Invalid road geometry/);
});

test('missing road segment explains how to refine a pin', async (t) => {
  t.mock.method(globalThis, 'fetch', async () =>
    Response.json({ code: 'NoSegment' }, { status: 400 }),
  );
  await assert.rejects(drive([a, b]), /150 m.*Refine/);
});

function geolocation() {
  return {
    cleared: [],
    watchPosition(success, error, options) {
      this.read = (accuracy, lat = 17.4, timestamp = Date.now()) =>
        success({ coords: { latitude: lat, longitude: 78.4, accuracy }, timestamp });
      this.fail = (code) => error({ code });
      this.options = options;
      return 0;
    },
    clearWatch(id) {
      this.cleared.push(id);
    },
  };
}

test('device location takes fresh, improving fixes and stops on a precise fix', async () => {
  const geo = geolocation();
  const readings = [];
  const result = deviceFix(geo, { onReading: (p) => readings.push(p.accuracy) });
  assert.deepEqual(geo.options, { enableHighAccuracy: true, maximumAge: 0, timeout: 12000 });
  geo.read(1, 17, Date.now() - 60000);
  geo.read(3, 99);
  geo.read(NaN);
  geo.read(0);
  geo.fail(2);
  geo.read(180);
  geo.read(32);
  geo.read(60);
  geo.read(12, 17.38682);
  geo.read(2);
  assert.deepEqual(readings, [180, 32, 12]);
  assert.equal((await result).lat, 17.38682);
  assert.deepEqual(geo.cleared, [0]);
});

test('timeout returns the best estimate or requests manual selection', async () => {
  const geo = geolocation();
  const first = deviceFix(geo);
  geo.read(56);
  geo.read(120);
  geo.fail(3);
  assert.equal((await first).accuracy, 56);
  await assert.rejects(deviceFix(geo, { timeoutMs: 5 }), /No fresh location/);
  assert.deepEqual(geo.cleared, [0, 0]);
});
test('denied and cancelled watches release the device and ignore later fixes', async () => {
  const geo = geolocation();
  const first = deviceFix(geo);
  geo.read(105);
  geo.fail(1);
  await assert.rejects(first, /permission denied/);
  const controller = new AbortController();
  const next = deviceFix(geo, {
    signal: controller.signal,
    onReading: () => assert.fail('Late fix'),
  });
  controller.abort();
  geo.read(6);
  await assert.rejects(next, { name: 'AbortError' });
  await assert.rejects(deviceFix(geo, { signal: controller.signal }), { name: 'AbortError' });
  await assert.rejects(deviceFix(null), /unavailable/);
  assert.deepEqual(geo.cleared, [0, 0]);
});
