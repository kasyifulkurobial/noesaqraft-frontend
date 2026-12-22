/** How many decimals a unit of measure counts in, from its rounding precision ("1.0000" -> 0, "0.0100" -> 2) */
function decimalsOfPrecision(precision: string | number | null | undefined, most: number): number {
  const p = Number(precision);
  if (!Number.isFinite(p) || p <= 0) return most;
  const written = String(p);
  if (written.includes('e-')) return most;
  const dot = written.indexOf('.');
  return Math.min(most, dot < 0 ? 0 : written.length - dot - 1);
}

/** Decimals a quantity of `value` in `precision` needs: the unit's own, but never fewer than the value already has */
export function quantityDecimals(precision: string | number | null | undefined, value: number | string | null | undefined, most: number): number {
  const own = decimalsOfPrecision(precision, most);
  const written = String(Number(value));
  const dot = written.indexOf('.');
  return Math.max(own, dot < 0 || written.includes('e') ? 0 : Math.min(most, written.length - dot - 1));
}
