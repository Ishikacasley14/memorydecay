// The memory engine: pure functions only. Nothing in this file knows about the
// screen, the browser or storage, which is why it can be tested on its own.
//
//   R(t) = 2^(-t / h)
//
//   R  estimated recall probability, 0 to 1
//   t  days since the concept was last learned or reviewed
//   h  half-life in days: the time for R to drop to 0.5

import { MODEL, DAY_MS } from './config.js';

/** Force any input into a usable half-life. Garbage becomes the default. */
export function clampHalfLife(h, model = MODEL) {
  if (typeof h !== 'number' || Number.isNaN(h)) return model.initialHalfLifeDays;
  return Math.min(model.maxHalfLifeDays, Math.max(model.minHalfLifeDays, h));
}

/** R(t) = 2^(-t/h). Throws on impossible inputs so that bugs are loud. */
export function recallProbability(elapsedDays, halfLifeDays) {
  if (!Number.isFinite(halfLifeDays) || halfLifeDays <= 0) {
    throw new RangeError(`Half-life must be a positive number, got ${halfLifeDays}`);
  }
  if (!Number.isFinite(elapsedDays)) {
    throw new RangeError(`Elapsed days must be a finite number, got ${elapsedDays}`);
  }
  // A negative gap can only mean the computer clock moved backwards.
  return 2 ** (-Math.max(0, elapsedDays) / halfLifeDays);
}

export function elapsedDays(fromMs, toMs) {
  return Math.max(0, (toMs - fromMs) / DAY_MS);
}

/** Estimated recall of a concept at a moment in time. */
export function recallAt(concept, nowMs) {
  return recallProbability(elapsedDays(concept.lastReviewedAt, nowMs), concept.halfLifeDays);
}

/**
 * Solve 2^(-t/h) = threshold for t. Taking log2 of both sides gives
 * t = h * log2(1 / threshold).
 */
export function daysUntilThreshold(halfLifeDays, threshold = MODEL.dueThreshold) {
  if (!(threshold > 0 && threshold <= 1)) {
    throw new RangeError(`Threshold must be above 0 and at most 1, got ${threshold}`);
  }
  if (!Number.isFinite(halfLifeDays) || halfLifeDays <= 0) {
    throw new RangeError(`Half-life must be a positive number, got ${halfLifeDays}`);
  }
  return halfLifeDays * Math.log2(1 / threshold);
}

/** The moment (ms) a concept is predicted to reach the review threshold. */
export function dueAt(concept, threshold = MODEL.dueThreshold) {
  return concept.lastReviewedAt + daysUntilThreshold(concept.halfLifeDays, threshold) * DAY_MS;
}

export function nextHalfLife(halfLifeDays, wasCorrect, model = MODEL) {
  const factor = wasCorrect ? model.correctFactor : model.incorrectFactor;
  return clampHalfLife(clampHalfLife(halfLifeDays, model) * factor, model);
}

/**
 * Apply one quiz answer and return a NEW concept (the input is not changed).
 *
 * The review clock restarts after BOTH outcomes. After a correct answer the
 * learner has just retrieved the idea; after a wrong one they have just read
 * the explanation. Either way the concept is fresh, so R returns to 1. The
 * difference between the two is how quickly it fades from here.
 */
export function applyReview(concept, wasCorrect, nowMs, model = MODEL) {
  return {
    ...concept,
    halfLifeDays: nextHalfLife(concept.halfLifeDays, wasCorrect, model),
    lastReviewedAt: nowMs,
  };
}

/** 'urgent' and 'attention' are both due for review; 'stable' is not. */
export function statusFor(recall, model = MODEL) {
  if (recall < model.urgentThreshold) return 'urgent';
  if (recall < model.dueThreshold) return 'attention';
  return 'stable';
}

export const isDue = (recall, model = MODEL) => recall < model.dueThreshold;
