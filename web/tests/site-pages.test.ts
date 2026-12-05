import { describe, expect, it } from "bun:test";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import sitemap from "../src/app/sitemap";
import { startVisiblePoll, type PollEnvironment } from "../src/components/visible-poll";
import { directoryScoreLabel, medianScore, scoredValues, toDirectorySubject, wallOrder } from "../src/lib/directory";
import { EXTENSION_INSTALL_URL, SITE_PAGES } from "../src/lib/links";
import { CANONICAL_URL } from "../src/lib/site";
import {
  RESERVED_SLUGS,
  cleanSubjectParam,
  formatOutcomeLabel,
  getAllSubjects,
  getSlimSubjects,
  isReservedSlug,
  isSubjectParamShape,
  resolveSubjectParam,
} from "../src/lib/subjects";

const WEB = join(import.meta.dir, "..");
const APP = join(WEB, "src", "app");
const COMPONENTS = join(WEB, "src", "components");

/** Files directly under src/app that are not addresses: layout, pages' own parts and shared modules. */
const NOT_A_ROUTE = new Set(["layout.tsx", "page.tsx", "globals.css", "not-found.tsx", "error.tsx", "loading.tsx", "featured-posts.ts", "page-metadata.ts"]);
/** Metadata files directly under src/app and the address each is served at. */
const METADATA_ROUTES: Record<string, string> = {
  "apple-icon.png": "apple-icon.png",
  "favicon.ico": "favicon.ico",
  "icon.svg": "icon.svg",
  "manifest.ts": "manifest.webmanifest",
  "opengraph-image.tsx": "opengraph-image",
  "robots.ts": "robots.txt",
  "sitemap.ts": "sitemap.xml",
  "twitter-image.tsx": "twitter-image",
};

/** The first path segment of every address the site serves besides person pages. */
function topLevelRoutes(): string[] {
  const routes: string[] = [];
  for (const name of readdirSync(APP)) {
    if (name === "[slug]" || NOT_A_ROUTE.has(name)) continue;
    if (statSync(join(APP, name)).isDirectory()) routes.push(name);
    else if (name in METADATA_ROUTES) routes.push(METADATA_ROUTES[name]!);
    else throw new Error(`src/app/${name} is neither a known route nor listed in NOT_A_ROUTE: add it to one of them, and to RESERVED_SLUGS if it is served at an address`);
  }
  return [...routes, ...readdirSync(join(WEB, "public"))];
}

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return sourceFiles(path);
    return /\.tsx?$/.test(name) ? [path] : [];
  });
}

describe("reserved slugs", () => {
  it("lists every top-level route and public file, so a person's slug can never shadow one", () => {
    const missing = topLevelRoutes().filter((route) => !RESERVED_SLUGS.has(route.toLowerCase()));
    expect(missing).toEqual([]);
  });

  it("holds no imported person's slug or handle", () => {
    const taken = getAllSubjects().flatMap((subject) =>
      [subject.slug, subject.x_handle, subject.linkedin_slug, subject.bluesky_handle].filter((name): name is string => Boolean(name) && isReservedSlug(name!)),
    );
    expect(taken).toEqual([]);
  });

  it("matches whatever the case, and with a leading @", () => {
    expect(isReservedSlug("about")).toBe(true);
    expect(isReservedSlug("About")).toBe(true);
    expect(isReservedSlug("@terms")).toBe(true);
    expect(isReservedSlug("run.txt")).toBe(true);
    expect(isReservedSlug("warren-buffett")).toBe(false);
  });

  it("treats a malformed address as naming nobody instead of throwing", () => {
    expect(cleanSubjectParam("%E0")).toBeNull();
    expect(resolveSubjectParam("%E0")).toBeNull();
    expect(isReservedSlug("%E0")).toBe(false);
    expect(cleanSubjectParam(" @ElonMusk ")).toBe("elonmusk");
  });
});

describe("address shape", () => {
  /** A cleaned address as the person page checks it, or false when it cannot be cleaned. */
  const shaped = (address: string) => {
    const cleaned = cleanSubjectParam(address);
    return cleaned !== null && isSubjectParamShape(cleaned);
  };

  it("passes every imported person's slug and handles, so the store is still read for names like theirs", () => {
    const refused = getAllSubjects().flatMap((subject) =>
      [subject.slug, subject.x_handle, subject.linkedin_slug, subject.bluesky_handle].filter((name): name is string => Boolean(name) && !shaped(name!)),
    );
    expect(refused).toEqual([]);
  });

  it("passes slugs, X handles, Bluesky handles, LinkedIn organisations and letters in other scripts", () => {
    for (const address of ["jane-doe", "Jane-Doe", "@_jane_doe", "jane.bsky.social", "company%2Fexample", "jos%C3%A9-garc%C3%ADa", "a".repeat(128)]) expect(shaped(address)).toBe(true);
  });

  it("refuses addresses that cannot name a person, so they answer not found without a store read", () => {
    for (const address of ["weird%20slug!", "-jane", ".env", "%2Fetc%2Fpasswd", "wp-login.php?x=1", "jane doe", "%3Cscript%3E", "a".repeat(254), "%E0"]) expect(shaped(address)).toBe(false);
  });
});

