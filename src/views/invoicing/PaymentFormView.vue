<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import type { FinancialAccountDto, InvoiceDocumentType, InvoiceListItemDto, PaymentDetailDto, PaymentDirection, RegisterPaymentPayload } from '@nusa-erp/core-manifest';
import AppDatePicker from '@/components/common/AppDatePicker.vue';
import ConfirmDialog from '@/components/common/ConfirmDialog.vue';
import ContactSelect from '@/components/common/ContactSelect.vue';
import EmptyState from '@/components/common/EmptyState.vue';
import LoadingState from '@/components/common/LoadingState.vue';
import RecordHeader, { type RecordAction } from '@/components/common/RecordHeader.vue';
import { useLeaveGuard } from '@/composables/useLeaveGuard';
import { useTabBack } from '@/composables/useTabNavigation';
import { contactsApiService } from '@/features/contacts/contacts.service';
import { invoicingApi } from '@/features/invoicing/api/invoicing.service';
import DueDate from '@/features/invoicing/components/DueDate.vue';
import { useInvoicingNavigation } from '@/features/invoicing/composables/useInvoicingNavigation';
import { usePaymentJournals } from '@/features/invoicing/composables/usePaymentJournals';
import { formatIdr, isControlRole, newKey } from '@/features/invoicing/invoicing.meta';
import { todayIso } from '@/lib/date';
import { useAuthStore } from '@/stores/auth';

/** One payment settling several posted documents of the same partner: registered right away, or kept as a draft to confirm later */
const route = useRoute();
const router = useRouter();
const nav = useInvoicingNavigation();
const tabBack = useTabBack();

const draftId = route.params.id as string | undefined;
const existing = ref<PaymentDetailDto | null>(null);
const side = ref<'CUSTOMER' | 'VENDOR'>(route.query.side === 'VENDOR' ? 'VENDOR' : 'CUSTOMER');
const isVendor = computed(() => side.value === 'VENDOR');
const direction = ref<PaymentDirection>(route.query.direction === 'INBOUND' || (route.query.direction !== 'OUTBOUND' && !isVendor.value) ? 'INBOUND' : 'OUTBOUND');
const isSend = computed(() => direction.value === 'OUTBOUND');
/** Money that goes back (to a customer, or from a vendor) settles credit notes and refunds */
const isBack = computed(() => isSend.value !== isVendor.value);
const documentType = computed<InvoiceDocumentType>(() => (isVendor.value ? (isBack.value ? 'VENDOR_CREDIT_NOTE' : 'VENDOR_BILL') : isBack.value ? 'CUSTOMER_CREDIT_NOTE' : 'CUSTOMER_INVOICE'));
const partnerId = ref<string | null>((route.query.partnerId as string) || null);
const { journalId, journal, methodLine, methodLines, method, options: journalOptions, load: loadJournals } = usePaymentJournals(() => isSend.value);
const paymentDate = ref<string | null>(todayIso());
const reference = ref('');
const bankAccounts = ref<Array<{ value: string; title: string }>>([]);
const canSeeAccounts = useAuthStore().hasPermission('contacts.financial');
const bankAccountId = ref<string | null>(null);
const documents = ref<InvoiceListItemDto[]>([]);
const amounts = ref<Record<string, number | null>>({});
const accounts = ref<FinancialAccountDto[]>([]);
const loading = ref(true);
const loadError = ref<string | null>(null);
const loadingDocs = ref(false);
const saving = ref<'register' | 'draft' | null>(null);
const error = ref<string | null>(null);
const idempotencyKey = newKey();

onMounted(async () => {
  try {
    const [allAccounts, draft] = await Promise.all([invoicingApi.getAccounts(), draftId ? invoicingApi.getPayment(draftId) : null, loadJournals()]);
    accounts.value = allAccounts.filter((a) => a.isActive && !isControlRole(a.role));
    if (draft) {
      if (!draft.draft) throw new Error('This payment is already confirmed and cannot be edited');
      existing.value = draft;
      side.value = draft.partnerType;
      direction.value = draft.direction;
      partnerId.value = draft.partnerId;
    } else if (typeof route.query.journalId === 'string' && journalOptions.value.some((o) => o.value === route.query.journalId)) {
      journalId.value = route.query.journalId;
    }
    await loadPartner();
    if (draft?.draft) {
      const d = draft.draft;
      journalId.value = d.journalId;
      methodLine.value = d.methodLine ?? null;
      paymentDate.value = draft.paymentDate.slice(0, 10);
      reference.value = d.reference ?? '';
      bankAccountId.value = d.partnerBankAccountId ?? null;
      handling.value = d.differenceHandling ?? 'OPEN';
      earlyDiscount.value = d.differenceHandling === 'EARLY_DISCOUNT';
      writeoffAccountId.value = d.writeoffAccountId ?? null;
      amounts.value = Object.fromEntries((d.allocations ?? []).map((a) => [a.invoiceId, a.amount]));
      amountInput.value = d.amount ?? null;
    }
  } catch (err) {
    loadError.value = err instanceof Error ? err.message : 'The payment could not be loaded';
  } finally {
    loading.value = false;
    baseline.value = snapshot.value;
  }
});

