import { describe, expect, it } from "bun:test";
import { checkQuote } from "@opencred/core";
import {
  archiveRefusal,
  extractHtmlText,
  extractPageText,
  extractXMainPost,
  INTERSTITIAL_MARKERS,
  INTERSTITIAL_MAX_CHARS,
  isXStatusUrl,
  isXUrl,
  MIN_ARCHIVE_WORDS,
  TextExtractionError,
} from "../src/index.js";
import { readFixture, xStatusPage } from "./helpers.js";

describe("extractPageText: HTML", () => {
  it("keeps the readable text and drops scripts, styles, templates and noscript", async () => {
    const page = await extractPageText(await readFixture("article.html"), "text/html; charset=utf-8");
    expect(page.format).toBe("html");
    expect(page.title).toBe("Acme ships the Widget 2");
    expect(page.text).toContain("Acme ships the Widget\u00A02");
    expect(page.text).toContain("Acme said on Tuesday that it had shipped 1,808,581 units in 2025, short of its \u201Ctwo million\u201D target.");
    expect(page.text).not.toContain("fakeQuote");
    expect(page.text).not.toContain("We will ship 10 million units");
    expect(page.text).not.toContain("Template text");
    expect(page.text).not.toContain("Enable JavaScript");
    expect(page.text).not.toContain("color: red");
  });

  it("puts block elements and <br> on their own lines and keeps <pre> spacing", async () => {
    const page = await extractPageText(await readFixture("article.html"), "text/html");
    const lines = page.text.split("\n");
    expect(lines).toContain("Shipments resume in March.");
    expect(lines).toContain("Revenue: $5.2bn");
    expect(lines).toContain("Margin: 48.7%");
    expect(lines).toContain("2024 1,204,000");
  });

  it("produces text the quote check verifies with curly quotes and entities", async () => {
    const page = await extractPageText(await readFixture("article.html"), "text/html");
    expect(checkQuote("\"We didn't hit the goal, but demand is strong,\" the chief executive said.", page.text).verified).toBe(true);
    expect(checkQuote("shipped 1,808,581 units in 2025", page.text).verified).toBe(true);
    expect(checkQuote("We will ship 10 million units by June.", page.text).verified).toBe(false);
  });

  it("decodes with the declared or <meta> charset", async () => {
    const latin1 = new Uint8Array([...new TextEncoder().encode("<p>caf"), 0xe9, ...new TextEncoder().encode("</p>")]);
    expect((await extractPageText(latin1, "text/html; charset=iso-8859-1")).text).toBe("caf\u00E9");
    const meta = new Uint8Array([...new TextEncoder().encode('<html><head><meta charset="windows-1252"></head><p>caf'), 0xe9, ...new TextEncoder().encode("</p>")]);
    expect((await extractPageText(meta, "text/html")).text).toBe("caf\u00E9");
  });

  it("sniffs untyped HTML", async () => {
    const page = await extractPageText(new TextEncoder().encode("<!DOCTYPE html><title>T</title><p>Body</p>"), null);
    expect(page).toEqual({ format: "html", text: "Body", title: "T" });
  });

  it("collapses source whitespace inside a paragraph", () => {
    expect(extractHtmlText("<p>one\n   two\t three</p><div>four</div>").text).toBe("one two three\n\nfour");
  });
});

describe("extractPageText: PDF", () => {
  it("extracts the text layer line by line with the PDF title", async () => {
    const page = await extractPageText(await readFixture("report.pdf"), "application/pdf");
    expect(page.format).toBe("pdf");
    expect(page.title).toBe("Annual report 2025");
    expect(page.text.split("\n")).toEqual([
      "Annual report 2025",
      "Revenue rose to $5.2 billion as the inter-",
      "national expansion continued across 14 markets.",
      "We expect revenue growth of 10-12% next year.",
    ]);
  });

  it("keeps line-break hyphenation visible to the quote check", async () => {
    const page = await extractPageText(await readFixture("report.pdf"), "application/octet-stream");
    expect(checkQuote("as the international expansion continued", page.text).verified).toBe(true);
    expect(checkQuote("as the inter-national expansion continued", page.text).verified).toBe(true);
  });

  it("recognises a PDF by its header whatever the content type says", async () => {
    expect((await extractPageText(await readFixture("report.pdf"), "text/html")).format).toBe("pdf");
  });

  it("reports a broken PDF as an extraction failure", async () => {
    const error = await extractPageText(new TextEncoder().encode("%PDF-1.4 not really"), "application/pdf").catch((e: unknown) => e);
    expect(error).toBeInstanceOf(TextExtractionError);
    expect((error as TextExtractionError).code).toBe("extraction_failed");
  });
});

