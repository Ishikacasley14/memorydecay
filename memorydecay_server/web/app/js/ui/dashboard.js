import { h, statusBadge, meter, pageHeader } from './dom.js';
import { recallRuler } from './charts.js';
import { percent, shortDate, fullDate } from './format.js';
import { rankConcepts, summarize, explain } from '../core/scheduler.js';
import { startQuiz } from './quiz.js';
import { outcomePanel } from './demo.js';
import { startTour, tourInvite } from './tour.js';

function entryRow(entry, index, { store, subjects, now }) {
  const { concept } = entry;
  return h('li', { class: 'entry', 'data-entry': concept.id },
    h('span', { class: 'entry-rank' }, index + 1),
    h('div', { class: 'entry-main' },
      h('h3', null, h('a', { href: `#/analytics/${encodeURIComponent(concept.id)}` }, concept.name)),
      h('p', { class: 'entry-meta' }, `${subjects.get(concept.subjectId)}, last revised ${shortDate(concept.lastReviewedAt)}`),
      h('p', { class: 'entry-why' }, explain(entry, now))),
    h('div', { class: 'entry-recall' },
      h('span', { class: 'entry-percent' }, percent(entry.recall)),
      meter(entry.recall, entry.status),
      statusBadge(entry.status)),
    entry.cardCount > 0
      ? h('button', { type: 'button', class: 'button small', 'aria-label': `Quiz me on ${concept.name}`, onclick: () => startQuiz(store, { conceptId: concept.id }) }, 'Quiz me')
      : h('a', { class: 'button small', href: `#/library/${encodeURIComponent(concept.id)}`, 'aria-label': `Add a flashcard for ${concept.name}` }, 'Add a card'));
}

export function dashboardView(store) {
  const { state } = store;
  const now = store.clock.now();
  const ranked = rankConcepts(state, now);
  const sum = summarize(ranked);
  const ctx = { store, now, subjects: new Map(state.subjects.map((x) => [x.id, x.name])) };
  const due = ranked.filter((e) => e.due);
  const stable = ranked.filter((e) => !e.due);
  const quizzable = due.filter((e) => e.cardCount > 0);

  if (!sum.total) {
    return h('div', null,
      pageHeader('Nothing to remember yet', 'Add a concept you are studying, or load the sample set to look around.'),
      h('div', { class: 'actions' },
        h('a', { class: 'button primary', href: '#/library' }, 'Open the study library'),
        store.mode === 'real' && h('button', { type: 'button', class: 'button', onclick: () => store.restoreSamples() }, 'Load sample concepts')));
  }

  const headline = !sum.due ? 'Everything is above the review line'
    : `${sum.due} of ${sum.total} concepts ${sum.due === 1 ? 'needs' : 'need'} a review`;
  return h('div', null,
    tourInvite(store),
    pageHeader(headline, `${fullDate(now)}${store.clock.isSimulated() ? ' (simulated)' : ''}`,
      store.mode === 'demo' && h('button', { type: 'button', class: 'button', onclick: () => startTour(store) }, 'Take the tour'),
      quizzable.length > 0 && h('button', { type: 'button', class: 'button primary', onclick: () => startQuiz(store, { scope: 'due', limit: 5 }) },
        `Quiz the weakest ${Math.min(5, quizzable.length)}`)),
    store.mode === 'demo' && outcomePanel(store),
    h('section', { class: 'overview', 'aria-label': 'Overview' },
      h('div', { class: 'retention' },
        h('p', { class: 'figure' }, percent(sum.retention)),
        h('p', null, 'estimated overall retention'),
        h('dl', { class: 'counts' },
          h('div', null, h('dt', null, 'Concepts tracked'), h('dd', null, sum.total)),
          h('div', null, h('dt', null, 'Due for revision'), h('dd', null, sum.due)))),
      h('div', { class: 'ruler-wrap' },
        h('h2', null, 'Where every concept stands'),
        recallRuler(ranked),
        h('p', { class: 'legend' }, statusBadge('urgent'), h('span', null, sum.urgent), statusBadge('attention'), h('span', null, sum.attention), statusBadge('stable'), h('span', null, sum.stable)))),
    h('section', null,
      h('h2', null, 'Today\u2019s revision queue'),
      due.length
        ? h('ol', { class: 'entries' }, due.map((e, i) => entryRow(e, i, ctx)))
        : h('p', { class: 'empty' }, `Nothing is due. The next one is ${ranked[0].concept.name}. ${explain(ranked[0], now)}`)),
    stable.length > 0 && h('section', null,
      h('h2', null, 'Holding steady'),
      h('ol', { class: 'entries' }, stable.map((e, i) => entryRow(e, due.length + i, ctx)))),
    h('p', { class: 'footnote' }, 'Percentages are estimates from a small model that learns from your answers, not measurements of your memory. ',
      h('a', { href: '#/analytics' }, 'See the curves')));
}
