<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { useRoute } from 'vue-router';
import type {
  MailTemplateDto,
  ProductAttributeDto,
  ProductComboDto,
  ProductListItemDto,
  ProductTagDto,
  ProductTemplateDetailDto,
  UomDto,
  VariantDto,
} from '@nusa-erp/core-manifest';
import ConfirmDialog from '@/components/common/ConfirmDialog.vue';
import DataTable, { type DataTableColumn } from '@/components/common/DataTable.vue';
import EmptyState from '@/components/common/EmptyState.vue';
import LoadingState from '@/components/common/LoadingState.vue';
import RecordFormBody from '@/components/common/RecordFormBody.vue';
import RecordFormDialogs from '@/components/common/RecordFormDialogs.vue';
import RecordHeader, { type RecordAction } from '@/components/common/RecordHeader.vue';
import type { SmartButtonItem } from '@/components/common/RecordSmartButtons.vue';
import ProductPricesSection from '../ProductPricesSection.vue';
import ProductAttributesSection from '../ProductAttributesSection.vue';
import { useRecordForm } from '@/composables/useRecordForm';
import { useRecordTitle } from '@/composables/useRecordTitle';
import { useTabNavigation } from '@/composables/useTabNavigation';
import { useAuthStore } from '@/stores/auth';
import { useModuleRegistryStore } from '@/stores/moduleRegistry';
import { useProductsStore } from '@/stores/products';
import { useCompanyTaxes } from '@/features/taxes/useCompanyTaxes';
import { productsApiService } from '@/features/products/products.service';
import { variantsApi } from '@/features/products/variants.service';
import { inventoryApi } from '@/features/inventory/api/inventory.service';
import { salesApiService } from '@/features/sales/api/sales.service';
import { useProductSalesButton } from '@/features/sales/composables/useSalesSmartButtons';
import ProductTemplateFields, { type TemplateForm } from './ProductTemplateFields.vue';

const MAX_PER_RUN = 100;
const route = useRoute();
const auth = useAuthStore();
const registry = useModuleRegistryStore();
const productsStore = useProductsStore();
const open = useTabNavigation('products');
const openRetail = useTabNavigation('retail');
const formatIdr = (v: string | number) => productsStore.formatIDR(v);

const canUpdate = computed(() => auth.hasPermission('products.update'));
const canArchive = computed(() => auth.hasPermission('products.archive'));
const hasInventory = computed(() => registry.isModuleInstalled('inventory'));
const hasInventoryStock = computed(() => hasInventory.value && auth.hasPermission('inventory.reports.read'));
const hasPurchase = computed(() => registry.isModuleInstalled('purchase'));
const hasSales = computed(() => registry.isModuleInstalled('sales'));
const hasInvoicing = computed(() => registry.isModuleInstalled('invoicing'));
const hasAccounting = computed(() => registry.isModuleInstalled('accounting'));
const hasPriceLists = computed(() => hasSales.value || registry.isModuleInstalled('retail') || registry.isModuleInstalled('pos'));

type TemplateTab = 'general' | 'attributes' | 'sales' | 'prices' | 'purchase' | 'inventory' | 'accounting';
const activeTab = ref<TemplateTab>('general');

const t = ref<ProductTemplateDetailDto | null>(null);
const onHandByProduct = ref<Record<string, string>>({});
const uoms = ref<UomDto[]>([]);
const categories = ref<Array<{ id: string; name: string; completeName?: string }>>([]);
const allAttributes = ref<ProductAttributeDto[]>([]);
const allProducts = ref<ProductListItemDto[]>([]);
const productTags = ref<ProductTagDto[]>([]);
const combos = ref<ProductComboDto[]>([]);
const mailTemplates = ref<MailTemplateDto[]>([]);
const saleTaxes = useCompanyTaxes();
const purchaseTaxes = useCompanyTaxes();

const loading = ref(true);
const error = ref<string | null>(null);
const selected = ref<Record<string, string[]>>({});
const confirmOpen = ref(false);
const busy = ref(false);
const archiveConfirmOpen = ref(false);

