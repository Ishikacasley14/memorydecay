// Hand-written SVG charts. No chart library: there are only two chart types,
// and drawing them directly keeps every line explainable.

import { h, s, statusLabel } from './dom.js';
import { percent, shortDate, dateTime } from './format.js';
import { DAY_MS, MODEL } from '../core/config.js';

/** Redraw a chart whenever its container changes width. */
function responsive(className, draw) {
  const box = h('div', { class: className });
  let last = 0;
  new ResizeObserver(([entry]) => {
    const width = Math.floor(entry.contentRect.width);
    if (width > 0 && width !== last) { last = width; draw(box, width); }
  }).observe(box);
  return box;
}

function tickStep(spanDays, maxTicks) {
  return [1, 2, 3, 7, 14, 30, 60, 90, 180, 365].find((step) => spanDays / step <= maxTicks) ?? 730;
}

/**
 * Recall over time.
 *   series   [{ name, className, points: [[ms, recall]], valueAt(ms), endLabel }]
 *   markers  [{ at, recall, correct }] reviews to mark on the line
 */
export function recallChart({ label, from, to, now, nowLabel = 'Now', series, markers = [], height = 300 }) {
  return responsive('chart', (box, width) => {
    const compact = width < 520;
    const H = compact ? Math.min(height, 250) : height;
    const m = { top: 26, right: series.some((x) => x.endLabel) ? 78 : 16, bottom: 30, left: 44 };
    const iw = width - m.left - m.right;
    const ih = H - m.top - m.bottom;
    const x = (ms) => m.left + ((ms - from) / (to - from)) * iw;
    const y = (r) => m.top + (1 - r) * ih;
    const svg = s('svg', { width, height: H, viewBox: `0 0 ${width} ${H}`, 'aria-hidden': 'true' });

    for (const r of [0, 0.25, 0.5, 0.75, 1]) {
      svg.append(
        s('line', { class: 'grid', x1: m.left, x2: m.left + iw, y1: y(r), y2: y(r) }),
        s('text', { class: 'tick', x: m.left - 8, y: y(r) + 4, 'text-anchor': 'end' }, `${r * 100}%`));
    }
    const span = (to - from) / DAY_MS;
    const step = tickStep(span, compact ? 4 : 8);
    for (let k = Math.ceil((from - now) / DAY_MS / step); k * step * DAY_MS + now <= to; k++) {
      const at = now + k * step * DAY_MS;
      const px = x(at);
      svg.append(
        s('line', { class: 'grid', x1: px, x2: px, y1: m.top, y2: m.top + ih }),
        s('text', { class: 'tick', x: px, y: H - 8, 'text-anchor': 'middle' }, shortDate(at)));
    }

    const line = MODEL.dueThreshold;
    svg.append(
      s('line', { class: 'threshold', x1: m.left, x2: m.left + iw, y1: y(line), y2: y(line) }),
      s('text', { class: 'tick threshold-label', x: m.left + iw - 4, y: y(line) - 7, 'text-anchor': 'end' }, `Review line, ${line * 100}%`));

    if (now > from) {
      const nx = x(now);
      const nearRight = nx > m.left + iw - 90;
      svg.append(
        s('line', { class: 'now', x1: nx, x2: nx, y1: m.top - 6, y2: m.top + ih }),
        s('text', { class: 'tick', x: nx, y: m.top - 12, 'text-anchor': nearRight ? 'end' : 'middle' }, nowLabel));
    }

    for (const item of series) {
      const path = (pts) => pts.map(([t, r], i) => `${i ? 'L' : 'M'}${x(t).toFixed(1)} ${y(r).toFixed(1)}`).join('');
      const past = item.points.filter(([t]) => t <= now);
      const future = item.points.filter(([t]) => t >= now);
      if (past.length > 1) svg.append(s('path', { class: `line ${item.className}`, d: path(past) }));
      if (future.length > 1) svg.append(s('path', { class: `line ${item.className} ${past.length > 1 ? 'forecast' : ''}`, d: path(future) }));
      if (item.endLabel) {
        const [t, r] = item.points.at(-1);
        svg.append(
          s('circle', { class: `dot ${item.className}`, cx: x(t), cy: y(r), r: 4 }),
          s('text', { class: 'series-label', x: x(t) + 9, y: y(r) + 4 }, item.endLabel));
      }
    }
    for (const mark of markers) {
      if (mark.at < from || mark.at > to) continue;
      const cx = x(mark.at);
      const cy = y(mark.recall);
      svg.append(s('circle', { class: `review ${mark.correct ? 'review-right' : 'review-wrong'}`, cx, cy, r: 7 }),
        s('path', { class: 'review-icon', d: mark.correct ? `M${cx - 3} ${cy}l2 2.4 4-4.8` : `M${cx - 2.5} ${cy - 2.5}l5 5m0-5l-5 5` }));
    }

    // Crosshair: follows the mouse or finger, and the arrow keys.
    const cross = s('line', { class: 'cross', y1: m.top, y2: m.top + ih });
    const dots = series.map((item) => s('circle', { class: `dot ${item.className}`, r: 4.5 }));
    const layer = s('g', { visibility: 'hidden' }, cross, dots);
    svg.append(layer);
    const tip = h('div', { class: 'tip', role: 'status', hidden: true });
    let at = now;
    const show = (ms) => {
      at = Math.min(to, Math.max(from, ms));
      const px = x(at);
      cross.setAttribute('x1', px);
      cross.setAttribute('x2', px);
      const rows = [];
      series.forEach((item, i) => {
        const r = item.valueAt(at);
        dots[i].setAttribute('visibility', r === null ? 'hidden' : 'inherit');
        if (r === null) return;
        dots[i].setAttribute('cx', px);
        dots[i].setAttribute('cy', y(r));
        rows.push(h('div', null, h('i', { class: `key ${item.className}` }), h('b', null, percent(r)), ` ${item.name}`));
      });
      tip.replaceChildren(h('div', { class: 'tip-date' }, dateTime(at), at > now ? ' (forecast)' : ''), ...rows);
      tip.hidden = false;
      layer.setAttribute('visibility', 'visible');
      const w = tip.offsetWidth;
      tip.style.left = `${Math.min(width - w - 4, Math.max(4, px > width / 2 ? px - w - 12 : px + 12))}px`;
      tip.style.top = `${m.top + 4}px`;
    };
    const hide = () => { tip.hidden = true; layer.setAttribute('visibility', 'hidden'); };
    const plot = h('div', {
      class: 'plot', tabindex: '0', role: 'group', 'aria-label': `${label}. Use the left and right arrow keys to read values.`,
      onpointermove: (e) => show(from + ((e.clientX - plot.getBoundingClientRect().left - m.left) / iw) * (to - from)),
      onpointerdown: (e) => show(from + ((e.clientX - plot.getBoundingClientRect().left - m.left) / iw) * (to - from)),
      onpointerleave: hide,
      onfocus: () => show(at),
      onblur: hide,
      onkeydown: (e) => {
        const move = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
        if (!move) return;
        e.preventDefault();
        show(at + move * Math.max(DAY_MS / 4, (to - from) / 60));
      },
    }, svg, tip);
    box.replaceChildren(plot);
  });
}

