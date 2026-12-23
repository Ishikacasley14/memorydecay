// Read-only summaries of past attempts, plus the points for the curve chart.

import { DAY_MS } from './config.js';
import { recallProbability, recallAt } from './memory.js';

/** Quiz accuracy, or null when there are no attempts (never a made-up 0%). */
export function accuracy(attempts) {
  if (!attempts.length) return null;
  return attempts.filter((a) => a.correct).length / attempts.length;
}

export const attemptsFor = (state, conceptId) =>
  state.attempts.filter((a) => a.conceptId === conceptId).sort((a, b) => a.at - b.at);

/**
 * Rebuild a concept's forgetting curve as a list of segments. Each review ends
 * one segment and starts another at 100%. The last segment uses the current
 * half-life and runs `forwardDays` into the future.
 */
export function curveSegments(state, concept, nowMs, forwardDays = 14, historyDays = 45) {
  const segments = [];
  for (const a of attemptsFor(state, concept.id)) {
    segments.push({ from: a.lastReviewedBefore, to: a.at, halfLifeDays: a.halfLifeBefore, endedBy: a });
  }
  segments.push({
    from: concept.lastReviewedAt,
    to: nowMs + forwardDays * DAY_MS,
    halfLifeDays: concept.halfLifeDays,
    endedBy: null,
  });
  const earliest = nowMs - historyDays * DAY_MS;
  return segments.filter((s) => s.to >= earliest);
}

export function recallOnSegments(segments, atMs) {
  for (let i = segments.length - 1; i >= 0; i--) {
    const s = segments[i];
    if (atMs >= s.from) return recallProbability((atMs - s.from) / DAY_MS, s.halfLifeDays);
  }
  return null;
}

/** Day-by-day forecast for the table that sits beside the chart. */
export function forecast(concept, nowMs, days) {
  return days.map((d) => ({ day: d, at: nowMs + d * DAY_MS, recall: recallAt(concept, nowMs + d * DAY_MS) }));
}
