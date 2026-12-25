// The shape of saved data, and the rules it must obey. Everything read from
// localStorage passes through `repairState`, because a browser can hold data
// that is old, hand-edited or half-written.

import { MODEL } from '../core/config.js';
import { clampHalfLife } from '../core/memory.js';
import { DIFFICULTIES } from '../core/catalog.js';

export const SCHEMA_VERSION = 1;
export const LIMITS = Object.freeze({ name: 80, note: 300, question: 300, option: 160, explanation: 500, code: 2000, url: 600, id: 300, bookmarks: 1000 });

export class ValidationError extends Error {
  constructor(field, message) {
    super(message);
    this.name = 'ValidationError';
    this.field = field;
  }
}

export const newId = () => globalThis.crypto?.randomUUID?.()
  ?? `id-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;

export function emptyState() {
  return {
    version: SCHEMA_VERSION,
    settings: { initialHalfLifeDays: MODEL.initialHalfLifeDays },
    simulatedDays: 0,
    subjects: [],
    concepts: [],
    flashcards: [],
    attempts: [],
    bookmarks: [], // [{ id, name, at }]: only links into the catalog, never a copy of it
  };
}

export function cleanText(value, field, { max, required = true, label = field }) {
  const text = typeof value === 'string' ? value.trim() : '';
  if (required && !text) throw new ValidationError(field, `${label} can't be empty.`);
  if (text.length > max) throw new ValidationError(field, `${label} must be ${max} characters or fewer.`);
  return text;
}

export function cleanHalfLife(value) {
  const h = typeof value === 'string' && value.trim() === '' ? NaN : Number(value);
  if (!Number.isFinite(h) || h < MODEL.minHalfLifeDays || h > MODEL.maxHalfLifeDays) {
    throw new ValidationError('halfLife',
      `Enter a half-life between ${MODEL.minHalfLifeDays} and ${MODEL.maxHalfLifeDays} days.`);
  }
  return h;
}

/** Where a concept came from. Only web links are allowed, never javascript: ones. */
export function cleanSource(source) {
  if (source === null || source === undefined) return null;
  const url = cleanText(source.url, 'source', { max: LIMITS.url, label: 'Source link' });
  if (!/^https:\/\/[^\s]+$/.test(url)) throw new ValidationError('source', 'The source link must start with https://.');
  return { title: cleanText(source.title, 'source', { max: LIMITS.id, label: 'Source title' }), url };
}

const cleanBookmark = (b) => ({
  id: cleanText(b.id, 'id', { max: LIMITS.id }), name: cleanText(b.name, 'name', { max: LIMITS.id }), at: b.at,
});

/** A question may include code. Its indentation matters, so only the end is trimmed. */
function cleanCode(code) {
  const text = typeof code === 'string' ? code.replace(/\s+$/, '') : '';
  if (text.length > LIMITS.code) throw new ValidationError('code', `Code must be ${LIMITS.code} characters or fewer.`);
  return text;
}

export function cleanCard({ question, options, correctIndex, explanation, code, origin, difficulty }) {
  const q = cleanText(question, 'question', { max: LIMITS.question, label: 'Question' });
  if (!Array.isArray(options)) throw new ValidationError('options', 'Add at least two answer choices.');
  // Drop blank choices while keeping track of which one is correct.
  const kept = options
    .map((text, index) => ({ text: typeof text === 'string' ? text.trim() : '', index }))
    .filter((o) => o.text);
  if (kept.length < 2) throw new ValidationError('options', 'Add at least two answer choices.');
  if (kept.length > 4) throw new ValidationError('options', 'Use at most four answer choices.');
  kept.forEach((o) => cleanText(o.text, 'options', { max: LIMITS.option, label: 'Each answer' }));
  if (new Set(kept.map((o) => o.text.toLowerCase())).size !== kept.length) {
    throw new ValidationError('options', 'Two answer choices are the same.');
  }
  const correct = kept.findIndex((o) => o.index === correctIndex);
  if (correct < 0) throw new ValidationError('options', 'Mark one filled-in choice as the correct answer.');
  return {
    question: q,
    options: kept.map((o) => o.text),
    correctIndex: correct,
    explanation: cleanText(explanation, 'explanation', { max: LIMITS.explanation, label: 'Explanation' }),
    ...(cleanCode(code) && { code: cleanCode(code) }),
    ...(['catalog', 'ai', 'opentdb'].includes(origin) && { origin }),
    ...(DIFFICULTIES.includes(difficulty) && { difficulty }),
  };
}

const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const isTime = (v) => Number.isFinite(v) && v > 0 && v < 8.64e15;
const isId = (v) => typeof v === 'string' && v.length > 0;

