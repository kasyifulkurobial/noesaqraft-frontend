<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import type { AllocationDto, InvoiceDetailDto } from '@nusa-erp/core-manifest';
import AppDatePicker from '@/components/common/AppDatePicker.vue';
import ConfirmDialog from '@/components/common/ConfirmDialog.vue';
import EmptyState from '@/components/common/EmptyState.vue';
import LoadingState from '@/components/common/LoadingState.vue';
import RecordHeader, { type RecordAction, type RecordStep } from '@/components/common/RecordHeader.vue';
import type { SmartButtonItem } from '@/components/common/RecordSmartButtons.vue';
import { useAuthStore } from '@/stores/auth';
import { useWorkspaceStore } from '@/stores/workspace';
import { useTabBack } from '@/composables/useTabNavigation';
import RecordChatter from '@/components/common/RecordChatter.vue';
import DocumentPreview from '@/features/invoicing/components/DocumentPreview.vue';
import EfakturPanel from '@/features/invoicing/components/EfakturPanel.vue';
import RegisterPaymentDialog from '@/features/invoicing/components/RegisterPaymentDialog.vue';
import OutstandingCreditsPanel from '@/features/invoicing/components/OutstandingCreditsPanel.vue';
import DocumentJournalSelect from '@/features/invoicing/components/DocumentJournalSelect.vue';
import SendInvoiceDialog from '@/features/invoicing/components/SendInvoiceDialog.vue';
import { invoicingApi } from '@/features/invoicing/api/invoicing.service';
import { useBillDocument } from '@/features/invoicing/composables/useBillDocument';
import { useInvoicingNavigation } from '@/features/invoicing/composables/useInvoicingNavigation';
import { useMasterDataNavigation } from '@/composables/useMasterDataNavigation';
import { useOrderStockButtons } from '@/features/inventory/composables/useInventorySmartButtons';
import { useBillMatchButtons } from '@/features/accounting/composables/useAccountingSmartButtons';
import { useBillLandedCosts } from '@/features/inventory/composables/useBillLandedCosts';
import { documentFileError, pickDocumentFile, takePendingUpload } from '@/features/invoicing/pending-upload';
import {
  AUTO_POST_OPTIONS,
  DOCUMENT_META,
  PAYMENT_STATE_META,
  WITHHOLDING_STATUS_META,
  WITHHOLDING_TYPE_LABELS,
  documentTitle,
  formatDate,
  formatIdr,
  isOverdue,
  titleOf,
} from '@/features/invoicing/invoicing.meta';
import { todayIso } from '@/lib/date';

const route = useRoute();
const router = useRouter();
const tabBack = useTabBack();
const auth = useAuthStore();
const workspace = useWorkspaceStore();
const nav = useInvoicingNavigation();
const { openContact, openProduct } = useMasterDataNavigation();

const inv = ref<InvoiceDetailDto | null>(null);
const loading = ref(true);
const loadError = ref<string | null>(null);
const actionError = ref<string | null>(null);
const busy = ref(false);
const postOpen = ref(false);
const cancelOpen = ref(false);
const cancelReason = ref('');
const payOpen = ref(false);
const deleteOpen = ref(false);
const resetOpen = ref(false);
const redraftOpen = ref(false);
const sendOpen = ref(false);
const sentTo = ref<string | null>(null);
const creditOpen = ref(false);
const credit = ref({ reason: '', date: todayIso() as string | null, reinvoice: false, journalId: null as string | null });

const meta = computed(() => (inv.value ? DOCUMENT_META[inv.value.documentType] : null));
// Vendor bill → goods receipts of its PO (Inventory) and three-way matching (Accounting); inert when not installed
const isVendor = computed(() => meta.value?.side === 'VENDOR');
const isVendorBill = computed(() => inv.value?.documentType === 'VENDOR_BILL');
const receipts = useOrderStockButtons(
  'purchase',
  computed(() => (isVendorBill.value ? inv.value?.purchaseOrderId ?? undefined : undefined)),
  computed(() => undefined),
);
const billMatch = useBillMatchButtons(
  computed(() => inv.value?.id),
  isVendorBill,
  computed(() => `${inv.value?.status}:${inv.value?.version}`),
);
const landedCosts = useBillLandedCosts(
  computed(() => inv.value?.id),
  computed(() => inv.value?.documentType === 'VENDOR_BILL' || inv.value?.documentType === 'VENDOR_CREDIT_NOTE'),
  computed(() => `${inv.value?.status}:${inv.value?.version}`),
);
const isCredit = computed(() => Boolean(inv.value?.documentType.endsWith('CREDIT_NOTE')));
const title = computed(() => {
  if (!inv.value || !meta.value) return '';
  if (inv.value.isDownPayment && !isCredit.value) return 'Down payment invoice';
  if (inv.value.isReceipt) return 'Purchase receipt';
  return meta.value.label;
});
const steps: RecordStep[] = [
  { key: 'DRAFT', label: 'Draft' },
  { key: 'POSTED', label: 'Posted' },
];
const CANCELLED_TONE = { label: 'Cancelled', color: 'var(--erp-status-error)', bg: 'var(--erp-status-error-bg)' };

// The document on paper, beside its data: a vendor's own file is what the data is checked against, so it opens by itself
const original = useBillDocument(() => !isVendor.value);
const showOriginal = ref(false);
function showPreview() {
  showOriginal.value = true;
  void original.load(inv.value!.id, true);
}
const tab = ref<'lines' | 'other'>('lines');
const journalItemCount = computed(() => inv.value?.journalEntries.reduce((n, e) => n + e.lines.length, 0) ?? 0);
/** The form saved the bill but not its file */
const unsavedFile = ref<File | null>(null);
const chatterKey = ref(0);
async function attach(file: File | null | undefined) {
  if (!file || !inv.value) return;
  actionError.value = documentFileError(file);
  if (actionError.value) return;
  busy.value = true;
  try {
    await original.upload(inv.value.id, file);
    unsavedFile.value = null;
    chatterKey.value++;
    if (isVendor.value) showPreview();
  } catch (err) {
    actionError.value = err instanceof Error ? err.message : 'The file could not be attached';
  } finally {
    busy.value = false;
  }
}

