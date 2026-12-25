import { h, statusBadge, pageHeader, segmented, codeBlock } from './dom.js';
import { percent, days, fromNow } from './format.js';
import { buildQuiz, rankConcepts, summarize, shuffle } from '../core/scheduler.js';
import { recallProbability, dueAt } from '../core/memory.js';
import { triviaCredit } from './credits.js';
import { newId } from '../data/schema.js';

// A quiz in progress. Each answer is saved the moment it is given, so closing
// the page part-way through loses the remaining questions, never the answers.
let session = null;
const setup = { scope: 'due', subjectId: '', limit: 5 };
let redraw = () => {};

export const setQuizRedraw = (fn) => { redraw = fn; };
export function resetQuiz() { session = null; }

/** `back` is the page to offer at the end, as { href, label }. */
export function startQuiz(store, { back = null, ...options }) {
  const now = store.clock.now();
  const items = buildQuiz(store.state, now, options);
  if (!items.length) return;
  session = {
    id: newId(), items, index: 0, selected: null, attempt: null, results: [], practice: [], back,
    retentionBefore: summarize(rankConcepts(store.state, now)).retention,
  };
  if (location.hash === '#/quiz') redraw(true); else location.hash = '#/quiz';
}

function setupView(store) {
  const { state } = store;
  const now = store.clock.now();
  const options = { scope: setup.scope, subjectId: setup.subjectId || null, limit: setup.limit };
  if (!state.subjects.some((x) => x.id === options.subjectId)) { options.subjectId = null; setup.subjectId = ''; }
  const items = buildQuiz(state, now, options);
  const names = new Map(state.concepts.map((c) => [c.id, c.name]));
  const recalls = new Map(rankConcepts(state, now).map((e) => [e.concept.id, e]));
  const change = (key, value) => { setup[key] = value; redraw(false); };
  return h('div', { class: 'narrow' },
    pageHeader('Quiz', 'The concepts you are most likely to have forgotten come first, one question each.'),
    h('div', { class: 'quiz-setup' },
      h('div', { class: 'field' }, h('span', { class: 'field-label' }, 'Which concepts'),
        segmented('Which concepts', [['due', 'Due only'], ['all', 'All concepts']], setup.scope, (v) => change('scope', v))),
      h('div', { class: 'field' }, h('span', { class: 'field-label' }, 'Number of questions'),
        segmented('Number of questions', [[3, '3'], [5, '5'], [10, '10']], setup.limit, (v) => change('limit', v))),
      h('label', { class: 'field' }, h('span', { class: 'field-label' }, 'Subject'),
        h('select', { value: setup.subjectId, 'data-focus': 'quiz-subject', onchange: (e) => change('subjectId', e.target.value) },
          h('option', { value: '' }, 'All subjects'), state.subjects.map((x) => h('option', { value: x.id }, x.name))))),
    items.length
      ? [
        h('h2', null, 'Your questions, weakest first'),
        h('ol', { class: 'quiz-preview' }, items.map((i) => h('li', null,
          h('span', null, names.get(i.conceptId)), h('span', { class: 'num' }, percent(recalls.get(i.conceptId).recall)), statusBadge(recalls.get(i.conceptId).status)))),
        h('button', { type: 'button', class: 'button primary', onclick: () => startQuiz(store, options) },
          `Start with ${items.length} question${items.length === 1 ? '' : 's'}`),
      ]
      : h('p', { class: 'empty' }, setup.scope === 'due'
        ? 'Nothing is due here. Choose \u201cAll concepts\u201d to practise anyway.'
        : 'There are no flashcards to ask. Add some in the study library.'));
}

