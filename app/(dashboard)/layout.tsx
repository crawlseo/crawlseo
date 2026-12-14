import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { redirect } from "next/navigation";
import { AppShell } from "@/components/layout/app-shell";
import { APP_VERSION } from "@/lib/version";
import { availableUpdate } from "@/lib/update-check";
import { cloudHintsEnabled } from "@/lib/cloud-hints";

export default async function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const session = await auth();
  // A session without a user id is no session: Prisma drops a filter whose
  // value is undefined, so the query below would list every site on the server.
  const userId = session?.user?.id;
  if (!session || !userId) {
    redirect("/login");
  }

  const sites = await db.site.findMany({
    where: { userId },
    select: { id: true, domain: true },
    orderBy: { domain: "asc" },
  });

  // Latest day of Search Console data per site, for the sidebar status block.
  const latest = sites.length
    ? await db.page.groupBy({
        by: ["siteId"],
        where: { siteId: { in: sites.map((s) => s.id) } },
        _max: { date: true },
      })
    : [];
  const dataThrough = Object.fromEntries(
    latest.map((row) => [row.siteId, row._max.date?.toISOString().slice(0, 10) ?? null])
  );

  return (
    <AppShell
      email={session.user?.email}
      name={session.user?.name}
      image={session.user?.image}
      version={APP_VERSION}
      update={availableUpdate()}
      sites={sites.map((s) => ({ ...s, dataThrough: dataThrough[s.id] ?? null }))}
      showCloudPromo={cloudHintsEnabled()}
    >
      {children}
    </AppShell>
  );
}
