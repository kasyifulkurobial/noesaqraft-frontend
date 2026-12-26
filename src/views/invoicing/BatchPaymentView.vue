<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue';
import { useRoute } from 'vue-router';
import type { BatchPaymentDetailDto, FinancialJournalDto, PaymentDirection, PaymentListItemDto } from '@nusa-erp/core-manifest';
import AppDatePicker from '@/components/common/AppDatePicker.vue';
import EmptyState from '@/components/common/EmptyState.vue';
import LoadingState from '@/components/common/LoadingState.vue';
import RecordChatter from '@/components/common/RecordChatter.vue';
import RecordFormBody from '@/components/common/RecordFormBody.vue';
import RecordFormDialogs from '@/components/common/RecordFormDialogs.vue';
import RecordHeader, { type RecordAction } from '@/components/common/RecordHeader.vue';
import ToneChip from '@/components/common/ToneChip.vue';
import SearchField from '@/components/fragments/SearchField.vue';
import { useRecordForm } from '@/composables/useRecordForm';
import { useRecordTitle } from '@/composables/useRecordTitle';
import { invoicingApi } from '@/features/invoicing/api/invoicing.service';
import { useInvoicingNavigation } from '@/features/invoicing/composables/useInvoicingNavigation';
import { BATCH_TONE, PAYMENT_TONE, formatDate, formatIdr } from '@/features/invoicing/invoicing.meta';
import { todayIso } from '@/lib/date';
import { useAuthStore } from '@/stores/auth';

/** One list of bank payments: choose the bank and the method, add the payments, send */
const LIST_PATH = '/invoicing/batch-payments';
const STEPS = [
  { key: 'NEW', label: 'New' },
  { key: 'SENT', label: 'Sent' },
  { key: 'RECONCILED', label: 'Reconciled' },
];

const route = useRoute();
const auth = useAuthStore();
const nav = useInvoicingNavigation();
const id = computed(() => route.params.id as string | undefined);
const isEdit = computed(() => Boolean(id.value));

const form = ref({
  direction: 'OUTBOUND' as PaymentDirection,
  journalId: null as string | null,
  methodLine: null as string | null,
  date: todayIso() as string | null,
  name: '',
  paymentIds: [] as string[],
});
const batch = ref<BatchPaymentDetailDto | null>(null);
const journals = ref<FinancialJournalDto[]>([]);
const available = ref<PaymentListItemDto[]>([]);
const availableTotal = ref(0);
const loading = ref(true);
const loadError = ref<string | null>(null);
const loadingPayments = ref(false);
const busy = ref(false);

// A sent batch is what the bank has: it changes only after it is taken back
const canRegister = computed(() => auth.hasPermission('invoicing.payments.register'));
const canManage = computed(() => canRegister.value && (!batch.value || batch.value.state === 'NEW'));
const recordForm = useRecordForm(form, {
  get listPath() {
    return form.value.direction === 'INBOUND' ? '/invoicing/customer-batch-payments' : LIST_PATH;
  },
  recordPath: (rid) => `${LIST_PATH}/${rid}`,
  canManage,
  isEdit,
  save,
});
useRecordTitle(() => batch.value?.name ?? '', true);

const journal = computed(() => journals.value.find((j) => j.id === form.value.journalId));
const methods = computed(() => (form.value.direction === 'OUTBOUND' ? journal.value?.outboundMethods : journal.value?.inboundMethods) ?? []);

const activePayments = computed(() => batch.value?.payments.filter((p) => p.status !== 'CANCELLED') ?? []);
/** While editing: what is in the batch first, then what can join it */
const candidates = computed(() => {
  const b = batch.value;
  const own = b && b.journalId === form.value.journalId && b.methodLine === form.value.methodLine ? activePayments.value : [];
  return [...own, ...available.value.filter((p) => !own.some((o) => o.id === p.id))];
});
const chosen = computed(() => candidates.value.filter((p) => form.value.paymentIds.includes(p.id)));
const rows = computed(() => (recordForm.editing.value ? chosen.value : (batch.value?.payments ?? [])));
const total = computed(() => (recordForm.editing.value ? chosen.value : activePayments.value).reduce((s, p) => s + Number(p.amount), 0));
const count = computed(() => (recordForm.editing.value ? chosen.value.length : activePayments.value.length));

function apply(b: BatchPaymentDetailDto) {
  batch.value = b;
  form.value = {
    direction: b.direction,
    journalId: b.journalId,
    methodLine: b.methodLine,
    date: b.date.slice(0, 10),
    name: b.name,
    paymentIds: b.payments.filter((p) => p.status !== 'CANCELLED').map((p) => p.id),
  };
  recordForm.markClean();
}

