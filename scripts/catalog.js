// Checks the catalog files and writes the light index that the app loads first.
// Run it after editing web/app/catalog/subjects/*.json:  npm run catalog

import { readFile, readdir, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { buildIndex, checkCatalog, countCatalog } from '../memorydecay_server/web/app/js/core/catalog.js';

const FOLDER = new URL('../memorydecay_server/web/app/catalog/', import.meta.url);
// The order in which subjects appear in the app.
const ORDER = ['python', 'algorithms', 'mathematics', 'statistics', 'machine-learning', 'deep-learning', 'language-ai', 'databases', 'systems', 'learning-science'];

export async function readSubjects() {
  const files = (await readdir(new URL('subjects/', FOLDER))).filter((f) => f.endsWith('.json'));
  const subjects = await Promise.all(files.map(async (f) => JSON.parse(await readFile(new URL(`subjects/${f}`, FOLDER), 'utf8'))));
  const place = (s) => (ORDER.includes(s.id) ? ORDER.indexOf(s.id) : ORDER.length);
  return subjects.sort((a, b) => place(a) - place(b) || a.name.localeCompare(b.name));
}
export const readIndex = async () => JSON.parse(await readFile(new URL('index.json', FOLDER), 'utf8'));

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const subjects = await readSubjects();
  const problems = checkCatalog(subjects);
  if (problems.length) {
    console.error(problems.join('\n'));
    process.exit(1);
  }
  const index = buildIndex(subjects);
  await writeFile(new URL('index.json', FOLDER), `${JSON.stringify(index)}\n`);
  const n = countCatalog(index);
  console.log(`${n.subjects} subjects, ${n.concepts} concepts, ${n.quizzes} with a quiz, ${n.questions} questions (${n.coding} with code)`);
}
