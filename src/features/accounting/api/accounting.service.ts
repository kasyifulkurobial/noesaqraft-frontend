import { apiClient } from '@/lib/api-client';
import type {
  AccountDto,
  AutoMatchResult,
  LockDatesDto,
  AgedBasedOn,
  AgedPartnerBalanceDto,
  AccountingOverviewDto,
  AccountingPeriodDto,
  ApproveMatchPayload,
  BalanceSheetDto,
  BalanceSheetPeriodOrder,
  BalanceSheetRounding,
  BalanceSheetVariant,
  BillMatchDto,
  CashFlowReportDto,
  BillMatchPolicyDto,
  CreateAccountPayload,
  CreateManualEntryPayload,
  CreateMatchPayload,
  CreatePeriodPayload,
  CreateReconcileModelPayload,
  CreateStatementLinesPayload,
  CreateStatementLinesResult,
  FinancialAccountType,
  UpdateLockDatesPayload,
  UpdateReconcileModelPayload,
  GeneralLedgerDto,
  ImportBankCsvPayload,
  ImportBankCsvResult,
  JournalConfigDto,
  ManualEntryDetailDto,
  ManualEntryListItemDto,
  ManualEntryStatus,
  PageResult,
  PartnerLedgerDto,
  ProfitLossDto,
  ProfitLossVariant,
  PurchaseOrderMatchDto,
  ReconcileModelDto,
  ReconciliationCandidateDto,
  StarterChartResult,
  StatementLineDto,
  StatementLineStatus,
  TrialBalanceDto,
  UpdateAccountPayload,
  UpdateJournalPayload,
  UpdateManualEntryPayload,
  ExecutiveSummaryDto,
  InvoiceAnalysisDocKind,
  InvoiceAnalysisDto,
  InvoiceAnalysisGroup,
  InvoiceAnalysisMeasure,
  InvoiceAnalysisStatusFilter,
  TaxReportDto,
  TaxReportGrouping,
} from '@nusa-erp/core-manifest';

function qs(params: Record<string, string | number | boolean | undefined | null>): string {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== null && v !== '') q.append(k, String(v));
  const s = q.toString();
  return s ? `?${s}` : '';
}

export interface AccountQuery {
  type?: FinancialAccountType;
  search?: string;
  includeArchived?: boolean;
}

export interface EntryQuery {
  status?: ManualEntryStatus;
  search?: string;
  page?: number;
  limit?: number;
}

/** P&L response; the comparison totals are added by the API alongside compareNetProfit (absent on older servers). */
export type ProfitLossComparisonDto = ProfitLossDto & {
  compareTotalIncome?: string | null;
  compareTotalExpense?: string | null;
};

export interface LedgerQuery {
  accountId: string;
  journalId?: string;
  journalIds?: string;
  dateFrom?: string;
  dateTo?: string;
  page?: number;
  limit?: number;
}

export interface StatementQuery {
  journalId?: string;
  status?: StatementLineStatus;
  page?: number;
  limit?: number;
}

const apiBase = (import.meta.env.VITE_API_BASE_URL as string) || 'http://localhost:4000/api/v1';

