/**
 * One-off move off Vercel: copies every record from the private Vercel Blob store into the file
 * system record store (the Railway volume). Run it inside the Railway web service, where the volume
 * is mounted, with the old store's token given for this command only:
 *
 *   railway ssh --service web
 *   BLOB_READ_WRITE_TOKEN=vercel_blob_rw_... bun web/scripts/copy-blob-records.ts
 *
 * Blob is the source of truth until the cut-over, so every key is written, replacing what the
 * target holds; running it again is safe. The target directory is OPENCRED_DATA_DIR or
 * RAILWAY_VOLUME_MOUNT_PATH.
 */
import { list } from "@vercel/blob";
import { FileSystemRecordStore, VercelBlobRecordStore } from "../src/lib/contributions/store";

const token = process.env.BLOB_READ_WRITE_TOKEN;
const target = process.env.OPENCRED_DATA_DIR || process.env.RAILWAY_VOLUME_MOUNT_PATH;
if (!token || !target) {
  console.error("Set BLOB_READ_WRITE_TOKEN (the Vercel Blob store) and OPENCRED_DATA_DIR or RAILWAY_VOLUME_MOUNT_PATH (the target).");
  process.exit(1);
}

const source = new VercelBlobRecordStore(token);
const destination = new FileSystemRecordStore(target);

const keys: string[] = [];
let cursor: string | undefined;
do {
  const page = await list({ cursor, token, limit: 1000 });
  keys.push(...page.blobs.map((blob) => blob.pathname));
  cursor = page.hasMore ? page.cursor : undefined;
} while (cursor);

let copied = 0;
for (const key of keys) {
  const body = await source.read(key);
  if (body === null) {
    console.warn("skipped (no longer readable): " + key);
    continue;
  }
  await destination.write(key, body);
  copied += 1;
  if (copied % 500 === 0) console.log(`${copied}/${keys.length}`);
}
console.log(`Copied ${copied} of ${keys.length} records to ${target}.`);
