const { test } = require('node:test');
const assert = require('node:assert');
const { FEEDS, fetchStories, parseByline, parseFeed, parseSections } = require('../feeds');
const { syncStories } = require('../sync');

const item = (url, title, creator = '') => `<item>\n<title>${title}</title>\n<link>${url}</link><dc:creator>${creator}</dc:creator></item>`;
const quiet = (t) => ['log', 'error'].forEach((name) => t.mock.method(console, name, () => {}));

test('reads stories from a feed', () => {
  assert.deepStrictEqual(parseFeed(`<channel><title>NYT</title><link>https://www.nytimes.com</link>
    ${item('https://www.nytimes.com/2026/12/27/us/a.html?partner=rss', 'Q&amp;A: &#x2018;Hi&#8217; &amp;lt;b&gt;', 'Jane Doe, John Roe and Zoë Poe')}
    ${item('https://www.nytimes.com/b.html', '<![CDATA[Salt & Pepper]]>')}
    ${item('not a url', 'X')}${item('https://www.nytimes.com/c.html', '')}</channel>`), [
    { url: 'https://www.nytimes.com/2026/12/27/us/a.html', title: 'Q&A: ‘Hi’ &lt;b>', authors: ['Jane Doe', 'John Roe', 'Zoë Poe'] },
    { url: 'https://www.nytimes.com/b.html', title: 'Salt & Pepper', authors: [] },
  ]);
});

test('splits bylines', () => {
  assert.deepStrictEqual(parseByline('By Ann Lee, Bo Sand, and Cy Old'), ['Ann Lee', 'Bo Sand', 'Cy Old']);
  assert.deepStrictEqual(parseByline('Alexandra Anderson'), ['Alexandra Anderson']);
  assert.deepStrictEqual(parseByline(''), []);
});

test('takes the section and subsection from the URL', () => {
  const parse = (path) => { const r = parseSections(`https://www.nytimes.com${path}`); return r && [r.section, r.subsection]; };
  assert.deepStrictEqual(parse('/2026/11/18/us/politics/senate-vote.html'), ['us', 'politics']);
  assert.deepStrictEqual(parse('/2026/11/18/opinion/tariffs.html'), ['opinion', null]);
  assert.deepStrictEqual(parse('/live/2026/11/17/technology/nvidia-earnings/heres-the-latest'), ['technology', null]);
  assert.deepStrictEqual(parse('/live/2026/10/25/world/brazil-election'), ['world', null]);
  assert.deepStrictEqual(parse('/video/us/politics/100000011226304/trump-arch.html'), ['us', 'politics']);
  assert.deepStrictEqual(parse('/video/books/100000011284002/recommendations.html'), ['books', null]);
  assert.deepStrictEqual(parse('/interactive/2026/arts/television/best-tv-shows.html'), ['arts', 'television']);
  assert.deepStrictEqual(parse('/quiz/2026/10/05/bookreview/adaptations.html'), ['books', null]);
  assert.deepStrictEqual(parse('/interactive/2020/elections/wyoming.html'), ['us', 'elections']);
  for (const path of ['/', '/article/best-books.html', '/2026/10/17/france-protests.html', '/athletic/1/2026/12/27/world/x/']) assert.strictEqual(parse(path), null, path);
  assert.strictEqual(parseSections('https://cooking.nytimes.com/2026/12/27/us/x.html'), null);
});

test('lists each story once, and survives a feed failing', async (t) => {
  quiet(t);
  const stories = await fetchStories(async (url) => (url.endsWith('/US.xml')
    ? new Response('', { status: 503 })
    : new Response(item('https://www.nytimes.com/2026/12/27/us/a.html', 'A'))));
  assert.strictEqual(stories.length, 1);
  assert.strictEqual(console.error.mock.callCount(), 1);
  assert.ok(FEEDS.length > 1);
});

test('fails when no feed can be read', async (t) => {
  quiet(t);
  await assert.rejects(fetchStories(async () => { throw new Error('offline'); }), /No stories/);
});

test("saves stories with their authors, keeping an existing story's section", async (t) => {
  quiet(t);
  const calls = [];
  const prisma = { article: { upsert: async (args) => { calls.push(args); if (args.where.url.includes('bad')) throw new Error('db'); } } };
  const feed = item('https://www.nytimes.com/2026/12/27/us/bad.html', 'Bad')
    + item('https://www.nytimes.com/2026/12/27/us/politics/a.html', 'A', 'Jane Doe')
    + item('https://www.nytimes.com/article/no-section.html', 'No section');
  // One failure doesn't stop the rest, but the run is reported as failed
  await assert.rejects(syncStories(prisma, async () => new Response(feed)), /1 of 3 stories/);
  const authors = { connectOrCreate: [{ where: { name: 'Jane Doe' }, create: { name: 'Jane Doe' } }] };
  assert.strictEqual(calls.length, 2);
  assert.deepStrictEqual(calls[1], {
    where: { url: 'https://www.nytimes.com/2026/12/27/us/politics/a.html' },
    create: { url: 'https://www.nytimes.com/2026/12/27/us/politics/a.html', section: 'us', subsection: 'politics', title: 'A', authors },
    update: { title: 'A', authors },
  });
});
