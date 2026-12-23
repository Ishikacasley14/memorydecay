// Asks Wikipedia whether every article the catalog links to exists.
// Uses combined, one-at-a-time requests, as Wikimedia asks.  npm run catalog:links

import { readSubjects } from './catalog.js';

const concepts = (await readSubjects()).flatMap((s) => s.topics.flatMap((t) => t.concepts));
const wanted = new Map(concepts.flatMap((c) => c.sources.filter((s) => s.site === 'Wikipedia').map((s) => [s.title, c.id])));
const titles = [...wanted.keys()];
const problems = [];
const wait = (seconds) => new Promise((done) => { setTimeout(done, seconds * 1000); });
const notes = [];
for (let i = 0; i < titles.length; i += 50) {
  const params = new URLSearchParams({
    action: 'query', format: 'json', formatversion: '2', redirects: '1', prop: 'pageprops|description', ppprop: 'disambiguation', maxlag: '5', titles: titles.slice(i, i + 50).join('|'),
  });
  let response;
  for (let attempt = 1; ; attempt++) {
    response = await fetch(`https://en.wikipedia.org/w/api.php?${params}`, { headers: { 'User-Agent': 'CatalogLinkCheck/1.0 (Node.js script)' } });
    if (response.status !== 429 || attempt === 6) break;
    const seconds = (Number(response.headers.get('retry-after')) || 60) + 5;
    console.log(`Wikipedia asked for a pause of ${seconds} seconds`);
    await wait(seconds);
  }
  if (!response.ok) throw new Error(`Wikipedia answered ${response.status}`);
  const { query, error } = await response.json();
  if (error) throw new Error(error.info);
  for (const r of query.redirects ?? []) notes.push(`${r.from} -> ${r.to}${r.tofragment ? `#${r.tofragment}` : ''}`);
  for (const p of query.pages) {
    if (p.missing || p.invalid) problems.push(`${p.title}: no such article`);
    else if (p.pageprops?.disambiguation !== undefined) problems.push(`${p.title}: a list of meanings, not an article`);
    else if (process.argv.includes('--list')) console.log(`${p.title}: ${p.description ?? ''}`);
  }
}
console.log(`${titles.length} different articles checked for ${concepts.length} concepts, ${problems.length} problems`);
if (notes.length) console.log(`Redirects (these still work):\n  ${notes.join('\n  ')}`);
if (problems.length) { console.log(problems.join('\n')); process.exit(1); }
