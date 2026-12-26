<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import type { PaymentProviderDto, PaymentProviderState } from '@nusa-erp/core-manifest';
import { paymentApi } from '@/features/payment/payment.service';
import { STATE_TONES, initialsOf, isGateway, useProviderListPath } from '@/features/payment/provider.meta';
import { COUNTRIES } from '@/lib/geo';
import ViewSwitcher, { type ViewMode } from '@/components/common/ViewSwitcher.vue';
import PaginationControl from '@/components/fragments/PaginationControl.vue';
import ToneChip from '@/components/common/ToneChip.vue';
import EmptyState from '@/components/common/EmptyState.vue';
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

const auth = useAuthStore();
const openRoute = useRouteTab();
const canManage = computed(() => auth.hasPermission('sales.manage') || auth.hasPermission('invoicing.manage'));
const listPath = useProviderListPath();
const currentViewMode = ref<ViewMode>('grid');

const list = useRequest(() => paymentApi.getPaymentProviders());
onMounted(() => list.run());

const preset = ref('all');
const filterOptions: FilterOption[] = [
  { id: 'all', label: 'All' },
  { id: 'ENABLED', label: 'Enabled' },
  { id: 'TEST', label: 'Test Mode' },
  { id: 'DISABLED', label: 'Disabled' },
];
const search = ref('');
const selected = ref<string[]>([]);
const bulk = useListBulkActions();

const filtered = computed(() => {
  const q = search.value.trim().toLowerCase();
  return (list.data.value ?? []).filter((p) => {
    if (preset.value !== 'all' && p.state !== preset.value) return false;
    return (
      !q ||
      p.name.toLowerCase().includes(q) ||
      p.code.toLowerCase().includes(q) ||
      (p.companyName ?? '').toLowerCase().includes(q)
    );
  });
});
const { page, limit, rows, total } = useClientPage(filtered);
const selectedRows = computed(() => (list.data.value ?? []).filter((p) => selected.value.includes(p.id)));

const columns: DataTableColumn[] = [
  { key: 'name', label: 'Name' },
  { key: 'state', label: 'State', width: '160px' },
  { key: 'countryCodes', label: 'Countries', width: '260px' },
  { key: 'companyName', label: 'Company', width: '260px' },
];

const providerPath = (p: PaymentProviderDto) => `${listPath.value}/${p.id}`;
const openProvider = (p: PaymentProviderDto) => openRoute(providerPath(p), p.name);
const countriesOf = (p: PaymentProviderDto) => p.countryCodes.map((code) => COUNTRIES.find((c) => c.code === code)?.name ?? code).join(', ');

const switching = ref<string | null>(null);
const switchError = ref<string | null>(null);
/** Odoo's Activate button, for the providers that work without a gateway */
async function toggle(p: PaymentProviderDto) {
  switching.value = p.id;
  switchError.value = null;
  try {
    await paymentApi.updatePaymentProvider(p.id, { state: p.state === 'DISABLED' ? 'ENABLED' : 'DISABLED' });
    const shown = page.value;
    await list.run();
    page.value = shown;
  } catch (err) {
    switchError.value = err instanceof Error ? err.message : 'The provider could not be changed';
  } finally {
    switching.value = null;
  }
}

function exportSelected() {
  exportRowsToCsv(
    'payment-providers.csv',
    [
      { label: 'Provider', value: (p) => p.name },
      { label: 'Code', value: (p) => p.code },
      { label: 'State', value: (p) => p.state },
      { label: 'Published', value: (p) => (p.isPublished ? 'Yes' : 'No') },
      { label: 'Company', value: (p) => p.companyName || 'All companies' },
    ],
    selectedRows.value,
  );
}

async function bulkDuplicate() {
  await bulk.run(
    selectedRows.value,
    'Duplicated',
    (p) => p.name,
    (p) =>
      paymentApi.createPaymentProvider({
        name: `${p.name} (Copy)`,
        code: p.code,
        state: 'DISABLED',
        isPublished: false,
        companyId: p.companyId,
        sequence: p.sequence,
        allowTokenization: p.allowTokenization,
        captureManually: p.captureManually,
        allowExpressCheckout: p.allowExpressCheckout,
        maximumAmount: p.maximumAmount,
        countryCodes: p.countryCodes,
        currencyCodes: p.currencyCodes,
        credentials: p.credentials,
        preMsg: p.preMsg,
        pendingMsg: p.pendingMsg,
        authMsg: p.authMsg,
        doneMsg: p.doneMsg,
        cancelMsg: p.cancelMsg,
        communication: p.communication,
        paymentMethodIds: p.paymentMethodIds,
      }),
  );
  selected.value = [];
  await list.run();
}

async function bulkDisable() {
  await bulk.run(
    selectedRows.value,
    'Disabled',
    (p) => p.name,
    (p) => paymentApi.updatePaymentProvider(p.id, { state: 'DISABLED' }),
  );
  selected.value = [];
  await list.run();
}

async function bulkEnable() {
  await bulk.run(
    selectedRows.value,
    'Enabled',
    (p) => p.name,
    (p) => paymentApi.updatePaymentProvider(p.id, { state: 'ENABLED' }),
  );
  selected.value = [];
  await list.run();
}

