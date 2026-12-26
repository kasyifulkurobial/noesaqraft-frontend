/**
 * Payment Terms Foundation (Phase 18.1a)
 * Shared contracts and calculation logic for customer/vendor payment terms.
 */

import type { EarlyDiscountComputation } from './tax-calc';

export type PaymentTermValueType = 'PERCENT' | 'FIXED' | 'BALANCE';
/** Odoo account.payment.term.line delay_type */
export type PaymentTermDelayType = 'days_after' | 'days_after_end_of_month' | 'days_after_end_of_next_month' | 'days_end_of_month_on_the';

export interface PaymentTermLineDto {
  id: string;
  paymentTermId?: string;
  valueType: PaymentTermValueType;
  value: string; // Decimal string e.g. "50.00"
  days: number;
  endOfMonth: boolean;
  delayType: PaymentTermDelayType;
  /** Day of the next month, for "Days end of month on the"; 0 = end of the month reached */
  daysNextMonth: number;
  sequence: number;
}

export interface PaymentTermDto {
  id: string;
  companyId: string;
  name: string;
  note: string | null;
  sequence: number;
  isActive: boolean;
  earlyDiscount: boolean;
  discountPercent: string;
  discountDays: number;
  discountComputation: EarlyDiscountComputation;
  /** Show installment dates on the invoice */
  displayOnInvoice: boolean;
  lines: PaymentTermLineDto[];
  createdAt: string;
  updatedAt: string;
}

export interface CreatePaymentTermLineDto {
  valueType: PaymentTermValueType;
  value: number | string;
  days: number;
  endOfMonth?: boolean;
  delayType?: PaymentTermDelayType;
  daysNextMonth?: number;
  sequence?: number;
}

export interface CreatePaymentTermDto {
  name: string;
  note?: string | null;
  sequence?: number;
  isActive?: boolean;
  earlyDiscount?: boolean;
  discountPercent?: number;
  discountDays?: number;
  discountComputation?: EarlyDiscountComputation;
  displayOnInvoice?: boolean;
  lines: CreatePaymentTermLineDto[];
}

export interface UpdatePaymentTermDto extends Partial<CreatePaymentTermDto> {}

export interface PaymentScheduleItem {
  sequence: number;
  dueDate: string; // ISO YYYY-MM-DD
  amount: number;
  percentage: number;
  lineValueType: PaymentTermValueType;
}

type DueLine = { days: number; endOfMonth?: boolean; delayType?: PaymentTermDelayType | null; daysNextMonth?: number | null };

/** A line saved before delay types existed: "end of month" meant add the days, then go to the end of that month. */
export function delayOfLine(line: DueLine): { delayType: PaymentTermDelayType; daysNextMonth: number } {
  if (line.delayType) return { delayType: line.delayType, daysNextMonth: line.daysNextMonth ?? 0 };
  return { delayType: line.endOfMonth ? 'days_end_of_month_on_the' : 'days_after', daysNextMonth: 0 };
}

/** Odoo account.payment.term.line `_get_due_date`, on calendar dates (UTC, so no time zone moves the day). */
export function paymentTermDueDate(line: DueLine, invoiceDate: Date | string): string {
  const parsed = new Date(invoiceDate);
  const from = isNaN(parsed.getTime()) ? new Date() : parsed;
  const year = from.getUTCFullYear();
  const month = from.getUTCMonth();
  const day = from.getUTCDate();
  const days = line.days || 0;
  const { delayType, daysNextMonth } = delayOfLine(line);
  const date = (y: number, m: number, d: number) => new Date(Date.UTC(y, m, d));
  const endOfMonth = (y: number, m: number) => date(y, m + 1, 0);
  let due: Date;
  if (delayType === 'days_after_end_of_month') due = date(year, month + 1, days);
  else if (delayType === 'days_after_end_of_next_month') due = date(year, month + 2, days);
  else if (delayType === 'days_end_of_month_on_the') {
    const base = date(year, month, day + days);
    const [y, m] = [base.getUTCFullYear(), base.getUTCMonth()];
    due = daysNextMonth ? date(y, m + 1, Math.min(daysNextMonth, endOfMonth(y, m + 1).getUTCDate())) : endOfMonth(y, m);
  } else due = date(year, month, day + days);
  return due.toISOString().slice(0, 10);
}

/**
 * Computes an array of payment due dates and amounts based on payment term lines.
 */
export function computePaymentSchedule(
  term: { lines: Array<DueLine & { valueType: PaymentTermValueType; value: number | string; sequence: number }> },
  totalAmount: number,
  invoiceDate: Date | string,
): PaymentScheduleItem[] {
  if (!term.lines || term.lines.length === 0 || totalAmount <= 0) {
    const baseDate = new Date(invoiceDate);
    const dateStr = isNaN(baseDate.getTime()) ? new Date().toISOString().split('T')[0]! : baseDate.toISOString().split('T')[0]!;
    return [
      {
        sequence: 1,
        dueDate: dateStr,
        amount: Math.round(totalAmount * 100) / 100,
        percentage: 100,
        lineValueType: 'BALANCE',
      },
    ];
  }

  const sortedLines = [...term.lines].sort((a, b) => a.sequence - b.sequence);
  const schedule: PaymentScheduleItem[] = [];
  let remainingAmount = Math.round(totalAmount * 100) / 100;

  for (let i = 0; i < sortedLines.length; i++) {
    const line = sortedLines[i]!;
    const lineVal = typeof line.value === 'string' ? parseFloat(line.value) : line.value;

    const dueDateStr = paymentTermDueDate(line, invoiceDate);

    let amount = 0;
    let percentage = 0;

    if (line.valueType === 'PERCENT') {
      percentage = lineVal;
      amount = Math.round((totalAmount * (lineVal / 100)) * 100) / 100;
      if (amount > remainingAmount) amount = remainingAmount;
    } else if (line.valueType === 'FIXED') {
      amount = Math.min(Math.round(lineVal * 100) / 100, remainingAmount);
      percentage = totalAmount > 0 ? Math.round((amount / totalAmount) * 10000) / 100 : 0;
    } else {
      // BALANCE
      amount = remainingAmount;
      percentage = totalAmount > 0 ? Math.round((remainingAmount / totalAmount) * 10000) / 100 : 100;
    }

    // On the last line, ensure exact balancing
    if (i === sortedLines.length - 1) {
      amount = remainingAmount;
      percentage = totalAmount > 0 ? Math.round((amount / totalAmount) * 10000) / 100 : 100;
    }

    remainingAmount = Math.round((remainingAmount - amount) * 100) / 100;

    schedule.push({
      sequence: line.sequence || i + 1,
      dueDate: dueDateStr,
      amount,
      percentage,
      lineValueType: line.valueType,
    });
  }

  return schedule;
}
