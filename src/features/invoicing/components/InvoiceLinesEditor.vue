<script setup lang="ts">
import { computed } from 'vue';
import {
  cashRoundingDifference,
  computeTaxedLine,
  sumLineAmounts,
  type CashRoundingDto,
  type InvoiceLineKind,
  type LineAmounts,
  type TaxCodeDto,
  type WithholdingTaxCodeDto,
} from '@nusa-erp/core-manifest';
import type { AnalyticAccountDto } from '@nusa-erp/core-manifest';
import AnalyticDistributionField from '@/features/accounting/components/AnalyticDistributionField.vue';
import { formatIdr, isDiscountLine } from '../invoicing.meta';
import DeferredPeriodField from './DeferredPeriodField.vue';

export interface EditableInvoiceLine {
  key: number;
  lineKind: InvoiceLineKind;
  productId: string | null;
  productName: string | null;
  description: string;
  quantity: number | null;
  uomId: string | null;
  unitPrice: number | null;
  discountPercent: number | null;
  /** PPN code; null = no tax */
  taxCodeId: string | null;
  /** PPh Withholding code; null = no withholding */
  withholdingTaxCodeId: string | null;
  /** Analytic distribution { accountId: percent } */
  analyticDistribution?: Record<string, number> | null;
  /** Vendor lines: the days the expense is spread over, and the share that is a business expense */
  deferredStartDate?: string | null;
  deferredEndDate?: string | null;
  deductiblePercent?: number | null;
  /** Quantity the draft was loaded with, to tell whether a credit note still credits everything it was created for */
  loadedQuantity?: number | null;
  /** Down payment deduction line of a credit note: the user's explicit choice to give it back (undefined = the server decides) */
  reverseDownPayment?: boolean;
}

interface Option {
  value: string;
  title: string;
}

const props = defineProps<{
  modelValue: EditableInvoiceLine[];
  /** Lines generated from an order or original document: product, unit and links are fixed. */
  linked: boolean;
  /** A credit note: its down payment deduction can be given back or left */
  creditNote?: boolean;
  productOptions: Option[];
  uomOptionsFor: (productId: string | null) => Option[];
  errors?: Record<number, string>;
  /** Tax codes the document may use (empty for a non-PKP company: no tax column) */
  taxCodes?: TaxCodeDto[];
  /** Withholding tax codes (PPh 23/4(2)/21/22) available for all companies */
  withholdingTaxCodes?: WithholdingTaxCodeDto[];
  /** Analytic accounts for the Analytic column (hidden when empty) */
  analyticAccounts?: AnalyticAccountDto[];
  /** Cash rounding method of the document, to preview the difference */
  cashRounding?: CashRoundingDto | null;
  /** Payment term discount "Always (upon invoice)": the PPN is computed after it */
  taxDiscountPercent?: number;
  /** Bills and refunds: shows the professional share */
  vendor?: boolean;
  /** Stock products and landed costs keep their full value: no deferral, no private share */
  onStock?: (productId: string | null) => boolean;
}>();

const emit = defineEmits<{
  (e: 'update:modelValue', value: EditableInvoiceLine[]): void;
  (e: 'search-products', value: string): void;
  (e: 'product-selected', productId: string, key: number): void;
}>();

let nextKey = Date.now();

function update(key: number, patch: Partial<EditableInvoiceLine>) {
  emit('update:modelValue', props.modelValue.map((l) => (l.key === key ? { ...l, ...patch } : l)));
}

function num(raw: string): number | null {
  if (raw === '') return null;
  const v = Number(raw);
  return Number.isNaN(v) ? null : v;
}