describe("extractPageText: X (Twitter) status pages", () => {
  const encode = (page: string) => new TextEncoder().encode(page);
  const POST = "We will ship the Widget 2 in March.\n\nNo delays this time.";
  const REPLY = "Acme will never ship the Widget 2, and I will eat my hat if it does.";
  const OWN_REPLY = "We have missed dates before, that is true.";
  const STATUS_URL = "https://x.com/adaexample/status/1234567890123456789";
  const shortPage = xStatusPage({ name: "Ada Example", text: POST, others: [["Rival Account", REPLY], ["Ada Example", OWN_REPLY]] });
  const LONG_POST = Array.from({ length: 120 }, (_, i) => `Sentence ${i + 1} of the long post says something about widgets.`).join(" ");

  it("recognises status URLs on x.com and twitter.com and their subdomains", () => {
    for (const url of [
      STATUS_URL,
      "https://twitter.com/adaexample/status/1234567890123456789",
      "https://mobile.twitter.com/adaexample/status/1234567890123456789?s=20",
      "https://www.x.com/adaexample/statuses/1234567890123456789",
      "https://x.com/i/web/status/1234567890123456789",
      "https://x.com/i/status/1234567890123456789",
      "https://X.com/adaexample/status/1234567890123456789/photo/1",
    ]) {
      expect([url, isXStatusUrl(url)]).toEqual([url, true]);
      expect(isXUrl(url)).toBe(true);
    }
    for (const url of ["https://x.com/adaexample", "https://x.com/adaexample/status/", "https://x.com/search?q=status/1", "https://x.com/i/flow/login"]) {
      expect([url, isXStatusUrl(url)]).toEqual([url, false]);
      expect(isXUrl(url)).toBe(true);
    }
    for (const url of ["https://example.com/adaexample/status/1234567890123456789", "https://notx.com/a/status/1", "https://x.com.example.org/a/status/1", "not a url", null, undefined]) {
      expect(isXStatusUrl(url)).toBe(false);
      expect(isXUrl(url)).toBe(false);
    }
  });

  it("extracts only the main post: no replies, other accounts' posts or sign-in text", async () => {
    const page = await extractPageText(encode(shortPage), "text/html; charset=utf-8", STATUS_URL);
    expect(page).toEqual({ format: "html", text: POST, title: 'Ada Example on X: "We will ship the Widget 2 in March. No delays this time." / X', text_scope: "main_post" });
    expect(checkQuote("We will ship the Widget 2 in March.", page.text).verified).toBe(true);
    expect(checkQuote(REPLY, page.text).verified).toBe(false);
    expect(checkQuote(OWN_REPLY, page.text).verified).toBe(false);
    expect(checkQuote("Sign up now to get your own personalized timeline!", page.text).verified).toBe(false);
  });

  it("would have archived the replies and sign-in text from the whole page", async () => {
    const whole = await extractPageText(encode(shortPage), "text/html; charset=utf-8");
    expect(whole.text_scope).toBeUndefined();
    expect(checkQuote(REPLY, whole.text).verified).toBe(true);
    expect(checkQuote("Sign up now to get your own personalized timeline!", whole.text).verified).toBe(true);
  });

  it("completes a long post from the page's heading when the heading starts with the metadata text", async () => {
    const html = xStatusPage({ name: "Ada Example", text: LONG_POST, others: [["Rival Account", REPLY]] });
    expect(html).toContain("…");
    const page = await extractPageText(encode(html), "text/html", STATUS_URL);
    expect(page.text).toBe(LONG_POST);
    expect(page.text_scope).toBe("main_post");
    expect(page.text_truncated).toBeUndefined();
    expect(checkQuote("Sentence 120 of the long post says something about widgets.", page.text).verified).toBe(true);
    expect(checkQuote(REPLY, page.text).verified).toBe(false);
  });

  it("keeps only the start of a long post, cut to a whole word and marked truncated, when the heading does not match", async () => {
    for (const headingText of [null, `Something else entirely. ${LONG_POST}`]) {
      const html = xStatusPage({ name: "Ada Example", text: LONG_POST, headingText, others: [["Rival Account", REPLY]] });
      const page = await extractPageText(encode(html), "text/html", STATUS_URL);
      expect(page.text_scope).toBe("main_post");
      expect(page.text_truncated).toBe(true);
      expect(LONG_POST.startsWith(page.text)).toBe(true);
      expect(page.text.length).toBeGreaterThan(250);
      expect(page.text.length).toBeLessThan(300);
      expect(LONG_POST[page.text.length]).toBe(" ");
      expect(page.text.endsWith("…")).toBe(false);
      expect(checkQuote(REPLY, page.text).verified).toBe(false);
    }
  });

  it("keeps a post that itself ends with an ellipsis", async () => {
    const text = "We will see what the spring brings…";
    const page = await extractPageText(encode(xStatusPage({ name: "Ada Example", text })), "text/html", STATUS_URL);
    expect(page.text).toBe(text);
    expect(page.text_truncated).toBeUndefined();
  });

  it("falls back to the title when the page has no description", async () => {
    const page = await extractPageText(encode(xStatusPage({ name: "Ada Example", text: POST, description: null })), "text/html", STATUS_URL);
    expect(page.text).toBe(POST);
    expect(page.text_scope).toBe("main_post");
  });

  it("refuses a status page whose metadata does not hold the post or disagrees with itself", async () => {
    const pages = [
      xStatusPage({ name: "Ada Example", text: POST, description: null, titleText: null }),
      xStatusPage({ name: "Ada Example", text: POST, description: "X. It’s what’s happening." }),
      "<!DOCTYPE html><html><head><title>Log in to X / X</title></head><body><h1>Sign in to X</h1><p>Phone, email, or username</p></body></html>",
    ];
    for (const html of pages) {
      const error = await extractPageText(encode(html), "text/html", STATUS_URL).catch((e: unknown) => e);
      expect(error).toBeInstanceOf(TextExtractionError);
      expect((error as TextExtractionError).code).toBe("no_main_post");
    }
  });

  it("refuses pages on X that are not a single post", async () => {
    for (const url of ["https://x.com/adaexample", "https://x.com/i/flow/login", "https://twitter.com/search?q=widget"]) {
      const error = await extractPageText(encode(shortPage), "text/html", url).catch((e: unknown) => e);
      expect(error).toBeInstanceOf(TextExtractionError);
      expect((error as TextExtractionError).code).toBe("no_main_post");
    }
  });

  it("leaves pages on other sites alone, whatever their path", async () => {
    const page = await extractPageText(encode(shortPage), "text/html", "https://example.com/adaexample/status/1234567890123456789");
    expect(page.text_scope).toBeUndefined();
    expect(page.text).toContain(REPLY);
  });

  it("reads the post from extractXMainPost directly", () => {
    expect(extractXMainPost(shortPage)).toEqual({ text: POST, title: 'Ada Example on X: "We will ship the Widget 2 in March. No delays this time." / X', truncated: false });
    expect(extractXMainPost("<html><body><p>No metadata here.</p></body></html>")).toBeNull();
  });
});