async function bulkDelete() {
  await bulk.run(
    selectedRows.value,
    'Deleted',
    (p) => p.name,
    (p) => paymentApi.deletePaymentProvider(p.id),
  );
  bulk.deleteDialogOpen.value = false;
  selected.value = [];
  await list.run();
}
</script>

<template>
  <div class="wp-page wp-list-page pa-4 pa-md-6">
    <PageHeader title="Payment Providers" subtitle="Manual payment instructions and online payment gateways. Online gateways can be set up but are not connected yet.">
      <template #actions>
        <v-btn v-if="canManage" color="primary" variant="flat" class="text-none" prepend-icon="mdi-plus" @click="openRoute(`${listPath}/new`)">New payment provider</v-btn>
      </template>
    </PageHeader>

    <FilterToolbar v-model="preset" :options="filterOptions" class="mb-4">
      <template #append>
        <SearchField v-model="search" placeholder="Search provider name or code…" :loading="list.loading.value" />
        <ViewSwitcher v-model="currentViewMode" :available-views="['grid', 'list']" />
      </template>
    </FilterToolbar>

    <v-alert v-if="list.error.value || switchError" type="error" variant="tonal" density="compact" class="mb-4">{{ list.error.value || switchError }}</v-alert>

    <template v-if="currentViewMode === 'list'">
      <BulkSelectionBar
        v-model:delete-open="bulk.deleteDialogOpen.value"
        :selected-count="selected.length"
        :busy="bulk.busy.value"
        :result="bulk.result.value"
        :can-duplicate="canManage"
        :can-archive="canManage && selectedRows.some((p) => p.state !== 'DISABLED')"
        :can-unarchive="canManage && selectedRows.some((p) => p.state === 'DISABLED')"
        :can-delete="canManage"
        @export="exportSelected"
        @duplicate="bulkDuplicate"
        @archive="bulkDisable"
        @unarchive="bulkEnable"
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
        empty-icon="mdi-credit-card-settings-outline"
        empty-title="No payment providers"
        empty-description="Nothing matches the filter or search."
        @row-click="openProvider"
      >
        <template #cell:name="{ item }"><a :href="providerPath(item)" class="link" @click.prevent.stop="openProvider(item)">{{ item.name }}</a></template>
        <template #cell:state="{ item }"><ToneChip :tone="STATE_TONES[item.state as PaymentProviderState]" /></template>
        <template #cell:countryCodes="{ item }">{{ countriesOf(item) }}</template>
        <template #cell:companyName="{ item }">{{ item.companyName || 'All companies' }}</template>
      </DataTable>
    </template>

    <template v-else>
      <EmptyState v-if="!list.loading.value && !total" icon="mdi-credit-card-settings-outline" title="No payment providers" description="Nothing matches the filter or search." />
      <div class="providers">
        <article v-for="p in rows" :key="p.id" class="provider">
          <span class="logo" aria-hidden="true">{{ initialsOf(p) }}</span>
          <div class="body">
            <a :href="providerPath(p)" class="name link" :title="p.name" @click.prevent="openProvider(p)">{{ p.name }}</a>
            <span class="wp-muted company">{{ p.companyName || 'All companies' }}</span>
            <div class="chips">
              <ToneChip :tone="STATE_TONES[p.state]" />
              <span v-if="isGateway(p.code)" class="wp-muted text-caption">Not connected</span>
            </div>
            <div v-if="canManage" class="action">
              <v-btn v-if="isGateway(p.code)" variant="tonal" size="small" class="text-none" :aria-label="`Set up ${p.name}`" @click="openProvider(p)">Set up</v-btn>
              <v-btn
                v-else
                :variant="p.state === 'DISABLED' ? 'flat' : 'tonal'"
                :color="p.state === 'DISABLED' ? 'primary' : undefined"
                size="small"
                class="text-none"
                :loading="switching === p.id"
                :aria-label="`${p.state === 'DISABLED' ? 'Activate' : 'Disable'} ${p.name}`"
                @click="toggle(p)"
              >
                {{ p.state === 'DISABLED' ? 'Activate' : 'Disable' }}
              </v-btn>
            </div>
          </div>
        </article>
      </div>
      <PaginationControl v-if="total" class="mt-4" :total="total" :page="page" :limit="limit" @update:page="page = $event" @update:limit="limit = $event" />
    </template>
  </div>
</template>

<style scoped>
.providers {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(250px, 1fr));
  gap: 12px;
}
.provider {
  display: flex;
  gap: 12px;
  padding: 12px;
  background: var(--erp-surface);
  border: 1px solid var(--erp-border);
  border-radius: var(--erp-radius-md);
}
.logo {
  flex: 0 0 56px;
  height: 56px;
  display: grid;
  place-items: center;
  font-size: 18px;
  font-weight: 700;
  color: var(--erp-link);
  background: var(--erp-surface-raised);
  border-radius: var(--erp-radius-md);
}
.body {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.name,
.company {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.name {
  font-weight: 600;
}
.company {
  font-size: 12px;
}
.chips {
  display: flex;
  align-items: center;
  gap: 8px;
}
.action {
  margin-top: auto;
  display: flex;
  justify-content: flex-end;
}
</style>
