<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import type { InvoicingPartnerDto } from '@nusa-erp/core-manifest';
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
import ContactAvatar from '@/features/contacts/components/ContactAvatar.vue';
import DueDate from '@/features/invoicing/components/DueDate.vue';
import { invoicingApi, type PartnerQuery } from '@/features/invoicing/api/invoicing.service';
import { useInvoicingNavigation } from '@/features/invoicing/composables/useInvoicingNavigation';
import { formatIdr } from '@/features/invoicing/invoicing.meta';
import { useAuthStore } from '@/stores/auth';

/** Customers or vendors by what is still open: who to call or to pay next is one click away */
const props = defineProps<{ side: 'CUSTOMER' | 'VENDOR' }>();
const isCustomer = props.side === 'CUSTOMER';
const noun = isCustomer ? 'customer' : 'vendor';
const docNoun = isCustomer ? 'invoice' : 'bill';
const icon = isCustomer ? 'mdi-account-group-outline' : 'mdi-store-outline';

const auth = useAuthStore();
const nav = useInvoicingNavigation();
const { openContact } = useMasterDataNavigation();
const openTab = useTabNavigation('contacts');

const viewMode = ref<ViewMode>('list');
const filter = ref<'all' | 'DUE' | 'OVERDUE' | 'ARCHIVED'>('all');
const sortBy = ref<NonNullable<PartnerQuery['sortBy']>>('name');
const search = ref('');
const page = ref(1);
const limit = ref(20);

const query = computed<PartnerQuery>(() => ({
  ...(filter.value === 'DUE' || filter.value === 'OVERDUE' ? { balance: filter.value } : {}),
  ...(filter.value === 'ARCHIVED' ? { archived: 'true' } : {}),
  sortBy: sortBy.value,
  search: search.value.trim() || undefined,
  page: page.value,
  limit: limit.value,
}));
const list = useRequest(() => invoicingApi.getPartners(props.side, query.value));
const rows = computed(() => list.data.value?.items ?? []);
const total = computed(() => list.data.value?.total ?? 0);
watch([filter, sortBy, search, limit], () => (page.value = 1));
watch(query, () => list.run(), { immediate: true });

const filters: FilterOption[] = [
  { id: 'all', label: 'All' },
  { id: 'DUE', label: isCustomer ? 'To receive' : 'To pay' },
  { id: 'OVERDUE', label: 'Overdue' },
  { id: 'ARCHIVED', label: 'Archived' },
];
const sorts = [
  { value: 'name', title: 'Name' },
  { value: 'amountDue', title: 'Highest amount due' },
  { value: 'overdueAmount', title: 'Most overdue' },
];
const columns: DataTableColumn[] = [
  { key: 'name', label: isCustomer ? 'Customer' : 'Vendor', minWidth: '200px' },
  { key: 'email', label: 'Contact', width: '200px' },
  ...(isCustomer
    ? [
        { key: 'street', label: 'Address', width: '180px' },
        { key: 'taxIdNumber', label: 'Tax ID', width: '150px' },
        { key: 'salespersonName', label: 'Salesperson', width: '120px' },
      ]
    : [{ key: 'paymentTermName', label: 'Payment terms', width: '150px' }]),
  { key: 'openDocuments', label: `Open ${docNoun}s`, width: '115px' },
  { key: 'amountDue', label: 'Amount due', width: '160px' },
  { key: 'nextDueDate', label: 'Next due', width: '120px' },
];

const canBill = computed(() => auth.hasPermission('invoicing.create'));
const canPay = computed(() => auth.hasPermission('invoicing.payments.register'));
const canCreate = computed(() => auth.hasPermission('contacts.create'));
const hasActions = computed(() => canBill.value || canPay.value);
const owes = (v: InvoicingPartnerDto) => Number(v.amountDue) > 0;
const pay = (v: InvoicingPartnerDto) => nav.open(`/invoicing/payments/new?side=${props.side}&partnerId=${v.id}`, 'New payment', 'mdi-cash-plus', 'payment-new');
const bill = (v: InvoicingPartnerDto) => nav.newInvoice(isCustomer ? 'CUSTOMER_INVOICE' : 'VENDOR_BILL', v.id);
const create = () => openTab(`/contacts/new?category=${noun}`, `New ${noun}`, isCustomer ? 'mdi-account-plus-outline' : 'mdi-store-plus-outline', 'contact-new');
const payLabel = (v: InvoicingPartnerDto) => (isCustomer ? `Register a payment of ${v.name}` : `Pay ${v.name}`);
const placeOf = (v: InvoicingPartnerDto) => [v.city, v.province].filter(Boolean).join(', ');
</script>

