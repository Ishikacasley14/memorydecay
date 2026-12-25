// Explore: browse the shared catalog, look further afield on Wikipedia, and
// copy topics into the study library. The catalog is the same for everyone;
// what a learner saved or remembers comes from the store.

import { h, pageHeader, statusBadge, outLink, codeBlock } from './dom.js';
import { percent, days, fromNow } from './format.js';
import { cardDialog, field } from './dialogs.js';
import { startQuiz } from './quiz.js';
import { rankConcepts } from '../core/scheduler.js';
import { catalogTree, countCatalog, findInLibrary, searchCatalog, DIFFICULTIES } from '../core/catalog.js';
import { loadIndex, loadTopic, toCard } from '../data/catalog.js';
import { createWiki, WikiError, LICENCE, articleUrl } from '../data/wiki.js';
import { buildPrompt, readDrafts } from '../data/ai-cards.js';
import { studySetPanel } from './study-set.js';
import { cleanCard, ValidationError, LIMITS } from '../data/schema.js';

const PAGE = 30; // rows drawn at a time, so a much larger catalog stays quick
const WIKI = 'wikipedia:'; // ids of topics that are not in the catalog
const filters = { query: '', subject: '', difficulty: '', quiz: '', saved: false };
const openSubjects = new Set();
const pages = new Map(); // topic pages already loaded: id -> { status, topic, message }
const ai = new Map(); // flashcard drafts in progress, per topic
let index = null;
let indexError = null;
let rows = PAGE;
let found = null; // the latest Wikipedia search: { query, status, items, message, at, stale }
let redraw = () => {};
/** redraw() refreshes the topic list, redraw(id) one topic page, and only if it is showing. */
export const setExploreRedraw = (fn) => { redraw = fn; };

let area = null;
try { area = window.localStorage; } catch { /* blocked: work without a cache */ }
const wiki = createWiki({ area });

const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
const link = (id) => `#/explore/${encodeURIComponent(id)}`;
const problem = (error) => {
  if (!(error instanceof WikiError)) console.warn(error);
  return error instanceof WikiError ? error.message : 'Something went wrong while loading this. Try again.';
};
const level = (d) => h('span', { class: `level level-${d}` }, d[0].toUpperCase() + d.slice(1));
const wikiCredit = (title, revision) => h('p', { class: 'credit' },
  'From ', outLink(revision ? `https://en.wikipedia.org/w/index.php?title=${encodeURIComponent(title)}&oldid=${revision}` : articleUrl(title), `\u201c${title}\u201d on Wikipedia`),
  ', by its contributors, under ', outLink(LICENCE.url, LICENCE.name), '. Shown as plain text.');

function bookmarkButton(store, id, name, className = 'text-button') {
  const saved = store.state.bookmarks.some((b) => b.id === id);
  return h('button', {
    type: 'button', class: className, 'aria-pressed': String(saved), 'data-focus': `bookmark-${id}`,
    'aria-label': `${saved ? 'Remove bookmark' : 'Bookmark'}: ${name}`,
    onclick: () => store.toggleBookmark(id, name),
  }, saved ? '\u2605 Bookmarked' : '\u2606 Bookmark');
}

// ---- the list

function facts(store, c, path) {
  const parts = [level(c.difficulty), path,
    c.questions > 0 && plural(c.questions, 'question') + (c.coding ? `, ${c.coding} with code` : ''),
    findInLibrary(store.state, c) && 'In your library'].filter(Boolean);
  return h('p', { class: 'topic-facts' }, parts.flatMap((p, i) => (i ? [' \u00b7 ', p] : [p])));
}
const row = (store, c, path = null) => h('li', { class: 'topic', 'data-topic': c.id },
  h('a', { class: 'topic-name', href: link(c.id) }, c.name),
  bookmarkButton(store, c.id, c.name),
  path && h('p', { class: 'topic-summary' }, c.summary),
  facts(store, c, path));

