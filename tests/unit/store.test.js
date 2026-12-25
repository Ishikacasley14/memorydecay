import test from 'node:test';
import assert from 'node:assert/strict';
import { createStore } from '../../memorydecay_server/web/app/js/data/store.js';
import { KEYS, backupKey } from '../../memorydecay_server/web/app/js/data/storage.js';
import { sampleState } from '../../memorydecay_server/web/app/js/data/samples.js';
import { cleanCard, ValidationError } from '../../memorydecay_server/web/app/js/data/schema.js';
import { recallAt } from '../../memorydecay_server/web/app/js/core/memory.js';
import { DAY_MS } from '../../memorydecay_server/web/app/js/core/config.js';

const NOW = Date.UTC(2026, 0, 10);

/** A stand-in for the browser's localStorage. */
function fakeArea(initial = {}) {
  const map = new Map(Object.entries(initial));
  return {
    map,
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => { map.set(k, String(v)); },
  };
}
const open = (area = fakeArea(), source = () => NOW) => ({ area, store: createStore({ area, source }) });
const answer = (store, cardId, right) => {
  const card = store.state.flashcards.find((c) => c.id === cardId);
  const selectedIndex = right ? card.correctIndex : (card.correctIndex + 1) % card.options.length;
  return store.recordAnswer({ sessionId: 's', cardId, selectedIndex });
};
const concept = (store, id) => store.state.concepts.find((c) => c.id === id);

test('first run loads valid sample data with no invented attempts', () => {
  const { store } = open();
  assert.equal(store.state.concepts.length, 12);
  assert.equal(store.state.flashcards.length, 24);
  assert.equal(store.state.attempts.length, 0);
  assert.equal(store.notice, null);
  // Every sample card must satisfy the same rules as a card typed by a person.
  for (const card of store.state.flashcards) assert.doesNotThrow(() => cleanCard(card));
  assert.equal(new Set(store.state.flashcards.map((c) => c.id)).size, 24);
});

test('an answer stores an attempt, updates memory and survives a reload', () => {
  const { store, area } = open();
  const right = answer(store, 'p-values-1', true);
  const wrong = answer(store, 'generators-1', false);
  assert.equal(right.correct, true);
  assert.equal(right.halfLifeBefore, 4);
  assert.ok(Math.abs(right.halfLifeAfter - 11.37) < 0.01);
  assert.ok(Math.abs(right.recallBefore - 2 ** (-6 / 4)) < 1e-12);
  assert.ok(wrong.halfLifeAfter < wrong.halfLifeBefore);
  assert.ok(wrong.halfLifeBefore > 4, 'the right answer before it also raised this concept');

  const again = open(area).store; // same as refreshing the page
  assert.deepEqual(again.state, store.state);
  assert.equal(again.state.attempts.length, 2);
  assert.ok(concept(again, 'p-values').halfLifeDays < right.halfLifeAfter, 'the later miss lowered this concept too');
  assert.equal(recallAt(concept(again, 'generators'), NOW), 1);
});

test('demo mode never changes real data', () => {
  const { store, area } = open();
  answer(store, 'p-values-1', true);
  const realBefore = area.map.get(KEYS.real);

  store.enterDemo();
  assert.equal(store.state.attempts.length, 0, 'demo starts clean');
  store.advanceDemo(1); store.advanceDemo(2); store.advanceDemo(7);
  assert.equal(store.clock.now(), NOW + 10 * DAY_MS);
  const attempt = answer(store, 'decorators-1', false);
  assert.equal(attempt.at, NOW + 10 * DAY_MS, 'demo attempts use simulated time');
  store.addSubject('Demo only');
  store.resetDemo();
  assert.equal(store.clock.now(), NOW);
  assert.equal(store.state.attempts.length, 0);
  assert.equal(area.map.get(KEYS.real), realBefore, 'real data is byte-for-byte the same');

  store.exitDemo();
  assert.equal(store.state.attempts.length, 1);
  assert.equal(store.clock.now(), NOW);
});

test('demo state survives a refresh, and time only moves in demo mode', () => {
  const { store, area } = open();
  assert.throws(() => store.advanceDemo(1));
  assert.throws(() => store.resetDemo());
  store.enterDemo();
  store.advanceDemo(2);
  assert.throws(() => store.advanceDemo(-5), RangeError);
  assert.throws(() => store.clearAll());
  const again = open(area).store;
  assert.equal(again.mode, 'demo');
  assert.equal(again.clock.offsetDays(), 2);
});

test('unreadable storage falls back to samples and keeps a backup', () => {
  for (const bad of ['{not json', 'null', '42', '[]', '{"version":99}', '{"version":1}']) {
    const { store, area } = open(fakeArea({ [KEYS.real]: bad }));
    assert.equal(store.state.concepts.length, 12, bad);
    assert.match(store.notice, /could not be read/);
    assert.equal(area.map.get(backupKey(KEYS.real)), bad);
  }
});

