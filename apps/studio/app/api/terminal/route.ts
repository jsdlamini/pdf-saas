import type { NextRequest } from "next/server";
import { getAuth } from "@clerk/nextjs/server";
import { createRateLimiter } from "@wiserfiles/shared/rate-limit";
import { proxyTerminal } from "@/lib/terminal-proxy";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const checkRateLimit = createRateLimiter(60_000, 30);

function jsonError(msg: string, status: number) {
  return Response.json({ error: msg }, { status });
}

// Start an interactive terminal session (allowlisted command, open stdin).
export async function POST(request: NextRequest) {
  const { userId } = await getAuth(request);
  if (!userId) return jsonError("Sign in required.", 401);
  if (!checkRateLimit(`terminal:${userId}`)) return jsonError("Too many commands. Wait a minute and try again.", 429);

  const body = (await request.json().catch(() => null)) as {
    files?: Array<{ path: string; content: string }>;
    folders?: string[];
  } | null;
  if (!body) return jsonError("Invalid payload.", 400);

  return Response.json(await proxyTerminal("/term", { files: body.files ?? [], folders: body.folders ?? [] }));
}
