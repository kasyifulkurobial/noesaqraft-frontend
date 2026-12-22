<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue';
import type { ProductCategoryDto } from '@nusa-erp/core-manifest';
import { useProductsStore } from '@/stores/products';
import { useAuthStore } from '@/stores/auth';
import { useModuleRegistryStore } from '@/stores/moduleRegistry';
import { useTabNavigation } from '@/composables/useTabNavigation';
import { exportRowsToCsv, useListBulkActions } from '@/composables/useListBulkActions';
import PageHeader from '@/components/common/PageHeader.vue';
import DataTable, { type DataTableColumn } from '@/components/common/DataTable.vue';
import BulkSelectionBar from '@/components/common/BulkSelectionBar.vue';
import ErpStatusChip from '@/components/erp/ErpStatusChip.vue';
import SearchField from '@/components/fragments/SearchField.vue';

const productsStore = useProductsStore();
const authStore = useAuthStore();
const moduleRegistry = useModuleRegistryStore();
const open = useTabNavigation('products');

const canManage = computed(() => authStore.hasPermission('products.categories.manage'));
const showValuationCols = computed(
  () => moduleRegistry.isModuleInstalled('inventory') && moduleRegistry.isModuleInstalled('accounting'),
);

const loading = ref(false);
const search = ref('');
const page = ref(1);
const limit = ref(20);
const selected = ref<string[]>([]);
const bulk = useListBulkActions();

const columns = computed<DataTableColumn[]>(() => {
  const cols: DataTableColumn[] = [
    { key: 'name', label: 'Product Category' },
    { key: 'avataxCategory', label: 'Avatax Category', width: '240px' },
  ];
  if (showValuationCols.value) {
    cols.push(
      { key: 'costingMethod', label: 'Costing method', width: '160px' },
      { key: 'valuationMode', label: 'Inventory valuation', width: '170px' },
    );
  }
  cols.push(
    { key: 'productCount', label: 'Products', width: '100px' },
    { key: 'isActive', label: 'Status', width: '110px' },
  );
  return cols;
});

const filtered = computed(() => {
  const term = search.value.trim().toLowerCase();
  const rows = productsStore.categories;
  if (!term) return rows;
  return rows.filter(
    (c) =>
      (c.completeName || c.name).toLowerCase().includes(term) ||
      (c.avataxCategory?.code ?? '').toLowerCase().includes(term) ||
      (c.avataxCategory?.description ?? '').toLowerCase().includes(term),
  );
});
const pageRows = computed(() => filtered.value.slice((page.value - 1) * limit.value, page.value * limit.value));
const selectedRows = computed(() => productsStore.categories.filter((c) => selected.value.includes(c.id)));
watch(search, () => (page.value = 1));

function openNew() {
  open('/products/categories/new', 'New Category', 'mdi-shape-plus-outline', 'category-new');
}

function openEdit(cat: ProductCategoryDto) {
  open(`/products/categories/${cat.id}/edit`, cat.name, 'mdi-pencil-outline', 'category-edit', cat.id);
}

function exportSelected() {
  exportRowsToCsv(
    'product-categories.csv',
    [
      { label: 'Product Category', value: (c) => c.completeName || c.name },
      { label: 'Avatax Category', value: (c) => (c.avataxCategory ? `[${c.avataxCategory.code}] ${c.avataxCategory.description}` : '') },
      { label: 'Products', value: (c) => c.productCount ?? 0 },
      { label: 'Status', value: (c) => (c.isActive ? 'Active' : 'Archived') },
    ],
    selectedRows.value,
  );
}

async function bulkDuplicate() {
  await bulk.run(
    selectedRows.value,
    'Duplicated',
    (c) => c.name,
    async (c) => {
      const created = await productsStore.createCategory({
        name: `${c.name} (Copy)`,
        parentId: c.parentId || undefined,
        avataxCategoryId: c.avataxCategoryId ?? null,
        costingMethod: c.costingMethod,
        valuationMode: c.valuationMode,
      });
      if (!created) throw new Error(productsStore.error || 'Failed to duplicate');
    },
  );
  selected.value = [];
  await productsStore.fetchCategories();
}

