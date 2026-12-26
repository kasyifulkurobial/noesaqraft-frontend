<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue';
import {
  formatBalanceSheetAmount,
  roundingUnitLabel,
  type BalanceSheetRounding,
  type CashFlowAccountLineDto,
  type CashFlowLineDto,
  type CashFlowLineKey,
  type CashFlowReportDto,
  type CashFlowSectionDto,
  type FinancialJournalDto,
} from '@nusa-erp/core-manifest';
import LoadingState from '@/components/common/LoadingState.vue';
import ViewSwitcher, { type ViewMode } from '@/components/common/ViewSwitcher.vue';
import { useRequest } from '@/composables/useRequest';
import { accountingApi } from '@/features/accounting/api/accounting.service';
import { invoicingApi } from '@/features/invoicing/api/invoicing.service';
import { useAccountingNavigation } from '@/features/accounting/composables/useAccountingNavigation';
import { formatIdr, todayIso, yearStartIso } from '@/features/accounting/accounting.meta';
import ReportRangeToolbar, { type ReportOptionToggle } from './ReportRangeToolbar.vue';

const nav = useAccountingNavigation();

const dateFrom = ref(yearStartIso());
const dateTo = ref(`${todayIso().slice(0, 4)}-12-31`);
const journalIds = ref<string[]>([]);
const journals = ref<FinancialJournalDto[]>([]);

const rounding = ref<BalanceSheetRounding>('decimals');
const unfoldAll = ref(false);
const hideZero = ref(false);
const showTrend = ref(true);
const search = ref('');
const unfoldedKeys = ref<CashFlowLineKey[]>([]);
const view = ref<ViewMode>('bar');

const req = useRequest(() =>
  accountingApi.getCashFlow({
    dateFrom: dateFrom.value || undefined,
    dateTo: dateTo.value || undefined,
    journalIds: journalIds.value,
  }),
);
const data = computed(() => req.data.value as CashFlowReportDto | null);

onMounted(async () => {
  try {
    journals.value = (await invoicingApi.getJournals()).filter((j) => (j.type === 'BANK' || j.type === 'CASH') && j.isActive);
  } catch {
    journals.value = [];
  }
});
watch([dateFrom, dateTo, journalIds], () => void req.run(), { immediate: true, deep: true });

const options = computed<ReportOptionToggle[]>(() => [
  { key: 'unfoldAll', label: 'Unfold All', active: unfoldAll.value },
  { key: 'hideZero', label: 'Hide lines at 0', active: hideZero.value, dividerBefore: true },
  { key: 'showTrend', label: 'Liquidity Trend Chart', active: showTrend.value },
]);

function onToggleOption(key: string) {
  if (key === 'unfoldAll') {
    unfoldAll.value = !unfoldAll.value;
    if (!unfoldAll.value) unfoldedKeys.value = [];
  } else if (key === 'hideZero') {
    hideZero.value = !hideZero.value;
  } else if (key === 'showTrend') {
    showTrend.value = !showTrend.value;
  }
}

const currencySymbol = computed(() => data.value?.currencySymbol || 'Rp');
const activeRounding = computed(() => roundingUnitLabel(currencySymbol.value, rounding.value));
const fmtVal = (v: number | string | null | undefined) =>
  v === null || v === undefined ? '' : formatBalanceSheetAmount(v, rounding.value);
const isNegative = (v: number | string | null | undefined) => Number(v ?? 0) < -0.004;
const isZeroVal = (v: number | string | null | undefined) => Math.abs(Number(v ?? 0)) < 0.005;

const fmtShortDate = (iso: string) => {
  const [y, m, d] = iso.slice(0, 10).split('-');
  return `${m}/${d}/${y}`;
};
const periodHeader = computed(() => {
  if (!data.value) return '';
  const f = data.value.dateFrom;
  const t = data.value.dateTo;
  if (f.slice(0, 4) === t.slice(0, 4) && f.endsWith('-01-01') && t.endsWith('-12-31')) return f.slice(0, 4);
  return `${fmtShortDate(f)} – ${fmtShortDate(t)}`;
});

const hasLiquidity = computed(() => (data.value?.liquidityAccounts.length ?? 0) > 0);
const searchTerm = computed(() => search.value.trim().toLowerCase());

