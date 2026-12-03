import http from "node:http";
import https from "node:https";
import type { LookupFunction } from "node:net";
import { isIP } from "node:net";
import type { Readable } from "node:stream";
import zlib from "node:zlib";

/** One HTTP GET, connected to an address the fetcher has already resolved and checked. */
export interface TransportRequest {
  url: URL;
  /** IP address to connect to; the URL's host name is still used for the Host header and TLS. */
  address: string;
  headers: Record<string, string>;
  /** Largest decoded body allowed; a larger body rejects with TransportBodyTooLargeError. */
  maxBytes: number;
  signal: AbortSignal;
}

export interface TransportResponse {
  status: number;
  /** Response headers with lower-case names. */
  headers: Record<string, string>;
  /** Decoded body (content encoding removed). Empty for redirects. */
  body: Uint8Array;
}

/**
 * Sends one GET without following redirects. Implementations must connect only to
 * `request.address`, remove content encoding, and stop reading past `maxBytes`.
 */
export type Transport = (request: TransportRequest) => Promise<TransportResponse>;

export class TransportBodyTooLargeError extends Error {
  constructor(readonly maxBytes: number) {
    super(`response body exceeds ${maxBytes} bytes`);
    this.name = "TransportBodyTooLargeError";
  }
}

function decoderFor(encoding: string | undefined): zlib.Gunzip | zlib.Inflate | zlib.BrotliDecompress | null | "unsupported" {
  const value = (encoding ?? "identity").trim().toLowerCase();
  if (value === "" || value === "identity") return null;
  if (value === "gzip" || value === "x-gzip") return zlib.createGunzip();
  if (value === "deflate") return zlib.createInflate();
  if (value === "br") return zlib.createBrotliDecompress();
  return "unsupported";
}

function headerRecord(headers: http.IncomingHttpHeaders): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [name, value] of Object.entries(headers)) {
    if (value !== undefined) out[name.toLowerCase()] = Array.isArray(value) ? value.join(", ") : value;
  }
  return out;
}

/**
 * Default transport on node:http and node:https. The socket connects to the checked address through
 * a fixed `lookup`, so a DNS answer that changes between the check and the connection (DNS rebinding)
 * cannot redirect it, while TLS still verifies the certificate against the URL's host name.
 */
export const nodeTransport: Transport = (request) =>
  new Promise<TransportResponse>((resolve, reject) => {
    const { url, address, maxBytes, signal } = request;
    const family = isIP(address);
    const lookup: LookupFunction = (_hostname, options, callback) => {
      if (options.all) (callback as (err: null, addresses: { address: string; family: number }[]) => void)(null, [{ address, family }]);
      else callback(null, address, family);
    };
    const client = url.protocol === "https:" ? https : http;
    const req = client.request(
      url,
      { method: "GET", headers: request.headers, lookup, agent: false, signal },
      (res) => {
        const status = res.statusCode ?? 0;
        const headers = headerRecord(res.headers);
        if (status >= 300 && status < 400) {
          res.resume();
          resolve({ status, headers, body: new Uint8Array() });
          return;
        }
        const declared = Number(headers["content-length"]);
        const decoder = decoderFor(headers["content-encoding"]);
        if (decoder === "unsupported") {
          res.destroy();
          reject(new Error(`unsupported content encoding: ${headers["content-encoding"]}`));
          return;
        }
        if (decoder === null && Number.isFinite(declared) && declared > maxBytes) {
          res.destroy();
          reject(new TransportBodyTooLargeError(maxBytes));
          return;
        }
        const stream: Readable = decoder === null ? res : res.pipe(decoder);
        const chunks: Buffer[] = [];
        let size = 0;
        const fail = (error: Error) => {
          res.destroy();
          if (decoder !== null) decoder.destroy();
          reject(error);
        };
        if (decoder !== null) res.on("error", fail);
        stream.on("data", (chunk: Buffer) => {
          size += chunk.length;
          if (size > maxBytes) {
            fail(new TransportBodyTooLargeError(maxBytes));
            return;
          }
          chunks.push(chunk);
        });
        stream.on("error", fail);
        stream.on("end", () => resolve({ status, headers, body: new Uint8Array(Buffer.concat(chunks)) }));
      },
    );
    req.on("error", reject);
    req.end();
  });