function browse(store) {
  return catalogTree(index).map((subject) => {
    const all = subject.topics.flatMap((t) => t.concepts);
    const details = h('details', { class: 'tree', open: openSubjects.has(subject.id), 'data-subject': subject.id },
      h('summary', null, h('h2', null, subject.name), h('span', { class: 'hint' }, plural(all.length, 'concept')),
        h('span', { class: 'tree-about' }, subject.description)),
      h('div', { class: 'tree-body' }, subject.topics.map((t) => [h('h3', null, t.name), h('ul', null, t.concepts.map((c) => row(store, c)))])));
    details.addEventListener('toggle', () => { if (details.open) openSubjects.add(subject.id); else openSubjects.delete(subject.id); });
    return details;
  });
}

function results(store) {
  const { query, saved, ...rest } = filters;
  const active = query.trim() || saved || Object.values(rest).some(Boolean);
  if (!active) return [browse(store), wikipediaPanel(store)];
  const ids = new Set(store.state.bookmarks.map((b) => b.id));
  const matches = searchCatalog(index, { query, ...rest, only: saved ? ids : null });
  const names = new Map(index.subjects.map((s) => [s.id, s.name]));
  // Bookmarked Wikipedia topics are not in the catalog, so they are added here.
  const outside = saved && !Object.values(rest).some(Boolean)
    ? store.state.bookmarks.filter((b) => b.id.startsWith(WIKI) && b.name.toLowerCase().includes(query.trim().toLowerCase())) : [];
  const total = matches.length + outside.length;
  return [
    h('p', { class: 'hint', role: 'status' }, total ? plural(total, 'topic') : saved && !ids.size
      ? 'No bookmarks yet. Choose \u201cBookmark\u201d beside any topic to keep it here.' : 'No topic in the catalog matches.'),
    h('ul', null,
      matches.slice(0, rows).map((c) => row(store, c, `${names.get(c.subject)} \u203a ${c.topic}`)),
      outside.map((b) => h('li', { class: 'topic' }, h('a', { class: 'topic-name', href: link(b.id) }, b.name),
        bookmarkButton(store, b.id, b.name), h('p', { class: 'topic-facts' }, 'From Wikipedia')))),
    matches.length > rows && h('button', { type: 'button', class: 'button', onclick: () => { rows += PAGE; refresh(store); } }, 'Show more topics'),
    wikipediaPanel(store),
  ];
}

// ---- Wikipedia search

async function searchWikipedia(store, query) {
  if (!query.trim()) return;
  found = { query, status: 'loading' };
  const mine = found;
  refresh(store);
  try {
    const { data, at, stale } = await wiki.search(query);
    Object.assign(mine, { status: 'done', items: data, at, stale });
  } catch (error) {
    Object.assign(mine, { status: 'error', message: problem(error) });
  }
  if (found === mine) refresh(store); // ignore answers to an older search
}

function wikipediaPanel(store) {
  const input = h('input', { type: 'search', id: 'wiki-query', maxlength: 200, value: found?.query ?? filters.query });
  return h('section', { class: 'wikipedia' },
    h('h2', null, 'Look beyond the catalog'),
    h('p', { class: 'lead' }, 'Search Wikipedia for any topic. Your search words are sent to Wikipedia; your study data is not.'),
    h('form', { class: 'inline-form', onsubmit: (e) => { e.preventDefault(); searchWikipedia(store, input.value); } },
      field('Search Wikipedia', input),
      h('button', { type: 'submit', class: 'button', disabled: found?.status === 'loading' }, found?.status === 'loading' ? 'Searching\u2026' : 'Search')),
    h('div', { role: 'status' },
      found?.status === 'error' && h('p', { class: 'message' }, found.message),
      found?.status === 'done' && found.stale && h('p', { class: 'message' }, `Wikipedia can\u2019t be reached, so these are the results saved ${fromNow(found.at, Date.now())}.`),
      found?.status === 'done' && !found.items.length && h('p', { class: 'empty' }, `Wikipedia has no article that matches \u201c${found.query}\u201d.`)),
    found?.status === 'done' && found.items.length > 0 && [
      h('ul', null, found.items.map((p) => h('li', { class: 'topic' },
        h('a', { class: 'topic-name', href: link(WIKI + p.title) }, p.title),
        bookmarkButton(store, WIKI + p.title, p.title),
        h('p', { class: 'topic-summary' }, p.extract || p.description)))),
      h('p', { class: 'credit' }, 'Summaries from the linked Wikipedia articles, by their contributors, under ', outLink(LICENCE.url, LICENCE.name), '.'),
    ]);
}

