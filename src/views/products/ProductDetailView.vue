<script setup lang="ts">
import { ref, computed, watch, onActivated } from 'vue';
import { useRoute } from 'vue-router';
import type {
  ProductDetailDto,
  ProductListItemDto,
  ProductComboDto,
  ProductTemplateDetailDto,
} from '@nusa-erp/core-manifest';
import { useProductsStore } from '@/stores/products';
import { useAuthStore } from '@/stores/auth';
import { useWorkspaceStore } from '@/stores/workspace';
import { useModuleRegistryStore } from '@/stores/moduleRegistry';
import ProductArchiveModal from './ProductArchiveModal.vue';
import ProductPackagingSection from './ProductPackagingSection.vue';
import ProductVendorsSection from './ProductVendorsSection.vue';
import ProductPricesSection from './ProductPricesSection.vue';
import ProductAttributesSection from './ProductAttributesSection.vue';
import RecordHeader, { type RecordAction } from '@/components/common/RecordHeader.vue';
import ConfirmDialog from '@/components/common/ConfirmDialog.vue';
import LoadingState from '@/components/common/LoadingState.vue';
import EmptyState from '@/components/common/EmptyState.vue';
import { useTabNavigation } from '@/composables/useTabNavigation';
import type { SmartButtonItem } from '@/components/common/RecordSmartButtons.vue';
import { useProductStockButtons } from '@/features/inventory/composables/useInventorySmartButtons';
import { usePosOrdersButton } from '@/features/pos/composables/usePosSmartButtons';
import { useProductSalesButton } from '@/features/sales/composables/useSalesSmartButtons';
import { useRelatedButtons } from '@/composables/useRelatedButtons';
import { variantsApi } from '@/features/products/variants.service';
import { purchaseApiService } from '@/features/purchase/api/purchase.service';
import { inventoryApi } from '@/features/inventory/api/inventory.service';
import { productsApiService } from '@/features/products/products.service';
import { productExtrasApi } from '@/features/products/product-extras.service';

const route = useRoute();
const productsStore = useProductsStore();
const authStore = useAuthStore();
const workspaceStore = useWorkspaceStore();
const registry = useModuleRegistryStore();
const open = useTabNavigation('products');
const openInventory = useTabNavigation('inventory');
const openPurchase = useTabNavigation('purchase');

const productId = computed(() => route.params.id as string);
const product = ref<ProductDetailDto | null>(null);
const loading = ref(true);
const loadError = ref<string | null>(null);
let loadSeq = 0;
const templateDetail = ref<ProductTemplateDetailDto | null>(null);
const optionalProducts = ref<ProductListItemDto[]>([]);
const comboChoices = ref<ProductComboDto[]>([]);

const hasInventory = computed(() => registry.isModuleInstalled('inventory'));
const hasPurchase = computed(() => registry.isModuleInstalled('purchase'));
const hasAccounting = computed(() => registry.isModuleInstalled('accounting'));
const hasInvoicing = computed(() => registry.isModuleInstalled('invoicing'));
const hasSales = computed(() => registry.isModuleInstalled('sales'));
const hasValuation = computed(() => hasInventory.value && hasAccounting.value);
const hasPriceLists = computed(() => hasSales.value || registry.isModuleInstalled('retail') || registry.isModuleInstalled('pos'));

type ProductTab = 'general' | 'attributes' | 'sales' | 'prices' | 'purchase' | 'inventory' | 'accounting';
const activeTab = ref<ProductTab>('general');

const isChildVariant = computed(
  () => route.query.variant === '1' && Boolean(product.value?.variantValues && product.value.variantValues.length > 0),
);

watch([hasPurchase, hasInventory, hasPriceLists, hasAccounting, hasInvoicing, () => product.value?.productType, isChildVariant], () => {
  if (activeTab.value === 'purchase' && !hasPurchase.value) activeTab.value = 'general';
  if (activeTab.value === 'inventory' && (!hasInventory.value || product.value?.productType !== 'GOODS')) activeTab.value = 'general';
  if (activeTab.value === 'prices' && !hasPriceLists.value) activeTab.value = 'general';
  if (activeTab.value === 'attributes' && isChildVariant.value) activeTab.value = 'general';
  if (activeTab.value === 'accounting' && !hasInvoicing.value && !hasAccounting.value) activeTab.value = 'general';
});