interface FilteredLine {
  line: CashFlowLineDto;
  accounts: CashFlowAccountLineDto[];
  foldable: boolean;
  unfolded: boolean;
}

interface FilteredSection {
  section: CashFlowSectionDto;
  lines: FilteredLine[];
}

const visibleSections = computed<FilteredSection[]>(() => {
  if (!data.value) return [];
  const term = searchTerm.value;
  const out: FilteredSection[] = [];
  for (const s of data.value.sections) {
    const sAmt = Number(s.amount);
    const sHasAcc = s.lines.some((l) => l.accounts.length > 0);
    if (s.key === 'unclassified' && Math.abs(sAmt) < 0.005 && !sHasAcc) continue;
    if (hideZero.value && Math.abs(sAmt) < 0.005 && !sHasAcc) continue;

    const lines: FilteredLine[] = [];
    for (const l of s.lines) {
      const lAmt = Number(l.amount);
      if (s.key === 'unclassified' && l.accounts.length === 0 && Math.abs(lAmt) < 0.005) continue;
      if (hideZero.value && Math.abs(lAmt) < 0.005 && l.accounts.length === 0) continue;
      const accounts = term
        ? l.accounts.filter((a) => `${a.code ?? ''} ${a.name}`.toLowerCase().includes(term))
        : l.accounts;
      if (term && accounts.length === 0 && !l.label.toLowerCase().includes(term)) continue;
      const foldable = accounts.length > 0;
      const unfolded = foldable && (unfoldAll.value || Boolean(term) || unfoldedKeys.value.includes(l.key));
      lines.push({ line: l, accounts, foldable, unfolded });
    }
    if (term && lines.length === 0 && !s.label.toLowerCase().includes(term)) continue;
    out.push({ section: s, lines });
  }
  return out;
});

const maxAbsFlow = computed(() => {
  if (!data.value) return 1;
  const vals = data.value.sections.flatMap((s) => [
    Math.abs(Number(s.amount)),
    ...s.lines.map((l) => Math.abs(Number(l.amount))),
  ]);
  return Math.max(1, ...vals);
});
const flowPct = (val: string | number) => Math.min(100, Math.round((Math.abs(Number(val)) / maxAbsFlow.value) * 100));

function toggleLine(item: FilteredLine) {
  if (!item.foldable) return;
  const key = item.line.key;
  if (unfoldAll.value) {
    const allKeys = visibleSections.value.flatMap((s) => s.lines.filter((l) => l.foldable && l.line.key !== key).map((l) => l.line.key));
    unfoldAll.value = false;
    unfoldedKeys.value = allKeys;
    return;
  }
  const idx = unfoldedKeys.value.indexOf(key);
  if (idx >= 0) unfoldedKeys.value.splice(idx, 1);
  else unfoldedKeys.value.push(key);
}

function openAccount(a: { accountId: string | null; code: string | null; name: string }) {
  if (!a.accountId) return;
  nav.openLedger(a.accountId, a.code ?? a.name, {
    dateFrom: dateFrom.value || undefined,
    dateTo: dateTo.value || undefined,
  });
}

function onExport(format: 'pdf' | 'xlsx' | 'csv') {
  const url = accountingApi.cashFlowExportUrl({
    format: format === 'csv' ? undefined : format,
    dateFrom: dateFrom.value || undefined,
    dateTo: dateTo.value || undefined,
    journalIds: journalIds.value,
    rounding: rounding.value,
    unfoldAll: unfoldAll.value,
    hideZero: hideZero.value,
    unfolded: unfoldedKeys.value,
    search: search.value || undefined,
  });
  window.open(url, '_blank', 'noopener');
}

// Liquidity trend chart geometry
const W = 1000;
const H = 340;
const PAD = { top: 20, right: 24, bottom: 40, left: 84 };
const months = computed(() => data.value?.months ?? []);
const series = computed(() =>
  months.value.map((m) => ({
    month: m.month,
    inflow: Number(m.inflow),
    outflow: Number(m.outflow),
    net: Number(m.net),
    closing: Number(m.closingBalance),
  })),
);
const totalInflow = computed(() => series.value.reduce((s, m) => s + m.inflow, 0));
const totalOutflow = computed(() => series.value.reduce((s, m) => s + m.outflow, 0));

