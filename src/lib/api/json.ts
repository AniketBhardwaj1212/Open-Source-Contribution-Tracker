import { NextResponse } from "next/server";

/** Serialize Prisma BigInt fields as decimal strings for the JSON API. */
export function safeJson(data: unknown, init?: ResponseInit): NextResponse {
  const body = JSON.stringify(data, (_key, value: unknown) =>
    typeof value === "bigint" ? value.toString() : value
  );
  return new NextResponse(body, {
    ...init,
    headers: { "content-type": "application/json; charset=utf-8", ...init?.headers },
  });
}
