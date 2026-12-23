<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue';
import { useRoute } from 'vue-router';
import type {
  PosRegisterDto,
  PriceListApplyOn,
  PriceListBase,
  PriceListComputePrice,
  PriceListDto,
  PriceListPayload,
  ProductCategoryDto,
  ProductTemplateListItemDto,
} from '@nusa-erp/core-manifest';
import { COUNTRIES } from '@/lib/geo';
import { useRecordForm } from '@/composables/useRecordForm';
import { useRecordTitle } from '@/composables/useRecordTitle';
import { useTabNavigation } from '@/composables/useTabNavigation';
import { useAuthStore } from '@/stores/auth';
import { useModuleRegistryStore } from '@/stores/moduleRegistry';
import { useProductsStore } from '@/stores/products';
import { variantsApi } from '@/features/products/variants.service';
import { priceListsApi } from '@/features/products/price-lists.service';
import { posApi } from '@/features/pos/api/pos.service';
import ConfirmDialog from '@/components/common/ConfirmDialog.vue';
import EmptyState from '@/components/common/EmptyState.vue';
import LoadingState from '@/components/common/LoadingState.vue';
import RecordFormBody from '@/components/common/RecordFormBody.vue';
import RecordFormDialogs from '@/components/common/RecordFormDialogs.vue';
import RecordHeader, { type RecordAction } from '@/components/common/RecordHeader.vue';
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

interface PriceListFormState {
  name: string;
  currencyCode: string;
  countryCodes: string[];
  registerId: string | null;
  priority: number;
  startDate: string;
  endDate: string;
  isActive: boolean;
  items: ItemRow[];
}

const ACTIVE_TONE = { label: 'Active', color: 'var(--erp-status-success)', bg: 'var(--erp-status-success-bg)' };
const ARCHIVED_TONE = { label: 'Archived', color: 'var(--erp-text-secondary)', bg: 'var(--erp-disabled-bg)' };

const route = useRoute();
const auth = useAuthStore();
const registry = useModuleRegistryStore();
const productsStore = useProductsStore();
const openSales = useTabNavigation('sales');
const openRetail = useTabNavigation('retail');

const isSalesHost = computed(() => route.path.startsWith('/sales'));
const hostListPath = isSalesHost.value ? '/sales/price-lists' : '/retail/price-lists';
const posInstalled = computed(() => registry.isModuleInstalled('pos'));
const retailOrPosInstalled = computed(() => registry.isModuleInstalled('pos') || registry.isModuleInstalled('retail'));
const id = computed(() => route.params.id as string | undefined);
const isEdit = computed(() => Boolean(id.value));
const canManage = computed(
  () =>
    auth.hasPermission('products.pricelists.manage') ||
    auth.hasPermission('sales.manage') ||
    auth.hasPermission('retail.pricelists.manage'),
);
const companyName = computed(() => auth.activeCompany?.name || 'Active company');

const existing = ref<PriceListDto | null>(null);
const registers = ref<PosRegisterDto[]>([]);
const templates = ref<ProductTemplateListItemDto[]>([]);
const categories = ref<ProductCategoryDto[]>([]);

let nextKey = 1;
const emptyForm = (): PriceListFormState => ({
  name: '',
  currencyCode: 'IDR',
  countryCodes: [],
  registerId: null,
  priority: 10,
  startDate: '',
  endDate: '',
  isActive: true,
  items: [],
});
const form = ref<PriceListFormState>(emptyForm());

const activeTab = ref<'rules' | 'config'>('rules');
const loading = ref(true);
const loadError = ref<string | null>(null);
const errorBox = ref<HTMLElement | null>(null);
const duplicating = ref(false);
const archiveConfirmOpen = ref(false);
const archiving = ref(false);
let loadSeq = 0;

const recordForm = useRecordForm(form, {
  listPath: hostListPath,
  recordPath: (newId) => `${hostListPath}/${newId}`,
  canManage,
  isEdit,
  save,
});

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

watch(retailOrPosInstalled, (installed) => {
  if (!installed && activeTab.value === 'config') activeTab.value = 'rules';
});

watch(
  () => recordForm.error.value,
  async (message) => {
    if (!message) return;
    await nextTick();
    errorBox.value?.scrollIntoView({ block: 'center', behavior: 'smooth' });
  },
);

