<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { useRoute } from 'vue-router';
import type { BatchPaymentListItemDto, PaymentDirection } from '@nusa-erp/core-manifest';
import DataTable, { type DataTableColumn } from '@/components/common/DataTable.vue';
import PageHeader from '@/components/common/PageHeader.vue';
import ToneChip from '@/components/common/ToneChip.vue';
import FilterToolbar, { type FilterOption } from '@/components/fragments/FilterToolbar.vue';
import SearchField from '@/components/fragments/SearchField.vue';
import { useRequest } from '@/composables/useRequest';
import { useRouteTab } from '@/composables/useRouteTab';
import { invoicingApi, type BatchPaymentQuery } from '@/features/invoicing/api/invoicing.service';
import { useInvoicingNavigation } from '@/features/invoicing/composables/useInvoicingNavigation';
import { BATCH_TONE, formatDate, formatIdr } from '@/features/invoicing/invoicing.meta';
import { useAuthStore } from '@/stores/auth';

const auth = useAuthStore();
const nav = useInvoicingNavigation();
const openRoute = useRouteTab();
/** Customers pay in, vendors are paid */
const direction = useRoute().meta.direction as PaymentDirection;
const inbound = direction === 'INBOUND';

const filter = ref<'all' | 'NEW' | 'SENT' | 'RECONCILED'>('all');
const search = ref('');
const page = ref(1);
const limit = ref(20);
const query = computed<BatchPaymentQuery>(() => ({ direction, state: filter.value === 'all' ? undefined : filter.value, search: search.value.trim() || undefined, page: page.value, limit: limit.value }));
const list = useRequest(() => invoicingApi.getBatchPayments(query.value));
watch([filter, search, limit], () => (page.value = 1));
watch(query, () => list.run(), { immediate: true });

const filters: FilterOption[] = [
  { id: 'all', label: 'All' },
  { id: 'NEW', label: 'To send' },
  { id: 'SENT', label: 'Sent' },
  { id: 'RECONCILED', label: 'Reconciled' },
];
const columns: DataTableColumn[] = [
  { key: 'name', label: 'Batch', minWidth: '180px' },
  { key: 'date', label: 'Date', width: '130px' },
  { key: 'journalName', label: 'Bank', width: '200px' },
  { key: 'methodLine', label: 'Method', width: '170px' },
  { key: 'paymentCount', label: 'Payments', width: '110px' },
  { key: 'amount', label: 'Amount', width: '170px' },
  { key: 'state', label: 'Status', width: '130px' },
];
const canCreate = computed(() => auth.hasPermission('invoicing.payments.register'));
const create = () => void openRoute(`/invoicing/batch-payments/new?direction=${direction}`, 'New batch payment');
</script>

<template>
  <div class="wp-page pa-4 pa-md-6">
    <PageHeader
      :title="inbound ? 'Customer Batch Payments' : 'Vendor Batch Payments'"
      :subtitle="inbound ? 'Customer payments the bank collects as one list, such as direct debits or cheques you bring in together.' : 'Payments you hand to the bank as one list, so they are checked and approved together.'"
    >
      <template v-if="canCreate" #actions>
        <v-btn color="primary" elevation="0" class="text-none" prepend-icon="mdi-plus" @click="create">New batch</v-btn>
      </template>
    </PageHeader>

    <FilterToolbar v-model="filter" :options="filters" class="mb-4">
      <template #append><SearchField v-model="search" placeholder="Search batch or partner…" /></template>
    </FilterToolbar>
    <v-alert v-if="list.error.value" type="error" variant="tonal" density="compact" class="mb-4">{{ list.error.value }}</v-alert>

    <DataTable
      v-model:page="page"
      v-model:limit="limit"
      :columns="columns"
      :rows="list.data.value?.items ?? []"
      :loading="list.loading.value"
      :total="list.data.value?.total ?? 0"
      :empty-icon="inbound ? 'mdi-bank-transfer-in' : 'mdi-bank-transfer-out'"
      :empty-title="filter === 'all' && !search ? 'No batches yet' : 'No batches match'"
      :empty-description="inbound ? 'Tick several invoices, register their payment and choose “Put them in a batch”, or collect bank payments you already recorded.' : 'Pay several bills at once and tick “Put them in a batch”, or collect bank payments you already made.'"
      :empty-action-label="canCreate && filter === 'all' && !search ? 'New batch' : undefined"
      @row-click="(b: BatchPaymentListItemDto) => nav.openBatch(b)"
      @empty-action="create"
    >
      <template #cell:name="{ item }"><span class="wp-code">{{ item.name }}</span></template>
      <template #cell:date="{ item }">{{ formatDate(item.date) }}</template>
      <template #cell:amount="{ item }">
        <span class="wp-num wp-strong">{{ formatIdr(item.amount) }}</span>
      </template>
      <template #cell:state="{ item }"><ToneChip :tone="BATCH_TONE[item.state as keyof typeof BATCH_TONE]" /></template>
    </DataTable>
  </div>
</template>
