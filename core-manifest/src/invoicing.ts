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

/** The fields only bills and vendor refunds have */
export interface VendorDocumentFields {
  /** The day the document is booked; null = the bill date */
  accountingDate?: string | null;
  paymentReference?: string | null;
  partnerBankAccountId?: string | null;
  /** Payment method of the bank or cash journal the vendor prefers */
  preferredMethod?: string | null;
  fiscalPositionId?: string | null;
  incoterm?: string | null;
  incotermLocation?: string | null;
  autoPost?: AutoPostMode;
  autoPostUntil?: string | null;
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
  reviewed: boolean;
  paymentBlocked: boolean;
  autoPost: AutoPostMode;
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
  incoterm: string | null;
  incotermLocation: string | null;
  autoPostUntil: string | null;
  autoPostError: string | null;
  /** Vendor drafts that look like this one: same reference, or same total on the same date */
  possibleDuplicates: InvoiceRef[];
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
}

export interface CreateInvoicePayload extends VendorDocumentFields {
  documentType: 'CUSTOMER_INVOICE' | 'VENDOR_BILL' | 'VENDOR_CREDIT_NOTE';
  partnerId: string;
  paymentTermId?: string | null;
  invoiceDate?: string;
  dueDate?: string | null;
  vendorReference?: string | null;
  notes?: string | null;
  cashRoundingId?: string | null;
  lines: InvoiceLinePayload[];
}

export interface UpdateInvoicePayload extends VendorDocumentFields {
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

/** What waits for attention on the vendor side; amounts are what is still due (drafts: the total) */
export interface VendorDocumentsSummaryDto {
  overdue: { count: number; amount: string };
  dueThisWeek: { count: number; amount: string };
  dueLater: { count: number; amount: string };
  drafts: { count: number; amount: string };
  toReview: { count: number; amount: string };
}

export interface InvoiceListTotals {
  untaxedAmount: string;
  taxAmount: string;
  totalAmount: string;
  amountDue: string;
}

export interface VendorListItemDto {
  id: string;
  name: string;
  type: 'PERSON' | 'COMPANY';
  isActive: boolean;
  internalReference: string | null;
  email: string | null;
  phone: string | null;
  city: string | null;
  taxIdNumber: string | null;
  isPkp: boolean;
  paymentTermName: string | null;
  tags: Array<{ id: string; name: string; colorHex: string | null }>;
  openBills: number;
  /** Open bills minus open refunds */
  amountDue: string;
  overdueAmount: string;
  /** The earliest due date of an open bill */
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
  type: 'CASH' | 'BANK' | 'CREDIT' | 'GENERAL';
  /** Required for bank, cash and credit card */
  accountCode?: string;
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
}

export interface AgedPartnerBalanceDto {
  asOf: string;
  side: 'CUSTOMER' | 'VENDOR';
  rows: PartnerBalanceRowDto[];
  totals: {
    current: string;
    days1To30: string;
    days31To60: string;
    days61To90: string;
    daysOver90: string;
    overdueAmount: string;
    amountDue: string;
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
