import type { FinancialAccountType, FinancialJournalType, JournalEntryDto } from './invoicing.js';

export type ReportGroup =
  | 'CURRENT_ASSET'
  | 'FIXED_ASSET'
  | 'OTHER_ASSET'
  | 'CURRENT_LIABILITY'
  | 'LONG_TERM_LIABILITY'
  | 'EQUITY'
  | 'RETAINED_EARNINGS'
  | 'OPERATING_REVENUE'
  | 'OTHER_INCOME'
  | 'COST_OF_SALES'
  | 'OPERATING_EXPENSE'
  | 'OTHER_EXPENSE';

export type ManualEntryStatus = 'DRAFT' | 'POSTED' | 'REVERSED' | 'CANCELLED';
export type AccountingPeriodStatus = 'OPEN' | 'LOCKED';
export type StatementLineStatus = 'UNRECONCILED' | 'PARTIAL' | 'RECONCILED';
export type BillMatchClass = 'MATCHED' | 'QUANTITY_MISMATCH' | 'PRICE_MISMATCH' | 'MISSING_RECEIPT' | 'MISSING_PURCHASE_ORDER' | 'REVIEW_REQUIRED';

export interface PageResult<T> {
  items: T[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

export type CashFlowActivity = 'OPERATING' | 'INVESTING' | 'FINANCING';

export interface AccountDto {
  id: string;
  code: string;
  name: string;
  type: FinancialAccountType;
  role: string | null;
  reportGroup: ReportGroup | null;
  parentId: string | null;
  parentCode: string | null;
  reconcilable: boolean;
  /** Explicit cash flow activity (null = derived from the report group) */
  cashFlowActivity: CashFlowActivity | null;
  isActive: boolean;
  isControlAccount: boolean;
  /** Posted lines exist: type and code are frozen. */
  hasPostings: boolean;
  balance: string;
}

export interface CreateAccountPayload {
  code: string;
  name: string;
  type: FinancialAccountType;
  reportGroup?: ReportGroup | null;
  parentId?: string | null;
  reconcilable?: boolean;
  cashFlowActivity?: CashFlowActivity | null;
}

export interface UpdateAccountPayload {
  code?: string;
  name?: string;
  type?: FinancialAccountType;
  reportGroup?: ReportGroup | null;
  parentId?: string | null;
  reconcilable?: boolean;
  cashFlowActivity?: CashFlowActivity | null;
  isActive?: boolean;
}

export interface StarterChartResult {
  created: string[];
  skipped: string[];
}

export type JournalReferenceType = 'INVOICE' | 'PARTNER';
export type JournalReferenceModel = 'FULL' | 'EUROPEAN' | 'NUMBER';

/** The Odoo journal settings beyond name and account */
export interface JournalSettings {
  refundSequence: boolean;
  selfBilling: boolean;
  aliasName: string | null;
  copyTo: string | null;
  referenceType: JournalReferenceType;
  referenceModel: JournalReferenceModel;
  paymentSequence: boolean;
  bankAccountNumber: string | null;
  bankFeeds: 'UNDEFINED' | 'MANUAL';
  inboundMethods: string[];
  outboundMethods: string[];
}

export interface JournalConfigDto {
  id: string;
  code: string;
  name: string;
  type: FinancialJournalType;
  defaultAccountId: string | null;
  defaultAccountCode: string | null;
  defaultAccountName: string | null;
  isActive: boolean;
  entryCount: number;
}

export interface UpdateJournalPayload extends Partial<JournalSettings> {
  name?: string;
  defaultAccountId?: string | null;
  isActive?: boolean;
}

export interface ManualEntryLineDto {
  id: string;
  sequence: number;
  accountId: string;
  accountCode: string;
  accountName: string;
  partnerId: string | null;
  partnerName: string | null;
  label: string;
  debit: string;
  credit: string;
  /** { analyticAccountId: percent } or null */
  analyticDistribution: Record<string, number> | null;
}

export interface ManualEntryListItemDto {
  id: string;
  entryNumber: string | null;
  journalCode: string;
  date: string;
  reference: string;
  status: ManualEntryStatus;
  totalDebit: string;
  createdAt: string;
}

export interface ManualEntryDetailDto extends ManualEntryListItemDto {
  journalId: string;
  totalCredit: string;
  isBalanced: boolean;
  version: number;
  createdByName: string | null;
  postedAt: string | null;
  reversedAt: string | null;
  reversalReason: string | null;
  lines: ManualEntryLineDto[];
  journalEntries: JournalEntryDto[];
}

export interface ManualEntryLinePayload {
  accountId: string;
  partnerId?: string | null;
  label: string;
  debit: number;
  credit: number;
  analyticDistribution?: Record<string, number> | null;
}

export interface CreateManualEntryPayload {
  journalId: string;
  date: string;
  reference: string;
  lines: ManualEntryLinePayload[];
}

export interface UpdateManualEntryPayload extends Partial<CreateManualEntryPayload> {
  version: number;
}

export interface LedgerLineDto {
  entryLineId: string;
  entryId: string;
  entryNumber: string;
  journalCode: string;
  date: string;
  reference: string;
  label: string;
  partnerName: string | null;
  debit: string;
  credit: string;
  runningBalance: string;
  source: { kind: 'INVOICE' | 'PAYMENT' | 'MANUAL' | 'OTHER'; id: string | null };
}

export interface GeneralLedgerDto {
  account: { id: string; code: string; name: string; type: FinancialAccountType };
  dateFrom: string | null;
  dateTo: string | null;
  openingBalance: string;
  periodDebit: string;
  periodCredit: string;
  closingBalance: string;
  lines: PageResult<LedgerLineDto>;
}

export interface TrialBalanceRowDto {
  accountId: string;
  code: string;
  name: string;
  type: FinancialAccountType;
  isActive: boolean;
  openingDebit: string;
  openingCredit: string;
  periodDebit: string;
  periodCredit: string;
  closingDebit: string;
  closingCredit: string;
  reportGroup?: ReportGroup | null;
  /** Signed opening balance (debit − credit), matching Odoo 19 "Initial Balance" */
  initialBalance?: string;
  /** Signed closing balance (debit − credit), matching Odoo 19 "End Balance" */
  endBalance?: string;
  compareDebit?: string | null;
  compareCredit?: string | null;
}

export interface TrialBalanceDto {
  dateFrom: string | null;
  dateTo: string;
  rows: TrialBalanceRowDto[];
  totals: {
    openingDebit: string;
    openingCredit: string;
    periodDebit: string;
    periodCredit: string;
    closingDebit: string;
    closingCredit: string;
  };
  isBalanced: boolean;
  compareFrom?: string | null;
  compareTo?: string | null;
  journalIds?: string[];
  currencySymbol?: string;
  unpostedEntriesCount?: number;
  compareTotals?: {
    periodDebit: string;
    periodCredit: string;
  } | null;
}

export interface ReportLineDto {
  accountId: string | null;
  code: string | null;
  name: string;
  group: string;
  amount: string;
  compareAmount: string | null;
}

export type ProfitLossVariant = 'us' | 'standard';
export type ProfitLossBucket =
  | 'OPERATING_REVENUE'
  | 'COST_OF_SALES'
  | 'OPERATING_EXPENSE'
  | 'OTHER_INCOME'
  | 'OTHER_EXPENSE';

export interface ProfitLossAccountDto {
  accountId: string;
  code: string;
  name: string;
  bucket: ProfitLossBucket;
  amount: string;
  compareAmount: string | null;
}

export interface ProfitLossSummaryDto {
  operatingRevenue: string;
  costOfSales: string;
  grossProfit: string;
  operatingExpense: string;
  netOperatingIncome: string;
  otherIncome: string;
  otherExpense: string;
  netOtherIncome: string;
  netIncome: string;
  grossMarginPct: number | null;
  operatingMarginPct: number | null;
  netMarginPct: number | null;
  compare?: {
    operatingRevenue: string;
    costOfSales: string;
    grossProfit: string;
    operatingExpense: string;
    netOperatingIncome: string;
    otherIncome: string;
    otherExpense: string;
    netOtherIncome: string;
    netIncome: string;
  } | null;
}

export interface ProfitLossDto {
  dateFrom: string;
  dateTo: string;
  compareFrom: string | null;
  compareTo: string | null;
  income: ReportLineDto[];
  expense: ReportLineDto[];
  totalIncome: string;
  totalExpense: string;
  /** Totals of the comparison period (null without comparison) */
  compareTotalIncome: string | null;
  compareTotalExpense: string | null;
  netProfit: string;
  compareNetProfit: string | null;
  journalIds?: string[];
  currencySymbol?: string;
  unpostedEntriesCount?: number;
  accounts?: ProfitLossAccountDto[];
  summary?: ProfitLossSummaryDto;
}

export type BalanceSheetBucket =
  | 'BANK_CASH'
  | 'RECEIVABLE'
  | 'CURRENT_ASSETS'
  | 'PREPAYMENTS'
  | 'FIXED_ASSETS'
  | 'NON_CURRENT_ASSETS'
  | 'PAYABLES'
  | 'CREDIT_CARDS'
  | 'CURRENT_LIABILITIES'
  | 'NON_CURRENT_LIABILITIES'
  | 'EQUITY';

export type BalanceSheetVariant = 'us' | 'standard';
export type BalanceSheetRounding = 'decimals' | 'units' | 'thousands' | 'millions';
export type BalanceSheetPeriodOrder = 'descending' | 'ascending';

export interface BalanceSheetAccountDto {
  accountId: string;
  code: string;
  name: string;
  bucket: BalanceSheetBucket;
  amount: string;
  compareAmount: string | null;
  /** Movement inside the fiscal year of `asOf` (Jan 1..asOf), in natural equity sign */
  fiscalYearAmount: string;
  compareFiscalYearAmount: string | null;
}

export interface BalanceSheetDto {
  asOf: string;
  assets: ReportLineDto[];
  liabilities: ReportLineDto[];
  equity: ReportLineDto[];
  totalAssets: string;
  totalLiabilities: string;
  totalEquity: string;
  /** totalAssets − (totalLiabilities + totalEquity); must be 0. */
  difference: string;
  isBalanced: boolean;
  compareAsOf?: string | null;
  journalIds?: string[];
  currencySymbol?: string;
  unpostedEntriesCount?: number;
  accounts?: BalanceSheetAccountDto[];
  earnings?: {
    currentYear: string;
    previousYears: string;
    compareCurrentYear: string | null;
    comparePreviousYears: string | null;
  };
  compareTotals?: {
    totalAssets: string;
    totalLiabilities: string;
    totalEquity: string;
  } | null;
}

export interface BalanceSheetGrowth {
  text: string;
  tone: 'positive' | 'negative' | 'muted';
}

export interface BalanceSheetTreeRow {
  key: string;
  label: string;
  code: string | null;
  accountId: string | null;
  drillReport?: 'profit-loss';
  side: 'left' | 'right';
  level: number;
  kind: 'banner' | 'subbanner' | 'group' | 'account' | 'leaf' | 'total' | 'major_total';
  foldable: boolean;
  unfolded: boolean;
  amount: number | null;
  compareAmount: number | null;
  growth: BalanceSheetGrowth | null;
}

/** Odoo 19 `_compute_column_percent_comparison_data`: (current - previous) / previous, with liability sign colour flip. */
export function computeBalanceSheetGrowth(current: number, previous: number, greenOnPositive = true): BalanceSheetGrowth {
  if (!Number.isFinite(current) || !Number.isFinite(previous) || Math.abs(previous) < 0.05) {
    return { text: 'n/a', tone: 'muted' };
  }
  const diff = current - previous;
  const pct = Math.round((diff / previous) * 1000) / 10;
  if (Math.abs(pct) < 0.05) return { text: '0.0%', tone: 'muted' };
  return {
    text: `${pct.toFixed(1)}%`,
    tone: (diff > 0) === greenOnPositive ? 'positive' : 'negative',
  };
}

export function scaleBalanceSheetNumber(value: number | string, rounding: BalanceSheetRounding): number {
  const n = Number(value) || 0;
  const halfUp = (x: number, factor = 1) => ((Math.sign(x) * Math.round((Math.abs(x) + 1e-9) * factor)) / factor) || 0;
  if (rounding === 'decimals') return halfUp(n, 100);
  if (rounding === 'units') return halfUp(n);
  if (rounding === 'thousands') return halfUp(n / 1_000);
  return halfUp(n / 1_000_000);
}

export function formatBalanceSheetAmount(value: number | string | null | undefined, rounding: BalanceSheetRounding): string {
  if (value === null || value === undefined || value === '') return '';
  const digits = rounding === 'decimals' ? 2 : 0;
  const scaled = scaleBalanceSheetNumber(value, rounding);
  return new Intl.NumberFormat('en-US', { minimumFractionDigits: digits, maximumFractionDigits: digits }).format(scaled);
}

export function roundingUnitLabel(symbol: string, rounding: BalanceSheetRounding): { short: string; note: string } {
  const sym = symbol || 'Rp';
  if (rounding === 'decimals') return { short: `In .${sym}`, note: '' };
  if (rounding === 'units') return { short: `In ${sym}`, note: '' };
  if (rounding === 'thousands') return { short: `In K${sym}`, note: 'Amounts in Thousands' };
  return { short: `In M${sym}`, note: 'Amounts in Millions' };
}

type TreeNodeSpec =
  | {
      type: 'container';
      key: string;
      label: string;
      side: 'left' | 'right';
      level: number;
      kind: 'banner' | 'subbanner' | 'group';
      totalKind: 'total' | 'major_total';
      totalLabel?: string;
      greenOnPositive?: boolean;
      alwaysVisible?: boolean;
      children: TreeNodeSpec[];
    }
  | {
      type: 'foldable';
      key: string;
      label: string;
      side: 'left' | 'right';
      level: number;
      buckets: BalanceSheetBucket[];
      pick?: 'balance' | 'fiscalYear';
      greenOnPositive?: boolean;
    }
  | {
      type: 'leaf';
      key: string;
      label: string;
      side: 'left' | 'right';
      level: number;
      kind?: 'leaf' | 'major_total';
      drillReport?: 'profit-loss';
      greenOnPositive?: boolean;
      alwaysVisible?: boolean;
      amount: number;
      compareAmount: number | null;
    };

/** Builds the Odoo 19 Balance Sheet row tree (either US variant or generic account_reports variant). */
export function buildBalanceSheetTree(
  dto: BalanceSheetDto,
  opts: { variant?: BalanceSheetVariant; unfolded?: Iterable<string>; unfoldAll?: boolean; hideZero?: boolean } = {},
): BalanceSheetTreeRow[] {
  const variant = opts.variant ?? 'us';
  const unfoldedSet = new Set(opts.unfolded ?? []);
  const unfoldAll = Boolean(opts.unfoldAll);
  const hideZero = Boolean(opts.hideZero);
  const hasComp = Boolean(dto.compareAsOf);
  const accounts = dto.accounts ?? [];
  const nearZero = (v: number | null | undefined) => Math.abs(v ?? 0) < 0.005;
  const bothZero = (a: number, c: number | null) => nearZero(a) && (!hasComp || nearZero(c));

  const currEarn = Number(dto.earnings?.currentYear ?? 0);
  const prevEarn = Number(dto.earnings?.previousYears ?? 0);
  const cmpCurrEarn = hasComp ? Number(dto.earnings?.compareCurrentYear ?? 0) : null;
  const cmpPrevEarn = hasComp ? Number(dto.earnings?.comparePreviousYears ?? 0) : null;

  const eqAccounts = accounts.filter((a) => a.bucket === 'EQUITY');
  const sumEq = (pick: (a: BalanceSheetAccountDto) => number) => eqAccounts.reduce((s, a) => s + pick(a), 0);
  const prevRetained = sumEq((a) => Number(a.amount) - Number(a.fiscalYearAmount));
  const cmpPrevRetained = hasComp ? sumEq((a) => Number(a.compareAmount ?? 0) - Number(a.compareFiscalYearAmount ?? 0)) : null;

  const specs: TreeNodeSpec[] =
    variant === 'us'
      ? [
          {
            type: 'container',
            key: 'TA',
            label: 'Assets',
            side: 'left',
            level: 0,
            kind: 'banner',
            totalKind: 'major_total',
            totalLabel: 'Total Assets',
            alwaysVisible: true,
            children: [
              {
                type: 'container',
                key: 'CA',
                label: 'Current Assets',
                side: 'left',
                level: 1,
                kind: 'group',
                totalKind: 'total',
                children: [
                  { type: 'foldable', key: 'BA', label: 'Bank and Cash', side: 'left', level: 2, buckets: ['BANK_CASH'] },
                  { type: 'foldable', key: 'REC', label: 'Accounts Receivable', side: 'left', level: 2, buckets: ['RECEIVABLE'] },
                  { type: 'foldable', key: 'OCAS', label: 'Other Current Assets', side: 'left', level: 2, buckets: ['CURRENT_ASSETS', 'PREPAYMENTS'] },
                ],
              },
              { type: 'foldable', key: 'FA', label: 'Fixed Assets', side: 'left', level: 1, buckets: ['FIXED_ASSETS'] },
              { type: 'foldable', key: 'OA', label: 'Other Assets', side: 'left', level: 1, buckets: ['NON_CURRENT_ASSETS'] },
            ],
          },
          {
            type: 'container',
            key: 'LE',
            label: 'Liabilities & Equity',
            side: 'right',
            level: 0,
            kind: 'banner',
            totalKind: 'major_total',
            totalLabel: 'Total Liabilities & Equity',
            greenOnPositive: false,
            alwaysVisible: true,
            children: [
              {
                type: 'container',
                key: 'LI',
                label: 'Liabilities',
                side: 'right',
                level: 1,
                kind: 'group',
                totalKind: 'total',
                greenOnPositive: false,
                children: [
                  {
                    type: 'container',
                    key: 'CL',
                    label: 'Current Liabilities',
                    side: 'right',
                    level: 2,
                    kind: 'group',
                    totalKind: 'total',
                    greenOnPositive: false,
                    children: [
                      { type: 'foldable', key: 'AP', label: 'Accounts Payable', side: 'right', level: 3, buckets: ['PAYABLES'], greenOnPositive: false },
                      { type: 'foldable', key: 'CC', label: 'Credit Cards', side: 'right', level: 3, buckets: ['CREDIT_CARDS'], greenOnPositive: false },
                      { type: 'foldable', key: 'OCL', label: 'Other Current Liabilities', side: 'right', level: 3, buckets: ['CURRENT_LIABILITIES'], greenOnPositive: false },
                    ],
                  },
                  { type: 'foldable', key: 'LTL', label: 'Long-term Liabilities', side: 'right', level: 2, buckets: ['NON_CURRENT_LIABILITIES'], greenOnPositive: false },
                ],
              },
              {
                type: 'container',
                key: 'EQ',
                label: 'Equity (& Earnings)',
                side: 'right',
                level: 1,
                kind: 'subbanner',
                totalKind: 'total',
                greenOnPositive: true,
                children: [
                  { type: 'foldable', key: 'EQ_ACC', label: 'Equity', side: 'right', level: 2, buckets: ['EQUITY'], greenOnPositive: true },
                  {
                    type: 'container',
                    key: 'UNAFFECTED',
                    label: 'Earnings',
                    side: 'right',
                    level: 2,
                    kind: 'group',
                    totalKind: 'total',
                    greenOnPositive: true,
                    children: [
                      { type: 'leaf', key: 'CURR_YEAR_EARNINGS', label: 'Current Year Unallocated Earnings', side: 'right', level: 3, drillReport: 'profit-loss', amount: currEarn, compareAmount: cmpCurrEarn },
                      { type: 'leaf', key: 'PREV_YEAR_EARNINGS', label: 'Previous Year Earnings', side: 'right', level: 3, amount: prevEarn, compareAmount: cmpPrevEarn },
                    ],
                  },
                ],
              },
            ],
          },
        ]
      : [
          {
            type: 'container',
            key: 'STD_TA',
            label: 'ASSETS',
            side: 'left',
            level: 0,
            kind: 'banner',
            totalKind: 'major_total',
            totalLabel: 'Total ASSETS',
            alwaysVisible: true,
            children: [
              {
                type: 'container',
                key: 'STD_CA',
                label: 'Current Assets',
                side: 'left',
                level: 1,
                kind: 'group',
                totalKind: 'total',
                children: [
                  { type: 'foldable', key: 'STD_BA', label: 'Bank and Cash Accounts', side: 'left', level: 2, buckets: ['BANK_CASH'] },
                  { type: 'foldable', key: 'STD_REC', label: 'Receivables', side: 'left', level: 2, buckets: ['RECEIVABLE'] },
                  { type: 'foldable', key: 'STD_CAS', label: 'Current Assets', side: 'left', level: 2, buckets: ['CURRENT_ASSETS'] },
                  { type: 'foldable', key: 'STD_PRE', label: 'Prepayments', side: 'left', level: 2, buckets: ['PREPAYMENTS'] },
                ],
              },
              { type: 'foldable', key: 'STD_FA', label: 'Plus Fixed Assets', side: 'left', level: 1, buckets: ['FIXED_ASSETS'] },
              { type: 'foldable', key: 'STD_PNCA', label: 'Plus Non-current Assets', side: 'left', level: 1, buckets: ['NON_CURRENT_ASSETS'] },
            ],
          },
          {
            type: 'container',
            key: 'STD_L',
            label: 'LIABILITIES',
            side: 'right',
            level: 0,
            kind: 'banner',
            totalKind: 'major_total',
            totalLabel: 'Total LIABILITIES',
            greenOnPositive: false,
            alwaysVisible: true,
            children: [
              {
                type: 'container',
                key: 'STD_CL',
                label: 'Current Liabilities',
                side: 'right',
                level: 1,
                kind: 'group',
                totalKind: 'total',
                greenOnPositive: false,
                children: [
                  { type: 'foldable', key: 'STD_CL1', label: 'Current Liabilities', side: 'right', level: 2, buckets: ['CURRENT_LIABILITIES', 'CREDIT_CARDS'], greenOnPositive: false },
                  { type: 'foldable', key: 'STD_CL2', label: 'Payables', side: 'right', level: 2, buckets: ['PAYABLES'], greenOnPositive: false },
                ],
              },
              { type: 'foldable', key: 'STD_NL', label: 'Plus Non-current Liabilities', side: 'right', level: 1, buckets: ['NON_CURRENT_LIABILITIES'], greenOnPositive: false },
            ],
          },
          {
            type: 'container',
            key: 'STD_EQ',
            label: 'EQUITY',
            side: 'right',
            level: 0,
            kind: 'banner',
            totalKind: 'major_total',
            totalLabel: 'Total EQUITY',
            greenOnPositive: true,
            alwaysVisible: true,
            children: [
              {
                type: 'container',
                key: 'STD_UNAFFECTED',
                label: 'Unallocated Earnings',
                side: 'right',
                level: 1,
                kind: 'group',
                totalKind: 'total',
                greenOnPositive: true,
                children: [
                  { type: 'leaf', key: 'STD_CURR_EARN', label: 'Current Year Unallocated Earnings', side: 'right', level: 2, drillReport: 'profit-loss', amount: currEarn, compareAmount: cmpCurrEarn },
                  { type: 'leaf', key: 'STD_PREV_EARN', label: 'Previous Years Unallocated Earnings', side: 'right', level: 2, amount: prevEarn, compareAmount: cmpPrevEarn },
                ],
              },
              {
                type: 'container',
                key: 'STD_RE',
                label: 'Retained Earnings',
                side: 'right',
                level: 1,
                kind: 'group',
                totalKind: 'total',
                greenOnPositive: true,
                children: [
                  { type: 'foldable', key: 'STD_CURR_RE', label: 'Current Year Retained Earnings', side: 'right', level: 2, buckets: ['EQUITY'], pick: 'fiscalYear', greenOnPositive: true },
                  { type: 'leaf', key: 'STD_PREV_RE', label: 'Previous Years Retained Earnings', side: 'right', level: 2, amount: prevRetained, compareAmount: cmpPrevRetained },
                ],
              },
            ],
          },
          {
            type: 'leaf',
            key: 'STD_LE',
            label: 'LIABILITIES + EQUITY',
            side: 'right',
            level: 0,
            kind: 'major_total',
            greenOnPositive: false,
            alwaysVisible: true,
            amount: Number(dto.totalLiabilities) + Number(dto.totalEquity),
            compareAmount: hasComp && dto.compareTotals ? Number(dto.compareTotals.totalLiabilities) + Number(dto.compareTotals.totalEquity) : null,
          },
        ];

  const evaluate = (node: TreeNodeSpec): { rows: BalanceSheetTreeRow[]; sum: number; cmpSum: number } => {
    const green = node.greenOnPositive ?? true;
    const growthOf = (a: number, c: number | null) => (hasComp && c !== null ? computeBalanceSheetGrowth(a, c, green) : null);

    if (node.type === 'leaf') {
      const cmp = hasComp ? (node.compareAmount ?? 0) : null;
      if (hideZero && !node.alwaysVisible && bothZero(node.amount, cmp)) return { rows: [], sum: node.amount, cmpSum: cmp ?? 0 };
      return {
        rows: [
          {
            key: node.key,
            label: node.label,
            code: null,
            accountId: null,
            drillReport: node.drillReport,
            side: node.side,
            level: node.level,
            kind: node.kind ?? 'leaf',
            foldable: false,
            unfolded: false,
            amount: node.amount,
            compareAmount: cmp,
            growth: growthOf(node.amount, cmp),
          },
        ],
        sum: node.amount,
        cmpSum: cmp ?? 0,
      };
    }

    if (node.type === 'foldable') {
      const pickAmt = (a: BalanceSheetAccountDto) => Number(node.pick === 'fiscalYear' ? a.fiscalYearAmount : a.amount);
      const pickCmp = (a: BalanceSheetAccountDto) => Number(node.pick === 'fiscalYear' ? (a.compareFiscalYearAmount ?? 0) : (a.compareAmount ?? 0));
      const matching = accounts
        .filter((a) => node.buckets.includes(a.bucket))
        .filter((a) => !bothZero(pickAmt(a), hasComp ? pickCmp(a) : null));
      const sum = matching.reduce((s, a) => s + pickAmt(a), 0);
      const cmpSum = matching.reduce((s, a) => s + pickCmp(a), 0);
      const cmp = hasComp ? cmpSum : null;
      if (hideZero && matching.length === 0 && bothZero(sum, cmp)) return { rows: [], sum, cmpSum };

      const foldable = matching.length > 0;
      const isUnfolded = foldable && (unfoldAll || unfoldedSet.has(node.key));
      if (!isUnfolded) {
        return {
          rows: [
            {
              key: node.key,
              label: node.label,
              code: null,
              accountId: null,
              side: node.side,
              level: node.level,
              kind: 'group',
              foldable,
              unfolded: false,
              amount: sum,
              compareAmount: cmp,
              growth: growthOf(sum, cmp),
            },
          ],
          sum,
          cmpSum,
        };
      }

      const accRows: BalanceSheetTreeRow[] = matching.map((a) => {
        const amt = pickAmt(a);
        const cAmt = hasComp ? pickCmp(a) : null;
        return {
          key: `acc:${node.key}:${a.accountId}`,
          label: a.name,
          code: a.code,
          accountId: a.accountId,
          side: node.side,
          level: node.level + 1,
          kind: 'account',
          foldable: false,
          unfolded: false,
          amount: amt,
          compareAmount: cAmt,
          growth: growthOf(amt, cAmt),
        };
      });
      return {
        rows: [
          {
            key: node.key,
            label: node.label,
            code: null,
            accountId: null,
            side: node.side,
            level: node.level,
            kind: 'group',
            foldable: true,
            unfolded: true,
            amount: null,
            compareAmount: null,
            growth: null,
          },
          ...accRows,
          {
            key: `total:${node.key}`,
            label: `Total ${node.label}`,
            code: null,
            accountId: null,
            side: node.side,
            level: node.level,
            kind: 'total',
            foldable: false,
            unfolded: false,
            amount: sum,
            compareAmount: cmp,
            growth: growthOf(sum, cmp),
          },
        ],
        sum,
        cmpSum,
      };
    }

    const childResults = node.children.map(evaluate);
    const sum = childResults.reduce((s, r) => s + r.sum, 0);
    const cmpSum = childResults.reduce((s, r) => s + r.cmpSum, 0);
    const cmp = hasComp ? cmpSum : null;
    const innerRows = childResults.flatMap((r) => r.rows);
    if (hideZero && !node.alwaysVisible && innerRows.length === 0 && bothZero(sum, cmp)) {
      return { rows: [], sum, cmpSum };
    }
    return {
      rows: [
        {
          key: node.key,
          label: node.label,
          code: null,
          accountId: null,
          side: node.side,
          level: node.level,
          kind: node.kind,
          foldable: false,
          unfolded: false,
          amount: null,
          compareAmount: null,
          growth: null,
        },
        ...innerRows,
        {
          key: `total:${node.key}`,
          label: node.totalLabel ?? `Total ${node.label}`,
          code: null,
          accountId: null,
          side: node.side,
          level: node.totalKind === 'major_total' ? 1 : node.level,
          kind: node.totalKind,
          foldable: false,
          unfolded: false,
          amount: sum,
          compareAmount: cmp,
          growth: growthOf(sum, cmp),
        },
      ],
      sum,
      cmpSum,
    };
  };

  return specs.flatMap((s) => evaluate(s).rows);
}

export interface ProfitLossTreeRow {
  key: string;
  label: string;
  code: string | null;
  accountId: string | null;
  level: number;
  kind: 'group' | 'account' | 'total' | 'major_total';
  foldable: boolean;
  unfolded: boolean;
  amount: number | null;
  compareAmount: number | null;
  growth: BalanceSheetGrowth | null;
  /** 0..100 share relative to total revenue (used for scannable micro-bars and margin pills) */
  revenueSharePct: number | null;
  greenOnPositive: boolean;
}

/** Builds the Odoo 19 Profit and Loss hierarchy ('us' or 'standard' variant) with folding, zero filtering, search, and % growth. */
export function buildProfitLossTree(
  dto: ProfitLossDto,
  opts: {
    variant?: ProfitLossVariant;
    unfolded?: Iterable<string>;
    unfoldAll?: boolean;
    hideZero?: boolean;
    search?: string;
  } = {},
): ProfitLossTreeRow[] {
  const variant = opts.variant ?? 'us';
  const unfoldedSet = new Set(opts.unfolded ?? []);
  const unfoldAll = Boolean(opts.unfoldAll);
  const hideZero = Boolean(opts.hideZero);
  const term = (opts.search ?? '').trim().toLowerCase();
  const hasComp = Boolean(dto.compareFrom && dto.compareTo);
  const nearZero = (v: number | null | undefined) => Math.abs(v ?? 0) < 0.005;
  const bothZero = (a: number, c: number | null) => nearZero(a) && (!hasComp || nearZero(c));

  const fallbackBucket = (line: ReportLineDto, isIncome: boolean): ProfitLossBucket => {
    const g = line.group.toLowerCase();
    if (isIncome) return g.includes('other') ? 'OTHER_INCOME' : 'OPERATING_REVENUE';
    if (g.includes('cost')) return 'COST_OF_SALES';
    if (g.includes('other')) return 'OTHER_EXPENSE';
    return 'OPERATING_EXPENSE';
  };

  const accounts: ProfitLossAccountDto[] =
    dto.accounts ??
    [
      ...dto.income.map((l, i) => ({
        accountId: l.accountId ?? `inc-${i}`,
        code: l.code ?? '',
        name: l.name,
        bucket: fallbackBucket(l, true),
        amount: l.amount,
        compareAmount: l.compareAmount,
      })),
      ...dto.expense.map((l, i) => ({
        accountId: l.accountId ?? `exp-${i}`,
        code: l.code ?? '',
        name: l.name,
        bucket: fallbackBucket(l, false),
        amount: l.amount,
        compareAmount: l.compareAmount,
      })),
    ];

  const sumBucket = (bucket: ProfitLossBucket) => {
    const list = accounts.filter((a) => a.bucket === bucket);
    return {
      cur: list.reduce((s, a) => s + Number(a.amount), 0),
      cmp: hasComp ? list.reduce((s, a) => s + Number(a.compareAmount ?? 0), 0) : null,
      list,
    };
  };

  const rev = sumBucket('OPERATING_REVENUE');
  const cos = sumBucket('COST_OF_SALES');
  const opex = sumBucket('OPERATING_EXPENSE');
  const othInc = sumBucket('OTHER_INCOME');
  const othExp = sumBucket('OTHER_EXPENSE');

  const baseRevenue = Math.abs(rev.cur) >= 0.005 ? Math.abs(rev.cur) : null;
  const shareOf = (val: number | null) =>
    val === null || baseRevenue === null ? null : Math.round((val / baseRevenue) * 1000) / 10;

  const out: ProfitLossTreeRow[] = [];

  const pushBucket = (key: string, label: string, bucket: ReturnType<typeof sumBucket>, greenOnPositive: boolean) => {
    const nonZero = bucket.list.filter((a) => !bothZero(Number(a.amount), hasComp ? Number(a.compareAmount ?? 0) : null));
    const filtered = term ? nonZero.filter((a) => `${a.code} ${a.name}`.toLowerCase().includes(term)) : nonZero;
    if (term && filtered.length === 0 && !label.toLowerCase().includes(term)) return;
    if (hideZero && nonZero.length === 0 && bothZero(bucket.cur, bucket.cmp)) return;

    const foldable = filtered.length > 0;
    const isUnfolded = foldable && (unfoldAll || Boolean(term) || unfoldedSet.has(key));
    const growth = hasComp && bucket.cmp !== null ? computeBalanceSheetGrowth(bucket.cur, bucket.cmp, greenOnPositive) : null;

    if (!isUnfolded) {
      out.push({
        key,
        label,
        code: null,
        accountId: null,
        level: 0,
        kind: 'group',
        foldable,
        unfolded: false,
        amount: bucket.cur,
        compareAmount: bucket.cmp,
        growth,
        revenueSharePct: shareOf(Math.abs(bucket.cur)),
        greenOnPositive,
      });
      return;
    }

    out.push({
      key,
      label,
      code: null,
      accountId: null,
      level: 0,
      kind: 'group',
      foldable: true,
      unfolded: true,
      amount: null,
      compareAmount: null,
      growth: null,
      revenueSharePct: null,
      greenOnPositive,
    });

    for (const a of filtered) {
      const amt = Number(a.amount);
      const cmp = hasComp ? Number(a.compareAmount ?? 0) : null;
      out.push({
        key: `acc:${key}:${a.accountId}`,
        label: a.name,
        code: a.code || null,
        accountId: a.accountId,
        level: 1,
        kind: 'account',
        foldable: false,
        unfolded: false,
        amount: amt,
        compareAmount: cmp,
        growth: hasComp && cmp !== null ? computeBalanceSheetGrowth(amt, cmp, greenOnPositive) : null,
        revenueSharePct: shareOf(Math.abs(amt)),
        greenOnPositive,
      });
    }

    out.push({
      key: `total:${key}`,
      label: `Total ${label}`,
      code: null,
      accountId: null,
      level: 0,
      kind: 'total',
      foldable: false,
      unfolded: false,
      amount: bucket.cur,
      compareAmount: bucket.cmp,
      growth,
      revenueSharePct: shareOf(Math.abs(bucket.cur)),
      greenOnPositive,
    });
  };

  const pushMajor = (key: string, label: string, cur: number, cmp: number | null, alwaysVisible = true) => {
    if (!alwaysVisible && hideZero && bothZero(cur, cmp)) return;
    out.push({
      key,
      label,
      code: null,
      accountId: null,
      level: 0,
      kind: 'major_total',
      foldable: false,
      unfolded: false,
      amount: cur,
      compareAmount: cmp,
      growth: hasComp && cmp !== null ? computeBalanceSheetGrowth(cur, cmp, true) : null,
      revenueSharePct: shareOf(cur),
      greenOnPositive: true,
    });
  };

  const grossCur = rev.cur - cos.cur;
  const grossCmp = hasComp ? (rev.cmp ?? 0) - (cos.cmp ?? 0) : null;
  const opIncCur = grossCur - opex.cur;
  const opIncCmp = hasComp ? (grossCmp ?? 0) - (opex.cmp ?? 0) : null;
  const netOthCur = othInc.cur - othExp.cur;
  const netOthCmp = hasComp ? (othInc.cmp ?? 0) - (othExp.cmp ?? 0) : null;
  const netCur = opIncCur + netOthCur;
  const netCmp = hasComp ? (opIncCmp ?? 0) + (netOthCmp ?? 0) : null;

  if (variant === 'us') {
    pushBucket('INC', 'Income', rev, true);
    pushBucket('COS', 'Cost of Sales', cos, false);
    pushMajor('GROSS_PROFIT', 'Gross Profit', grossCur, grossCmp);
    pushBucket('EXP', 'Expense', opex, false);
    pushMajor('NET_OP_INC', 'Net Operating Income', opIncCur, opIncCmp);
    pushBucket('OINC', 'Other Income', othInc, true);
    pushBucket('OEXP', 'Other Expense', othExp, false);
    pushMajor('NET_OTH_INC', 'Net Other Income', netOthCur, netOthCmp, !hideZero);
    pushMajor('NET_INC', 'Net Income', netCur, netCmp);
  } else {
    pushBucket('STD_REV', 'Revenue', rev, true);
    pushBucket('STD_COS', 'Less Costs of Revenue', cos, false);
    pushMajor('STD_GROSS', 'Gross Profit', grossCur, grossCmp);
    pushBucket('STD_OPEX', 'Less Operating Expenses', opex, false);
    pushMajor('STD_OPINC', 'Operating Income (or Loss)', opIncCur, opIncCmp);
    pushBucket('STD_OINC', 'Plus Other Income', othInc, true);
    pushBucket('STD_OEXP', 'Less Other Expenses', othExp, false);
    pushMajor('STD_NET', 'Net Profit', netCur, netCmp);
  }

  return out;
}

export interface AccountingOverviewDto {
  cashAndBank: string;
  receivable: string;
  payable: string;
  monthIncome: string;
  monthExpense: string;
  draftEntries: number;
  unreconciledStatementLines: number;
  billsNeedingReview: number;
  lockedPeriods: number;
  ledgerBalanced: boolean;
}

export interface AccountingPeriodDto {
  id: string;
  name: string;
  startDate: string;
  endDate: string;
  status: AccountingPeriodStatus;
  lockedAt: string | null;
  lockedByName: string | null;
  entryCount: number;
}

export interface CreatePeriodPayload {
  name: string;
  startDate: string;
  endDate: string;
}

export interface StatementLineDto {
  id: string;
  journalId: string;
  journalCode: string;
  transactionDate: string;
  description: string;
  reference: string | null;
  externalId: string | null;
  amount: string;
  reconciledAmount: string;
  remaining: string;
  status: StatementLineStatus;
  matches: Array<{ id: string; entryNumber: string; amount: string; status: 'ACTIVE' | 'REVERSED'; createdAt: string }>;
}

export interface CreateStatementLinesPayload {
  journalId: string;
  lines: Array<{ transactionDate: string; description: string; reference?: string | null; externalId?: string | null; amount: number }>;
}

export interface CreateStatementLinesResult {
  created: StatementLineDto[];
  possibleDuplicates: string[];
}

export type BankCsvPreset = 'AUTO' | 'BCA' | 'MANDIRI' | 'BRI' | 'GENERIC';

export interface ParsedBankCsvLineDto {
  transactionDate: string;
  description: string;
  reference: string | null;
  externalId: string | null;
  amount: number;
}

export interface ImportBankCsvPayload {
  journalId: string;
  csvText: string;
  preset?: BankCsvPreset;
  yearHint?: number;
  dryRun?: boolean;
}

export interface ImportBankCsvResult {
  detectedPreset: BankCsvPreset;
  parsedLines: ParsedBankCsvLineDto[];
  created: StatementLineDto[];
  possibleDuplicates: string[];
  /** Lines of the file that were already recorded and were not imported again */
  skippedDuplicates: number;
}

export interface ReconciliationCandidateDto {
  entryLineId: string;
  entryId: string;
  entryNumber: string;
  date: string;
  reference: string;
  label: string;
  partnerName: string | null;
  /** Signed bank movement: debit − credit on the bank account. */
  amount: string;
  remaining: string;
  isExactMatch: boolean;
}

export interface CreateMatchPayload {
  statementLineId: string;
  entryLineId: string;
  amount: number;
}

export interface BillMatchPolicyDto {
  quantityTolerancePercent: string;
  priceTolerancePercent: string;
  blockPosting: boolean;
  requirePurchaseOrder: boolean;
}

export interface BillMatchLineDto {
  invoiceLineId: string;
  productName: string;
  purchaseOrderLineId: string | null;
  uomName: string | null;
  orderedQuantity: string | null;
  receivedQuantity: string | null;
  billedOtherQuantity: string;
  billQuantity: string;
  purchasePrice: string | null;
  billPrice: string;
  classification: BillMatchClass;
  reasons: string[];
  blocking: boolean;
  approved: boolean;
  approval: { reason: string; approvedByName: string | null; createdAt: string } | null;
}

export interface BillMatchDto {
  invoiceId: string;
  documentNumber: string | null;
  status: string;
  vendorName: string;
  purchaseOrderId: string | null;
  purchaseOrderNumber: string | null;
  overall: BillMatchClass;
  /** Lines still blocking posting under the current policy (unapproved). */
  blockingCount: number;
  lines: BillMatchLineDto[];
}

export interface ApproveMatchPayload {
  invoiceLineId: string;
  reason: string;
}

export interface PurchaseOrderMatchDto {
  purchaseOrderId: string;
  status: 'NOT_BILLED' | 'PARTIAL' | 'MATCHED' | 'NEEDS_REVIEW';
  bills: Array<{ invoiceId: string; documentNumber: string | null; overall: BillMatchClass }>;
  lines: Array<{ purchaseOrderLineId: string; productName: string; ordered: string; received: string | null; billed: string }>;
}

export type CashFlowSectionKey = 'operating' | 'investing' | 'financing' | 'unclassified';

export type CashFlowLineKey =
  | 'advance_customers'
  | 'received_operating'
  | 'advance_suppliers'
  | 'paid_operating'
  | 'investing_in'
  | 'investing_out'
  | 'financing_in'
  | 'financing_out'
  | 'unclassified_in'
  | 'unclassified_out';

export interface CashFlowAccountLineDto {
  accountId: string | null;
  code: string | null;
  name: string;
  /** Cash in positive, cash out negative */
  amount: string;
}

export interface CashFlowLineDto {
  key: CashFlowLineKey;
  label: string;
  amount: string;
  accounts: CashFlowAccountLineDto[];
}

export interface CashFlowSectionDto {
  key: CashFlowSectionKey;
  label: string;
  amount: string;
  lines: CashFlowLineDto[];
}

export interface CashFlowMonthDto {
  /** YYYY-MM */
  month: string;
  inflow: string;
  outflow: string;
  net: string;
  closingBalance: string;
}

export interface CashFlowReportDto {
  dateFrom: string;
  dateTo: string;
  journalIds: string[];
  liquidityAccounts: Array<{ id: string; code: string; name: string }>;
  openingBalance: string;
  netIncrease: string;
  closingBalance: string;
  /** closing - opening - net increase; shown only when not zero (Odoo "Unexplained Difference") */
  unexplainedDifference: string;
  sections: CashFlowSectionDto[];
  months: CashFlowMonthDto[];
  /** Cash and equivalents divided by current liabilities at the end date; null without liabilities */
  cashRatio: { cash: string; currentLiabilities: string; ratio: string | null };
  currencySymbol?: string;
  unpostedEntriesCount?: number;
}

export interface ReconcileModelLineDto {
  id: string;
  sequence: number;
  accountId: string;
  accountCode: string;
  accountName: string;
  label: string | null;
  amountType: 'PERCENTAGE' | 'FIXED';
  /** A percentage of what is left on the statement line, or a fixed amount */
  amount: string;
}

/** A recipe for the entry that settles a bank statement line nothing else explains (bank charges, interest, rounding) */
export interface ReconcileModelDto {
  id: string;
  name: string;
  isActive: boolean;
  journalId: string | null;
  journalCode: string | null;
  lines: ReconcileModelLineDto[];
}

export interface ReconcileModelLinePayload {
  accountId: string;
  label?: string | null;
  amountType: 'PERCENTAGE' | 'FIXED';
  amount: number;
}

export interface CreateReconcileModelPayload {
  name: string;
  journalId?: string | null;
  lines: ReconcileModelLinePayload[];
}

export interface UpdateReconcileModelPayload {
  name?: string;
  isActive?: boolean;
  journalId?: string | null;
  lines?: ReconcileModelLinePayload[];
}

/** Lock dates of the company (Odoo 19): nothing is posted on or before them. Dates are YYYY-MM-DD, null = not set. */
export interface LockDatesDto {
  /** No entry of any journal */
  fiscalLockDate: string | null;
  /** No entry that carries tax */
  taxLockDate: string | null;
  /** No entry of a sales journal */
  saleLockDate: string | null;
  /** No entry of a purchase journal */
  purchaseLockDate: string | null;
  /** Nothing, for everyone; it can only move forward */
  hardLockDate: string | null;
}

export type UpdateLockDatesPayload = Partial<LockDatesDto>;

/** What the automatic matching of a bank journal did: lines it matched, and the ones it left to a person */
export interface AutoMatchResult {
  checked: number;
  matched: number;
  /** More than one journal item fits the line */
  ambiguous: number;
  /** No journal item fits the line */
  notFound: number;
}
// Invoicing reporting: tax report, invoice analysis, executive summary

export type TaxReportGrouping = 'generic' | 'tax_account' | 'account_tax';

export interface TaxReportAccountBreakdownDto {
  accountId: string | null;
  code: string;
  name: string;
  base: string;
  tax: string;
  compareBase: string | null;
  compareTax: string | null;
}

export interface TaxReportRowDto {
  key: string;
  label: string;
  /** Tax base (DPP); credit notes count negative */
  base: string;
  tax: string;
  rate?: string | null;
  documentCount?: number;
  compareBase?: string | null;
  compareTax?: string | null;
  accounts?: TaxReportAccountBreakdownDto[];
}

export interface TaxReportSectionDto {
  key: 'SALES' | 'PURCHASES' | 'WITHHOLDING_SALES' | 'WITHHOLDING_PURCHASES';
  label: string;
  rows: TaxReportRowDto[];
  totalBase: string;
  totalTax: string;
  compareTotalBase?: string | null;
  compareTotalTax?: string | null;
}

export interface TaxReportDto {
  dateFrom: string;
  dateTo: string;
  sections: TaxReportSectionDto[];
  /** Output VAT minus input VAT: positive is payable */
  netVat: string;
  compareFrom?: string | null;
  compareTo?: string | null;
  compareNetVat?: string | null;
  netWithholding?: string;
  compareNetWithholding?: string | null;
  currencySymbol?: string;
  unpostedEntriesCount?: number;
}

export type InvoiceAnalysisGroup = 'PARTNER' | 'PRODUCT' | 'CATEGORY' | 'SALESPERSON' | 'STATUS' | 'JOURNAL';
export type InvoiceAnalysisMeasure =
  | 'untaxed'
  | 'total'
  | 'quantity'
  | 'averagePrice'
  | 'margin'
  | 'inventoryValue'
  | 'count';
export type InvoiceAnalysisStatusFilter = 'POSTED' | 'DRAFT' | 'ALL';
export type InvoiceAnalysisDocKind = 'ALL' | 'INVOICE' | 'CREDIT_NOTE';

export interface InvoiceAnalysisRowDto {
  key: string;
  label: string;
  /** YYYY-MM */
  month: string;
  untaxed: number;
  total: number;
  quantity: number;
  margin?: number;
  inventoryValue?: number;
  averagePrice?: number;
  count?: number;
}

export interface InvoiceAnalysisDto {
  dateFrom: string;
  dateTo: string;
  side: 'CUSTOMER' | 'VENDOR';
  groupBy: InvoiceAnalysisGroup;
  rows: InvoiceAnalysisRowDto[];
  statusFilter?: InvoiceAnalysisStatusFilter;
  docKind?: InvoiceAnalysisDocKind;
  currencySymbol?: string;
}

export interface ExecutiveSummaryRowDto {
  key: string;
  label: string;
  unit: 'money' | 'percent' | 'days' | 'ratio';
  /** null when the figure cannot be computed (division by zero) */
  value: string | null;
  previous: string | null;
  formulaHint?: string;
  greenOnPositive?: boolean;
  drillTarget?: 'cash-flow' | 'profit-loss' | 'balance-sheet' | 'aged-receivable' | 'aged-payable';
}

export interface ExecutiveSummaryDto {
  dateFrom: string;
  dateTo: string;
  compareFrom: string;
  compareTo: string;
  sections: Array<{ label: string; rows: ExecutiveSummaryRowDto[] }>;
  currencySymbol?: string;
  unpostedEntriesCount?: number;
}
