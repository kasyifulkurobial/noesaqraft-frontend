<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import type { FinancialJournalDto } from '@nusa-erp/core-manifest';
import PageHeader from '@/components/common/PageHeader.vue';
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

const loading = ref(false);
const saving = ref(false);
const error = ref<string | null>(null);
const errors = ref<Record<string, string>>({});
const isDirty = ref(false);
const discardOpen = ref(false);
const leaveGuard = useLeaveGuard(isDirty, discardOpen);
watch([name, code, type, accountCode, isActive], () => (isDirty.value = true));

const newTypes = (['BANK', 'CASH'] as const).map((value) => ({ value, title: JOURNAL_TYPE_LABELS[value] }));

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
  if (!isEdit.value && !/^[0-9]{3,10}$/.test(accountCode.value.trim())) errors.value.account = '3–10 digits, not used by another account';
  return Object.keys(errors.value).length === 0;
}

async function backToList() {
  const own = isEdit.value ? `invoicing:journal:${id.value}` : 'invoicing:journal-new';
  const failure = await router.push('/invoicing/journals');
  if (!failure) workspace.closeTab(own);
}

async function save() {
  error.value = null;
  if (!validate()) return;
  saving.value = true;
  try {
    if (isEdit.value) {
      await accountingApi.updateJournal(id.value!, { name: name.value.trim(), isActive: isActive.value });
      await endEdit();
    } else {
      await invoicingApi.createJournal({ code: code.value.trim().toUpperCase(), name: name.value.trim(), type: type.value as 'BANK' | 'CASH', accountCode: accountCode.value.trim() });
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
</script>

<template>
  <div class="wp-page pa-4 pa-md-6">
    <PageHeader :title="isEdit ? name || 'Journal' : 'New journal'">
      <template #actions>
        <template v-if="editing">
          <v-btn variant="outlined" class="text-none" :disabled="saving" @click="discard">Discard</v-btn>
          <v-btn color="primary" elevation="0" class="text-none" prepend-icon="mdi-content-save-outline" :loading="saving" :disabled="loading" @click="save">Save</v-btn>
        </template>
        <template v-else>
          <v-btn variant="outlined" class="text-none" @click="tabBack(backToList)">Back</v-btn>
          <v-btn v-if="canSave" color="primary" elevation="0" class="text-none" prepend-icon="mdi-pencil-outline" :disabled="loading" @click="editing = true">Edit</v-btn>
        </template>
      </template>
    </PageHeader>

    <LoadingState v-if="loading" :rows="3" :columns="2" />
    <RecordFormBody v-else class="wp-card" :readonly="!editing" @submit="save">
      <v-alert v-if="error" type="error" variant="tonal" density="compact" class="mb-4">{{ error }}</v-alert>

      <v-text-field v-model="name" label="Journal name *" variant="outlined" maxlength="120" placeholder="e.g. BCA operating account" :error-messages="errors.name" />

      <div class="wp-form-grid">
        <v-select v-if="!isEdit" v-model="type" :items="newTypes" label="Type *" density="comfortable" variant="outlined" />
        <v-text-field v-else :model-value="JOURNAL_TYPE_LABELS[type]" label="Type" density="comfortable" variant="outlined" readonly />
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
        <v-text-field v-if="!isEdit" v-model="accountCode" label="New account code *" density="comfortable" variant="outlined" maxlength="10" placeholder="1021" hint="The bank or cash account is created with this code" persistent-hint :error-messages="errors.account" />
        <v-text-field v-else :model-value="accountText" label="Default account" density="comfortable" variant="outlined" readonly />
      </div>
      <v-switch v-if="isEdit" v-model="isActive" color="success" inset label="Active" hide-details />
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