const isArchiveModalOpen = ref(false);
const isDeleteModalOpen = ref(false);
const actionError = ref<string | null>(null);

const canCreate = computed(() => authStore.hasPermission('products.create'));
const canUpdate = computed(() => authStore.hasPermission('products.update'));
const canArchive = computed(() => authStore.hasPermission('products.archive'));

const stockButtons = useProductStockButtons(
  computed(() => product.value?.id),
  computed(() => product.value?.productType === 'GOODS'),
);
const posButtons = usePosOrdersButton('product', computed(() => product.value?.id));
const salesButtons = useProductSalesButton(
  computed(() => product.value?.id),
  computed(() => product.value?.baseUomSymbol),
  'product',
);
const variantButtons = useRelatedButtons('products', 'products.read', computed(() => product.value?.id), (id) => variantsApi.getVariantInfo(id), (d, id) =>
  d?.templateId
    ? [
        {
          id: `product-variants-${id}`,
          icon: 'mdi-shape-plus-outline',
          label: 'Variants',
          count: d.siblingCount,
          alwaysShow: true,
          tooltip: d.values.length ? d.values.join(', ') : `${d.siblingCount} variant(s) on ${d.templateName || 'template'}`,
          onClick: () =>
            open(
              `/products/variants?templateId=${d.templateId}`,
              d.templateName ? `${d.templateName} Variants` : 'Product Variants',
              'mdi-shape-plus-outline',
              'variants',
              d.templateId!,
            ),
        },
      ]
    : [],
);
const pricelistButtons = useRelatedButtons(
  'purchase',
  'purchase.pricelists.manage',
  computed(() => (product.value?.canBePurchased ? product.value.id : undefined)),
  (id) => purchaseApiService.getPricelists({ productId: id }),
  (d, id) => [
    {
      id: `product-pricelists-${id}`,
      icon: 'mdi-tag-multiple-outline',
      label: 'Vendor Prices',
      count: d ? d.length : null,
      onClick: () => openPurchase(`/purchase/pricelists?productId=${id}`, 'Vendor Pricelists', 'mdi-tag-multiple-outline', 'pricelists', `productId=${id}`),
    },
  ],
);
const reorderingButtons = useRelatedButtons(
  'inventory',
  'inventory.read',
  computed(() => (product.value?.productType === 'GOODS' ? product.value.id : undefined)),
  (id) => inventoryApi.getReorderingRules({ productId: id, limit: 1 }),
  (d, id) => [
    {
      id: `product-reordering-${id}`,
      icon: 'mdi-repeat',
      label: 'Reordering Rules',
      count: d ? d.total : null,
      onClick: () => openInventory(`/inventory/reordering-rules?productId=${id}`, 'Reordering Rules', 'mdi-repeat', 'reordering-rules', `productId=${id}`),
    },
  ],
);
const putawayButtons = useRelatedButtons(
  'inventory',
  'inventory.read',
  computed(() => (product.value?.productType === 'GOODS' ? product.value.id : undefined)),
  (id) => inventoryApi.getPutawayRules({ productId: id, limit: 1 }),
  (d, id) => [
    {
      id: `product-putaway-${id}`,
      icon: 'mdi-arrow-down-box',
      label: 'Putaway Rules',
      count: d ? d.total : null,
      onClick: () => openInventory(`/inventory/putaway-rules?productId=${id}`, 'Putaway Rules', 'mdi-arrow-down-box', 'putaway-rules', `productId=${id}`),
    },
  ],
);

const smartButtons = computed<SmartButtonItem[]>(() => {
  if (!product.value) return [];
  const list = [
    ...variantButtons.value,
    ...salesButtons.value,
    ...stockButtons.value,
    ...reorderingButtons.value,
    ...putawayButtons.value,
    ...pricelistButtons.value,
    ...posButtons.value,
  ];
  if (product.value.productType === 'GOODS' && product.value.trackingMethod && product.value.trackingMethod !== 'NONE') {
    list.push({
      id: `lots-${product.value.id}`,
      icon: 'mdi-barcode-scan',
      label: 'Lots / Serials',
      to: { path: '/inventory/lots', query: { productId: product.value.id } },
      module: 'inventory',
    });
  }
  return list;
});

