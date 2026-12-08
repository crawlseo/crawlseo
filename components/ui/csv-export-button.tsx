"use client";

import { DownloadIcon } from "@/components/icons";
import { buttonVariants } from "@/components/ui/button";

interface CsvExportButtonProps {
  siteId: string;
  type: "keywords" | "pages";
  label?: string;
}

export function CsvExportButton({ siteId, type, label }: CsvExportButtonProps) {
  return (
    <a
      href={`/api/sites/${siteId}/export?type=${type}`}
      download
      className={buttonVariants({ variant: "secondary", size: "sm" })}
    >
      <DownloadIcon aria-hidden />
      {label ?? `Export ${type} CSV`}
    </a>
  );
}
