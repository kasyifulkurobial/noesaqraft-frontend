import type { JournalSettings } from './accounting';
import type { TaxIdType } from './tax-identity.js';
import type { CoretaxTransactionCode } from './coretax.js';
import type { CashRoundingMethod, CashRoundingStrategy, TaxedDocumentFields, TaxedLineFields, WithholdingTaxType } from './tax-calc.js';

// Monetary values are serialized as decimal strings (IDR, 2 decimals).
export type InvoiceDocumentType = 'CUSTOMER_INVOICE' | 'CUSTOMER_CREDIT_NOTE' | 'VENDOR_BILL' | 'VENDOR_CREDIT_NOTE';
export type InvoiceStatus = 'DRAFT' | 'POSTED' | 'CANCELLED';
export type InvoicePaymentState = 'NOT_PAID' | 'PARTIAL' | 'PAID';
export type InvoiceLineKind = 'PRODUCT' | 'DOWN_PAYMENT' | 'DOWN_PAYMENT_DEDUCTION';
export type InvoicingBasis = 'ORDERED' | 'DELIVERED' | 'RECEIVED';
export type PaymentDirection = 'INBOUND' | 'OUTBOUND';
export type PaymentStatus = 'DRAFT' | 'POSTED' | 'CANCELLED';
/** Where the money is: IN_PROCESS until a bank statement (or, without Accounting, the settled documents) confirms it */
export type PaymentState = 'DRAFT' | 'IN_PROCESS' | 'PAID' | 'CANCELLED' | 'REJECTED';
export type BatchPaymentState = 'NEW' | 'SENT' | 'RECONCILED';
export type AutoPostMode = 'no' | 'at_date' | 'monthly' | 'quarterly' | 'yearly';

/** Incoterms 2020 (ICC): who carries the cost and the risk of the transport */
export const INCOTERMS: ReadonlyArray<{ code: string; name: string }> = [
  { code: 'EXW', name: 'Ex Works' },
  { code: 'FCA', name: 'Free Carrier' },
  { code: 'FAS', name: 'Free Alongside Ship' },
  { code: 'FOB', name: 'Free On Board' },
  { code: 'CFR', name: 'Cost and Freight' },
  { code: 'CIF', name: 'Cost, Insurance and Freight' },
  { code: 'CPT', name: 'Carriage Paid To' },
  { code: 'CIP', name: 'Carriage and Insurance Paid To' },
  { code: 'DPU', name: 'Delivered at Place Unloaded' },
  { code: 'DAP', name: 'Delivered at Place' },
  { code: 'DDP', name: 'Delivered Duty Paid' },
];

/** The "Other info" of a document */
export interface DocumentOtherInfo {
  /** Vendor documents: the day the document is booked; null = the bill date */
  accountingDate?: string | null;
  /** Vendor documents (a customer invoice gets its own when it is posted) */
  paymentReference?: string | null;
  /** Vendor documents */
  partnerBankAccountId?: string | null;
  /** Customer documents; left out on a new one = the delivery address of the contact */
  deliveryAddress?: string | null;
  /** Customer documents */
  deliveryDate?: string | null;
  /** Payment method of the bank or cash journal the partner prefers */
  preferredMethod?: string | null;
  fiscalPositionId?: string | null;
  incoterm?: string | null;
  incotermLocation?: string | null;
  autoPost?: AutoPostMode;
  autoPostUntil?: string | null;
  /** A bill that is a purchase receipt */
  isReceipt?: boolean;
  /** Counts only from someone who may review */
  reviewed?: boolean;
  /** A sales or purchase journal; null = the default one */
  journalId?: string | null;
  /** Customer documents; left out on a new one = the salesperson of the contact, otherwise the user */
  salespersonId?: string | null;
}