function questionView(store) {
  const item = session.items[session.index];
  const card = store.state.flashcards.find((c) => c.id === item.cardId);
  const concept = store.state.concepts.find((c) => c.id === item.conceptId);
  if (!card || !concept) { // deleted in another tab while the quiz was open
    session.items.splice(session.index, 1);
    if (session.index >= session.items.length) return finish(store);
    return questionView(store);
  }
  // The card was edited while the quiz was open: lay its new choices out again.
  if (!session.attempt && (item.options.length !== card.options.length || item.options.some((o) => card.options[o.index] !== o.text))) {
    item.options = shuffle(card.options.map((text, index) => ({ text, index })));
    session.selected = null;
  }

  const { attempt } = session;
  const position = session.index + 1;
  const submit = h('button', { type: 'submit', class: 'button primary', disabled: session.selected === null }, 'Check answer');
  const choice = (o) => {
    const state = !attempt ? '' : o.index === card.correctIndex ? 'is-correct' : o.index === attempt.selectedIndex ? 'is-wrong' : 'is-other';
    const mark = { 'is-correct': 'Correct answer', 'is-wrong': 'Your answer' }[state];
    return h('label', { class: `choice ${state}` },
      h('input', {
        type: 'radio', name: 'answer', value: String(o.index), disabled: Boolean(attempt),
        checked: (attempt ? attempt.selectedIndex : session.selected) === o.index,
        onchange: () => { session.selected = o.index; submit.disabled = false; },
      }),
      h('span', null, o.text), mark && h('span', { class: 'choice-mark' }, mark));
  };
  const last = position === session.items.length;
  return h('div', { class: 'narrow' },
    h('div', { class: 'quiz-progress' },
      h('span', null, `Question ${position} of ${session.items.length}`),
      h('button', {
        type: 'button', class: 'text-button', onclick: () => { if (session.results.length) finish(store, true); else { session = null; redraw(true); } },
      }, 'End quiz'),
      h('progress', { max: session.items.length, value: position - (attempt ? 0 : 1), 'aria-label': 'Quiz progress' })),
    h('p', { class: 'quiz-concept' }, concept.name),
    h('h1', { class: 'quiz-question', tabindex: '-1' }, card.question),
    card.code && codeBlock(card.code),
    h('form', {
      onsubmit: (e) => {
        e.preventDefault();
        if (session.selected === null || session.attempt) return;
        if (item.practice) {
          session.attempt = { selectedIndex: session.selected, correct: session.selected === card.correctIndex };
          session.practice.push(session.attempt);
          redraw(false);
          document.querySelector('.feedback')?.focus();
          return;
        }
        // Saving normally redraws the page. Hold that back until the result is
        // in the session, so the feedback appears in a single step.
        session.saving = true;
        try {
          session.attempt = store.recordAnswer({ sessionId: session.id, cardId: card.id, selectedIndex: session.selected });
          session.results.push(session.attempt);
        } finally {
          session.saving = false;
        }
        redraw(false);
        document.querySelector('.feedback')?.focus();
      },
    },
    h('fieldset', { class: card.code ? 'answers answers-code' : 'answers' }, h('legend', { class: 'sr-only' }, 'Choose one answer'), item.options.map(choice)),
    !attempt && submit),
    attempt && h('section', { class: `feedback ${attempt.correct ? 'feedback-right' : 'feedback-wrong'}`, tabindex: '-1' },
      h('h2', null, attempt.correct ? 'Correct' : 'Not quite'),
      !attempt.correct && h('p', null, 'The answer is ', h('b', null, card.options[card.correctIndex]), '.'),
      h('p', null, card.explanation),
      card.origin === 'opentdb' && triviaCredit(),
      item.practice
        ? h('p', { class: 'hint' }, 'This one was extra practice. Only the first question of a topic changes its memory estimate, because several answers within a minute say little about long-term memory.')
        : [h('section', { class: 'change-card' }, h('h3', null, 'What the model changed'), h('dl', { class: 'change' },
        h('div', { class: 'change-main' }, h('dt', null, 'Half-life'), h('dd', null, h('span', { class: 'was' }, `${days(attempt.halfLifeBefore)} \u2192 `), days(attempt.halfLifeAfter))),
        h('div', null, h('dt', null, 'Recall before'), h('dd', null, percent(attempt.recallBefore))),
        h('div', null, h('dt', null, 'Recall now'), h('dd', null, '100%')),
        h('div', null, h('dt', null, 'Recall in 2 days'), h('dd', null, percent(recallProbability(2, attempt.halfLifeAfter)))))),
      h('p', { class: 'hint' }, attempt.correct
        ? 'You retrieved it, so the model expects it to fade more slowly and moves the next review further away. It also adjusts your other concepts a little.'
        : 'You have just read the answer, so it is fresh again. The model expects it to fade faster and brings the next review closer. It also adjusts your other concepts a little.')],
      h('button', {
        type: 'button', class: 'button primary next-step', onclick: () => {
          if (last) { finish(store, true); return; }
          session.index++;
          session.selected = null;
          session.attempt = null;
          redraw(true);
        },
      }, last ? 'See summary' : 'Next question')));
}

