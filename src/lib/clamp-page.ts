/**
 * Parses a `?page=` search param and clamps it to `[1, totalPages]`.
 * Non-numeric input falls back to 1, and an empty result set
 * (`totalPages === 0`) still yields page 1 so `skip` never goes negative.
 */
export function clampPage(
  raw: string | string[] | undefined,
  totalPages: number,
): number {
  const value = Array.isArray(raw) ? raw[0] : raw;
  const parsed = value ? Number.parseInt(value, 10) : 1;
  const page = Number.isNaN(parsed) ? 1 : parsed;
  return Math.max(1, Math.min(page, totalPages));
}
