// Decides WHAT to study next and explains WHY. Pure functions: they take a
// study state and a time, and return new values.

import { MODEL, DAY_MS } from './config.js';
import { recallAt, elapsedDays, statusFor, isDue, dueAt } from './memory.js';
import { learn } from './model.js';
import { DIFFICULTIES } from './catalog.js';

const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

export function formatDays(days) {
  if (days < 1 / 24) return 'less than an hour';
  if (days < 1) return plural(Math.round(days * 24), 'hour');
  const rounded = days < 10 ? Math.round(days * 10) / 10 : Math.round(days);
  return `${rounded} day${rounded === 1 ? '' : 's'}`;
}

/**
 * Rank every concept, most forgotten first.
 * When two concepts tie (for example, both were reviewed a second ago and sit
 * at 100%), the one that will fade faster goes first.
 */
export function rankConcepts(state, nowMs, model = MODEL) {
  const lastAttempt = new Map();
  for (const attempt of state.attempts) {
    const seen = lastAttempt.get(attempt.conceptId);
    if (!seen || attempt.at >= seen.at) lastAttempt.set(attempt.conceptId, attempt);
  }
  const cardCount = new Map();
  for (const card of state.flashcards) {
    cardCount.set(card.conceptId, (cardCount.get(card.conceptId) ?? 0) + 1);
  }
  return state.concepts
    .map((concept) => {
      const recall = recallAt(concept, nowMs);
      return {
        concept,
        recall,
        status: statusFor(recall, model),
        due: isDue(recall, model),
        dueAt: dueAt(concept, model.dueThreshold),
        elapsed: elapsedDays(concept.lastReviewedAt, nowMs),
        cardCount: cardCount.get(concept.id) ?? 0,
        lastAttempt: lastAttempt.get(concept.id) ?? null,
      };
    })
    .sort((a, b) =>
      a.recall - b.recall
      || a.concept.halfLifeDays - b.concept.halfLifeDays
      || a.concept.name.localeCompare(b.concept.name));
}

/**
 * A plain-English reason for a concept's place in the queue. The verdict can be
 * left out where the status is already shown beside it.
 */
export function explain(entry, nowMs, { model = MODEL, verdict = true } = {}) {
  const { concept, elapsed, lastAttempt, due } = entry;
  const gap = elapsed < 1 / 24 ? 'Reviewed within the last hour' : `Last reviewed ${formatDays(elapsed)} ago`;
  const base = `${gap}, with a half-life of ${formatDays(concept.halfLifeDays)}.`;
  const level = { easy: ' It is rated easy, so it started with a longer half-life.', hard: ' It is rated hard, so it started with a shorter half-life.' };
  const cause = !lastAttempt ? level[concept.difficulty] ?? ''
    : lastAttempt.correct ? ' You got it right last time, so it is fading more slowly.'
      : ' You missed it last time, so it is fading faster.';
  if (!due) {
    const left = Math.max(0, (entry.dueAt - nowMs) / DAY_MS);
    return `${base}${cause} Due in about ${formatDays(left)}.`;
  }
  if (!verdict) return `${base}${cause}`;
  const outcome = entry.status === 'urgent'
    ? ' It is now more likely forgotten than remembered.'
    : ` It has slipped below the ${Math.round(model.dueThreshold * 100)}% review line.`;
  return `${base}${cause}${outcome}`;
}

export function summarize(ranked) {
  const count = (status) => ranked.filter((entry) => entry.status === status).length;
  return {
    total: ranked.length,
    due: ranked.filter((entry) => entry.due).length,
    urgent: count('urgent'),
    attention: count('attention'),
    stable: count('stable'),
    // Simple average: every concept counts equally. Null when there is nothing.
    retention: ranked.length
      ? ranked.reduce((sum, entry) => sum + entry.recall, 0) / ranked.length
      : null,
  };
}

/** Fisher-Yates shuffle on a copy. `random` can be replaced in tests. */
export function shuffle(items, random = Math.random) {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/**
 * Build a quiz: weakest concept first, ONE question per concept. Asking twice
 * would change the half-life twice in a minute, which says nothing about
 * long-term memory. Within a concept, pick the least recently asked card. When
 * that is a tie, ask an easier one if the concept is due and a harder one if not.
 * With `extras`, the concept's other cards follow as practice that is marked
 * but does not change the memory estimate.
 */
export function buildQuiz(state, nowMs, {
  scope = 'due', conceptId = null, subjectId = null, limit = 5, extras = false, random = Math.random,
} = {}) {
  const lastAsked = new Map();
  for (const a of state.attempts) {
    lastAsked.set(a.cardId, Math.max(lastAsked.get(a.cardId) ?? 0, a.at));
  }
  return rankConcepts(state, nowMs)
    .filter((entry) => entry.cardCount > 0)
    .filter((entry) => (conceptId ? entry.concept.id === conceptId : scope === 'all' || entry.due))
    .filter((entry) => !subjectId || entry.concept.subjectId === subjectId)
    .slice(0, limit)
    .flatMap(({ concept, due }) => {
      const level = (card) => Math.max(0, DIFFICULTIES.indexOf(card.difficulty)) * (due ? 1 : -1);
      const cards = state.flashcards
        .filter((card) => card.conceptId === concept.id)
        .sort((a, b) => (lastAsked.get(a.id) ?? 0) - (lastAsked.get(b.id) ?? 0) || level(a) - level(b));
      return (extras ? cards : cards.slice(0, 1)).map((card, i) => ({
        conceptId: concept.id,
        cardId: card.id,
        practice: i > 0,
        // Remember original positions so the stored answer stays meaningful.
        options: shuffle(card.options.map((text, index) => ({ text, index })), random),
      }));
    });
}

/**
 * "What if?" Answer one concept right or wrong now, then look `days` ahead.
 * Works on copies, so nothing is saved.
 */
export function compareOutcomes(state, conceptId, nowMs, days) {
  const later = nowMs + days * DAY_MS;
  const outcome = (wasCorrect) => {
    const { lastReviewedAt } = state.concepts.find((c) => c.id === conceptId);
    const answer = { conceptId, at: nowMs, lastReviewedBefore: lastReviewedAt, correct: wasCorrect };
    const concepts = learn({ ...state, attempts: [...state.attempts, answer] }).concepts
      .map((c) => (c.id === conceptId ? { ...c, lastReviewedAt: nowMs } : c));
    const ranked = rankConcepts({ ...state, concepts }, later);
    const position = ranked.findIndex((entry) => entry.concept.id === conceptId);
    return { ...ranked[position], rank: position + 1, total: ranked.length };
  };
  return { correct: outcome(true), missed: outcome(false) };
}
