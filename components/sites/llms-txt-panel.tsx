import type { LlmsFile, LlmsTxtReport } from "@/lib/crawler/llms-txt";
import { llmsTxtSummary } from "@/lib/crawler/llms-txt";

const STATE_LABEL: Record<LlmsFile["state"], string> = {
  valid: "Valid file",
  soft404: "HTML page, not a file",
  stub: "Empty or stub",
  robots_body: "robots.txt body",
  missing: "Not found",
  unreachable: "Unreachable",
};

/**
 * What the llms.txt check found. Information, not issues: no AI vendor has
 * confirmed it reads the file, so nothing here counts against the health score.
 */
export function LlmsTxtPanel({ report }: { report: LlmsTxtReport }) {
  return (
    <section className="panel flex flex-col gap-2.5 px-5 py-[18px]">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-[15px] leading-5 font-semibold">llms.txt</h2>
        <span className="mono-label text-[11px] text-muted-foreground">Information, not issues</span>
      </div>
      {report.checked && report.llms.state !== "missing" && report.llms.state !== "unreachable" ? (
        <>
          <Row label="/llms.txt" file={report.llms} />
          {report.llms.state === "valid" && (
            <>
              <Fact label="Opens with an H1" value={report.llms.hasH1 ? "yes" : "no"} />
              <Fact label="Sections (H2)" value={String(report.llms.sections ?? 0)} />
              <Fact label="Links" value={String(report.llms.links ?? 0)} />
            </>
          )}
          {report.full && <Row label="/llms-full.txt" file={report.full} />}
          {report.nearDuplicate && (
            <p className="text-[13px] text-text-strong">/llms-full.txt is within 5% of the size of /llms.txt</p>
          )}
          {report.llms.state !== "valid" && (
            <p className="text-[13px] text-muted-foreground">{llmsTxtSummary(report)}</p>
          )}
        </>
      ) : (
        <p className="text-[13px] text-muted-foreground">{llmsTxtSummary(report)}</p>
      )}
    </section>
  );
}

function Row({ label, file }: { label: string; file: LlmsFile }) {
  const size = file.state === "missing" || file.state === "unreachable" ? null : `${file.bytes} bytes`;
  return (
    <div className="flex justify-between gap-3 text-[13px]">
      <span className="font-data text-[12px] text-text-strong">{label}</span>
      <span className="text-right whitespace-nowrap">
        {STATE_LABEL[file.state]}
        {file.status != null && <span className="font-data text-[12px] text-muted-foreground"> · {file.status}</span>}
        {size && <span className="font-data text-[12px] text-muted-foreground"> · {size}</span>}
      </span>
    </div>
  );
}

function Fact({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between gap-3 text-[13px]">
      <span>{label}</span>
      <span className="font-data text-text-strong">{value}</span>
    </div>
  );
}
