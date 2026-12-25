// "Generate study set": one form that gathers questions, shows them for
// approval, and saves only the approved ones.

import { h, outLink, codeBlock } from './dom.js';
import { triviaCredit } from './credits.js';
import { field } from './dialogs.js';
import { startQuiz } from './quiz.js';
import { DIFFICULTIES, findInLibrary } from '../core/catalog.js';
import { assemble, catalogChoices, overallDifficulty } from '../core/study-set.js';
import { shuffle } from '../core/scheduler.js';
import { loadTopic, toCard } from '../data/catalog.js';
import { createTrivia, TriviaError, CATEGORIES, TRIVIA_SITE } from '../data/opentdb.js';
import { LICENCE, WikiError } from '../data/wiki.js';
import { LIMITS } from '../data/schema.js';

const MAX_BUILT_IN = 5; // catalog topics to draw from in one set
const form = { topic: '', category: 18, difficulty: '', count: 5 };
let set = null; // { status, groups, notes, articles, topic } or { status: 'saved', saved }
let trivia = null;

const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
const title = (word) => word[0].toUpperCase() + word.slice(1);

async function builtInGroups(index, options) {
  const all = catalogChoices(index, options);
  const chosen = options.topic.trim() ? all.slice(0, MAX_BUILT_IN) : shuffle(all).slice(0, MAX_BUILT_IN);
  const topics = await Promise.all(chosen.map((c) => loadTopic(c.id)));
  return topics.filter(Boolean).map((t) => ({
    topic: {
      catalogId: t.id, name: t.name, subjectName: t.subjectName, note: t.explanation, source: t.sources[0], difficulty: t.difficulty,
    },
    cards: t.quiz.map(toCard).map((card) => ({ difficulty: t.difficulty, ...card })),
  }));
}

async function generate(store, { index, wiki, area, redraw }) {
  trivia ??= createTrivia({ area });
  const { topic, difficulty, count } = form;
  const category = CATEGORIES.find((c) => c.id === form.category);
  const mine = { status: 'loading', topic: topic.trim(), notes: [], articles: [] };
  set = mine;
  redraw();

  const known = new Set(store.state.flashcards.map((c) => c.question.toLowerCase()));
  const usable = (cards) => cards.filter((c) => !known.has(c.question.toLowerCase()) && (!difficulty || c.difficulty === difficulty));
  const [questions, articles, onTopic] = await Promise.allSettled([
    trivia.questions(category.id, (cards) => usable(cards).length >= count),
    mine.topic ? wiki.search(mine.topic) : Promise.resolve({ data: [] }),
    mine.topic ? builtInGroups(index, { topic, difficulty }) : Promise.resolve([]),
  ]);
  for (const { reason } of [questions, articles, onTopic]) {
    if (reason && !(reason instanceof TriviaError) && !(reason instanceof WikiError)) console.warn(reason);
  }

  let builtIn = onTopic.value ?? [];
  if (questions.reason) {
    const why = questions.reason instanceof TriviaError ? questions.reason.message : 'Open Trivia DB could not be used.';
    if (!builtIn.length) {
      builtIn = await builtInGroups(index, { topic: '', difficulty, subjects: category.subjects }).catch(() => []);
      mine.notes.push(`${why} These are sample questions from the app\u2019s own catalog instead${mine.topic ? `, and they are not about \u201c${mine.topic}\u201d` : ''}.`);
    } else mine.notes.push(`${why} These questions come from the app\u2019s own catalog instead.`);
  }
  if (articles.reason) mine.notes.push('Wikipedia can\u2019t be reached, so there is no article to read first.');

  const groups = assemble({ builtIn, trivia: questions.value ?? [], topic, category: category.name, difficulty, count, known });
  if (mine.topic && questions.value && groups.length && groups.every((g) => g.topic.name === `${category.name} trivia`)) {
    mine.notes.push(`No question mentions \u201c${mine.topic}\u201d, so these are general ${category.name.toLowerCase()} questions.`);
  }
  Object.assign(mine, {
    status: 'ready',
    articles: (articles.value?.data ?? []).slice(0, 3),
    groups: groups.map((g) => ({ ...g, drafts: g.cards.map((card) => ({ card, approved: false })) })),
  });
  if (set === mine) redraw(); // ignore the answer to an older request
}

function save(store, redraw) {
  const saved = [];
  for (const g of set.groups) {
    const cards = g.drafts.filter((d) => d.approved).map((d) => d.card);
    if (!cards.length) continue;
    const name = g.topic.name.slice(0, LIMITS.name);
    const topic = g.topic.trivia
      ? { name, catalogId: `trivia:${name.toLowerCase()}`, subjectName: 'Trivia', source: { title: 'Open Trivia DB', url: TRIVIA_SITE }, difficulty: overallDifficulty(cards) }
      : g.topic;
    const existing = findInLibrary(store.state, { id: topic.catalogId, name });
    if (existing) cards.forEach((card) => store.addCard(existing.id, card));
    const concept = existing ?? store.addTopic({ ...topic, cards });
    saved.push({ id: concept.id, name: concept.name, count: cards.length });
  }
  set = { status: 'saved', saved };
  redraw();
}