function niceStep(raw: number): number {
  if (raw <= 0) return 1;
  const p = 10 ** Math.floor(Math.log10(raw));
  const n = raw / p;
  return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 5 ? 5 : 10) * p;
}
const range = computed(() => {
  const values = series.value.flatMap((s) => (view.value === 'bar' ? [s.inflow, -s.outflow, s.net] : [s.closing, s.net]));
  const hi = Math.max(0, ...values);
  const lo = Math.min(0, ...values);
  const step = niceStep((hi - lo) / 4 || 1);
  return { min: Math.floor(lo / step) * step, max: Math.ceil(hi / step) * step || step, step };
});
const plotW = W - PAD.left - PAD.right;
const plotH = H - PAD.top - PAD.bottom;
const y = (v: number) => PAD.top + ((range.value.max - v) / (range.value.max - range.value.min || 1)) * plotH;
const slot = computed(() => plotW / Math.max(1, series.value.length));
const x = (i: number) => PAD.left + slot.value * i + slot.value / 2;
const ticks = computed(() => {
  const { min, max, step } = range.value;
  const out: number[] = [];
  for (let t = min; t <= max + step / 2; t += step) out.push(Math.round(t / step) * step);
  return out;
});
const barW = computed(() => Math.min(28, slot.value / 3));
const linePath = (pick: (s: (typeof series.value)[number]) => number) => series.value.map((s, i) => `${x(i)},${y(pick(s))}`).join(' ');
const compact = (n: number) => new Intl.NumberFormat('id-ID', { notation: 'compact', maximumFractionDigits: 1 }).format(n);
const monthLabel = (m: string) => new Date(`${m}-01T00:00:00Z`).toLocaleDateString('en-GB', { month: 'short', year: '2-digit', timeZone: 'UTC' });
const skipEvery = computed(() => Math.ceil(series.value.length / 12));
const ratioText = computed(() => (data.value?.cashRatio.ratio ? `${data.value.cashRatio.ratio}×` : 'No current liabilities'));
</script>

