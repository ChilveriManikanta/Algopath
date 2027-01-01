import { $, safe, icon } from './ui.mjs';
import { services, duration, mapPoint } from './routing.mjs';
import { formatCoords, separation, validCoords } from './location.mjs';

// Delta-encoded longitude/latitude in thousandths of a degree.
function decode(line) {
  let value = 0,
    shift = 0,
    i = 0;
  const coords = [0, 0],
    points = [];
  for (const ch of line) {
    const k = ch.charCodeAt(0) - 63;
    value |= (k & 31) << shift;
    if (k >= 32) {
      shift += 5;
      continue;
    }
    coords[i] += (value >>> 1) ^ -(value & 1);
    if (i) points.push(L.latLng(coords[1] / 1000, coords[0] / 1000));
    i ^= 1;
    shift = value = 0;
  }
  return points;
}

function regionalMap(map, data, cities) {
  const pane = map.createPane('atlas');
  pane.style.zIndex = 150;
  const canvas = L.DomUtil.create('canvas', '', pane);
  const atlas = {};
  for (const key in data) atlas[key] = data[key].map(decode);
  const states = [
    [18.14, 78.4, 'TELANGANA'],
    [15.04, 78.89, 'ANDHRA PRADESH'],
    [15.5, 75.63, 'KARNATAKA'],
    [11.58, 78.28, 'TAMIL NADU'],
    [18.8, 75.4, 'MAHARASHTRA'],
    [14.95, 81.6, 'Bay of Bengal'],
    [16, 71, 'Arabian Sea'],
  ];
  let hidden = [],
    roads = [];
  function draw() {
    if (
      map.getZoom() > 10 ||
      !map.getBounds().intersects([
        [7, 69],
        [23.75, 89.85],
      ])
    )
      return;
    const s = map.getSize(),
      pad = L.point(190, 190);
    const top = map.containerPointToLayerPoint(pad.multiplyBy(-1));
    L.DomUtil.setPosition(canvas, top);
    const w = s.x + 380,
      h = s.y + 380,
      dpi = Math.min(devicePixelRatio, 2);
    canvas.width = w * dpi;
    canvas.height = h * dpi;
    canvas.style.width = w + 'px';
    canvas.style.height = h + 'px';
    const c = canvas.getContext('2d');
    c.scale(dpi, dpi);
    c.fillStyle = '#b8ddf6';
    c.fillRect(0, 0, w, h);
    const zoom = map.getZoom(),
      origin = map.getPixelOrigin().add(top);
    function project(ll) {
      return map.project(ll, zoom).subtract(origin);
    }
    function shapes(key, fill, stroke, weight = 1, dash = []) {
      c.beginPath();
      for (const path of atlas[key]) {
        path.forEach((p, i) => {
          const { x, y } = project(p);
          if (i) c.lineTo(x, y);
          else c.moveTo(x, y);
        });
      }
      if (fill) {
        c.fillStyle = fill;
        c.fill('evenodd');
      }
      if (stroke) {
        c.setLineDash(dash);
        c.lineWidth = weight;
        c.strokeStyle = stroke;
        c.stroke();
      }
    }
    shapes('land', '#f5f4eb', '#9eccdf');
    c.save();
    c.clip('evenodd');
    shapes('hills', '#d9ebce');
    shapes('ridges', '#c0dfb8');
    shapes('urban_areas', '#e7e6e1');
    shapes('borders', null, '#bcb6ca', 1.3, [5, 3]);
    shapes('rivers', null, '#a1d3ee', 1.7);
    shapes('lakes', '#a7d8f2');
    shapes('roads', null, '#e0dcd1', 2.8);
    shapes('roads', null, '#fffefa', 1.7);
    shapes('highways', null, '#e8c997', 3);
    shapes('highways', null, '#ffefc8', 1.8);
    c.restore();
    const boxes = [];
    // Reserve a narrow corridor around each route before drawing labels.
    const corridors = [];
    for (const line of roads) {
      let last;
      for (const coord of line) {
        const pt = project(coord);
        if (last && last.distanceTo(pt) < 8) continue;
        if (pt.x >= 0 && pt.x < w && pt.y >= 0 && pt.y < h) corridors.push(pt);
        last = pt;
      }
    }
    const crosses = ([x, y, w, h]) =>
      corridors.some((p) => p.x > x - 5 && p.x < x + w + 5 && p.y > y - 5 && p.y < y + h + 5);
    const intersects = ([x, y, w, h]) =>
      boxes.some(([a, b, u, v]) => x < a + u && x + w > a && y < b + v && y + h > b);
    for (const p of hidden) {
      const { x, y } = project(p);
      boxes.push([x - 25, y - 21, 50, 42]);
    }
    c.textBaseline = 'middle';
    c.textAlign = 'center';
    c.lineJoin = 'round';
    if (zoom > 5.8)
      for (const [lat, lng, label] of states) {
        const { x, y } = project([lat, lng]);
        const sea = label.includes('of') || label.includes('Sea');
        c.font = sea ? 'italic 16px Georgia' : '700 12px "DM Sans", sans-serif';
        c.letterSpacing = sea ? '2px' : '2.4px';
        const width = c.measureText(label).width;
        const box = [x - width / 2 - 6, y - 11, width + 12, 22];
        if (intersects(box) || crosses(box)) continue;
        c.fillStyle = sea ? '#528eb5' : '#908b97';
        c.fillText(label, x, y);
        boxes.push(box);
      }
    c.letterSpacing = '0px';
    for (const [name, [, lat, lng, pop]] of Object.entries(cities)) {
      const { x, y } = project([lat, lng]);
      if (
        x < 0 ||
        y < 0 ||
        x > w ||
        y > h ||
        (zoom < 5.5 && pop < 1000) ||
        (zoom < 6.6 && pop < 230)
      )
        continue;
      const large = pop > 850;
      c.font = large ? '650 15px "DM Sans",sans-serif' : '500 13px "DM Sans",sans-serif';
      const width = c.measureText(name).width;
      const positions = [
        [x, y + 14],
        [x - width / 2 - 13, y],
        [x + width / 2 + 13, y],
        [x, y - 14],
      ];
      const pos = positions.find(([u, v]) => {
        const rect = [u - width / 2 - 5, v - 10, width + 10, 20];
        return !intersects(rect) && !crosses(rect);
      });
      if (!pos || intersects([x - 4, y - 4, 8, 8])) continue;
      const [u, v] = pos;
      boxes.push([u - width / 2 - 7, v - 12, width + 14, 24], [x - 6, y - 6, 12, 12]);
      c.beginPath();
      c.arc(x, y, large ? 3 : 2, 0, Math.PI * 2);
      c.fillStyle = '#72767c';
      c.strokeStyle = 'white';
      c.lineWidth = 2;
      c.stroke();
      c.fill();
      c.strokeStyle = '#ffffffeb';
      c.lineWidth = 3.5;
      c.strokeText(name, u, v);
      c.fillStyle = large ? '#394356' : '#616778';
      c.fillText(name, u, v);
    }
  }
  map.on('moveend resize', draw);
  document.fonts.ready.then(draw);
  return (points, lines = []) => {
    hidden = points;
    roads = lines;
    draw();
  };
}