function draftItem(draft, position, redraw) {
  const { card } = draft;
  return h('li', { class: 'card draft' },
    h('p', { class: 'card-q' }, card.question),
    card.code && codeBlock(card.code),
    h('p', { class: 'topic-facts' }, h('span', { class: `level level-${card.difficulty}` }, title(card.difficulty)),
      card.origin === 'opentdb' ? ' \u00b7 Open Trivia DB' : ' \u00b7 Built-in question'),
    h('details', { open: draft.open, ontoggle: (e) => { draft.open = e.target.open; } },
      h('summary', null, 'Show answer'),
      h('ol', null, card.options.map((o, n) => h('li', { class: n === card.correctIndex ? 'draft-right' : null }, o, n === card.correctIndex && ' \u2713 marked correct'))),
      h('p', { class: 'card-why' }, card.explanation)),
    h('label', { class: 'check' }, h('input', {
      type: 'checkbox', checked: draft.approved, 'data-focus': `set-${position}`, onchange: (e) => { draft.approved = e.target.checked; redraw(); },
    }), 'Add this question'));
}

function preview(store, redraw) {
  const drafts = set.groups.flatMap((g) => g.drafts);
  const chosen = drafts.filter((d) => d.approved).length;
  const all = chosen === drafts.length;
  let position = 0;
  return [
    set.notes.map((note) => h('p', { class: 'message' }, note)),
    set.articles.length > 0 && h('div', null, h('h3', null, 'Read first'),
      h('ul', { class: 'plain-list' }, set.articles.map((a) => h('li', null,
        h('a', { href: `#/explore/${encodeURIComponent(`wikipedia:${a.title}`)}` }, a.title), a.description && ` \u2013 ${a.description}`))),
      h('p', { class: 'credit' }, 'Titles and descriptions from Wikipedia, by its contributors, under ', outLink(LICENCE.url, LICENCE.name), '.')),
    !drafts.length ? h('p', { class: 'empty' }, 'No new questions fit. Try another category or \u201cAny level\u201d.') : [
      h('h3', null, 'Choose your questions'),
      h('p', { class: 'hint' }, 'Nothing is saved until you choose it. Trivia is written by volunteers, so check anything that looks wrong. Answers stay hidden so you can still be quizzed.'),
      h('button', { type: 'button', class: 'text-button', 'data-focus': 'set-all', onclick: () => { drafts.forEach((d) => { d.approved = !all; }); redraw(); } }, all ? 'Clear all' : 'Choose all'),
      set.groups.map((g) => h('section', { class: 'set-group' }, h('h4', null, g.topic.name),
        h('ul', { class: 'cards' }, g.drafts.map((d) => draftItem(d, position++, redraw))))),
      drafts.some((d) => d.card.origin === 'opentdb') && triviaCredit('Trivia questions'),
      h('div', { class: 'actions' }, h('button', { type: 'button', class: 'button primary', disabled: !chosen, 'data-focus': 'set-save', onclick: () => save(store, redraw) },
        chosen ? `Save ${plural(chosen, 'question')}` : 'Choose a question to save it')),
    ],
  ];
}

function savedNote(store) {
  const alive = set.saved.filter((s) => store.state.concepts.some((c) => c.id === s.id));
  if (!alive.length) return null;
  return [
    h('p', null, 'Saved to your library:'),
    h('ul', { class: 'plain-list' }, alive.map((s) => h('li', null, h('a', { href: `#/library/${encodeURIComponent(s.id)}` }, s.name), ` \u2013 ${plural(s.count, 'question')} `,
      h('button', { type: 'button', class: 'text-button', 'aria-label': `Quiz me on ${s.name}`, onclick: () => startQuiz(store, { conceptId: s.id, extras: true, back: { href: '#/explore', label: 'Back to Explore' } }) }, 'Quiz me')))),
  ];
}

export function studySetPanel(store, context) {
  const { redraw } = context;
  const loading = set?.status === 'loading';
  const pick = (label, key, options, read = String) => field(label, h('select', {
    value: String(form[key]), 'data-focus': `set-${key}`, onchange: (e) => { form[key] = read(e.target.value); },
  }, options.map(([value, name]) => h('option', { value: String(value) }, name))));
  return h('section', { class: 'study-set' },
    h('h2', null, 'Generate a study set'),
    h('p', { class: 'lead' }, 'Get ready-made questions, keep the ones you like, and the model starts tracking them.'),
    h('form', { onsubmit: (e) => { e.preventDefault(); if (!loading) generate(store, context); } },
      h('div', { class: 'set-fields' },
        field('Topic, if you have one', h('input', { type: 'text', maxlength: 60, value: form.topic, 'data-focus': 'set-topic', placeholder: 'For example, recursion', oninput: (e) => { form.topic = e.target.value; } })),
        pick('Trivia category', 'category', CATEGORIES.map((c) => [c.id, c.name]), Number),
        pick('Level', 'difficulty', [['', 'Any level'], ...DIFFICULTIES.map((d) => [d, title(d)])]),
        pick('Questions', 'count', [[5, '5'], [10, '10']], Number)),
      h('button', { type: 'submit', class: 'button primary', disabled: loading, 'data-focus': 'set-go' }, loading ? 'Gathering questions\u2026' : 'Generate study set')),
    h('p', { class: 'hint' }, 'A topic is sent to Wikipedia, and only the category to Open Trivia DB. Your study data is never sent.'),
    h('div', { class: 'set-result', role: 'status' },
      loading && h('p', { class: 'empty' }, 'This can take a few seconds, because Open Trivia DB allows one request every 5 seconds.'),
      set?.status === 'saved' && savedNote(store)),
    set?.status === 'ready' && preview(store, redraw));
}
