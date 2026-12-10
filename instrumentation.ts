// Runs once when the Next.js server starts.
export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs" && process.env.NEXT_PHASE !== "phase-production-build") {
    // A fork's job types, schedules and policies (extensions/index.ts), before
    // anything can queue or run a job in this process.
    const { registerExtensions } = await import("@/extensions");
    registerExtensions();
    // One info line about the hosted version, once per server start. Left out
    // on Vercel, where every cold start would repeat it, and with
    // CRAWLSEO_HIDE_CLOUD_PROMO=true.
    if (!process.env.VERCEL) {
      const { startupHintLine } = await import("@/lib/cloud-hints");
      const line = startupHintLine();
      if (line) console.info(line);
    }
    const { db } = await import("@/lib/db");
    const { recoverCrawlsOnStartup } = await import("@/lib/crawler/lifecycle");
    const { startInlineJobLoop } = await import("@/lib/jobs/inline");
    // Crawls from before the job queue left RUNNING by the previous server
    // process (#57). Not awaited: a slow database must not hold up the server,
    // and the pages apply the same rule on every request anyway.
    void recoverCrawlsOnStartup(db);
    // WORKER_MODE=inline (the default) on a long-running server: this process
    // runs queued jobs itself. The loop recovers jobs of dead processes first.
    startInlineJobLoop(db);
  }
}
