import test from 'node:test';
import assert from 'node:assert/strict';
import {
  rankConcepts, explain, summarize, buildQuiz, compareOutcomes, formatDays,
} from '../../memorydecay_server/web/app/js/core/scheduler.js';
import { accuracy, curveSegments, recallOnSegments } from '../../memorydecay_server/web/app/js/core/analytics.js';
import { DAY_MS } from '../../memorydecay_server/web/app/js/core/config.js';
import { sampleState } from '../../memorydecay_server/web/app/js/data/samples.js';

const NOW = Date.UTC(2026, 0, 10);
const state = () => sampleState(NOW);

test('concepts are ranked by ascending recall', () => {
  const recalls = rankConcepts(state(), NOW).map((e) => e.recall);
  assert.deepEqual(recalls, [...recalls].sort((a, b) => a - b));
  assert.equal(rankConcepts(state(), NOW)[0].concept.id, 'decorators');
});

test('after one right and one wrong answer, the missed concept ranks higher', () => {
  const s = state();
  const pair = { ...s, concepts: s.concepts.filter((c) => ['p-values', 'gradient-descent'].includes(c.id)) };
  const { correct, missed } = compareOutcomes(pair, 'p-values', NOW, 2);
  assert.ok(Math.abs(correct.concept.halfLifeDays - 11.37) < 0.01); // the numbers in the demo script
  assert.ok(Math.abs(missed.concept.halfLifeDays - 1.62) < 0.01);
  assert.ok(Math.abs(correct.recall - 0.885) < 1e-3);
  assert.ok(Math.abs(missed.recall - 0.425) < 1e-3);
  assert.equal(missed.rank, 1);
  assert.equal(correct.rank, 2);
});

test('ties at 100% are broken by the shorter half-life', () => {
  const s = state();
  s.concepts = s.concepts.slice(0, 2).map((c, i) => ({ ...c, lastReviewedAt: NOW, halfLifeDays: i ? 2 : 8 }));
  assert.equal(rankConcepts(s, NOW)[0].concept.halfLifeDays, 2);
});

test('compareOutcomes does not change the study state', () => {
  const s = state();
  const before = JSON.stringify(s);
  compareOutcomes(s, 'p-values', NOW, 7);
  assert.equal(JSON.stringify(s), before);
});

test('due quiz: only concepts below 70%, weakest first, one question each', () => {
  const s = state();
  const quiz = buildQuiz(s, NOW, { limit: 99 });
  const expected = rankConcepts(s, NOW).filter((e) => e.recall < 0.7).map((e) => e.concept.id);
  assert.deepEqual(quiz.map((q) => q.conceptId), expected);
  assert.equal(new Set(quiz.map((q) => q.conceptId)).size, quiz.length);
});

test('quiz options keep a link to their original position', () => {
  const s = state();
  for (const q of buildQuiz(s, NOW, { scope: 'all', limit: 99 })) {
    const card = s.flashcards.find((c) => c.id === q.cardId);
    assert.equal(q.options.length, card.options.length);
    for (const o of q.options) assert.equal(card.options[o.index], o.text);
  }
});

test('quiz rotates to the card that was asked least recently', () => {
  const s = state();
  const first = buildQuiz(s, NOW, { conceptId: 'p-values' })[0].cardId;
  s.attempts.push({ id: 'a', conceptId: 'p-values', cardId: first, at: NOW });
  assert.notEqual(buildQuiz(s, NOW, { conceptId: 'p-values' })[0].cardId, first);
});

test('quiz filters: subject, limit and concepts without flashcards', () => {
  const s = state();
  s.flashcards = s.flashcards.filter((c) => c.conceptId !== 'decorators');
  const quiz = buildQuiz(s, NOW, { scope: 'all', subjectId: 'python', limit: 3 });
  assert.equal(quiz.length, 3);
  assert.ok(quiz.every((q) => s.concepts.find((c) => c.id === q.conceptId).subjectId === 'python'));
  assert.ok(!quiz.some((q) => q.conceptId === 'decorators'));
});

test('explanations mention the gap, the half-life and the last result', () => {
  const s = state();
  const entry = () => rankConcepts(s, NOW).find((e) => e.concept.id === 'p-values');
  assert.match(explain(entry(), NOW), /6 days ago.*half-life of 4 days.*more likely forgotten/);
  s.attempts.push({ id: 'a', conceptId: 'p-values', cardId: 'x', at: NOW - 6 * DAY_MS, correct: false });
  assert.match(explain(entry(), NOW), /missed it last time/);
});

test('summary: average recall, counts, and null when empty', () => {
  const ranked = rankConcepts(state(), NOW);
  const s = summarize(ranked);
  assert.equal(s.total, 12);
  assert.equal(s.due, s.urgent + s.attention);
  assert.equal(s.total, s.due + s.stable);
  assert.ok(Math.abs(s.retention - ranked.reduce((a, e) => a + e.recall, 0) / 12) < 1e-12);
  assert.equal(summarize([]).retention, null);
});

test('formatDays reads naturally', () => {
  assert.equal(formatDays(0), 'less than an hour');
  assert.equal(formatDays(1 / 24), '1 hour');
  assert.equal(formatDays(1), '1 day');
  assert.equal(formatDays(2.06), '2.1 days');
});

test('accuracy is null without attempts and exact with them', () => {
  assert.equal(accuracy([]), null);
  assert.equal(accuracy([{ correct: true }, { correct: false }, { correct: true }, { correct: true }]), 0.75);
});

test('the rebuilt curve decays, jumps to 100% at a review, then decays slower', () => {
  const s = state();
  const c = s.concepts.find((x) => x.id === 'p-values');
  const reviewed = NOW - DAY_MS;
  s.attempts.push({ id: 'a', conceptId: c.id, at: reviewed, lastReviewedBefore: reviewed - 4 * DAY_MS, halfLifeBefore: 4, halfLifeAfter: 8, correct: true });
  const concept = { ...c, halfLifeDays: 8, lastReviewedAt: reviewed };
  const segments = curveSegments(s, concept, NOW, 7);
  assert.equal(segments.length, 2);
  assert.ok(Math.abs(recallOnSegments(segments, reviewed - 1) - 0.5) < 1e-6);
  assert.equal(recallOnSegments(segments, reviewed), 1);
  assert.ok(Math.abs(recallOnSegments(segments, reviewed + 8 * DAY_MS) - 0.5) < 1e-9);
});