// Only the results are redrawn while someone types, so the cursor stays put.
function refresh(store) {
  const box = document.querySelector('#explore-results');
  if (!box) return;
  const typing = document.activeElement?.id === 'wiki-query';
  box.replaceChildren(...results(store).flat(Infinity).filter(Boolean));
  if (typing) document.querySelector('#wiki-query').focus();
}

function listView(store) {
  if (!index) {
    if (!indexError) {
      loadIndex().then((data) => { index = data; }, (error) => { indexError = problem(error); }).then(() => redraw());
    }
    return h('div', null, pageHeader('Explore'), indexError
      ? h('div', { class: 'message', role: 'alert' }, h('p', null, 'The topic catalog could not be loaded.'),
        h('button', { type: 'button', class: 'text-button', onclick: () => { indexError = null; redraw(); } }, 'Try again'))
      : h('p', { class: 'empty', role: 'status' }, 'Loading topics\u2026'));
  }
  const n = countCatalog(index);
  const change = (key, value) => { filters[key] = value; rows = PAGE; refresh(store); };
  const pick = (label, key, options) => field(label, h('select', { value: filters[key], 'data-focus': `explore-${key}`, onchange: (e) => change(key, e.target.value) },
    options.map(([value, name]) => h('option', { value }, name))));
  return h('div', null,
    pageHeader('Explore', `${n.concepts} concepts in ${n.subjects} subjects. ${n.quizzes} have a ready quiz, with ${n.questions} questions in total, ${n.coding} of them about code.`),
    studySetPanel(store, { index, wiki, area, redraw: () => redraw() }),
    h('h2', { class: 'browse-title' }, 'Browse the catalog'),
    h('div', { class: 'explore-search' },
      field('Search the catalog', h('input', { type: 'search', 'data-focus': 'explore-query', value: filters.query, oninput: (e) => change('query', e.target.value) })),
      pick('Subject', 'subject', [['', 'All subjects'], ...index.subjects.map((s) => [s.id, s.name])]),
      pick('Difficulty', 'difficulty', [['', 'Any difficulty'], ...DIFFICULTIES.map((d) => [d, d[0].toUpperCase() + d.slice(1)])]),
      pick('Quiz', 'quiz', [['', 'With or without'], ['any', 'Has a quiz'], ['coding', 'Has a coding question']])),
    h('div', { class: 'explore-tools' },
      h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: filters.saved, 'data-focus': 'explore-saved', onchange: (e) => change('saved', e.target.checked) }), 'Only my bookmarks'),
      h('button', {
        type: 'button', class: 'text-button', onclick: () => {
          Object.assign(filters, { query: '', subject: '', difficulty: '', quiz: '', saved: false });
          rows = PAGE;
          redraw();
        },
      }, 'Clear filters')),
    h('div', { id: 'explore-results' }, results(store)));
}

// ---- one topic

function load(id) {
  const page = { status: 'loading' };
  pages.set(id, page);
  const work = id.startsWith(WIKI) ? wiki.topic(id.slice(WIKI.length)) : loadTopic(id).then((data) => ({ data }));
  work.then(({ data, at, stale }) => Object.assign(page, { status: data ? 'done' : 'missing', topic: data, at, stale }),
    (error) => Object.assign(page, { status: 'error', message: problem(error) })).then(() => redraw(id));
  return page;
}

