<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import type { ProductAttributeDto } from '@nusa-erp/core-manifest';
import { variantsApi } from '@/features/products/variants.service';
import { useAuthStore } from '@/stores/auth';
import { useRequest } from '@/composables/useRequest';
import { useClientPage } from '@/composables/useClientPage';
import { useRouteTab } from '@/composables/useRouteTab';
import { exportRowsToCsv, useListBulkActions } from '@/composables/useListBulkActions';
import PageHeader from '@/components/common/PageHeader.vue';
import DataTable, { type DataTableColumn } from '@/components/common/DataTable.vue';
import BulkSelectionBar from '@/components/common/BulkSelectionBar.vue';
import SearchField from '@/components/fragments/SearchField.vue';
import FilterToolbar, { type FilterOption } from '@/components/fragments/FilterToolbar.vue';
import ErpStatusChip from '@/components/erp/ErpStatusChip.vue';

const auth = useAuthStore();
const openRoute = useRouteTab();
const canManage = computed(() => auth.hasPermission('products.create') || auth.hasPermission('products.update'));
const canDelete = computed(() => auth.hasPermission('products.archive'));

const list = useRequest(() => variantsApi.getAttributes());
onMounted(() => list.run());

const preset = ref('active');
const filterOptions: FilterOption[] = [
  { id: 'active', label: 'Active' },
  { id: 'archived', label: 'Archived' },
  { id: 'all', label: 'All' },
];
const search = ref('');
const selected = ref<string[]>([]);
const bulk = useListBulkActions();

const filtered = computed(() => {
  const q = search.value.trim().toLowerCase();
  return (list.data.value ?? []).filter((a) => {
    if (preset.value === 'active' && !a.isActive) return false;
    if (preset.value === 'archived' && a.isActive) return false;
    return (
      !q ||
      a.name.toLowerCase().includes(q) ||
      a.values.some((v) => v.name.toLowerCase().includes(q) || v.code.toLowerCase().includes(q))
    );
  });
});
const { page, limit, rows, total } = useClientPage(filtered);
const selectedRows = computed(() => (list.data.value ?? []).filter((a) => selected.value.includes(a.id)));

const columns: DataTableColumn[] = [
  { key: 'name', label: 'Attribute' },
  { key: 'displayType', label: 'Display type', width: '160px' },
  { key: 'createVariant', label: 'Variants creation', width: '170px' },
  { key: 'values', label: 'Values' },
  { key: 'isActive', label: 'Status', width: '110px' },
];

const displayLabel = (d: string) =>
  ({ RADIO: 'Radio', PILLS: 'Pills', SELECT: 'Select', COLOR: 'Color', MULTI: 'Multi-checkbox', IMAGE: 'Image' }[d] || d);
const variantLabel = (c: string) => ({ ALWAYS: 'Instantly', DYNAMIC: 'Dynamically', NO_VARIANT: 'Never' }[c] || c);

const openAttribute = (attr: ProductAttributeDto) =>
  openRoute(`/products/attributes/${attr.id}`, attr.name);

function exportSelected() {
  exportRowsToCsv(
    'product-attributes.csv',
    [
      { label: 'Attribute', value: (r) => r.name },
      { label: 'Display Type', value: (r) => displayLabel(r.displayType) },
      { label: 'Variant Creation', value: (r) => variantLabel(r.createVariant) },
      { label: 'Values', value: (r) => r.values.map((v) => `${v.name} (${v.code})`).join('; ') },
      { label: 'Active', value: (r) => (r.isActive ? 'Yes' : 'No') },
    ],
    selectedRows.value,
  );
}

async function bulkArchive(isActive: boolean) {
  await bulk.run(
    selectedRows.value,
    isActive ? 'Unarchived' : 'Archived',
    (a) => a.name,
    (a) => variantsApi.updateAttribute(a.id, { isActive }),
  );
  selected.value = [];
  await list.run();
}

async function bulkDuplicate() {
  await bulk.run(
    selectedRows.value,
    'Duplicated',
    (a) => a.name,
    (a) =>
      variantsApi.createAttribute({
        name: `${a.name} (Copy)`,
        displayType: a.displayType,
        createVariant: a.createVariant,
        sequence: a.sequence,
        values: a.values.map((v, i) => ({
          name: v.name,
          code: v.code,
          isCustom: v.isCustom,
          htmlColor: v.htmlColor,
          sequence: i * 10,
          priceExtra: Number(v.priceExtra ?? 0),
        })),
      }),
  );
  selected.value = [];
  await list.run();
}

async function bulkDelete() {
  await bulk.run(
    selectedRows.value,
    'Deleted',
    (a) => a.name,
    (a) => variantsApi.deleteAttribute(a.id),
  );
  bulk.deleteDialogOpen.value = false;
  selected.value = [];
  await list.run();
}
</script>

<template>
  <div class="wp-page wp-list-page pa-4 pa-md-6">
    <PageHeader title="Attributes" subtitle="Product attributes, display selectors and variant creation rules.">
      <template #actions>
        <v-btn
          v-if="canManage"
          color="primary"
          variant="flat"
          class="text-none"
          prepend-icon="mdi-plus"
          @click="openRoute('/products/attributes/new')"
        >
          New attribute
        </v-btn>
      </template>
    </PageHeader>

    <FilterToolbar v-model="preset" :options="filterOptions" class="mb-4">
      <template #append>
        <SearchField v-model="search" placeholder="Search attribute or values…" :loading="list.loading.value" />
      </template>
    </FilterToolbar>

    <v-alert v-if="list.error.value" type="error" variant="tonal" density="compact" class="mb-4">{{ list.error.value }}</v-alert>

    <BulkSelectionBar
      v-model:delete-open="bulk.deleteDialogOpen.value"
      :selected-count="selected.length"
      :busy="bulk.busy.value"
      :result="bulk.result.value"
      :can-duplicate="canManage"
      :can-archive="canManage && selectedRows.some((r) => r.isActive)"
      :can-unarchive="canManage && selectedRows.some((r) => !r.isActive)"
      :can-delete="canDelete"
      @export="exportSelected"
      @duplicate="bulkDuplicate"
      @archive="bulkArchive(false)"
      @unarchive="bulkArchive(true)"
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
      empty-icon="mdi-format-list-checks"
      empty-title="No attributes yet"
      :empty-description="search || preset !== 'all' ? 'No attribute matches the filter or search.' : 'Create product attributes like Color, Size or Brand.'"
      @row-click="openAttribute"
    >
      <template #cell:name="{ item }">
        <a :href="`/products/attributes/${item.id}`" class="link" @click.prevent.stop="openAttribute(item)">{{ item.name }}</a>
      </template>
      <template #cell:displayType="{ item }">{{ displayLabel(item.displayType) }}</template>
      <template #cell:createVariant="{ item }">{{ variantLabel(item.createVariant) }}</template>
      <template #cell:values="{ item }">
        <div class="d-flex flex-wrap ga-1">
          <v-chip v-for="v in item.values.slice(0, 6)" :key="v.id" size="x-small" variant="tonal">
            {{ v.name }}
          </v-chip>
          <span v-if="item.values.length > 6" class="text-caption text-medium-emphasis align-self-center">
            +{{ item.values.length - 6 }}
          </span>
        </div>
      </template>
      <template #cell:isActive="{ item }">
        <ErpStatusChip :status="item.isActive ? 'ACTIVE' : 'ARCHIVED'" />
      </template>
    </DataTable>
  </div>
</template>
