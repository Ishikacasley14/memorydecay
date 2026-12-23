import test from 'node:test';
import assert from 'node:assert/strict';
import { buildIndex, checkCatalog, countCatalog, findInLibrary, searchCatalog, catalogTree } from '../../memorydecay_server/web/app/js/core/catalog.js';
import { buildQuiz } from '../../memorydecay_server/web/app/js/core/scheduler.js';
import { cleanCard, cleanSource, repairState, emptyState, ValidationError } from '../../memorydecay_server/web/app/js/data/schema.js';
import { createStore } from '../../memorydecay_server/web/app/js/data/store.js';
import { toCard } from '../../memorydecay_server/web/app/js/data/catalog.js';
import { createWiki, WikiError, CACHE_KEY } from '../../memorydecay_server/web/app/js/data/wiki.js';
import { buildPrompt, readDrafts } from '../../memorydecay_server/web/app/js/data/ai-cards.js';
import { readIndex, readSubjects } from '../../scripts/catalog.js';

const NOW = Date.UTC(2026, 0, 10);
const DAY = 86_400_000;
const subjects = await readSubjects();
const index = buildIndex(subjects);
const all = subjects.flatMap((s) => s.topics.flatMap((t) => t.concepts));
const memoryArea = () => {
  const map = new Map();
  return { map, getItem: (k) => map.get(k) ?? null, setItem: (k, v) => map.set(k, v) };
};
const topicOf = (id) => {
  const c = all.find((x) => x.id === id);
  return { catalogId: id, name: c.name, subjectName: 'Deep Learning', note: c.explanation, source: c.sources[0], cards: c.quiz.map(toCard) };
};

// ---- catalog

test('the catalog follows its rules, and the index matches the files', async () => {
  assert.deepEqual(checkCatalog(subjects), []);
  assert.deepEqual(await readIndex(), index, 'run "npm run catalog" after editing the catalog');
  const n = countCatalog(index);
  assert.ok(n.concepts >= 100 && n.subjects === 10, JSON.stringify(n));
  assert.ok(subjects.every((s) => s.topics.some((t) => t.concepts.some((c) => c.quiz.length))), 'every subject has a quiz');
});

test('every catalog question is accepted by the study library unchanged', () => {
  for (const q of all.flatMap((c) => c.quiz)) {
    const card = cleanCard(toCard(q));
    assert.equal(card.options[card.correctIndex], q.options[q.answer]);
    assert.equal(card.code, q.code);
  }
});

test('the checker notices broken catalogs', () => {
  const copy = structuredClone(subjects);
  const [a, b] = copy[0].topics[0].concepts;
  a.prerequisites = [b.id];
  b.prerequisites = [a.id];
  copy[1].topics[0].concepts[0].prerequisites = ['nowhere'];
  copy[2].topics[0].concepts[0].sources = [];
  const text = checkCatalog(copy).join('\n');
  assert.match(text, /circle/);
  assert.match(text, /unknown prerequisite nowhere/);
  assert.match(text, /https source/);
});

test('search ranks names first, needs every word, and combines with filters', () => {
  assert.equal(searchCatalog(index, { query: 'softmax' })[0].id, 'softmax');
  assert.equal(searchCatalog(index, { query: 'BAYES\u2019' })[0].id, 'bayes');
  assert.deepEqual(searchCatalog(index, { query: 'softmax zebra' }), []);
  const hard = searchCatalog(index, { difficulty: 'hard', quiz: 'coding', subject: 'python' });
  assert.ok(hard.length && hard.every((c) => c.difficulty === 'hard' && c.coding && c.subject === 'python'));
  assert.deepEqual(searchCatalog(index, { only: new Set(['heap']) }).map((c) => c.id), ['heap']);
  assert.equal(catalogTree(index).flatMap((s) => s.topics.flatMap((t) => t.concepts)).length, index.concepts.length);
});

// ---- learner state stays separate

