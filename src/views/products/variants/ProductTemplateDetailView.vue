<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { useRoute } from 'vue-router';
import type { ProductTemplateDetailDto, UomDto, VariantDto } from '@nusa-erp/core-manifest';
import ConfirmDialog from '@/components/common/ConfirmDialog.vue';
import DataTable, { type DataTableColumn } from '@/components/common/DataTable.vue';
import EmptyState from '@/components/common/EmptyState.vue';
import LoadingState from '@/components/common/LoadingState.vue';
import RecordFormBody from '@/components/common/RecordFormBody.vue';
import RecordFormDialogs from '@/components/common/RecordFormDialogs.vue';
import RecordHeader, { type RecordAction } from '@/components/common/RecordHeader.vue';
import type { SmartButtonItem } from '@/components/common/RecordSmartButtons.vue';
import { useRecordForm } from '@/composables/useRecordForm';
import { useRecordTitle } from '@/composables/useRecordTitle';
import { useTabNavigation } from '@/composables/useTabNavigation';
import { useAuthStore } from '@/stores/auth';
import { useModuleRegistryStore } from '@/stores/moduleRegistry';
import { useProductsStore } from '@/stores/products';
import { productsApiService } from '@/features/products/products.service';
import { variantsApi } from '@/features/products/variants.service';
import ProductTemplateFields, { type TemplateForm } from './ProductTemplateFields.vue';
import { inventoryApi } from '@/features/inventory/api/inventory.service';

const MAX_PER_RUN = 100;
const route = useRoute();
const auth = useAuthStore();
const registry = useModuleRegistryStore();
const productsStore = useProductsStore();
const open = useTabNavigation('products');
const formatIdr = (v: string | number) => productsStore.formatIDR(v);

const canUpdate = computed(() => auth.hasPermission('products.update'));
const canArchive = computed(() => auth.hasPermission('products.archive'));
const hasInventory = computed(() => registry.isModuleInstalled('inventory') && auth.hasPermission('inventory.reports.read'));

const t = ref<ProductTemplateDetailDto | null>(null);
const onHandByProduct = ref<Record<string, string>>({});
const uoms = ref<UomDto[]>([]);
const categories = ref<Array<{ id: string; name: string; completeName?: string }>>([]);
const loading = ref(true);
const error = ref<string | null>(null);
const selected = ref<Record<string, string[]>>({});
const confirmOpen = ref(false);
const busy = ref(false);
const archiveConfirmOpen = ref(false);

const form = ref<TemplateForm>({
  name: '',
  skuPrefix: '',
  productType: 'GOODS',
  baseUomId: null,
  categoryId: null,
  salePrice: 0,
  purchasePrice: 0,
  salesInvoicePolicy: 'ORDERED',
  purchasePolicy: 'ORDERED',
  trackingMethod: 'NONE',
});

const recordForm = useRecordForm(form, {
  listPath: '/products/templates',
  recordPath: (id) => `/products/templates/${id}`,
  canManage: canUpdate,
  isEdit: computed(() => true),
  canDelete: computed(() => canArchive.value && t.value?.variantCount === 0),
  save,
});

useRecordTitle(() => t.value?.name, true);

function formOf(tpl: ProductTemplateDetailDto): TemplateForm {
  return {
    name: tpl.name,
    skuPrefix: tpl.skuPrefix,
    productType: tpl.productType,
    baseUomId: tpl.baseUomId,
    categoryId: tpl.categoryId,
    salePrice: Math.round(parseFloat(tpl.salePrice) || 0),
    purchasePrice: Math.round(parseFloat(tpl.purchasePrice) || 0),
    salesInvoicePolicy: tpl.salesInvoicePolicy ?? 'ORDERED',
    purchasePolicy: tpl.purchasePolicy ?? 'ORDERED',
    trackingMethod: tpl.trackingMethod ?? 'NONE',
  };
}

async function loadStockLevels(tpl: ProductTemplateDetailDto) {
  onHandByProduct.value = {};
  if (!hasInventory.value || tpl.productType !== 'GOODS' || tpl.variants.length === 0) return;
  try {
    const res = await inventoryApi.getStock({ search: tpl.skuPrefix, limit: 100 });
    const map: Record<string, string> = {};
    for (const row of res.items) {
      if (row.productId) map[row.productId] = `${parseFloat(row.onHand)} ${row.baseUomSymbol}`;
    }
    onHandByProduct.value = map;
  } catch {
    // Optional integration — ignore errors silently
  }
}

