// Run by `scripts/build.ts` after tsc: the agent digests (`liveframe gen --digest`, checked by `gen:check`) ship
// beside `dist/catalog.json` and `dist/catalog.v2.json`, which tsc does not copy because nothing imports them.
for (const name of ["catalog.digest.md", "catalog.index.md", "catalog.v2.digest.md", "catalog.v2.index.md"])
  await Bun.write(new URL(`./dist/${name}`, import.meta.url), Bun.file(new URL(`./src/${name}`, import.meta.url)));