/** One month of a deferred expense or revenue */
export interface InvoiceDeferralDto {
  date: string;
  amount: string;
  /** null = still to come */
  entryNumber: string | null;
}
export type PaymentMethod = 'CASH' | 'BANK_TRANSFER' | 'OTHER';
export type FinancialAccountType = 'ASSET' | 'LIABILITY' | 'EQUITY' | 'INCOME' | 'EXPENSE';
export type FinancialJournalType = 'SALES' | 'PURCHASE' | 'CASH' | 'BANK' | 'CREDIT' | 'GENERAL';

export interface InvoiceRef {
  id: string;
  documentNumber: string | null;
  documentType: InvoiceDocumentType;
  isDownPayment: boolean;
  status: InvoiceStatus;
  paymentState: InvoicePaymentState;
  totalAmount: string;
}

/** Tax fields come from TaxedLineFields: a snapshot of the code when the line was entered. */
export interface CashRoundingDto {
  id: string;
  name: string;
  rounding: string;
  strategy: CashRoundingStrategy;
  method: CashRoundingMethod;
  profitAccountId: string | null;
  profitAccountName: string | null;
  lossAccountId: string | null;
  lossAccountName: string | null;
}

export interface CashRoundingInput {
  name: string;
  rounding: number;
  strategy: CashRoundingStrategy;
  method: CashRoundingMethod;
  profitAccountId?: string | null;
  lossAccountId?: string | null;
}

export interface InvoiceLineDto extends TaxedLineFields {
  analyticDistribution?: Record<string, number> | null;
  id: string;
  sequence: number;
  lineKind: InvoiceLineKind;
  productId: string | null;
  productNameSnapshot: string;
  productSkuSnapshot: string | null;
  description: string | null;
  quantity: string;
  uomId: string | null;
  uomNameSnapshot: string | null;
  unitPrice: string;
  discountPercent: string;
  subtotal: string;
  discountAmount: string;
  /** Priced amount after discount; includes the tax when the price includes it */
  totalAmount: string;
  salesOrderLineId: string | null;
  purchaseOrderLineId: string | null;
  downPaymentInvoiceId: string | null;
  downPaymentInvoiceNumber: string | null;
  /** The days the expense or the revenue is spread over */
  deferredStartDate: string | null;
  deferredEndDate: string | null;
  /** Vendor expense lines: the share that is a business expense */
  deductiblePercent: string;
}

export interface InvoiceListItemDto {
  id: string;
  documentType: InvoiceDocumentType;
  documentNumber: string | null;
  isDownPayment: boolean;
  status: InvoiceStatus;
  paymentState: InvoicePaymentState;
  partnerId: string;
  partnerName: string;
  paymentTermId?: string | null;
  paymentTermName?: string | null;
  /** The number the vendor or the customer gave it */
  vendorReference: string | null;
  paymentReference: string | null;
  invoiceDate: string;
  dueDate: string | null;
  currencyCode: string;
  /** Before tax */
  untaxedAmount: string;
  taxAmount: string;
  totalAmount: string;
  amountPaid: string;
  amountDue: string;
  originDocumentNumber: string | null;
  /** Vendor documents: the day they are booked */
  accountingDate: string | null;
  isReceipt: boolean;
  /** Lists only: a PDF or image is attached to this document */
  hasFile?: boolean;
  reviewed: boolean;
  paymentBlocked: boolean;
  autoPost: AutoPostMode;
  salespersonId: string | null;
  salespersonName: string | null;
  createdAt: string;
}

export interface AllocationDto {
  id: string;
  amount: string;
  status: 'ACTIVE' | 'REVERSED';
  createdAt: string;
  invoiceId: string;
  invoiceNumber: string | null;
  paymentId: string | null;
  paymentNumber: string | null;
  /** The day the money moved; null for a credit note */
  paymentDate: string | null;
  creditNoteId: string | null;
  creditNoteNumber: string | null;
}

export interface JournalEntryLineDto {
  accountCode: string;
  accountName: string;
  partnerName: string | null;
  label: string;
  debit: string;
  credit: string;
}

