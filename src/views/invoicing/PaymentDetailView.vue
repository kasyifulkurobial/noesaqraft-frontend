<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import type { AllocationDto, InvoiceDocumentType, PaymentDetailDto } from '@nusa-erp/core-manifest';
import ConfirmDialog from '@/components/common/ConfirmDialog.vue';
import EmptyState from '@/components/common/EmptyState.vue';
import LoadingState from '@/components/common/LoadingState.vue';
import RecordChatter from '@/components/common/RecordChatter.vue';
import RecordHeader, { type RecordAction, type RecordStep } from '@/components/common/RecordHeader.vue';
import type { SmartButtonItem } from '@/components/common/RecordSmartButtons.vue';
import { useAuthStore } from '@/stores/auth';
import { useWorkspaceStore } from '@/stores/workspace';
import JournalEntriesPanel from '@/features/invoicing/components/JournalEntriesPanel.vue';
import RefundPaymentDialog from '@/features/invoicing/components/RefundPaymentDialog.vue';
import { invoicingApi } from '@/features/invoicing/api/invoicing.service';
import { useInvoicingNavigation } from '@/features/invoicing/composables/useInvoicingNavigation';
import { useMasterDataNavigation } from '@/composables/useMasterDataNavigation';
import { useRouteTab } from '@/composables/useRouteTab';
import { useTabBack } from '@/composables/useTabNavigation';
import { METHOD_LABELS, PAYMENT_TONE, formatDate, formatIdr } from '@/features/invoicing/invoicing.meta';

const route = useRoute();
const router = useRouter();
const tabBack = useTabBack();
const openRoute = useRouteTab();
const auth = useAuthStore();
const workspace = useWorkspaceStore();
const nav = useInvoicingNavigation();
const { openContact } = useMasterDataNavigation();

const p = ref<PaymentDetailDto | null>(null);
const loading = ref(true);
const error = ref<string | null>(null);
const busy = ref(false);
const cancelOpen = ref(false);
const reason = ref('');
const rejecting = ref(false);
const deleteOpen = ref(false);
const resetOpen = ref(false);

/** Went back to draft after it was confirmed: it has a number and journal entries */
const confirmedBefore = (d: PaymentDetailDto) => d.status === 'DRAFT' && d.journalEntries.length > 0;
const titleOf = (d: PaymentDetailDto) => (d.status === 'DRAFT' && !confirmedBefore(d) ? 'Draft payment' : d.paymentNumber);

async function load() {
  loading.value = true;
  error.value = null;
  try {
    p.value = await invoicingApi.getPayment(route.params.id as string);
    workspace.updateTabTitle(`invoicing:payment:${p.value.id}`, titleOf(p.value));
  } catch (err) {
    error.value = err instanceof Error ? err.message : 'The payment could not be loaded';
  } finally {
    loading.value = false;
  }
}
watch(() => route.params.id, (id) => id && route.name === 'invoicing-payment-detail' && load(), { immediate: true });

const refundOpen = ref(false);
function onRefunded(refund: PaymentDetailDto) {
  nav.openPayment(refund);
  load();
}
const canRefund = computed(() => p.value?.status === 'POSTED' && Number(p.value.unallocatedAmount) > 0 && !p.value.refundOfId && auth.hasPermission('invoicing.payments.register'));
const mayUndo = computed(() => auth.hasPermission('invoicing.cancel') && auth.hasPermission('invoicing.payments.register'));
const canCancel = computed(() => p.value?.status === 'POSTED' && mayUndo.value);

async function run(action: (d: PaymentDetailDto) => Promise<PaymentDetailDto>) {
  if (!p.value) return false;
  busy.value = true;
  error.value = null;
  try {
    p.value = await action(p.value);
    workspace.updateTabTitle(`invoicing:payment:${p.value.id}`, titleOf(p.value));
    return true;
  } catch (err) {
    error.value = err instanceof Error ? err.message : 'The payment could not be changed';
    return false;
  } finally {
    busy.value = false;
  }
}

async function cancel() {
  const text = reason.value.trim();
  if (text.length < 3) return;
  const done = await run((d) => invoicingApi.cancelPayment(d.id, { version: d.version, reason: text, ...(rejecting.value ? { rejected: true } : {}) }));
  cancelOpen.value = false;
  if (done) reason.value = '';
}
async function resetToDraft() {
  await run((d) => invoicingApi.resetPaymentToDraft(d.id, d.version));
  resetOpen.value = false;
}
function askCancel(rejected: boolean) {
  rejecting.value = rejected;
  cancelOpen.value = true;
}

