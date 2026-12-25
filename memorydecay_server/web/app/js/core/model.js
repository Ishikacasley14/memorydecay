// The personal memory model: a small statistical model that is trained in the
// browser on this learner's own answers. Pure functions, no libraries.
//
//   log2(h) = s + shift + up * right + down * wrong      half-life regression
//   P(correct answer) = (1 - slip) * 2^(-t / h)
//
//   s      log2 of the half-life that the concept started with
//   right  earlier correct answers on the concept, wrong: earlier missed ones
//   t      days since the last review
//   shift, up, down   the three weights that are learned
//
// Before the first answer the weights are (0, 1, -1). Adding 1 to log2(h) is the
// same as doubling h, so the model starts out as the double-or-halve rule. Each
// answer then moves the weights towards what this learner really remembers.

import { MODEL, LEARNING, DAY_MS } from './config.js';

const LN2 = Math.LN2;
const START = LEARNING.startWeights;
const PULL = LEARNING.spread.map((s) => 1 / (s * s));
const clamp = (x, low, high) => Math.min(high, Math.max(low, x));

/** A correct answer may never shorten a half-life, nor a miss lengthen it. */
const allowed = ([shift, up, down]) => [shift, Math.max(0, up), Math.min(0, down)];

/** The half-life in days that the weights give for one answer history. */
export function modelHalfLife(weights, { start, right, wrong }) {
  const log = Math.log2(start) + weights[0] + weights[1] * right + weights[2] * wrong;
  return clamp(2 ** log, MODEL.minHalfLifeDays, MODEL.maxHalfLifeDays);
}

/** Chance of a correct answer: remembered, and no slip while answering. */
export function chanceCorrect(weights, example) {
  return (1 - LEARNING.slip) * 2 ** (-example.days / modelHalfLife(weights, example));
}

/** How badly the weights fit: surprise at the answers + distance from the start. */
function cost(weights, examples) {
  let sum = 0;
  for (let j = 0; j < 3; j++) sum += PULL[j] * (weights[j] - START[j]) ** 2 / 2;
  for (const e of examples) {
    const p = Math.max(1e-6, chanceCorrect(weights, e));
    sum -= e.score * Math.log(p) + (1 - e.score) * Math.log(1 - p);
  }
  return sum;
}

/** Solve the 3 by 3 system A x = b (A is symmetric and positive definite). */
function solve(A, b) {
  const m = A.map((row, i) => [...row, b[i]]);
  for (let i = 0; i < 3; i++) {
    for (let r = i + 1; r < 3; r++) {
      const f = m[r][i] / m[i][i];
      for (let c = i; c < 4; c++) m[r][c] -= f * m[i][c];
    }
  }
  const x = [0, 0, 0];
  for (let i = 2; i >= 0; i--) {
    x[i] = m[i][3];
    for (let c = i + 1; c < 3; c++) x[i] -= m[i][c] * x[c];
    x[i] /= m[i][i];
  }
  return x;
}

/**
 * Train: find the weights with the lowest cost, using Newton-style steps.
 * Each example is { start, right, wrong, days, score }, where score is 1 for a
 * correct answer and 0 for a miss. With no examples, the start weights win.
 */
export function train(examples, from = START, steps = LEARNING.steps) {
  let weights = [...from];
  let best = cost(weights, examples);
  for (let step = 0; step < steps; step++) {
    const slope = weights.map((w, j) => PULL[j] * (w - START[j]));
    const bend = PULL.map((p, i) => PULL.map((_, j) => (i === j ? p : 0)));
    for (const e of examples) {
      const h = modelHalfLife(weights, e);
      if (h === MODEL.minHalfLifeDays || h === MODEL.maxHalfLifeDays) continue; // at a limit: nothing to learn
      const p = Math.max(1e-6, (1 - LEARNING.slip) * 2 ** (-e.days / h));
      const dp = p * LN2 * LN2 * e.days / h; // change in p per unit of log2(h)
      const x = [1, e.right, e.wrong];
      const error = (p - e.score) / (p * (1 - p)) * dp;
      const weight = dp * dp / (p * (1 - p));
      for (let i = 0; i < 3; i++) {
        slope[i] += error * x[i];
        for (let j = 0; j < 3; j++) bend[i][j] += weight * x[i] * x[j];
      }
    }
    const move = solve(bend, slope);
    let next = null;
    for (let size = 1; size > 0.01; size /= 2) { // shorten a step that overshoots
      const tried = allowed(weights.map((w, j) => w - size * move[j]));
      const value = cost(tried, examples);
      if (value < best - 1e-9) { next = tried; best = value; break; }
    }
    if (!next) break;
    weights = next;
  }
  return weights;
}

/** Turn the saved answers into training examples, oldest first. */
export function examplesFrom(state) {
  const seen = new Map(state.concepts.map((c) => [c.id, { start: c.startHalfLifeDays, right: 0, wrong: 0 }]));
  const examples = [];
  for (const a of [...state.attempts].sort((x, y) => x.at - y.at)) {
    const history = seen.get(a.conceptId);
    if (!history) continue;
    examples.push({ ...history, days: Math.max(0, a.at - a.lastReviewedBefore) / DAY_MS, score: a.correct ? 1 : 0 });
    history[a.correct ? 'right' : 'wrong']++;
  }
  return { examples, histories: seen };
}

/**
 * Train on every saved answer and give each concept its new half-life. This is
 * what makes the app learn: one answer can change what it expects of the others.
 */
export function learn(state) {
  const { examples, histories } = examplesFrom(state);
  const weights = train(examples);
  return {
    weights,
    concepts: state.concepts.map((c) => ({ ...c, halfLifeDays: modelHalfLife(weights, histories.get(c.id)) })),
  };
}

/**
 * An honest score. Each answer is predicted using only the answers before it,
 * then compared with what happened. Lower is better: 0 is perfect, and always
 * saying 50% scores 0.25. The two other scores show whether learning helps.
 */
export function scorecard(state, last = 200) {
  const { examples } = examplesFrom(state);
  const first = Math.max(0, examples.length - last);
  const sum = { model: 0, rule: 0, average: 0 };
  let weights = START;
  let correct = 0;
  examples.forEach((e, i) => {
    if (i >= first) {
      weights = train(examples.slice(0, i), weights);
      const miss = (p) => (p - e.score) ** 2;
      sum.model += miss(chanceCorrect(weights, e));
      sum.rule += miss(2 ** (-e.days / modelHalfLife(START, e)));
      sum.average += miss((correct + 1) / (i + 2)); // this learner's average so far
    }
    correct += e.score;
  });
  const count = examples.length - first;
  return { count, model: sum.model / count, rule: sum.rule / count, average: sum.average / count };
}