function mapDtoToForm(l: PriceListDto): PriceListFormState {
  return {
    name: l.name,
    currencyCode: l.currencyCode || 'IDR',
    countryCodes: [...(l.countryCodes ?? [])],
    registerId: l.registerId,
    priority: l.priority,
    startDate: l.startDate ?? '',
    endDate: l.endDate ?? '',
    isActive: l.isActive,
    items: (l.items ?? []).map((i) => {
      const rawApplyOn: PriceListApplyOn =
        i.applyOn || (i.productId ? 'PRODUCT' : i.templateId ? 'TEMPLATE' : i.categoryId ? 'CATEGORY' : 'ALL');
      const applyOn: PriceListApplyOn =
        rawApplyOn === 'PRODUCT' && !i.productId
          ? 'ALL'
          : rawApplyOn === 'CATEGORY' && !i.categoryId
            ? 'ALL'
            : rawApplyOn === 'TEMPLATE' && !i.templateId
              ? 'ALL'
              : rawApplyOn;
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
            ? 'All Products'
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
    }),
  };
}

async function loadFormData() {
  const isPriceListRoute =
    route.name === 'sales-price-list' ||
    route.name === 'sales-price-list-new' ||
    route.name === 'retail-price-list' ||
    route.name === 'retail-price-list-new';
  if (!isPriceListRoute) return;

  const seq = ++loadSeq;
  loading.value = true;
  loadError.value = null;
  recordForm.error.value = null;
  const currentId = id.value;

  try {
    const [r, t] = await Promise.all([
      posInstalled.value ? posApi.getRegisters().catch(() => []) : Promise.resolve([]),
      variantsApi.getTemplates().catch(() => []),
      productsStore.categories.length === 0 ? productsStore.fetchCategories() : Promise.resolve([]),
    ]);
    if (seq !== loadSeq) return;
    registers.value = r;
    templates.value = t;
    categories.value = productsStore.categories;

    if (currentId) {
      const l = await priceListsApi.getPriceList(currentId);
      if (seq !== loadSeq) return;
      existing.value = l;
      form.value = mapDtoToForm(l);
      recordForm.editing.value = false;
    } else {
      const allLists = await priceListsApi.getPriceLists().catch(() => []);
      if (seq !== loadSeq) return;
      const usedPriorities = new Set(allLists.filter((l) => l.isActive && !l.registerId).map((l) => l.priority));
      let nextPriority = 10;
      while (usedPriorities.has(nextPriority) && nextPriority < 999) nextPriority += 1;
      if (usedPriorities.has(nextPriority)) {
        nextPriority = 9;
        while (nextPriority > 0 && usedPriorities.has(nextPriority)) nextPriority -= 1;
      }
      existing.value = null;
      form.value = { ...emptyForm(), priority: nextPriority };
      recordForm.editing.value = true;
    }
    recordForm.markClean();
  } catch (err) {
    if (seq !== loadSeq) return;
    loadError.value = err instanceof Error ? err.message : 'The price list could not be loaded';
  } finally {
    if (seq === loadSeq) loading.value = false;
  }
}

watch([id, () => auth.activeCompanyId], () => {
  void loadFormData();
}, { immediate: true });

const templateOptions = computed(() =>
  templates.value.map((t) => ({ value: t.id, title: `${t.name} (${t.skuPrefix})` })),
);
const categoryOptions = computed(() =>
  productsStore.categories.map((c) => ({ value: c.id, title: c.completeName || c.name })),
);
const countryOptions = computed(() => COUNTRIES.map((c) => ({ value: c.code, title: `${c.name} (${c.code})` })));
const currencySymbol = computed(() => (form.value.currencyCode === 'IDR' ? 'Rp' : form.value.currencyCode));

function effectiveScope(r: Pick<ItemRow, 'applyOn' | 'productId' | 'templateId' | 'categoryId'>): PriceListApplyOn {
  if (r.applyOn === 'PRODUCT' && r.productId) return 'PRODUCT';
  if (r.applyOn === 'TEMPLATE' && r.templateId) return 'TEMPLATE';
  if (r.applyOn === 'CATEGORY' && r.categoryId) return 'CATEGORY';
  return 'ALL';
}

