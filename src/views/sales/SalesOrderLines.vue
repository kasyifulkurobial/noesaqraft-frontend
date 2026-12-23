<script setup lang="ts">
import AnalyticDistributionField from '@/features/accounting/components/AnalyticDistributionField.vue';
import type { AnalyticAccountDto } from '@nusa-erp/core-manifest';
import { ref, reactive, computed, onMounted, watch } from 'vue';
import { useRouter } from 'vue-router';
import { computeTaxedLine, type TaxCodeDto, type PriceListDto } from '@nusa-erp/core-manifest';
import { useProductsStore } from '@/stores/products';
import { useWorkspaceStore } from '@/stores/workspace';
import LineTaxCell from '@/components/erp/LineTaxCell.vue';
import NumberField from '@/components/common/NumberField.vue';
import { AMOUNT_MAX, QUANTITY_DECIMALS, QUANTITY_MAX } from '@/components/common/number-limits';
import { quantityDecimals } from '@/features/products/uom-precision';
import ToneChip from '@/components/common/ToneChip.vue';
import { useProductSearch } from '@/features/products/useProductSearch';
import { useTruncation } from '@/composables/useTruncation';
import { priceListsApi } from '@/features/products/price-lists.service';
import { productsApiService } from '@/features/products/products.service';
import { lineCost, lineMarginOf } from '@/features/sales/line-margin';
import { customDescription } from '@/features/sales/line-description';

export interface EditableOrderLine {
  id?: string;
  /** REWARD: a discount line written by the server from a Promotion (read-only here) */
  lineType?: 'PRODUCT' | 'SECTION' | 'NOTE' | 'REWARD';
  loyaltyProgramId?: string | null;
  isOptional?: boolean;
  productId: string | null;
  productNameSnapshot?: string;
  productSkuSnapshot?: string | null;
  description: string;
  quantity: number;
  uomId: string;
  uomNameSnapshot?: string | null;
  unitPrice: number;
  discountPercent: number;
  costPrice?: number | string;
  /** Cost of the product per unit of the line (what the server uses when no cost is typed) */
  autoCost?: number;
  margin?: number | string;
  marginPercent?: number | string;
  /** PPN (Phase 17.2): code while editing; name and stored amount for read-only lines */
  taxCodeId?: string | null;
  taxName?: string | null;
  taxAmount?: string | number;
  /** Analytic distribution { accountId: percent } (Phase 18.8) */
  analyticDistribution?: Record<string, number> | null;
  /** Confirmed orders: what has moved so far, in the unit of the line */
  deliveredQuantity?: string;
  invoicedQuantity?: string;
  returnedQuantity?: string | null;
}

const props = withDefaults(
  defineProps<{
    modelValue: EditableOrderLine[];
    readonly?: boolean;
    /** Sale tax codes (empty for a non-PKP company: no tax column) */
    taxCodes?: TaxCodeDto[];
    /** Analytic accounts for the Analytic column (hidden when empty and no line is tagged) */
    analyticAccounts?: AnalyticAccountDto[];
    priceListId?: string | null;
    /** Lines of a confirmed order: read-only Delivered and Invoiced columns */
    showDelivery?: boolean;
    /** A discount (reward) line shows a remove button; the parent asks the server to remove it */
    rewardsRemovable?: boolean;
  }>(),
  {
    readonly: false,
    taxCodes: () => [],
    analyticAccounts: () => [],
    priceListId: null,
    showDelivery: false,
    rewardsRemovable: false,
  },
);

const emit = defineEmits<{
  (e: 'update:modelValue', value: EditableOrderLine[]): void;
  (e: 'remove-reward', line: EditableOrderLine): void;
}>();

const REWARD_TONE = { label: 'Reward', color: 'var(--erp-status-success)', bg: 'var(--erp-status-success-bg)' };

const showAnalytic = computed(() => props.analyticAccounts.length > 0 || props.modelValue.some((l) => l.analyticDistribution));
const showTax = computed(() => props.taxCodes.length > 0 || props.modelValue.some((l) => l.taxCodeId));
const codeById = computed(() => new Map(props.taxCodes.map((c) => [c.id, c])));

// Cost and margin are optional columns (as in Odoo): off until the user asks for them, remembered per browser
const COLUMNS_KEY = 'nusa_sales_line_columns';
const optional = reactive<{ cost: boolean; margin: boolean }>({ cost: false, margin: false });
try {
  Object.assign(optional, JSON.parse(localStorage.getItem(COLUMNS_KEY) ?? '{}'));
} catch {
  // A damaged preference is ignored
}
watch(optional, () => localStorage.setItem(COLUMNS_KEY, JSON.stringify(optional)));

