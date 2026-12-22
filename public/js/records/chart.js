// A line over time, drawn as SVG: grid, line, dots, and a tooltip that follows the pointer or the arrow keys
import { dec, el, ms, nice, tr } from '../core.js';

const HEIGHT = 210,
  LEFT = 44, // room for the numbers on the left, and the years below
  RIGHT = 12,
  TOP = 12,
  BOTTOM = 28;

function svg(tag, attributes = {}, ...contents) {
  const e = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const name in attributes) e.setAttribute(name, attributes[name]);
  e.append(...contents);
  return e;
}
// A chart is drawn again when its width changes
const sizes = new ResizeObserver(changes => changes.forEach(c => c.target.redraw()));
export const forgetCharts = () => sizes.disconnect(); // before the page is drawn again without them

// What the axes of several charts must cover, so that they can be compared: [first moment, last, lowest value, highest]
export function rangeOf(series) {
  const points = series.flat();
  if (!points.length) return null;
  const times = points.map(p => ms(p[0])),
    values = points.map(p => p[1]),
    first = Math.min(...times),
    last = Math.max(...times),
    low = Math.min(...values),
    high = Math.max(...values),
    room = (high - low) * 0.12 || 1,
    around = first === last ? 15e9 : 0; // half a year on both sides of a single point
  return [first - around, last + around, low - room, high + room];
}

// points: [day, value, title of the tooltip], oldest first. digits: after the decimal point.
export function lineChart(title, points, range, digits) {
  const text = value => dec(value.toFixed(digits)),
    [first, last] = [points[0], points.at(-1)];
  const box = el('div', {
    className: 'plot',
    tabIndex: 0,
    role: 'img',
    ariaLabel: tr`${title}. ${points.length} points, from ${text(first[1])} on ${nice(first[0])} to ${text(last[1])} on ${nice(last[0])}. Use the arrow keys to read each one.`,
  });
  let shown = -1, // the point in the tooltip
    width = 0,
    drawing = null; // { places (of the points), show(i) }
  box.redraw = () => {
    if (!box.clientWidth || box.clientWidth === width) return;
    width = box.clientWidth;
    drawing = draw(box, width, points, range, text);
    shown = -1;
  };
  const show = i => {
    shown = i;
    drawing?.show(i);
  };
  box.onpointermove = box.onpointerdown = e => {
    if (!drawing) return;
    const x = e.clientX - box.getBoundingClientRect().left,
      away = i => Math.abs(drawing.places[i][0] - x);
    show(points.reduce((nearest, _, i) => (away(i) < away(nearest) ? i : nearest), 0));
  };
  box.onpointerleave = box.onblur = () => show(-1);
  box.onkeydown = e => {
    const step = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
    if (!step) return;
    e.preventDefault();
    const end = points.length - 1;
    show(shown < 0 ? end : Math.max(0, Math.min(end, shown + step)));
  };
  sizes.observe(box);
  return el('figure', {}, el('figcaption', { textContent: title }), box);
}

function draw(box, width, points, [start, end, low, high], text) {
  const right = width - RIGHT,
    bottom = HEIGHT - BOTTOM;
  const X = day => LEFT + ((ms(day) - start) / (end - start)) * (right - LEFT),
    Y = value => TOP + ((high - value) / (high - low)) * (bottom - TOP),
    places = points.map(p => [X(p[0]), Y(p[1])]);
  const cross = svg('line', { class: 'cross', y1: TOP, y2: bottom, visibility: 'hidden' }),
    dot = svg('circle', { class: 'dot', r: 6, visibility: 'hidden' }),
    path = places.map((place, i) => (i ? 'L' : 'M') + place.map(n => n.toFixed(1)).join(' ')).join('');
  const picture = svg(
    'svg',
    { width, height: HEIGHT, 'aria-hidden': 'true' },
    ...valueLines(low, high).flatMap(value => [
      svg('line', { class: 'grid', x1: LEFT, x2: right, y1: Y(value), y2: Y(value) }),
      svg('text', { x: LEFT - 8, y: Y(value) + 4, 'text-anchor': 'end' }, dec(String(+value.toFixed(2)))),
    ]),
    ...years(start, end, (width - LEFT) / 56)
      .map(year => [year, X(year + '-01-01')])
      .filter(([, x]) => x >= LEFT && x <= width - 24)
      .flatMap(([year, x]) => [
        svg('line', { class: 'grid', x1: x, x2: x, y1: bottom, y2: bottom + 5 }),
        svg('text', { x, y: HEIGHT - 8, 'text-anchor': 'middle' }, String(year)),
      ]),
    cross,
    svg('path', { class: 'line', d: path }),
    ...(places.length <= width / 16 ? places.map(([cx, cy]) => svg('circle', { class: 'dot', cx, cy, r: 4 })) : []),
    dot,
  );
  const tip = el('div', { className: 'tip', hidden: true });
  box.replaceChildren(picture, tip);
  // Marks point i and shows its tooltip above or below it; -1 hides them
  const show = i => {
    const on = i >= 0;
    tip.hidden = !on;
    for (const e of [cross, dot]) e.setAttribute('visibility', on ? 'visible' : 'hidden');
    if (!on) return;
    const [x, y] = places[i],
      [day, value, title] = points[i];
    cross.setAttribute('x1', x);
    cross.setAttribute('x2', x);
    dot.setAttribute('cx', x);
    dot.setAttribute('cy', y);
    tip.replaceChildren(
      el('b', { textContent: text(value) }),
      el('span', { textContent: title || '' }),
      el('span', { textContent: nice(day) }),
    );
    tip.style.left = Math.max(0, Math.min(width - tip.offsetWidth, x - tip.offsetWidth / 2)) + 'px';
    tip.style.top = (y > HEIGHT / 2 ? y - tip.offsetHeight - 14 : y + 14) + 'px';
  };
  return { places, show };
}
// Up to seven round numbers between two values: steps of 1, 2 or 5 times 10, 100, 0.1 …
function valueLines(low, high) {
  const rough = (high - low) / 6,
    power = 10 ** Math.floor(Math.log10(rough)),
    step = [1, 2, 5, 10].find(m => m * power >= rough) * power,
    lines = [];
  for (let value = Math.ceil(low / step) * step; value <= high; value += step) lines.push(value);
  return lines;
}
// The years in a time, or every second or third one when there is room for fewer
function years(start, end, room) {
  const first = new Date(start).getUTCFullYear(),
    last = new Date(end).getUTCFullYear(),
    every = Math.ceil((last - first + 1) / Math.max(1, Math.floor(room))),
    list = [];
  for (let year = first; year <= last; year += every) list.push(year);
  return list;
}