/** How well this learner remembers the topic, if it is in their library. */
function memoryPanel(store, concept) {
  const now = store.clock.now();
  const entry = rankConcepts(store.state, now).find((e) => e.concept.id === concept.id);
  return h('section', { class: 'memory' },
    h('h2', null, 'Your memory of it'),
    h('dl', { class: 'change' },
      h('div', null, h('dt', null, 'Estimated recall'), h('dd', null, percent(entry.recall))),
      h('div', null, h('dt', null, 'Half-life'), h('dd', null, days(concept.halfLifeDays))),
      h('div', null, h('dt', null, 'Next review'), h('dd', null, entry.due ? 'Due now' : fromNow(entry.dueAt, now))),
      h('div', null, h('dt', null, 'Status'), h('dd', null, statusBadge(entry.status)))),
    h('p', { class: 'credit' }, h('a', { href: `#/analytics/${encodeURIComponent(concept.id)}` }, 'See its forgetting curve'), ' or ',
      h('a', { href: `#/library/${encodeURIComponent(concept.id)}` }, 'edit it in your library'), '.'));
}

function actions(store, topic, mine) {
  const back = { href: link(topic.id), label: `Back to ${topic.name}` };
  const cards = mine ? store.state.flashcards.filter((f) => f.conceptId === mine.id).length : topic.cards.length;
  const quiz = () => startQuiz(store, { conceptId: (mine ?? store.addTopic(topic)).id, extras: true, back });
  return h('div', { class: 'actions' },
    cards > 0 && h('button', { type: 'button', class: 'button primary', onclick: quiz }, mine ? 'Take the quiz' : 'Add and take the quiz'),
    !mine && h('button', { type: 'button', class: cards ? 'button' : 'button primary', 'data-focus': 'add-topic', onclick: () => store.addTopic(topic) }, 'Add to my library'),
    bookmarkButton(store, topic.id, topic.name, 'button'));
}

function catalogPage(store, t) {
  const byId = new Map(index.concepts.map((c) => [c.id, c]));
  const now = store.clock.now();
  const recalls = new Map(rankConcepts(store.state, now).map((e) => [e.concept.id, e.recall]));
  const topicLink = (c) => {
    const own = findInLibrary(store.state, c);
    return h('li', null, h('a', { href: link(c.id) }, c.name),
      h('span', { class: 'hint', style: { display: 'inline' } }, own ? ` \u2013 in your library, ${percent(recalls.get(own.id))} estimated recall` : ` \u2013 ${c.difficulty}`));
  };
  const next = index.concepts.filter((c) => c.needs.includes(t.id));
  const coding = t.quiz.filter((q) => q.code).length;
  return [
    h('section', null, h('h2', null, 'Learn first'), t.prerequisites.length
      ? h('ul', { class: 'plain-list' }, t.prerequisites.map((id) => topicLink(byId.get(id))))
      : h('p', { class: 'empty' }, 'Nothing. You can start here.')),
    next.length > 0 && h('section', null, h('h2', null, 'Where it leads'), h('ul', { class: 'plain-list' }, next.map(topicLink))),
    h('section', null, h('h2', null, 'Quiz'), t.quiz.length
      ? h('p', null, `${plural(t.quiz.length, 'question')}${coding ? `, including ${coding === 1 ? 'one' : coding} with code to read or complete` : ''}. `,
        'The first answer updates your memory estimate, and the rest are practice.')
      : h('p', { class: 'empty' }, 'No ready quiz yet. Draft flashcards below, or write your own in the study library.')),
    h('section', null, h('h2', null, 'Read more'),
      h('ul', { class: 'plain-list' }, t.sources.map((s) => h('li', null, outLink(s.url, s.title), ` \u2013 ${s.site}`))),
      h('p', { class: 'credit' }, 'The explanation above was written for this app. The linked article goes deeper.')),
  ];
}