const codeById = computed(() => new Map((props.taxCodes ?? []).map((c) => [c.id, c])));
const whtById = computed(() => new Map((props.withholdingTaxCodes ?? []).map((c) => [c.id, c])));
const showTax = computed(() => (props.taxCodes?.length ?? 0) > 0 || props.modelValue.some((l) => l.taxCodeId));
const showWithholding = computed(
  () => (props.withholdingTaxCodes?.length ?? 0) > 0 || props.modelValue.some((l) => l.withholdingTaxCodeId),
);
const showAnalytic = computed(() => (props.analyticAccounts?.length ?? 0) > 0 || props.modelValue.some((l) => l.analyticDistribution));
const totalLabelColspan = computed(() => 6 + (showTax.value ? 1 : 0) + (showWithholding.value ? 1 : 0) + (showAnalytic.value ? 1 : 0) + 1 + (props.vendor ? 1 : 0));
const canDefer = (l: EditableInvoiceLine) => l.lineKind === 'PRODUCT' && !isDiscountLine(l) && !props.onStock?.(l.productId);

/** Same calculation as the server (core-manifest tax-calc); the server result is what gets stored. */
const quantitiesUnchanged = computed(() => props.modelValue.every((l) => l.lineKind !== 'PRODUCT' || l.loadedQuantity === undefined || l.quantity === l.loadedQuantity));

/** Unless chosen, the deduction follows the server rule: it is given back only while every quantity is still credited (an estimate: earlier credit notes are not known here) */
function givesBack(l: EditableInvoiceLine): boolean {
  return l.reverseDownPayment ?? (Number(l.quantity) > 0 && quantitiesUnchanged.value);
}

function amountsOf(l: EditableInvoiceLine): LineAmounts {
  const code = l.taxCodeId ? codeById.value.get(l.taxCodeId) : undefined;
  const wht = l.withholdingTaxCodeId ? whtById.value.get(l.withholdingTaxCodeId) : undefined;
  return computeTaxedLine({
    quantity: props.creditNote && l.lineKind === 'DOWN_PAYMENT_DEDUCTION' ? (givesBack(l) ? 1 : 0) : l.quantity ?? 0,
    unitPrice: l.unitPrice ?? 0,
    discountPercent: l.discountPercent ?? 0,
    tax: code ?? null,
    withholdingTax: wht ?? null,
    cashDiscountPercent: l.lineKind === 'PRODUCT' ? props.taxDiscountPercent ?? 0 : 0,
  });
}
const totals = computed(() => sumLineAmounts(props.modelValue.map(amountsOf)));
const roundingDifference = computed(() => {
  const r = props.cashRounding;
  if (!r || (r.strategy === 'biggest_tax' && !Number(totals.value.taxTotal))) return 0;
  return Number(cashRoundingDifference(totals.value.totalAmount, r.rounding, r.method));
});
const taxRounding = computed(() => (props.cashRounding?.strategy === 'biggest_tax' ? roundingDifference.value : 0));
const lineRounding = computed(() => roundingDifference.value - taxRounding.value);

/** Codes offered on a line: active ones, plus the line's own code if it was archived since. */
function taxItemsFor(l: EditableInvoiceLine) {
  return (props.taxCodes ?? [])
    .filter((c) => c.isActive || c.id === l.taxCodeId)
    .map((c) => ({ value: c.id, title: c.name }));
}

function whtItemsFor(l: EditableInvoiceLine) {
  return (props.withholdingTaxCodes ?? [])
    .filter((c) => c.isActive || c.id === l.withholdingTaxCodeId)
    .map((c) => ({ value: c.id, title: `${c.code} (${Number(c.rate)}%)` }));
}

function addLine() {
  emit('update:modelValue', [
    ...props.modelValue,
    {
      key: nextKey++,
      lineKind: 'PRODUCT',
      productId: null,
      productName: null,
      description: '',
      quantity: 1,
      uomId: null,
      unitPrice: null,
      discountPercent: 0,
      taxCodeId: null,
      withholdingTaxCodeId: null,
      analyticDistribution: null,
      deductiblePercent: 100,
    },
  ]);
}

function removeLine(key: number) {
  emit('update:modelValue', props.modelValue.filter((l) => l.key !== key));
}

