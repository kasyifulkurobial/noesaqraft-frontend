<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue';
import type {
  InvoiceDocumentType,
  InvoicingJournalBalancePointDto,
  InvoicingJournalCardDto,
  InvoicingJournalDueBucketDto,
  InvoicingUrgentDocumentDto,
  PaymentListItemDto,
} from '@nusa-erp/core-manifest';
import DataTable, { type DataTableColumn } from '@/components/common/DataTable.vue';
import EmptyState from '@/components/common/EmptyState.vue';
import LoadingState from '@/components/common/LoadingState.vue';
import PageHeader from '@/components/common/PageHeader.vue';
import { useRequest } from '@/composables/useRequest';
import { useRouteTab } from '@/composables/useRouteTab';
import { invoicingApi } from '@/features/invoicing/api/invoicing.service';
import { useInvoicingNavigation } from '@/features/invoicing/composables/useInvoicingNavigation';
import { DOCUMENT_META, formatDate, formatIdr } from '@/features/invoicing/invoicing.meta';
import { documentFileError, pickDocumentFile, setPendingUpload } from '@/features/invoicing/pending-upload';
import { useAuthStore } from '@/stores/auth';

type JournalFilter = 'all' | 'pinned' | 'sales' | 'purchases' | 'liquidity' | 'credit' | 'misc';
type BottomTab = 'urgent' | 'payments';

const ACCENT_SWATCHES = [
  { id: 'azure', hex: '#1664C0', label: 'Azure' },
  { id: 'teal', hex: '#0F766E', label: 'Teal' },
  { id: 'forest', hex: '#1B7048', label: 'Forest' },
  { id: 'amber', hex: '#B45309', label: 'Amber' },
  { id: 'navy', hex: '#1E3A8A', label: 'Navy' },
  { id: 'slate', hex: '#475569', label: 'Slate' },
] as const;

const DEFAULT_TYPE_ACCENT: Record<InvoicingJournalCardDto['type'], string> = {
  SALES: '#1664C0',
  PURCHASE: '#0F766E',
  BANK: '#1E3A8A',
  CASH: '#1B7048',
  CREDIT: '#B45309',
  GENERAL: '#475569',
};

const TYPE_LABELS: Record<InvoicingJournalCardDto['type'], string> = {
  SALES: 'Sales',
  PURCHASE: 'Purchases',
  BANK: 'Bank',
  CASH: 'Cash',
  CREDIT: 'Credit Card',
  GENERAL: 'Miscellaneous',
};

const TYPE_ICONS: Record<InvoicingJournalCardDto['type'], string> = {
  SALES: 'mdi-receipt-text-outline',
  PURCHASE: 'mdi-file-document-arrow-right-outline',
  BANK: 'mdi-bank-outline',
  CASH: 'mdi-cash-multiple',
  CREDIT: 'mdi-credit-card-outline',
  GENERAL: 'mdi-notebook-outline',
};

const ID_BANKS = ['BCA', 'Mandiri', 'BRI', 'BNI', 'CSV Statement'] as const;

const auth = useAuthStore();
const nav = useInvoicingNavigation();
const openRoute = useRouteTab();

const canCreate = computed(() => auth.hasPermission('invoicing.create'));
const canManage = computed(() => auth.hasPermission('invoicing.manage'));
const canRegisterPayment = computed(() => auth.hasPermission('invoicing.payments.register'));
const canReadPayments = computed(() => auth.hasPermission('invoicing.payments.read'));
const canReadReports = computed(
  () => auth.hasPermission('invoicing.reports.read') || auth.hasPermission('accounting.reports.read'),
);
const canReadAccounting = computed(() => auth.hasPermission('accounting.read'));
const canReconcile = computed(() => auth.hasPermission('accounting.reconcile'));

const overview = useRequest(() => invoicingApi.getOverview());
onMounted(() => {
  loadPreferences();
  void overview.run();
});

const data = computed(() => overview.data.value);
const accountingOn = computed(() => Boolean(data.value?.accountingEnabled) && canReadAccounting.value);

const activeFilter = ref<JournalFilter>('all');
const search = ref('');
const compactIdle = ref(true);
const bottomTab = ref<BottomTab>('payments');
const uploadError = ref<string | null>(null);
const dragOverJournalId = ref<string | null>(null);

// Per-user journal pins & stripe colors persisted safely in localStorage
const pinnedIds = ref<string[]>([]);
const customAccents = ref<Record<string, string>>({});
const hoveredBar = ref<{ journalId: string; idx: number } | null>(null);
const hoveredSpark = ref<{ journalId: string; idx: number } | null>(null);

const storageKey = computed(() => `nusa:inv-dash:${auth.activeCompanyId || 'default'}`);
watch(
  () => auth.activeCompanyId,
  () => {
    loadPreferences();
    void overview.run();
  },
);

function loadPreferences() {
  try {
    const raw = localStorage.getItem(storageKey.value);
    if (!raw) return;
    const parsed = JSON.parse(raw) as { pinned?: unknown; accents?: unknown; compactIdle?: unknown };
    if (Array.isArray(parsed.pinned)) pinnedIds.value = parsed.pinned.filter((x): x is string => typeof x === 'string');
    if (parsed.accents && typeof parsed.accents === 'object') {
      customAccents.value = parsed.accents as Record<string, string>;
    }
    if (typeof parsed.compactIdle === 'boolean') compactIdle.value = parsed.compactIdle;
  } catch {
    // Ignore storage parse failures
  }
}

function savePreferences() {
  try {
    localStorage.setItem(
      storageKey.value,
      JSON.stringify({
        pinned: pinnedIds.value,
        accents: customAccents.value,
        compactIdle: compactIdle.value,
      }),
    );
  } catch {
    // Ignore quota errors
  }
}

function isPinned(id: string): boolean {
  return pinnedIds.value.includes(id);
}

function togglePin(id: string) {
  const idx = pinnedIds.value.indexOf(id);
  if (idx >= 0) pinnedIds.value.splice(idx, 1);
  else pinnedIds.value.push(id);
  savePreferences();
}

function accentOf(j: InvoicingJournalCardDto): string {
  return customAccents.value[j.id] || DEFAULT_TYPE_ACCENT[j.type];
}

function setAccent(journalId: string, hex: string) {
  customAccents.value = { ...customAccents.value, [journalId]: hex };
  savePreferences();
}

function toggleCompactIdle() {
  compactIdle.value = !compactIdle.value;
  savePreferences();
}

const allJournals = computed<InvoicingJournalCardDto[]>(() => {
  const list = data.value?.journals ?? [];
  return [...list].sort((a, b) => Number(isPinned(b.id)) - Number(isPinned(a.id)));
});

const facetCounts = computed(() => {
  const js = allJournals.value;
  return {
    all: js.length,
    pinned: js.filter((j) => isPinned(j.id)).length,
    sales: js.filter((j) => j.type === 'SALES').length,
    purchases: js.filter((j) => j.type === 'PURCHASE').length,
    liquidity: js.filter((j) => j.type === 'BANK' || j.type === 'CASH').length,
    credit: js.filter((j) => j.type === 'CREDIT').length,
    misc: js.filter((j) => j.type === 'GENERAL').length,
  };
});

const FACETS = computed(() => [
  { id: 'all' as const, label: 'All Journals', count: facetCounts.value.all },
  ...(facetCounts.value.pinned > 0 ? [{ id: 'pinned' as const, label: 'Favorites', count: facetCounts.value.pinned }] : []),
  { id: 'sales' as const, label: 'Sales', count: facetCounts.value.sales },
  { id: 'purchases' as const, label: 'Purchases', count: facetCounts.value.purchases },
  { id: 'liquidity' as const, label: 'Bank & Cash', count: facetCounts.value.liquidity },
  ...(facetCounts.value.credit > 0 ? [{ id: 'credit' as const, label: 'Credit Card', count: facetCounts.value.credit }] : []),
  { id: 'misc' as const, label: 'Miscellaneous', count: facetCounts.value.misc },
]);

const filteredJournals = computed(() => {
  const term = search.value.trim().toLowerCase();
  return allJournals.value.filter((j) => {
    if (activeFilter.value === 'pinned' && !isPinned(j.id)) return false;
    if (activeFilter.value === 'sales' && j.type !== 'SALES') return false;
    if (activeFilter.value === 'purchases' && j.type !== 'PURCHASE') return false;
    if (activeFilter.value === 'liquidity' && j.type !== 'BANK' && j.type !== 'CASH') return false;
    if (activeFilter.value === 'credit' && j.type !== 'CREDIT') return false;
    if (activeFilter.value === 'misc' && j.type !== 'GENERAL') return false;
    if (!term) return true;
    return `${j.name} ${j.code} ${j.defaultAccountCode ?? ''} ${j.defaultAccountName ?? ''} ${j.bankAccountNumber ?? ''}`
      .toLowerCase()
      .includes(term);
  });
});

function isIdleGeneral(j: InvoicingJournalCardDto): boolean {
  return (
    j.type === 'GENERAL' &&
    j.draftEntriesCount === 0 &&
    j.entriesCount30d === 0 &&
    !isPinned(j.id) &&
    activeFilter.value !== 'misc' &&
    !search.value.trim()
  );
}

const primaryCards = computed(() =>
  compactIdle.value ? filteredJournals.value.filter((j) => !isIdleGeneral(j)) : filteredJournals.value,
);
const idleCards = computed(() =>
  compactIdle.value ? filteredJournals.value.filter((j) => isIdleGeneral(j)) : [],
);

