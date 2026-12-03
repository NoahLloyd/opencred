import { describe, expect, it } from "bun:test";
import { isPublicIpAddress } from "../src/index.js";

describe("isPublicIpAddress", () => {
  it("accepts public IPv4 and IPv6 unicast addresses", () => {
    for (const address of ["93.184.216.34", "8.8.8.8", "1.1.1.1", "172.32.0.1", "100.128.0.1", "2606:4700:4700::1111", "2a00:1450:4009:81f::200e", "[2606:4700:4700::1111]"]) {
      expect(isPublicIpAddress(address)).toBe(true);
    }
  });

  it("refuses loopback, private, link-local and cloud metadata addresses", () => {
    for (const address of [
      "127.0.0.1",
      "127.255.255.254",
      "10.0.0.1",
      "172.16.0.1",
      "172.31.255.255",
      "192.168.1.1",
      "169.254.169.254",
      "100.100.100.200",
      "0.0.0.0",
      "::1",
      "[::1]",
      "::",
      "fe80::1",
      "fd00:ec2::254",
      "fc00::1",
    ]) {
      expect(isPublicIpAddress(address)).toBe(false);
    }
  });

  it("refuses multicast, broadcast, reserved, documentation and benchmarking ranges", () => {
    for (const address of ["224.0.0.1", "239.255.255.250", "255.255.255.255", "240.0.0.1", "192.0.2.1", "198.51.100.7", "203.0.113.9", "198.18.0.1", "192.0.0.8", "ff02::1", "2001:db8::1", "fec0::1", "3fff::1", "100::1"]) {
      expect(isPublicIpAddress(address)).toBe(false);
    }
  });

  it("judges IPv4-mapped and NAT64 IPv6 addresses by the IPv4 address they carry", () => {
    expect(isPublicIpAddress("::ffff:127.0.0.1")).toBe(false);
    expect(isPublicIpAddress("::ffff:7f00:1")).toBe(false);
    expect(isPublicIpAddress("::ffff:169.254.169.254")).toBe(false);
    expect(isPublicIpAddress("::ffff:93.184.216.34")).toBe(true);
    expect(isPublicIpAddress("64:ff9b::10.0.0.1")).toBe(false);
    expect(isPublicIpAddress("64:ff9b::8.8.8.8")).toBe(true);
  });

  it("refuses tunnelling prefixes that can hide an internal IPv4 address", () => {
    expect(isPublicIpAddress("2002:7f00:1::1")).toBe(false);
    expect(isPublicIpAddress("2001:0:4136:e378:8000:63bf:3fff:fdd2")).toBe(false);
    expect(isPublicIpAddress("::127.0.0.1")).toBe(false);
  });

  it("refuses text that is not an IP address", () => {
    for (const value of ["localhost", "example.com", "", "1.2.3", "1.2.3.256", "fe80::1%eth0", "::ffff:999.0.0.1"]) {
      expect(isPublicIpAddress(value)).toBe(false);
    }
  });
});
