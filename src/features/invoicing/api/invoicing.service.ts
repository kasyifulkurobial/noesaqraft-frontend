import { apiClient } from '@/lib/api-client';
import type {
  BatchPaymentDetailDto,
  BatchPaymentListItemDto,
  BatchPaymentState,
  BulkPaymentPayload,
  BulkPaymentResult,
  CreateBatchPaymentPayload,
  InvoiceListTotals,
  PaymentState,
  UpdateBatchPaymentPayload,
  DocumentsSummaryDto,
  InvoicingPartnerDto,
  CreateCreditNotePayload,
  CreditNoteResult,
  SendInvoicePayload,
  AgedPartnerBalanceDto,
  ApplyCreditPayload,
  RefundPaymentPayload,
  CancelInvoicePayload,
  CancelPaymentPayload,
  ContactInvoicingSummaryDto,
  CreateBillFromPurchaseOrderPayload,
  CreateInvoiceFromSalesOrderPayload,
  CreateInvoicePayload,
  CreatePaymentJournalPayload,
  DocumentGraphGroup,
  DocumentGraphRow,
  EfakturExportResult,
  EfakturListDto,
  EfakturRowDto,
  FinancialAccountDto,
  FinancialJournalDto,
  GeneratedInvoiceResult,
  OutstandingCreditDto,
  InvoiceDetailDto,
  InvoiceDocumentType,
  InvoiceListItemDto,
  InvoicePaymentState,
  InvoiceStatus,
  InvoicingOverviewDto,
  OrderInvoicingSummaryDto,
  PaginatedResult,
  PartnerBalanceRowDto,
  PartnerLedgerDto,
  PaymentDetailDto,
  PaymentGraphGroup,
  PaymentGraphRow,
  PaymentDirection,
  PaymentListItemDto,
  PaymentStatus,
  RegisterPaymentPayload,
  TaxPeriodSummaryDto,
  UpdateEfakturPayload,
  UpdateInvoicePayload,
  UpdateWithholdingCertificatePayload,
  WithholdingCertificateDirection,
  WithholdingCertificateDto,
  WithholdingCertificateStatus,
  WithholdingTaxType,
  CashRoundingDto,
  CashRoundingInput,
} from '@nusa-erp/core-manifest';

function qs(params: Record<string, string | number | boolean | undefined | null>): string {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== null && v !== '') q.append(k, String(v));
  const s = q.toString();
  return s ? `?${s}` : '';
}

export type DueFilter = 'OPEN' | 'OVERDUE' | 'WEEK' | 'LATER';

export interface InvoiceQuery {
  documentType?: InvoiceDocumentType;
  status?: InvoiceStatus;
  paymentState?: InvoicePaymentState;
  downPayment?: boolean | 'true';
  partnerId?: string;
  salesOrderId?: string;
  purchaseOrderId?: string;
  originInvoiceId?: string;
  journalId?: string;
  due?: DueFilter;
  reviewed?: 'true' | 'false';
  blocked?: 'true' | 'false';
  receipt?: 'true' | 'false';
  salespersonId?: string;
  /** 'true': only documents with a planned activity */
  activity?: 'true';
  dateFrom?: string;
  dateTo?: string;
  search?: string;
  page?: number;
  limit?: number;
}

export interface PaymentQuery {
  /** 'true': only the payments that still hold an amount not applied to a document (credits of a partner) */
  unallocated?: 'true';
  direction?: PaymentDirection;
  status?: PaymentStatus;
  state?: PaymentState;
  partnerType?: 'CUSTOMER' | 'VENDOR';
  journalId?: string;
  methodLine?: string;
  batchId?: string;
  /** 'true': confirmed bank payments that are not sent yet and in no batch */
  batchable?: 'true';
  partnerId?: string;
  invoiceId?: string;
  /** 'true': only payments with a planned activity */
  activity?: 'true';
  search?: string;
  page?: number;
  limit?: number;
}

export interface BatchPaymentQuery {
  direction?: PaymentDirection;
  state?: BatchPaymentState | 'OPEN';
  search?: string;
  page?: number;
  limit?: number;
}