let request = 0;
async function loadPayments() {
  const { direction, journalId, methodLine } = form.value;
  const mine = ++request;
  available.value = [];
  availableTotal.value = 0;
  if (!journalId || !methodLine) return;
  loadingPayments.value = true;
  try {
    // shortcut: the 200 newest payments that can join, page through them when a batch needs more
    const res = await invoicingApi.getPayments({ batchable: 'true', direction, journalId, methodLine, limit: 200 });
    if (mine !== request) return;
    available.value = res.items;
    availableTotal.value = res.total;
  } catch (err) {
    if (mine === request) recordForm.error.value = err instanceof Error ? err.message : 'The payments could not be loaded';
  } finally {
    if (mine === request) loadingPayments.value = false;
  }
}

/** Another bank, direction or method has other payments: the choice starts again */
function headerChanged() {
  if (!form.value.methodLine || !methods.value.includes(form.value.methodLine)) form.value.methodLine = methods.value[0] ?? null;
  form.value.paymentIds = [];
  void loadPayments();
}
watch(recordForm.editing, (editing) => editing && void loadPayments());

onMounted(async () => {
  try {
    journals.value = (await invoicingApi.getJournals()).filter((j) => j.isActive && j.type === 'BANK');
    if (id.value) apply(await invoicingApi.getBatchPayment(id.value));
    else {
      const wanted = typeof route.query.payments === 'string' ? route.query.payments.split(',') : [];
      form.value.direction = route.query.direction === 'INBOUND' ? 'INBOUND' : 'OUTBOUND';
      form.value.journalId = journals.value.find((j) => j.id === route.query.journalId)?.id ?? journals.value[0]?.id ?? null;
      form.value.methodLine = methods.value.find((m) => m === route.query.methodLine) ?? methods.value[0] ?? null;
      await loadPayments();
      form.value.paymentIds = available.value.filter((p) => wanted.includes(p.id)).map((p) => p.id);
      recordForm.markClean();
    }
  } catch (err) {
    loadError.value = err instanceof Error ? err.message : 'The batch could not be loaded';
  } finally {
    loading.value = false;
  }
});

const pickerOpen = ref(false);
const picked = ref<string[]>([]);
const pickerSearch = ref('');
const addable = computed(() => candidates.value.filter((p) => !form.value.paymentIds.includes(p.id)));
const shown = computed(() => {
  const term = pickerSearch.value.trim().toLowerCase();
  return term ? addable.value.filter((p) => [p.paymentNumber, p.partnerName, p.reference].some((v) => v?.toLowerCase().includes(term))) : addable.value;
});
const pickedTotal = computed(() => addable.value.filter((p) => picked.value.includes(p.id)).reduce((s, p) => s + Number(p.amount), 0));
const allShownPicked = computed(() => shown.value.length > 0 && shown.value.every((p) => picked.value.includes(p.id)));
function openPicker() {
  picked.value = [];
  pickerSearch.value = '';
  pickerOpen.value = true;
}
function pick(ids: string[], on: boolean) {
  const others = picked.value.filter((p) => !ids.includes(p));
  picked.value = on ? [...others, ...ids] : others;
}
function addPicked() {
  form.value.paymentIds = [...form.value.paymentIds, ...picked.value];
  pickerOpen.value = false;
}
const removePayment = (paymentId: string) => (form.value.paymentIds = form.value.paymentIds.filter((p) => p !== paymentId));

async function save() {
  const f = form.value;
  if (!f.journalId || !f.methodLine) return void (recordForm.error.value = 'Choose the bank and the payment method');
  if (!f.paymentIds.length) return void (recordForm.error.value = 'Add at least one payment');
  const payload = { journalId: f.journalId, methodLine: f.methodLine, date: f.date ? new Date(f.date).toISOString() : undefined, name: f.name.trim() || undefined, paymentIds: f.paymentIds };
  await recordForm.commit(async () => {
    const b = batch.value
      ? await invoicingApi.updateBatchPayment(batch.value.id, { ...payload, version: batch.value.version })
      : await invoicingApi.createBatchPayment({ ...payload, direction: f.direction });
    apply(b);
    return { id: b.id, title: b.name };
  });
}

async function send(sent: boolean) {
  if (!batch.value) return;
  busy.value = true;
  recordForm.error.value = null;
  try {
    const { id: bid, version } = batch.value;
    apply(sent ? await invoicingApi.validateBatchPayment(bid, version) : await invoicingApi.takeBackBatchPayment(bid, version));
    recordForm.notice.value = sent ? 'Marked as sent to the bank' : 'Taken back: you can change it again';
  } catch (err) {
    recordForm.error.value = err instanceof Error ? err.message : 'The batch could not be changed';
  } finally {
    busy.value = false;
  }
}

