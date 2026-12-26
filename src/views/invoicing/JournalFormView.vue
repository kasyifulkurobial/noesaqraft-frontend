<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import type { FinancialJournalDto, JournalReferenceModel, JournalReferenceType } from '@nusa-erp/core-manifest';
import RecordHeader, { type RecordAction } from '@/components/common/RecordHeader.vue';
import ConfirmDialog from '@/components/common/ConfirmDialog.vue';
import LoadingState from '@/components/common/LoadingState.vue';
import RecordFormBody from '@/components/common/RecordFormBody.vue';
import { useAuthStore } from '@/stores/auth';
import { useWorkspaceStore } from '@/stores/workspace';
import { useLeaveGuard } from '@/composables/useLeaveGuard';
import { useTabBack } from '@/composables/useTabNavigation';
import { invoicingApi } from '@/features/invoicing/api/invoicing.service';
import { accountingApi } from '@/features/accounting/api/accounting.service';
import { JOURNAL_TYPE_LABELS } from '@/features/invoicing/invoicing.meta';

const route = useRoute();
const router = useRouter();
const workspace = useWorkspaceStore();
const auth = useAuthStore();
const tabBack = useTabBack();

const id = computed(() => route.params.id as string | undefined);
const isEdit = computed(() => Boolean(id.value));
// An existing journal is changed through Accounting; a new cash or bank journal through Invoicing
const canSave = computed(() => auth.hasPermission(isEdit.value ? 'accounting.journals.manage' : 'invoicing.manage'));
// An existing journal opens read-only; Edit unlocks it
const editing = ref(false);

const name = ref('');
const code = ref('');
const type = ref<FinancialJournalDto['type']>('BANK');
const accountCode = ref('');
const accountText = ref('');
const isActive = ref(true);
const refundSequence = ref(true);
const selfBilling = ref(false);
const aliasName = ref('');
const aliasDomain = ref<string | null>(null);
const copyTo = ref('');
const referenceType = ref<JournalReferenceType>('INVOICE');
const referenceModel = ref<JournalReferenceModel>('FULL');
const paymentSequence = ref(true);
const bankAccountNumber = ref('');
const bankFeeds = ref<'UNDEFINED' | 'MANUAL'>('UNDEFINED');
const inboundMethods = ref(['Manual Payment']);
const outboundMethods = ref(['Manual Payment']);
const tab = ref('entries');

const isSales = computed(() => type.value === 'SALES');
const isPurchase = computed(() => type.value === 'PURCHASE');
const isDocumentJournal = computed(() => isSales.value || isPurchase.value);
const isPaymentJournal = computed(() => type.value === 'BANK' || type.value === 'CASH' || type.value === 'CREDIT');
const methodTables = computed(() => [
  { key: 'incoming', list: inboundMethods.value },
  { key: 'outgoing', list: outboundMethods.value },
]);
const bankFeedOptions = [
  { value: 'UNDEFINED', label: 'Undefined yet' },
  { value: 'MANUAL', label: 'Manual (enter or import bank statements)' },
];
const referenceTypes = [
  { value: 'INVOICE', title: 'Based on invoice' },
  { value: 'PARTNER', title: 'Based on customer' },
];
const referenceModels = [
  { value: 'FULL', title: 'Full reference (INV/2026/000001)' },
  { value: 'EUROPEAN', title: 'European (RF83INV2026000001)' },
  { value: 'NUMBER', title: 'Numbers only (2026000001)' },
];

const loading = ref(false);
const saving = ref(false);
const error = ref<string | null>(null);
const errors = ref<Record<string, string>>({});
const isDirty = ref(false);
const discardOpen = ref(false);
const leaveGuard = useLeaveGuard(isDirty, discardOpen);
watch([name, code, type, accountCode, isActive, refundSequence, selfBilling, aliasName, copyTo, referenceType, referenceModel, paymentSequence, bankAccountNumber, bankFeeds, inboundMethods, outboundMethods], () => (isDirty.value = true), { deep: true });
// A tab that the chosen type does not have cannot stay open
watch(type, () => (tab.value = 'entries'));

// Customer invoices and vendor bills always post to INV and BILL, so a second sales or purchase journal would stay empty
const typeItems = computed(() =>
  (['SALES', 'PURCHASE', 'CASH', 'BANK', 'CREDIT', 'GENERAL'] as const).map((value) => ({
    value,
    title: JOURNAL_TYPE_LABELS[value],
    props: { disabled: !isEdit.value && (value === 'SALES' || value === 'PURCHASE') },
  })),
);

