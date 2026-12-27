const { fetchStories, parseSections } = require('./feeds');

/** Saves every story in the NYT's feeds, with its authors. */
async function syncStories(prisma, fetchImpl) {
  const stories = await fetchStories(fetchImpl);
  let saved = 0;
  let skipped = 0;
  let failed = 0;

  for (const { url, title, authors } of stories) {
    const sections = parseSections(url);
    // Every article needs a section, and a few URLs (like /article/...) don't name one
    if (!sections) {
      skipped++;
      continue;
    }
    const authorOps = { connectOrCreate: authors.map((name) => ({ where: { name }, create: { name } })) };
    try {
      await prisma.article.upsert({
        where: { url },
        create: { url, ...sections, title, authors: authorOps },
        // Sections aren't updated: those the API gave are more exact than the URL's
        update: { title, authors: authorOps },
      });
      saved++;
    } catch (error) {
      failed++;
      console.error(`Failed to save ${url}:`, error);
    }
  }

  console.log(`Synced NYT feeds: ${saved} stories saved, ${skipped} without a section skipped, ${failed} failed.`);
  if (failed > 0) throw new Error(`${failed} of ${stories.length} stories could not be saved.`);
}

module.exports = { syncStories };