export interface JournalEntryDto {
  id: string;
  entryNumber: string;
  journalCode: string;
  date: string;
  reference: string;
  totalDebit: string;
  totalCredit: string;
  reversalOfId: string | null;
  isReversed: boolean;
  lines: JournalEntryLineDto[];
}

export interface InvoiceDetailDto extends InvoiceListItemDto, TaxedDocumentFields {
  partnerAddressSnapshot: string | null;
  /** Partner tax identity frozen at posting */
  partnerTaxIdTypeSnapshot: TaxIdType | null;
  partnerTaxIdSnapshot: string | null;
  partnerNitkuSnapshot: string | null;
  /** e-Faktur: chosen transaction code, NSFP recorded from Coretax, last export */
  taxTransactionCode: CoretaxTransactionCode | null;
  taxInvoiceNumber: string | null;
  efakturExportedAt: string | null;
  subtotal: string;
  discountTotal: string;
  salesOrderId: string | null;
  purchaseOrderId: string | null;
  invoicingBasis: InvoicingBasis | null;
  reversedInvoice: InvoiceRef | null;
  creditNotes: InvoiceRef[];
  paymentTerm?: { id: string; name: string } | null;
  notes: string | null;
  partnerBankAccountId: string | null;
  /** Bank, last digits and holder; the whole number needs contacts.financial */
  partnerBankAccountLabel: string | null;
  preferredMethod: string | null;
  fiscalPositionId: string | null;
  fiscalPositionName: string | null;
  /** null = the default journal of its type; the label names that one then */
  journalId: string | null;
  journalLabel: string | null;
  incoterm: string | null;
  incotermLocation: string | null;
  deliveryAddress: string | null;
  deliveryDate: string | null;
  autoPostUntil: string | null;
  autoPostError: string | null;
  /** Vendor drafts that look like this one: same reference, or same total on the same date */
  possibleDuplicates: InvoiceRef[];
  /** The months the deferred lines are booked in */
  deferrals: InvoiceDeferralDto[];
  version: number;
  cashRoundingId: string | null;
  cashRoundingName: string | null;
  cashRoundingStrategy: CashRoundingStrategy | null;
  /** Already inside totalAmount (and inside taxTotal for biggest_tax) */
  cashRoundingAmount: string;
  /** Early payment discount of a posted, still unpaid invoice: pay `due` on or before `date` */
  earlyDiscount: { date: string; amount: string; due: string } | null;
  /** "Always (upon invoice)": the PPN of the lines was computed after this discount ("0.00" otherwise) */
  taxDiscountPercent: string;
  postedAt: string | null;
  cancelledAt: string | null;
  cancelReason: string | null;
  createdByName: string | null;
  lines: InvoiceLineDto[];
  /** Allocations settling this document (payments and applied credit notes). */
  allocations: AllocationDto[];
  /** Allocations where this credit note was applied to other documents. */
  appliedTo: AllocationDto[];
  journalEntries: JournalEntryDto[];
  /** Bukti Potong certificates generated when this invoice/bill was posted. */
  withholdingCertificates?: WithholdingCertificateDto[];
}

export interface InvoiceLinePayload {
  productId?: string | null;
  description?: string | null;
  quantity: number;
  uomId?: string | null;
  unitPrice: number;
  discountPercent?: number;
  /** PPN code; null = no tax */
  taxCodeId?: string | null;
  /** PPh Withholding code; null = no withholding */
  withholdingTaxCodeId?: string | null;
  /** Down payment deduction line of a credit note only: true gives the deduction back, false leaves it; absent = by default only on the credit note that completes the credit */
  reverseDownPayment?: boolean;
  /** Analytic distribution */
  analyticDistribution?: Record<string, number> | null;
  deferredStartDate?: string | null;
  deferredEndDate?: string | null;
  deductiblePercent?: number;
}

export interface CreateInvoicePayload extends DocumentOtherInfo {
  documentType: InvoiceDocumentType;
  partnerId: string;
  paymentTermId?: string | null;
  invoiceDate?: string;
  dueDate?: string | null;
  vendorReference?: string | null;
  notes?: string | null;
  cashRoundingId?: string | null;
  lines: InvoiceLinePayload[];
}

