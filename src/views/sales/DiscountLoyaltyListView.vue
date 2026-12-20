<script setup lang="ts">
import { ref, computed, onMounted } from 'vue';
import PageHeader from '@/components/common/PageHeader.vue';
import DataTable, { type DataTableColumn } from '@/components/common/DataTable.vue';
import SearchField from '@/components/fragments/SearchField.vue';
import FilterToolbar, { type FilterOption } from '@/components/fragments/FilterToolbar.vue';
import PaginationControl from '@/components/fragments/PaginationControl.vue';
import EmptyState from '@/components/common/EmptyState.vue';
import ErpStatusChip from '@/components/erp/ErpStatusChip.vue';
import { useClientPage } from '@/composables/useClientPage';
import ViewSwitcher, { type ViewMode } from '@/components/common/ViewSwitcher.vue';
import { salesApiService } from '@/features/sales/api/sales.service';

interface LoyaltyProgram {
  id: string;
  name: string;
  programType: 'PROMOTION' | 'COUPON' | 'LOYALTY_CARD' | 'EWALLET';
  rewardType: 'PERCENT' | 'FIXED' | 'POINTS';
  rewardValue: number;
  minPurchase: number;
  promoCode?: string;
  isActive: boolean;
  startDate?: string;
  endDate?: string;
}

const currentViewMode = ref<ViewMode>('list');
const programs = ref<LoyaltyProgram[]>([]);
const loading = ref(false);

const search = ref('');
const dialogOpen = ref(false);
const saving = ref(false);
const newProgram = ref<Partial<LoyaltyProgram>>({
  name: '',
  programType: 'PROMOTION',
  rewardType: 'PERCENT',
  rewardValue: 10,
  minPurchase: 100000,
  promoCode: '',
  isActive: true,
});

const columns: DataTableColumn[] = [
  { key: 'name', label: 'Program Name', sortable: true },
  { key: 'programType', label: 'Program Type', width: '170px' },
  { key: 'reward', label: 'Reward / Discount', width: '180px' },
  { key: 'minPurchase', label: 'Min. Purchase', width: '160px' },
  { key: 'promoCode', label: 'Promo Code', width: '150px' },
  { key: 'isActive', label: 'Status', width: '120px' },
];

async function loadData() {
  loading.value = true;
  try {
    const res = await salesApiService.getLoyaltyPrograms({ search: search.value });
    programs.value = (res as LoyaltyProgram[]) || [];
  } catch (err) {
    console.error('Failed to load loyalty programs:', err);
  } finally {
    loading.value = false;
  }
}

onMounted(() => {
  loadData();
});

// Quick filters by program type and a status select, like the Products list
type FilterPreset = 'all' | LoyaltyProgram['programType'];
const activePreset = ref<FilterPreset>('all');
const filterOptions: FilterOption[] = [
  { id: 'all', label: 'All' },
  { id: 'PROMOTION', label: 'Promotions' },
  { id: 'COUPON', label: 'Discount codes' },
  { id: 'LOYALTY_CARD', label: 'Loyalty cards' },
  { id: 'EWALLET', label: 'eWallet & gift' },
];
const statusFilter = ref<'' | 'active' | 'inactive'>('');
const statusItems = [
  { id: '', title: 'All statuses' },
  { id: 'active', title: 'Active' },
  { id: 'inactive', title: 'Inactive' },
];

const filteredPrograms = computed(() => {
  const q = search.value.trim().toLowerCase();
  return programs.value.filter((p) => {
    if (activePreset.value !== 'all' && p.programType !== activePreset.value) return false;
    if (statusFilter.value === 'active' && !p.isActive) return false;
    if (statusFilter.value === 'inactive' && p.isActive) return false;
    return !q || p.name.toLowerCase().includes(q) || (p.promoCode?.toLowerCase().includes(q) ?? false) || getProgramTypeLabel(p.programType).toLowerCase().includes(q);
  });
});
const { page, limit, rows: pageRows, total } = useClientPage(filteredPrograms);

function formatCurrency(amount: number): string {
  return new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', maximumFractionDigits: 0 }).format(amount);
}

function rewardText(p: LoyaltyProgram): string {
  if (p.rewardType === 'PERCENT') return `${p.rewardValue}% off`;
  if (p.rewardType === 'FIXED') return `${formatCurrency(p.rewardValue)} off`;
  return `${p.rewardValue}x loyalty points`;
}

