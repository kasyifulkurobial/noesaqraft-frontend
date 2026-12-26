import type {
  AutoPostMode,
  BatchPaymentState,
  EfakturState,
  InvoiceDocumentType,
  InvoicePaymentState,
  InvoiceStatus,
  PaymentMethod,
  PaymentState,
  WithholdingCertificateStatus,
  WithholdingTaxType,
} from '@nusa-erp/core-manifest';

export const DOCUMENT_META: Record<InvoiceDocumentType, { label: string; plural: string; listPath: string; side: 'CUSTOMER' | 'VENDOR'; icon: string }> = {
  CUSTOMER_INVOICE: { label: 'Customer invoice', plural: 'Customer Invoices', listPath: '/invoicing/customer-invoices', side: 'CUSTOMER', icon: 'mdi-receipt-text-outline' },
  CUSTOMER_CREDIT_NOTE: { label: 'Customer credit note', plural: 'Credit Notes', listPath: '/invoicing/credit-notes', side: 'CUSTOMER', icon: 'mdi-file-undo-outline' },
  VENDOR_BILL: { label: 'Vendor bill', plural: 'Vendor Bills', listPath: '/invoicing/vendor-bills', side: 'VENDOR', icon: 'mdi-file-document-arrow-right-outline' },
  VENDOR_CREDIT_NOTE: { label: 'Vendor refund', plural: 'Vendor Refunds', listPath: '/invoicing/vendor-refunds', side: 'VENDOR', icon: 'mdi-file-undo-outline' },
};

/** Tab and breadcrumb title of an invoice: its number, or what it is while still a draft (Odoo: "Draft Invoice"). */
export const documentTitle = (d: { documentNumber: string | null; documentType: InvoiceDocumentType; isReceipt?: boolean }) =>
  d.documentNumber ?? `Draft ${d.isReceipt ? 'purchase receipt' : DOCUMENT_META[d.documentType].label.toLowerCase()}`;

export const STATUS_META: Record<InvoiceStatus, { label: string; color: string; bg: string }> = {
  DRAFT: { label: 'Draft', color: 'var(--erp-text-secondary)', bg: 'var(--erp-disabled-bg)' },
  POSTED: { label: 'Posted', color: 'var(--erp-status-info)', bg: 'var(--erp-status-info-bg)' },
  CANCELLED: { label: 'Cancelled', color: 'var(--erp-status-error)', bg: 'var(--erp-status-error-bg)' },
};

export const PAYMENT_STATE_META: Record<InvoicePaymentState, { label: string; color: string; bg: string }> = {
  NOT_PAID: { label: 'Not paid', color: 'var(--erp-status-warning)', bg: 'var(--erp-status-warning-bg)' },
  PARTIAL: { label: 'Partially paid', color: 'var(--erp-status-info)', bg: 'var(--erp-status-info-bg)' },
  PAID: { label: 'Paid', color: 'var(--erp-status-success)', bg: 'var(--erp-status-success-bg)' },
};

/** Where the money of a payment is */
export const PAYMENT_TONE: Record<PaymentState, { label: string; color: string; bg: string }> = {
  DRAFT: { label: 'Draft', color: 'var(--erp-text-secondary)', bg: 'var(--erp-disabled-bg)' },
  IN_PROCESS: { label: 'In process', color: 'var(--erp-status-warning)', bg: 'var(--erp-status-warning-bg)' },
  PAID: { label: 'Paid', color: 'var(--erp-status-success)', bg: 'var(--erp-status-success-bg)' },
  CANCELLED: { label: 'Cancelled', color: 'var(--erp-status-error)', bg: 'var(--erp-status-error-bg)' },
  REJECTED: { label: 'Rejected', color: 'var(--erp-status-error)', bg: 'var(--erp-status-error-bg)' },
};

export const BATCH_TONE: Record<BatchPaymentState, { label: string; color: string; bg: string }> = {
  NEW: { label: 'New', color: 'var(--erp-text-secondary)', bg: 'var(--erp-disabled-bg)' },
  SENT: { label: 'Sent', color: 'var(--erp-status-warning)', bg: 'var(--erp-status-warning-bg)' },
  RECONCILED: { label: 'Reconciled', color: 'var(--erp-status-success)', bg: 'var(--erp-status-success-bg)' },
};