// Inline Create Email Template Modal
const mailDialogOpen = ref(false);
const mailSaving = ref(false);
const mailError = ref<string | null>(null);
const mailDraft = ref({ name: '', subject: '', body: '' });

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
  description: '',
  quotationDescription: '',
  saleWarning: '',
  optionalProductIds: [],
  comboIds: [],
  variantSelection: 'CONFIGURATOR',
  isFavorite: false,
  canBeSold: true,
  canBePurchased: true,
  weight: 0,
  volume: 0,
  saleTaxCodeId: null,
  purchaseTaxCodeId: null,
  avataxCategoryId: null,
  invoiceMailTemplateId: null,
  tagIds: [],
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

watch([hasPurchase, hasInventory, hasPriceLists, hasInvoicing, hasAccounting, () => t.value?.productType], () => {
  if (activeTab.value === 'purchase' && !hasPurchase.value) activeTab.value = 'general';
  if (activeTab.value === 'inventory' && (!hasInventory.value || t.value?.productType !== 'GOODS')) activeTab.value = 'general';
  if (activeTab.value === 'prices' && !hasPriceLists.value) activeTab.value = 'general';
  if (activeTab.value === 'accounting' && !hasInvoicing.value && !hasAccounting.value) activeTab.value = 'general';
});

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
    description: tpl.description ?? '',
    quotationDescription: tpl.quotationDescription ?? '',
    saleWarning: tpl.saleWarning ?? '',
    optionalProductIds: [...(tpl.optionalProductIds ?? [])],
    comboIds: [...(tpl.comboIds ?? [])],
    variantSelection: tpl.variantSelection ?? 'CONFIGURATOR',
    isFavorite: Boolean(tpl.isFavorite),
    canBeSold: tpl.canBeSold ?? true,
    canBePurchased: tpl.canBePurchased ?? true,
    weight: tpl.weight ? Number(tpl.weight) : 0,
    volume: tpl.volume ? Number(tpl.volume) : 0,
    saleTaxCodeId: tpl.saleTaxCodeId ?? null,
    purchaseTaxCodeId: tpl.purchaseTaxCodeId ?? null,
    avataxCategoryId: tpl.avataxCategoryId ?? null,
    invoiceMailTemplateId: tpl.invoiceMailTemplateId ?? null,
    tagIds: [...(tpl.tagIds ?? [])],
  };
}

