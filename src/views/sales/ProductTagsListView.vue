<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import type { ProductTagDto } from '@nusa-erp/core-manifest';
import { salesApiService } from '@/features/sales/api/sales.service';
import { useAuthStore } from '@/stores/auth';
import { useRequest } from '@/composables/useRequest';
import { useClientPage } from '@/composables/useClientPage';
import { useRouteTab } from '@/composables/useRouteTab';
import { exportRowsToCsv, useListBulkActions } from '@/composables/useListBulkActions';
import PageHeader from '@/components/common/PageHeader.vue';
import DataTable, { type DataTableColumn } from '@/components/common/DataTable.vue';
import BulkSelectionBar from '@/components/common/BulkSelectionBar.vue';
import SearchField from '@/components/fragments/SearchField.vue';

const auth = useAuthStore();
const openRoute = useRouteTab();
const canManage = computed(() => auth.hasPermission('sales.manage'));

const list = useRequest(() => salesApiService.getProductTags());
onMounted(() => list.run());

const search = ref('');
const selected = ref<string[]>([]);
const bulk = useListBulkActions();

const filtered = computed(() => {
  const q = search.value.trim().toLowerCase();
  return (list.data.value ?? []).filter((t) => !q || t.name.toLowerCase().includes(q));
});
const { page, limit, rows, total } = useClientPage(filtered);
const selectedRows = computed(() => (list.data.value ?? []).filter((t) => selected.value.includes(t.id)));

const columns: DataTableColumn[] = [
  { key: 'name', label: 'Tag name' },
  { key: 'visibleToCustomers', label: 'Visible to customers', width: '180px' },
  { key: 'productsCount', label: 'Linked products', width: '150px' },
  { key: 'sequence', label: 'Sequence', width: '110px' },
];

const openTag = (tag: ProductTagDto) => openRoute(`/sales/product-tags/${tag.id}`, tag.name);

function exportSelected() {
  exportRowsToCsv(
    'product-tags.csv',
    [
      { label: 'Tag Name', value: (t) => t.name },
      { label: 'Visible to Customers', value: (t) => (t.visibleToCustomers ? 'Yes' : 'No') },
      { label: 'Linked Products', value: (t) => t.productsCount ?? 0 },
      { label: 'Sequence', value: (t) => t.sequence },
    ],
    selectedRows.value,
  );
}

async function bulkDuplicate() {
  await bulk.run(
    selectedRows.value,
    'Duplicated',
    (t) => t.name,
    async (t) => {
      const full = await salesApiService.getProductTagById(t.id);
      await salesApiService.createProductTag({
        name: `${full.name} (Copy)`,
        color: full.color,
        sequence: full.sequence,
        visibleToCustomers: full.visibleToCustomers,
        productTemplateIds: full.productTemplateIds,
        productIds: full.productIds,
      });
    },
  );
  selected.value = [];
  await list.run();
}

async function bulkDelete() {
  await bulk.run(
    selectedRows.value,
    'Deleted',
    (t) => t.name,
    (t) => salesApiService.deleteProductTag(t.id),
  );
  bulk.deleteDialogOpen.value = false;
  selected.value = [];
  await list.run();
}
</script>

<template>
  <div class="wp-page wp-list-page pa-4 pa-md-6">
    <PageHeader title="Product Tags" subtitle="Classify products for search, e-commerce visibility and delivery method restrictions.">
      <template #actions>
        <v-btn
          v-if="canManage"
          color="primary"
          variant="flat"
          class="text-none"
          prepend-icon="mdi-plus"
          @click="openRoute('/sales/product-tags/new')"
        >
          New product tag
        </v-btn>
      </template>
    </PageHeader>

    <div class="wp-toolbar mb-4">
      <SearchField v-model="search" placeholder="Search product tags…" :loading="list.loading.value" />
    </div>

    <v-alert v-if="list.error.value" type="error" variant="tonal" density="compact" class="mb-4">{{ list.error.value }}</v-alert>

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
      v-model:page="page"
      v-model:limit="limit"
      v-model:selected="selected"
      selectable
      :columns="columns"
      :rows="rows"
      :loading="list.loading.value"
      :total="total"
      empty-icon="mdi-tag-text-outline"
      empty-title="No product tags"
      empty-description="Define tags to classify products (e.g. Fragile, Cold Chain, Best Seller) and restrict delivery carriers."
      @row-click="openTag"
    >
      <template #cell:name="{ item }">
        <div class="d-flex align-center ga-2">
          <span class="tag-dot" :style="{ backgroundColor: item.color || '#1664C0' }" />
          <a :href="`/sales/product-tags/${item.id}`" class="link" @click.prevent.stop="openTag(item)">{{ item.name }}</a>
        </div>
      </template>
      <template #cell:visibleToCustomers="{ item }">
        <v-chip size="x-small" :color="item.visibleToCustomers ? 'success' : 'default'" variant="tonal">
          {{ item.visibleToCustomers ? 'Visible' : 'Internal only' }}
        </v-chip>
      </template>
      <template #cell:productsCount="{ item }"><span class="wp-num">{{ item.productsCount ?? 0 }}</span></template>
      <template #cell:sequence="{ item }"><span class="wp-num">{{ item.sequence }}</span></template>
    </DataTable>
  </div>
</template>

<style scoped>
.tag-dot {
  width: 10px;
  height: 10px;
  border-radius: 50%;
  flex-shrink: 0;
}
</style>