<template>
  <div class="cf-root">
    <ReportRangeToolbar
      v-model:date-from="dateFrom"
      v-model:date-to="dateTo"
      v-model:search="search"
      v-model:selected-journal-ids="journalIds"
      v-model:rounding="rounding"
      default-preset="year"
      all-journals-label="All Bank & Cash Journals"
      show-csv-export
      :journals="journals"
      :options="options"
      :currency-symbol="currencySymbol"
      :unposted-entries-count="data?.unpostedEntriesCount ?? 0"
      :export-disabled="!data"
      @toggle-option="onToggleOption"
      @export="onExport"
    />

    <v-alert v-if="req.error.value" type="error" variant="tonal" density="compact" class="mb-4">
      {{ req.error.value }}
    </v-alert>
    <LoadingState v-if="req.loading.value && !data" :rows="7" :columns="2" />

    <template v-else-if="data">
      <v-alert v-if="!hasLiquidity" type="info" variant="tonal" density="compact" class="mb-4">
        No bank or cash account was found for the selected journals. Add a bank or cash journal with a default account to see cash flows.
      </v-alert>

      <!-- Executive Cash & Liquidity Telemetry Strip -->
      <section class="wp-stat-strip cf-kpis mb-4" aria-label="Cash summary">
        <div class="wp-stat">
          <span class="wp-stat-label">Beginning cash</span>
          <span class="wp-stat-value">{{ currencySymbol }} {{ fmtVal(data.openingBalance) }}</span>
          <span class="wp-stat-hint">Opening bank &amp; cash balance</span>
        </div>
        <div class="wp-stat">
          <span class="wp-stat-label">Net cash flow</span>
          <span class="wp-stat-value" :class="{ alert: isNegative(data.netIncrease) }">
            {{ currencySymbol }} {{ fmtVal(data.netIncrease) }}
          </span>
          <span class="wp-stat-hint">
            In {{ fmtVal(totalInflow) }} · Out {{ fmtVal(totalOutflow) }}
          </span>
        </div>
        <div class="wp-stat">
          <span class="wp-stat-label">Closing cash</span>
          <span class="wp-stat-value" :class="{ alert: isNegative(data.closingBalance) }">
            {{ currencySymbol }} {{ fmtVal(data.closingBalance) }}
          </span>
          <span class="wp-stat-hint">{{ data.liquidityAccounts.length }} liquidity account(s)</span>
        </div>
        <div class="wp-stat">
          <span class="wp-stat-label">Cash ratio</span>
          <span class="wp-stat-value">{{ ratioText }}</span>
          <span v-if="data.cashRatio.ratio" class="wp-stat-hint">
            Cash {{ fmtVal(data.cashRatio.cash) }} / Current liab. {{ fmtVal(data.cashRatio.currentLiabilities) }}
          </span>
          <span v-else class="wp-stat-hint">Current liabilities at 0</span>
        </div>
      </section>

      <!-- Toggleable Interactive Liquidity Trend Chart -->
      <section v-if="showTrend && months.length" class="wp-card mb-4" aria-label="Liquidity trend">
        <div class="trend-head">
          <div>
            <h2 class="trend-title">Monthly liquidity trend</h2>
            <p class="wp-hint">Cash inflow, cash outflow, and running closing balance across the period</p>
          </div>
          <div class="trend-controls">
            <ViewSwitcher v-model="view" :available-views="['bar', 'line', 'table']" />
            <v-btn icon="mdi-close" variant="text" size="small" aria-label="Hide liquidity chart" @click="showTrend = false" />
          </div>
        </div>

        <div v-if="view !== 'table'" class="chart-wrap">
          <svg
            :viewBox="`0 0 ${W} ${H}`"
            class="chart"
            role="img"
            :aria-label="view === 'bar' ? 'Cash inflow and outflow per month' : 'Net cash and closing balance per month'"
            preserveAspectRatio="xMidYMid meet"
          >
            <g class="grid">
              <g v-for="t in ticks" :key="t">
                <line :x1="PAD.left" :x2="W - PAD.right" :y1="y(t)" :y2="y(t)" class="grid-line" :class="{ zero: t === 0 }" />
                <text :x="PAD.left - 10" :y="y(t) + 4" class="axis" text-anchor="end">{{ compact(t) }}</text>
              </g>
            </g>
            <g v-for="(s, i) in series" :key="s.month">
              <template v-if="view === 'bar'">
                <rect :x="x(i) - barW - 1" :y="y(s.inflow)" :width="barW" :height="Math.max(0, y(0) - y(s.inflow))" class="bar in">
                  <title>{{ monthLabel(s.month) }}: cash in {{ formatIdr(s.inflow) }}</title>
                </rect>
                <rect :x="x(i) + 1" :y="y(0)" :width="barW" :height="Math.max(0, y(-s.outflow) - y(0))" class="bar out">
                  <title>{{ monthLabel(s.month) }}: cash out {{ formatIdr(s.outflow) }}</title>
                </rect>
              </template>
              <text v-if="i % skipEvery === 0" :x="x(i)" :y="H - 14" class="axis" text-anchor="middle">{{ monthLabel(s.month) }}</text>
            </g>
            <template v-if="view === 'bar'">
              <polyline v-if="series.length > 1" :points="linePath((s) => s.net)" class="line net" />
              <circle v-for="(s, i) in series" :key="`n${s.month}`" :cx="x(i)" :cy="y(s.net)" r="3.5" class="dot net">
                <title>{{ monthLabel(s.month) }}: net {{ formatIdr(s.net) }}</title>
              </circle>
            </template>
            <template v-else>
              <polyline v-if="series.length > 1" :points="linePath((s) => s.closing)" class="line closing" />
              <polyline v-if="series.length > 1" :points="linePath((s) => s.net)" class="line net" />
              <circle v-for="(s, i) in series" :key="`c${s.month}`" :cx="x(i)" :cy="y(s.closing)" r="4" class="dot closing">
                <title>{{ monthLabel(s.month) }}: closing balance {{ formatIdr(s.closing) }}</title>
              </circle>
              <circle v-for="(s, i) in series" :key="`m${s.month}`" :cx="x(i)" :cy="y(s.net)" r="3.5" class="dot net">
                <title>{{ monthLabel(s.month) }}: net {{ formatIdr(s.net) }}</title>
              </circle>
            </template>
          </svg>
          <ul class="legend" aria-label="Legend">
            <template v-if="view === 'bar'">
              <li><i class="sw in" />Cash in</li>
              <li><i class="sw out" />Cash out</li>
              <li><i class="sw net" />Net cash</li>
            </template>
            <template v-else>
              <li><i class="sw closing" />Closing balance</li>
              <li><i class="sw net" />Net cash</li>
            </template>
          </ul>
        </div>

        <div v-else class="wp-table-scroll">
          <v-table class="wp-table">
            <thead>
              <tr>
                <th>Month</th>
                <th class="wp-num">Cash in</th>
                <th class="wp-num">Cash out</th>
                <th class="wp-num">Net</th>
                <th class="wp-num">Closing balance</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="m in months" :key="m.month">
                <td>{{ monthLabel(m.month) }}</td>
                <td class="wp-num">{{ fmtVal(m.inflow) }}</td>
                <td class="wp-num">{{ fmtVal(m.outflow) }}</td>
                <td class="wp-num" :class="{ 'wp-negative': isNegative(m.net) }">{{ fmtVal(m.net) }}</td>
                <td class="wp-num wp-strong">{{ fmtVal(m.closingBalance) }}</td>
              </tr>
            </tbody>
          </v-table>
        </div>
      </section>

      <!-- Full-Width Odoo 19 Cash Flow Statement Table -->
      <div class="wp-table-scroll cf-sheet">
        <v-table class="wp-table cf-table">
          <thead>
            <tr class="cf-head-period">
              <th scope="col" class="cf-col-name">
                <span v-if="activeRounding.note" class="wp-muted">{{ activeRounding.note }}</span>
              </th>
              <th scope="col" class="cf-col-flow cf-period-box">Flow intensity</th>
              <th scope="col" class="cf-col-val cf-period-box">{{ periodHeader }}</th>
            </tr>
            <tr class="cf-head-sub">
              <th scope="col" class="cf-col-name">Cash Flow Activity</th>
              <th scope="col" class="cf-col-flow">Relative Magnitude</th>
              <th scope="col" class="cf-col-val">Balance</th>
            </tr>
          </thead>
          <tbody>
            <!-- 1. Beginning of Period -->
            <tr class="cf-row-banner">
              <td>Cash and cash equivalents, beginning of period</td>
              <td />
              <td class="wp-num" :class="{ 'wp-negative': isNegative(data.openingBalance) }">
                {{ fmtVal(data.openingBalance) }}
              </td>
            </tr>

            <!-- 2. Net Increase Banner -->
            <tr class="cf-row-subbanner">
              <td>Net increase in cash and cash equivalents</td>
              <td>
                <span class="cf-bar-track" aria-hidden="true">
                  <span
                    class="cf-bar-fill"
                    :class="{ 'is-out': isNegative(data.netIncrease) }"
                    :style="{ width: `${flowPct(data.netIncrease)}%` }"
                  />
                </span>
              </td>
              <td class="wp-num" :class="{ 'wp-negative': isNegative(data.netIncrease) }">
                {{ fmtVal(data.netIncrease) }}
              </td>
            </tr>

            <!-- 3. Operating / Investing / Financing / Unclassified Sections -->
            <template v-for="sec in visibleSections" :key="sec.section.key">
              <tr class="cf-row-section">
                <td style="padding-left: 26px">{{ sec.section.label }}</td>
                <td>
                  <span class="cf-bar-track" aria-hidden="true">
                    <span
                      class="cf-bar-fill"
                      :class="{ 'is-out': isNegative(sec.section.amount) }"
                      :style="{ width: `${flowPct(sec.section.amount)}%` }"
                    />
                  </span>
                </td>
                <td
                  class="wp-num"
                  :class="{
                    'wp-negative': isNegative(sec.section.amount),
                    'is-zero': isZeroVal(sec.section.amount),
                  }"
                >
                  {{ fmtVal(sec.section.amount) }}
                </td>
              </tr>

              <template v-for="item in sec.lines" :key="item.line.key">
                <tr
                  class="cf-row-line"
                  :class="{ 'wp-clickable': item.foldable }"
                  :tabindex="item.foldable ? 0 : undefined"
                  :aria-expanded="item.foldable ? item.unfolded : undefined"
                  @click="item.foldable && toggleLine(item)"
                  @keydown.enter.prevent="item.foldable && toggleLine(item)"
                  @keydown.space.prevent="item.foldable && toggleLine(item)"
                >
                  <td style="padding-left: 44px">
                    <div class="cf-name-wrap">
                      <v-icon
                        v-if="item.foldable"
                        :icon="item.unfolded ? 'mdi-menu-down' : 'mdi-menu-right'"
                        size="18"
                        class="cf-caret"
                        aria-hidden="true"
                      />
                      <span v-else class="cf-caret-spacer" aria-hidden="true" />
                      <span>{{ item.line.label }}</span>
                      <span v-if="item.foldable && !item.unfolded" class="cf-count-badge">
                        {{ item.accounts.length }}
                      </span>
                    </div>
                  </td>
                  <td>
                    <span v-if="!item.unfolded && !isZeroVal(item.line.amount)" class="cf-bar-track" aria-hidden="true">
                      <span
                        class="cf-bar-fill"
                        :class="{ 'is-out': isNegative(item.line.amount) }"
                        :style="{ width: `${flowPct(item.line.amount)}%` }"
                      />
                    </span>
                  </td>
                  <td
                    class="wp-num"
                    :class="{
                      'wp-negative': !item.unfolded && isNegative(item.line.amount),
                      'is-zero': !item.unfolded && isZeroVal(item.line.amount),
                    }"
                  >
                    {{ item.unfolded ? '' : fmtVal(item.line.amount) }}
                  </td>
                </tr>

                <template v-if="item.unfolded">
                  <tr
                    v-for="acc in item.accounts"
                    :key="`${item.line.key}-${acc.accountId ?? acc.name}`"
                    class="cf-row-account"
                    :class="{ 'wp-clickable': Boolean(acc.accountId) }"
                    :tabindex="acc.accountId ? 0 : undefined"
                    @click="openAccount(acc)"
                    @keydown.enter.prevent="openAccount(acc)"
                  >
                    <td style="padding-left: 68px">
                      <div class="cf-name-wrap">
                        <span v-if="acc.code" class="wp-code mr-1">{{ acc.code }}</span>
                        <span>{{ acc.name }}</span>
                        <button v-if="acc.accountId" type="button" class="cf-drill-pill" @click.stop="openAccount(acc)">
                          General Ledger
                        </button>
                      </div>
                    </td>
                    <td>
                      <span class="cf-bar-track" aria-hidden="true">
                        <span
                          class="cf-bar-fill"
                          :class="{ 'is-out': isNegative(acc.amount) }"
                          :style="{ width: `${flowPct(acc.amount)}%` }"
                        />
                      </span>
                    </td>
                    <td class="wp-num" :class="{ 'wp-negative': isNegative(acc.amount) }">
                      {{ fmtVal(acc.amount) }}
                    </td>
                  </tr>

                  <tr class="cf-row-total">
                    <td style="padding-left: 58px">Total {{ item.line.label }}</td>
                    <td />
                    <td class="wp-num" :class="{ 'wp-negative': isNegative(item.line.amount) }">
                      {{ fmtVal(item.line.amount) }}
                    </td>
                  </tr>
                </template>
              </template>
            </template>

            <tr v-if="!isZeroVal(data.unexplainedDifference)" class="cf-row-section">
              <td style="padding-left: 26px" class="wp-negative">Unexplained difference</td>
              <td />
              <td class="wp-num wp-negative">{{ fmtVal(data.unexplainedDifference) }}</td>
            </tr>

            <!-- 4. Closing Balance Major Total -->
            <tr class="cf-row-major">
              <td>Cash and cash equivalents, closing balance</td>
              <td />
              <td class="wp-num" :class="{ 'wp-negative': isNegative(data.closingBalance) }">
                {{ fmtVal(data.closingBalance) }}
              </td>
            </tr>
          </tbody>
        </v-table>
      </div>
    </template>
  </div>