/** Column widths in px; the product column takes what is left (at least PRODUCT_MIN) */
const WIDTHS = { seq: 36, qty: 92, uom: 124, price: 120, disc: 80, cost: 124, margin: 132, tax: 124, analytic: 108, delivered: 92, invoiced: 92, total: 136, action: 44 };
const PRODUCT_MIN = 260;
const visible = computed(() => ({
  delivered: props.showDelivery,
  invoiced: props.showDelivery,
  cost: optional.cost,
  margin: optional.margin,
  tax: showTax.value,
  analytic: showAnalytic.value,
}));
const columnCount = computed(() => 8 + Object.values(visible.value).filter(Boolean).length);
const tableMinWidth = computed(() => {
  const fixed = WIDTHS.seq + WIDTHS.qty + WIDTHS.uom + WIDTHS.price + WIDTHS.disc + WIDTHS.total + WIDTHS.action;
  const extra = (Object.keys(visible.value) as Array<keyof typeof visible.value>).reduce((sum, k) => sum + (visible.value[k] ? WIDTHS[k] : 0), 0);
  return PRODUCT_MIN + fixed + extra;
});

/** Same calculation as the server (core-manifest tax-calc). */
function amountsOf(line: EditableOrderLine) {
  if (line.lineType === 'SECTION' || line.lineType === 'NOTE') {
    return { subtotal: '0.00', taxAmount: '0.00', totalAmount: '0.00' };
  }
  const code = line.taxCodeId ? codeById.value.get(line.taxCodeId) : undefined;
  return computeTaxedLine({
    quantity: Number(line.quantity) || 0,
    unitPrice: Number(line.unitPrice) || 0,
    discountPercent: Number(line.discountPercent) || 0,
    tax: code ?? null,
  });
}

/** Margin as the server computes it; a saved line shows the stored values */
function marginOf(line: EditableOrderLine) {
  if (props.readonly && line.margin !== undefined) {
    return { cost: lineCost(line), margin: Number(line.margin) || 0, percent: Number(line.marginPercent) || 0 };
  }
  return lineMarginOf(line, props.taxCodes);
}

const router = useRouter();
const workspaceStore = useWorkspaceStore();
const productsStore = useProductsStore();
const productSearch = useProductSearch({ canBeSold: true });
const { truncated, track } = useTruncation();

function patchLine(index: number, patch: Partial<EditableOrderLine>) {
  const updated = [...props.modelValue];
  const current = updated[index];
  if (!current) return;
  updated[index] = { ...current, ...patch };
  emit('update:modelValue', updated);
}

function openProductMaster(productId: string | null, productName?: string) {
  if (!productId) return;
  workspaceStore.openTab(
    {
      moduleId: 'products',
      viewId: 'products-detail',
      recordId: productId,
      title: productName || 'Product',
      icon: 'mdi-package-variant-closed',
      path: `/products/${productId}`,
      closable: true,
    },
    { root: false },
  );
  router.push(`/products/${productId}`);
}

onMounted(async () => {
  if (productsStore.products.length === 0) {
    await productsStore.fetchProducts({ canBeSold: true, isActive: true, limit: 100 });
  }
  if (productsStore.uoms.length === 0) {
    await productsStore.fetchUoms();
  }
});

const costOfProduct = (p: { averageCost?: string | null; purchasePrice: string | null }) =>
  Number(p.averageCost) > 0 ? Number(p.averageCost) : Number(p.purchasePrice) || 0;

// Products of existing lines may be outside the loaded page; they are listed from the line snapshot so the select shows a name
const productOptions = computed(() => {
  const options = productSearch.merged(productsStore.products).map((p) => ({
    id: p.id,
    name: p.name,
    sku: p.internalReference || '',
    salePrice: p.salePrice ? Number(p.salePrice) : 0,
    cost: costOfProduct(p),
    uomId: p.baseUomId,
    uomName: p.baseUomName || '',
    displayName: p.internalReference ? `[${p.internalReference}] ${p.name}` : p.name,
    taxCodeId: p.saleTaxCodeId as string | null,
  }));
  for (const line of props.modelValue) {
    if (!line.productId || !line.productNameSnapshot || options.some((o) => o.id === line.productId)) continue;
    const sku = line.productSkuSnapshot || '';
    options.push({
      id: line.productId,
      name: line.productNameSnapshot,
      sku,
      salePrice: Number(line.unitPrice) || 0,
      cost: lineCost(line),
      uomId: line.uomId,
      uomName: line.uomNameSnapshot || '',
      displayName: sku ? `[${sku}] ${line.productNameSnapshot}` : line.productNameSnapshot,
      taxCodeId: line.taxCodeId ?? null,
    });
  }
  return options;
});

const uomOptions = computed(() => productsStore.uoms.map((u) => ({ id: u.id, name: u.name, symbol: u.symbol })));
/** A quantity counts in the decimals of its unit (whole pieces for a unit that is not divisible), never fewer than it already has */
const quantityDecimalsOf = (line: EditableOrderLine) => quantityDecimals(productsStore.uoms.find((u) => u.id === line.uomId)?.roundingPrecision, line.quantity, QUANTITY_DECIMALS);

function formatIDR(val: number | string | null | undefined): string {
  const num = typeof val === 'string' ? parseFloat(val) : (val ?? 0);
  if (Number.isNaN(num)) return 'Rp 0';
  return new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', minimumFractionDigits: 0, maximumFractionDigits: 0 }).format(num);
}

const formatQuantity = (value: string | number | null | undefined) => Number(value ?? 0).toLocaleString('id-ID', { maximumFractionDigits: 4 });

function calculateLineGross(line: EditableOrderLine): number {
  if (line.lineType === 'SECTION' || line.lineType === 'NOTE') return 0;
  return (Number(line.quantity) || 0) * (Number(line.unitPrice) || 0);
}