/** The open documents and bank accounts of the chosen partner */
async function loadPartner() {
  const id = partnerId.value;
  documents.value = [];
  amounts.value = {};
  bankAccounts.value = [];
  bankAccountId.value = null;
  if (!id) return;
  const wanted = documentType.value;
  loadingDocs.value = true;
  try {
    const [open, contact] = await Promise.all([
      invoicingApi.getInvoices({ documentType: documentType.value, partnerId: id, due: 'OPEN', limit: 200 }),
      contactsApiService.getContactById(id).catch(() => null),
    ]);
    if (partnerId.value !== id || documentType.value !== wanted) return;
    documents.value = open.items.sort((a, b) => (a.dueDate ?? a.invoiceDate).localeCompare(b.dueDate ?? b.invoiceDate));
    const usual = isSend.value ? contact?.vendorPaymentMethod : contact?.customerPaymentMethod;
    if (usual && methodLines.value.includes(usual)) methodLine.value = usual;
    const known = contact?.bankAccounts ?? [];
    bankAccounts.value = known.flatMap((b) => (b.id ? [{ value: b.id, title: `${b.bankName} ${b.accountNumber} (${b.accountHolder})` }] : []));
    bankAccountId.value = (known.find((b) => b.isPrimary) ?? known[0])?.id ?? null;
  } catch (err) {
    error.value = err instanceof Error ? err.message : 'The open documents could not be loaded';
  } finally {
    loadingDocs.value = false;
  }
}
function changePartner(id: string | null) {
  partnerId.value = id;
  void loadPartner();
}
const throughBank = computed(() => Boolean(journal.value) && journal.value?.type !== 'CASH');
const bankHint = computed(() => {
  if (!partnerId.value) return `Choose the ${partnerWord.value} first`;
  if (!canSeeAccounts) return 'You may not see bank accounts of contacts';
  return bankAccounts.value.length ? '' : `This ${partnerWord.value} has no bank account yet: add one on the contact, tab Invoicing`;
});

const round = (n: number) => Math.round(n * 100) / 100;
const total = computed(() => round(documents.value.reduce((sum, d) => sum + (amounts.value[d.id] ?? 0), 0)));
// The amount received or paid (Odoo Register Payment: Amount): the total of the documents unless it is typed. More than the
// documents stays open as a credit of the partner ("Keep open"); with no document at all it is an advance payment.
const amountInput = ref<number | null>(null);
const handling = ref<'OPEN' | 'WRITE_OFF' | 'EARLY_DISCOUNT'>('OPEN');
/** A draft that was registered with an early payment discount can keep it */
const earlyDiscount = ref(false);
const writeoffAccountId = ref<string | null>(null);
const amount = computed(() => round(amountInput.value ?? total.value));
const difference = computed(() => round(amount.value - total.value));

// Dirty = different from how the page opened
const snapshot = computed(() => JSON.stringify([side.value, direction.value, partnerId.value, journalId.value, methodLine.value, paymentDate.value, reference.value, bankAccountId.value, amounts.value, amountInput.value, handling.value, writeoffAccountId.value]));
const baseline = ref('');
const isDirty = computed({
  get: () => !loading.value && snapshot.value !== baseline.value,
  set: (dirty) => !dirty && (baseline.value = snapshot.value),
});
const discardOpen = ref(false);
const leaveGuard = useLeaveGuard(isDirty, discardOpen);

/** A typed amount goes to the documents due first; without one every document is paid in full. Those on hold are left out. */
function distribute() {
  let left = amountInput.value ?? Infinity;
  const next: Record<string, number | null> = {};
  for (const d of documents.value) {
    if (d.paymentBlocked || left <= 0) continue;
    next[d.id] = round(Math.min(left, Number(d.amountDue)));
    left = round(left - next[d.id]!);
  }
  amounts.value = next;
}

