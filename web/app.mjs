import { $, safe, icon, button } from './ui.mjs';
import {
  googleDirections,
  checkTrip,
  coordinates,
  point,
  search,
  drive,
  duration,
  distance,
  readTrip,
  same,
} from './routing.mjs';
import { deviceFix, formatCoords, ROAD_LIMIT } from './location.mjs';
import { setupMap } from './map.mjs';

document.querySelectorAll('[data-icon]').forEach((el) => (el.outerHTML = icon(el.dataset.icon)));
const form = $('#form'),
  results = $('#results'),
  modal = $('#modal'),
  body = $('#modal-body');
const files = ['cities', 'atlas', 'graph', 'example'];
async function data(name) {
  const res = await fetch('./' + name + '.json');
  if (!res.ok) throw Error('Missing map data');
  return res.json();
}
Promise.all(files.map(data))
  .then(init)
  .catch((err) => {
    console.error(err);
    results.innerHTML =
      '<p>The planner could not start. Reload the page to try again.</p><button class="primary">Reload</button>';
    $('#results button').onclick = () => location.reload();
  });

function init([cities, atlas, graph, example]) {
  const city = (name) => {
    const [state, lat, lng] = cities[name];
    return point(name, lat, lng, 'City centre · ' + state + ', India');
  };
  const local = Object.keys(cities).map(city);
  const graphPoints = Object.fromEntries(graph.nodes.map((n) => [n, city(n)]));
  const defaults = [city('Hyderabad'), city('Chennai')];
  const map = setupMap(atlas, cities, selectRoute, (i, p) => {
    setPlace(i, p);
    if (document.body.classList.contains('expanded')) $('#expand').click();
    form.scrollIntoView({ block: 'nearest' });
  });
  let places = [...defaults],
    paths = example,
    current = 0,
    sample = true,
    lab = false,
    dirty = false;
  let pending, lookup, toast, animation, locating;
  let pair = defaults.map((p) => p.name),
    algorithm = 'dijkstra';
  const key = 'algopath.saved.v1';
  let saves = [];
  try {
    const saved = JSON.parse(localStorage.getItem(key) || '[]');
    if (Array.isArray(saved)) saves = saved.map((t) => readTrip(JSON.stringify(t))).filter(Boolean);
  } catch {
    /* Storage may be disabled. Planning still works. */
  }
  function notify(message) {
    clearTimeout(toast);
    $('#toast').textContent = message;
    $('#toast').hidden = false;
    toast = setTimeout(() => ($('#toast').hidden = true), 3200);
  }
  function message(text = '') {
    $('#message').textContent = text;
  }
  function show(title, content) {
    $('#modal-title').textContent = title;
    body.innerHTML = content;
    modal.showModal();
  }
  $('#close').onclick = () => modal.close();
  modal.addEventListener('click', (e) => {
    if (e.target === modal) modal.close();
  });
  function closeMenu() {
    lookup?.abort();
    document.querySelectorAll('.choices').forEach((x) => x.remove());
    document
      .querySelectorAll('input[aria-expanded]')
      .forEach((input) => input.setAttribute('aria-expanded', 'false'));
  }
  document.addEventListener('pointerdown', (e) => {
    if (!e.target.closest('.place')) closeMenu();
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      closeMenu();
      if (modal.open) return;
      if (locating) return cancelLocate();
      if (!$('#pick').hidden) map.stopPicking();
      else if (document.body.classList.contains('expanded')) $('#expand').click();
    }
  });
  function label(i) {
    return i === 0 ? 'start' : i === places.length - 1 ? 'destination' : 'stop ' + i;
  }
  function fields(names, labMode = false) {
    return `<div class="fields">${names
      .map((name, i) => {
        const last = i === names.length - 1;
        const title = i === 0 ? 'Starting point' : last ? 'Destination' : 'Stop ' + i;
        const control = labMode
          ? `<select aria-label="${title}" id="place${i}">${graph.nodes.map((n) => `<option ${name === n ? 'selected' : ''}>${safe(n)}</option>`).join('')}</select>${icon('dropdown')}`
          : `<input id="place${i}" type="text" autocomplete="off" maxlength="120" role="combobox" aria-label="${title}" aria-expanded="false" aria-describedby="detail${i}" aria-controls="choices${i}" placeholder="${title}" value="${safe(name)}">
            <small class="place-detail" id="detail${i}"></small>
            ${button('refine' + i, 'focus', 'Refine ' + label(i) + ' pin', 'refine')}
            ${button('clear' + i, 'close', last || i === 0 ? 'Clear ' + title.toLowerCase() : 'Remove stop ' + i, 'clear')}`;
        return `<div class="place ${last ? 'dest' : i ? 'stop' : 'from'}"><span class="indicator">${last ? icon('pin') : i ? i : ''}</span>${control}</div>`;
      })
      .join('')}${button('swap', 'swap', 'Reverse route')}</div>`;
  }
  function invalidate() {
    map.stopPicking();
    cancelLocate();
    pending?.abort();
    pending = null;
    message();
    dirty = true;
    paths = [];
    current = 0;
    sample = false;
    if ($('#find')) {
      $('#find').disabled = false;
      $('#find').innerHTML = icon('route') + 'Find routes';
    }
    results.innerHTML =
      '<p class="hint">Choose your places, then select <strong>Find routes</strong> to compare driving options.</p>';
    map.roads(places, [], 0, false);
  }
  function setPlace(i, p) {
    closeMenu();
    places[i] = p;
    const el = $('#place' + i);
    el.value = p?.name || '';
    describe(i, p);
    el.blur();
    invalidate();
  }
  function describe(i, p) {
    const el = $('#place' + i);
    const note = $('#detail' + i);
    note.textContent = p?.region || '';
    el.title = p ? [p.region, formatCoords(p)].filter(Boolean).join(' · ') : '';
    el.classList.toggle('with-detail', !!note.textContent);
    $('#refine' + i).hidden = !p;
  }
  function cancelLocate() {
    if (!locating) return;
    locating.abort();
    locating = null;
    message();
  }
  function preparePin() {
    closeMenu();
    cancelLocate();
    map.stopPicking();
    pending?.abort();
    pending = null;
    $('#find').disabled = false;
    $('#find').innerHTML = icon('route') + 'Find routes';
    message();
  }
  function refine(i, initial) {
    preparePin();
    map.startPicking(i, label(i), initial);
  }
  window.addEventListener('pagehide', cancelLocate);
  async function locate(i) {
    preparePin();
    const task = new AbortController();
    locating = task;
    $('#message').innerHTML =
      '<span id="progress">Finding a fresh location…</span> <button class="link" id="cancel-locate">Cancel</button>';
    $('#cancel-locate').onclick = cancelLocate;
    try {
      const fix = await deviceFix(navigator.geolocation, {
        signal: task.signal,
        onReading: (reading) => {
          if (!task.signal.aborted)
            $('#progress').textContent =
              'Improving location · ' + Math.ceil(reading.accuracy) + ' m radius';
        },
      });
      if (task.signal.aborted) return;
      const p = point(
        'My location',
        fix.lat,
        fix.lng,
        'Device estimate · ' + Math.ceil(fix.accuracy) + ' m radius',
      );
      locating = null;
      refine(i, { ...p, accuracy: fix.accuracy });
    } catch (e) {
      if (!task.signal.aborted) message(e.message);
    } finally {
      if (locating === task) locating = null;
    }
  }
  function suggest(i, global = false) {
    closeMenu();
    const input = $('#place' + i);
    const text = input.value.trim();
    const q = text.toLowerCase();
    const menu = document.createElement('div');
    menu.id = 'choices' + i;
    menu.className = 'choices';
    menu.setAttribute('role', 'listbox');
    input.parentElement.append(menu);
    input.setAttribute('aria-expanded', 'true');
    function option(symbol, name, details, action) {
      const b = document.createElement('button');
      b.type = 'button';
      b.setAttribute('role', 'option');
      b.innerHTML =
        icon(symbol) +
        `<span>${safe(name)}${details ? `<small>${safe(details)}</small>` : ''}</span>`;
      b.onclick = action;
      menu.append(b);
    }
    const pick = (p) =>
      option(
        'pin',
        p.name,
        global ? [p.region, formatCoords(p)].filter(Boolean).join(' · ') : p.region,
        () => {
          setPlace(i, p);
          if (global || p.region === 'Map pin') map.inspect(p);
          else map.fit();
        },
      );
    if (global) {
      lookup = new AbortController();
      const signal = lookup.signal;
      menu.innerHTML = '<p>Searching…</p>';
      search(text, signal)
        .then((matches) => {
          if (signal.aborted) return;
          menu.innerHTML = matches.length ? '' : '<p>No places found. Try a city or postcode.</p>';
          matches.forEach(pick);
        })
        .catch((e) => {
          if (!signal.aborted) menu.innerHTML = `<p>${safe(e.message)}</p>`;
        });
    } else {
      if (!i) option('location', 'Use my location', '', () => locate(i));
      option('focus', 'Pick on map', '', () => {
        closeMenu();
        input.blur();
        refine(i);
      });
      const coords = coordinates(text);
      if (coords) pick(coords);
      else {
        const matches = q
          ? local
              .filter((p) => p.name.toLowerCase().includes(q))
              .sort((a, b) => a.name.toLowerCase().indexOf(q) - b.name.toLowerCase().indexOf(q))
          : ['Hyderabad', 'Chennai', 'Bengaluru', 'Vijayawada', 'Mumbai'].map(city);
        if (q.length > 1)
          option('search', `Search worldwide for “${text}”`, '', () => suggest(i, true));
        matches.slice(0, 6).forEach(pick);
      }
    }
    menu.onkeydown = (e) => {
      if (e.key === 'Escape') {
        input.focus();
        closeMenu();
      }
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        const items = [...menu.querySelectorAll('button')];
        items[
          (items.length + items.indexOf(e.target) + (e.key === 'ArrowDown' ? 1 : -1)) % items.length
        ]?.focus();
      }
    };
  }
  function planForm() {
    closeMenu();
    const names = places.map((p) => p?.name || '');
    form.innerHTML = `<div class="title"><h1>Plan a route</h1><span class="mode">${icon('car')}Driving</span></div>
      <form>${fields(names)}<div class="extra">
      <button id="add" type="button" ${places.length === 5 ? 'disabled' : ''}>${icon('plus')}Add stop</button>
      <button id="pin" type="button">${icon('pin')}Pick on map</button></div>
      <button id="find" class="primary">${icon('route')}Find routes</button></form>`;
    places.forEach((p, i) => {
      const el = $('#place' + i);
      describe(i, p);
      $('#refine' + i).onclick = () => refine(i, places[i]);
      el.onfocus = () => {
        el.select();
        suggest(i);
      };
      el.onclick = () => {
        if (!el.parentElement.querySelector('.choices')) suggest(i);
      };
      el.oninput = () => {
        describe(i, null);
        places[i] = null;
        invalidate();
        suggest(i);
      };
      el.onkeydown = (e) => {
        if (e.key === 'ArrowDown') {
          e.preventDefault();
          el.parentElement.querySelector('.choices button')?.focus();
        }
        if (e.key === 'Enter') {
          e.preventDefault();
          const v = el.value.trim();
          if (places[i]?.name === v) {
            closeMenu();
            el.blur();
            return;
          }
          const match =
            coordinates(v) || local.find((p) => p.name.toLowerCase() === v.toLowerCase());
          if (match) {
            setPlace(i, match);
            if (match.region === 'Map pin') map.inspect(match);
            else map.fit();
          } else if (v.length > 1) suggest(i, true);
        }
      };
      el.parentElement.onfocusout = (e) => {
        if (e.relatedTarget && !el.parentElement.contains(e.relatedTarget)) closeMenu();
      };
      $('#clear' + i).onclick = () => {
        if (i && i < places.length - 1) {
          places.splice(i, 1);
          invalidate();
          planForm();
        } else {
          setPlace(i, null);
          el.focus();
        }
      };
    });
    $('#swap').onclick = () => {
      places.reverse();
      invalidate();
      planForm();
      if (places.every(Boolean)) calculate();
    };
    $('#add').onclick = () => {
      places.splice(places.length - 1, 0, null);
      invalidate();
      planForm();
      $('#place' + (places.length - 2)).focus();
    };
    $('#pin').onclick = () => {
      show(
        'Pick on map',
        places
          .map(
            (p, i) =>
              `<button data-slot="${i}" class="row">${icon('pin')}Set ${label(i)}<small>${safe(p?.name || '')}</small></button>`,
          )
          .join(''),
      );
      body.querySelectorAll('[data-slot]').forEach(
        (b, i) =>
          (b.onclick = () => {
            modal.close();
            refine(i);
          }),
      );
    };
    $('form').onsubmit = (e) => {
      e.preventDefault();
      calculate();
    };
  }
  async function calculate(option = 0) {
    closeMenu();
    map.stopPicking();
    cancelLocate();
    pending?.abort();
    for (const [i, p] of places.entries()) {
      if (p) continue;
      const q = $('#place' + i).value.trim();
      const match = coordinates(q) || local.find((x) => x.name.toLowerCase() === q.toLowerCase());
      if (match) {
        places[i] = match;
        $('#place' + i).value = match.name;
        describe(i, match);
      } else {
        $('#place' + i).focus();
        suggest(i, q.length > 1);
        return message(`Choose a ${label(i)} from the results or pick it on the map.`);
      }
    }
    try {
      checkTrip(places);
    } catch (e) {
      message(e.message);
      return;
    }
    const task = new AbortController();
    pending = task;
    $('#find').disabled = true;
    $('#find').innerHTML = '<span class="spinner"></span>Finding routes…';
    message();
    try {
      const next = await drive(places, task.signal);
      if (task.signal.aborted) return;
      paths = next;
      sample = false;
      dirty = false;
      selectRoute(option < paths.length ? option : 0, true);
      if (matchMedia('(max-width: 760px)').matches) results.scrollIntoView({ block: 'nearest' });
    } catch (e) {
      if (task.signal.aborted) return;
      if (places.length === 2 && places.every((p, i) => same(p, defaults[i]))) {
        paths = example;
        sample = true;
        dirty = false;
        selectRoute(0, true);
        message('Could not refresh routes. Showing the saved example.');
      } else {
        message(e.message);
        if (!paths.length) {
          results.innerHTML =
            '<button id="reset" class="outline">Load the Hyderabad–Chennai example</button>';
          $('#reset').onclick = () => {
            places = [...defaults];
            paths = example;
            sample = true;
            dirty = false;
            message();
            planForm();
            selectRoute(0, true);
          };
        }
      }
    } finally {
      if (!task.signal.aborted) {
        pending = null;
        $('#find').disabled = false;
        $('#find').innerHTML = icon('route') + 'Find routes';
      }
    }
  }
  function trip() {
    // A shared or saved location is a pin, never a current GPS reading.
    return {
      places: places.map((p) => (p.accuracy ? point('Saved pin', p.lat, p.lng, 'Map pin') : p)),
      option: current,
    };
  }
  function savedIndex() {
    return saves.findIndex(
      (t) =>
        t.option === current &&
        t.places.length === places.length &&
        places.every((p, i) => same(p, t.places[i])),
    );
  }
  function persist(list) {
    try {
      localStorage.setItem(key, JSON.stringify(list));
      saves = list;
      return true;
    } catch {
      notify('Storage is unavailable. Enable site storage to save routes.');
      return false;
    }
  }
  function showMatches(route) {
    const container = document.createElement('div');
    container.className = 'road-matches';
    for (const [i, match] of route.matches.entries()) {
      if (match.metres < 10) continue;
      const b = document.createElement('button');
      const where = i === 0 ? 'Start' : i === places.length - 1 ? 'Destination' : 'Stop ' + i;
      const road = match.road || 'Driving road';
      b.innerHTML =
        icon('focus') +
        `<span><strong>${where} · ${Math.round(match.metres)} m from pin</strong><small>${safe(road)}</small></span>`;
      b.title = 'Zoom to the road and the original pin';
      b.onclick = () => map.inspect(places[i], match);
      container.append(b);
    }
    if (container.childElementCount) results.querySelector('.title').after(container);
  }
  function selectRoute(i, refit = false) {
    current = i;
    map.roads(places, paths, current, refit);
    const saved = savedIndex() >= 0;
    results.innerHTML = `<div class="title"><h2>Route options</h2><span class="source">${sample ? 'Sample route' : 'OSRM'}</span></div>
      <div class="routes">${paths
        .map(
          (r, j) => `<button class="route" aria-pressed="${i === j}" data-route="${j}">
        <span class="radio"></span><span class="road-info"><strong>${duration(r.seconds)}</strong>${!j && paths.length > 1 ? '<span class="fast">Fastest</span>' : ''}
        <small>via ${safe(r.via)}</small></span><span class="dist">${distance(r.metres)}</span></button>`,
        )
        .join('')}</div>
      <div class="actions"><button id="directions" class="primary">${icon('directions')}Directions</button>
      ${button('save', 'bookmark', saved ? 'Unsave route' : 'Save route', 'outline ' + (saved ? 'marked' : ''))}
      ${button('share', 'share', 'Share route', 'outline')}</div>
      <p class="note">${icon('info')}Time estimates exclude live traffic.</p>`;
    showMatches(paths[i]);
    results.querySelectorAll('.route').forEach(
      (b, j) =>
        (b.onclick = () => {
          selectRoute(j);
          results.querySelectorAll('.route')[j].focus({ preventScroll: true });
        }),
    );
    $('#directions').onclick = directions;
    $('#save').onclick = () => {
      const idx = savedIndex();
      const list =
        idx < 0 ? [structuredClone(trip()), ...saves] : saves.filter((_, j) => j !== idx);
      if (persist(list)) {
        selectRoute(i);
        notify(idx < 0 ? 'Route saved on this device' : 'Route removed');
      }
    };
    $('#share').onclick = () => {
      const url = new URL(location.href);
      url.hash = 'trip=' + encodeURIComponent(JSON.stringify(trip()));
      show(
        'Share route',
        `<p>Anyone with access to this planner can use the link. It includes place names and exact coordinates. Route estimates may change.</p>
        <input readonly aria-label="Route link" id="link" value="${safe(url.href)}"><button class="primary" id="copy">${icon('copy')}Copy link</button>`,
      );
      $('#copy').onclick = async () => {
        try {
          await navigator.clipboard.writeText(url.href);
          $('#copy').textContent = 'Link copied';
        } catch {
          $('#link').select();
          $('#copy').textContent = 'Select and copy the link above';
        }
      };
    };
  }
  function directions() {
    const route = paths[current];
    results.innerHTML = `<div class="title"><h2>Directions</h2><button id="back" class="link">All routes</button></div>
      <strong>${duration(route.seconds)} · ${distance(route.metres)}</strong>
      <a class="handoff" href="${safe(googleDirections(places))}" target="_blank" rel="noopener noreferrer">${icon('location')}Open in Google Maps</a>
      <small class="external-note">Sends your stops to Google for a new route.</small>
      <ol class="steps">${route.steps.map((s, i) => `<li><button><span>${i + 1}</span>${safe(s.text)}<small>${distance(s.metres)}</small></button></li>`).join('')}</ol>`;
    showMatches(route);
    $('#back').onclick = () => selectRoute(current, true);
    results.querySelectorAll('li button').forEach(
      (el, i) =>
        (el.onclick = () => {
          results.querySelectorAll('.active').forEach((e) => e.classList.remove('active'));
          el.classList.add('active');
          map.focus(route.steps[i].at);
        }),
    );
    results.scrollIntoView({ block: 'start' });
  }
  function openSaved() {
    show(
      'Saved routes',
      saves.length
        ? `<p>Stored on this device. Opening a trip recalculates the route.</p>${saves.map((s, i) => `<div class="saved-item"><button class="row" data-open="${i}">${icon('route')}<span>${s.places.map((p) => safe(p.name)).join(' · ')}</span></button>${button('delete' + i, 'trash', 'Remove saved route')}</div>`).join('')}`
        : '<p>No saved routes yet. Use the bookmark next to Directions to save your first route on this device.</p>',
    );
    saves.forEach((s, i) => {
      $('#delete' + i).onclick = () => {
        if (persist(saves.filter((_, j) => i !== j))) openSaved();
      };
      $('[data-open="' + i + '"]').onclick = () => {
        modal.close();
        openTrip(s);
      };
    });
  }
  $('#saved').onclick = openSaved;
  function openTrip(t) {
    places = structuredClone(t.places);
    paths = [];
    dirty = true;
    mode(false);
    calculate(t.option);
  }
  function labForm() {
    form.innerHTML = `<div class="title"><h1>Algorithm lab</h1>${icon('graph')}</div>
      <p class="lab-intro">Compare paths across 10 cities. Each edge has a sample cost in units, independent of road distance.</p>${fields(pair, true)}`;
    $('#swap').onclick = () => {
      pair.reverse();
      labForm();
      compare();
    };
    [0, 1].forEach(
      (i) =>
        ($('#place' + i).onchange = (e) => {
          const prev = pair[i];
          pair[i] = e.target.value;
          if (pair[0] === pair[1]) {
            pair[1 - i] = prev;
            labForm();
          }
          compare();
        }),
    );
  }
  function compare(refit = true) {
    clearInterval(animation);
    const options = graph.routes[pair.join('|')];
    const details = {
      dijkstra: ['Dijkstra', 'Lowest total cost', 'O((V + E) log V)'],
      bfs: ['BFS', 'Fewest edges', 'O(V + E)'],
      dfs: ['DFS', 'First depth-first path', 'O(V + E)'],
    };
    const [path, cost, count] = options[algorithm];
    map.graph(graphPoints, graph.edges, path, refit);
    results.innerHTML = `<div class="title"><h2>Compare algorithms</h2></div>
      <div class="routes">${Object.entries(details)
        .map(
          ([
            id,
            [name, short],
          ]) => `<button class="route" data-algo="${id}" aria-pressed="${algorithm === id}">
      <span class="radio"></span><span class="road-info"><b>${name}</b><small>${short}</small></span>
      <span class="dist">${options[id][1]} units</span></button>`,
        )
        .join('')}</div>
      <div class="stats"><span>${count} nodes visited</span><span>${details[algorithm][2]}</span></div>
      <p class="path">${path.map(safe).join(' → ')}</p>
      <button class="primary" id="play">${icon('play')}Trace path</button>`;
    results.querySelectorAll('[data-algo]').forEach(
      (b) =>
        (b.onclick = () => {
          algorithm = b.dataset.algo;
          compare(false);
          $('[data-algo="' + algorithm + '"]').focus({ preventScroll: true });
        }),
    );
    let progress = 0;
    $('#play').onclick = () => {
      if (progress) {
        compare(false);
        return;
      }
      $('#play').innerHTML = icon('close') + 'Stop trace';
      const tick = () => {
        progress++;
        map.graph(graphPoints, graph.edges, path, false, progress);
        $('.path').textContent = path.slice(0, progress).join(' → ');
        if (progress === path.length) {
          clearInterval(animation);
          progress = 0;
          $('#play').innerHTML = icon('play') + 'Trace again';
        }
      };
      tick();
      animation = setInterval(tick, 850);
    };
  }
  function mode(isLab) {
    closeMenu();
    message();
    map.stopPicking();
    cancelLocate();
    pending?.abort();
    clearInterval(animation);
    lab = isLab;
    $('#planner').setAttribute('aria-pressed', String(!lab));
    $('#lab').setAttribute('aria-pressed', String(lab));
    if (lab) {
      if (
        places.length === 2 &&
        places.every((p) => p && Object.hasOwn(graphPoints, p.name)) &&
        places[0].name !== places[1].name
      )
        pair = places.map((p) => p.name);
      labForm();
      compare();
    } else {
      planForm();
      if (dirty) invalidate();
      else selectRoute(current, true);
    }
    $('.panel').scrollTop = 0;
  }
  $('#planner').onclick = () => {
    if (lab) mode(false);
  };
  $('#lab').onclick = () => {
    if (!lab) mode(true);
  };
  $('#help').onclick = () =>
    show(
      'How to use AlgoPath',
      `
    <h3>Plan a drive</h3><p>Choose a city, type latitude and longitude, or pick a point on the map. Press Enter to search for other places. Add up to three stops, then choose Find routes. Select a time on the map to change routes.</p>
    <h3>Check an exact location</h3><p>City suggestions mark approximate centres. Use the target beside a place to adjust it. For device location, the circle shows the estimated accuracy radius. Zoom to the entrance, move the map under the crosshair and select Use pin. The dashed gap to the driving road is a straight-line offset. The maximum road match is ${ROAD_LIMIT} m.</p>
    <h3>Explore the algorithm lab</h3><p>Dijkstra minimizes the total edge weight. BFS minimizes the number of edges. DFS follows one branch at a time. Trace path shows the resulting path. Dashed edges show other connections in the sample graph.</p>
    <h3>Map data and privacy</h3><p>The opening example is a saved OSRM route. Road requests send coordinates to <a href="https://project-osrm.org/">OSRM</a>. Worldwide searches send queries to Nominatim. Street tiles and search data come from <a href="https://www.openstreetmap.org/copyright">© OpenStreetMap contributors</a>. Only use places you are comfortable sharing with these services.</p>
    <p>The regional map uses <a href="https://www.naturalearthdata.com/">Natural Earth</a> and <a href="https://registry.opendata.aws/terrain-tiles/">Mapzen terrain</a>, including GMTED2010 and SRTM courtesy of USGS, and ETOPO1 from NOAA. Zoom in for street detail. Maps use <a href="https://leafletjs.com">Leaflet</a>.</p>`,
    );
  mode(false);
  if (location.hash.startsWith('#trip=')) {
    let t;
    try {
      t = readTrip(decodeURIComponent(location.hash.slice(6)));
    } catch {}
    if (t) {
      show(
        'Open shared route?',
        `<p>${t.places.map((p) => safe(p.name)).join(' · ')}</p><p>Opening sends these coordinates to OSRM to calculate a new driving estimate.</p><button class="primary" id="open-trip">Find routes</button>`,
      );
      $('#open-trip').onclick = () => {
        modal.close();
        openTrip(t);
      };
    } else message('This share link is invalid. You can still plan a new route.');
    history.replaceState(null, '', location.pathname + location.search);
  }
}
