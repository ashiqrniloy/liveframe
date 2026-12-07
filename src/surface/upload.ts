import type { Handle } from "../schema.ts";

/** What the core passes the app's uploader with the bytes: the kept file resource the upload is for (spec §11). */
export type UploadRequest = { readonly resource: string };

/**
 * The app's uploader (spec §11). It sends `bytes` as the viewer, checks the resource's `accept` and `maxBytes` where
 * the bytes arrive, and answers a handle of `request.resource`. `/surface` types the bytes as `unknown`; `/react` and
 * `/dom` pass a `Blob`.
 */
export type Uploader<B = unknown> = (bytes: B, request: UploadRequest) => Promise<Handle<"file">>;
