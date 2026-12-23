// The only file that touches localStorage. It never throws: every problem is
// returned as a `notice` the interface can show to the learner.

import { repairState } from './schema.js';

export const KEYS = Object.freeze({
  real: 'memorydecay.study.v1',
  demo: 'memorydecay.demo.v1', // a different key, so demo mode cannot touch real data
  mode: 'memorydecay.mode.v1',
});
export const backupKey = (key) => `${key}.backup`;

export function createStorage(area) {
  // Private windows or strict settings can block storage. Fall back to memory.
  const memory = new Map();
  let persistent = true;
  const get = (key) => {
    if (memory.has(key)) return memory.get(key);
    try { return area.getItem(key); } catch { persistent = false; return null; }
  };
  const set = (key, value) => {
    try {
      area.setItem(key, value);
      memory.delete(key);
      persistent = true;
      return true;
    } catch {
      memory.set(key, value);
      persistent = false;
      return false;
    }
  };

  return {
    isPersistent: () => persistent,

    /** Load one study state. `makeDefault` supplies a first-run state. */
    load(key, makeDefault, nowMs) {
      const text = get(key);
      if (text === null || text === undefined) return { state: makeDefault(), notice: null, fresh: true };
      let repaired = null;
      try { repaired = repairState(JSON.parse(text), nowMs); } catch { /* unreadable: handled below */ }
      if (repaired && repaired.dropped === 0) return { state: repaired.state, notice: null, fresh: false };

      set(backupKey(key), text); // keep the original before anything overwrites it
      if (!repaired) {
        return {
          state: makeDefault(),
          fresh: true,
          notice: 'Your saved study data could not be read, so the app started again with sample concepts. A copy of the unreadable data was kept in this browser.',
        };
      }
      const n = repaired.dropped;
      return {
        state: repaired.state,
        fresh: false,
        notice: `${n} damaged ${n === 1 ? 'record was' : 'records were'} skipped while loading. Everything else is intact, and a copy of the original data was kept in this browser.`,
      };
    },

    save: (key, state) => set(key, JSON.stringify(state)),
    getMode: () => (get(KEYS.mode) === 'demo' ? 'demo' : 'real'),
    setMode: (mode) => set(KEYS.mode, mode),
  };
}
