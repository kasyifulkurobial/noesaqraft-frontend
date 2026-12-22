<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import type { QuotationTemplateDto } from '@nusa-erp/core-manifest';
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

const list = useRequest(() => salesApiService.getQuotationTemplates() as Promise<QuotationTemplateDto[]>);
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
  return (list.data.value ?? []).filter((t) => {
    if (preset.value === 'active' && !t.isActive) return false;
    if (preset.value === 'archived' && t.isActive) return false;
    return (
      !q ||
      t.name.toLowerCase().includes(q) ||
      (t.notes ?? '').toLowerCase().includes(q) ||
      (t.subscriptionPlanName ?? '').toLowerCase().includes(q)
    );
  });
});
const { page, limit, rows, total } = useClientPage(filtered);
const selectedRows = computed(() => (list.data.value ?? []).filter((t) => selected.value.includes(t.id)));

const columns: DataTableColumn[] = [
  { key: 'name', label: 'Template' },
  { key: 'validityDays', label: 'Validity', width: '110px' },
  { key: 'subscriptionPlanName', label: 'Recurring plan', width: '180px' },
  { key: 'confirmation', label: 'Confirmation', width: '170px' },
  { key: 'linesCount', label: 'Lines', width: '90px' },
  { key: 'isActive', label: 'Status', width: '110px' },
  { key: 'updatedAt', label: 'Last updated', width: '140px' },
];

const formatDate = (value: string | null | undefined) =>
  value ? new Date(value).toLocaleDateString('en-GB', { year: 'numeric', month: 'short', day: 'numeric' }) : '—';
const openTemplate = (template: QuotationTemplateDto) => openRoute(`/sales/quotation-templates/${template.id}`, template.name);

function exportSelected() {
  exportRowsToCsv(
    'quotation-templates.csv',
    [
      { label: 'Template', value: (t) => t.name },
      { label: 'Validity (days)', value: (t) => t.validityDays },
      { label: 'Lines', value: (t) => t.linesCount ?? t.lines?.length ?? 0 },
      { label: 'Quote Calculator', value: (t) => t.quoteCalculator || '' },
      { label: 'Status', value: (t) => (t.isActive ? 'Active' : 'Archived') },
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
      const full = (await salesApiService.getQuotationTemplateById(t.id)) as QuotationTemplateDto;
      await salesApiService.createQuotationTemplate({
        name: `${full.name} (Copy)`,
        validityDays: full.validityDays,
        subscriptionPlanId: full.subscriptionPlanId,
        journalId: full.journalId,
        quoteCalculator: full.quoteCalculator,
        mailTemplateId: full.mailTemplateId,
        confirmationEmailSubject: full.confirmationEmailSubject,
        confirmationEmailBody: full.confirmationEmailBody,
        requireSignature: full.requireSignature,
        requirePayment: full.requirePayment,
        prepaymentPercent: full.prepaymentPercent,
        notes: full.notes,
        termsAndConditions: full.termsAndConditions,
        isActive: full.isActive,
        lines: (full.lines ?? []).map((l) => ({
          sequence: l.sequence,
          lineType: l.lineType,
          productId: l.productId,
          name: l.name,
          quantity: l.quantity,
          uomId: l.uomId,
          unitPrice: l.unitPrice,
          discountPercent: l.discountPercent,
          isOptional: l.isOptional,
        })),
      });
    },
  );
  selected.value = [];
  await list.run();
}

async function bulkArchive(isActive: boolean) {
  await bulk.run(
    selectedRows.value,
    isActive ? 'Unarchived' : 'Archived',
    (t) => t.name,
    (t) => salesApiService.updateQuotationTemplate(t.id, { isActive }),
  );
  selected.value = [];
  await list.run();
}

async function bulkDelete() {
  await bulk.run(
    selectedRows.value,
    'Deleted',
    (t) => t.name,
    (t) => salesApiService.deleteQuotationTemplate(t.id),
  );
  bulk.deleteDialogOpen.value = false;
  selected.value = [];
  await list.run();
}
</script>

<template>
  <div class="wp-page wp-list-page pa-4 pa-md-6">
    <PageHeader title="Quotation Templates" subtitle="Preset lines, optional products, recurring plans, notes and terms that speed up new quotations.">
      <template #actions>
        <v-btn v-if="canManage" color="primary" variant="flat" class="text-none" prepend-icon="mdi-plus" @click="openRoute('/sales/quotation-templates/new')">
          New template
        </v-btn>
      </template>
    </PageHeader>

    <FilterToolbar v-model="preset" :options="filterOptions" class="mb-4">
      <template #append>
        <SearchField v-model="search" placeholder="Search templates…" :loading="list.loading.value" />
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
      empty-icon="mdi-file-table-box-outline"
      empty-title="No quotation templates"
      :empty-description="search || preset !== 'all' ? 'No template matches the filter or search.' : 'Create a template to standardize package offers and speed up quotations.'"
      @row-click="openTemplate"
    >
      <template #cell:name="{ item }">
        <a :href="`/sales/quotation-templates/${item.id}`" class="link" @click.prevent.stop="openTemplate(item)">{{ item.name }}</a>
      </template>
      <template #cell:validityDays="{ item }"><span class="wp-num">{{ item.validityDays }} days</span></template>
      <template #cell:subscriptionPlanName="{ item }">{{ item.subscriptionPlanName || '—' }}</template>
      <template #cell:confirmation="{ item }">
        <div v-if="item.requireSignature || item.requirePayment" class="d-flex ga-1">
          <v-chip v-if="item.requireSignature" size="x-small" color="primary" variant="tonal">Signature</v-chip>
          <v-chip v-if="item.requirePayment" size="x-small" color="info" variant="tonal">
            Pay {{ Number(item.prepaymentPercent ?? 100) }}%
          </v-chip>
        </div>
        <span v-else class="text-medium-emphasis">—</span>
      </template>
      <template #cell:linesCount="{ item }"><span class="wp-num">{{ item.linesCount ?? item.lines?.length ?? 0 }}</span></template>
      <template #cell:isActive="{ item }"><ErpStatusChip :status="item.isActive ? 'ACTIVE' : 'ARCHIVED'" /></template>
      <template #cell:updatedAt="{ item }"><span class="wp-muted">{{ formatDate(item.updatedAt) }}</span></template>
    </DataTable>
  </div>
</template>
