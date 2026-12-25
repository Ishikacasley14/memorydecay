// The store holds the current study state and is the only way to change it.
// Every change: validate, build a new state, save it, tell the interface.

import { DAY_MS } from '../core/config.js';
import { createClock } from '../core/clock.js';
import { recallAt, startHalfLife } from '../core/memory.js';
import { learn } from '../core/model.js';
import {
  emptyState, newId, cleanText, cleanCard, cleanHalfLife, cleanSource, LIMITS, ValidationError,
} from './schema.js';
import { createStorage, KEYS } from './storage.js';
import { sampleState } from './samples.js';
import { findInLibrary } from '../core/catalog.js';

export function createStore({ area, source = Date.now } = {}) {
  const storage = createStorage(area);
  const listeners = new Set();
  let mode = storage.getMode();
  let state;
  let notice = null;

  // Only the demo state may shift time. Real mode always has a zero offset.
  const clock = createClock({
    source,
    getOffsetDays: () => (mode === 'demo' ? state?.simulatedDays ?? 0 : 0),
  });
  const key = () => (mode === 'demo' ? KEYS.demo : KEYS.real);

  function load() {
    const result = storage.load(key(), () => sampleState(source()), source());
    state = { ...result.state, concepts: learn(result.state).concepts };
    if (result.notice) notice = result.notice;
    if (result.fresh || result.notice) save();
  }
  function save() {
    if (!storage.save(key(), state)) {
      notice = 'This browser is not letting the app save data. You can keep studying, but changes will be lost when you close the tab.';
    }
  }
  const emit = () => listeners.forEach((fn) => fn());
  function commit(patch) {
    state = { ...state, ...patch };
    // Other concepts can change too, so train again whenever the study data does.
    if (patch.concepts || patch.attempts) state.concepts = learn(state).concepts;
    save();
    emit();
  }
  const find = (list, id) => {
    const item = state[list].find((x) => x.id === id);
    if (!item) throw new ValidationError('id', 'That item no longer exists.');
    return item;
  };
  const replace = (list, id, patch) => state[list].map((x) => (x.id === id ? { ...x, ...patch } : x));
  const uniqueName = (list, name, exceptId, extra = () => true) => {
    if (state[list].some((x) => x.id !== exceptId && extra(x) && x.name.toLowerCase() === name.toLowerCase())) {
      throw new ValidationError('name', `"${name}" already exists here.`);
    }
    return name;
  };

  load();

  return {
    clock,
    get state() { return state; },
    get mode() { return mode; },
    get notice() { return notice; },
    dismissNotice() { notice = null; emit(); },
    subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn); },

    // Another tab saved something: pick it up instead of overwriting it.
    reload() { mode = storage.getMode(); load(); emit(); },

    // ---- subjects
    addSubject(name) {
      const clean = uniqueName('subjects', cleanText(name, 'name', { max: LIMITS.name, label: 'Subject name' }));
      const subject = { id: newId(), name: clean, createdAt: clock.now() };
      commit({ subjects: [...state.subjects, subject] });
      return subject;
    },
    renameSubject(id, name) {
      find('subjects', id);
      const clean = uniqueName('subjects', cleanText(name, 'name', { max: LIMITS.name, label: 'Subject name' }), id);
      commit({ subjects: replace('subjects', id, { name: clean }) });
    },
    deleteSubject(id) {
      const gone = new Set(state.concepts.filter((c) => c.subjectId === id).map((c) => c.id));
      commit({
        subjects: state.subjects.filter((s) => s.id !== id),
        concepts: state.concepts.filter((c) => !gone.has(c.id)),
        flashcards: state.flashcards.filter((f) => !gone.has(f.conceptId)),
        attempts: state.attempts.filter((a) => !gone.has(a.conceptId)),
      });
    },

    // ---- concepts
    addConcept({ subjectId, name, note = '', daysSinceStudied = 0 }) {
      find('subjects', subjectId);
      const clean = uniqueName('concepts', cleanText(name, 'name', { max: LIMITS.name, label: 'Concept name' }),
        null, (c) => c.subjectId === subjectId);
      const days = String(daysSinceStudied).trim() === '' ? NaN : Number(daysSinceStudied);
      if (!Number.isFinite(days) || days < 0 || days > 365) {
        throw new ValidationError('days', 'Enter a number of days between 0 and 365.');
      }
      const now = clock.now();
      const concept = {
        id: newId(),
        subjectId,
        name: clean,
        note: cleanText(note, 'note', { max: LIMITS.note, required: false, label: 'Note' }),
        halfLifeDays: state.settings.initialHalfLifeDays, // replaced by the model on saving
        startHalfLifeDays: state.settings.initialHalfLifeDays,
        lastReviewedAt: now - days * DAY_MS,
        createdAt: now,
      };
      commit({ concepts: [...state.concepts, concept] });
      return concept;
    },
    updateConcept(id, { name, note, subjectId }) {
      find('concepts', id);
      find('subjects', subjectId);
      const clean = uniqueName('concepts', cleanText(name, 'name', { max: LIMITS.name, label: 'Concept name' }),
        id, (c) => c.subjectId === subjectId);
      commit({
        concepts: replace('concepts', id, {
          name: clean, subjectId, note: cleanText(note, 'note', { max: LIMITS.note, required: false, label: 'Note' }),
        }),
      });
    },
    deleteConcept(id) {
      commit({
        concepts: state.concepts.filter((c) => c.id !== id),
        flashcards: state.flashcards.filter((f) => f.conceptId !== id),
        attempts: state.attempts.filter((a) => a.conceptId !== id),
      });
    },

    // ---- topics from Explore
    /**
     * Copy a catalog or Wikipedia topic into this learner's library, as studied
     * just now. Everything is saved in one step, so it can't be half added.
     * Adding the same topic again returns the concept that is already there.
     */
    addTopic({ catalogId, name, subjectName, note = '', source = null, difficulty = null, cards = [] }) {
      const existing = findInLibrary(state, { id: catalogId, name });
      if (existing) return existing;
      const now = clock.now();
      const start = startHalfLife(state.settings.initialHalfLifeDays, difficulty);
      const subjectTitle = cleanText(subjectName, 'name', { max: LIMITS.name, label: 'Subject name' });
      const known = state.subjects.find((x) => x.name.toLowerCase() === subjectTitle.toLowerCase());
      const subject = known ?? { id: newId(), name: subjectTitle, createdAt: now };
      const concept = {
        id: newId(),
        subjectId: subject.id,
        name: cleanText(name, 'name', { max: LIMITS.name, label: 'Concept name' }),
        note: cleanText(note, 'note', { max: LIMITS.note, required: false, label: 'Note' }),
        halfLifeDays: start, // replaced by the model on saving
        startHalfLifeDays: start,
        lastReviewedAt: now,
        createdAt: now,
        catalogId: cleanText(catalogId, 'id', { max: LIMITS.id }),
        ...(difficulty && { difficulty }),
        ...(source && { source: cleanSource(source) }),
      };
      const flashcards = cards.map((c) => ({ id: newId(), conceptId: concept.id, ...cleanCard(c), createdAt: now }));
      commit({
        subjects: known ? state.subjects : [...state.subjects, subject],
        concepts: [...state.concepts, concept],
        flashcards: [...state.flashcards, ...flashcards],
      });
      return concept;
    },
    toggleBookmark(id, name) {
      const saved = state.bookmarks.some((b) => b.id === id);
      if (!saved && state.bookmarks.length >= LIMITS.bookmarks) {
        throw new ValidationError('id', `You can keep up to ${LIMITS.bookmarks} bookmarks.`);
      }
      commit({
        bookmarks: saved ? state.bookmarks.filter((b) => b.id !== id) : [...state.bookmarks, { id, name, at: clock.now() }],
      });
    },

    // ---- flashcards
    addCard(conceptId, input) {
      find('concepts', conceptId);
      const card = { id: newId(), conceptId, ...cleanCard(input), createdAt: clock.now() };
      commit({ flashcards: [...state.flashcards, card] });
      return card;
    },
    updateCard(id, input) {
      const { code, origin, difficulty, ...kept } = find('flashcards', id);
      const next = { ...kept, ...cleanCard({ origin, difficulty, ...input }) };
      commit({ flashcards: state.flashcards.map((f) => (f.id === id ? next : f)) });
    },
    deleteCard(id) { commit({ flashcards: state.flashcards.filter((f) => f.id !== id) }); },

    // ---- quiz
    /** Save one answer AND update the concept's memory in a single step. */
    recordAnswer({ sessionId, cardId, selectedIndex }) {
      const card = find('flashcards', cardId);
      const concept = find('concepts', card.conceptId);
      if (!Number.isInteger(selectedIndex) || !(selectedIndex in card.options)) {
        throw new ValidationError('answer', 'Choose one of the answers.');
      }
      // Never record a review as earlier than the previous one.
      const now = Math.max(clock.now(), concept.lastReviewedAt);
      const correct = selectedIndex === card.correctIndex;
      const attempt = {
        id: newId(),
        sessionId,
        conceptId: concept.id,
        cardId,
        at: now,
        selectedIndex,
        correct,
        recallBefore: recallAt(concept, now),
        halfLifeBefore: concept.halfLifeDays,
        lastReviewedBefore: concept.lastReviewedAt,
      };
      // Train on this answer too, then note where it left the concept. The clock
      // restarts after a miss as well: the learner has just read the explanation.
      const attempts = [...state.attempts, attempt];
      const { concepts } = learn({ ...state, attempts });
      attempt.halfLifeAfter = concepts.find((c) => c.id === concept.id).halfLifeDays;
      commit({
        concepts: concepts.map((c) => (c.id === concept.id ? { ...c, lastReviewedAt: now } : c)),
        attempts,
      });
      return attempt;
    },

    // ---- settings and data
    setInitialHalfLife(value) {
      commit({ settings: { ...state.settings, initialHalfLifeDays: cleanHalfLife(value) } });
    },
    exportJson: () => JSON.stringify(state, null, 2),
    clearAll() {
      if (mode === 'demo') throw new Error('Leave demo mode before clearing real data.');
      commit({ ...emptyState(), settings: state.settings });
    },
    restoreSamples() {
      if (mode === 'demo') return;
      commit({ ...sampleState(source()), settings: state.settings });
    },

    // ---- demo mode
    enterDemo() { mode = 'demo'; storage.setMode('demo'); load(); emit(); },
    exitDemo() { mode = 'real'; storage.setMode('real'); load(); emit(); },
    advanceDemo(days) {
      if (mode !== 'demo') throw new Error('Time can only be simulated in demo mode.');
      if (![1, 2, 7].includes(days)) throw new RangeError('Demo time moves by 1, 2 or 7 days.');
      commit({ simulatedDays: state.simulatedDays + days });
    },
    resetDemo() {
      if (mode !== 'demo') throw new Error('There is no demo to reset.');
      state = sampleState(source());
      save();
      emit();
    },
  };
}