// Working-Capital Pulse Tiles
const pulseTiles = computed(() => {
  const d = data.value;
  if (!d) return [];
  const liq = d.liquidityTotal ?? '0.00';
  const forecast = d.netCashForecast30d ?? '0.00';
  const efk = d.efakturPendingCount ?? 0;
  const wht = d.unsettledWithholdingCount ?? 0;
  return [
    {
      key: 'liquidity',
      label: 'Bank & Cash liquidity',
      value: formatIdr(liq),
      hint: `${facetCounts.value.liquidity} active liquidity journal(s)`,
      alert: Number(liq) < 0,
      onClick: () =>
        accountingOn.value
          ? openRoute('/accounting/bank', 'Bank Statements')
          : canReadPayments.value
            ? openRoute('/invoicing/payments', 'Payments')
            : undefined,
    },
    {
      key: 'ar',
      label: 'Receivables unpaid',
      value: formatIdr(d.receivableDue),
      hint:
        Number(d.receivableOverdue) > 0
          ? `${d.unpaidCustomerInvoices} open · ${formatIdr(d.receivableOverdue)} overdue`
          : `${d.unpaidCustomerInvoices} open customer invoice(s)`,
      alert: Number(d.receivableOverdue) > 0,
      onClick: () => openRoute('/invoicing/customer-invoices?due=OPEN', 'Customer Invoices'),
    },
    {
      key: 'ap',
      label: 'Payables unpaid',
      value: formatIdr(d.payableDue),
      hint:
        Number(d.payableOverdue) > 0
          ? `${d.unpaidVendorBills} open · ${formatIdr(d.payableOverdue)} overdue`
          : `${d.unpaidVendorBills} open vendor bill(s)`,
      alert: Number(d.payableOverdue) > 0,
      onClick: () => openRoute('/invoicing/vendor-bills?due=OPEN', 'Vendor Bills'),
    },
    {
      key: 'forecast',
      label: 'Net cash forecast',
      value: formatIdr(forecast),
      hint: 'Liquidity + open receivables − payables',
      alert: Number(forecast) < 0,
      onClick: () =>
        canReadReports.value
          ? openRoute('/invoicing/reports/executive-summary', 'Executive Summary')
          : openRoute('/invoicing/customer-invoices', 'Customer Invoices'),
    },
    {
      key: 'fiscal',
      label: 'Indonesian fiscal status',
      value: efk + wht === 0 ? 'All clear' : `${efk + wht} pending`,
      hint: `${efk} e-Faktur NSFP · ${wht} PPh Bukti Potong`,
      alert: false,
      ok: efk + wht === 0,
      onClick: () =>
        wht > 0 && efk === 0
          ? openRoute('/invoicing/bukti-potong', 'Bukti Potong (PPh)')
          : openRoute('/invoicing/efaktur', 'e-Faktur'),
    },
  ];
});

interface ActionChip {
  key: string;
  label: string;
  tone: 'err' | 'warn' | 'info';
  icon: string;
  run: () => void;
}

const actionQueue = computed<ActionChip[]>(() => {
  const d = data.value;
  if (!d) return [];
  const chips: ActionChip[] = [];
  if (Number(d.receivableOverdue) > 0) {
    chips.push({
      key: 'ar-late',
      label: `Overdue receivables: ${formatIdr(d.receivableOverdue)}`,
      tone: 'err',
      icon: 'mdi-alert-circle-outline',
      run: () =>
        canReadReports.value
          ? openRoute('/invoicing/reports/aged-receivable', 'Aged Receivable')
          : openRoute('/invoicing/customer-invoices?due=OVERDUE', 'Overdue Invoices'),
    });
  }
  if (Number(d.payableOverdue) > 0) {
    chips.push({
      key: 'ap-late',
      label: `Overdue bills: ${formatIdr(d.payableOverdue)}`,
      tone: 'err',
      icon: 'mdi-clock-alert-outline',
      run: () =>
        canReadReports.value
          ? openRoute('/invoicing/reports/aged-payable', 'Aged Payable')
          : openRoute('/invoicing/vendor-bills?due=OVERDUE', 'Overdue Bills'),
    });
  }
  if (d.draftCustomerInvoices > 0) {
    chips.push({
      key: 'ar-draft',
      label: `${d.draftCustomerInvoices} draft invoice(s) to validate`,
      tone: 'info',
      icon: 'mdi-file-edit-outline',
      run: () => openRoute('/invoicing/customer-invoices?status=DRAFT', 'Draft Invoices'),
    });
  }
  if (d.draftVendorBills > 0) {
    chips.push({
      key: 'ap-draft',
      label: `${d.draftVendorBills} draft bill(s) to validate`,
      tone: 'info',
      icon: 'mdi-file-document-edit-outline',
      run: () => openRoute('/invoicing/vendor-bills?status=DRAFT', 'Draft Bills'),
    });
  }
  const draftCreditNotes = (d.journals ?? [])
    .filter((j) => j.type === 'SALES')
    .reduce((s, j) => s + (j.creditNoteDraftCount ?? 0), 0);
  if (draftCreditNotes > 0) {
    chips.push({
      key: 'cn-draft',
      label: `${draftCreditNotes} draft credit note(s) to validate`,
      tone: 'info',
      icon: 'mdi-file-undo-outline',
      run: () => openRoute('/invoicing/credit-notes?status=DRAFT', 'Draft Credit Notes'),
    });
  }
  const draftRefunds = (d.journals ?? [])
    .filter((j) => j.type === 'PURCHASE')
    .reduce((s, j) => s + (j.creditNoteDraftCount ?? 0), 0);
  if (draftRefunds > 0) {
    chips.push({
      key: 'rf-draft',
      label: `${draftRefunds} draft refund(s) to validate`,
      tone: 'info',
      icon: 'mdi-file-undo-outline',
      run: () => openRoute('/invoicing/vendor-refunds?status=DRAFT', 'Draft Vendor Refunds'),
    });
  }
  if ((d.totalUnreconciledLines ?? 0) > 0 && accountingOn.value && canReconcile.value) {
    chips.push({
      key: 'recon',
      label: `${d.totalUnreconciledLines} bank line(s) to reconcile`,
      tone: 'warn',
      icon: 'mdi-check-all',
      run: () => openRoute('/accounting/reconciliation', 'Reconciliation'),
    });
  }
  if ((d.efakturPendingCount ?? 0) > 0) {
    chips.push({
      key: 'efaktur',
      label: `${d.efakturPendingCount} invoice(s) missing e-Faktur NSFP`,
      tone: 'warn',
      icon: 'mdi-file-certificate-outline',
      run: () => openRoute('/invoicing/efaktur', 'e-Faktur'),
    });
  }
  if ((d.unsettledWithholdingCount ?? 0) > 0) {
    chips.push({
      key: 'pph',
      label: `${d.unsettledWithholdingCount} PPh certificate(s) awaiting NTPN`,
      tone: 'warn',
      icon: 'mdi-file-percent-outline',
      run: () => openRoute('/invoicing/bukti-potong', 'Bukti Potong (PPh)'),
    });
  }
  return chips;
});

function docListUrl(
  basePath: '/invoicing/customer-invoices' | '/invoicing/credit-notes' | '/invoicing/vendor-bills' | '/invoicing/vendor-refunds',
  j: InvoicingJournalCardDto,
  params: Record<string, string> = {},
): string {
  const qs = new URLSearchParams(params);
  // Only scope by journalId when the company has multiple journals of this type (or a non-default journal)
  const sameTypeCount = j.type === 'SALES' ? facetCounts.value.sales : facetCounts.value.purchases;
  if (!j.isDefaultForType || sameTypeCount > 1) qs.set('journalId', j.id);
  const s = qs.toString();
  return s ? `${basePath}?${s}` : basePath;
}

// Navigation & file upload actions for Journal Cards
function openJournalPrimary(j: InvoicingJournalCardDto) {
  if (j.type === 'SALES') {
    void openRoute(docListUrl('/invoicing/customer-invoices', j), `${j.name} Invoices`);
  } else if (j.type === 'PURCHASE') {
    void openRoute(docListUrl('/invoicing/vendor-bills', j), `${j.name} Bills`);
  } else if (j.type === 'BANK' || j.type === 'CASH' || j.type === 'CREDIT') {
    if (accountingOn.value && j.type !== 'CREDIT') {
      void openRoute(`/accounting/bank?journalId=${j.id}`, `${j.name} Statements`);
    } else if (canReadPayments.value) {
      void openRoute(`/invoicing/payments?journalId=${j.id}`, `${j.name} Payments`);
    }
  } else if (accountingOn.value) {
    void openRoute('/accounting/entries', 'Journal Entries');
  } else if (canReadReports.value) {
    void openRoute('/invoicing/reports/general-ledger', 'General Ledger');
  } else {
    void openRoute(`/invoicing/journals/${j.id}`, j.name);
  }
}

function createDocumentForJournal(type: InvoiceDocumentType, journalId?: string) {
  const qs = new URLSearchParams({ type });
  if (journalId) qs.set('journalId', journalId);
  void openRoute(`/invoicing/invoices/new?${qs}`, `New ${DOCUMENT_META[type].label}`);
}

function startDocumentUpload(type: 'CUSTOMER_INVOICE' | 'VENDOR_BILL', journalId?: string) {
  uploadError.value = null;
  pickDocumentFile((f) => handleChosenFile(f, type, journalId));
}

