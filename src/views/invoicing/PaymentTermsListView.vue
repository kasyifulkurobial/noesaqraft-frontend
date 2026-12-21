<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import type { PaymentTermDto } from '@nusa-erp/core-manifest';
import { paymentTermsApi } from '@/features/invoicing/payment-terms.api';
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
const canManage = computed(() => auth.hasPermission('invoicing.manage') || auth.hasPermission('sales.manage'));

const list = useRequest(() => paymentTermsApi.list(true));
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
    return !q || t.name.toLowerCase().includes(q) || (t.note ?? '').toLowerCase().includes(q);
  });
});
const { page, limit, rows, total } = useClientPage(filtered);

const columns: DataTableColumn[] = [
  { key: 'name', label: 'Payment term', width: '240px' },
  { key: 'lines', label: 'Schedule' },
  { key: 'note', label: 'Description', width: '260px' },
  { key: 'sequence', label: 'Sequence', width: '100px' },
  { key: 'status', label: 'Status', width: '110px' },
];

function scheduleOf(term: PaymentTermDto): string {
  if (!term.lines?.length) return 'Immediate';
  return term.lines
    .map((l) => {
      const share = l.valueType === 'PERCENT' ? `${parseFloat(l.value)}%` : l.valueType === 'FIXED' ? `Fixed ${l.value}` : 'Balance';
      const due = l.days === 0 ? 'immediately' : `in ${l.days} days`;
      return `${share} ${due}${l.endOfMonth ? ' (end of month)' : ''}`;
    })
    .join(' → ');
}

const openTerm = (term: PaymentTermDto) => openRoute(`/invoicing/payment-terms/${term.id}`, term.name);
</script>

<template>
  <div class="wp-page wp-list-page pa-4 pa-md-6">
    <PageHeader title="Payment Terms" subtitle="Due dates and installment schedules applied to quotations and invoices.">
      <template #actions>
        <v-btn v-if="canManage" color="primary" variant="flat" class="text-none" prepend-icon="mdi-plus" @click="openRoute('/invoicing/payment-terms/new')">New payment term</v-btn>
      </template>
    </PageHeader>

    <FilterToolbar v-model="preset" :options="filterOptions" class="mb-4">
      <template #append>
        <SearchField v-model="search" placeholder="Search payment terms…" :loading="list.loading.value" />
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
      empty-icon="mdi-calendar-clock-outline"
      empty-title="No payment terms"
      :empty-description="search || preset !== 'all' ? 'No payment term matches the filter or search.' : 'Create a payment term to set due dates on invoices.'"
      @row-click="openTerm"
    >
      <template #cell:name="{ item }">
        <a :href="`/invoicing/payment-terms/${item.id}`" class="link" @click.prevent.stop="openTerm(item)">{{ item.name }}</a>
      </template>
      <template #cell:lines="{ item }"><span class="wp-muted">{{ scheduleOf(item) }}</span></template>
      <template #cell:note="{ item }"><span class="wp-muted">{{ item.note || '—' }}</span></template>
      <template #cell:sequence="{ item }"><span class="wp-num">{{ item.sequence }}</span></template>
      <template #cell:status="{ item }"><ErpStatusChip :status="item.isActive ? 'ACTIVE' : 'ARCHIVED'" /></template>
    </DataTable>
  </div>
</template>