async function load() {
  loading.value = true;
  loadError.value = null;
  try {
    set(await invoicingApi.getInvoice(route.params.id as string));
    unsavedFile.value = takePendingUpload();
  } catch (err) {
    loadError.value = err instanceof Error ? err.message : 'The document could not be loaded';
  } finally {
    loading.value = false;
  }
}

function set(res: InvoiceDetailDto) {
  const opened = inv.value?.id !== res.id;
  inv.value = res;
  if (opened) showOriginal.value = isVendor.value;
  if (showOriginal.value) void original.load(res.id, true);
  else original.clear();
  workspace.updateTabTitle(`invoicing:invoice:${res.id}`, documentTitle(res));
}

watch(() => route.params.id, (id) => id && route.name === 'invoicing-invoice-detail' && load(), { immediate: true });

async function run(action: () => Promise<InvoiceDetailDto>) {
  busy.value = true;
  actionError.value = null;
  try {
    set(await action());
    return true;
  } catch (err) {
    actionError.value = err instanceof Error ? err.message : 'The action could not be completed';
    return false;
  } finally {
    busy.value = false;
  }
}

async function postDocument() {
  await run(() => invoicingApi.postInvoice(inv.value!.id, inv.value!.version));
  postOpen.value = false;
}

async function cancelDocument() {
  if (cancelReason.value.trim().length < 3) return;
  const cancelled = await run(() => invoicingApi.cancelInvoice(inv.value!.id, { version: inv.value!.version, reason: cancelReason.value.trim() }));
  cancelOpen.value = false;
  if (cancelled) cancelReason.value = '';
}

function askCreditNote() {
  credit.value = { reason: '', date: todayIso(), reinvoice: false, journalId: inv.value!.journalId };
  creditOpen.value = true;
}
async function createCreditNote() {
  busy.value = true;
  actionError.value = null;
  try {
    const { reason, date, reinvoice, journalId } = credit.value;
    const res = await invoicingApi.createCreditNote(inv.value!.id, { reason: reason.trim() || null, date: date ? new Date(date).toISOString() : undefined, reinvoice, journalId: journalId ?? undefined });
    creditOpen.value = false;
    nav.editInvoice(res.replacement ?? res.invoice);
  } catch (err) {
    creditOpen.value = false;
    actionError.value = err instanceof Error ? err.message : `The ${creditWord.value} could not be created`;
  } finally {
    busy.value = false;
  }
}

async function duplicateDocument() {
  busy.value = true;
  actionError.value = null;
  try {
    nav.editInvoice(await invoicingApi.duplicateInvoice(inv.value!.id));
  } catch (err) {
    actionError.value = err instanceof Error ? err.message : 'The document could not be duplicated';
  } finally {
    busy.value = false;
  }
}

async function deleteDocument() {
  busy.value = true;
  actionError.value = null;
  try {
    await invoicingApi.deleteInvoice(inv.value!.id);
    deleteOpen.value = false;
    const listPath = meta.value!.listPath;
    tabBack(() => router.push(listPath));
  } catch (err) {
    deleteOpen.value = false;
    actionError.value = err instanceof Error ? err.message : 'The draft could not be deleted';
  } finally {
    busy.value = false;
  }
}

async function resetToDraft() {
  await run(() => invoicingApi.resetInvoiceToDraft(inv.value!.id, inv.value!.version));
  resetOpen.value = false;
}

async function redraft() {
  busy.value = true;
  actionError.value = null;
  try {
    nav.editInvoice(await invoicingApi.redraftInvoice(inv.value!.id, inv.value!.version));
  } catch (err) {
    actionError.value = err instanceof Error ? err.message : 'The document could not be reset to draft';
  } finally {
    redraftOpen.value = false;
    busy.value = false;
  }
}

function onSent(email: string) {
  sentTo.value = email;
  chatterKey.value++;
}

const BASIS_LABELS: Record<string, string> = {
  ORDERED: 'Ordered quantity',
  DELIVERED: 'Delivered quantity',
  RECEIVED: 'Received quantity',
  RECURRING: 'Recurring contract',
};

function openPdf() {
  window.open(invoicingApi.invoicePdfUrl(inv.value!.id), '_blank', 'noopener');
}

/** What brought the amount due down, one line each: payments, credits taken, or what this credit note was used for */
const settled = computed(() =>
  [...(inv.value?.allocations ?? []), ...(inv.value?.appliedTo ?? [])]
    .filter((a) => a.status === 'ACTIVE')
    .map((a) => ({ a, label: a.paymentId ? `Paid on ${formatDate(a.paymentDate)}` : a.creditNoteId === inv.value?.id ? `Used for ${a.invoiceNumber}` : `Credited by ${a.creditNoteNumber}` })),
);
const payments = computed(() => (inv.value?.allocations ?? []).filter((a) => a.paymentId));
const canApplyCredits = computed(() => auth.hasPermission('invoicing.payments.register'));
const removeTarget = ref<AllocationDto | null>(null);
async function removeCredit() {
  const target = removeTarget.value;
  if (!target) return;
  if (await run(() => invoicingApi.removeCredit(inv.value!.id, target.id))) removeTarget.value = null;
}
const credits = computed(() => (inv.value?.allocations ?? []).filter((a) => a.creditNoteId));
const creditWord = computed(() => (isVendor.value ? 'refund' : 'credit note'));
const canPay = computed(() => inv.value?.status === 'POSTED' && !inv.value.paymentBlocked && Number(inv.value.amountDue) > 0 && auth.hasPermission('invoicing.payments.register'));