function handleChosenFile(f: File, type: 'CUSTOMER_INVOICE' | 'VENDOR_BILL', journalId?: string) {
  const err = documentFileError(f);
  if (err) {
    uploadError.value = err;
    return;
  }
  uploadError.value = null;
  setPendingUpload(f);
  createDocumentForJournal(type, journalId);
}

function onCardDragOver(ev: DragEvent, j: InvoicingJournalCardDto) {
  if (!canCreate.value || (j.type !== 'SALES' && j.type !== 'PURCHASE')) return;
  ev.preventDefault();
  dragOverJournalId.value = j.id;
}

function onCardDragLeave(j: InvoicingJournalCardDto) {
  if (dragOverJournalId.value === j.id) dragOverJournalId.value = null;
}

function onCardDrop(ev: DragEvent, j: InvoicingJournalCardDto) {
  dragOverJournalId.value = null;
  if (!canCreate.value || (j.type !== 'SALES' && j.type !== 'PURCHASE')) return;
  ev.preventDefault();
  const f = ev.dataTransfer?.files?.[0];
  if (!f) return;
  handleChosenFile(f, j.type === 'SALES' ? 'CUSTOMER_INVOICE' : 'VENDOR_BILL', j.id);
}

function openDueBucket(j: InvoicingJournalCardDto, b: InvoicingJournalDueBucketDto) {
  const onlyCredits = (b.regularCount ?? 0) === 0 && (b.creditCount ?? 0) > 0;
  const base =
    j.type === 'SALES'
      ? onlyCredits
        ? '/invoicing/credit-notes'
        : '/invoicing/customer-invoices'
      : onlyCredits
        ? '/invoicing/vendor-refunds'
        : '/invoicing/vendor-bills';
  void openRoute(docListUrl(base, j, { due: b.dueFilter }), `${j.name} · ${b.label}`);
}

function openNewPayment(j: InvoicingJournalCardDto, side: 'CUSTOMER' | 'VENDOR') {
  const direction = side === 'CUSTOMER' ? 'INBOUND' : 'OUTBOUND';
  const qs = new URLSearchParams({ side, direction, journalId: j.id });
  void openRoute(`/invoicing/payments/new?${qs}`, side === 'CUSTOMER' ? 'New Customer Payment' : 'New Vendor Payment');
}

// SVG helpers for Sales/Purchases 6-Bar Due Chart & Bank/Cash 30-Day Sparkline
function barHeightPct(buckets: InvoicingJournalDueBucketDto[], b: InvoicingJournalDueBucketDto): number {
  const max = Math.max(1, ...buckets.map((x) => Math.abs(Number(x.amount))));
  const val = Math.abs(Number(b.amount));
  if (val < 0.005) return 0;
  return Math.max(8, Math.round((val / max) * 100));
}

function sparkGeometry(pts: InvoicingJournalBalancePointDto[]) {
  const W = 320;
  const H = 74;
  const padX = 8;
  const padY = 8;
  if (!pts.length) return { line: '', area: '', coords: [] as Array<{ x: number; y: number; pt: InvoicingJournalBalancePointDto }> };
  const vals = pts.map((p) => p.balance);
  const min = Math.min(...vals);
  const max = Math.max(...vals);
  const span = max - min;
  const coords = pts.map((pt, idx) => {
    const x = pts.length === 1 ? W / 2 : padX + (idx / (pts.length - 1)) * (W - padX * 2);
    const norm = span < 1e-6 ? 0.5 : (pt.balance - min) / span;
    const y = padY + (1 - norm) * (H - padY * 2);
    return { x, y, pt };
  });
  const line = coords.map((c, i) => `${i === 0 ? 'M' : 'L'}${c.x.toFixed(1)},${c.y.toFixed(1)}`).join(' ');
  const base = (H - 3).toFixed(1);
  const area = `${line} L${coords[coords.length - 1]!.x.toFixed(1)},${base} L${coords[0]!.x.toFixed(1)},${base} Z`;
  return { line, area, coords };
}

function maskBankAccount(acc: string | null): string {
  if (!acc) return '';
  const clean = acc.trim();
  return clean.length <= 6 ? clean : `•••• ${clean.slice(-4)}`;
}

// Bottom workbench tables
const urgentDocs = computed<InvoicingUrgentDocumentDto[]>(() => data.value?.urgentDocuments ?? []);
const recentPayments = computed<PaymentListItemDto[]>(() => data.value?.recentPayments ?? []);

const paymentColumns: DataTableColumn[] = [
  { key: 'paymentNumber', label: 'Payment', width: '180px' },
  { key: 'paymentDate', label: 'Date', width: '130px' },
  { key: 'partnerName', label: 'Partner' },
  { key: 'journalCode', label: 'Journal', width: '120px' },
  { key: 'amount', label: 'Amount', width: '190px' },
];
</script>

