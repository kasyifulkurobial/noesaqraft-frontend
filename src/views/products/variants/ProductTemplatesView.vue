<script setup lang="ts">
import { computed, ref } from 'vue';
import type { ProductTemplateListItemDto } from '@nusa-erp/core-manifest';
import DataTable, { type DataTableColumn } from '@/components/common/DataTable.vue';
import PageHeader from '@/components/common/PageHeader.vue';
import SearchField from '@/components/fragments/SearchField.vue';
import FilterToolbar, { type FilterOption } from '@/components/fragments/FilterToolbar.vue';
import PaginationControl from '@/components/fragments/PaginationControl.vue';
import EmptyState from '@/components/common/EmptyState.vue';
import ErpStatusChip from '@/components/erp/ErpStatusChip.vue';
import { useClientPage } from '@/composables/useClientPage';
import ViewSwitcher, { type ViewMode } from '@/components/common/ViewSwitcher.vue';
import { useRequest } from '@/composables/useRequest';
import { useRouteTab } from '@/composables/useRouteTab';
import { useAuthStore } from '@/stores/auth';
import { useProductsStore } from '@/stores/products';
import { variantsApi } from '@/features/products/variants.service';

const auth = useAuthStore();
const productsStore = useProductsStore();
const formatIdr = (v: string | number) => productsStore.formatIDR(v);
const openRoute = useRouteTab();
const search = ref('');
const currentViewMode = ref<ViewMode>('list');

// Same quick filters as Products: "All" is the active templates, archived ones have their own filter
type FilterPreset = 'all' | 'archived';
const activePreset = ref<FilterPreset>('all');
const filterOptions: FilterOption[] = [
  { id: 'all', label: 'All' },
  { id: 'archived', label: 'Archived' },
];

const list = useRequest(() => variantsApi.getTemplates(search.value.trim() || undefined));
list.run();
function onSearch(query: string) {
  search.value = query;
  list.run();
}

const filtered = computed(() => (list.data.value ?? []).filter((t) => (activePreset.value === 'archived' ? !t.isActive : t.isActive)));
const { page, limit, rows: pageRows, total } = useClientPage(filtered);

const columns: DataTableColumn[] = [
  { key: 'name', label: 'Template' },
  { key: 'skuPrefix', label: 'SKU prefix', width: '140px' },
  { key: 'attributeNames', label: 'Attributes', width: '220px' },
  { key: 'salePrice', label: 'Base price', width: '150px' },
  { key: 'variantCount', label: 'Variants', width: '100px' },
];

const openTemplate = (t: ProductTemplateListItemDto) => openRoute(`/products/templates/${t.id}`, t.name);
</script>

<template>
  <div class="wp-page wp-list-page">
    <PageHeader
      title="Variant Templates"
      subtitle="Templates with attributes (size, colour). Each variant is an ordinary product, so stock, sales, purchasing and POS apply directly."
    >
      <template #actions>
        <v-btn
          variant="outlined"
          class="text-none"
          prepend-icon="mdi-format-list-bulleted"
          @click="openRoute('/products/variants', 'Product Variants')"
        >
          Product Variants
        </v-btn>
        <v-btn
          v-if="auth.hasPermission('products.create')"
          color="primary"
          variant="flat"
          class="text-none"
          prepend-icon="mdi-plus"
          @click="openRoute('/products/templates/new')"
        >
          New template
        </v-btn>
      </template>
    </PageHeader>

    <FilterToolbar v-model="activePreset" :options="filterOptions" class="mb-4">
      <template #append>
        <SearchField v-model="search" placeholder="Search name or prefix…" :loading="list.loading.value" @search="onSearch" />
        <ViewSwitcher v-model="currentViewMode" :available-views="['list', 'grid']" />
      </template>
    </FilterToolbar>

    <v-alert v-if="list.error.value" type="error" variant="tonal" density="compact" class="mb-4">
      {{ list.error.value }}
    </v-alert>

    <DataTable
      v-if="currentViewMode === 'list'"
      :columns="columns"
      :rows="pageRows"
      :loading="list.loading.value"
      :total="total"
      v-model:page="page"
      v-model:limit="limit"
      empty-icon="mdi-shape-plus-outline"
      empty-title="No templates"
      :empty-description="search || activePreset === 'archived' ? 'No template matches the filter or search.' : 'Create attributes (e.g. Size, Colour), then a template, then select the variant combinations you actually sell.'"
      @row-click="openTemplate"
    >
      <template #cell:name="{ item }">
        <span class="wp-strong font-weight-bold">{{ item.name }}</span>
        <span v-if="!item.isActive" class="wp-muted text-caption text-grey ml-1">(archived)</span>
      </template>
      <template #cell:skuPrefix="{ item }">
        <span class="wp-code">{{ item.skuPrefix }}</span>
      </template>
      <template #cell:attributeNames="{ item }">
        <span class="wp-muted">{{ item.attributeNames.join(' × ') }}</span>
      </template>
      <template #cell:salePrice="{ item }">
        <span class="wp-num font-weight-medium">{{ formatIdr(item.salePrice) }}</span>
      </template>
      <template #cell:variantCount="{ item }">
        <v-chip size="x-small" color="primary" variant="tonal">
          {{ item.variantCount }} variants
        </v-chip>
      </template>
    </DataTable>

    <div v-else>
      <div v-if="list.loading.value" class="text-center py-8">
        <v-progress-circular indeterminate color="primary" />
      </div>
      <EmptyState
        v-else-if="!total"
        icon="mdi-shape-plus-outline"
        title="No templates"
        description="No template matches the filter or search."
      />
      <div v-else class="wp-card-grid">
        <div v-for="t in pageRows" :key="t.id" class="wp-record is-clickable" @click="openTemplate(t)">
          <div class="wp-record-top">
            <v-icon icon="mdi-shape-plus-outline" size="24" />
            <span class="wp-code">{{ t.skuPrefix }}</span>
            <v-spacer />
            <ErpStatusChip :status="t.isActive ? 'active' : 'archived'" />
          </div>
          <div class="wp-record-title" :title="t.name">{{ t.name }}</div>
          <div class="wp-record-meta">{{ t.attributeNames?.length ? t.attributeNames.join(' × ') : 'No attributes' }}</div>
          <div class="wp-record-foot">
            <span class="wp-num wp-strong">{{ formatIdr(t.salePrice) }}</span>
            <span class="wp-muted text-caption">{{ t.variantCount }} variants</span>
          </div>
        </div>
      </div>
      <PaginationControl v-if="total > 0" class="mt-4" :total="total" :page="page" :limit="limit" @update:page="page = $event" @update:limit="limit = $event" />
    </div>
  </div>
</template>
