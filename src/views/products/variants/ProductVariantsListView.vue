<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import type { ProductListItemDto } from '@nusa-erp/core-manifest';
import DataTable, { type DataTableColumn } from '@/components/common/DataTable.vue';
import PageHeader from '@/components/common/PageHeader.vue';
import SearchField from '@/components/fragments/SearchField.vue';
import FilterToolbar, { type FilterOption } from '@/components/fragments/FilterToolbar.vue';
import PaginationControl from '@/components/fragments/PaginationControl.vue';
import EmptyState from '@/components/common/EmptyState.vue';
import ViewSwitcher, { type ViewMode } from '@/components/common/ViewSwitcher.vue';
import ErpStatusChip from '@/components/erp/ErpStatusChip.vue';
import { useTabNavigation } from '@/composables/useTabNavigation';
import { useAuthStore } from '@/stores/auth';
import { useProductsStore } from '@/stores/products';
import { productsApiService } from '@/features/products/products.service';
import { variantsApi } from '@/features/products/variants.service';

const route = useRoute();
const router = useRouter();
const auth = useAuthStore();
const productsStore = useProductsStore();
const open = useTabNavigation('products');
const formatAmount = (v: string | number) => productsStore.formatIDR(v);

const templateId = computed(() =>
  typeof route.query.templateId === 'string' && route.query.templateId ? route.query.templateId : '',
);
const templateName = ref<string | null>(null);

const currentViewMode = ref<ViewMode>('list');
type FilterPreset = 'all' | 'can_sell' | 'archived';
const activePreset = ref<FilterPreset>('all');
const filterOptions: FilterOption[] = [
  { id: 'all', label: 'All' },
  { id: 'can_sell', label: 'Sales' },
  { id: 'archived', label: 'Archived' },
];

const search = ref('');
const page = ref(1);
const limit = ref(20);
const total = ref(0);
const rows = ref<ProductListItemDto[]>([]);
const loading = ref(false);
const error = ref<string | null>(null);

const columns: DataTableColumn[] = [
  { key: 'internalReference', label: 'Internal Reference', width: '160px', sortable: true },
  { key: 'name', label: 'Name', sortable: true },
  { key: 'variantValues', label: 'Variant Values', width: '260px' },
  { key: 'salePrice', label: 'Sales Price', width: '150px', sortable: true },
  { key: 'purchasePrice', label: 'Cost', width: '140px' },
  { key: 'baseUomName', label: 'Unit', width: '110px' },
];

async function loadData() {
  loading.value = true;
  error.value = null;
  try {
    const res = await productsApiService.getProducts({
      search: search.value.trim() || undefined,
      templateId: templateId.value || undefined,
      canBeSold: activePreset.value === 'can_sell' ? true : undefined,
      isActive: activePreset.value === 'archived' ? false : true,
      page: page.value,
      limit: limit.value,
    });
    rows.value = res.data;
    total.value = res.meta.total;
  } catch (err: any) {
    error.value = err?.message || 'Could not load product variants';
  } finally {
    loading.value = false;
  }
}

async function loadTemplateName() {
  if (!templateId.value) {
    templateName.value = null;
    return;
  }
  try {
    const tpl = await variantsApi.getTemplate(templateId.value);
    templateName.value = tpl.name;
  } catch {
    templateName.value = null;
  }
}

function clearTemplateFilter() {
  router.replace({ path: '/products/variants', query: {} });
}

function onSearch(q: string) {
  search.value = q;
  page.value = 1;
  loadData();
}

function openVariantDetail(p: ProductListItemDto) {
  open(`/products/${p.id}?variant=1`, p.name, 'mdi-package-variant-closed', 'product-detail', p.id);
}

async function refreshAll() {
  if (templateId.value) {
    await loadTemplateName();
  } else {
    // Ensure any pending template attributes in DB are synced into variants
    await variantsApi.getTemplates().catch(() => {});
  }
  await loadData();
}

watch([activePreset, templateId], () => {
  page.value = 1;
  refreshAll();
});

watch([page, limit], loadData);

onMounted(refreshAll);
</script>