export const accountingApi = {
  getOverview: () => apiClient.get<AccountingOverviewDto>('/accounting/overview'),

  getAccounts: (params: AccountQuery = {}) => apiClient.get<AccountDto[]>(`/accounting/accounts${qs({ ...params })}`),
  getAccount: (id: string) => apiClient.get<AccountDto>(`/accounting/accounts/${id}`),
  createAccount: (payload: CreateAccountPayload) => apiClient.post<AccountDto>('/accounting/accounts', payload),
  updateAccount: (id: string, payload: UpdateAccountPayload) => apiClient.put<AccountDto>(`/accounting/accounts/${id}`, payload),
  installStarterChart: () => apiClient.post<StarterChartResult>('/accounting/accounts/starter-chart'),

  getJournals: () => apiClient.get<JournalConfigDto[]>('/accounting/journals'),
  updateJournal: (id: string, payload: UpdateJournalPayload) => apiClient.put<JournalConfigDto[]>(`/accounting/journals/${id}`, payload),

  getEntries: (params: EntryQuery = {}) => apiClient.get<PageResult<ManualEntryListItemDto>>(`/accounting/entries${qs({ ...params })}`),
  getEntry: (id: string) => apiClient.get<ManualEntryDetailDto>(`/accounting/entries/${id}`),
  createEntry: (payload: CreateManualEntryPayload) => apiClient.post<ManualEntryDetailDto>('/accounting/entries', payload),
  updateEntry: (id: string, payload: UpdateManualEntryPayload) => apiClient.put<ManualEntryDetailDto>(`/accounting/entries/${id}`, payload),
  postEntry: (id: string, version: number) => apiClient.post<ManualEntryDetailDto>(`/accounting/entries/${id}/post`, { version }),
  reverseEntry: (id: string, version: number, reason: string, date?: string) =>
    apiClient.post<ManualEntryDetailDto>(`/accounting/entries/${id}/reverse`, { version, reason, ...(date ? { date } : {}) }),
  deleteEntry: (id: string) => apiClient.delete<unknown>(`/accounting/entries/${id}`),
  duplicateEntry: (id: string) => apiClient.post<ManualEntryDetailDto>(`/accounting/entries/${id}/duplicate`),
  resetEntryToDraft: (id: string, version: number) => apiClient.post<ManualEntryDetailDto>(`/accounting/entries/${id}/reset-to-draft`, { version }),
  cancelEntry: (id: string, version: number) => apiClient.post<ManualEntryDetailDto>(`/accounting/entries/${id}/cancel`, { version }),

  getLedger: (params: LedgerQuery) => apiClient.get<GeneralLedgerDto>(`/accounting/ledger${qs({ ...params })}`),
  getTrialBalance: (
    dateFrom?: string,
    dateTo?: string,
    opts: { compareFrom?: string; compareTo?: string; journalIds?: string[] } = {},
  ) =>
    apiClient.get<TrialBalanceDto>(
      `/accounting/reports/trial-balance${qs({
        dateFrom,
        dateTo,
        compareFrom: opts.compareFrom,
        compareTo: opts.compareTo,
        journalIds: opts.journalIds?.join(','),
      })}`,
    ),
  trialBalanceExportUrl: (params: {
    format: 'pdf' | 'xlsx';
    dateFrom?: string;
    dateTo?: string;
    compareFrom?: string;
    compareTo?: string;
    journalIds?: string[];
    rounding?: BalanceSheetRounding;
    hideZero?: boolean;
    splitColumns?: boolean;
    groupByType?: boolean;
    search?: string;
  }) =>
    `${apiBase}/accounting/reports/trial-balance/export${qs({
      format: params.format,
      dateFrom: params.dateFrom,
      dateTo: params.dateTo,
      compareFrom: params.compareFrom,
      compareTo: params.compareTo,
      journalIds: params.journalIds?.join(','),
      rounding: params.rounding,
      hideZero: params.hideZero || undefined,
      splitColumns: params.splitColumns || undefined,
      groupByType: params.groupByType || undefined,
      search: params.search || undefined,
    })}`,
  generalLedgerExportUrl: (params: {
    format: 'pdf' | 'xlsx';
    dateFrom?: string;
    dateTo?: string;
    journalIds?: string[];
    accountId?: string;
    rounding?: BalanceSheetRounding;
    unfoldAll?: boolean;
    hideZero?: boolean;
    unfolded?: string[];
    search?: string;
  }) =>
    `${apiBase}/accounting/reports/general-ledger/export${qs({
      format: params.format,
      dateFrom: params.dateFrom,
      dateTo: params.dateTo,
      journalIds: params.journalIds?.join(','),
      accountId: params.accountId,
      rounding: params.rounding,
      unfoldAll: params.unfoldAll || undefined,
      hideZero: params.hideZero || undefined,
      unfolded: params.unfolded?.join(','),
      search: params.search || undefined,
    })}`,
  getProfitLoss: (
    dateFrom?: string,
    dateTo?: string,
    compareOrOpts: boolean | { compare?: boolean; compareFrom?: string; compareTo?: string; journalIds?: string[] } = false,
  ) => {
    const opts = typeof compareOrOpts === 'boolean' ? { compare: compareOrOpts } : compareOrOpts;
    return apiClient.get<ProfitLossComparisonDto>(
      `/accounting/reports/profit-loss${qs({
        dateFrom,
        dateTo,
        compare: opts.compare || undefined,
        compareFrom: opts.compareFrom,
        compareTo: opts.compareTo,
        journalIds: opts.journalIds?.join(','),
      })}`,
    );
  },
  profitLossExportUrl: (params: {
    format: 'pdf' | 'xlsx';
    dateFrom?: string;
    dateTo?: string;
    compareFrom?: string;
    compareTo?: string;
    journalIds?: string[];
    variant?: ProfitLossVariant;
    periodOrder?: BalanceSheetPeriodOrder;
    rounding?: BalanceSheetRounding;
    unfoldAll?: boolean;
    hideZero?: boolean;
    unfolded?: string[];
    search?: string;
  }) =>
    `${apiBase}/accounting/reports/profit-loss/export${qs({
      format: params.format,
      dateFrom: params.dateFrom,
      dateTo: params.dateTo,
      compareFrom: params.compareFrom,
      compareTo: params.compareTo,
      journalIds: params.journalIds?.join(','),
      variant: params.variant,
      periodOrder: params.periodOrder,
      rounding: params.rounding,
      unfoldAll: params.unfoldAll || undefined,
      hideZero: params.hideZero || undefined,
      unfolded: params.unfolded?.join(','),
      search: params.search || undefined,
    })}`,
  getBalanceSheet: (asOf?: string, opts: { compareAsOf?: string; journalIds?: string[] } = {}) =>
    apiClient.get<BalanceSheetDto>(
      `/accounting/reports/balance-sheet${qs({ asOf, compareAsOf: opts.compareAsOf, journalIds: opts.journalIds?.join(',') })}`,
    ),
  balanceSheetExportUrl: (params: {
    format: 'pdf' | 'xlsx';
    asOf?: string;
    compareAsOf?: string;
    journalIds?: string[];
    variant?: BalanceSheetVariant;
    periodOrder?: BalanceSheetPeriodOrder;
    rounding?: BalanceSheetRounding;
    unfoldAll?: boolean;
    hideZero?: boolean;
    unfolded?: string[];
  }) =>
    `${apiBase}/accounting/reports/balance-sheet/export${qs({
      format: params.format,
      asOf: params.asOf,
      compareAsOf: params.compareAsOf,
      journalIds: params.journalIds?.join(','),
      variant: params.variant,
      periodOrder: params.periodOrder,
      rounding: params.rounding,
      unfoldAll: params.unfoldAll || undefined,
      hideZero: params.hideZero || undefined,
      unfolded: params.unfolded?.join(','),
    })}`,
  getCashFlow: (params: { dateFrom?: string; dateTo?: string; journalIds?: string[] } = {}) =>
    apiClient.get<CashFlowReportDto>(`/accounting/reports/cash-flow${qs({ dateFrom: params.dateFrom, dateTo: params.dateTo, journalIds: params.journalIds?.join(',') })}`),
  cashFlowExportUrl: (
    params: {
      format?: 'csv' | 'pdf' | 'xlsx';
      dateFrom?: string;
      dateTo?: string;
      journalIds?: string[];
      rounding?: BalanceSheetRounding;
      unfoldAll?: boolean;
      hideZero?: boolean;
      unfolded?: string[];
      search?: string;
    } = {},
  ) =>
    `${apiBase}/accounting/reports/cash-flow/export${qs({
      format: params.format,
      dateFrom: params.dateFrom,
      dateTo: params.dateTo,
      journalIds: params.journalIds?.join(','),
      rounding: params.rounding,
      unfoldAll: params.unfoldAll || undefined,
      hideZero: params.hideZero || undefined,
      unfolded: params.unfolded?.join(','),
      search: params.search || undefined,
    })}`,
  getTaxReport: (
    dateFrom?: string,
    dateTo?: string,
    opts: { compareFrom?: string; compareTo?: string } = {},
  ) =>
    apiClient.get<TaxReportDto>(
      `/accounting/reports/tax${qs({
        dateFrom,
        dateTo,
        compareFrom: opts.compareFrom,
        compareTo: opts.compareTo,
      })}`,
    ),
  taxReportExportUrl: (params: {
    format: 'pdf' | 'xlsx';
    dateFrom?: string;
    dateTo?: string;
    compareFrom?: string;
    compareTo?: string;
    grouping?: TaxReportGrouping;
    periodOrder?: BalanceSheetPeriodOrder;
    rounding?: BalanceSheetRounding;
    unfoldAll?: boolean;
    hideZero?: boolean;
    unfolded?: string[];
    search?: string;
  }) =>
    `${apiBase}/accounting/reports/tax/export${qs({
      format: params.format,
      dateFrom: params.dateFrom,
      dateTo: params.dateTo,
      compareFrom: params.compareFrom,
      compareTo: params.compareTo,
      grouping: params.grouping,
      periodOrder: params.periodOrder,
      rounding: params.rounding,
      unfoldAll: params.unfoldAll || undefined,
      hideZero: params.hideZero || undefined,
      unfolded: params.unfolded?.join(','),
      search: params.search || undefined,
    })}`,
  getInvoiceAnalysis: (
    params: {
      dateFrom?: string;
      dateTo?: string;
      side?: 'CUSTOMER' | 'VENDOR';
      groupBy?: InvoiceAnalysisGroup;
      statusFilter?: InvoiceAnalysisStatusFilter;
      docKind?: InvoiceAnalysisDocKind;
      search?: string;
    } = {},
  ) => apiClient.get<InvoiceAnalysisDto>(`/accounting/reports/invoice-analysis${qs({ ...params })}`),
  invoiceAnalysisExportUrl: (params: {
    format: 'pdf' | 'xlsx';
    dateFrom?: string;
    dateTo?: string;
    side?: 'CUSTOMER' | 'VENDOR';
    groupBy?: InvoiceAnalysisGroup;
    statusFilter?: InvoiceAnalysisStatusFilter;
    docKind?: InvoiceAnalysisDocKind;
    search?: string;
    measure?: InvoiceAnalysisMeasure;
    rounding?: BalanceSheetRounding;
  }) =>
    `${apiBase}/accounting/reports/invoice-analysis/export${qs({
      format: params.format,
      dateFrom: params.dateFrom,
      dateTo: params.dateTo,
      side: params.side,
      groupBy: params.groupBy,
      statusFilter: params.statusFilter,
      docKind: params.docKind,
      search: params.search || undefined,
      measure: params.measure,
      rounding: params.rounding,
    })}`,
  getExecutiveSummary: (
    dateFrom?: string,
    dateTo?: string,
    opts: { compareFrom?: string; compareTo?: string } = {},
  ) =>
    apiClient.get<ExecutiveSummaryDto>(
      `/accounting/reports/executive-summary${qs({
        dateFrom,
        dateTo,
        compareFrom: opts.compareFrom,
        compareTo: opts.compareTo,
      })}`,
    ),
  executiveSummaryExportUrl: (params: {
    format: 'pdf' | 'xlsx';
    dateFrom?: string;
    dateTo?: string;
    compareFrom?: string;
    compareTo?: string;
    compare?: boolean;
    periodOrder?: BalanceSheetPeriodOrder;
    rounding?: BalanceSheetRounding;
    hideZero?: boolean;
  }) =>
    `${apiBase}/accounting/reports/executive-summary/export${qs({
      format: params.format,
      dateFrom: params.dateFrom,
      dateTo: params.dateTo,
      compareFrom: params.compareFrom,
      compareTo: params.compareTo,
      compare: params.compare || undefined,
      periodOrder: params.periodOrder,
      rounding: params.rounding,
      hideZero: params.hideZero || undefined,
    })}`,
  getAgedBalances: (
    side: 'CUSTOMER' | 'VENDOR',
    asOf?: string,
    opts: { basedOn?: AgedBasedOn; interval?: number; partnerIds?: string[]; search?: string } = {},
  ) =>
    apiClient.get<AgedPartnerBalanceDto>(
      `/accounting/reports/aged-balances${qs({
        side,
        asOf,
        basedOn: opts.basedOn,
        interval: opts.interval,
        partnerIds: opts.partnerIds?.join(','),
        search: opts.search || undefined,
      })}`,
    ),
  agedBalancesExportUrl: (params: {
    format: 'pdf' | 'xlsx';
    side: 'CUSTOMER' | 'VENDOR';
    asOf?: string;
    basedOn?: AgedBasedOn;
    interval?: number;
    partnerIds?: string[];
    search?: string;
    rounding?: BalanceSheetRounding;
    unfoldAll?: boolean;
    showAccount?: boolean;
    hideZero?: boolean;
    unfolded?: string[];
  }) =>
    `${apiBase}/accounting/reports/aged-balances/export${qs({
      format: params.format,
      side: params.side,
      asOf: params.asOf,
      basedOn: params.basedOn,
      interval: params.interval,
      partnerIds: params.partnerIds?.join(','),
      search: params.search || undefined,
      rounding: params.rounding,
      unfoldAll: params.unfoldAll || undefined,
      showAccount: params.showAccount || undefined,
      hideZero: params.hideZero || undefined,
      unfolded: params.unfolded?.join(','),
    })}`,
  getPartnerLedger: (
    params: {
      side?: 'CUSTOMER' | 'VENDOR' | 'ALL';
      partnerId?: string;
      partnerIds?: string[];
      journalIds?: string[];
      unreconciled?: boolean;
      search?: string;
      dateFrom?: string;
      dateTo?: string;
    } = {},
  ) =>
    apiClient.get<PartnerLedgerDto>(
      `/accounting/reports/partner-ledger${qs({
        side: params.side,
        partnerId: params.partnerId,
        partnerIds: params.partnerIds?.join(','),
        journalIds: params.journalIds?.join(','),
        unreconciled: params.unreconciled || undefined,
        search: params.search || undefined,
        dateFrom: params.dateFrom,
        dateTo: params.dateTo,
      })}`,
    ),
  partnerLedgerExportUrl: (params: {
    format: 'pdf' | 'xlsx';
    side?: 'CUSTOMER' | 'VENDOR' | 'ALL';
    partnerId?: string;
    partnerIds?: string[];
    journalIds?: string[];
    unreconciled?: boolean;
    search?: string;
    dateFrom?: string;
    dateTo?: string;
    rounding?: BalanceSheetRounding;
    unfoldAll?: boolean;
    hideZero?: boolean;
    unfolded?: string[];
  }) =>
    `${apiBase}/accounting/reports/partner-ledger/export${qs({
      format: params.format,
      side: params.side,
      partnerId: params.partnerId,
      partnerIds: params.partnerIds?.join(','),
      journalIds: params.journalIds?.join(','),
      unreconciled: params.unreconciled || undefined,
      search: params.search || undefined,
      dateFrom: params.dateFrom,
      dateTo: params.dateTo,
      rounding: params.rounding,
      unfoldAll: params.unfoldAll || undefined,
      hideZero: params.hideZero || undefined,
      unfolded: params.unfolded?.join(','),
    })}`,

  getPeriods: () => apiClient.get<AccountingPeriodDto[]>('/accounting/periods'),
  createPeriod: (payload: CreatePeriodPayload) => apiClient.post<AccountingPeriodDto[]>('/accounting/periods', payload),
  lockPeriod: (id: string) => apiClient.post<AccountingPeriodDto[]>(`/accounting/periods/${id}/lock`),
  unlockPeriod: (id: string, reason: string) => apiClient.post<AccountingPeriodDto[]>(`/accounting/periods/${id}/unlock`, { reason }),

  getStatementLines: (params: StatementQuery = {}) => apiClient.get<PageResult<StatementLineDto>>(`/accounting/bank/statement-lines${qs({ ...params })}`),
  getStatementLine: (id: string) => apiClient.get<StatementLineDto>(`/accounting/bank/statement-lines/${id}`),
  createStatementLines: (payload: CreateStatementLinesPayload) => apiClient.post<CreateStatementLinesResult>('/accounting/bank/statement-lines', payload),
  importBankCsv: (payload: ImportBankCsvPayload) => apiClient.post<ImportBankCsvResult>('/accounting/bank/import-csv', payload),
  deleteStatementLine: (id: string) => apiClient.delete<{ deleted: boolean }>(`/accounting/bank/statement-lines/${id}`),
  getCandidates: (statementLineId: string) => apiClient.get<ReconciliationCandidateDto[]>(`/accounting/bank/statement-lines/${statementLineId}/candidates`),
  match: (payload: CreateMatchPayload) => apiClient.post<StatementLineDto>('/accounting/bank/matches', payload),
  unmatch: (matchId: string) => apiClient.post<StatementLineDto>(`/accounting/bank/matches/${matchId}/unmatch`),
  applyReconcileModel: (statementLineId: string, modelId: string) =>
    apiClient.post<StatementLineDto>(`/accounting/bank/statement-lines/${statementLineId}/apply-model`, { modelId }),
  autoMatch: (journalId: string) => apiClient.post<AutoMatchResult>('/accounting/bank/auto-match', { journalId }),
  getLockDates: () => apiClient.get<LockDatesDto>('/accounting/lock-dates'),
  setLockDates: (payload: UpdateLockDatesPayload) => apiClient.put<LockDatesDto>('/accounting/lock-dates', payload),
  getReconcileModels: (includeInactive = false) => apiClient.get<ReconcileModelDto[]>(`/accounting/reconcile-models${includeInactive ? '?includeInactive=true' : ''}`),
  getReconcileModel: (id: string) => apiClient.get<ReconcileModelDto>(`/accounting/reconcile-models/${id}`),
  createReconcileModel: (payload: CreateReconcileModelPayload) => apiClient.post<ReconcileModelDto>('/accounting/reconcile-models', payload),
  updateReconcileModel: (id: string, payload: UpdateReconcileModelPayload) => apiClient.put<ReconcileModelDto>(`/accounting/reconcile-models/${id}`, payload),

  getMatchPolicy: () => apiClient.get<BillMatchPolicyDto>('/accounting/matching/policy'),
  updateMatchPolicy: (payload: { quantityTolerancePercent: number; priceTolerancePercent: number; blockPosting: boolean; requirePurchaseOrder: boolean }) =>
    apiClient.put<BillMatchPolicyDto>('/accounting/matching/policy', payload),
  getMatchingBills: (params: { status?: 'DRAFT' | 'POSTED'; page?: number; limit?: number } = {}) =>
    apiClient.get<PageResult<BillMatchDto>>(`/accounting/matching/bills${qs({ ...params })}`),
  getBillMatch: (invoiceId: string) => apiClient.get<BillMatchDto>(`/accounting/matching/bills/${invoiceId}`),
  approveMatch: (payload: ApproveMatchPayload) => apiClient.post<BillMatchDto>('/accounting/matching/approvals', payload),
  getPurchaseOrderMatch: (purchaseOrderId: string) => apiClient.get<PurchaseOrderMatchDto>(`/accounting/matching/purchase-orders/${purchaseOrderId}`),
};