async function load() {
  loading.value = true;
  try {
    const [journals, accounts] = await Promise.all([invoicingApi.getJournals(), invoicingApi.getAccounts()]);
    const found = journals.find((j) => j.id === id.value);
    if (!found) throw new Error('Journal not found');
    name.value = found.name;
    code.value = found.code;
    type.value = found.type;
    isActive.value = found.isActive;
    refundSequence.value = found.refundSequence;
    selfBilling.value = found.selfBilling;
    aliasName.value = found.aliasName ?? '';
    aliasDomain.value = found.aliasDomain;
    copyTo.value = found.copyTo ?? '';
    referenceType.value = found.referenceType;
    referenceModel.value = found.referenceModel;
    paymentSequence.value = found.paymentSequence;
    bankAccountNumber.value = found.bankAccountNumber ?? '';
    bankFeeds.value = found.bankFeeds;
    inboundMethods.value = [...found.inboundMethods];
    outboundMethods.value = [...found.outboundMethods];
    const account = accounts.find((a) => a.id === found.defaultAccountId);
    accountText.value = account ? `${account.code} ${account.name}` : (found.defaultAccountCode ?? '—');
  } catch (err) {
    error.value = err instanceof Error ? err.message : 'The journal could not be loaded';
  } finally {
    loading.value = false;
    setTimeout(() => (isDirty.value = false));
  }
}

onMounted(() => {
  editing.value = !isEdit.value;
  if (isEdit.value) void load();
});

function endEdit() {
  isDirty.value = false;
  errors.value = {};
  error.value = null;
  if (!isEdit.value) return void tabBack(backToList);
  editing.value = false;
  return load();
}

function validate(): boolean {
  errors.value = {};
  if (name.value.trim().length < 2) errors.value.name = 'Name is required';
  if (!isEdit.value && !/^[A-Za-z0-9]{2,10}$/.test(code.value.trim())) errors.value.code = '2–10 letters or digits';
  if (!isEdit.value && type.value !== 'GENERAL' && !/^[0-9]{3,10}$/.test(accountCode.value.trim())) errors.value.account = '3–10 digits, not used by another account';
  return Object.keys(errors.value).length === 0;
}

async function backToList() {
  const own = isEdit.value ? `invoicing:journal:${id.value}` : 'invoicing:journal-new';
  const failure = await router.push('/invoicing/journals');
  if (!failure) workspace.closeTab(own);
}

/** Only the settings this kind of journal has (the server refuses the others) */
function settings() {
  return {
    ...(isDocumentJournal.value ? { refundSequence: refundSequence.value, selfBilling: selfBilling.value } : {}),
    ...(isDocumentJournal.value || type.value === 'GENERAL' ? { copyTo: copyTo.value } : {}),
    ...(isPurchase.value ? { aliasName: aliasName.value } : {}),
    ...(isSales.value ? { referenceType: referenceType.value, referenceModel: referenceModel.value } : {}),
    ...(isPaymentJournal.value ? { paymentSequence: paymentSequence.value, inboundMethods: inboundMethods.value, outboundMethods: outboundMethods.value } : {}),
    ...(type.value === 'BANK' ? { bankAccountNumber: bankAccountNumber.value } : {}),
    ...(type.value === 'BANK' || type.value === 'CREDIT' ? { bankFeeds: bankFeeds.value } : {}),
  };
}

async function save() {
  error.value = null;
  if (!validate()) return;
  saving.value = true;
  try {
    if (isEdit.value) {
      await accountingApi.updateJournal(id.value!, { name: name.value.trim(), isActive: isActive.value, ...settings() });
      await endEdit();
    } else {
      const prefix = code.value.trim().toUpperCase();
      const journals = await invoicingApi.createJournal({ code: prefix, name: name.value.trim(), type: type.value as 'BANK' | 'CASH' | 'CREDIT' | 'GENERAL', accountCode: type.value === 'GENERAL' ? undefined : accountCode.value.trim() });
      await accountingApi.updateJournal(journals.find((j) => j.code === prefix)!.id, settings());
      isDirty.value = false;
      await backToList();
    }
  } catch (err) {
    error.value = err instanceof Error ? err.message : 'The journal could not be saved';
  } finally {
    saving.value = false;
  }
}

