// Every tunable number in the memory model lives here, in one place.
// The hand-chosen numbers in MODEL are only a starting point: model.js adjusts
// them to each learner's answers. Nothing here is scientifically validated.

export const MODEL = Object.freeze({
  initialHalfLifeDays: 4, // starting guess for a brand-new concept
  minHalfLifeDays: 0.5, // never forget faster than "50% in 12 hours"
  maxHalfLifeDays: 365, // never claim a memory lasts longer than a year
  dueThreshold: 0.7, // below 70% estimated recall: due for review
  urgentThreshold: 0.5, // below 50%: more likely forgotten than remembered
  // Hard topics start shorter, so they come back sooner. A guess, like the 4 days.
  difficultyFactor: Object.freeze({ easy: 1.5, medium: 1, hard: 2 / 3 }),
});

export const DAY_MS = 24 * 60 * 60 * 1000;

// How the personal model learns. `spread` says how far each weight may drift
// from its start: a small number trusts the starting rule for longer.
export const LEARNING = Object.freeze({
  startWeights: Object.freeze([0, 1, -1]), // shift, up, down: the double-or-halve rule
  spread: Object.freeze([1, 0.5, 0.5]),
  slip: 0.08, // chance of a wrong answer even when the idea is fresh
  steps: 8, // training passes; it normally settles sooner
});
