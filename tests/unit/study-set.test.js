import test from 'node:test';
import assert from 'node:assert/strict';
import { createTrivia, TriviaError, TRIVIA_KEY } from '../../memorydecay_server/web/app/js/data/opentdb.js';
import { assemble, catalogChoices, mentions, overallDifficulty } from '../../memorydecay_server/web/app/js/core/study-set.js';
import { startHalfLife } from '../../memorydecay_server/web/app/js/core/memory.js';
import { buildQuiz, explain, rankConcepts } from '../../memorydecay_server/web/app/js/core/scheduler.js';
import { createStore } from '../../memorydecay_server/web/app/js/data/store.js';
import { cleanCard, emptyState, repairState } from '../../memorydecay_server/web/app/js/data/schema.js';
import { readIndex } from '../../scripts/catalog.js';

const DAY = 86_400_000;
const NOW = Date.UTC(2026, 0, 10);
const memoryArea = () => {
  const map = new Map();
  return { map, getItem: (k) => map.get(k) ?? null, setItem: (k, v) => map.set(k, v) };
};
const raw = (question, difficulty = 'easy') => ({
  question: encodeURIComponent(question), difficulty, correct_answer: encodeURIComponent('Caf\u00e9 & "tea"'), incorrect_answers: ['a', 'b', 'c'],
});
/** A trivia client with a pretend clock and a scripted list of answers. */
function client(answers, area = memoryArea()) {
  let time = NOW;
  const calls = [];
  const trivia = createTrivia({
    area, now: () => time, wait: async (ms) => { time += ms; },
    fetcher: async (url) => {
      calls.push({ url: new URL(url), at: time });
      const next = answers.shift();
      if (next instanceof Error) throw next;
      return { ok: true, status: 200, json: async () => next, ...(next.status && { ok: false, status: next.status }) };
    },
  });
  return { trivia, calls, area, pass: (ms) => { time += ms; } };
}
const card = (question, difficulty = 'easy') => cleanCard({ question, options: ['x', 'y'], correctIndex: 0, explanation: 'e', difficulty, origin: 'opentdb' });

test('trivia is decoded, checked and labelled, and broken items are skipped', async () => {
  const { trivia, calls } = client([{ response_code: 0, results: [raw('What is 50% of 4?', 'hard'), { question: '%E0%A4%A' }, { ...raw('Same?'), incorrect_answers: ['a', 'a', 'b'] }] }]);
  const cards = await trivia.questions(18);
  assert.equal(cards.length, 1);
  assert.equal(cards[0].question, 'What is 50% of 4?');
  assert.equal(cards[0].options[cards[0].correctIndex], 'Caf\u00e9 & "tea"');
  assert.equal(cards[0].origin, 'opentdb');
  assert.equal(cards[0].difficulty, 'hard');
  assert.equal(calls[0].url.searchParams.get('category'), '18');
});

test('trivia requests stay at least 5 seconds apart, and ask for less when a category is small', async () => {
  const { trivia, calls } = client([{ response_code: 1, results: [] }, { response_code: 5, results: [] }, { response_code: 0, results: [raw('Q?')] }]);
  await trivia.questions(19);
  assert.deepEqual(calls.map((c) => c.url.searchParams.get('amount')), ['50', '20', '20']);
  calls.slice(1).forEach((c, i) => assert.ok(c.at - calls[i].at >= 5000));
});

test('trivia is reused for a week, and an old copy is better than none', async () => {
  const { trivia, calls, pass, area } = client([{ response_code: 0, results: [raw('Q?')] }, new Error('offline')]);
  await trivia.questions(18);
  await trivia.questions(18);
  assert.equal(calls.length, 1);
  pass(8 * DAY);
  assert.equal((await trivia.questions(18)).length, 1);
  assert.equal(calls.length, 2);
  area.setItem(TRIVIA_KEY, '{broken');
  await assert.rejects(client([new Error('offline')], area).trivia.questions(18), TriviaError);
  await assert.rejects(client([{ status: 500 }]).trivia.questions(18), /error \(500\)/);
});

