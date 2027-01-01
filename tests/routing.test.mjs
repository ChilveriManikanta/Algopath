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
} from '../web/routing.mjs';
import { safe } from '../web/ui.mjs';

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
    assert.equal(query.searchParams.get('radiuses'), '3000;3000;3000');
    return Response.json({ code: 'Ok', routes: [route] });
  });
  assert.equal((await drive([a, stop, b]))[0].seconds, 1000);
});
test('manual place search encodes queries and caches repeat lookups', async (t) => {
  const call = t.mock.method(globalThis, 'fetch', async (url) => {
    assert.equal(new URL(url).searchParams.get('q'), 'A & B');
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
    assert.ok(r.steps.length > 10 && r.line.length > 100);
    assert.ok(Math.abs(r.line[0][0] - a.lat) < 0.01);
    assert.ok(Math.abs(r.line.at(-1)[1] - b.lng) < 0.01);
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