</template>

<style scoped>
.cf-root,
.cf-sheet {
  width: 100%;
}

.cf-kpis .wp-stat {
  cursor: default;
}

.cf-kpis .wp-stat:hover {
  background: none;
}

.trend-head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  margin-bottom: 10px;
}

.trend-controls {
  display: inline-flex;
  align-items: center;
  gap: 6px;
}

.trend-title {
  margin: 0;
  font-size: 15px;
  font-weight: 600;
}

.chart-wrap {
  width: 100%;
  overflow-x: auto;
}

.chart {
  display: block;
  width: 100%;
  height: auto;
  max-height: 340px;
  min-width: 640px;
}

.grid-line {
  stroke: var(--erp-border);
  stroke-width: 1;
}

.grid-line.zero {
  stroke: var(--erp-text-secondary);
  stroke-width: 1.25;
}

.axis {
  font-size: 12px;
  fill: var(--erp-text-secondary);
  font-variant-numeric: tabular-nums;
}

.bar.in,
.sw.in {
  fill: var(--erp-action);
  background: var(--erp-action);
}

.bar.out,
.sw.out {
  fill: var(--erp-status-warning);
  background: var(--erp-status-warning);
}

.line {
  fill: none;
  stroke-width: 2.5;
  stroke-linejoin: round;
}

