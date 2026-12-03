import { describe, expect, it } from "bun:test";
import { checkQuote } from "@opencred/core";
import { extractHtmlText, extractPageText, TextExtractionError } from "../src/index.js";
import { readFixture } from "./helpers.js";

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
