<script setup lang="ts">
import { onBeforeUnmount, ref, watch } from 'vue';
import type { InvoiceDetailDto } from '@nusa-erp/core-manifest';
import { purchaseApiService } from '@/features/purchase/api/purchase.service';
import { useAuthStore } from '@/stores/auth';
import { useModuleRegistryStore } from '@/stores/moduleRegistry';
import { invoicingApi } from '../api/invoicing.service';
import { DOCUMENT_META, formatDate, formatIdr } from '../invoicing.meta';

/** Fills a new bill or refund from an earlier document of the vendor, or from a purchase order that waits for its bill */
const props = defineProps<{ partnerId: string | null; refund: boolean; excludeId?: string; orders: boolean }>();
const emit = defineEmits<{ copy: [document: InvoiceDetailDto]; bill: [invoice: { id: string; documentNumber: string | null }]; error: [message: string] }>();

interface Item {
  value: string;
  title: string;
  subtitle: string;
}

const auth = useAuthStore();
const registry = useModuleRegistryStore();
const items = ref<Item[]>([]);
const chosen = ref<string | null>(null);
const search = ref('');
const loading = ref(false);
const loaded = ref(false);

let run = 0;
async function find() {
  const mine = ++run;
  loading.value = true;
  const text = search.value.trim() || undefined;
  const partnerId = props.partnerId ?? undefined;
  const documents = (documentType: 'VENDOR_BILL' | 'VENDOR_CREDIT_NOTE') => invoicingApi.getInvoices({ documentType, partnerId, search: text, limit: 15 }).then((r) => r.items, () => []);
  const withOrders = props.orders && !props.refund && registry.isModuleInstalled('purchase') && auth.hasPermission('purchase.read') && auth.hasPermission('invoicing.create');
  const [orders, bills, refunds] = await Promise.all([
    withOrders ? purchaseApiService.getOrders({ invoiceStatus: 'TO_INVOICE', vendorId: partnerId, search: text, limit: 10 }).then((r) => r.items, () => []) : [],
    documents('VENDOR_BILL'),
    props.refund ? documents('VENDOR_CREDIT_NOTE') : [],
  ]);
  if (mine !== run) return;
  items.value = [
    ...orders.map((o) => ({ value: `order:${o.id}`, title: `${o.documentNumber} · ${o.vendorName}`, subtitle: `Purchase order to bill, ${formatIdr(o.totalAmount)}` })),
    ...[...refunds, ...bills]
      .filter((d) => d.id !== props.excludeId && d.status !== 'CANCELLED')
      .map((d) => ({ value: `copy:${d.id}`, title: [d.documentNumber ?? 'Draft', d.vendorReference, d.partnerName].filter(Boolean).join(' · '), subtitle: `${DOCUMENT_META[d.documentType].label} of ${formatDate(d.invoiceDate)}, ${formatIdr(d.totalAmount)}` })),
  ];
  loading.value = false;
  loaded.value = true;
}

let timer: ReturnType<typeof setTimeout> | undefined;
watch([search, () => props.partnerId], () => {
  if (!loaded.value) return;
  clearTimeout(timer);
  timer = setTimeout(find, 300);
});
onBeforeUnmount(() => clearTimeout(timer));

async function pick(value: string | null) {
  if (!value) return;
  loading.value = true;
  try {
    const [kind, id] = value.split(':') as [string, string];
    if (kind === 'order') emit('bill', (await invoicingApi.billPurchaseOrder(id, { requestKey: crypto.randomUUID() })).invoice);
    else emit('copy', await invoicingApi.getInvoice(id));
  } catch (err) {
    emit('error', err instanceof Error ? err.message : 'The document could not be read');
  } finally {
    loading.value = false;
    chosen.value = null;
    search.value = '';
  }
}
</script>

<template>
  <v-autocomplete
    v-model="chosen"
    v-model:search="search"
    :items="items"
    :loading="loading"
    no-filter
    label="Auto-complete"
    placeholder="Select an old purchase document"
    persistent-placeholder
    :no-data-text="loading ? 'Searching…' : 'No earlier document found'"
    density="comfortable"
    variant="outlined"
    hide-details
    @focus="loaded || find()"
    @update:model-value="pick"
  >
    <template #item="{ props: row, item }"><v-list-item v-bind="row" :subtitle="(item.raw as Item).subtitle" /></template>
  </v-autocomplete>
</template>
