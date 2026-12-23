<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import PageHeader from '@/components/common/PageHeader.vue';
import DataTable, { type DataTableColumn } from '@/components/common/DataTable.vue';
import SearchField from '@/components/fragments/SearchField.vue';
import FilterToolbar, { type FilterOption } from '@/components/fragments/FilterToolbar.vue';
import PaginationControl from '@/components/fragments/PaginationControl.vue';
import EmptyState from '@/components/common/EmptyState.vue';
import ErpStatusChip from '@/components/erp/ErpStatusChip.vue';
import ViewSwitcher, { type ViewMode } from '@/components/common/ViewSwitcher.vue';
import { useAuthStore } from '@/stores/auth';
import { useRequest } from '@/composables/useRequest';
import { useClientPage } from '@/composables/useClientPage';
import { useRouteTab } from '@/composables/useRouteTab';
import { salesApiService } from '@/features/sales/api/sales.service';
import { PROGRAM_TYPE_LABEL, dayOf, formatIdr, rewardText, type LoyaltyProgramRecord } from '@/features/sales/loyalty-program';

const NEW_PATH = '/sales/loyalty-programs/new';
const auth = useAuthStore();
const openRoute = useRouteTab();
// These rows are what the Point of Sale applies too: creating one needs its configuration permission as well
const canManage = computed(() => auth.hasPermission('sales.manage') && auth.hasPermission('pos.config.manage'));

const currentViewMode = ref<ViewMode>('list');
const list = useRequest(() => salesApiService.getLoyaltyPrograms());
onMounted(() => list.run());

const preset = ref('active');
const filterOptions: FilterOption[] = [
  { id: 'active', label: 'Active' },
  { id: 'archived', label: 'Archived' },
  { id: 'all', label: 'All' },
];
const typeFilter = ref('');
const typeItems = [{ id: '', title: 'All types' }, ...Object.entries(PROGRAM_TYPE_LABEL).map(([id, title]) => ({ id, title }))];
const search = ref('');

const filtered = computed(() => {
  const q = search.value.trim().toLowerCase();
  return (list.data.value ?? []).filter((p) => {
    if (preset.value === 'active' && !p.isActive) return false;
    if (preset.value === 'archived' && p.isActive) return false;
    if (typeFilter.value && p.programType !== typeFilter.value) return false;
    return !q || p.name.toLowerCase().includes(q) || (p.promoCode?.toLowerCase().includes(q) ?? false);
  });
});
const { page, limit, rows, total } = useClientPage(filtered);

const columns: DataTableColumn[] = [
  { key: 'name', label: 'Program' },
  { key: 'programType', label: 'Type', width: '170px' },
  { key: 'reward', label: 'Reward', width: '180px' },
  { key: 'minPurchase', label: 'Min. purchase', width: '160px' },
  { key: 'promoCode', label: 'Promo code', width: '150px' },
  { key: 'isActive', label: 'Status', width: '120px' },
];

const programPath = (p: LoyaltyProgramRecord) =>
  p.programType === 'GIFT_CARD' || p.programType === 'EWALLET'
    ? `/sales/gift-cards-ewallet/${p.id}`
    : `/sales/loyalty-programs/${p.id}`;
const openProgram = (p: LoyaltyProgramRecord) => openRoute(programPath(p), p.name);
const validity = (p: LoyaltyProgramRecord) => (p.startDate || p.endDate ? `${dayOf(p.startDate) ?? '…'} to ${dayOf(p.endDate) ?? '…'}` : '');
const emptyDescription = computed(() =>
  search.value || preset.value !== 'all' || typeFilter.value ? 'No program matches the filter or search.' : 'No promotions or discount codes are defined yet.',
);
</script>