function onProduct(key: number, productId: string | null) {
  update(key, { productId, uomId: null });
  if (productId) emit('product-selected', productId, key);
}
</script>

<template>
  <div>
    <div class="lines-scroll">
      <v-table class="wp-table lines-table">
        <thead>
          <tr>
            <th class="seq">#</th>
            <th>Product / description *</th>
            <th class="uom">Unit</th>
            <th class="num">Quantity *</th>
            <th class="num">Unit price *</th>
            <th class="disc">Discount %</th>
            <th v-if="showTax" class="tax">Tax (PPN)</th>
            <th v-if="showWithholding" class="tax">Withholding (PPh)</th>
            <th v-if="showAnalytic" class="tax">Analytic</th>
            <th class="period">Deferred date</th>
            <th v-if="vendor" class="disc">Professional %</th>
            <th class="num">Amount</th>
            <th v-if="!linked" class="act"><span class="sr-only">Actions</span></th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="(line, idx) in modelValue" :key="line.key" :class="{ deduction: line.lineKind === 'DOWN_PAYMENT_DEDUCTION' }">
            <td class="seq">{{ idx + 1 }}</td>
            <td>
              <template v-if="linked || line.lineKind !== 'PRODUCT'">
                <div class="fixed-name">{{ line.productName }}</div>
                <v-text-field
                  v-if="line.lineKind !== 'DOWN_PAYMENT_DEDUCTION'"
                  :model-value="line.description"
                  placeholder="Additional description"
                  density="compact"
                  variant="outlined"
                  hide-details
                  class="mt-1"
                  aria-label="Description"
                  @update:model-value="(v: string) => update(line.key, { description: v })"
                />
              </template>
              <template v-else>
                <v-autocomplete
                  :model-value="line.productId"
                  :items="productOptions"
                  placeholder="Select a product (optional)"
                  density="compact"
                  variant="outlined"
                  hide-details="auto"
                  clearable
                  :error-messages="errors?.[line.key]"
                  aria-label="Product"
                  @update:search="(v: string) => emit('search-products', v)"
                  @update:model-value="(v: string | null) => onProduct(line.key, v)"
                />
                <v-text-field
                  :model-value="line.description"
                  :placeholder="line.productId ? 'Additional description' : 'Description required for a line without a product'"
                  density="compact"
                  variant="outlined"
                  hide-details
                  class="mt-1"
                  aria-label="Description"
                  @update:model-value="(v: string) => update(line.key, { description: v })"
                />
              </template>
            </td>
            <td class="uom">
              <v-select
                v-if="!linked && line.lineKind === 'PRODUCT' && line.productId"
                :model-value="line.uomId"
                :items="uomOptionsFor(line.productId)"
                density="compact"
                variant="outlined"
                hide-details
                aria-label="Unit"
                @update:model-value="(v: string) => update(line.key, { uomId: v })"
              />
              <span v-else class="muted">—</span>
            </td>
            <template v-if="line.lineKind === 'DOWN_PAYMENT_DEDUCTION'">
              <td class="num">
                <v-checkbox
                  v-if="creditNote"
                  :model-value="givesBack(line)"
                  label="Give back"
                  density="compact"
                  hide-details
                  aria-label="Give the down payment deduction back"
                  @update:model-value="(v: boolean | null) => update(line.key, { reverseDownPayment: Boolean(v) })"
                />
                <template v-else>1</template>
              </td>
              <td class="num">{{ formatIdr(line.unitPrice) }}</td>
              <td class="disc">—</td>
            </template>
            <template v-else-if="isDiscountLine(line)">
              <td class="num">
                <v-text-field :model-value="line.quantity ?? ''" type="number" min="0" step="any" density="compact" variant="outlined" hide-details class="right" aria-label="Quantity" @update:model-value="(v: string) => update(line.key, { quantity: num(v) })" />
              </td>
              <td class="num">{{ formatIdr(line.unitPrice) }}</td>
              <td class="disc">—</td>
            </template>
            <template v-else>
              <td class="num">
                <v-text-field :model-value="line.quantity ?? ''" type="number" min="0" step="any" density="compact" variant="outlined" hide-details class="right" aria-label="Quantity" @update:model-value="(v: string) => update(line.key, { quantity: num(v) })" />
              </td>
              <td class="num">
                <v-text-field :model-value="line.unitPrice ?? ''" type="number" min="0" step="any" density="compact" variant="outlined" hide-details class="right" aria-label="Unit price" @update:model-value="(v: string) => update(line.key, { unitPrice: num(v) })" />
              </td>
              <td class="disc">
                <v-text-field :model-value="line.discountPercent ?? ''" type="number" min="0" max="100" step="any" density="compact" variant="outlined" hide-details class="right" aria-label="Discount percent" @update:model-value="(v: string) => update(line.key, { discountPercent: num(v) })" />
              </td>
            </template>
            <td v-if="showTax" class="tax">
              <v-select
                v-if="line.lineKind === 'PRODUCT' && !isDiscountLine(line)"
                :model-value="line.taxCodeId"
                :items="taxItemsFor(line)"
                placeholder="No VAT"
                clearable
                density="compact"
                variant="outlined"
                hide-details
                aria-label="Tax code"
                @update:model-value="(v: string | null) => update(line.key, { taxCodeId: v ?? null })"
              />
              <span v-else class="muted">—</span>
              <div v-if="line.taxCodeId && Number(amountsOf(line).taxAmount)" class="tax-amount">PPN {{ formatIdr(amountsOf(line).taxAmount) }}</div>
            </td>
            <td v-if="showWithholding" class="tax">
              <v-select
                v-if="line.lineKind === 'PRODUCT' && !isDiscountLine(line)"
                :model-value="line.withholdingTaxCodeId"
                :items="whtItemsFor(line)"
                placeholder="No PPh"
                clearable
                density="compact"
                variant="outlined"
                hide-details
                aria-label="Withholding tax code"
                @update:model-value="(v: string | null) => update(line.key, { withholdingTaxCodeId: v ?? null })"
              />
              <span v-else class="muted">—</span>
              <div v-if="line.withholdingTaxCodeId && Number(amountsOf(line).withholdingTaxAmount)" class="tax-amount">
                − PPh {{ formatIdr(amountsOf(line).withholdingTaxAmount) }}
              </div>
            </td>
            <td v-if="showAnalytic" class="tax">
              <AnalyticDistributionField
                v-if="line.lineKind === 'PRODUCT'"
                :model-value="line.analyticDistribution"
                :accounts="analyticAccounts ?? []"
                @update:model-value="(v: Record<string, number> | null) => update(line.key, { analyticDistribution: v })"
              />
              <span v-else class="muted">—</span>
            </td>
            <td class="period">
              <DeferredPeriodField
                v-if="canDefer(line)"
                :start="line.deferredStartDate ?? null"
                :end="line.deferredEndDate ?? null"
                @change="(deferredStartDate, deferredEndDate) => update(line.key, { deferredStartDate, deferredEndDate })"
              />
              <span v-else class="muted">—</span>
            </td>
            <td v-if="vendor" class="disc">
              <v-text-field v-if="canDefer(line)" :model-value="line.deductiblePercent ?? ''" type="number" min="0" max="100" step="any" density="compact" variant="outlined" hide-details class="right" aria-label="Professional percent" @update:model-value="(v: string) => update(line.key, { deductiblePercent: num(v) })" />
              <span v-else class="muted">—</span>
            </td>
            <td class="num amount">{{ formatIdr(amountsOf(line).totalAmount) }}</td>
            <td v-if="!linked" class="act">
              <v-btn icon="mdi-delete-outline" variant="text" size="small" color="error" :disabled="modelValue.length <= 1" aria-label="Delete line" @click="removeLine(line.key)" />
            </td>
          </tr>
        </tbody>
        <tfoot>
          <tr v-if="Number(totals.taxTotal) || Number(totals.withholdingTaxTotal)">
            <td :colspan="totalLabelColspan" class="total-label">Untaxed amount</td>
            <td class="num">{{ formatIdr(totals.untaxedTotal) }}</td>
            <td v-if="!linked" />
          </tr>
          <tr v-if="Number(totals.taxTotal)">
            <td :colspan="totalLabelColspan" class="total-label">VAT (PPN)</td>
            <td class="num">{{ formatIdr(Number(totals.taxTotal) + taxRounding) }}</td>
            <td v-if="!linked" />
          </tr>
          <tr v-if="Number(totals.withholdingTaxTotal)">
            <td :colspan="totalLabelColspan" class="total-label">Withholding Tax (PPh)</td>
            <td class="num">− {{ formatIdr(totals.withholdingTaxTotal) }}</td>
            <td v-if="!linked" />
          </tr>
          <tr v-if="lineRounding">
            <td :colspan="totalLabelColspan" class="total-label">Cash rounding</td>
            <td class="num">{{ formatIdr(lineRounding) }}</td>
            <td v-if="!linked" />
          </tr>
          <tr>
            <td :colspan="totalLabelColspan" class="total-label">Estimated total</td>
            <td class="num amount">{{ formatIdr(Number(totals.totalAmount) + roundingDifference) }}</td>
            <td v-if="!linked" />
          </tr>
        </tfoot>
      </v-table>
    </div>
    <v-btn v-if="!linked" variant="text" color="primary" prepend-icon="mdi-plus" class="text-none mt-2" @click="addLine">Add line</v-btn>
    <p class="hint">
      The server recalculates the final total: line amounts to 2 decimals; PPN and PPh per line are rounded to whole rupiah.
      <template v-if="!showTax">VAT (PPN) is only available for PKP companies.</template>
      <template v-if="creditNote && modelValue.some((l) => l.lineKind === 'DOWN_PAYMENT_DEDUCTION')">
        The down payment deduction is given back by default only by the credit note that completes the credit of the invoice; tick Give back to return it earlier.
      </template>
    </p>
  </div>