const smartButtons = computed<SmartButtonItem[]>(() => {
  const d = inv.value;
  if (!d) return [];
  const items: SmartButtonItem[] = [
    { id: `journal-${d.id}`, icon: 'mdi-book-open-page-variant-outline', label: 'Journal Items', count: journalItemCount.value, alwaysShow: true, onClick: () => nav.openJournalItems(d) },
  ];
  if (d.salesOrderId) {
    items.push({ id: `so-${d.salesOrderId}`, icon: 'mdi-cart-outline', label: 'Sales Order', count: d.originDocumentNumber, to: `/sales/orders/${d.salesOrderId}`, module: 'sales', permission: 'sales.read' });
  }
  if (d.purchaseOrderId) {
    items.push({ id: `po-${d.purchaseOrderId}`, icon: 'mdi-shopping-outline', label: 'Purchase Order', count: d.originDocumentNumber, to: `/purchase/orders/${d.purchaseOrderId}`, module: 'purchase', permission: 'purchase.read' });
  }
  items.push(...receipts.buttons.value, ...billMatch.buttons.value, ...landedCosts.buttons.value);
  if (d.reversedInvoice) {
    const r = d.reversedInvoice;
    items.push({ id: `orig-${r.id}`, icon: 'mdi-file-document-outline', label: 'Origin Document', count: r.documentNumber, onClick: () => nav.openInvoice(r) });
  }
  const activePayments = payments.value.filter((a) => a.status === 'ACTIVE');
  items.push({
    id: `payments-${d.id}`,
    icon: 'mdi-cash-multiple',
    label: 'Payments',
    count: activePayments.length,
    permission: 'invoicing.payments.read',
    onClick: () =>
      activePayments.length === 1
        ? nav.openPayment({ id: activePayments[0]!.paymentId!, paymentNumber: activePayments[0]!.paymentNumber! })
        : nav.open(`/invoicing/${isVendor.value ? 'vendor-payments' : 'customer-payments'}?invoiceId=${d.id}`, `Payments ${d.documentNumber ?? ''}`.trim(), 'mdi-cash-multiple', isVendor.value ? 'vendor-payments' : 'customer-payments', `invoiceId=${d.id}`),
  });
  if (!isCredit.value) {
    items.push({
      id: `credit-${d.id}`,
      icon: 'mdi-file-undo-outline',
      label: isVendor.value ? 'Refunds' : 'Credit Notes',
      count: d.creditNotes.length,
      onClick: () =>
        d.creditNotes.length === 1
          ? nav.openInvoice(d.creditNotes[0]!)
          : nav.open(`/invoicing/${isVendor.value ? 'vendor-refunds' : 'credit-notes'}?originInvoiceId=${d.id}`, `${isVendor.value ? 'Refunds' : 'Credit notes'} ${d.documentNumber ?? ''}`.trim(), 'mdi-file-undo-outline', isVendor.value ? 'vendor-refunds' : 'credit-notes', `originInvoiceId=${d.id}`),
    });
  }
  return items;
});

function openAllocation(a: AllocationDto) {
  if (a.paymentId) nav.openPayment({ id: a.paymentId, paymentNumber: a.paymentNumber ?? '' });
  else if (a.creditNoteId) {
    const target = a.creditNoteId === inv.value?.id ? a.invoiceId : a.creditNoteId;
    const number = a.creditNoteId === inv.value?.id ? a.invoiceNumber : a.creditNoteNumber;
    nav.openInvoice({ id: target, documentNumber: number, documentType: inv.value!.documentType });
  }
}
const hasPrivate = computed(() => Boolean(inv.value?.lines.some((l) => Number(l.deductiblePercent) !== 100)));
const hasTax = computed(() => Boolean(inv.value?.lines.some((l) => l.taxCodeId)));
const hasWithholding = computed(() => Boolean(inv.value?.lines.some((l) => l.withholdingTaxCodeId || Number(l.withholdingTaxAmount) > 0)));
// e-Faktur applies to posted customer invoices that carry PPN
const showEfaktur = computed(() => inv.value?.documentType === 'CUSTOMER_INVOICE' && inv.value.status === 'POSTED' && Number(inv.value.taxTotal) > 0);
function openEfakturList() {
  nav.open('/invoicing/efaktur', 'e-Faktur', 'mdi-file-certificate-outline', 'efaktur');
}
function openBuktiPotongList() {
  nav.open('/invoicing/bukti-potong', 'Bukti Potong (PPh)', 'mdi-file-percent-outline', 'bukti-potong');
}

/** Paid / partially paid / not paid once posted (overdue shown in the error colour); cancelled documents get the cancelled tone. */
const statusTone = computed(() => {
  const d = inv.value;
  if (!d) return null;
  if (d.status === 'CANCELLED') return CANCELLED_TONE;
  if (d.status !== 'POSTED') return null;
  const tone = PAYMENT_STATE_META[d.paymentState];
  if (isOverdue(d.dueDate, d.amountDue)) return { label: `${tone.label}, overdue`, color: 'var(--erp-status-error)', bg: 'var(--erp-status-error-bg)' };
  return tone;
});

function documentActions(d: InvoiceDetailDto): RecordAction[] {
  const list: RecordAction[] = [];
  const add = (id: string, label: string, icon: string, call: () => Promise<InvoiceDetailDto>, rare = true) =>
    list.push({ id, label, icon, secondary: rare, disabled: busy.value, onClick: () => void run(call) });
  if (d.status === 'POSTED' && auth.hasPermission('invoicing.manage')) {
    add('review', d.reviewed ? 'Needs review again' : 'Mark as reviewed', 'mdi-eye-check-outline', () => invoicingApi.setInvoiceReviewed(d.id, !d.reviewed), d.reviewed || !isVendor.value);
  }
  if (d.documentType === 'VENDOR_BILL' && d.status === 'POSTED' && (d.paymentBlocked || Number(d.amountDue) > 0) && auth.hasPermission('invoicing.post')) {
    add('hold', d.paymentBlocked ? 'Release payment' : 'Hold payment', d.paymentBlocked ? 'mdi-lock-open-outline' : 'mdi-hand-back-right-outline', () => invoicingApi.setPaymentBlocked(d.id, !d.paymentBlocked), !d.paymentBlocked);
  }
  if (isVendor.value && d.status === 'DRAFT' && !d.purchaseOrderId && !d.reversedInvoice && auth.hasPermission('invoicing.update')) {
    add('switch', `Turn into a ${isCredit.value ? 'bill' : 'refund'}`, 'mdi-swap-horizontal', () => invoicingApi.switchInvoiceType(d.id, d.version));
  }
  if (auth.hasPermission('invoicing.update')) list.push({ id: 'attach', label: 'Attach file', icon: 'mdi-paperclip', secondary: true, disabled: busy.value, onClick: () => pickDocumentFile((f) => void attach(f)) });
  if (!showOriginal.value) list.push({ id: 'original', label: 'Preview', icon: 'mdi-file-eye-outline', onClick: showPreview });
  return list;
}