async function load() {
  loading.value = true;
  error.value = null;
  try {
    const [tpl, u, c] = await Promise.all([
      variantsApi.getTemplate(route.params.id as string),
      productsApiService.getUoms(),
      productsApiService.getCategories().catch(() => []),
    ]);
    t.value = tpl;
    uoms.value = u;
    categories.value = c as Array<{ id: string; name: string }>;
    form.value = formOf(tpl);
    recordForm.markClean();
    for (const a of tpl.attributes) selected.value[a.id] ??= [];
    loadStockLevels(t.value);
  } catch (err) {
    error.value = err instanceof Error ? err.message : 'Could not load the template';
  } finally {
    loading.value = false;
  }
}
watch(() => route.params.id, (id) => id && route.name === 'products-template-detail' && load(), { immediate: true });

async function save() {
  const f = form.value;
  if (f.name.trim().length < 2) return void (recordForm.error.value = 'Enter the template name');
  if (!/^[A-Za-z0-9]{2,20}$/.test(f.skuPrefix.trim())) return void (recordForm.error.value = 'SKU prefix: 2–20 letters or digits');
  await recordForm.commit(async () => {
    t.value = await variantsApi.updateTemplate(t.value!.id, {
      name: f.name.trim(),
      skuPrefix: f.skuPrefix.trim().toUpperCase(),
      categoryId: f.categoryId,
      salePrice: f.salePrice ?? 0,
      purchasePrice: f.purchasePrice ?? 0,
      salesInvoicePolicy: f.salesInvoicePolicy,
      purchasePolicy: f.purchasePolicy,
      trackingMethod: t.value!.productType === 'GOODS' ? f.trackingMethod : 'NONE',
    });
    form.value = formOf(t.value);
    return { id: t.value.id, title: t.value.name };
  });
}

async function confirmToggleArchive() {
  if (!t.value) return;
  busy.value = true;
  error.value = null;
  try {
    const nextActive = !t.value.isActive;
    t.value = await variantsApi.updateTemplate(t.value.id, { isActive: nextActive });
    recordForm.notice.value = nextActive ? 'Template restored' : 'Template and its active variants archived';
    archiveConfirmOpen.value = false;
  } catch (err) {
    error.value = err instanceof Error ? err.message : 'Could not change template status';
    archiveConfirmOpen.value = false;
  } finally {
    busy.value = false;
  }
}

const headerActions = computed<RecordAction[]>(() => {
  const tpl = t.value;
  if (!tpl) return [];
  // archiving a template archives all its variants: the same permission as archiving a product
  const archive: RecordAction[] =
    canArchive.value && recordForm.readonly.value
      ? [
          tpl.isActive
            ? { id: 'archive', label: 'Archive', icon: 'mdi-archive-arrow-down-outline', danger: true, onClick: () => (archiveConfirmOpen.value = true) }
            : { id: 'restore', label: 'Restore', icon: 'mdi-restore', secondary: true, onClick: () => (archiveConfirmOpen.value = true) },
        ]
      : [];
  return [...recordForm.actions.value, ...archive];
});

/** Explicit selection only: the count is shown before anything is created. */
const combinations = computed(() => (t.value ? t.value.attributes.reduce((n, a) => n * (selected.value[a.id]?.length ?? 0), 1) : 0));
const existingKeys = computed(() => new Set((t.value?.variants ?? []).map((v) => v.values.map((x) => x.valueId).sort().join('.'))));
const newCount = computed(() => {
  if (!t.value || combinations.value === 0 || combinations.value > MAX_PER_RUN) return 0;
  let combos: string[][] = [[]];
  for (const a of t.value.attributes) combos = combos.flatMap((c) => (selected.value[a.id] ?? []).map((v) => [...c, v]));
  return combos.filter((c) => !existingKeys.value.has([...c].sort().join('.'))).length;
});

async function generate() {
  if (!t.value) return;
  busy.value = true;
  error.value = null;
  try {
    const res = await variantsApi.generateVariants(t.value.id, { selections: t.value.attributes.map((a) => ({ attributeId: a.id, valueIds: selected.value[a.id] ?? [] })) });
    t.value = res.template;
    recordForm.notice.value = `${res.created} variants created${res.skipped ? `, ${res.skipped} existing combinations skipped` : ''}`;
    for (const a of t.value.attributes) selected.value[a.id] = [];
    loadStockLevels(t.value);
  } catch (err) {
    error.value = err instanceof Error ? err.message : 'Could not create the variants';
  } finally {
    busy.value = false;
    confirmOpen.value = false;
  }
}