function topicView(store, id) {
  const isWiki = id.startsWith(WIKI);
  const page = pages.get(id) ?? load(id);
  const crumbs = (...rest) => h('p', { class: 'crumbs' }, h('a', { href: '#/explore' }, 'Explore'), rest);
  if (page.status !== 'done') {
    return h('div', { class: 'narrow' }, crumbs(), pageHeader(isWiki ? id.slice(WIKI.length) : 'Topic'),
      page.status === 'loading' ? h('p', { class: 'empty', role: 'status' }, 'Loading\u2026')
        : page.status === 'missing' ? h('p', { class: 'empty' }, isWiki ? 'Wikipedia has no single article with this title.' : 'This topic is not in the catalog.')
          : h('div', { class: 'message', role: 'alert' }, h('p', null, page.message),
            h('button', { type: 'button', class: 'text-button', onclick: () => { pages.delete(id); redraw(id); } }, 'Try again')));
  }
  if (!isWiki && !index) { loadIndex().then((data) => { index = data; redraw(id); }); return h('div'); }

  const t = page.topic;
  const topic = isWiki
    ? { id, name: t.title, subjectName: 'From Wikipedia', note: t.wikidata, source: { title: t.title, url: t.url }, cards: [] }
    : { id, name: t.name, subjectName: t.subjectName, note: t.explanation, source: t.sources[0], difficulty: t.difficulty, cards: t.quiz.map(toCard) };
  topic.name = topic.name.slice(0, LIMITS.name);
  const saveable = { ...topic, catalogId: id };
  const mine = findInLibrary(store.state, { id, name: topic.name });
  return h('div', { class: 'narrow topic-page' },
    crumbs(isWiki ? ' \u203a Wikipedia' : ` \u203a ${t.subjectName} \u203a ${t.topic}`),
    pageHeader(isWiki ? t.title : t.name, isWiki ? t.wikidata || t.description : null),
    !isWiki && h('p', { class: 'topic-facts' }, level(t.difficulty)),
    page.stale && h('p', { class: 'message' }, `Wikipedia can\u2019t be reached. This copy was saved ${fromNow(page.at, Date.now())}.`),
    h('p', { class: 'explain' }, isWiki ? t.extract || 'This article has no introduction to show.' : t.explanation),
    isWiki && wikiCredit(t.title, t.revision),
    actions(store, saveable, mine),
    mine && memoryPanel(store, mine),
    isWiki ? h('section', null, h('h2', null, 'Related topics'),
      t.links.length ? h('ul', { class: 'plain-list' }, t.links.map((l) => h('li', null, `${l.relation}: `, h('a', { href: link(WIKI + l.title) }, l.title))))
        : h('p', { class: 'empty' }, t.partial ? 'Wikidata can\u2019t be reached right now, so related topics are missing.' : 'Wikidata lists none for this article.'),
      t.qid && h('p', { class: 'credit' }, 'Relations from ', outLink(`https://www.wikidata.org/wiki/${t.qid}`, 'Wikidata'), ' (CC0). They show how topics connect, not what to learn first.'))
      : catalogPage(store, t),
    aiPanel(store, saveable, isWiki ? t : null));
}

// ---- AI-assisted flashcards