test('adding a topic copies it once and leaves the catalog alone', () => {
  const before = JSON.stringify(subjects);
  const area = memoryArea();
  const store = createStore({ area, source: () => NOW });
  const count = store.state.concepts.length;
  const added = store.addTopic(topicOf('softmax'));
  assert.equal(store.addTopic(topicOf('softmax')).id, added.id);
  assert.equal(store.state.concepts.length, count + 1);
  assert.equal(added.lastReviewedAt, NOW);
  assert.equal(added.halfLifeDays, 4);
  store.addTopic({ ...topicOf('relu'), subjectName: 'deep learning' });
  assert.equal(store.state.subjects.filter((s) => /deep learning/i.test(s.name)).length, 1, 'the subject is reused');

  const items = buildQuiz(store.state, NOW, { conceptId: added.id, extras: true });
  assert.deepEqual(items.map((i) => i.practice), [false, true]);
  assert.equal(buildQuiz(store.state, NOW, { conceptId: added.id }).length, 1);
  store.recordAnswer({ sessionId: 's', cardId: items[0].cardId, selectedIndex: store.state.flashcards.find((f) => f.id === items[0].cardId).correctIndex });
  assert.equal(findInLibrary(store.state, { id: 'softmax', name: 'x' }).halfLifeDays, 8);

  const again = createStore({ area, source: () => NOW });
  assert.deepEqual(again.state, store.state, 'code, sources and catalog ids survive a reload');
  assert.equal(again.notice, null);
  assert.equal(JSON.stringify(subjects), before);
});

test('bookmarks toggle, survive a reload and stay out of demo mode', () => {
  const area = memoryArea();
  const store = createStore({ area, source: () => NOW });
  store.toggleBookmark('heap', 'Heaps');
  store.toggleBookmark('svd', 'SVD');
  store.toggleBookmark('heap', 'Heaps');
  assert.deepEqual(createStore({ area, source: () => NOW }).state.bookmarks.map((b) => b.id), ['svd']);
  store.enterDemo();
  assert.deepEqual(store.state.bookmarks, []);
});

test('data saved before Explore existed still loads without a warning', () => {
  const { bookmarks, ...old } = emptyState();
  const { state, dropped } = repairState({ ...old, subjects: [{ id: 'a', name: 'A', createdAt: NOW }] }, NOW);
  assert.equal(dropped, 0);
  assert.deepEqual(state.bookmarks, []);
});

test('editing a card can add, keep and remove code; unsafe links are refused', () => {
  const store = createStore({ area: memoryArea(), source: () => NOW });
  const card = { question: 'Q', options: ['a', 'b'], correctIndex: 0, explanation: 'E' };
  const { id } = store.addCard('p-values', { ...card, code: '  x = 1\n' });
  const get = () => store.state.flashcards.find((f) => f.id === id);
  assert.equal(get().code, '  x = 1');
  store.updateCard(id, { ...card, code: '' });
  assert.equal('code' in get(), false);
  assert.throws(() => cleanSource({ title: 'x', url: 'javascript:alert(1)' }), ValidationError);
});

// ---- Wikipedia and Wikidata

const json = (body, status = 200, headers = {}) => new Response(JSON.stringify(body), { status, headers });
const PAGE = { title: 'Softmax function', index: 1, extract: 'A smooth function.', description: 'Function', lastrevid: 5, pageprops: { wikibase_item: 'Q7554146' } };
const ENTITY = { entities: { Q7554146: { descriptions: { en: { value: 'smooth approximation' } }, claims: { P279: [{ mainsnak: { datavalue: { value: { id: 'Q11348' } } } }, { mainsnak: {} }] } } } };
const LINKS = { entities: { Q11348: { sitelinks: { enwiki: { title: 'Function (mathematics)' } } } } };
const answers = (url) => (url.includes('wikidata') ? json(url.includes('sitelinks') ? LINKS : ENTITY) : json({ query: { pages: [PAGE] } }));

test('a topic combines Wikipedia and Wikidata, one request at a time, then uses the cache', async () => {
  let active = 0;
  let most = 0;
  const calls = [];
  let time = NOW;
  const area = memoryArea();
  const wiki = createWiki({
    area, now: () => time, fetcher: async (url) => {
      calls.push(url);
      most = Math.max(most, ++active);
      await new Promise((r) => { setTimeout(r, 2); });
      active--;
      return answers(url);
    },
  });
  const [{ data }] = await Promise.all([wiki.topic('Softmax function'), wiki.search('softmax')]);
  assert.equal(most, 1);
  assert.equal(calls.length, 4);
  assert.ok(calls.every((u) => u.includes('origin=*') || u.includes('origin=%2A')));
  assert.equal(data.wikidata, 'smooth approximation');
  assert.deepEqual(data.links, [{ relation: 'Type of', title: 'Function (mathematics)' }]);
  await wiki.topic('Softmax function');
  assert.equal(calls.length, 4, 'answered from the cache');
  time += 8 * DAY;
  await wiki.topic('Softmax function');
  assert.equal(calls.length, 7, 'asked again after a week');
});

