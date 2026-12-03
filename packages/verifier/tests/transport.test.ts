import { afterAll, beforeAll, describe, expect, it } from "bun:test";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { gzipSync } from "node:zlib";
import { nodeTransport, TransportBodyTooLargeError, type TransportRequest } from "../src/index.js";

// A loopback server stands in for the web; no request leaves the machine.
let server: Server;
let port = 0;
const seenHosts: string[] = [];

beforeAll(async () => {
  server = createServer((req, res) => {
    seenHosts.push(req.headers.host ?? "");
    if (req.url === "/plain") {
      res.writeHead(200, { "content-type": "text/plain" });
      res.end("plain body");
    } else if (req.url === "/gzip") {
      res.writeHead(200, { "content-type": "text/html", "content-encoding": "gzip" });
      res.end(gzipSync("<p>compressed</p>"));
    } else if (req.url === "/bomb") {
      res.writeHead(200, { "content-type": "text/plain", "content-encoding": "gzip" });
      res.end(gzipSync(Buffer.alloc(1_000_000)));
    } else if (req.url === "/big") {
      res.writeHead(200, { "content-type": "text/plain" });
      res.end(Buffer.alloc(5_000, 97));
    } else if (req.url === "/redirect") {
      res.writeHead(302, { location: "http://169.254.169.254/" });
      res.end("ignored");
    } else if (req.url === "/zstd") {
      res.writeHead(200, { "content-encoding": "zstd" });
      res.end("??");
    } else {
      res.writeHead(404);
      res.end();
    }
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  port = (server.address() as AddressInfo).port;
});

afterAll(() => {
  server.close();
});

function request(path: string, maxBytes = 1_000): TransportRequest {
  return {
    url: new URL(`http://pinned.invalid:${port}${path}`),
    address: "127.0.0.1",
    headers: { "accept-encoding": "gzip" },
    maxBytes,
    signal: AbortSignal.timeout(5_000),
  };
}

describe("nodeTransport", () => {
  it("connects to the given address while sending the URL's host name", async () => {
    const response = await nodeTransport(request("/plain"));
    expect(response.status).toBe(200);
    expect(response.headers["content-type"]).toBe("text/plain");
    expect(new TextDecoder().decode(response.body)).toBe("plain body");
    expect(seenHosts.at(-1)).toBe(`pinned.invalid:${port}`);
  });

  it("removes gzip content encoding", async () => {
    const response = await nodeTransport(request("/gzip"));
    expect(new TextDecoder().decode(response.body)).toBe("<p>compressed</p>");
  });

  it("caps the decoded size, so a small compressed body cannot expand past the cap", async () => {
    await expect(nodeTransport(request("/bomb", 10_000))).rejects.toBeInstanceOf(TransportBodyTooLargeError);
    await expect(nodeTransport(request("/big", 1_000))).rejects.toBeInstanceOf(TransportBodyTooLargeError);
  });

  it("returns redirects without following them", async () => {
    const response = await nodeTransport(request("/redirect"));
    expect(response.status).toBe(302);
    expect(response.headers.location).toBe("http://169.254.169.254/");
    expect(response.body).toHaveLength(0);
  });

  it("refuses unknown content encodings", async () => {
    await expect(nodeTransport(request("/zstd"))).rejects.toThrow("unsupported content encoding");
  });
});