/** Sample R(t) for one stretch between two reviews. */
export function sampleCurve(from, to, recallAtMs, n = 80) {
  return Array.from({ length: n + 1 }, (_, i) => {
    const t = from + ((to - from) * i) / n;
    return [t, recallAtMs(t)];
  });
}

/** Every concept as a dot on one 0 to 100% ruler. Close dots stack upwards. */
export function recallRuler(ranked) {
  return responsive('ruler', (box, width) => {
    const pad = 12;
    const iw = width - pad * 2;
    const x = (r) => pad + r * iw;
    const placed = [];
    for (const entry of ranked) {
      const px = x(entry.recall);
      let level = 0;
      while (placed.some((p) => p.level === level && Math.abs(p.px - px) < 22)) level++;
      placed.push({ entry, px, level });
    }
    const levels = Math.max(...placed.map((p) => p.level), 1) + 1;
    const base = 22 + levels * 22;
    const H = base + 26;
    const svg = s('svg', { width, height: H, viewBox: `0 0 ${width} ${H}`, 'aria-hidden': 'true' });
    svg.append(s('line', { class: 'axis', x1: x(0), x2: x(1), y1: base, y2: base }));
    for (let i = 0; i <= 20; i++) {
      const major = i % 5 === 0;
      const px = x(i / 20);
      svg.append(s('line', { class: 'axis', x1: px, x2: px, y1: base, y2: base + (major ? 7 : 4) }));
      if (major) {
        svg.append(s('text', { class: 'tick', x: px, y: base + 21, 'text-anchor': i === 0 ? 'start' : i === 20 ? 'end' : 'middle' }, `${i * 5}%`));
      }
    }
    const tx = x(MODEL.dueThreshold);
    svg.append(s('line', { class: 'threshold', x1: tx, x2: tx, y1: 4, y2: base }),
      s('text', { class: 'tick', x: tx - 7, y: 12, 'text-anchor': 'end' }, 'Due for review'),
      s('text', { class: 'tick', x: tx + 7, y: 12 }, 'Stable'));
    const tip = h('div', { class: 'tip', hidden: true });
    const dots = placed.map(({ entry, px, level }) => {
      const name = entry.concept.name;
      const show = () => {
        tip.replaceChildren(h('b', null, percent(entry.recall)), ` ${name}`, h('div', { class: 'tip-date' }, statusLabel(entry.status)));
        tip.hidden = false;
        tip.style.left = `${Math.min(width - tip.offsetWidth, Math.max(0, px - tip.offsetWidth / 2))}px`;
        tip.style.top = `${base - level * 22 - 24 - tip.offsetHeight}px`;
      };
      const hide = () => { tip.hidden = true; };
      return h('a', {
        class: `ruler-dot ruler-${entry.status}`,
        href: `#/analytics/${encodeURIComponent(entry.concept.id)}`,
        'aria-label': `${name}: ${percent(entry.recall)}, ${statusLabel(entry.status)}`,
        style: { left: `${px - 12}px`, top: `${base - 23 - level * 22}px` },
        onpointerenter: show, onpointerleave: hide, onfocus: show, onblur: hide,
      });
    });
    box.replaceChildren(svg, ...dots, tip);
  });
}