test('"too many requests" pauses every request until the server allows them', async () => {
  let time = NOW;
  let calls = 0;
  const wiki = createWiki({ area: memoryArea(), now: () => time, fetcher: async () => (++calls === 1 ? json({}, 429, { 'retry-after': '30' }) : json({ query: { pages: [PAGE] } })) });
  await assert.rejects(wiki.search('a'), (e) => e instanceof WikiError && e.kind === 'busy');
  await assert.rejects(wiki.search('b'), /30 seconds/);
  assert.equal(calls, 1);
  time += 31_000;
  assert.equal((await wiki.search('b')).data.length, 1);
});

test('offline, slow, broken and empty answers', async () => {
  const run = (fetcher, area = memoryArea()) => createWiki({ area, fetcher, now: () => NOW, timeoutMs: 20 });
  await assert.rejects(run(async () => { throw new TypeError('x'); }).search('a'), (e) => e.kind === 'offline');
  await assert.rejects(run((url, { signal }) => new Promise((_, no) => { signal.addEventListener('abort', () => no(signal.reason)); })).search('a'), (e) => e.kind === 'timeout');
  await assert.rejects(run(async () => new Response('<html>')).search('a'), (e) => e.kind === 'failed');
  await assert.rejects(run(async () => json({ error: { code: 'x' } })).search('a'), (e) => e.kind === 'failed');
  assert.deepEqual((await run(async () => json({ batchcomplete: true })).search('a')).data, []);
  assert.equal((await run(async () => json({ query: { pages: [{ ...PAGE, pageprops: { disambiguation: '' } }] } })).topic('Mercury')).data, null);

  // Wikidata fails: the article is still shown, but not kept as the final answer.
  const area = memoryArea();
  const { data } = await run(async (url) => (url.includes('wikidata') ? json({}, 500) : answers(url)), area).topic('Softmax function');
  assert.equal(data.partial, true);
  assert.equal(area.map.size, 0);
});

test('an old cached copy is used, and marked, when Wikipedia is unreachable', async () => {
  const area = memoryArea();
  await createWiki({ area, now: () => NOW, fetcher: async (u) => answers(u) }).search('softmax');
  const later = createWiki({ area, now: () => NOW + 9 * DAY, fetcher: async () => { throw new TypeError(); } });
  const { stale, data } = await later.search('softmax');
  assert.equal(stale, true);
  assert.equal(data[0].title, 'Softmax function');
  area.setItem(CACHE_KEY, '{broken');
  await assert.rejects(later.search('softmax'), WikiError);
});

// ---- AI drafts

test('AI drafts must quote the source; everything else is refused with a reason', () => {
  const source = 'Softmax converts a vector of real numbers into a probability distribution.';
  const good = { question: 'What does softmax return?', options: ['A distribution', 'A tree', 'A list of words', 'An error'], answerIndex: 0, explanation: 'Its outputs add up to one.', quote: 'into a  probability distribution' };
  const reply = `Here you go:\n\`\`\`json\n${JSON.stringify([
    good, { ...good, question: 'Other?', quote: 'softmax was invented in the year 1868' }, { ...good, question: 'No answer', answerIndex: 9 }, { ...good, question: 'Short?', quote: 'a' }, good,
  ])}\n\`\`\``;
  const drafts = readDrafts(reply, source);
  assert.deepEqual(drafts.map((d) => Boolean(d.problem)), [false, true, true, true, true]);
  assert.match(drafts[1].problem, /does not appear/);
  assert.match(drafts[4].problem, /repeats/);
  assert.equal(drafts[0].card.origin, 'ai');
  for (const bad of ['', 'Sorry, I can\u2019t.', '[]', '[{']) assert.throws(() => readDrafts(bad, source), ValidationError);
  assert.ok(buildPrompt({ name: 'Softmax', source }).includes(source));
});
