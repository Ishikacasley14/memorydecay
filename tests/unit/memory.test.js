import test from 'node:test';
import assert from 'node:assert/strict';
import {
  recallProbability, recallAt, clampHalfLife, nextHalfLife, applyReview,
  daysUntilThreshold, dueAt, statusFor, isDue, elapsedDays,
} from '../../memorydecay_server/web/app/js/core/memory.js';
import { MODEL, DAY_MS } from '../../memorydecay_server/web/app/js/core/config.js';
import { createClock } from '../../memorydecay_server/web/app/js/core/clock.js';

const near = (a, b, eps = 1e-9) => assert.ok(Math.abs(a - b) <= eps, `${a} is not close to ${b}`);
const T0 = Date.UTC(2026, 0, 1);
const concept = (h = 4) => ({ id: 'c', halfLifeDays: h, lastReviewedAt: T0 });

test('R(0) = 1 for any half-life', () => {
  for (const h of [0.5, 2, 4, 365]) assert.equal(recallProbability(0, h), 1);
});

test('R(h) = 0.5 for any half-life', () => {
  for (const h of [0.5, 2, 4, 365]) assert.equal(recallProbability(h, h), 0.5);
});

test('recall strictly declines as time passes and stays in (0, 1]', () => {
  let previous = Infinity;
  for (let t = 0; t <= 60; t += 0.5) {
    const r = recallProbability(t, 4);
    assert.ok(r < previous && r > 0 && r <= 1);
    previous = r;
  }
});

test('a longer half-life means higher recall at the same moment', () => {
  assert.ok(recallProbability(3, 8) > recallProbability(3, 4));
});

test('h = 4: correct review gives 8, missed review gives 2', () => {
  assert.equal(MODEL.initialHalfLifeDays, 4);
  assert.equal(applyReview(concept(), true, T0).halfLifeDays, 8);
  assert.equal(applyReview(concept(), false, T0).halfLifeDays, 2);
});

test('two days after those reviews: about 84% versus exactly 50%', () => {
  const reviewTime = T0 + 3 * DAY_MS;
  const later = reviewTime + 2 * DAY_MS;
  const right = applyReview(concept(), true, reviewTime);
  const wrong = applyReview(concept(), false, reviewTime);
  near(recallAt(right, later), 0.8409, 1e-4);
  near(recallAt(wrong, later), 0.5);
});

test('both outcomes restart the review clock, and the input is not mutated', () => {
  const before = concept();
  const now = T0 + 5 * DAY_MS;
  for (const outcome of [true, false]) {
    const after = applyReview(before, outcome, now);
    assert.equal(after.lastReviewedAt, now);
    assert.equal(recallAt(after, now), 1);
  }
  assert.deepEqual(before, concept());
});

test('half-life never leaves its allowed range', () => {
  let h = 4;
  for (let i = 0; i < 50; i++) h = nextHalfLife(h, true);
  assert.equal(h, MODEL.maxHalfLifeDays);
  for (let i = 0; i < 50; i++) h = nextHalfLife(h, false);
  assert.equal(h, MODEL.minHalfLifeDays);
});

test('clampHalfLife repairs garbage', () => {
  assert.equal(clampHalfLife(NaN), 4);
  assert.equal(clampHalfLife(undefined), 4);
  assert.equal(clampHalfLife('8'), 4);
  assert.equal(clampHalfLife(0), MODEL.minHalfLifeDays);
  assert.equal(clampHalfLife(-3), MODEL.minHalfLifeDays);
  assert.equal(clampHalfLife(Infinity), MODEL.maxHalfLifeDays);
});

test('the formula rejects impossible inputs', () => {
  for (const h of [0, -1, NaN, Infinity]) assert.throws(() => recallProbability(1, h), RangeError);
  assert.throws(() => recallProbability(NaN, 4), RangeError);
  assert.throws(() => daysUntilThreshold(4, 0), RangeError);
  assert.throws(() => daysUntilThreshold(0), RangeError);
});

test('a clock that moved backwards never yields recall above 1', () => {
  assert.equal(elapsedDays(T0, T0 - DAY_MS), 0);
  assert.equal(recallAt(concept(), T0 - DAY_MS), 1);
});

test('daysUntilThreshold is the inverse of the recall formula', () => {
  for (const h of [0.5, 4, 90]) near(recallProbability(daysUntilThreshold(h, 0.7), h), 0.7);
  near(recallAt(concept(), dueAt(concept())), 0.7, 1e-6);
});

test('status bands: 70% is stable, just below is due, below 50% is urgent', () => {
  assert.equal(statusFor(0.7), 'stable');
  assert.equal(isDue(0.7), false);
  assert.equal(statusFor(0.6999), 'attention');
  assert.equal(isDue(0.6999), true);
  assert.equal(statusFor(0.5), 'attention');
  assert.equal(statusFor(0.4999), 'urgent');
});

test('clock: the simulated offset moves time, and zero offset is real time', () => {
  let offset = 0;
  const clock = createClock({ getOffsetDays: () => offset, source: () => T0 });
  assert.equal(clock.now(), T0);
  assert.equal(clock.isSimulated(), false);
  offset = 2;
  assert.equal(clock.now(), T0 + 2 * DAY_MS);
  assert.equal(clock.isSimulated(), true);
});