async function loadStockLevels(tpl: ProductTemplateDetailDto) {
  onHandByProduct.value = {};
  if (!hasInventoryStock.value || tpl.productType !== 'GOODS' || tpl.variants.length === 0) return;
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
    const [tpl, u, c, attrs] = await Promise.all([
      variantsApi.getTemplate(route.params.id as string),
      productsApiService.getUoms(),
      productsApiService.getCategories().catch(() => []),
      variantsApi.getAttributes().catch(() => []),
      productsStore.avataxCategories.length === 0 ? productsStore.fetchAvataxCategories() : Promise.resolve(),
      saleTaxes.load('SALE'),
      hasPurchase.value ? purchaseTaxes.load('PURCHASE') : Promise.resolve(),
      productsApiService.getProducts({ isActive: true, limit: 100 }).then((r) => (allProducts.value = r.data)).catch(() => {}),
      hasSales.value ? salesApiService.getProductTags().then((r) => (productTags.value = r)).catch(() => {}) : Promise.resolve(),
      hasSales.value ? salesApiService.getComboChoices().then((r) => (combos.value = r)).catch(() => {}) : Promise.resolve(),
      hasSales.value ? salesApiService.getMailTemplates('').then((r) => (mailTemplates.value = r)).catch(() => {}) : Promise.resolve(),
    ]);
    t.value = tpl;
    uoms.value = u;
    categories.value = c as Array<{ id: string; name: string }>;
    allAttributes.value = attrs;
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
      description: f.description?.trim() || null,
      quotationDescription: f.quotationDescription?.trim() || null,
      saleWarning: f.saleWarning?.trim() || null,
      optionalProductIds: f.optionalProductIds ?? [],
      comboIds: t.value!.productType === 'COMBO' ? (f.comboIds ?? []) : [],
      variantSelection: f.variantSelection ?? 'CONFIGURATOR',
      isFavorite: Boolean(f.isFavorite),
      canBeSold: Boolean(f.canBeSold),
      canBePurchased: Boolean(f.canBePurchased),
      weight: t.value!.productType === 'GOODS' ? Number(f.weight ?? 0) : 0,
      volume: t.value!.productType === 'GOODS' ? Number(f.volume ?? 0) : 0,
      saleTaxCodeId: f.saleTaxCodeId ?? null,
      purchaseTaxCodeId: f.purchaseTaxCodeId ?? null,
      avataxCategoryId: f.avataxCategoryId ?? null,
      invoiceMailTemplateId: f.invoiceMailTemplateId ?? null,
      tagIds: f.tagIds ?? [],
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

const avataxItems = computed(() =>
  productsStore.avataxCategories.map((a) => ({ value: a.id, title: `[${a.code}] ${a.description}` })),
);
const optionalProductOptions = computed(() =>
  allProducts.value.map((p) => ({ value: p.id, title: p.internalReference ? `[${p.internalReference}] ${p.name}` : p.name })),
);
const comboOptions = computed(() => combos.value.map((c) => ({ value: c.id, title: c.name })));
const mailTemplateOptions = computed(() => mailTemplates.value.map((m) => ({ value: m.id, title: m.name })));
const taxItems = (codes: typeof saleTaxes.codes.value, keep: string | null | undefined) =>
  codes.filter((c) => c.isActive || c.id === keep).map((c) => ({ value: c.id, title: c.name }));

const headerActions = computed<RecordAction[]>(() => {
  const tpl = t.value;
  if (!tpl) return [];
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

const combinations = computed(() => (t.value ? t.value.attributes.reduce((n, a) => n * (selected.value[a.id]?.length ?? 0), 1) : 0));
const existingKeys = computed(() => new Set((t.value?.variants ?? []).map((v) => v.values.map((x) => x.valueId).sort().join('.'))));
const newCount = computed(() => {
  if (!t.value || combinations.value === 0 || combinations.value > MAX_PER_RUN) return 0;
  let combosList: string[][] = [[]];
  for (const a of t.value.attributes) combosList = combosList.flatMap((c) => (selected.value[a.id] ?? []).map((v) => [...c, v]));
  return combosList.filter((c) => !existingKeys.value.has([...c].sort().join('.'))).length;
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
  ...(hasInventoryStock.value && t.value?.productType === 'GOODS' ? [{ key: 'onHand', label: 'On hand', width: '120px' }] : []),
]);
const rows = computed(() => (t.value?.variants ?? []).map((v) => ({ ...v, id: v.productId })));
const valueOf = (v: VariantDto, attributeId: string) => v.values.find((x) => x.attributeId === attributeId)?.valueName ?? '—';
const openVariant = (v: VariantDto) => open(`/products/${v.productId}`, v.name, 'mdi-package-variant-closed', 'rel-variant', v.productId);
const openAttributeConfig = (attributeId: string, name: string) =>
  open(`/products/attributes/${attributeId}`, name, 'mdi-format-list-checks', 'attribute-detail', attributeId);

function openCreateMailTemplate() {
  mailError.value = null;
  mailDraft.value = { name: '', subject: '', body: '' };
  mailDialogOpen.value = true;
}

async function submitMailTemplate() {
  mailError.value = null;
  if (!mailDraft.value.name.trim() || !mailDraft.value.subject.trim() || !mailDraft.value.body.trim()) {
    mailError.value = 'Fill in template name, subject, and body';
    return;
  }
  mailSaving.value = true;
  try {
    const created = await salesApiService.createMailTemplate({
      name: mailDraft.value.name.trim(),
      model: 'account.move',
      subject: mailDraft.value.subject.trim(),
      body: mailDraft.value.body.trim(),
      isActive: true,
    });
    mailTemplates.value = [...mailTemplates.value, created];
    form.value.invoiceMailTemplateId = created.id;
    mailDialogOpen.value = false;
  } catch (err: any) {
    mailError.value = err?.message || 'Could not create email template';
  } finally {
    mailSaving.value = false;
  }
}

const templateSalesButtons = useProductSalesButton(
  computed(() => t.value?.id),
  computed(() => t.value?.baseUomName || 'Units'),
  'template',
);

const smartButtons = computed<SmartButtonItem[]>(() => {
  const tpl = t.value;
  if (!tpl) return [];
  return [
    {
      id: `tpl-variants-${tpl.id}`,
      icon: 'mdi-shape-plus-outline',
      label: 'Variants',
      count: tpl.variantCount,
      alwaysShow: true,
      onClick: () => open(`/products/variants?templateId=${tpl.id}`, `${tpl.name} Variants`, 'mdi-shape-plus-outline', 'variants', tpl.id),
    },
    ...templateSalesButtons.value,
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
        <div class="wp-card mb-4">
          <!-- Odoo Header: Star, Name, Sales / Purchase checkboxes -->
          <div class="odoo-tpl-head mb-4">
            <div class="d-flex align-center ga-2 mb-1">
              <v-btn
                :icon="form.isFavorite ? 'mdi-star' : 'mdi-star-outline'"
                :color="form.isFavorite ? 'amber-darken-2' : 'default'"
                variant="text"
                size="small"
                density="compact"
                :disabled="recordForm.readonly.value"
                aria-label="Favorite"
                @click="form.isFavorite = !form.isFavorite"
              />
              <span class="text-h6 font-weight-semibold">{{ form.name }}</span>
            </div>
            <div class="d-flex flex-wrap ga-4 pl-8">
              <v-checkbox v-model="form.canBeSold" label="Sales" color="primary" density="compact" hide-details />
              <v-checkbox v-if="hasPurchase" v-model="form.canBePurchased" label="Purchase" color="primary" density="compact" hide-details />
            </div>
          </div>

          <v-tabs v-model="activeTab" density="compact" color="primary" class="odoo-tabs">
            <v-tab value="general" prepend-icon="mdi-information-outline">General Information</v-tab>
            <v-tab value="attributes" prepend-icon="mdi-shape-plus-outline">Attributes &amp; Variants</v-tab>
            <v-tab value="sales" prepend-icon="mdi-cart-outline">Sales</v-tab>
            <v-tab v-if="hasPriceLists" value="prices" prepend-icon="mdi-tag-multiple-outline">Prices</v-tab>
            <v-tab v-if="hasPurchase" value="purchase" prepend-icon="mdi-store-outline">Purchase</v-tab>
            <v-tab v-if="hasInventory && t.productType === 'GOODS'" value="inventory" prepend-icon="mdi-warehouse">Inventory</v-tab>
            <v-tab v-if="hasInvoicing || hasAccounting" value="accounting" prepend-icon="mdi-receipt-text-outline">Accounting</v-tab>
          </v-tabs>

          <div class="odoo-tab-panel">
            <v-window v-model="activeTab">
            <!-- Tab 1: General Information -->
            <v-window-item value="general" class="pt-4">
              <ProductTemplateFields v-model="form" :uoms="uoms" :categories="categories" existing class="mb-4" />
              <div class="wp-form-grid mb-4">
                <v-autocomplete
                  v-if="saleTaxes.isPkp.value"
                  v-model="form.saleTaxCodeId"
                  :items="taxItems(saleTaxes.codes.value, form.saleTaxCodeId)"
                  label="Sales Taxes"
                  clearable
                  density="comfortable"
                  variant="outlined"
                />
                <v-autocomplete
                  v-model="form.avataxCategoryId"
                  :items="avataxItems"
                  label="Avatax Category"
                  clearable
                  density="comfortable"
                  variant="outlined"
                />
                <v-autocomplete
                  v-if="hasPurchase && saleTaxes.isPkp.value"
                  v-model="form.purchaseTaxCodeId"
                  :items="taxItems(purchaseTaxes.codes.value, form.purchaseTaxCodeId)"
                  label="Purchase Taxes"
                  clearable
                  density="comfortable"
                  variant="outlined"
                />
                <v-autocomplete
                  v-if="form.productType === 'COMBO' && hasSales"
                  v-model="form.comboIds"
                  :items="comboOptions"
                  label="Combo Choices"
                  multiple
                  chips
                  closable-chips
                  clearable
                  density="comfortable"
                  variant="outlined"
                />
                <v-text-field
                  :model-value="auth.activeCompany?.name || 'Visible to all'"
                  label="Company"
                  readonly
                  density="comfortable"
                  variant="outlined"
                />
              </div>
              <section class="wp-doc-section">
                <h2 class="wp-doc-section-title">INTERNAL NOTES</h2>
                <v-textarea
                  v-model="form.description"
                  placeholder="This note is only for internal purposes."
                  rows="3"
                  auto-grow
                  variant="outlined"
                />
              </section>
            </v-window-item>

            <!-- Tab 2: Attributes & Variants (Odoo 19 style) -->
            <v-window-item value="attributes" class="pt-1">
              <ProductAttributesSection
                :variant-selection="form.variantSelection ?? 'CONFIGURATOR'"
                :template-detail="t"
                :all-attributes="allAttributes"
                :readonly="recordForm.readonly.value || !canUpdate"
                class="mb-6"
                @update:variant-selection="(val) => { form.variantSelection = val; }"
                @updated="(tpl) => { t = tpl; for (const a of tpl.attributes) selected[a.id] ??= []; }"
                @attribute-created="(attrs) => { allAttributes = attrs; }"
              />

              <section v-if="!recordForm.readonly.value && auth.hasPermission('products.create') && t.isActive" class="mb-4" aria-label="Create variants">
                <h2 class="wp-doc-section-title">Generate Variants</h2>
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

              <h2 class="wp-doc-section-title">Variants ({{ t.variantCount }})</h2>
              <DataTable :columns="columns" :rows="rows" hide-pagination empty-icon="mdi-shape-outline" empty-title="No variants yet" empty-description="Select attribute values above, then create the variants." @row-click="openVariant">
                <template #cell:sku="{ item }"><span class="wp-code">{{ item.sku ?? '—' }}</span><span v-if="!item.isActive" class="wp-muted">, archived</span></template>
                <template v-for="a in t.attributes" :key="a.id" #[`cell:attr:${a.id}`]="{ item }">{{ valueOf(item, a.id) }}</template>
                <template #cell:barcode="{ item }"><span class="wp-muted">{{ item.barcode ?? 'Set on the product' }}</span></template>
                <template #cell:salePrice="{ item }"><span class="wp-num">{{ formatIdr(item.salePrice) }}</span></template>
                <template #cell:onHand="{ item }"><span class="wp-num">{{ onHandByProduct[item.productId] ?? '0' }}</span></template>
              </DataTable>
              <p class="wp-hint mt-2">Open a variant to change its barcode, price, tags, or status on the variant page.</p>
            </v-window-item>

            <!-- Tab 3: Sales (Odoo balanced 2x2 grid) -->
            <v-window-item value="sales" class="pt-1">
              <v-row>
                <v-col cols="12" md="6">
                  <section class="wp-doc-section">
                    <h2 class="wp-doc-section-title">UPSELL &amp; CROSS-SELL</h2>
                    <v-autocomplete
                      v-model="form.optionalProductIds"
                      :items="optionalProductOptions"
                      label="Optional Products"
                      multiple
                      chips
                      closable-chips
                      clearable
                      density="comfortable"
                      variant="outlined"
                      hide-details="auto"
                    />
                  </section>
                </v-col>
                <v-col cols="12" md="6">
                  <section class="wp-doc-section">
                    <h2 class="wp-doc-section-title">EXTRA INFO</h2>
                    <v-autocomplete
                      v-if="hasSales"
                      v-model="form.tagIds"
                      :items="productTags"
                      item-title="name"
                      item-value="id"
                      label="Tags"
                      multiple
                      chips
                      closable-chips
                      clearable
                      density="comfortable"
                      variant="outlined"
                      hide-details="auto"
                    />
                    <p v-else class="wp-hint">Install Sales to tag products.</p>
                  </section>
                </v-col>
              </v-row>

              <v-row class="mt-2">
                <v-col cols="12" md="6">
                  <section class="wp-doc-section">
                    <h2 class="wp-doc-section-title">QUOTATION DESCRIPTION</h2>
                    <v-textarea
                      v-model="form.quotationDescription"
                      placeholder="Noise-reducing panels for open spaces..."
                      rows="3"
                      auto-grow
                      variant="outlined"
                      hide-details="auto"
                    />
                  </section>
                </v-col>
                <v-col cols="12" md="6">
                  <section class="wp-doc-section">
                    <h2 class="wp-doc-section-title">WARNING ON SALES ORDERS</h2>
                    <v-textarea
                      v-model="form.saleWarning"
                      placeholder="e.g. This product is defective."
                      rows="3"
                      auto-grow
                      variant="outlined"
                      hide-details="auto"
                    />
                  </section>
                </v-col>
              </v-row>
            </v-window-item>

            <!-- Tab 4: Prices -->
            <v-window-item v-if="hasPriceLists" value="prices" class="pt-1">
              <ProductPricesSection
                :template-id="t.id"
                :product-name="t.name"
                :base-uom-symbol="t.baseUomName"
                :variants="t.variants"
                :readonly="recordForm.readonly.value || !canUpdate"
              />
            </v-window-item>

            <!-- Tab 5: Purchase -->
            <v-window-item v-if="hasPurchase" value="purchase" class="pt-4">
              <div class="wp-form-grid">
                <v-autocomplete
                  v-model="form.purchasePolicy"
                  :items="[{ value: 'ORDERED', title: 'Ordered quantities' }, { value: 'RECEIVED', title: 'Received quantities' }]"
                  label="Purchase Control Policy"
                  density="comfortable"
                  variant="outlined"
                />
              </div>
            </v-window-item>

            <!-- Tab 6: Inventory -->
            <v-window-item v-if="hasInventory && t.productType === 'GOODS'" value="inventory" class="pt-4">
              <section class="wp-doc-section">
                <h2 class="wp-doc-section-title">LOGISTICS</h2>
                <div class="wp-form-grid">
                  <v-text-field v-model.number="form.weight" type="number" min="0" step="any" label="Weight" suffix="kg" density="comfortable" variant="outlined" />
                  <v-text-field v-model.number="form.volume" type="number" min="0" step="any" label="Volume" suffix="m³" density="comfortable" variant="outlined" />
                </div>
              </section>
            </v-window-item>

            <!-- Tab 7: Accounting -->
            <v-window-item v-if="hasInvoicing || hasAccounting" value="accounting" class="pt-4">
              <section class="wp-doc-section">
                <h2 class="wp-doc-section-title">AUTOMATIC EMAIL AT INVOICE</h2>
                <div v-if="hasSales" class="d-flex align-start ga-2" style="max-width: 520px">
                  <v-autocomplete
                    v-model="form.invoiceMailTemplateId"
                    :items="mailTemplateOptions"
                    label="Email Template"
                    clearable
                    density="comfortable"
                    variant="outlined"
                    hide-details="auto"
                    class="flex-grow-1"
                  />
                  <v-btn
                    v-if="!recordForm.readonly.value"
                    variant="tonal"
                    color="primary"
                    class="text-none mt-1"
                    prepend-icon="mdi-plus"
                    @click="openCreateMailTemplate"
                  >
                    New
                  </v-btn>
                </div>
              </section>
            </v-window-item>
            </v-window>
          </div>
        </div>
      </RecordFormBody>

      <v-dialog v-model="mailDialogOpen" max-width="520" persistent>
        <v-card>
          <v-card-title class="pt-4 px-5">New Email Template</v-card-title>
          <v-card-text class="px-5 py-2">
            <v-alert v-if="mailError" type="error" variant="tonal" density="compact" class="mb-3">{{ mailError }}</v-alert>
            <v-text-field v-model="mailDraft.name" label="Template Name *" placeholder="e.g. Invoice: Product Delivery Info" variant="outlined" density="comfortable" class="mb-3" />
            <v-text-field v-model="mailDraft.subject" label="Subject *" placeholder="e.g. Your Invoice" variant="outlined" density="comfortable" class="mb-3" />
            <v-textarea v-model="mailDraft.body" label="Body *" rows="4" variant="outlined" />
          </v-card-text>
          <v-card-actions class="px-5 pb-4">
            <v-spacer />
            <v-btn variant="text" class="text-none" :disabled="mailSaving" @click="mailDialogOpen = false">Cancel</v-btn>
            <v-btn color="primary" variant="flat" class="text-none" :loading="mailSaving" @click="submitMailTemplate">Save</v-btn>
          </v-card-actions>
        </v-card>
      </v-dialog>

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
.odoo-tpl-head {
  padding-bottom: 12px;
  border-bottom: 1px solid var(--erp-divider);
}

.attr-table {
  border: 1px solid rgba(var(--v-border-color), 0.12);
  border-radius: 8px;
}

:deep(.v-window) {
  overflow: visible;
}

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