.line.net,
.dot.net {
  stroke: var(--erp-status-info);
  fill: var(--erp-status-info);
}

.line.net {
  fill: none;
}

.line.closing,
.dot.closing {
  stroke: var(--erp-action);
  fill: var(--erp-action);
}

.line.closing {
  fill: none;
}

.legend {
  display: flex;
  flex-wrap: wrap;
  gap: 16px;
  margin: 8px 0 0;
  padding: 0;
  list-style: none;
  font-size: 12px;
}

.sw {
  display: inline-block;
  width: 10px;
  height: 10px;
  margin-right: 6px;
  border-radius: 2px;
}

.sw.net {
  background: var(--erp-status-info);
}

.sw.closing {
  background: var(--erp-action);
}

.cf-table {
  --wp-min-width: 620px;
  --wp-th-bg: var(--erp-surface);
}

.cf-col-flow {
  width: 170px;
}

.cf-col-val {
  width: 190px;
}

.cf-period-box {
  background-color: var(--erp-surface-raised) !important;
  border-left: 1px solid var(--erp-border);
  color: var(--erp-text-primary) !important;
}

.cf-head-sub th {
  border-top: 1px solid var(--erp-divider);
  border-bottom: 1px solid var(--erp-border) !important;
}

.cf-name-wrap {
  display: inline-flex;
  align-items: center;
  gap: 4px;
}

