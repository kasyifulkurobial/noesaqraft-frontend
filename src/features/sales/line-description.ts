/**
 * The text a line adds to its product. Earlier saves wrote the product label ("Name" or "[SKU] Name") into the
 * description; that only repeats the product, so it counts as no text of its own (the product name is the line label).
 */
export function customDescription(description: string | null | undefined, name: string | null | undefined, sku: string | null | undefined): string {
  const text = description?.trim() ?? '';
  const label = name?.trim() ?? '';
  if (!text || text === label || (sku && text === `[${sku}] ${label}`)) return '';
  return description ?? '';
}