/** The next step is the filled button: post a draft, register a payment on a posted document with an amount due. */
const actions = computed<RecordAction[]>(() => {
  const d = inv.value;
  if (!d) return [];
  const list: RecordAction[] = [];
  if (d.status === 'DRAFT') {
    if (auth.hasPermission('invoicing.post')) list.push({ id: 'post', label: 'Post', icon: 'mdi-check-decagram-outline', primary: true, disabled: busy.value, onClick: () => (postOpen.value = true) });
    if (auth.hasPermission('invoicing.update')) list.push({ id: 'edit', label: 'Edit', icon: 'mdi-pencil-outline', disabled: busy.value, onClick: () => nav.editInvoice(d) });
  }
  if (canPay.value) list.push({ id: 'pay', label: isVendor.value ? (isCredit.value ? 'Receive money' : 'Pay') : isCredit.value ? 'Pay back' : 'Register payment', icon: 'mdi-cash-plus', primary: true, disabled: busy.value, onClick: () => (payOpen.value = true) });
  if (d.status === 'POSTED' && !isVendor.value && auth.hasPermission('invoicing.update')) {
    list.push({ id: 'send', label: 'Send', icon: 'mdi-email-outline', disabled: busy.value, onClick: () => (sendOpen.value = true) });
  }
  if (d.status === 'POSTED' && !isCredit.value && auth.hasPermission('invoicing.create')) {
    list.push({ id: 'credit-note', label: `Create ${creditWord.value}`, icon: 'mdi-file-undo-outline', disabled: busy.value, onClick: askCreditNote });
  }
  // Backend only reopens documents cancelled from draft; posted-then-cancelled ones are duplicated instead.
  if (d.status === 'CANCELLED' && !d.postedAt && !d.documentNumber && !d.taxInvoiceNumber && !d.efakturExportedAt && auth.hasPermission('invoicing.cancel')) {
    list.push({ id: 'reset-draft', label: 'Reset to draft', icon: 'mdi-restore', primary: true, disabled: busy.value, onClick: () => (resetOpen.value = true) });
  }
  list.push(...documentActions(d));
  if (d.status === 'POSTED' && auth.hasPermission('invoicing.cancel') && auth.hasPermission('invoicing.create')) {
    list.push({ id: 'redraft', label: 'Reset to draft', icon: 'mdi-restore', secondary: true, disabled: busy.value, onClick: () => (redraftOpen.value = true) });
  }
  if (landedCosts.action.value && d.status !== 'CANCELLED') list.push(landedCosts.action.value);
  if (auth.hasPermission('invoicing.create')) {
    list.push({ id: 'duplicate', label: 'Duplicate', icon: 'mdi-content-copy', secondary: true, disabled: busy.value, onClick: duplicateDocument });
  }
  list.push({ id: 'pdf', label: 'Print', icon: 'mdi-printer-outline', secondary: true, onClick: openPdf });
  if (d.status === 'DRAFT' && auth.hasPermission('invoicing.update')) {
    list.push({ id: 'delete', label: 'Delete', icon: 'mdi-delete-outline', danger: true, disabled: busy.value, onClick: () => (deleteOpen.value = true) });
  }
  if (d.status !== 'CANCELLED' && auth.hasPermission('invoicing.cancel')) {
    list.push({ id: 'cancel', label: 'Cancel', icon: 'mdi-cancel', danger: true, disabled: busy.value, onClick: () => (cancelOpen.value = true) });
  }
  return list;
});
</script>

