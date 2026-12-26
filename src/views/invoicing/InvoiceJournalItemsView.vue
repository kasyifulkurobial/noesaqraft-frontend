<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { useRoute } from 'vue-router';
import DataTable, { type DataTableColumn } from '@/components/common/DataTable.vue';
import PageHeader from '@/components/common/PageHeader.vue';
import SearchField from '@/components/fragments/SearchField.vue';
import { useRecordTitle } from '@/composables/useRecordTitle';
import { useRequest } from '@/composables/useRequest';
import { invoicingApi } from '@/features/invoicing/api/invoicing.service';
import { useInvoicingNavigation } from '@/features/invoicing/composables/useInvoicingNavigation';
import { documentTitle, formatDate, formatIdr } from '@/features/invoicing/invoicing.meta';

const route = useRoute();
const nav = useInvoicingNavigation();

const doc = useRequest(() => invoicingApi.getInvoice(route.params.id as string));
watch(() => route.params.id, (id) => id && route.name === 'invoicing-invoice-journal-items' && doc.run(), { immediate: true });
const inv = computed(() => doc.data.value);
useRecordTitle(() => inv.value && `Journal items ${documentTitle(inv.value)}`);

const search = ref('');
const items = computed(() =>
  (inv.value?.journalEntries ?? []).flatMap((e) =>
    e.lines.map((l) => ({ ...l, date: e.date, entryNumber: e.entryNumber, note: e.reversalOfId ? 'Reversing entry' : e.isReversed ? 'Reversed' : '' })),
  ),
);
const rows = computed(() => {
  const term = search.value.trim().toLowerCase();
  return items.value.filter((l) => `${l.entryNumber} ${l.accountCode} ${l.accountName} ${l.partnerName ?? ''} ${l.label}`.toLowerCase().includes(term));
});
const sum = (key: 'debit' | 'credit') => formatIdr(rows.value.reduce((n, l) => n + Number(l[key]), 0));

const columns: DataTableColumn[] = [
  { key: 'date', label: 'Date', width: '120px' },
  { key: 'entryNumber', label: 'Journal entry', width: '190px' },
  { key: 'accountName', label: 'Account', minWidth: '240px' },
  { key: 'partnerName', label: 'Partner', minWidth: '180px' },
  { key: 'label', label: 'Label', minWidth: '200px' },
  { key: 'debit', label: 'Debit', width: '150px' },
  { key: 'credit', label: 'Credit', width: '150px' },
];
</script>

<template>
  <div class="wp-page pa-4 pa-md-6">
    <PageHeader title="Journal Items" :subtitle="inv ? `${documentTitle(inv)}, ${inv.partnerName}` : undefined" hide-pager>
      <template #actions><SearchField v-model="search" placeholder="Search account or label…" /></template>
    </PageHeader>

    <v-alert v-if="doc.error.value" type="error" variant="tonal" density="compact" class="mb-4">{{ doc.error.value }}</v-alert>

    <DataTable
      v-else
      :columns="columns"
      :rows="rows"
      :loading="doc.loading.value"
      :clickable-rows="false"
      hide-pagination
      empty-icon="mdi-book-open-page-variant-outline"
      :empty-title="items.length ? 'No journal items match' : 'No journal items yet'"
      :empty-description="items.length ? 'Try another account, partner or label.' : 'Post the document first. Drafts do not affect the general ledger.'"
    >
      <template #cell:date="{ item }">{{ formatDate(item.date) }}</template>
      <template #cell:entryNumber="{ item }">
        <v-btn variant="text" class="link-btn" @click="nav.openInvoice(inv!)">{{ item.entryNumber }}</v-btn>
        <span v-if="item.note" class="note">{{ item.note }}</span>
      </template>
      <template #cell:accountName="{ item }"><span class="wp-strong">{{ item.accountCode }}</span> {{ item.accountName }}</template>
      <template #cell:debit="{ item }"><span class="wp-num">{{ Number(item.debit) ? formatIdr(item.debit) : '' }}</span></template>
      <template #cell:credit="{ item }"><span class="wp-num">{{ Number(item.credit) ? formatIdr(item.credit) : '' }}</span></template>
      <template #footer>
        <tr>
          <td :colspan="5">Total</td>
          <td class="wp-num">{{ sum('debit') }}</td>
          <td class="wp-num">{{ sum('credit') }}</td>
        </tr>
      </template>
    </DataTable>
  </div>
</template>

<style scoped>
.note {
  display: block;
  margin-top: 2px;
  font-size: 12px;
  color: var(--erp-text-secondary);
}
</style>