<template>
  <div class="wp-page pa-4 pa-md-6 inv-dash">
    <PageHeader
      title="Invoicing Dashboard"
      subtitle="Journal operations, weekly receivables & payables due timelines, 30-day liquidity balances and Indonesian tax compliance."
    >
      <template #actions>
        <v-btn
          v-if="canCreate"
          color="primary"
          variant="flat"
          prepend-icon="mdi-plus"
          @click="createDocumentForJournal('CUSTOMER_INVOICE')"
        >
          New Invoice
        </v-btn>
        <v-btn
          v-if="canCreate"
          variant="outlined"
          prepend-icon="mdi-upload-outline"
          @click="startDocumentUpload('VENDOR_BILL')"
        >
          Upload Bill
        </v-btn>
        <v-btn
          v-if="canManage"
          variant="outlined"
          prepend-icon="mdi-book-plus-outline"
          @click="openRoute('/invoicing/journals/new', 'New Journal')"
        >
          New Journal
        </v-btn>
        <v-btn
          icon="mdi-refresh"
          variant="text"
          size="small"
          aria-label="Refresh dashboard"
          :loading="overview.loading.value"
          @click="overview.run()"
        />
      </template>
    </PageHeader>

    <v-alert v-if="overview.error.value" type="error" variant="tonal" density="compact" class="mb-4">
      {{ overview.error.value }}
    </v-alert>
    <v-alert
      v-if="uploadError"
      type="warning"
      variant="tonal"
      density="compact"
      closable
      class="mb-4"
      @click:close="uploadError = null"
    >
      {{ uploadError }}
    </v-alert>

    <!-- 1. Full-Width Working-Capital & Fiscal Pulse Strip -->
    <section class="wp-stat-strip inv-pulse mb-3" :aria-busy="overview.loading.value" aria-label="Working capital overview">
      <template v-if="overview.loading.value && !data">
        <div v-for="n in 5" :key="n" class="wp-stat inv-stat-skel" />
      </template>
      <button
        v-for="tile in pulseTiles"
        :key="tile.key"
        type="button"
        class="wp-stat inv-pulse-tile"
        @click="tile.onClick"
      >
        <span class="wp-stat-label">{{ tile.label }}</span>
        <span class="wp-stat-value" :class="{ alert: tile.alert, 'is-ok': tile.ok }">{{ tile.value }}</span>
        <span class="wp-stat-hint">{{ tile.hint }}</span>
      </button>
    </section>

    <!-- 2. Smart Action Queue Strip -->
    <section v-if="data" class="inv-queue-bar mb-4" aria-label="Operational action queue">
      <template v-if="actionQueue.length">
        <span class="inv-queue-title">Needs attention:</span>
        <button
          v-for="item in actionQueue"
          :key="item.key"
          type="button"
          class="inv-q-chip"
          :class="`is-${item.tone}`"
          @click="item.run"
        >
          <v-icon :icon="item.icon" size="14" aria-hidden="true" />
          <span>{{ item.label }}</span>
        </button>
      </template>
      <div v-else class="inv-queue-clean">
        <v-icon icon="mdi-check-circle-outline" size="15" class="mr-1" aria-hidden="true" />
        <span>All invoicing, collection and fiscal queues are up to date.</span>
      </div>
    </section>

    <!-- 3. Odoo 19 Journal Kanban Filter & Search Toolbar -->
    <section class="inv-filter-bar mb-4" aria-label="Journal filters">
      <div class="inv-facets" role="tablist" aria-label="Filter journals by type">
        <button
          v-for="f in FACETS"
          :key="f.id"
          type="button"
          role="tab"
          class="inv-facet-btn"
          :class="{ 'is-active': activeFilter === f.id }"
          :aria-selected="activeFilter === f.id"
          @click="activeFilter = f.id"
        >
          <span>{{ f.label }}</span>
          <span class="inv-facet-count">{{ f.count }}</span>
        </button>
      </div>

      <div class="inv-filter-right">
        <div class="inv-search">
          <v-icon icon="mdi-magnify" size="16" class="inv-search-icon" aria-hidden="true" />
          <input
            v-model="search"
            type="search"
            class="inv-search-input"
            placeholder="Search journal, code or account…"
            aria-label="Search journal, code or account"
          />
          <button v-if="search" type="button" class="inv-search-clear" aria-label="Clear search" @click="search = ''">
            <v-icon icon="mdi-close" size="14" />
          </button>
        </div>

        <button
          v-if="facetCounts.misc > 0"
          type="button"
          class="inv-compact-toggle"
          :class="{ 'is-active': compactIdle }"
          @click="toggleCompactIdle"
        >
          <v-icon :icon="compactIdle ? 'mdi-eye-off-outline' : 'mdi-eye-outline'" size="15" />
          <span>Compact idle</span>
        </button>
      </div>
    </section>

    <LoadingState v-if="overview.loading.value && !data" :rows="6" :columns="3" />

    <!-- 4. Full-Width Odoo 19 Journal Kanban Grid -->
    <template v-else-if="data">
      <EmptyState
        v-if="!filteredJournals.length"
        icon="mdi-book-search-outline"
        title="No matching journals"
        description="Clear your search or switch journal type tabs to view active journals."
      />

      <div v-else class="inv-kanban-grid mb-4">
        <article
          v-for="j in primaryCards"
          :key="j.id"
          class="inv-jcard"
          :class="{ 'is-drop': dragOverJournalId === j.id }"
          :style="{ '--j-accent': accentOf(j) }"
          @dragover="onCardDragOver($event, j)"
          @dragleave="onCardDragLeave(j)"
          @drop="onCardDrop($event, j)"
        >
          <!-- Card Header: Title, Code, Alias/Account & Odoo 19 3-Column Overflow Menu -->
          <header class="inv-jcard-head">
            <div class="inv-jcard-title-wrap">
              <div class="inv-jcard-title-row">
                <v-icon :icon="TYPE_ICONS[j.type]" size="17" class="inv-jcard-type-icon" aria-hidden="true" />
                <button type="button" class="inv-jcard-title" @click="openJournalPrimary(j)">
                  {{ j.name }}
                </button>
                <span class="inv-jcard-code">{{ j.code }}</span>
              </div>

              <div class="inv-jcard-sub">
                <span>{{ TYPE_LABELS[j.type] }}</span>
                <span v-if="j.defaultAccountCode" class="inv-sub-sep">
                  · {{ j.defaultAccountCode }} {{ j.defaultAccountName }}
                </span>
                <span v-if="j.bankAccountNumber" class="inv-sub-sep">
                  · {{ maskBankAccount(j.bankAccountNumber) }}
                </span>
                <span v-if="j.aliasAddress" class="inv-alias-tag" :title="`Email bills to ${j.aliasAddress}`">
                  {{ j.aliasAddress }}
                </span>
              </div>
            </div>

            <div class="inv-jcard-tools">
              <button
                type="button"
                class="inv-tool-btn"
                :class="{ 'is-pinned': isPinned(j.id) }"
                :aria-label="isPinned(j.id) ? `Unpin ${j.name}` : `Pin ${j.name} to favorites`"
                :title="isPinned(j.id) ? 'Remove from favorites' : 'Pin to favorites'"
                @click="togglePin(j.id)"
              >
                <v-icon :icon="isPinned(j.id) ? 'mdi-star' : 'mdi-star-outline'" size="17" />
              </button>

              <!-- Odoo 19 3-Column Kanban Overflow Menu (View | New | Reporting/Reconciliation + Color Picker) -->
              <v-menu :close-on-content-click="true" location="bottom end">
                <template #activator="{ props: menuProps }">
                  <button
                    v-bind="menuProps"
                    type="button"
                    class="inv-tool-btn"
                    :aria-label="`Options for ${j.name}`"
                  >
                    <v-icon icon="mdi-dots-vertical" size="18" />
                  </button>
                </template>

                <v-card class="inv-menu-popover" min-width="340">
                  <!-- SALES / PURCHASE 3-Column Menu -->
                  <div v-if="j.type === 'SALES' || j.type === 'PURCHASE'" class="inv-menu-cols">
                    <div class="inv-menu-col">
                      <div class="inv-menu-heading">View</div>
                      <button
                        type="button"
                        class="inv-menu-link"
                        @click="
                          openRoute(
                            docListUrl(
                              j.type === 'SALES' ? '/invoicing/customer-invoices' : '/invoicing/vendor-bills',
                              j,
                            ),
                            j.type === 'SALES' ? 'Customer Invoices' : 'Vendor Bills',
                          )
                        "
                      >
                        {{ j.type === 'SALES' ? 'Invoices' : 'Bills' }}
                      </button>
                      <button
                        type="button"
                        class="inv-menu-link"
                        @click="
                          openRoute(
                            docListUrl(
                              j.type === 'SALES' ? '/invoicing/credit-notes' : '/invoicing/vendor-refunds',
                              j,
                            ),
                            j.type === 'SALES' ? 'Credit Notes' : 'Vendor Refunds',
                          )
                        "
                      >
                        {{ j.type === 'SALES' ? 'Credit Notes' : 'Refunds' }}
                      </button>
                      <button
                        v-if="canReadReports"
                        type="button"
                        class="inv-menu-link"
                        @click="openRoute('/invoicing/reports/general-ledger', 'General Ledger')"
                      >
                        Journal Items
                      </button>
                    </div>

                    <div v-if="canCreate" class="inv-menu-col">
                      <div class="inv-menu-heading">New</div>
                      <button
                        type="button"
                        class="inv-menu-link"
                        @click="createDocumentForJournal(j.type === 'SALES' ? 'CUSTOMER_INVOICE' : 'VENDOR_BILL', j.id)"
                      >
                        {{ j.type === 'SALES' ? 'Invoice' : 'Bill' }}
                      </button>
                      <button
                        type="button"
                        class="inv-menu-link"
                        @click="
                          createDocumentForJournal(
                            j.type === 'SALES' ? 'CUSTOMER_CREDIT_NOTE' : 'VENDOR_CREDIT_NOTE',
                            j.id,
                          )
                        "
                      >
                        {{ j.type === 'SALES' ? 'Credit Note' : 'Refund' }}
                      </button>
                      <button
                        type="button"
                        class="inv-menu-link"
                        @click="startDocumentUpload(j.type === 'SALES' ? 'CUSTOMER_INVOICE' : 'VENDOR_BILL', j.id)"
                      >
                        {{ j.type === 'SALES' ? 'Upload Invoices' : 'Upload Bills' }}
                      </button>
                    </div>

                    <div v-if="canReadReports" class="inv-menu-col">
                      <div class="inv-menu-heading">Reporting</div>
                      <button
                        type="button"
                        class="inv-menu-link"
                        @click="
                          openRoute(
                            j.type === 'SALES'
                              ? '/invoicing/reports/aged-receivable'
                              : '/invoicing/reports/aged-payable',
                            j.type === 'SALES' ? 'Aged Receivable' : 'Aged Payable',
                          )
                        "
                      >
                        {{ j.type === 'SALES' ? 'Aged Receivables' : 'Aged Payables' }}
                      </button>
                      <button
                        type="button"
                        class="inv-menu-link"
                        @click="openRoute('/invoicing/reports/invoice-analysis', 'Invoices Analysis')"
                      >
                        {{ j.type === 'SALES' ? 'Invoices Analysis' : 'Bills Analysis' }}
                      </button>
                      <button
                        type="button"
                        class="inv-menu-link"
                        @click="openRoute('/invoicing/reports/partner-ledger', 'Partner Ledger')"
                      >
                        Partner Ledger
                      </button>
                    </div>
                  </div>

                  <!-- BANK / CASH / CREDIT 3-Column Menu -->
                  <div v-else-if="j.type === 'BANK' || j.type === 'CASH' || j.type === 'CREDIT'" class="inv-menu-cols">
                    <div class="inv-menu-col">
                      <div class="inv-menu-heading">View</div>
                      <button
                        v-if="accountingOn && j.type !== 'CREDIT'"
                        type="button"
                        class="inv-menu-link"
                        @click="openRoute(`/accounting/bank?journalId=${j.id}`, `${j.name} Statements`)"
                      >
                        Statements
                      </button>
                      <button
                        v-if="canReadPayments"
                        type="button"
                        class="inv-menu-link"
                        @click="openRoute(`/invoicing/payments?journalId=${j.id}`, `${j.name} Payments`)"
                      >
                        Payments
                      </button>
                      <button
                        v-if="canReadPayments && j.type === 'BANK'"
                        type="button"
                        class="inv-menu-link"
                        @click="openRoute('/invoicing/customer-batch-payments', 'Batch Deposits')"
                      >
                        Batch Deposits
                      </button>
                    </div>

                    <div class="inv-menu-col">
                      <div class="inv-menu-heading">New</div>
                      <button
                        v-if="accountingOn && j.type !== 'CREDIT'"
                        type="button"
                        class="inv-menu-link"
                        @click="openRoute(`/accounting/bank?journalId=${j.id}`, 'Import Statement')"
                      >
                        Import Statement
                      </button>
                      <button
                        v-if="canRegisterPayment"
                        type="button"
                        class="inv-menu-link"
                        @click="openNewPayment(j, 'CUSTOMER')"
                      >
                        Customer Payment
                      </button>
                      <button
                        v-if="canRegisterPayment"
                        type="button"
                        class="inv-menu-link"
                        @click="openNewPayment(j, 'VENDOR')"
                      >
                        Vendor Payment
                      </button>
                      <button
                        v-if="canRegisterPayment && j.type === 'BANK'"
                        type="button"
                        class="inv-menu-link"
                        @click="openRoute('/invoicing/batch-payments/new', 'New Batch Payment')"
                      >
                        Batch Deposit
                      </button>
                    </div>

                    <div class="inv-menu-col">
                      <div class="inv-menu-heading">Reconciliation</div>
                      <button
                        v-if="accountingOn && canReconcile"
                        type="button"
                        class="inv-menu-link"
                        @click="openRoute(`/accounting/reconciliation?journalId=${j.id}`, 'Reconciliation')"
                      >
                        Match Lines
                      </button>
                      <button
                        v-if="accountingOn"
                        type="button"
                        class="inv-menu-link"
                        @click="openRoute('/accounting/configuration', 'Reconciliation Models')"
                      >
                        Models
                      </button>
                      <button
                        v-if="canReadReports"
                        type="button"
                        class="inv-menu-link"
                        @click="openRoute('/invoicing/reports/cash-flow', 'Cash Flow Statement')"
                      >
                        Cash Flow
                      </button>
                    </div>
                  </div>

                  <!-- GENERAL (Miscellaneous) Menu -->
                  <div v-else class="inv-menu-cols">
                    <div class="inv-menu-col">
                      <div class="inv-menu-heading">View</div>
                      <button
                        v-if="accountingOn"
                        type="button"
                        class="inv-menu-link"
                        @click="openRoute('/accounting/entries', 'Journal Entries')"
                      >
                        Journal Entries
                      </button>
                      <button
                        v-if="accountingOn"
                        type="button"
                        class="inv-menu-link"
                        @click="openRoute('/accounting/entries?status=DRAFT', 'Draft Entries')"
                      >
                        Entries to Validate
                      </button>
                      <button
                        v-if="canReadReports"
                        type="button"
                        class="inv-menu-link"
                        @click="openRoute('/invoicing/reports/general-ledger', 'General Ledger')"
                      >
                        General Ledger
                      </button>
                    </div>

                    <div class="inv-menu-col">
                      <div class="inv-menu-heading">New &amp; Reports</div>
                      <button
                        v-if="accountingOn"
                        type="button"
                        class="inv-menu-link"
                        @click="openRoute('/accounting/entries/new', 'New Journal Entry')"
                      >
                        Journal Entry
                      </button>
                      <button
                        v-if="canReadReports"
                        type="button"
                        class="inv-menu-link"
                        @click="openRoute('/invoicing/reports/trial-balance', 'Trial Balance')"
                      >
                        Trial Balance
                      </button>
                    </div>
                  </div>

                  <v-divider />

                  <!-- Swatch Picker + Favorite & Configuration Footer -->
                  <div class="inv-menu-swatches" @click.stop>
                    <button
                      v-for="sw in ACCENT_SWATCHES"
                      :key="sw.id"
                      type="button"
                      class="inv-swatch-dot"
                      :class="{ 'is-selected': accentOf(j) === sw.hex }"
                      :style="{ backgroundColor: sw.hex }"
                      :aria-label="`Set ${sw.label} stripe color`"
                      :title="sw.label"
                      @click="setAccent(j.id, sw.hex)"
                    />
                  </div>

                  <v-divider />

                  <div class="inv-menu-foot">
                    <button type="button" class="inv-menu-foot-btn" @click="togglePin(j.id)">
                      <v-icon :icon="isPinned(j.id) ? 'mdi-star' : 'mdi-star-outline'" size="15" />
                      <span>{{ isPinned(j.id) ? 'Remove Favorite' : 'Add to Favorites' }}</span>
                    </button>
                    <button
                      type="button"
                      class="inv-menu-foot-btn"
                      @click="openRoute(`/invoicing/journals/${j.id}`, j.name)"
                    >
                      <v-icon icon="mdi-cog-outline" size="15" />
                      <span>Configuration</span>
                    </button>
                  </div>
                </v-card>
              </v-menu>
            </div>
          </header>

          <!-- A. SALES & PURCHASES BODY + 6-BAR WEEKLY DUE CHART -->
          <template v-if="j.type === 'SALES' || j.type === 'PURCHASE'">
            <div class="inv-jcard-body">
              <div class="inv-jcard-actions">
                <template v-if="j.type === 'SALES'">
                  <v-btn
                    v-if="canCreate"
                    color="primary"
                    variant="flat"
                    size="small"
                    @click="createDocumentForJournal('CUSTOMER_INVOICE', j.id)"
                  >
                    New
                  </v-btn>
                  <v-btn
                    v-if="canCreate"
                    variant="outlined"
                    size="small"
                    prepend-icon="mdi-upload-outline"
                    @click="startDocumentUpload('CUSTOMER_INVOICE', j.id)"
                  >
                    Upload
                  </v-btn>
                </template>
                <template v-else>
                  <v-btn
                    v-if="canCreate"
                    color="primary"
                    variant="flat"
                    size="small"
                    prepend-icon="mdi-upload-outline"
                    @click="startDocumentUpload('VENDOR_BILL', j.id)"
                  >
                    Upload
                  </v-btn>
                  <v-btn
                    v-if="canCreate"
                    variant="outlined"
                    size="small"
                    @click="createDocumentForJournal('VENDOR_BILL', j.id)"
                  >
                    New
                  </v-btn>
                </template>
              </div>

              <div class="inv-jcard-metrics">
                <button
                  v-if="j.draftCount > 0"
                  type="button"
                  class="inv-metric-row"
                  @click="
                    openRoute(
                      docListUrl(j.type === 'SALES' ? '/invoicing/customer-invoices' : '/invoicing/vendor-bills', j, {
                        status: 'DRAFT',
                      }),
                      `${j.name} Drafts`,
                    )
                  "
                >
                  <span class="inv-metric-link">{{ j.draftCount }} To Validate</span>
                  <span class="inv-metric-val">{{ formatIdr(j.draftAmount) }}</span>
                </button>

                <button
                  v-if="(j.creditNoteDraftCount ?? 0) > 0"
                  type="button"
                  class="inv-metric-row"
                  @click="
                    openRoute(
                      docListUrl(j.type === 'SALES' ? '/invoicing/credit-notes' : '/invoicing/vendor-refunds', j, {
                        status: 'DRAFT',
                      }),
                      j.type === 'SALES' ? 'Draft Credit Notes' : 'Draft Vendor Refunds',
                    )
                  "
                >
                  <span class="inv-metric-link">
                    {{ j.creditNoteDraftCount }} {{ j.type === 'SALES' ? 'Credit to Validate' : 'Refund to Validate' }}
                  </span>
                  <span class="inv-metric-val">{{ formatIdr(j.creditNoteDraftAmount) }}</span>
                </button>

                <button
                  type="button"
                  class="inv-metric-row"
                  @click="
                    openRoute(
                      docListUrl(j.type === 'SALES' ? '/invoicing/customer-invoices' : '/invoicing/vendor-bills', j, {
                        due: 'OPEN',
                      }),
                      `${j.name} Open`,
                    )
                  "
                >
                  <span class="inv-metric-link">
                    {{ j.unpaidCount }} {{ j.type === 'SALES' ? 'Unpaid' : 'To Pay' }}
                  </span>
                  <span class="inv-metric-val wp-strong">{{ formatIdr(j.unpaidAmount) }}</span>
                </button>

                <button
                  v-if="j.lateCount > 0 || Number(j.lateAmount) > 0"
                  type="button"
                  class="inv-metric-row is-late"
                  @click="
                    openRoute(
                      docListUrl(j.type === 'SALES' ? '/invoicing/customer-invoices' : '/invoicing/vendor-bills', j, {
                        due: 'OVERDUE',
                      }),
                      `${j.name} Overdue`,
                    )
                  "
                >
                  <span class="inv-metric-link">{{ j.lateCount }} Late</span>
                  <span class="inv-metric-val">{{ formatIdr(j.lateAmount) }}</span>
                </button>

                <button
                  v-if="j.toReviewCount > 0"
                  type="button"
                  class="inv-metric-row"
                  @click="
                    openRoute(
                      docListUrl(j.type === 'SALES' ? '/invoicing/customer-invoices' : '/invoicing/vendor-bills', j, {
                        reviewed: 'false',
                      }),
                      `${j.name} To Review`,
                    )
                  "
                >
                  <span class="inv-metric-link">{{ j.toReviewCount }} To Review</span>
                  <span class="inv-metric-val">{{ formatIdr(j.toReviewAmount) }}</span>
                </button>

                <button
                  v-if="(j.creditNoteToReviewCount ?? 0) > 0"
                  type="button"
                  class="inv-metric-row"
                  @click="
                    openRoute(
                      docListUrl(j.type === 'SALES' ? '/invoicing/credit-notes' : '/invoicing/vendor-refunds', j, {
                        reviewed: 'false',
                      }),
                      j.type === 'SALES' ? 'Credit Notes to Review' : 'Refunds to Review',
                    )
                  "
                >
                  <span class="inv-metric-link">
                    {{ j.creditNoteToReviewCount }} {{ j.type === 'SALES' ? 'Credit to Review' : 'Refund to Review' }}
                  </span>
                  <span class="inv-metric-val">{{ formatIdr(j.creditNoteToReviewAmount) }}</span>
                </button>

                <button
                  v-if="j.creditNoteOpenCount > 0"
                  type="button"
                  class="inv-metric-row"
                  @click="
                    openRoute(
                      docListUrl(j.type === 'SALES' ? '/invoicing/credit-notes' : '/invoicing/vendor-refunds', j, {
                        due: 'OPEN',
                      }),
                      j.type === 'SALES' ? 'Open Credit Notes' : 'Open Vendor Refunds',
                    )
                  "
                >
                  <span class="inv-metric-link">
                    {{ j.creditNoteOpenCount }} {{ j.type === 'SALES' ? 'Open Credit' : 'Open Refund' }}
                  </span>
                  <span class="inv-metric-val">−{{ formatIdr(j.creditNoteOpenAmount) }}</span>
                </button>
              </div>
            </div>

            <!-- Interactive Odoo 19 6-Bar Weekly Due Timeline -->
            <div class="inv-due-chart" @mouseleave="hoveredBar = null">
              <div
                v-if="hoveredBar && hoveredBar.journalId === j.id && j.dueBuckets[hoveredBar.idx]"
                class="inv-mini-tip"
              >
                <strong>{{ j.dueBuckets[hoveredBar.idx]!.label }}</strong>
                <span>
                  Residual: {{ formatIdr(j.dueBuckets[hoveredBar.idx]!.amount) }}
                  ({{ j.dueBuckets[hoveredBar.idx]!.count }} doc{{ j.dueBuckets[hoveredBar.idx]!.count === 1 ? '' : 's' }})
                </span>
              </div>

              <div class="inv-bars-grid" role="group" :aria-label="`${j.name} due schedule`">
                <button
                  v-for="(b, idx) in j.dueBuckets"
                  :key="b.key"
                  type="button"
                  class="inv-bar-col"
                  :aria-label="`${b.label}: ${formatIdr(b.amount)} (${b.count} documents)`"
                  @mouseenter="hoveredBar = { journalId: j.id, idx }"
                  @focus="hoveredBar = { journalId: j.id, idx }"
                  @blur="hoveredBar = null"
                  @click="openDueBucket(j, b)"
                >
                  <span class="inv-bar-well">
                    <span
                      class="inv-bar-fill"
                      :class="`tone-${b.tone}`"
                      :style="{ height: `${barHeightPct(j.dueBuckets, b)}%` }"
                    />
                  </span>
                  <span class="inv-bar-lbl">{{ b.label }}</span>
                </button>
              </div>
            </div>
          </template>

          <!-- B. BANK, CASH & CREDIT CARD BODY + 30-DAY SPARKLINE OR INDONESIAN BANK SETUP -->
          <template v-else-if="j.type === 'BANK' || j.type === 'CASH' || j.type === 'CREDIT'">
            <div class="inv-jcard-body">
              <div class="inv-jcard-actions">
                <v-btn color="primary" variant="flat" size="small" @click="openJournalPrimary(j)">
                  Transactions
                </v-btn>
                <v-btn
                  v-if="j.unreconciledCount > 0 && accountingOn && canReconcile"
                  color="primary"
                  variant="tonal"
                  size="small"
                  @click="openRoute(`/accounting/reconciliation?journalId=${j.id}`, 'Reconciliation')"
                >
                  {{ j.unreconciledCount }} to reconcile
                </v-btn>
                <v-btn
                  v-else-if="j.type === 'BANK' && !j.bankAccountNumber"
                  variant="outlined"
                  size="small"
                  @click="openRoute(`/invoicing/journals/${j.id}`, j.name)"
                >
                  Bank Setup
                </v-btn>
              </div>

              <div class="inv-jcard-metrics">
                <div class="inv-metric-static">
                  <span class="wp-muted">Balance</span>
                  <span class="inv-metric-val wp-strong" :class="{ 'wp-negative': Number(j.glBalance) < 0 }">
                    {{ formatIdr(j.glBalance) }}
                  </span>
                </div>

                <button
                  v-if="j.hasStatements && j.lastStatementBalance !== null"
                  type="button"
                  class="inv-metric-row"
                  @click="openJournalPrimary(j)"
                >
                  <span class="inv-metric-link">Last Statement</span>
                  <span class="inv-metric-val">{{ formatIdr(j.lastStatementBalance) }}</span>
                </button>

                <button
                  v-if="canReadPayments"
                  type="button"
                  class="inv-metric-row"
                  @click="openRoute(`/invoicing/payments?journalId=${j.id}`, `${j.name} Payments`)"
                >
                  <span class="inv-metric-link">
                    Payments (30d)
                    <span v-if="j.inProcessPaymentsCount > 0" class="inv-inline-badge">
                      {{ j.inProcessPaymentsCount }} open
                    </span>
                  </span>
                  <span class="inv-metric-val" :class="{ 'wp-negative': Number(j.paymentsNet30d) < 0 }">
                    {{ formatIdr(j.paymentsNet30d) }}
                  </span>
                </button>
              </div>
            </div>

            <!-- Unconfigured Empty Bank / Credit Card: Indonesian Banking & CSV Statement Quick-Setup -->
            <div v-if="(j.type === 'BANK' || j.type === 'CREDIT') && !j.hasEntries && !j.bankAccountNumber" class="inv-bank-setup">
              <div class="inv-bank-setup-hint">
                Configure bank account details or import statement CSV to match invoices automatically:
              </div>
              <div class="inv-bank-chips">
                <button
                  v-for="bk in ID_BANKS"
                  :key="bk"
                  type="button"
                  class="inv-bank-chip"
                  @click="
                    bk === 'CSV Statement' && accountingOn
                      ? openRoute(`/accounting/bank?journalId=${j.id}`, `${j.name} CSV Import`)
                      : openRoute(`/invoicing/journals/${j.id}`, j.name)
                  "
                >
                  {{ bk }}
                </button>
              </div>
            </div>

            <!-- 30-Day Running Liquidity Area Sparkline -->
            <div v-else class="inv-spark-wrap" @mouseleave="hoveredSpark = null">
              <div
                v-if="hoveredSpark && hoveredSpark.journalId === j.id && j.balanceTrend[hoveredSpark.idx]"
                class="inv-mini-tip"
              >
                <strong>{{ j.balanceTrend[hoveredSpark.idx]!.label }}</strong>
                <span>Balance: {{ formatIdr(String(j.balanceTrend[hoveredSpark.idx]!.balance)) }}</span>
              </div>

              <svg
                viewBox="0 0 320 74"
                class="inv-spark-svg"
                role="img"
                :aria-label="`${j.name} 30-day balance trend`"
              >
                <path :d="sparkGeometry(j.balanceTrend).area" :fill="accentOf(j)" fill-opacity="0.13" />
                <path
                  :d="sparkGeometry(j.balanceTrend).line"
                  fill="none"
                  :stroke="accentOf(j)"
                  stroke-width="2"
                  stroke-linejoin="round"
                />
                <g v-for="(c, idx) in sparkGeometry(j.balanceTrend).coords" :key="c.pt.date">
                  <circle
                    :cx="c.x"
                    :cy="c.y"
                    :r="hoveredSpark?.journalId === j.id && hoveredSpark.idx === idx ? 4 : 2.5"
                    fill="var(--erp-surface)"
                    :stroke="accentOf(j)"
                    stroke-width="1.8"
                  />
                  <rect
                    :x="c.x - 14"
                    y="0"
                    width="28"
                    height="74"
                    fill="transparent"
                    tabindex="0"
                    :aria-label="`${c.pt.label}: ${formatIdr(String(c.pt.balance))}`"
                    @mouseenter="hoveredSpark = { journalId: j.id, idx }"
                    @focus="hoveredSpark = { journalId: j.id, idx }"
                    @blur="hoveredSpark = null"
                  />
                </g>
              </svg>
              <div v-if="j.balanceTrend.length >= 2" class="inv-spark-axis">
                <span>{{ j.balanceTrend[0]!.label }}</span>
                <span>30-day balance</span>
                <span>{{ j.balanceTrend[j.balanceTrend.length - 1]!.label }}</span>
              </div>
            </div>
          </template>

          <!-- C. GENERAL (MISCELLANEOUS) JOURNAL BODY -->
          <template v-else>
            <div class="inv-jcard-body">
              <div class="inv-jcard-actions">
                <v-btn color="primary" variant="flat" size="small" @click="openJournalPrimary(j)">
                  {{ accountingOn ? 'Entries' : 'Ledger' }}
                </v-btn>
                <v-btn
                  v-if="accountingOn"
                  variant="outlined"
                  size="small"
                  @click="openRoute('/accounting/entries/new', 'New Journal Entry')"
                >
                  New Entry
                </v-btn>
              </div>

              <div class="inv-jcard-metrics">
                <button
                  v-if="j.draftEntriesCount > 0 && accountingOn"
                  type="button"
                  class="inv-metric-row"
                  @click="openRoute('/accounting/entries?status=DRAFT', 'Draft Entries')"
                >
                  <span class="inv-metric-link">{{ j.draftEntriesCount }} To Validate</span>
                  <span class="inv-metric-val">Draft</span>
                </button>
                <div class="inv-metric-static">
                  <span class="wp-muted">30-day entries</span>
                  <span class="inv-metric-val wp-strong">{{ j.entriesCount30d }}</span>
                </div>
                <div class="inv-metric-static">
                  <span class="wp-muted">30-day turnover</span>
                  <span class="inv-metric-val">{{ formatIdr(j.postedVolume30d) }}</span>
                </div>
              </div>
            </div>

            <div class="inv-misc-foot">
              <span v-if="j.lastEntryNumber">
                Latest posted: <strong class="wp-code">{{ j.lastEntryNumber }}</strong> ({{ j.lastEntryDate }})
              </span>
              <span v-else class="wp-muted">No posted journal entries yet.</span>
            </div>
          </template>
        </article>
      </div>

      <!-- Compact Idle Miscellaneous Journals Strip -->
      <section v-if="idleCards.length" class="inv-idle-strip mb-6" aria-label="Idle miscellaneous journals">
        <span class="inv-idle-label">Idle system journals:</span>
        <button
          v-for="j in idleCards"
          :key="j.id"
          type="button"
          class="inv-idle-pill"
          @click="openRoute(`/invoicing/journals/${j.id}`, j.name)"
        >
          <span class="wp-strong">{{ j.name }}</span>
          <span class="inv-jcard-code">{{ j.code }}</span>
        </button>
        <button type="button" class="inv-idle-expand" @click="toggleCompactIdle">Show as cards</button>
      </section>

      <!-- 5. Full-Width Bottom Operational Activity Workbench -->
      <section class="inv-activity-section" aria-label="Recent payments and urgent overdue documents">
        <div class="inv-activity-head mb-3">
          <div class="inv-facets" role="tablist">
            <button
              type="button"
              role="tab"
              class="inv-facet-btn"
              :class="{ 'is-active': bottomTab === 'payments' }"
              :aria-selected="bottomTab === 'payments'"
              @click="bottomTab = 'payments'"
            >
              <span>Recent Payments</span>
              <span class="inv-facet-count">{{ recentPayments.length }}</span>
            </button>
            <button
              type="button"
              role="tab"
              class="inv-facet-btn"
              :class="{ 'is-active': bottomTab === 'urgent' }"
              :aria-selected="bottomTab === 'urgent'"
              @click="bottomTab = 'urgent'"
            >
              <span>Urgent Overdue Documents</span>
              <span class="inv-facet-count" :class="{ 'is-err': urgentDocs.length > 0 }">
                {{ urgentDocs.length }}
              </span>
            </button>
          </div>

          <v-btn
            v-if="bottomTab === 'payments' && canReadPayments"
            variant="text"
            size="small"
            color="primary"
            append-icon="mdi-arrow-right"
            @click="openRoute('/invoicing/payments', 'Payments')"
          >
            All payments
          </v-btn>
          <v-btn
            v-else-if="bottomTab === 'urgent' && canReadReports"
            variant="text"
            size="small"
            color="primary"
            append-icon="mdi-arrow-right"
            @click="openRoute('/invoicing/reports/aged-receivable', 'Aged Receivable')"
          >
            Aged Receivable
          </v-btn>
        </div>

        <DataTable
          v-if="bottomTab === 'payments'"
          :columns="paymentColumns"
          :rows="recentPayments"
          :loading="overview.loading.value"
          hide-pagination
          empty-icon="mdi-cash-multiple"
          empty-title="No payments yet"
          empty-description="Payments appear once they are registered on a posted invoice or bill."
          @row-click="(p: PaymentListItemDto) => nav.openPayment(p)"
        >
          <template #cell:paymentNumber="{ item }">
            <span class="wp-strong">{{ item.paymentNumber }}</span>
          </template>
          <template #cell:paymentDate="{ item }">{{ formatDate(item.paymentDate) }}</template>
          <template #cell:journalCode="{ item }">
            <span class="inv-jcard-code">{{ item.journalCode }}</span>
          </template>
          <template #cell:amount="{ item }">
            <span class="wp-num" :class="{ 'wp-negative': item.direction === 'OUTBOUND' }">
              {{ item.direction === 'INBOUND' ? '+' : '−' }} {{ formatIdr(item.amount) }}
            </span>
            <span v-if="item.status === 'CANCELLED'" class="wp-muted"> (cancelled)</span>
          </template>
        </DataTable>

        <div v-else class="wp-table-scroll">
          <EmptyState
            v-if="!urgentDocs.length"
            icon="mdi-check-decagram-outline"
            title="Zero overdue documents"
            description="No posted customer invoices or vendor bills are past their due date."
          />
          <v-table v-else class="wp-table inv-urgent-table">
            <thead>
              <tr>
                <th scope="col">Document</th>
                <th scope="col">Type</th>
                <th scope="col">Journal</th>
                <th scope="col">Partner</th>
                <th scope="col">Due Date</th>
                <th scope="col">Aging</th>
                <th scope="col">Residual Due</th>
              </tr>
            </thead>
            <tbody>
              <tr
                v-for="doc in urgentDocs"
                :key="doc.id"
                class="wp-clickable"
                tabindex="0"
                @click="nav.openInvoice(doc)"
                @keydown.enter.prevent="nav.openInvoice(doc)"
              >
                <td class="wp-strong wp-code">{{ doc.documentNumber || 'Draft' }}</td>
                <td>{{ DOCUMENT_META[doc.documentType].label }}</td>
                <td><span class="inv-jcard-code">{{ doc.journalCode }}</span></td>
                <td>{{ doc.partnerName }}</td>
                <td class="wp-num">{{ doc.dueDate ? formatDate(doc.dueDate) : '—' }}</td>
                <td>
                  <span class="inv-late-pill">{{ doc.daysOverdue }}d late</span>
                </td>
                <td class="wp-num wp-strong wp-negative">{{ formatIdr(doc.amountDue) }}</td>
              </tr>
            </tbody>
          </v-table>
        </div>
      </section>
    </template>
  </div>
