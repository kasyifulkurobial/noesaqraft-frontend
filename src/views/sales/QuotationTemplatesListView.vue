<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import type { QuotationTemplateDto } from '@nusa-erp/core-manifest';
import { salesApiService } from '@/features/sales/api/sales.service';
import { useAuthStore } from '@/stores/auth';
import { useRequest } from '@/composables/useRequest';
import { useClientPage } from '@/composables/useClientPage';
import { useRouteTab } from '@/composables/useRouteTab';
import PageHeader from '@/components/common/PageHeader.vue';
import DataTable, { type DataTableColumn } from '@/components/common/DataTable.vue';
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

    <DataTable
      v-model:page="page"
      v-model:limit="limit"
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
