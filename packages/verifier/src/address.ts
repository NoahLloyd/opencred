import { isIP } from "node:net";

type Ipv4Range = readonly [base: number, prefix: number];

function ipv4ToNumber(address: string): number | null {
  const parts = address.split(".");
  if (parts.length !== 4) return null;
  let value = 0;
  for (const part of parts) {
    if (!/^\d{1,3}$/.test(part)) return null;
    const octet = Number(part);
    if (octet > 255) return null;
    value = value * 256 + octet;
  }
  return value;
}

function range(cidr: string): Ipv4Range {
  const [base, prefix] = cidr.split("/");
  return [ipv4ToNumber(base ?? "")!, Number(prefix)];
}

/** IPv4 ranges that are not public unicast: private, loopback, link-local (cloud metadata), shared, reserved, documentation, benchmarking, multicast and broadcast. */
const BLOCKED_IPV4: readonly Ipv4Range[] = [
  "0.0.0.0/8",
  "10.0.0.0/8",
  "100.64.0.0/10",
  "127.0.0.0/8",
  "169.254.0.0/16",
  "172.16.0.0/12",
  "192.0.0.0/24",
  "192.0.2.0/24",
  "192.31.196.0/24",
  "192.52.193.0/24",
  "192.88.99.0/24",
  "192.168.0.0/16",
  "192.175.48.0/24",
  "198.18.0.0/15",
  "198.51.100.0/24",
  "203.0.113.0/24",
  "224.0.0.0/4",
  "240.0.0.0/4",
].map(range);

function inIpv4Range(value: number, [base, prefix]: Ipv4Range): boolean {
  const size = 2 ** (32 - prefix);
  return value >= base && value < base + size;
}

function isPublicIpv4(address: string): boolean {
  const value = ipv4ToNumber(address);
  return value !== null && !BLOCKED_IPV4.some((r) => inIpv4Range(value, r));
}

/** Parses an IPv6 address (no zone id) into eight 16-bit groups. */
function parseIpv6(address: string): number[] | null {
  let text = address;
  const lastColon = text.lastIndexOf(":");
  const tail = text.slice(lastColon + 1);
  if (tail.includes(".")) {
    const v4 = ipv4ToNumber(tail);
    if (v4 === null) return null;
    text = `${text.slice(0, lastColon + 1)}${(v4 >>> 16).toString(16)}:${(v4 & 0xffff).toString(16)}`;
  }
  const parseGroups = (part: string): number[] | null => {
    if (part === "") return [];
    const out: number[] = [];
    for (const group of part.split(":")) {
      if (!/^[0-9a-f]{1,4}$/i.test(group)) return null;
      out.push(parseInt(group, 16));
    }
    return out;
  };
  const halves = text.split("::");
  if (halves.length > 2) return null;
  const head = parseGroups(halves[0] ?? "");
  const rest = halves.length === 2 ? parseGroups(halves[1] ?? "") : [];
  if (head === null || rest === null) return null;
  if (halves.length === 1) return head.length === 8 ? head : null;
  const fill = 8 - head.length - rest.length;
  if (fill < 1) return null;
  return [...head, ...new Array<number>(fill).fill(0), ...rest];
}

function embeddedIpv4(groups: number[]): string {
  const hi = groups[6] ?? 0;
  const lo = groups[7] ?? 0;
  return [hi >> 8, hi & 255, lo >> 8, lo & 255].join(".");
}

function isPublicIpv6(address: string): boolean {
  const groups = parseIpv6(address);
  if (groups === null) return false;
  const [g0 = 0, g1 = 0, g2 = 0, g3 = 0, g4 = 0, g5 = 0] = groups;
  if (g0 === 0 && g1 === 0 && g2 === 0 && g3 === 0 && g4 === 0 && g5 === 0xffff) return isPublicIpv4(embeddedIpv4(groups));
  if (g0 === 0x64 && g1 === 0xff9b && g2 === 0 && g3 === 0 && g4 === 0 && g5 === 0) return isPublicIpv4(embeddedIpv4(groups));
  if ((g0 & 0xe000) !== 0x2000) return false;
  if (g0 === 0x2001 && g1 < 0x200) return false;
  if (g0 === 0x2001 && g1 === 0x0db8) return false;
  if (g0 === 0x2002) return false;
  if (g0 === 0x3fff && g1 < 0x1000) return false;
  return true;
}

/**
 * True only for a public unicast IP address. Everything else is refused: private, loopback,
 * link-local (including cloud metadata such as 169.254.169.254 and fd00:ec2::254), shared and
 * carrier-grade NAT, multicast, reserved, documentation and benchmarking ranges, unique-local and
 * site-local IPv6, IETF protocol ranges such as Teredo, and 6to4. IPv4-mapped and NAT64 (64:ff9b::/96)
 * IPv6 addresses are judged by the IPv4 address they carry. Text that is not an IP address is false.
 */
export function isPublicIpAddress(address: string): boolean {
  const bare = address.startsWith("[") && address.endsWith("]") ? address.slice(1, -1) : address;
  const family = isIP(bare);
  if (family === 4) return isPublicIpv4(bare);
  if (family === 6) return isPublicIpv6(bare);
  return false;
}
