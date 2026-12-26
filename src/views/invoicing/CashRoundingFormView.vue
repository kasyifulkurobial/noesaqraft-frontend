<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { useRoute } from 'vue-router';
import type { CashRoundingDto, CashRoundingMethod, CashRoundingStrategy, FinancialAccountDto } from '@nusa-erp/core-manifest';
import RecordHeader, { type RecordAction } from '@/components/common/RecordHeader.vue';
import RecordFormDialogs from '@/components/common/RecordFormDialogs.vue';
import RecordFormBody from '@/components/common/RecordFormBody.vue';
import LoadingState from '@/components/common/LoadingState.vue';
import EmptyState from '@/components/common/EmptyState.vue';
import { useAuthStore } from '@/stores/auth';
import { useRecordForm } from '@/composables/useRecordForm';
import { useRecordTitle } from '@/composables/useRecordTitle';
import { useRouteTab } from '@/composables/useRouteTab';
import { invoicingApi } from '@/features/invoicing/api/invoicing.service';
import { CONTROL_ACCOUNT_ROLES, ROUNDING_METHODS, ROUNDING_STRATEGIES } from '@/features/invoicing/invoicing.meta';

const LIST_PATH = '/invoicing/cash-roundings';

const route = useRoute();
const openRoute = useRouteTab();
const auth = useAuthStore();
const id = computed(() => route.params.id as string | undefined);
const isEdit = computed(() => Boolean(id.value));
const canManage = computed(() => auth.hasPermission('invoicing.manage'));

const form = ref({
  name: '',
  rounding: 0.01 as number | null,
  strategy: 'add_invoice_line' as CashRoundingStrategy,
  profitAccountId: null as string | null,
  lossAccountId: null as string | null,
  method: 'HALF-UP' as CashRoundingMethod,
});
const saved = ref<CashRoundingDto | null>(null);
const accounts = ref<FinancialAccountDto[]>([]);
const loading = ref(true);
const loadError = ref<string | null>(null);
const showErrors = ref(false);

const needsAccounts = computed(() => form.value.strategy === 'add_invoice_line');
const errors = computed(() => ({
  name: form.value.name.trim() ? '' : 'Enter a name',
  rounding: form.value.rounding && form.value.rounding > 0 ? '' : 'Enter a value greater than 0',
  profitAccountId: needsAccounts.value && !form.value.profitAccountId ? 'Select the profit account' : '',
  lossAccountId: needsAccounts.value && !form.value.lossAccountId ? 'Select the loss account' : '',
}));

const accountOptions = computed(() =>
  accounts.value
    .filter((a) => a.isActive && !CONTROL_ACCOUNT_ROLES.includes(a.role ?? ''))
    .map((a) => ({ value: a.id, title: `${a.code} ${a.name}` })),
);

const recordForm = useRecordForm(form, {
  listPath: LIST_PATH,
  recordPath: (rid) => `${LIST_PATH}/${rid}`,
  canManage,
  isEdit,
  save,
});

useRecordTitle(() => saved.value?.name ?? '', true);

function fill(r: CashRoundingDto) {
  form.value = { name: r.name, rounding: Number(r.rounding), strategy: r.strategy, profitAccountId: r.profitAccountId, lossAccountId: r.lossAccountId, method: r.method };
}

function apply(r: CashRoundingDto) {
  saved.value = r;
  fill(r);
  recordForm.markClean();
}

onMounted(async () => {
  try {
    accounts.value = await invoicingApi.getAccounts();
    if (id.value) apply(await invoicingApi.getCashRounding(id.value));
    else if (route.query.duplicate) {
      const source = await invoicingApi.getCashRounding(String(route.query.duplicate));
      fill({ ...source, name: `${source.name} (copy)` });
    }
  } catch (err) {
    loadError.value = err instanceof Error ? err.message : 'The cash rounding could not be loaded';
  } finally {
    loading.value = false;
  }
});