/**
 * Turn unknown data into a valid state. Bad records are dropped one by one, so
 * a single damaged flashcard does not cost the learner everything else.
 * Returns null when the data isn't recognisable at all.
 */
export function repairState(raw, nowMs) {
  if (!isObject(raw) || raw.version !== SCHEMA_VERSION) return null;
  if (!['subjects', 'concepts', 'flashcards', 'attempts'].some((k) => Array.isArray(raw[k]))) return null;

  const state = emptyState();
  let dropped = 0;
  const collect = (key, convert) => {
    const seen = new Set();
    for (const item of Array.isArray(raw[key]) ? raw[key] : []) {
      let clean = null;
      try { clean = isObject(item) && isId(item.id) && !seen.has(item.id) ? convert(item) : null; } catch { /* dropped below */ }
      if (clean) { seen.add(item.id); state[key].push(clean); } else dropped++;
    }
    if (raw[key] !== undefined && !Array.isArray(raw[key])) dropped++;
    return seen;
  };

  const h0 = Number(raw.settings?.initialHalfLifeDays);
  state.settings.initialHalfLifeDays = clampHalfLife(h0 > 0 ? h0 : NaN);
  state.simulatedDays = Number.isFinite(raw.simulatedDays) ? Math.min(3650, Math.max(0, raw.simulatedDays)) : 0;
  const time = (v, fallback) => (isTime(v) ? v : fallback);

  const subjectIds = collect('subjects', (s) => ({
    id: s.id, name: cleanText(s.name, 'name', { max: LIMITS.name }), createdAt: time(s.createdAt, nowMs),
  }));
  // A damaged source link should not cost the learner the whole concept.
  const sourceOf = (c) => { try { return cleanSource(c.source); } catch { return null; } };
  // Data saved before the app had a model doesn't say where a concept started.
  // The half-life before its first answer does.
  const firstHalfLife = (c) => (Array.isArray(raw.attempts) ? raw.attempts : [])
    .filter((a) => isObject(a) && a.conceptId === c.id && isTime(a.at) && a.halfLifeBefore > 0)
    .sort((a, b) => a.at - b.at)[0]?.halfLifeBefore ?? c.halfLifeDays;
  const conceptIds = collect('concepts', (c) => (!subjectIds.has(c.subjectId) ? null : {
    id: c.id,
    subjectId: c.subjectId,
    name: cleanText(c.name, 'name', { max: LIMITS.name }),
    note: cleanText(c.note, 'note', { max: LIMITS.note, required: false }),
    halfLifeDays: clampHalfLife(c.halfLifeDays),
    startHalfLifeDays: clampHalfLife(c.startHalfLifeDays ?? firstHalfLife(c)),
    lastReviewedAt: time(c.lastReviewedAt, nowMs),
    createdAt: time(c.createdAt, nowMs),
    ...(isId(c.catalogId) && c.catalogId.length <= LIMITS.id && { catalogId: c.catalogId }),
    ...(DIFFICULTIES.includes(c.difficulty) && { difficulty: c.difficulty }),
    ...(sourceOf(c) && { source: sourceOf(c) }),
  }));
  collect('bookmarks', (b) => cleanBookmark({ ...b, at: time(b.at, nowMs) }));
  state.bookmarks.length = Math.min(state.bookmarks.length, LIMITS.bookmarks);
  collect('flashcards', (f) => (!conceptIds.has(f.conceptId) ? null : {
    id: f.id, conceptId: f.conceptId, ...cleanCard(f), createdAt: time(f.createdAt, nowMs),
  }));
  collect('attempts', (a) => {
    const valid = conceptIds.has(a.conceptId) && isTime(a.at) && isTime(a.lastReviewedBefore)
      && a.lastReviewedBefore <= a.at && typeof a.correct === 'boolean'
      && a.halfLifeBefore > 0 && a.halfLifeAfter > 0
      && a.recallBefore >= 0 && a.recallBefore <= 1;
    return !valid ? null : {
      id: a.id,
      sessionId: isId(a.sessionId) ? a.sessionId : 'unknown',
      conceptId: a.conceptId,
      cardId: isId(a.cardId) ? a.cardId : 'unknown',
      at: a.at,
      selectedIndex: Number.isInteger(a.selectedIndex) ? a.selectedIndex : null,
      correct: a.correct,
      recallBefore: a.recallBefore,
      halfLifeBefore: clampHalfLife(a.halfLifeBefore),
      halfLifeAfter: clampHalfLife(a.halfLifeAfter),
      lastReviewedBefore: a.lastReviewedBefore,
    };
  });
  return { state, dropped };
}
