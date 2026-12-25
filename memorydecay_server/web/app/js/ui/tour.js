// The guided tour: six short steps in demo mode that show the main idea.
// It changes nothing by itself except demo data. The numbers it mentions are
// calculated from the current state, so they always match the screen.
//
// To remove the tour: delete this file, its lines in app.js and dashboard.js,
// and the "guided tour" block in styles.css.

import { h } from './dom.js';
import { percent, days } from './format.js';
import { startQuiz, resetQuiz } from './quiz.js';
import { enterDemo } from './demo.js';
import { rankConcepts, summarize, compareOutcomes } from '../core/scheduler.js';

const CONCEPT = 'p-values';
let step = -1; // -1 means the tour is not running
let shown = -1; // the step the learner has already been scrolled to
let redraw = () => {};
export const setTourRedraw = (fn) => { redraw = fn; };

const lastAnswer = (store) => store.state.attempts.findLast((a) => a.conceptId === CONCEPT);
const entryOf = (store) => rankConcepts(store.state, store.clock.now()).find((e) => e.concept.id === CONCEPT);

const STEPS = [
  {
    target: '.overview',
    title: 'Memory fades at different speeds',
    text: (store) => {
      const { due, total } = summarize(rankConcepts(store.state, store.clock.now()));
      return `Each shape is one concept, placed by how likely you are to recall it now. Left of the 70% line, it is due for review: ${due} of ${total}.`;
    },
  },
  {
    target: '.futures',
    title: 'One answer changes what comes next',
    text: (store) => {
      const { correct, missed } = compareOutcomes(store.state, CONCEPT, store.clock.now(), 2);
      return `Answer a p-values question correctly and recall is still ${percent(correct.recall)} two days later. Miss it and it is ${percent(missed.recall)}, so the app brings it back sooner.`;
    },
    next: 'Ask me the question',
    onNext: (store) => startQuiz(store, { conceptId: CONCEPT }),
  },
  {
    target: '.answers',
    title: 'Your turn',
    text: () => 'Pick any answer, right or wrong, then choose Check answer.',
    waits: true,
  },
  {
    target: '.feedback',
    title: 'The estimate just changed',
    text: (store) => {
      const a = lastAnswer(store);
      return `You ${a.correct ? 'got it right, so the half-life went up' : 'missed it, so the half-life went down'}: ${days(a.halfLifeBefore)} to ${days(a.halfLifeAfter)}. The model learned from it, so other concepts moved a little too. Now let two days go by.`;
    },
    next: 'Skip ahead 2 days',
    onNext: (store) => { resetQuiz(); store.advanceDemo(2); location.hash = '#/dashboard'; },
  },
  {
    target: `[data-entry="${CONCEPT}"]`,
    title: 'Two simulated days later',
    text: (store) => {
      const e = entryOf(store);
      return `P-values is at ${percent(e.recall)}${e.due ? ' and back in today\u2019s queue' : ', still above the review line'}. Every row says why it is ranked where it is.`;
    },
    next: 'Show me the curve',
    onNext: () => { location.hash = `#/analytics/${CONCEPT}`; },
  },
  {
    target: '.curve',
    title: 'The whole story in one line',
    text: (store) => `Recall fades, your answer resets it, then it fades ${lastAnswer(store).correct ? 'more slowly' : 'faster'}. The model keeps learning from your answers. It gives an estimate, not a measurement of your memory.`,
    next: 'Finish',
  },
];

const running = (store) => step >= 0 && store.mode === 'demo';
function stop() { step = -1; shown = -1; }

export function startTour(store) {
  enterDemo(store);
  resetQuiz();
  store.resetDemo(); // always the same starting point; only demo data is reset
  step = 0;
  shown = -1;
  redraw();
}

function advance(store) {
  STEPS[step].onNext?.(store);
  step++;
  if (step >= STEPS.length) stop();
  redraw();
}

/** Called after every redraw. Shows the current step and outlines its subject. */
export function renderTour(store, container, page, moved) {
  document.querySelector('.tour-target')?.classList.remove('tour-target');
  // Leaving demo mode, resetting it or deleting the concept ends the tour.
  const valid = running(store) && entryOf(store) && (step < 3 || lastAnswer(store));
  if (step >= 0 && !valid) stop();
  if (step === 2 && lastAnswer(store)) step = 3;
  document.body.classList.toggle('is-touring', step >= 0);
  if (step < 0) { container.replaceChildren(); return; }

  const current = STEPS[step];
  const strayed = current.waits && (page !== 'quiz' || !document.querySelector(current.target));
  container.replaceChildren(h('section', { class: 'tour', 'aria-label': 'Guided tour' },
    h('p', { class: 'tour-count' }, `Step ${step + 1} of ${STEPS.length}`),
    h('div', { 'aria-live': 'polite' }, h('h2', null, current.title), h('p', null, current.text(store))),
    h('div', { class: 'tour-actions' },
      h('button', { type: 'button', class: 'text-button', onclick: () => { stop(); redraw(); } }, 'End tour'),
      !current.waits && h('button', { type: 'button', class: 'button primary', 'data-focus': 'tour-next', onclick: () => advance(store) }, current.next ?? 'Next'),
      strayed && h('button', { type: 'button', class: 'button primary', onclick: () => startQuiz(store, { conceptId: CONCEPT }) }, 'Back to the question'))));

  const target = document.querySelector(current.target);
  if (!target) return;
  target.classList.add('tour-target');
  if (shown !== step || moved) {
    shown = step;
    // Charts measure themselves in the first frame, so scroll in the second.
    requestAnimationFrame(() => requestAnimationFrame(() => target.scrollIntoView({ block: 'start' })));
  }
}

/** Shown on the dashboard until the learner has answered their first question. */
export function tourInvite(store) {
  if (store.mode === 'demo' || store.state.attempts.length) return null;
  return h('aside', { class: 'invite', 'aria-label': 'Introduction' },
    h('p', null, h('b', null, 'New here? '), 'See how one answer changes what you should study next. Six short steps, using sample data.'),
    h('button', { type: 'button', class: 'button', onclick: () => startTour(store) }, 'Take the tour'));
}