async function deleteDraft() {
  if (!p.value) return;
  const list = p.value.partnerType === 'VENDOR' ? '/invoicing/vendor-payments' : '/invoicing/customer-payments';
  busy.value = true;
  error.value = null;
  try {
    await invoicingApi.deleteDraftPayment(p.value.id);
    deleteOpen.value = false;
    tabBack(() => router.push(list));
  } catch (err) {
    deleteOpen.value = false;
    error.value = err instanceof Error ? err.message : 'The draft could not be deleted';
  } finally {
    busy.value = false;
  }
}

function openPdf() {
  if (p.value) window.open(invoicingApi.paymentPdfUrl(p.value.id), '_blank', 'noopener');
}

/** The paid document, when the payment settles exactly one (several are listed in the allocation table). */
const smartButtons = computed<SmartButtonItem[]>(() => {
  const d = p.value;
  if (!d) return [];
  const items: SmartButtonItem[] = [];
  const only = d.allocations.length === 1 ? d.allocations[0]! : null;
  if (only) items.push({ id: `pay-doc-${d.id}`, icon: 'mdi-receipt-text-outline', label: DOCUMENT_LABEL[documentType(d)], count: only.invoiceNumber, onClick: () => openDocument(only) });
  if (d.batchId) items.push({ id: `batch-${d.batchId}`, icon: 'mdi-bank-transfer-out', label: 'Batch', count: d.batchName, onClick: () => nav.openBatch({ id: d.batchId!, name: d.batchName ?? 'Batch' }) });
  return items;
});

/** Money in from a customer (or out to a vendor) settles an invoice (or a bill), the other way round a credit note (or a refund) */
const documentType = (d: PaymentDetailDto): InvoiceDocumentType =>
  d.partnerType === 'CUSTOMER' ? (d.direction === 'INBOUND' ? 'CUSTOMER_INVOICE' : 'CUSTOMER_CREDIT_NOTE') : d.direction === 'OUTBOUND' ? 'VENDOR_BILL' : 'VENDOR_CREDIT_NOTE';
const DOCUMENT_LABEL: Record<InvoiceDocumentType, string> = { CUSTOMER_INVOICE: 'Invoice', CUSTOMER_CREDIT_NOTE: 'Credit Note', VENDOR_BILL: 'Vendor Bill', VENDOR_CREDIT_NOTE: 'Vendor Refund' };
type SettledDocument = Pick<AllocationDto, 'id' | 'invoiceId' | 'invoiceNumber' | 'amount' | 'status'>;
const openDocument = (a: SettledDocument) => nav.openInvoice({ id: a.invoiceId, documentNumber: a.invoiceNumber, documentType: documentType(p.value!) });
/** What it settled, or for a draft what it will settle */
const documents = computed<SettledDocument[]>(() =>
  p.value?.status === 'DRAFT' ? p.value.draftDocuments.map((d) => ({ id: d.id, invoiceId: d.id, invoiceNumber: d.documentNumber, amount: d.amount, status: 'ACTIVE' })) : (p.value?.allocations ?? []),
);

const STEPS: RecordStep[] = [
  { key: 'DRAFT', label: 'Draft' },
  { key: 'IN_PROCESS', label: 'In process' },
  { key: 'PAID', label: 'Paid' },
];

const actions = computed<RecordAction[]>(() => {
  if (!p.value) return [];
  const d = p.value;
  const register = auth.hasPermission('invoicing.payments.register');
  if (d.status === 'DRAFT') {
    if (!register) return [];
    return [
      { id: 'confirm', label: 'Confirm', icon: 'mdi-check', primary: true, loading: busy.value, onClick: () => void run((x) => invoicingApi.confirmPayment(x.id, x.version)) },
      { id: 'edit', label: 'Edit', icon: 'mdi-pencil-outline', disabled: busy.value, onClick: () => void openRoute(`/invoicing/payments/${d.id}/edit`) },
      ...(!confirmedBefore(d)
        ? [{ id: 'delete', label: 'Delete', icon: 'mdi-delete-outline', danger: true, disabled: busy.value, onClick: () => (deleteOpen.value = true) }]
        : mayUndo.value
          ? [{ id: 'cancel', label: 'Cancel', icon: 'mdi-cancel', danger: true, disabled: busy.value, onClick: () => askCancel(false) }]
          : []),
    ];
  }
  const list: RecordAction[] = [
    { id: 'pdf', label: p.value.direction === 'INBOUND' ? 'Payment receipt' : 'Payment voucher', icon: 'mdi-printer-outline', secondary: true, onClick: openPdf },
  ];
  if (canRefund.value) list.push({ id: 'refund', label: 'Refund open credit', icon: 'mdi-cash-refund', primary: true, onClick: () => (refundOpen.value = true) });
  // Payments of a batch are sent, and taken back, together
  if (register && d.status === 'POSTED' && d.journalType === 'BANK' && !d.batchId && d.state === 'IN_PROCESS') {
    list.push({ id: 'sent', label: d.sentAt ? 'Mark as not sent' : 'Mark as sent', icon: d.sentAt ? 'mdi-undo' : 'mdi-send-outline', loading: busy.value, onClick: () => void run((x) => invoicingApi.markPaymentSent(x.id, !x.sentAt)) });
  }
  // A payment of a batch is taken out of it first; a refund is made again
  if (mayUndo.value && !d.refundOfId && (d.status === 'CANCELLED' || !d.batchId)) list.push({ id: 'reset', label: 'Reset to draft', icon: 'mdi-restore', disabled: busy.value, onClick: () => (resetOpen.value = true) });
  if (canCancel.value && d.sentAt) list.push({ id: 'reject', label: 'Rejected by the bank', icon: 'mdi-bank-remove', danger: true, onClick: () => askCancel(true) });
  if (canCancel.value) list.push({ id: 'cancel', label: 'Cancel', icon: 'mdi-cancel', danger: true, onClick: () => askCancel(false) });
  return list;
});
</script>

