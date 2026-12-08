"use client";

import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { PERIOD_COOKIE, PERIOD_COOKIE_MAX_AGE, PERIOD_OPTIONS, type PeriodDays } from "@/lib/period";

const SEGMENTS = PERIOD_OPTIONS.map((o) => ({ value: String(o.days), label: o.label }));

/**
 * The one period picker of the date-range pages. The choice goes into a cookie the
 * server pages read (lib/period-server.ts), so it stays when moving between them.
 */
export function PeriodPicker({ value }: { value: PeriodDays }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  return (
    <SegmentedControl
      label="Period"
      segments={SEGMENTS}
      value={String(value)}
      disabled={pending}
      onChange={(next) => {
        document.cookie = `${PERIOD_COOKIE}=${next}; path=/; max-age=${PERIOD_COOKIE_MAX_AGE}; samesite=lax`;
        startTransition(() => router.refresh());
      }}
    />
  );
}
