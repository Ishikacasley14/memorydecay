// Loads the shared catalog. The light index comes first; a subject's full
// topics are fetched only when someone opens one, so the catalog can grow
// without slowing down the first visit.

const loaded = new Map();

async function getJson(path) {
  if (!loaded.has(path)) {
    const request = fetch(path).then((r) => {
      if (!r.ok) throw new Error(`The catalog file could not be loaded (${r.status}).`);
      return r.json();
    });
    loaded.set(path, request);
    request.catch(() => loaded.delete(path)); // allow another try later
  }
  return loaded.get(path);
}

export const loadIndex = () => getJson('catalog/index.json');

/** One full topic: explanation, prerequisites, sources and quiz. */
export async function loadTopic(id) {
  const index = await loadIndex();
  const entry = index.concepts.find((c) => c.id === id);
  if (!entry) return null;
  const subject = await getJson(`catalog/subjects/${entry.subject}.json`);
  const concept = subject.topics.flatMap((t) => t.concepts).find((c) => c.id === id);
  return concept ? { ...entry, ...concept, subjectName: subject.name } : null;
}

/** A catalog question in the shape the study library uses. */
export const toCard = (q) => ({
  question: q.question, options: q.options, correctIndex: q.answer, explanation: q.explanation, code: q.code, origin: 'catalog',
});
