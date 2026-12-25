import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import Link from "next/link";
import { redirect } from "next/navigation";
import { PageHeader } from "@/components/ui/page-header";
import { dataAsOf } from "@/lib/data-as-of";
import { emailAvailable, emailsEnabled } from "@/lib/email/config";
import { EvaluateAlertsButton } from "@/components/sites/evaluate-alerts-button";
import { formatDay } from "@/lib/format";
import { Pill } from "@/components/ui/pill";
import { siteMetadata } from "@/lib/page-title";
import { lastAlertMessages } from "@/lib/alerts/last-message";
import { alertRuleText } from "@/lib/alerts/rules";
import { getAlertEmail, getWebhook } from "@/lib/user-settings";
import { webhooksEnabled } from "@/lib/webhooks/config";

export const generateMetadata = siteMetadata("Alerts");

interface Props {
  params: Promise<{ siteId: string }>;
}

export default async function AlertsPage({ params }: Props) {
  const session = await auth();
  const userId = session?.user?.id;
  if (!userId) redirect("/login");
  const { siteId } = await params;

  const site = await db.site.findUnique({
    where: { id: siteId },
    select: { userId: true, domain: true },
  });
  if (!site || site.userId !== userId) redirect("/sites");

  // Rendering only reads: the default alerts are added when the site is added
  // and before each evaluation (lib/alerts/evaluate.ts), never here.
  const [alerts, webhook, email] = await Promise.all([
    db.alert.findMany({ where: { userId, siteId }, orderBy: { type: "asc" } }),
    webhooksEnabled() ? getWebhook(db, userId) : null,
    emailAvailable() ? getAlertEmail(db, userId) : null,
  ]);
  const said = await lastAlertMessages(db, siteId, alerts);

  return (
    <div>
      <PageHeader
        title="Alerts"
        description="crawlseo watches this site and tells you when one of these things happens."
        slot={{ kind: "as-of", date: await dataAsOf.gsc(siteId) }}
        actions={<EvaluateAlertsButton siteId={siteId} />}
      >
        <div className="flex max-w-copy flex-col gap-1 text-small text-muted-foreground">
          <p>Checked when new data from Google or Bing comes in, after each crawl and when you click Check now.</p>
          <WhereAlertsGo emails={email?.enabled ? email.recipients : []} webhookUrl={webhook?.url ?? null} />
        </div>
      </PageHeader>

      {alerts.length === 0 ? (
        <p className="panel px-5 py-4 text-small text-muted-foreground">
          This site has no alerts yet. Click Check now to add the standard ones and check them.
        </p>
      ) : (
        <ul className="panel divide-y divide-border-soft">
          {alerts.map((a) => {
            const rule = alertRuleText(a);
            const on = a.enabled && rule.checked;
            const last = a.lastFired ? formatDay(a.lastFired, { year: true, time: true }) : "Never";
            const message = said.get(a.id);
            return (
              <li key={a.id} className="flex items-start justify-between gap-4 px-5 py-4">
                <div className="min-w-0 max-w-copy">
                  <p className="text-small font-medium text-text-strong">{rule.name}</p>
                  <p className="mt-0.5 text-small text-text">{rule.when}</p>
                  <p className="mt-1.5 text-caption break-words text-muted-foreground">
                    Last alert: {message ? `${last}. ${message}` : last}
                  </p>
                </div>
                <Pill tone={on ? "success" : "muted"}>{on ? "On" : "Off"}</Pill>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

/** Where a new alert goes, from what is on for this server and set up in Settings, and then what else could be. */
function WhereAlertsGo({ emails, webhookUrl }: { emails: string[]; webhookUrl: string | null }) {
  return (
    <p>
      A new alert shows on this page{emails.length === 0 && !webhookUrl && " only"}.
      {emails.length > 0 && (
        <>
          {" "}
          It is also{" "}
          <Link href="/settings#email" className="text-link">
            emailed
          </Link>{" "}
          to {emails.join(", ")}.
        </>
      )}
      {webhookUrl && (
        <>
          {" "}
          It also goes to{" "}
          <Link href="/settings#webhook" className="text-link">
            your webhook
          </Link>{" "}
          at <span className="font-data">{new URL(webhookUrl).host}</span>.
        </>
      )}
      {/* Without a mail server the email block in Settings says how to set one up. */}
      {emails.length === 0 && emailsEnabled() && (
        <>
          {" "}
          To get it by email,{" "}
          <Link href="/settings#email" className="text-link">
            set up email alerts
          </Link>
          .
        </>
      )}
      {!webhookUrl && webhooksEnabled() && (
        <>
          {" "}
          To get it in another app, for example through Zapier or n8n,{" "}
          <Link href="/settings#webhook" className="text-link">
            add a webhook
          </Link>
          .
        </>
      )}
    </p>
  );
}