function calculateLineNet(line: EditableOrderLine): number {
  const discPercent = Math.min(100, Math.max(0, Number(line.discountPercent) || 0));
  return calculateLineGross(line) * (1 - discPercent / 100);
}

// A new line has no product and no unit: both come from the product that is chosen
function handleAddProduct() {
  emit('update:modelValue', [
    ...props.modelValue,
    { lineType: 'PRODUCT', isOptional: false, productId: null, productNameSnapshot: '', productSkuSnapshot: '', description: '', quantity: 1, uomId: '', unitPrice: 0, discountPercent: 0 },
  ]);
}

function handleAddSection() {
  emit('update:modelValue', [
    ...props.modelValue,
    { lineType: 'SECTION', isOptional: false, productId: null, productNameSnapshot: 'Section Header', description: 'Section Header', quantity: 0, uomId: '', unitPrice: 0, discountPercent: 0 },
  ]);
}

function handleAddNote() {
  emit('update:modelValue', [
    ...props.modelValue,
    { lineType: 'NOTE', isOptional: false, productId: null, productNameSnapshot: '', description: 'Note:', quantity: 0, uomId: '', unitPrice: 0, discountPercent: 0 },
  ]);
}

function handleRemoveLine(index: number) {
  const updated = [...props.modelValue];
  updated.splice(index, 1);
  emit('update:modelValue', updated);
}

// -------------------------------------------------------------
// PRICELIST AUTO-CALCULATION (Odoo Parity)
// -------------------------------------------------------------
const activePriceList = ref<PriceListDto | null>(null);

async function loadPriceList(id: string | null | undefined) {
  if (!id) {
    activePriceList.value = null;
    return;
  }
  try {
    activePriceList.value = await priceListsApi.getPriceList(id);
  } catch (err) {
    console.error('Failed to load pricelist:', err);
    activePriceList.value = null;
  }
}

watch(
  () => props.priceListId,
  async (newId) => {
    await loadPriceList(newId);
    recomputePricelistForLines();
  },
  { immediate: true },
);

function getPricelistRule(productId: string | null, quantity: number) {
  if (!activePriceList.value || !activePriceList.value.items || !productId) return null;
  const product = productsStore.products.find((p) => p.id === productId);
  const templateId = (product as any)?.templateId;

  const matches = activePriceList.value.items.filter((i) => {
    const targetMatch = i.productId === productId || (templateId && i.templateId === templateId);
    if (!targetMatch) return false;
    const minQty = Math.max(0.0001, Number(i.minQuantity) || 1);
    return quantity >= minQty;
  });

  if (matches.length === 0) return null;
  matches.sort((a, b) => {
    const aProd = a.productId ? 1 : 0;
    const bProd = b.productId ? 1 : 0;
    if (aProd !== bProd) return bProd - aProd;
    return (Number(b.minQuantity) || 1) - (Number(a.minQuantity) || 1);
  });
  return matches[0];
}

/** Base unit, sale price and cost of products that are not in the loaded catalog (read when needed) */
const fetchedBaseUom = ref<Record<string, string>>({});
const fetchedSalePrice = ref<Record<string, number>>({});
const fetchedCost = ref<Record<string, number>>({});

/** How many units of the product one unit of the line is (a dozen of a product priced per piece = 12) */
function unitRatio(line: { productId: string | null; uomId: string }): number {
  // A product of an opened order may not be in the loaded catalog: its own unit is then read from the product itself
  const baseUomId = (line.productId && fetchedBaseUom.value[line.productId]) || productOptions.value.find((p) => p.id === line.productId)?.uomId;
  const base = productsStore.uoms.find((u) => u.id === baseUomId);
  const chosen = productsStore.uoms.find((u) => u.id === line.uomId);
  const ratio = base && chosen ? Number(chosen.conversionFactor) / Number(base.conversionFactor) : 1;
  return Number.isFinite(ratio) && ratio > 0 ? ratio : 1;
}

function resolveLinePrice(productId: string | null, quantity: number, defaultSalePrice: number): number {
  const rule = getPricelistRule(productId, quantity);
  if (!rule) return defaultSalePrice;
  if (rule.fixedPrice !== null && rule.fixedPrice !== undefined) {
    return Number(rule.fixedPrice);
  }
  if (rule.discountPercent !== null && rule.discountPercent !== undefined) {
    return defaultSalePrice * (1 - Number(rule.discountPercent) / 100);
  }
  return defaultSalePrice;
}

/** The catalog price of a line, per unit of the line */
function catalogPrice(line: { productId: string | null; uomId: string }, quantity: number, salePrice: number): number {
  return Math.round(resolveLinePrice(line.productId, quantity, salePrice) * unitRatio(line) * 100) / 100;
}

/** The cost of a line follows its product and unit until a cost is typed (Odoo `_compute_purchase_price`) */
function autoCostOf(line: { productId: string | null; uomId: string }, productCost: number): number {
  return Math.round(productCost * unitRatio(line) * 10000) / 10000;
}