<template>
  <div class="fin-page pa-4 pa-md-6">
    <LoadingState v-if="loading && !inv" :rows="5" :columns="4" />
    <EmptyState v-else-if="loadError && !inv" icon="mdi-alert-circle-outline" title="The document could not be loaded"
      :description="loadError" />

    <template v-else-if="inv && meta">
      <RecordHeader :title="inv.documentNumber ?? `Draft ${title.toLowerCase()}`" :subtitle="title" :status="statusTone"
        :actions="actions" :smart-buttons="smartButtons" :steps="inv.status === 'CANCELLED' ? [] : steps"
        :current-step="inv.status" />

      <v-alert v-if="inv.status === 'CANCELLED'" type="error" variant="tonal" density="compact" class="mb-4">
        This document was cancelled{{ inv.postedAt ? ' and its journal entry reversed' : '' }}{{ inv.cancelReason ? `:
        ${inv.cancelReason}` : '.' }}
      </v-alert>
      <v-alert v-if="actionError" type="error" variant="tonal" density="compact" class="mb-4" closable
        @click:close="actionError = null">{{ actionError }}</v-alert>
      <v-alert v-if="landedCosts.error.value" type="error" variant="tonal" density="compact" class="mb-4">{{
        landedCosts.error.value }}</v-alert>

      <v-alert v-if="sentTo" type="success" variant="tonal" density="compact" class="mb-4" closable @click:close="sentTo = null">Sent to {{ sentTo }}.</v-alert>
      <v-alert v-if="unsavedFile" type="warning" variant="tonal" density="compact" class="mb-4">
        The document is saved, but {{ unsavedFile.name }} could not be attached to it.
        <v-btn variant="text" class="link-btn" :disabled="busy" @click="attach(unsavedFile)">Try again</v-btn>
      </v-alert>
      <v-alert v-if="inv.paymentBlocked" type="warning" variant="tonal" density="compact" icon="mdi-hand-back-right-outline" class="mb-4">Payment is on hold: this bill is left out of payments until it is released.</v-alert>
      <v-alert v-if="inv.autoPostError && inv.status === 'DRAFT'" type="error" variant="tonal" density="compact" class="mb-4">It could not post itself: {{ inv.autoPostError }}</v-alert>
      <v-alert v-if="inv.possibleDuplicates.length" type="warning" variant="tonal" density="compact" class="mb-4">
        This may be the same as
        <template v-for="(d, i) in inv.possibleDuplicates" :key="d.id"><template v-if="i">, </template><v-btn variant="text" class="link-btn" @click="nav.openInvoice(d)">{{ documentTitle(d) }}</v-btn></template>:
        same reference, or same amount on the same date.
      </v-alert>

      <div class="layout" :class="{ split: showOriginal }">
      <div class="main">
      <section class="card mb-4">
        <dl class="facts">
          <div>
            <dt>{{ meta.side === 'VENDOR' ? 'Vendor' : 'Customer' }}</dt>
            <dd>
              <v-btn v-if="inv.partnerId" variant="text" class="link-btn"
                @click="openContact(inv.partnerId, inv.partnerName)">
                {{ inv.partnerName }}
              </v-btn>
              <template v-else>{{ inv.partnerName }}</template>
            </dd>
          </div>
          <div v-if="inv.partnerAddressSnapshot">
            <dt>Address</dt>
            <dd>{{ inv.partnerAddressSnapshot }}</dd>
          </div>
          <div v-if="inv.vendorReference">
            <dt>{{ isVendor ? 'Bill reference' : 'Customer reference' }}</dt>
            <dd>{{ inv.vendorReference }}</dd>
          </div>
          <div v-if="inv.paymentReference">
            <dt>Payment reference</dt>
            <dd>{{ inv.paymentReference }}</dd>
          </div>
          <div>
            <dt>Date</dt>
            <dd>{{ formatDate(inv.invoiceDate) }}</dd>
          </div>
          <div>
            <dt>Due date</dt>
            <dd :class="{ overdue: isOverdue(inv.dueDate, inv.amountDue) }">{{ formatDate(inv.dueDate) }}</dd>
          </div>
          <div v-if="isVendor && inv.accountingDate && inv.accountingDate.slice(0, 10) !== inv.invoiceDate.slice(0, 10)">
            <dt>Accounting date</dt>
            <dd>{{ formatDate(inv.accountingDate) }}</dd>
          </div>
          <div v-if="inv.partnerBankAccountLabel">
            <dt>Recipient bank</dt>
            <dd>{{ inv.partnerBankAccountLabel }}</dd>
          </div>
          <div v-if="inv.paymentTerm">
            <dt>Payment term</dt>
            <dd>{{ inv.paymentTerm.name }}</dd>
          </div>
          <div v-if="inv.deliveryAddress">
            <dt>Delivery address</dt>
            <dd>{{ inv.deliveryAddress }}</dd>
          </div>
          <div v-if="inv.deliveryDate">
            <dt>Delivery date</dt>
            <dd>{{ formatDate(inv.deliveryDate) }}</dd>
          </div>
        </dl>
        <p v-if="inv.notes" class="notes">{{ inv.notes }}</p>
      </section>

      <section class="card tabs-card mb-4" aria-label="Document details">
        <v-tabs v-model="tab" density="comfortable" color="primary" class="tabs">
          <v-tab value="lines" class="text-none">Invoice lines<span class="tab-count">{{ inv.lines.length }}</span></v-tab>
          <v-tab value="other" class="text-none">Other info</v-tab>
        </v-tabs>
        <v-window v-model="tab" :touch="false" class="panel">
          <v-window-item value="lines">
            <div class="table-scroll">
              <v-table class="wp-table lines">
                <thead>
                  <tr>
                    <th>Description</th>
                    <th class="num">Quantity</th>
                    <th class="num">Unit price</th>
                    <th class="num">Discount</th>
                    <th v-if="inv.deferrals.length">Deferred date</th>
                    <th v-if="hasPrivate" class="num">Professional %</th>
                    <th v-if="hasTax">Tax (PPN)</th>
                    <th v-if="hasWithholding">Withholding (PPh)</th>
                    <th class="num">Amount</th>
                  </tr>
                </thead>
                <tbody>
                  <tr v-for="l in inv.lines" :key="l.id" :class="{ deduction: l.lineKind === 'DOWN_PAYMENT_DEDUCTION' }">
                    <td>
                      <div class="d-flex align-center gap-1">
                        <v-btn v-if="l.productId" variant="text" class="link-btn strong"
                          @click="openProduct(l.productId, l.productNameSnapshot)">
                          {{ l.productNameSnapshot }}
                        </v-btn>
                        <span v-else class="strong">{{ l.productNameSnapshot }}</span>
                        <v-tooltip v-if="l.productId" text="Open master product" location="top">
                          <template #activator="{ props: tip }">
                            <v-btn v-bind="tip" icon="mdi-arrow-top-right" variant="text" size="x-small" color="primary"
                              class="product-link-btn" aria-label="Open master product"
                              @click="openProduct(l.productId, l.productNameSnapshot)" />
                          </template>
                        </v-tooltip>
                      </div>
                      <span v-if="l.productSkuSnapshot" class="muted">{{ l.productSkuSnapshot }}</span>
                      <div v-if="l.description && l.description !== l.productNameSnapshot" class="muted">{{ l.description }}
                      </div>
                    </td>
                    <td class="num">{{ Number(l.quantity).toLocaleString('id-ID') }} <span class="muted">{{
                      l.uomNameSnapshot ??
                        '' }}</span></td>
                    <td class="num">{{ formatIdr(l.unitPrice) }}</td>
                    <td class="num">{{ Number(l.discountPercent) ? `${Number(l.discountPercent)}%` : '—' }}</td>
                    <td v-if="inv.deferrals.length">{{ l.deferredStartDate ? `${formatDate(l.deferredStartDate)} – ${formatDate(l.deferredEndDate)}` : '—' }}</td>
                    <td v-if="hasPrivate" class="num">{{ Number(l.deductiblePercent) }}%</td>
                    <td v-if="hasTax">
                      <template v-if="l.taxCodeId">
                        {{ l.taxName }}
                        <div class="muted num">DPP {{ formatIdr(l.taxBase) }}, PPN {{ formatIdr(l.taxAmount) }}</div>
                      </template>
                      <span v-else class="muted">—</span>
                    </td>
                    <td v-if="hasWithholding">
                      <template v-if="l.withholdingTaxCodeId || Number(l.withholdingTaxAmount) > 0">
                        {{ l.withholdingTaxName ?? l.withholdingTaxType }}
                        <div class="muted num">− {{ formatIdr(l.withholdingTaxAmount) }} ({{ Number(l.withholdingTaxRate)
                          }}%)</div>
                      </template>
                      <span v-else class="muted">—</span>
                    </td>
                    <td class="num strong">{{ formatIdr(l.totalAmount) }}</td>
                  </tr>
                </tbody>
              </v-table>
            </div>
            <dl class="totals">
              <div>
                <dt>Subtotal</dt>
                <dd>{{ formatIdr(inv.subtotal) }}</dd>
              </div>
              <div v-if="Number(inv.discountTotal)">
                <dt>Discount</dt>
                <dd>− {{ formatIdr(inv.discountTotal) }}</dd>
              </div>
              <div v-if="Number(inv.taxTotal) || Number(inv.withholdingTaxTotal)">
                <dt>Untaxed amount</dt>
                <dd>{{ formatIdr(inv.untaxedTotal) }}</dd>
              </div>
              <div v-if="Number(inv.taxTotal)">
                <dt>VAT (PPN){{ inv.cashRoundingStrategy === 'biggest_tax' && Number(inv.cashRoundingAmount) ? ', incl. cash rounding' : '' }}</dt>
                <dd>{{ formatIdr(inv.taxTotal) }}</dd>
              </div>
              <div v-if="Number(inv.withholdingTaxTotal)">
                <dt>Withholding Tax (PPh)</dt>
                <dd>− {{ formatIdr(inv.withholdingTaxTotal) }}</dd>
              </div>
              <div v-if="inv.cashRoundingStrategy === 'add_invoice_line' && Number(inv.cashRoundingAmount)">
                <dt>Cash rounding ({{ inv.cashRoundingName }})</dt>
                <dd>{{ formatIdr(inv.cashRoundingAmount) }}</dd>
              </div>
              <div class="grand">
                <dt>Total</dt>
                <dd>{{ formatIdr(inv.totalAmount) }}</dd>
              </div>
              <div v-if="inv.earlyDiscount" class="early">
                <dt>Early payment discount, until {{ formatDate(inv.earlyDiscount.date) }}</dt>
                <dd>{{ formatIdr(inv.earlyDiscount.due) }}</dd>
              </div>
              <template v-if="inv.status === 'POSTED'">
                <div v-for="s in settled" :key="s.a.id">
                  <dt><v-btn variant="text" class="link-btn" @click="openAllocation(s.a)">{{ s.label }}</v-btn></dt>
                  <dd>− {{ formatIdr(s.a.amount) }}</dd>
                </div>
                <div class="grand">
                  <dt>Amount due</dt>
                  <dd>{{ formatIdr(inv.amountDue) }}</dd>
                </div>
              </template>
            </dl>
          </v-window-item>
          <v-window-item value="other">
            <dl class="facts">
              <div>
                <dt>Company</dt>
                <dd>{{ auth.activeCompany?.name }}</dd>
              </div>
              <div v-if="!isVendor">
                <dt>Salesperson</dt>
                <dd>{{ inv.salespersonName ?? '—' }}</dd>
              </div>
              <div v-if="inv.journalLabel">
                <dt>Journal</dt>
                <dd>{{ inv.journalLabel }}</dd>
              </div>
              <div>
                <dt>Cash rounding method</dt>
                <dd>{{ inv.cashRoundingName ?? '—' }}</dd>
              </div>
              <div>
                <dt>Reviewed</dt>
                <dd>{{ inv.reviewed ? 'Yes' : 'Not yet' }}</dd>
              </div>
              <div v-if="inv.preferredMethod">
                <dt>Payment method</dt>
                <dd>{{ inv.preferredMethod }}</dd>
              </div>
              <div v-if="inv.fiscalPositionName">
                <dt>Fiscal position</dt>
                <dd>{{ inv.fiscalPositionName }}</dd>
              </div>
              <div v-if="inv.incoterm">
                <dt>Incoterm</dt>
                <dd>{{ [inv.incoterm, inv.incotermLocation].filter(Boolean).join(', ') }}</dd>
              </div>
              <div>
                <dt>Auto-post</dt>
                <dd>{{ titleOf(AUTO_POST_OPTIONS, inv.autoPost) }}{{ inv.autoPostUntil ? `, until ${formatDate(inv.autoPostUntil)}` : '' }}</dd>
              </div>
              <div v-if="inv.invoicingBasis">
                <dt>Invoicing basis</dt>
                <dd>{{ BASIS_LABELS[inv.invoicingBasis] ?? inv.invoicingBasis }}</dd>
              </div>
              <div>
                <dt>Created by</dt>
                <dd>{{ inv.createdByName || 'System' }}</dd>
              </div>
              <div v-if="inv.postedAt">
                <dt>Posted</dt>
                <dd>{{ formatDate(inv.postedAt) }}</dd>
              </div>
            </dl>
          </v-window-item>
        </v-window>
      </section>

      <section v-if="inv.deferrals.length" class="card mb-4">
        <h2 class="section-title">Deferred {{ isVendor ? (isCredit ? 'refund' : 'expense') : isCredit ? 'credit' : 'income' }}</h2>
        <div class="table-scroll">
          <v-table class="wp-table lines">
            <thead>
              <tr><th>Booked on</th><th class="num">Amount</th><th>Journal entry</th></tr>
            </thead>
            <tbody>
              <tr v-for="m in inv.deferrals" :key="m.date">
                <td>{{ formatDate(m.date) }}</td>
                <td class="num">{{ formatIdr(m.amount) }}</td>
                <td>{{ m.entryNumber ?? (inv.status === 'POSTED' ? 'Books itself on this day' : '—') }}</td>
              </tr>
            </tbody>
          </v-table>
        </div>
      </section>

      <section v-if="inv.withholdingCertificates?.length" class="card mb-4">
        <div class="d-flex align-center justify-space-between mb-3">
          <h2 class="section-title mb-0">Bukti Potong (PPh)</h2>
          <v-btn size="small" variant="text" color="primary" class="text-none" append-icon="mdi-arrow-right"
            @click="openBuktiPotongList">
            Open Bukti Potong register
          </v-btn>
        </div>
        <div class="table-scroll">
          <v-table class="wp-table lines">
            <thead>
              <tr>
                <th>Bukti Potong No.</th>
                <th>Pasal PPh</th>
                <th>Kode Objek Pajak</th>
                <th class="num">Penghasilan Bruto</th>
                <th class="num">PPh Dipotong</th>
                <th>NTPN</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="c in inv.withholdingCertificates" :key="c.id">
                <td class="strong num">{{ c.certificateNumber }}</td>
                <td>{{ WITHHOLDING_TYPE_LABELS[c.taxType] ?? c.taxType }}</td>
                <td class="num">{{ c.taxObjectCode }} — {{ c.taxNameSnapshot }}</td>
                <td class="num">{{ formatIdr(c.grossAmount) }}</td>
                <td class="num strong">{{ formatIdr(c.taxAmount) }} ({{ Number(c.taxRate) }}%)</td>
                <td class="num">{{ c.ntpn ?? '—' }}</td>
                <td>
                  <span class="status-chip"
                    :style="{ color: WITHHOLDING_STATUS_META[c.status].color, backgroundColor: WITHHOLDING_STATUS_META[c.status].bg }">
                    {{ WITHHOLDING_STATUS_META[c.status].label }}
                  </span>
                </td>
              </tr>
            </tbody>
          </v-table>
        </div>
      </section>

      <OutstandingCreditsPanel v-if="canApplyCredits" :invoice="inv" @updated="set" />

      <section v-if="payments.length || credits.length || inv.appliedTo.length" class="card mb-4">
        <h2 class="section-title">Settlements</h2>
        <div class="table-scroll">
          <v-table class="wp-table lines">
            <thead>
              <tr>
                <th>Document</th>
                <th>Type</th>
                <th>Date</th>
                <th class="num">Amount</th>
                <th>Status</th>
                <th v-if="canApplyCredits && inv.status === 'POSTED'" />
              </tr>
            </thead>
            <tbody>
              <tr v-for="a in [...payments, ...credits, ...inv.appliedTo]" :key="a.id" class="clickable" tabindex="0"
                @click="openAllocation(a)" @keydown.enter="openAllocation(a)">
                <td class="strong">{{ a.paymentNumber ?? (a.creditNoteId === inv.id ? a.invoiceNumber :
                  a.creditNoteNumber) }}
                </td>
                <td>{{ a.paymentId ? 'Payment' : a.creditNoteId === inv.id ? 'Applied to document' : isVendor ? 'Refund' : 'Credit note' }}
                </td>
                <td>{{ formatDate(a.paymentDate ?? a.createdAt) }}</td>
                <td class="num">{{ formatIdr(a.amount) }}</td>
                <td><span :class="a.status === 'ACTIVE' ? 'ok' : 'muted'">{{ a.status === 'ACTIVE' ? 'Active' :
                    'Cancelled'
                    }}</span></td>
                <td v-if="canApplyCredits && inv.status === 'POSTED'">
                  <v-btn v-if="a.status === 'ACTIVE' && a.invoiceId === inv.id" size="small" variant="text"
                    class="text-none" prepend-icon="mdi-link-variant-off" :disabled="busy"
                    @click.stop="removeTarget = a" @keydown.enter.stop>
                    Remove
                  </v-btn>
                </td>
              </tr>
            </tbody>
          </v-table>
        </div>
      </section>

      <EfakturPanel v-if="showEfaktur" :invoice="inv" :can-edit="auth.hasPermission('invoicing.post')" @updated="load"
        @open-list="openEfakturList" />

      <RecordChatter
        :document-type="inv.documentType === 'CUSTOMER_INVOICE' || inv.documentType === 'CUSTOMER_CREDIT_NOTE' ? 'INVOICE' : 'VENDOR_BILL'"
        :key="chatterKey" :document-id="inv.id" :document-number="inv.documentNumber ?? undefined" class="mt-4 mb-4" />
      </div>
      <DocumentPreview v-if="showOriginal" :view="original.view.value" :loading="original.loading.value || busy" class="original" @hide="showOriginal = false" />
      </div>

      <ConfirmDialog :model-value="removeTarget !== null" title="Remove this payment from the document?"
        :message="removeTarget ? `${formatIdr(removeTarget.amount)} of ${removeTarget.paymentNumber ?? removeTarget.creditNoteNumber ?? 'the payment'} is taken off this document. The payment or ${creditWord} stays recorded and its amount is open again, to apply to this or another document.` : ''"
        confirm-text="Remove" icon="mdi-link-variant-off" :loading="busy"
        @update:model-value="(v: boolean) => !v && (removeTarget = null)" @confirm="removeCredit" />
      <ConfirmDialog v-model="postOpen" :title="`Post ${title.toLowerCase()}?`"
        :message="`A balanced journal entry of ${formatIdr(inv.totalAmount)} will be created and the document can no longer be edited. Later corrections go through a ${creditWord} or a cancellation with a reversing entry.`"
        confirm-text="Post" icon="mdi-check-decagram-outline" :loading="busy" @confirm="postDocument" />
      <ConfirmDialog v-model="cancelOpen" title="Cancel document?"
        :message="inv.status === 'POSTED' ? 'A reversing journal entry will be posted. Active payments on this document must be cancelled first.' : 'The draft will be cancelled without any journal impact.'"
        confirm-text="Cancel document" cancel-text="Back" color="error" icon="mdi-cancel" :loading="busy"
        @confirm="cancelDocument">
        <v-textarea v-model="cancelReason" label="Cancellation reason *" rows="2" auto-grow density="compact"
          variant="outlined" class="mt-3" :hint="cancelReason.trim().length < 3 ? 'At least 3 characters' : ''"
          persistent-hint />
      </ConfirmDialog>
      <ConfirmDialog v-model="deleteOpen" title="Delete this draft?"
        message="The draft is removed permanently. This cannot be undone." confirm-text="Delete" cancel-text="Back"
        color="error" icon="mdi-delete-outline" :loading="busy" @confirm="deleteDocument" />
      <ConfirmDialog v-model="resetOpen" title="Reset to draft?"
        message="The cancelled document becomes an editable draft again. It is posted again with a new journal entry."
        confirm-text="Reset to draft" cancel-text="Back" icon="mdi-restore" :loading="busy" @confirm="resetToDraft" />
      <ConfirmDialog v-model="redraftOpen" title="Reset to draft?"
        :message="`${inv.documentNumber} is cancelled with reversing journal entries, and a new draft opens with the same content. It gets a new number when it is posted. Payments on this document must be cancelled first.`"
        confirm-text="Reset to draft" cancel-text="Back" icon="mdi-restore" :loading="busy" @confirm="redraft" />
      <ConfirmDialog v-model="creditOpen" :title="`Create a ${creditWord} for ${inv.documentNumber}?`"
        :message="`The ${creditWord} takes over the lines; you can lower the quantities before you post it.`"
        :confirm-text="credit.reinvoice ? 'Credit and correct' : `Create ${creditWord}`" cancel-text="Back" icon="mdi-file-undo-outline" :loading="busy" @confirm="createCreditNote">
        <v-text-field v-model="credit.reason" :label="`Reason, printed on the ${creditWord}`" maxlength="500" density="comfortable" variant="outlined" hide-details class="mt-3" />
        <div class="mt-4"><AppDatePicker v-model="credit.date" :label="`Date of the ${creditWord}`" :clearable="false" hide-details /></div>
        <DocumentJournalSelect v-model="credit.journalId" :vendor="isVendor" :label="`Journal of the ${creditWord}`" class="mt-4" />
        <v-checkbox v-if="auth.hasPermission('invoicing.post')" v-model="credit.reinvoice" :label="`Correct this ${isVendor ? 'bill' : 'invoice'}`"
          hint="Credits it in full and opens a new draft to change" persistent-hint density="compact" color="primary" class="mt-2" />
      </ConfirmDialog>
      <SendInvoiceDialog v-if="!isVendor" v-model="sendOpen" :document="inv" @sent="onSent" />
      <RegisterPaymentDialog v-model="payOpen" :document="inv" @registered="load" />
    </template>
  </div>