function aiPanel(store, topic, article) {
  const state = ai.get(topic.id) ?? { article, status: 'idle' };
  ai.set(topic.id, state);
  const update = (patch) => { Object.assign(state, patch); redraw(topic.id); };
  const start = async () => {
    if (state.article) { update({ status: 'ready', message: null }); return; }
    update({ status: 'loading', message: null });
    try {
      const { data } = await wiki.topic(topic.source.title);
      if (data?.extract) update({ status: 'ready', article: data });
      else update({ status: 'idle', message: 'That article has no introduction to work from.' });
    } catch (error) { update({ status: 'idle', message: problem(error) }); }
  };
  const intro = h('p', { class: 'lead' }, 'Use any AI assistant you already have. This app gives you a prompt built from the Wikipedia introduction, checks the reply against it, and saves only the cards you approve.');
  const section = (...content) => h('section', { class: 'ai' }, h('h2', null, 'Draft flashcards with AI'), intro, content);

  if (article && !article.extract) return null;
  if (state.status === 'idle' || state.status === 'loading') {
    return section(state.message && h('p', { class: 'message', role: 'alert' }, state.message),
      h('div', { class: 'actions' }, h('button', { type: 'button', class: 'button', disabled: state.status === 'loading', 'data-focus': 'ai-start', onclick: start },
        state.status === 'loading' ? 'Getting the source\u2026' : 'Start')));
  }

  const source = state.article.extract;
  const prompt = h('textarea', { rows: 6, readonly: true, value: buildPrompt({ name: topic.name, source }) });
  const reply = h('textarea', { rows: 5, value: state.reply ?? '', oninput: () => { state.reply = reply.value; } });
  const copy = async () => {
    let copied = false;
    try { await navigator.clipboard.writeText(prompt.value); copied = true; } catch { prompt.focus(); prompt.select(); }
    update({ copied: copied ? 'Copied.' : 'Your browser blocked copying. The text is in the box: select it and copy it yourself.' });
  };
  const check = () => {
    try {
      update({ drafts: readDrafts(reply.value, source).map((d) => ({ ...d, approved: false })), message: null, saved: null });
    } catch (error) {
      if (!(error instanceof ValidationError)) throw error;
      update({ drafts: null, message: error.message });
    }
  };
  const save = () => {
    const approved = state.drafts.filter((d) => d.approved);
    const target = findInLibrary(store.state, { id: topic.id, name: topic.name }) ?? store.addTopic(topic);
    approved.forEach((d) => store.addCard(target.id, d.card));
    update({ drafts: null, reply: '', saved: `${plural(approved.length, 'flashcard')} saved to \u201c${target.name}\u201d in your library.` });
  };
  const ready = (state.drafts ?? []).filter((d) => d.approved).length;
  return section(
    h('div', { class: 'steps' },
      h('div', null, h('h3', null, '1. Copy the prompt into an AI assistant'), field('Prompt with the source text', prompt), wikiCredit(state.article.title, state.article.revision),
        h('div', { class: 'actions' }, h('button', { type: 'button', class: 'button', 'data-focus': 'ai-copy', onclick: copy }, 'Copy prompt')),
        state.copied && h('p', { class: 'hint', role: 'status' }, state.copied)),
      h('div', null, h('h3', null, '2. Paste its reply'), field('Reply', reply),
        state.message && h('p', { class: 'message', role: 'alert' }, state.message),
        h('div', { class: 'actions' }, h('button', { type: 'button', class: 'button', 'data-focus': 'ai-check', onclick: check }, 'Check the reply'))),
      state.drafts && h('div', null, h('h3', null, '3. Review each card'),
        h('p', { class: 'hint' }, 'A matching quote shows where a claim came from. It can\u2019t prove that the answer is right, so read each card before you approve it.'),
        h('ul', { class: 'cards' }, state.drafts.map((d, i) => draft(store, d, i, () => redraw(topic.id)))),
        h('div', { class: 'actions' }, h('button', { type: 'button', class: 'button primary', disabled: !ready, onclick: save },
          ready ? `Save ${plural(ready, 'approved card')}` : 'Approve a card to save it')))),
    state.saved && h('p', { class: 'hint', role: 'status' }, state.saved));
}

function draft(store, d, i, changed) {
  if (d.problem) {
    return h('li', { class: 'card draft' }, h('p', { class: 'card-q' }, d.title), h('p', { class: 'form-error' }, `Can\u2019t be saved. ${d.problem}`));
  }
  const { card } = d;
  return h('li', { class: 'card draft' },
    h('p', { class: 'card-q' }, card.question),
    card.code && codeBlock(card.code),
    h('ol', null, card.options.map((o, n) => h('li', { class: n === card.correctIndex ? 'draft-right' : null }, o, n === card.correctIndex && ' \u2713 marked correct'))),
    h('p', { class: 'card-why' }, card.explanation),
    h('p', { class: 'draft-quote' }, `\u201c${d.quote}\u201d`),
    h('div', { class: 'row-actions' },
      h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: d.approved, 'data-focus': `approve-${i}`, onchange: (e) => { d.approved = e.target.checked; changed(); } }), 'I checked this card'),
      h('button', {
        type: 'button', class: 'text-button', 'aria-label': `Edit draft: ${card.question}`, onclick: () => cardDialog(store, null, card, (input) => {
          d.card = cleanCard({ ...input, origin: 'ai' });
          d.approved = false; // an edited card needs a fresh look
          changed();
        }),
      }, 'Edit')));
}

export const exploreView = (store, id) => (id ? topicView(store, id) : listView(store));
