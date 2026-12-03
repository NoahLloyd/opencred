import { NextResponse } from "next/server";

export function corsHeaders(methods: string): Record<string, string> {
  return {
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Methods": methods,
    "Access-Control-Allow-Headers": "Content-Type, Accept, Authorization, Mcp-Session-Id, Mcp-Protocol-Version",
    "Cache-Control": "no-store",
  };
}

export function jsonResponse(body: unknown, status: number, headers: Record<string, string>): NextResponse {
  return NextResponse.json(body, { status, headers });
}