const columns = computed<DataTableColumn[]>(() => [
  { key: 'sku', label: 'SKU', width: '200px' },
  ...(t.value?.attributes ?? []).map((a) => ({ key: `attr:${a.id}`, label: a.name, width: '130px' })),
  { key: 'barcode', label: 'Barcode', width: '150px' },
  { key: 'salePrice', label: 'Sales price', width: '140px' },
  ...(hasInventory.value && t.value?.productType === 'GOODS' ? [{ key: 'onHand', label: 'On hand', width: '120px' }] : []),
]);
const rows = computed(() => (t.value?.variants ?? []).map((v) => ({ ...v, id: v.productId })));
const valueOf = (v: VariantDto, attributeId: string) => v.values.find((x) => x.attributeId === attributeId)?.valueName ?? '—';
const openVariant = (v: VariantDto) => open(`/products/${v.productId}`, v.name, 'mdi-package-variant-closed', 'rel-variant', v.productId);

// Stock and prices of the variants in Retail (inert when Retail is not installed)
const openRetail = useTabNavigation('retail');
const smartButtons = computed<SmartButtonItem[]>(() => {
  const tpl = t.value;
  if (!tpl) return [];
  return [
    {
      id: `tpl-retail-${tpl.id}`,
      icon: 'mdi-view-grid-outline',
      label: 'Stock and prices',
      count: tpl.variantCount,
      module: 'retail',
      permission: 'retail.read',
      onClick: () => openRetail(`/retail/catalog?templateId=${tpl.id}`, 'Catalog', 'mdi-view-grid-outline', 'catalog', `templateId=${tpl.id}`),
    },
  ];
});
const ACTIVE_TONE = { label: 'Active', color: 'var(--erp-status-success)', bg: 'var(--erp-status-success-bg)' };
const ARCHIVED_TONE = { label: 'Archived', color: 'var(--erp-text-secondary)', bg: 'var(--erp-disabled-bg)' };
</script>