const ACTIVE_TONE = { label: 'Active', color: 'var(--erp-status-success)', bg: 'var(--erp-status-success-bg)' };
const ARCHIVED_TONE = { label: 'Archived', color: 'var(--erp-text-secondary)', bg: 'var(--erp-disabled-bg)' };

const actions = computed<RecordAction[]>(() => {
  const p = product.value;
  if (!p) return [];
  const list: RecordAction[] = [];
  if (canUpdate.value) list.push({ id: 'edit', label: 'Edit', icon: 'mdi-pencil-outline', primary: true, onClick: openEditForm });
  if (canCreate.value) list.push({ id: 'duplicate', label: 'Duplicate', icon: 'mdi-content-copy', onClick: handleDuplicate });
  if (canArchive.value) {
    list.push(
      p.isActive
        ? { id: 'archive', label: 'Archive', icon: 'mdi-archive-arrow-down-outline', danger: true, onClick: () => (isArchiveModalOpen.value = true) }
        : { id: 'restore', label: 'Restore', icon: 'mdi-restore', onClick: () => (isArchiveModalOpen.value = true) },
    );
    list.push({ id: 'delete', label: 'Delete', icon: 'mdi-trash-can-outline', danger: true, onClick: () => (isDeleteModalOpen.value = true) });
  }
  return list;
});

async function handleDuplicate() {
  if (!product.value) return;
  actionError.value = null;
  const copy = await productsStore.duplicateProduct(product.value.id);
  if (!copy) {
    actionError.value = productsStore.error || 'Could not duplicate the product';
    return;
  }
  open(`/products/${copy.id}`, copy.name, copy.productType === 'SERVICE' ? 'mdi-briefcase-outline' : 'mdi-cube-outline', 'product-detail', copy.id);
}

async function handleConfirmDelete() {
  if (!product.value) return;
  actionError.value = null;
  const ok = await productsStore.deleteProduct(product.value.id);
  isDeleteModalOpen.value = false;
  if (!ok) {
    actionError.value = productsStore.error || 'Could not delete the product';
    return;
  }
  goBack();
}

async function loadProduct() {
  const id = productId.value;
  if (!id || route.name !== 'products-detail') {
    loading.value = false;
    return;
  }
  const seq = ++loadSeq;
  if (product.value?.id !== id) product.value = null;
  loading.value = true;
  loadError.value = null;
  try {
    const res = await productsApiService.getProductById(id);
    if (seq !== loadSeq) return;
    product.value = res;
    productsStore.currentProduct = res;
    workspaceStore.updateTabTitle(`products:product-detail:${res.id}`, res.name);
    if (res.templateId) {
      variantsApi.getTemplate(res.templateId).then((tpl) => {
        if (seq === loadSeq) templateDetail.value = tpl;
      }).catch(() => {
        if (seq === loadSeq) templateDetail.value = null;
      });
    } else {
      templateDetail.value = null;
    }
    if (res.optionalProductIds?.length) {
      productsApiService.getProducts({ limit: 100 }).then((list) => {
        if (seq !== loadSeq) return;
        const set = new Set(res.optionalProductIds);
        optionalProducts.value = list.data.filter((p) => set.has(p.id));
      }).catch(() => {});
    } else {
      optionalProducts.value = [];
    }
    if (res.comboIds?.length) {
      productExtrasApi.getComboChoices().then((all) => {
        if (seq !== loadSeq) return;
        const set = new Set(res.comboIds);
        comboChoices.value = all.filter((c) => set.has(c.id));
      }).catch(() => {});
    } else {
      comboChoices.value = [];
    }
  } catch (err: any) {
    if (seq !== loadSeq) return;
    product.value = null;
    loadError.value = err?.message || 'Could not load the product';
  } finally {
    if (seq === loadSeq) loading.value = false;
  }
}

watch(
  [productId, () => route.name, () => authStore.activeCompanyId],
  () => {
    loadProduct();
  },
  { immediate: true },
);

onActivated(() => {
  if (!product.value || product.value.id !== productId.value) {
    loadProduct();
  } else {
    loading.value = false;
  }
});