function recomputePricelistForLines() {
  if (!props.modelValue || props.modelValue.length === 0) return;
  const updated = [...props.modelValue];
  let changed = false;
  for (let i = 0; i < updated.length; i++) {
    const line = updated[i];
    if (!line || line.lineType === 'SECTION' || line.lineType === 'NOTE' || !line.productId) continue;
    const prod = productOptions.value.find((p) => p.id === line.productId);
    const basePrice = prod?.salePrice ?? line.unitPrice;
    const newPrice = catalogPrice(line, line.quantity, basePrice);
    if (newPrice !== line.unitPrice) {
      updated[i] = { ...line, unitPrice: newPrice };
      changed = true;
    }
  }
  if (changed) {
    emit('update:modelValue', updated);
  }
}

// Lines that arrive without a cost (a template, a copy) get the cost of their product so the margin preview is complete
async function fillMissingCosts() {
  if (props.readonly) return;
  for (let i = 0; i < props.modelValue.length; i++) {
    const line = props.modelValue[i];
    if (!line?.productId || line.lineType === 'SECTION' || line.lineType === 'NOTE') continue;
    if ((line.costPrice !== undefined && line.costPrice !== null && line.costPrice !== '') || line.autoCost !== undefined) continue;
    let cost = productOptions.value.find((p) => p.id === line.productId)?.cost;
    if (cost === undefined) {
      cost = fetchedCost.value[line.productId];
      if (cost === undefined) {
        try {
          const detail = await productsApiService.getProductById(line.productId);
          cost = costOfProduct(detail);
          fetchedCost.value = { ...fetchedCost.value, [line.productId]: cost };
          fetchedBaseUom.value = { ...fetchedBaseUom.value, [line.productId]: detail.baseUomId };
        } catch {
          continue;
        }
      }
    }
    const current = props.modelValue[i];
    if (current?.productId === line.productId && current.autoCost === undefined) patchLine(i, { autoCost: autoCostOf(current, cost) });
  }
}

watch(() => props.modelValue.map((l) => `${l.productId}|${l.uomId}|${l.autoCost}`).join(), fillMissingCosts, { immediate: true });

function handleProductChange(lineIndex: number, productId: string | null) {
  const current = props.modelValue[lineIndex];
  if (!current) return;
  if (!productId) {
    patchLine(lineIndex, { productId: null, productNameSnapshot: '', productSkuSnapshot: '', autoCost: undefined });
    return;
  }

  const selected = productOptions.value.find((p) => p.id === productId);
  if (!selected) return;
  const line: EditableOrderLine = {
    ...current,
    productId: selected.id,
    // Odoo sale_margin: the cost of a line follows its product and unit (typed again by hand, it is kept)
    costPrice: undefined,
    productNameSnapshot: selected.name,
    productSkuSnapshot: selected.sku || null,
    description: '',
    uomId: selected.uomId || current.uomId,
    uomNameSnapshot: selected.uomId ? selected.uomName : current.uomNameSnapshot,
  };
  line.unitPrice = catalogPrice(line, line.quantity, selected.salePrice);
  line.autoCost = autoCostOf(line, selected.cost);
  // The product's default sale tax, when the company may use it
  if (selected.taxCodeId && codeById.value.get(selected.taxCodeId)?.isActive) line.taxCodeId = selected.taxCodeId;
  const updated = [...props.modelValue];
  updated[lineIndex] = line;
  emit('update:modelValue', updated);
}

/** The text of the product field after a pick is the product's own name: that is not a search */
function onProductSearch(line: EditableOrderLine, term: string | null) {
  const text = term?.trim().slice(0, 100);
  if (!text) return;
  const chosen = productOptions.value.find((p) => p.id === line.productId)?.displayName;
  if (text === chosen?.trim().slice(0, 100)) return;
  productSearch.search(text);
}

function handleQuantityChange(lineIndex: number, value: number | null) {
  const line = props.modelValue[lineIndex];
  if (!line || value === null) return;
  const patch: Partial<EditableOrderLine> = { quantity: value };
  // A quantity tier of the price list may change the price; otherwise a price typed by hand stays
  if (line.productId && getPricelistRule(line.productId, line.quantity) !== getPricelistRule(line.productId, value)) {
    const prod = productOptions.value.find((p) => p.id === line.productId);
    patch.unitPrice = catalogPrice(line, value, prod?.salePrice ?? line.unitPrice);
  }
  patchLine(lineIndex, patch);
}

/** A new unit reprices the line: the price of the product is per its own unit (a dozen costs twelve pieces) */
async function handleUomChange(lineIndex: number, uomId: string) {
  const line = props.modelValue[lineIndex];
  if (!line) return;
  const inCatalog = !!line.productId && productSearch.merged(productsStore.products).some((p) => p.id === line.productId);
  if (line.productId && !inCatalog && !fetchedBaseUom.value[line.productId]) {
    try {
      const detail = await productsApiService.getProductById(line.productId);
      fetchedBaseUom.value = { ...fetchedBaseUom.value, [line.productId]: detail.baseUomId };
      fetchedSalePrice.value = { ...fetchedSalePrice.value, [line.productId]: Number(detail.salePrice) || 0 };
      fetchedCost.value = { ...fetchedCost.value, [line.productId]: costOfProduct(detail) };
    } catch {
      return; // without the product's own unit the price is left as it is
    }
  }
  const next: EditableOrderLine = { ...line, uomId, uomNameSnapshot: uomOptions.value.find((u) => u.id === uomId)?.name ?? line.uomNameSnapshot, costPrice: undefined };
  if (next.productId && next.lineType !== 'SECTION' && next.lineType !== 'NOTE') {
    const prod = productOptions.value.find((p) => p.id === next.productId);
    next.unitPrice = catalogPrice(next, next.quantity, fetchedSalePrice.value[next.productId] || prod?.salePrice || next.unitPrice);
    next.autoCost = autoCostOf(next, (fetchedCost.value[next.productId] ?? prod?.cost) || 0);
  }
  const updated = [...props.modelValue];
  updated[lineIndex] = next;
  emit('update:modelValue', updated);
}

