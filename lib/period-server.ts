import { cookies } from "next/headers";
import { PERIOD_COOKIE, parsePeriod, type PeriodDays } from "@/lib/period";

/** The period the user picked last, on any of the date-range pages (lib/period.ts). */
export async function getPeriod(): Promise<PeriodDays> {
  return parsePeriod((await cookies()).get(PERIOD_COOKIE)?.value);
}
