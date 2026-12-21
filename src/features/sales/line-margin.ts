import { computeTaxedLine, type TaxCodeDto } from '@nusa-erp/core-manifest';

/** The fields of an order line the margin depends on. */
export interface MarginLine {
  lineType?: 'PRODUCT' | 'SECTION' | 'NOTE' | 'REWARD';
  isOptional?: boolean;
  quantity: number | string;
  unitPrice: number | string;
  discountPercent: number | string;
  taxCodeId?: string | null;
  /** Cost typed by hand or stored with the line */
  costPrice?: number | string | null;
  /** Cost of the product per unit of the line, read when the product or unit was chosen */
  autoCost?: number;
}

export const isBillableLine = (line: Pick<MarginLine, 'lineType' | 'isOptional'>) =>
  line.lineType !== 'SECTION' && line.lineType !== 'NOTE' && !line.isOptional;

export function lineCost(line: Pick<MarginLine, 'costPrice' | 'autoCost'>): number {
  if (line.costPrice !== undefined && line.costPrice !== null && line.costPrice !== '') return Number(line.costPrice) || 0;
  return line.autoCost ?? 0;
}

/** Untaxed amount of a line after its discount, as the server computes it (a price that includes PPN is taken out of the tax). */
export function lineUntaxedOf(line: MarginLine, codes: TaxCodeDto[]): number {
  const tax = line.taxCodeId ? (codes.find((c) => c.id === line.taxCodeId) ?? null) : null;
  return Number(
    computeTaxedLine({
      quantity: Number(line.quantity) || 0,
      unitPrice: Number(line.unitPrice) || 0,
      discountPercent: Math.min(100, Math.max(0, Number(line.discountPercent) || 0)),
      tax,
    }).untaxedAmount,
  );
}

/** Odoo sale_margin: untaxed amount minus cost × quantity; the percentage is over the untaxed amount. */
export function lineMarginOf(line: MarginLine, codes: TaxCodeDto[]) {
  const untaxed = lineUntaxedOf(line, codes);
  const cost = lineCost(line);
  const margin = untaxed - cost * (Number(line.quantity) || 0);
  return { cost, untaxed, margin, percent: untaxed > 0 ? (margin / untaxed) * 100 : 0 };
}

export function documentMarginOf(lines: MarginLine[], codes: TaxCodeDto[]) {
  let margin = 0;
  let untaxed = 0;
  for (const line of lines) {
    if (!isBillableLine(line)) continue;
    const m = lineMarginOf(line, codes);
    margin += m.margin;
    untaxed += m.untaxed;
  }
  return { margin, percent: untaxed > 0 ? (margin / untaxed) * 100 : 0, isNegative: margin < 0 && untaxed > 0 };
}