export const AUTO_POST_OPTIONS: ReadonlyArray<{ value: AutoPostMode; title: string }> = [
  { value: 'no', title: 'No' },
  { value: 'at_date', title: 'At the accounting date' },
  { value: 'monthly', title: 'Every month' },
  { value: 'quarterly', title: 'Every quarter' },
  { value: 'yearly', title: 'Every year' },
];

/** e-Faktur Coretax state of a posted customer invoice with PPN */
export const EFAKTUR_STATE_META: Record<EfakturState, { label: string; color: string; bg: string }> = {
  BLOCKED: { label: 'Needs fixing', color: 'var(--erp-status-error)', bg: 'var(--erp-status-error-bg)' },
  READY: { label: 'Ready to export', color: 'var(--erp-status-info)', bg: 'var(--erp-status-info-bg)' },
  EXPORTED: { label: 'Exported', color: 'var(--erp-status-warning)', bg: 'var(--erp-status-warning-bg)' },
  NUMBERED: { label: 'NSFP recorded', color: 'var(--erp-status-success)', bg: 'var(--erp-status-success-bg)' },
};

export const WITHHOLDING_STATUS_META: Record<WithholdingCertificateStatus, { label: string; color: string; bg: string }> = {
  POSTED: { label: 'Posted', color: 'var(--erp-status-info)', bg: 'var(--erp-status-info-bg)' },
  SETTLED: { label: 'NTPN Settled', color: 'var(--erp-status-success)', bg: 'var(--erp-status-success-bg)' },
  REPORTED: { label: 'SPT Reported', color: 'var(--erp-status-success)', bg: 'var(--erp-status-success-bg)' },
  CANCELLED: { label: 'Cancelled', color: 'var(--erp-status-error)', bg: 'var(--erp-status-error-bg)' },
};

export const WITHHOLDING_TYPE_LABELS: Record<WithholdingTaxType, string> = {
  PPH_23: 'PPh Pasal 23',
  PPH_4_2: 'PPh Final Pasal 4(2)',
  PPH_21: 'PPh Pasal 21',
  PPH_22: 'PPh Pasal 22',
};

export const METHOD_LABELS: Record<PaymentMethod, string> = {
  CASH: 'Cash',
  BANK_TRANSFER: 'Bank transfer',
  OTHER: 'Other',
};

const idr = new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', minimumFractionDigits: 0, maximumFractionDigits: 2 });

export function formatIdr(value: string | number | null | undefined): string {
  if (value === null || value === undefined || value === '') return '—';
  return idr.format(Number(value));
}

/** A discount line from a Sales promotion: the server keeps its price, discount and tax; only the quantity can change */
export function isDiscountLine(line: { lineKind: string; unitPrice: number | null }): boolean {
  return line.lineKind === 'PRODUCT' && (line.unitPrice ?? 0) < 0;
}

export function formatDate(value: string | null | undefined): string {
  if (!value) return '—';
  return new Date(value).toLocaleDateString('en-GB', { year: 'numeric', month: 'short', day: 'numeric' });
}

export function isOverdue(dueDate: string | null, amountDue: string): boolean {
  if (!dueDate || Number(amountDue) <= 0) return false;
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  return new Date(dueDate) < today;
}

export function newKey(): string {
  return crypto.randomUUID();
}

/** Control accounts are settled only through documents; mirrors the API's CONTROL_ACCOUNT_ROLES. */
export const CONTROL_ACCOUNT_ROLES: readonly string[] = ['RECEIVABLE', 'PAYABLE', 'CUSTOMER_DOWN_PAYMENT'];
export const isControlRole = (role: string | null | undefined): boolean => CONTROL_ACCOUNT_ROLES.includes(role ?? '');

export const JOURNAL_TYPE_LABELS = { SALES: 'Sales', PURCHASE: 'Purchase', CASH: 'Cash', BANK: 'Bank', CREDIT: 'Credit Card', GENERAL: 'Miscellaneous' } as const;

export const ROUNDING_STRATEGIES = [
  { value: 'add_invoice_line', title: 'Add a rounding line' },
  { value: 'biggest_tax', title: 'Modify tax amount' },
] as const;

export const ROUNDING_METHODS = [
  { value: 'UP', title: 'Up' },
  { value: 'DOWN', title: 'Down' },
  { value: 'HALF-UP', title: 'Nearest' },
] as const;

export const titleOf = (items: ReadonlyArray<{ value: string; title: string }>, value: string) => items.find((i) => i.value === value)?.title ?? value;
