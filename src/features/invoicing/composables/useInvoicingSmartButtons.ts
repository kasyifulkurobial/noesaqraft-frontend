import { computed, ref, watch, type Ref } from 'vue';
import type { ContactInvoicingSummaryDto, OrderInvoicingSummaryDto } from '@nusa-erp/core-manifest';
import type { SmartButtonItem } from '@/components/common/RecordSmartButtons.vue';
import { useAuthStore } from '@/stores/auth';
import { useModuleRegistryStore } from '@/stores/moduleRegistry';
import { invoicingApi } from '../api/invoicing.service';
import { formatIdr } from '../invoicing.meta';
import { useInvoicingNavigation } from './useInvoicingNavigation';

function useInvoicingAvailable() {
  const auth = useAuthStore();
  const registry = useModuleRegistryStore();
  return computed(() => registry.isModuleInstalled('invoicing') && auth.hasPermission('invoicing.read'));
}

/** Invoices / Down Payments (Sales Order) or Vendor Bills (Purchase Order) with real counts. */
export function useOrderInvoiceButtons(kind: 'sales' | 'purchase', orderId: Ref<string | undefined>, orderStatus: Ref<string | undefined>) {
  const auth = useAuthStore();
  const available = useInvoicingAvailable();
  const nav = useInvoicingNavigation();
  const summary = ref<OrderInvoicingSummaryDto | null>(null);
  const loading = ref(false);

  async function refresh() {
    if (!available.value || !orderId.value) return;
    loading.value = true;
    try {
      summary.value = kind === 'sales' ? await invoicingApi.getSalesOrderSummary(orderId.value) : await invoicingApi.getPurchaseOrderSummary(orderId.value);
    } catch {
      summary.value = null;
    } finally {
      loading.value = false;
    }
  }
  watch([orderId, orderStatus, available], refresh, { immediate: true });

  const listPath = kind === 'sales' ? '/invoicing/customer-invoices' : '/invoicing/vendor-bills';
  const linkKey = kind === 'sales' ? 'salesOrderId' : 'purchaseOrderId';

  function openList(extra = '', title: string) {
    const query = `${linkKey}=${orderId.value}${extra}`;
    nav.open(`${listPath}?${query}`, title, 'mdi-receipt-text-outline', kind === 'sales' ? 'customer-invoices' : 'vendor-bills', query);
  }

  const buttons = computed<SmartButtonItem[]>(() => {
    if (!available.value || !orderId.value) return [];
    const s = summary.value;
    const live = (list: OrderInvoicingSummaryDto['invoices']) => list.filter((d) => d.status !== 'CANCELLED');
    const items: SmartButtonItem[] = [
      {
        id: `${kind}-invoices-${orderId.value}`,
        icon: kind === 'sales' ? 'mdi-receipt-text-outline' : 'mdi-file-document-arrow-right-outline',
        label: kind === 'sales' ? 'Invoices' : 'Vendor Bills',
        count: s ? live(s.invoices).length : null,
        loading: loading.value,
        module: 'invoicing',
        permission: 'invoicing.read',
        onClick: () => {
          const docs = s ? live(s.invoices) : [];
          if (docs.length === 1) nav.openInvoice(docs[0]!);
          else openList('', kind === 'sales' ? 'Invoices' : 'Vendor Bills');
        },
      },
    ];
    if (kind === 'sales') {
      items.push({
        id: `sales-dp-${orderId.value}`,
        icon: 'mdi-cash-fast',
        label: s && Number(s.downPaymentUndeducted) > 0 ? `Down Payments (${formatIdr(s.downPaymentUndeducted)} not deducted)` : 'Down Payments',
        count: s ? live(s.downPayments).length : null,
        loading: loading.value,
        module: 'invoicing',
        permission: 'invoicing.read',
        onClick: () => {
          const docs = s ? live(s.downPayments) : [];
          if (docs.length === 1) nav.openInvoice(docs[0]!);
          else openList('&downPayment=true', 'Down Payments');
        },
      });
    }
    return items;
  });

  const canInvoice = computed(() => available.value && orderStatus.value === 'CONFIRMED' && auth.hasPermission('invoicing.create'));

  return { buttons, canInvoice, refresh, summary };
}

