<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import type { QuotationDocumentDto } from '@nusa-erp/core-manifest';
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
import FilterToolbar, { type FilterOption } from '@/components/fragments/FilterToolbar.vue';
import ErpStatusChip from '@/components/erp/ErpStatusChip.vue';

const auth = useAuthStore();
const openRoute = useRouteTab();
const canManage = computed(() => auth.hasPermission('sales.manage'));

const list = useRequest(() => salesApiService.getHeadersFooters());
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
  return (list.data.value ?? []).filter((d) => {
    if (preset.value === 'active' && !d.isActive) return false;
    if (preset.value === 'archived' && d.isActive) return false;
    return !q || d.name.toLowerCase().includes(q) || (d.fileName ?? '').toLowerCase().includes(q);
  });
});
const { page, limit, rows, total } = useClientPage(filtered);
const selectedRows = computed(() => (list.data.value ?? []).filter((d) => selected.value.includes(d.id)));

const columns: DataTableColumn[] = [
  { key: 'name', label: 'Name' },
  { key: 'documentType', label: 'Document type', width: '140px' },
  { key: 'templates', label: 'Quotation templates', width: '240px' },
  { key: 'addByDefault', label: 'Add by default', width: '140px' },
  { key: 'isActive', label: 'Status', width: '110px' },
];

const openDoc = (doc: QuotationDocumentDto) => openRoute(`/sales/headers-footers/${doc.id}`, doc.name);

function exportSelected() {
  exportRowsToCsv(
    'headers-footers.csv',
    [
      { label: 'Name', value: (d) => d.name },
      { label: 'Type', value: (d) => d.documentType },
      { label: 'Add by default', value: (d) => (d.addByDefault ? 'Yes' : 'No') },
      { label: 'Status', value: (d) => (d.isActive ? 'Active' : 'Archived') },
    ],
    selectedRows.value,
  );
}

async function bulkDuplicate() {
  await bulk.run(
    selectedRows.value,
    'Duplicated',
    (d) => d.name,
    (d) =>
      salesApiService.createHeaderFooter({
        name: `${d.name} (Copy)`,
        companyId: d.companyId,
        documentType: d.documentType,
        sequence: d.sequence,
        isActive: d.isActive,
        addByDefault: d.addByDefault,
        htmlContent: d.htmlContent,
        quotationTemplateIds: d.quotationTemplateIds,
      }),
  );
  selected.value = [];
  await list.run();
}

async function bulkArchive(isActive: boolean) {
  await bulk.run(
    selectedRows.value,
    isActive ? 'Unarchived' : 'Archived',
    (d) => d.name,
    (d) => salesApiService.updateHeaderFooter(d.id, { isActive }),
  );
  selected.value = [];
  await list.run();
}

async function bulkDelete() {
  await bulk.run(
    selectedRows.value,
    'Deleted',
    (d) => d.name,
    (d) => salesApiService.deleteHeaderFooter(d.id),
  );
  bulk.deleteDialogOpen.value = false;
  selected.value = [];
  await list.run();
}
</script>

<template>
  <div class="wp-page wp-list-page pa-4 pa-md-6">
    <PageHeader title="Headers / Footers" subtitle="PDF cover pages and footers attached to quotations and quotation templates.">
      <template #actions>
        <v-btn
          v-if="canManage"
          color="primary"
          variant="flat"
          class="text-none"
          prepend-icon="mdi-plus"
          @click="openRoute('/sales/headers-footers/new')"
        >
          New header/footer
        </v-btn>
      </template>
    </PageHeader>

    <FilterToolbar v-model="preset" :options="filterOptions" class="mb-4">
      <template #append>
        <SearchField v-model="search" placeholder="Search headers or footers…" :loading="list.loading.value" />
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
      :can-delete="canManage"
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
      empty-icon="mdi-page-layout-header-footer"
      empty-title="No headers or footers"
      empty-description="Upload branded PDF headers or footers, or add custom terms sections to insert into sales quotations."
      @row-click="openDoc"
    >
      <template #cell:name="{ item }">
        <a :href="`/sales/headers-footers/${item.id}`" class="link" @click.prevent.stop="openDoc(item)">{{ item.name }}</a>
      </template>
      <template #cell:documentType="{ item }">
        <v-chip size="x-small" :color="item.documentType === 'HEADER' ? 'primary' : 'info'" variant="tonal">
          {{ item.documentType === 'HEADER' ? 'Header' : 'Footer' }}
        </v-chip>
      </template>
      <template #cell:templates="{ item }">
        <span v-if="item.quotationTemplates?.length">{{ item.quotationTemplates.map((t: any) => t.name).join(', ') }}</span>
        <span v-else class="text-medium-emphasis">—</span>
      </template>
      <template #cell:addByDefault="{ item }">{{ item.addByDefault ? 'Yes' : 'No' }}</template>
      <template #cell:isActive="{ item }"><ErpStatusChip :status="item.isActive ? 'ACTIVE' : 'ARCHIVED'" /></template>
    </DataTable>
  </div>
</template>