describe("archiveRefusal", () => {
  const html = (text: string, title: string | null = null) => ({ format: "html" as const, text, title });

  it("refuses text with fewer than three words, in any format", () => {
    expect(MIN_ARCHIVE_WORDS).toBe(3);
    for (const text of ["", "   \n ", "Loading…", "Sign in", "© 2026", "- - - - -"]) {
      expect([text, archiveRefusal(html(text))?.code]).toEqual([text, "no_text"]);
      expect(archiveRefusal({ format: "pdf", text, title: null })?.code).toBe("no_text");
      expect(archiveRefusal({ format: "text", text, title: null })?.code).toBe("no_text");
    }
    expect(archiveRefusal(html("Acme shipped 1,808,581 units."))).toBeNull();
    expect(archiveRefusal(html("three short words"))).toBeNull();
    expect(archiveRefusal(html("我们将"))).toBeNull();
    expect(archiveRefusal({ format: "text", text: "x".repeat(5000) + " then three words", title: null })).toBeNull();
  });

  it("refuses a short page with the wording of a robot check or sign-in wall", () => {
    const walls: [string, string | null][] = [
      ["Checking your browser before accessing example.com. This process is automatic.", "Just a moment..."],
      ["Verify you are human by completing the action below. example.com needs to review the security of your connection.", "example.com"],
      ["Sorry, you have been blocked. You are unable to access example.com", "Attention Required! | Cloudflare"],
      ["Our systems have detected unusual traffic from your computer network. Please try again later.", "Sorry..."],
      ["Please enable JS and disable any ad blocker", "example.com"],
      ["Log in or sign up to view posts from this account. See photos and videos.", "Example"],
      ["You must be logged in to read this article. Username Password", "Members"],
      ["JavaScript is not available. We’ve detected that JavaScript is disabled in this browser.", "X"],
      ["Press & Hold to confirm you are a human (and not a bot).", "Access to this page has been denied"],
      ["Are you a robot? Please complete the challenge below to continue.", "Bloomberg"],
    ];
    for (const [text, title] of walls) expect([text, archiveRefusal(html(text, title))?.code]).toEqual([text, "interstitial"]);
    expect(archiveRefusal(html("Please wait while we check things for you.", "Just a moment…"))?.code).toBe("interstitial");
  });

  it("keeps a full-length article that mentions such wording, a PDF, a plain text and a main post", () => {
    const article = "The minister said the site asks visitors to verify you are human before they read it. " + "More of the article follows here. ".repeat(80);
    expect(article.length).toBeGreaterThan(INTERSTITIAL_MAX_CHARS);
    expect(archiveRefusal(html(article, "Just a moment..."))).toBeNull();
    expect(archiveRefusal({ format: "pdf", text: "Are you a robot? A short essay.", title: null })).toBeNull();
    expect(archiveRefusal({ format: "text", text: "Are you a robot? A short essay.", title: null })).toBeNull();
    expect(archiveRefusal({ format: "html", text: "Are you a robot? I am not, I promise.", title: null, text_scope: "main_post" })).toBeNull();
    expect(archiveRefusal(html("A short statement: we will sign the agreement in March.", "Statement"))).toBeNull();
    expect(INTERSTITIAL_MARKERS.every((marker) => marker === marker.toLowerCase())).toBe(true);
  });

  it("refuses a fetch that was redirected to a sign-in page", () => {
    const page = html("Welcome back. Enter your email address and password to carry on reading.", "Welcome");
    for (const finalUrl of [
      "https://www.example.com/login?next=%2Fstory",
      "https://example.com/accounts/login/",
      "https://example.com/authwall?trk=x",
      "https://id.example.com/signin",
      "https://example.com/sign-in.html",
      "https://example.com/users/sign_in",
      "https://example.com/Login.aspx",
    ]) {
      expect([finalUrl, archiveRefusal(page, { url: "https://example.com/story", finalUrl })?.code]).toEqual([finalUrl, "sign_in_redirect"]);
    }
    expect(archiveRefusal(page, { url: "https://example.com/story", finalUrl: "https://example.com/story/" })).toBeNull();
    expect(archiveRefusal(page, { url: "https://example.com/story", finalUrl: "https://example.com/news/login-rules-change" })).toBeNull();
    expect(archiveRefusal(page, { url: "https://example.com/login", finalUrl: "https://example.com/login/" })).toBeNull();
    expect(archiveRefusal(page, { url: "https://example.com/login", finalUrl: "https://example.com/login" })).toBeNull();
    expect(archiveRefusal(page)).toBeNull();
  });
});

describe("extractPageText: other types", () => {
  it("reads plain text", async () => {
    const page = await extractPageText(new TextEncoder().encode("line one\r\n  line two  \r\n"), "text/plain; charset=utf-8");
    expect(page).toEqual({ format: "text", text: "line one\nline two", title: null });
  });

  it("refuses types it cannot read", async () => {
    for (const type of ["image/png", "application/json", null]) {
      const error = await extractPageText(new Uint8Array([1, 2, 3]), type).catch((e: unknown) => e);
      expect(error).toBeInstanceOf(TextExtractionError);
      expect((error as TextExtractionError).code).toBe("unsupported_content_type");
    }
  });
});
