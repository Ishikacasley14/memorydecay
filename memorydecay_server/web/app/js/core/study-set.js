// Puts a study set together from two kinds of question: the app's own catalog
// and Open Trivia DB. Pure functions, so every rule here can be tested.
//
// Questions stay grouped by what they test. A question about sorting must not
// change the memory estimate of an unrelated topic.

import { searchCatalog, DIFFICULTIES } from './catalog.js';
import { shuffle } from './scheduler.js';

const plain = (text) => text.toLowerCase().normalize('NFKD').replace(/[^\p{L}\p{N}+#]+/gu, ' ').trim();

/** Does a question mention every word of the topic? Whole words only. */
export function mentions(card, topic) {
  const words = plain(topic).split(' ').filter(Boolean);
  const text = ` ${plain(`${card.question} ${card.options[card.correctIndex]}`)} `;
  return words.length > 0 && words.every((w) => text.includes(` ${w} `));
}

/** Catalog concepts with a quiz that fit the topic or, failing that, the subjects. */
export function catalogChoices(index, { topic = '', difficulty = '', subjects = [] }) {
  const ready = (list) => list.filter((c) => c.questions > 0);
  if (topic.trim()) return ready(searchCatalog(index, { query: topic, difficulty }));
  return ready(index.concepts).filter((c) => (!subjects.length || subjects.includes(c.subject)) && (!difficulty || c.difficulty === difficulty));
}

/**
 * Choose `count` questions. Built-in ones on the topic come first, but fill at
 * most half when trivia can fill the rest. Then trivia that mentions the topic,
 * then trivia from the category.
 * `builtIn` is [{ topic, cards }], ready for the library.
 */
export function assemble({ builtIn, trivia, topic = '', category, difficulty = '', count, known = new Set(), random = Math.random }) {
  const fresh = (card) => !known.has(card.question.toLowerCase());
  const pool = shuffle(trivia.filter((c) => fresh(c) && (!difficulty || c.difficulty === difficulty)), random);
  const own = builtIn.map((g) => ({ ...g, cards: g.cards.filter(fresh) })).filter((g) => g.cards.length);
  const ownTotal = own.reduce((n, g) => n + g.cards.length, 0);
  let room = Math.min(ownTotal, Math.max(Math.floor(count / 2), count - pool.length));
  let left = count - room;

  const groups = [];
  // One question per topic first, then a second round, so a set covers more.
  const quota = own.map(() => 0);
  while (room > 0) {
    own.forEach((g, i) => { if (room > 0 && quota[i] < g.cards.length) { quota[i]++; room--; } });
  }
  own.forEach((g, i) => { if (quota[i]) groups.push({ ...g, cards: g.cards.slice(0, quota[i]) }); });
  const take = (cards, name) => {
    const chosen = cards.slice(0, left);
    left -= chosen.length;
    if (chosen.length) groups.push({ topic: { name, trivia: true }, cards: chosen });
  };
  const about = topic.trim() ? pool.filter((c) => mentions(c, topic)) : [];
  const subject = topic.trim();
  take(about, `${subject.charAt(0).toUpperCase()}${subject.slice(1)} trivia`);
  take(pool.filter((c) => !about.includes(c)), `${category} trivia`);
  return groups;
}

/** The typical difficulty of some cards: the middle of their levels. */
export function overallDifficulty(cards) {
  const levels = cards.map((c) => DIFFICULTIES.indexOf(c.difficulty)).filter((n) => n >= 0);
  return levels.length ? DIFFICULTIES[Math.round(levels.reduce((a, b) => a + b, 0) / levels.length)] : null;
}