function finish(store, draw = false) {
  session.done = true;
  if (draw) { redraw(true); return null; }
  return summaryView(store);
}

function summaryView(store) {
  const { state } = store;
  const now = store.clock.now();
  const results = session.results.filter((r) => state.concepts.some((c) => c.id === r.conceptId));
  if (!results.length) { session = null; return setupView(store); }
  const { practice, back } = session;
  const right = [...results, ...practice].filter((r) => r.correct).length;
  const concepts = new Map(state.concepts.map((c) => [c.id, c]));
  const ranked = rankConcepts(state, now);
  const { retention, due } = summarize(ranked);
  const missed = results.filter((r) => !r.correct).map((r) => concepts.get(r.conceptId).name);
  const next = [...ranked].sort((a, b) => a.dueAt - b.dueAt).find((e) => !e.due);
  return h('div', { class: 'narrow' },
    pageHeader(`${right} of ${results.length + practice.length} correct`,
      missed.length ? `Look again at ${new Intl.ListFormat('en').format(missed)}. ${missed.length === 1 ? 'It' : 'They'} will come back sooner.`
        : 'Every concept in this session moved to a longer half-life.'),
    h('p', { class: 'summary-line' }, 'Estimated overall retention went from ', h('b', null, percent(session.retentionBefore)), ' to ', h('b', null, percent(retention)), '. ',
      due ? `${due} concept${due === 1 ? ' is' : 's are'} still due.` : next ? `Nothing is due now. Next up is ${next.concept.name}, ${fromNow(next.dueAt, now)}.` : ''),
    practice.length > 0 && h('p', { class: 'summary-line' }, `The table shows the question that updated your memory estimate. The other ${practice.length === 1 ? 'one was' : `${practice.length} were`} practice.`),
    h('div', { class: 'table-wrap', tabindex: '0', role: 'region', 'aria-label': 'Session results' }, h('table', null,
      h('thead', null, h('tr', null, ['Concept', 'Answer', 'Recall before', 'Half-life', 'Next review'].map((t) => h('th', { scope: 'col' }, t)))),
      h('tbody', null, results.map((r) => {
        const c = concepts.get(r.conceptId);
        return h('tr', null, h('th', { scope: 'row' }, h('a', { href: `#/analytics/${encodeURIComponent(c.id)}` }, c.name)),
          h('td', null, resultLabel(r.correct)), h('td', { class: 'num' }, percent(r.recallBefore)),
          h('td', { class: 'num' }, `${days(r.halfLifeBefore)} \u2192 ${days(r.halfLifeAfter)}`), h('td', null, fromNow(dueAt(c), now)));
      })))),
    h('div', { class: 'actions' },
      back && h('a', { class: 'button', href: back.href }, back.label),
      due > 0 && h('button', { type: 'button', class: 'button primary', onclick: () => { session = null; startQuiz(store, { scope: 'due', limit: setup.limit }); redraw(true); } }, 'Keep going'),
      h('a', { class: due ? 'button' : 'button primary', href: '#/dashboard' }, 'Back to dashboard')));
}

export const resultLabel = (correct) =>
  h('span', { class: correct ? 'result right' : 'result wrong' }, correct ? '\u2713 Correct' : '\u2715 Missed');

export function quizView(store) {
  if (!session) return setupView(store);
  return session.done ? summaryView(store) : questionView(store);
}
/** Leaving a finished quiz clears it, so the next visit starts fresh. */
export function leaveQuiz() { if (session?.done) session = null; }
export const quizIsSaving = () => Boolean(session?.saving);