<template>
  <div class="wp-page wp-list-page">
    <PageHeader
      title="Product Variants"
      subtitle="Every product and generated attribute variant ready for quotations, sales orders, stock, and pricing."
    >
      <template #actions>
        <v-btn
          v-if="auth.hasPermission('products.create')"
          color="primary"
          variant="flat"
          class="text-none"
          prepend-icon="mdi-plus"
          @click="open('/products/new', 'New Product', 'mdi-plus-box-outline', 'product-new')"
        >
          New
        </v-btn>
      </template>
    </PageHeader>

    <FilterToolbar v-model="activePreset" :options="filterOptions" class="mb-4">
      <template #append>
        <v-chip
          v-if="templateId"
          color="primary"
          variant="tonal"
          size="small"
          closable
          @click:close="clearTemplateFilter"
        >
          Product: {{ templateName || 'Filtered Template' }}
        </v-chip>
        <SearchField v-model="search" placeholder="Search SKU or product…" :loading="loading" @search="onSearch" />
        <ViewSwitcher v-model="currentViewMode" :available-views="['list', 'grid']" />
      </template>
    </FilterToolbar>

    <v-alert v-if="error" type="error" variant="tonal" density="compact" class="mb-4">
      {{ error }}
    </v-alert>

    <DataTable
      v-if="currentViewMode === 'list'"
      v-model:page="page"
      v-model:limit="limit"
      :columns="columns"
      :rows="rows"
      :loading="loading"
      :total="total"
      empty-icon="mdi-shape-plus-outline"
      empty-title="No product variants"
      empty-description="Create products or assign attribute values to generate product variants."
      @row-click="openVariantDetail"
    >
      <template #cell:internalReference="{ item }">
        <span class="wp-code">{{ item.internalReference || '—' }}</span>
      </template>
      <template #cell:name="{ item }">
        <div class="d-flex align-center ga-2">
          <v-btn
            :icon="item.isFavorite ? 'mdi-star' : 'mdi-star-outline'"
            :color="item.isFavorite ? 'amber-darken-2' : 'grey-lighten-1'"
            size="x-small"
            variant="text"
            density="compact"
            @click.stop
          />
          <img
            v-if="item.imageUpdatedAt"
            :src="productsApiService.imageUrl(item.id, item.imageUpdatedAt)"
            :alt="item.name"
            class="variant-thumb"
          />
          <span class="wp-strong font-weight-medium">{{ item.name }}</span>
        </div>
      </template>
      <template #cell:variantValues="{ item }">
        <div v-if="item.variantValues?.length" class="d-flex flex-wrap ga-1 py-1">
          <v-chip
            v-for="vv in item.variantValues"
            :key="vv.valueId"
            size="x-small"
            variant="tonal"
            color="primary"
            :style="vv.htmlColor ? { borderColor: vv.htmlColor, backgroundColor: `${vv.htmlColor}22` } : undefined"
          >
            {{ vv.attributeName }}: {{ vv.valueName }}
          </v-chip>
        </div>
        <span v-else />
      </template>
      <template #cell:salePrice="{ item }">
        <span class="wp-num font-weight-medium">{{ formatAmount(item.salePrice) }}</span>
      </template>
      <template #cell:purchasePrice="{ item }">
        <span class="wp-num">{{ item.purchasePrice !== null ? formatAmount(item.purchasePrice) : '—' }}</span>
      </template>
      <template #cell:baseUomName="{ item }">
        <span>{{ item.baseUomName || item.baseUomSymbol }}</span>
      </template>
    </DataTable>

    <div v-else>
      <EmptyState
        v-if="!loading && !total"
        icon="mdi-shape-plus-outline"
        title="No product variants"
        description="No product variants match the current filter."
      />
      <div v-else class="wp-card-grid">
        <div v-for="item in rows" :key="item.id" class="wp-record is-clickable" @click="openVariantDetail(item)">
          <div class="wp-record-top">
            <img
              v-if="item.imageUpdatedAt"
              :src="productsApiService.imageUrl(item.id, item.imageUpdatedAt)"
              :alt="item.name"
              class="variant-thumb-lg"
            />
            <v-icon v-else icon="mdi-cube-outline" size="24" />
            <span class="wp-code">{{ item.internalReference || '—' }}</span>
            <v-spacer />
            <ErpStatusChip :status="item.isActive ? 'active' : 'archived'" />
          </div>
          <div class="wp-record-title" :title="item.name">{{ item.name }}</div>
          <div v-if="item.variantValues?.length" class="d-flex flex-wrap ga-1 mb-2">
            <v-chip v-for="vv in item.variantValues" :key="vv.valueId" size="x-small" variant="tonal" color="primary">
              {{ vv.attributeName }}: {{ vv.valueName }}
            </v-chip>
          </div>
          <div class="wp-record-foot">
            <span class="wp-num wp-strong">{{ formatAmount(item.salePrice) }}</span>
            <span class="wp-muted text-caption">{{ item.baseUomName }}</span>
          </div>
        </div>
      </div>
      <PaginationControl v-if="total > 0" class="mt-4" :total="total" :page="page" :limit="limit" @update:page="page = $event" @update:limit="limit = $event" />
    </div>
  </div>
</template>

<style scoped>
.variant-thumb {
  width: 26px;
  height: 26px;
  border-radius: 4px;
  object-fit: cover;
  border: 1px solid var(--erp-border);
  flex-shrink: 0;
}

.variant-thumb-lg {
  width: 32px;
  height: 32px;
  border-radius: 6px;
  object-fit: cover;
  border: 1px solid var(--erp-border);
}
</style>