/** Customer Invoices / Vendor Bills / Payments on the Contact detail page. */
export function useContactInvoiceButtons(contactId: Ref<string | undefined>, flags: Ref<{ isCustomer: boolean; isVendor: boolean } | null>) {
  const auth = useAuthStore();
  const available = useInvoicingAvailable();
  const nav = useInvoicingNavigation();
  const summary = ref<ContactInvoicingSummaryDto | null>(null);

  watch(
    [contactId, available],
    async () => {
      summary.value = null;
      if (!available.value || !contactId.value) return;
      try {
        summary.value = await invoicingApi.getContactSummary(contactId.value);
      } catch {
        summary.value = null;
      }
    },
    { immediate: true },
  );

  const buttons = computed<SmartButtonItem[]>(() => {
    if (!available.value || !contactId.value || !flags.value) return [];
    const s = summary.value;
    const id = contactId.value;
    const items: SmartButtonItem[] = [];
    const openInvoices = (extra = '') =>
      nav.open(`/invoicing/customer-invoices?partnerId=${id}${extra}`, 'Customer Invoices', 'mdi-receipt-text-outline', 'customer-invoices', `partnerId=${id}${extra}`);
    const openBills = (extra = '') =>
      nav.open(`/invoicing/vendor-bills?partnerId=${id}${extra}`, 'Vendor Bills', 'mdi-file-document-arrow-right-outline', 'vendor-bills', `partnerId=${id}${extra}`);
    // What was invoiced, the bills and the balance are always there, also when nothing happened yet
    const hasDraftsOnly = Boolean(s && s.customerInvoices > 0 && Number(s.totalInvoiced) === 0);
    items.push({
      id: `contact-inv-${id}`,
      icon: 'mdi-receipt-text-outline',
      label: hasDraftsOnly ? 'Invoices' : 'Invoiced',
      count: s ? (hasDraftsOnly ? s.customerInvoices : formatIdr(s.totalInvoiced)) : null,
      module: 'invoicing',
      permission: 'invoicing.read',
      onClick: () => openInvoices(),
    });
    items.push({
      id: `contact-bills-${id}`,
      icon: 'mdi-file-document-arrow-right-outline',
      label: 'Vendor Bills',
      count: s?.vendorBills ?? null,
      alwaysShow: flags.value.isVendor,
      module: 'invoicing',
      permission: 'invoicing.read',
      onClick: () => openBills(),
    });
    for (const [key, label, due, always, open] of [
      ['due', 'Due', s?.receivableDue, flags.value.isCustomer, openInvoices],
      ['to-pay', 'To pay', s?.payableDue, flags.value.isVendor, openBills],
    ] as const) {
      if (due === undefined || (!always && Number(due) === 0)) continue;
      items.push({ id: `contact-${key}-${id}`, icon: 'mdi-clock-alert-outline', label, count: formatIdr(due), module: 'invoicing', permission: 'invoicing.read', onClick: () => open('&due=OPEN') });
    }
    if (auth.hasPermission('invoicing.payments.read')) {
      items.push({
        id: `contact-pay-${id}`,
        icon: 'mdi-cash-multiple',
        label: s && Number(s.customerCredit) + Number(s.vendorCredit) > 0 ? `Payments (${formatIdr(Number(s.customerCredit) + Number(s.vendorCredit))} open credit)` : 'Payments',
        count: s?.payments ?? null,
        module: 'invoicing',
        permission: 'invoicing.payments.read',
        onClick: () => nav.open(`/invoicing/payments?partnerId=${id}`, 'Payments', 'mdi-cash-multiple', 'payments', `partnerId=${id}`),
      });
    }
    return items;
  });
  return { buttons, summary };
}