function getProgramTypeLabel(type: string): string {
  switch (type) {
    case 'PROMOTION':
      return 'Promotions';
    case 'COUPON':
      return 'Discount Code';
    case 'LOYALTY_CARD':
      return 'Loyalty Cards';
    case 'EWALLET':
      return 'eWallet & Gift';
    default:
      return type;
  }
}

async function saveProgram() {
  if (!newProgram.value.name) return;
  saving.value = true;
  try {
    await salesApiService.createLoyaltyProgram({
      name: newProgram.value.name,
      programType: newProgram.value.programType || 'PROMOTION',
      rewardType: newProgram.value.rewardType || 'PERCENT',
      rewardValue: Number(newProgram.value.rewardValue) || 0,
      minPurchase: Number(newProgram.value.minPurchase) || 0,
      promoCode: newProgram.value.promoCode || undefined,
      isActive: true,
    });
    dialogOpen.value = false;
    newProgram.value = {
      name: '',
      programType: 'PROMOTION',
      rewardType: 'PERCENT',
      rewardValue: 10,
      minPurchase: 100000,
      promoCode: '',
      isActive: true,
    };
    await loadData();
  } catch (err) {
    console.error('Failed to save loyalty program:', err);
  } finally {
    saving.value = false;
  }
}
</script>