export interface PartnerQuery {
  search?: string;
  balance?: 'DUE' | 'OVERDUE';
  archived?: 'true';
  sortBy?: 'name' | 'amountDue' | 'overdueAmount';
  page?: number;
  limit?: number;
}

export interface WithholdingCertificateQuery {
  direction?: WithholdingCertificateDirection;
  taxType?: WithholdingTaxType;
  status?: WithholdingCertificateStatus;
  from?: string;
  to?: string;
  search?: string;
}

const apiBase = (import.meta.env.VITE_API_BASE_URL as string) || 'http://localhost:4000/api/v1';

export const invoicingApi = {
  // e-Faktur Coretax
  getEfaktur: (from?: string, to?: string) => apiClient.get<EfakturListDto>(`/invoicing/efaktur${qs({ from, to })}`),
  exportEfaktur: (invoiceIds: string[]) => apiClient.post<EfakturExportResult>('/invoicing/efaktur/export', { invoiceIds }),
  updateEfaktur: (id: string, payload: UpdateEfakturPayload) => apiClient.patch<EfakturRowDto>(`/invoicing/invoices/${id}/efaktur`, payload),

  // Register Bukti Potong & SPT Masa PPh/PPN Summary
  getWithholdingCertificates: (params: WithholdingCertificateQuery = {}) =>
    apiClient.get<WithholdingCertificateDto[]>(`/invoicing/withholding-certificates${qs({ ...params })}`),
  getWithholdingSummary: (from?: string, to?: string) =>
    apiClient.get<TaxPeriodSummaryDto>(`/invoicing/withholding-certificates/summary${qs({ from, to })}`),
  updateWithholdingCertificate: (id: string, payload: UpdateWithholdingCertificatePayload) =>
    apiClient.patch<WithholdingCertificateDto>(`/invoicing/withholding-certificates/${id}`, payload),

  getOverview: () => apiClient.get<InvoicingOverviewDto>('/invoicing/overview'),
  getPartnerBalances: (side: 'CUSTOMER' | 'VENDOR', asOf?: string) =>
    apiClient.get<PartnerBalanceRowDto[]>(`/invoicing/reports/partner-balances${qs({ side, asOf })}`),
  getAgedBalances: (side: 'CUSTOMER' | 'VENDOR', asOf?: string) =>
    apiClient.get<AgedPartnerBalanceDto>(`/invoicing/reports/aged-balances${qs({ side, asOf })}`),
  getPartnerLedger: (params: { side?: 'CUSTOMER' | 'VENDOR' | 'ALL'; partnerId?: string; dateFrom?: string; dateTo?: string } = {}) =>
    apiClient.get<PartnerLedgerDto>(`/invoicing/reports/partner-ledger${qs({ ...params })}`),

  getInvoices: (params: InvoiceQuery = {}) => apiClient.get<PaginatedResult<InvoiceListItemDto> & { totals: InvoiceListTotals }>(`/invoicing/invoices${qs({ ...params })}`),
  getInvoiceGraph: (params: InvoiceQuery & { groupBy: DocumentGraphGroup }) => apiClient.get<DocumentGraphRow[]>(`/invoicing/invoices/graph${qs({ ...params })}`),
  getInvoice: (id: string) => apiClient.get<InvoiceDetailDto>(`/invoicing/invoices/${id}`),
  createInvoice: (payload: CreateInvoicePayload) => apiClient.post<InvoiceDetailDto>('/invoicing/invoices', payload),
  updateInvoice: (id: string, payload: UpdateInvoicePayload) => apiClient.put<InvoiceDetailDto>(`/invoicing/invoices/${id}`, payload),
  postInvoice: (id: string, version: number) => apiClient.post<InvoiceDetailDto>(`/invoicing/invoices/${id}/post`, { version }),
  cancelInvoice: (id: string, payload: CancelInvoicePayload) => apiClient.post<InvoiceDetailDto>(`/invoicing/invoices/${id}/cancel`, payload),
  deleteInvoice: (id: string) => apiClient.delete<unknown>(`/invoicing/invoices/${id}`),
  duplicateInvoice: (id: string) => apiClient.post<InvoiceDetailDto>(`/invoicing/invoices/${id}/duplicate`),
  getDocumentsSummary: (type: InvoiceDocumentType) => apiClient.get<DocumentsSummaryDto>(`/invoicing/documents-summary${qs({ type })}`),
  switchInvoiceType: (id: string, version: number) => apiClient.post<InvoiceDetailDto>(`/invoicing/invoices/${id}/switch-type`, { version }),
  setInvoiceReviewed: (id: string, reviewed: boolean) => apiClient.post<InvoiceDetailDto>(`/invoicing/invoices/${id}/review`, { reviewed }),
  setPaymentBlocked: (id: string, blocked: boolean) => apiClient.post<InvoiceDetailDto>(`/invoicing/invoices/${id}/payment-block`, { blocked }),
  resetInvoiceToDraft: (id: string, version: number) => apiClient.post<InvoiceDetailDto>(`/invoicing/invoices/${id}/reset-to-draft`, { version }),
  getInvoiceCredits: (id: string) => apiClient.get<OutstandingCreditDto[]>(`/invoicing/invoices/${id}/credits`),
  applyCredit: (id: string, payload: ApplyCreditPayload) => apiClient.post<InvoiceDetailDto>(`/invoicing/invoices/${id}/credits`, payload),
  removeCredit: (id: string, allocationId: string) => apiClient.post<InvoiceDetailDto>(`/invoicing/invoices/${id}/credits/${allocationId}/remove`),
  /** A posted document: cancelled with reversal entries, its content goes on in a new draft */
  redraftInvoice: (id: string, version: number) => apiClient.post<InvoiceDetailDto>(`/invoicing/invoices/${id}/redraft`, { version }),
  createCreditNote: (id: string, payload: CreateCreditNotePayload = {}) => apiClient.post<CreditNoteResult>(`/invoicing/invoices/${id}/credit-note`, payload),
  sendInvoice: (id: string, payload: SendInvoicePayload) => apiClient.post<unknown>(`/invoicing/invoices/${id}/send`, payload),
  /** PDFs are served by the authenticated API (session cookie); never from a public URL. */
  invoicePdfUrl: (id: string) => `${apiBase}/invoicing/invoices/${id}/pdf`,

  getPayments: (params: PaymentQuery = {}) => apiClient.get<PaginatedResult<PaymentListItemDto> & { totalAmount: string }>(`/invoicing/payments${qs({ ...params })}`),
  getPaymentGraph: (params: PaymentQuery & { groupBy: PaymentGraphGroup }) => apiClient.get<PaymentGraphRow[]>(`/invoicing/payments/graph${qs({ ...params })}`),
  getPayment: (id: string) => apiClient.get<PaymentDetailDto>(`/invoicing/payments/${id}`),
  registerPayment: (payload: RegisterPaymentPayload) => apiClient.post<PaymentDetailDto>('/invoicing/payments', payload),
  refundPayment: (id: string, payload: RefundPaymentPayload) => apiClient.post<PaymentDetailDto>(`/invoicing/payments/${id}/refund`, payload),
  cancelPayment: (id: string, payload: CancelPaymentPayload) => apiClient.post<PaymentDetailDto>(`/invoicing/payments/${id}/cancel`, payload),
  resetPaymentToDraft: (id: string, version: number) => apiClient.post<PaymentDetailDto>(`/invoicing/payments/${id}/reset-to-draft`, { version }),
  registerPayments: (payload: BulkPaymentPayload) => apiClient.post<BulkPaymentResult>('/invoicing/payments/bulk', payload),
  updateDraftPayment: (id: string, payload: RegisterPaymentPayload & { version: number }) => apiClient.put<PaymentDetailDto>(`/invoicing/payments/${id}`, payload),
  confirmPayment: (id: string, version: number) => apiClient.post<PaymentDetailDto>(`/invoicing/payments/${id}/confirm`, { version }),
  deleteDraftPayment: (id: string) => apiClient.delete<unknown>(`/invoicing/payments/${id}`),
  markPaymentSent: (id: string, sent: boolean) => apiClient.post<PaymentDetailDto>(`/invoicing/payments/${id}/sent`, { sent }),

  getBatchPayments: (params: BatchPaymentQuery = {}) => apiClient.get<PaginatedResult<BatchPaymentListItemDto>>(`/invoicing/batch-payments${qs({ ...params })}`),
  getBatchPayment: (id: string) => apiClient.get<BatchPaymentDetailDto>(`/invoicing/batch-payments/${id}`),
  createBatchPayment: (payload: CreateBatchPaymentPayload) => apiClient.post<BatchPaymentDetailDto>('/invoicing/batch-payments', payload),
  updateBatchPayment: (id: string, payload: UpdateBatchPaymentPayload) => apiClient.put<BatchPaymentDetailDto>(`/invoicing/batch-payments/${id}`, payload),
  validateBatchPayment: (id: string, version: number) => apiClient.post<BatchPaymentDetailDto>(`/invoicing/batch-payments/${id}/validate`, { version }),
  takeBackBatchPayment: (id: string, version: number) => apiClient.post<BatchPaymentDetailDto>(`/invoicing/batch-payments/${id}/take-back`, { version }),
  deleteBatchPayment: (id: string) => apiClient.delete<unknown>(`/invoicing/batch-payments/${id}`),
  batchPaymentPdfUrl: (id: string) => `${apiBase}/invoicing/batch-payments/${id}/pdf`,

  getPartners: (side: 'CUSTOMER' | 'VENDOR', params: PartnerQuery = {}) => apiClient.get<PaginatedResult<InvoicingPartnerDto>>(`/invoicing/${side === 'CUSTOMER' ? 'customers' : 'vendors'}${qs({ ...params })}`),
  paymentPdfUrl: (id: string) => `${apiBase}/invoicing/payments/${id}/pdf`,

  getSalesOrderSummary: (id: string) => apiClient.get<OrderInvoicingSummaryDto>(`/invoicing/integrations/sales-orders/${id}`),
  invoiceSalesOrder: (id: string, payload: CreateInvoiceFromSalesOrderPayload) =>
    apiClient.post<GeneratedInvoiceResult>(`/invoicing/integrations/sales-orders/${id}/invoice`, payload),
  getPurchaseOrderSummary: (id: string) => apiClient.get<OrderInvoicingSummaryDto>(`/invoicing/integrations/purchase-orders/${id}`),
  billPurchaseOrder: (id: string, payload: CreateBillFromPurchaseOrderPayload) =>
    apiClient.post<GeneratedInvoiceResult>(`/invoicing/integrations/purchase-orders/${id}/bill`, payload),
  getContactSummary: (id: string) => apiClient.get<ContactInvoicingSummaryDto>(`/invoicing/integrations/contacts/${id}`),

  getAccounts: () => apiClient.get<FinancialAccountDto[]>('/invoicing/accounts'),
  renameAccount: (id: string, name: string) => apiClient.put<FinancialAccountDto[]>(`/invoicing/accounts/${id}`, { name }),
  getCashRoundings: () => apiClient.get<CashRoundingDto[]>('/invoicing/cash-roundings'),
  getCashRounding: (id: string) => apiClient.get<CashRoundingDto>(`/invoicing/cash-roundings/${id}`),
  createCashRounding: (payload: CashRoundingInput) => apiClient.post<CashRoundingDto>('/invoicing/cash-roundings', payload),
  updateCashRounding: (id: string, payload: CashRoundingInput) => apiClient.put<CashRoundingDto>(`/invoicing/cash-roundings/${id}`, payload),
  deleteCashRounding: (id: string) => apiClient.delete<void>(`/invoicing/cash-roundings/${id}`),
  getJournals: () => apiClient.get<FinancialJournalDto[]>('/invoicing/journals'),
  createJournal: (payload: CreatePaymentJournalPayload) => apiClient.post<FinancialJournalDto[]>('/invoicing/journals', payload),
};
