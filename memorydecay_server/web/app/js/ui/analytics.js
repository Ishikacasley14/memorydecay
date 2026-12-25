import { h, statusBadge, pageHeader, segmented } from './dom.js';
import { recallChart, sampleCurve } from './charts.js';
import { percent, days, shortDate, dateTime, fromNow, fullDate } from './format.js';
import { rankConcepts } from '../core/scheduler.js';
import { accuracy, attemptsFor, curveSegments, recallOnSegments, forecast } from '../core/analytics.js';
import { recallProbability, dueAt } from '../core/memory.js';
import { learn, scorecard } from '../core/model.js';
import { DAY_MS, MODEL, LEARNING } from '../core/config.js';
import { resultLabel } from './quiz.js';

const MIN_SCORED = 10; // fewer answers than this say nothing about accuracy
let forward = 14;
const LINE = `${MODEL.dueThreshold * 100}%`;

const times = (weight) => `\u00d7${(2 ** weight).toFixed(2)}`;

/** What the model has learned from this person, and whether that helps. */
function modelSection(state) {
  const count = state.attempts.length;
  const { weights } = learn(state);
  const start = state.settings.initialHalfLifeDays;
  const rows = [
    ['Half-life of a new concept', (w) => days(start * 2 ** w[0])],
    ['Each correct answer multiplies it by', (w) => times(w[1])],
    ['Each miss multiplies it by', (w) => times(w[2])],
  ];
  const score = count >= MIN_SCORED ? scorecard(state) : null;
  return h('section', { class: 'learned' },
    h('h2', null, 'What the model has learned about you'),
    h('p', null, count
      ? `Trained in this browser on ${count} answer${count === 1 ? '' : 's'}. It trains again after each one.`
      : 'Nothing yet. It starts with a simple rule and trains in this browser after each answer.'),
    h('div', { class: 'table-wrap', tabindex: '0', role: 'region', 'aria-label': 'Learned values' }, h('table', null,
      h('thead', null, h('tr', null, h('th', { scope: 'col' }, 'Learned value'), h('th', { scope: 'col' }, 'At the start'), h('th', { scope: 'col' }, 'Now'))),
      h('tbody', null, rows.map(([name, show]) => h('tr', null, h('th', { scope: 'row' }, name),
        h('td', { class: 'num' }, show(LEARNING.startWeights)), h('td', { class: 'num' }, show(weights))))))),
    h('p', { class: 'footnote' }, 'The first value moves from the first answer. The other two start to move once you have answered the same concept more than once.'),
    h('h3', null, 'Is it predicting well?'),
    score
      ? [
        h('p', null, `Each of your last ${score.count} answers was predicted from earlier answers only. Lower error is better.`),
        h('div', { class: 'table-wrap', tabindex: '0', role: 'region', 'aria-label': 'Prediction error' }, h('table', null,
          h('thead', null, h('tr', null, h('th', { scope: 'col' }, 'Prediction'), h('th', { scope: 'col' }, 'Error (Brier score)'))),
          h('tbody', null, [['This model', score.model], ['Double-or-halve rule, no learning', score.rule], ['Your average so far', score.average]].map(([name, value]) =>
            h('tr', null, h('th', { scope: 'row' }, name), h('td', { class: 'num' }, value.toFixed(3))))))),
      ]
      : h('p', { class: 'empty' }, `A comparison with simpler methods appears after ${MIN_SCORED} answers. You have ${count}.`));
}