function goBack() {
  open('/products', 'Products', 'mdi-package-variant-closed', 'all');
}

function openEditForm() {
  const qs = isChildVariant.value ? '?variant=1' : '';
  open(`/products/${productId.value}/edit${qs}`, `Edit ${product.value?.name || 'product'}`, 'mdi-pencil-box-outline', 'product-edit', productId.value);
}

const formatDateTime = (iso: string) => new Date(iso).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' });

const headerSubtitle = computed(() => {
  const p = product.value;
  if (!p) return '';
  const typeLabel = p.productType === 'COMBO' ? 'Combo' : p.productType === 'SERVICE' ? 'Service' : 'Goods';
  return [p.internalReference, typeLabel, p.categoryBreadcrumb || p.category?.name || p.categoryName]
    .filter(Boolean)
    .join(' · ');
});

const categoryLabel = computed(() => {
  const p = product.value;
  if (!p) return 'No category';
  const base = p.categoryBreadcrumb || p.category?.name || p.categoryName;
  if (!base) return 'No category';
  return p.category?.code ? `${base} (${p.category.code})` : base;
});

const avataxLabel = computed(() => {
  const p = product.value;
  if (!p) return '—';
  const av = p.avataxCategory || p.category?.avataxCategory;
  return av ? `[${av.code}] ${av.description}` : '—';
});

const costingLabel = computed(() => {
  const m = product.value?.category?.costingMethod ?? 'AVCO';
  if (m === 'FIFO') return 'First-In, First-Out (FIFO)';
  if (m === 'STANDARD') return 'Standard Price';
  return 'Average Cost (AVCO)';
});

const valuationLabel = computed(() => {
  const v = product.value?.category?.valuationMode ?? 'AUTOMATED';
  return v === 'MANUAL' ? 'Manual (Periodic)' : 'Automated (Perpetual)';
});

const purchaseRatio = computed(() => {
  const p = product.value;
  if (!p?.purchaseUom || p.purchaseUom.id === p.baseUomId) return null;
  return parseFloat(p.purchaseUom.conversionFactor) / parseFloat(p.baseUom?.conversionFactor || '1');
});

const isNotFoundError = computed(() => {
  const msg = (loadError.value || '').toLowerCase();
  return !msg || msg.includes('not found') || msg.includes('404');
});
</script>