<template>
  <div class="fin-page pa-4 pa-md-6">
    <LoadingState v-if="loading && !p" :rows="4" :columns="3" />
    <EmptyState v-else-if="error && !p" icon="mdi-alert-circle-outline" title="The payment could not be loaded" :description="error" />
    <template v-else-if="p">
      <RecordHeader
        :title="titleOf(p)"
        :subtitle="p.direction === 'INBOUND' ? 'Incoming payment' : 'Outgoing payment'"
        :status="p.status === 'CANCELLED' ? PAYMENT_TONE[p.state] : null"
        :steps="p.status === 'CANCELLED' ? [] : STEPS"
        :current-step="p.state"
        :actions="actions"
        :smart-buttons="smartButtons"
      />

      <v-alert v-if="error" type="error" variant="tonal" density="compact" class="mb-4">{{ error }}</v-alert>
      <v-alert v-if="p.status === 'CANCELLED'" type="warning" variant="tonal" density="compact" class="mb-4">
        {{ p.state === 'REJECTED' ? 'Rejected by the bank' : 'Cancelled' }} on {{ formatDate(p.cancelledAt) }}: {{ p.cancelReason }}. A reversing journal entry was posted and the amounts due were restored.
      </v-alert>
      <v-alert v-else-if="p.status === 'DRAFT'" type="info" variant="tonal" density="compact" class="mb-4">
        {{ confirmedBefore(p) ? 'Back in draft: its journal entries are reversed and the documents are due again. Change what you need and confirm it; the number stays the same.' : 'A draft books nothing: the documents stay unpaid until you confirm it.' }}
      </v-alert>
      <v-alert v-if="p.possibleDuplicates.length && p.status !== 'CANCELLED'" type="warning" variant="tonal" density="compact" class="mb-4">
        Same partner, amount and date as
        <template v-for="(d, i) in p.possibleDuplicates" :key="d.id"><template v-if="i">, </template><v-btn variant="text" class="link-btn" @click="nav.openPayment(d)">{{ d.paymentNumber }}</v-btn></template>.
        Check that it is not paid twice.
      </v-alert>

      <section class="card mb-4">
        <dl class="facts">
          <div>
            <dt>{{ p.partnerType === 'CUSTOMER' ? 'Customer' : 'Vendor' }}</dt>
            <dd>
              <v-btn
                v-if="p.partnerId"
                variant="text"
                class="link-btn"
                @click="openContact(p.partnerId, p.partnerName)"
              >
                {{ p.partnerName }}
              </v-btn>
              <template v-else>{{ p.partnerName }}</template>
            </dd>
          </div>
          <div><dt>Payment type</dt><dd>{{ p.direction === 'OUTBOUND' ? 'Send' : 'Receive' }}</dd></div>
          <div><dt>Amount</dt><dd class="amount">{{ formatIdr(p.amount) }}</dd></div>
          <div v-if="p.refundOfId">
            <dt>Refund of</dt>
            <dd>
              <v-btn variant="text" class="link-btn" @click="nav.openPayment({ id: p.refundOfId, paymentNumber: p.refundOfNumber ?? '' })">{{ p.refundOfNumber }}</v-btn>
            </dd>
          </div>
          <div v-if="Number(p.refundedAmount) > 0"><dt>Refunded</dt><dd>{{ formatIdr(p.refundedAmount) }}</dd></div>
          <div v-if="p.status === 'POSTED' && Number(p.unallocatedAmount) > 0">
            <dt>Open credit</dt>
            <dd class="amount">{{ formatIdr(p.unallocatedAmount) }} <span class="muted">not applied to a document</span></dd>
          </div>
          <div><dt>Date</dt><dd>{{ formatDate(p.paymentDate) }}</dd></div>
          <div><dt>Journal</dt><dd>{{ p.journalCode }} — {{ p.journalName }}</dd></div>
          <div><dt>Method</dt><dd>{{ p.methodLine ?? METHOD_LABELS[p.method] }}</dd></div>
          <div v-if="p.partnerBankAccountLabel"><dt>{{ p.partnerType === 'VENDOR' ? 'Vendor' : 'Customer' }} bank account</dt><dd>{{ p.partnerBankAccountLabel }}</dd></div>
          <div v-if="p.sentAt"><dt>Sent to the bank</dt><dd>{{ formatDate(p.sentAt) }}</dd></div>
          <div><dt>Memo</dt><dd>{{ p.reference || '—' }}</dd></div>
          <div><dt>Recorded by</dt><dd>{{ p.createdByName || 'System' }}</dd></div>
        </dl>
      </section>

      <section v-if="documents.length" class="card mb-4">
        <h2 class="section-title">{{ p.status === 'DRAFT' ? 'Will pay' : 'Documents' }}</h2>
        <div class="table-scroll">
          <v-table class="wp-table lines">
            <thead><tr><th>Document</th><th class="num">Amount</th><th>Status</th></tr></thead>
            <tbody>
              <tr
                v-for="a in documents"
                :key="a.id"
                class="clickable"
                tabindex="0"
                @click="openDocument(a)"
                @keydown.enter="openDocument(a)"
              >
                <td class="strong">{{ a.invoiceNumber }}</td>
                <td class="num">{{ formatIdr(a.amount) }}</td>
                <td>{{ p.status === 'DRAFT' ? 'Not paid yet' : a.status === 'ACTIVE' ? 'Settled' : 'Cancelled' }}</td>
              </tr>
            </tbody>
          </v-table>
        </div>
      </section>

      <JournalEntriesPanel v-if="p.status !== 'DRAFT' || confirmedBefore(p)" :entries="p.journalEntries" />

      <RecordChatter class="mt-4" document-type="PAYMENT_RECEIPT" :document-id="p.id" :document-number="titleOf(p)" />

      <RefundPaymentDialog v-model="refundOpen" :payment="p" @refunded="onRefunded" />
      <ConfirmDialog
        v-model="cancelOpen"
        :title="rejecting ? 'Did the bank reject this payment?' : 'Cancel payment?'"
        :message="p.status === 'DRAFT' ? 'This draft has a number, so it is kept as cancelled. Its journal entries are already reversed.' : 'A reversing journal entry will be posted and the amounts due on the related documents are restored.'"
        :confirm-text="rejecting ? 'Mark as rejected' : 'Cancel payment'"
        cancel-text="Back"
        color="error"
        icon="mdi-cancel"
        :loading="busy"
        @confirm="cancel"
      >
        <v-textarea v-model="reason" :label="rejecting ? 'Reason given by the bank *' : 'Cancellation reason *'" rows="2" auto-grow density="compact" variant="outlined" class="mt-3" :hint="reason.trim().length < 3 ? 'At least 3 characters' : ''" persistent-hint />
      </ConfirmDialog>
      <ConfirmDialog
        v-model="resetOpen"
        title="Reset to draft?"
        :message="`${p.status === 'CANCELLED' ? 'The cancelled payment opens again' : 'The journal entry is reversed and the documents are due again'}. You can change ${p.paymentNumber} and confirm it once more under the same number.`"
        confirm-text="Reset to draft"
        cancel-text="Back"
        icon="mdi-restore"
        :loading="busy"
        @confirm="resetToDraft"
      />
      <ConfirmDialog v-model="deleteOpen" title="Delete this draft?" message="Nothing was booked for it. This cannot be undone." confirm-text="Delete" cancel-text="Back" color="error" icon="mdi-delete-outline" :loading="busy" @confirm="deleteDraft" />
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

.amount {
  font-size: 18px !important;
  font-weight: 700 !important;
  font-variant-numeric: tabular-nums;
}

.table-scroll {
  overflow-x: auto;
  border: 1px solid var(--erp-border);
  border-radius: var(--erp-radius-md);
}

.lines {
  --wp-min-width: 0;
  --wp-td-pad: 10px 12px;
}

.num {
  text-align: left;
  font-variant-numeric: tabular-nums;
}

.strong {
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
</style>
