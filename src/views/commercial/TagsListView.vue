<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { useRoute } from 'vue-router';
import type { TagDto } from '@nusa-erp/core-manifest';
import { commercialApi } from '@/features/commercial/api';
import { useAuthStore } from '@/stores/auth';
import { useRequest } from '@/composables/useRequest';
import { useClientPage } from '@/composables/useClientPage';
import { useRouteTab } from '@/composables/useRouteTab';
import { exportRowsToCsv, useListBulkActions } from '@/composables/useListBulkActions';
import PageHeader from '@/components/common/PageHeader.vue';
import DataTable, { type DataTableColumn } from '@/components/common/DataTable.vue';
import BulkSelectionBar from '@/components/common/BulkSelectionBar.vue';
import SearchField from '@/components/fragments/SearchField.vue';

const route = useRoute();
const auth = useAuthStore();
const openRoute = useRouteTab();
const canManage = computed(() => auth.hasPermission('sales.manage') || auth.hasPermission('crm.manage'));

// The same list serves the Sales and the CRM menu; records open under the path it was entered from
const base = route.path.startsWith('/crm') ? '/crm/tags' : '/sales/tags';

const list = useRequest(() => commercialApi.listTags());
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
  { key: 'name', label: 'Tag' },
  { key: 'color', label: 'Color', width: '220px' },
];

const openTag = (tag: TagDto) => openRoute(`${base}/${tag.id}`, tag.name);

function exportSelected() {
  exportRowsToCsv(
    'tags.csv',
    [
      { label: 'Tag', value: (t) => t.name },
      { label: 'Color', value: (t) => t.colorHex || '#1664C0' },
    ],
    selectedRows.value,
  );
}

async function bulkDuplicate() {
  await bulk.run(
    selectedRows.value,
    'Duplicated',
    (t) => t.name,
    (t) => commercialApi.createTag({ name: `${t.name} (Copy)`, colorHex: t.colorHex || undefined }),
  );
  selected.value = [];
  await list.run();
}

async function bulkDelete() {
  await bulk.run(
    selectedRows.value,
    'Deleted',
    (t) => t.name,
    (t) => commercialApi.deleteTag(t.id),
  );
  bulk.deleteDialogOpen.value = false;
  selected.value = [];
  await list.run();
}
</script>

<template>
  <div class="wp-page wp-list-page pa-4 pa-md-6">
    <PageHeader title="Tags" subtitle="Labels shared by CRM leads, opportunities and sales orders.">
      <template #actions>
        <v-btn v-if="canManage" color="primary" variant="flat" class="text-none" prepend-icon="mdi-plus" @click="openRoute(`${base}/new`)">New tag</v-btn>
      </template>
    </PageHeader>

    <div class="wp-toolbar mb-4">
      <SearchField v-model="search" placeholder="Search tags…" :loading="list.loading.value" />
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
      empty-icon="mdi-tag-multiple-outline"
      empty-title="No tags"
      :empty-description="search ? 'No tag matches the search.' : 'Create tags to categorize leads, opportunities and orders.'"
      @row-click="openTag"
    >
      <template #cell:name="{ item }">
        <a :href="`${base}/${item.id}`" class="link" @click.prevent.stop="openTag(item)">{{ item.name }}</a>
      </template>
      <template #cell:color="{ item }">
        <span class="d-inline-flex align-center gap-2">
          <span class="tag-swatch" :style="{ backgroundColor: item.colorHex || '#1664C0' }" aria-hidden="true" />
          <span class="wp-muted">{{ item.colorHex || '#1664C0' }}</span>
        </span>
      </template>
    </DataTable>
  </div>
</template>

<style scoped>
.tag-swatch {
  display: inline-block;
  width: 14px;
  height: 14px;
  border-radius: 4px;
}
</style>