export interface UpdateInvoicePayload extends DocumentOtherInfo {
  version: number;
  partnerId?: string;
  paymentTermId?: string | null;
  invoiceDate?: string;
  dueDate?: string | null;
  vendorReference?: string | null;
  notes?: string | null;
  cashRoundingId?: string | null;
  lines?: InvoiceLinePayload[];
}

export interface InvoiceVersionPayload {
  version: number;
}

export interface CancelInvoicePayload {
  version: number;
  reason: string;
}

export interface CreateCreditNotePayload {
  /** Printed on the credit note */
  reason?: string | null;
  /** The date of the credit note; today when left out */
  date?: string;
  /** Post the credit note at once and open a new draft with the same content, to correct the document */
  reinvoice?: boolean;
  /** The journal of the credit note; the one of the document when left out */
  journalId?: string;
}

export interface CreditNoteResult extends GeneratedInvoiceResult {
  /** `reinvoice`: the new draft */
  replacement: InvoiceRef | null;
}

export interface SendInvoicePayload {
  recipientEmail: string;
  recipientName?: string;
  subject: string;
  bodyText: string;
  attachPdf?: boolean;
}

export type SalesInvoiceKind = 'REGULAR' | 'DOWN_PAYMENT_PERCENT' | 'DOWN_PAYMENT_FIXED';

export interface CreateInvoiceFromSalesOrderPayload {
  kind: SalesInvoiceKind;
  basis?: 'ORDERED' | 'DELIVERED';
  percent?: number;
  amount?: number;
  /** Client-generated key: repeating the request returns the same draft. */
  requestKey: string;
}

export interface CreateBillFromPurchaseOrderPayload {
  basis?: 'ORDERED' | 'RECEIVED';
  requestKey: string;
}

export interface GeneratedInvoiceResult {
  invoice: InvoiceRef;
  created: boolean;
}

export interface OrderInvoicingSummaryDto {
  orderTotal: string;
  /** Net amount of regular invoices/bills (credit notes deducted), excluding cancelled documents. */
  invoicedAmount: string;
  downPaymentTotal: string;
  /** Posted down payments not yet deducted on a final invoice. */
  downPaymentUndeducted: string;
  invoices: InvoiceRef[];
  downPayments: InvoiceRef[];
  creditNotes: InvoiceRef[];
}

export interface ContactInvoicingSummaryDto {
  customerInvoices: number;
  vendorBills: number;
  payments: number;
  receivableDue: string;
  payableDue: string;
  /** Open credits of the contact: payments received (or made) that are not applied to a document */
  customerCredit: string;
  vendorCredit: string;
  creditLimit?: string;
  availableCredit?: string;
  creditExceeded?: boolean;
  /** Posted customer invoices less credit notes, tax included */
  totalInvoiced: string;
  /** Average days the customer takes to pay: due / invoiced x days since the first invoice */
  daysSalesOutstanding: number;
}

export interface PaymentAllocationPayload {
  invoiceId: string;
  amount: number;
}

export interface RegisterPaymentPayload {
  idempotencyKey: string;
  journalId: string;
  method: PaymentMethod;
  /** One of the journal's payment methods; the first one when left out */
  methodLine?: string;
  paymentDate?: string;
  reference?: string | null;
  /** The total received or paid; more than the allocations leaves the rest open as a credit of the partner */
  amount?: number;
  /** Only when there is nothing to allocate to (an advance payment) */
  partnerId?: string;
  partnerType?: 'CUSTOMER' | 'VENDOR';
  /** What to do with the difference between the amount and the allocations: keep an overpayment open (default) or write it off */
  /** EARLY_DISCOUNT: the amount is short by the early payment discount of the documents; the server books it */
  differenceHandling?: 'OPEN' | 'WRITE_OFF' | 'EARLY_DISCOUNT';
  writeoffAccountId?: string;
  writeoffLabel?: string;
  allocations?: PaymentAllocationPayload[];
  /** Outgoing bank payments: the vendor's account */
  partnerBankAccountId?: string;
  /** Keep it as a draft: nothing is booked until it is confirmed */
  draft?: boolean;
}

