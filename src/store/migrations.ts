import type { Json } from "../formats/tree.ts";

/**
 * One registered rewrite of a stored record, for a break to a stored format (spec §13 rule 5). `format` is a
 * format id (`liveframe-theme/1`) or a `fileStore` record kind (`placement`, `style`, `state`). `release` is the
 * release that registered it, so `liveframe migrate --to <version>` applies the migrations up to that release.
 * `heading` is the migration-guide heading that describes the break. `migrate` is pure: it returns the rewritten
 * document, or `undefined` when the document needs no change, so applying it twice changes nothing.
 */
export type RecordMigration = {
  readonly heading: string;
  readonly release: string;
  readonly format: string;
  migrate(doc: Json): Json | undefined;
};

/**
 * Every registered record migration, in the order they apply. Empty: no release has broken a stored format
 * since the rule began. A host that stores records in its own database applies these same functions.
 */
export const recordMigrations: readonly RecordMigration[] = [];
