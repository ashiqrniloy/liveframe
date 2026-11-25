# Migrating to 0.5.0

0.5.0 is unreleased. Under the [compatibility policy](compatibility.md#the-050-gate), this minor may break the public API, but no stored document. Every break is registered against the 0.4.1 baseline and gets a heading below with a before, an after, a sample that CI parses, and an adopter checklist. The [adopter notes](adopters-0.5.md) map each request to the API that answers it and that API's limit.

## Checking and migrating stored documents

Before an upgrade, check what you have stored against the catalog and capabilities you will install. A failure names the file, the pointer and, for a registered break, the heading below that fixes it:

```sh
liveframe check ./data --catalog catalog.json --capabilities capabilities.json
```

When a heading below names a record migration, preview it and then apply it:

```sh
liveframe migrate ./data --to 0.5.0 --catalog catalog.json --capabilities capabilities.json
liveframe migrate ./data --to 0.5.0 --catalog catalog.json --capabilities capabilities.json --write
```

The first command changes nothing and exits 1 when there is work. The second validates every rewritten document before it writes any of them, then checks the directory. Packages are never rewritten: repack them. No record migration is registered, so both commands print "nothing to migrate". A host that stores records in its own database applies the same functions:

```ts
import type { Json } from "@arnilo/liveframe";
import { recordMigrations } from "@arnilo/liveframe/store";

declare const format: string; // the record's format, such as "liveframe-theme/1" or "placement"
declare const doc: Json;
let current = doc;
for (const migration of recordMigrations) {
  if (migration.format === format) current = migration.migrate(current) ?? current;
}
```

## Breaking changes

None yet. Each 0.5.0 task that makes a break adds its heading here.