/** Several documents paid at once: one payment per vendor, or one per document */
export interface BulkPaymentPayload {
  idempotencyKey: string;
  invoiceIds: string[];
  journalId: string;
  method: PaymentMethod;
  methodLine?: string;
  paymentDate?: string;
  reference?: string | null;
  groupByPartner?: boolean;
  /** Put the payments in one batch for the bank */
  createBatch?: boolean;
}

export interface BulkPaymentResult {
  payments: Array<{ id: string; paymentNumber: string; partnerName: string; amount: string }>;
  failed: Array<{ partnerName: string; documents: string[]; message: string }>;
  batch: { id: string; name: string } | null;
}

export interface BatchPaymentListItemDto {
  id: string;
  name: string;
  direction: PaymentDirection;
  journalId: string;
  journalCode: string;
  journalName: string;
  methodLine: string;
  date: string;
  /** Payments that are not cancelled */
  paymentCount: number;
  amount: string;
  state: BatchPaymentState;
}

export interface BatchPaymentDetailDto extends BatchPaymentListItemDto {
  version: number;
  createdByName: string | null;
  createdAt: string;
  payments: PaymentListItemDto[];
}

export interface CreateBatchPaymentPayload {
  direction: PaymentDirection;
  journalId: string;
  methodLine: string;
  date?: string;
  /** Left out: numbered by the system */
  name?: string;
  paymentIds: string[];
}

export interface UpdateBatchPaymentPayload extends Partial<Omit<CreateBatchPaymentPayload, 'direction'>> {
  version: number;
}

/** What waits for attention among the documents of one type; amounts are what is still due (drafts: the total) */
export interface DocumentsSummaryDto {
  overdue: { count: number; amount: string };
  dueThisWeek: { count: number; amount: string };
  dueLater: { count: number; amount: string };
  drafts: { count: number; amount: string };
  toReview: { count: number; amount: string };
}

export type DocumentGraphGroup = 'month' | 'partner' | 'salesperson' | 'status';
export type PaymentGraphGroup = 'month' | 'partner' | 'journal' | 'method' | 'status';

/** One bar of a graph; key: YYYY-MM, a status or an id */
export interface DocumentGraphRow {
  key: string;
  label: string;
  count: number;
  untaxedAmount: string;
  totalAmount: string;
  /** Posted documents only */
  amountDue: string;
}

export interface PaymentGraphRow {
  key: string;
  label: string;
  count: number;
  received: string;
  paid: string;
}

export interface InvoiceListTotals {
  untaxedAmount: string;
  taxAmount: string;
  totalAmount: string;
  amountDue: string;
}

/** A customer or vendor with the balance of its open documents */
export interface InvoicingPartnerDto {
  id: string;
  name: string;
  type: 'PERSON' | 'COMPANY';
  isActive: boolean;
  internalReference: string | null;
  imageUpdatedAt: string | null;
  email: string | null;
  phone: string | null;
  street: string | null;
  city: string | null;
  province: string | null;
  salespersonName: string | null;
  taxIdNumber: string | null;
  isPkp: boolean;
  paymentTermName: string | null;
  tags: Array<{ id: string; name: string; colorHex: string | null }>;
  /** Open invoices or bills */
  openDocuments: number;
  /** Open invoices or bills minus open credit notes */
  amountDue: string;
  overdueAmount: string;
  /** The earliest due date of an open invoice or bill */
  nextDueDate: string | null;
}

export interface RefundPaymentPayload {
  idempotencyKey: string;
  journalId: string;
  method: PaymentMethod;
  /** One of the journal's payment methods; the first one when left out */
  methodLine?: string;
  paymentDate?: string;
  reference?: string | null;
  /** Defaults to the whole open credit */
  amount?: number;
}

