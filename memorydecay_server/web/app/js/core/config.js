// Every tunable number in the memory model lives here, in one place.
// These are explicit, hand-chosen heuristics. They are NOT learned from data
// and NOT scientifically validated predictions about a particular person.

export const MODEL = Object.freeze({
  initialHalfLifeDays: 4, // starting guess for a brand-new concept
  correctFactor: 2, // correct answer: half-life doubles
  incorrectFactor: 0.5, // wrong answer: half-life is cut in half
  minHalfLifeDays: 0.5, // never forget faster than "50% in 12 hours"
  maxHalfLifeDays: 365, // never claim a memory lasts longer than a year
  dueThreshold: 0.7, // below 70% estimated recall: due for review
  urgentThreshold: 0.5, // below 50%: more likely forgotten than remembered
});

export const DAY_MS = 24 * 60 * 60 * 1000;
