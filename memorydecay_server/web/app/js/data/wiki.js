// Finds topics on Wikipedia and Wikidata, straight from the browser.
//
// Wikimedia asks clients to send one request at a time, to combine lookups and
// to slow down when told to. So requests wait in a queue, results are cached
// for a week, and a "too many requests" answer pauses everything for a while.
//
// Wikipedia text is CC BY-SA 4.0, so it is always shown with a link and the
// licence. Wikidata is CC0. Only the link and Wikidata's one-line description
// are ever copied into a learner's library.

const WIKIPEDIA = 'https://en.wikipedia.org/w/api.php';
const WIKIDATA = 'https://www.wikidata.org/w/api.php';
export const CACHE_KEY = 'memorydecay.wiki.v1';
export const LICENCE = { name: 'CC BY-SA 4.0', url: 'https://creativecommons.org/licenses/by-sa/4.0/' };
const WEEK_MS = 7 * 86_400_000;
const MAX_ENTRIES = 60;
const TIMEOUT_MS = 10_000;
const RELATIONS = { P279: 'Type of', P31: 'Example of', P361: 'Part of', P1269: 'Aspect of', P2579: 'Studied in', P527: 'Includes' };

export class WikiError extends Error {
  constructor(kind, message) { super(message); this.name = 'WikiError'; this.kind = kind; }
}

const text = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
export const articleUrl = (title) => `https://en.wikipedia.org/wiki/${encodeURIComponent(title.replaceAll(' ', '_'))}`;

function cleanPage(page) {
  if (!page || page.missing || page.invalid || !page.title) return null;
  if (page.pageprops && 'disambiguation' in page.pageprops) return null; // a list of meanings, not a topic
  const qid = page.pageprops?.wikibase_item;
  return {
    title: text(page.title, 250),
    description: text(page.description, 250),
    extract: text(page.extract, 6000),
    qid: /^Q\d+$/.test(qid ?? '') ? qid : null,
    revision: Number.isInteger(page.lastrevid) ? page.lastrevid : null,
    url: articleUrl(page.title),
  };
}