</template>

<style scoped>
.fin-page {
  background-color: var(--erp-background);
  min-height: 100%;
}

.card {
  background-color: var(--erp-surface);
  border: 1px solid var(--erp-border);
  border-radius: var(--erp-radius-lg);
  padding: 20px;
}

.section-title {
  font-size: 15px;
  font-weight: 600;
  color: var(--erp-text-primary);
  margin: 0 0 12px;
}

.main {
  min-width: 0;
}

.tabs-card {
  padding: 0;
}

.tabs {
  border-bottom: 1px solid var(--erp-divider);
}

.panel {
  padding: 20px;
}

.tab-count {
  margin-left: 8px;
  padding: 0 7px;
  border-radius: 999px;
  background-color: var(--erp-primary-soft);
  font-size: 12px;
  line-height: 20px;
  font-variant-numeric: tabular-nums;
}

@media (min-width: 1200px) {
  .layout.split {
    display: grid;
    grid-template-columns: minmax(0, 1fr) minmax(360px, 36%);
    align-items: start;
    gap: 16px;
  }

  .original {
    position: sticky;
    top: 12px;
  }
}

.facts {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(200px, 1fr));
  gap: 16px 24px;
  margin: 0;
}

.facts dt {
  font-size: 12px;
  color: var(--erp-text-secondary);
}

