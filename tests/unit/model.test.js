import test from 'node:test';
import assert from 'node:assert/strict';
import { train, modelHalfLife, chanceCorrect, learn, scorecard, examplesFrom } from '../../memorydecay_server/web/app/js/core/model.js';
import { recallProbability } from '../../memorydecay_server/web/app/js/core/memory.js';
import { MODEL, LEARNING, DAY_MS } from '../../memorydecay_server/web/app/js/core/config.js';

const START = LEARNING.startWeights;
const T0 = Date.UTC(2026, 0, 1);
const near = (a, b, eps) => assert.ok(Math.abs(a - b) <= eps, `${a} is not close to ${b}`);

/** Repeatable random numbers, so a failure can be reproduced. */
function randomFrom(seed) {
  let x = seed;
  return () => { x = (x * 48271) % 2147483647; return x / 2147483647; };
}
const stateOf = (starts, answers = []) => {
  const concepts = starts.map((s, i) => ({ id: `c${i}`, name: `c${i}`, halfLifeDays: s, startHalfLifeDays: s, lastReviewedAt: T0 }));
  const last = new Map();
  const attempts = answers.map(([c, day, correct]) => {
    const a = { conceptId: `c${c}`, at: T0 + day * DAY_MS, lastReviewedBefore: last.get(c) ?? T0, correct };
    last.set(c, a.at);
    return a;
  });
  return { concepts, attempts };
};
/** Answers from a pretend learner whose true weights are known. */
function pretend(truth, n, random) {
  return Array.from({ length: n }, () => {
    const e = { start: 4, right: Math.floor(random() * 4), wrong: Math.floor(random() * 3), days: random() * 20 };
    return { ...e, score: random() < chanceCorrect(truth, e) ? 1 : 0 };
  });
}

test('with no answers the model is the double-or-halve rule', () => {
  assert.deepEqual(train([]), [...START]);
  assert.equal(modelHalfLife(START, { start: 4, right: 0, wrong: 0 }), 4);
  assert.equal(modelHalfLife(START, { start: 4, right: 1, wrong: 0 }), 8);
  assert.equal(modelHalfLife(START, { start: 4, right: 0, wrong: 1 }), 2);
  near(recallProbability(2, 8), 0.8409, 1e-4);
});

test('half-lives stay inside the allowed range', () => {
  assert.equal(modelHalfLife(START, { start: 4, right: 50, wrong: 0 }), MODEL.maxHalfLifeDays);
  assert.equal(modelHalfLife(START, { start: 4, right: 0, wrong: 50 }), MODEL.minHalfLifeDays);
});

test('training finds the lowest cost: no small change to a weight does better', () => {
  const examples = pretend([1, 0.6, -0.4], 200, randomFrom(7));
  const cost = (w) => examples.reduce((sum, e) => {
    const p = chanceCorrect(w, e);
    return sum - Math.log(e.score ? p : 1 - p);
  }, w.reduce((sum, x, j) => sum + ((x - START[j]) / LEARNING.spread[j]) ** 2 / 2, 0));
  const best = train(examples);
  for (let j = 0; j < 3; j++) {
    for (const change of [-0.02, 0.02]) {
      const other = [...best];
      other[j] += change;
      assert.ok(cost(other) > cost(best), `weight ${j} could still improve`);
    }
  }
});

test('with enough answers it recovers the weights of a pretend learner', () => {
  const truth = [1.2, 0.5, -0.3];
  const found = train(pretend(truth, 4000, randomFrom(11)), START, 30);
  found.forEach((w, j) => near(w, truth[j], 0.15));
});

test('a learner who remembers well gets longer half-lives, on every concept', () => {
  const good = learn(stateOf([4, 4, 4], [[0, 5, true], [1, 5, true], [0, 15, true]]));
  const bad = learn(stateOf([4, 4, 4], [[0, 5, false], [1, 5, false], [0, 15, false]]));
  assert.ok(good.concepts[2].halfLifeDays > 4, 'an unseen concept also gains');
  assert.ok(bad.concepts[2].halfLifeDays < 4);
});

test('a surprising answer teaches more than an expected one', () => {
  const after = (day) => learn(stateOf([4], [[0, day, true]])).weights[0];
  assert.ok(after(8) > after(1));
  near(after(0), 0, 1e-6); // right after studying, a correct answer says nothing
});

test('a correct answer lengthens the half-life and a miss shortens it, for any history', () => {
  const random = randomFrom(3);
  for (let round = 0; round < 300; round++) {
    const answers = [];
    let day = 0;
    for (let i = Math.floor(random() * 30); i > 0; i--) answers.push([Math.floor(random() * 3), day += random() * 4, random() < 0.7]);
    const starts = [2, 4, 16];
    const before = learn(stateOf(starts, answers)).concepts[0].halfLifeDays;
    day += random() * 10;
    const right = learn(stateOf(starts, [...answers, [0, day, true]])).concepts[0].halfLifeDays;
    const wrong = learn(stateOf(starts, [...answers, [0, day, false]])).concepts[0].halfLifeDays;
    assert.ok(right >= before - 1e-6 && wrong <= before + 1e-6, `round ${round}: ${wrong} / ${before} / ${right}`);
    for (const h of [right, wrong]) assert.ok(h >= MODEL.minHalfLifeDays && h <= MODEL.maxHalfLifeDays);
  }
});

test('examples count only what happened before each answer', () => {
  const { examples } = examplesFrom(stateOf([4], [[0, 2, true], [0, 5, false], [0, 6, true]]));
  assert.deepEqual(examples.map((e) => [e.right, e.wrong, e.days, e.score]), [[0, 0, 2, 1], [1, 0, 3, 0], [1, 1, 1, 1]]);
});

test('the scorecard never uses the answer it is predicting', () => {
  const answers = Array.from({ length: 12 }, (_, i) => [i % 3, i + 1, i % 4 !== 0]);
  const flipped = answers.map((a, i) => (i === 11 ? [a[0], a[1], !a[2]] : a));
  const part = (list) => scorecard(stateOf([4, 4, 4], list), 1);
  const a = part(answers).model;
  const b = part(flipped).model;
  near(Math.sqrt(a) + Math.sqrt(b), 1, 1e-9); // same prediction p: errors are p and 1 - p
});

test('training on a thousand answers is quick', () => {
  const examples = pretend([1, 0.6, -0.4], 1000, randomFrom(5));
  const started = performance.now();
  train(examples);
  assert.ok(performance.now() - started < 200);
});
