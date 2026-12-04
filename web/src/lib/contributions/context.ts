import { randomBytes, randomInt } from "node:crypto";
import { CURRENT_METHOD_VERSION } from "@opencred/core/current-method-version";
import { DEFAULT_SNAPSHOT_SKIP_HOSTS, HostRateLimiter, PageArchiver, PageFetcher, parseHostList, systemClock, WaybackClient } from "@opencred/verifier";
import { after } from "next/server";
import { RecordStoreArchiveStore } from "./archive-store";
import { auditorKeysFromEnvironment } from "./auth";
import { gitHubSignInFromEnvironment } from "./github-sign-in";
import { maintainerKeysFromEnvironment, trustedContributorsFromEnvironment } from "./oversight";
import { loadEtakSeed } from "./seed";
import type { ApiContext } from "./service";
import { storeFromEnvironment } from "./store";

const rateLimiter = new HostRateLimiter();

/**
 * The production context, built per request from the environment: the file system (a Railway volume
 * in production) for records and archived text, the verifier's SSRF-checked fetcher, and Wayback snapshots (anonymous
 * unless INTERNET_ARCHIVE_ACCESS_KEY and INTERNET_ARCHIVE_SECRET_KEY are set). Background snapshot
 * requests run after the response through next/server's after(). OPENCRED_SNAPSHOT_SKIP_HOSTS
 * (comma-separated hosts, each matching its subdomains too) adds to the hosts never sent to Wayback.
 */
export function apiContextFromEnvironment(env: Record<string, string | undefined> = process.env): ApiContext {
  const store = storeFromEnvironment(env);
  const archiveStore = new RecordStoreArchiveStore(store);
  const accessKey = env.INTERNET_ARCHIVE_ACCESS_KEY;
  const secretKey = env.INTERNET_ARCHIVE_SECRET_KEY;
  const fetcher = new PageFetcher({ rateLimiter });
  const snapshotSkipHosts = [...DEFAULT_SNAPSHOT_SKIP_HOSTS, ...parseHostList(env.OPENCRED_SNAPSHOT_SKIP_HOSTS)];
  const archiver = new PageArchiver({
    fetcher,
    store: archiveStore,
    snapshots: new WaybackClient({ credentials: accessKey && secretKey ? { accessKey, secretKey } : null }),
    snapshotSkipHosts,
  });
  const bulkArchiver = new PageArchiver({ fetcher, store: archiveStore, snapshots: null, snapshotSkipHosts });
  return {
    store,
    archiveStore,
    archiver,
    bulkArchiver,
    seed: loadEtakSeed,
    methodVersion: CURRENT_METHOD_VERSION.version,
    auditorKeys: auditorKeysFromEnvironment(env),
    maintainerKeys: maintainerKeysFromEnvironment(env),
    trustedContributors: trustedContributorsFromEnvironment(env),
    github: gitHubSignInFromEnvironment(env),
    clock: systemClock,
    randomHex: (bytes) => randomBytes(bytes).toString("hex"),
    randomIndex: (n) => randomInt(n),
    waitUntil: (promise) => after(promise.then(() => undefined, () => undefined)),
  };
}