/** An open balance that can be applied to a document of the same partner: a payment not fully allocated, or a credit note not fully applied */
export interface OutstandingCreditDto {
  /** INVOICE: for a credit note, an open document it can settle */
  kind: 'PAYMENT' | 'CREDIT_NOTE' | 'INVOICE';
  id: string;
  number: string | null;
  date: string;
  /** Total of the payment or credit note */
  amount: string;
  /** What it still holds to apply */
  available: string;
}

export interface ApplyCreditPayload {
  paymentId?: string;
  creditNoteId?: string;
  amount?: number;
}

export interface CancelPaymentPayload {
  version: number;
  reason: string;
  /** The bank refused it (only a payment that was sent) */
  rejected?: boolean;
}

export interface PaymentListItemDto {
  id: string;
  /** 'Draft' until the payment is confirmed */
  paymentNumber: string;
  direction: PaymentDirection;
  partnerType: 'CUSTOMER' | 'VENDOR';
  partnerId: string;
  partnerName: string;
  journalId: string;
  journalCode: string;
  journalType: FinancialJournalType;
  method: PaymentMethod;
  methodLine: string | null;
  paymentDate: string;
  amount: string;
  /** What is not applied to a document: an advance or an overpayment that stays open as a credit of the partner */
  unallocatedAmount: string;
  /** Given back to the partner by refund payments */
  refundedAmount: string;
  /** Set on a refund: the payment whose open credit it gave back */
  refundOfId: string | null;
  refundOfNumber: string | null;
  reference: string | null;
  status: PaymentStatus;
  state: PaymentState;
  sentAt: string | null;
  batchId: string | null;
  batchName: string | null;
  createdAt: string;
}

export interface PaymentDetailDto extends PaymentListItemDto {
  journalName: string;
  version: number;
  cancelledAt: string | null;
  cancelReason: string | null;
  createdByName: string | null;
  allocations: AllocationDto[];
  partnerBankAccountId: string | null;
  partnerBankAccountLabel: string | null;
  /** A draft: what it will register when it is confirmed */
  draft: Omit<RegisterPaymentPayload, 'idempotencyKey' | 'draft'> | null;
  /** A draft: the documents it will pay; `allocations` stays empty until then */
  draftDocuments: Array<{ id: string; documentNumber: string | null; amount: string }>;
  /** Payments to the same partner with the same amount and date */
  possibleDuplicates: Array<{ id: string; paymentNumber: string }>;
  journalEntries: JournalEntryDto[];
}

export interface FinancialAccountDto {
  id: string;
  code: string;
  name: string;
  type: FinancialAccountType;
  role: string | null;
  isActive: boolean;
  /** Posted debit − credit across all journal entries. */
  /** The ledger balance; null for a user who may not read the accounting figures (accounting.read) */
  balance: string | null;
}

export interface FinancialJournalDto extends JournalSettings {
  id: string;
  code: string;
  name: string;
  type: FinancialJournalType;
  defaultAccountId: string | null;
  defaultAccountCode: string | null;
  isActive: boolean;
  /** Domain of the incoming mail aliases; null when the server has no incoming mail configured */
  aliasDomain: string | null;
}

export interface CreatePaymentJournalPayload {
  code: string;
  name: string;
  type: FinancialJournalType;
  /** Required for bank, cash and credit card */
  accountCode?: string;
}

export type AgedBasedOn = 'DUE_DATE' | 'INVOICE_DATE';

export interface AgedPartnerDocumentDto {
  id: string;
  kind: 'INVOICE' | 'CREDIT_NOTE' | 'PAYMENT';
  documentNumber: string;
  reference: string | null;
  invoiceDate: string;
  dueDate: string | null;
  accountCode: string;
  accountName: string;
  daysOverdue: number;
  bucketIndex: 0 | 1 | 2 | 3 | 4 | 5;
  period0: string;
  period1: string;
  period2: string;
  period3: string;
  period4: string;
  period5: string;
  total: string;
}