describe("site pages", () => {
  it("has a page file for every page the footers list", () => {
    for (const page of SITE_PAGES) expect(existsSync(join(APP, page.href, "page.tsx"))).toBe(true);
  });

  it("lists every page and every imported person in the sitemap, and no reserved address as a person", async () => {
    const urls = (await sitemap()).map((entry) => entry.url);
    expect(urls).toContain(CANONICAL_URL);
    for (const page of SITE_PAGES) expect(urls).toContain(CANONICAL_URL + page.href);
    for (const subject of getAllSubjects()) expect(urls).toContain(`${CANONICAL_URL}/${subject.slug}`);
    expect(new Set(urls).size).toBe(urls.length);
  });

  it("sets a canonical link and og:url on every page it owns", () => {
    const pages = ["page.tsx", ...SITE_PAGES.map((page) => `${page.href.slice(1)}/page.tsx`), "[slug]/page.tsx"];
    expect(pages).toContain("privacy/page.tsx");
    for (const page of pages) expect(readFileSync(join(APP, page), "utf8")).toContain("pageMetadata(");
  });
});

describe("links in headers, footers and pages", () => {
  /** Every literal site path in an href, as [file, path, hash]. */
  function internalLinks(): [string, string, string | null][] {
    const links: [string, string, string | null][] = [];
    for (const file of [...sourceFiles(COMPONENTS), ...sourceFiles(APP)]) {
      if (file.includes(join("app", "api"))) continue;
      const source = readFileSync(file, "utf8");
      for (const match of source.matchAll(/href="(\/[^"#]*)(?:#([^"]*))?"/g)) links.push([file, match[1]!, match[2] ?? null]);
    }
    for (const page of SITE_PAGES) links.push(["src/lib/links.ts", page.href, null]);
    return links;
  }

  /** The source of the page (and the components it is built from) that a path renders. */
  function pageSource(path: string): string | null {
    if (path === "/") return sourceFiles(COMPONENTS).map((file) => readFileSync(file, "utf8")).join("\n");
    const page = join(APP, path, "page.tsx");
    return existsSync(page) ? readFileSync(page, "utf8") : null;
  }

  it("point at an address that exists", () => {
    const routes = new Set(topLevelRoutes());
    const broken = internalLinks().filter(([, path]) => {
      const first = path.split("/")[1] ?? "";
      return path !== "/" && !routes.has(first) && !resolveSubjectParam(first);
    });
    expect(broken.map(([file, path]) => `${file}: ${path}`)).toEqual([]);
  });

  it("point at a section id that exists on the page", () => {
    const broken = internalLinks().filter(([, path, hash]) => {
      if (hash === null) return false;
      const source = pageSource(path);
      return source === null || !source.includes(`id="${hash}"`);
    });
    expect(broken.map(([file, path, hash]) => `${file}: ${path}#${hash}`)).toEqual([]);
  });

  it("hold for the extension's fixed links to the site too", () => {
    const extension = join(WEB, "..", "extension");
    const routes = new Set(topLevelRoutes());
    const links = [...sourceFiles(join(extension, "src")), ...sourceFiles(join(extension, "entrypoints"))].flatMap((file) =>
      [...readFileSync(file, "utf8").matchAll(/["'`]https:\/\/opencred\.ai(\/[a-z][^"'`#$]*)?(?:#([^"'`$]*))?["'`]/g)].map((match) => [file, match[1] ?? "/", match[2] ?? null] as const),
    );
    expect(links.some(([, path, hash]) => path === "/about" && hash === "contribute")).toBe(true);
    const broken = links.filter(([, path, hash]) => {
      const first = path.split("/")[1] ?? "";
      if (path !== "/" && !routes.has(first)) return true;
      return hash !== null && !(pageSource(path) ?? "").includes(`id="${hash}"`);
    });
    expect(broken.map(([file, path, hash]) => `${file}: ${path}${hash === null ? "" : "#" + hash}`)).toEqual([]);
  });

  it("keep the Add to Chrome address in one constant", () => {
    expect(EXTENSION_INSTALL_URL).toBe("https://chromewebstore.google.com/detail/opencred/aedhmhkegpigiecllmdnknamlkglpiic");
    const strays = [...sourceFiles(COMPONENTS), ...sourceFiles(APP)].filter((file) =>
      /tree\/main\/extension[`"']|chromewebstore\.google\.com/.test(readFileSync(file, "utf8")),
    );
    expect(strays).toEqual([]);
  });
});

describe("outcome labels", () => {
  it("word the two ends of the scale as the rest of the site does", () => {
    expect(formatOutcomeLabel("true")).toBe("Resolved true");
    expect(formatOutcomeLabel("mostly_true")).toBe("Mostly true");
    expect(formatOutcomeLabel("mixed")).toBe("Mixed");
    expect(formatOutcomeLabel("mostly_false")).toBe("Mostly false");
    expect(formatOutcomeLabel("false")).toBe("Resolved false");
  });
});

describe("index wall and group figures", () => {
  const scored = (slug: string, score: number) => ({ slug, name: slug, score, n_resolved: 10, insufficientRecord: false });
  const unscored = (slug: string) => ({ slug, name: slug, score: 50, n_resolved: 2, insufficientRecord: true });

  it("keeps everyone, with or without a picture", () => {
    const directory = getSlimSubjects().map(toDirectorySubject);
    expect(directory.some((subject) => subject.avatar === null)).toBe(true);
    expect(wallOrder(directory).map((subject) => subject.slug).sort()).toEqual(directory.map((subject) => subject.slug).sort());
  });

  it("orders scored people from lowest to highest and puts people without a score in the middle", () => {
    const order = wallOrder([scored("d", 90), unscored("u2"), scored("a", 52), scored("c", 80), unscored("u1"), scored("b", 60)]);
    expect(order.map((subject) => subject.slug)).toEqual(["a", "b", "u1", "u2", "c", "d"]);
  });

  it("leaves people with an insufficient record out of medians and labels them as such", () => {
    const group = [scored("a", 60), scored("b", 80), unscored("u")];
    expect(medianScore(scoredValues(group))).toBe(70);
    expect(medianScore(scoredValues([unscored("u")]))).toBeNull();
    expect(directoryScoreLabel({ name: "Ada Example", score: 50, insufficientRecord: true })).toBe("Ada Example, insufficient record");
    expect(directoryScoreLabel({ name: "Ada Example", score: 71.6, insufficientRecord: false })).toBe("Ada Example, score 72");
  });

  it("carries the insufficient-record flag from the subjects API shape into the directory", () => {
    const base = getSlimSubjects()[0]!;
    expect(toDirectorySubject(base).insufficientRecord).toBe(false);
    expect(toDirectorySubject({ ...base, insufficient_record: true }).insufficientRecord).toBe(true);
  });
});

describe("person page refresh", () => {
  /** A fake browser: a clock, one-shot timers and a visibility switch. */
  function fakeBrowser() {
    let now = 0;
    let visible = true;
    let nextId = 1;
    const timers = new Map<number, { at: number; run: () => void }>();
    const listeners = new Set<() => void>();
    const environment: PollEnvironment = {
      isVisible: () => visible,
      onVisibilityChange: (listener) => {
        listeners.add(listener);
        return () => listeners.delete(listener);
      },
      now: () => now,
      setTimeout: (callback, ms) => {
        timers.set(nextId, { at: now + ms, run: callback });
        return nextId++;
      },
      clearTimeout: (handle) => void timers.delete(handle as number),
    };
    return {
      environment,
      listeners,
      /** Moves the clock forward, running each timer as it falls due. */
      async advance(ms: number) {
        const end = now + ms;
        for (;;) {
          const due = [...timers.entries()].filter(([, timer]) => timer.at <= end).sort((a, b) => a[1].at - b[1].at)[0];
          if (!due) break;
          timers.delete(due[0]);
          now = due[1].at;
          due[1].run();
          await Promise.resolve();
          await Promise.resolve();
        }
        now = end;
      },
      setVisible(value: boolean) {
        visible = value;
        for (const listener of listeners) listener();
      },
    };
  }

  it("runs at once, then on every interval while the tab is visible", async () => {
    const browser = fakeBrowser();
    let runs = 0;
    startVisiblePoll(() => void runs++, 60_000, browser.environment);
    await browser.advance(0);
    expect(runs).toBe(1);
    await browser.advance(180_000);
    expect(runs).toBe(4);
  });

  it("makes no request while the tab is hidden, and catches up when it is shown again", async () => {
    const browser = fakeBrowser();
    let runs = 0;
    startVisiblePoll(() => void runs++, 60_000, browser.environment);
    await browser.advance(0);
    browser.setVisible(false);
    await browser.advance(600_000);
    expect(runs).toBe(1);
    browser.setVisible(true);
    await browser.advance(0);
    expect(runs).toBe(2);
    await browser.advance(60_000);
    expect(runs).toBe(3);
  });

  it("does not run early when the tab is hidden and shown within one interval", async () => {
    const browser = fakeBrowser();
    let runs = 0;
    startVisiblePoll(() => void runs++, 60_000, browser.environment);
    await browser.advance(0);
    browser.setVisible(false);
    await browser.advance(20_000);
    browser.setVisible(true);
    await browser.advance(30_000);
    expect(runs).toBe(1);
    await browser.advance(10_000);
    expect(runs).toBe(2);
  });

  it("starts hidden without a request, and stops for good when asked", async () => {
    const browser = fakeBrowser();
    browser.setVisible(false);
    let runs = 0;
    const stop = startVisiblePoll(() => void runs++, 60_000, browser.environment);
    await browser.advance(120_000);
    expect(runs).toBe(0);
    browser.setVisible(true);
    await browser.advance(0);
    expect(runs).toBe(1);
    stop();
    expect(browser.listeners.size).toBe(0);
    await browser.advance(600_000);
    expect(runs).toBe(1);
  });
});
