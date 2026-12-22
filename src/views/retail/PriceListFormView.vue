<script setup lang="ts">
import { computed, nextTick, onMounted, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import type {
  PosRegisterDto,
  PriceListApplyOn,
  PriceListBase,
  PriceListComputePrice,
  PriceListDto,
  ProductCategoryDto,
  ProductTemplateListItemDto,
} from '@nusa-erp/core-manifest';
import { COUNTRIES } from '@/lib/geo';
import { useRecordTitle } from '@/composables/useRecordTitle';
import { useTabBack } from '@/composables/useTabNavigation';
import { useAuthStore } from '@/stores/auth';
import { useModuleRegistryStore } from '@/stores/moduleRegistry';
import { useProductsStore } from '@/stores/products';
import { variantsApi } from '@/features/products/variants.service';
import { retailApi } from '@/features/retail/retail.service';
import { posApi } from '@/features/pos/api/pos.service';
import LoadingState from '@/components/common/LoadingState.vue';
import PageHeader from '@/components/common/PageHeader.vue';
import AppDatePicker from '@/components/common/AppDatePicker.vue';
import ProductSelect from '@/components/common/ProductSelect.vue';

interface ItemRow {
  key: number;
  applyOn: PriceListApplyOn;
  productId: string | null;
  templateId: string | null;
  categoryId: string | null;
  targetLabel: string | null;
  computePrice: PriceListComputePrice;
  base: PriceListBase;
  minQuantity: number;
  fixedPrice: number | null;
  discountPercent: number | null;
  priceSurcharge: number | null;
  startDate: string;
  endDate: string;
}

const route = useRoute();
const router = useRouter();
const tabBack = useTabBack();
const auth = useAuthStore();
const registry = useModuleRegistryStore();
const productsStore = useProductsStore();

const posInstalled = computed(() => registry.isModuleInstalled('pos'));
const hostListPath = computed(() => (route.path.startsWith('/sales') ? '/sales/price-lists' : '/retail/price-lists'));
const id = computed(() => route.params.id as string | undefined);
const canManage = computed(() => auth.hasPermission('retail.pricelists.manage') || auth.hasPermission('sales.manage'));
const companyName = computed(() => auth.activeCompany?.name || 'Active company');

const existing = ref<PriceListDto | null>(null);
const registers = ref<PosRegisterDto[]>([]);
const templates = ref<ProductTemplateListItemDto[]>([]);
const categories = ref<ProductCategoryDto[]>([]);

const name = ref('');
const currencyCode = ref('IDR');
const countryCodes = ref<string[]>([]);
const registerId = ref<string | null>(null);
const priority = ref(10);
const startDate = ref('');
const endDate = ref('');
const isActive = ref(true);

const activeTab = ref<'rules' | 'config'>('rules');
let nextKey = 1;
const items = ref<ItemRow[]>([]);
const loading = ref(true);
const saving = ref(false);
const error = ref<string | null>(null);
const errorBox = ref<HTMLElement | null>(null);

// Create / Edit Rule Modal (Odoo Create Pricelist Rules)
const ruleDialogOpen = ref(false);
const editingRuleKey = ref<number | null>(null);
const ruleModalError = ref<string | null>(null);
const ruleDraft = ref<ItemRow>({
  key: 0,
  applyOn: 'PRODUCT',
  productId: null,
  templateId: null,
  categoryId: null,
  targetLabel: null,
  computePrice: 'FIXED',
  base: 'LIST_PRICE',
  minQuantity: 1,
  fixedPrice: 0,
  discountPercent: 0,
  priceSurcharge: 0,
  startDate: '',
  endDate: '',
});

useRecordTitle(() => existing.value?.name);

watch(error, async (message) => {
  if (!message) return;
  await nextTick();
  errorBox.value?.scrollIntoView({ block: 'center', behavior: 'smooth' });
});

onMounted(async () => {
  try {
    const [r, t] = await Promise.all([
      posInstalled.value ? posApi.getRegisters().catch(() => []) : Promise.resolve([]),
      variantsApi.getTemplates().catch(() => []),
      productsStore.categories.length === 0 ? productsStore.fetchCategories() : Promise.resolve([]),
    ]);
    registers.value = r;
    templates.value = t;
    categories.value = productsStore.categories;

    if (id.value) {
      const l = await retailApi.getPriceList(id.value);
      existing.value = l;
      name.value = l.name;
      currencyCode.value = l.currencyCode || 'IDR';
      countryCodes.value = [...(l.countryCodes ?? [])];
      registerId.value = l.registerId;
      priority.value = l.priority;
      startDate.value = l.startDate ?? '';
      endDate.value = l.endDate ?? '';
      isActive.value = l.isActive;
      items.value = (l.items ?? []).map((i) => {
        const applyOn: PriceListApplyOn =
          i.applyOn || (i.productId ? 'PRODUCT' : i.templateId ? 'TEMPLATE' : i.categoryId ? 'CATEGORY' : 'ALL');
        const computePrice: PriceListComputePrice =
          i.computePrice || (i.fixedPrice !== null ? 'FIXED' : 'DISCOUNT');
        return {
          key: nextKey++,
          applyOn,
          productId: i.productId,
          templateId: i.templateId,
          categoryId: i.categoryId ?? null,
          targetLabel:
            applyOn === 'ALL'
              ? 'All products'
              : applyOn === 'CATEGORY'
                ? i.categoryName ?? null
                : applyOn === 'TEMPLATE'
                  ? i.templateName ?? null
                  : i.productName ?? null,
          computePrice,
          base: i.base || 'LIST_PRICE',
          minQuantity: Number(i.minQuantity ?? 1),
          fixedPrice: i.fixedPrice !== null ? Number(i.fixedPrice) : null,
          discountPercent: i.discountPercent !== null ? Number(i.discountPercent) : null,
          priceSurcharge: i.priceSurcharge !== null && i.priceSurcharge !== undefined ? Number(i.priceSurcharge) : null,
          startDate: i.startDate ?? '',
          endDate: i.endDate ?? '',
        };
      });
    }
  } catch (err) {
    error.value = err instanceof Error ? err.message : 'The form data could not be loaded';
  } finally {
    loading.value = false;
  }
});

const templateOptions = computed(() =>
  templates.value.map((t) => ({ value: t.id, title: `${t.name} (${t.skuPrefix})` })),
);
const categoryOptions = computed(() =>
  productsStore.categories.map((c) => ({ value: c.id, title: c.completeName || c.name })),
);
const countryOptions = computed(() => COUNTRIES.map((c) => ({ value: c.code, title: `${c.name} (${c.code})` })));

function openAddRuleModal() {
  if (!canManage.value) return;
  editingRuleKey.value = null;
  ruleModalError.value = null;
  ruleDraft.value = {
    key: 0,
    applyOn: 'PRODUCT',
    productId: null,
    templateId: null,
    categoryId: null,
    targetLabel: null,
    computePrice: 'FIXED',
    base: 'LIST_PRICE',
    minQuantity: 1,
    fixedPrice: 0,
    discountPercent: 10,
    priceSurcharge: 0,
    startDate: '',
    endDate: '',
  };
  ruleDialogOpen.value = true;
}

function openEditRuleModal(row: ItemRow) {
  editingRuleKey.value = row.key;
  ruleModalError.value = null;
  ruleDraft.value = { ...row };
  ruleDialogOpen.value = true;
}

function onApplyOnChange(next: PriceListApplyOn) {
  ruleDraft.value.applyOn = next;
  ruleDraft.value.productId = null;
  ruleDraft.value.templateId = null;
  ruleDraft.value.categoryId = null;
  ruleDraft.value.targetLabel = next === 'ALL' ? 'All products' : null;
}

function validateRuleDraft(d: ItemRow): string | null {
  if (d.applyOn === 'PRODUCT' && !d.productId) return 'Select a product';
  if (d.applyOn === 'TEMPLATE' && !d.templateId) return 'Select a variant template';
  if (d.applyOn === 'CATEGORY' && !d.categoryId) return 'Select a product category';
  if (!d.minQuantity || Number.isNaN(d.minQuantity) || d.minQuantity < 0.0001) {
    return 'Minimum quantity must be greater than 0';
  }
  if (d.computePrice === 'FIXED') {
    if (d.fixedPrice === null || Number.isNaN(d.fixedPrice) || d.fixedPrice < 0) return 'Enter a valid fixed price (>= 0)';
  } else if (d.computePrice === 'DISCOUNT') {
    if (d.discountPercent === null || Number.isNaN(d.discountPercent) || d.discountPercent <= 0 || d.discountPercent > 100) {
      return 'Discount must be between 0.01% and 100%';
    }
  } else if (d.computePrice === 'FORMULA') {
    const hasDisc = d.discountPercent !== null && !Number.isNaN(d.discountPercent);
    const hasSur = d.priceSurcharge !== null && !Number.isNaN(d.priceSurcharge);
    if (!hasDisc && !hasSur) return 'Enter a discount percentage or extra fee for formula pricing';
  }
  if (d.startDate && d.endDate && d.endDate < d.startDate) return 'End date cannot be before start date';

  const targetKey =
    d.applyOn === 'PRODUCT'
      ? `p:${d.productId}`
      : d.applyOn === 'TEMPLATE'
        ? `t:${d.templateId}`
        : d.applyOn === 'CATEGORY'
          ? `c:${d.categoryId}`
          : 'all';
  const duplicate = items.value.some(
    (x) =>
      x.key !== editingRuleKey.value &&
      `${x.applyOn === 'PRODUCT' ? `p:${x.productId}` : x.applyOn === 'TEMPLATE' ? `t:${x.templateId}` : x.applyOn === 'CATEGORY' ? `c:${x.categoryId}` : 'all'}|${Number(x.minQuantity)}` ===
        `${targetKey}|${Number(d.minQuantity)}`,
  );
  if (duplicate) return 'A rule for the same target and minimum quantity already exists';
  return null;
}

function commitRule(andNew: boolean) {
  const err = validateRuleDraft(ruleDraft.value);
  if (err) {
    ruleModalError.value = err;
    return;
  }
  const d = ruleDraft.value;
  let label = d.targetLabel;
  if (d.applyOn === 'ALL') label = 'All Products';
  else if (d.applyOn === 'CATEGORY') label = categoryOptions.value.find((c) => c.value === d.categoryId)?.title ?? 'Category';
  else if (d.applyOn === 'TEMPLATE') label = templateOptions.value.find((t) => t.value === d.templateId)?.title ?? 'Template';
  else if (!label) label = 'Selected Product';

  const committed: ItemRow = {
    ...d,
    key: editingRuleKey.value ?? nextKey++,
    targetLabel: label,
    fixedPrice: d.computePrice === 'FIXED' ? d.fixedPrice : null,
    discountPercent: d.computePrice !== 'FIXED' ? d.discountPercent : null,
    priceSurcharge: d.computePrice === 'FORMULA' ? d.priceSurcharge : null,
  };

  if (editingRuleKey.value !== null) {
    const idx = items.value.findIndex((x) => x.key === editingRuleKey.value);
    if (idx !== -1) items.value[idx] = committed;
  } else {
    items.value.push(committed);
  }

  if (andNew) {
    openAddRuleModal();
  } else {
    ruleDialogOpen.value = false;
  }
}

function applyOnLabel(row: ItemRow): string {
  if (row.applyOn === 'ALL') return 'All Products';
  if (row.applyOn === 'CATEGORY') return `Category: ${row.targetLabel || '—'}`;
  if (row.applyOn === 'TEMPLATE') return `Template: ${row.targetLabel || '—'}`;
  return row.targetLabel || 'Product';
}

function priceDisplay(row: ItemRow): string {
  if (row.computePrice === 'FIXED') {
    return `${currencyCode.value} ${Number(row.fixedPrice ?? 0).toLocaleString('id-ID')}`;
  }
  if (row.computePrice === 'FORMULA') {
    const base = row.base === 'STANDARD_PRICE' ? 'Cost' : 'Sales Price';
    const parts: string[] = [base];
    if (row.discountPercent) parts.push(`-${Number(row.discountPercent)}%`);
    if (row.priceSurcharge) {
      const n = Number(row.priceSurcharge);
      parts.push(`${n >= 0 ? '+' : ''}${n.toLocaleString('id-ID')}`);
    }
    return parts.join(' ');
  }
  return `${Number(row.discountPercent ?? 0)}% discount`;
}

const problem = computed(() => {
  if (name.value.trim().length < 2) return 'Enter the price list name';
  if (startDate.value && endDate.value && endDate.value < startDate.value) return 'The end date is before the start date';
  return null;
});

async function save() {
  error.value = problem.value;
  if (problem.value) return;
  saving.value = true;
  const payload = {
    name: name.value.trim(),
    currencyCode: currencyCode.value,
    countryCodes: countryCodes.value,
    registerId: registerId.value,
    priority: priority.value,
    startDate: startDate.value || null,
    endDate: endDate.value || null,
    isActive: isActive.value,
    version: existing.value?.version,
    items: items.value.map((i) => ({
      applyOn: i.applyOn,
      productId: i.applyOn === 'PRODUCT' ? i.productId : null,
      templateId: i.applyOn === 'TEMPLATE' ? i.templateId : null,
      categoryId: i.applyOn === 'CATEGORY' ? i.categoryId : null,
      computePrice: i.computePrice,
      base: i.base,
      minQuantity: Math.max(0.0001, Number(i.minQuantity) || 1),
      fixedPrice: i.computePrice === 'FIXED' ? i.fixedPrice : null,
      discountPercent: i.computePrice !== 'FIXED' ? i.discountPercent : null,
      priceSurcharge: i.computePrice === 'FORMULA' ? i.priceSurcharge : null,
      startDate: i.startDate || null,
      endDate: i.endDate || null,
    })),
  };
  try {
    if (existing.value) await retailApi.updatePriceList(existing.value.id, payload);
    else await retailApi.createPriceList(payload);
    router.push(hostListPath.value);
  } catch (err) {
    error.value = err instanceof Error ? err.message : 'The price list could not be saved';
  } finally {
    saving.value = false;
  }
}
</script>

<template>
  <div class="wp-page pa-4 pa-md-6">
    <PageHeader
      :title="existing ? existing.name : 'New price list'"
      subtitle="Configure pricing rules, quantity tiers, validity dates, and country scope."
    >
      <template #actions>
        <v-btn variant="outlined" class="text-none" :disabled="saving" @click="tabBack(() => router.push(hostListPath))">Discard</v-btn>
        <v-btn v-if="canManage" color="primary" elevation="0" class="text-none" prepend-icon="mdi-content-save-outline" :loading="saving" :disabled="loading" @click="save">Save</v-btn>
      </template>
    </PageHeader>

    <LoadingState v-if="loading" :rows="3" :columns="3" />
    <template v-else>
      <div v-if="error" ref="errorBox">
        <v-alert type="error" variant="tonal" density="compact" class="mb-4" role="alert">{{ error }}</v-alert>
      </div>

      <section class="wp-card mb-4" aria-label="Price list header">
        <div class="wp-form-grid mb-4">
          <v-text-field
            v-model="name"
            label="Pricelist Name *"
            placeholder="e.g. Default, Wholesale IDR"
            density="comfortable"
            variant="outlined"
            maxlength="120"
            :disabled="!canManage"
          />
          <v-autocomplete
            v-model="currencyCode"
            :items="['IDR', 'USD', 'SGD', 'EUR']"
            label="Currency"
            density="comfortable"
            variant="outlined"
            :disabled="!canManage"
          />
        </div>
        <div class="wp-form-grid">
          <v-text-field
            :model-value="companyName"
            label="Company"
            density="comfortable"
            variant="outlined"
            readonly
          />
          <v-autocomplete
            v-model="countryCodes"
            :items="countryOptions"
            item-title="title"
            item-value="value"
            label="Countries / Country Groups"
            placeholder="Leave empty for all countries"
            multiple
            chips
            closable-chips
            clearable
            density="comfortable"
            variant="outlined"
            :disabled="!canManage"
          />
        </div>
      </section>

      <section aria-label="Price list tabs">
        <v-tabs v-model="activeTab" density="compact" color="primary" class="odoo-tabs">
          <v-tab value="rules" prepend-icon="mdi-tag-multiple-outline">Sales Prices ({{ items.length }})</v-tab>
          <v-tab value="config" prepend-icon="mdi-tune-variant">Configuration</v-tab>
        </v-tabs>

        <div class="odoo-tab-panel">
          <v-window v-model="activeTab">
          <v-window-item value="rules">
            <div class="wp-table-scroll">
              <v-table class="wp-table editor" hover>
                <thead>
                  <tr>
                    <th>Apply on</th>
                    <th style="width: 220px">Price</th>
                    <th style="width: 130px">Min. Quantity</th>
                    <th style="width: 140px">Start Date</th>
                    <th style="width: 140px">End Date</th>
                    <th v-if="canManage" style="width: 72px" />
                  </tr>
                </thead>
                <tbody>
                  <tr
                    v-for="i in items"
                    :key="i.key"
                    class="clickable-row"
                    @click="canManage && openEditRuleModal(i)"
                  >
                    <td class="font-weight-medium">{{ applyOnLabel(i) }}</td>
                    <td class="wp-num">{{ priceDisplay(i) }}</td>
                    <td class="wp-num">{{ Number(i.minQuantity).toLocaleString('id-ID') }}</td>
                    <td class="wp-muted">{{ i.startDate || '—' }}</td>
                    <td class="wp-muted">{{ i.endDate || '—' }}</td>
                    <td v-if="canManage" class="row-actions" @click.stop>
                      <v-btn icon="mdi-pencil-outline" size="x-small" variant="text" aria-label="Edit rule" @click="openEditRuleModal(i)" />
                      <v-btn icon="mdi-trash-can-outline" size="x-small" variant="text" color="error" aria-label="Remove rule" @click="items = items.filter((x) => x.key !== i.key)" />
                    </td>
                  </tr>
                  <tr v-if="items.length === 0">
                    <td :colspan="canManage ? 6 : 5" class="wp-muted py-4">No price rules yet. Click "Add a line" to create pricing rules.</td>
                  </tr>
                </tbody>
              </v-table>
            </div>
            <v-btn
              v-if="canManage"
              variant="text"
              color="primary"
              size="small"
              class="text-none mt-2"
              prepend-icon="mdi-plus"
              @click="openAddRuleModal"
            >
              Add a line
            </v-btn>
          </v-window-item>

          <v-window-item value="config">
            <div class="wp-form-grid">
              <v-text-field
                v-model.number="priority"
                type="number"
                min="0"
                max="999"
                label="Priority *"
                hint="Higher wins within the same scope"
                persistent-hint
                density="comfortable"
                variant="outlined"
                :disabled="!canManage"
              />
              <v-autocomplete
                v-if="posInstalled"
                v-model="registerId"
                :items="registers.map((r) => ({ value: r.id, title: r.name }))"
                label="Applies to POS register"
                clearable
                hint="Empty = all registers"
                persistent-hint
                density="comfortable"
                variant="outlined"
                :disabled="!canManage"
              />
              <AppDatePicker v-model="startDate" label="Default Start Date" :disabled="!canManage" />
              <AppDatePicker v-model="endDate" label="Default End Date" :disabled="!canManage" />
              <v-switch v-model="isActive" label="Active" color="primary" inset hide-details :disabled="!canManage" />
            </div>
          </v-window-item>
        </v-window>
        </div>
      </section>
    </template>

    <!-- Create / Edit Pricelist Rule Modal (Odoo 19 style) -->
    <v-dialog v-model="ruleDialogOpen" max-width="1000" persistent>
      <v-card>
        <v-card-title class="d-flex align-center justify-space-between pt-4 px-6">
          <span class="text-h6 font-weight-semibold">{{ editingRuleKey !== null ? 'Edit Pricelist Rule' : 'Create Pricelist Rules' }}</span>
          <v-btn icon="mdi-close" variant="text" density="compact" aria-label="Close" @click="ruleDialogOpen = false" />
        </v-card-title>
        <v-divider />
        <v-card-text class="px-6 py-5">
          <v-alert v-if="ruleModalError" type="error" variant="tonal" density="compact" class="mb-4">{{ ruleModalError }}</v-alert>

          <div class="wp-form-grid">
            <div>
              <div class="inline-radio-row mb-3">
                <span class="inline-radio-label">Apply To</span>
                <v-radio-group
                  :model-value="ruleDraft.applyOn"
                  inline
                  density="compact"
                  hide-details
                  @update:model-value="onApplyOnChange($event as PriceListApplyOn)"
                >
                  <v-radio label="Product" value="PRODUCT" color="primary" class="mr-3" />
                  <v-radio label="Template" value="TEMPLATE" color="primary" class="mr-3" />
                  <v-radio label="Category" value="CATEGORY" color="primary" class="mr-3" />
                  <v-radio label="All Products" value="ALL" color="primary" />
                </v-radio-group>
              </div>

              <ProductSelect
                v-if="ruleDraft.applyOn === 'PRODUCT'"
                v-model="ruleDraft.productId"
                :label="ruleDraft.targetLabel"
                usage="sale"
                density="comfortable"
                variant="outlined"
                class="mb-3"
                @update:product="ruleDraft.targetLabel = $event?.name ?? null"
              />
              <v-autocomplete
                v-else-if="ruleDraft.applyOn === 'TEMPLATE'"
                v-model="ruleDraft.templateId"
                :items="templateOptions"
                label="Product Template *"
                density="comfortable"
                variant="outlined"
                class="mb-3"
              />
              <v-autocomplete
                v-else-if="ruleDraft.applyOn === 'CATEGORY'"
                v-model="ruleDraft.categoryId"
                :items="categoryOptions"
                label="Product Category *"
                density="comfortable"
                variant="outlined"
                class="mb-3"
              />

              <div class="inline-radio-row mb-3">
                <span class="inline-radio-label">Price Type</span>
                <v-radio-group v-model="ruleDraft.computePrice" inline density="compact" hide-details>
                  <v-radio label="Discount" value="DISCOUNT" color="primary" class="mr-3" />
                  <v-radio label="Formula" value="FORMULA" color="primary" class="mr-3" />
                  <v-radio label="Fixed Price" value="FIXED" color="primary" />
                </v-radio-group>
              </div>

              <v-text-field
                v-if="ruleDraft.computePrice === 'FIXED'"
                v-model.number="ruleDraft.fixedPrice"
                type="number"
                min="0"
                step="0.01"
                :prefix="currencyCode"
                label="Fixed Price *"
                density="comfortable"
                variant="outlined"
              />
              <v-text-field
                v-else-if="ruleDraft.computePrice === 'DISCOUNT'"
                v-model.number="ruleDraft.discountPercent"
                type="number"
                min="0.01"
                max="100"
                step="0.01"
                suffix="%"
                label="Discount *"
                density="comfortable"
                variant="outlined"
              />
              <template v-else>
                <v-autocomplete
                  v-model="ruleDraft.base"
                  :items="[{ value: 'LIST_PRICE', title: 'Sales Price' }, { value: 'STANDARD_PRICE', title: 'Cost' }]"
                  label="Based on"
                  density="comfortable"
                  variant="outlined"
                  class="mb-2"
                />
                <div class="d-flex ga-2">
                  <v-text-field
                    v-model.number="ruleDraft.discountPercent"
                    type="number"
                    min="-100"
                    max="100"
                    step="0.01"
                    suffix="%"
                    label="Discount (%)"
                    density="comfortable"
                    variant="outlined"
                  />
                  <v-text-field
                    v-model.number="ruleDraft.priceSurcharge"
                    type="number"
                    step="0.01"
                    :prefix="currencyCode"
                    label="Extra Fee"
                    density="comfortable"
                    variant="outlined"
                  />
                </div>
              </template>
            </div>

            <div>
              <v-text-field
                v-model.number="ruleDraft.minQuantity"
                type="number"
                min="0.0001"
                step="any"
                label="Min Qty *"
                density="comfortable"
                variant="outlined"
                class="mb-3"
              />
              <div class="text-caption font-weight-bold text-medium-emphasis mb-1">Validity Period</div>
              <div class="d-flex ga-2 mb-3">
                <AppDatePicker v-model="ruleDraft.startDate" label="Start Date" hide-details />
                <AppDatePicker v-model="ruleDraft.endDate" label="End Date" hide-details />
              </div>

              <v-alert
                v-if="ruleDraft.computePrice === 'FIXED' || ruleDraft.computePrice === 'FORMULA'"
                type="info"
                variant="tonal"
                density="compact"
                border="start"
                class="mb-3"
              >
                For formula or fixed pricing, the original price isn't shown in sale orders.
              </v-alert>
            </div>
          </div>

          <v-divider class="my-4" />
          <section>
            <div class="wp-doc-section-title mb-3">COMPANY SETTINGS</div>
            <v-row>
              <v-col cols="12" md="6">
                <v-text-field
                  :model-value="companyName"
                  label="Company"
                  variant="outlined"
                  density="comfortable"
                  readonly
                  hide-details
                />
              </v-col>
            </v-row>
          </section>
        </v-card-text>
        <v-divider />
        <v-card-actions class="px-6 py-3 ga-2 justify-start">
          <v-btn color="primary" variant="flat" class="text-none" @click="commitRule(false)">Save &amp; Close</v-btn>
          <v-btn v-if="editingRuleKey === null" color="primary" variant="tonal" class="text-none" @click="commitRule(true)">Save &amp; New</v-btn>
          <v-btn variant="tonal" class="text-none discard-btn" @click="ruleDialogOpen = false">Discard</v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>
  </div>
</template>

<style scoped>
.editor {
  --wp-min-width: 680px;
}

.clickable-row {
  cursor: pointer;
}

.row-actions {
  white-space: nowrap;
}

.inline-radio-row {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px 16px;
  min-height: 44px;
}

.inline-radio-label {
  font-size: 14px;
  font-weight: 600;
  color: var(--erp-text-primary);
  white-space: nowrap;
}

.discard-btn {
  background-color: #f1f5f9 !important;
  color: var(--erp-text-primary) !important;
}
</style>
