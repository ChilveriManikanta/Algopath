const paths = {
  route:
    'M7 6a3 3 0 1 1-6 0 3 3 0 0 1 6 0ZM23 18a3 3 0 1 1-6 0 3 3 0 0 1 6 0ZM7 6h9a3 3 0 0 1 0 6H8a3 3 0 0 0 0 6h9',
  graph:
    'M15 5a3 3 0 1 1-6 0 3 3 0 1 1 6 0ZM8 18a3 3 0 1 1-6 0 3 3 0 1 1 6 0ZM22 18a3 3 0 1 1-6 0 3 3 0 1 1 6 0ZM8 18h8M6 15l5-7m2 0 5 7',
  bookmark: 'M6 3h12q1 0 1 1v17l-7-4.7L5 21V4q0-1 1-1Z',
  help: 'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0ZM9 9a3 3 0 1 1 4 2.8q-1 .5-1 2M12 17h.01',
  close: 'M6 6l12 12M6 18 18 6',
  plus: 'M5 12h14M12 5v14',
  minus: 'M5 12h14',
  pin: 'M20 10c0 5-8 12-8 12S4 15 4 10a8 8 0 1 1 16 0ZM15 10a3 3 0 1 1-6 0 3 3 0 1 1 6 0Z',
  car: 'M3 10 5 5q.4-1 2-1h10q1.6 0 2 1l2 5M2 10h20v8H2ZM3 18v2h2v-2m14 0v2h2v-2M5 14h2m10 0h2',
  layers: 'm2 7 10-5 10 5-10 5ZM2 12l10 5 10-5M2 17l10 5 10-5',
  expand: 'M3 9V3h6m6 0h6v6m0 6v6h-6m-6 0H3v-6',
  shrink: 'M9 3v6H3m18 0h-6V3M3 15h6v6m6 0v-6h6',
  focus:
    'M12 2v4m0 12v4m10-10h-4M6 12H2m18 0a8 8 0 1 1-16 0 8 8 0 0 1 16 0Zm-6 0a2 2 0 1 1-4 0 2 2 0 0 1 4 0Z',
  swap: 'M7 20V4L3 8m14-4v16l4-4',
  share:
    'M21 5a3 3 0 1 1-6 0 3 3 0 0 1 6 0ZM9 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0Zm12 7a3 3 0 1 1-6 0 3 3 0 0 1 6 0ZM9 11l6-4m-6 6 6 4',
  directions:
    'm10.6 2.5-8 8a2 2 0 0 0 0 3l8 8a2 2 0 0 0 2.8 0l8-8a2 2 0 0 0 0-3l-8-8a2 2 0 0 0-2.8 0ZM9 15v-4h7m-2-2 2 2-2 2',
  clock: 'M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0ZM12 6v6l4 2',
  search: 'M17 10A7 7 0 1 1 3 10a7 7 0 0 1 14 0ZM15 15l6 6',
  check: 'm5 12 4 4L19 6',
  trash: 'M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15M10 10v7m4-7v7',
  copy: 'M9 9h12v12H9ZM5 15H3V3h12v2',
  dropdown: 'm6 9 6 6 6-6',
  location: 'm3 11 18-8-8 18-2-8Z',
  play: 'M5 3v18l15-9Z',
  pause: 'M8 4v16m8-16v16',
  list: 'M9 6h12M9 12h12M9 18h12M4 6h.1M4 12h.1M4 18h.1',
  info: 'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0ZM12 11v6m0-10h.1',
};
export const icon = (name) =>
  `<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${paths[name]}"/></svg>`;
export const $ = (selector) => document.querySelector(selector);
export const safe = (x) =>
  String(x).replace(
    /[&<>"']/g,
    (char) =>
      ({
        '&': '&amp;',
        '<': '&lt;',
        '>': '&gt;',
        '"': '&quot;',
        "'": '&#39;',
      })[char],
  );
export const button = (id, symbol, title, cls = '') =>
  `<button type="button" id="${id}" title="${title}" aria-label="${title}" class="square ${cls}">${icon(symbol)}</button>`;