<template>
  <div class="wp-page pa-4 pa-md-6">
    <PageHeader :title="isCustomer ? 'Customers' : 'Vendors'" :subtitle="isCustomer ? 'Who you sell to, and what they still owe you.' : 'Who you buy from, and what you still owe them.'">
      <template v-if="canCreate" #actions>
        <v-btn color="primary" elevation="0" class="text-none" prepend-icon="mdi-plus" @click="create">New {{ noun }}</v-btn>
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
      :empty-icon="icon"
      :empty-title="filter === 'all' && !search ? `No ${noun}s yet` : `No ${noun}s match`"
      :empty-description="isCustomer ? 'A customer is a contact you sell to. Its invoices start with its payment terms, delivery address and taxes.' : 'A vendor is a contact you buy from. Its bills start with its payment terms, bank account and taxes.'"
      :empty-action-label="canCreate && filter === 'all' && !search ? `New ${noun}` : undefined"
      @row-click="(v: InvoicingPartnerDto) => openContact(v.id, v.name)"
      @empty-action="create"
    >
      <template #cell:name="{ item }">
        <div class="who">
          <ContactAvatar :contact="item" :size="36" />
          <div>
            <span class="wp-code">{{ item.name }}</span>
            <span class="sub">{{ [item.internalReference, isCustomer ? null : item.city, item.isPkp ? 'PKP' : null].filter(Boolean).join(' · ') }}</span>
            <span v-if="item.tags.length" class="tags"><span v-for="t in item.tags" :key="t.id" class="tag">{{ t.name }}</span></span>
          </div>
        </div>
      </template>
      <template #cell:email="{ item }">
        <span v-if="item.email" class="ellipsis">{{ item.email }}</span>
        <span class="sub">{{ item.phone ?? (item.email ? '' : '—') }}</span>
      </template>
      <template #cell:street="{ item }">
        <span v-if="item.street" class="ellipsis" :title="item.street">{{ item.street }}</span>
        <span class="sub">{{ placeOf(item) || (item.street ? '' : '—') }}</span>
      </template>
      <template #cell:taxIdNumber="{ item }"><span class="wp-num">{{ item.taxIdNumber ?? '—' }}</span></template>
      <template #cell:salespersonName="{ item }">{{ item.salespersonName ?? '—' }}</template>
      <template #cell:paymentTermName="{ item }">{{ item.paymentTermName ?? '—' }}</template>
      <template #cell:amountDue="{ item }">
        <span class="wp-num wp-strong">{{ formatIdr(item.amountDue) }}</span>
        <span v-if="Number(item.overdueAmount) > 0" class="sub overdue">{{ formatIdr(item.overdueAmount) }} overdue</span>
      </template>
      <template #cell:nextDueDate="{ item }"><DueDate :date="item.nextDueDate" open /></template>
      <template v-if="hasActions" #actions="{ item }">
        <v-btn v-if="canPay && owes(item)" icon="mdi-cash-fast" variant="text" size="small" :title="payLabel(item)" :aria-label="payLabel(item)" @click.stop="pay(item)" />
        <v-btn v-if="canBill && item.isActive" icon="mdi-file-document-plus-outline" variant="text" size="small" :title="`New ${docNoun} of ${item.name}`" :aria-label="`New ${docNoun} of ${item.name}`" @click.stop="bill(item)" />
      </template>
    </DataTable>

    <template v-else>
      <LoadingState v-if="list.loading.value && !rows.length" :rows="3" :columns="4" />
      <EmptyState v-else-if="!total" :icon="icon" :title="`No ${noun}s match`" description="Change the filter or the search." />
      <div v-else class="wp-card-grid">
        <div v-for="v in rows" :key="v.id" class="wp-record is-clickable" @click="openContact(v.id, v.name)">
          <div class="wp-record-top">
            <ContactAvatar :contact="v" :size="44" />
            <span class="wp-muted">{{ [v.internalReference, v.city].filter(Boolean).join(' · ') }}</span>
          </div>
          <a :href="`/contacts/${v.id}`" class="wp-record-title link" :title="v.name" @click.prevent.stop="openContact(v.id, v.name)">{{ v.name }}</a>
          <div v-if="v.email || v.phone" class="wp-record-meta ellipsis mb-1">{{ [v.email, v.phone].filter(Boolean).join(' · ') }}</div>
          <div class="wp-record-meta">{{ v.openDocuments ? `${v.openDocuments} open ${docNoun}${v.openDocuments === 1 ? '' : 's'}` : isCustomer ? 'Nothing open' : 'Nothing to pay' }}</div>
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

.who {
  display: flex;
  align-items: center;
  gap: 10px;
}

.sub {
  display: block;
  font-size: 12px;
  color: var(--erp-text-secondary);
}

.tags {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
  margin-top: 2px;
}

.tag {
  padding: 1px 6px;
  border-radius: var(--erp-radius-sm);
  background-color: var(--erp-primary-soft);
  font-size: 11px;
  font-weight: 500;
  color: var(--erp-primary-active);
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
