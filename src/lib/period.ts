/** Is a transaction date outside the report's period? Undated expenses aren't judged here. */
export function isOutsidePeriod(
  date: string | null,
  period: { period_start: string | null; period_end: string | null },
): boolean {
  if (!date) return false;
  return (!!period.period_start && date < period.period_start) || (!!period.period_end && date > period.period_end);
}
