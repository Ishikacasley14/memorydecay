// The shared knowledge catalog: searching, filtering and linking topics.
// Pure functions. Nothing here knows how well anyone remembers anything.

export const DIFFICULTIES = Object.freeze(['easy', 'medium', 'hard']);

const fold = (text) => text.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
  .replace(/[\u2018\u2019]/g, "'").replace(/[\u2010-\u2014-]/g, ' ');

/** The light list that is loaded first. Full topics are loaded per subject. */
export function buildIndex(subjects) {
  return {
    subjects: subjects.map(({ id, name, description }) => ({ id, name, description })),
    concepts: subjects.flatMap((subject) => subject.topics.flatMap((topic) => topic.concepts.map((c) => ({
      id: c.id,
      name: c.name,
      subject: subject.id,
      topic: topic.name,
      difficulty: c.difficulty,
      summary: c.explanation.match(/^.*?[.?!](?=\s|$)/s)?.[0] ?? c.explanation,
      questions: c.quiz.length,
      coding: c.quiz.filter((q) => q.code).length,
      needs: c.prerequisites,
    })))),
  };
}

export function countCatalog({ subjects, concepts }) {
  const sum = (key) => concepts.reduce((n, c) => n + c[key], 0);
  return {
    subjects: subjects.length,
    concepts: concepts.length,
    quizzes: concepts.filter((c) => c.questions > 0).length,
    questions: sum('questions'),
    coding: sum('coding'),
  };
}

/** Every word must appear somewhere. Matches in the name come first. */
export function searchCatalog(index, { query = '', subject = '', difficulty = '', quiz = '', only = null } = {}) {
  const words = fold(query).split(/\s+/).filter(Boolean);
  const subjectNames = new Map(index.subjects.map((s) => [s.id, s.name]));
  const phrase = words.join(' ');
  return index.concepts
    .filter((c) => (!subject || c.subject === subject)
      && (!difficulty || c.difficulty === difficulty)
      && (!quiz || (quiz === 'coding' ? c.coding : c.questions) > 0)
      && (!only || only.has(c.id)))
    .map((concept) => {
      const name = fold(concept.name);
      const rest = fold(`${concept.topic} ${subjectNames.get(concept.subject)} ${concept.summary}`);
      if (!words.every((w) => name.includes(w) || rest.includes(w))) return null;
      const score = !words.length ? 0
        : (name === phrase ? 100 : 0) + (name.startsWith(phrase) ? 20 : 0) + words.filter((w) => name.includes(w)).length * 5;
      return { concept, score };
    })
    .filter(Boolean)
    .sort((a, b) => b.score - a.score) // equal scores keep the catalog's order
    .map((r) => r.concept);
}

/** Subject, then topic, then concepts: the three levels shown when browsing. */
export function catalogTree(index) {
  return index.subjects.map((subject) => {
    const topics = new Map();
    for (const c of index.concepts) {
      if (c.subject !== subject.id) continue;
      if (!topics.has(c.topic)) topics.set(c.topic, []);
      topics.get(c.topic).push(c);
    }
    return { ...subject, topics: [...topics].map(([name, concepts]) => ({ name, concepts })) };
  });
}

/** The learner's own copy of a topic, if they have one. */
export function findInLibrary(state, { id, name }) {
  return state.concepts.find((c) => c.catalogId === id)
    ?? state.concepts.find((c) => !c.catalogId && c.name.toLowerCase() === name.toLowerCase())
    ?? null;
}

/** Every rule the catalog files must follow. Returns a list of problems. */
export function checkCatalog(subjects) {
  const problems = [];
  const concepts = new Map();
  const cards = new Set();
  for (const subject of subjects) {
    for (const topic of subject.topics) {
      for (const c of topic.concepts) {
        const bad = (text) => problems.push(`${subject.id}/${c.id}: ${text}`);
        if (!/^[a-z0-9-]+$/.test(c.id)) bad('the id may only use a-z, 0-9 and dashes');
        if (concepts.has(c.id)) bad('the id is used twice');
        concepts.set(c.id, c);
        if (!c.name || c.name.length > 80) bad('the name is missing or too long');
        if (!c.explanation || c.explanation.length > 300) bad('the explanation is missing or too long');
        if (!DIFFICULTIES.includes(c.difficulty)) bad('unknown difficulty');
        if (!c.sources.length || c.sources.some((s) => !s.title || !s.url.startsWith('https://'))) bad('needs an https source');
        for (const q of c.quiz) {
          if (cards.has(q.id)) bad(`question id ${q.id} is used twice`);
          cards.add(q.id);
          if (!(q.answer in q.options)) bad(`${q.id} has no valid answer`);
          if (new Set(q.options).size !== 4) bad(`${q.id} needs four different options`);
          if (!q.explanation) bad(`${q.id} needs an explanation`);
        }
      }
    }
  }
  const done = new Set();
  const visit = (id, path) => {
    if (path.includes(id)) { problems.push(`prerequisites go in a circle: ${[...path, id].join(' > ')}`); return; }
    if (done.has(id)) return;
    for (const next of concepts.get(id).prerequisites) {
      if (concepts.has(next)) visit(next, [...path, id]);
      else problems.push(`${id}: unknown prerequisite ${next}`);
    }
    done.add(id);
  };
  for (const id of concepts.keys()) visit(id, []);
  return problems;
}