export function analyticsView(store, conceptId, redraw) {
  const { state } = store;
  const now = store.clock.now();
  const ranked = rankConcepts(state, now);
  if (!ranked.length) {
    return h('div', null, pageHeader('Analytics', 'Forgetting curves appear here once you have added a concept.'),
      h('a', { class: 'button primary', href: '#/library' }, 'Open the study library'));
  }
  const entry = ranked.find((e) => e.concept.id === conceptId) ?? ranked[0];
  const { concept } = entry;
  const history = attemptsFor(state, concept.id);

  const segments = curveSegments(state, concept, now, forward);
  const from = Math.max(segments[0].from, now - 45 * DAY_MS);
  const to = now + forward * DAY_MS;
  const points = segments.flatMap((seg) =>
    sampleCurve(Math.max(seg.from, from), seg.to, (t) => recallProbability((t - seg.from) / DAY_MS, seg.halfLifeDays)));
  // Put an exact point at "now" so the solid and forecast parts meet.
  points.push([now, entry.recall]);
  points.sort((a, b) => a[0] - b[0]);

  const due = dueAt(concept);
  const prediction = due > now
    ? ['Predicted to fall below ', LINE, ' on ', h('b', null, fullDate(due)), `, ${fromNow(due, now)}.`]
    : ['Fell below ', LINE, ' on ', h('b', null, fullDate(due)), `, ${fromNow(due, now)}.`];
  const score = accuracy(history);
  const overall = accuracy(state.attempts);

  return h('div', null,
    pageHeader('Memory analytics', 'How each concept is estimated to fade, and what each review changed.'),
    h('div', { class: 'filters' },
      h('label', { class: 'field' }, h('span', { class: 'field-label' }, 'Concept'),
        h('select', { value: concept.id, 'data-focus': 'concept-select', onchange: (e) => { location.hash = `#/analytics/${encodeURIComponent(e.target.value)}`; } },
          state.subjects.map((sub) => h('optgroup', { label: sub.name },
            state.concepts.filter((c) => c.subjectId === sub.id).map((c) => h('option', { value: c.id }, c.name)))))),
      h('div', { class: 'field' }, h('span', { class: 'field-label' }, 'Forecast'),
        segmented('Forecast', [[7, '7 days'], [14, '14 days'], [30, '30 days']], forward, (v) => { forward = v; redraw(false); }))),
    h('section', { class: 'curve' },
      h('div', { class: 'curve-head' },
        h('h2', null, concept.name), statusBadge(entry.status)),
      h('p', null, 'Estimated recall is ', h('b', null, percent(entry.recall)), store.clock.isSimulated() ? ' at the simulated time. ' : ' right now. ', ...prediction),
      recallChart({
        label: `Forgetting curve for ${concept.name}`, from, to, now,
        nowLabel: store.clock.isSimulated() ? 'Simulated now' : 'Now',
        series: [{ name: 'estimated recall', className: 'series-a', points, valueAt: (t) => recallOnSegments(segments, t) }],
        markers: history.map((a) => ({ at: a.at, recall: a.recallBefore, correct: a.correct })),
      }),
      h('p', { class: 'legend' }, h('i', { class: 'key series-a' }), h('span', null, 'Estimated recall'), h('i', { class: 'key series-a forecast' }), h('span', null, 'Forecast if you don\u2019t review'),
        history.length > 0 && [resultLabel(true), resultLabel(false)]),
      h('p', { class: 'formula' }, h('i', null, 'R'), '(', h('i', null, 't'), ') = 2', h('sup', null, '\u2212', h('i', null, 't'), '/', h('i', null, 'h')),
        h('span', null, `with h = ${days(concept.halfLifeDays)} for this concept`)),
      h('details', { class: 'data-table' }, h('summary', null, 'Show the forecast as a table'),
        h('table', null, h('thead', null, h('tr', null, h('th', { scope: 'col' }, 'Date'), h('th', { scope: 'col' }, 'Days from now'), h('th', { scope: 'col' }, 'Estimated recall'))),
          h('tbody', null, forecast(concept, now, [0, 1, 2, 3, 5, 7, 14, 30].filter((d) => d <= forward)).map((f) =>
            h('tr', null, h('td', null, shortDate(f.at)), h('td', { class: 'num' }, f.day), h('td', { class: 'num' }, percent(f.recall)))))))),
    h('section', null,
      h('h2', null, 'Revision history'),
      history.length
        ? [
          h('p', null, `${history.filter((a) => a.correct).length} of ${history.length} correct for this concept (${percent(score)}).`),
          h('div', { class: 'table-wrap', tabindex: '0', role: 'region', 'aria-label': 'Revision history' }, h('table', null,
            h('thead', null, h('tr', null, ['When', 'Answer', 'Recall before', 'Recall after', 'Half-life'].map((t) => h('th', { scope: 'col' }, t)))),
            h('tbody', null, [...history].reverse().map((a) => h('tr', null,
              h('td', null, dateTime(a.at), store.mode === 'demo' && ' (simulated)'), h('td', null, resultLabel(a.correct)),
              h('td', { class: 'num' }, percent(a.recallBefore)), h('td', { class: 'num' }, '100%'),
              h('td', { class: 'num' }, `${days(a.halfLifeBefore)} \u2192 ${days(a.halfLifeAfter)}`)))))),
          h('p', { class: 'footnote' }, 'Recall after a review is 100% by definition: the model assumes the idea is fresh once you have answered it or read the explanation.'),
        ]
        : h('p', { class: 'empty' }, 'No answers yet for this concept. Take a quiz and each review will be recorded here.')),
    modelSection(state),
    h('section', null,
      h('h2', null, 'Quiz accuracy'),
      overall === null
        ? h('p', { class: 'empty' }, 'Accuracy appears after your first quiz answer.')
        : [
          h('p', null, `${state.attempts.filter((a) => a.correct).length} of ${state.attempts.length} answers correct overall (${percent(overall)}).`),
          h('div', { class: 'table-wrap', tabindex: '0', role: 'region', 'aria-label': 'Accuracy by subject' }, h('table', { class: 'accuracy' },
            h('thead', null, h('tr', null, h('th', { scope: 'col' }, 'Subject'), h('th', { scope: 'col' }, 'Answers'), h('th', { scope: 'col' }, 'Accuracy'))),
            h('tbody', null, state.subjects.map((sub) => {
              const ids = new Set(state.concepts.filter((c) => c.subjectId === sub.id).map((c) => c.id));
              const list = state.attempts.filter((a) => ids.has(a.conceptId));
              const acc = accuracy(list);
              return h('tr', null, h('th', { scope: 'row' }, sub.name), h('td', { class: 'num' }, list.length),
                h('td', null, acc === null ? 'No answers yet' : h('span', { class: 'bar-cell' }, h('span', { class: 'bar' }, h('span', { style: { width: `${acc * 100}%` } })), percent(acc))));
            })))),
        ]));
}