export interface PartnerBalanceRowDto {
  partnerId: string;
  partnerName: string;
  side: 'CUSTOMER' | 'VENDOR';
  documentCount: number;
  amountDue: string;
  overdueAmount: string;
  current?: string;
  days1To30?: string;
  days31To60?: string;
  days61To90?: string;
  daysOver90?: string;
  period0?: string;
  period1?: string;
  period2?: string;
  period3?: string;
  period4?: string;
  period5?: string;
  earliestDate?: string | null;
  lines?: AgedPartnerDocumentDto[];
}

export interface AgedPartnerBalanceDto {
  asOf: string;
  side: 'CUSTOMER' | 'VENDOR';
  basedOn?: AgedBasedOn;
  intervalDays?: number;
  bucketLabels?: [string, string, string, string, string, string];
  currencySymbol?: string;
  unpostedEntriesCount?: number;
  rows: PartnerBalanceRowDto[];
  totals: {
    current: string;
    days1To30: string;
    days31To60: string;
    days61To90: string;
    daysOver90: string;
    overdueAmount: string;
    amountDue: string;
    period0?: string;
    period1?: string;
    period2?: string;
    period3?: string;
    period4?: string;
    period5?: string;
  };
}

export interface PartnerLedgerLineDto {
  entryLineId: string;
  entryId: string;
  entryNumber: string;
  journalCode: string;
  accountCode: string;
  accountName: string;
  date: string;
  reference: string;
  label: string;
  debit: string;
  credit: string;
  runningBalance: string;
  source: { kind: 'INVOICE' | 'PAYMENT' | 'MANUAL' | 'OTHER'; id: string | null };
  invoiceDate?: string | null;
  dueDate?: string | null;
  matchingNumber?: string | null;
  isReconciled?: boolean;
  isOverdue?: boolean;
}

export interface PartnerLedgerPartnerDto {
  partnerId: string;
  partnerName: string;
  openingBalance: string;
  periodDebit: string;
  periodCredit: string;
  closingBalance: string;
  lines: PartnerLedgerLineDto[];
  unreconciledCount?: number;
  overdueCount?: number;
}

export interface PartnerLedgerDto {
  dateFrom: string | null;
  dateTo: string;
  side: 'CUSTOMER' | 'VENDOR' | 'ALL';
  partners: PartnerLedgerPartnerDto[];
  totals: {
    openingBalance: string;
    periodDebit: string;
    periodCredit: string;
    closingBalance: string;
  };
  journalIds?: string[];
  partnerIds?: string[];
  unreconciledOnly?: boolean;
  currencySymbol?: string;
  unpostedEntriesCount?: number;
}

export interface InvoicingJournalDueBucketDto {
  key: 'due' | 'last_week' | 'this_week' | 'next_week' | 'week_plus_2' | 'not_due';
  label: string;
  tone: 'past' | 'current' | 'future';
  amount: string;
  count: number;
  regularCount?: number;
  creditCount?: number;
  dueFilter: 'OVERDUE' | 'WEEK' | 'LATER' | 'OPEN';
}

export interface InvoicingJournalBalancePointDto {
  date: string;
  label: string;
  balance: number;
}

export interface InvoicingJournalCardDto {
  id: string;
  code: string;
  name: string;
  type: FinancialJournalDto['type'];
  defaultAccountId: string | null;
  defaultAccountCode: string | null;
  defaultAccountName: string | null;
  bankAccountNumber: string | null;
  bankFeeds: 'UNDEFINED' | 'MANUAL';
  aliasAddress: string | null;
  isDefaultForType: boolean;
  hasEntries: boolean;
  entriesCount30d: number;
  draftCount: number;
  draftAmount: string;
  creditNoteDraftCount: number;
  creditNoteDraftAmount: string;
  unpaidCount: number;
  unpaidAmount: string;
  lateCount: number;
  lateAmount: string;
  toReviewCount: number;
  toReviewAmount: string;
  creditNoteToReviewCount: number;
  creditNoteToReviewAmount: string;
  creditNoteOpenCount: number;
  creditNoteOpenAmount: string;
  dueBuckets: InvoicingJournalDueBucketDto[];
  glBalance: string;
  lastStatementBalance: string | null;
  lastStatementDate: string | null;
  hasStatements: boolean;
  unreconciledCount: number;
  unreconciledAmount: string;
  paymentsNet30d: string;
  inProcessPaymentsCount: number;
  balanceTrend: InvoicingJournalBalancePointDto[];
  draftEntriesCount: number;
  postedVolume30d: string;
  lastEntryNumber: string | null;
  lastEntryDate: string | null;
}