/** Only text of its own is shown below the product name */
const extraDescription = (line: EditableOrderLine) => customDescription(line.description, line.productNameSnapshot, line.productSkuSnapshot).trim();

function setText(index: number, text: string) {
  patchLine(index, { description: text, productNameSnapshot: text });
}
</script>

<template>
  <div class="sales-lines">
    <div class="wp-table-scroll">
      <v-table class="wp-table lines-table" :class="{ editable: !readonly }" :style="{ '--wp-min-width': `${tableMinWidth}px` }">
        <thead>
          <tr>
            <th class="col-seq">No.</th>
            <th>Product and description</th>
            <th class="col-qty">Quantity</th>
            <th v-if="visible.delivered" class="col-delivered">Delivered</th>
            <th v-if="visible.invoiced" class="col-invoiced">Invoiced</th>
            <th class="col-uom">Unit</th>
            <th class="col-price">Unit price</th>
            <th class="col-disc">Discount %</th>
            <th v-if="visible.cost" class="col-cost">Cost</th>
            <th v-if="visible.margin" class="col-margin">Margin</th>
            <th v-if="visible.tax" class="col-tax">Tax</th>
            <th v-if="visible.analytic" class="col-analytic">Analytic</th>
            <th class="col-total">Amount</th>
            <th class="col-action">
              <v-menu :close-on-content-click="false" location="bottom end">
                <template #activator="{ props: menu }">
                  <v-btn v-bind="menu" icon="mdi-tune-variant" variant="text" size="small" aria-label="Optional columns" />
                </template>
                <v-card min-width="180" class="pa-2">
                  <div class="columns-title">Optional columns</div>
                  <v-checkbox v-model="optional.cost" label="Cost" density="compact" hide-details color="primary" />
                  <v-checkbox v-model="optional.margin" label="Margin" density="compact" hide-details color="primary" />
                </v-card>
              </v-menu>
            </th>
          </tr>
        </thead>
        <tbody>
          <tr v-if="modelValue.length === 0 && readonly">
            <td :colspan="columnCount" class="empty-cell">
              <span class="wp-muted">No order lines yet.</span>
            </td>
          </tr>

          <template v-for="(line, idx) in modelValue" :key="idx">
            <!-- SECTION ROW -->
            <tr v-if="line.lineType === 'SECTION'" class="section-row">
              <td class="col-seq seq">{{ idx + 1 }}</td>
              <td :colspan="columnCount - 2" class="section-content">
                <div v-if="readonly" class="section-title-readonly">
                  <v-icon size="small" color="primary" class="mr-1">mdi-format-title</v-icon>
                  {{ line.productNameSnapshot || line.description || 'Section' }}
                </div>
                <div v-else class="d-flex align-center gap-2">
                  <v-icon size="small" color="primary">mdi-format-title</v-icon>
                  <v-text-field
                    :model-value="line.description"
                    placeholder="Section title (e.g. Hardware, Services)..."
                    variant="plain"
                    density="compact"
                    hide-details
                    aria-label="Section title"
                    class="section-input font-weight-bold"
                    @update:model-value="setText(idx, $event)"
                  />
                </div>
              </td>
              <td class="col-action">
                <v-tooltip v-if="!readonly" text="Delete section" location="top">
                  <template #activator="{ props: tip }">
                    <v-btn v-bind="tip" icon="mdi-delete-outline" variant="text" color="error" size="small" aria-label="Delete section" @click="handleRemoveLine(idx)" />
                  </template>
                </v-tooltip>
              </td>
            </tr>

            <!-- NOTE ROW -->
            <tr v-else-if="line.lineType === 'NOTE'" class="note-row">
              <td class="col-seq seq">{{ idx + 1 }}</td>
              <td :colspan="columnCount - 2" class="note-content">
                <div v-if="readonly" class="note-text-readonly wp-muted font-italic">
                  <v-icon size="small" color="grey" class="mr-1">mdi-note-text-outline</v-icon>
                  {{ line.description }}
                </div>
                <div v-else class="d-flex align-start gap-2">
                  <v-icon size="small" color="grey" class="mt-1">mdi-note-text-outline</v-icon>
                  <v-textarea
                    :model-value="line.description"
                    placeholder="Add a note or special instructions..."
                    variant="plain"
                    density="compact"
                    rows="1"
                    auto-grow
                    hide-details
                    aria-label="Note"
                    class="note-input font-italic"
                    @update:model-value="setText(idx, $event)"
                  />
                </div>
              </td>
              <td class="col-action">
                <v-tooltip v-if="!readonly" text="Delete note" location="top">
                  <template #activator="{ props: tip }">
                    <v-btn v-bind="tip" icon="mdi-delete-outline" variant="text" color="error" size="small" aria-label="Delete note" @click="handleRemoveLine(idx)" />
                  </template>
                </v-tooltip>
              </td>
            </tr>

            <!-- REWARD ROW: a discount line the server owns (Promotions) -->
            <tr v-else-if="line.lineType === 'REWARD'" class="reward-row">
              <td class="col-seq seq">{{ idx + 1 }}</td>
              <td class="col-product">
                <div class="d-flex align-start gap-2">
                  <ToneChip :tone="REWARD_TONE" />
                  <span class="wp-strong line-name">{{ line.productNameSnapshot || line.description }}</span>
                </div>
              </td>
              <td class="col-qty"><span class="wp-num">{{ formatQuantity(line.quantity) }}</span></td>
              <td v-if="visible.delivered" class="col-delivered"><span class="wp-muted">—</span></td>
              <td v-if="visible.invoiced" class="col-invoiced"><span class="wp-muted">—</span></td>
              <td class="col-uom"><span class="wp-muted">—</span></td>
              <td class="col-price"><span class="wp-num">{{ formatIDR(line.unitPrice) }}</span></td>
              <td class="col-disc"><span class="wp-muted">—</span></td>
              <td v-if="visible.cost" class="col-cost"><span class="wp-muted">—</span></td>
              <td v-if="visible.margin" class="col-margin"><span class="wp-muted">—</span></td>
              <td v-if="visible.tax" class="col-tax">
                <LineTaxCell :model-value="line.taxCodeId" :codes="taxCodes" readonly :tax-name="line.taxName" :tax-amount="readonly ? line.taxAmount : amountsOf(line).taxAmount" />
              </td>
              <td v-if="visible.analytic" class="col-analytic"><span class="wp-muted">—</span></td>
              <td class="col-total">
                <div class="wp-num wp-strong">{{ formatIDR(readonly ? calculateLineNet(line) : Number(amountsOf(line).totalAmount)) }}</div>
              </td>
              <td class="col-action">
                <v-tooltip v-if="rewardsRemovable" text="Remove discount" location="top">
                  <template #activator="{ props: tip }">
                    <v-btn v-bind="tip" icon="mdi-close" variant="text" size="small" aria-label="Remove discount" @click="emit('remove-reward', line)" />
                  </template>
                </v-tooltip>
              </td>
            </tr>

            <!-- REGULAR PRODUCT ROW -->
            <tr v-else :class="{ 'optional-row': line.isOptional }">
              <td class="col-seq seq">{{ idx + 1 }}</td>

              <td class="col-product">
                <template v-if="readonly">
                  <div class="d-flex align-start gap-1">
                    <span class="wp-strong line-name">{{ line.productNameSnapshot || line.description || 'Custom item' }}</span>
                    <v-tooltip v-if="line.productId" text="Open master product" location="top">
                      <template #activator="{ props: tip }">
                        <v-btn
                          v-bind="tip"
                          icon="mdi-arrow-top-right"
                          variant="text"
                          size="x-small"
                          color="primary"
                          class="product-link-btn"
                          aria-label="Open master product"
                          @click="openProductMaster(line.productId, line.productNameSnapshot)"
                        />
                      </template>
                    </v-tooltip>
                    <v-chip v-if="line.isOptional" size="x-small" color="amber-darken-3" variant="tonal">Optional</v-chip>
                  </div>
                  <div v-if="line.productSkuSnapshot" class="wp-muted line-name">{{ line.productSkuSnapshot }}</div>
                  <div v-if="extraDescription(line)" class="wp-muted line-name">{{ extraDescription(line) }}</div>
                </template>
                <template v-else>
                  <div class="line-product-cell d-flex align-start gap-1">
                    <div class="line-product-inputs flex-grow-1 d-flex flex-column gap-1">
                      <v-autocomplete
                        :model-value="line.productId"
                        :items="productOptions"
                        item-title="displayName"
                        item-value="id"
                        placeholder="Select a product"
                        variant="outlined"
                        density="compact"
                        hide-details
                        clearable
                        aria-label="Product"
                        class="w-100"
                        @update:search="onProductSearch(line, $event)"
                        @update:model-value="handleProductChange(idx, $event)"
                      >
                        <template #selection="{ item }">
                          <span :ref="(el) => track(`product-${idx}`, el)" class="selection-text">{{ item.title }}</span>
                          <v-tooltip :disabled="!truncated[`product-${idx}`]" activator="parent" location="top" :text="item.title" />
                        </template>
                      </v-autocomplete>
                      <v-textarea
                        :model-value="line.description"
                        placeholder="Description or specification"
                        variant="outlined"
                        density="compact"
                        rows="1"
                        auto-grow
                        hide-details
                        aria-label="Description"
                        class="w-100"
                        @update:model-value="patchLine(idx, { description: $event })"
                      />
                    </div>
                    <div class="line-product-actions d-flex align-center flex-shrink-0 pt-1">
                      <v-tooltip v-if="line.productId" text="Open master product" location="top">
                        <template #activator="{ props: tip }">
                          <v-btn
                            v-bind="tip"
                            icon="mdi-arrow-top-right"
                            variant="text"
                            size="small"
                            color="primary"
                            class="product-link-btn"
                            aria-label="Open master product"
                            @click="openProductMaster(line.productId, line.productNameSnapshot)"
                          />
                        </template>
                      </v-tooltip>
                      <v-tooltip :text="line.isOptional ? 'Optional item (excluded from order totals)' : 'Mark as optional item'" location="top">
                        <template #activator="{ props: tip }">
                          <v-btn
                            v-bind="tip"
                            :icon="line.isOptional ? 'mdi-star' : 'mdi-star-outline'"
                            :color="line.isOptional ? 'amber-darken-3' : 'grey'"
                            variant="text"
                            size="small"
                            aria-label="Toggle optional"
                            @click="patchLine(idx, { isOptional: !line.isOptional })"
                          />
                        </template>
                      </v-tooltip>
                    </div>
                  </div>
                </template>
              </td>

              <td class="col-qty">
                <span v-if="readonly" class="wp-num">{{ formatQuantity(line.quantity) }}</span>
                <NumberField v-else :model-value="line.quantity" :min="0.0001" :max="QUANTITY_MAX" :decimals="quantityDecimalsOf(line)" density="compact" hide-details aria-label="Quantity" @update:model-value="handleQuantityChange(idx, $event)" />
              </td>

              <td v-if="visible.delivered" class="col-delivered">
                <span class="wp-num">{{ formatQuantity(line.deliveredQuantity) }}</span>
                <div v-if="Number(line.returnedQuantity) > 0" class="wp-muted wp-num note-small">Returned {{ formatQuantity(line.returnedQuantity) }}</div>
              </td>

              <td v-if="visible.invoiced" class="col-invoiced">
                <span class="wp-num">{{ formatQuantity(line.invoicedQuantity) }}</span>
              </td>

              <td class="col-uom">
                <span v-if="readonly">{{ line.uomNameSnapshot || '—' }}</span>
                <v-autocomplete
                  v-else
                  :model-value="line.uomId || null"
                  :items="uomOptions"
                  item-title="name"
                  item-value="id"
                  variant="outlined"
                  density="compact"
                  hide-details
                  aria-label="Unit"
                  @update:model-value="handleUomChange(idx, $event)"
                >
                  <template #item="{ props: itemProps, item }">
                    <v-list-item v-bind="itemProps" :title="item.raw.name" :subtitle="item.raw.symbol" />
                  </template>
                </v-autocomplete>
              </td>

              <td class="col-price">
                <span v-if="readonly" class="wp-num">{{ formatIDR(line.unitPrice) }}</span>
                <NumberField v-else :model-value="line.unitPrice" :min="0" :max="AMOUNT_MAX" :empty-value="0" density="compact" hide-details aria-label="Unit price" @update:model-value="patchLine(idx, { unitPrice: $event ?? 0 })" />
              </td>

              <td class="col-disc">
                <span v-if="readonly" class="wp-num">{{ Number(line.discountPercent) ? `${Number(line.discountPercent)}%` : '—' }}</span>
                <NumberField v-else :model-value="line.discountPercent" :min="0" :max="100" :empty-value="0" density="compact" hide-details aria-label="Discount percent" @update:model-value="patchLine(idx, { discountPercent: $event ?? 0 })" />
              </td>

              <td v-if="visible.cost" class="col-cost">
                <span v-if="readonly" class="wp-num">{{ formatIDR(marginOf(line).cost) }}</span>
                <NumberField
                  v-else
                  :model-value="lineCost(line)"
                  :min="0"
                  nullable
                  aria-label="Cost price"
                  @update:model-value="patchLine(idx, { costPrice: $event ?? undefined })"
                />
              </td>

              <td v-if="visible.margin" class="col-margin">
                <div class="wp-num" :class="marginOf(line).margin < 0 ? 'text-error' : marginOf(line).margin > 0 ? 'text-success' : 'wp-muted'">
                  <v-icon v-if="marginOf(line).margin < 0" icon="mdi-alert-circle" size="14" aria-label="Selling below cost" />
                  {{ formatIDR(marginOf(line).margin) }}
                </div>
                <div class="wp-num wp-muted note-small">{{ marginOf(line).percent.toFixed(1) }}%</div>
              </td>

              <td v-if="visible.tax" class="col-tax">
                <LineTaxCell
                  :model-value="line.taxCodeId"
                  :codes="taxCodes"
                  :readonly="readonly"
                  :tax-name="line.taxName"
                  :tax-amount="readonly ? line.taxAmount : amountsOf(line).taxAmount"
                  @update:model-value="patchLine(idx, { taxCodeId: $event })"
                />
              </td>

              <td v-if="visible.analytic" class="col-analytic">
                <span v-if="readonly && !line.analyticDistribution" class="wp-muted">—</span>
                <AnalyticDistributionField
                  v-else
                  :model-value="line.analyticDistribution"
                  :accounts="analyticAccounts"
                  :disabled="readonly"
                  @update:model-value="(v: Record<string, number> | null) => patchLine(idx, { analyticDistribution: v })"
                />
              </td>

              <td class="col-total">
                <div class="wp-num wp-strong">{{ formatIDR(readonly ? calculateLineNet(line) : Number(amountsOf(line).totalAmount)) }}</div>
                <div v-if="Number(line.discountPercent) > 0" class="wp-muted note-small before-note">before discount {{ formatIDR(calculateLineGross(line)) }}</div>
              </td>

              <td class="col-action">
                <v-tooltip v-if="!readonly" text="Delete line" location="top">
                  <template #activator="{ props: tip }">
                    <v-btn v-bind="tip" icon="mdi-delete-outline" variant="text" color="error" size="small" aria-label="Delete line" @click="handleRemoveLine(idx)" />
                  </template>
                </v-tooltip>
              </td>
            </tr>
          </template>

          <tr v-if="!readonly" class="add-row">
            <td :colspan="columnCount">
              <div class="d-flex align-center flex-wrap gap-2">
                <v-btn variant="text" color="primary" prepend-icon="mdi-plus" class="text-none" @click="handleAddProduct">Add a product</v-btn>
                <v-btn variant="text" color="primary" prepend-icon="mdi-format-title" class="text-none" @click="handleAddSection">Add a section</v-btn>
                <v-btn variant="text" color="primary" prepend-icon="mdi-note-text-outline" class="text-none" @click="handleAddNote">Add a note</v-btn>
              </div>
            </td>
          </tr>
        </tbody>
      </v-table>
    </div>
  </div>
