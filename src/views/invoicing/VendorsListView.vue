<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import type { VendorListItemDto } from '@nusa-erp/core-manifest';
import DataTable, { type DataTableColumn } from '@/components/common/DataTable.vue';
import EmptyState from '@/components/common/EmptyState.vue';
import LoadingState from '@/components/common/LoadingState.vue';
import PageHeader from '@/components/common/PageHeader.vue';
import ViewSwitcher, { type ViewMode } from '@/components/common/ViewSwitcher.vue';
import FilterToolbar, { type FilterOption } from '@/components/fragments/FilterToolbar.vue';
import PaginationControl from '@/components/fragments/PaginationControl.vue';
import SearchField from '@/components/fragments/SearchField.vue';
import { useMasterDataNavigation } from '@/composables/useMasterDataNavigation';
import { useRequest } from '@/composables/useRequest';
import { useTabNavigation } from '@/composables/useTabNavigation';
import DueDate from '@/features/invoicing/components/DueDate.vue';
import { invoicingApi, type VendorQuery } from '@/features/invoicing/api/invoicing.service';
import { useInvoicingNavigation } from '@/features/invoicing/composables/useInvoicingNavigation';
import { formatIdr } from '@/features/invoicing/invoicing.meta';
import { useAuthStore } from '@/stores/auth';

/** Vendors by what is owed to them: who to pay next is one click away */
const auth = useAuthStore();
const nav = useInvoicingNavigation();
const { openContact } = useMasterDataNavigation();
const openTab = useTabNavigation('contacts');

const viewMode = ref<ViewMode>('list');
const filter = ref<'all' | 'DUE' | 'OVERDUE' | 'ARCHIVED'>('all');
const sortBy = ref<NonNullable<VendorQuery['sortBy']>>('name');
const search = ref('');
const page = ref(1);
const limit = ref(20);

const query = computed<VendorQuery>(() => ({
  ...(filter.value === 'DUE' || filter.value === 'OVERDUE' ? { balance: filter.value } : {}),
  ...(filter.value === 'ARCHIVED' ? { archived: 'true' } : {}),
  sortBy: sortBy.value,
  search: search.value.trim() || undefined,
  page: page.value,
  limit: limit.value,
}));
const list = useRequest(() => invoicingApi.getVendors(query.value));
const rows = computed(() => list.data.value?.items ?? []);
const total = computed(() => list.data.value?.total ?? 0);
watch([filter, sortBy, search, limit], () => (page.value = 1));
watch(query, () => list.run(), { immediate: true });

const filters: FilterOption[] = [
  { id: 'all', label: 'All' },
  { id: 'DUE', label: 'To pay' },
  { id: 'OVERDUE', label: 'Overdue' },
  { id: 'ARCHIVED', label: 'Archived' },
];
const sorts = [
  { value: 'name', title: 'Name' },
  { value: 'amountDue', title: 'Highest amount due' },
  { value: 'overdueAmount', title: 'Most overdue' },
];
const columns: DataTableColumn[] = [
  { key: 'name', label: 'Vendor', minWidth: '220px' },
  { key: 'email', label: 'Contact', width: '210px' },
  { key: 'paymentTermName', label: 'Payment terms', width: '150px' },
  { key: 'openBills', label: 'Open bills', width: '110px' },
  { key: 'amountDue', label: 'Amount due', width: '160px' },
  { key: 'nextDueDate', label: 'Next due', width: '150px' },
];

const canBill = computed(() => auth.hasPermission('invoicing.create'));
const canPay = computed(() => auth.hasPermission('invoicing.payments.register'));
const canCreate = computed(() => auth.hasPermission('contacts.create'));
const hasActions = computed(() => canBill.value || canPay.value);
const owes = (v: VendorListItemDto) => Number(v.amountDue) > 0;
const pay = (v: VendorListItemDto) => nav.open(`/invoicing/payments/new?side=VENDOR&partnerId=${v.id}`, 'New payment', 'mdi-cash-plus', 'payment-new');
const newVendor = () => openTab('/contacts/new?category=vendor', 'New vendor', 'mdi-store-plus-outline', 'contact-new');
</script>