</template>

<style scoped>
.inv-dash {
  width: 100%;
}

/* Pulse Strip */
.inv-pulse {
  grid-template-columns: repeat(auto-fit, minmax(210px, 1fr));
}

.inv-pulse-tile {
  text-align: left;
  background: transparent;
  font: inherit;
}

.inv-pulse-tile .wp-stat-value.is-ok {
  color: var(--erp-status-success);
}

.inv-stat-skel {
  min-height: 86px;
}

/* Action Queue Bar */
.inv-queue-bar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  padding: 8px 12px;
  border: 1px solid var(--erp-border);
  border-radius: var(--erp-radius-md);
  background: var(--erp-surface);
}

.inv-queue-title {
  font-size: 12px;
  font-weight: 600;
  color: var(--erp-text-secondary);
  margin-right: 2px;
}

.inv-q-chip {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 3px 9px;
  border: 1px solid transparent;
  border-radius: var(--erp-radius-sm);
  font: inherit;
  font-size: 12px;
  font-weight: 600;
  cursor: pointer;
  font-variant-numeric: tabular-nums;
  transition: opacity 0.14s ease;
}

.inv-q-chip:hover {
  opacity: 0.86;
}

.inv-q-chip.is-err {
  background: var(--erp-status-error-bg);
  color: var(--erp-status-error);
}

