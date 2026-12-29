// Loaded before the job in CI (node --require), so the check doesn't depend on the NYT's site.
// Every feed lists the same story.
globalThis.fetch = async (url) => {
  if (!String(url).startsWith('https://rss.nytimes.com/')) throw new Error(`Unexpected request in CI: ${url}`);
  return new Response(`<rss><channel><item>
    <title>CI &amp; Containers</title>
    <link>https://www.nytimes.com/2026/01/02/us/politics/ci-story.html</link>
    <dc:creator>Jane Doe and John Roe</dc:creator>
  </item></channel></rss>`);
};