function discard() {
  if (isDirty.value) discardOpen.value = true;
  else endEdit();
}

function confirmDiscard() {
  if (leaveGuard.leave()) return;
  isDirty.value = false;
  discardOpen.value = false;
  endEdit();
}
const headerActions = computed<RecordAction[]>(() => {
  if (editing.value) {
    return [
      { id: 'save', label: 'Save', icon: 'mdi-content-save-outline', primary: true, loading: saving.value, disabled: loading.value, onClick: save },
      { id: 'discard', label: 'Discard', icon: 'mdi-close', disabled: saving.value, onClick: discard },
    ];
  }
  const back = { id: 'back', label: 'Back', icon: 'mdi-arrow-left', onClick: () => void tabBack(backToList) };
  if (!canSave.value) return [back];
  return [{ id: 'edit', label: 'Edit', icon: 'mdi-pencil-outline', primary: true, disabled: loading.value, onClick: () => (editing.value = true) }, back];
});
</script>

<template>
  <div class="wp-page pa-4 pa-md-6">
    <RecordHeader
      :title="isEdit ? name || 'Journal' : 'New journal'"
      :actions="headerActions"
    />

    <LoadingState v-if="loading" :rows="3" :columns="2" />
    <RecordFormBody v-else class="wp-card" :readonly="!editing" @submit="save">
      <v-alert v-if="error" type="error" variant="tonal" density="compact" class="mb-4">{{ error }}</v-alert>

      <v-text-field v-model="name" label="Journal name *" variant="outlined" maxlength="120" placeholder="e.g. BCA operating account" :error-messages="errors.name" />

      <div class="wp-form-grid head-grid">
        <div class="field-stack">
          <v-select v-model="type" :items="typeItems" label="Type *" density="comfortable" variant="outlined" :readonly="isEdit || !editing" :hint="isEdit ? 'The type cannot be changed' : 'One sales and one purchase journal per company'" persistent-hint />
          <v-text-field
            v-model="code"
            label="Sequence prefix *"
            density="comfortable"
            variant="outlined"
            maxlength="10"
            :readonly="isEdit || !editing"
            :hint="isEdit ? 'The prefix cannot be changed' : 'For example BCA'"
            persistent-hint
            :error-messages="errors.code"
            @update:model-value="(v: string) => (code = v.toUpperCase())"
          />
        </div>
        <div class="field-stack">
          <v-text-field :model-value="auth.activeCompany?.name ?? ''" label="Company" density="comfortable" variant="outlined" readonly hide-details />
          <v-switch v-if="isEdit" v-model="isActive" color="success" inset label="Active" hide-details />
        </div>
      </div>

      <v-tabs v-model="tab" color="primary" density="compact" class="mt-4 mb-4">
        <v-tab value="entries" class="text-none">Journal entries</v-tab>
        <v-tab v-if="isPaymentJournal" value="incoming" class="text-none">Incoming payments</v-tab>
        <v-tab v-if="isPaymentJournal" value="outgoing" class="text-none">Outgoing payments</v-tab>
        <v-tab value="advanced" class="text-none">Advanced settings</v-tab>
      </v-tabs>

      <div v-show="tab === 'entries'">
        <v-checkbox
          v-if="isDocumentJournal"
          v-model="refundSequence"
          color="primary"
          density="compact"
          label="Dedicated credit note sequence"
          hint="Credit notes are numbered apart from invoices"
          persistent-hint
        />
        <div v-else-if="isPaymentJournal" class="wp-form-grid head-grid">
          <div class="field-stack">
            <v-checkbox v-model="paymentSequence" color="primary" density="compact" label="Dedicated payment sequence" hint="Payments of this journal are numbered on their own" persistent-hint />
            <v-text-field v-if="!isEdit" v-model="accountCode" label="New account code *" density="comfortable" variant="outlined" maxlength="10" placeholder="1021" hint="The account of this journal is created with this code" persistent-hint :error-messages="errors.account" />
            <v-text-field v-else :model-value="accountText" label="Default account" density="comfortable" variant="outlined" readonly />
          </div>
          <div v-if="type !== 'CASH'" class="field-stack">
            <v-text-field v-if="type === 'BANK'" v-model="bankAccountNumber" label="Bank account number" density="comfortable" variant="outlined" maxlength="64" hide-details />
            <v-radio-group v-model="bankFeeds" label="Bank feeds" density="compact" color="primary" hide-details>
              <v-radio v-for="o in bankFeedOptions" :key="o.value" :value="o.value" :label="o.label" />
            </v-radio-group>
          </div>
        </div>
      </div>

      <template v-if="isPaymentJournal">
        <div v-for="t in methodTables" v-show="tab === t.key" :key="t.key">
          <v-table density="comfortable" class="wp-table method-table">
            <thead>
              <tr>
                <th scope="col">Payment method</th>
                <th scope="col">Name</th>
                <th v-if="editing" scope="col" aria-label="Remove" />
              </tr>
            </thead>
            <tbody>
              <tr v-for="(line, i) in t.list" :key="i">
                <td>Manual payment</td>
                <td>
                  <v-text-field v-if="editing" v-model="t.list[i]" :aria-label="`Name of ${t.key} method ${i + 1}`" density="compact" variant="underlined" maxlength="60" hide-details />
                  <template v-else>{{ line }}</template>
                </td>
                <td v-if="editing">
                  <v-btn icon="mdi-delete-outline" variant="text" size="small" :aria-label="`Remove ${line}`" @click="t.list.splice(i, 1)" />
                </td>
              </tr>
              <tr v-if="!t.list.length">
                <td colspan="3" class="wp-hint">No payment method: this journal cannot be used for {{ t.key }} payments.</td>
              </tr>
            </tbody>
          </v-table>
          <v-btn v-if="editing" variant="text" color="primary" size="small" class="text-none mt-2" prepend-icon="mdi-plus" @click="t.list.push('')">Add a line</v-btn>
        </div>
      </template>

      <div v-show="tab === 'advanced'" class="wp-form-grid head-grid">
        <div class="field-stack">
          <section aria-label="Automation">
            <h2 class="wp-doc-section-title">Automation</h2>
            <p v-if="!isDocumentJournal" class="wp-hint">No automation settings for this type of journal.</p>
            <v-checkbox v-else v-model="selfBilling" color="primary" density="compact" label="Self billing" :hint="isSales ? 'Invoices get their own numbering per customer' : 'Vendor bills get their own numbering per vendor'" persistent-hint />
          </section>
          <section v-if="isSales" aria-label="Payment communications" class="field-stack">
            <h2 class="wp-doc-section-title">Payment communications</h2>
            <v-select v-model="referenceType" :items="referenceTypes" label="Communication type" density="comfortable" variant="outlined" hide-details />
            <v-select v-model="referenceModel" :items="referenceModels" label="Communication standard" hint="Printed on the invoice as the payment reference" persistent-hint density="comfortable" variant="outlined" />
          </section>
        </div>
        <section v-if="!isPaymentJournal" aria-label="Emails" class="field-stack">
          <h2 class="wp-doc-section-title">Emails</h2>
          <template v-if="isPurchase">
            <v-text-field v-if="aliasDomain" v-model="aliasName" label="Email alias" :suffix="`@${aliasDomain}`" maxlength="64" density="comfortable" variant="outlined" hint="Mail from a vendor to this address becomes a draft vendor bill" persistent-hint />
            <p v-else class="wp-hint">Incoming email is not configured on the server. Set MAIL_ALIAS_DOMAIN and the IMAP settings to use an email alias.</p>
          </template>
          <v-text-field v-model="copyTo" label="Send copy to" maxlength="500" placeholder="finance@example.com; accountant@example.com" hint="Receive a copy of posted documents and of documents received by email" persistent-hint density="comfortable" variant="outlined" />
        </section>
      </div>
    </RecordFormBody>

    <ConfirmDialog
      v-model="discardOpen"
      title="Discard changes?"
      message="The changes to this journal are not saved."
      confirm-text="Discard changes"
      cancel-text="Stay here"
      color="error"
      icon="mdi-alert-outline"
      @confirm="confirmDiscard"
    />
  </div>
</template>

<style scoped>
.head-grid {
  grid-template-columns: repeat(auto-fit, minmax(320px, 1fr));
  column-gap: 32px;
}

.field-stack {
  display: flex;
  flex-direction: column;
  gap: 16px;
  align-self: start;
}
</style>