.cf-caret {
  margin-left: -4px;
  color: var(--erp-text-secondary);
  flex-shrink: 0;
}

.cf-caret-spacer {
  display: inline-block;
  width: 14px;
  flex-shrink: 0;
}

.cf-count-badge {
  margin-left: 4px;
  padding: 0 6px;
  border-radius: 10px;
  background: var(--erp-surface-raised);
  color: var(--erp-text-muted);
  font-size: 11px;
  font-weight: 600;
}

.cf-drill-pill {
  margin-left: 6px;
  padding: 2px 8px;
  border: 1px solid var(--erp-border);
  border-radius: var(--erp-radius-sm);
  background: var(--erp-surface);
  color: var(--erp-link);
  font: inherit;
  font-size: 11px;
  font-weight: 600;
  cursor: pointer;
  opacity: 0;
  transition: opacity 0.12s ease;
}

.cf-drill-pill:hover {
  background: var(--erp-primary-soft);
}

tr:hover .cf-drill-pill,
tr:focus-within .cf-drill-pill {
  opacity: 1;
}

.cf-bar-track {
  display: block;
  width: 110px;
  height: 4px;
  border-radius: 2px;
  background: var(--erp-divider);
  overflow: hidden;
}

.cf-bar-fill {
  display: block;
  height: 100%;
  border-radius: 2px;
  background: var(--erp-action);
}

.cf-bar-fill.is-out {
  background: var(--erp-status-warning);
}

.cf-row-banner td {
  background-color: var(--erp-surface-raised);
  font-weight: 700;
  border-top: 1px solid var(--erp-border) !important;
}

.cf-row-subbanner td {
  background-color: var(--erp-background);
  font-weight: 700;
  border-top: 1px solid var(--erp-border) !important;
}

.cf-row-section td {
  font-weight: 600;
  color: var(--erp-text-primary);
}

.cf-row-line td {
  font-weight: 500;
  color: var(--erp-text-primary);
}

.cf-row-account td {
  font-weight: 400;
  color: var(--erp-text-secondary);
}

.cf-row-total td {
  font-weight: 600;
  border-top: 1px solid var(--erp-border) !important;
}

.cf-row-major td {
  font-weight: 700;
  background-color: var(--erp-surface-raised);
  border-top: 1.5px solid var(--erp-border-strong) !important;
}

.is-zero {
  color: var(--erp-text-muted) !important;
  font-weight: 400 !important;
}
</style>
