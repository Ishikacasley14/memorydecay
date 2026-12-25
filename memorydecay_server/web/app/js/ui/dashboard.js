import { h, statusBadge, pageHeader } from './dom.js';
import { recallRuler } from './charts.js';
import { percent, shortDate, fullDate, fromNow } from './format.js';
import { rankConcepts, summarize, explain } from '../core/scheduler.js';
import { startQuiz } from './quiz.js';
import { outcomePanel } from './demo.js';
import { startTour, tourInvite } from './tour.js';

const topicLink = (concept) => h('h3', null, h('a', { href: `#/analytics/${encodeURIComponent(concept.id)}` }, concept.name));

function quizButton({ concept, cardCount }, store, className, label) {
  return cardCount > 0
    ? h('button', { type: 'button', class: className, 'aria-label': `Quiz me on ${concept.name}`, onclick: () => startQuiz(store, { conceptId: concept.id }) }, label)
    : h('a', { class: className, href: `#/library/${encodeURIComponent(concept.id)}`, 'aria-label': `Add a flashcard for ${concept.name}` }, 'Add a card');
}

/** The one thing to do now: the weakest topic, larger than everything else. */
function studyNext(entry, { store, now }) {
  return h('section', { class: 'entry study-next', 'data-entry': entry.concept.id, 'aria-label': 'Study next' },
    h('div', { class: 'entry-main' },
      h('p', { class: 'study-label' }, 'Study next', h('span', { class: 'sr-only' }, ', priority '), h('span', { class: 'entry-rank sr-only' }, 1)),
      topicLink(entry.concept),
      h('p', { class: 'entry-why' }, explain(entry, now))),
    h('p', { class: 'study-recall' }, h('span', { class: 'entry-percent' }, percent(entry.recall)), h('span', null, 'estimated recall')),
    quizButton(entry, store, 'button', 'Review it now'));
}

function entryRow(entry, index, { store, subjects, now }) {
  const { concept } = entry;
  return h('li', { class: 'entry', 'data-entry': concept.id },
    h('span', { class: 'entry-rank' }, index + 1),
    h('div', { class: 'entry-main' },
      topicLink(concept),
      h('p', { class: 'entry-why', title: `${subjects.get(concept.subjectId)}, last revised ${shortDate(concept.lastReviewedAt)}` }, explain(entry, now, { verdict: false }))),
    h('div', { class: 'entry-recall' }, h('span', { class: 'entry-percent' }, percent(entry.recall)), statusBadge(entry.status)),
    quizButton(entry, store, 'button small', 'Quiz me'));
}

/** Topics that can wait take one line each. An answered topic still says why it moved. */
function steadyRow(entry, index, { store, now }) {
  return h('li', { class: 'entry entry-steady', 'data-entry': entry.concept.id },
    h('span', { class: 'entry-rank' }, index + 1),
    h('div', { class: 'entry-main' }, topicLink(entry.concept), h('p', { class: 'entry-why' }, entry.lastAttempt ? explain(entry, now) : `Due ${fromNow(entry.dueAt, now)}`)),
    h('div', { class: 'entry-recall' }, h('span', { class: 'entry-percent' }, percent(entry.recall)), statusBadge(entry.status)),
    quizButton(entry, store, 'text-button', 'Quiz me'));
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
    due.length > 0 && studyNext(due[0], ctx),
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
    !due.length && h('section', null,
      h('h2', null, 'Today\u2019s revision queue'),
      h('p', { class: 'empty' }, `Nothing is due. The next one is ${ranked[0].concept.name}. ${explain(ranked[0], now)}`)),
    due.length > 1 && h('section', null,
      h('h2', null, 'Then review these'),
      h('ol', { class: 'entries' }, due.slice(1).map((e, i) => entryRow(e, i + 1, ctx)))),
    stable.length > 0 && h('section', null,
      h('h2', null, 'Holding steady'),
      h('ol', { class: 'entries' }, stable.map((e, i) => steadyRow(e, due.length + i, ctx)))),
    h('p', { class: 'footnote' }, 'Percentages are estimates from a small model that learns from your answers, not measurements of your memory. ',
      h('a', { href: '#/analytics' }, 'See the curves')));
}