.inv-q-chip.is-warn {
  background: var(--erp-status-warning-bg);
  color: var(--erp-status-warning);
}

.inv-q-chip.is-info {
  background: var(--erp-primary-soft);
  color: var(--erp-action);
}

.inv-queue-clean {
  display: inline-flex;
  align-items: center;
  color: var(--erp-status-success);
  font-size: 12.5px;
  font-weight: 500;
}

/* Facets & Search Bar */
.inv-filter-bar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 10px 16px;
}

.inv-facets {
  display: inline-flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px;
}

.inv-facet-btn {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: 32px;
  padding: 0 11px;
  border: 1px solid var(--erp-border);
  border-radius: var(--erp-radius-md);
  background: var(--erp-surface);
  color: var(--erp-text-secondary);
  font: inherit;
  font-size: 12.5px;
  font-weight: 600;
  cursor: pointer;
  transition: background-color 0.14s ease, border-color 0.14s ease, color 0.14s ease;
}

.inv-facet-btn:hover {
  background: var(--erp-hover);
  color: var(--erp-text-primary);
}

.inv-facet-btn.is-active {
  border-color: var(--erp-action);
  background: var(--erp-primary-soft);
  color: var(--erp-action);
}

.inv-facet-count {
  padding: 0 5px;
  border-radius: var(--erp-radius-sm);
  background: var(--erp-surface-raised);
  color: var(--erp-text-muted);
  font-size: 11px;
  font-variant-numeric: tabular-nums;
}

