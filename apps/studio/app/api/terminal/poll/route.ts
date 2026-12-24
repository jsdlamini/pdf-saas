import type { NextRequest } from "next/server";
import { getAuth } from "@clerk/nextjs/server";
import { createRateLimiter } from "@wiserfiles/shared/rate-limit";
import { proxyTerminal } from "@/lib/terminal-proxy";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Polling runs ~7x/sec per active session; allow generously.
const checkRateLimit = createRateLimiter(60_000, 1000);

function jsonError(msg: string, status: number) {
  return Response.json({ error: msg }, { status });
}

// Read accumulated output + exit status from a running terminal session.
export async function POST(request: NextRequest) {
  const { userId } = await getAuth(request);
  if (!userId) return jsonError("Sign in required.", 401);
  if (!checkRateLimit(`terminal-poll:${userId}`)) return jsonError("Too many requests.", 429);

  const body = (await request.json().catch(() => null)) as { sessionId?: string } | null;
  if (!body?.sessionId) return jsonError("sessionId is required.", 400);

  return Response.json(await proxyTerminal("/term/poll", { sessionId: body.sessionId }));
}