export function setupMap(atlas, cities, choose, pick) {
  const map = L.map('map', {
    zoomControl: false,
    attributionControl: false,
    zoomSnap: 0.1,
    scrollWheelZoom: true,
    worldCopyJump: true,
    minZoom: 2,
    maxZoom: 19,
    zoomAnimation: false,
  }).setView([15.3, 79.4], 7);
  const vectors = regionalMap(map, atlas, cities);
  const osm = L.tileLayer(services.tiles, {
    maxZoom: 19,
    updateWhenIdle: true,
    referrerPolicy: 'strict-origin-when-cross-origin',
  });
  const credits = L.control.attribution({ prefix: false }).addTo(map);
  credits.addAttribution(
    '<a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">© OpenStreetMap contributors</a>',
  );
  const source =
    '<a href="https://www.naturalearthdata.com/" target="_blank" rel="noopener">Natural Earth</a> · <a href="https://github.com/tilezen/joerd/blob/master/docs/attribution.md" target="_blank" rel="noopener">Mapzen</a>';
  const bounds = L.latLngBounds([
    [7.1, 69.15],
    [23.7, 89.8],
  ]);
  let wantStreet = true,
    graphView = false,
    mode,
    lastFit,
    select = -1;
  const overlays = L.layerGroup().addTo(map);
  let step, original, accuracyRing, previousView;
  function layers() {
    const forced = select >= 0 || map.getZoom() > 9.4 || !bounds.contains(map.getBounds());
    const use = forced || (!graphView && wantStreet);
    $('#layers').disabled = forced;
    $('#layers').setAttribute('aria-label', use && !forced ? 'Regional map' : 'Street map');
    $('#layers').title = forced
      ? 'Fit a route in southern India to use the regional atlas'
      : 'Change map style';
    $('#layers').setAttribute('aria-pressed', String(use));
    $('#layers span').textContent = use ? (forced ? 'Street map' : 'Regional map') : 'Street map';
    if (mode === use) return;
    map.getPane('atlas').style.display = use ? 'none' : 'block';
    mode = use;
    $('#map-status').hidden = true;
    if (use) {
      osm.addTo(map);
      credits.removeAttribution(source);
    } else {
      osm.remove();
      credits.addAttribution(source);
    }
  }
  osm.on('tileerror', () => {
    if (!mode) return;
    $('#map-status').textContent = 'Some street tiles are unavailable. Check your connection.';
    $('#map-status').hidden = false;
  });
  osm.on('load', () => {
    if (![...document.querySelectorAll('#map img.leaflet-tile')].some((t) => !t.naturalWidth))
      $('#map-status').hidden = true;
  });
  $('#layers').onclick = () => {
    if (graphView) graphView = false;
    wantStreet = !mode;
    layers();
  };
  map.on('moveend', layers);
  L.control.scale({ imperial: false, maxWidth: 96 }).addTo(map);
  $('#plus').onclick = () => map.zoomIn();
  $('#minus').onclick = () => map.zoomOut();
  $('#expand').onclick = () => {
    const full = document.body.classList.toggle('expanded');
    const name = full ? 'Restore layout' : 'Expand map';
    $('#expand').innerHTML = icon(full ? 'shrink' : 'expand');
    $('#expand').title = name;
    $('#expand').setAttribute('aria-label', name);
    map.invalidateSize({ animate: false });
    if (select < 0 && lastFit) fit();
  };
  new ResizeObserver(() => map.invalidateSize({ animate: false })).observe($('#map'));
  function stopPicking(restore = true) {
    if (select < 0) return;
    select = -1;
    accuracyRing?.remove();
    accuracyRing = undefined;
    $('#pick').hidden = true;
    $('.map-shell').classList.remove('adjusting');
    if (restore) map.setView(previousView.center, previousView.zoom, { animate: false });
    overlays.addTo(map);
    original = undefined;
    layers();
  }
  function pinPosition() {
    const ll = map.getCenter().wrap();
    // Zooming alone must not quantize a selected address or a device fix.
    return original && separation(original, ll) < 0.01 ? original : mapPoint(ll.lat, ll.lng);
  }
  function updateTarget() {
    if (select < 0) return;
    const target = pinPosition();
    const zoomed = map.getZoom() >= 16;
    $('#pin-coords').textContent = target ? formatCoords(target) : 'Outside map limits';
    const radius = target?.accuracy ? 'Device radius ≈ ' + Math.ceil(target.accuracy) + ' m' : '';
    $('#pin-hint').textContent = zoomed
      ? radius || 'Drag the map or tap an entrance.'
      : radius
        ? radius + ' · Zoom in to check the pin.'
        : 'Tap a street or zoom in to place the pin.';
    $('#confirm-pin').disabled = !target || !zoomed;
    $('#zoom-pin').hidden = zoomed;
    $('#confirm-pin').hidden = !zoomed;
  }
  function startPicking(i, label, initial) {
    stopPicking();
    previousView = { center: map.getCenter(), zoom: map.getZoom() };
    select = i;
    original = initial;
    overlays.remove();
    step?.remove();
    $('.map-shell').classList.add('adjusting');
    map.invalidateSize({ animate: false });
    $('#pick').innerHTML =
      `<div><strong>Set ${safe(label)}</strong><span id="pin-coords"></span><small id="pin-hint"></small></div>
      <div class="pin-actions"><button id="cancel-pin">Cancel</button>
      <button id="zoom-pin">Zoom in</button><button id="confirm-pin">Use pin</button></div>`;
    $('#pick').hidden = false;
    $('#cancel-pin').onclick = () => stopPicking();
    $('#zoom-pin').onclick = () => map.setZoom(17, { animate: false });
    $('#confirm-pin').onclick = () => {
      const slot = select,
        target = pinPosition();
      if (!target || map.getZoom() < 16 || slot < 0) return;
      stopPicking(false);
      pick(slot, target);
    };
    if (initial) {
      if (initial.accuracy) {
        accuracyRing = L.circle(initial, {
          radius: initial.accuracy,
          color: '#2455e6',
          weight: 1.7,
          fillOpacity: 0.12,
          interactive: false,
        }).addTo(map);
        // Keep the exact fix at the centre, even for a broad accuracy circle.
        const zoom = map.getBoundsZoom(accuracyRing.getBounds(), false, [80, 150]);
        map.setView(initial, Math.min(18, zoom), { animate: false });
      } else map.setView(initial, 17, { animate: false });
    }
    layers();
    updateTarget();
    $('.map-shell').scrollIntoView({ block: 'center' });
    $('#map').focus({ preventScroll: true });
  }
  map.on('move', updateTarget);
  map.on('click', (e) => {
    if (select < 0) return;
    const ll = e.latlng.wrap();
    if (validCoords(ll.lat, ll.lng))
      map.setView(ll, Math.max(map.getZoom(), 17), { animate: false });
  });
  function marker(at, html, cls, action, title, offset = 0) {
    const item = L.marker(at, {
      icon: L.divIcon({ className: 'map-item ' + cls, html, iconSize: [0, 0], iconAnchor: [0, 0] }),
      interactive: !!action,
      keyboard: !!action,
      bubblingMouseEvents: false,
      title,
      zIndexOffset: offset,
    });
    if (action) {
      item.on('click', action);
      item.on('keydown', (e) => {
        if (e.originalEvent.key === 'Enter' || e.originalEvent.key === ' ') {
          L.DomEvent.stop(e.originalEvent);
          action();
        }
      });
    }
    return item.addTo(overlays);
  }
  function pin(p, i, n) {
    const limit = map.getSize().x < 600 ? 12 : 21;
    const label = p.name.length > limit ? p.name.slice(0, limit - 1) + '…' : p.name;
    const end = i === n - 1;
    const mid = i > 0 && !end;
    const dot = end
      ? '<span class="end-pin"></span>'
      : `<span class="origin">${mid ? i : ''}</span>`;
    marker(
      p,
      dot + `<b>${safe(label)}</b>`,
      'endpoint ' + (end ? 'end' : mid ? 'mid' : 'start'),
      null,
      p.name,
      1000,
    );
  }
  function fit() {
    if (!lastFit) return;
    step?.remove();
    const small = map.getSize().x < 630,
      h = map.getSize().y;
    const py = Math.min(h * 0.19, small ? 58 : 94);
    const narrow = map.getSize().x < 590;
    map.fitBounds(lastFit, {
      paddingTopLeft: [narrow ? 62 : 105, py + 12],
      paddingBottomRight: [narrow ? 92 : 105, py],
      maxZoom: 15,
      animate: false,
    });
    layers();
  }
  $('#fit').onclick = fit;
  function reset(points, labels, refit, lines) {
    overlays.clearLayers();
    step?.remove();
    stopPicking();
    if (points.length) lastFit = L.latLngBounds(points);
    if (refit) fit();
    vectors(labels, lines);
  }
  function roads(places, routes, current, refit = true) {
    graphView = false;
    const lines = routes.map((r) => r.line);
    const active = places.filter(Boolean);
    reset([...active, ...lines.flat()], active, refit, lines);
    layers();
    const order = routes.map((_, i) => i).sort((a, b) => (a === current) - (b === current));
    for (const i of order) {
      const on = i === current,
        weight = on ? 6 : 5,
        line = lines[i];
      const base = { smoothFactor: 0.15, interactive: false, lineCap: 'round' };
      L.polyline(line, { ...base, color: '#fff', weight: weight + 5, opacity: 0.96 }).addTo(
        overlays,
      );
      L.polyline(line, { ...base, color: on ? '#1543c8' : '#788bb7', weight: weight + 2 }).addTo(
        overlays,
      );
      L.polyline(line, { ...base, color: on ? '#3065ff' : '#a2b2d3', weight }).addTo(overlays);
      L.polyline(line, { weight: 18, opacity: 0, bubblingMouseEvents: false })
        .on('click', (e) => (select < 0 ? choose(i) : map.fire('click', { latlng: e.latlng })))
        .addTo(overlays);
    }
    const anchors = [];
    for (const i of order) {
      const line = lines[i];
      if (routes.length > 2 && i !== current && map.getSize().x < 500) continue;
      const mid = line[Math.floor((line.length - 1) * 0.5)];
      const pos = map.latLngToContainerPoint(mid);
      const flip = lines.length > 1 && mid[1] < map.getCenter().lng;
      const space = map.getSize().x < 500 ? 93 : 139;
      const align =
        pos.x < space
          ? 'right'
          : pos.x > map.getSize().x - space
            ? 'left'
            : flip
              ? 'left'
              : 'right';
      const offset =
        anchors.filter((x) => Math.abs(x.x - pos.x) < 120 && Math.abs(x.y - pos.y) < 48).length *
        47;
      anchors.push(pos);
      marker(
        mid,
        `<span style="margin-top:${offset}px">${icon('car')}${duration(routes[i].seconds)}</span>`,
        `time-pin ${align} ${i === current ? 'chosen' : ''}`,
        () => choose(i),
        'Select route ' + (i + 1),
        500 + i,
      );
    }
    places.forEach((p, i) => {
      if (!p) return;
      const match = routes[current]?.matches?.[i];
      if (match && match.metres >= 1) {
        L.polyline([p, match], {
          weight: 3,
          color: '#4b556d',
          dashArray: '4 5',
          interactive: false,
        }).addTo(overlays);
        L.circleMarker(match, {
          radius: 4,
          weight: 2,
          color: '#fff',
          fillColor: '#2455e6',
          fillOpacity: 1,
          interactive: false,
        }).addTo(overlays);
      }
      if (p.accuracy)
        L.circle(p, {
          radius: p.accuracy,
          weight: 1,
          color: '#2455e6',
          fillOpacity: 0.1,
          interactive: false,
        }).addTo(overlays);
      pin(p, i, places.length);
    });
  }
  function graph(points, edges, path, refit = true, upto = path.length) {
    graphView = true;
    const segment = path.slice(0, upto);
    reset(Object.values(points), Object.values(points), refit);
    layers();
    for (const [a, b, cost] of edges) {
      const edge = L.polyline([points[a], points[b]], {
        color: '#8592a7',
        weight: 2,
        dashArray: '6 5',
      })
        .bindTooltip(`${safe(a)} – ${safe(b)} · ${cost} units`)
        .addTo(overlays);
      edge.on('click', () => edge.openTooltip());
    }
    const coords = segment.map((n) => points[n]);
    L.polyline(coords, { weight: 8, color: '#fff', interactive: false }).addTo(overlays);
    L.polyline(coords, { weight: 5, color: '#275bf1', interactive: false }).addTo(overlays);
    for (const [n, p] of Object.entries(points)) {
      if (n === path[0] || n === path.at(-1)) continue;
      marker(
        p,
        `<b>${safe(n)}</b>`,
        'node ' + (n === 'Vijayawada' ? 'north ' : '') + (segment.includes(n) ? 'visited' : ''),
        null,
        n,
      );
    }
    pin(points[path[0]], 0, 2);
    pin(points[path.at(-1)], 1, 2);
  }
  function inspect(p, match) {
    stopPicking();
    step?.remove();
    if (match) map.fitBounds([p, match], { padding: [65, 80], maxZoom: 19, animate: false });
    else map.setView(p, 17, { animate: false });
    $('.map-shell').scrollIntoView({ block: 'nearest' });
  }
  function focus(at) {
    stopPicking();
    step?.remove();
    map.setView(at, 16, { animate: false });
    step = L.circleMarker(at, {
      radius: 9,
      weight: 4,
      color: 'white',
      fillColor: '#1547df',
      fillOpacity: 1,
    }).addTo(map);
    $('.map-shell').scrollIntoView({ block: 'nearest' });
  }
  return { roads, graph, fit, focus, inspect, startPicking, stopPicking };
}