export function createWiki({ area, fetcher = (...a) => fetch(...a), now = Date.now, timeoutMs = TIMEOUT_MS } = {}) {
  let queue = Promise.resolve();
  let pausedUntil = 0;

  // ---- cache
  const readCache = () => {
    try {
      const all = JSON.parse(area.getItem(CACHE_KEY));
      return all && typeof all === 'object' && !Array.isArray(all) ? all : {};
    } catch { return {}; }
  };
  const remember = (key, data) => {
    const all = { ...readCache(), [key]: { at: now(), data } };
    const newest = Object.entries(all).filter(([, e]) => Number.isFinite(e?.at)).sort((a, b) => b[1].at - a[1].at).slice(0, MAX_ENTRIES);
    // A full or blocked store only costs the cache, never the result.
    try { area.setItem(CACHE_KEY, JSON.stringify(Object.fromEntries(newest))); } catch { /* not cached */ }
  };

  // ---- requests
  async function request(url, params) {
    if (now() < pausedUntil) {
      throw new WikiError('busy', `Wikipedia asked the app to slow down. Try again in ${Math.ceil((pausedUntil - now()) / 1000)} seconds.`);
    }
    const query = new URLSearchParams({ origin: '*', format: 'json', formatversion: '2', ...params });
    const stop = new AbortController();
    const timer = setTimeout(() => stop.abort(), timeoutMs);
    try {
      let response;
      try {
        response = await fetcher(`${url}?${query}`, { signal: stop.signal, credentials: 'omit' });
      } catch {
        throw stop.signal.aborted
          ? new WikiError('timeout', 'Wikipedia took too long to answer. Try again in a moment.')
          : new WikiError('offline', 'Wikipedia can\u2019t be reached. Check your connection and try again.');
      }
      if (response.status === 429 || response.status === 503) {
        const seconds = Number(response.headers.get('retry-after'));
        pausedUntil = now() + Math.min(600, Math.max(5, seconds || 60)) * 1000;
        throw new WikiError('busy', 'Wikipedia is receiving too many requests. The app will wait before it asks again.');
      }
      if (!response.ok) throw new WikiError('failed', `Wikipedia returned an error (${response.status}). Try again later.`);
      let body;
      try { body = await response.json(); } catch { throw new WikiError('failed', 'Wikipedia sent an answer the app could not read.'); }
      if (!body || typeof body !== 'object' || body.error) throw new WikiError('failed', 'Wikipedia could not answer that request.');
      return body;
    } finally {
      clearTimeout(timer);
    }
  }
  /** One at a time: each request starts after the previous one has finished. */
  function call(url, params) {
    const mine = queue.then(() => request(url, params));
    queue = mine.catch(() => {});
    return mine;
  }

  /** Fresh cache first, then the network, then an old copy if that fails. */
  async function cached(key, load) {
    const hit = readCache()[key];
    if (hit?.data && now() - hit.at < WEEK_MS) return { ...hit, stale: false };
    try {
      const data = await load();
      if (data && !data.partial) remember(key, data);
      return { at: now(), data, stale: false };
    } catch (error) {
      if (hit?.data && error instanceof WikiError) return { ...hit, stale: true };
      throw error;
    }
  }

  async function related(qid) {
    const body = await call(WIKIDATA, { action: 'wbgetentities', ids: qid, props: 'claims|descriptions', languages: 'en' });
    const entity = body.entities?.[qid];
    const wanted = [];
    for (const [property, relation] of Object.entries(RELATIONS)) {
      for (const claim of (entity?.claims?.[property] ?? []).slice(0, 6)) {
        const id = claim?.mainsnak?.datavalue?.value?.id;
        if (/^Q\d+$/.test(id ?? '') && !wanted.some((w) => w.id === id)) wanted.push({ id, relation });
      }
    }
    const description = text(entity?.descriptions?.en?.value, 250);
    if (!wanted.length) return { description, links: [] };
    // One combined request finds the Wikipedia article for every related item.
    const names = await call(WIKIDATA, {
      action: 'wbgetentities', ids: wanted.slice(0, 12).map((w) => w.id).join('|'), props: 'sitelinks', sitefilter: 'enwiki',
    });
    return {
      description,
      links: wanted.map(({ id, relation }) => ({ relation, title: text(names.entities?.[id]?.sitelinks?.enwiki?.title, 250) })).filter((l) => l.title),
    };
  }

  return {
    search(query) {
      const q = query.trim().slice(0, 200);
      return cached(`search:${q.toLowerCase()}`, async () => {
        const body = await call(WIKIPEDIA, {
          action: 'query', generator: 'search', gsrsearch: q, gsrlimit: '8', gsrnamespace: '0',
          prop: 'extracts|description|pageprops|info', exintro: '1', explaintext: '1', exsentences: '1', exlimit: '8',
          ppprop: 'wikibase_item|disambiguation',
        });
        const pages = Array.isArray(body.query?.pages) ? body.query.pages : [];
        return pages.sort((a, b) => (a.index ?? 99) - (b.index ?? 99)).map(cleanPage).filter(Boolean)
          .map(({ title, description, extract, url }) => ({ title, description, extract: extract.slice(0, 300), url }));
      });
    },

    /** The introduction of one article, plus its place in Wikidata. */
    topic(title) {
      return cached(`topic:${title}`, async () => {
        const body = await call(WIKIPEDIA, {
          action: 'query', titles: title, redirects: '1', prop: 'extracts|description|pageprops|info',
          exintro: '1', explaintext: '1', ppprop: 'wikibase_item|disambiguation',
        });
        const page = cleanPage(body.query?.pages?.[0]);
        if (!page) return null;
        let extra = { description: '', links: [] };
        let partial = false;
        if (page.qid) {
          // The article is still useful when only Wikidata fails.
          try { extra = await related(page.qid); } catch (error) { if (!(error instanceof WikiError)) throw error; partial = true; }
        }
        return { ...page, wikidata: extra.description, links: extra.links, partial };
      });
    },
  };
}