<template>
  <div class="wp-page wp-list-page pa-4 pa-md-6">
    <PageHeader title="Discount & Loyalty" subtitle="Promotional discount rules, coupons, vouchers and customer loyalty reward schemes.">
      <template #actions>
        <v-btn v-if="canManage" color="primary" variant="flat" class="text-none" prepend-icon="mdi-plus" @click="openRoute(NEW_PATH)">New program</v-btn>
      </template>
    </PageHeader>

    <FilterToolbar v-model="preset" :options="filterOptions" class="mb-4">
      <template #append>
        <v-autocomplete
          v-model="typeFilter"
          :items="typeItems"
          item-title="title"
          item-value="id"
          density="compact"
          hide-details
          aria-label="Program type filter"
          class="list-select-filter"
        />
        <SearchField v-model="search" placeholder="Search program or code…" :loading="list.loading.value" />
        <ViewSwitcher v-model="currentViewMode" :available-views="['list', 'grid']" />
      </template>
    </FilterToolbar>

    <v-alert v-if="list.error.value" type="error" variant="tonal" density="compact" class="mb-4">{{ list.error.value }}</v-alert>

    <DataTable
      v-if="currentViewMode === 'list'"
      v-model:page="page"
      v-model:limit="limit"
      :columns="columns"
      :rows="rows"
      :loading="list.loading.value"
      :total="total"
      empty-icon="mdi-ticket-percent-outline"
      empty-title="No programs"
      :empty-description="emptyDescription"
      @row-click="openProgram"
    >
      <template #cell:name="{ item }">
        <a :href="programPath(item)" class="link" @click.prevent.stop="openProgram(item)">{{ item.name }}</a>
        <div v-if="validity(item)" class="wp-muted text-caption">Valid {{ validity(item) }}</div>
      </template>
      <template #cell:programType="{ item }">{{ PROGRAM_TYPE_LABEL[item.programType as keyof typeof PROGRAM_TYPE_LABEL] ?? item.programType }}</template>
      <template #cell:reward="{ item }"><span class="wp-num">{{ rewardText(item) }}</span></template>
      <template #cell:minPurchase="{ item }"><span class="wp-num">{{ formatIdr(item.minPurchase) }}</span></template>
      <template #cell:promoCode="{ item }">
        <span v-if="item.promoCode" class="wp-code">{{ item.promoCode }}</span>
        <span v-else class="wp-muted">—</span>
      </template>
      <template #cell:isActive="{ item }"><ErpStatusChip :status="item.isActive ? 'ACTIVE' : 'ARCHIVED'" /></template>
    </DataTable>

    <div v-else>
      <EmptyState v-if="!list.loading.value && !total" icon="mdi-ticket-percent-outline" title="No programs" :description="emptyDescription" />
      <div v-else class="wp-card-grid">
        <div v-for="p in rows" :key="p.id" class="wp-record">
          <div class="wp-record-top">
            <v-icon icon="mdi-ticket-percent-outline" size="24" />
            <span class="wp-muted text-caption">{{ PROGRAM_TYPE_LABEL[p.programType] }}</span>
            <v-spacer />
            <ErpStatusChip :status="p.isActive ? 'ACTIVE' : 'ARCHIVED'" />
          </div>
          <a :href="programPath(p)" class="wp-record-title link" :title="p.name" @click.prevent="openProgram(p)">{{ p.name }}</a>
          <div class="wp-record-meta">
            <span class="wp-strong">{{ rewardText(p) }}</span>
            <span v-if="validity(p)" class="d-block mt-1">Valid {{ validity(p) }}</span>
          </div>
          <div class="wp-record-foot">
            <span class="wp-muted text-caption foot-min">Min. {{ formatIdr(p.minPurchase) }}</span>
            <span v-if="p.promoCode" class="wp-code text-caption">{{ p.promoCode }}</span>
          </div>
        </div>
      </div>
      <PaginationControl v-if="total > 0" class="mt-4" :total="total" :page="page" :limit="limit" @update:page="page = $event" @update:limit="limit = $event" />
    </div>
  </div>
</template>

<style scoped>
.list-select-filter {
  flex: 0 1 180px;
  min-width: 150px;
}
.foot-min {
  white-space: nowrap;
}
</style>