test('damaged records are skipped one by one; bad half-lives are repaired', () => {
  const s = sampleState(NOW);
  s.concepts[0].halfLifeDays = -5;
  s.concepts[1].halfLifeDays = 'abc';
  s.concepts[2] = null;
  s.flashcards[0].correctIndex = 99;
  s.attempts.push({ id: 'broken' });
  const { store } = open(fakeArea({ [KEYS.real]: JSON.stringify(s) }));
  assert.equal(store.state.concepts.length, 11);
  assert.equal(store.state.concepts[0].halfLifeDays, 16); // rebuilt from where it started
  assert.equal(store.state.concepts[1].halfLifeDays, 4);
  assert.match(store.notice, /5 damaged records/); // concept + its 2 cards + card + attempt
  for (const c of store.state.concepts) assert.ok(Number.isFinite(recallAt(c, NOW)));
});

test('data saved by the version without a model still loads, and the model learns from it', () => {
  const s = sampleState(NOW);
  s.concepts.forEach((c) => { delete c.startHalfLifeDays; });
  const c = s.concepts.find((x) => x.id === 'p-values');
  const at = NOW - DAY_MS;
  s.attempts.push({
    id: 'old', sessionId: 's', conceptId: c.id, cardId: 'p-values-1', at, selectedIndex: 0, correct: true,
    recallBefore: 0.42, halfLifeBefore: 4, halfLifeAfter: 8, lastReviewedBefore: c.lastReviewedAt,
  });
  Object.assign(c, { halfLifeDays: 8, lastReviewedAt: at });
  const { store } = open(fakeArea({ [KEYS.real]: JSON.stringify(s) }));
  assert.equal(store.notice, null);
  assert.equal(concept(store, 'p-values').startHalfLifeDays, 4);
  assert.ok(concept(store, 'p-values').halfLifeDays > 8);
  assert.equal(concept(store, 'p-values').lastReviewedAt, at);
  assert.equal(store.state.attempts.length, 1);
});

test('blocked storage still gives a working session and a warning', () => {
  const blocked = { getItem() { throw new Error('denied'); }, setItem() { throw new Error('full'); } };
  const { store } = open(blocked);
  assert.match(store.notice, /changes will be lost/);
  answer(store, 'p-values-1', true);
  assert.equal(store.state.attempts.length, 1);
  store.enterDemo();
  store.exitDemo();
  assert.equal(store.state.attempts.length, 1);
});

test('subjects and concepts: add, edit, validate', () => {
  const { store } = open();
  const subject = store.addSubject('  Statistics ');
  assert.equal(subject.name, 'Statistics');
  assert.throws(() => store.addSubject('statistics'), ValidationError);
  assert.throws(() => store.addSubject('   '), ValidationError);
  assert.throws(() => store.addSubject('x'.repeat(81)), ValidationError);
  store.renameSubject(subject.id, 'Stats');

  store.setInitialHalfLife('6');
  const c = store.addConcept({ subjectId: subject.id, name: 'Bayes', daysSinceStudied: '3' });
  assert.equal(c.halfLifeDays, 6);
  assert.equal(c.lastReviewedAt, NOW - 3 * DAY_MS);
  for (const days of [-1, '', 'abc', 400]) {
    assert.throws(() => store.addConcept({ subjectId: subject.id, name: 'Other', daysSinceStudied: days }), ValidationError);
  }
  for (const h of [0, -4, '', 'x', 1000, Infinity]) assert.throws(() => store.setInitialHalfLife(h), ValidationError);
  store.updateConcept(c.id, { name: 'Bayes\u2019 theorem', note: 'n', subjectId: subject.id });
  assert.equal(concept(store, c.id).name, 'Bayes\u2019 theorem');
  assert.equal(concept(store, c.id).halfLifeDays, 6, 'editing text does not touch memory');
});

test('deleting cascades to everything that depended on the item', () => {
  const { store } = open();
  answer(store, 'p-values-1', true);
  store.deleteConcept('p-values');
  assert.ok(!store.state.flashcards.some((f) => f.conceptId === 'p-values'));
  assert.equal(store.state.attempts.length, 0);
  store.deleteSubject('python');
  assert.equal(store.state.concepts.length, 5);
  assert.equal(store.state.flashcards.length, 10);
});

test('flashcard rules', () => {
  const good = { question: 'Q?', options: ['a', '', 'b', ' '], correctIndex: 2, explanation: 'because' };
  assert.deepEqual(cleanCard(good), { question: 'Q?', options: ['a', 'b'], correctIndex: 1, explanation: 'because' });
  for (const bad of [
    { ...good, question: '' }, { ...good, options: ['a'] }, { ...good, options: ['a', 'A'], correctIndex: 0 },
    { ...good, correctIndex: 1 }, { ...good, explanation: '' }, { ...good, options: 'ab' },
  ]) assert.throws(() => cleanCard(bad), ValidationError);
});

test('invalid answers are rejected and leave no trace', () => {
  const { store } = open();
  for (const selectedIndex of [-1, 9, null, 1.5]) {
    assert.throws(() => store.recordAnswer({ sessionId: 's', cardId: 'p-values-1', selectedIndex }), ValidationError);
  }
  assert.equal(store.state.attempts.length, 0);
});