</template>

<style scoped>
.lines-scroll {
  /* positioned so the sr-only labels inside scroll with the table instead of widening the page */
  position: relative;
  overflow-x: auto;
  border: 1px solid var(--erp-border);
  border-radius: var(--erp-radius-md);
}

.lines-table {
  /* look comes from .wp-table (styles/workspace-pages.css) */
  --wp-min-width: 1160px;
  --wp-td-pad: 8px 12px;
  --wp-td-valign: top;
  --wp-foot-weight: 400;
  --wp-foot-bg: transparent;
}

.period {
  width: 160px;
}

.seq {
  width: 40px;
  text-align: left;
  color: var(--erp-text-muted);
  padding-top: 16px !important;
}

.uom {
  width: 150px;
}

.num {
  width: 150px;
  text-align: left;
  font-variant-numeric: tabular-nums;
}

.disc {
  width: 110px;
}

.act {
  width: 52px;
}

.tax {
  width: 210px;
}

.tax-amount {
  margin-top: 4px;
  font-size: 12px;
  color: var(--erp-text-secondary);
  font-variant-numeric: tabular-nums;
}

.amount {
  padding-top: 16px !important;
  font-weight: 600;
}

.fixed-name {
  font-weight: 500;
  padding-top: 8px;
}

.deduction td {
  color: var(--erp-status-error);
}

.muted {
  color: var(--erp-text-muted);
  display: inline-block;
  padding-top: 8px;
}

.right :deep(input) {
  text-align: left;
  font-variant-numeric: tabular-nums;
}

.total-label {
  text-align: left;
  color: var(--erp-text-secondary);
  font-weight: 600;
}

.hint {
  font-size: 12px;
  color: var(--erp-text-secondary);
  margin: 8px 0 0;
}

.sr-only {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip: rect(0 0 0 0);
}
</style>