.facts dd {
  margin: 2px 0 0;
  font-size: 14px;
  font-weight: 500;
  color: var(--erp-text-primary);
}

.notes {
  margin: 16px 0 0;
  padding-top: 12px;
  border-top: 1px solid var(--erp-divider);
  font-size: 13px;
  color: var(--erp-text-secondary);
  white-space: pre-line;
}

.table-scroll {
  overflow-x: auto;
  border: 1px solid var(--erp-border);
  border-radius: var(--erp-radius-md);
}

.lines {
  --wp-td-pad: 10px 12px;
}

.num {
  text-align: left;
  white-space: nowrap;
  font-variant-numeric: tabular-nums;
}

.strong {
  font-weight: 600;
}

.muted {
  font-size: 12px;
  color: var(--erp-text-secondary);
}

.deduction td {
  color: var(--erp-status-error);
}

.overdue {
  color: var(--erp-status-error);
}

.ok {
  color: var(--erp-status-success);
  font-weight: 600;
}

.status-chip {
  display: inline-block;
  padding: 2px 8px;
  border-radius: 999px;
  font-size: 11px;
  font-weight: 600;
}

.clickable {
  cursor: pointer;
}

.clickable:hover {
  background-color: var(--erp-hover);
}

.clickable:focus-visible {
  outline: 2px solid var(--erp-focus-ring);
  outline-offset: -2px;
}

.totals {
  margin: 16px 0 0 auto;
  max-width: 360px;
}

.totals div {
  display: flex;
  justify-content: space-between;
  padding: 4px 0;
  font-size: 13px;
  color: var(--erp-text-secondary);
}

.totals dd {
  margin: 0;
  font-variant-numeric: tabular-nums;
  color: var(--erp-text-primary);
}

.totals .grand {
  border-top: 1px solid var(--erp-divider);
  padding-top: 8px;
  font-weight: 700;
  font-size: 14px;
}
</style>
