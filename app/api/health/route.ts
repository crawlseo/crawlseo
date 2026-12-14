import { db } from "@/lib/db";

// Whether the app reaches its database, for the Docker healthcheck and
// monitors. The same answer as /health: a status and nothing else. The
// database error goes to the server log, never to the caller.

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    await db.$queryRaw`SELECT 1`;
    return Response.json({ status: "ok" });
  } catch (error) {
    console.error("Health check: database unreachable:", error);
    return Response.json({ status: "error" }, { status: 503 });
  }
}