// Read mode of an existing record: Edit, Duplicate, Delete
const actions = computed<RecordAction[]>(() => {
  const base = recordForm.actions.value;
  if (!isEdit.value || recordForm.editing.value || !base.length) return base;
  const [edit, ...remove] = base;
  const duplicate = () => void openRoute(`${LIST_PATH}/new?duplicate=${id.value}`, 'New cash rounding');
  return [edit!, { id: 'duplicate', label: 'Duplicate', icon: 'mdi-content-copy', secondary: true, onClick: duplicate }, ...remove];
});

async function save() {
  showErrors.value = true;
  if (Object.values(errors.value).some(Boolean)) return;
  const f = form.value;
  const payload = {
    name: f.name.trim(),
    rounding: f.rounding!,
    strategy: f.strategy,
    method: f.method,
    profitAccountId: needsAccounts.value ? f.profitAccountId : null,
    lossAccountId: needsAccounts.value ? f.lossAccountId : null,
  };
  await recordForm.commit(async () => {
    const r = isEdit.value ? await invoicingApi.updateCashRounding(id.value!, payload) : await invoicingApi.createCashRounding(payload);
    apply(r);
    return { id: r.id, title: r.name };
  });
}
</script>

<template>
  <div class="wp-page pa-4 pa-md-6">
    <LoadingState v-if="loading" :rows="3" :columns="2" />
    <EmptyState v-else-if="loadError" icon="mdi-alert-circle-outline" title="The cash rounding could not be loaded" :description="loadError" />

    <template v-else>
      <RecordHeader :title="isEdit ? (saved?.name ?? '') : 'New cash rounding'" :actions="actions" />

      <v-alert v-if="recordForm.error.value" type="error" variant="tonal" density="compact" class="mb-4" closable @click:close="recordForm.error.value = null">
        {{ recordForm.error.value }}
      </v-alert>

      <RecordFormBody :readonly="recordForm.readonly.value" @submit="save">
        <v-card variant="outlined" class="pa-4">
          <div class="rounding-fields">
            <div class="rounding-column">
              <v-text-field v-model="form.name" label="Name *" maxlength="100" variant="outlined" :error-messages="showErrors ? errors.name : ''" />
              <v-text-field v-model.number="form.rounding" type="number" min="0.01" step="any" label="Rounding precision *" variant="outlined" :error-messages="showErrors ? errors.rounding : ''" />
              <v-select v-model="form.method" :items="ROUNDING_METHODS" label="Rounding method *" variant="outlined" />
            </div>
            <div class="rounding-column">
              <v-select v-model="form.strategy" :items="ROUNDING_STRATEGIES" label="Rounding strategy *" variant="outlined" />
              <template v-if="needsAccounts">
                <v-autocomplete v-model="form.profitAccountId" :items="accountOptions" label="Profit account *" variant="outlined" :error-messages="showErrors ? errors.profitAccountId : ''" />
                <v-autocomplete v-model="form.lossAccountId" :items="accountOptions" label="Loss account *" variant="outlined" :error-messages="showErrors ? errors.lossAccountId : ''" />
              </template>
            </div>
          </div>
        </v-card>
      </RecordFormBody>
    </template>

    <RecordFormDialogs
      v-model:discard-open="recordForm.discardOpen.value"
      v-model:delete-open="recordForm.deleteOpen.value"
      v-model:notice="recordForm.notice.value"
      :deleting="recordForm.deleting.value"
      :delete-message="`Delete the cash rounding &quot;${saved?.name}&quot;? This cannot be undone.`"
      @confirm-discard="recordForm.confirmDiscard"
      @confirm-delete="recordForm.erase(() => invoicingApi.deleteCashRounding(id!))"
    />
  </div>
</template>

<style scoped>
.rounding-fields {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(280px, 1fr));
  column-gap: 16px;
  align-items: start;
}
.rounding-column {
  display: flex;
  flex-direction: column;
  gap: 4px;
}
</style>