<template>
  <div class="wp-page wp-list-page">
    <PageHeader
      title="Discount & Loyalty"
      subtitle="Promotional discount rules, coupons, vouchers and customer loyalty reward schemes."
    >
      <template #actions>
        <v-btn color="primary" variant="flat" class="text-none" prepend-icon="mdi-plus" @click="dialogOpen = true">New program</v-btn>
      </template>
    </PageHeader>

    <FilterToolbar v-model="activePreset" :options="filterOptions" class="mb-4">
      <template #append>
        <v-select
          v-model="statusFilter"
          :items="statusItems"
          item-title="title"
          item-value="id"
          density="compact"
          hide-details
          aria-label="Status filter"
          class="list-select-filter"
        />
        <SearchField v-model="search" placeholder="Search program or code…" :loading="loading" />
        <ViewSwitcher v-model="currentViewMode" :available-views="['list', 'grid']" />
      </template>
    </FilterToolbar>

    <!-- List View -->
    <DataTable
      v-if="currentViewMode === 'list'"
      :columns="columns"
      v-model:page="page"
      v-model:limit="limit"
      :rows="pageRows"
      :loading="loading"
      :total="total"
      empty-icon="mdi-ticket-percent-outline"
      empty-title="No programs"
      :empty-description="search || activePreset !== 'all' || statusFilter ? 'No program matches the filter or search.' : 'No loyalty programs or discount codes are defined yet.'"
    >
      <template #cell:name="{ item }">
        <div class="font-weight-bold">{{ item.name }}</div>
        <div v-if="item.startDate && item.endDate" class="text-caption text-muted">
          Valid: {{ item.startDate }} - {{ item.endDate }}
        </div>
      </template>

      <template #cell:programType="{ item }">
        <v-chip size="small" variant="tonal" color="primary">
          {{ getProgramTypeLabel(item.programType) }}
        </v-chip>
      </template>

      <template #cell:reward="{ item }">
        <span v-if="item.rewardType === 'PERCENT'" class="font-weight-medium text-success font-weight-bold">
          {{ item.rewardValue }}% off
        </span>
        <span v-else-if="item.rewardType === 'FIXED'" class="font-weight-medium text-success font-weight-bold">
          {{ formatCurrency(item.rewardValue) }} off
        </span>
        <span v-else-if="item.rewardType === 'POINTS'" class="font-weight-medium text-primary font-weight-bold">
          {{ item.rewardValue }}x loyalty points
        </span>
      </template>

      <template #cell:minPurchase="{ item }">
        <span>{{ formatCurrency(item.minPurchase) }}</span>
      </template>

      <template #cell:promoCode="{ item }">
        <v-chip v-if="item.promoCode" size="x-small" color="secondary" variant="outlined" class="font-mono">
          {{ item.promoCode }}
        </v-chip>
        <span v-else class="text-muted">—</span>
      </template>

      <template #cell:isActive="{ item }">
        <ErpStatusChip :status="item.isActive ? 'active' : 'inactive'" />
      </template>
    </DataTable>

    <!-- Cards View -->
    <div v-else>
      <EmptyState
        v-if="!loading && !total"
        icon="mdi-ticket-percent-outline"
        title="No programs"
        description="No discount or loyalty program matches the filter or search."
      />
      <div v-else class="wp-card-grid">
        <div v-for="p in pageRows" :key="p.id" class="wp-record">
          <div class="wp-record-top">
            <v-icon icon="mdi-ticket-percent-outline" size="24" />
            <span class="wp-muted text-caption">{{ getProgramTypeLabel(p.programType) }}</span>
            <v-spacer />
            <ErpStatusChip :status="p.isActive ? 'active' : 'inactive'" />
          </div>
          <div class="wp-record-title" :title="p.name">{{ p.name }}</div>
          <div class="wp-record-meta">
            <span class="wp-strong reward-text">{{ rewardText(p) }}</span>
            <span v-if="p.startDate && p.endDate" class="d-block mt-1">Valid {{ p.startDate }} – {{ p.endDate }}</span>
          </div>
          <div class="wp-record-foot">
            <span class="wp-muted text-caption foot-min">Min. {{ formatCurrency(p.minPurchase) }}</span>
            <span v-if="p.promoCode" class="wp-code text-caption">{{ p.promoCode }}</span>
          </div>
        </div>
      </div>
      <PaginationControl v-if="total > 0" class="mt-4" :total="total" :page="page" :limit="limit" @update:page="page = $event" @update:limit="limit = $event" />
    </div>

    <!-- Create Program Dialog -->
    <v-dialog v-model="dialogOpen" max-width="500px">
      <v-card>
        <v-card-title class="pa-4 font-weight-bold">New Loyalty & Discount Program</v-card-title>
        <v-divider />
        <v-card-text class="pa-4">
          <v-text-field
            v-model="newProgram.name"
            label="Program Name *"
            variant="outlined"
            density="compact"
            class="mb-3"
            placeholder="e.g. Promo Ramadhan 15%"
          />

          <v-select
            v-model="newProgram.programType"
            label="Program Type"
            variant="outlined"
            density="compact"
            class="mb-3"
            :items="[
              { value: 'PROMOTION', title: 'Promotions' },
              { value: 'COUPON', title: 'Discount Code / Voucher' },
              { value: 'LOYALTY_CARD', title: 'Loyalty Cards' },
              { value: 'EWALLET', title: 'eWallet & Gift Card' },
            ]"
          />

          <v-row dense class="mb-3">
            <v-col cols="6">
              <v-select
                v-model="newProgram.rewardType"
                label="Reward Type"
                variant="outlined"
                density="compact"
                :items="[
                  { value: 'PERCENT', title: 'Percentage (%)' },
                  { value: 'FIXED', title: 'Fixed Amount (IDR)' },
                  { value: 'POINTS', title: 'Loyalty Points' },
                ]"
              />
            </v-col>
            <v-col cols="6">
              <v-text-field
                v-model="newProgram.rewardValue"
                label="Value"
                type="number"
                variant="outlined"
                density="compact"
              />
            </v-col>
          </v-row>

          <v-text-field
            v-model="newProgram.minPurchase"
            label="Minimum Purchase (IDR)"
            type="number"
            variant="outlined"
            density="compact"
            class="mb-3"
          />

          <v-text-field
            v-if="newProgram.programType === 'COUPON'"
            v-model="newProgram.promoCode"
            label="Coupon / Voucher Code"
            variant="outlined"
            density="compact"
            class="mb-3"
            placeholder="e.g. PROMO2026"
          />
        </v-card-text>
        <v-divider />
        <v-card-actions class="pa-4 justify-end">
          <v-btn variant="text" @click="dialogOpen = false">Cancel</v-btn>
          <v-btn color="primary" variant="flat" :disabled="!newProgram.name" @click="saveProgram">
            Create Program
          </v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>
  </div>
</template>

<style scoped>
.list-select-filter {
  flex: 0 1 180px;
  min-width: 150px;
}
.font-mono {
  font-family: monospace;
}
.text-muted {
  color: #64748b;
}
.kanban-card {
  transition: transform 0.15s ease, box-shadow 0.15s ease;
}
.kanban-card:hover {
  transform: translateY(-2px);
  box-shadow: 0 4px 12px rgba(0, 0, 0, 0.08);
}
.foot-min {
  white-space: nowrap;
}
.reward-text {
  color: var(--erp-text-primary);
}
</style>
