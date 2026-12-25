import { DAY_MS } from '../core/config.js';
import { formatDays } from '../core/scheduler.js';

/** Recall never reaches exactly 0 or, after any time at all, exactly 100%. */
export function percent(p) {
  if (p === null) return '\u2013';
  if (p > 0 && p < 0.01) return '<1%';
  return `${Math.round(p * 100)}%`;
}
export const days = (n) => {
  const shown = Number(n.toFixed(n < 1 ? 2 : n < 10 ? 1 : 0));
  return `${shown} ${shown === 1 ? 'day' : 'days'}`;
};

const short = new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'short' });
const full = new Intl.DateTimeFormat(undefined, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
const stamp = new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
export const shortDate = (ms) => short.format(ms);
export const fullDate = (ms) => full.format(ms);
export const dateTime = (ms) => stamp.format(ms);

export function fromNow(ms, now) {
  return ms >= now ? `in ${formatDays((ms - now) / DAY_MS)}` : `${formatDays((now - ms) / DAY_MS)} ago`;
}