<template>
  <div class="wp-page pa-4 pa-md-6">
    <LoadingState v-if="loading && !t" :rows="4" :columns="4" />
    <EmptyState v-else-if="error && !t" icon="mdi-alert-circle-outline" title="The template could not be loaded" :description="error" />
    <template v-else-if="t">
      <RecordHeader
        :title="t.name"
        :subtitle="`${t.skuPrefix}, ${t.attributeNames.join(' × ')}, base price ${formatIdr(t.salePrice)}, ${t.baseUomName}`"
        :status="t.isActive ? ACTIVE_TONE : ARCHIVED_TONE"
        :actions="headerActions"
        :smart-buttons="smartButtons"
      />
      <v-alert v-if="error" type="error" variant="tonal" density="compact" class="mb-4" closable @click:close="error = null">{{ error }}</v-alert>
      <v-alert v-if="recordForm.error.value" type="error" variant="tonal" density="compact" class="mb-4" closable @click:close="recordForm.error.value = null">
        {{ recordForm.error.value }}
      </v-alert>

      <RecordFormBody :readonly="recordForm.readonly.value" @submit="save">
        <section class="wp-card mb-4" aria-label="Template">
          <ProductTemplateFields v-model="form" :uoms="uoms" :categories="categories" existing />
        </section>
      </RecordFormBody>

      <section v-if="auth.hasPermission('products.create') && t.isActive && recordForm.readonly.value" class="wp-card mb-4" aria-label="Create variants">
        <h2 class="wp-section-title">Create variants</h2>
        <p class="wp-hint mb-3">Select only the values you actually sell. Existing combinations are skipped; at most {{ MAX_PER_RUN }} combinations per run.</p>
        <div v-for="a in t.attributes" :key="a.id" class="axis">
          <span class="axis-name">{{ a.name }}</span>
          <div class="axis-values">
            <v-checkbox
              v-for="v in a.values"
              :key="v.id"
              v-model="selected[a.id]"
              :value="v.id"
              density="compact"
              hide-details
              class="value"
            >
              <template #label>
                <span>{{ v.name }}</span>
                <span v-if="v.priceExtra && Number(v.priceExtra) !== 0" class="price-extra ml-1">
                  ({{ Number(v.priceExtra) > 0 ? '+' : '' }}{{ formatIdr(v.priceExtra) }})
                </span>
              </template>
            </v-checkbox>
            <v-btn size="small" variant="text" color="primary" class="text-none set-btn" @click="selected[a.id] = a.values.map((v) => v.id)">All</v-btn>
            <v-btn size="small" variant="text" color="primary" class="text-none set-btn" @click="selected[a.id] = []">Clear</v-btn>
          </div>
        </div>
        <div class="wp-toolbar mt-3">
          <span :class="combinations > MAX_PER_RUN ? 'wp-negative' : 'wp-muted'">
            {{ combinations > MAX_PER_RUN ? `${combinations} combinations exceed the limit of ${MAX_PER_RUN}` : `${combinations} combinations, ${newCount} new variants` }}
          </span>
          <v-spacer />
          <v-btn color="primary" elevation="0" class="text-none" prepend-icon="mdi-shape-plus-outline" :disabled="newCount === 0 || combinations > MAX_PER_RUN" @click="confirmOpen = true">Create {{ newCount }} variants</v-btn>
        </div>
      </section>

      <h2 class="wp-section-title">Variants ({{ t.variantCount }})</h2>
      <DataTable :columns="columns" :rows="rows" hide-pagination empty-icon="mdi-shape-outline" empty-title="No variants yet" empty-description="Select attribute values above, then create the variants." @row-click="openVariant">
        <template #cell:sku="{ item }"><span class="wp-code">{{ item.sku ?? '—' }}</span><span v-if="!item.isActive" class="wp-muted">, archived</span></template>
        <template v-for="a in t.attributes" :key="a.id" #[`cell:attr:${a.id}`]="{ item }">{{ valueOf(item, a.id) }}</template>
        <template #cell:barcode="{ item }"><span class="wp-muted">{{ item.barcode ?? 'Set on the product' }}</span></template>
        <template #cell:salePrice="{ item }"><span class="wp-num">{{ formatIdr(item.salePrice) }}</span></template>
        <template #cell:onHand="{ item }"><span class="wp-num">{{ onHandByProduct[item.productId] ?? '0' }}</span></template>
      </DataTable>
      <p class="wp-hint mt-2">Open a variant to change its barcode, price or status on the product page.</p>

      <ConfirmDialog
        v-model="confirmOpen"
        :title="`Create ${newCount} variants?`"
        message="Each variant becomes its own product with a SKU built from the prefix and the value codes. Variants are never deleted automatically; archive unused ones on the product page."
        confirm-text="Create variants"
        icon="mdi-shape-plus-outline"
        :loading="busy"
        @confirm="generate"
      />

      <ConfirmDialog
        v-model="archiveConfirmOpen"
        :title="t.isActive ? 'Archive template?' : 'Restore template?'"
        :message="t.isActive
          ? `Archive '${t.name}' and all of its active variants? Existing transaction history is kept.`
          : `Restore '${t.name}' so new variants can be generated again?`"
        :confirm-text="t.isActive ? 'Archive' : 'Restore'"
        :color="t.isActive ? 'error' : 'primary'"
        :icon="t.isActive ? 'mdi-archive-arrow-down-outline' : 'mdi-restore'"
        :loading="busy"
        @confirm="confirmToggleArchive"
      />

      <RecordFormDialogs
        v-model:discard-open="recordForm.discardOpen.value"
        v-model:delete-open="recordForm.deleteOpen.value"
        v-model:notice="recordForm.notice.value"
        :deleting="recordForm.deleting.value"
        :delete-message="`Permanently delete template '${t.name}'?`"
        @confirm-discard="recordForm.confirmDiscard"
        @confirm-delete="recordForm.erase(() => variantsApi.deleteTemplate(t!.id))"
      />
    </template>
  </div>
</template>

<style scoped>
.axis {
  display: flex;
  gap: 12px;
  padding: 8px 0;
  border-top: 1px solid var(--erp-divider);
}

.axis-name {
  width: 120px;
  flex-shrink: 0;
  font-weight: 600;
  font-size: 13px;
}

.axis-values {
  display: flex;
  flex-wrap: wrap;
  gap: 6px 14px;
  align-items: center;
}

.value {
  flex: 0 0 auto;
  font-size: 13px;
}

.set-btn {
  min-width: 0;
  padding: 0 8px;
  font-size: 12px;
  letter-spacing: 0;
}

.price-extra {
  font-size: 12px;
  color: var(--erp-primary-hover);
  font-weight: 500;
}
</style>