.inv-facet-btn.is-active .inv-facet-count {
  background: var(--erp-surface);
  color: var(--erp-action);
}

.inv-facet-count.is-err {
  background: var(--erp-status-error-bg);
  color: var(--erp-status-error);
}

.inv-filter-right {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}

.inv-search {
  position: relative;
  display: inline-flex;
  align-items: center;
  height: 32px;
  min-width: 230px;
  padding: 0 8px 0 30px;
  border: 1px solid var(--erp-border-control);
  border-radius: var(--erp-radius-md);
  background: var(--erp-surface);
}

.inv-search:focus-within {
  border-color: var(--erp-action);
  box-shadow: 0 0 0 1px var(--erp-action);
}

.inv-search-icon {
  position: absolute;
  left: 9px;
  color: var(--erp-text-muted);
  pointer-events: none;
}

.inv-search-input {
  width: 100%;
  border: none;
  background: transparent;
  color: var(--erp-text-primary);
  font: inherit;
  font-size: 12.5px;
}

.inv-search-clear {
  display: inline-flex;
  padding: 2px;
  border: none;
  background: transparent;
  color: var(--erp-text-muted);
  cursor: pointer;
}

.inv-compact-toggle {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  height: 32px;
  padding: 0 10px;
  border: 1px solid var(--erp-border);
  border-radius: var(--erp-radius-md);
  background: var(--erp-surface);
  color: var(--erp-text-secondary);
  font: inherit;
  font-size: 12px;
  font-weight: 600;
  cursor: pointer;
}

.inv-compact-toggle.is-active {
  border-color: var(--erp-border-strong);
  background: var(--erp-surface-raised);
  color: var(--erp-text-primary);
}

/* Full-Width 3-Column Odoo 19 Journal Kanban Grid */
.inv-kanban-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 16px;
  width: 100%;
}

@media (max-width: 1120px) {
  .inv-kanban-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

@media (max-width: 680px) {
  .inv-kanban-grid {
    grid-template-columns: 1fr;
  }
}

.inv-jcard {
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  min-height: 238px;
  padding: 14px 16px;
  border: 1px solid var(--erp-border);
  border-left: 3px solid var(--j-accent, var(--erp-action));
  border-radius: var(--erp-radius-lg);
  background: var(--erp-surface);
  transition: border-color 0.14s ease, background-color 0.14s ease;
}

.inv-jcard:hover {
  border-color: var(--erp-border-strong);
  border-left-color: var(--j-accent, var(--erp-action));
}

.inv-jcard.is-drop {
  border-color: var(--erp-action);
  background: var(--erp-primary-soft);
}

.inv-jcard-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 10px;
}