async function bulkDelete() {
  await bulk.run(
    selectedRows.value,
    'Deleted',
    (c) => c.name,
    async (c) => {
      const ok = await productsStore.deleteCategory(c.id);
      if (!ok) throw new Error(productsStore.error || 'Failed to delete');
    },
  );
  bulk.deleteDialogOpen.value = false;
  selected.value = [];
  await productsStore.fetchCategories();
}

onMounted(async () => {
  loading.value = true;
  await productsStore.fetchCategories();
  loading.value = false;
});
</script>

<template>
  <div class="wp-page wp-list-page pa-4 pa-md-6">
    <PageHeader title="Product Categories" subtitle="Nested product groups for search, tax mapping and reporting.">
      <template #actions>
        <v-btn v-if="canManage" color="primary" variant="flat" class="text-none" prepend-icon="mdi-plus" @click="openNew">New category</v-btn>
      </template>
    </PageHeader>

    <div class="wp-toolbar mb-4">
      <SearchField v-model="search" placeholder="Search category or Avatax code…" />
    </div>

    <BulkSelectionBar
      v-model:delete-open="bulk.deleteDialogOpen.value"
      :selected-count="selected.length"
      :busy="bulk.busy.value"
      :result="bulk.result.value"
      :can-duplicate="canManage"
      :can-delete="canManage"
      @export="exportSelected"
      @duplicate="bulkDuplicate"
      @delete="bulkDelete"
      @clear="selected = []"
      @dismiss-result="bulk.dismiss"
    />

    <DataTable
      v-model:selected="selected"
      selectable
      :columns="columns"
      :rows="pageRows"
      :loading="loading"
      :total="filtered.length"
      :page="page"
      :limit="limit"
      :clickable-rows="true"
      empty-icon="mdi-shape-outline"
      :empty-title="search ? 'No matching categories' : 'No product categories yet'"
      :empty-description="search ? 'Change the search.' : 'Create categories to group products, for example Furniture or Services.'"
      :empty-action-label="canManage && !search ? 'New category' : undefined"
      @empty-action="openNew"
      @update:page="page = $event"
      @update:limit="limit = $event; page = 1"
      @row-click="openEdit"
    >
      <template #cell:name="{ item }">
        <a :href="`/products/categories/${item.id}/edit`" class="link" @click.prevent.stop="openEdit(item)">
          {{ item.completeName || item.name }}
        </a>
      </template>
      <template #cell:avataxCategory="{ item }">
        <span v-if="item.avataxCategory">[{{ item.avataxCategory.code }}] {{ item.avataxCategory.description }}</span>
        <span v-else class="text-medium-emphasis">—</span>
      </template>
      <template #cell:costingMethod="{ item }">
        <v-chip size="x-small" variant="tonal" color="primary" class="font-weight-medium">
          {{ item.costingMethod === 'FIFO' ? 'FIFO' : item.costingMethod === 'STANDARD' ? 'Standard Price' : 'Average Cost (AVCO)' }}
        </v-chip>
      </template>
      <template #cell:valuationMode="{ item }">
        <v-chip size="x-small" variant="tonal" :color="(item.valuationMode || 'AUTOMATED') === 'AUTOMATED' ? 'success' : 'secondary'">
          {{ (item.valuationMode || 'AUTOMATED') === 'AUTOMATED' ? 'Automated (Perpetual)' : 'Manual (Periodic)' }}
        </v-chip>
      </template>
      <template #cell:productCount="{ item }"><span class="wp-num">{{ item.productCount || 0 }}</span></template>
      <template #cell:isActive="{ item }"><ErpStatusChip :status="item.isActive ? 'active' : 'inactive'" /></template>
    </DataTable>
  </div>
</template>
