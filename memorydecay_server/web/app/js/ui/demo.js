// Demo mode: simulated time, and the "one answer, two futures" comparison.

import { h, segmented } from './dom.js';
import { recallChart, sampleCurve } from './charts.js';
import { percent, days, shortDate } from './format.js';
import { compareOutcomes } from '../core/scheduler.js';
import { recallProbability } from '../core/memory.js';
import { DAY_MS } from '../core/config.js';
import { startQuiz, resetQuiz } from './quiz.js';
import { confirmDialog } from './dialogs.js';

let ahead = 2;
let chosen = 'p-values';
let redraw = () => {};
export const setDemoRedraw = (fn) => { redraw = fn; };

export function enterDemo(store) {
  resetQuiz();
  store.enterDemo();
  location.hash = '#/dashboard';
}

export function demoBar(store) {
  if (store.mode !== 'demo') return null;
  const offset = store.clock.offsetDays();
  return h('div', { class: 'demo-bar', role: 'region', 'aria-label': 'Demo mode controls' },
    h('p', null, h('strong', null, 'Demo mode'),
      h('span', { class: 'demo-date', role: 'status' }, `Simulated date: ${shortDate(store.clock.now())} (${offset ? `${offset} day${offset === 1 ? '' : 's'} ahead` : 'today'})`)),
    h('div', { class: 'demo-actions' },
      h('span', { class: 'demo-label', id: 'advance' }, 'Advance time'),
      h('div', { class: 'demo-steps', role: 'group', 'aria-labelledby': 'advance' },
        [1, 2, 7].map((d) => h('button', { type: 'button', 'data-focus': `advance-${d}`, 'aria-label': `Advance ${d} day${d === 1 ? '' : 's'}`, onclick: () => store.advanceDemo(d) }, `+${d} day${d === 1 ? '' : 's'}`))),
      h('button', {
        type: 'button', 'data-focus': 'reset-demo', onclick: () => confirmDialog({
          title: 'Reset the demo?',
          message: 'Simulated time and demo answers go back to the start. Your real study data is stored separately and is not touched.',
          confirmLabel: 'Reset demo',
          onConfirm: () => { resetQuiz(); store.resetDemo(); },
        }),
      }, 'Reset demo'),
      h('button', { type: 'button', class: 'demo-exit', onclick: () => { resetQuiz(); store.exitDemo(); } }, 'Exit demo')));
}

export function outcomePanel(store) {
  const { state } = store;
  const now = store.clock.now();
  const concept = state.concepts.find((c) => c.id === chosen) ?? state.concepts[0];
  if (!concept) return null;
  const { correct, missed } = compareOutcomes(state, concept.id, now, ahead);
  const span = Math.max(ahead, 7);
  const to = now + span * DAY_MS;
  const curve = (hl) => (t) => (t < now ? null : recallProbability((t - now) / DAY_MS, hl));
  const seriesFor = (o, name, className) => ({
    name, className, endLabel: name === 'if correct' ? 'Correct' : 'Missed',
    points: sampleCurve(now, to, curve(o.concept.halfLifeDays)), valueAt: curve(o.concept.halfLifeDays),
  });
  const column = (title, o, cls) => h('div', { class: `outcome ${cls}` },
    h('h3', null, h('i', { class: `key ${cls}` }), title),
    h('p', { class: 'outcome-recall' }, percent(o.recall)),
    h('p', null, `recall ${days(ahead)} later`),
    h('p', null, `Half-life ${days(concept.halfLifeDays)} \u2192 `, h('b', null, days(o.concept.halfLifeDays))),
    h('p', null, 'Review priority ', h('b', null, `${o.rank} of ${o.total}`)));
  return h('section', { class: 'futures' },
    h('h2', null, 'One answer, two futures'),
    h('p', null, 'Suppose you answer a question right now. See how the result changes what the app recommends later. Nothing is saved here.'),
    h('div', { class: 'filters' },
      h('label', { class: 'field' }, h('span', { class: 'field-label' }, 'Concept'),
        h('select', { value: concept.id, 'data-focus': 'futures-concept', onchange: (e) => { chosen = e.target.value; redraw(false); } },
          state.concepts.map((c) => h('option', { value: c.id }, c.name)))),
      h('div', { class: 'field' }, h('span', { class: 'field-label' }, 'Look ahead'),
        segmented('Look ahead', [[1, '1 day'], [2, '2 days'], [7, '7 days']], ahead, (v) => { ahead = v; redraw(false); }))),
    h('div', { class: 'futures-body' },
      column('Answer correctly', correct, 'series-a'),
      column('Miss it', missed, 'series-b'),
      recallChart({
        label: `Recall of ${concept.name} after a correct or missed answer`, from: now, to, now, height: 230,
        series: [seriesFor(correct, 'if correct', 'series-a'), seriesFor(missed, 'if missed', 'series-b')],
      })),
    state.flashcards.some((f) => f.conceptId === concept.id)
      && h('button', { type: 'button', class: 'button', onclick: () => startQuiz(store, { conceptId: concept.id }) }, 'Now answer it for real in the demo'));
}
