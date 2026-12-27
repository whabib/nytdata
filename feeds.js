// Reads the NYT's public RSS feeds. The labeler (whabib/nytlabeler) has the same rules in
// src/story-feeds.ts and src/url-sections.ts, for stories shared between runs of this job;
// keep the two in step.

const FEED_BASE = 'https://rss.nytimes.com/services/xml/rss/nyt/';
const FEEDS = [
  'HomePage', 'MostShared', 'US', 'Politics', 'NYRegion', 'World', 'Europe', 'MiddleEast', 'Business', 'Economy',
  'YourMoney', 'Technology', 'Science', 'Climate', 'Weather', 'Health', 'Well', 'Opinion', 'Upshot', 'Arts', 'Books',
  'Movies', 'Television', 'Theater', 'Magazine', 'tmagazine', 'Style', 'FashionandStyle', 'DiningandWine', 'Travel',
  'RealEstate', 'Obituaries',
];
const REQUEST_TIMEOUT_MS = 20_000;

/** Splits a byline like "By JANE DOE, ANN LEE and JOHN SMITH" into names. */
function parseByline(byline) {
  const names = byline.replace(/^By\s+/i, '').split(/(?:,| and )+/i).map((name) => name.trim()).filter(Boolean);
  return [...new Set(names)];
}

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };

/** Decodes XML's named entities and numeric ones, in one pass ("&amp;lt;" is "&lt;"). */
function decodeEntities(text) {
  return text.replace(/&(?:#x([0-9a-f]{1,6})|#(\d{1,7})|(amp|lt|gt|quot|apos));/gi, (whole, hex, decimal, named) => {
    if (named) return ENTITIES[named.toLowerCase()];
    const code = hex ? parseInt(hex, 16) : Number(decimal);
    return code <= 0x10ffff ? String.fromCodePoint(code) : whole;
  });
}

function element(xml, name) {
  const text = new RegExp(`<${name}>([\\s\\S]*?)</${name}>`).exec(xml)?.[1] ?? '';
  const cdata = /^\s*<!\[CDATA\[([\s\S]*?)\]\]>\s*$/.exec(text);
  return (cdata ? cdata[1] : decodeEntities(text)).replace(/\s+/g, ' ').trim();
}

/** The stories in a feed that have a link and a headline. */
function parseFeed(xml) {
  const stories = [];
  for (const [, item] of xml.matchAll(/<item>([\s\S]*?)<\/item>/g)) {
    const link = element(item, 'link');
    const title = element(item, 'title');
    if (!URL.canParse(link) || !title) continue;
    const url = new URL(link);
    url.search = '';
    url.hash = '';
    stories.push({ url: url.toString(), title, authors: parseByline(element(item, 'dc:creator')) });
  }
  return stories;
}

// Folders the URL names differently from the section the API used
const RENAMED = {
  bookreview: { section: 'books', subsection: null },
  elections: { section: 'us', subsection: 'elections' }, // /interactive/2020/elections/...
};

/**
 * The section and subsection in a story's URL (the feeds don't give them), or null when it
 * names none, like /article/best-books.html.
 *
 *   /2026/11/18/us/politics/story.html             us, politics (also after /interactive, ...)
 *   /live/2026/11/17/technology/event[/post]       technology (the next folder is the event)
 *   /video/us/politics/100000011226304/story.html  us, politics
 */
function parseSections(url) {
  const { hostname, pathname } = new URL(url);
  if (hostname !== 'www.nytimes.com') return null;
  const [kind] = pathname.split('/').filter(Boolean);
  if (kind === 'athletic') return null; // No section: the date is followed by the story's name

  const dated = /\/\d{4}\/\d{2}\/\d{2}\/(.+)$/.exec(pathname);
  const path = (dated ?? /^\/(?:video|interactive\/\d{4})\/(.+)$/.exec(pathname))?.[1];
  if (!path) return null;
  // The last part is the story's name, never a section; videos also have a numeric id
  let folders = path.split('/').filter(Boolean).slice(0, -1).filter((folder) => !/^\d+$/.test(folder));
  if (kind === 'live') folders = folders.slice(0, 1);

  const [section, subsection] = folders;
  if (!section) return null;
  return Object.hasOwn(RENAMED, section) ? RENAMED[section] : { section, subsection: subsection ?? null };
}

/** Reads every feed and returns each story once. Throws only if no feed could be read. */
async function fetchStories(fetchImpl = fetch) {
  const results = await Promise.allSettled(FEEDS.map(async (feed) => {
    const response = await fetchImpl(`${FEED_BASE}${feed}.xml`, { signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    return parseFeed(await response.text());
  }));

  const stories = new Map();
  results.forEach((result, i) => {
    if (result.status === 'rejected') console.error(`Failed to read the ${FEEDS[i]} feed: ${result.reason?.message}`);
    else for (const story of result.value) stories.set(story.url, story);
  });
  if (stories.size === 0) throw new Error('No stories could be read from the NYT feeds.');
  return [...stories.values()];
}

module.exports = { FEEDS, fetchStories, parseByline, parseFeed, parseSections };