<template>
  <div class="wp-page pa-4 pa-md-6">
    <PageHeader title="Vendors" subtitle="Who you buy from, and what you still owe them.">
      <template v-if="canCreate" #actions>
        <v-btn color="primary" elevation="0" class="text-none" prepend-icon="mdi-plus" @click="newVendor">New vendor</v-btn>
      </template>
    </PageHeader>

    <FilterToolbar v-model="filter" :options="filters" class="mb-4">
      <template #append>
        <v-select v-model="sortBy" :items="sorts" aria-label="Sort by" prepend-inner-icon="mdi-sort" variant="outlined" density="compact" hide-details class="sort" />
        <SearchField v-model="search" placeholder="Search name, reference, email or tax number…" />
        <ViewSwitcher v-model="viewMode" :available-views="['list', 'grid']" />
      </template>
    </FilterToolbar>

    <v-alert v-if="list.error.value" type="error" variant="tonal" density="compact" class="mb-4">{{ list.error.value }}</v-alert>

    <DataTable
      v-if="viewMode === 'list'"
      v-model:page="page"
      v-model:limit="limit"
      :columns="columns"
      :rows="rows"
      :loading="list.loading.value"
      :total="total"
      empty-icon="mdi-store-outline"
      :empty-title="filter === 'all' && !search ? 'No vendors yet' : 'No vendors match'"
      empty-description="A vendor is a contact you buy from. Its bills start with its payment terms, bank account and taxes."
      :empty-action-label="canCreate && filter === 'all' && !search ? 'New vendor' : undefined"
      @row-click="(v: VendorListItemDto) => openContact(v.id, v.name)"
      @empty-action="newVendor"
    >
      <template #cell:name="{ item }">
        <span class="wp-code">{{ item.name }}</span>
        <span class="sub">{{ [item.internalReference, item.city, item.isPkp ? 'PKP' : null].filter(Boolean).join(' · ') }}</span>
      </template>
      <template #cell:email="{ item }">
        <span v-if="item.email" class="ellipsis">{{ item.email }}</span>
        <span class="sub">{{ item.phone ?? (item.email ? '' : '—') }}</span>
      </template>
      <template #cell:paymentTermName="{ item }">{{ item.paymentTermName ?? '—' }}</template>
      <template #cell:amountDue="{ item }">
        <span class="wp-num wp-strong">{{ formatIdr(item.amountDue) }}</span>
        <span v-if="Number(item.overdueAmount) > 0" class="sub overdue">{{ formatIdr(item.overdueAmount) }} overdue</span>
      </template>
      <template #cell:nextDueDate="{ item }"><DueDate :date="item.nextDueDate" open /></template>
      <template v-if="hasActions" #actions="{ item }">
        <v-btn v-if="canPay && owes(item)" icon="mdi-cash-fast" variant="text" size="small" :title="`Pay ${item.name}`" :aria-label="`Pay ${item.name}`" @click.stop="pay(item)" />
        <v-btn v-if="canBill && item.isActive" icon="mdi-file-document-plus-outline" variant="text" size="small" :title="`New bill of ${item.name}`" :aria-label="`New bill of ${item.name}`" @click.stop="nav.newInvoice('VENDOR_BILL', item.id)" />
      </template>
    </DataTable>

    <template v-else>
      <LoadingState v-if="list.loading.value && !rows.length" :rows="3" :columns="4" />
      <EmptyState v-else-if="!total" icon="mdi-store-outline" title="No vendors match" description="Change the filter or the search." />
      <div v-else class="wp-card-grid">
        <div v-for="v in rows" :key="v.id" class="wp-record is-clickable" @click="openContact(v.id, v.name)">
          <div class="wp-record-top">
            <v-icon :icon="v.type === 'PERSON' ? 'mdi-account-outline' : 'mdi-domain'" size="22" />
            <span class="wp-muted">{{ [v.internalReference, v.city].filter(Boolean).join(' · ') }}</span>
          </div>
          <a :href="`/contacts/${v.id}`" class="wp-record-title link" :title="v.name" @click.prevent.stop="openContact(v.id, v.name)">{{ v.name }}</a>
          <div class="wp-record-meta">{{ v.openBills ? `${v.openBills} open bill${v.openBills === 1 ? '' : 's'}` : 'Nothing to pay' }}</div>
          <div class="wp-record-foot">
            <span class="wp-num wp-strong">{{ formatIdr(v.amountDue) }}</span>
            <span v-if="Number(v.overdueAmount) > 0" class="overdue">{{ formatIdr(v.overdueAmount) }} overdue</span>
          </div>
        </div>
      </div>
      <PaginationControl v-if="total > 0" class="mt-4" :total="total" :page="page" :limit="limit" @update:page="page = $event" @update:limit="limit = $event" />
    </template>
  </div>
</template>

<style scoped>
.sort {
  width: 210px;
}

.sub {
  display: block;
  font-size: 12px;
  color: var(--erp-text-secondary);
}

.ellipsis {
  display: block;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.overdue {
  font-size: 12px;
  font-weight: 600;
  color: var(--erp-status-error);
}
</style>