.inv-jcard-title-wrap {
  min-width: 0;
}

.inv-jcard-title-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
}

.inv-jcard-type-icon {
  color: var(--j-accent, var(--erp-action));
}

.inv-jcard-title {
  padding: 0;
  border: none;
  background: transparent;
  color: var(--erp-text-primary);
  font: inherit;
  font-size: 15.5px;
  font-weight: 700;
  text-align: left;
  cursor: pointer;
}

.inv-jcard-title:hover {
  color: var(--erp-action);
  text-decoration: underline;
}

.inv-jcard-code {
  display: inline-flex;
  align-items: center;
  padding: 1px 6px;
  border-radius: var(--erp-radius-sm);
  background: var(--erp-surface-raised);
  color: var(--erp-text-secondary);
  font-size: 11px;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
}

.inv-jcard-sub {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px;
  margin-top: 2px;
  color: var(--erp-text-muted);
  font-size: 11.5px;
}

.inv-alias-tag {
  padding: 0 6px;
  border-radius: var(--erp-radius-sm);
  background: var(--erp-primary-soft);
  color: var(--erp-action);
  font-weight: 500;
}

.inv-jcard-tools {
  display: inline-flex;
  align-items: center;
  gap: 2px;
  flex-shrink: 0;
}

.inv-tool-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 28px;
  height: 28px;
  border: none;
  border-radius: var(--erp-radius-sm);
  background: transparent;
  color: var(--erp-text-muted);
  cursor: pointer;
}

.inv-tool-btn:hover {
  background: var(--erp-hover);
  color: var(--erp-text-primary);
}

.inv-tool-btn.is-pinned {
  color: #b45309;
}

/* Card Body: Left Actions + Right Clickable Metrics */
.inv-jcard-body {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
  margin: 14px 0 12px;
}

.inv-jcard-actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
}

.inv-jcard-metrics {
  display: flex;
  flex-direction: column;
  gap: 4px;
  min-width: 175px;
}

.inv-metric-row,
.inv-metric-static {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  width: 100%;
  padding: 1px 0;
  border: none;
  background: transparent;
  font: inherit;
  font-size: 12.5px;
  font-variant-numeric: tabular-nums;
}

.inv-metric-row {
  cursor: pointer;
  text-align: left;
}

.inv-metric-link {
  color: var(--erp-link);
  font-weight: 500;
}

.inv-metric-row:hover .inv-metric-link {
  text-decoration: underline;
}

.inv-metric-val {
  color: var(--erp-text-primary);
  font-variant-numeric: tabular-nums;
}

.inv-metric-row.is-late .inv-metric-link,
.inv-metric-row.is-late .inv-metric-val {
  color: var(--erp-status-error);
  font-weight: 600;
}

.inv-inline-badge {
  margin-left: 4px;
  padding: 0 5px;
  border-radius: var(--erp-radius-sm);
  background: var(--erp-surface-raised);
  color: var(--erp-text-secondary);
  font-size: 10.5px;
}

/* Odoo 19 6-Bar Weekly Due Chart */
.inv-due-chart,
.inv-spark-wrap {
  position: relative;
  margin-top: auto;
  padding-top: 8px;
  border-top: 1px solid var(--erp-divider);
}

.inv-mini-tip {
  position: absolute;
  top: -24px;
  right: 0;
  z-index: 2;
  display: inline-flex;
  align-items: center;
  gap: 8px;
  padding: 3px 8px;
  border: 1px solid var(--erp-border-strong);
  border-radius: var(--erp-radius-sm);
  background: var(--erp-surface);
  color: var(--erp-text-primary);
  font-size: 11.5px;
  font-variant-numeric: tabular-nums;
  pointer-events: none;
}

.inv-bars-grid {
  display: grid;
  grid-template-columns: repeat(6, minmax(0, 1fr));
  gap: 6px;
}

.inv-bar-col {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 5px;
  padding: 2px 2px 0;
  border: none;
  border-radius: var(--erp-radius-sm);
  background: transparent;
  font: inherit;
  cursor: pointer;
}

.inv-bar-col:hover,
.inv-bar-col:focus-visible {
  background: var(--erp-hover);
}

.inv-bar-well {
  display: flex;
  align-items: flex-end;
  width: 100%;
  height: 54px;
  padding: 0 4px;
  border-bottom: 1px solid var(--erp-border);
}

.inv-bar-fill {
  display: block;
  width: 100%;
  border-radius: 2px 2px 0 0;
  transition: height 0.18s ease;
}

.inv-bar-fill.tone-past {
  background: var(--erp-status-error);
  opacity: 0.78;
}

.inv-bar-fill.tone-current {
  background: var(--erp-action);
}

.inv-bar-fill.tone-future {
  background: #5b8def;
  opacity: 0.75;
}

.inv-bar-lbl {
  width: 100%;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  text-align: center;
  color: var(--erp-text-muted);
  font-size: 10.5px;
}

/* 30-Day Running Liquidity Sparkline & Bank Quick-Setup */
.inv-spark-svg {
  display: block;
  width: 100%;
  height: 70px;
}

.inv-spark-axis {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-top: 2px;
  color: var(--erp-text-muted);
  font-size: 10.5px;
}

.inv-bank-setup {
  margin-top: auto;
  padding: 10px;
  border: 1px dashed var(--erp-border-strong);
  border-radius: var(--erp-radius-md);
  background: var(--erp-background);
}

.inv-bank-setup-hint {
  color: var(--erp-text-secondary);
  font-size: 11.5px;
  margin-bottom: 8px;
}

.inv-bank-chips {
  display: flex;
  flex-wrap: wrap;
  gap: 5px;
}

.inv-bank-chip {
  padding: 3px 8px;
  border: 1px solid var(--erp-border);
  border-radius: var(--erp-radius-sm);
  background: var(--erp-surface);
  color: var(--erp-text-primary);
  font: inherit;
  font-size: 11.5px;
  font-weight: 600;
  cursor: pointer;
}

.inv-bank-chip:hover {
  border-color: var(--erp-action);
  color: var(--erp-action);
}

.inv-misc-foot {
  margin-top: auto;
  padding-top: 8px;
  border-top: 1px solid var(--erp-divider);
  color: var(--erp-text-secondary);
  font-size: 12px;
}

/* Compact Idle Journals Strip */
.inv-idle-strip {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  padding: 8px 12px;
  border: 1px solid var(--erp-border);
  border-radius: var(--erp-radius-md);
  background: var(--erp-surface);
  font-size: 12px;
}

.inv-idle-label {
  color: var(--erp-text-muted);
  font-weight: 600;
}

.inv-idle-pill {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 3px 9px;
  border: 1px solid var(--erp-border);
  border-radius: var(--erp-radius-sm);
  background: var(--erp-background);
  color: var(--erp-text-primary);
  font: inherit;
  font-size: 12px;
  cursor: pointer;
}

.inv-idle-pill:hover {
  border-color: var(--erp-action);
}

.inv-idle-expand {
  margin-left: auto;
  padding: 2px 6px;
  border: none;
  background: transparent;
  color: var(--erp-link);
  font: inherit;
  font-size: 12px;
  font-weight: 600;
  cursor: pointer;
}

/* Odoo 19 3-Column Overflow Menu Popover */
.inv-menu-popover {
  border: 1px solid var(--erp-border);
  box-shadow: var(--erp-shadow-md);
}

.inv-menu-cols {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(105px, 1fr));
  gap: 12px;
  padding: 12px 14px;
}

.inv-menu-col {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 4px;
}

.inv-menu-heading {
  margin-bottom: 2px;
  color: var(--erp-text-primary);
  font-size: 12px;
  font-weight: 700;
}

.inv-menu-link {
  padding: 2px 0;
  border: none;
  background: transparent;
  color: var(--erp-text-secondary);
  font: inherit;
  font-size: 12.5px;
  text-align: left;
  cursor: pointer;
}

.inv-menu-link:hover {
  color: var(--erp-action);
  text-decoration: underline;
}

.inv-menu-swatches {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 8px 14px;
}

.inv-swatch-dot {
  width: 18px;
  height: 18px;
  padding: 0;
  border: 2px solid transparent;
  border-radius: 50%;
  cursor: pointer;
}

.inv-swatch-dot.is-selected {
  border-color: var(--erp-text-primary);
  box-shadow: 0 0 0 1px var(--erp-surface) inset;
}

.inv-menu-foot {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 8px 14px;
}

.inv-menu-foot-btn {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 2px 4px;
  border: none;
  background: transparent;
  color: var(--erp-text-secondary);
  font: inherit;
  font-size: 12px;
  font-weight: 600;
  cursor: pointer;
}

.inv-menu-foot-btn:hover {
  color: var(--erp-action);
}

/* Bottom Activity Workbench */
.inv-activity-section {
  width: 100%;
}

.inv-activity-head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.inv-urgent-table {
  --wp-min-width: 720px;
}

.inv-late-pill {
  display: inline-flex;
  padding: 1px 7px;
  border-radius: var(--erp-radius-sm);
  background: var(--erp-status-error-bg);
  color: var(--erp-status-error);
  font-size: 11.5px;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
}
</style>