async function submit(draft: boolean) {
  error.value = null;
  const allocations = documents.value.filter((d) => (amounts.value[d.id] ?? 0) > 0).map((d) => ({ invoiceId: d.id, amount: round(amounts.value[d.id] ?? 0) }));
  const over = documents.value.find((d) => (amounts.value[d.id] ?? 0) > Number(d.amountDue));
  if (over) return void (error.value = `The allocation for ${over.documentNumber} exceeds the amount due of ${formatIdr(over.amountDue)}`);
  if (!partnerId.value) return void (error.value = isVendor.value ? 'Select a vendor' : 'Select a customer');
  if (allocations.length === 0 && isBack.value) return void (error.value = isVendor.value ? 'Money back from a vendor settles a refund: enter an amount on at least one refund' : 'Money back to a customer settles a credit note: enter an amount on at least one credit note');
  if (amount.value <= 0) return void (error.value = 'Enter an amount, or an amount on at least one document');
  const writeOff = handling.value === 'WRITE_OFF' && difference.value !== 0 && allocations.length > 0;
  const early = handling.value === 'EARLY_DISCOUNT' && difference.value < 0;
  if (writeOff && !writeoffAccountId.value) return void (error.value = 'Choose the difference account');
  if (difference.value < 0 && !writeOff && !early) return void (error.value = `The amount is less than the documents it pays (${formatIdr(total.value)}). Mark the difference as written off, or allocate less.`);
  if (!journalId.value) return void (error.value = 'Select a journal');
  if (!paymentDate.value) return void (error.value = 'Choose the payment date');
  saving.value = draft ? 'draft' : 'register';
  try {
    const payload: RegisterPaymentPayload = {
      idempotencyKey,
      journalId: journalId.value,
      method: method.value,
      methodLine: methodLine.value ?? undefined,
      paymentDate: new Date(paymentDate.value).toISOString(),
      reference: reference.value.trim() || null,
      allocations,
      ...(difference.value !== 0 || allocations.length === 0 ? { amount: amount.value } : {}),
      ...(writeOff ? { differenceHandling: 'WRITE_OFF' as const, writeoffAccountId: writeoffAccountId.value! } : {}),
      ...(early ? { differenceHandling: 'EARLY_DISCOUNT' as const } : {}),
      ...(allocations.length === 0 ? { partnerId: partnerId.value, partnerType: side.value } : {}),
      ...(isSend.value && throughBank.value && bankAccountId.value ? { partnerBankAccountId: bankAccountId.value } : {}),
    };
    const saved = existing.value
      ? await invoicingApi.updateDraftPayment(existing.value.id, { ...payload, version: existing.value.version })
      : await invoicingApi.registerPayment({ ...payload, ...(draft ? { draft: true } : {}) });
    isDirty.value = false;
    nav.openPayment(saved);
  } catch (err) {
    error.value = err instanceof Error ? err.message : 'The payment could not be saved';
  } finally {
    saving.value = null;
  }
}

const back = () => tabBack(() => router.push(draftId ? `/invoicing/payments/${draftId}` : isVendor.value ? '/invoicing/vendor-payments' : '/invoicing/customer-payments'));
function confirmDiscard() {
  if (leaveGuard.leave()) return;
  discardOpen.value = false;
  isDirty.value = false;
  back();
}

const headerActions = computed<RecordAction[]>(() => {
  const off = saving.value !== null;
  const nothing = amount.value <= 0;
  const discard: RecordAction = { id: 'discard', label: 'Discard', icon: 'mdi-close', disabled: off, onClick: () => (isDirty.value ? (discardOpen.value = true) : back()) };
  if (draftId) return [{ id: 'save', label: 'Save draft', icon: 'mdi-content-save-outline', primary: true, loading: saving.value === 'draft', disabled: off || nothing, onClick: () => void submit(true) }, discard];
  return [
    { id: 'register', label: `${isSend.value ? 'Pay' : 'Receive'} ${formatIdr(amount.value)}`, icon: 'mdi-cash-check', primary: true, loading: saving.value === 'register', disabled: off || nothing, onClick: () => void submit(false) },
    { id: 'draft', label: 'Save as draft', icon: 'mdi-file-clock-outline', loading: saving.value === 'draft', disabled: off || nothing, onClick: () => void submit(true) },
    discard,
  ];
});
const partnerWord = computed(() => (isVendor.value ? 'vendor' : 'customer'));
</script>

