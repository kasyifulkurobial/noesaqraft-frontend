<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import type { DeliveryCarrierDto } from '@nusa-erp/core-manifest';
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

const list = useRequest(() => salesApiService.getDeliveryMethods());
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
  return (list.data.value ?? []).filter((c) => {
    if (preset.value === 'active' && !c.isActive) return false;
    if (preset.value === 'archived' && c.isActive) return false;
    return (
      !q ||
      c.name.toLowerCase().includes(q) ||
      (c.productName ?? '').toLowerCase().includes(q)
    );
  });
});
const { page, limit, rows, total } = useClientPage(filtered);

const columns: DataTableColumn[] = [
  { key: 'name', label: 'Delivery method' },
  { key: 'deliveryType', label: 'Provider', width: '160px' },
  { key: 'productName', label: 'Delivery product', width: '220px' },
  { key: 'pricing', label: 'Pricing', width: '180px' },
  { key: 'maxWeight', label: 'Max weight', width: '120px' },
  { key: 'isActive', label: 'Status', width: '110px' },
];

const openCarrier = (carrier: DeliveryCarrierDto) =>
  openRoute(`/sales/delivery-methods/${carrier.id}`, carrier.name);

const formatMoney = (val: string | number) => `Rp ${(Number(val) || 0).toLocaleString('id-ID')}`;
</script>

<template>
  <div class="wp-page wp-list-page pa-4 pa-md-6">
    <PageHeader title="Delivery Methods" subtitle="Shipping carriers, fixed shipping fees, weight/volume pricing rules and destination restrictions.">
      <template #actions>
        <v-btn
          v-if="canManage"
          color="primary"
          variant="flat"
          class="text-none"
          prepend-icon="mdi-plus"
          @click="openRoute('/sales/delivery-methods/new')"
        >
          New delivery method
        </v-btn>
      </template>
    </PageHeader>

    <FilterToolbar v-model="preset" :options="filterOptions" class="mb-4">
      <template #append>
        <SearchField v-model="search" placeholder="Search delivery method or product…" :loading="list.loading.value" />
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
      empty-icon="mdi-truck-delivery-outline"
      empty-title="No delivery methods"
      :empty-description="search || preset !== 'all' ? 'No delivery method matches the filter or search.' : 'Create a delivery method to charge fixed rates or rule-based shipping fees on orders.'"
      @row-click="openCarrier"
    >
      <template #cell:name="{ item }">
        <a :href="`/sales/delivery-methods/${item.id}`" class="link" @click.prevent.stop="openCarrier(item)">{{ item.name }}</a>
      </template>
      <template #cell:deliveryType="{ item }">
        {{ item.deliveryType === 'BASE_ON_RULE' ? 'Based on Rules' : 'Fixed Price' }}
      </template>
      <template #cell:productName="{ item }">{{ item.productName || '—' }}</template>
      <template #cell:pricing="{ item }">
        <span v-if="item.deliveryType === 'FIXED'" class="wp-num">{{ formatMoney(item.fixedPrice) }}</span>
        <span v-else>{{ item.priceRulesCount ?? item.priceRules?.length ?? 0 }} rule(s)</span>
      </template>
      <template #cell:maxWeight="{ item }">
        <span class="wp-num">{{ item.maxWeight ? `${Number(item.maxWeight)} kg` : '—' }}</span>
      </template>
      <template #cell:isActive="{ item }"><ErpStatusChip :status="item.isActive ? 'ACTIVE' : 'ARCHIVED'" /></template>
    </DataTable>
  </div>
</template>
