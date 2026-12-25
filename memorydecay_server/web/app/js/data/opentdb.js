// Imports multiple-choice questions from Open Trivia DB, straight from the
// browser. It needs no key. It allows one request every 5 seconds, so requests
// wait their turn, and each category's questions are kept for a week.
//
// The questions are written by its community and shared under CC BY-SA 4.0, so
// every imported card says where it came from.

import { cleanCard, ValidationError } from './schema.js';

export const TRIVIA_KEY = 'memorydecay.trivia.v1';
export const TRIVIA_SITE = 'https://opentdb.com/';
export const CATEGORIES = [
  { id: 18, name: 'Computers', subjects: ['python', 'algorithms', 'systems', 'databases'] },
  { id: 19, name: 'Mathematics', subjects: ['mathematics', 'statistics'] },
  { id: 17, name: 'Science and nature', subjects: ['learning-science', 'statistics'] },
  { id: 9, name: 'General knowledge', subjects: [] },
  { id: 22, name: 'Geography', subjects: [] },
  { id: 23, name: 'History', subjects: [] },
];
const GAP_MS = 5_200;
const WEEK_MS = 7 * 86_400_000;
const SIZES = [50, 20]; // a category with fewer questions than asked for returns none

export class TriviaError extends Error {
  constructor(message) { super(message); this.name = 'TriviaError'; }
}

/** One API result as a flashcard, or null when it can't be used. */
function toCard(item) {
  try {
    const read = (value) => decodeURIComponent(value);
    const correct = read(item.correct_answer);
    const options = [correct, ...item.incorrect_answers.map(read)];
    // Move the right answer around, so it isn't always first in the preview.
    const at = read(item.question).length % options.length;
    [options[0], options[at]] = [options[at], options[0]];
    return cleanCard({
      question: read(item.question), options, correctIndex: at, difficulty: item.difficulty, origin: 'opentdb',
      explanation: `Open Trivia DB lists \u201c${correct}\u201d as the answer. It gives no further explanation.`,
    });
  } catch (error) {
    if (error instanceof ValidationError || error instanceof URIError || error instanceof TypeError) return null;
    throw error;
  }
}

export function createTrivia({
  area, fetcher = (...a) => fetch(...a), now = Date.now, wait = (ms) => new Promise((done) => { setTimeout(done, ms); }), timeoutMs = 10_000,
} = {}) {
  let queue = Promise.resolve();
  let lastCall = -Infinity;

  const readCache = () => {
    try {
      const all = JSON.parse(area.getItem(TRIVIA_KEY));
      return all && typeof all === 'object' && !Array.isArray(all) ? all : {};
    } catch { return {}; }
  };
  // Stored questions are checked again on the way out, like all saved data.
  const cached = (id) => {
    const hit = readCache()[id];
    if (!Number.isFinite(hit?.at) || !Array.isArray(hit.cards)) return null;
    const cards = hit.cards.flatMap((c) => { try { return [cleanCard(c)]; } catch { return []; } });
    return cards.length ? { at: hit.at, cards } : null;
  };

  async function request(category, amount) {
    const early = lastCall + GAP_MS - now();
    if (early > 0) await wait(early);
    lastCall = now();
    const stop = new AbortController();
    const timer = setTimeout(() => stop.abort(), timeoutMs);
    try {
      const query = new URLSearchParams({ amount, category, type: 'multiple', encode: 'url3986' });
      const response = await fetcher(`${TRIVIA_SITE}api.php?${query}`, { signal: stop.signal, credentials: 'omit' });
      if (response.status === 429) return { response_code: 5 };
      if (!response.ok) throw new TriviaError(`Open Trivia DB returned an error (${response.status}).`);
      return await response.json();
    } catch (error) {
      if (error instanceof TriviaError) throw error;
      throw new TriviaError(stop.signal.aborted ? 'Open Trivia DB took too long to answer.' : 'Open Trivia DB can\u2019t be reached.');
    } finally {
      clearTimeout(timer);
    }
  }

  async function download(category) {
    let size = 0;
    for (let tries = 0; tries < 3; tries++) {
      const body = await request(category, SIZES[size]);
      const cards = Array.isArray(body?.results) ? body.results.map(toCard).filter(Boolean) : [];
      if (body?.response_code === 0 && cards.length) {
        try { area.setItem(TRIVIA_KEY, JSON.stringify({ ...readCache(), [category]: { at: now(), cards } })); } catch { /* not cached */ }
        return cards;
      }
      if (body?.response_code === 1 && size < SIZES.length - 1) size++;
      else if (body?.response_code !== 5) throw new TriviaError('Open Trivia DB sent no usable questions.');
    }
    throw new TriviaError('Open Trivia DB is receiving too many requests.');
  }

  return {
    /** Questions of one category. `enough` says whether the saved ones will do. */
    questions(category, enough = () => true) {
      const mine = queue.then(async () => {
        const saved = cached(category);
        if (saved && now() - saved.at < WEEK_MS && enough(saved.cards)) return saved.cards;
        try { return await download(category); } catch (error) {
          if (saved && error instanceof TriviaError) return saved.cards;
          throw error;
        }
      });
      queue = mine.catch(() => {});
      return mine;
    },
  };
}