export interface InvoicingUrgentDocumentDto {
  id: string;
  documentNumber: string | null;
  documentType: InvoiceDocumentType;
  partnerName: string;
  dueDate: string | null;
  daysOverdue: number;
  amountDue: string;
  journalId: string | null;
  journalCode: string;
}

export interface InvoicingOverviewDto {
  receivableDue: string;
  receivableOverdue: string;
  payableDue: string;
  payableOverdue: string;
  draftCustomerInvoices: number;
  draftVendorBills: number;
  unpaidCustomerInvoices: number;
  unpaidVendorBills: number;
  recentPayments: PaymentListItemDto[];
  currencySymbol?: string;
  accountingEnabled?: boolean;
  liquidityTotal?: string;
  netCashForecast30d?: string;
  totalUnreconciledLines?: number;
  efakturPendingCount?: number;
  unsettledWithholdingCount?: number;
  journals?: InvoicingJournalCardDto[];
  urgentDocuments?: InvoicingUrgentDocumentDto[];
}

export type WithholdingCertificateDirection = 'OUTBOUND_VENDOR' | 'INBOUND_CUSTOMER';
export type WithholdingCertificateStatus = 'POSTED' | 'SETTLED' | 'REPORTED' | 'CANCELLED';

export interface WithholdingCertificateDto {
  id: string;
  /** Set on the (negative) certificate a credit note issues: the certificate it takes back */
  correctsCertificateId?: string | null;
  companyId: string;
  invoiceId: string;
  invoiceNumber: string | null;
  invoiceDocumentType: InvoiceDocumentType;
  direction: WithholdingCertificateDirection;
  status: WithholdingCertificateStatus;
  certificateNumber: string;
  certificateDate: string;
  withholdingTaxCodeId: string | null;
  taxType: WithholdingTaxType;
  taxObjectCode: string;
  taxNameSnapshot: string;
  partnerId: string;
  partnerNameSnapshot: string;
  partnerTaxIdTypeSnapshot: TaxIdType | null;
  partnerTaxIdSnapshot: string | null;
  partnerNitkuSnapshot: string | null;
  grossAmount: string;
  taxRate: string;
  taxAmount: string;
  ntpn: string | null;
  settledAt: string | null;
  reportedPeriod: string | null;
  notes: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface UpdateWithholdingCertificatePayload {
  certificateNumber?: string;
  certificateDate?: string;
  ntpn?: string | null;
  settledAt?: string | null;
  reportedPeriod?: string | null;
  status?: 'POSTED' | 'SETTLED' | 'REPORTED';
  notes?: string | null;
}

export interface WithholdingTaxSummaryRowDto {
  taxType: WithholdingTaxType;
  taxObjectCode: string;
  taxName: string;
  direction: WithholdingCertificateDirection;
  certificateCount: number;
  grossAmount: string;
  taxAmount: string;
  settledAmount: string;
  unsettledAmount: string;
}

export interface TaxPeriodSummaryDto {
  from: string;
  to: string;
  ppnOutputTotal: string;
  ppnInputTotal: string;
  ppnNetPayable: string;
  withholdingRows: WithholdingTaxSummaryRowDto[];
  outboundWithholdingTotal: string;
  inboundWithholdingTotal: string;
}