test('topic words must match whole words', () => {
  assert.ok(mentions(card('Who created the Java language?'), 'java'));
  assert.ok(!mentions(card('What is JavaScript?'), 'java'));
  assert.ok(!mentions(card('Anything'), '  '));
});

test('a study set keeps topics apart, honours the level and skips known questions', () => {
  const trivia = [card('About Linux?', 'hard'), card('Other 1?', 'hard'), card('Other 2?', 'hard'), card('Easy one?'), card('Known?', 'hard')];
  const builtIn = [{ topic: { name: 'Kernels' }, cards: [card('Own 1?', 'hard'), card('Own 2?', 'hard'), card('Own 3?', 'hard')] }];
  const options = { trivia, builtIn, topic: 'linux', category: 'Computers', difficulty: 'hard', count: 5, known: new Set(['known?']) };
  const groups = assemble(options);
  assert.deepEqual(groups.map((g) => [g.topic.name, g.cards.length]), [['Kernels', 2], ['Linux trivia', 1], ['Computers trivia', 2]]);
  assert.ok(groups.flatMap((g) => g.cards).every((c) => c.difficulty === 'hard' && c.question !== 'Known?'));
  assert.deepEqual(assemble({ ...options, trivia: [] }).map((g) => g.cards.length), [3], 'built-in questions fill in when trivia fails');
  const two = [{ topic: { name: 'A' }, cards: builtIn[0].cards }, { topic: { name: 'B' }, cards: [card('B?', 'hard')] }];
  assert.deepEqual(assemble({ ...options, builtIn: two }).slice(0, 2).map((g) => g.cards.length), [1, 1], 'spread over topics');
  assert.equal(overallDifficulty([card('a?', 'easy'), card('b?', 'hard')]), 'medium');
  assert.equal(overallDifficulty([]), null);
});

test('every trivia category has built-in questions to fall back on', async () => {
  const { CATEGORIES } = await import('../../memorydecay_server/web/app/js/data/opentdb.js');
  const index = await readIndex();
  for (const { subjects } of CATEGORIES) assert.ok(catalogChoices(index, { subjects }).length >= 3);
});

test('harder topics start shorter, so they rank first and are due sooner', () => {
  assert.equal(startHalfLife(4, 'medium'), 4);
  assert.equal(startHalfLife(4, undefined), 4);
  let time = NOW;
  const store = createStore({ area: memoryArea(), source: () => time });
  store.clearAll();
  for (const level of ['easy', 'medium', 'hard']) store.addTopic({ catalogId: level, name: level, subjectName: 'S', difficulty: level, cards: [card(`${level}?`, level)] });
  time += 2 * DAY;
  const ranked = rankConcepts(store.state, time);
  assert.deepEqual(ranked.map((e) => e.concept.id && e.concept.name), ['hard', 'medium', 'easy']);
  assert.match(explain(ranked[0], time), /rated hard/);
  const kept = repairState(JSON.parse(store.exportJson()), time).state;
  assert.deepEqual(kept.concepts.map((c) => c.difficulty), ['easy', 'medium', 'hard']);
  assert.equal(kept.flashcards[2].difficulty, 'hard');
});

test('a due concept asks its easier card first, a strong one its harder card', () => {
  const state = emptyState();
  state.concepts.push({ id: 'c', name: 'c', subjectId: 's', halfLifeDays: 4, startHalfLifeDays: 4, lastReviewedAt: NOW });
  state.flashcards.push({ id: 'hard', conceptId: 'c', ...card('h?', 'hard') }, { id: 'easy', conceptId: 'c', ...card('e?', 'easy') });
  assert.equal(buildQuiz(state, NOW, { scope: 'all' })[0].cardId, 'hard');
  assert.equal(buildQuiz(state, NOW + 5 * DAY, { scope: 'all' })[0].cardId, 'easy');
});