<template>
  <div class="wp-page product-detail">
    <LoadingState v-if="loading && !product" :rows="4" :columns="3" />
    <div v-else-if="!product" class="wp-card">
      <EmptyState
        icon="mdi-alert-circle-outline"
        :title="isNotFoundError ? 'Product not found' : 'Could not load product'"
        :description="isNotFoundError ? 'This product does not exist or was deleted.' : (loadError || 'Unable to reach the server. Please try again.')"
        :action-label="isNotFoundError ? 'Back to products' : 'Try again'"
        :action-icon="isNotFoundError ? 'mdi-arrow-left' : 'mdi-refresh'"
        @action="isNotFoundError ? goBack() : loadProduct()"
      />
    </div>

    <template v-else>
      <RecordHeader
        :title="product.name"
        :subtitle="headerSubtitle"
        :status="product.isActive ? ACTIVE_TONE : ARCHIVED_TONE"
        :actions="actions"
        :smart-buttons="smartButtons"
      />

      <v-alert v-if="actionError" type="error" variant="tonal" density="compact" class="mb-4" closable @click:close="actionError = null">
        {{ actionError }}
      </v-alert>

      <article class="wp-card">
        <!-- Read-Only Odoo Header Band (Click Edit to modify) -->
        <div class="odoo-product-head mb-4">
          <div class="d-flex align-start justify-space-between ga-4">
            <div class="flex-grow-1 min-width-0">
              <div class="d-flex align-center ga-2 mb-1">
                <v-icon
                  :icon="product.isFavorite ? 'mdi-star' : 'mdi-star-outline'"
                  :color="product.isFavorite ? 'amber-darken-2' : 'grey'"
                  size="22"
                />
                <span class="text-h6 font-weight-semibold">{{ !isChildVariant && templateDetail ? templateDetail.name : product.name }}</span>
              </div>

              <div v-if="isChildVariant && product.variantValues?.length" class="d-flex flex-wrap ga-1 mb-2 pl-8">
                <v-chip
                  v-for="vv in product.variantValues"
                  :key="vv.valueId"
                  size="small"
                  variant="tonal"
                  color="primary"
                >
                  {{ vv.attributeName }}: {{ vv.valueName }}
                </v-chip>
              </div>

              <div class="d-flex flex-wrap ga-4 pl-8 text-body-2">
                <div class="d-flex align-center ga-1">
                  <v-icon :icon="product.canBeSold ? 'mdi-checkbox-marked' : 'mdi-checkbox-blank-outline'" size="18" :color="product.canBeSold ? 'primary' : 'grey'" />
                  <span>Sales</span>
                </div>
                <div v-if="hasPurchase" class="d-flex align-center ga-1">
                  <v-icon :icon="product.canBePurchased ? 'mdi-checkbox-marked' : 'mdi-checkbox-blank-outline'" size="18" :color="product.canBePurchased ? 'primary' : 'grey'" />
                  <span>Purchase</span>
                </div>
              </div>
            </div>

            <div class="odoo-detail-image-box">
              <img
                v-if="product.imageUpdatedAt"
                :src="productsApiService.imageUrl(product.id, product.imageUpdatedAt)"
                :alt="product.name"
                class="odoo-detail-image-img"
              />
              <div v-else class="odoo-detail-image-empty">
                <v-icon icon="mdi-image-outline" size="28" color="grey-lighten-1" />
              </div>
            </div>
          </div>
        </div>

        <v-tabs v-model="activeTab" density="compact" color="primary" class="odoo-tabs">
          <v-tab value="general" prepend-icon="mdi-information-outline">General Information</v-tab>
          <v-tab v-if="!isChildVariant" value="attributes" prepend-icon="mdi-shape-plus-outline">Attributes &amp; Variants</v-tab>
          <v-tab value="sales" prepend-icon="mdi-cart-outline">Sales</v-tab>
          <v-tab v-if="hasPriceLists" value="prices" prepend-icon="mdi-tag-multiple-outline">Prices</v-tab>
          <v-tab v-if="hasPurchase" value="purchase" prepend-icon="mdi-store-outline">Purchase</v-tab>
          <v-tab v-if="hasInventory && product.productType === 'GOODS'" value="inventory" prepend-icon="mdi-warehouse">Inventory</v-tab>
          <v-tab v-if="hasInvoicing || hasAccounting" value="accounting" prepend-icon="mdi-receipt-text-outline">Accounting</v-tab>
        </v-tabs>

        <div class="odoo-tab-panel">
          <v-window v-model="activeTab">
          <!-- General Information -->
          <v-window-item value="general" class="pt-3">
            <section class="wp-doc-section">
              <dl class="wp-facts">
                <div>
                  <dt>Product Type</dt>
                  <dd>{{ product.productType === 'COMBO' ? 'Combo' : product.productType === 'SERVICE' ? 'Service' : 'Goods' }}</dd>
                </div>
                <div>
                  <dt>Sales Price</dt>
                  <dd>{{ productsStore.formatIDR(product.salePrice) }} <span class="wp-muted">per {{ product.baseUomSymbol }}</span></dd>
                </div>
                <div v-if="product.canBeSold">
                  <dt>Invoicing Policy</dt>
                  <dd>{{ product.salesInvoicePolicy === 'DELIVERED' ? 'Delivered quantities' : 'Ordered quantities' }}</dd>
                </div>
                <div>
                  <dt>Sales Taxes</dt>
                  <dd>{{ product.saleTaxCodeName || '—' }}</dd>
                </div>
                <div>
                  <dt>Avatax Category</dt>
                  <dd>{{ avataxLabel }}</dd>
                </div>
                <div>
                  <dt>Cost</dt>
                  <dd>{{ product.purchasePrice === null ? '—' : productsStore.formatIDR(product.purchasePrice) }} <span v-if="product.purchasePrice !== null" class="wp-muted">per {{ hasPurchase ? (product.purchaseUomSymbol || product.baseUomSymbol) : product.baseUomSymbol }}</span></dd>
                </div>
                <div><dt>Internal Reference</dt><dd>{{ product.internalReference || '—' }}</dd></div>
                <div><dt>Barcode</dt><dd>{{ product.barcode || '—' }}</dd></div>
                <div v-if="hasPurchase">
                  <dt>Purchase Taxes</dt>
                  <dd>{{ product.purchaseTaxCodeName || '—' }}</dd>
                </div>
                <div><dt>Category</dt><dd>{{ categoryLabel }}</dd></div>
                <div><dt>Base Unit</dt><dd>{{ product.baseUomName }} ({{ product.baseUomSymbol }})</dd></div>
                <div><dt>Company</dt><dd>{{ authStore.activeCompany?.name || 'Visible to all' }}</dd></div>
              </dl>
            </section>

            <section v-if="product.productType === 'COMBO'" class="wp-doc-section">
              <h2 class="wp-doc-section-title">Combo Choices</h2>
              <div v-if="comboChoices.length" class="d-flex flex-wrap ga-2">
                <v-chip v-for="c in comboChoices" :key="c.id" size="small" color="primary" variant="tonal">
                  {{ c.name }} ({{ c.items?.length ?? 0 }} items)
                </v-chip>
              </div>
              <p v-else class="wp-hint">No combo choices linked yet. Click Edit to assign combo choices.</p>
            </section>

            <section class="wp-doc-section">
              <h2 class="wp-doc-section-title">INTERNAL NOTES</h2>
              <p v-if="product.description" class="description">{{ product.description }}</p>
              <p v-else class="wp-hint">This note is only for internal purposes.</p>
            </section>

            <section class="wp-doc-section">
              <h2 class="wp-doc-section-title">System information</h2>
              <dl class="wp-facts">
                <div><dt>Created</dt><dd>{{ formatDateTime(product.createdAt) }}</dd></div>
                <div><dt>Last updated</dt><dd>{{ formatDateTime(product.updatedAt) }}</dd></div>
              </dl>
            </section>
          </v-window-item>

          <!-- Attributes & Variants (Read-only) -->
          <v-window-item v-if="!isChildVariant" value="attributes" class="pt-1">
            <ProductAttributesSection
              :product-id="product.id"
              :template-detail="templateDetail"
              :all-attributes="templateDetail?.attributes ?? []"
              :variant-selection="templateDetail?.variantSelection ?? 'CONFIGURATOR'"
              :readonly="true"
            />
          </v-window-item>

          <!-- Sales (Strict Read-only, balanced 2x2 grid) -->
          <v-window-item value="sales" class="pt-1">
            <v-row>
              <v-col cols="12" md="6">
                <section class="wp-doc-section">
                  <h2 class="wp-doc-section-title">UPSELL &amp; CROSS-SELL</h2>
                  <ProductPackagingSection
                    v-if="product.productType === 'GOODS'"
                    :product-id="product.id"
                    :base-uom-symbol="product.baseUomSymbol"
                    :readonly="true"
                    :compact="true"
                    class="mb-3"
                  />
                  <dl class="wp-facts">
                    <div>
                      <dt>Optional Products</dt>
                      <dd>
                        <div v-if="optionalProducts.length" class="d-flex flex-wrap ga-1">
                          <v-chip v-for="op in optionalProducts" :key="op.id" size="small" variant="tonal" color="primary">
                            {{ op.name }}
                          </v-chip>
                        </div>
                        <span v-else class="wp-muted">None</span>
                      </dd>
                    </div>
                  </dl>
                </section>
              </v-col>

              <v-col cols="12" md="6">
                <section class="wp-doc-section">
                  <h2 class="wp-doc-section-title">EXTRA INFO</h2>
                  <dl class="wp-facts">
                    <div>
                      <dt>Tags</dt>
                      <dd>
                        <div v-if="product.tags?.length" class="d-flex flex-wrap ga-1">
                          <v-chip
                            v-for="tag in product.tags"
                            :key="tag.id"
                            size="small"
                            :style="{ backgroundColor: tag.color || '#1664C0', color: '#fff' }"
                          >
                            {{ tag.name }}
                          </v-chip>
                        </div>
                        <span v-else class="wp-muted">None</span>
                      </dd>
                    </div>
                  </dl>
                </section>
              </v-col>
            </v-row>

            <v-row class="mt-2">
              <v-col cols="12" md="6">
                <section class="wp-doc-section">
                  <h2 class="wp-doc-section-title">QUOTATION DESCRIPTION</h2>
                  <p v-if="product.quotationDescription" class="description">{{ product.quotationDescription }}</p>
                  <p v-else class="wp-hint">No quotation description set.</p>
                </section>
              </v-col>

              <v-col cols="12" md="6">
                <section class="wp-doc-section">
                  <h2 class="wp-doc-section-title">WARNING ON SALES ORDERS</h2>
                  <p v-if="product.saleWarning" class="description">{{ product.saleWarning }}</p>
                  <p v-else class="wp-hint">e.g. This product is defective.</p>
                </section>
              </v-col>
            </v-row>
          </v-window-item>

          <!-- Prices (Strict Read-only) -->
          <v-window-item v-if="hasPriceLists" value="prices" class="pt-1">
            <ProductPricesSection
              :product-id="product.id"
              :template-id="templateDetail?.id"
              :product-name="product.name"
              :base-uom-symbol="product.baseUomSymbol"
              :variants="templateDetail?.variants ?? []"
              :readonly="true"
            />
          </v-window-item>

          <!-- Purchase (Strict Read-only) -->
          <v-window-item v-if="hasPurchase" value="purchase" class="pt-3">
            <section class="wp-doc-section">
              <h2 class="wp-doc-section-title">Purchase Settings</h2>
              <dl class="wp-facts">
                <div><dt>Purchase</dt><dd>{{ product.canBePurchased ? 'Can be purchased' : 'Not purchased' }}</dd></div>
                <div>
                  <dt>Purchase unit</dt>
                  <dd v-if="product.purchaseUom">{{ product.purchaseUom.name }} ({{ product.purchaseUom.symbol }})</dd>
                  <dd v-else>Same as the base unit ({{ product.baseUomSymbol }})</dd>
                </div>
                <div v-if="purchaseRatio !== null && product.purchaseUom">
                  <dt>Conversion ratio</dt>
                  <dd>1 {{ product.purchaseUom.symbol }} = {{ purchaseRatio }} {{ product.baseUomSymbol }}</dd>
                </div>
                <div v-if="product.purchaseTaxCodeName">
                  <dt>Default purchase tax</dt>
                  <dd>{{ product.purchaseTaxCodeName }}</dd>
                </div>
                <div v-if="product.canBePurchased && product.productType === 'GOODS'">
                  <dt>Purchase billing policy</dt>
                  <dd>{{ product.purchasePolicy === 'RECEIVED' ? 'On received quantities' : 'On ordered quantities' }}</dd>
                </div>
                <div v-if="hasInventory && product.landedCostOk">
                  <dt>Landed cost</dt>
                  <dd>Yes, split {{ ({ EQUAL: 'equally', BY_QUANTITY: 'by quantity', BY_CURRENT_COST: 'by current cost', BY_WEIGHT: 'by weight', BY_VOLUME: 'by volume' } as Record<string, string>)[product.landedCostSplitMethod ?? 'EQUAL'] }}</dd>
                </div>
              </dl>
            </section>

            <ProductVendorsSection
              :product-id="product.id"
              :default-uom-id="product.purchaseUomId || product.baseUomId"
              :can-be-purchased="product.canBePurchased"
              :readonly="true"
            />
          </v-window-item>

          <!-- Inventory -->
          <v-window-item v-if="hasInventory && product.productType === 'GOODS'" value="inventory" class="pt-3">
            <section class="wp-doc-section">
              <h2 class="wp-doc-section-title">LOGISTICS &amp; VALUATION</h2>
              <dl class="wp-facts">
                <div v-if="hasValuation"><dt>Costing / Valuation</dt><dd>{{ costingLabel }} · {{ valuationLabel }}</dd></div>
                <div>
                  <dt>Average cost (AVCO)</dt>
                  <dd>{{ product.averageCost === null ? '—' : productsStore.formatIDR(product.averageCost ?? 0) }} <span v-if="product.averageCost !== null" class="wp-muted">per {{ product.baseUomSymbol }}</span></dd>
                </div>
                <div>
                  <dt>Weight</dt>
                  <dd>{{ Number(product.weight || 0) }} kg</dd>
                </div>
                <div>
                  <dt>Volume</dt>
                  <dd>{{ Number(product.volume || 0) }} m³</dd>
                </div>
              </dl>
            </section>

            <section class="wp-doc-section">
              <h2 class="wp-doc-section-title">INVENTORY TRACKING &amp; SHELF-LIFE</h2>
              <dl class="wp-facts">
                <div>
                  <dt>Tracking method</dt>
                  <dd>
                    {{
                      product.trackingMethod === 'SERIAL'
                        ? 'By Unique Serial Number'
                        : product.trackingMethod === 'LOT'
                        ? 'By Unique Lots'
                        : 'No Tracking'
                    }}
                  </dd>
                </div>
                <template v-if="product.trackingMethod && product.trackingMethod !== 'NONE'">
                  <div>
                    <dt>Expiration tracking</dt>
                    <dd>{{ product.useExpirationDate ? 'Enabled' : 'Disabled' }}</dd>
                  </div>
                  <div v-if="product.useExpirationDate">
                    <dt>Expiration time</dt>
                    <dd>{{ product.expirationTimeDays ? `${product.expirationTimeDays} days` : '—' }}</dd>
                  </div>
                  <div v-if="product.useExpirationDate">
                    <dt>Best before time</dt>
                    <dd>{{ product.useTimeDays ? `${product.useTimeDays} days` : '—' }}</dd>
                  </div>
                  <div v-if="product.useExpirationDate">
                    <dt>Removal time</dt>
                    <dd>{{ product.removalTimeDays ? `${product.removalTimeDays} days` : '—' }}</dd>
                  </div>
                  <div v-if="product.useExpirationDate">
                    <dt>Alert time</dt>
                    <dd>{{ product.alertTimeDays ? `${product.alertTimeDays} days` : '—' }}</dd>
                  </div>
                </template>
              </dl>
            </section>
          </v-window-item>

          <!-- Accounting -->
          <v-window-item v-if="hasInvoicing || hasAccounting" value="accounting" class="pt-3">
            <section class="wp-doc-section">
              <h2 class="wp-doc-section-title">AUTOMATIC EMAIL AT INVOICE</h2>
              <dl class="wp-facts">
                <div>
                  <dt>Email Template</dt>
                  <dd>{{ product.invoiceMailTemplateName || '—' }}</dd>
                </div>
              </dl>
            </section>
          </v-window-item>
        </v-window>
        </div>
      </article>
    </template>

    <ProductArchiveModal
      v-model="isArchiveModalOpen"
      :product="product"
      :action-type="product?.isActive ? 'archive' : 'restore'"
      @confirmed="loadProduct"
    />

    <ConfirmDialog
      v-model="isDeleteModalOpen"
      title="Delete product?"
      :message="`Permanently delete '${product?.name ?? ''}'? Products already used in orders, stock moves, or invoices cannot be deleted — archive them instead.`"
      confirm-text="Delete"
      color="error"
      icon="mdi-trash-can-outline"
      :loading="productsStore.isSaving"
      @confirm="handleConfirmDelete"
    />
  </div>
</template>

<style scoped>
.product-detail {
  width: 100%;
  padding: 20px var(--erp-page-pad);
}

.product-detail > * {
  width: 100%;
}

.odoo-product-head {
  padding-bottom: 12px;
  border-bottom: 1px solid var(--erp-divider);
}

.attr-table {
  border: 1px solid rgba(var(--v-border-color), 0.12);
  border-radius: 8px;
}

.description {
  margin: 0;
  font-size: var(--erp-fs-body);
  line-height: 1.6;
  color: var(--erp-text-primary);
  white-space: pre-line;
}

:deep(.v-window) {
  overflow: visible;
}

.odoo-detail-image-box {
  width: 88px;
  height: 88px;
  flex-shrink: 0;
  border: 1px solid var(--erp-border);
  border-radius: 8px;
  background-color: #f8fafc;
  display: flex;
  align-items: center;
  justify-content: center;
  overflow: hidden;
}

.odoo-detail-image-img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.odoo-detail-image-empty {
  display: flex;
  align-items: center;
  justify-content: center;
}
</style>