function targetKeyOf(r: Pick<ItemRow, 'applyOn' | 'productId' | 'templateId' | 'categoryId'>): string {
  const scope = effectiveScope(r);
  if (scope === 'PRODUCT') return `p:${r.productId}`;
  if (scope === 'TEMPLATE') return `t:${r.templateId}`;
  if (scope === 'CATEGORY') return `c:${r.categoryId}`;
  return 'all';
}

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
  ruleDraft.value = {
    ...row,
    applyOn: row.applyOn === 'ALL' ? 'PRODUCT' : row.applyOn,
  };
  ruleDialogOpen.value = true;
}

function onApplyOnChange(next: PriceListApplyOn) {
  ruleDraft.value.applyOn = next;
  ruleDraft.value.productId = null;
  ruleDraft.value.templateId = null;
  ruleDraft.value.categoryId = null;
  ruleDraft.value.targetLabel = null;
}

function validateRuleDraft(d: ItemRow): string | null {
  if (d.applyOn === 'TEMPLATE' && !d.templateId) return 'Select a product template';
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

  const nextKeySignature = `${targetKeyOf(d)}|${Number(d.minQuantity)}`;
  const duplicate = form.value.items.some(
    (x) =>
      x.key !== editingRuleKey.value &&
      `${targetKeyOf(x)}|${Number(x.minQuantity)}` === nextKeySignature,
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
  if (d.applyOn === 'CATEGORY') {
    label = d.categoryId
      ? (categoryOptions.value.find((c) => c.value === d.categoryId)?.title ?? 'Category')
      : 'All Categories';
  } else if (d.applyOn === 'TEMPLATE') {
    label = templateOptions.value.find((t) => t.value === d.templateId)?.title ?? 'Template';
  } else if (d.applyOn === 'PRODUCT') {
    label = d.productId ? (label || 'Selected Product') : 'All Products';
  } else {
    label = 'All Products';
  }

  const committed: ItemRow = {
    ...d,
    key: editingRuleKey.value ?? nextKey++,
    targetLabel: label,
    fixedPrice: d.computePrice === 'FIXED' ? d.fixedPrice : null,
    discountPercent: d.computePrice !== 'FIXED' ? d.discountPercent : null,
    priceSurcharge: d.computePrice === 'FORMULA' ? d.priceSurcharge : null,
  };

  if (editingRuleKey.value !== null) {
    const idx = form.value.items.findIndex((x) => x.key === editingRuleKey.value);
    if (idx !== -1) form.value.items[idx] = committed;
  } else {
    form.value.items.push(committed);
  }

  if (andNew) {
    openAddRuleModal();
  } else {
    ruleDialogOpen.value = false;
  }
}

function removeRule(key: number) {
  form.value.items = form.value.items.filter((x) => x.key !== key);
}

function applyOnLabel(row: ItemRow): string {
  if (row.applyOn === 'ALL') return 'All Products';
  if (row.applyOn === 'CATEGORY') return row.categoryId ? `Category: ${row.targetLabel || '—'}` : 'All Categories';
  if (row.applyOn === 'TEMPLATE') return `Template: ${row.targetLabel || '—'}`;
  return row.productId ? (row.targetLabel || 'Product') : 'All Products';
}

function priceDisplay(row: ItemRow): string {
  if (row.computePrice === 'FIXED') {
    return `${form.value.currencyCode} ${Number(row.fixedPrice ?? 0).toLocaleString('id-ID')}`;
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

function buildPayload(source: PriceListFormState, overrideIsActive?: boolean): PriceListPayload {
  return {
    name: source.name.trim(),
    currencyCode: source.currencyCode,
    countryCodes: source.countryCodes,
    registerId: source.registerId,
    priority: source.priority,
    startDate: source.startDate || null,
    endDate: source.endDate || null,
    isActive: overrideIsActive ?? source.isActive,
    version: existing.value?.version,
    items: source.items.map((i) => {
      const scope = effectiveScope(i);
      return {
        applyOn: scope,
        productId: scope === 'PRODUCT' ? i.productId : null,
        templateId: scope === 'TEMPLATE' ? i.templateId : null,
        categoryId: scope === 'CATEGORY' ? i.categoryId : null,
        computePrice: i.computePrice,
        base: i.base,
        minQuantity: Math.max(0.0001, Number(i.minQuantity) || 1),
        fixedPrice: i.computePrice === 'FIXED' ? i.fixedPrice : null,
        discountPercent: i.computePrice !== 'FIXED' ? i.discountPercent : null,
        priceSurcharge: i.computePrice === 'FORMULA' ? i.priceSurcharge : null,
        startDate: i.startDate || null,
        endDate: i.endDate || null,
      };
    }),
  };
}

const problem = computed(() => {
  if (form.value.name.trim().length < 2) return 'Enter the price list name';
  if (form.value.startDate && form.value.endDate && form.value.endDate < form.value.startDate) return 'The end date is before the start date';
  return null;
});

async function save() {
  recordForm.error.value = problem.value;
  if (problem.value) return;
  await recordForm.commit(async () => {
    const payload = buildPayload(form.value);
    const saved = existing.value
      ? await priceListsApi.updatePriceList(existing.value.id, payload)
      : await priceListsApi.createPriceList(payload);
    existing.value = saved;
    form.value = mapDtoToForm(saved);
    return { id: saved.id, title: saved.name };
  });
}

async function handleDuplicate() {
  if (!existing.value || duplicating.value) return;
  duplicating.value = true;
  recordForm.error.value = null;
  try {
    const copy = await priceListsApi.duplicatePriceList(existing.value.id);
    const open = isSalesHost.value ? openSales : openRetail;
    const viewId = isSalesHost.value ? 'sales-price-list' : 'price-list';
    open(`${hostListPath}/${copy.id}`, copy.name, 'mdi-tag-multiple-outline', viewId, copy.id);
  } catch (err) {
    recordForm.error.value = err instanceof Error ? err.message : 'The price list could not be duplicated';
  } finally {
    duplicating.value = false;
  }
}

async function confirmToggleArchive() {
  if (!existing.value || archiving.value) return;
  archiving.value = true;
  recordForm.error.value = null;
  try {
    const nextActive = !existing.value.isActive;
    const saved = await priceListsApi.updatePriceList(existing.value.id, buildPayload(mapDtoToForm(existing.value), nextActive));
    existing.value = saved;
    form.value = mapDtoToForm(saved);
    recordForm.markClean();
    archiveConfirmOpen.value = false;
    recordForm.notice.value = nextActive ? 'Price list restored' : 'Price list archived';
  } catch (err) {
    archiveConfirmOpen.value = false;
    recordForm.error.value = err instanceof Error ? err.message : 'Could not update archive status';
  } finally {
    archiving.value = false;
  }
}

async function confirmDelete() {
  if (!existing.value) return;
  await recordForm.erase(() => priceListsApi.deletePriceList(existing.value!.id));
}

const headerActions = computed<RecordAction[]>(() => {
  if (!canManage.value) return [];
  if (!recordForm.readonly.value || !existing.value) return recordForm.actions.value;
  return [
    { id: 'edit', label: 'Edit', icon: 'mdi-pencil-outline', primary: true, onClick: recordForm.startEdit },
    { id: 'duplicate', label: 'Duplicate', icon: 'mdi-content-copy', loading: duplicating.value, onClick: handleDuplicate },
    existing.value.isActive
      ? { id: 'archive', label: 'Archive', icon: 'mdi-archive-arrow-down-outline', danger: true, onClick: () => (archiveConfirmOpen.value = true) }
      : { id: 'restore', label: 'Restore', icon: 'mdi-restore', secondary: true, onClick: () => (archiveConfirmOpen.value = true) },
    { id: 'delete', label: 'Delete', icon: 'mdi-delete-outline', danger: true, onClick: () => (recordForm.deleteOpen.value = true) },
  ];
});
</script>

<template>
  <div class="wp-page pa-4 pa-md-6">
    <LoadingState v-if="loading && !existing && isEdit" :rows="3" :columns="3" />
    <EmptyState
      v-else-if="loadError"
      icon="mdi-alert-circle-outline"
      title="Price list could not be loaded"
      :description="loadError"
      action-label="Back to price lists"
      action-icon="mdi-arrow-left"
      @action="recordForm.back"
    />
    <template v-else>
      <RecordHeader
        :title="existing ? existing.name : 'New price list'"
        :subtitle="existing ? undefined : 'Configure pricing rules, quantity tiers, validity dates, and country scope.'"
        :status="existing ? (existing.isActive ? ACTIVE_TONE : ARCHIVED_TONE) : null"
        :actions="headerActions"
      />

      <div v-if="recordForm.error.value" ref="errorBox">
        <v-alert
          type="error"
          variant="tonal"
          density="compact"
          class="mb-4"
          role="alert"
          closable
          @click:close="recordForm.error.value = null"
        >
          {{ recordForm.error.value }}
        </v-alert>
      </div>

      <RecordFormBody :readonly="recordForm.readonly.value" @submit="save">
        <div class="wp-card mb-4">
          <section aria-label="Price list header" class="mb-4">
            <div class="wp-form-grid mb-4">
              <v-text-field
                v-model="form.name"
                label="Pricelist Name *"
                placeholder="e.g. Default, Wholesale IDR"
                density="comfortable"
                variant="outlined"
                maxlength="120"
              />
              <v-autocomplete
                v-model="form.currencyCode"
                :items="['IDR', 'USD', 'SGD', 'EUR']"
                label="Currency"
                density="comfortable"
                variant="outlined"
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
                v-model="form.countryCodes"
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
              />
            </div>
          </section>

          <section aria-label="Price list tabs">
            <v-tabs v-model="activeTab" density="compact" color="primary" class="odoo-tabs">
              <v-tab value="rules" prepend-icon="mdi-tag-multiple-outline">Sales Prices ({{ form.items.length }})</v-tab>
              <v-tab v-if="retailOrPosInstalled" value="config" prepend-icon="mdi-tune-variant">Configuration</v-tab>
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
                          <th v-if="canManage && !recordForm.readonly.value" style="width: 72px" />
                        </tr>
                      </thead>
                      <tbody>
                        <tr
                          v-for="i in form.items"
                          :key="i.key"
                          :class="{ 'clickable-row': canManage && !recordForm.readonly.value }"
                          @click="canManage && !recordForm.readonly.value && openEditRuleModal(i)"
                        >
                          <td class="font-weight-medium">{{ applyOnLabel(i) }}</td>
                          <td class="wp-num">{{ priceDisplay(i) }}</td>
                          <td class="wp-num">{{ Number(i.minQuantity).toLocaleString('id-ID') }}</td>
                          <td class="wp-muted">{{ i.startDate || '—' }}</td>
                          <td class="wp-muted">{{ i.endDate || '—' }}</td>
                          <td v-if="canManage && !recordForm.readonly.value" class="row-actions" @click.stop>
                            <v-btn icon="mdi-pencil-outline" size="x-small" variant="text" aria-label="Edit rule" @click="openEditRuleModal(i)" />
                            <v-btn icon="mdi-trash-can-outline" size="x-small" variant="text" color="error" aria-label="Remove rule" @click="removeRule(i.key)" />
                          </td>
                        </tr>
                        <tr v-if="form.items.length === 0">
                          <td :colspan="canManage && !recordForm.readonly.value ? 6 : 5" class="wp-muted py-4">
                            No price rules yet.{{ canManage && !recordForm.readonly.value ? ' Click "Add a line" to create pricing rules.' : '' }}
                          </td>
                        </tr>
                      </tbody>
                    </v-table>
                  </div>
                  <v-btn
                    v-if="canManage && !recordForm.readonly.value"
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

                <v-window-item v-if="retailOrPosInstalled" value="config">
                  <div class="wp-form-grid">
                    <v-text-field
                      v-model.number="form.priority"
                      type="number"
                      min="0"
                      max="999"
                      label="Priority *"
                      hint="Higher wins within the same scope"
                      persistent-hint
                      density="comfortable"
                      variant="outlined"
                    />
                    <v-autocomplete
                      v-if="posInstalled"
                      v-model="form.registerId"
                      :items="registers.map((r) => ({ value: r.id, title: r.name }))"
                      label="Applies to POS register"
                      clearable
                      hint="Empty = all registers"
                      persistent-hint
                      density="comfortable"
                      variant="outlined"
                    />
                    <AppDatePicker v-model="form.startDate" label="Default Start Date" />
                    <AppDatePicker v-model="form.endDate" label="Default End Date" />
                    <v-switch v-model="form.isActive" label="Active" color="primary" inset hide-details />
                  </div>
                </v-window-item>
              </v-window>
            </div>
          </section>
        </div>
      </RecordFormBody>

      <RecordFormDialogs
        v-model:discard-open="recordForm.discardOpen.value"
        v-model:delete-open="recordForm.deleteOpen.value"
        v-model:notice="recordForm.notice.value"
        :deleting="recordForm.deleting.value"
        :delete-message="existing ? `Delete '${existing.name}' and all its pricing rules permanently?` : undefined"
        @confirm-discard="recordForm.confirmDiscard"
        @confirm-delete="confirmDelete"
      />

      <ConfirmDialog
        v-model="archiveConfirmOpen"
        :title="existing?.isActive ? 'Archive price list?' : 'Restore price list?'"
        :message="
          existing?.isActive
            ? `Archived price lists are hidden from active selection on quotations and POS.`
            : `Restore '${existing?.name ?? ''}' so it can be applied to quotations and POS again.`
        "
        :confirm-text="existing?.isActive ? 'Archive' : 'Restore'"
        :color="existing?.isActive ? 'warning' : 'primary'"
        :icon="existing?.isActive ? 'mdi-archive-arrow-down-outline' : 'mdi-restore'"
        :loading="archiving"
        @confirm="confirmToggleArchive"
      />
    </template>

    <!-- Create / Edit Pricelist Rule Modal (Odoo 19 style) -->
    <v-dialog v-model="ruleDialogOpen" max-width="1000" persistent>
      <v-card>
        <v-card-title class="d-flex align-center justify-space-between pt-4 px-6">
          <span class="text-h6 font-weight-semibold">{{ editingRuleKey !== null ? 'Edit Pricelist Rule' : 'Create Pricelist Rules' }}</span>
          <v-btn icon="mdi-close" variant="text" density="compact" aria-label="Close" @click="ruleDialogOpen = false" />
        </v-card-title>
        <v-divider />
        <v-card-text class="px-6 py-4">
          <v-alert v-if="ruleModalError" type="error" variant="tonal" density="compact" class="mb-3" closable @click:close="ruleModalError = null">
            {{ ruleModalError }}
          </v-alert>

          <div class="wizard-grid">
            <!-- Row 1: Apply To (radios inline to the right of label) | Min Qty -->
            <div class="inline-radio-row align-self-center">
              <span class="inline-radio-label">Apply To</span>
              <v-radio-group
                :model-value="ruleDraft.applyOn"
                inline
                density="compact"
                hide-details
                class="inline-radio-group"
                @update:model-value="onApplyOnChange($event as PriceListApplyOn)"
              >
                <v-radio label="Product" value="PRODUCT" color="primary" class="mr-3" />
                <v-radio label="Category" value="CATEGORY" color="primary" :class="ruleDraft.applyOn === 'TEMPLATE' ? 'mr-3' : ''" />
                <v-radio v-if="ruleDraft.applyOn === 'TEMPLATE'" label="Template" value="TEMPLATE" color="primary" />
              </v-radio-group>
            </div>
            <v-text-field
              v-model.number="ruleDraft.minQuantity"
              type="number"
              min="0.0001"
              step="any"
              label="Min Qty *"
              variant="outlined"
              density="comfortable"
              hide-details="auto"
            />

            <!-- Row 2: Product / Category | Validity Period (bottom edges aligned flush) -->
            <ProductSelect
              v-if="ruleDraft.applyOn === 'PRODUCT'"
              v-model="ruleDraft.productId"
              field-label="Product"
              placeholder="All products"
              persistent-placeholder
              clearable
              :label="ruleDraft.targetLabel"
              usage="sale"
              density="comfortable"
              variant="outlined"
              hide-details="auto"
              class="align-self-end"
              @update:product="ruleDraft.targetLabel = $event?.name ?? null"
            />
            <v-autocomplete
              v-else-if="ruleDraft.applyOn === 'CATEGORY'"
              v-model="ruleDraft.categoryId"
              :items="categoryOptions"
              label="Category"
              placeholder="All categories"
              persistent-placeholder
              clearable
              density="comfortable"
              variant="outlined"
              hide-details="auto"
              class="align-self-end"
            />
            <v-autocomplete
              v-else
              v-model="ruleDraft.templateId"
              :items="templateOptions"
              label="Product Template *"
              placeholder="Select template"
              persistent-placeholder
              clearable
              density="comfortable"
              variant="outlined"
              hide-details="auto"
              class="align-self-end"
            />
            <div class="validity-field-wrap align-self-end">
              <div class="validity-field-label">Validity Period</div>
              <div class="d-flex ga-2">
                <AppDatePicker v-model="ruleDraft.startDate" label="Start Date" hide-details />
                <AppDatePicker v-model="ruleDraft.endDate" label="End Date" hide-details />
              </div>
            </div>

            <!-- Row 3: Price Type inline across full row -->
            <div class="wizard-full-row">
              <div class="inline-radio-row">
                <span class="inline-radio-label">Price Type</span>
                <v-radio-group v-model="ruleDraft.computePrice" inline density="compact" hide-details class="inline-radio-group">
                  <v-radio label="Discount" value="DISCOUNT" color="primary" class="mr-3" />
                  <v-radio label="Formula" value="FORMULA" color="primary" class="mr-3" />
                  <v-radio label="Fixed Price" value="FIXED" color="primary" />
                </v-radio-group>
              </div>
            </div>

            <!-- Row 4: Fixed Price / Discount / Formula | Info Alert -->
            <div>
              <v-text-field
                v-if="ruleDraft.computePrice === 'FIXED'"
                v-model.number="ruleDraft.fixedPrice"
                type="number"
                min="0"
                step="0.01"
                :prefix="currencySymbol"
                label="Fixed Price *"
                variant="outlined"
                density="comfortable"
                hide-details="auto"
              />
              <v-text-field
                v-else-if="ruleDraft.computePrice === 'DISCOUNT'"
                v-model.number="ruleDraft.discountPercent"
                type="number"
                min="0.01"
                max="100"
                step="0.01"
                suffix="%"
                label="Discount (%) *"
                variant="outlined"
                density="comfortable"
                hide-details="auto"
              />
              <div v-else class="d-flex flex-column ga-3">
                <v-autocomplete
                  v-model="ruleDraft.base"
                  :items="[
                    { value: 'LIST_PRICE', title: 'Sales Price' },
                    { value: 'STANDARD_PRICE', title: 'Cost' },
                  ]"
                  label="Based on"
                  variant="outlined"
                  density="comfortable"
                  hide-details="auto"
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
                    variant="outlined"
                    density="comfortable"
                    hide-details="auto"
                  />
                  <v-text-field
                    v-model.number="ruleDraft.priceSurcharge"
                    type="number"
                    step="0.01"
                    :prefix="currencySymbol"
                    label="Extra Fee"
                    variant="outlined"
                    density="comfortable"
                    hide-details="auto"
                  />
                </div>
              </div>
            </div>
            <v-alert
              v-if="ruleDraft.computePrice === 'FIXED' || ruleDraft.computePrice === 'FORMULA'"
              type="info"
              variant="tonal"
              density="compact"
              border="start"
            >
              For formula or fixed pricing, the original price isn't shown in sale orders.
            </v-alert>
          </div>

          <v-divider class="my-4" />
          <section>
            <h3 class="wp-doc-section-title mb-2">COMPANY SETTINGS</h3>
            <div class="wizard-grid">
              <v-text-field
                :model-value="companyName"
                label="Company"
                variant="outlined"
                density="comfortable"
                readonly
                hide-details
              />
            </div>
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

.wizard-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  column-gap: 20px;
  row-gap: 10px;
  align-items: start;
}

.wizard-full-row {
  grid-column: 1 / -1;
}

@media (max-width: 760px) {
  .wizard-grid {
    grid-template-columns: minmax(0, 1fr);
  }
}

.validity-field-wrap {
  width: 100%;
}

.validity-field-label {
  font-size: 12px;
  font-weight: 600;
  line-height: 16px;
  color: var(--erp-text-secondary);
  margin-bottom: 6px;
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

.inline-radio-group {
  flex: 1 1 auto;
}

.discard-btn {
  background-color: #f1f5f9 !important;
  color: var(--erp-text-primary) !important;
}
</style>