const actions = computed<RecordAction[]>(() => {
  const b = batch.value;
  if (!b || recordForm.editing.value) return recordForm.actions.value;
  const [edit, remove] = recordForm.actions.value;
  const print = (): RecordAction => ({ id: 'print', label: 'Print list', icon: 'mdi-printer-outline', secondary: true, onClick: () => window.open(invoicingApi.batchPaymentPdfUrl(b.id), '_blank', 'noopener') });
  const list: RecordAction[] = [];
  if (canRegister.value && b.state === 'NEW' && b.paymentCount > 0) list.push({ id: 'send', label: 'Send to bank', icon: 'mdi-send-outline', primary: true, loading: busy.value, onClick: () => void send(true) });
  if (edit) list.push({ ...edit, primary: false });
  // The list shows whole account numbers
  if (auth.hasPermission('contacts.financial')) list.push(print());
  if (canRegister.value && b.state === 'SENT') list.push({ id: 'back', label: 'Take back', icon: 'mdi-undo', loading: busy.value, onClick: () => void send(false) });
  if (remove) list.push(remove);
  return list;
});
</script>

<template>
  <div class="wp-page pa-4 pa-md-6">
    <LoadingState v-if="loading" :rows="4" :columns="3" />
    <EmptyState v-else-if="loadError" icon="mdi-alert-circle-outline" title="The batch could not be loaded" :description="loadError" />
    <template v-else>
      <RecordHeader
        :title="batch?.name ?? 'New batch payment'"
        :status="batch ? BATCH_TONE[batch.state] : null"
        :actions="actions"
        :steps="batch ? STEPS : []"
        :current-step="batch?.state"
      />
      <v-alert v-if="recordForm.error.value" type="error" variant="tonal" density="compact" class="mb-4" closable @click:close="recordForm.error.value = null">{{ recordForm.error.value }}</v-alert>
      <v-alert v-if="!journals.length && !batch" type="info" variant="tonal" density="compact" class="mb-4">A batch needs an active bank journal. Add one under Configuration, Journals.</v-alert>

      <RecordFormBody :readonly="recordForm.readonly.value" @submit="save">
        <section class="wp-card">
          <div class="fields">
            <v-select
              v-model="form.direction"
              :items="[{ value: 'INBOUND', title: 'Inbound' }, { value: 'OUTBOUND', title: 'Outbound' }]"
              label="Batch type"
              :disabled="Boolean(batch) && recordForm.editing.value"
              variant="outlined"
              hide-details
              @update:model-value="headerChanged"
            />
            <v-select v-model="form.journalId" :items="journals.map((j) => ({ value: j.id, title: `${j.code} — ${j.name}` }))" label="Bank *" variant="outlined" hide-details @update:model-value="headerChanged" />
            <v-select v-model="form.methodLine" :items="methods" label="Payment method *" variant="outlined" hide-details @update:model-value="headerChanged" />
            <AppDatePicker v-model="form.date" label="Date" :clearable="false" hide-details />
            <v-text-field v-model="form.name" label="Reference" :placeholder="batch ? '' : 'Numbered when saved'" persistent-placeholder maxlength="64" variant="outlined" hide-details />
          </div>

          <div class="head">
            <h2 class="wp-section-title mb-0">Batch content</h2>
            <p class="sum" aria-live="polite">{{ count }} payment{{ count === 1 ? '' : 's' }} · <strong>{{ formatIdr(total) }}</strong></p>
          </div>
          <LoadingState v-if="loadingPayments" :rows="3" :columns="4" />
          <EmptyState
            v-else-if="!rows.length"
            icon="mdi-cash-check"
            title="No payments in this batch"
            description="Only confirmed payments of this bank and method, that were not sent yet and are in no other batch, can join."
            :action-label="recordForm.editing.value ? 'Add a line' : undefined"
            action-icon="mdi-plus"
            @action="openPicker"
          />
          <div v-else class="wp-table-scroll">
            <v-table class="wp-table">
              <thead>
                <tr>
                  <th>Payment</th>
                  <th>Partner</th>
                  <th>Date</th>
                  <th>Memo</th>
                  <th>Amount</th>
                  <th>Status</th>
                  <th v-if="recordForm.editing.value" class="check"><span class="d-sr-only">Remove</span></th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="p in rows" :key="p.id" :class="{ 'wp-clickable': !recordForm.editing.value }" @click="!recordForm.editing.value && nav.openPayment(p)">
                  <td>
                    <span v-if="recordForm.editing.value" class="wp-code">{{ p.paymentNumber }}</span>
                    <button v-else type="button" class="link" @click.stop="nav.openPayment(p)">{{ p.paymentNumber }}</button>
                  </td>
                  <td>{{ p.partnerName }}</td>
                  <td>{{ formatDate(p.paymentDate) }}</td>
                  <td class="wp-muted">{{ p.reference || '—' }}</td>
                  <td class="wp-num">{{ formatIdr(p.amount) }}</td>
                  <td><ToneChip :tone="PAYMENT_TONE[p.state]" /></td>
                  <td v-if="recordForm.editing.value" class="check">
                    <v-btn icon="mdi-close" variant="text" size="small" :title="`Take ${p.paymentNumber} out of the batch`" :aria-label="`Take ${p.paymentNumber} out of the batch`" @click="removePayment(p.id)" />
                  </td>
                </tr>
              </tbody>
            </v-table>
          </div>
          <v-btn v-if="recordForm.editing.value && rows.length" variant="text" color="primary" size="small" class="text-none mt-2" prepend-icon="mdi-plus" @click="openPicker">Add a line</v-btn>
        </section>
      </RecordFormBody>

      <RecordChatter v-if="batch" class="mt-4" document-type="BATCH_PAYMENT" :document-id="batch.id" :document-number="batch.name" />
    </template>

    <v-dialog v-model="pickerOpen" max-width="860" scrollable>
      <v-card>
        <v-card-title class="picker-title">
          <span>Add {{ form.direction === 'OUTBOUND' ? 'outbound' : 'inbound' }} payments</span>
          <SearchField v-model="pickerSearch" placeholder="Search number, partner or memo…" />
        </v-card-title>
        <v-card-text>
          <EmptyState
            v-if="!shown.length"
            icon="mdi-cash-check"
            :title="pickerSearch ? 'No payments match' : 'No other payments can join'"
            description="Only confirmed payments of this bank and method, that were not sent yet and are in no other batch, can join."
          />
          <div v-else class="wp-table-scroll">
            <v-table class="wp-table">
              <thead>
                <tr>
                  <th class="check"><v-checkbox-btn :model-value="allShownPicked" aria-label="Choose all payments" @update:model-value="pick(shown.map((p) => p.id), $event)" /></th>
                  <th>Payment</th>
                  <th>Partner</th>
                  <th>Date</th>
                  <th>Memo</th>
                  <th>Amount</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="p in shown" :key="p.id" class="wp-clickable" @click="pick([p.id], !picked.includes(p.id))">
                  <td class="check" @click.stop><v-checkbox-btn :model-value="picked.includes(p.id)" :aria-label="`${p.paymentNumber}, ${p.partnerName}`" @update:model-value="pick([p.id], $event)" /></td>
                  <td><span class="wp-code">{{ p.paymentNumber }}</span></td>
                  <td>{{ p.partnerName }}</td>
                  <td>{{ formatDate(p.paymentDate) }}</td>
                  <td class="wp-muted">{{ p.reference || '—' }}</td>
                  <td class="wp-num">{{ formatIdr(p.amount) }}</td>
                </tr>
              </tbody>
            </v-table>
          </div>
          <p v-if="availableTotal > available.length" class="wp-hint mt-2">Showing the {{ available.length }} newest of {{ availableTotal }} payments.</p>
        </v-card-text>
        <v-card-actions class="px-6 pb-4">
          <span class="sum" aria-live="polite">{{ picked.length }} chosen · <strong>{{ formatIdr(pickedTotal) }}</strong></span>
          <v-spacer />
          <v-btn variant="text" class="text-none" @click="pickerOpen = false">Close</v-btn>
          <v-btn color="primary" variant="flat" class="text-none" :disabled="!picked.length" @click="addPicked">Add to batch</v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>

    <RecordFormDialogs
      v-model:discard-open="recordForm.discardOpen.value"
      v-model:delete-open="recordForm.deleteOpen.value"
      v-model:notice="recordForm.notice.value"
      :deleting="recordForm.deleting.value"
      :delete-message="`Delete the batch &quot;${batch?.name}&quot;? Its payments stay registered and can join another batch.`"
      @confirm-discard="recordForm.confirmDiscard"
      @confirm-delete="recordForm.erase(() => invoicingApi.deleteBatchPayment(id!))"
    />
  </div>
</template>

<style scoped>
.fields {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(240px, 1fr));
  gap: 16px;
}

.head {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  justify-content: space-between;
  gap: 4px 16px;
  margin: 24px 0 12px;
  padding-top: 20px;
  border-top: 1px solid var(--erp-divider);
}

.sum {
  margin: 0;
  font-size: 13px;
  color: var(--erp-text-secondary);
}

.sum strong {
  font-size: 16px;
  color: var(--erp-text-primary);
  font-variant-numeric: tabular-nums;
}

.check {
  width: 48px;
}

.picker-title {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 16px 24px 8px;
  font-size: 16px;
  font-weight: 600;
}
</style>