</template>

<style scoped>
.lines-table {
  --wp-th-pad: 10px 8px;
  --wp-td-pad: 9px 8px;
  --wp-td-valign: top;
}

.lines-table :deep(table) {
  table-layout: fixed;
}

.line-product-inputs {
  min-width: 0;
}

.line-name {
  overflow-wrap: anywhere;
}

/* Vuetify lays the typed text over the selection only when there is no selection slot; the slot is used for the truncation tooltip */
.line-product-inputs :deep(.v-autocomplete--single.v-autocomplete--selection-slot.v-text-field input) {
  position: absolute;
  left: 0;
  right: 0;
  width: 100%;
  padding-inline: inherit;
}

.line-product-inputs :deep(.v-autocomplete--single.v-autocomplete--selection-slot .v-field--dirty:not(.v-field--focused) input) {
  opacity: 0;
}

.line-product-inputs :deep(.v-autocomplete--single.v-autocomplete--selection-slot .v-field--focused .v-autocomplete__selection) {
  opacity: 0;
}

.selection-text {
  display: block;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.section-row {
  background-color: var(--erp-surface-hover, rgba(0, 0, 0, 0.03));
  border-top: 2px solid var(--erp-divider);
  border-bottom: 1px solid var(--erp-divider);
}

.section-content {
  padding-top: 8px !important;
  padding-bottom: 8px !important;
}

.section-title-readonly {
  font-weight: 700;
  font-size: 14px;
  color: var(--erp-text-primary);
  display: flex;
  align-items: center;
}

.section-input :deep(input) {
  font-size: 14px;
  font-weight: 700;
  color: var(--erp-text-primary);
}

.reward-row {
  background-color: var(--erp-surface-hover, rgba(0, 0, 0, 0.03));
}

.note-row {
  background-color: transparent;
  border-bottom: 1px dashed var(--erp-divider);
}

.note-content {
  padding-top: 6px !important;
  padding-bottom: 6px !important;
}

.note-text-readonly {
  font-size: 13px;
  color: var(--erp-text-secondary);
  display: flex;
  align-items: center;
}

.note-input :deep(textarea) {
  font-size: 13px;
  color: var(--erp-text-secondary);
}

.optional-row {
  opacity: 0.92;
  background-color: rgba(245, 158, 11, 0.04);
}

.add-row td {
  padding-top: 4px !important;
  padding-bottom: 4px !important;
}

.col-seq {
  width: 36px;
}

.seq {
  color: var(--erp-text-muted);
}

.editable .seq,
.editable .col-delivered,
.editable .col-invoiced,
.editable .col-total {
  padding-top: 16px;
}

.col-qty {
  width: 92px;
}

.col-uom {
  width: 124px;
}

.col-price {
  width: 120px;
}

.col-disc {
  width: 80px;
}

.col-cost {
  width: 124px;
}

.col-margin {
  width: 132px;
}

.col-tax {
  width: 124px;
}

.col-tax :deep(.line-tax) {
  min-width: 0;
}

.col-analytic {
  width: 108px;
}


.col-delivered,
.col-invoiced {
  width: 92px;
}

.col-total {
  width: 136px;
}

.col-action {
  width: 44px;
  padding-left: 0 !important;
  padding-right: 0 !important;
}

.editable .col-action {
  padding-top: 8px;
}

.note-small {
  font-size: 12px;
}

.before-note {
  font-variant-numeric: tabular-nums;
}

.columns-title {
  padding: 4px 8px;
  font-size: 12px;
  font-weight: 600;
  color: var(--erp-text-secondary);
}

.empty-cell {
  padding: 20px 12px !important;
}

.product-link-btn {
  flex-shrink: 0;
}
</style>
