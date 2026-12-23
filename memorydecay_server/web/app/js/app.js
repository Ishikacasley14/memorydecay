// Starts the app: opens the store, draws the frame around each page and
// decides which page to show from the address (for example #/library).

import { createStore } from './data/store.js';
import { KEYS } from './data/storage.js';
import { h } from './ui/dom.js';
import { dashboardView } from './ui/dashboard.js';
import { libraryView } from './ui/library.js';
import { exploreView, setExploreRedraw } from './ui/explore.js';
import { quizView, setQuizRedraw, leaveQuiz, quizIsSaving, resetQuiz } from './ui/quiz.js';
import { analyticsView } from './ui/analytics.js';
import { demoBar, enterDemo, setDemoRedraw } from './ui/demo.js';
import { renderTour, setTourRedraw } from './ui/tour.js';

const ROUTES = { dashboard: 'Dashboard', explore: 'Explore', library: 'Study Library', quiz: 'Quiz', analytics: 'Analytics' };

// Merely reading `localStorage` can throw when a browser blocks it.
let area;
try { area = window.localStorage; } catch { area = { getItem() { throw new Error(); }, setItem() { throw new Error(); } }; }
const store = createStore({ area });

const main = document.querySelector('main');
const top = document.querySelector('#top');
const nav = document.querySelector('nav');
const tour = document.querySelector('#tour');
const demoButton = document.querySelector('#demo-button');

function route() {
  const [, name, param] = location.hash.split('/');
  let id = null;
  try { id = param ? decodeURIComponent(param) : null; } catch { /* a mistyped address */ }
  return { name: Object.hasOwn(ROUTES, name ?? '') ? name : 'dashboard', id };
}

/** `moveFocus` is true when the learner moved to a new page or question. */
function render(moveFocus = false) {
  const { name, id } = route();
  if (name !== 'quiz') leaveQuiz();
  const focused = document.activeElement?.getAttribute?.('data-focus');
  const view = {
    dashboard: () => dashboardView(store),
    explore: () => exploreView(store, id),
    library: () => libraryView(store, id),
    quiz: () => quizView(store),
    analytics: () => analyticsView(store, id, render),
  }[name]();

  document.title = `${ROUTES[name]} \u00b7 MemoryDecay`;
  document.body.classList.toggle('is-demo', store.mode === 'demo');
  demoButton.hidden = store.mode === 'demo';
  top.replaceChildren(...[
    demoBar(store),
    store.notice && h('div', { class: 'notice', role: 'alert' }, h('p', null, store.notice),
      h('button', { type: 'button', class: 'text-button', onclick: () => store.dismissNotice() }, 'Dismiss')),
  ].filter(Boolean));
  main.replaceChildren(view);
  nav.querySelectorAll('a').forEach((a) => {
    if (a.getAttribute('href') === `#/${name}`) a.setAttribute('aria-current', 'page');
    else a.removeAttribute('aria-current');
  });

  if (moveFocus) {
    main.querySelector('h1')?.focus({ preventScroll: true });
    window.scrollTo(0, 0);
    if (name === 'library' && id) main.querySelector(`[data-concept="${CSS.escape(id)}"]`)?.scrollIntoView({ block: 'center' });
  } else if (focused) {
    document.querySelector(`[data-focus="${CSS.escape(focused)}"]`)?.focus({ preventScroll: true });
  }
  renderTour(store, tour, name, moveFocus); // last, so its scrolling wins
}

setQuizRedraw(render);
setDemoRedraw(render);
setExploreRedraw((page) => { if (route().name === 'explore' && (page ?? null) === route().id) render(); });
setTourRedraw(render);
store.subscribe(() => { if (!quizIsSaving()) render(); });
demoButton.addEventListener('click', () => enterDemo(store));
window.addEventListener('hashchange', () => render(true));
window.addEventListener('storage', (e) => {
  if (e.key !== null && !Object.values(KEYS).includes(e.key)) return;
  if (e.key === KEYS.mode || e.key === null) resetQuiz();
  store.reload();
});
// Recall keeps falling while the tab is in the background: refresh on return.
document.addEventListener('visibilitychange', () => {
  if (!document.hidden && !document.querySelector('dialog[open]') && route().name === 'dashboard') render();
});
render();