<template>
  <div class="fin-page pa-4 pa-md-6">
    <LoadingState v-if="loading" :rows="4" :columns="3" />
    <EmptyState v-else-if="loadError" icon="mdi-alert-circle-outline" title="The payment cannot be edited" :description="loadError" />
    <template v-else>
      <RecordHeader
        :title="draftId ? `Edit ${existing?.paymentNumber === 'Draft' ? 'draft payment' : existing?.paymentNumber}` : isVendor ? 'New vendor payment' : 'New payment'"
        subtitle="One payment can settle several documents of the same partner. What is not used stays open as a credit, to apply to a document later."
        :actions="headerActions"
      />

      <v-alert v-if="error" type="error" variant="tonal" density="compact" class="mb-4">{{ error }}</v-alert>

      <section class="card mb-4">
        <div class="grid">
          <v-select v-model="direction" :items="[{ value: 'OUTBOUND', title: 'Send' }, { value: 'INBOUND', title: 'Receive' }]" label="Payment type" density="comfortable" variant="outlined" hide-details @update:model-value="loadPartner" />
          <ContactSelect :model-value="partnerId" :role="isVendor ? 'vendor' : 'customer'" :label="isVendor ? 'Vendor *' : 'Customer *'" density="comfortable" variant="outlined" hide-details @update:model-value="changePartner" />
          <v-text-field
            :model-value="amountInput ?? (total > 0 ? total : '')"
            type="number"
            min="0"
            step="any"
            label="Amount *"
            prefix="Rp"
            density="comfortable"
            variant="outlined"
            :hint="isBack ? '' : total > 0 ? 'Enter more than the documents to keep the rest as a credit' : 'Without documents this is an advance payment'"
            persistent-hint
            @update:model-value="(v: string) => (amountInput = v === '' ? null : Number(v))"
          />
          <AppDatePicker v-model="paymentDate" label="Date *" :clearable="false" hide-details />
          <v-select v-model="journalId" :items="journalOptions" label="Journal *" density="comfortable" variant="outlined" :hint="isSend ? 'The bank or cash account the money leaves from' : 'The bank or cash account the money arrives on'" persistent-hint />
          <v-select v-model="methodLine" :items="methodLines" label="Payment method" density="comfortable" variant="outlined" hide-details />
          <v-select
            v-if="isSend"
            :model-value="throughBank ? bankAccountId : null"
            :items="bankAccounts"
            :label="isVendor ? 'Vendor bank account' : 'Customer bank account'"
            :disabled="!throughBank || !bankAccounts.length"
            clearable
            density="comfortable"
            variant="outlined"
            :hint="throughBank ? bankHint : 'Not needed: this journal pays in cash'"
            persistent-hint
            @update:model-value="bankAccountId = $event"
          />
          <v-text-field
            v-else
            :model-value="throughBank ? (journal?.bankAccountNumber ?? '') : ''"
            label="Company bank account"
            placeholder="Not set"
            persistent-placeholder
            readonly
            :disabled="!throughBank"
            density="comfortable"
            variant="outlined"
            :hint="!throughBank ? 'Not needed: this journal takes cash' : journal?.bankAccountNumber ? 'The account of the chosen journal' : 'Add the account number on the journal: Configuration, Journals'"
            persistent-hint
          />
          <v-text-field v-model="reference" label="Memo" placeholder="Transfer or receipt number, or a note" density="comfortable" variant="outlined" maxlength="255" hide-details />
        </div>
        <template v-if="difference !== 0 && total > 0">
          <v-radio-group v-model="handling" density="compact" hide-details class="mt-3" label="Payment difference">
            <v-radio
              value="OPEN"
              :label="difference > 0 ? `Keep open: ${formatIdr(difference)} stays as a credit of the ${partnerWord}, to apply to a document later` : `Keep open: not allowed, the amount is less than the documents it pays (${formatIdr(total)})`"
              :disabled="difference < 0"
            />
            <v-radio v-if="earlyDiscount" value="EARLY_DISCOUNT" :disabled="difference > 0" :label="`Early payment discount: ${formatIdr(Math.abs(difference))}`" />
            <v-radio value="WRITE_OFF" :label="`Mark as fully paid: write ${formatIdr(Math.abs(difference))} off to a difference account`" />
          </v-radio-group>
          <v-select
            v-if="handling === 'WRITE_OFF'"
            v-model="writeoffAccountId"
            :items="accounts.map((a) => ({ value: a.id, title: `${a.code} — ${a.name}` }))"
            label="Difference account *"
            density="comfortable"
            variant="outlined"
            class="mt-3"
            hide-details
          />
        </template>
        <v-alert v-if="total <= 0 && amount > 0 && !isBack" type="info" variant="tonal" density="compact" class="mt-3">
          {{ formatIdr(amount) }} is an advance: it stays open as a credit of the {{ partnerWord }}. An advance has no tax invoice; when it is for a sales
          or purchase order, use a down payment invoice from the order instead, so that the PPN on the advance is invoiced.
        </v-alert>
      </section>

      <section class="card">
        <div class="head">
          <h2 class="section-title">Open {{ isBack ? (isVendor ? 'refunds' : 'credit notes') : isVendor ? 'bills' : 'invoices' }}</h2>
          <v-btn v-if="documents.length" variant="text" size="small" color="primary" class="text-none" prepend-icon="mdi-check-all" @click="distribute">
            {{ amountInput ? `Spread ${formatIdr(amountInput)}, oldest first` : isSend ? 'Pay all' : 'Receive all' }}
          </v-btn>
        </div>
        <v-progress-linear v-if="loadingDocs" indeterminate color="primary" height="2" />
        <p v-if="!partnerId" class="muted">Select a {{ partnerWord }} to show the documents that are not fully paid.</p>
        <p v-else-if="!loadingDocs && documents.length === 0" class="muted">{{ isBack ? `Nothing to settle: money back needs an open ${isVendor ? 'refund of this vendor' : 'credit note of this customer'}.` : `There are no open documents for this ${partnerWord}.` }}</p>
        <div v-else-if="documents.length" class="table-scroll">
          <v-table class="wp-table lines">
            <thead>
              <tr><th>Document</th><th>Due date</th><th>Total</th><th>Amount due</th><th>{{ isSend ? 'Pay now' : 'Receive now' }}</th></tr>
            </thead>
            <tbody>
              <tr v-for="d in documents" :key="d.id">
                <td class="strong">{{ d.documentNumber }}<span v-if="d.vendorReference" class="muted d-block">{{ d.vendorReference }}</span></td>
                <td><DueDate :date="d.dueDate" open /></td>
                <td class="num">{{ formatIdr(d.totalAmount) }}</td>
                <td class="num">{{ formatIdr(d.amountDue) }}</td>
                <td class="num input">
                  <span v-if="d.paymentBlocked" class="muted">On hold</span>
                  <v-text-field
                    v-else
                    :model-value="amounts[d.id] ?? ''"
                    type="number"
                    min="0"
                    step="any"
                    density="compact"
                    variant="outlined"
                    hide-details
                    :aria-label="`Amount for ${d.documentNumber}`"
                    @update:model-value="(v: string) => (amounts = { ...amounts, [d.id]: v === '' ? null : Number(v) })"
                  />
                </td>
              </tr>
            </tbody>
          </v-table>
        </div>
      </section>
    </template>

    <ConfirmDialog
      v-model="discardOpen"
      title="Discard changes?"
      message="What you entered is not saved yet."
      confirm-text="Discard"
      cancel-text="Keep editing"
      color="error"
      icon="mdi-alert-outline"
      @confirm="confirmDiscard"
    />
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

.grid {
  display: grid;
  align-items: start;
  gap: 16px 32px;
}

/* Two columns of four, filled (and tabbed through) one column after the other */
@media (min-width: 760px) {
  .grid {
    grid-template: repeat(4, auto) / repeat(2, minmax(0, 1fr));
    grid-auto-flow: column;
  }
}

.head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 8px;
}

.section-title {
  font-size: 15px;
  font-weight: 600;
  color: var(--erp-text-primary);
  margin: 0;
}

.muted {
  font-size: 13px;
  color: var(--erp-text-secondary);
}

.table-scroll {
  overflow-x: auto;
  border: 1px solid var(--erp-border);
  border-radius: var(--erp-radius-md);
}

.lines {
  --wp-min-width: 640px;
  --wp-td-pad: 8px 12px;
}

.num {
  text-align: left;
  font-variant-numeric: tabular-nums;
}

.input {
  width: 200px;
}

.strong {
  font-weight: 600;
}
</style>
